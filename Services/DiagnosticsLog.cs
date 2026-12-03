using System.IO;

namespace Canopy.Services;

/// <summary>
/// Append-only diagnostic log for the windowed host, which has no console.
/// Writes are no-ops until <see cref="Enabled"/> is switched on from the settings surface,
/// so an idle install never touches the disk.
/// </summary>
public sealed class DiagnosticsLog
{
    private const long MaxBytes = 2L * 1024 * 1024;

    // Process-wide lock: every logger instance appends to the same file, so a per-instance
    // gate would let two writers interleave mid-line.
    private static readonly object _gate = new();
    private const int MaxInMemoryEntries = 500;
    private static readonly System.Collections.Concurrent.ConcurrentQueue<string> s_inMemoryBuffer = new();

    public static IReadOnlyList<string> GetRecentEntries() => s_inMemoryBuffer.ToArray();

    private readonly string _filePath;

    public DiagnosticsLog()
    {
        string directory = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "Canopy");
        try
        {
            Directory.CreateDirectory(directory);
        }
        catch
        {
            // Fall back to the install directory if the profile is not writable,
            // probing for write permissions before falling back to temp path.
            directory = AppContext.BaseDirectory;
            bool baseWritable = false;
            try
            {
                string probeFile = Path.Combine(directory, $".probe_{Guid.NewGuid():N}.tmp");
                File.WriteAllText(probeFile, string.Empty);
                File.Delete(probeFile);
                baseWritable = true;
            }
            catch
            {
                baseWritable = false;
            }

            if (!baseWritable)
            {
                directory = Path.GetTempPath();
            }
        }

        _filePath = Path.Combine(directory, "canopy.log");
    }

    public string FilePath => _filePath;

    private static bool _enabled;

    /// <summary>
    /// Process-wide switch so every logger instance agrees on whether logging is on.
    /// </summary>
    public bool Enabled
    {
        get => _enabled;
        set => _enabled = value;
    }
    private static readonly DiagnosticsLog s_default = new();
    public static DiagnosticsLog Default => s_default;

    public static void Log(string message) => s_default.Write(message);
    public static void LogException(string context, Exception exception) => s_default.WriteException(context, exception);


    public void Write(string message)
    {
        string formatted = $"[{DateTime.Now:yyyy-MM-dd HH:mm:ss.fff}] {message}";
        s_inMemoryBuffer.Enqueue(formatted);
        while (s_inMemoryBuffer.Count > MaxInMemoryEntries && s_inMemoryBuffer.TryDequeue(out _)) { }

        if (!Enabled)
        {
            return;
        }

        try
        {
            lock (_gate)
            {
                var info = new FileInfo(_filePath);
                if (info.Exists && info.Length > MaxBytes)
                {
                    File.Move(_filePath, _filePath + ".1", overwrite: true);
                }

                File.AppendAllText(_filePath, $"[{DateTime.Now:yyyy-MM-dd HH:mm:ss.fff}] {message}{Environment.NewLine}");
            }
        }
        catch
        {
            // Diagnosing must never break the app.
        }
    }

    public void WriteException(string context, Exception exception) => Write($"{context}: {exception}");
}
