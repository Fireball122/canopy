using System.Globalization;
using System.IO;
using System.Text.Json;

namespace Canopy.Services;

/// <summary>
/// A reminder that the native host times itself, mirroring the calendar entries the UI owns.
/// </summary>
public sealed record HostReminder(string Id, string Text, string Date, string Time, DateTime Due)
{
    public string Key => $"{Id}:{Date}:{Time}";
}

/// <summary>
/// Decides which reminders are due. Shown and held reminders are remembered in a small file, so a
/// restart neither repeats an alert nor loses one that was waiting or came due while Canopy was closed.
/// </summary>
public sealed class ReminderSchedule
{
    /// <summary>An alert that came due shortly before Canopy learned about it still fires this long after.</summary>
    private static readonly TimeSpan CatchUpWindow = TimeSpan.FromMinutes(10);
    /// <summary>Older alerts are noise by the time the user is back.</summary>
    private static readonly TimeSpan MaxAge = TimeSpan.FromDays(7);
    public static readonly TimeSpan SnoozeTime = TimeSpan.FromMinutes(10);
    private const int MaxReminders = 500;
    private const int MaxTextLength = 512;
    private static readonly string[] DateTimeFormats = ["yyyy-MM-dd HH:mm", "yyyy-MM-dd H:mm"];

    private sealed record State(DateTime LastCheck, Dictionary<string, DateTime> Held, Dictionary<string, DateTime> Shown, Dictionary<string, DateTime>? Snoozed = null);

    private readonly string _statePath;
    private readonly List<HostReminder> _reminders = [];
    private readonly Dictionary<string, DateTime> _held = new(StringComparer.OrdinalIgnoreCase);
    private readonly Dictionary<string, DateTime> _shown = new(StringComparer.OrdinalIgnoreCase);
    /// <summary>When each snoozed reminder comes back.</summary>
    private readonly Dictionary<string, DateTime> _snoozed = new(StringComparer.OrdinalIgnoreCase);
    private DateTime _lastCheck;
    private bool _synced;

    public ReminderSchedule(string statePath, DateTime now)
    {
        _statePath = statePath;
        _lastCheck = now;
        try
        {
            if (!File.Exists(statePath) || JsonSerializer.Deserialize<State>(File.ReadAllText(statePath)) is not { } state)
                return;

            foreach ((string key, DateTime at) in state.Held ?? [])
                _held[key] = at;
            foreach ((string key, DateTime at) in state.Shown ?? [])
                _shown[key] = at;
            foreach ((string key, DateTime at) in state.Snoozed ?? [])
                _snoozed[key] = at;
            DateTime oldest = now - MaxAge;
            _lastCheck = state.LastCheck > now ? now : state.LastCheck < oldest ? oldest : state.LastCheck;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or JsonException)
        {
            DiagnosticsLog.LogException("reminder state load", ex);
        }
    }

    public int Count => _reminders.Count;

    /// <summary>Shows an already shown reminder once more after <see cref="SnoozeTime"/>.</summary>
    public void Snooze(HostReminder reminder, DateTime now)
    {
        _shown.Remove(reminder.Key);
        _snoozed[reminder.Key] = now + SnoozeTime;
        Save();
    }

    /// <summary>
    /// Replaces the list from the calendar surface. Delivery state is kept by id, so re-pushing the
    /// calendar never repeats a reminder that was already shown.
    /// </summary>
    public void Replace(JsonElement reminders)
    {
        _reminders.Clear();
        _synced = true;
        foreach (JsonElement item in reminders.EnumerateArray())
        {
            if (_reminders.Count >= MaxReminders)
                break;
            if (item.ValueKind != JsonValueKind.Object)
                continue;

            string id = ReadString(item, "id");
            string text = ReadString(item, "text");
            string date = ReadString(item, "date");
            string time = ReadString(item, "time");

            // Invariant culture: the calendar always sends Gregorian yyyy-MM-dd / HH:mm, and a th-TH or
            // ar-SA current culture would otherwise parse and format those with a different calendar.
            if (id.Length == 0 ||
                !DateTime.TryParseExact($"{date} {time}", DateTimeFormats, CultureInfo.InvariantCulture, DateTimeStyles.None, out DateTime due))
                continue;

            _reminders.Add(new HostReminder(id, text.Length > MaxTextLength ? text[..MaxTextLength] : text, date, time, due));
        }
    }

    /// <summary>
    /// Returns the reminders to show now. While <paramref name="shouldHold"/> is true they are kept
    /// instead and returned by the first call after it ends. It is only asked when something is due.
    /// </summary>
    public IReadOnlyList<HostReminder> TakeDue(DateTime now, Func<bool> shouldHold)
    {
        // Until the calendar has arrived, "nothing due" would move _lastCheck past missed reminders.
        if (!_synced)
            return [];

        DateTime lastCheck = _lastCheck;
        _lastCheck = now;
        Prune(_shown, now - MaxAge);
        Prune(_held, now - MaxAge);
        Prune(_snoozed, now - MaxAge);

        List<HostReminder> due = [];
        bool? hold = null;
        bool changed = false;
        foreach (HostReminder reminder in _reminders)
        {
            if (_shown.ContainsKey(reminder.Key))
                continue;

            bool snoozed = _snoozed.TryGetValue(reminder.Key, out DateTime returns);
            if (snoozed && returns > now)
                continue;

            bool newlyDue = snoozed || reminder.Due <= now && (reminder.Due > lastCheck || now - reminder.Due <= CatchUpWindow);
            if (!newlyDue && !_held.ContainsKey(reminder.Key))
                continue;

            hold ??= shouldHold();
            if (hold.Value)
            {
                changed |= _held.TryAdd(reminder.Key, now);
                continue;
            }

            _held.Remove(reminder.Key);
            _snoozed.Remove(reminder.Key);
            // Stamped with the show time, not the due time: a reminder held for days would otherwise
            // be pruned at once.
            _shown[reminder.Key] = now;
            due.Add(reminder);
            changed = true;
        }

        if (changed)
            Save();
        return due;
    }

    /// <summary>Also called on exit, so the next start knows since when it has to catch up.</summary>
    public void Save()
    {
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(_statePath)!);
            string temp = _statePath + ".tmp";
            File.WriteAllText(temp, JsonSerializer.Serialize(new State(_lastCheck, _held, _shown, _snoozed)));
            File.Move(temp, _statePath, overwrite: true);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            DiagnosticsLog.LogException("reminder state save", ex);
        }
    }

    private static string ReadString(JsonElement item, string name) =>
        item.TryGetProperty(name, out JsonElement value) && value.ValueKind == JsonValueKind.String ? value.GetString()! : string.Empty;

    private static void Prune(Dictionary<string, DateTime> map, DateTime cutoff)
    {
        foreach ((string key, DateTime at) in map)
        {
            // Removing during enumeration is supported by Dictionary since .NET Core 3.0.
            if (at < cutoff)
                map.Remove(key);
        }
    }
}
