using System.Diagnostics;
using System.IO;
using System.Net.Http;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Management;
using System.Windows.Threading;
using Canopy.Interop;
using Canopy.Services;
using Microsoft.Web.WebView2.Core;
using Microsoft.Win32;
using Windows.Networking.NetworkOperators;

namespace Canopy;

public partial class MainWindow : Window
{
    private const int HotkeyIdToggle = 9001;

    // Configurable top-screen trigger & debounce settings
    private const int MinTriggerWidthPx = 400;
    private const int DefaultTriggerWidthPx = 950;
    private const int DefaultTriggerHeightPx = 8;
    private int _topTriggerWidthPx = 950;
    private int _topTriggerHeightPx = 14;
    private int _topTriggerDelayMs = 0;
    private int _hideDebounceMs = 200;
    private DateTime _hoverEnteredTriggerUtc = DateTime.MinValue;

    private Win32.NOTIFYICONDATAW _trayData;
    private bool _trayIconCreated;
    private System.Drawing.Icon? _trayIconObj;
    private readonly AudioController _audioController;
    private readonly SystemMonitorService _systemMonitorService;
    private readonly FpsService _fpsService = new();
    private readonly WallpaperService _wallpaperService;
    private readonly SmtcMediaController _mediaController;
    private readonly AudioSessionController _audioSessions;
    private readonly DesktopWallpaperController _desktopWallpaper;
    private readonly DiagnosticsLog _log = new();
    private static readonly string SettingsJsonPath = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        "Canopy",
        "settings.json");
    private static readonly JsonSerializerOptions IndentedJsonOptions = new() { WriteIndented = true };
    private static readonly SemaphoreSlim _settingsFileLock = new(1, 1);

    private readonly DispatcherTimer _cursorPollTimer;
    private readonly DispatcherTimer _hideDebounceTimer;

    private IntPtr _hwnd;
    private HwndSource? _hwndSource;
    private bool _isExpanded;
    private Win32.RECT _expandedMonitor;
    private Win32.RECT _lastProbedMonitor;
    private bool _webViewReady;
    private bool _isRecreatingWebView;
    private int _browserRestarts;
    private DateTime _browserRestartWindowStart = DateTime.MinValue;
    private bool _dialogOpen;
    private int _updateInProgress;
    private volatile bool _sessionLocked;
    // Completed by the page's first full settings push; a hidden start must not suspend before it.
    private readonly TaskCompletionSource _hostConfigReceivedTcs = new(TaskCreationOptions.RunContinuationsAsynchronously);

    /// <summary>
    /// Origin for album art and mascot images. It must not have a folder mapping: WebView2 never
    /// raises WebResourceRequested for a mapped virtual host.
    /// </summary>
    private const string MediaOrigin = "https://canopy-media.local";
    // Completed on the first successful WebView navigation; lets startup commands wait for the bundle.
    private readonly TaskCompletionSource _uiReadyTcs = new(TaskCreationOptions.RunContinuationsAsynchronously);
    private readonly bool _startExpanded;
    private volatile bool _isSuspending;
    private CancellationTokenSource? _suspendCts;
    private volatile bool _isResizingWindow;
    private DateTime _ignoreAutoHideUntilUtc = DateTime.MinValue;
    private bool _topHoverTriggerEnabled = true;
    private bool _fullscreenAppActive;
    private int _fullscreenProbeCounter;

    // Dynamic-Island resident pill: with the Island UI style the closed panel stays on screen as a
    // small pill (window clipped to it, so the rest is click-through) instead of parking off-screen.
    private readonly DispatcherTimer _pillRegionTimer;
    private bool _islandPillEnabled;
    private bool _pillResident;
    private CssRect _pillCssRect = new(297.0, 10.0, 256.0, 40.0);
    private const double PillPadXCss = 8.0;
    private const double PillPadYCss = 4.0;
    private const int PillRegionSettleMs = 520;

    /// <summary>Rectangle in CSS pixels of the 850-wide web viewport, as reported by the Island page.</summary>
    private readonly record struct CssRect(double X, double Y, double W, double H);

    // Host-owned settings, pushed from the UI through set_host_config.
    private bool _animationsEnabled = true;
    private int _animationDurationMs = 280;
    private bool _pauseInFullscreen = true;
    private bool _pauseInPresentation = true;
    private bool _quietHoursEnabled;
    private bool _dndEnabled;
    private string _quietHoursStart = "22:00";
    private string _quietHoursEnd = "07:00";
    private string _panelAnchor = "top-center";
    private string _panelMonitorMode = "cursor";
    private string _triggerMonitorScope = "all";
    private bool _placingWindow;
    private bool _suspendWhenClosed = true;
    private bool _showPanelOnLaunch = true;
    private string _hotkey = "Win+`";
    private string? _currentThemeAccent;
    private string? _currentThemeBg;

    // Host-owned reminder scheduling: the renderer is suspended while the panel is parked, so
    // calendar alerts have to be timed natively to slide the panel down on their own.
    private readonly DispatcherTimer _reminderTimer;
    private const double MinTimerAlertWaitMs = 20;
    private const double MaxTimerAlertWaitMs = 30_000;
    private readonly TimerAlerts _timerAlerts = new();
    private readonly DispatcherTimer _timerAlertTimer;
    private readonly DispatcherTimer _notificationCollapseTimer;
    private bool _slideshowShuffle;
    private readonly ReminderSchedule _reminders = new(
        Path.Combine(Path.GetDirectoryName(SettingsJsonPath)!, "reminder-state.json"), DateTime.Now);
    private bool _notificationVisible;
    private bool _caffeineEnabled;
    private long _lastNotificationTick;
    private bool _terminalEnabled;
    private static readonly char[] ChecksumLineSeparators = ['\r', '\n'];
    private static readonly char[] ChecksumSpaceSeparators = [' ', '\t'];
    private static readonly string[] BluetoothDeviceProperties = ["System.Devices.Aep.IsConnected", "System.Devices.Aep.Bluetooth.Le.IsConnectable"];
    private static List<string>? s_cachedWifiProfiles;
    private static long s_lastWifiProfilesTicks;
    /// <summary>
    /// Process names that must never be treated as a full-screen game. Chromium-family browsers
    /// composite through Direct3D, so the shell reports QUNS_RUNNING_D3D_FULL_SCREEN for an F11
    /// full-screen browser as well; without this list the hover trigger looks dead while a browser
    /// is full-screen. Windows shell surfaces are excluded for the same reason.
    /// </summary>
    internal static readonly HashSet<string> NonGameProcessNames = new(StringComparer.OrdinalIgnoreCase)
    {
        // Browsers
        "brave", "chrome", "msedge", "msedgewebview2", "firefox", "opera", "opera_gx", "vivaldi",
        "iexplore", "librewolf", "floorp", "waterfox", "zen", "arc", "thorium", "tor browser",
        // Chat, Media & Desktop Apps (Electron / Chromium D3D composited)
        "Discord", "DiscordPTB", "DiscordCanary", "Vesktop", "Slack", "Teams", "ms-teams",
        "Spotify", "Code", "Cursor", "Notion", "Obsidian", "obs64", "obs32", "steamwebhelper",
        "explorer", "ApplicationFrameHost", "SearchHost", "ShellExperienceHost",
        "StartMenuExperienceHost", "TextInputHost", "Canopy", "dwm", "powershell", "pwsh", "cmd",
        "WindowsTerminal", "OpenConsole", "conhost", "taskmgr",
    };

    // VSync-locked physical pixel slide animation state
    private readonly Stopwatch _slideStopwatch = new();
    private int _slidePhysicalX;
    private int _slideWidth;
    private int _slideHeight;
    private int _slideFromPhysicalY;
    private int _slideToPhysicalY;
    private int _slideDurationMs;
    private bool _slideTargetExpanded;
    private bool _isSlideRenderingHooked;

    public MainWindow(bool startExpanded = true)
    {
        _startExpanded = startExpanded;
        InitializeComponent();

        _audioController = new AudioController();
        _systemMonitorService = new SystemMonitorService();
        _wallpaperService = new WallpaperService();
        _mediaController = new SmtcMediaController();
        _audioSessions = new AudioSessionController();
        _desktopWallpaper = new DesktopWallpaperController();

        _audioController.VolumeStateChanged += OnMasterVolumeChanged;
        _audioController.DevicesChanged += OnAudioDevicesChanged;

        _cursorPollTimer = new DispatcherTimer(DispatcherPriority.Input)
        {
            Interval = TimeSpan.FromMilliseconds(25)
        };
        _cursorPollTimer.Tick += OnCursorPollTick;

        _hideDebounceTimer = new DispatcherTimer(DispatcherPriority.Normal)
        {
            Interval = TimeSpan.FromMilliseconds(_hideDebounceMs)
        };
        _hideDebounceTimer.Tick += OnHideDebounceTimerTick;

        // The close morph of the Island page takes ~0.5s; the window keeps its full region until it
        // has settled so the shrinking island is not clipped mid-animation.
        _pillRegionTimer = new DispatcherTimer(DispatcherPriority.Normal)
        {
            Interval = TimeSpan.FromMilliseconds(PillRegionSettleMs)
        };
        _pillRegionTimer.Tick += (_, _) =>
        {
            _pillRegionTimer.Stop();
            if (_pillResident && !_isExpanded)
            {
                ApplyPillRegion();
            }
        };
        _islandPillEnabled = HostPreferences.LoadIslandPill();

        // Reminder watchdog runs for the lifetime of the tray-resident process so alerts still fire
        // while the panel is parked off-screen.
        _reminderTimer = new DispatcherTimer(DispatcherPriority.Background)
        {
            Interval = TimeSpan.FromSeconds(20)
        };
        _reminderTimer.Tick += (_, _) => CheckDueReminders();
        _reminderTimer.Start();
        _timerAlertTimer = new DispatcherTimer(DispatcherPriority.Normal);
        _timerAlertTimer.Tick += (_, _) =>
        {
            ShowDueTimerAlert();
            ArmTimerAlert();
        };
        SystemEvents.SessionSwitch += OnSessionSwitch;

        _notificationCollapseTimer = new DispatcherTimer(DispatcherPriority.Normal)
        {
            Interval = TimeSpan.FromSeconds(7.5)
        };
        _notificationCollapseTimer.Tick += (_, _) =>
        {
            _notificationCollapseTimer.Stop();
            _notificationVisible = false;
        };



        _log.Write("MainWindow constructed");
    }

    private void OnWindowSourceInitialized(object? sender, EventArgs e)
    {
        _hwnd = new WindowInteropHelper(this).Handle;
        _hwndSource = HwndSource.FromHwnd(_hwnd);
        _hwndSource?.AddHook(WndProc);
        // Clip the physical HWND so the bottom corners are rounded without any rectangular bleed.
        Win32.DisableWindowClassBackgroundBrush(_hwnd);
        Win32.DisableNativeWindowFrameAndShadow(_hwnd);
        ApplyRoundedRegionForCurrentDpi();

        // Apply WS_EX_TOOLWINDOW without WS_EX_LAYERED so WebView2 receives all clicks natively
        Win32.SetClickThrough(_hwnd, clickThrough: false);

        ApplyHotkeyFromSettings();

        InitializeTrayIcon();

        Win32.RECT panelMonitor = GetPanelMonitor();
        PositionWindowAtTopCenter(panelMonitor, offscreen: !_startExpanded);
        _log.Write($"Source initialized; panel monitor {panelMonitor.Left},{panelMonitor.Top} {panelMonitor.Width}x{panelMonitor.Height}");
    }

    private const double BaseDesignWidth = 850.0;
    private const double BaseDesignHeight = 430.0;
    private double _customWidth = BaseDesignWidth;
    private double _customHeight = BaseDesignHeight;

    /// <summary>
    /// Resolves the true DPI scale and balanced physical pixel dimensions for the panel.
    /// Preserves the native 850x430 aspect ratio while capping height to at most 48% of the monitor height,
    /// keeping the drop-down sleek and non-intrusive on all displays (e.g. 1080p @ 150% scaling).
    /// </summary>
    private (double scaleX, double scaleY, int physicalWidth, int physicalHeight) GetDpiScaleAndPhysicalSize(Win32.RECT monitor)
    {
        double scaleX = 1.0;
        double scaleY = 1.0;

        if (_hwnd != IntPtr.Zero)
        {
            // The target monitor's scale, not the window's: the window may still be on another monitor.
            uint dpi = Win32.GetDpiForMonitorBounds(monitor);
            if (dpi == 0) dpi = Win32.GetDpiForWindow(_hwnd);
            if (dpi > 0)
            {
                scaleX = dpi / 96.0;
                scaleY = dpi / 96.0;
            }
        }

        if (scaleX <= 0.0 || scaleY <= 0.0)
        {
            try
            {
                DpiScale dpi = VisualTreeHelper.GetDpi(this);
                if (dpi.DpiScaleX > 0) scaleX = dpi.DpiScaleX;
                if (dpi.DpiScaleY > 0) scaleY = dpi.DpiScaleY;
            }
            catch (Exception ex)
            {
                _log.WriteException("GetDpiScaleVisualTree", ex);
            }
        }

        int targetPhysicalHeight = (int)Math.Round(_customHeight * scaleY);

        // Cap to 48% of monitor height so the panel never dominates the screen at high DPI scaling
        if (monitor.Height > 0)
        {
            int maxPhysicalHeight = (int)Math.Round(monitor.Height * 0.48);
            if (targetPhysicalHeight > maxPhysicalHeight)
                targetPhysicalHeight = maxPhysicalHeight;
        }

        // Preserve aspect ratio after any height clamping
        int targetPhysicalWidth = (int)Math.Round(targetPhysicalHeight * (_customWidth / _customHeight));
        return (scaleX, scaleY, targetPhysicalWidth, targetPhysicalHeight);
    }

    /// <summary>
    /// Programmatically synchronizes WebView2 zoom with the physical panel dimensions so the 850x430
    /// layout renders smoothly with zero cropping and crisp typography.
    /// </summary>
    private void ApplyAdaptiveZoom(Win32.RECT monitor)
    {
        if (!_webViewReady || ShellWebView.CoreWebView2 is null)
            return;

        var (scaleX, _, physicalWidth, _) = GetDpiScaleAndPhysicalSize(monitor);
        if (scaleX > 0 && physicalWidth > 0)
        {
            double targetZoom = (double)physicalWidth / (scaleX * BaseDesignWidth);
            targetZoom = Math.Clamp(targetZoom, 0.4, 2.0);
            try
            {
                ShellWebView.ZoomFactor = targetZoom;
            }
            catch (Exception ex)
            {
                _log.WriteException("zoom factor", ex);
            }
        }
    }

    /// <summary>
    /// SetWindowRgn works in physical pixels, so the DIP window size must be scaled first or the
    /// panel's right/bottom edge is clipped on any monitor that is not at 100%.
    /// </summary>
    private void ApplyRoundedRegionForCurrentDpi()
    {
        if (_hwnd == IntPtr.Zero)
        {
            return;
        }

        Win32.RECT panelMonitor = GetPanelMonitor();

        if (_pillResident && !_isExpanded && !_pillRegionTimer.IsEnabled)
        {
            ApplyPillRegion();
            ApplyAdaptiveZoom(panelMonitor);
            return;
        }

        var (scaleX, scaleY, physicalWidth, physicalHeight) = GetDpiScaleAndPhysicalSize(panelMonitor);
        double targetZoom = physicalWidth > 0 ? (double)physicalWidth / (scaleX * BaseDesignWidth) : 1.0;
        int cornerRadius = (int)Math.Round(24.0 * scaleY * targetZoom);

        // Clip HWND bottom corners to eliminate external DWM frame border artifact
        Win32.ApplyWindowRoundedRegion(_hwnd, physicalWidth, physicalHeight, cornerRadius);
        ApplyAdaptiveZoom(panelMonitor);
    }

    public void SetCustomWindowSize(double width, double height)
    {
        Dispatcher.Invoke(() =>
        {
            double targetW = Math.Clamp(width, 700.0, 1600.0);
            double targetH = Math.Clamp(height, 360.0, 900.0);
            if (Math.Abs(_customWidth - targetW) < 0.5 && Math.Abs(_customHeight - targetH) < 0.5)
            {
                return;
            }

            _customWidth = targetW;
            _customHeight = targetH;
            Width = _customWidth;
            Height = _customHeight;
            Win32.RECT panelMonitor = GetPanelMonitor();
            PositionWindowAtTopCenter(panelMonitor, offscreen: !IsOnScreen);
            ApplyRoundedRegionForCurrentDpi();
        });
    }

    private async void OnWindowLoaded(object sender, RoutedEventArgs e)
    {
        await InitializeWebViewAsync();
        _cursorPollTimer.Start();

        if (_startExpanded)
        {
            ExpandWithPreviewGrace();
        }
        else if (_isExpanded)
        {
            // Opened by hotkey, tray or a second launch while WebView2 was still loading.
        }
        else if (PillModeActive)
        {
            // Island keeps its pill on screen from launch; the page re-syncs its open state once mounted.
            ReconcilePill();
        }
        else
        {
            // Initial state is parked/collapsed: pause background polling and suspend webview
            _audioController.PauseCapture();
            _audioSessions.Pause();
            _systemMonitorService.Pause();
            // Hotkey, quiet hours and reminders only reach the host from the page, so let it push them
            // before it is frozen; reminders follow the settings push by a render or two.
            await Task.WhenAny(_hostConfigReceivedTcs.Task, Task.Delay(TimeSpan.FromSeconds(15)));
            await Task.Delay(1000);
            if (!IsOnScreen)
                await SuspendWebViewAsync();
        }
    }

    /// <summary>Tray and palette "reload": rebuilds the control when its browser process is gone.</summary>
    private void ReloadInterface()
    {
        if (_webViewReady)
        {
            ShellWebView.CoreWebView2?.Reload();
        }
        else
        {
            _browserRestarts = 0;
            _ = RecreateWebViewAsync();
        }
    }

    /// <summary>
    /// Replaces the WebView2 control. A browser-process exit closes the old one for good: it can
    /// neither be reloaded nor initialized again.
    /// </summary>
    private async Task RecreateWebViewAsync()
    {
        if (_isRecreatingWebView)
        {
            return;
        }

        // Crash-loop guard: at most 3 rebuilds per 5 minutes; the tray's reload item resets it.
        DateTime nowUtc = DateTime.UtcNow;
        if (nowUtc - _browserRestartWindowStart > TimeSpan.FromMinutes(5))
        {
            _browserRestartWindowStart = nowUtc;
            _browserRestarts = 0;
        }
        if (++_browserRestarts > 3)
        {
            _log.Write("WebView2 browser process keeps exiting; not rebuilding again");
            return;
        }

        _isRecreatingWebView = true;
        try
        {
            await Task.Delay(300);
            var dead = ShellWebView;
            ShellHost.Children.Remove(dead);
            try
            {
                dead.Dispose();
            }
            catch (Exception ex)
            {
                _log.WriteException("dispose dead webview", ex);
            }

            ShellWebView = new Microsoft.Web.WebView2.Wpf.WebView2
            {
                HorizontalAlignment = HorizontalAlignment.Stretch,
                VerticalAlignment = VerticalAlignment.Stretch,
                DefaultBackgroundColor = System.Drawing.Color.Transparent,
            };
            ShellHost.Children.Add(ShellWebView);
            await InitializeWebViewAsync();
            _log.Write("webview rebuilt after browser process exit");
        }
        catch (Exception ex)
        {
            _log.WriteException("webview rebuild", ex);
        }
        finally
        {
            _isRecreatingWebView = false;
        }

        if (_webViewReady && !IsOnScreen)
        {
            await SuspendWebViewAsync();
        }
    }

    private async Task InitializeWebViewAsync()
    {
        try
        {
            string userDataFolder = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "Canopy",
                // WebView2 cannot reliably share a user-data folder between elevated and normal processes.
                Win32.IsProcessElevated() ? "WebView2Data-admin" : "WebView2Data");

            var envOptions = new CoreWebView2EnvironmentOptions(
                "--disable-background-networking --disable-component-update --disable-extensions --disable-sync --disable-default-apps --disable-features=HardwareMediaKeyHandling,MediaSessionService,Translate,msWebOOUI,msPdfOOUI");
            CoreWebView2Environment env = await CoreWebView2Environment.CreateAsync(null, userDataFolder, envOptions);
            await ShellWebView.EnsureCoreWebView2Async(env);
            ShellWebView.DefaultBackgroundColor = System.Drawing.Color.FromArgb(0, 0, 0, 0);

            CoreWebView2 core = ShellWebView.CoreWebView2;
#if !DEBUG
            core.Settings.AreDevToolsEnabled = false;
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.Settings.AreBrowserAcceleratorKeysEnabled = false;
            core.Settings.IsZoomControlEnabled = false;
            core.Settings.IsStatusBarEnabled = false;
#else
            core.Settings.AreDevToolsEnabled = true;
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.Settings.AreBrowserAcceleratorKeysEnabled = true;
            core.Settings.IsZoomControlEnabled = false;
            core.Settings.IsStatusBarEnabled = false;
#endif
            core.Settings.AreHostObjectsAllowed = false;
            core.Settings.IsGeneralAutofillEnabled = false;
            core.Settings.IsPasswordAutosaveEnabled = false;
            // Inject native bridge before React bundle executes
            const string bridgeInitScript = """
                (() => {
                  const pending = new Map();
                  let seq = 1;
                  window.chrome.webview.addEventListener('message', (e) => {
                    const msg = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
                    if (msg && msg.type === 'rpc-response' && pending.has(msg.id)) {
                      const { resolve, reject } = pending.get(msg.id);
                      pending.delete(msg.id);
                      if (msg.error) reject(new Error(msg.error));
                      else resolve(msg.result);
                    } else if (msg && msg.type === 'event') {
                      window.dispatchEvent(new CustomEvent(msg.name, { detail: msg.payload }));
                    }
                  });
                  window.__CANOPY_BRIDGE__ = {
                    invoke(cmd, args = {}) {
                      return new Promise((resolve, reject) => {
                        const id = seq++;
                        // These wait for the user (a file dialog) or a large download.
                        const unbounded = cmd.startsWith('pick_') || cmd === 'export_settings' || cmd === 'apply_update';
                        const timer = unbounded ? undefined : setTimeout(() => {
                          if (pending.has(id)) {
                            pending.delete(id);
                            reject(new Error(`RPC timeout: ${cmd}`));
                          }
                        }, 20000);
                        pending.set(id, {
                          resolve: (res) => { clearTimeout(timer); resolve(res); },
                          reject: (err) => { clearTimeout(timer); reject(err); }
                        });
                        window.chrome.webview.postMessage(JSON.stringify({ id, cmd, args }));
                      });
                    }
                  };
                  window.__CAELESTIA_BRIDGE__ = window.__CANOPY_BRIDGE__;
                })();
                """;
            await core.AddScriptToExecuteOnDocumentCreatedAsync(bridgeInitScript);
            core.WebMessageReceived += OnWebMessageReceived;

            string distDir = ResolveDistDirectory();
            core.SetVirtualHostNameToFolderMapping(
                "canopy.local",
                distDir,
                CoreWebView2HostResourceAccessKind.DenyCors);
            string thumbsDir = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "Canopy",
                "thumbnails");
            try { Directory.CreateDirectory(thumbsDir); } catch (Exception ex) { _ = ex; }
            core.SetVirtualHostNameToFolderMapping(
                "canopy-thumbs.local",
                thumbsDir,
                CoreWebView2HostResourceAccessKind.Allow);
            string mascotDir = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "Canopy",
                "mascot");
            try { Directory.CreateDirectory(mascotDir); } catch (Exception ex) { _ = ex; }

            // The page reads pixels from these images for its accent colours, which needs the CORS header.
            core.AddWebResourceRequestedFilter($"{MediaOrigin}/*", CoreWebView2WebResourceContext.All);
            core.WebResourceRequested += (sender, args) =>
            {
                try
                {
                    var uri = new Uri(args.Request.Uri);
                    if (uri.AbsolutePath.Equals("/art/current", StringComparison.OrdinalIgnoreCase))
                    {
                        // Album art is served by URL instead of being inlined as a multi-megabyte data URL
                        // in every media poll; the ?v= version makes it cacheable until the track changes.
                        ArtworkImage? art = _mediaController.CurrentArtwork;
                        if (art is not null)
                        {
                            args.Response = core.Environment.CreateWebResourceResponse(
                                new MemoryStream(art.Bytes, writable: false),
                                200,
                                "OK",
                                $"Content-Type: {art.Mime}\r\nCache-Control: private, max-age=31536000, immutable\r\nAccess-Control-Allow-Origin: *\r\nX-Content-Type-Options: nosniff");
                        }
                        else
                        {
                            args.Response = core.Environment.CreateWebResourceResponse(null, 404, "Not Found", "Cache-Control: no-store");
                        }
                    }
                    else if (uri.AbsolutePath.StartsWith("/mascot/", StringComparison.OrdinalIgnoreCase))
                    {
                        string filename = Path.GetFileName(uri.LocalPath);
                        string mascotPath = Path.Combine(mascotDir, filename);
                        if (File.Exists(mascotPath))
                        {
                            byte[] bytes = File.ReadAllBytes(mascotPath);
                            var ms = new MemoryStream(bytes);
                            string ext = Path.GetExtension(filename).ToLowerInvariant();
                            string contentType = ext switch
                            {
                                ".gif" => "image/gif",
                                ".webp" => "image/webp",
                                ".png" => "image/png",
                                ".jpg" or ".jpeg" => "image/jpeg",
                                _ => "application/octet-stream"
                            };
                            args.Response = core.Environment.CreateWebResourceResponse(
                                ms,
                                200,
                                "OK",
                                $"Content-Type: {contentType}\r\nCache-Control: no-store, no-cache, must-revalidate\r\nAccess-Control-Allow-Origin: *\r\nX-Content-Type-Options: nosniff");
                        }
                    }

                    // Anything unanswered would go to DNS for a host that does not exist.
                    args.Response ??= core.Environment.CreateWebResourceResponse(null, 404, "Not Found", "Cache-Control: no-store");
                }
                catch (Exception ex)
                {
                    _log.WriteException("WebResourceRequested", ex);
                }
            };

            core.NavigationStarting += (_, args) =>
            {
                if (!IsTrustedCanopyUri(args.Uri))
                {
                    args.Cancel = true;
                    _log.Write($"rejected WebView navigation to untrusted URI '{args.Uri}'");
                }
            };
            core.FrameNavigationStarting += (_, args) =>
            {
                if (!IsTrustedCanopyUri(args.Uri))
                {
                    args.Cancel = true;
                    _log.Write($"rejected WebView frame navigation to untrusted URI '{args.Uri}'");
                }
            };
            core.NewWindowRequested += (_, args) => args.Handled = true;
            // The page needs no camera, microphone, geolocation (weather uses IP lookup) or clipboard
            // prompts, and nothing should ever be downloaded through the shell.
            core.PermissionRequested += (_, args) => args.State = CoreWebView2PermissionState.Deny;
            core.DownloadStarting += (_, args) => args.Cancel = true;

            int renderFailures = 0;
            DateTime renderFailureWindowStart = DateTime.UtcNow;
            core.ProcessFailed += (_, args) =>
            {
                _log.Write($"WebView2 ProcessFailed: kind={args.ProcessFailedKind}, reason={args.Reason}");
                if (args.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited)
                {
                    _webViewReady = false;
                    _ = Dispatcher.InvokeAsync(RecreateWebViewAsync);
                    return;
                }

                // Only a dead or hung renderer can be recovered by reloading.
                if (args.ProcessFailedKind is not (CoreWebView2ProcessFailedKind.RenderProcessExited
                    or CoreWebView2ProcessFailedKind.RenderProcessUnresponsive))
                {
                    return;
                }

                // Crash-loop guard: at most 3 reloads per minute.
                DateTime nowUtc = DateTime.UtcNow;
                if (nowUtc - renderFailureWindowStart > TimeSpan.FromMinutes(1))
                {
                    renderFailureWindowStart = nowUtc;
                    renderFailures = 0;
                }

                if (++renderFailures > 3)
                {
                    _log.Write("WebView2 renderer keeps failing; not reloading again this minute");
                    return;
                }

                _ = Dispatcher.InvokeAsync(async () =>
                {
                    await Task.Delay(300);
                    try
                    {
                        ShellWebView.CoreWebView2?.Reload();
                    }
                    catch (Exception reloadEx)
                    {
                        _log.WriteException("WebViewProcessFailedReload", reloadEx);
                    }
                });
            };

            core.NavigationCompleted += (_, navArgs) =>
            {
                ApplyAdaptiveZoom(GetPanelMonitor());
                if (navArgs.IsSuccess && _uiReadyTcs.TrySetResult() && _isExpanded)
                {
                    // The panel was already open while the page loaded.
                    _ = Dispatcher.InvokeAsync(async () =>
                    {
                        await WaitForUiReadyAsync(TimeSpan.Zero);
                        if (_isExpanded)
                            FlushDeferredEvents();
                    });
                }
            };

            string indexHtmlPath = Path.Combine(distDir, "index.html");
            long bundleTicks = File.Exists(indexHtmlPath) ? File.GetLastWriteTimeUtc(indexHtmlPath).Ticks : DateTime.UtcNow.Ticks;
            core.Navigate($"https://canopy.local/index.html?v={bundleTicks}");
            _webViewReady = true;
            ApplyAdaptiveZoom(GetPanelMonitor());
        }
        catch (WebView2RuntimeNotFoundException ex)
        {
            // The MSI, portable zip and winget installs do not bring the runtime with them.
            _log.WriteException("webview runtime missing", ex);
            var answer = MessageBox.Show(
                "Canopy needs the Microsoft Edge WebView2 Runtime, which this PC does not have.\n\nDownload it from Microsoft now? Run the downloaded file, then start Canopy again.",
                "Canopy - WebView2 Runtime required",
                MessageBoxButton.YesNo,
                MessageBoxImage.Warning);
            if (answer == MessageBoxResult.Yes)
                _ = SystemMonitorService.LaunchApp("https://go.microsoft.com/fwlink/p/?LinkId=2124703");
            Application.Current.Shutdown();
        }
        catch (Exception ex)
        {
            _log.WriteException("webview init", ex);
            try
            {
                File.AppendAllText(
                    Path.Combine(AppContext.BaseDirectory, "error.log"),
                    $"[{DateTime.Now:O}] WebView2 init error: {ex}\r\n");
            }
            catch (Exception logEx)
            {
                _log.WriteException("WebViewInitErrorLog", logEx);
            }

            MessageBox.Show(
                $"Canopy encountered an error while starting its UI engine:\n\n{ex.Message}\n\nIf you opened Canopy from inside a zip file, extract the whole zip first.",
                "Canopy - UI Engine Initialization Error",
                MessageBoxButton.OK,
                MessageBoxImage.Error);
        }
    }

    /// <summary>
    /// Waits until the React bundle has loaded (or <paramref name="timeout"/> elapses) so events
    /// posted by startup commands reach mounted listeners instead of being dropped.
    /// </summary>
    public async Task WaitForUiReadyAsync(TimeSpan timeout)
    {
        Task completed = await Task.WhenAny(_uiReadyTcs.Task, Task.Delay(timeout));
        if (completed == _uiReadyTcs.Task)
        {
            // Navigation completes before React effects subscribe to host events.
            await Task.Delay(300);
        }
        else
        {
            _log.Write("WaitForUiReadyAsync: UI did not finish loading before the timeout");
        }
    }

    private static string ResolveDistDirectory()
    {
        string localDist = Path.Combine(AppContext.BaseDirectory, "dist");
        if (!File.Exists(Path.Combine(localDist, "index.html")))
        {
            // Never fall back to mapping the exe folder: the page could then read Canopy.exe, DLLs and logs.
            throw new DirectoryNotFoundException("The UI bundle (dist\\index.html) is missing next to Canopy.exe. Reinstall Canopy.");
        }

        return localDist;
    }

    private const long MaxUpdateDownloadBytes = 150L * 1024 * 1024;
    private static readonly TimeSpan UpdateStallTimeout = TimeSpan.FromSeconds(30);

    /// <summary>
    /// Downloads the installer, checks it against the release's SHA-256 list and starts it. Returns null
    /// on success or a message for the user. Canopy keeps running: Setup closes it once the user commits
    /// to installing, so cancelling the wizard leaves everything as it was.
    /// </summary>
    private async Task<string?> DownloadAndLaunchUpdateAsync(Uri releaseUri)
    {
        string? installerPath = null;
        bool launched = false;
        try
        {
            string tempDir = Path.Combine(Path.GetTempPath(), "CanopyUpdates");
            Directory.CreateDirectory(tempDir);
            foreach (string oldFile in Directory.GetFiles(tempDir, "Canopy-Update-*"))
            {
                try
                {
                    File.Delete(oldFile);
                }
                catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
                {
                    // A previous installer that is still open.
                    _log.Write($"[apply_update] could not delete {oldFile}: {ex.Message}");
                }
            }

            using var client = new HttpClient { Timeout = Timeout.InfiniteTimeSpan };
            client.DefaultRequestHeaders.UserAgent.ParseAdd("Canopy-Updater");
            // Restarted on every chunk: HttpClient.Timeout does not cover a body that stops arriving.
            using var stall = new CancellationTokenSource(UpdateStallTimeout);

            string fileName = Path.GetFileName(releaseUri.AbsolutePath);
            string checksums = await client.GetStringAsync(new Uri(releaseUri, "checksums-sha256.txt"), stall.Token);
            string? expectedHash = FindChecksum(checksums, fileName);
            if (string.IsNullOrEmpty(expectedHash))
            {
                _log.Write($"[apply_update] no checksum entry for {fileName}");
                return "This release has no checksum, so Canopy will not install it.";
            }

            stall.CancelAfter(UpdateStallTimeout);
            using HttpResponseMessage response = await client.GetAsync(releaseUri, HttpCompletionOption.ResponseHeadersRead, stall.Token);
            response.EnsureSuccessStatusCode();

            installerPath = Path.Combine(tempDir, $"Canopy-Update-{Guid.NewGuid():N}.exe");
            await using (var file = new FileStream(installerPath, FileMode.CreateNew, FileAccess.Write, FileShare.None))
            {
                await using Stream body = await response.Content.ReadAsStreamAsync(stall.Token);
                byte[] buffer = new byte[81920];
                long total = 0;
                int read;
                while ((read = await body.ReadAsync(buffer, stall.Token)) > 0)
                {
                    stall.CancelAfter(UpdateStallTimeout);
                    // Counted while copying: a chunked response has no Content-Length to trust.
                    total += read;
                    if (total > MaxUpdateDownloadBytes)
                    {
                        _log.Write("[apply_update] download exceeds the size limit");
                        return "The update is larger than expected, so it was not installed.";
                    }
                    await file.WriteAsync(buffer.AsMemory(0, read), stall.Token);
                }
            }

            string actualHash;
            await using (FileStream downloaded = File.OpenRead(installerPath))
            {
                actualHash = Convert.ToHexString(await System.Security.Cryptography.SHA256.HashDataAsync(downloaded));
            }
            if (!string.Equals(actualHash, expectedHash, StringComparison.OrdinalIgnoreCase))
            {
                _log.Write($"[apply_update] SECURITY ALERT: SHA-256 mismatch for {fileName}. Expected {expectedHash}, got {actualHash}.");
                return "The download did not match its checksum, so it was not installed.";
            }

            using Process? setup = Process.Start(new ProcessStartInfo
            {
                FileName = installerPath,
                Arguments = "/CLOSEAPPLICATIONS",
                UseShellExecute = true
            });
            launched = true;
            return null;
        }
        catch (OperationCanceledException)
        {
            return "The download stopped responding. Check your connection and try again.";
        }
        catch (HttpRequestException ex)
        {
            _log.WriteException("apply_update", ex);
            return "Could not download the update. Check your connection and try again.";
        }
        catch (System.ComponentModel.Win32Exception ex)
        {
            _log.WriteException("apply_update launch", ex);
            return "Windows did not start the installer.";
        }
        catch (Exception ex)
        {
            _log.WriteException("apply_update", ex);
            return "The update could not be saved or started.";
        }
        finally
        {
            if (!launched && installerPath is not null)
            {
                try
                {
                    File.Delete(installerPath);
                }
                catch (Exception ex)
                {
                    _log.WriteException("apply_update cleanup", ex);
                }
            }
        }
    }

    /// <summary>Looks a file up in `sha256sum` output ("hash  name" or "hash *name").</summary>
    internal static string? FindChecksum(string checksums, string fileName) =>
        checksums
            .Split(ChecksumLineSeparators, StringSplitOptions.RemoveEmptyEntries)
            .Select(line => line.Split(ChecksumSpaceSeparators, StringSplitOptions.RemoveEmptyEntries))
            .Where(parts => parts.Length >= 2 && string.Equals(parts[1].TrimStart('*'), fileName, StringComparison.OrdinalIgnoreCase))
            .Select(parts => parts[0])
            .FirstOrDefault();

    /// <summary>
    /// True only for an https github.com URL whose normalized path lies under this project's release
    /// downloads. A raw prefix check is bypassable with "../" or encoded dot segments, which the Uri
    /// parser (and the HTTP stack) later collapse into a different repository.
    /// </summary>
    internal static bool TryParseOfficialReleaseUrl(string? url, out Uri? releaseUri)
    {
        releaseUri = null;
        if (string.IsNullOrWhiteSpace(url) || url.Contains('\\') ||
            url.Contains("..", StringComparison.Ordinal) ||
            url.Contains("%2e", StringComparison.OrdinalIgnoreCase) ||
            url.Contains("%2f", StringComparison.OrdinalIgnoreCase) ||
            url.Contains("%5c", StringComparison.OrdinalIgnoreCase))
        {
            return false;
        }

        if (!Uri.TryCreate(url, UriKind.Absolute, out Uri? uri) ||
            uri.Scheme != Uri.UriSchemeHttps ||
            !string.Equals(uri.Host, "github.com", StringComparison.OrdinalIgnoreCase) ||
            !uri.IsDefaultPort ||
            !string.IsNullOrEmpty(uri.UserInfo) ||
            !uri.AbsolutePath.StartsWith("/Fireball122/canopy/releases/download/", StringComparison.Ordinal))
        {
            return false;
        }

        releaseUri = uri;
        return true;
    }

    private async void OnWebMessageReceived(object? sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        if (!IsTrustedCanopyUri(e.Source))
        {
            _log.Write($"rejected WebView message from untrusted source '{e.Source}'");
            return;
        }

        int id = 0;
        string cmd = string.Empty;
        try
        {
            string raw = e.TryGetWebMessageAsString();
            using JsonDocument doc = JsonDocument.Parse(raw);
            JsonElement root = doc.RootElement;

            id = root.TryGetProperty("id", out JsonElement idEl) ? idEl.GetInt32() : 0;
            cmd = root.TryGetProperty("cmd", out JsonElement cmdEl) ? (cmdEl.GetString() ?? string.Empty) : string.Empty;
            JsonElement args = root.TryGetProperty("args", out JsonElement argsEl) ? argsEl : default;

            object? result = await HandleBridgeCommandAsync(cmd, args);
            SendRpcResponse(id, result, null);
        }
        catch (Exception ex)
        {
            _log.WriteException($"command '{cmd}'", ex);
            // Exception text can carry local paths and user names; only the command name goes to the page.
            SendRpcResponse(id, null, ex is NotSupportedException ? ex.Message : $"Host command '{cmd}' failed");
        }
    }

    /// <summary>
    /// Shows a modal dialog and keeps the panel open behind it for as long as the user takes. The
    /// yield leaves the WebMessageReceived handler first; a nested message loop inside it would stall
    /// every other bridge call.
    /// </summary>
    private async Task<bool> ShowOwnedDialogAsync(CommonDialog dialog)
    {
        await Dispatcher.Yield();
        _dialogOpen = true;
        try
        {
            return dialog.ShowDialog(this) == true;
        }
        finally
        {
            _dialogOpen = false;
            _ignoreAutoHideUntilUtc = DateTime.UtcNow.AddSeconds(3);
        }
    }

    private static bool IsTrustedCanopyUri(string? source)
    {
        if (!Uri.TryCreate(source, UriKind.Absolute, out Uri? uri))
        {
            return false;
        }

        if (string.Equals(uri.Scheme, Uri.UriSchemeHttps, StringComparison.OrdinalIgnoreCase) &&
            string.Equals(uri.Host, "canopy.local", StringComparison.OrdinalIgnoreCase) &&
            uri.IsDefaultPort)
        {
            return true;
        }

#if DEBUG
        // Vite dev server; release builds only ever trust the packaged https://canopy.local origin.
        if (string.Equals(uri.Scheme, Uri.UriSchemeHttp, StringComparison.OrdinalIgnoreCase) &&
            (string.Equals(uri.Host, "localhost", StringComparison.OrdinalIgnoreCase) ||
             string.Equals(uri.Host, "127.0.0.1", StringComparison.OrdinalIgnoreCase)) &&
            (uri.Port == 1420 || uri.IsDefaultPort))
        {
            return true;
        }
#endif

        return false;
    }

    private async Task<object?> HandleBridgeCommandAsync(string cmd, JsonElement args)
    {
        switch (cmd)
        {
            case "get_system_stats":
            {
                SystemTelemetrySnapshot snap = await Task.Run(() => _systemMonitorService.Sample());
                return new
                {
                    cpu_usage = (float)Math.Round(snap.CpuUsagePercent, 1),
                    cpu_temp_c = snap.CpuTempC is double cpuTemp ? (float?)Math.Round(cpuTemp, 1) : null,
                    cpu_name = snap.CpuName,
                    gpu_usage = snap.GpuUsagePercent is double gpuUsage ? (float?)Math.Round(gpuUsage, 1) : null,
                    gpu_temp_c = snap.GpuTempC is double gpuTemp ? (float?)Math.Round(gpuTemp, 1) : null,
                    gpu_name = snap.GpuName,
                    core_usages = snap.CoreUsages,
                    top_processes = snap.TopProcesses,
                    net_down_kbps = (float)Math.Round(snap.NetDownKbps, 1),
                    net_up_kbps = (float)Math.Round(snap.NetUpKbps, 1),
                    ram_usage = (float)Math.Round(snap.RamUsagePercent, 1),
                    ram_used_gb = (float)Math.Round(snap.RamUsedGb, 1),
                    ram_total_gb = (float)Math.Round(snap.RamTotalGb, 1),
                    disk_usage = (float)Math.Round(snap.DiskUsagePercent, 1),
                    disk_used_gb = (float)Math.Round(snap.DiskUsedGb, 0),
                    disk_total_gb = (float)Math.Round(snap.DiskTotalGb, 0),
                    uptime_formatted = snap.UptimeFormatted,
                    hostname = snap.Hostname,
                    os_name = snap.OsName,
                    username = snap.Username
                };
            }

            case "get_fps_state":
            {
                FpsSnapshot fps = _fpsService.GetState();
                return new
                {
                    status = fps.Status,
                    message = fps.Message,
                    game = fps.Game,
                    pid = fps.Pid,
                    fps = fps.Fps,
                    avg_fps = fps.AvgFps,
                    low_1_fps = fps.Low1Fps,
                    low_01_fps = fps.Low01Fps,
                    frame_time_ms = fps.FrameTimeMs,
                    history = fps.History
                };
            }

            case "set_fps_tracking":
            {
                bool enabled = TryGetBool(args, "enabled", out bool fpsEnabled) && fpsEnabled;
                if (enabled)
                {
                    _fpsService.Start();
                }
                else
                {
                    _fpsService.Stop();
                }
                return new { enabled = _fpsService.IsRunning };
            }

            case "restart_elevated":
                return RestartElevated();

            case "get_media_info":
            {
                SmtcMediaSnapshot media = await _mediaController.GetMediaInfoAsync();
                // SMTC timelines are snapshots, not clocks: apps (Chromium especially) publish a
                // position once and never update it, so project it forward to "now" instead of
                // handing the frontend a frozen playhead.
                double livePositionSecs = SmtcMediaController.AnchorPosition(
                    media.PositionSecs,
                    media.PositionAnchorAgeSecs,
                    media.PlaybackRate);
                return new
                {
                    title = media.Title,
                    artist = media.Artist,
                    album = media.Album,
                    is_playing = media.IsPlaying,
                    position_secs = (float)Math.Round(livePositionSecs, 1),
                    duration_secs = (float)Math.Round(media.DurationSecs, 1),
                    artwork_url = _mediaController.CurrentArtwork is null
                        ? null
                        : $"{MediaOrigin}/art/current?v={media.ArtworkVersion}",
                    source_app = media.SourceApp,
                    sessions = media.Sessions,
                    is_shuffle = media.IsShuffleActive,
                    auto_repeat = media.AutoRepeatMode
                };
            }
            case "get_media_sessions":
                return await _mediaController.GetSessionsAsync();

            case "select_media_session":
            {
                if (args.ValueKind == JsonValueKind.Object)
                {
                    string? sid = null;
                    if (args.TryGetProperty("sessionId", out JsonElement s1)) sid = s1.GetString();
                    else if (args.TryGetProperty("session_id", out JsonElement s2)) sid = s2.GetString();
                    _mediaController.SelectSession(sid);
                }
                return null;
            }

            case "media_play_pause":
                await _mediaController.PlayPauseAsync();
                return null;

            case "media_next":
                await _mediaController.NextAsync();
                return null;

            case "media_prev":
                await _mediaController.PreviousAsync();
                return null;

            case "media_seek":
            {
                if (args.ValueKind == JsonValueKind.Object &&
                    args.TryGetProperty("seconds", out JsonElement secEl) &&
                    secEl.TryGetDouble(out double secs))
                {
                    await _mediaController.SeekAsync(secs);
                }
                return null;
            }
            case "media_toggle_shuffle":
                return await _mediaController.ToggleShuffleAsync();

            case "media_cycle_repeat":
                return await _mediaController.CycleRepeatModeAsync();

            case "tab_changed":
                _ignoreAutoHideUntilUtc = DateTime.UtcNow.AddMilliseconds(600);
                return true;

            case "pick_executable":
            {
                var exeDialog = new Microsoft.Win32.OpenFileDialog
                {
                    Title = "Select an application",
                    Filter =
                        "Applications (*.exe;*.lnk;*.bat;*.cmd)|*.exe;*.lnk;*.bat;*.cmd|" +
                        "Programs (*.exe)|*.exe|Shortcuts (*.lnk)|*.lnk|All files (*.*)|*.*",
                    CheckFileExists = true,
                    Multiselect = false,
                };

                if (TryGetString(args, "initialDir", out string initialDir) &&
                    !string.IsNullOrWhiteSpace(initialDir) &&
                    Directory.Exists(initialDir))
                {
                    exeDialog.InitialDirectory = initialDir;
                }

                return await ShowOwnedDialogAsync(exeDialog) && !string.IsNullOrWhiteSpace(exeDialog.FileName)
                    ? exeDialog.FileName
                    : null;
            }

            case "set_reminders":
            {
                if (args.ValueKind == JsonValueKind.Object &&
                    args.TryGetProperty("reminders", out JsonElement remEl) &&
                    remEl.ValueKind == JsonValueKind.Array)
                {
                    ApplyReminders(remEl);
                }
                return true;
            }

            case "set_timer_alerts":
            {
                if (args.ValueKind != JsonValueKind.Object ||
                    !args.TryGetProperty("alerts", out JsonElement alertsEl) ||
                    alertsEl.ValueKind != JsonValueKind.Array)
                {
                    return false;
                }

                // The page moves on to the next phase at the very moment an alert is due.
                ShowDueTimerAlert();
                _timerAlerts.Replace(alertsEl);
                ArmTimerAlert();
                return true;
            }

            case "test_notification":
            case "show_notification":
            {
                // A page must not be able to stack always-on-top alerts: one per second, bounded text.
                long nowTick = Environment.TickCount64;
                if (nowTick - _lastNotificationTick < 1000)
                {
                    return false;
                }
                if (NotificationWindow.QueuedCount >= 5)
                {
                    return false;
                }
                _lastNotificationTick = nowTick;

                string msg = "Canopy Notification: Raindrop -> Pill Capsule Alert";
                string title = "Canopy Alert";
                string? accent = null;
                string? bg = null;
                if (args.ValueKind == JsonValueKind.Object)
                {
                    if (args.TryGetProperty("message", out JsonElement m)) msg = m.GetString() ?? msg;
                    if (args.TryGetProperty("title", out JsonElement t)) title = t.GetString() ?? title;
                    if (args.TryGetProperty("accentColorHex", out JsonElement a)) accent = a.GetString();
                    if (args.TryGetProperty("bgColorHex", out JsonElement b)) bg = b.GetString();
                }
                if (title.Length > 64) title = title[..64];
                if (msg.Length > 300) msg = msg[..300];
                NotificationWindow.ShowNotification(msg, title, accent ?? _currentThemeAccent, bg ?? _currentThemeBg);
                return true;
            }

            case "get_settings_json":
            {
                if (File.Exists(SettingsJsonPath))
                {
                    string text = await File.ReadAllTextAsync(SettingsJsonPath);
                    try
                    {
                        using var doc = JsonDocument.Parse(text);
                        return doc.RootElement.Clone();
                    }
                    catch (JsonException ex)
                    {
                        // Move the unreadable file aside so the next save does not destroy it.
                        _log.WriteException("settings.json parse", ex);
                        File.Move(SettingsJsonPath, SettingsJsonPath + ".corrupt", overwrite: true);
                        throw;
                    }
                }
                return null;
            }

            case "save_settings_json":
            {
                await _settingsFileLock.WaitAsync();
                try
                {
                    string json = JsonSerializer.Serialize(args, IndentedJsonOptions);
                    // Security: cap settings file size to 2 MB to prevent disk exhaustion
                    if (json.Length > 2 * 1024 * 1024)
                    {
                        throw new InvalidOperationException($"settings payload too large ({json.Length} chars)");
                    }

                    string dir = Path.GetDirectoryName(SettingsJsonPath)!;
                    if (!Directory.Exists(dir))
                    {
                        Directory.CreateDirectory(dir);
                    }
                    string tempPath = SettingsJsonPath + ".tmp";
                    await File.WriteAllTextAsync(tempPath, json);
                    File.Move(tempPath, SettingsJsonPath, overwrite: true);
                    return true;
                }
                finally
                {
                    _settingsFileLock.Release();
                }
            }

            case "export_settings":
            {
                if (!args.TryGetProperty("settings", out JsonElement exportEl) || exportEl.ValueKind != JsonValueKind.Object)
                {
                    throw new InvalidOperationException("export_settings needs a settings object");
                }

                string exportJson = JsonSerializer.Serialize(exportEl, IndentedJsonOptions);
                var saveDialog = new SaveFileDialog
                {
                    Title = "Back up Canopy settings",
                    FileName = $"canopy-settings-{DateTime.Now:yyyy-MM-dd}.json",
                    Filter = "JSON files (*.json)|*.json",
                    DefaultExt = ".json",
                    AddExtension = true,
                };
                if (!await ShowOwnedDialogAsync(saveDialog))
                {
                    return null;
                }
                await File.WriteAllTextAsync(saveDialog.FileName, exportJson);
                return saveDialog.FileName;
            }

            case "upload_mascot":
            {
                if (args.ValueKind == JsonValueKind.Object &&
                    args.TryGetProperty("data_base64", out JsonElement b64El) &&
                    args.TryGetProperty("filename", out JsonElement nameEl))
                {
                    string b64 = b64El.GetString() ?? string.Empty;
                    if (b64.Contains(','))
                    {
                        b64 = b64[(b64.IndexOf(',') + 1)..];
                    }

                    byte[] fileBytes;
                    try
                    {
                        fileBytes = Convert.FromBase64String(b64);
                    }
                    catch (FormatException)
                    {
                        _log.Write("[upload_mascot] Invalid base64 mascot data");
                        return null;
                    }

                    // Security: cap mascot size to 10 MB
                    if (fileBytes.Length > 10 * 1024 * 1024 || fileBytes.Length < 4)
                    {
                        _log.Write($"[upload_mascot] Rejected invalid mascot file size ({fileBytes.Length} bytes)");
                        return null;
                    }

                    // Validate image magic bytes and derive the real type from them.
                    string? detectedExt = null;
                    if (fileBytes.Length >= 6 && fileBytes[0] == 0x47 && fileBytes[1] == 0x49 && fileBytes[2] == 0x46) // GIF
                        detectedExt = ".gif";
                    else if (fileBytes.Length >= 8 && fileBytes[0] == 0x89 && fileBytes[1] == 0x50 && fileBytes[2] == 0x4E && fileBytes[3] == 0x47) // PNG
                        detectedExt = ".png";
                    else if (fileBytes.Length >= 3 && fileBytes[0] == 0xFF && fileBytes[1] == 0xD8 && fileBytes[2] == 0xFF) // JPEG
                        detectedExt = ".jpg";
                    else if (fileBytes.Length >= 12 && fileBytes[0] == 0x52 && fileBytes[1] == 0x49 && fileBytes[2] == 0x46 && fileBytes[3] == 0x46 &&
                             fileBytes[8] == 0x57 && fileBytes[9] == 0x45 && fileBytes[10] == 0x42 && fileBytes[11] == 0x50) // WEBP
                        detectedExt = ".webp";

                    if (detectedExt is null)
                    {
                        _log.Write("[upload_mascot] Rejected file with non-image magic header bytes");
                        return null;
                    }

                    string targetDir = Path.Combine(
                        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                        "Canopy",
                        "mascot");
                    Directory.CreateDirectory(targetDir);
                    // The stored name and extension come from the detected image type, never the client's name.
                    string storedName = $"mascot_{Guid.NewGuid():N}{detectedExt}";
                    string targetPath = Path.Combine(targetDir, storedName);
                    await File.WriteAllBytesAsync(targetPath, fileBytes);
                    long ver = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
                    return new { url = $"{MediaOrigin}/mascot/{storedName}?v={ver}", path = targetPath };
                }
                return null;
            }

            case "set_host_config":
                ApplyHostConfig(args);
                return BuildHostConfigPayload();

            case "get_host_config":
                return BuildHostConfigPayload();

            case "get_mic_state":
                return new
                {
                    volume = Math.Round(_audioController.GetMicVolumePercent()),
                    muted = _audioController.GetMicMute(),
                };

            case "set_mic_volume":
            {
                if (TryGetInt(args, "level", out int level))
                {
                    _audioController.SetMicVolumePercent(Math.Clamp(level, 0, 100));
                    EmitMicStatus();
                }
                return null;
            }

            case "set_mic_mute":
            {
                if (TryGetBool(args, "muted", out bool muted))
                {
                    bool changed = _audioController.SetMicMute(muted);
                    EmitMicStatus();
                    // Rejecting the call makes the UI say the mic was not changed instead of looking muted.
                    if (!changed)
                        throw new InvalidOperationException("No microphone could be muted or unmuted");
                }
                return null;
            }

            case "get_audio_sessions":
                // COM enumeration plus icon extraction for new apps: off the UI thread.
                return await Task.Run(() => _audioSessions.GetSessions()
                    .Select(session => new
                    {
                        id = session.Id,
                        name = session.Name,
                        volume = Math.Round(session.VolumePercent),
                        muted = session.Muted,
                        is_active = session.IsActive,
                        icon_data_url = session.IconDataUrl,
                    })
                    .ToList());

            case "set_session_volume":
            {
                if (TryGetString(args, "id", out string sessionId) && TryGetInt(args, "level", out int sessionLevel))
                {
                    return _audioSessions.SetSessionVolume(sessionId, Math.Clamp(sessionLevel, 0, 100));
                }
                return false;
            }

            case "set_session_mute":
            {
                if (TryGetString(args, "id", out string sessionId) && TryGetBool(args, "muted", out bool sessionMuted))
                {
                    return _audioSessions.SetSessionMute(sessionId, sessionMuted);
                }
                return false;
            }

            case "get_battery_status":
            {
                var (hasBattery, percent, charging) = Win32.GetBatteryStatus();
                return new { has_battery = hasBattery, percent, charging };
            }
            case "get_master_volume":
                // The page shows a muted device as 0, the same as after a "volume-changed" event.
                return _audioController.GetMute() ? 0f : (float)Math.Round(_audioController.GetMasterVolumePercent(), 1);

            case "set_master_volume":
            {
                if (args.ValueKind == JsonValueKind.Object)
                {
                    if (args.TryGetProperty("level", out JsonElement lvlEl) && lvlEl.TryGetDouble(out double lvl))
                    {
                        _audioController.SetMasterVolumePercent((float)lvl);
                    }
                    else if (args.TryGetProperty("volume", out JsonElement volEl) && volEl.TryGetDouble(out double vol))
                    {
                        _audioController.SetMasterVolumePercent((float)vol);
                    }
                }
                else if (args.ValueKind == JsonValueKind.Number && args.TryGetDouble(out double directLvl))
                {
                    _audioController.SetMasterVolumePercent((float)directLvl);
                }
                return null;
            }

            case "get_brightness":
                return await Task.Run(QueryHardwareBrightness);

            case "set_brightness":
            {
                if (args.ValueKind == JsonValueKind.Object)
                {
                    if (args.TryGetProperty("level", out JsonElement lvlEl) && lvlEl.TryGetDouble(out double lvl))
                    {
                        QueueHardwareBrightness((int)Math.Clamp(Math.Round(lvl), 5, 100));
                    }
                }
                else if (args.ValueKind == JsonValueKind.Number && args.TryGetDouble(out double directLvl))
                {
                    QueueHardwareBrightness((int)Math.Clamp(Math.Round(directLvl), 5, 100));
                }
                return null;
            }

            case "get_audio_spectrum":
                return _audioController.GetAudioSpectrum();

            case "set_audio_volume":
            {
                if (args.ValueKind == JsonValueKind.Object && args.TryGetProperty("volume", out JsonElement volEl))
                {
                    float vol = (float)volEl.GetDouble();
                    _audioController.SetMasterVolumePercent(vol);
                }
                return null;
            }

            case "list_audio_devices":
            {
                string flow = "render";
                if (args.ValueKind == JsonValueKind.Object && args.TryGetProperty("flow", out var flowEl))
                {
                    flow = flowEl.GetString() ?? "render";
                }
                var dataFlow = string.Equals(flow, "capture", StringComparison.OrdinalIgnoreCase)
                    ? NAudio.CoreAudioApi.DataFlow.Capture
                    : NAudio.CoreAudioApi.DataFlow.Render;
                // COM endpoint enumeration stays off the UI thread; keys are snake_case like every other DTO.
                return await Task.Run(() => _audioController.GetAudioDevices(dataFlow)
                    .Select(d => new { id = d.Id, name = d.Name, is_default = d.IsDefault, flow = d.Flow })
                    .ToList());
            }

            case "set_default_audio_device":
            {
                if (args.ValueKind == JsonValueKind.Object && args.TryGetProperty("device_id", out var idEl))
                {
                    string devId = idEl.GetString() ?? string.Empty;
                    return await Task.Run(() => _audioController.SetDefaultAudioDevice(devId));
                }
                return false;
            }

            case "toggle_caffeine":
            {
                bool nextState = !_caffeineEnabled;
                Dispatcher.Invoke(() =>
                {
                    _caffeineEnabled = nextState;
                    if (_caffeineEnabled)
                    {
                        Win32.SetThreadExecutionState(Win32.ES_CONTINUOUS | Win32.ES_DISPLAY_REQUIRED | Win32.ES_SYSTEM_REQUIRED);
                    }
                    else
                    {
                        Win32.SetThreadExecutionState(Win32.ES_CONTINUOUS);
                    }
                });
                return new { enabled = _caffeineEnabled };
            }

            case "get_caffeine_status":
                return new { enabled = _caffeineEnabled };

            case "trigger_screen_snip":
            {
                CollapsePanel();
                _ = Task.Run(async () =>
                {
                    await Task.Delay(250);
                    try
                    {
                        Process.Start(new ProcessStartInfo("ms-screenclip:") { UseShellExecute = true });
                    }
                    catch (Exception clipEx)
                    {
                        _log.WriteException("screen snip via ms-screenclip", clipEx);
                        try
                        {
                            Process.Start(new ProcessStartInfo("SnippingTool.exe", "/clip") { UseShellExecute = true });
                        }
                        catch (Exception toolEx)
                        {
                            _log.WriteException("screen snip via SnippingTool", toolEx);
                            try
                            {
                                // Fallback to native Win+Shift+S keystroke
                                Win32.keybd_event(0x5B, 0, 0, UIntPtr.Zero); // LWIN down
                                Win32.keybd_event(0x10, 0, 0, UIntPtr.Zero); // SHIFT down
                                Win32.keybd_event(0x53, 0, 0, UIntPtr.Zero); // 'S' down
                                Win32.keybd_event(0x53, 0, 2, UIntPtr.Zero); // 'S' up
                                Win32.keybd_event(0x10, 0, 2, UIntPtr.Zero); // SHIFT up
                                Win32.keybd_event(0x5B, 0, 2, UIntPtr.Zero); // LWIN up
                            }
                            catch (Exception ex)
                            {
                                _log.WriteException("ScreenSnipFallback", ex);
                            }
                        }
                    }
                });
                return true;
            }

            case "toggle_dnd":
            {
                _dndEnabled = !_dndEnabled;
                RefreshFullscreenSuppression();
                return new { enabled = _dndEnabled };
            }

            case "get_dnd_status":
            {
                return new { enabled = _dndEnabled };
            }

            case "get_version":
            {
                var ver = typeof(MainWindow).Assembly.GetName().Version;
                string verStr = ver != null ? $"{ver.Major}.{ver.Minor}.{ver.Build}" : "unknown";
                return new { version = verStr };
            }

            case "get_wallpapers":
                return await _wallpaperService.GetWallpaperBridgeEntriesAsync();

            case "apply_wallpaper":
            case "set_desktop_wallpaper":
            {
                if (args.ValueKind == JsonValueKind.Object && args.TryGetProperty("path", out JsonElement pathEl))
                {
                    string? path = pathEl.GetString();
                    if (!string.IsNullOrWhiteSpace(path))
                    {
                        return await _wallpaperService.ApplyWallpaperAsync(path);
                    }
                }
                return false;
            }

            case "get_desktop_wallpaper_state":
            {
                var monitors = new List<object>();
                if (_desktopWallpaper.IsSupported)
                {
                    foreach (MonitorWallpaper monitor in _desktopWallpaper.GetMonitors())
                    {
                        monitors.Add(new { id = monitor.Id, label = monitor.Label, path = monitor.Path });
                    }
                }
                uint intervalMs = _desktopWallpaper.IsSupported ? _desktopWallpaper.GetSlideShowIntervalMs() : 0;
                return new
                {
                    per_monitor_supported = _desktopWallpaper.IsSupported,
                    monitors,
                    slideshow_enabled = _desktopWallpaper.IsSupported && _desktopWallpaper.IsSlideshowActive,
                    slideshow_minutes = (int)Math.Max(1, Math.Round(intervalMs / 60000.0)),
                    shuffle = _slideshowShuffle || (_desktopWallpaper.IsSupported && _desktopWallpaper.GetShuffle()),
                };
            }

            case "set_desktop_wallpaper_state":
            {
                if (!_desktopWallpaper.IsSupported)
                {
                    return false;
                }

                if (TryGetBool(args, "slideshow_enabled", out bool slideshowEnabled) && slideshowEnabled)
                {
                    int minutes = TryGetInt(args, "slideshow_minutes", out int requestedMinutes)
                        ? Math.Clamp(requestedMinutes, 1, 1440)
                        : 30;
                    bool shuffle = TryGetBool(args, "shuffle", out bool requestedShuffle) && requestedShuffle;
                    _slideshowShuffle = shuffle;
                    _desktopWallpaper.SetSlideShow(_wallpaperService.WallpapersDirectory, (uint)minutes * 60000u, shuffle);
                    return true;
                }

                _desktopWallpaper.StopSlideShow();
                return true;
            }

            case "set_monitor_wallpaper":
            {
                if (TryGetString(args, "monitor_id", out string monitorId) &&
                    TryGetString(args, "path", out string monitorPath) &&
                    WallpaperService.IsSupportedImagePath(monitorPath))
                {
                    if (_desktopWallpaper.IsSupported)
                    {
                        return _desktopWallpaper.SetMonitorWallpaper(monitorId, monitorPath);
                    }

                    return await _wallpaperService.ApplyWallpaperAsync(monitorPath);
                }
                return false;
            }

            case "open_log_folder":
                OpenLogFolder();
                return null;

            case "open_url":
            {
                if (args.ValueKind == JsonValueKind.Object &&
                    args.TryGetProperty("url", out JsonElement urlEl) &&
                    urlEl.GetString() is string targetUrl &&
                    (targetUrl.StartsWith("https://", StringComparison.OrdinalIgnoreCase) ||
                     targetUrl.StartsWith("http://", StringComparison.OrdinalIgnoreCase) ||
                     targetUrl.StartsWith("ms-settings:", StringComparison.OrdinalIgnoreCase) ||
                     targetUrl.StartsWith("ms-availablenetworks:", StringComparison.OrdinalIgnoreCase)))
                {
                    try
                    {
                        Process.Start(new ProcessStartInfo(targetUrl) { UseShellExecute = true });
                        return true;
                    }
                    catch (Exception ex)
                    {
                        _log.WriteException("open_url", ex);
                        return false;
                    }
                }
                return false;
            }

            case "apply_update":
            {
                string? downloadUrl = null;
                if (args.ValueKind == JsonValueKind.Object &&
                    args.TryGetProperty("downloadUrl", out JsonElement urlEl))
                {
                    downloadUrl = urlEl.GetString();
                }

                if (!TryParseOfficialReleaseUrl(downloadUrl, out Uri? releaseUri) ||
                    !releaseUri!.AbsolutePath.EndsWith(".exe", StringComparison.OrdinalIgnoreCase))
                {
                    _log.Write($"[apply_update] Blocked update URL that is not an official installer: {downloadUrl}");
                    return new { ok = false, error = "This release has no installer Canopy can use." };
                }

                if (Interlocked.Exchange(ref _updateInProgress, 1) == 1)
                {
                    return new { ok = false, error = "An update is already downloading." };
                }

                try
                {
                    string? updateError = await Task.Run(() => DownloadAndLaunchUpdateAsync(releaseUri));
                    return new { ok = updateError is null, error = updateError };
                }
                finally
                {
                    Interlocked.Exchange(ref _updateInProgress, 0);
                }
            }

            case "reload_ui":
                ReloadInterface();
                return null;
            case "pick_wallpaper_folder":
            {
                // The UI sends the folder it currently shows; prefer it over the host's own memory.
                string preferred = _wallpaperService.WallpapersDirectory;
                if (TryGetString(args, "currentDir", out string currentDir) && Directory.Exists(currentDir))
                {
                    preferred = currentDir;
                }

                var dialog = new OpenFolderDialog
                {
                    Title = "Select Canopy Wallpaper Folder",
                    InitialDirectory = Directory.Exists(preferred)
                        ? preferred
                        : Environment.GetFolderPath(Environment.SpecialFolder.MyPictures)
                };
                if (await ShowOwnedDialogAsync(dialog) && !string.IsNullOrWhiteSpace(dialog.FolderName))
                {
                    _wallpaperService.SetWallpapersDirectory(dialog.FolderName);
                    return dialog.FolderName;
                }
                return null;
            }

            case "set_wallpaper_directory":
            {
                if (args.ValueKind == JsonValueKind.Object && args.TryGetProperty("path", out JsonElement pathEl))
                {
                    string? dir = pathEl.GetString();
                    if (!string.IsNullOrWhiteSpace(dir))
                    {
                        string trimmedDir = dir.Trim();
                        if (!PathGuard.IsSafeLocalPath(trimmedDir))
                        {
                            _log.Write("[set_wallpaper_directory] Blocked non-local wallpaper path");
                        }
                        else if (Directory.Exists(trimmedDir))
                        {
                            _wallpaperService.SetWallpapersDirectory(trimmedDir);
                        }
                        else
                        {
                            _log.Write("[set_wallpaper_directory] Directory does not exist");
                        }
                    }
                }
                return await _wallpaperService.GetWallpaperBridgeEntriesAsync();
            }

            case "set_top_hover_trigger":
            {
                if (args.ValueKind == JsonValueKind.Object && args.TryGetProperty("enabled", out JsonElement enEl))
                {
                    _topHoverTriggerEnabled = enEl.GetBoolean();
                }
                return _topHoverTriggerEnabled;
            }

            case "set_window_size":
            {
                if (args.ValueKind == JsonValueKind.Object)
                {
                    if (args.TryGetProperty("width", out JsonElement wEl) && wEl.TryGetDouble(out double newW) &&
                        args.TryGetProperty("height", out JsonElement hEl) && hEl.TryGetDouble(out double newH))
                    {
                        SetCustomWindowSize(newW, newH);
                        return true;
                    }
                }
                return false;
            }

            case "set_resizing":
            {
                if (args.ValueKind == JsonValueKind.Object && args.TryGetProperty("resizing", out JsonElement resEl))
                {
                    _isResizingWindow = resEl.GetBoolean();
                    if (_isResizingWindow && _hideDebounceTimer.IsEnabled)
                    {
                        _hideDebounceTimer.Stop();
                    }
                }
                return _isResizingWindow;
            }

            case "set_launch_on_startup":
            {
                if (args.ValueKind == JsonValueKind.Object && args.TryGetProperty("enabled", out JsonElement enEl))
                {
                    bool enabled = enEl.GetBoolean();
                    try
                    {
                        using RegistryKey? key = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run", writable: true);
                        if (key is null)
                        {
                            _log.Write("autostart registry key unavailable");
                            return false;
                        }

                        if (enabled)
                        {
                            string? exePath = Environment.ProcessPath;
                            if (string.IsNullOrWhiteSpace(exePath))
                            {
                                _log.Write("autostart requested but the executable path is unknown");
                                return false;
                            }

                            // A portable copy run from a temp or network folder must not persist a Run entry.
                            string installDir = Path.GetFullPath(AppContext.BaseDirectory);
                            if (!PathGuard.IsSafeLocalPath(exePath) ||
                                !Path.GetFullPath(exePath).StartsWith(installDir, StringComparison.OrdinalIgnoreCase) ||
                                installDir.StartsWith(Path.GetFullPath(Path.GetTempPath()), StringComparison.OrdinalIgnoreCase))
                            {
                                _log.Write("autostart refused: executable is not in a stable local install folder");
                                return false;
                            }

                            key.SetValue("Canopy", $"\"{exePath}\" --hidden");
                        }
                        else
                        {
                            key.DeleteValue("Canopy", throwOnMissingValue: false);
                        }

                        _log.Write($"autostart {(enabled ? "enabled" : "disabled")}");
                        return true;
                    }
                    catch (Exception ex)
                    {
                        // Never report success when the registry write was rejected.
                        _log.WriteException("autostart registry write", ex);
                        return false;
                    }
                }
                return false;
            }

            case "run_terminal_command":
            {
                // Arbitrary PowerShell behind the bridge: only when the user turned the Terminal tab on
                // in Settings (the page pushes `terminalEnabled`), and never in an elevated instance.
                if (!_terminalEnabled || Win32.IsProcessElevated())
                {
                    _log.Write("run_terminal_command refused (terminal disabled or process elevated)");
                    return "Terminal is disabled. Enable it in Settings (not available when running as administrator).";
                }

                string commandText = "fastfetch";
                if (args.ValueKind == JsonValueKind.Object && args.TryGetProperty("cmd", out JsonElement cmdEl))
                {
                    commandText = cmdEl.GetString() ?? "fastfetch";
                }
                return await SystemMonitorService.RunTerminalCommandAsync(commandText);
            }

            case "get_installed_apps":
            {
                bool force = args.ValueKind == JsonValueKind.Object &&
                             args.TryGetProperty("force", out JsonElement fEl) &&
                             fEl.GetBoolean();
                return await _systemMonitorService.GetInstalledAppsAsync(force);
            }
            case "launch_app":
            {
                string? target = null;
                if (args.ValueKind == JsonValueKind.Object)
                {
                    if (args.TryGetProperty("target", out JsonElement t1)) target = t1.GetString();
                    else if (args.TryGetProperty("path", out JsonElement t2)) target = t2.GetString();
                }
                bool launched = SystemMonitorService.LaunchApp(target);
                if (launched && _isExpanded)
                {
                    CollapsePanel();
                }
                return launched;
            }

            case "kill_process":
            {
                if (!TryGetInt(args, "pid", out int pid) || pid <= 4 || pid == Environment.ProcessId)
                {
                    return new { ok = false, error = "Refusing to terminate protected or current process." };
                }
                try
                {
                    using var proc = Process.GetProcessById(pid);
                    string name = proc.ProcessName;
                    if (IsOwnWebViewProcess(pid))
                    {
                        return new { ok = false, error = "Refusing to terminate Canopy's own interface process." };
                    }
                    if (string.Equals(name, "explorer", StringComparison.OrdinalIgnoreCase) ||
                        string.Equals(name, "csrss", StringComparison.OrdinalIgnoreCase) ||
                        string.Equals(name, "wininit", StringComparison.OrdinalIgnoreCase) ||
                        string.Equals(name, "winlogon", StringComparison.OrdinalIgnoreCase) ||
                        string.Equals(name, "services", StringComparison.OrdinalIgnoreCase) ||
                        string.Equals(name, "lsass", StringComparison.OrdinalIgnoreCase) ||
                        string.Equals(name, "smss", StringComparison.OrdinalIgnoreCase) ||
                        string.Equals(name, "dwm", StringComparison.OrdinalIgnoreCase))
                    {
                        return new { ok = false, error = $"Refusing to terminate critical process ({name})." };
                    }
                    proc.Kill(entireProcessTree: false);
                    _log.Write($"terminated process {name} (pid {pid})");
                    return new { ok = true, error = string.Empty };
                }
                catch (Exception ex)
                {
                    _log.WriteException($"kill_process pid={pid}", ex);
                    return new { ok = false, error = ex.Message };
                }
            }

            case "execute_power_action":
            {
                if (args.ValueKind == JsonValueKind.Object && args.TryGetProperty("action", out JsonElement actEl))
                {
                    string? action = actEl.GetString();
                    if (!string.IsNullOrWhiteSpace(action))
                    {
                        if (_isExpanded && action != "lock")
                        {
                            CollapsePanel();
                        }
                        return Win32.ExecutePowerAction(action);
                    }
                }
                return false;
            }

            case "set_dropdown_open":
            {
                if (args.ValueKind == JsonValueKind.Object && args.TryGetProperty("open", out JsonElement openEl))
                {
                    bool open = openEl.GetBoolean();
                    if (!open && _isExpanded)
                    {
                        CollapsePanel();
                    }
                    else if (open && !_isExpanded)
                    {
                        ExpandPanel(GetPanelMonitor());
                    }
                }
                return null;
            }

            case "get_wifi_state":
                return await QueryWifiStateAsync();

            case "set_wifi_enabled":
            {
                bool enabled = true;
                if (args.ValueKind == JsonValueKind.Object && args.TryGetProperty("enabled", out JsonElement enEl))
                {
                    enabled = enEl.GetBoolean();
                }
                return await SetRadioStateAsync(Windows.Devices.Radios.RadioKind.WiFi, enabled);
            }

            case "connect_wifi":
            {
                string ssid = string.Empty;
                if (args.ValueKind == JsonValueKind.Object && args.TryGetProperty("ssid", out JsonElement sEl))
                {
                    ssid = sEl.GetString() ?? string.Empty;
                }
                if (IsValidWifiSsid(ssid))
                {
                    try
                    {
                        using var p = Process.Start(NetshStartInfo("wlan", "connect", $"name={ssid}"));
                        if (p == null)
                        {
                            _log.Write("connect_wifi: netsh failed to start");
                            return false;
                        }
                        await p.WaitForExitAsync();
                        if (p.ExitCode != 0)
                        {
                            _log.Write($"connect_wifi: netsh exited {p.ExitCode}");
                            return false;
                        }
                        return true;
                    }
                    catch (Exception ex)
                    {
                        _log.Write($"connect_wifi failed: {ex.Message}");
                        return false;
                    }
                }
                return false;
            }

            case "add_and_connect_wifi":
            {
                string ssid = string.Empty;
                string password = string.Empty;
                if (args.ValueKind == JsonValueKind.Object)
                {
                    if (args.TryGetProperty("ssid", out var sEl)) ssid = sEl.GetString() ?? string.Empty;
                    if (args.TryGetProperty("password", out var pEl)) password = pEl.GetString() ?? string.Empty;
                }
                return await AddAndConnectWifiAsync(ssid, password);
            }

            case "disconnect_wifi":
            {
                try
                {
                    using var p = Process.Start(NetshStartInfo("wlan", "disconnect"));
                    if (p is null) return false;
                    await p.WaitForExitAsync();
                    return p.ExitCode == 0;
                }
                catch (Exception ex)
                {
                    _log.WriteException("disconnect_wifi", ex);
                    return false;
                }
            }

            case "delete_wifi_profile":
            {
                string profileName = string.Empty;
                if (args.ValueKind == JsonValueKind.Object && args.TryGetProperty("name", out var nEl))
                {
                    profileName = nEl.GetString() ?? string.Empty;
                }
                // netsh treats * and ? in the name as wildcards and would delete every match.
                if (IsValidWifiSsid(profileName, 64) && profileName.IndexOfAny(['*', '?']) < 0)
                {
                    try
                    {
                        using var p = Process.Start(NetshStartInfo("wlan", "delete", "profile", $"name={profileName}"));
                        if (p is null) return false;
                        await p.WaitForExitAsync();
                        s_lastWifiProfilesTicks = 0;
                        // "delete" exits 0 even when it deleted nothing; "show" fails once the profile is gone.
                        using var check = Process.Start(NetshStartInfo("wlan", "show", "profiles", $"name={profileName}"));
                        if (check is null) return false;
                        await check.WaitForExitAsync();
                        return p.ExitCode == 0 && check.ExitCode != 0;
                    }
                    catch (Exception ex)
                    {
                        _log.Write($"delete_wifi_profile failed: {ex.Message}");
                        return false;
                    }
                }
                return false;
            }
            case "get_bluetooth_state":
                return await QueryBluetoothStateAsync();

            case "connect_bluetooth_device":
            {
                string devId = string.Empty;
                if (args.ValueKind == JsonValueKind.Object && args.TryGetProperty("id", out var idEl))
                {
                    devId = idEl.GetString() ?? string.Empty;
                }
                return await ConnectBluetoothDeviceAsync(devId);
            }

            case "disconnect_bluetooth_device":
            {
                string devId = string.Empty;
                if (args.ValueKind == JsonValueKind.Object && args.TryGetProperty("id", out var idEl))
                {
                    devId = idEl.GetString() ?? string.Empty;
                }
                return await DisconnectBluetoothDeviceAsync(devId);
            }
            case "set_bluetooth_enabled":
            {
                bool enabled = true;
                if (args.ValueKind == JsonValueKind.Object && args.TryGetProperty("enabled", out JsonElement enEl))
                {
                    enabled = enEl.GetBoolean();
                }
                return await SetRadioStateAsync(Windows.Devices.Radios.RadioKind.Bluetooth, enabled);
            }
            case "get_hotspot_state":
                return await QueryHotspotStateAsync();

            case "toggle_hotspot":
                return await ToggleHotspotAsync();

            case "set_hotspot_config":
            {
                string cfgSsid = string.Empty;
                string cfgPass = string.Empty;
                if (args.ValueKind == JsonValueKind.Object)
                {
                    if (args.TryGetProperty("ssid", out JsonElement sEl))
                    {
                        cfgSsid = sEl.GetString() ?? string.Empty;
                    }
                    if (args.TryGetProperty("passphrase", out JsonElement pEl))
                    {
                        cfgPass = pEl.GetString() ?? string.Empty;
                    }
                }
                return await SetHotspotConfigAsync(cfgSsid, cfgPass);
            }

            case "get_power_mode":
                return await QueryPowerModeAsync();

            case "toggle_power_saver":
                return await TogglePowerSaverAsync();

            case "get_desktop_monitor_thumbnail":
            {
                Win32.RECT mon = _expandedMonitor.Width > 0 ? _expandedMonitor : GetPanelMonitor();
                // GDI StretchBlt of the whole desktop + PNG encode: off the UI thread.
                string? dataUrl = await Task.Run(() => CaptureDesktopThumbnail(mon));
                return new { data_url = dataUrl };
            }

            case "get_network_adapters":
                return await Task.Run(QueryNetworkAdapters);

            case "get_wifi_throughput":
                return await Task.Run(WifiThroughputSampler.Sample);

            default:
                // Logged for diagnostics, then surfaced to the caller as an RPC error instead of a silent null.
                _log.Write($"Unknown IPC bridge command: '{cmd}'");
                throw new NotSupportedException($"Unknown bridge command '{cmd}'");
        }
    }

    /// <summary>Brightness in percent, or null when no display reports one.</summary>
    private int? QueryHardwareBrightness()
    {
        // 1. WMI path — works on laptops / internal panels
        try
        {
            using var searcher = new ManagementObjectSearcher(@"root\WMI", "SELECT CurrentBrightness FROM WmiMonitorBrightness");
            using ManagementObjectCollection results = searcher.Get();
            foreach (ManagementObject obj in results)
            {
                using (obj)
                {
                    return Convert.ToInt32(obj["CurrentBrightness"]);
                }
            }
        }
        catch (Exception ex)
        {
            _log.WriteException("WmiBrightnessQuery", ex);
        }

        // 2. DDC/CI fallback — works on external monitors connected via DisplayPort / HDMI
        if (_hwnd != IntPtr.Zero)
        {
            IntPtr hMonitor = Win32.MonitorFromWindow(_hwnd, Win32.MONITOR_DEFAULTTONEAREST);
            if (Win32.GetNumberOfPhysicalMonitorsFromHMONITOR(hMonitor, out uint count) && count > 0)
            {
                var monitors = new Win32.PHYSICAL_MONITOR[count];
                if (Win32.GetPhysicalMonitorsFromHMONITOR(hMonitor, count, monitors))
                {
                    try
                    {
                        if (Win32.GetMonitorBrightness(monitors[0].hPhysicalMonitor, out uint min, out uint current, out uint max) && max > min)
                            return DdcToPercent(min, current, max);
                    }
                    catch (Exception ex)
                    {
                        _log.WriteException("DdcCiBrightnessQuery", ex);
                    }
                    finally
                    {
                        Win32.DestroyPhysicalMonitors(count, monitors);
                    }
                }
            }
        }

        return null;
    }

    // Monitors choose their own DDC/CI range; most use 0-100, some do not.
    internal static int DdcToPercent(uint min, uint current, uint max) =>
        (int)Math.Round(Math.Clamp((current - (double)min) / (max - (double)min), 0.0, 1.0) * 100.0);

    internal static uint PercentToDdc(uint min, int percent, uint max) =>
        (uint)Math.Round(min + ((max - (double)min) * Math.Clamp(percent, 0, 100) / 100.0));

    private CancellationTokenSource? _brightnessCts;
    private readonly object _brightnessLock = new();

    private void QueueHardwareBrightness(int level)
    {
        lock (_brightnessLock)
        {
            _brightnessCts?.Cancel();
            _brightnessCts?.Dispose();
            _brightnessCts = new CancellationTokenSource();
            CancellationToken token = _brightnessCts.Token;

            _ = Task.Run(async () =>
            {
                try
                {
                    await Task.Delay(60, token);
                    if (!token.IsCancellationRequested)
                    {
                        ApplyHardwareBrightness(level);
                    }
                }
                catch (OperationCanceledException)
                {
                }
            }, token);
        }
    }

    private void ApplyHardwareBrightness(int level)
    {
        // 1. WMI path
        try
        {
            using var searcher = new ManagementObjectSearcher(@"root\WMI", "SELECT * FROM WmiMonitorBrightnessMethods");
            using ManagementObjectCollection results = searcher.Get();
            foreach (ManagementObject obj in results)
            {
                using (obj)
                {
                    obj.InvokeMethod("WmiSetBrightness", new object[] { 1, (byte)Math.Clamp(level, 0, 100) });
                    return; // WMI succeeded; skip DDC/CI
                }
            }
        }
        catch (Exception ex)
        {
            _log.WriteException("WmiBrightnessApply", ex);
        }

        // 2. DDC/CI fallback: target the monitor under the cursor
        if (_hwnd == IntPtr.Zero) return;
        Win32.GetCursorPos(out Win32.POINT pt);
        IntPtr hMonitor = Win32.MonitorFromPoint(pt, Win32.MONITOR_DEFAULTTONEAREST);
        if (hMonitor == IntPtr.Zero)
        {
            hMonitor = Win32.MonitorFromWindow(_hwnd, Win32.MONITOR_DEFAULTTONEAREST);
        }
        if (Win32.GetNumberOfPhysicalMonitorsFromHMONITOR(hMonitor, out uint count) && count > 0)
        {
            var monitors = new Win32.PHYSICAL_MONITOR[count];
            if (Win32.GetPhysicalMonitorsFromHMONITOR(hMonitor, count, monitors))
            {
                try
                {
                    if (!Win32.GetMonitorBrightness(monitors[0].hPhysicalMonitor, out uint min, out _, out uint max) || max <= min)
                        (min, max) = (0, 100);
                    if (!Win32.SetMonitorBrightness(monitors[0].hPhysicalMonitor, PercentToDdc(min, level, max)))
                        _log.Write("the monitor refused the DDC/CI brightness change");
                }
                catch (Exception ex)
                {
                    _log.WriteException("DdcCiBrightnessApply", ex);
                }
                finally
                {
                    Win32.DestroyPhysicalMonitors(count, monitors);
                }
            }
        }
    }

    private bool IsOwnWebViewProcess(int pid) =>
        _webViewReady && ShellWebView.CoreWebView2 is { } core &&
        core.Environment.GetProcessInfos().Any(info => info.ProcessId == pid);

    private void SendRpcResponse(int id, object? result, string? error)
    {
        if (!_webViewReady || ShellWebView.CoreWebView2 is null || id == 0)
            return;

        string json = JsonSerializer.Serialize(new
        {
            type = "rpc-response",
            id,
            result,
            error
        });

        ShellWebView.CoreWebView2.PostWebMessageAsJson(json);
    }

    /// <summary>
    /// Host news the page must not miss while it is asleep: the latest of each kind is delivered the
    /// next time the panel opens. UI thread only.
    /// </summary>
    private readonly Dictionary<string, object?> _deferredEvents = [];

    private static bool IsDeferrable(string eventName) =>
        eventName is "canopy:theme-changed" or "hotkey-fallback" or "hotkey-failed";

    private void FlushDeferredEvents()
    {
        // Before the first load finishes nothing on the page listens yet.
        if (!_webViewReady || !_uiReadyTcs.Task.IsCompleted || _deferredEvents.Count == 0)
            return;

        KeyValuePair<string, object?>[] pending = [.. _deferredEvents];
        _deferredEvents.Clear();
        foreach ((string name, object? payload) in pending)
            EmitFrontendEvent(name, payload);
    }

    private void EmitFrontendEvent(string eventName, object? payload)
    {
        if (IsDeferrable(eventName) && (!_uiReadyTcs.Task.IsCompleted || _isSuspending || !(IsOnScreen || _slideTargetExpanded)))
        {
            _deferredEvents[eventName] = payload;
            return;
        }

        if (!_webViewReady || ShellWebView.CoreWebView2 is null)
            return;

        // Gate emissions while collapsed or suspending so we never wake the renderer or fail TrySuspendAsync
        if (_isSuspending)
            return;

        if (!IsOnScreen && !_slideTargetExpanded)
        {
            bool isLifecycleEvent = eventName is "canopy:set-open" or "caelestia:set-open" or "toggle-dropdown" or "top-hover-trigger-changed" or "diagnostic-logging-changed" or "canopy:system-theme-changed";
            if (!isLifecycleEvent)
                return;
        }
        string json = JsonSerializer.Serialize(new
        {
            type = "event",
            name = eventName,
            payload
        });

        ShellWebView.CoreWebView2.PostWebMessageAsJson(json);
    }

    /// <summary>
    /// Registers the user-configured global hotkey, surfacing failures instead of losing them.
    /// </summary>
    private void ApplyHotkeyFromSettings()
    {
        if (_hwnd == IntPtr.Zero)
        {
            return;
        }

        _ = Win32.UnregisterHotKey(_hwnd, HotkeyIdToggle);
        // An undelivered report about an earlier attempt would overwrite the hotkey the user has now.
        _deferredEvents.Remove("hotkey-fallback");
        _deferredEvents.Remove("hotkey-failed");
        string requested = _hotkey;

        if (TryRegisterHotkey(_hotkey))
        {
            _log.Write($"hotkey '{_hotkey}' registered");
            return;
        }

        _log.Write($"primary hotkey '{_hotkey}' failed; attempting fallback 'Win+Shift+Space'");
        if (TryRegisterHotkey("Win+Shift+Space"))
        {
            _hotkey = "Win+Shift+Space";
            _log.Write("fallback hotkey 'Win+Shift+Space' registered");
            EmitFrontendEvent("hotkey-fallback", new { hotkey = _hotkey, requested });
            return;
        }

        _log.Write("secondary fallback hotkey 'Alt+Space' attempting");
        if (TryRegisterHotkey("Alt+Space"))
        {
            _hotkey = "Alt+Space";
            _log.Write("fallback hotkey 'Alt+Space' registered");
            EmitFrontendEvent("hotkey-fallback", new { hotkey = _hotkey, requested });
            return;
        }

        _log.Write("all hotkey registrations failed or were rejected by Windows");
        EmitFrontendEvent("hotkey-failed", new { hotkey = _hotkey });
    }

    private bool TryRegisterHotkey(string? hotkey)
    {
        if (!Win32.TryParseHotkey(hotkey, out uint modifiers, out uint virtualKey))
        {
            return false;
        }
        return Win32.RegisterHotKey(_hwnd, HotkeyIdToggle, modifiers | Win32.MOD_NOREPEAT, virtualKey);
    }

    private void OnMasterVolumeChanged(object? sender, AudioVolumeStateChangedEventArgs e)
    {
        void Report() => EmitFrontendEvent("volume-changed", new { level = Math.Round(e.VolumePercent), muted = e.IsMuted });

        if (Dispatcher.CheckAccess())
        {
            Report();
        }
        else
        {
            Dispatcher.BeginInvoke(Report);
        }
    }

    private void EmitBatteryStatus()
    {
        var (hasBattery, percent, charging) = Win32.GetBatteryStatus();
        EmitFrontendEvent("battery-changed", new { has_battery = hasBattery, percent, charging });
    }

    // Raised on a COM notification thread, where enumerating devices can deadlock; hop off it first.
    private void OnAudioDevicesChanged(object? sender, EventArgs e) => Dispatcher.BeginInvoke(EmitMicStatus);

    private void EmitMicStatus()
    {
        try
        {
            EmitFrontendEvent("mic-changed", new
            {
                level = Math.Round(_audioController.GetMicVolumePercent()),
                muted = _audioController.GetMicMute(),
            });
        }
        catch (Exception ex)
        {
            _log.WriteException("mic status", ex);
        }
    }

    /// <summary>
    /// Applies a partial host configuration pushed from the settings surface.
    /// </summary>
    private void ApplyHostConfig(JsonElement args)
    {
        if (TryGetBool(args, "terminalEnabled", out bool terminalEnabled))
        {
            _terminalEnabled = terminalEnabled;
        }

        // Only the page's full settings push carries the hotkey.
        if (args.ValueKind == JsonValueKind.Object && args.TryGetProperty("hotkey", out _))
        {
            _hostConfigReceivedTcs.TrySetResult();
        }

        if (TryGetBool(args, "topHoverTrigger", out bool topHover))
        {
            _topHoverTriggerEnabled = topHover;
        }

        if (TryGetInt(args, "appWidth", out int appW) && TryGetInt(args, "appHeight", out int appH))
        {
            SetCustomWindowSize(appW, appH);
        }

        if (TryGetInt(args, "triggerWidth", out int width))
        {
            _topTriggerWidthPx = Math.Clamp(width, MinTriggerWidthPx, 4096);
        }

        if (TryGetInt(args, "triggerHeight", out int height))
        {
            _topTriggerHeightPx = Math.Clamp(height, 1, 60);
        }

        if (TryGetInt(args, "triggerDelayMs", out int delay))
        {
            _topTriggerDelayMs = Math.Clamp(delay, 0, 2000);
        }

        if (TryGetInt(args, "hideDebounceMs", out int debounce))
        {
            _hideDebounceMs = Math.Clamp(debounce, 50, 3000);
            _hideDebounceTimer.Interval = TimeSpan.FromMilliseconds(_hideDebounceMs);
        }

        if (TryGetBool(args, "pauseInFullscreen", out bool pauseFullscreen))
        {
            _pauseInFullscreen = pauseFullscreen;
            // Apply on the spot: previously this only took effect on the next probe tick, which is why
            // toggling the setting off and on appeared to "fix" a stuck full-screen state.
            RefreshFullscreenSuppression();
        }

        if (TryGetBool(args, "pauseInPresentation", out bool pausePresentation))
        {
            _pauseInPresentation = pausePresentation;
            RefreshFullscreenSuppression();
        }

        if (args.ValueKind == JsonValueKind.Object &&
            args.TryGetProperty("reminders", out JsonElement remindersEl) &&
            remindersEl.ValueKind == JsonValueKind.Array)
        {
            ApplyReminders(remindersEl);
        }

        if (TryGetBool(args, "quietHoursEnabled", out bool quietEnabled))
        {
            _quietHoursEnabled = quietEnabled;
        }

        if (TryGetString(args, "quietHoursStart", out string quietStart))
        {
            _quietHoursStart = quietStart;
        }

        if (TryGetString(args, "quietHoursEnd", out string quietEnd))
        {
            _quietHoursEnd = quietEnd;
        }

        if (TryGetString(args, "panelMonitorMode", out string monitorMode))
        {
            _panelMonitorMode = string.Equals(monitorMode, "primary", StringComparison.OrdinalIgnoreCase) ? "primary" : "cursor";
        }

        if (TryGetString(args, "triggerMonitorScope", out string scope))
        {
            _triggerMonitorScope = string.Equals(scope, "primary", StringComparison.OrdinalIgnoreCase) ? "primary" : "all";
        }

        if (TryGetString(args, "panelAnchor", out string anchorVal) && !string.IsNullOrWhiteSpace(anchorVal))
        {
            string clean = anchorVal.Trim().ToLowerInvariant();
            _panelAnchor = clean is "top-left" or "top-right" ? clean : "top-center";
            Win32.RECT panelMonitor = GetPanelMonitor();
            PositionWindowAtTopCenter(panelMonitor, offscreen: !IsOnScreen);
        }
        if (TryGetBool(args, "animationsEnabled", out bool animations))
        {
            _animationsEnabled = animations;
            if (!_animationsEnabled)
            {
                StopSlideAnimation();
            }
        }

        if (TryGetInt(args, "animationDurationMs", out int duration))
        {
            _animationDurationMs = Math.Clamp(duration, 0, 2000);
        }

        if (TryGetBool(args, "suspendWhenClosed", out bool suspend))
        {
            _suspendWhenClosed = suspend;
            if (!IsOnScreen)
            {
                if (_suspendWhenClosed)
                {
                    _ = SuspendWebViewAsync();
                }
                else
                {
                    ResumeWebView();
                }
            }
        }

        if (TryGetBool(args, "diagnosticLogging", out bool logging))
        {
            _log.Enabled = logging;
            _log.Write($"diagnostic logging {(logging ? "enabled" : "disabled")}");
        }

        if (TryGetBool(args, "showPanelOnLaunch", out bool showOnLaunch))
        {
            _showPanelOnLaunch = showOnLaunch;
            HostPreferences.SaveShowPanelOnLaunch(showOnLaunch);
        }

        if (TryGetString(args, "hotkey", out string hotkey) &&
            !string.IsNullOrWhiteSpace(hotkey) &&
            !string.Equals(hotkey, _hotkey, StringComparison.Ordinal))
        {
            _hotkey = hotkey;
            ApplyHotkeyFromSettings();
        }

        if (TryGetString(args, "themeAccent", out string themeAccent) && !string.IsNullOrWhiteSpace(themeAccent))
        {
            _currentThemeAccent = themeAccent;
        }

        if (TryGetString(args, "themeBg", out string themeBg) && !string.IsNullOrWhiteSpace(themeBg))
        {
            _currentThemeBg = themeBg;
        }

        if (TryGetBool(args, "islandPill", out bool islandPill))
        {
            if (islandPill != _islandPillEnabled)
            {
                _islandPillEnabled = islandPill;
                HostPreferences.SaveIslandPill(islandPill);
                _log.Write($"island pill {(islandPill ? "enabled" : "disabled")}");
            }

            if (islandPill)
            {
                // Avoid a duplicate false event when ReconcilePill is about to transition into pill mode.
                bool willReconcileShow = !_isExpanded && PillModeActive && !_pillResident;
                if (!willReconcileShow)
                {
                    EmitOpenState(_isExpanded);
                }
            }
        }

        if (args.ValueKind == JsonValueKind.Object &&
            args.TryGetProperty("islandRegion", out JsonElement regionEl) &&
            TryGetDouble(regionEl, "x", out double regionX) &&
            TryGetDouble(regionEl, "y", out double regionY) &&
            TryGetDouble(regionEl, "w", out double regionW) &&
            TryGetDouble(regionEl, "h", out double regionH) &&
            regionW > 1.0 && regionH > 1.0)
        {
            _pillCssRect = new CssRect(regionX, regionY, regionW, regionH);
            if (_pillResident && !_isExpanded && !_pillRegionTimer.IsEnabled)
            {
                ApplyPillRegion();
            }
        }

        ReconcilePill();
    }

    private object BuildHostConfigPayload() => new
    {
        triggerWidth = _topTriggerWidthPx,
        triggerHeight = _topTriggerHeightPx,
        triggerDelayMs = _topTriggerDelayMs,
        hideDebounceMs = _hideDebounceMs,
        pauseInFullscreen = _pauseInFullscreen,
        pauseInPresentation = _pauseInPresentation,
        quietHoursEnabled = _quietHoursEnabled,
        quietHoursStart = _quietHoursStart,
        quietHoursEnd = _quietHoursEnd,
        panelMonitorMode = _panelMonitorMode,
        triggerMonitorScope = _triggerMonitorScope,
        animationsEnabled = _animationsEnabled,
        animationDurationMs = _animationDurationMs,
        suspendWhenClosed = _suspendWhenClosed,
        showPanelOnLaunch = _showPanelOnLaunch,
        hotkey = _hotkey,
        panelAnchor = _panelAnchor,
        diagnosticLogging = _log.Enabled,
        wallpaperDirectory = _wallpaperService.WallpapersDirectory,
        triggerSuppressed = _fullscreenAppActive,
        webViewSuspended = ShellWebView.CoreWebView2?.IsSuspended ?? false,
    };

    private static bool TryGetInt(JsonElement args, string name, out int value)
    {
        value = 0;
        if (args.ValueKind != JsonValueKind.Object ||
            !args.TryGetProperty(name, out JsonElement element) ||
            element.ValueKind != JsonValueKind.Number)
        {
            return false;
        }

        if (element.TryGetInt32(out value))
        {
            return true;
        }

        if (element.TryGetDouble(out double d))
        {
            value = (int)Math.Round(d);
            return true;
        }

        return false;
    }

    private static bool TryGetDouble(JsonElement args, string name, out double value)
    {
        value = 0;
        return args.ValueKind == JsonValueKind.Object &&
               args.TryGetProperty(name, out JsonElement element) &&
               element.ValueKind == JsonValueKind.Number &&
               element.TryGetDouble(out value) &&
               double.IsFinite(value);
    }

    private static bool TryGetBool(JsonElement args, string name, out bool value)
    {
        value = false;
        if (args.ValueKind != JsonValueKind.Object || !args.TryGetProperty(name, out JsonElement element))
        {
            return false;
        }

        if (element.ValueKind is not (JsonValueKind.True or JsonValueKind.False))
        {
            return false;
        }

        value = element.GetBoolean();
        return true;
    }

    private static bool TryGetString(JsonElement args, string name, out string value)
    {
        value = string.Empty;
        if (args.ValueKind != JsonValueKind.Object ||
            !args.TryGetProperty(name, out JsonElement element))
        {
            return false;
        }

        if (element.ValueKind == JsonValueKind.String)
        {
            value = element.GetString() ?? string.Empty;
            return true;
        }

        if (element.ValueKind == JsonValueKind.Number)
        {
            value = element.GetRawText();
            return true;
        }

        return false;
    }

    private IntPtr WndProc(IntPtr hwnd, int msg, IntPtr wParam, IntPtr lParam, ref bool handled)
    {
        if ((uint)msg == Win32.WM_TASKBARCREATED)
        {
            _log.Write("WM_TASKBARCREATED received (explorer restarted); recreating tray icon");
            // The shell rebuilt the notification area, so the old icon handle must be released here:
            // InitializeTrayIcon would otherwise overwrite the reference and leak the GDI handle.
            _trayIconObj?.Dispose();
            _trayIconObj = null;
            _trayIconCreated = false;
            InitializeTrayIcon();
        }

        if (msg == Win32.WM_HOTKEY)
        {
            if (wParam.ToInt32() == HotkeyIdToggle)
            {
                ToggleDropdown();
                handled = true;
            }
        }
        else if (msg == Win32.WM_TRAYICON)
        {
            int mouseMsg = (int)lParam.ToInt64() & 0xFFFF;
            if (mouseMsg == 0x0202) // WM_LBUTTONUP
            {
                ToggleDropdown();
                handled = true;
            }
            else if (mouseMsg == 0x0205) // WM_RBUTTONUP
            {
                ShowTrayContextMenu();
                handled = true;
            }
        }
        else if (msg == Win32.WM_ERASEBKGND)
        {
            // Suppress GDI background painting to prevent white flash during slide/resize transitions
            handled = true;
            return (IntPtr)1;
        }
        else if (msg == Win32.WM_DPICHANGED || msg == Win32.WM_DISPLAYCHANGE)
        {
            _log.Write($"display geometry changed (msg=0x{msg:X4})");
            // Not marked handled: WPF has to update its own scale first, and it then applies the size
            // Windows suggests. The panel is put back in place right after.
            if (!_placingWindow)
                _ = Dispatcher.InvokeAsync(RepositionAfterDisplayChange);
        }
        else if (msg == Win32.WM_POWERBROADCAST)
        {
            int powerEvent = wParam.ToInt32();
            if (powerEvent == Win32.PBT_APMSUSPEND)
            {
                _log.Write("system entering sleep (PBT_APMSUSPEND)");
                _audioController.PauseCapture();
                _audioSessions.Pause();
                _systemMonitorService.Pause();
            }
            else if (powerEvent is Win32.PBT_APMRESUMESUSPEND or Win32.PBT_APMRESUMEAUTOMATIC)
            {
                _log.Write("system resumed from sleep; re-syncing services");
                if (_isExpanded)
                {
                    _audioController.ResumeCapture();
                    _audioSessions.Resume();
                    _systemMonitorService.Resume();
                }
            }
            handled = true;
        }
        else if (msg == Win32.WM_WININICHANGE)
        {
            string? section = lParam != IntPtr.Zero ? Marshal.PtrToStringAuto(lParam) : null;
            if (section == "ImmersiveColorSet" || section == null)
            {
                bool isDark = Win32.IsSystemInDarkMode();
                EmitFrontendEvent("canopy:system-theme-changed", new { isDark });
            }
        }

        return IntPtr.Zero;
    }

    public void ToggleDropdown()
    {
        if (_isExpanded)
        {
            CollapsePanel();
        }
        else
        {
            ExpandWithPreviewGrace();
        }
    }

    public void ExpandWithPreviewGrace()
    {
        _ignoreAutoHideUntilUtc = DateTime.UtcNow.AddSeconds(5.0);
        _hideDebounceTimer.Stop();
        ExpandPanel(GetPanelMonitor());
    }

    private static Win32.RECT GetActiveMonitorBounds()
    {
        if (Win32.GetCursorPos(out Win32.POINT cursor))
        {
            IntPtr hMon = Win32.MonitorFromPoint(cursor, Win32.MONITOR_DEFAULTTONEAREST);
            Win32.MONITORINFO mi = new() { cbSize = Marshal.SizeOf<Win32.MONITORINFO>() };
            if (Win32.GetMonitorInfo(hMon, ref mi))
            {
                return mi.rcMonitor;
            }
        }

        return Win32.GetPrimaryMonitorBounds();
    }

    /// <summary>
    /// Monitor the panel is hosted on: the monitor under the cursor, or the primary monitor when
    /// the user pinned the panel there.
    /// </summary>
    private Win32.RECT GetPanelMonitor() =>
        string.Equals(_panelMonitorMode, "primary", StringComparison.OrdinalIgnoreCase)
            ? Win32.GetPrimaryMonitorBounds()
            : GetActiveMonitorBounds();

    private static bool IsSameMonitor(Win32.RECT a, Win32.RECT b) =>
        a.Left == b.Left && a.Top == b.Top && a.Width == b.Width && a.Height == b.Height;

    /// <summary>
    /// Target Y for a monitor in device-independent units: on-screen (flush to the top edge) or
    /// parked far enough above it that the panel cannot be seen or hovered.
    /// </summary>
    private int CalculatePhysicalX(Win32.RECT monitor, int physicalWidth)
    {
        return _panelAnchor switch
        {
            "top-left" => monitor.Left + 24,
            "top-right" => monitor.Left + monitor.Width - physicalWidth - 24,
            _ => monitor.Left + ((monitor.Width - physicalWidth) / 2),
        };
    }

    private bool IsCursorInTriggerWidth(int cursorX, Win32.RECT monitor, int effectiveTriggerWidth)
    {
        if (_panelAnchor == "top-left")
        {
            return cursorX >= monitor.Left && cursorX <= (monitor.Left + effectiveTriggerWidth);
        }
        if (_panelAnchor == "top-right")
        {
            return cursorX <= (monitor.Left + monitor.Width) && cursorX >= (monitor.Left + monitor.Width - effectiveTriggerWidth);
        }
        int centerX = monitor.Left + (monitor.Width / 2);
        return Math.Abs(cursorX - centerX) <= (effectiveTriggerWidth / 2);
    }

    /// <summary>
    /// Moves the window in physical pixels; WPF picks the new position up by itself. Crossing to a
    /// monitor with another scale makes WPF resize the window during the first call, so it is repeated.
    /// </summary>
    private void PlaceWindow(int x, int y, int width, int height)
    {
        if (_hwnd == IntPtr.Zero)
            return;

        _placingWindow = true;
        try
        {
            uint dpiBefore = Win32.GetDpiForWindow(_hwnd);
            Win32.SetWindowPos(_hwnd, IntPtr.Zero, x, y, width, height, Win32.SWP_NOZORDER | Win32.SWP_NOACTIVATE);
            if (Win32.GetDpiForWindow(_hwnd) != dpiBefore)
                Win32.SetWindowPos(_hwnd, IntPtr.Zero, x, y, width, height, Win32.SWP_NOZORDER | Win32.SWP_NOACTIVATE);
        }
        finally
        {
            _placingWindow = false;
        }
    }

    private void RepositionAfterDisplayChange()
    {
        // The remembered monitor bounds may describe a display that was rescaled or unplugged.
        Win32.RECT monitor = GetPanelMonitor();
        bool wasSliding = _isSlideRenderingHooked;
        StopSlideAnimation();
        if (IsOnScreen)
            _expandedMonitor = monitor;
        PositionWindowAtTopCenter(monitor, offscreen: !IsOnScreen);
        ApplyRoundedRegionForCurrentDpi();
        // The interrupted slide still has to wake or suspend the page.
        if (wasSliding)
            OnSlideFinished();
    }

    private void PositionWindowAtTopCenter(Win32.RECT monitor, bool offscreen)
    {
        var (_, scaleY, physicalWidth, physicalHeight) = GetDpiScaleAndPhysicalSize(monitor);

        int physicalX = CalculatePhysicalX(monitor, physicalWidth);
        int physicalY = offscreen
            ? monitor.Top - physicalHeight - (int)Math.Round(100 * scaleY)
            : monitor.Top;

        PlaceWindow(physicalX, physicalY, physicalWidth, physicalHeight);
        ApplyAdaptiveZoom(monitor);
    }

    /// <summary>
    /// Slides the window to its expanded or collapsed Y position with a VSync-locked ease-out curve,
    /// moving the window using native SetWindowPos to eliminate WPF layout passes and micro-stutter.
    /// </summary>
    private void SlideTo(bool expanded, Win32.RECT monitor)
    {
        var (_, scaleY, physicalWidth, physicalHeight) = GetDpiScaleAndPhysicalSize(monitor);

        int physicalX = CalculatePhysicalX(monitor, physicalWidth);
        int physicalTargetY = expanded
            ? monitor.Top
            : monitor.Top - physicalHeight - (int)Math.Round(100 * scaleY);

        int currentPhysicalY = physicalTargetY;
        if (_hwnd != IntPtr.Zero && Win32.GetWindowRect(_hwnd, out var currentRect))
        {
            currentPhysicalY = currentRect.Top;
        }

        int duration = _animationDurationMs > 0 ? _animationDurationMs : 280;
        bool animate = _animationsEnabled && duration > 0 && Win32.AreSystemAnimationsEnabled() && Math.Abs(currentPhysicalY - physicalTargetY) > 2;

        StopSlideAnimation();

        _slideTargetExpanded = expanded;
        _slidePhysicalX = physicalX;
        _slideToPhysicalY = physicalTargetY;
        _slideWidth = physicalWidth;
        _slideHeight = physicalHeight;

        if (!animate)
        {
            PlaceWindow(physicalX, physicalTargetY, physicalWidth, physicalHeight);
            ApplyAdaptiveZoom(monitor);
            OnSlideFinished();
            return;
        }

        if (expanded)
        {
            _slideFromPhysicalY = physicalTargetY - physicalHeight - (int)Math.Round(100 * scaleY);
            PlaceWindow(physicalX, _slideFromPhysicalY, physicalWidth, physicalHeight);
            ApplyAdaptiveZoom(monitor);
        }
        else
        {
            _slideFromPhysicalY = currentPhysicalY;
        }
        _slideDurationMs = duration;
        _slideStopwatch.Restart();
        CompositionTarget.Rendering += OnCompositionRendering;
        _isSlideRenderingHooked = true;
    }


    private void OnCompositionRendering(object? sender, EventArgs e)
    {
        double elapsed = _slideStopwatch.Elapsed.TotalMilliseconds;
        double progress = _slideDurationMs <= 0 ? 1.0 : Math.Clamp(elapsed / _slideDurationMs, 0.0, 1.0);
        double eased = 1.0 - Math.Pow(1.0 - progress, 3.0);

        int currentY = (int)Math.Round(_slideFromPhysicalY + ((_slideToPhysicalY - _slideFromPhysicalY) * eased));
        if (_hwnd != IntPtr.Zero)
        {
            PlaceWindow(_slidePhysicalX, currentY, _slideWidth, _slideHeight);
        }

        if (progress >= 1.0)
        {
            StopSlideAnimation();
            OnSlideFinished();
        }
    }

    private void StopSlideAnimation()
    {
        if (_isSlideRenderingHooked)
        {
            CompositionTarget.Rendering -= OnCompositionRendering;
            _isSlideRenderingHooked = false;
        }
        _slideStopwatch.Stop();
    }

    private async void OnSlideFinished()
    {
        if (_slideTargetExpanded)
        {
            ApplyRoundedRegionForCurrentDpi();
            ResumeWebView();
            EmitBatteryStatus();
            return;
        }

        Win32.SetClickThrough(_hwnd, clickThrough: true);
        _audioController.PauseCapture();
        _audioSessions.Pause();
        _systemMonitorService.Pause();
        await SuspendWebViewAsync();
    }

    /// <summary>
    /// WebView2 only suspends while it is hidden, so the control has to be collapsed first;
    /// otherwise every JS timer and animation keeps burning CPU behind the parked panel.
    /// </summary>
    private async Task SuspendWebViewAsync()
    {
        if (!_suspendWhenClosed || !_webViewReady || ShellWebView.CoreWebView2 is null)
        {
            return;
        }

        _suspendCts?.Cancel();
        _suspendCts?.Dispose();
        _suspendCts = new CancellationTokenSource();
        var token = _suspendCts.Token;
        _isSuspending = true;
        try
        {
            ShellWebView.Visibility = Visibility.Collapsed;
            await Task.Delay(100, token);
            if (!_isExpanded && !_pillResident && !_slideTargetExpanded && ShellWebView.CoreWebView2 is not null)
            {
                ShellWebView.CoreWebView2.MemoryUsageTargetLevel = CoreWebView2MemoryUsageTargetLevel.Low;
                await ShellWebView.CoreWebView2.TrySuspendAsync();
            }
        }
        catch (OperationCanceledException)
        {
            // Canceled by rapid ResumeWebView
        }
        catch (Exception ex)
        {
            _log.WriteException("suspend webview", ex);
        }
        finally
        {
            _isSuspending = false;
        }
    }

    private void ResumeWebView()
    {
        _suspendCts?.Cancel();
        _suspendCts?.Dispose();
        _suspendCts = null;
        _isSuspending = false;
        ShellWebView.Visibility = Visibility.Visible;
        if (!_webViewReady || ShellWebView.CoreWebView2 is null)
        {
            return;
        }

        try
        {
            ShellWebView.CoreWebView2.MemoryUsageTargetLevel = CoreWebView2MemoryUsageTargetLevel.Normal;
            ShellWebView.CoreWebView2.Resume();
        }
        catch (Exception ex)
        {
            _log.WriteException("resume webview", ex);
        }
    }

    /// <summary>
    /// Checks whether the foreground window is a borderless fullscreen application (such as a DXGI Flip Model
    /// game or fullscreen video player) covering the entire physical display bounds rather than just rcWork.
    /// </summary>
    private bool IsForegroundWindowFullscreen(Win32.RECT monitor)
    {
        IntPtr fg = Win32.GetForegroundWindow();
        if (fg != IntPtr.Zero && fg != _hwnd)
        {
            if (Win32.IsZoomed(fg) || IsForegroundWindowNonGame())
            {
                return false;
            }

            string className = Win32.GetWindowClassName(fg);
            if (!string.Equals(className, "Progman", StringComparison.OrdinalIgnoreCase) &&
                !string.Equals(className, "WorkerW", StringComparison.OrdinalIgnoreCase) &&
                !string.Equals(className, "Shell_TrayWnd", StringComparison.OrdinalIgnoreCase) &&
                !string.Equals(className, "Shell_SecondaryTrayWnd", StringComparison.OrdinalIgnoreCase))
            {
                if (Win32.GetWindowRect(fg, out Win32.RECT fgRect))
                {
                    IntPtr hMon = Win32.MonitorFromWindow(fg, Win32.MONITOR_DEFAULTTONEAREST);
                    Win32.MONITORINFO mi = new() { cbSize = Marshal.SizeOf<Win32.MONITORINFO>() };
                    if (!Win32.GetMonitorInfo(hMon, ref mi))
                    {
                        mi.rcMonitor = monitor;
                    }
                    if (IsSameMonitor(mi.rcMonitor, monitor))
                    {
                        if (fgRect.Left <= mi.rcMonitor.Left &&
                            fgRect.Top <= mi.rcMonitor.Top &&
                            fgRect.Right >= mi.rcMonitor.Right &&
                            fgRect.Bottom >= mi.rcMonitor.Bottom)
                        {
                            return true;
                        }
                    }
                }
            }
        }
        // to detect borderless fullscreen games that lost foreground focus to another display.
        Win32.POINT centerPoint = new() { X = monitor.Left + (monitor.Width / 2), Y = monitor.Top + (monitor.Height / 2) };
        IntPtr centerHwnd = Win32.GetAncestor(Win32.WindowFromPoint(centerPoint), Win32.GA_ROOT);
        if (centerHwnd != IntPtr.Zero && centerHwnd != _hwnd)
        {
            if (Win32.IsZoomed(centerHwnd))
            {
                return false;
            }

            string className = Win32.GetWindowClassName(centerHwnd);
            if (!string.Equals(className, "Progman", StringComparison.OrdinalIgnoreCase) &&
                !string.Equals(className, "WorkerW", StringComparison.OrdinalIgnoreCase) &&
                !string.Equals(className, "Shell_TrayWnd", StringComparison.OrdinalIgnoreCase) &&
                !string.Equals(className, "Shell_SecondaryTrayWnd", StringComparison.OrdinalIgnoreCase))
            {
                if (Win32.GetWindowRect(centerHwnd, out Win32.RECT centerRect))
                {
                    if (centerRect.Left <= monitor.Left + 2 &&
                        centerRect.Top <= monitor.Top + 2 &&
                        centerRect.Right >= monitor.Right - 2 &&
                        centerRect.Bottom >= monitor.Bottom - 2)
                    {
                        string proc = Win32.GetWindowProcessName(centerHwnd);
                        string title = Win32.GetWindowText(centerHwnd);
                        if (title.Contains("Discord", StringComparison.OrdinalIgnoreCase) ||
                            proc.Contains("Discord", StringComparison.OrdinalIgnoreCase))
                        {
                            return false;
                        }
                        if (!string.IsNullOrEmpty(proc) && !NonGameProcessNames.Contains(proc))
                        {
                            return true;
                        }
                    }
                }
            }
        }
        return false;
    }

    /// <summary>
    /// Checks if another physical monitor is stacked directly above this monitor at the cursor X position.
    /// If so, the top boundary is an internal screen transition rather than a physical screen bezel.
    /// </summary>
    private static bool HasStackedMonitorAbove(int cursorX, int monitorTop)
    {
        var pointAbove = new Win32.POINT { X = cursorX, Y = monitorTop - 2 };
        IntPtr hMonAbove = Win32.MonitorFromPoint(pointAbove, Win32.MONITOR_DEFAULTTONULL);
        return hMonAbove != IntPtr.Zero;
    }

    /// <summary>
    /// True when the foreground window belongs to a browser or Windows shell surface that composites
    /// through Direct3D. Those report the same shell notification state as a game, so they must be
    /// exempted before any full-screen suppression is applied.
    /// </summary>
    private bool IsForegroundWindowNonGame()
    {
        IntPtr fg = Win32.GetForegroundWindow();
        if (fg == IntPtr.Zero || fg == _hwnd)
        {
            return false;
        }

        if (Win32.IsZoomed(fg))
        {
            return true;
        }

        string className = Win32.GetWindowClassName(fg);
        if (string.Equals(className, "Progman", StringComparison.OrdinalIgnoreCase) ||
            string.Equals(className, "WorkerW", StringComparison.OrdinalIgnoreCase) ||
            string.Equals(className, "Shell_TrayWnd", StringComparison.OrdinalIgnoreCase) ||
            string.Equals(className, "Shell_SecondaryTrayWnd", StringComparison.OrdinalIgnoreCase) ||
            string.Equals(className, "CabinetWClass", StringComparison.OrdinalIgnoreCase) ||
            string.Equals(className, "CASCADIA_HOSTING_WINDOW_CLASS", StringComparison.OrdinalIgnoreCase))
        {
            return true;
        }

        string processName = Win32.GetWindowProcessName(fg);
        if (processName.Contains("Discord", StringComparison.OrdinalIgnoreCase))
        {
            return true;
        }

        if (processName.Length > 0 && NonGameProcessNames.Contains(processName))
        {
            return true;
        }

        // Title lookup is a cross-process window message; only pay for it when the process name was inconclusive.
        return Win32.GetWindowText(fg).Contains("Discord", StringComparison.OrdinalIgnoreCase);
    }
    /// <summary>
    /// True while the automatic hover trigger must stay silent: quiet hours, a full-screen game
    /// (borderless or exclusive fullscreen), or a presentation.
    /// </summary>
    private bool ShouldSuppressTrigger(Win32.RECT currentMonitor)
    {
        if (_dndEnabled)
        {
            return true;
        }

        if (_quietHoursEnabled && IsWithinQuietHours(_quietHoursStart, _quietHoursEnd, TimeOnly.FromDateTime(DateTime.Now)))
        {
            return true;
        }

        // Browsers and shell surfaces are never games, no matter what the shell state reports.
        bool nonGameForeground = IsForegroundWindowNonGame();

        // Direct borderless fullscreen detection (DXGI Flip Model games, fullscreen video)
        if (!nonGameForeground && _pauseInFullscreen && IsForegroundWindowFullscreen(currentMonitor))
        {
            return true;
        }

        int state = Win32.QueryUserNotificationState();
        return state switch
        {
            Win32.QUNS_RUNNING_D3D_FULL_SCREEN => _pauseInFullscreen && !nonGameForeground && IsForegroundWindowFullscreen(currentMonitor),
            Win32.QUNS_PRESENTATION_MODE => _pauseInPresentation,
            // For QUNS_BUSY, only suppress if the foreground window is truly covering rcMonitor
            Win32.QUNS_BUSY => _pauseInFullscreen && !nonGameForeground && IsForegroundWindowFullscreen(currentMonitor),
            _ => false,
        };
    }

    /// <summary>
    /// Recomputes the suppression flag immediately instead of waiting for the next probe tick, so
    /// flipping the fullscreen/game toggle in Settings takes effect on the spot.
    /// </summary>
    private void RefreshFullscreenSuppression()
    {
        _fullscreenAppActive = ShouldSuppressTrigger(GetActiveMonitorBounds());
    }

    private void ApplyReminders(JsonElement remindersEl)
    {
        _reminders.Replace(remindersEl);
        _log.Write($"reminders synced ({_reminders.Count})");
        CheckDueReminders();
    }

    /// <summary>
    /// Shows every reminder that came due. While the session is locked, quiet hours or do-not-disturb
    /// are on, or a full-screen game owns the foreground, they wait until that ends.
    /// </summary>
    private void CheckDueReminders()
    {
        // Quiet hours arrive with the page's first config push; alerting before that could ignore them.
        if (!_hostConfigReceivedTcs.Task.IsCompleted)
            return;

        DateTime now = DateTime.Now;
        foreach (HostReminder reminder in _reminders.TakeDue(now, ShouldHoldReminders))
            ShowReminder(reminder, now);
    }

    private void ShowDueTimerAlert()
    {
        if (_timerAlerts.TakeDue(DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()) is { } message)
            NotificationWindow.ShowNotification(message, "Canopy Timer", _currentThemeAccent, _currentThemeBg);
    }

    private void ArmTimerAlert()
    {
        _timerAlertTimer.Stop();
        if (_timerAlerts.NextAt is not long at)
            return;

        // Never further ahead than the longest wait, so sleep or a clock change cannot leave it far off.
        double wait = at - DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        _timerAlertTimer.Interval = TimeSpan.FromMilliseconds(Math.Clamp(wait, MinTimerAlertWaitMs, MaxTimerAlertWaitMs));
        _timerAlertTimer.Start();
    }

    private bool ShouldHoldReminders()
    {
        bool hold = _sessionLocked || _fullscreenAppActive || ShouldSuppressTrigger(Win32.GetPrimaryMonitorBounds());
        if (hold)
            _log.Write("reminder held (locked, quiet or full-screen)");
        return hold;
    }

    private void OnSessionSwitch(object sender, SessionSwitchEventArgs e)
    {
        if (e.Reason == SessionSwitchReason.SessionLock)
        {
            _sessionLocked = true;
        }
        else if (e.Reason == SessionSwitchReason.SessionUnlock)
        {
            _sessionLocked = false;
            _ = Dispatcher.InvokeAsync(CheckDueReminders);
        }
    }

    /// <summary>
    /// Triggers the standalone raindrop -> pill capsule notification popup at the top of the screen.
    /// Works whether Canopy is open or closed, staying topmost above other applications without taking focus.
    /// </summary>
    private void ShowReminder(HostReminder reminder, DateTime now)
    {
        _log.Write("reminder fired");
        string text = reminder.Text;
        if (now - reminder.Due > TimeSpan.FromMinutes(2))
        {
            string due = reminder.Due.ToString(reminder.Due.Date == now.Date ? "t" : "g", System.Globalization.CultureInfo.CurrentCulture);
            text = $"{text} (was due {due})";
        }
        NotificationWindow.ShowNotification(
            text,
            "Canopy Reminder",
            _currentThemeAccent,
            _currentThemeBg,
            onSnooze: () => _reminders.Snooze(reminder, DateTime.Now));
        if (_isExpanded)
        {
            EmitFrontendEvent("canopy:notification", new
            {
                message = $"Reminder: {text}",
                title = "Canopy Reminder",
                kind = "reminder",
            });
        }
    }

    internal static bool IsWithinQuietHours(string quietStart, string quietEnd, TimeOnly now)
    {
        if (!TimeOnly.TryParse(quietStart, System.Globalization.CultureInfo.InvariantCulture, out TimeOnly start) ||
            !TimeOnly.TryParse(quietEnd, System.Globalization.CultureInfo.InvariantCulture, out TimeOnly end))
        {
            return false;
        }

        return start <= end
            ? now >= start && now < end
            : now >= start || now < end;
    }

    private bool _primarySuppressed;
    private long _primarySuppressedProbeTick;

    /// <summary>
    /// Full suppression probe (foreground window, shell notification state) for the primary monitor,
    /// re-evaluated at most every 250 ms instead of on every 25 ms cursor tick.
    /// </summary>
    private bool IsPrimaryMonitorSuppressed(Win32.RECT primaryMonitor)
    {
        long now = Environment.TickCount64;
        if (now - _primarySuppressedProbeTick >= 250)
        {
            _primarySuppressed = ShouldSuppressTrigger(primaryMonitor);
            _primarySuppressedProbeTick = now;
        }

        return _primarySuppressed;
    }

    private void OnCursorPollTick(object? sender, EventArgs e)
    {
        if (!Win32.GetCursorPos(out Win32.POINT cursor))
        {
            return;
        }

        Win32.RECT cursorMonitor = GetActiveMonitorBounds();
        Win32.RECT primaryMonitor = Win32.GetPrimaryMonitorBounds();
        bool onPrimary = IsSameMonitor(cursorMonitor, primaryMonitor);

        // Out-of-scope monitors must not even be sampled, so a stray cursor at the top of a
        // secondary display can never summon the panel.
        bool scopeAllows = string.Equals(_triggerMonitorScope, "all", StringComparison.OrdinalIgnoreCase) || onPrimary;
        Win32.RECT evaluationMonitor = _isExpanded && _expandedMonitor.Width > 0 ? _expandedMonitor : cursorMonitor;
        int effectiveTriggerWidth = Math.Clamp(_topTriggerWidthPx, 100, evaluationMonitor.Width);
        int triggerHeight = Math.Max(26, _topTriggerHeightPx);
        bool inTopTriggerZone;
        if (!_isExpanded)
        {
            // Collapsed: tight bezel catch zone scaled by monitor DPI so it stays reachable at 4K/200%
            uint dpi = Win32.GetDpiForMonitorBounds(cursorMonitor);
            double scaleY = dpi > 0 ? dpi / 96.0 : 1.0;
            int scaledTriggerMargin = (int)Math.Round(3.0 * scaleY);
            bool atBezelEdge = cursor.Y >= (cursorMonitor.Top - 10) && cursor.Y <= (cursorMonitor.Top + Math.Max(2, scaledTriggerMargin));
            bool notStackedAbove = !HasStackedMonitorAbove(cursor.X, cursorMonitor.Top);
            inTopTriggerZone = scopeAllows && atBezelEdge && notStackedAbove && IsCursorInTriggerWidth(cursor.X, evaluationMonitor, effectiveTriggerWidth);
        }
        else
        {
            // Expanded: keep open while hovering inside the card (plus margin) or the trigger band on the active panel display
            bool inTriggerBand = cursor.Y >= (evaluationMonitor.Top - 10) && cursor.Y <= (evaluationMonitor.Top + triggerHeight);
            inTopTriggerZone = scopeAllows && inTriggerBand && IsCursorInTriggerWidth(cursor.X, evaluationMonitor, effectiveTriggerWidth);
        }
        // If user set panelMonitorMode to "primary" but the primary monitor has a fullscreen game running,
        // automatically fall back to cursorMonitor so the panel can open on the non-gaming screen.
        Win32.RECT panelTarget = string.Equals(_panelMonitorMode, "primary", StringComparison.OrdinalIgnoreCase)
            ? (IsPrimaryMonitorSuppressed(primaryMonitor) ? cursorMonitor : primaryMonitor)
            : cursorMonitor;

        if (!_isExpanded)
        {
            bool monitorChanged = !IsSameMonitor(panelTarget, _lastProbedMonitor);
            if (monitorChanged || inTopTriggerZone || _fullscreenProbeCounter++ % 8 == 0)
            {
                _lastProbedMonitor = panelTarget;
                _fullscreenAppActive = ShouldSuppressTrigger(panelTarget);
            }
            ReconcilePill();
            // Never drop the panel over a game, during quiet hours, or out of scope — the hotkey and
            // the tray menu still open it on demand.
            if (!_topHoverTriggerEnabled || _fullscreenAppActive || !inTopTriggerZone)
            {
                _hoverEnteredTriggerUtc = DateTime.MinValue;
                if (_fullscreenAppActive && _cursorPollTimer.Interval.TotalMilliseconds < 500)
                {
                    _cursorPollTimer.Interval = TimeSpan.FromMilliseconds(500);
                }
                else if (!_fullscreenAppActive && _cursorPollTimer.Interval.TotalMilliseconds != 60)
                {
                    _cursorPollTimer.Interval = TimeSpan.FromMilliseconds(60);
                }
                return;
            }
            if (_cursorPollTimer.Interval.TotalMilliseconds > 25)
            {
                _cursorPollTimer.Interval = TimeSpan.FromMilliseconds(25);
            }

            // Require ~120ms hover dwell time before expanding to avoid accidental triggers
            int dwellMs = Math.Max(120, _topTriggerDelayMs);
            if (_hoverEnteredTriggerUtc == DateTime.MinValue)
            {
                _hoverEnteredTriggerUtc = DateTime.UtcNow;
                return;
            }

            if ((DateTime.UtcNow - _hoverEnteredTriggerUtc).TotalMilliseconds >= dwellMs)
            {
                _hoverEnteredTriggerUtc = DateTime.MinValue;
                _hideDebounceTimer.Stop();
                ExpandPanel(panelTarget);
            }
            return;
        }

        if (_isResizingWindow)
        {
            if (_hideDebounceTimer.IsEnabled)
            {
                _hideDebounceTimer.Stop();
            }
            return;
        }

        bool isInsideCard = IsCursorInsideWindow(cursor);
        if (isInsideCard || inTopTriggerZone)
        {
            if (_hideDebounceTimer.IsEnabled)
            {
                _hideDebounceTimer.Stop();
            }
            return;
        }

        if (_dialogOpen || DateTime.UtcNow < _ignoreAutoHideUntilUtc)
        {
            _hideDebounceTimer.Stop();
            return;
        }

        // A reminder banner owns the panel until it finishes its drop/expand animation.
        if (_notificationVisible)
        {
            _hideDebounceTimer.Stop();
            return;
        }

        if (Win32.IsAnyMouseButtonDown())
        {
            _hideDebounceTimer.Stop();
            CollapsePanel();
            return;
        }

        if (!_hideDebounceTimer.IsEnabled)
        {
            _hideDebounceTimer.Start();
        }
    }

    /// <summary>
    /// Uses physical Win32 GetWindowRect coordinates so there is zero DPI scaling mismatch with GetCursorPos.
    /// </summary>
    private bool IsCursorInsideWindow(Win32.POINT screenCursor)
    {
        if (_hwnd == IntPtr.Zero || !Win32.GetWindowRect(_hwnd, out Win32.RECT rect))
            return false;

        return screenCursor.X >= (rect.Left - 6) &&
               screenCursor.X <= (rect.Right + 6) &&
               screenCursor.Y >= (rect.Top - 6) &&
               screenCursor.Y <= (rect.Bottom + 10);
    }

    private void OnHideDebounceTimerTick(object? sender, EventArgs e)
    {
        _hideDebounceTimer.Stop();
        if (_isResizingWindow || _dialogOpen || !_isExpanded || _notificationVisible)
            return;

        if (Win32.GetCursorPos(out Win32.POINT cursor))
        {
            Win32.RECT monitor = _expandedMonitor.Width > 0 ? _expandedMonitor : GetActiveMonitorBounds();
            int effectiveTriggerWidth = Math.Clamp(_topTriggerWidthPx, 100, monitor.Width);
            int triggerHeight = Math.Max(26, _topTriggerHeightPx);
            bool inTrigger = cursor.Y >= (monitor.Top - 12) &&
                             cursor.Y <= (monitor.Top + triggerHeight) &&
                             IsCursorInTriggerWidth(cursor.X, monitor, effectiveTriggerWidth);
            if (IsCursorInsideWindow(cursor) || inTrigger)
                return;
        }

        CollapsePanel();
    }
    public void ExpandPanel(Win32.RECT monitor)
    {
        _expandedMonitor = monitor;
        StopSlideAnimation();
        // Leaving the pill: the full window region must be back before the island starts to grow.
        _pillRegionTimer.Stop();
        _pillResident = false;
        _cursorPollTimer.Interval = TimeSpan.FromMilliseconds(25);
        PrepareWindowForDisplay();
        bool wasExpanded = _isExpanded;
        _isExpanded = true;

        SlideTo(expanded: true, _expandedMonitor);

        if (!wasExpanded)
        {
            _log.Write($"expand on monitor {monitor.Left},{monitor.Top} {monitor.Width}x{monitor.Height}");
            EmitOpenState(true);
        }
    }

    public void CollapsePanel()
    {
        if (!_isExpanded)
        {
            return;
        }

        _hoverEnteredTriggerUtc = DateTime.MinValue;
        _isExpanded = false;
        _hideDebounceTimer.Stop();

        // Park less aggressively once hidden: the trigger only needs coarse sampling when closed.
        _cursorPollTimer.Interval = TimeSpan.FromMilliseconds(60);

        // Before the slide: without animations SlideTo starts suspending the page synchronously, and the
        // page would never hear that it closed (it cancels pending power actions on this event).
        EmitOpenState(false);

        // Collapse on the exact monitor where the panel is currently open
        Win32.RECT targetMonitor = _expandedMonitor.Width > 0 ? _expandedMonitor : GetPanelMonitor();
        if (PillModeActive)
        {
            ParkAsPill(targetMonitor);
        }
        else
        {
            SlideTo(expanded: false, targetMonitor);
        }
        _log.Write("collapse");
    }

    private void EmitOpenState(bool open)
    {
        EmitFrontendEvent("canopy:set-open", open);
        EmitFrontendEvent("caelestia:set-open", open);
        EmitFrontendEvent("toggle-dropdown", open);
        if (open)
            FlushDeferredEvents();
    }

    /// <summary>Wakes the window, WebView and background services so the panel (or pill) is live.</summary>
    private void PrepareWindowForDisplay()
    {
        Win32.SetClickThrough(_hwnd, clickThrough: false);
        // Re-assert topmost so the panel and its notification banner stay above ordinary windows.
        Win32.ReassertTopmost(_hwnd);
        Win32.ShowWithoutActivating(_hwnd);
        ResumeWebView();
        _audioController.ResumeCapture();
        _audioSessions.Resume();
        _systemMonitorService.Resume();
    }

    /// <summary>
    /// True when a closed panel should stay on screen as the Island pill: the Island style asked for
    /// it, the top-edge trigger is enabled and no full-screen app owns the display.
    /// </summary>
    private bool PillModeActive => _islandPillEnabled && _topHoverTriggerEnabled && !_fullscreenAppActive;

    /// <summary>The window is on screen: expanded, or parked as the resident pill.</summary>
    private bool IsOnScreen => _isExpanded || _pillResident;

    /// <summary>
    /// Collapses the expanded window into the resident pill. The window is already flush with the top
    /// edge, so nothing slides; the region shrinks to the pill once the close morph has settled.
    /// </summary>
    private void ParkAsPill(Win32.RECT monitor)
    {
        _expandedMonitor = monitor;
        _pillResident = true;
        StopSlideAnimation();
        _slideTargetExpanded = false;
        // Re-seats the window when the monitor changed; the full-size window stays where it is.
        PositionWindowAtTopCenter(monitor, offscreen: false);
        // Pause background polling not needed by the compact pill; WebView2 stays live in low-memory mode.
        _audioController.PauseCapture();
        _audioSessions.Pause();
        _systemMonitorService.Pause();
        if (_webViewReady && ShellWebView.CoreWebView2 is not null)
        {
            ShellWebView.CoreWebView2.MemoryUsageTargetLevel = CoreWebView2MemoryUsageTargetLevel.Low;
        }
        _pillRegionTimer.Stop();
        _pillRegionTimer.Start();
    }

    /// <summary>
    /// Brings the window in line with <see cref="PillModeActive"/> while the panel is closed: shows the
    /// pill when it became allowed (trigger re-enabled, full-screen app gone) and parks the window
    /// off-screen when it no longer is.
    /// </summary>
    private void ReconcilePill()
    {
        if (_hwnd == IntPtr.Zero || _isExpanded)
        {
            return;
        }

        bool wanted = PillModeActive;
        if (wanted == _pillResident)
        {
            return;
        }

        Win32.RECT monitor = _expandedMonitor.Width > 0 ? _expandedMonitor : GetPanelMonitor();
        if (wanted)
        {
            _expandedMonitor = monitor;
            _pillResident = true;
            StopSlideAnimation();
            PrepareWindowForDisplay();
            _audioController.PauseCapture();
            _audioSessions.Pause();
            _systemMonitorService.Pause();
            // Slides in with the usual animation; the pill region is applied when it finishes.
            SlideTo(expanded: true, monitor);
            EmitOpenState(false);
            _log.Write("island pill shown");
        }
        else
        {
            _pillResident = false;
            _pillRegionTimer.Stop();
            ApplyRoundedRegionForCurrentDpi();
            SlideTo(expanded: false, monitor);
            _log.Write("island pill hidden");
        }
    }

    /// <summary>
    /// Clips the window to the pill rectangle the Island page reported (CSS pixels of the 850-wide
    /// viewport), so everything around the pill is neither painted nor hit-tested.
    /// </summary>
    private void ApplyPillRegion()
    {
        if (_hwnd == IntPtr.Zero)
        {
            return;
        }

        Win32.RECT monitor = _expandedMonitor.Width > 0 ? _expandedMonitor : GetPanelMonitor();
        var (_, _, physicalWidth, physicalHeight) = GetDpiScaleAndPhysicalSize(monitor);
        double pixelsPerCss = physicalWidth / BaseDesignWidth;
        CssRect rect = _pillCssRect;
        int left = Math.Max(0, (int)Math.Round((rect.X - PillPadXCss) * pixelsPerCss));
        int top = Math.Max(0, (int)Math.Round((rect.Y - PillPadYCss) * pixelsPerCss));
        int right = Math.Min(physicalWidth, (int)Math.Round((rect.X + rect.W + PillPadXCss) * pixelsPerCss));
        int bottom = Math.Min(physicalHeight, (int)Math.Round((rect.Y + rect.H + PillPadYCss) * pixelsPerCss));
        Win32.ApplyWindowCapsuleRegion(_hwnd, left, top, right, bottom);
    }

    public bool IsExpanded => _isExpanded;

    public void TogglePanel()
    {
        if (_isExpanded)
        {
            CollapsePanel();
        }
        else
        {
            ExpandWithPreviewGrace();
        }
    }

    public void TriggerNotification(string message, string title = "Canopy Notification", string? accent = null, string? bg = null)
    {
        string finalAccent = accent ?? _currentThemeAccent ?? "#74a86c";
        string finalBg = bg ?? _currentThemeBg ?? "#111913";
        NotificationWindow.ShowNotification(message, title, finalAccent, finalBg);
        if (_isExpanded)
        {
            EmitFrontendEvent("canopy:notification", new
            {
                message,
                title,
                accentColorHex = finalAccent,
                bgColorHex = finalBg
            });
        }
    }

    public void NavigateTab(string tab)
    {
        ExpandWithPreviewGrace();
        EmitFrontendEvent("canopy:navigate_tab", new { tab });
    }

    public async Task NextWallpaperAsync()
    {
        try
        {
            string directory = _wallpaperService.WallpapersDirectory;
            // Folder enumeration is disk I/O: keep it off the UI thread (called from the control pipe).
            // "Next" must visibly change something, so the current wallpaper is left out.
            string[] files = await Task.Run(() => Directory.Exists(directory)
                ? Directory.EnumerateFiles(directory)
                    .Where(f => WallpaperService.SupportedExtensions.Contains(Path.GetExtension(f)) && !WallpaperService.IsCurrentWallpaper(f))
                    .ToArray()
                : []);
            if (files.Length > 0)
            {
                await _wallpaperService.ApplyWallpaperAsync(files[Random.Shared.Next(files.Length)]);
            }
        }
        catch (Exception ex)
        {
            _log.WriteException("NextWallpaperAsync", ex);
        }
    }

    public void SetTheme(string themeMode)
    {
        EmitFrontendEvent("canopy:theme-changed", new { theme = themeMode, mode = themeMode });
    }

    public async Task MediaPlayPauseAsync()
    {
        try { await _mediaController.PlayPauseAsync(); } catch (Exception ex) { _log.WriteException("MediaPlayPause", ex); }
    }

    public async Task MediaNextAsync()
    {
        try { await _mediaController.NextAsync(); } catch (Exception ex) { _log.WriteException("MediaNext", ex); }
    }

    public async Task MediaPrevAsync()
    {
        try { await _mediaController.PreviousAsync(); } catch (Exception ex) { _log.WriteException("MediaPrev", ex); }
    }

    /// <summary>
    /// User-initiated relaunch with administrator rights (UAC prompt). The elevated copy waits for the
    /// single-instance mutex (see <c>--elevated-restart</c> in App.xaml.cs), so this instance only
    /// shuts down after the new process was actually started; a cancelled UAC prompt changes nothing.
    /// </summary>
    private object RestartElevated()
    {
        string? exePath = Environment.ProcessPath;
        if (string.IsNullOrEmpty(exePath))
        {
            _log.Write("[restart_elevated] executable path unavailable");
            return new { success = false, cancelled = false, message = "Executable path unavailable" };
        }

        try
        {
            using Process? started = Process.Start(new ProcessStartInfo(exePath, "--elevated-restart --expand")
            {
                UseShellExecute = true,
                Verb = "runas",
                WorkingDirectory = AppContext.BaseDirectory
            });
            if (started is null)
            {
                _log.Write("[restart_elevated] Process.Start returned null");
                return new { success = false, cancelled = false, message = "Could not start elevated instance" };
            }
        }
        catch (System.ComponentModel.Win32Exception ex) when (ex.NativeErrorCode == 1223)
        {
            _log.Write("[restart_elevated] UAC prompt cancelled by user");
            return new { success = false, cancelled = true, message = "Elevation cancelled" };
        }
        catch (Exception ex)
        {
            _log.WriteException("restart_elevated", ex);
            return new { success = false, cancelled = false, message = ex.Message };
        }

        _log.Write("[restart_elevated] elevated instance launched; shutting down this instance");
        _ = Dispatcher.BeginInvoke(() => Application.Current.Shutdown());
        return new { success = true, cancelled = false, message = "Restarting as administrator" };
    }

    protected override void OnClosed(EventArgs e)
    {
        _cursorPollTimer.Stop();
        _hideDebounceTimer.Stop();
        StopSlideAnimation();
        _reminderTimer.Stop();
        _timerAlertTimer.Stop();
        _reminders.Save();
        SystemEvents.SessionSwitch -= OnSessionSwitch;
        _notificationCollapseTimer.Stop();
        _pillRegionTimer.Stop();
        _suspendCts?.Cancel();
        _suspendCts?.Dispose();
        _suspendCts = null;
        _brightnessCts?.Cancel();
        _brightnessCts?.Dispose();
        _brightnessCts = null;
        _audioController.VolumeStateChanged -= OnMasterVolumeChanged;
        _audioController.DevicesChanged -= OnAudioDevicesChanged;
        try
        {
            Win32.SetThreadExecutionState(Win32.ES_CONTINUOUS);
        }
        catch (Exception ex)
        {
            _log.WriteException("OnClosed_ResetCaffeine", ex);
        }

        if (_hwnd != IntPtr.Zero)
        {
            _ = Win32.UnregisterHotKey(_hwnd, HotkeyIdToggle);
        }

        RemoveTrayIcon();
        _hwndSource?.RemoveHook(WndProc);
        _audioController.Dispose();
        _mediaController.Dispose();
        _audioSessions.Dispose();
        _desktopWallpaper.Dispose();
        _wallpaperService.Dispose();
        _fpsService.Dispose();
        _systemMonitorService.Dispose();
        ShellWebView.Dispose();

        base.OnClosed(e);
    }

    private void InitializeTrayIcon()
    {
        if (_hwnd == IntPtr.Zero || _trayIconCreated) return;
        try
        {
            IntPtr hIcon = IntPtr.Zero;
            string icoPath = System.IO.Path.Combine(AppContext.BaseDirectory, "app.ico");
            if (System.IO.File.Exists(icoPath))
            {
                try
                {
                    _trayIconObj = new System.Drawing.Icon(icoPath, 32, 32);
                    hIcon = _trayIconObj.Handle;
                }
                catch (Exception ex)
                {
                    _log.WriteException("TrayIconLoad", ex);
                }
            }
            if (hIcon == IntPtr.Zero)
            {
                hIcon = Win32.LoadIcon(IntPtr.Zero, Win32.IDI_APPLICATION);
            }

            _trayData = new Win32.NOTIFYICONDATAW
            {
                cbSize = (uint)Marshal.SizeOf<Win32.NOTIFYICONDATAW>(),
                hWnd = _hwnd,
                uID = 1001,
                uFlags = Win32.NIF_MESSAGE | Win32.NIF_ICON | Win32.NIF_TIP,
                uCallbackMessage = (uint)Win32.WM_TRAYICON,
                hIcon = hIcon,
                szTip = "Canopy - Desktop Control Center"
            };
            _trayIconCreated = Win32.Shell_NotifyIcon(Win32.NIM_ADD, ref _trayData);
            if (!_trayIconCreated)
            {
                // Registration was rejected: release the icon handle we created so it cannot leak.
                _trayIconObj?.Dispose();
                _trayIconObj = null;
                _log.Write("tray icon registration failed");
            }
        }
        catch (Exception ex)
        {
            _log.WriteException(nameof(InitializeTrayIcon), ex);
        }
    }

    private void RemoveTrayIcon()
    {
        if (_trayIconCreated)
        {
            try
            {
                Win32.Shell_NotifyIcon(Win32.NIM_DELETE, ref _trayData);
            }
            catch (Exception ex)
            {
                _log.WriteException("TrayIconNimDelete", ex);
            }
            _trayIconCreated = false;
            try
            {
                _trayIconObj?.Dispose();
                _trayIconObj = null;
            }
            catch (Exception ex)
            {
                _log.WriteException("TrayIconDispose", ex);
            }
        }
    }

    private void ShowTrayContextMenu()
    {
        // To ensure the context menu disappears when clicking outside, MSDN requires
        // the associated window to be in the foreground before showing the popup.
        long exStyle = Win32.GetWindowLongPtr(_hwnd, Win32.GWL_EXSTYLE).ToInt64();
        exStyle &= ~Win32.WS_EX_NOACTIVATE;
        Win32.SetWindowLongPtr(_hwnd, Win32.GWL_EXSTYLE, new IntPtr(exStyle));
        Win32.SetForegroundWindow(_hwnd);

        var menu = new ContextMenu
        {
            Placement = System.Windows.Controls.Primitives.PlacementMode.MousePoint,
            StaysOpen = false
        };

        // When the menu closes (whether an item was clicked or clicked outside), restore click-through
        // if the panel is collapsed, and post WM_NULL so Windows cleans up tray menu state.
        menu.Closed += (_, _) =>
        {
            if (!IsOnScreen)
            {
                Win32.SetClickThrough(_hwnd, clickThrough: true);
            }
            Win32.PostMessage(_hwnd, (uint)Win32.WM_NULL, IntPtr.Zero, IntPtr.Zero);
        };

        var toggleItem = new MenuItem { Header = _isExpanded ? "Collapse Panel" : "Open Panel" };
        toggleItem.Click += (_, _) => ToggleDropdown();
        menu.Items.Add(toggleItem);

        // Top hover trigger pause/resume: prevents panel from dropping down when cursor touches top edge
        var hoverTriggerItem = new MenuItem
        {
            Header = _topHoverTriggerEnabled ? "Top-Edge Hover: Active (Click to Pause)" : "Top-Edge Hover: Paused (Click to Enable)",
            IsCheckable = true,
            IsChecked = _topHoverTriggerEnabled
        };
        hoverTriggerItem.Click += (_, _) =>
        {
            _topHoverTriggerEnabled = !_topHoverTriggerEnabled;
            _log.Write($"top hover trigger {(_topHoverTriggerEnabled ? "enabled" : "disabled")} via tray menu");
            EmitFrontendEvent("top-hover-trigger-changed", new { enabled = _topHoverTriggerEnabled });
            if (!_topHoverTriggerEnabled && _isExpanded)
            {
                CollapsePanel();
            }
            ReconcilePill();
        };
        menu.Items.Add(hoverTriggerItem);

        menu.Items.Add(new Separator());

        var dashItem = new MenuItem { Header = "Dashboard" };
        dashItem.Click += (_, _) => { ExpandWithPreviewGrace(); EmitFrontendEvent("canopy:navigate_tab", new { tab = "dashboard" }); };
        menu.Items.Add(dashItem);

        var wallItem = new MenuItem { Header = "Wallpapers" };
        wallItem.Click += (_, _) => { ExpandWithPreviewGrace(); EmitFrontendEvent("canopy:navigate_tab", new { tab = "wallpaper" }); };
        menu.Items.Add(wallItem);

        var settItem = new MenuItem { Header = "Settings" };
        settItem.Click += (_, _) => { ExpandWithPreviewGrace(); EmitFrontendEvent("canopy:navigate_tab", new { tab = "settings" }); };
        menu.Items.Add(settItem);

        menu.Items.Add(new Separator());

        var loggingItem = new MenuItem
        {
            Header = "Diagnostic Logging",
            IsCheckable = true,
            IsChecked = _log.Enabled
        };
        loggingItem.Click += (_, _) =>
        {
            _log.Enabled = loggingItem.IsChecked;
            _log.Write($"diagnostic logging {(loggingItem.IsChecked ? "enabled" : "disabled")}");
            EmitFrontendEvent("diagnostic-logging-changed", new { enabled = _log.Enabled });
        };
        menu.Items.Add(loggingItem);

        var openLogItem = new MenuItem { Header = "Open Log Folder" };
        openLogItem.Click += (_, _) => OpenLogFolder();
        menu.Items.Add(openLogItem);

        var resetTriggerItem = new MenuItem { Header = "Reset Hover Trigger" };
        resetTriggerItem.Click += (_, _) =>
        {
            // Last-resort recovery when a tiny catch zone makes the panel unreachable: restore the
            // host values immediately, then open the panel so the page applies and persists the same reset.
            _topHoverTriggerEnabled = true;
            _topTriggerWidthPx = DefaultTriggerWidthPx;
            _topTriggerHeightPx = DefaultTriggerHeightPx;
            _topTriggerDelayMs = 0;
            _log.Write("hover trigger reset from tray menu");
            ExpandWithPreviewGrace();
            // The page is suspended while the panel is parked and ignores events until it is awake again,
            // so give the resume a moment before sending the reset.
            _ = Dispatcher.InvokeAsync(async () =>
            {
                await Task.Delay(600);
                EmitFrontendEvent("canopy:trigger-reset", new { });
            });
        };
        menu.Items.Add(resetTriggerItem);

        var reloadItem = new MenuItem { Header = "Reload Interface" };
        reloadItem.Click += (_, _) => ReloadInterface();
        menu.Items.Add(reloadItem);

        menu.Items.Add(new Separator());

        var exitItem = new MenuItem { Header = "Exit Canopy" };
        exitItem.Click += (_, _) => Application.Current.Shutdown();
        menu.Items.Add(exitItem);

        menu.IsOpen = true;
    }
    private void OpenLogFolder()
    {
        try
        {
            string? folder = System.IO.Path.GetDirectoryName(_log.FilePath);
            if (string.IsNullOrEmpty(folder))
            {
                return;
            }

            System.IO.Directory.CreateDirectory(folder);
            Process.Start(new ProcessStartInfo("explorer.exe", $"\"{folder}\"") { UseShellExecute = true });
        }
        catch (Exception ex)
        {
            _log.WriteException("open log folder", ex);
        }
    }

    private static async Task<bool> SetRadioStateAsync(Windows.Devices.Radios.RadioKind kind, bool enabled)
    {
        try
        {
            var radios = await Windows.Devices.Radios.Radio.GetRadiosAsync();
            var targetRadio = radios.FirstOrDefault(r => r.Kind == kind);
            if (targetRadio != null)
            {
                var targetState = enabled ? Windows.Devices.Radios.RadioState.On : Windows.Devices.Radios.RadioState.Off;
                var result = await targetRadio.SetStateAsync(targetState);
                return result == Windows.Devices.Radios.RadioAccessStatus.Allowed;
            }
        }
        catch (Exception ex)
        {
            DiagnosticsLog.LogException($"[Radio] could not switch {kind}", ex);
        }
        return false;
    }

    private static async Task<string> RunNetshAsync(params string[] args)
    {
        ProcessStartInfo psi = NetshStartInfo(args);
        psi.RedirectStandardOutput = true;
        psi.StandardOutputEncoding = NetshWlan.OutputEncoding;
        using Process proc = Process.Start(psi) ?? throw new InvalidOperationException("netsh did not start");
        string output = await proc.StandardOutput.ReadToEndAsync();
        await proc.WaitForExitAsync();
        return output;
    }

    private static async Task<object> QueryWifiStateAsync()
    {
        bool isEnabled = false;
        try
        {
            var radios = await Windows.Devices.Radios.Radio.GetRadiosAsync();
            var wifiRadio = radios.FirstOrDefault(r => r.Kind == Windows.Devices.Radios.RadioKind.WiFi);
            isEnabled = wifiRadio?.State == Windows.Devices.Radios.RadioState.On;
        }
        catch (Exception ex)
        {
            DiagnosticsLog.LogException("[Wi-Fi] radio state", ex);
        }

        var link = new WlanInterfaceInfo(false, null, null, null, null);
        try
        {
            link = NetshWlan.ParseInterfaces(await RunNetshAsync("wlan", "show", "interfaces"));
            isEnabled |= link.Connected;
        }
        catch (Exception ex)
        {
            DiagnosticsLog.LogException("[Wi-Fi] interface state", ex);
        }

        // Windows 11 24H2 withholds "netsh wlan show interfaces" while location access is off.
        if (!link.Connected)
        {
            try
            {
                var profilesInUse = await FindJoinedWifiProfilesAsync();
                if (profilesInUse.Count > 0)
                {
                    var joined = profilesInUse[0];
                    string name = joined.ProfileName;
                    try
                    {
                        name = joined.WlanConnectionProfileDetails?.GetConnectedSsid() ?? name;
                    }
                    catch (Exception ex)
                    {
                        DiagnosticsLog.LogException("[Wi-Fi] connected SSID", ex);
                    }
                    int? signal = joined.GetSignalBars() is byte bars ? bars * 20 : null;
                    link = new WlanInterfaceInfo(true, name, null, signal, null);
                    isEnabled = true;
                }
            }
            catch (Exception ex)
            {
                DiagnosticsLog.LogException("[Wi-Fi] connection profile", ex);
            }
        }

        List<string> profiles = s_cachedWifiProfiles ?? [];
        long nowTicks = Environment.TickCount64;
        if (s_cachedWifiProfiles is null || nowTicks - s_lastWifiProfilesTicks >= 15000)
        {
            try
            {
                profiles = NetshWlan.ParseProfiles(await RunNetshAsync("wlan", "show", "profiles"));
                s_cachedWifiProfiles = profiles;
                s_lastWifiProfilesTicks = nowTicks;
            }
            catch (Exception ex)
            {
                DiagnosticsLog.LogException("[Wi-Fi] saved networks", ex);
            }
        }
        return new
        {
            enabled = isEnabled,
            connected = link.Connected,
            ssid = link.Ssid,
            signal = link.Signal,
            profiles = profiles,
            bssid = link.Bssid,
            band = link.Band
        };
    }

    private static string? _cachedBtAdapterName = null;
    private static string? _cachedBtVersion = null;
    private static string? _cachedBtLmp = null;

    private static readonly string[] AudioNameHints = ["Buds", "Head", "Ear", "ANC", "Wireless", "soundcore", "Jabra", "Speaker"];
    private static readonly string[] InputNameHints = ["Controller", "Gamepad", "Keyboard", "Mouse"];

    /// <summary>A guess from the name; "Wireless Controller" is a gamepad, not a headset.</summary>
    internal static bool LooksLikeAudioDevice(string name) =>
        AudioNameHints.Any(hint => name.Contains(hint, StringComparison.OrdinalIgnoreCase)) &&
        !InputNameHints.Any(hint => name.Contains(hint, StringComparison.OrdinalIgnoreCase));

    private static string MapLmpToBluetoothVersion(int lmp)
    {
        return lmp switch
        {
            >= 14 => "Bluetooth 6",
            13 => "Bluetooth 5.4",
            12 => "Bluetooth 5.3",
            11 => "Bluetooth 5.2",
            10 => "Bluetooth 5.1",
            9 => "Bluetooth 5.0",
            8 => "Bluetooth 4.2",
            7 => "Bluetooth 4.1",
            6 => "Bluetooth 4.0",
            5 => "Bluetooth 3.0 + HS",
            4 => "Bluetooth 2.1 + EDR",
            3 => "Bluetooth 2.0 + EDR",
            2 => "Bluetooth 1.2",
            1 => "Bluetooth 1.1",
            _ => string.Empty
        };
    }

    private static (string name, string version, string lmp) GetBluetoothAdapterInfo()
    {
        string adapterName = "Bluetooth Radio";
        string versionStr = string.Empty;
        string lmpStr = string.Empty;

        try
        {
            using var searcher = new ManagementObjectSearcher(
                "SELECT Name, DeviceID FROM Win32_PnPEntity WHERE PNPClass = 'Bluetooth'");
            foreach (ManagementObject obj in searcher.Get())
            {
                string name = obj["Name"]?.ToString() ?? "";
                string devId = obj["DeviceID"]?.ToString() ?? "";
                if ((devId.StartsWith("USB\\", StringComparison.OrdinalIgnoreCase) ||
                     devId.StartsWith("PCI\\", StringComparison.OrdinalIgnoreCase)) &&
                    !name.Contains("Enumerator", StringComparison.OrdinalIgnoreCase) &&
                    !name.Contains("Transport", StringComparison.OrdinalIgnoreCase) &&
                    !name.Contains("Generic", StringComparison.OrdinalIgnoreCase))
                {
                    adapterName = name;
                    break;
                }
            }
        }
        catch (Exception ex)
        {
            DiagnosticsLog.Log($"[Bluetooth] WMI AdapterName error: {ex.Message}");
        }

        try
        {
            var findParams = new Win32.BLUETOOTH_FIND_RADIO_PARAMS
            {
                dwSize = (uint)Marshal.SizeOf<Win32.BLUETOOTH_FIND_RADIO_PARAMS>()
            };
            IntPtr hRadio = IntPtr.Zero;
            IntPtr hFind = Win32.BluetoothFindFirstRadio(ref findParams, out hRadio);
            if (hFind != IntPtr.Zero)
            {
                try
                {
                    byte[] buf = new byte[512];
                    if (Win32.DeviceIoControl(hRadio, 0x410000, IntPtr.Zero, 0, buf, (uint)buf.Length, out uint ret, IntPtr.Zero) && ret >= 292)
                    {
                        byte lmpMajor = buf[291];
                        ushort lmpSub = (ushort)(buf[289] | (buf[290] << 8));
                        versionStr = MapLmpToBluetoothVersion(lmpMajor);
                        lmpStr = $"LMP {lmpMajor}.{lmpSub}";
                    }
                }
                finally
                {
                    if (hRadio != IntPtr.Zero) Win32.CloseHandle(hRadio);
                    Win32.BluetoothFindRadioClose(hFind);
                }
            }
        }
        catch (Exception ex)
        {
            DiagnosticsLog.Log($"[Bluetooth] IOCTL radio error: {ex.Message}");
        }

        return (adapterName, versionStr, lmpStr);
    }

    private async Task<object> QueryBluetoothStateAsync()
    {
        bool isEnabled = false;
        try
        {
            var radios = await Windows.Devices.Radios.Radio.GetRadiosAsync();
            var btRadio = radios.FirstOrDefault(r => r.Kind == Windows.Devices.Radios.RadioKind.Bluetooth);
            if (btRadio != null)
            {
                isEnabled = btRadio.State == Windows.Devices.Radios.RadioState.On;
            }
        }
        catch (Exception ex)
        {
            DiagnosticsLog.Log($"[Bluetooth] GetRadios error: {ex.Message}");
        }

        var deviceList = new List<object>();
        var seenNames = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        var activeAudioNames = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        try
        {
            var audioDevs = await Task.Run(() => _audioController.GetAudioDevices(NAudio.CoreAudioApi.DataFlow.Render));
            foreach (var ad in audioDevs)
            {
                if (!string.IsNullOrWhiteSpace(ad.Name))
                {
                    activeAudioNames.Add(ad.Name);
                }
            }
        }
        catch (Exception ex)
        {
            DiagnosticsLog.Log($"[Bluetooth] GetAudioDevices error: {ex.Message}");
        }

        try
        {
            string aqs = Windows.Devices.Bluetooth.BluetoothDevice.GetDeviceSelectorFromPairingState(true);
            var winRtDevices = await Windows.Devices.Enumeration.DeviceInformation.FindAllAsync(
                aqs,
                BluetoothDeviceProperties);

            foreach (var d in winRtDevices)
            {
                string name = d.Name?.Trim() ?? string.Empty;
                if (string.IsNullOrWhiteSpace(name) || !seenNames.Add(name))
                    continue;

                bool isConnected = false;
                if (d.Properties.TryGetValue("System.Devices.Aep.IsConnected", out var connVal) && connVal is bool b)
                {
                    isConnected = b;
                }

                if (!isConnected && activeAudioNames.Any(an => an.Contains(name, StringComparison.OrdinalIgnoreCase) || name.Contains(an, StringComparison.OrdinalIgnoreCase)))
                {
                    isConnected = true;
                }

                bool isAudio = LooksLikeAudioDevice(name) ||
                               activeAudioNames.Any(an => an.Contains(name, StringComparison.OrdinalIgnoreCase));

                deviceList.Add(new
                {
                    id = d.Id,
                    name = name,
                    status = isConnected ? "Connected" : "Paired",
                    connected = isConnected,
                    is_audio = isAudio
                });
            }
        }
        catch (Exception ex)
        {
            DiagnosticsLog.Log($"[Bluetooth] WinRT FindAllAsync error: {ex.Message}");
        }

        if (_cachedBtAdapterName == null)
        {
            // WMI + a radio IOCTL: far too slow for the UI thread.
            var info = await Task.Run(GetBluetoothAdapterInfo);
            _cachedBtAdapterName = info.name;
            _cachedBtVersion = info.version;
            _cachedBtLmp = info.lmp;
        }

        int connectedCount = deviceList.Count(d =>
        {
            var prop = d.GetType().GetProperty("connected");
            return prop != null && (bool)prop.GetValue(d)!;
        });

        // Per-device Bluetooth throughput is not observable from user mode; report "unknown" (null)
        // rather than invented numbers.
        return new
        {
            enabled = isEnabled,
            devices = deviceList,
            adapter_name = _cachedBtAdapterName ?? "Bluetooth Radio",
            version = _cachedBtVersion ?? string.Empty,
            lmp = _cachedBtLmp ?? string.Empty,
            connected_count = connectedCount,
            rx_kbps = (float?)null,
            tx_kbps = (float?)null
        };
    }

    private static async Task<object> ConnectBluetoothDeviceAsync(string deviceId)
    {
        try
        {
            if (!string.IsNullOrWhiteSpace(deviceId))
            {
                var btDevice = await Windows.Devices.Bluetooth.BluetoothDevice.FromIdAsync(deviceId);
                if (btDevice != null)
                {
                    _ = Task.Run(async () =>
                    {
                        try
                        {
                            using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(4));
                            await btDevice.GetRfcommServicesAsync(Windows.Devices.Bluetooth.BluetoothCacheMode.Uncached).AsTask(cts.Token);
                        }
                        catch (Exception ex)
                        {
                            // Only a nudge to wake the device; Windows' own page finishes the job.
                            DiagnosticsLog.Log($"[Bluetooth] wake-up query: {ex.Message}");
                        }
                    });
                }
            }
            Process.Start(new ProcessStartInfo("ms-settings:bluetooth") { UseShellExecute = true });
            // Canopy cannot complete the pairing/connection itself: report the hand-off honestly instead of success.
            return new { success = false, handoff = true, message = "Opened Windows Bluetooth settings to finish connecting" };
        }
        catch (Exception ex)
        {
            return new { success = false, message = ex.Message };
        }
    }

    private static Task<object> DisconnectBluetoothDeviceAsync(string deviceId)
    {
        try
        {
            Process.Start(new ProcessStartInfo("ms-settings:bluetooth") { UseShellExecute = true });
            return Task.FromResult<object>(new { success = false, handoff = true, message = "Opened Windows Bluetooth settings to finish disconnecting" });
        }
        catch (Exception ex)
        {
            return Task.FromResult<object>(new { success = false, message = ex.Message });
        }
    }

    private static NetworkOperatorTetheringManager? GetTetheringManager()
    {
        var profile = Windows.Networking.Connectivity.NetworkInformation.GetInternetConnectionProfile();
        if (profile is null && Windows.Networking.Connectivity.NetworkInformation.GetConnectionProfiles() is { Count: > 0 } profiles)
            profile = profiles[0];
        return profile is null ? null : NetworkOperatorTetheringManager.CreateFromConnectionProfile(profile);
    }

    private static string HotspotName(NetworkOperatorTetheringAccessPointConfiguration config) =>
        string.IsNullOrWhiteSpace(config.Ssid) ? "Hotspot" : config.Ssid;

    private static Task<object> QueryHotspotStateAsync()
    {
        return Task.Run<object>(() =>
        {
            try
            {
                if (GetTetheringManager() is { } manager)
                {
                    var config = manager.GetCurrentAccessPointConfiguration();
                    return new
                    {
                        enabled = manager.TetheringOperationalState == TetheringOperationalState.On,
                        supported = true,
                        ssid = HotspotName(config),
                        passphrase = config.Passphrase ?? string.Empty,
                        clients = manager.ClientCount,
                        band = config.Band switch
                        {
                            TetheringWiFiBand.TwoPointFourGigahertz => "2.4 GHz",
                            TetheringWiFiBand.FiveGigahertz => "5 GHz",
                            _ => "Auto"
                        }
                    };
                }
            }
            catch (Exception ex)
            {
                DiagnosticsLog.LogException("[Hotspot] query", ex);
            }

            return new { enabled = false, supported = false, ssid = "Hotspot", passphrase = string.Empty, clients = 0, band = string.Empty };
        });
    }

    private static async Task<object> ToggleHotspotAsync()
    {
        try
        {
            if (GetTetheringManager() is not { } manager)
                return new { success = false, reason = "There is no internet connection to share" };

            string ssid = HotspotName(manager.GetCurrentAccessPointConfiguration());
            var result = manager.TetheringOperationalState == TetheringOperationalState.On
                ? await manager.StopTetheringAsync()
                : await manager.StartTetheringAsync();

            // The state is read back, so a refused stop is not reported as "off".
            bool enabled = manager.TetheringOperationalState == TetheringOperationalState.On;
            if (result.Status == TetheringOperationStatus.Success)
                return new { enabled, success = true, ssid };

            DiagnosticsLog.Log($"[Hotspot] toggle refused: {result.Status} {result.AdditionalErrorMessage}");
            string reason = result.Status switch
            {
                TetheringOperationStatus.WiFiDeviceOff => "Turn Wi-Fi on first",
                TetheringOperationStatus.OperationInProgress => "The hotspot is still busy, try again in a moment",
                _ => "Windows could not switch the hotspot"
            };
            return new { enabled, success = false, ssid, reason };
        }
        catch (Exception ex)
        {
            DiagnosticsLog.LogException("[Hotspot] toggle", ex);
            return new { success = false, reason = "Windows could not switch the hotspot" };
        }
    }

    private static async Task<object> SetHotspotConfigAsync(string ssid, string passphrase)
    {
        try
        {
            if (string.IsNullOrWhiteSpace(ssid) || ssid.Length > 32)
            {
                return new { success = false, reason = "SSID must be 1-32 characters" };
            }
            if (passphrase.Length is < 8 or > 64)
            {
                return new { success = false, reason = "Password must be 8-64 characters" };
            }
            if (GetTetheringManager() is not { } manager)
            {
                return new { success = false, reason = "There is no internet connection to share" };
            }

            // Changing the current configuration keeps the band the user picked in Windows.
            var config = manager.GetCurrentAccessPointConfiguration();
            config.Ssid = ssid;
            config.Passphrase = passphrase;
            await manager.ConfigureAccessPointAsync(config);
            return new { success = true, ssid = ssid };
        }
        catch (Exception ex)
        {
            DiagnosticsLog.LogException("[Hotspot] configure", ex);
            return new { success = false, reason = ex.Message };
        }
    }

    private static string? _savedActivePowerScheme;

    private static readonly System.Text.RegularExpressions.Regex PowerSchemeGuidRegex = new(
        @"[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}",
        System.Text.RegularExpressions.RegexOptions.IgnoreCase | System.Text.RegularExpressions.RegexOptions.CultureInvariant);

    /// <summary>Runs powercfg by absolute path with a hard timeout; returns its exit code and stdout.</summary>
    private static async Task<(int ExitCode, string Output)> RunPowercfgAsync(params string[] args)
    {
        var psi = new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, "powercfg.exe"))
        {
            CreateNoWindow = true,
            UseShellExecute = false,
            RedirectStandardOutput = true
        };
        foreach (string arg in args) psi.ArgumentList.Add(arg);

        using Process p = Process.Start(psi) ?? throw new InvalidOperationException("powercfg did not start");
        using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        try
        {
            string text = await p.StandardOutput.ReadToEndAsync(cts.Token);
            await p.WaitForExitAsync(cts.Token);
            return (p.ExitCode, text);
        }
        catch (OperationCanceledException)
        {
            try { p.Kill(entireProcessTree: true); } catch (Exception ex) { DiagnosticsLog.Log($"[Power] powercfg kill: {ex.Message}"); }
            throw;
        }
    }

    private static async Task<object> QueryPowerModeAsync()
    {
        bool isPowerSaver = false;
        string activeGuid = string.Empty;
        try
        {
            (int exitCode, string text) = await RunPowercfgAsync("/getactivescheme");
            if (exitCode == 0)
            {
                var m = PowerSchemeGuidRegex.Match(text);
                if (m.Success)
                {
                    activeGuid = m.Value.ToLowerInvariant();
                    isPowerSaver = activeGuid == "a1841308-3541-4fab-bc81-f71556f20b4a";
                    if (!isPowerSaver)
                    {
                        _savedActivePowerScheme = activeGuid;
                    }
                }
            }
        }
        catch (Exception ex)
        {
            DiagnosticsLog.Log($"[Power] getactivescheme failed: {ex.Message}");
        }

        bool hasBattery = Windows.System.Power.PowerManager.BatteryStatus != Windows.System.Power.BatteryStatus.NotPresent;
        return new
        {
            is_power_saver = isPowerSaver,
            active_scheme = activeGuid,
            has_battery = hasBattery
        };
    }

    private static async Task<string?> GetActivePowerSchemeGuidAsync()
    {
        try
        {
            (int exitCode, string text) = await RunPowercfgAsync("/getactivescheme");
            if (exitCode == 0)
            {
                var m = PowerSchemeGuidRegex.Match(text);
                if (m.Success) return m.Value.ToLowerInvariant();
            }
        }
        catch (Exception ex)
        {
            DiagnosticsLog.Log($"[Power] getactivescheme failed: {ex.Message}");
        }
        return null;
    }

    private static async Task<object> TogglePowerSaverAsync()
    {
        bool currentlySaver = false;
        try
        {
            string? activeGuid = await GetActivePowerSchemeGuidAsync();
            currentlySaver = activeGuid is not null && activeGuid == "a1841308-3541-4fab-bc81-f71556f20b4a";
            if (activeGuid is not null && !currentlySaver)
            {
                _savedActivePowerScheme = activeGuid;
            }

            string targetScheme = currentlySaver
                ? (_savedActivePowerScheme ?? "381b4222-f694-41f0-9685-ff5bb260df2e")
                : "a1841308-3541-4fab-bc81-f71556f20b4a";

            (int exitCode, _) = await RunPowercfgAsync("/s", targetScheme);
            if (exitCode != 0)
            {
                DiagnosticsLog.Log($"[Power] powercfg /s exited {exitCode}");
                return new { is_power_saver = currentlySaver, success = false };
            }

            return new { is_power_saver = !currentlySaver, success = true };
        }
        catch (Exception ex)
        {
            DiagnosticsLog.Log($"[Power] toggle failed: {ex.Message}");
            return new { is_power_saver = currentlySaver, success = false };
        }
    }

    private static string? CaptureDesktopThumbnail(Win32.RECT monitor)
    {
        IntPtr hDesktop = IntPtr.Zero;
        IntPtr hdcSrc = IntPtr.Zero;
        IntPtr hdcDest = IntPtr.Zero;
        IntPtr hBitmap = IntPtr.Zero;
        IntPtr hOld = IntPtr.Zero;
        try
        {
            hDesktop = Win32.GetDesktopWindow();
            hdcSrc = Win32.GetDC(hDesktop);
            if (hdcSrc == IntPtr.Zero) return null;

            hdcDest = Win32.CreateCompatibleDC(hdcSrc);
            int targetW = 64;
            int targetH = 36;
            hBitmap = Win32.CreateCompatibleBitmap(hdcSrc, targetW, targetH);
            hOld = Win32.SelectObject(hdcDest, hBitmap);

            Win32.SetStretchBltMode(hdcDest, 4); // HALFTONE
            int monW = monitor.Width > 0 ? monitor.Width : 1920;
            int monH = monitor.Height > 0 ? monitor.Height : 1080;
            Win32.StretchBlt(hdcDest, 0, 0, targetW, targetH, hdcSrc, monitor.Left, monitor.Top, monW, monH, 0x00CC0020);

            using var bmp = System.Drawing.Image.FromHbitmap(hBitmap);
            using var ms = new System.IO.MemoryStream();
            bmp.Save(ms, System.Drawing.Imaging.ImageFormat.Png);
            return "data:image/png;base64," + Convert.ToBase64String(ms.ToArray());
        }
        catch (Exception ex)
        {
            DiagnosticsLog.Log($"[DesktopCapture] Error: {ex.Message}");
            return null;
        }
        finally
        {
            // Every handle is freed on every path, including when FromHbitmap or Save throws.
            if (hdcDest != IntPtr.Zero)
            {
                if (hOld != IntPtr.Zero) Win32.SelectObject(hdcDest, hOld);
                Win32.DeleteDC(hdcDest);
            }
            if (hBitmap != IntPtr.Zero) Win32.DeleteObject(hBitmap);
            if (hdcSrc != IntPtr.Zero) Win32.ReleaseDC(hDesktop, hdcSrc);
        }
    }

    private static List<object> QueryNetworkAdapters()
    {
        var list = new List<object>();
        try
        {
            foreach (var ni in System.Net.NetworkInformation.NetworkInterface.GetAllNetworkInterfaces())
            {
                if (ni.NetworkInterfaceType == System.Net.NetworkInformation.NetworkInterfaceType.Loopback)
                    continue;

                if (SystemMonitorService.IsVirtualAdapter(ni))
                    continue;

                string type = ni.NetworkInterfaceType == System.Net.NetworkInformation.NetworkInterfaceType.Wireless80211
                    ? "wifi"
                    : "ethernet";

                string ip = string.Empty;
                try
                {
                    var ipProps = ni.GetIPProperties();
                    foreach (var addr in ipProps.UnicastAddresses)
                    {
                        if (addr.Address.AddressFamily == System.Net.Sockets.AddressFamily.InterNetwork &&
                            !addr.Address.ToString().StartsWith("169.254.", StringComparison.Ordinal))
                        {
                            ip = addr.Address.ToString();
                            break;
                        }
                    }
                }
                catch (Exception ex)
                {
                    DiagnosticsLog.Log($"[NetworkAdapters] no address for {ni.Name}: {ex.Message}");
                }

                long speedMbps = ni.Speed > 0 ? ni.Speed / 1_000_000L : 0L;

                list.Add(new
                {
                    id = ni.Id,
                    name = ni.Name,
                    description = ni.Description,
                    type = type,
                    status = ni.OperationalStatus.ToString().ToLowerInvariant(),
                    speed_mbps = speedMbps,
                    ip_address = ip,
                    is_connected = ni.OperationalStatus == System.Net.NetworkInformation.OperationalStatus.Up
                });
            }
        }
        catch (Exception ex)
        {
            DiagnosticsLog.Log($"[NetworkAdapters] Query error: {ex.Message}");
        }
        return list;
    }

    private static bool IsValidWifiSsid(string? name, int maxLength = 32) =>
        !string.IsNullOrWhiteSpace(name) && name.Length <= maxLength && name.IndexOf('"') < 0
        && !name.EndsWith('\\') && !name.Any(char.IsControl);

    private static ProcessStartInfo NetshStartInfo(params string[] args)
    {
        // Absolute system path: a bare "netsh" would resolve through the working directory / PATH.
        var psi = new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, "netsh.exe")) { CreateNoWindow = true, UseShellExecute = false };
        foreach (string arg in args) psi.ArgumentList.Add(arg);
        return psi;
    }

    private static async Task<IReadOnlyList<Windows.Networking.Connectivity.ConnectionProfile>> FindJoinedWifiProfilesAsync()
    {
        var filter = new Windows.Networking.Connectivity.ConnectionProfileFilter
        {
            IsConnected = true,
            IsWlanConnectionProfile = true
        };
        return await Windows.Networking.Connectivity.NetworkInformation.FindConnectionProfilesAsync(filter);
    }

    /// <summary>Locale-independent, unlike the text of "netsh wlan show interfaces".</summary>
    private static async Task<bool> IsJoinedToWifiAsync(string ssid) =>
        (await FindJoinedWifiProfilesAsync()).Any(p => p.WlanConnectionProfileDetails?.GetConnectedSsid() == ssid);

    private static async Task<object> AddAndConnectWifiAsync(string ssid, string password)
    {
        try
        {
            if (string.IsNullOrWhiteSpace(ssid)) return new { success = false, message = "SSID is required" };
            if (!IsValidWifiSsid(ssid)) return new { success = false, message = "SSID is invalid" };
            // The key lands in an XML profile and a command line: reject line breaks / NUL / control
            // characters, and enforce the WPA2 passphrase length instead of letting netsh fail opaquely.
            if (password.Any(char.IsControl)) return new { success = false, message = "Password contains invalid characters" };
            if (password.Length != 0 && password.Length is < 8 or > 63) return new { success = false, message = "Password must be 8-63 characters" };
            string xmlSsid = System.Security.SecurityElement.Escape(ssid) ?? string.Empty;
            string xmlPassword = System.Security.SecurityElement.Escape(password) ?? string.Empty;

            string profileXml = string.IsNullOrEmpty(password) ? $@"<?xml version=""1.0""?>
<WLANProfile xmlns=""http://www.microsoft.com/networking/WLAN/profile/v1"">
    <name>{xmlSsid}</name>
    <SSIDConfig>
        <SSID>
            <name>{xmlSsid}</name>
        </SSID>
    </SSIDConfig>
    <connectionType>ESS</connectionType>
    <connectionMode>manual</connectionMode>
    <MSM>
        <security>
            <authEncryption>
                <authentication>open</authentication>
                <encryption>none</encryption>
                <useOneX>false</useOneX>
            </authEncryption>
        </security>
    </MSM>
</WLANProfile>" : $@"<?xml version=""1.0""?>
<WLANProfile xmlns=""http://www.microsoft.com/networking/WLAN/profile/v1"">
    <name>{xmlSsid}</name>
    <SSIDConfig>
        <SSID>
            <name>{xmlSsid}</name>
        </SSID>
    </SSIDConfig>
    <connectionType>ESS</connectionType>
    <connectionMode>manual</connectionMode>
    <MSM>
        <security>
            <authEncryption>
                <authentication>WPA2PSK</authentication>
                <encryption>AES</encryption>
                <useOneX>false</useOneX>
            </authEncryption>
            <sharedKey>
                <keyType>passPhrase</keyType>
                <protected>false</protected>
                <keyMaterial>{xmlPassword}</keyMaterial>
            </sharedKey>
        </security>
    </MSM>
</WLANProfile>";

            // Plaintext key material: written to a per-user folder with an ACL that grants only this
            // user, never to the shared %TEMP%, and deleted as soon as netsh has read it.
            string tempDir = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Canopy", "tmp");
            Directory.CreateDirectory(tempDir);
            string tempFile = Path.Combine(tempDir, $"wifi_profile_{Guid.NewGuid():N}.xml");
            var fileSecurity = new System.Security.AccessControl.FileSecurity();
            fileSecurity.SetAccessRuleProtection(isProtected: true, preserveInheritance: false);
            if (System.Security.Principal.WindowsIdentity.GetCurrent().User is { } userSid)
            {
                fileSecurity.AddAccessRule(new System.Security.AccessControl.FileSystemAccessRule(
                    userSid,
                    System.Security.AccessControl.FileSystemRights.FullControl,
                    System.Security.AccessControl.AccessControlType.Allow));
            }

            try
            {
                await using (FileStream profileStream = new FileInfo(tempFile).Create(
                    FileMode.CreateNew,
                    System.Security.AccessControl.FileSystemRights.FullControl,
                    FileShare.None,
                    4096,
                    FileOptions.Asynchronous,
                    fileSecurity))
                {
                    await profileStream.WriteAsync(System.Text.Encoding.UTF8.GetBytes(profileXml));
                }

                using var pAdd = Process.Start(NetshStartInfo("wlan", "add", "profile", $"filename={tempFile}", "user=current"));
                if (pAdd != null) await pAdd.WaitForExitAsync();
                if (pAdd == null || pAdd.ExitCode != 0)
                {
                    return new { success = false, message = "Failed to add Wi-Fi profile" };
                }

                using var pConn = Process.Start(NetshStartInfo("wlan", "connect", $"name={ssid}"));
                if (pConn != null) await pConn.WaitForExitAsync();
                if (pConn == null || pConn.ExitCode != 0)
                {
                    return new { success = false, message = "Failed to connect to Wi-Fi network" };
                }

                s_lastWifiProfilesTicks = 0;
                // netsh only reports that the attempt started; a wrong password still exits 0.
                for (int attempt = 0; attempt < 6; attempt++)
                {
                    await Task.Delay(1500);
                    if (await IsJoinedToWifiAsync(ssid))
                    {
                        return new { success = true, message = $"Connected to {ssid}" };
                    }
                }
                return new { success = false, message = $"Windows did not join {ssid}. Check the password and signal." };
            }
            finally
            {
                try
                {
                    File.Delete(tempFile);
                }
                catch (Exception ex)
                {
                    // Holds the Wi-Fi key in plain text, so a leftover must at least be traceable.
                    DiagnosticsLog.LogException("[Wi-Fi] could not delete the temporary profile", ex);
                }
            }
        }
        catch (Exception ex)
        {
            return new { success = false, message = ex.Message };
        }
    }
}
