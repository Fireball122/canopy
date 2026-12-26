using Canopy.Interop;
using Xunit;

namespace Canopy.Tests;

public sealed class InteropRulesTests
{
    [Theory]
    [InlineData("Spotify.exe", "Spotify")]
    [InlineData("SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify", "Spotify")]
    [InlineData("308046B0AF4A39CB", "Firefox")]
    [InlineData("TheBrowserCompany.Arc_ttt1ap7aakyb4!Arc", "Arc")]
    [InlineData("ResearchPlayer.exe", "ResearchPlayer")]
    [InlineData("AppleInc.AppleMusicWin_nzyj5cx40ttqa!App", "AppleMusicWin")]
    [InlineData("com.squirrel.TIDAL.TIDAL", "TIDAL")]
    public void MediaAppNamesAreReadable(string id, string expected) =>
        Assert.Equal(expected, SmtcMediaController.FormatAppName(id));

    private static ArtworkImage Cover(byte value) => new([value], "image/png");

    [Fact]
    public void LateCoverReplacesTheOldOne()
    {
        var tracker = new ArtworkTracker();
        tracker.Report("one", Cover(1), timedOut: false);
        Assert.False(tracker.NeedsRead("one"));

        // The player still hands out the previous cover, then nothing, then the right one.
        tracker.Report("two", Cover(1), timedOut: false);
        Assert.True(tracker.NeedsRead("two"));
        tracker.Report("two", null, timedOut: false);
        Assert.Equal(0, tracker.Version);
        Assert.True(tracker.NeedsRead("two"));
        tracker.Report("two", Cover(2), timedOut: false);
        Assert.Equal([(byte)2], tracker.Image!.Bytes);
        Assert.False(tracker.NeedsRead("two"));
    }

    [Fact]
    public void SameAlbumKeepsItsCoverAndStopsAsking()
    {
        var tracker = new ArtworkTracker();
        tracker.Report("one", Cover(1), timedOut: false);
        long version = tracker.Version;
        for (int i = 0; i < ArtworkTracker.MaxAttempts; i++)
            tracker.Report("two", Cover(1), timedOut: false);
        Assert.Equal(version, tracker.Version);
        Assert.False(tracker.NeedsRead("two"));
    }

    [Fact]
    public void SlowPlayerKeepsTheCoverUntilTheAttemptsRunOut()
    {
        var tracker = new ArtworkTracker();
        tracker.Report("one", Cover(1), timedOut: false);
        for (int i = 1; i < ArtworkTracker.MaxAttempts; i++)
            tracker.Report("two", null, timedOut: true);
        Assert.NotNull(tracker.Image);
        tracker.Report("two", null, timedOut: true);
        Assert.Null(tracker.Image);
        Assert.False(tracker.NeedsRead("two"));
    }

    private const string Joined = """
        There are 2 interfaces on the system:

            Name                   : Wi-Fi
            GUID                   : 11111111-2222-3333-4444-555555555555
            State                  : connected
            SSID                   : Home: upstairs
            AP BSSID               : aa:bb:cc:dd:ee:ff
            Band                   : 5 GHz
            Signal                 : 87%
            Profile                : Home: upstairs

            Name                   : Wi-Fi 2
            GUID                   : 66666666-2222-3333-4444-555555555555
            State                  : disconnected
        """;

    private const string JoinedGerman = """
            Name                   : WLAN
            Status                 : Verbunden
            SSID                   : Zuhause
            BSSID                  : aa:bb:cc:dd:ee:ff
            Kanal                  : 6
            Signal                 : 42 %
        """;

    [Fact]
    public void JoinedNetworkIsFoundInAnyLanguage()
    {
        Assert.Equal(new WlanInterfaceInfo(true, "Home: upstairs", "aa:bb:cc:dd:ee:ff", 87, "5 GHz"), NetshWlan.ParseInterfaces(Joined));
        Assert.Equal(new WlanInterfaceInfo(true, "Zuhause", "aa:bb:cc:dd:ee:ff", 42, null), NetshWlan.ParseInterfaces(JoinedGerman));
        Assert.False(NetshWlan.ParseInterfaces(Joined[Joined.IndexOf("Wi-Fi 2", StringComparison.Ordinal)..]).Connected);
    }

    [Fact]
    public void SavedNetworksAreListedInAnyLanguage()
    {
        const string English = "Profiles on interface Wi-Fi:\r\n\r\nGroup policy profiles (read only)\r\n----\r\n    <None>\r\n\r\nUser profiles\r\n----\r\n    All User Profile     : Home\r\n    All User Profile     : Cafe: guest\r\n";
        const string French = "Profils sur l'interface Wi-Fi :\r\n\r\n    Profil Tous les utilisateurs     : Maison\r\n";
        Assert.Equal(["Home", "Cafe: guest"], NetshWlan.ParseProfiles(English));
        Assert.Equal(["Maison"], NetshWlan.ParseProfiles(French));
    }

    [Theory]
    [InlineData("Galaxy Buds2 Pro", true)]
    [InlineData("WH-1000XM5 Headphones", true)]
    [InlineData("Wireless Controller", false)]
    [InlineData("Xbox Wireless Controller", false)]
    [InlineData("MX Wireless Mouse", false)]
    public void GamepadsAreNotHeadphones(string name, bool expected) =>
        Assert.Equal(expected, MainWindow.LooksLikeAudioDevice(name));

    [Theory]
    [InlineData(0u, 40u, 100u, 40)]
    [InlineData(10u, 30u, 50u, 50)]
    [InlineData(0u, 255u, 255u, 100)]
    public void MonitorBrightnessRangeIsScaled(uint min, uint current, uint max, int percent)
    {
        Assert.Equal(percent, MainWindow.DdcToPercent(min, current, max));
        Assert.Equal(current, MainWindow.PercentToDdc(min, percent, max));
    }
}
