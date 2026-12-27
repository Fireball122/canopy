using System.Globalization;
using System.Runtime.InteropServices;
using System.Text;

namespace Canopy.Interop;

/// <summary>What "netsh wlan show interfaces" says about the joined network, or nulls when there is none.</summary>
internal sealed record WlanInterfaceInfo(bool Connected, string? Ssid, string? Bssid, int? Signal, string? Band);

/// <summary>
/// Reads netsh output without relying on its English labels, which Windows translates. Only "SSID" and
/// "BSSID" are the same everywhere; the rest is recognised by the shape of the value.
/// </summary>
internal static class NetshWlan
{
    private static readonly char[] LineBreaks = ['\r', '\n'];

    /// <summary>netsh writes redirected output in the OEM code page, not .NET's default.</summary>
    public static Encoding OutputEncoding { get; } = ReadOemEncoding();

    [DllImport("kernel32.dll")]
    private static extern uint GetOEMCP();

    private static Encoding ReadOemEncoding()
    {
        Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);
        return Encoding.GetEncoding((int)GetOEMCP());
    }

    private static IEnumerable<(string Key, string Value)> Pairs(string output)
    {
        foreach (string line in output.Split(LineBreaks, StringSplitOptions.RemoveEmptyEntries))
        {
            string[] parts = line.Split(':', 2);
            if (parts.Length == 2)
                yield return (parts[0].Trim(), parts[1].Trim());
        }
    }

    /// <summary>Every saved profile is a "label : name" line; headings have nothing after the colon.</summary>
    public static List<string> ParseProfiles(string output) =>
        Pairs(output).Select(pair => pair.Value).Where(name => name.Length > 0).Distinct().ToList();

    /// <summary>
    /// The first adapter that is joined to an access point. Adapters are listed one after another, so
    /// reading stops where the next one starts and an idle second adapter cannot hide the first.
    /// </summary>
    public static WlanInterfaceInfo ParseInterfaces(string output)
    {
        string? ssid = null, bssid = null, band = null;
        int? signal = null;
        foreach ((string key, string value) in Pairs(output))
        {
            if (key.Equals("SSID", StringComparison.OrdinalIgnoreCase))
            {
                if (bssid is not null)
                    break;
                ssid = value;
            }
            // Windows 11 24H2 renamed "BSSID" to "AP BSSID".
            else if (key.EndsWith("BSSID", StringComparison.OrdinalIgnoreCase))
            {
                bssid ??= value;
            }
            else if (bssid is null)
            {
                continue;
            }
            else if (key.Equals("GUID", StringComparison.OrdinalIgnoreCase))
            {
                break;
            }
            else if (value.EndsWith("GHz", StringComparison.OrdinalIgnoreCase))
            {
                band ??= value;
            }
            else if (value.EndsWith('%') &&
                     int.TryParse(value.AsSpan(0, value.Length - 1).Trim(), NumberStyles.None, CultureInfo.InvariantCulture, out int percent))
            {
                signal ??= percent;
            }
        }

        return bssid is null
            ? new WlanInterfaceInfo(false, null, null, null, null)
            : new WlanInterfaceInfo(true, ssid, bssid, signal, band);
    }
}
