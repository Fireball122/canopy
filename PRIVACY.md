# Canopy Privacy Notice

Last updated: December 2, 2026

Canopy runs as a local Windows application. It has no Canopy account, no analytics service, and no automatic crash reporting. It does contact a small set of third-party services directly from your PC (listed below); there is no Canopy server in between.

## Data stored on this PC

- **Settings** are written to `%LOCALAPPDATA%\Canopy\settings.json` and cached in the embedded browser's local storage. They include wallpaper paths, pinned applications, and every interface preference.
- **Approximate location (weather):** in automatic weather mode, the last location returned by the IP-geolocation lookup (latitude, longitude, and a city label) is kept in local storage under `canopy_last_known_geo` so the weather still loads when you are offline. It is replaced by the next successful lookup. It is not used in manual-location mode.
- **Uploaded mascot images** are copied to `%LOCALAPPDATA%\Canopy\mascot`.
- The `Show panel on launch` and Island pill preferences are also stored under the current user's `HKCU\Software\CanopyShell\Canopy` registry key so the native host can read them before the interface loads.
- **Diagnostic logs** are created locally only when diagnostic logging is enabled.
- **Clipboard (Bento style):** the Bento clipboard widget keeps a short history in memory only, never on disk. It holds text you select and copy inside the panel, plus clipboard text you explicitly paste in with the paste button. Canopy does not read the clipboard in the background, and values that look like passwords or API keys are skipped. The history is cleared when Canopy closes.

## Network requests

These features make direct requests from the app. Each can be avoided by not using the feature.

| Service | When | What is sent |
| :--- | :--- | :--- |
| ipapi.co (fallback: ipwho.is) | Weather in automatic mode, at startup and every 30 minutes | Your IP address (inherent to the request). Returns an approximate location. |
| Open-Meteo forecast and geocoding | Weather | The coordinates from above, or the city name you typed in manual mode. |
| Apple iTunes Search API (`itunes.apple.com`) | Only when the current media session provides no artwork | Current track title and artist. |
| LRCLIB (`lrclib.net`) | When synced lyrics are shown | Current track title and artist. |
| GitHub API (`api.github.com`) | When Settings opens and when you press "Check for updates" | A request for the latest release of the Canopy repository. |
| GitHub Releases | Only when you choose to install an update | Downloads the installer and its published checksum file; the installer is verified before it runs. |

Media metadata (title and artist) therefore leaves your PC whenever album-art or lyrics lookups run. Weather shows an unavailable state when a refresh fails; it does not substitute sample data as live data.

These providers process requests under their own terms and privacy notices. Canopy does not proxy those requests and keeps their responses only in memory, apart from the last-known location described above.

## Updates and installation

The one-line installer contacts GitHub Releases to find and download a release package, downloads that release's published checksum file, and verifies the package before installation. If the Microsoft Edge WebView2 Runtime is missing, it downloads Microsoft's runtime bootstrapper and verifies its Windows signature before running it. The in-app updater uses the GitHub API and GitHub Releases as described above.

## Contact

For a privacy question or deletion request related to a future Canopy service, use the contact method published with the official project release.
