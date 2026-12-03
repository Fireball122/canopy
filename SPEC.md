# Architecture Specification: Canopy

## 1. System Overview
Canopy is a high-performance Windows 11 desktop overlay application built with a dual-layer architecture:
1. **Native Host**: C# .NET 8 WPF application providing hardware integration, low-level Win32/COM interop, high-precision window management, WASAPI audio monitoring, and system metrics telemetry.
2. **Frontend View Layer**: React 18 + TypeScript + Vite + Tailwind CSS running inside Microsoft Edge WebView2, communicating with the host via asynchronous JSON IPC.

```
+-----------------------------------------------------------------------+
|                             Canopy Host                               |
|                     (C# .NET 8 WPF x64 Windows 11)                    |
|                                                                       |
|  +--------------------+  +---------------------+  +----------------+  |
|  | MainWindow.xaml.cs |  | SystemMonitorService|  | Interop & COM  |  |
|  | - VSync sliding    |  | - CPU/GPU/RAM       |  | - WASAPI Loop  |  |
|  | - Offscreen parked |  | - Network / Disk    |  | - SMTC Media   |  |
|  | - Sleep / Suspend  |  | - DiagnosticsLog    |  | - Wallpaper COM|  |
|  +---------+----------+  +----------+----------+  +--------+-------+  |
|            |                        |                      |          |
|            +------------------------+----------------------+          |
|                                     |                                 |
|                            WebView2 IPC Bridge                        |
|                     (PostWebMessageAsJson / RPC)                      |
+-------------------------------------+---------------------------------+
                                      |
+-------------------------------------v---------------------------------+
|                       Canopy Frontend View Layer                      |
|                  (React 18 + TypeScript + Vite HUD)                   |
|                                                                       |
|  +-----------------------------------------------------------------+  |
|  | hostBridge.ts (Single Source of Truth / RPC / Fallback Mocks)   |  |
|  +-----------------------------------------------------------------+  |
|  | SettingsContext.tsx (%LOCALAPPDATA%\Canopy\settings.json)       |  |
|  +-----------------------------------------------------------------+  |
|  | Views: Dashboard, Media, Performance, Apps, Wallpapers, etc.    |  |
|  | Shared Components: RadialGauge, VerticalSliders, ErrorBoundary |  |
+-----------------------------------------------------------------------+
```

---

## 2. File and Directory Contracts

### Native Host (.NET 8 WPF)
- `MainWindow.xaml.cs`:
  - Top-level window management, DPI awareness (`WM_DPICHANGED`), and multi-monitor geometry.
  - VSync sliding animation loop using `CompositionTarget.Rendering` or high-resolution dispatch timer.
  - IPC message router (`CoreWebView2.WebMessageReceived`) dispatching to subsystem handlers.
  - Lifecycle state machine: expanded, collapsed, and deep sleep transitions.
- `Interop/`:
  - `Win32.cs` & native wrappers: Window styles (`WS_EX_TOOLWINDOW`, `WS_EX_TOPMOST`), blur/mica composition, monitor enumeration (`GetMonitorInfo`).
  - Audio Loopback: WASAPI capture (`IAudioSessionManager2`, `ISimpleAudioVolume`, `NAudio`) per-app peak and volume control.
  - Media: System Media Transport Controls (SMTC) integration (`GlobalSystemMediaTransportControlsSessionManager`).
  - Wallpaper: Shell COM interface (`IDesktopWallpaper`) for setting background paths and multi-monitor layouts.
- `Services/`:
  - `SystemMonitorService.cs`: Hardware metric polling (CPU utilization, RAM usage, GPU load via performance counters or NVAPI/DXGI, network I/O, disk throughput).
  - `WallpaperService.cs`: Wallpaper thumbnail generation, cache management, and theme accent extraction.
  - `DiagnosticsLog.cs`: In-memory thread-safe circular ring buffer capturing diagnostic events, warnings, and errors for debug inspection.

### Frontend View Layer (React 18 + TypeScript)
- `src/services/hostBridge.ts`:
  - Single source of truth for all IPC bridge calls: one typed async function per host command (e.g. `getSystemStats()`, `setMasterVolume(level)`), all funnelled through an internal `invokeBridge(cmd, args, fallback)`. Host-pushed events arrive as `CustomEvent`s on `window` (`canopy:set-open`, `volume-changed`, ...) and are consumed with `addEventListener`.
  - A failed or unknown host command rejects and raises a `canopy:bridge-error` window event, which the app surfaces as a toast.
  - Provides demo data fallbacks only when running outside WebView2 (no `window.__CANOPY_BRIDGE__` and no `window.chrome?.webview`) so views can be previewed in a plain browser. Inside WebView2 a missing bridge rejects; mocks never answer for the real machine.
  - `CANOPY_VERSION` comes from `package.json` through the Vite `__APP_VERSION__` define.
- `src/context/SettingsContext.tsx`:
  - Centralized settings schema and state store.
  - Backed by native host persistence at `%LOCALAPPDATA%\Canopy\settings.json`.
- `src/views/`:
  - Classic views: `DashboardView`, `MediaView`, `PerformanceView`, `AppsView`, `WallpaperView`, `SettingsView`, `PowerView`, `NetworkView`, `WeatherView`, `TerminalView`. They load as one lazy chunk (`src/classicViews.ts`). The Aurora, Bento, Island and Tiling styles live in `src/views/styles/` and load lazily as well.
  - Views must consume data strictly via context providers or `hostBridge.ts`.
- `src/components/`:
  - Reusable presentation components: `CanopyMascot`, `RadialGauge`, `VerticalSliders`, `ErrorBoundary`.
  - Presentation components must be pure or driven by explicit props.

---

## 3. Strict State Invariants

1. **Zero Visible Pixels When Collapsed**:
   - When collapsed/closed, no portion of the Canopy window may remain visible on screen ($Y \le \text{rcMonitor.Top} + 2\text{px}$, parked off-screen at $Y = -530\text{px}$).
   - Window borders, margins, or transparent hit-test areas must not intercept mouse clicks intended for underlying applications.
2. **Deep Sleep When Parked**:
   - Suspend WebView2 render/compositor activity via `TrySuspendAsync` when parked off-screen.
   - Pause WASAPI audio loopback sampling and peak calculation.
   - Throttle or pause `SystemMonitorService` polling timers while Canopy is collapsed.
3. **Zero Unhandled Exceptions**:
   - Native host: Background threads, async tasks, and event callbacks must catch exceptions, log to `DiagnosticsLog`, and prevent application crashes. Fatal errors must present clean diagnostics.
   - Frontend: the app root and the active style shell are wrapped by `ShellBoundary` (`src/shellBoundary.tsx`; reload, or switch to the classic style), and each classic view by `ErrorBoundary`, so a crash shows a fallback card instead of a white screen.

---

## 4. Banned Anti-Patterns

1. **Silent Error Swallowing** (convention, not tool-enforced):
   - An ignored error needs a short comment saying why it is safe, or a `console.warn` / UI message. Native host: log to `DiagnosticsLog`. Empty `catch {}` without a reason is not acceptable.
2. **BANNED: `any` in TypeScript** (enforced: Biome `noExplicitAny` is an error):
   - Use `unknown` with narrowing type guards, discriminated unions, or strict interface declarations.
3. **Inline Styles** (convention):
   - Layout geometry, flex, grid, spacing, and positioning should use Tailwind CSS utility classes. Inline styles are used for theme-variable bindings (`var(--theme-*)`), extracted wallpaper accents, and calculated values such as gauge transforms.
4. **Bloated Components** (convention, not tool-enforced):
   - Prefer small components and custom hooks. Several files (`App.tsx`, the large views) still exceed this; split them when you touch them rather than adding to them.
5. **BANNED: Unbounded Intervals & Uncleaned Listeners**:
   - Every `setInterval`, `setTimeout`, `window.addEventListener`, and IPC event subscription must return an explicit cleanup function in React `useEffect`.
   - Every WPF event subscription or COM/WASAPI resource must implement proper lifecycle disposal (`IDisposable` or window closing hooks).
6. **BANNED: Blocking UI Thread**:
   - Synchronous blocking Win32 or COM calls, disk I/O, or heavy CPU calculations on the WPF UI thread are strictly prohibited. Use `Task.Run` or asynchronous APIs.
