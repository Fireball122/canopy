using Canopy.Services;
using Xunit;

namespace Canopy.Tests;

public sealed class HostRulesTests
{
    [Theory]
    [InlineData("https://github.com/Fireball122/canopy/releases/download/v1.1.1/Canopy-v1.1.1-Setup.exe", true)]
    [InlineData("http://github.com/Fireball122/canopy/releases/download/v1.1.1/Setup.exe", false)]
    [InlineData("https://github.com/someone/canopy/releases/download/v1/Setup.exe", false)]
    [InlineData("https://github.com.evil.example/Fireball122/canopy/releases/download/v1/Setup.exe", false)]
    [InlineData("https://github.com/Fireball122/canopy/releases/download/../../../evil/Setup.exe", false)]
    [InlineData("https://github.com/Fireball122/canopy/releases/download/%2e%2e/Setup.exe", false)]
    [InlineData("https://user@github.com/Fireball122/canopy/releases/download/v1/Setup.exe", false)]
    [InlineData(null, false)]
    public void OnlyThisProjectsReleasesCanBeInstalled(string? url, bool expected) =>
        Assert.Equal(expected, MainWindow.TryParseOfficialReleaseUrl(url, out _));

    [Theory]
    [InlineData(@"shell:AppsFolder\Microsoft.WindowsCalculator_8wekyb3d8bbwe!App", true)]
    [InlineData(@"shell:AppsFolder\..\evil.exe", false)]
    [InlineData(@"shell:Startup", false)]
    public void OnlyPackagedAppShellTargetsAreLaunchable(string target, bool expected) =>
        Assert.Equal(expected, SystemMonitorService.IsPackagedAppTarget(target));

    [Fact]
    public void BacktickHotkeyMeansTheKeyLeftOfOne()
    {
        Assert.True(Canopy.Interop.Win32.TryParseHotkey("Win+`", out _, out uint key));
        Assert.Equal(Canopy.Interop.Win32.GraveKey(), key);
    }

    [Fact]
    public void ChecksumIsFoundByExactFileName()
    {
        const string List = "aaa  Canopy-Setup.exe.sig\r\nbbb *Canopy-Setup.exe\n";
        Assert.Equal("bbb", MainWindow.FindChecksum(List, "Canopy-Setup.exe"));
        Assert.Null(MainWindow.FindChecksum(List, "Setup.exe"));
    }

    [Fact]
    public void OnePercentLowIsTheMeanOfTheSlowestFrames()
    {
        double[] frameTimes = [.. Enumerable.Repeat(10.0, 198), 40.0, 60.0];
        Assert.Equal(20.0, FpsService.WorstMeanFps(frameTimes, frameTimes.Length, 0.01), 3);
        Assert.Equal(1000.0 / 60.0, FpsService.WorstMeanFps(frameTimes, frameTimes.Length, 0.001), 3);
    }

    [Theory]
    [InlineData("22:00", "07:00", 23, true)]
    [InlineData("22:00", "07:00", 3, true)]
    [InlineData("22:00", "07:00", 7, false)]
    [InlineData("22:00", "07:00", 12, false)]
    [InlineData("09:00", "17:00", 12, true)]
    [InlineData("09:00", "17:00", 18, false)]
    [InlineData("nonsense", "17:00", 12, false)]
    public void QuietHoursCanCrossMidnight(string start, string end, int hour, bool expected) =>
        Assert.Equal(expected, MainWindow.IsWithinQuietHours(start, end, new TimeOnly(hour, 0)));
}
