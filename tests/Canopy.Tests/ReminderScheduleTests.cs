using System.IO;
using System.Text.Json;
using Canopy.Services;
using Xunit;

namespace Canopy.Tests;

public sealed class ReminderScheduleTests : IDisposable
{
    private static readonly DateTime Nine = new(2026, 3, 10, 9, 0, 0);
    private readonly string _folder = Directory.CreateTempSubdirectory("canopy-tests").FullName;
    private string StatePath => Path.Combine(_folder, "reminder-state.json");

    public void Dispose() => Directory.Delete(_folder, recursive: true);

    private ReminderSchedule Start(DateTime now, params object[] reminders)
    {
        var schedule = new ReminderSchedule(StatePath, now);
        schedule.Replace(JsonSerializer.SerializeToElement(reminders));
        return schedule;
    }

    private static object Reminder(string id = "a", string date = "2026-03-10", string time = "09:00") =>
        new { id, text = "Call", date, time };

    private static string[] Take(ReminderSchedule schedule, DateTime now, bool hold = false) =>
        schedule.TakeDue(now, () => hold).Select(r => r.Id).ToArray();

    [Fact]
    public void ShowsOnceWhenDue()
    {
        ReminderSchedule schedule = Start(Nine.AddMinutes(-1), Reminder());
        Assert.Empty(Take(schedule, Nine.AddSeconds(-1)));
        Assert.Equal(["a"], Take(schedule, Nine));
        Assert.Empty(Take(schedule, Nine.AddSeconds(15)));
    }

    [Fact]
    public void HeldReminderIsShownWhenTheHoldEnds()
    {
        ReminderSchedule schedule = Start(Nine, Reminder());
        Assert.Empty(Take(schedule, Nine, hold: true));
        Assert.Equal(["a"], Take(schedule, Nine.AddHours(9)));
        Assert.Empty(Take(schedule, Nine.AddHours(10)));
    }

    [Fact]
    public void SnoozedReminderComesBackOnceEvenAfterARestart()
    {
        ReminderSchedule schedule = Start(Nine, Reminder());
        HostReminder shown = Assert.Single(schedule.TakeDue(Nine, () => false));
        schedule.Snooze(shown, Nine);
        DateTime back = Nine + ReminderSchedule.SnoozeTime;
        Assert.Empty(Take(schedule, back.AddSeconds(-1)));

        schedule = Start(back.AddSeconds(-1), Reminder());
        Assert.Empty(Take(schedule, back.AddSeconds(-1)));
        Assert.Equal(["a"], Take(schedule, back));
        Assert.Empty(Take(schedule, back.AddMinutes(1)));
    }

    [Fact]
    public void SnoozedReminderIsDroppedWhenItIsDeletedAndHeldWhenItMustWait()
    {
        ReminderSchedule schedule = Start(Nine, Reminder());
        schedule.Snooze(Assert.Single(schedule.TakeDue(Nine, () => false)), Nine);
        DateTime back = Nine + ReminderSchedule.SnoozeTime;
        Assert.Empty(Take(schedule, back, hold: true));
        Assert.Equal(["a"], Take(schedule, back.AddHours(3)));

        schedule.Snooze(new HostReminder("a", "Call", "2026-03-10", "09:00", Nine), back);
        schedule.Replace(JsonSerializer.SerializeToElement(Array.Empty<object>()));
        Assert.Empty(Take(schedule, back.AddDays(1)));
    }

    [Fact]
    public void HeldReminderSurvivesARestart()
    {
        Take(Start(Nine, Reminder()), Nine, hold: true);
        Assert.Equal(["a"], Take(Start(Nine.AddHours(8), Reminder()), Nine.AddHours(8)));
    }

    [Fact]
    public void ShownReminderIsNotRepeatedAfterARestart()
    {
        Take(Start(Nine, Reminder()), Nine);
        Assert.Empty(Take(Start(Nine.AddMinutes(2), Reminder()), Nine.AddMinutes(2)));
    }

    [Fact]
    public void ReminderDueWhileCanopyWasClosedIsShownAtTheNextStart()
    {
        Start(Nine.AddHours(-1), Reminder()).Save();
        ReminderSchedule restarted = new(StatePath, Nine.AddHours(3));
        Assert.Empty(Take(restarted, Nine.AddHours(3)));
        restarted.Replace(JsonSerializer.SerializeToElement(new[] { Reminder() }));
        Assert.Equal(["a"], Take(restarted, Nine.AddHours(3)));
    }

    [Fact]
    public void FirstRunIgnoresOldReminders() =>
        Assert.Empty(Take(Start(Nine.AddHours(1), Reminder()), Nine.AddHours(1)));

    [Fact]
    public void DeletedReminderIsNotShownAfterAHold()
    {
        ReminderSchedule schedule = Start(Nine, Reminder());
        Take(schedule, Nine, hold: true);
        schedule.Replace(JsonSerializer.SerializeToElement(Array.Empty<object>()));
        Assert.Empty(Take(schedule, Nine.AddHours(1)));
    }

    [Fact]
    public void MalformedEntriesAreSkipped()
    {
        ReminderSchedule schedule = Start(Nine, "text", new { id = 4 }, Reminder("bad", time: "25:00"), Reminder("ok"));
        Assert.Equal(["ok"], Take(schedule, Nine));
    }

    [Theory]
    [InlineData("not json")]
    [InlineData("{}")]
    [InlineData("null")]
    public void DamagedStateFileIsIgnored(string content)
    {
        File.WriteAllText(StatePath, content);
        Assert.Equal(["a"], Take(Start(Nine, Reminder()), Nine));
    }
}
