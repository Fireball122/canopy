using System.Runtime.InteropServices;
using System.Text;

namespace Canopy.Interop;

public static class Win32
{
    // SystemParametersInfo constants
    public const int SPI_SETDESKWALLPAPER = 20;
    public const int SPI_GETDESKWALLPAPER = 0x0073;
    public const int SPIF_UPDATEINIFILE = 0x01;
    public const int SPIF_SENDCHANGE = 0x02;

    // Window Long constants
    public const int GWL_EXSTYLE = -20;
    public const long WS_EX_TRANSPARENT = 0x00000020L;
    public const long WS_EX_LAYERED = 0x00080000L;
    public const long WS_EX_TOOLWINDOW = 0x00000080L;
    public const long WS_EX_NOACTIVATE = 0x08000000L;

    public const long WS_EX_APPWINDOW = 0x00040000L;
    public const uint KEYEVENTF_EXTENDEDKEY = 0x0001;
    public const uint KEYEVENTF_KEYUP = 0x0002;
    public const int WM_ERASEBKGND = 0x0014;
    // DWM Attributes (Windows 11)
    public const int DWMWA_USE_IMMERSIVE_DARK_MODE_BEFORE_20H1 = 19;
    public const int DWMWA_USE_IMMERSIVE_DARK_MODE = 20;
    public const int DWMWA_WINDOW_CORNER_PREFERENCE = 33;
    public const int DWMWA_SYSTEMBACKDROP_TYPE = 38;
    public const int DWMWA_NCRENDERING_POLICY = 2;
    public const int DWMNCRP_DISABLED = 1;
    public const int DWMWA_BORDER_COLOR = 34;
    public const int DWMWA_COLOR_NONE = unchecked((int)0xFFFFFFFE);

    // DWM Backdrop Types
    public const int DWMSBT_AUTO = 0;
    public const int DWMSBT_NONE = 1;
    public const int DWMSBT_MAINWINDOW = 2;      // Mica
    public const int DWMSBT_TRANSIENTWINDOW = 3; // Acrylic
    public const int DWMSBT_TABBEDWINDOW = 4;    // Tabbed

    // DWM Corner Preferences
    public const int DWMWCP_DEFAULT = 0;
    public const int DWMWCP_DONOTROUND = 1;
    public const int DWMWCP_ROUND = 2;
    public const int DWMWCP_ROUNDSMALL = 3;

    // Virtual Key Codes
    public const int VK_LBUTTON = 0x01;
    public const int VK_RBUTTON = 0x02;
    public const int VK_MBUTTON = 0x04;

    public const int VK_SPACE = 0x20;
    public const int VK_OEM_3 = 0xC0; // Grave / Backquote (`)
    public const byte VK_MEDIA_NEXT_TRACK = 0xB0;
    public const byte VK_MEDIA_PREV_TRACK = 0xB1;
    public const byte VK_MEDIA_PLAY_PAUSE = 0xB3;

    // Hotkey Message & Modifiers
    public const int WM_NULL = 0x0000;
    public const int WM_HOTKEY = 0x0312;
    public const int WM_DPICHANGED = 0x02E0;
    public const int WM_DISPLAYCHANGE = 0x007E;
    public const int WM_POWERBROADCAST = 0x0218;
    public const int WM_WININICHANGE = 0x001A;
    public const int WM_SETTINGCHANGE = 0x001A;
    public const int PBT_APMSUSPEND = 0x0004;
    public const int PBT_APMRESUMESUSPEND = 0x0007;
    public const int PBT_APMRESUMEAUTOMATIC = 0x0012;
    public const uint MOD_ALT = 0x0001;
    public const uint MOD_CONTROL = 0x0002;
    public const uint MOD_SHIFT = 0x0004;
    public const uint MOD_WIN = 0x0008;
    public const uint MOD_NOREPEAT = 0x4000;
    // Monitor Constants
    public const uint MONITOR_DEFAULTTONULL = 0x00000000;
    public const uint MONITOR_DEFAULTTOPRIMARY = 0x00000001;
    public const uint MONITOR_DEFAULTTONEAREST = 0x00000002;
    // Shell Icon & Window Pos Constants
    public const uint SHGFI_ICON = 0x000000100;
    public const uint SHGFI_LARGEICON = 0x000000000;
    public const uint SHGFI_USEFILEATTRIBUTES = 0x000000010;
    public static readonly IntPtr HWND_BOTTOM = new(1);
    public static readonly IntPtr HWND_TOPMOST = new(-1);
    public const uint SWP_NOSIZE = 0x0001;
    public const uint SWP_NOMOVE = 0x0002;
    public const uint SWP_NOZORDER = 0x0004;
    public const uint SWP_NOACTIVATE = 0x0010;
    public const uint SWP_SHOWWINDOW = 0x0040;

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    public struct SHFILEINFOW
    {
        public IntPtr hIcon;
        public int iIcon;
        public uint dwAttributes;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)]
        public string szDisplayName;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 80)]
        public string szTypeName;
    }
    [StructLayout(LayoutKind.Sequential)]
    public struct POINT
    {
        public int X;
        public int Y;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct RECT
    {
        public int Left;
        public int Top;
        public int Right;
        public int Bottom;

        public int Width => Right - Left;
        public int Height => Bottom - Top;
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Auto)]
    public struct MONITORINFO
    {
        public int cbSize;
        public RECT rcMonitor;
        public RECT rcWork;
        public uint dwFlags;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct FILETIME
    {
        public uint dwLowDateTime;
        public uint dwHighDateTime;

        public ulong ToUInt64() => ((ulong)dwHighDateTime << 32) | dwLowDateTime;
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Auto)]
    public struct MEMORYSTATUSEX
    {
        public uint dwLength;
        public uint dwMemoryLoad;
        public ulong ullTotalPhys;
        public ulong ullAvailPhys;
        public ulong ullTotalPageFile;
        public ulong ullAvailPageFile;
        public ulong ullTotalVirtual;
        public ulong ullAvailVirtual;
        public ulong ullAvailExtendedVirtual;

        public static MEMORYSTATUSEX Create() => new()
        {
            dwLength = (uint)Marshal.SizeOf<MEMORYSTATUSEX>()
        };
    }

    [DllImport("user32.dll", CharSet = CharSet.Auto, SetLastError = true)]
    public static extern int SystemParametersInfo(int uAction, int uParam, string lpvParam, int fuWinIni);

    [DllImport("user32.dll", CharSet = CharSet.Auto, SetLastError = true)]
    public static extern int SystemParametersInfo(int uAction, int uParam, StringBuilder lpvParam, int fuWinIni);

    [DllImport("user32.dll", EntryPoint = "GetWindowLongPtrW", SetLastError = true)]
    private static extern IntPtr GetWindowLongPtr64(IntPtr hWnd, int nIndex);

    [DllImport("user32.dll", EntryPoint = "GetWindowLongW", SetLastError = true)]
    private static extern int GetWindowLong32(IntPtr hWnd, int nIndex);

    [DllImport("user32.dll", EntryPoint = "SetWindowLongPtrW", SetLastError = true)]
    private static extern IntPtr SetWindowLongPtr64(IntPtr hWnd, int nIndex, IntPtr dwNewLong);

    [DllImport("user32.dll", EntryPoint = "SetWindowLongW", SetLastError = true)]
    private static extern int SetWindowLong32(IntPtr hWnd, int nIndex, int dwNewLong);

    public static IntPtr GetWindowLongPtr(IntPtr hWnd, int nIndex)
    {
        return IntPtr.Size == 8
            ? GetWindowLongPtr64(hWnd, nIndex)
            : new IntPtr(GetWindowLong32(hWnd, nIndex));
    }

    public static IntPtr SetWindowLongPtr(IntPtr hWnd, int nIndex, IntPtr dwNewLong)
    {
        return IntPtr.Size == 8
            ? SetWindowLongPtr64(hWnd, nIndex, dwNewLong)
            : new IntPtr(SetWindowLong32(hWnd, nIndex, dwNewLong.ToInt32()));
    }

    [DllImport("dwmapi.dll", PreserveSig = true)]
    public static extern int DwmSetWindowAttribute(IntPtr hwnd, int dwAttribute, ref int pvAttribute, int cbAttribute);

    [DllImport("user32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static extern bool GetCursorPos(out POINT lpPoint);

    [DllImport("user32.dll")]
    public static extern short GetAsyncKeyState(int vKey);
    [DllImport("user32.dll")]
    public static extern IntPtr GetForegroundWindow();

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static extern bool IsZoomed(IntPtr hWnd);

    [DllImport("user32.dll")]
    public static extern IntPtr WindowFromPoint(POINT point);

    [DllImport("user32.dll", ExactSpelling = true)]
    public static extern IntPtr GetAncestor(IntPtr hwnd, uint gaFlags);
    public const uint GA_ROOT = 2;

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static extern bool SetForegroundWindow(IntPtr hWnd);
    [DllImport("user32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static extern bool PostMessage(IntPtr hWnd, uint msg, IntPtr wParam, IntPtr lParam);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);

    private delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int GetWindowTextW(IntPtr hWnd, StringBuilder lpString, int nMaxCount);

    /// <summary>
    /// Top-level window owned by the given process with an exact title match, or IntPtr.Zero.
    /// Used as a last-resort recovery when the cross-process expand signal cannot be delivered.
    /// </summary>
    public static IntPtr FindTopLevelWindow(uint processId, string expectedTitle)
    {
        IntPtr found = IntPtr.Zero;

        try
        {
            _ = EnumWindows((hWnd, lParam) =>
            {
                try
                {
                    GetWindowThreadProcessId(hWnd, out uint pid);
                    if (pid != processId)
                        return true;

                    var title = new StringBuilder(256);
                    _ = GetWindowTextW(hWnd, title, title.Capacity);
                    if (!string.Equals(title.ToString(), expectedTitle, StringComparison.Ordinal))
                        return true;

                    found = hWnd;
                    return false;
                }
                catch (Exception ex)
                {
                    // An exception must not unwind through the native EnumWindows frame.
                    DiagnosticsLog.LogException("[Win32] FindTopLevelWindow callback failed", ex);
                    return false;
                }
            }, IntPtr.Zero);
        }
        catch (Exception ex)
        {
            DiagnosticsLog.LogException("[Win32] FindTopLevelWindow failed", ex);
        }

        return found;
    }

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

    public const int SW_SHOWNOACTIVATE = 4;

    /// <summary>
    /// Re-asserts HWND_TOPMOST without moving, resizing, or stealing focus. Called when the panel
    /// expands so the notification surface reliably paints above ordinary windows.
    /// </summary>
    public static void ReassertTopmost(IntPtr hwnd)
    {
        if (hwnd == IntPtr.Zero)
            return;

        _ = SetWindowPos(hwnd, HWND_TOPMOST, 0, 0, 0, 0,
            SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
    }

    /// <summary>
    /// Shows a window without activating it (keeps the user's foreground app focused).
    /// </summary>
    public static void ShowWithoutActivating(IntPtr hwnd)
    {
        if (hwnd == IntPtr.Zero)
            return;

        _ = ShowWindow(hwnd, SW_SHOWNOACTIVATE);
    }

    /// <summary>
    /// Lowercase executable name (no extension) owning the given window, or an empty string when the
    /// process has exited or is inaccessible. Used to keep browsers and shell surfaces out of the
    /// full-screen "game" suppression path.
    /// </summary>
    public static string GetWindowProcessName(IntPtr hwnd)
    {
        if (hwnd == IntPtr.Zero)
            return string.Empty;

        _ = GetWindowThreadProcessId(hwnd, out uint pid);
        if (pid == 0)
            return string.Empty;

        // The cursor poll probes the foreground window several times per tick; the owner of a given
        // (hwnd, pid) does not change within a second, so resolve it once and reuse the answer.
        long now = Environment.TickCount64;
        ProcessNameEntry? cached = s_processNameCache;
        if (cached is not null && cached.Hwnd == hwnd && cached.Pid == pid && now - cached.Tick < 1000)
            return cached.Name;

        string name = TryGetProcessImagePath(pid) is { } path
            ? System.IO.Path.GetFileNameWithoutExtension(path)
            : string.Empty;
        s_processNameCache = new ProcessNameEntry(hwnd, pid, name, now);
        return name;
    }

    private sealed record ProcessNameEntry(IntPtr Hwnd, uint Pid, string Name, long Tick);

    private static ProcessNameEntry? s_processNameCache;

    private const uint PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern IntPtr OpenProcess(uint desiredAccess, [MarshalAs(UnmanagedType.Bool)] bool inheritHandle, uint processId);

    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool QueryFullProcessImageNameW(IntPtr process, uint flags, StringBuilder exeName, ref uint size);

    /// <summary>
    /// Full image path of a process via a limited-rights handle (works for most elevated and protected
    /// processes, unlike <c>Process.MainModule</c>), or null when it cannot be resolved.
    /// </summary>
    public static string? TryGetProcessImagePath(uint pid)
    {
        if (pid == 0)
            return null;

        IntPtr handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid);
        if (handle == IntPtr.Zero)
            return null;

        try
        {
            var buffer = new StringBuilder(1024);
            uint size = (uint)buffer.Capacity;
            return QueryFullProcessImageNameW(handle, 0, buffer, ref size) ? buffer.ToString(0, (int)size) : null;
        }
        finally
        {
            _ = CloseHandle(handle);
        }
    }

    private static bool? s_isElevated;

    /// <summary>True when this process runs with an elevated (administrator) token.</summary>
    public static bool IsProcessElevated()
    {
        if (s_isElevated is { } known)
            return known;

        using var identity = System.Security.Principal.WindowsIdentity.GetCurrent();
        bool elevated = new System.Security.Principal.WindowsPrincipal(identity)
            .IsInRole(System.Security.Principal.WindowsBuiltInRole.Administrator);
        s_isElevated = elevated;
        return elevated;
    }

    /// <summary>Process id owning the window, or 0 when unavailable.</summary>
    public static uint GetWindowProcessId(IntPtr hwnd)
    {
        if (hwnd == IntPtr.Zero)
            return 0;

        _ = GetWindowThreadProcessId(hwnd, out uint pid);
        return pid;
    }
    [DllImport("user32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);

    [DllImport("user32.dll")]
    public static extern IntPtr MonitorFromPoint(POINT pt, uint dwFlags);

    [DllImport("user32.dll")]
    public static extern IntPtr MonitorFromWindow(IntPtr hWnd, uint dwFlags);

    [DllImport("user32.dll", SetLastError = true, CharSet = CharSet.Auto)]
    public static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);

    public static string GetWindowClassName(IntPtr hwnd)
    {
        if (hwnd == IntPtr.Zero) return string.Empty;
        var sb = new StringBuilder(256);
        int len = GetClassName(hwnd, sb, sb.Capacity);
        return len > 0 ? sb.ToString() : string.Empty;
    }

    public static string GetWindowText(IntPtr hwnd)
    {
        if (hwnd == IntPtr.Zero) return string.Empty;
        var sb = new StringBuilder(512);
        int len = GetWindowTextW(hwnd, sb, sb.Capacity);
        return len > 0 ? sb.ToString() : string.Empty;
    }
    public delegate bool MonitorEnumProc(IntPtr hMonitor, IntPtr hdcMonitor, ref RECT lprcMonitor, IntPtr dwData);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static extern bool EnumDisplayMonitors(IntPtr hdc, IntPtr lprcClip, MonitorEnumProc lpfnEnum, IntPtr dwData);

    public static List<RECT> GetAllMonitors()
    {
        var list = new List<RECT>();
        try
        {
            EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, (IntPtr hMon, IntPtr hdc, ref RECT rc, IntPtr data) =>
            {
                try
                {
                    var mi = new MONITORINFO { cbSize = Marshal.SizeOf<MONITORINFO>() };
                    if (GetMonitorInfo(hMon, ref mi))
                    {
                        list.Add(mi.rcMonitor);
                    }
                    else
                    {
                        list.Add(rc);
                    }
                    return true;
                }
                catch (Exception ex)
                {
                    // An exception must not unwind through the native EnumDisplayMonitors frame.
                    DiagnosticsLog.LogException("[Win32] GetAllMonitors callback failed", ex);
                    return true;
                }
            }, IntPtr.Zero);
        }
        catch (Exception ex)
        {
            DiagnosticsLog.LogException("[Win32] GetAllMonitors failed", ex);
        }

        if (list.Count == 0)
        {
            list.Add(GetPrimaryMonitorBounds());
        }
        return list;
    }
    [DllImport("user32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static extern bool LockWorkStation();

    [DllImport("powrprof.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static extern bool SetSuspendState(bool hibernate, bool forceCritical, bool disableWakeEvent);

    private static System.Diagnostics.ProcessStartInfo ShutdownStartInfo(params string[] args)
    {
        // Launched by absolute path so a planted shutdown.exe in the working directory is never picked up.
        var psi = new System.Diagnostics.ProcessStartInfo(System.IO.Path.Combine(Environment.SystemDirectory, "shutdown.exe"))
        {
            CreateNoWindow = true,
            UseShellExecute = false,
        };
        foreach (string arg in args)
        {
            psi.ArgumentList.Add(arg);
        }

        return psi;
    }

    public static bool ExecutePowerAction(string action)
    {
        try
        {
            switch (action.Trim().ToLowerInvariant())
            {
                case "lock":
                    return LockWorkStation();

                case "sleep":
                    return SetSuspendState(hibernate: false, forceCritical: false, disableWakeEvent: false);

                case "hibernate":
                    return SetSuspendState(hibernate: true, forceCritical: false, disableWakeEvent: false);

                case "restart":
                    System.Diagnostics.Process.Start(ShutdownStartInfo("/r", "/t", "0"));
                    return true;

                case "shutdown":
                case "poweroff":
                    System.Diagnostics.Process.Start(ShutdownStartInfo("/s", "/t", "0"));
                    return true;

                case "signout":
                case "logoff":
                    System.Diagnostics.Process.Start(ShutdownStartInfo("/l"));
                    return true;

                default:
                    return false;
            }
        }
        catch
        {
            return false;
        }
    }

    [DllImport("user32.dll", CharSet = CharSet.Auto)]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static extern bool GetMonitorInfo(IntPtr hMonitor, ref MONITORINFO lpmi);

    [DllImport("kernel32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static extern bool GlobalMemoryStatusEx(ref MEMORYSTATUSEX lpBuffer);

    [DllImport("kernel32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static extern bool GetSystemTimes(out FILETIME lpIdleTime, out FILETIME lpKernelTime, out FILETIME lpUserTime);

    [DllImport("user32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static extern bool RegisterHotKey(IntPtr hWnd, int id, uint fsModifiers, uint vk);

    [DllImport("user32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static extern bool UnregisterHotKey(IntPtr hWnd, int id);

    [DllImport("user32.dll", SetLastError = true, CharSet = CharSet.Auto)]
    public static extern uint RegisterWindowMessage(string lpString);

    public static readonly uint WM_TASKBARCREATED = RegisterWindowMessage("TaskbarCreated");

    [DllImport("user32.dll")]
    public static extern short VkKeyScan(char ch);
    [DllImport("user32.dll")]
    public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);


    [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
    public static extern IntPtr SHGetFileInfoW(
        string pszPath,
        uint dwFileAttributes,
        ref SHFILEINFOW psfi,
        uint cbFileInfo,
        uint uFlags);

    [DllImport("user32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static extern bool DestroyIcon(IntPtr hIcon);
    public const uint NIM_ADD = 0x00000000;
    public const uint NIM_MODIFY = 0x00000001;
    public const uint NIM_DELETE = 0x00000002;
    public const uint NIF_MESSAGE = 0x00000001;
    public const uint NIF_ICON = 0x00000002;
    public const uint NIF_TIP = 0x00000004;
    public const int WM_TRAYICON = 0x0400 + 101;
    public static readonly IntPtr IDI_APPLICATION = new IntPtr(32512);

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    public struct NOTIFYICONDATAW
    {
        public uint cbSize;
        public IntPtr hWnd;
        public uint uID;
        public uint uFlags;
        public uint uCallbackMessage;
        public IntPtr hIcon;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)]
        public string szTip;
        public uint dwState;
        public uint dwStateMask;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 256)]
        public string szInfo;
        public uint uTimeoutOrVersion;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 64)]
        public string szInfoTitle;
        public uint dwInfoFlags;
    }

    [DllImport("shell32.dll", EntryPoint = "Shell_NotifyIconW", CharSet = CharSet.Unicode)]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static extern bool Shell_NotifyIcon(uint dwMessage, ref NOTIFYICONDATAW lpData);

    [DllImport("user32.dll")]
    public static extern IntPtr LoadIcon(IntPtr hInstance, IntPtr lpIconName);

    [DllImport("user32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static extern bool SetWindowPos(
        IntPtr hWnd,
        IntPtr hWndInsertAfter,
        int X,
        int Y,
        int cx,
        int cy,
        uint uFlags);
    [DllImport("user32.dll")]
    public static extern uint GetDpiForWindow(IntPtr hWnd);

    [DllImport("shcore.dll")]
    private static extern int GetDpiForMonitor(IntPtr hMonitor, int dpiType, out uint dpiX, out uint dpiY);

    /// <summary>Effective DPI of the monitor with these bounds, or 0 when unavailable.</summary>
    public static uint GetDpiForMonitorBounds(RECT bounds)
    {
        var centre = new POINT { X = bounds.Left + (bounds.Width / 2), Y = bounds.Top + (bounds.Height / 2) };
        return GetDpiForMonitor(MonitorFromPoint(centre, MONITOR_DEFAULTTOPRIMARY), 0, out uint dpi, out _) == 0 ? dpi : 0;
    }

    private const uint INPUT_KEYBOARD = 1;

    [StructLayout(LayoutKind.Sequential)]
    private struct INPUT
    {
        public uint type;
        public InputUnion U;
    }

    [StructLayout(LayoutKind.Explicit)]
    private struct InputUnion
    {
        [FieldOffset(0)]
        public KEYBDINPUT ki;
        [FieldOffset(0)]
        public MOUSEINPUT mi;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct MOUSEINPUT
    {
        public int dx;
        public int dy;
        public uint mouseData;
        public uint dwFlags;
        public uint time;
        public UIntPtr dwExtraInfo;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct KEYBDINPUT
    {
        public ushort wVk;
        public ushort wScan;
        public uint dwFlags;
        public uint time;
        public UIntPtr dwExtraInfo;
    }

    [DllImport("user32.dll", SetLastError = true)]
    private static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);

    public static void SendMediaKey(byte vk)
    {
        try
        {
            INPUT[] inputs =
            [
                new INPUT
                {
                    type = INPUT_KEYBOARD,
                    U = new InputUnion
                    {
                        ki = new KEYBDINPUT
                        {
                            wVk = vk,
                            wScan = 0,
                            dwFlags = KEYEVENTF_EXTENDEDKEY,
                            time = 0,
                            dwExtraInfo = UIntPtr.Zero
                        }
                    }
                },
                new INPUT
                {
                    type = INPUT_KEYBOARD,
                    U = new InputUnion
                    {
                        ki = new KEYBDINPUT
                        {
                            wVk = vk,
                            wScan = 0,
                            dwFlags = KEYEVENTF_EXTENDEDKEY | KEYEVENTF_KEYUP,
                            time = 0,
                            dwExtraInfo = UIntPtr.Zero
                        }
                    }
                }
            ];

            uint sent = SendInput((uint)inputs.Length, inputs, Marshal.SizeOf<INPUT>());
            if (sent == inputs.Length)
                return;
        }
        catch (Exception ex)
        {
            DiagnosticsLog.LogException("[Win32] SendMediaKey SendInput failed; using keybd_event", ex);
        }

        keybd_event(vk, 0, KEYEVENTF_EXTENDEDKEY, UIntPtr.Zero);
        keybd_event(vk, 0, KEYEVENTF_EXTENDEDKEY | KEYEVENTF_KEYUP, UIntPtr.Zero);
    }

    /// <summary>
    /// Configures the window as a non-activating tool window and toggles click-through (WS_EX_TRANSPARENT).
    /// </summary>
    public static void DisableNativeWindowFrameAndShadow(IntPtr hwnd)
    {
        if (hwnd == IntPtr.Zero)
            return;

        int darkMode = 1;
        _ = DwmSetWindowAttribute(hwnd, DWMWA_USE_IMMERSIVE_DARK_MODE, ref darkMode, sizeof(int));

        int ncPolicy = DWMNCRP_DISABLED;
        _ = DwmSetWindowAttribute(hwnd, DWMWA_NCRENDERING_POLICY, ref ncPolicy, sizeof(int));
        int borderNone = DWMWA_COLOR_NONE;
        _ = DwmSetWindowAttribute(hwnd, DWMWA_BORDER_COLOR, ref borderNone, sizeof(int));

        int backdropNone = DWMSBT_NONE;
        _ = DwmSetWindowAttribute(hwnd, DWMWA_SYSTEMBACKDROP_TYPE, ref backdropNone, sizeof(int));

        int cornerPref = DWMWCP_DONOTROUND;
        _ = DwmSetWindowAttribute(hwnd, DWMWA_WINDOW_CORNER_PREFERENCE, ref cornerPref, sizeof(int));
    }

    [DllImport("user32.dll")]
    public static extern IntPtr GetDesktopWindow();

    [DllImport("user32.dll")]
    public static extern IntPtr GetDC(IntPtr hWnd);

    [DllImport("user32.dll")]
    public static extern int ReleaseDC(IntPtr hWnd, IntPtr hDC);

    [DllImport("gdi32.dll")]
    public static extern IntPtr CreateCompatibleDC(IntPtr hdc);

    [DllImport("gdi32.dll")]
    public static extern IntPtr CreateCompatibleBitmap(IntPtr hdc, int nWidth, int nHeight);

    [DllImport("gdi32.dll")]
    public static extern IntPtr SelectObject(IntPtr hdc, IntPtr hgdiobj);

    [DllImport("gdi32.dll")]
    public static extern bool DeleteDC(IntPtr hdc);

    [DllImport("gdi32.dll")]
    public static extern bool DeleteObject(IntPtr hObject);

    [DllImport("gdi32.dll")]
    public static extern bool StretchBlt(IntPtr hdcDest, int nXOriginDest, int nYOriginDest, int nWidthDest, int nHeightDest,
        IntPtr hdcSrc, int nXOriginSrc, int nYOriginSrc, int nWidthSrc, int nHeightSrc, int dwRop);

    [DllImport("gdi32.dll")]
    public static extern int SetStretchBltMode(IntPtr hdc, int nStretchMode);

    [DllImport("gdi32.dll")]
    public static extern IntPtr CreateRoundRectRgn(int x1, int y1, int x2, int y2, int cx, int cy);

    [DllImport("user32.dll")]
    public static extern int SetWindowRgn(IntPtr hWnd, IntPtr hRgn, bool bRedraw);

    /// <summary>
    /// Physically clips the HWND so the bottom corners are mathematically rounded with zero rectangular background artifact.
    /// </summary>
    public static void ClearWindowRegion(IntPtr hwnd)
    {
        if (hwnd == IntPtr.Zero) return;
        try
        {
            SetWindowRgn(hwnd, IntPtr.Zero, true);
        }
        catch (Exception ex)
        {
            DiagnosticsLog.Log($"[Win32] ClearWindowRegion error: {ex.Message}");
        }
    }

    public static void ApplyWindowRoundedRegion(IntPtr hwnd, int width, int height, int cornerRadius)
    {
        if (hwnd == IntPtr.Zero) return;
        try
        {
            // A round rect starting at top = -cornerRadius to height clips the bottom corners with exactly cornerRadius,
            // while leaving the top edge perfectly flat and flush to the screen bezel.
            IntPtr rgn = CreateRoundRectRgn(0, -cornerRadius, width + 1, height + 1, cornerRadius * 2, cornerRadius * 2);
            if (SetWindowRgn(hwnd, rgn, true) == 0 && rgn != IntPtr.Zero)
            {
                // Ownership passes to the window only on success; otherwise the region must be freed here.
                _ = DeleteObject(rgn);
            }
        }
        catch (Exception ex)
        {
            DiagnosticsLog.Log($"[Win32] ApplyWindowRoundedRegion error: {ex.Message}");
        }
    }

    /// <summary>
    /// Clips the HWND to a fully rounded capsule (physical window coordinates). Everything outside the
    /// region is neither painted nor hit-tested, so the parked Dynamic-Island pill never blocks the
    /// windows underneath the rest of the transparent panel rectangle.
    /// </summary>
    public static void ApplyWindowCapsuleRegion(IntPtr hwnd, int left, int top, int right, int bottom)
    {
        if (hwnd == IntPtr.Zero) return;
        try
        {
            int diameter = Math.Max(2, Math.Min(right - left, bottom - top));
            IntPtr rgn = CreateRoundRectRgn(left, top, right + 1, bottom + 1, diameter, diameter);
            if (SetWindowRgn(hwnd, rgn, true) == 0 && rgn != IntPtr.Zero)
            {
                // Ownership passes to the window only on success; otherwise the region must be freed here.
                _ = DeleteObject(rgn);
            }
        }
        catch (Exception ex)
        {
            DiagnosticsLog.Log($"[Win32] ApplyWindowCapsuleRegion error: {ex.Message}");
        }
    }

    [DllImport("user32.dll", EntryPoint = "SetClassLongPtr")]
    public static extern IntPtr SetClassLongPtr64(IntPtr hWnd, int nIndex, IntPtr dwNewLong);

    [DllImport("user32.dll", EntryPoint = "SetClassLong")]
    public static extern int SetClassLong32(IntPtr hWnd, int nIndex, int dwNewLong);

    public const int GCLP_HBRBACKGROUND = -10;

    public static void DisableWindowClassBackgroundBrush(IntPtr hwnd)
    {
        if (hwnd == IntPtr.Zero) return;
        try
        {
            if (IntPtr.Size == 8)
                SetClassLongPtr64(hwnd, GCLP_HBRBACKGROUND, IntPtr.Zero);
            else
                SetClassLong32(hwnd, GCLP_HBRBACKGROUND, 0);
        }
        catch (Exception ex)
        {
            DiagnosticsLog.LogException("[Win32] DisableWindowClassBackgroundBrush failed", ex);
        }
    }

    /// <summary>
    /// Configures the window as a non-activating tool window, disables OS rectangular shadow, and toggles click-through.
    /// </summary>
    public static void SetClickThrough(IntPtr hwnd, bool clickThrough)
    {
        if (hwnd == IntPtr.Zero)
            return;

        long exStyle = GetWindowLongPtr(hwnd, GWL_EXSTYLE).ToInt64();
        exStyle |= WS_EX_TOOLWINDOW;
        exStyle &= ~WS_EX_APPWINDOW;

        if (clickThrough)
        {
            exStyle |= WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_NOACTIVATE;
        }
        else
        {
            exStyle &= ~WS_EX_TRANSPARENT;
            exStyle &= ~WS_EX_NOACTIVATE;
            exStyle &= ~WS_EX_LAYERED;
        }

        _ = SetWindowLongPtr(hwnd, GWL_EXSTYLE, new IntPtr(exStyle));
    }

    /// <summary>
    /// Checks whether any mouse button is currently pressed.
    /// </summary>
    public static bool IsAnyMouseButtonDown()
    {
        return (GetAsyncKeyState(VK_LBUTTON) & 0x8000) != 0 ||
               (GetAsyncKeyState(VK_RBUTTON) & 0x8000) != 0 ||
               (GetAsyncKeyState(VK_MBUTTON) & 0x8000) != 0;
    }

    /// <summary>
    /// Retrieves the primary monitor physical screen bounds.
    /// </summary>
    public static RECT GetPrimaryMonitorBounds()
    {
        POINT origin = new() { X = 0, Y = 0 };
        IntPtr hMonitor = MonitorFromPoint(origin, MONITOR_DEFAULTTOPRIMARY);
        MONITORINFO mi = new() { cbSize = Marshal.SizeOf<MONITORINFO>() };
        if (GetMonitorInfo(hMonitor, ref mi))
        {
            return mi.rcMonitor;
        }

        return new RECT { Left = 0, Top = 0, Right = 1920, Bottom = 1080 };
    }

    // SHQueryUserNotificationState result codes
    public const int QUNS_BUSY = 2;
    public const int QUNS_RUNNING_D3D_FULL_SCREEN = 3;
    public const int QUNS_PRESENTATION_MODE = 4;

    [StructLayout(LayoutKind.Sequential)]
    public struct SYSTEM_POWER_STATUS
    {
        public byte ACLineStatus;
        public byte BatteryFlag;
        public byte BatteryLifePercent;
        public byte SystemStatusFlag;
        public int BatteryLifeTime;
        public int BatteryFullLifeTime;
    }

    [DllImport("kernel32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool GetSystemPowerStatus(out SYSTEM_POWER_STATUS status);

    /// <summary>
    /// Reads the battery state. <c>HasBattery</c> is false on desktops, where no chip should be shown.
    /// </summary>
    public static (bool HasBattery, int Percent, bool Charging) GetBatteryStatus()
    {
        try
        {
            if (!GetSystemPowerStatus(out SYSTEM_POWER_STATUS status))
            {
                return (false, 0, false);
            }

            bool hasBattery = (status.BatteryFlag & 128) == 0 && status.BatteryFlag != 255 && status.BatteryLifePercent <= 100;
            int percent = status.BatteryLifePercent <= 100 ? status.BatteryLifePercent : 0;
            bool charging = status.ACLineStatus == 1 || (status.BatteryFlag & 8) != 0;
            return (hasBattery, percent, charging);
        }
        catch
        {
            return (false, 0, false);
        }
    }

    [DllImport("user32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool SystemParametersInfo(uint uiAction, uint uiParam, out bool pvParam, uint fWinIni);

    /// <summary>
    /// Whether the user allows window animations, honouring the system "Show animations" accessibility setting.
    /// </summary>
    public static bool AreSystemAnimationsEnabled()
    {
        try
        {
            return SystemParametersInfo(SPI_GETCLIENTAREAANIMATION, 0, out bool enabled, 0) && enabled;
        }
        catch
        {
            return true;
        }
    }

    public const uint SPI_GETCLIENTAREAANIMATION = 0x1042;

    /// <summary>
    /// Parses a hotkey string such as <c>Win+`</c>, <c>Ctrl+Shift+Space</c> or <c>Ctrl+Alt+C</c>
    /// into RegisterHotKey modifiers and a virtual key code.
    /// </summary>
    public static bool TryParseHotkey(string? text, out uint modifiers, out uint virtualKey)
    {
        modifiers = 0;
        virtualKey = 0;
        if (string.IsNullOrWhiteSpace(text))
        {
            return false;
        }

        bool hasModifier = false;
        bool hasKey = false;

        foreach (string rawPart in text.Split('+', StringSplitOptions.RemoveEmptyEntries))
        {
            string part = rawPart.Trim();
            if (part.Length == 0)
            {
                continue;
            }

            switch (part.ToLowerInvariant())
            {
                case "win":
                case "windows":
                case "super":
                case "meta":
                    modifiers |= MOD_WIN;
                    hasModifier = true;
                    continue;
                case "ctrl":
                case "control":
                    modifiers |= MOD_CONTROL;
                    hasModifier = true;
                    continue;
                case "alt":
                    modifiers |= MOD_ALT;
                    hasModifier = true;
                    continue;
                case "shift":
                    modifiers |= MOD_SHIFT;
                    hasModifier = true;
                    continue;
            }

            if (hasKey)
            {
                return false;
            }

            hasKey = TryParseKey(part, out virtualKey);
            if (!hasKey)
            {
                return false;
            }
        }

        // A bare key would swallow normal typing, so a modifier is required.
        return hasModifier && hasKey;
    }

    [DllImport("user32.dll", EntryPoint = "MapVirtualKeyW")]
    private static extern uint MapVirtualKey(uint code, uint mapType);

    // "`" means the key left of 1 (scan code 0x29). Its virtual key differs per layout, and on many
    // of them the character itself needs AltGr or a dead key.
    internal static uint GraveKey()
    {
        uint vk = MapVirtualKey(0x29, 1); // MAPVK_VSC_TO_VK
        return vk != 0 ? vk : (uint)VK_OEM_3;
    }

    private static bool TryParseKey(string part, out uint virtualKey)
    {
        virtualKey = 0;
        string key = part.Trim();

        if (key is "`")
        {
            virtualKey = GraveKey();
            return true;
        }

        if (key.Length == 1)
        {
            char c = key[0];
            short scan = VkKeyScan(c);
            if (scan != -1)
            {
                byte vk = (byte)(scan & 0xFF);
                if (vk > 0)
                {
                    virtualKey = vk;
                    return true;
                }
            }

            char upper = char.ToUpperInvariant(c);
            if (upper is >= 'A' and <= 'Z' or >= '0' and <= '9')
            {
                virtualKey = upper;
                return true;
            }
        }

        switch (key.ToLowerInvariant())
        {
            case "space":
            case "spacebar":
                virtualKey = (uint)VK_SPACE;
                return true;
            case "tab":
                virtualKey = 0x09;
                return true;
            case "enter":
            case "return":
                virtualKey = 0x0D;
                return true;
            case "escape":
            case "esc":
                virtualKey = 0x1B;
                return true;
            case "grave":
            case "backtick":
                virtualKey = GraveKey();
                return true;
            case "f1": case "f2": case "f3": case "f4": case "f5": case "f6":
            case "f7": case "f8": case "f9": case "f10": case "f11": case "f12":
                virtualKey = 0x6F + uint.Parse(key[1..]);
                return true;
        }

        return false;
    }

    [DllImport("shell32.dll")]
    private static extern int SHQueryUserNotificationState(out int state);

    /// <summary>
    /// Raw shell notification state, or -1 when the query is unavailable. This is the same OS signal
    /// the shell uses to withhold toasts over games, so a merely maximized window is never mistaken
    /// for full screen. Callers decide which states to act on.
    /// </summary>
    public static int QueryUserNotificationState()
    {
        try
        {
            return SHQueryUserNotificationState(out int state) == 0 ? state : -1;
        }
        catch (Exception)
        {
            return -1;
        }
    }

    /// <summary>
    /// Retrieves the currently configured desktop wallpaper path via Win32 SystemParametersInfo.
    /// </summary>
    public static string GetCurrentDesktopWallpaper()
    {
        StringBuilder sb = new(512);
        int result = SystemParametersInfo(SPI_GETDESKWALLPAPER, sb.Capacity, sb, 0);
        return result != 0 ? sb.ToString() : string.Empty;
    }

    // ── DDC/CI brightness control (desktop/external monitors via Dxva2.dll) ──────────────────────
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Auto)]
    public struct PHYSICAL_MONITOR
    {
        public IntPtr hPhysicalMonitor;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)]
        public string szPhysicalMonitorDescription;
    }

    [DllImport("dxva2.dll", SetLastError = true)]
    public static extern bool GetNumberOfPhysicalMonitorsFromHMONITOR(IntPtr hMonitor, out uint pdwNumberOfPhysicalMonitors);

    [DllImport("dxva2.dll", SetLastError = true)]
    public static extern bool GetPhysicalMonitorsFromHMONITOR(IntPtr hMonitor, uint dwPhysicalMonitorArraySize, [Out] PHYSICAL_MONITOR[] pPhysicalMonitorArray);

    [DllImport("dxva2.dll", SetLastError = true)]
    public static extern bool DestroyPhysicalMonitors(uint dwPhysicalMonitorArraySize, [In] PHYSICAL_MONITOR[] pPhysicalMonitorArray);

    [DllImport("dxva2.dll", SetLastError = true)]
    public static extern bool GetMonitorBrightness(IntPtr hPhysicalMonitor, out uint pdwMinimumBrightness, out uint pdwCurrentBrightness, out uint pdwMaximumBrightness);

    [DllImport("dxva2.dll", SetLastError = true)]
    public static extern bool SetMonitorBrightness(IntPtr hPhysicalMonitor, uint dwNewBrightness);

    [DllImport("kernel32.dll", CharSet = CharSet.Auto, SetLastError = true)]
    public static extern uint SetThreadExecutionState(uint esFlags);
    public const uint ES_SYSTEM_REQUIRED = 0x00000001;
    public const uint ES_DISPLAY_REQUIRED = 0x00000002;
    public const uint ES_CONTINUOUS = 0x80000000;

    [StructLayout(LayoutKind.Sequential)]
    public struct BLUETOOTH_FIND_RADIO_PARAMS
    {
        public uint dwSize;
    }

    [DllImport("bthprops.cpl", SetLastError = true)]
    public static extern IntPtr BluetoothFindFirstRadio(ref BLUETOOTH_FIND_RADIO_PARAMS pbtfrp, out IntPtr phRadio);

    [DllImport("bthprops.cpl", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static extern bool BluetoothFindRadioClose(IntPtr hFind);

    [DllImport("kernel32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static extern bool CloseHandle(IntPtr handle);

    [DllImport("kernel32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static extern bool DeviceIoControl(
        IntPtr hDevice,
        uint dwIoControlCode,
        IntPtr lpInBuffer,
        uint nInBufferSize,
        [Out] byte[] lpOutBuffer,
        uint nOutBufferSize,
        out uint lpBytesReturned,
        IntPtr lpOverlapped);

    public static bool IsSystemInDarkMode()
    {
        try
        {
            using var key = Microsoft.Win32.Registry.CurrentUser.OpenSubKey(
                @"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize");
            if (key?.GetValue("AppsUseLightTheme") is int val)
            {
                return val == 0;
            }
        }
        catch (Exception ex)
        {
            DiagnosticsLog.LogException("[Win32] IsSystemInDarkMode failed", ex);
        }
        return true;
    }
}
