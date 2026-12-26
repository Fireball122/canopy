using System.IO;
using System.IO.Pipes;
using System.Diagnostics;
using System.Threading;
using System.Windows;
using System.Windows.Threading;
using Canopy.Interop;
using Canopy.Services;

namespace Canopy;

public partial class App : Application
{
    private const string MutexName = @"Local\Canopy_ZeroNotchOverlay_SingleInstance_v1";
    private const string ExpandEventName = @"Local\Canopy_ZeroNotchOverlay_ExpandEvent_v1";
    private const string TestNotifyEventName = @"Local\Canopy_ZeroNotchOverlay_TestNotifyEvent_v1";
    public const string ControlPipeName = "Canopy_Control_v1";
    private readonly DiagnosticsLog _log = new();
    private Mutex? _singleInstanceMutex;
    private EventWaitHandle? _expandEvent;
    private EventWaitHandle? _testNotifyEvent;
    private CancellationTokenSource? _ipcCts;
    private Task? _listenerTask;
    private bool _ownsMutex;

    // An elevated instance and a normal one run as the same user at different integrity levels; objects
    // created by the elevated side get an Administrators-owned default DACL the other side cannot open.
    // Granting the current user SID explicitly keeps the single-instance handshake working both ways.
    private static System.Security.Principal.SecurityIdentifier? CurrentUserSid() =>
        System.Security.Principal.WindowsIdentity.GetCurrent().User;

    private static Mutex CreateSingleInstanceMutex(out bool createdNew)
    {
        var security = new System.Security.AccessControl.MutexSecurity();
        if (CurrentUserSid() is { } sid)
        {
            security.AddAccessRule(new System.Security.AccessControl.MutexAccessRule(
                sid,
                System.Security.AccessControl.MutexRights.Synchronize | System.Security.AccessControl.MutexRights.Modify,
                System.Security.AccessControl.AccessControlType.Allow));
        }

        return System.Threading.MutexAcl.Create(true, MutexName, out createdNew, security);
    }

    private static EventWaitHandle CreateSignalEvent(string name)
    {
        var security = new System.Security.AccessControl.EventWaitHandleSecurity();
        if (CurrentUserSid() is { } sid)
        {
            security.AddAccessRule(new System.Security.AccessControl.EventWaitHandleAccessRule(
                sid,
                System.Security.AccessControl.EventWaitHandleRights.Synchronize | System.Security.AccessControl.EventWaitHandleRights.Modify,
                System.Security.AccessControl.AccessControlType.Allow));
        }

        return System.Threading.EventWaitHandleAcl.Create(false, EventResetMode.AutoReset, name, out _, security);
    }

    protected override void OnStartup(StartupEventArgs e)
    {
        base.OnStartup(e);

        DispatcherUnhandledException += OnDispatcherUnhandledException;
        AppDomain.CurrentDomain.UnhandledException += (s, args) =>
        {
            _log.WriteException("AppDomain unhandled", args.ExceptionObject as Exception ?? new Exception(args.ExceptionObject?.ToString()));
            LogFatalError("AppDomain Unhandled", args.ExceptionObject);
        };
        TaskScheduler.UnobservedTaskException += (s, args) =>
        {
            _log.WriteException("Task unobserved", args.Exception);
            LogFatalError("Task Unobserved", args.Exception);
            args.SetObserved();
        };
        try
        {
            _singleInstanceMutex = CreateSingleInstanceMutex(out _ownsMutex);
        }
        catch (UnauthorizedAccessException)
        {
            // Held by an instance of another integrity level that this process may not open: it is running.
            _singleInstanceMutex = null;
            _ownsMutex = false;
        }
        if (!_ownsMutex && _singleInstanceMutex is not null && HasArgument(e.Args, "--elevated-restart"))
        {
            // Launched by the previous (non-elevated) instance, which is shutting down right now.
            // Wait for it to release the single-instance mutex instead of handing the launch back to it.
            try
            {
                _ownsMutex = _singleInstanceMutex.WaitOne(15000);
            }
            catch (AbandonedMutexException)
            {
                _ownsMutex = true;
            }

            _log.Write($"elevated restart: acquired single-instance mutex={_ownsMutex}");
        }

        if (!_ownsMutex)
        {
            string? commandToSend = ParseCommandLineCommand(e.Args);

            if (commandToSend != null)
            {
                bool sent = SendRemoteCommandAsync(commandToSend, timeoutMs: 1200).GetAwaiter().GetResult();
                if (sent)
                {
                    Shutdown(0);
                    return;
                }
            }

            if (HasArgument(e.Args, "--test-notify"))
            {
                try
                {
                    using var notifyHandle = EventWaitHandle.OpenExisting(TestNotifyEventName);
                    notifyHandle.Set();
                }
                catch (Exception ex)
                {
                    _log.WriteException("test notification signal", ex);
                }
                Shutdown(0);
                return;
            }

            // Hand the launch over to the instance that already owns the mutex. `--hidden` launches
            // (autostart) must not pop the panel, everything else does.
            BringExistingInstanceForward(requestExpand: !HasArgument(e.Args, "--hidden"));
            Shutdown(0);
            return;
        }

        // `--hidden` starts parked (autostart / background launch), `--expand` and `--toggle`
        // open the panel on launch, which is what the desktop shortcut asks for. `--collapse` on a
        // first launch means "start parked": the panel is not open yet, so there is nothing to collapse.
        bool startHidden = HasArgument(e.Args, "--hidden") || HasArgument(e.Args, "--collapse");
        bool forceExpand = HasArgument(e.Args, "--expand") || HasArgument(e.Args, "--toggle");
        bool startExpanded = forceExpand || (!startHidden && HostPreferences.LoadShowPanelOnLaunch());

        _log.Write($"startup args [{string.Join(' ', e.Args)}] startExpanded={startExpanded}");

        // The signal handle must exist before the first window is shown. It used to be created after
        // Show(), so a quick second launch (double-clicking the shortcut) found no handle, silently
        // gave up, and looked like "Canopy will not open".
        TryCreateExpandEvent();

        var mainWindow = new MainWindow(startExpanded: startExpanded);
        MainWindow = mainWindow;
        mainWindow.Show();

        StartExpandSignalListener(mainWindow);
        // Open/close requests are already folded into startExpanded. Replaying them would race the
        // first expand (`--toggle` collapsed the panel it had just opened), and tab/theme/notify
        // events posted before the bundle has loaded were silently dropped, so wait for the UI.
        string? startupCmd = ParseCommandLineCommand(e.Args);
        if (!string.IsNullOrWhiteSpace(startupCmd) && !IsOpenCloseCommand(startupCmd))
        {
            _ = mainWindow.Dispatcher.InvokeAsync(async () =>
            {
                await mainWindow.WaitForUiReadyAsync(TimeSpan.FromSeconds(15));
                ExecuteControlCommand(mainWindow, startupCmd);
            });
        }
    }

    private static bool IsOpenCloseCommand(string command) =>
        command.Equals("expand", StringComparison.OrdinalIgnoreCase) ||
        command.Equals("collapse", StringComparison.OrdinalIgnoreCase) ||
        command.Equals("toggle", StringComparison.OrdinalIgnoreCase);

    private static bool HasArgument(string[] args, string name) =>
        args.Any(arg => string.Equals(arg, name, StringComparison.OrdinalIgnoreCase));

    private static string? ParseCommandLineCommand(string[] args)
    {
        if (HasArgument(args, "--test-notify"))
        {
            return "notify:Canopy Reminder|Raindrop to Pill Capsule alert working seamlessly!";
        }
        if (HasArgument(args, "--collapse"))
        {
            return "collapse";
        }
        if (HasArgument(args, "--toggle"))
        {
            return "toggle";
        }
        if (HasArgument(args, "--expand"))
        {
            return "expand";
        }
        if (HasArgument(args, "--next-wallpaper"))
        {
            return "next-wallpaper";
        }

        int notifyIdx = Array.FindIndex(args, a => string.Equals(a, "--notify", StringComparison.OrdinalIgnoreCase));
        if (notifyIdx >= 0 && notifyIdx + 1 < args.Length)
        {
            string msg = args[notifyIdx + 1];
            string title = (notifyIdx + 2 < args.Length && !args[notifyIdx + 2].StartsWith("--", StringComparison.Ordinal)) ? args[notifyIdx + 2] : "Canopy Notification";
            return $"notify:{title}|{msg}";
        }

        int tabIdx = Array.FindIndex(args, a => string.Equals(a, "--tab", StringComparison.OrdinalIgnoreCase));
        if (tabIdx >= 0 && tabIdx + 1 < args.Length)
        {
            return $"tab:{args[tabIdx + 1]}";
        }

        int themeIdx = Array.FindIndex(args, a => string.Equals(a, "--theme", StringComparison.OrdinalIgnoreCase));
        if (themeIdx >= 0 && themeIdx + 1 < args.Length)
        {
            return $"theme:{args[themeIdx + 1]}";
        }

        int cmdIdx = Array.FindIndex(args, a => string.Equals(a, "--cmd", StringComparison.OrdinalIgnoreCase));
        if (cmdIdx >= 0 && cmdIdx + 1 < args.Length)
        {
            return args[cmdIdx + 1];
        }

        return null;
    }

    private void TryCreateExpandEvent()
    {
        try
        {
            _expandEvent = CreateSignalEvent(ExpandEventName);
            _testNotifyEvent = CreateSignalEvent(TestNotifyEventName);
        }
        catch (Exception ex)
        {
            _log.WriteException("expand event creation", ex);
        }
    }

    /// <summary>
    /// Signals the running instance to slide the panel down. Retries while the other instance is still
    /// starting up, then falls back to raising the existing panel window directly.
    /// </summary>
    private static void BringExistingInstanceForward(bool requestExpand)
    {
        if (!requestExpand)
        {
            return;
        }

        for (int attempt = 0; attempt < 25; attempt++)
        {
            try
            {
                using var existingEvent = EventWaitHandle.OpenExisting(ExpandEventName);
                existingEvent.Set();
                return;
            }
            catch (WaitHandleCannotBeOpenedException)
            {
                // The other instance has not created the handle yet; wait and try again.
                Thread.Sleep(100);
            }
            catch (Exception ex)
            {
                DiagnosticsLog.LogException("open the running Canopy", ex);
                break;
            }
        }

        // Last resort: the signal could not be delivered, so surface the existing panel window.
        foreach (Process process in Process.GetProcessesByName("Canopy"))
        {
            try
            {
                IntPtr hwnd = Win32.FindTopLevelWindow((uint)process.Id, "Canopy");
                if (hwnd == IntPtr.Zero)
                {
                    continue;
                }

                Win32.ShowWithoutActivating(hwnd);
                _ = Win32.SetForegroundWindow(hwnd);
                return;
            }
            catch
            {
                // Process exited mid-enumeration; nothing to recover.
            }
            finally
            {
                process.Dispose();
            }
        }
    }
    private void StartExpandSignalListener(MainWindow mainWindow)
    {
        try
        {
            _expandEvent ??= CreateSignalEvent(ExpandEventName);
            _testNotifyEvent ??= CreateSignalEvent(TestNotifyEventName);
            _ipcCts = new CancellationTokenSource();
            CancellationToken token = _ipcCts.Token;

            _listenerTask = Task.Run(() =>
            {
                while (!token.IsCancellationRequested)
                {
                    int index;
                    try
                    {
                        index = WaitHandle.WaitAny([_expandEvent, _testNotifyEvent, token.WaitHandle]);
                    }
                    catch (ObjectDisposedException)
                    {
                        break;
                    }
                    if (index == 0)
                    {
                        mainWindow.Dispatcher.InvokeAsync(mainWindow.ExpandWithPreviewGrace);
                    }
                    else if (index == 1)
                    {
                        mainWindow.Dispatcher.InvokeAsync(() =>
                        {
                            try
                            {
                                NotificationWindow.ShowNotification(
                                    "Canopy Reminder: Raindrop to Pill Capsule alert working seamlessly!",
                                    "Canopy Reminder");
                            }
                            catch (Exception ex)
                            {
                                LogFatalError("TestNotify IPC", ex);
                            }
                        });
                    }
                    else
                    {
                        break;
                    }
                }
            }, token);
            StartControlPipeServer(mainWindow, token);
        }
        catch (Exception ex)
        {
            _log.WriteException("expand signal listener", ex);
        }
    }
    public static async Task<bool> SendRemoteCommandAsync(string command, int timeoutMs = 800)
    {
        try
        {
            // OnStartup blocks on this task from the UI thread, so no continuation may be marshalled
            // back to the dispatcher: ConnectAsync completes on the thread pool, and resuming on the
            // captured DispatcherSynchronizationContext deadlocked every second launch.
            using var client = new NamedPipeClientStream(".", ControlPipeName, PipeDirection.Out);
            await client.ConnectAsync(timeoutMs).ConfigureAwait(false);
            using var writer = new StreamWriter(client) { AutoFlush = true };
            await writer.WriteLineAsync(command).ConfigureAwait(false);
            return true;
        }
        catch (Exception ex)
        {
            DiagnosticsLog.LogException($"send '{command}' to the running Canopy", ex);
            return false;
        }
    }

    private void StartControlPipeServer(MainWindow mainWindow, CancellationToken token)
    {
        _ = Task.Run(async () =>
        {
            while (!token.IsCancellationRequested)
            {
                try
                {
                    using var server = new NamedPipeServerStream(
                        ControlPipeName,
                        PipeDirection.In,
                        NamedPipeServerStream.MaxAllowedServerInstances,
                        PipeTransmissionMode.Byte,
                        PipeOptions.Asynchronous | PipeOptions.CurrentUserOnly);
                    await server.WaitForConnectionAsync(token);
                    using var reader = new StreamReader(server);
                    // A client that connects but never writes must not park the only listener forever.
                    using var readCts = CancellationTokenSource.CreateLinkedTokenSource(token);
                    readCts.CancelAfter(TimeSpan.FromSeconds(2));
                    string? line = await reader.ReadLineAsync(readCts.Token);
                    if (!string.IsNullOrWhiteSpace(line))
                    {
                        _ = mainWindow.Dispatcher.InvokeAsync(() => ExecuteControlCommand(mainWindow, line));
                    }
                }
                catch (OperationCanceledException) when (token.IsCancellationRequested)
                {
                    break;
                }
                catch (OperationCanceledException)
                {
                    _log.Write("ControlPipeServer: client connected but sent no command within 2s");
                }
                catch (Exception ex)
                {
                    _log.WriteException("ControlPipeServer", ex);
                    try
                    {
                        await Task.Delay(250, token);
                    }
                    catch (OperationCanceledException)
                    {
                        break;
                    }
                }
            }
        }, token);
    }

    private static void ExecuteControlCommand(MainWindow mainWindow, string command)
    {
        string cmd = command.Trim();
        if (cmd.Equals("expand", StringComparison.OrdinalIgnoreCase))
        {
            mainWindow.ExpandWithPreviewGrace();
        }
        else if (cmd.Equals("collapse", StringComparison.OrdinalIgnoreCase))
        {
            mainWindow.CollapsePanel();
        }
        else if (cmd.Equals("toggle", StringComparison.OrdinalIgnoreCase))
        {
            mainWindow.TogglePanel();
        }
        else if (cmd.StartsWith("notify:", StringComparison.OrdinalIgnoreCase))
        {
            string payload = cmd.Substring(7);
            string[] parts = payload.Split('|', 2);
            string title = parts.Length > 1 ? parts[0] : "Canopy Notification";
            string msg = parts.Length > 1 ? parts[1] : parts[0];
            mainWindow.TriggerNotification(msg, title);
        }
        else if (cmd.StartsWith("tab:", StringComparison.OrdinalIgnoreCase))
        {
            string tab = cmd.Substring(4).Trim();
            mainWindow.NavigateTab(tab);
        }
        else if (cmd.Equals("next-wallpaper", StringComparison.OrdinalIgnoreCase))
        {
            _ = mainWindow.NextWallpaperAsync();
        }
        else if (cmd.StartsWith("theme:", StringComparison.OrdinalIgnoreCase))
        {
            string theme = cmd.Substring(6).Trim();
            mainWindow.SetTheme(theme);
        }
        else if (cmd.Equals("media-play-pause", StringComparison.OrdinalIgnoreCase) || cmd.Equals("media-play", StringComparison.OrdinalIgnoreCase))
        {
            _ = mainWindow.MediaPlayPauseAsync();
        }
        else if (cmd.Equals("media-next", StringComparison.OrdinalIgnoreCase))
        {
            _ = mainWindow.MediaNextAsync();
        }
        else if (cmd.Equals("media-prev", StringComparison.OrdinalIgnoreCase))
        {
            _ = mainWindow.MediaPrevAsync();
        }
        else
        {
            DiagnosticsLog.Log($"unknown control command '{cmd}'");
        }
    }

    private void OnDispatcherUnhandledException(object sender, DispatcherUnhandledExceptionEventArgs e)
    {
        _log.WriteException("dispatcher unhandled", e.Exception);
        LogFatalError("Dispatcher Unhandled", e.Exception);
        e.Handled = true;
        if (MainWindow is null)
        {
            // Startup failed before the panel existed: nothing can recover, and staying alive would keep
            // the single-instance mutex held by a process with no UI.
            Shutdown(1);
        }
    }

    private const long MaxErrorLogBytes = 1024 * 1024;
    private static readonly object ErrorLogLock = new();

    private static void LogFatalError(string category, object? exceptionObject)
    {
        try
        {
            string dir = System.IO.Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "Canopy");
            string path = System.IO.Path.Combine(dir, "error.log");
            lock (ErrorLogLock)
            {
                System.IO.Directory.CreateDirectory(dir);
                var info = new System.IO.FileInfo(path);
                if (info.Exists && info.Length > MaxErrorLogBytes)
                {
                    System.IO.File.Delete(path);
                }

                System.IO.File.AppendAllText(path, $"[{DateTime.Now:O}] [{category}] {exceptionObject}\r\n");
            }
        }
        catch (Exception ex)
        {
            // This is the last-resort log itself; the diagnostics log is the only place left to say so.
            DiagnosticsLog.LogException("write error.log", ex);
        }
    }

    protected override void OnExit(ExitEventArgs e)
    {
        _ipcCts?.Cancel();
        try
        {
            // The listener threads wait on the handles disposed below; let them observe the cancellation first.
            _listenerTask?.Wait(500);
        }
        catch (Exception)
        {
            // Cancelled or faulted listener: nothing left to wait for.
        }

        _ipcCts?.Dispose();
        _expandEvent?.Dispose();
        _testNotifyEvent?.Dispose();

        if (_singleInstanceMutex is not null)
        {
            if (_ownsMutex)
            {
                try
                {
                    _singleInstanceMutex.ReleaseMutex();
                }
                catch
                {
                    // Ignore release exceptions on shutdown
                }
            }

            _singleInstanceMutex.Dispose();
            _singleInstanceMutex = null;
        }

        base.OnExit(e);
    }
}
