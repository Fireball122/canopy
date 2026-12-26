using System.Text.Json;

namespace Canopy.Services;

/// <summary>
/// Announcements of the page's focus timer. The page is suspended while the panel is closed, so it
/// hands the coming ones to the host. All times are epoch milliseconds.
/// </summary>
internal sealed class TimerAlerts
{
    private const int MaxAlerts = 16;
    private const int MaxTextLength = 120;
    /// <summary>After sleep or hibernation an old "take a break" is only noise.</summary>
    internal const long MaxLateMs = 120_000;

    private readonly SortedDictionary<long, string> _alerts = [];

    public long? NextAt => _alerts.Count > 0 ? _alerts.Keys.First() : null;

    public void Replace(JsonElement alerts)
    {
        _alerts.Clear();
        foreach (JsonElement item in alerts.EnumerateArray())
        {
            if (_alerts.Count >= MaxAlerts)
                break;
            if (item.ValueKind == JsonValueKind.Object &&
                item.TryGetProperty("at", out JsonElement at) && at.ValueKind == JsonValueKind.Number && at.TryGetDouble(out double ms) && ms is > 0 and < 1e15 &&
                item.TryGetProperty("message", out JsonElement message) && message.ValueKind == JsonValueKind.String &&
                message.GetString() is { Length: > 0 } text)
            {
                _alerts[(long)ms] = text.Length > MaxTextLength ? text[..MaxTextLength] : text;
            }
        }
    }

    /// <summary>Removes everything that is due and returns the newest of it, unless that is long past.</summary>
    public string? TakeDue(long now)
    {
        string? newest = null;
        while (NextAt is long at && at <= now)
        {
            newest = now - at <= MaxLateMs ? _alerts[at] : null;
            _alerts.Remove(at);
        }
        return newest;
    }
}
