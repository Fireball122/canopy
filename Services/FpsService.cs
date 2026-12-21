using System.ComponentModel;
using System.Diagnostics;
using Canopy.Interop;
using Microsoft.Diagnostics.Tracing;
using Microsoft.Diagnostics.Tracing.Session;

namespace Canopy.Services;

/// <summary>Point-in-time view of the measured frame rate; serialised as-is to the frontend.</summary>
public sealed record FpsSnapshot(
    string Status,
    string? Message,
    string? Game,
    int? Pid,
    double Fps,
    double AvgFps,
    double Low1Fps,
    double Low01Fps,
    double FrameTimeMs,
    double[] History)
{
    public static FpsSnapshot Idle { get; } = new("idle", null, null, null, 0, 0, 0, 0, 0, []);
}

/// <summary>
/// Real frame-rate measurement of the foreground game, PresentMon style: an ETW real-time session
/// counts Present calls (Microsoft-Windows-DXGI Present_Start, with DxgKrnl Present_Info as the
/// fallback for Vulkan/OpenGL titles that never touch DXGI) of the process that owns the
/// foreground window. The session only exists between <see cref="Start"/> and <see cref="Stop"/>,
/// so an idle install pays nothing. ETW real-time sessions need administrator rights (or
/// "Performance Log Users" membership); when that is missing the state is "needs_admin".
/// </summary>
public sealed class FpsService : IDisposable
{
    private const string SessionName = "CanopyFpsTrace";
    private static readonly Guid DxgiProvider = new("CA11C036-0102-4A2D-A6AD-F03CFED5D3C9");
    private static readonly Guid DxgKrnlProvider = new("802EC45A-1E99-4B83-9920-87C98277BA9D");
    private const int DxgiPresentStartId = 42;
    private const int DxgKrnlPresentInfoId = 0xB8;

    private const double WindowMs = 30_000;
    private const double GapResetMs = 3_000;
    private const long StaleAfterMs = 3_000;
    private const long ConsumerTimeoutMs = 20_000;
    private const int HistoryLength = 60;

    private readonly DiagnosticsLog _log = DiagnosticsLog.Default;
    private readonly object _gate = new();
    private readonly object _lifecycle = new();

    private sealed class FrameSeries
    {
        public readonly Queue<double> Times = new();
        public long LastArrivalTick;
        private double _lastMs;

        public void Add(double ms)
        {
            if (Times.Count > 0 && ms - _lastMs > GapResetMs)
            {
                Times.Clear();
            }

            _lastMs = ms;
            Times.Enqueue(ms);
            LastArrivalTick = Environment.TickCount64;
            double cutoff = ms - WindowMs;
            while (Times.Count > 0 && Times.Peek() < cutoff)
            {
                Times.Dequeue();
            }
        }
    }

    private readonly FrameSeries _dxgi = new();
    private readonly FrameSeries _krnl = new();
    private readonly Queue<double> _history = new();
    private double[] _timesBuffer = [];
    private double[] _deltaBuffer = [];

    private TraceEventSession? _session;
    private Timer? _timer;
    private bool _running;
    private string? _failureStatus;
    private long _lastRequestTick;

    private int _targetPid;
    private string? _targetName;
    private Process? _targetProcess;

    private FpsSnapshot _snapshot = FpsSnapshot.Idle;

    public bool IsRunning
    {
        get
        {
            lock (_lifecycle)
            {
                return _running;
            }
        }
    }

    /// <summary>Starts the ETW session (idempotent). Failures surface through <see cref="GetState"/>.</summary>
    public void Start()
    {
        lock (_lifecycle)
        {
            _lastRequestTick = Environment.TickCount64;
            if (_running && _failureStatus is null)
            {
                return;
            }

            // Also re-arms after a failed session so re-enabling the widget retries.
            _running = true;
            _failureStatus = null;
            ResetTarget();
            _snapshot = FpsSnapshot.Idle;
            _timer?.Dispose();
            _timer = new Timer(_ => Tick(), null, 500, 500);
            _ = Task.Run(RunSession);
            _log.Write("[fps] tracking started");
        }
    }

    /// <summary>
    /// Stops the ETW session and the sampling timer (idempotent). Never waits for the session thread:
    /// it unwinds on its own once the session is stopped, so neither the UI thread nor shutdown can
    /// hang on it.
    /// </summary>
    public void Stop()
    {
        lock (_lifecycle)
        {
            if (!_running)
            {
                return;
            }

            _running = false;
            _timer?.Dispose();
            _timer = null;
            try
            {
                _session?.Stop();
            }
            catch (Exception ex)
            {
                _log.WriteException("[fps] session stop", ex);
            }
        }

        lock (_gate)
        {
            _snapshot = FpsSnapshot.Idle;
        }

        _log.Write("[fps] tracking stopped");
    }

    /// <summary>Latest cached measurement; also counts as a heartbeat from the frontend.</summary>
    public FpsSnapshot GetState()
    {
        Interlocked.Exchange(ref _lastRequestTick, Environment.TickCount64);
        lock (_gate)
        {
            return _snapshot;
        }
    }

    private void RunSession()
    {
        TraceEventSession? session = null;
        try
        {
            session = new TraceEventSession(SessionName);
            lock (_lifecycle)
            {
                if (!_running)
                {
                    return;
                }

                _session = session;
            }

            session.EnableProvider(DxgiProvider, TraceEventLevel.Verbose, ulong.MaxValue);
            // Base (0x1) + Performance (0x2) keywords: enough for Present_Info without the full
            // (very chatty) VidMm/scheduler firehose.
            session.EnableProvider(DxgKrnlProvider, TraceEventLevel.Informational, 0x3);
            session.Source.AllEvents += OnEvent;
            _log.Write("[fps] ETW session established");
            session.Source.Process();
        }
        catch (UnauthorizedAccessException ex)
        {
            _log.WriteException("[fps] ETW access denied", ex);
            Fail("needs_admin", "Real FPS needs administrator rights to read GPU present events.");
        }
        catch (Exception ex)
        {
            _log.WriteException("[fps] ETW session failed", ex);
            Fail("error", $"FPS tracing failed: {ex.Message}");
        }
        finally
        {
            lock (_lifecycle)
            {
                // A restart may already own _session; only clear our own.
                if (ReferenceEquals(_session, session))
                {
                    _session = null;
                }
            }

            session?.Dispose();
        }
    }

    private void Fail(string status, string message)
    {
        lock (_lifecycle)
        {
            if (!_running)
            {
                // Stopped on purpose; a teardown exception is not a user-facing failure.
                return;
            }

            _failureStatus = status;
            _timer?.Dispose();
            _timer = null;
        }

        lock (_gate)
        {
            _snapshot = new FpsSnapshot(status, message, null, null, 0, 0, 0, 0, 0, []);
        }
    }

    private void OnEvent(TraceEvent ev)
    {
        if (ev.ProcessID != Volatile.Read(ref _targetPid))
        {
            return;
        }

        FrameSeries series;
        if (ev.ProviderGuid == DxgiProvider && (int)ev.ID == DxgiPresentStartId)
        {
            series = _dxgi;
        }
        else if (ev.ProviderGuid == DxgKrnlProvider && (int)ev.ID == DxgKrnlPresentInfoId)
        {
            series = _krnl;
        }
        else
        {
            return;
        }

        lock (_gate)
        {
            series.Add(ev.TimeStampRelativeMSec);
        }
    }

    private void Tick()
    {
        try
        {
            if (Environment.TickCount64 - Interlocked.Read(ref _lastRequestTick) > ConsumerTimeoutMs)
            {
                _log.Write("[fps] no consumer for 20s, stopping");
                _ = Task.Run(Stop);
                return;
            }

            UpdateTarget();
            Sample();
        }
        catch (Exception ex)
        {
            _log.WriteException("[fps] tick", ex);
        }
    }

    private void ResetTarget()
    {
        Volatile.Write(ref _targetPid, 0);
        _targetName = null;
        _targetProcess?.Dispose();
        _targetProcess = null;
        lock (_gate)
        {
            _dxgi.Times.Clear();
            _krnl.Times.Clear();
            _history.Clear();
        }
    }

    private void SetTarget(Process process)
    {
        lock (_lifecycle)
        {
            if (!_running)
            {
                process.Dispose();
                return;
            }

            ResetTarget();
            _targetProcess = process;
            _targetName = process.ProcessName;
            Volatile.Write(ref _targetPid, process.Id);
            _log.Write($"[fps] target {_targetName} (pid {process.Id})");
        }
    }

    private void UpdateTarget()
    {
        lock (_lifecycle)
        {
            if (!_running)
            {
                return;
            }
        }

        // The frame source stays on the last game while Canopy (or the shell/browser) holds focus,
        // otherwise opening the panel over a game would immediately lose the game.
        if (_targetProcess is not null)
        {
            bool exited;
            try
            {
                exited = _targetProcess.HasExited;
            }
            catch (Exception ex) when (ex is InvalidOperationException or Win32Exception)
            {
                _log.WriteException("[fps] target liveness", ex);
                exited = true;
            }

            if (exited)
            {
                ResetTarget();
            }
        }

        IntPtr fg = Win32.GetForegroundWindow();
        uint pid = Win32.GetWindowProcessId(fg);
        if (pid == 0 || pid == (uint)Environment.ProcessId || (int)pid == _targetPid)
        {
            return;
        }

        Process? candidate = OpenProcess((int)pid);
        if (candidate is null)
        {
            return;
        }

        if (MainWindow.NonGameProcessNames.Contains(candidate.ProcessName) && !IsFullscreen(fg))
        {
            candidate.Dispose();
            return;
        }

        SetTarget(candidate);
    }

    private Process? OpenProcess(int pid)
    {
        try
        {
            return Process.GetProcessById(pid);
        }
        catch (ArgumentException)
        {
            // Process exited between the foreground query and the lookup: nothing to measure.
            return null;
        }
    }

    private static bool IsFullscreen(IntPtr hwnd)
    {
        if (!Win32.GetWindowRect(hwnd, out Win32.RECT r))
        {
            return false;
        }

        IntPtr mon = Win32.MonitorFromWindow(hwnd, Win32.MONITOR_DEFAULTTONEAREST);
        Win32.MONITORINFO mi = new() { cbSize = System.Runtime.InteropServices.Marshal.SizeOf<Win32.MONITORINFO>() };
        if (!Win32.GetMonitorInfo(mon, ref mi))
        {
            return false;
        }

        return r.Left <= mi.rcMonitor.Left && r.Top <= mi.rcMonitor.Top &&
               r.Right >= mi.rcMonitor.Right && r.Bottom >= mi.rcMonitor.Bottom;
    }

    private void Sample()
    {
        lock (_lifecycle)
        {
            if (_failureStatus is not null)
            {
                return;
            }
        }

        string? name = _targetName;
        int pid = Volatile.Read(ref _targetPid);
        long now = Environment.TickCount64;

        lock (_gate)
        {
            // DXGI wins whenever it is live; DxgKrnl would double-count the same frames.
            FrameSeries series = now - _dxgi.LastArrivalTick <= StaleAfterMs && _dxgi.Times.Count > 1 ? _dxgi : _krnl;
            if (pid == 0 || name is null || now - series.LastArrivalTick > StaleAfterMs || series.Times.Count < 2)
            {
                _history.Clear();
                _snapshot = FpsSnapshot.Idle;
                return;
            }

            // Reused buffers: this runs every 500 ms for the whole game session.
            int n = series.Times.Count;
            if (_timesBuffer.Length < n)
            {
                _timesBuffer = new double[n * 2];
                _deltaBuffer = new double[n * 2];
            }

            double[] times = _timesBuffer;
            series.Times.CopyTo(times, 0);
            double last = times[n - 1];

            // Frames within the final second.
            int first1s = n - 1;
            while (first1s > 0 && last - times[first1s - 1] <= 1000)
            {
                first1s--;
            }

            double span1s = last - times[first1s];
            double fps = span1s > 0 && n - first1s > 1 ? (n - first1s - 1) * 1000.0 / span1s : 0;
            double frameTime = fps > 0 ? 1000.0 / fps : 0;

            double spanAll = last - times[0];
            double avg = spanAll > 0 ? (n - 1) * 1000.0 / spanAll : 0;

            double[] deltas = _deltaBuffer;
            for (int i = 1; i < n; i++)
            {
                deltas[i - 1] = times[i] - times[i - 1];
            }

            Array.Sort(deltas, 0, n - 1);
            double low1 = WorstMeanFps(deltas, n - 1, 0.01);
            double low01 = WorstMeanFps(deltas, n - 1, 0.001);

            // Sparkline: one real measured value per 500ms tick, last 60 samples (~30s).
            _history.Enqueue(Math.Round(fps, 1));
            while (_history.Count > HistoryLength)
            {
                _history.Dequeue();
            }

            _snapshot = new FpsSnapshot(
                "ok",
                null,
                name,
                pid,
                Math.Round(fps, 1),
                Math.Round(avg, 1),
                Math.Round(low1, 1),
                Math.Round(low01, 1),
                Math.Round(frameTime, 2),
                _history.ToArray());
        }
    }

    /// <summary>Mean of the slowest <paramref name="fraction"/> of the first <paramref name="length"/> frames, expressed as FPS. Deltas ascending.</summary>
    private static double WorstMeanFps(double[] sortedDeltas, int length, double fraction)
    {
        int count = Math.Max(1, (int)Math.Ceiling(length * fraction));
        double sum = 0;
        for (int i = length - count; i < length; i++)
        {
            sum += sortedDeltas[i];
        }

        double mean = sum / count;
        return mean > 0 ? 1000.0 / mean : 0;
    }

    public void Dispose()
    {
        Stop();
        lock (_lifecycle)
        {
            _targetProcess?.Dispose();
            _targetProcess = null;
        }
    }
}
