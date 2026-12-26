using Microsoft.Win32;

namespace Canopy.Services;

/// <summary>
/// Stores the small set of host settings needed before WebView2 and its local storage are available.
/// </summary>
public static class HostPreferences
{
    private const string RegistryPath = @"Software\CanopyShell\Canopy";
    private const string ShowPanelOnLaunchValue = "ShowPanelOnLaunch";
    private const string IslandPillValue = "IslandPill";

    public static bool LoadShowPanelOnLaunch()
    {
        try
        {
            using RegistryKey? key = Registry.CurrentUser.OpenSubKey(RegistryPath, writable: false);
            object? value = key?.GetValue(ShowPanelOnLaunchValue);
            return value switch
            {
                int number => number != 0,
                string text when bool.TryParse(text, out bool enabled) => enabled,
                _ => true,
            };
        }
        catch (Exception ex)
        {
            DiagnosticsLog.Log($"[HostPreferences] could not read show-on-launch preference: {ex.Message}");
            return true;
        }
    }

    public static void SaveShowPanelOnLaunch(bool enabled)
    {
        try
        {
            using RegistryKey? key = Registry.CurrentUser.CreateSubKey(RegistryPath, writable: true);
            key?.SetValue(ShowPanelOnLaunchValue, enabled ? 1 : 0, RegistryValueKind.DWord);
        }
        catch (Exception ex)
        {
            // A non-writable profile should not prevent the settings UI from responding.
            DiagnosticsLog.Log($"[HostPreferences] could not save show-on-launch preference: {ex.Message}");
        }
    }

    /// <summary>
    /// Whether the Island UI style keeps a pill on screen while the panel is closed. Needed before the
    /// WebView has loaded so the pill is there from launch instead of appearing after the first open.
    /// </summary>
    public static bool LoadIslandPill()
    {
        try
        {
            using RegistryKey? key = Registry.CurrentUser.OpenSubKey(RegistryPath, writable: false);
            return key?.GetValue(IslandPillValue) is int number && number != 0;
        }
        catch (Exception ex)
        {
            DiagnosticsLog.Log($"[HostPreferences] could not read island pill preference: {ex.Message}");
            return false;
        }
    }

    public static void SaveIslandPill(bool enabled)
    {
        try
        {
            using RegistryKey? key = Registry.CurrentUser.CreateSubKey(RegistryPath, writable: true);
            key?.SetValue(IslandPillValue, enabled ? 1 : 0, RegistryValueKind.DWord);
        }
        catch (Exception ex)
        {
            DiagnosticsLog.Log($"[HostPreferences] could not save island pill preference: {ex.Message}");
        }
    }
}
