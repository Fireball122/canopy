namespace Canopy.Services;

/// <summary>
/// Shared validation for paths that arrive from the web layer before the host touches the disk or
/// hands them to the shell.
/// </summary>
internal static class PathGuard
{
    /// <summary>
    /// True for a drive-rooted local path ("C:\dir\file"): no UNC or device prefix (which would leak
    /// NTLM credentials or reach raw devices), no drive-relative form, no NUL and no ':' stream syntax.
    /// </summary>
    public static bool IsSafeLocalPath(string? path)
    {
        if (string.IsNullOrWhiteSpace(path) || path.Length > 32000 || path.Contains('\0'))
        {
            return false;
        }

        // "\\server\share", "\\?\UNC\...", "\\.\device" and their forward-slash spellings.
        if (path.StartsWith(@"\\", StringComparison.Ordinal) || path.StartsWith("//", StringComparison.Ordinal))
        {
            return false;
        }

        if (path.Length < 3 || !char.IsAsciiLetter(path[0]) || path[1] != ':' || (path[2] != '\\' && path[2] != '/'))
        {
            return false;
        }

        // Any further ':' is NTFS alternate-data-stream syntax.
        return path.IndexOf(':', 2) < 0;
    }
}
