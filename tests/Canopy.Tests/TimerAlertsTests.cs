using System.Text.Json;
using Canopy.Services;
using Xunit;

namespace Canopy.Tests;

public sealed class TimerAlertsTests
{
    private const long Start = 1_800_000_000_000;

    private static TimerAlerts Create()
    {
        var alerts = new TimerAlerts();
        alerts.Replace(JsonSerializer.SerializeToElement(new object[]
        {
            new { at = Start + 300_000.5, message = "Back to focus" },
            new { at = Start, message = "Focus done" },
            new { at = "soon", message = "wrong type" },
            new { at = Start + 1 },
        }));
        return alerts;
    }

    [Fact]
    public void EachAlertIsShownOnceWhenDue()
    {
        TimerAlerts alerts = Create();
        Assert.Equal(Start, alerts.NextAt);
        Assert.Null(alerts.TakeDue(Start - 1));
        Assert.Equal("Focus done", alerts.TakeDue(Start));
        Assert.Null(alerts.TakeDue(Start + 1000));
        Assert.Equal("Back to focus", alerts.TakeDue(Start + 300_000));
        Assert.Null(alerts.NextAt);
    }

    [Fact]
    public void AfterSleepOnlyARecentAlertIsShown()
    {
        Assert.Equal("Back to focus", Create().TakeDue(Start + 310_000));
        Assert.Null(Create().TakeDue(Start + 300_000 + TimerAlerts.MaxLateMs + 1));
    }

    [Fact]
    public void StoppingTheTimerClearsTheAlerts()
    {
        TimerAlerts alerts = Create();
        alerts.Replace(JsonSerializer.SerializeToElement(Array.Empty<object>()));
        Assert.Null(alerts.NextAt);
    }
}
