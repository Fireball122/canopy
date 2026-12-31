# Canopy

A control panel that hides at the top of your Windows screen. I got the idea from Linux setups like Hyprland and Caelestia. Push the mouse to the top edge or press `Win` + `` ` `` and it slides down with media controls, lyrics, a visualizer, system stats, app shortcuts and wallpapers. Move away and it's gone.

![Canopy switching between its Dashboard, Media and Wallpaper views](docs/media/demo.gif)

<sub>Dashboard, Media and Wallpaper. <a href="docs/media/demo.mp4">Full-quality MP4</a></sub>

## Install

**Windows setup (easiest).** Download `Canopy-v<version>-Setup.exe` from [Releases](https://github.com/Fireball122/canopy/releases/latest). It checks for WebView2, offers desktop and startup shortcuts, and installs without administrator privileges.

**Portable.** Download `Canopy-v<version>-win-x64-portable.zip`, unzip it anywhere, then run `Start Canopy.bat` or `Canopy.exe`. No registry changes.

**MSI.** Use `Canopy-v<version>-x64.msi` for managed deployments and silent upgrades.

**PowerShell.** Installs to `%LOCALAPPDATA%\Programs\Canopy` with no admin rights:

```powershell
irm https://raw.githubusercontent.com/Fireball122/canopy/main/install.ps1 | iex
```

To uninstall:

```powershell
$env:CANOPY_UNINSTALL=1; irm https://raw.githubusercontent.com/Fireball122/canopy/main/install.ps1 | iex
```

## Features

**Media and sound**

- Media card with album art, playback controls and line-by-line synced lyrics from LRCLIB.
- 40-band WASAPI loopback audio visualizer with radial, bar and wave modes.
- Per-app volume mixer for individual audio streams.
- Capi, an animated companion that reacts to music and supports custom GIFs and URLs.

**Wallpapers and appearance**

- Wallpaper browser with iris-wipe transitions.
- The panel picks colors from your wallpaper and tints itself to match.
- Fixed 850 × 430 layout, scalable from 75% to 135%.

**Panel**

- Dashboard with clock, weather, calendar, hardware telemetry and a six-slot quick-launch dock.
- Quick search: start typing on the Dashboard to find apps and commands.
- Settings, power and connection tabs.

**Staying out of the way**

- When it's closed it takes up no pixels, so browser tabs, title bars and games stay clickable.
- Hovering does nothing while a game or video player is full screen.
- While hidden, WebView2 and audio capture are suspended and CPU use sits at about 0%.

## Shortcuts

| Action | How to trigger |
| --- | --- |
| Open / close the panel | `Win` + `` ` `` (configurable in Settings) |
| Hover summon | Move the mouse to the top center edge of the screen and pause for about 120 ms |
| Auto-collapse | Move the mouse away from the panel or click on the desktop |
| Quick search | Start typing any letter on the Dashboard |
| Disable hover | Right-click the tray icon and clear **Top-Edge Hover: Active** |
| Open Settings | Click the gear in the top right, or choose Settings from the tray |

## Build from source

**Requirements:** Windows 10 (build 19041 or later) or Windows 11, [.NET 8.0 SDK](https://dotnet.microsoft.com/download/dotnet/8.0), [Node.js 20+](https://nodejs.org/) and npm.

```bash
git clone https://github.com/Fireball122/canopy.git
cd canopy
npm ci
npm run build
dotnet build -c Release
dotnet run -c Release --no-build
```

`dotnet build` rebuilds the frontend bundle automatically when `src/` or `public/` has changed.

Run the project gate before committing (version consistency, `tsc`, Biome, tests, Vite build and a warnings-as-errors .NET build):

```powershell
powershell -ExecutionPolicy Bypass -File .\verify.ps1
```

To package installers locally (each script reads the `<Version>` in `Canopy.csproj` and writes to `dist-installer\`):

```powershell
.\installer\build-setup-exe.ps1   # Canopy-v<version>-Setup.exe (Inno Setup 6)
.\installer\build-msi.ps1         # Canopy-v<version>-x64.msi (WiX v4)
.\build-portable.ps1              # Canopy-v<version>-win-x64-portable.zip
```

Release steps are in [`RELEASE_GUIDE.md`](RELEASE_GUIDE.md).

## Architecture

There are two halves:

- **Native host (.NET 8, WPF, C#).** Win32 window management, top-edge hover detection, CoreAudio/WASAPI capture, Windows SMTC media transport, hardware telemetry and DWM composition.
- **Interface (React 18, Vite, Tailwind CSS).** Rendered in WebView2 with strict TypeScript types. A production Content-Security-Policy restricts scripts and `fetch` calls to the hosts listed in [`PRIVACY.md`](PRIVACY.md).

More detail is in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Privacy

Canopy has no account, analytics or telemetry. Some features contact third parties directly when used:

| Feature | Service |
| --- | --- |
| Weather | ipapi.co / ipwho.is for approximate location, Open-Meteo for the forecast |
| Album art | Apple iTunes Search |
| Synced lyrics | LRCLIB |
| Update check | GitHub |

Track title and artist are sent to the album-art and lyrics services. The last approximate location is cached in local storage for offline weather. See [`PRIVACY.md`](PRIVACY.md).

## Contributing

Bug reports, feature requests and pull requests are welcome. Open an issue on GitHub.

## License

Canopy is provided for **personal, non-commercial use**:

- **Personal use** — you may download, run, inspect and modify the source for your own personal, private and non-commercial purposes.
- **No commercial use** — commercial distribution, monetization, selling or business use of Canopy or derivative works is not permitted.
- **No public mirrors** — re-hosting binaries, publishing to app stores or third-party mirrors requires the author's prior written consent.
- **Proprietary assets** — logos, character mascots and UI artwork are © 2026 3Dinfinity8. All rights reserved.

The full terms are in [`LICENSE`](LICENSE).
