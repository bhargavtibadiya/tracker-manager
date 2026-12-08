# Changelog

All notable changes to **AutoX** are documented here.

Format follows [Keep a Changelog](https://keepachangelog.com/en/1.0.0/).  
Versioning follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [1.1.3] — 2026-12-08

**Author:** Bhargav Tibadiya

### Added

- **Reusable Dropdown component** — generic icon-trigger menu in the UI kit
  (items with icons, hints and danger styling, separators, outside-click and
  Escape to close), available for future features.

### Changed

- **Header controls redesigned** — the text status pill is replaced by a
  play/stop icon button that shows the active tab's feature state and starts
  or stops it on click (play when stopped, stop when running, for both
  Automation and Constant Watch). Requirements, Activity log and Appearance
  moved into the new header dropdown menu.

---

## [1.1.2] — 2026-12-08

**Author:** Bhargav Tibadiya

### Fixed

- **Constant Watch tray icon on macOS** — the menu bar now shows the
  monochrome Orbit template mark (two hollow rings when stopped, ring +
  solid disc while watching), exactly like the Automation Petals. The watch
  tray PNGs were missing from the packaged app's resource list, so the icon
  fell back to a plain coloured square. No colour is used on macOS; the
  coloured variants remain Windows/Linux only.

---

## [1.1.1] — 2026-12-08

**Author:** Bhargav Tibadiya

### Added

- **Constant Watch tray icon ("Orbit")** — the menu-bar icon now shows which
  feature it represents: the Petals ring for Automation, the Orbit mark for
  Constant Watch (two hollow rings when off, ring + solid disc while
  watching). The tray follows the tab you're looking at.
- **Tray left-click toggle** — left-clicking the menu-bar icon starts the
  feature when it's off and stops it when it's running, for both Automation
  and Constant Watch. Right-click still opens the menu. Starting Constant
  Watch from the tray always uses the standard defaults (5 min threshold,
  Medium intensity, Steady rhythm, Human pauses off).

### Changed

- **Start/Stop button for Constant Watch** — the enable checkbox is replaced
  by Start and Stop buttons styled like the Automation controls.
- **Decide-once burst scheduling** — the first burst's time is decided once
  when a window starts, and each following burst's time is decided once at
  the moment the previous burst fires. The countdown only displays the fixed
  target; it is never recalculated between bursts.

---

## [1.1.0] — 2026-12-08

**Author:** Bhargav Tibadiya

### Added

- **Human timing for Constant Watch** — bursts are no longer metronome-regular,
  so idle-watching systems can't pattern-match them.
  - **Random burst placement:** each idle window (your threshold) is split into
    equal slices by burst count and every burst fires at a random moment inside
    its own slice — never even spacing, never crossing the threshold.
  - **Random burst length:** 8–22 seconds per burst (was a fixed ~15 s), with
    randomized micro-timing and scroll amounts inside each burst.
  - **Rhythm control:** Steady (1–3 bursts/window, default 1), Active (2–4,
    default 2), Aggressive (3–5, default 3) with a static +/− stepper per level.
    Levels gate on the idle threshold: Steady only at 1–3 min, +Active at 4–6,
    +Aggressive at 7–10. Unavailable levels show greyed out with the unlock rule.
  - **Auto-stepdown:** lowering the threshold below your rhythm's minimum drops
    you to the highest allowed level and says so in the status card.
  - **Fit check:** burst counts are capped so each slice fits the longest 22 s
    burst plus breathing room (1 min → 1 burst, 2 min → 2, 3 min → 3).
  - **Human pauses toggle** (default off): about 1 in 10 windows stays quiet,
    like you stepped away; the silence is capped at ~1.33× your threshold.
  - Status card now shows the rhythm summary and a next-burst countdown
    (or "Quiet stretch" during a human pause).
  - All new settings persist in `ui-settings.json`.
  — `electron/core/constant-watch.ts`, `src/App.tsx`,
  `src/hooks/useConstantWatch.ts`, `src/components/ui/RadioGroup.tsx`,
  `src/types/electron-api.d.ts`

### Build

- Version bumped to `1.1.0` in `package.json` and `src/constants/app.constants.ts`.

---

## [1.0.19] — 2026-12-08

**Author:** Bhargav Tibadiya

### Added

- **Constant Watch** — a new top-level app section (next to Automation) that
  keeps the machine from going idle.
  - Watches the OS idle timer via Electron `powerMonitor.getSystemIdleTime()`
    (polled every 2 s in the main process — no always-on Python listener).
  - When idle time passes the chosen threshold, it fires one ~15 s **burst** of
    simulated activity, then waits for the next idle stretch — never continuous.
    Real input resets the idle timer, so no new burst fires once you are back.
  - Idle-threshold dropdown, 1–10 minutes.
  - Activity-intensity dropdown: **Light** (invisible 2–3 px mouse jiggle),
    **Medium** (jiggle + small scroll), **High** (jiggle + scroll + harmless key
    taps: arrow keys, F15/F16). Never real clicks, never lone modifier keys.
  - Live status card: Watching / Bursting / Off, idle counter, last-burst time.
  - Settings persist in `ui-settings.json` and are restored on launch.
  - Every burst is written to the activity log.
  - The tray icon shows the running Petals mark (and a menu status line) while
    the watch is active, alongside the automation state.
  - Bursts run in a new short-lived `scripts/constant_watch.py` process that
    enters via the lib package, so the macOS Dock-icon suppression keeps
    working and the child exits on its own after each burst.
  — `electron/core/constant-watch.ts`, `scripts/constant_watch.py`,
  `electron/core/ipc.ts`, `electron/core/tray.ts`, `electron/preload.ts`,
  `src/hooks/useConstantWatch.ts`, `src/App.tsx`, `src/types/electron-api.d.ts`

### Changed

- **Activity Log is now a header button** instead of a tab — it opens a
  full overlay (export + close), freeing the tab bar for the two app
  sections: Automation and Constant Watch. — `src/App.tsx`

### Build

- Version bumped to `1.0.19` in `package.json` and `src/constants/app.constants.ts`.

---

## [1.0.18] — 2026-12-07

**Author:** Bhargav Tibadiya

### Changed

- **macOS dock icon background** — maroon (`#7b2d3b`) replaced with near-black
  (`#111111`) to match neighbouring dock icons. Same white swirl glyph, same
  Apple-grid padding (824 px body on a 1024 px canvas) and corner radius.
  Windows `icon.ico` and the Windows/Linux tray icons are unchanged.
  — `resources/icon.png`, `scripts/generate-app-icon.mjs`

### Build

- **Versioned build folders** — builds now go to `release/<version>/b<N>/`
  (e.g. `release/1.0.18/b1`, `b2`, `b3`; numbering restarts per version) so repeat
  builds never overwrite each other. New `scripts/build-release.mjs` picks the next
  free `b<N>`; `pack`, `dist`, `dist:win` and `dist:mac` use it.
  — `scripts/build-release.mjs`, `package.json`, `README.md`
- Version bumped to `1.0.18` in `package.json` and `src/constants/app.constants.ts`.

---

## [1.0.17] — 2026-12-07

**Author:** Bhargav Tibadiya

### Added

- **Hide / show the menu-bar icon (macOS)**
  - Tray right-click menu has a new **Hide Menu Bar Icon** item.
  - New dock right-click menu: **Show Menu Bar Icon** (checkbox), **Open Application**, **Quit** —
    the dock menu is always available, so a hidden tray icon can always be restored.
  - Choice is persisted in `ui-settings.json` (app `userData`) and survives restarts.
  - Clicking the dock icon now re-shows the main window after it was closed to tray.
  - — `electron/core/tray.ts`, `electron/main.ts`
- **macOS menu-bar template icons ("Petals")**
  - New monochrome template images (18 pt @1x / @2x, black + alpha, no background):
    a ring of 8 dots — **hollow when stopped, solid when running**.
  - macOS tints them automatically for light/dark menu bars; the existing
    running/stopped swap is reused. Windows/Linux keep the coloured tray icons.
  - — `resources/tray-stoppedTemplate*.png`, `resources/tray-runningTemplate*.png`,
    `scripts/generate-app-icon.mjs`, `electron/core/tray.ts`

### Changed

- **macOS dock icon size** — app icon is now 1024×1024 with Apple-grid padding
  (824 px body, 185 px corner radius) so it matches neighbouring dock icons.
  Windows `icon.ico` is unchanged. — `resources/icon.png`, `scripts/generate-app-icon.mjs`
- Python child process is spawned with `PYTHONUNBUFFERED=1` so script output
  reaches the activity log immediately. — `electron/core/automation.ts`
- `package.json` `extraResources` now includes the tray template images.

### Fixed

- **Bouncing Python icon / delayed start on macOS** — the Python scripts were
  registered as a GUI app in the Dock (embedded `Python.app` + AppKit/Quartz via
  pyautogui/pynput) and bounced until timeout. The previous suppression code
  looked up `NSApplication` before AppKit was loaded, so it did nothing.
  New `scripts/lib/macos_background.py` loads AppKit and sets the
  *Prohibited* activation policy, applied from `scripts/lib/__init__.py`
  before any pyautogui/pynput import. No-op on Windows/Linux.
  — `scripts/lib/macos_background.py`, `scripts/lib/__init__.py`, `scripts/lib/actions.py`

### Build

- Version bumped to `1.0.17` in `package.json` and `src/constants/app.constants.ts`.

---

## [1.0.16] — 2026-07-20

**Author:** Bhargav Tibadiya

### Added

- **Double-Escape stop**
  - Press **Escape twice within 1.5 s** (Windows/macOS) to stop automation
    without opening the app — same post-stop flow as the Stop button.
  - New `scripts/lib/escape_stop.py` global listener via `pynput`.
  - Activity log records `STOPPED (double-escape)` when triggered.
  - — `scripts/lib/signals.py`, `electron/core/automation.ts`, `electron/core/ipc.ts`,
    `src/App.tsx`

### Changed

- Added `pynput>=1.7.6` to `scripts/requirements.txt` (installed via prerequisites).

### Build

- Version bumped to `1.0.16` in `package.json` and `src/constants/app.constants.ts`.

---

## [1.0.15] — 2026-07-03

**Author:** Bhargav Tibadiya

### Changed

- **Automation randomization overhaul**
  - New `scripts/lib/session.py` — dwell-timer state machine, weighted action
    picker with a 3-action no-repeat window, 5% micro-pauses, and per-dwell
    weight jitter (±15%).
  - Added harmless modifier-only keystrokes: **Shift tap** and **Ctrl tap**.
  - Ctrl+Tab now advances **1–7 tabs** (weighted toward 2–4); removed fixed
    60 s burst cycles.
  - Variable dwell sessions: Basic **3–9 min**; Advanced primary **6–7.5 min**
    (biased) / secondary **2.5–4 min** (biased).
  - Application switching in Advanced is **timer-driven** at dwell end — not
    random pool picks.
  - Replaced duplicate `BASIC_POOL` / `ADVANCED_POOL` entries with
    `IN_APP_WEIGHTED` base weights in `scripts/lib/actions.py`.
  - — `scripts/basic_mode.py`, `scripts/advanced_mode.py`, `scripts/lib/`

### Build

- Version bumped to `1.0.15` in `package.json` and `src/constants/app.constants.ts`.

---

## [1.0.14] — 2026-06-27

**Author:** Bhargav Tibadiya

### Changed

- **Rebrand from InternalX to AutoX**
  - Updated product name, `appId`, copyright, installer shortcuts, and DMG title
    in `package.json` and Electron build config.
  - Renamed `APP_NAME`, tray labels, activity-log export filename, Windows
    `AppUserModelID`, and accessibility prompts across the Electron shell.
  - Renamed theme `localStorage` key to `AutoX-theme` — `src/hooks/useTheme.ts`.
  - Updated Python automation scripts, README, docs, and historical changelog
    references to use the **AutoX** brand consistently.

- **Footer typography enlarged**
  - Increased app name, version, and status indicator sizes in the footer for
    better readability.
  - — `src/App.tsx`

### Build

- Version bumped to `1.0.14` in `package.json` and `src/constants/app.constants.ts`.

---

## [1.0.14] — 2026-06-27

**Author:** Bhargav Tibadiya

### Changed

- **Rebrand from InternalX to AutoX**
  - Updated product name, `appId`, copyright, installer shortcuts, and DMG title
    in `package.json` and Electron build config.
  - Renamed `APP_NAME`, tray labels, activity-log export filename, Windows
    `AppUserModelID`, and accessibility prompts across the Electron shell.
  - Renamed theme `localStorage` key to `AutoX-theme` — `src/hooks/useTheme.ts`.
  - Updated Python automation scripts, README, docs, and historical changelog
    references to use the **AutoX** brand consistently.

- **Footer typography enlarged**
  - Increased app name, version, and status indicator sizes in the footer for
    better readability.
  - — `src/App.tsx`

### Build

- Version bumped to `1.0.14` in `package.json` and `src/constants/app.constants.ts`.

---

## [1.0.13] — 2026-06-26

**Author:** Bhargav Tibadiya

### Changed

- **Application menu bar removed**
  - Removed the default File / Edit / View / Window menu on all platforms.
  - `Menu.setApplicationMenu(null)` clears the macOS menu bar; the window menu is
    hidden on Windows and Linux via `autoHideMenuBar` and `setMenu(null)`.
  - — `electron/main.ts`

- **Background-running notification on macOS**
  - Closing the window to tray now shows the same style of notification on
    **macOS** as on Windows, with platform-appropriate tray exit instructions.
  - — `electron/main.ts`

### Build

- Version bumped to `1.0.13` in `package.json` and `src/constants/app.constants.ts`.

---

## [1.0.12] — 2026-06-26

**Author:** Bhargav Tibadiya

### Changed

- **Window maximize disabled**
  - The maximize button is hidden and the window cannot be maximized, keeping the
    compact automation UI at its intended size.
  - — `electron/main.ts`

- **Close button hides to tray; Windows background notification**
  - Clicking the window **X** continues to hide the app to the system tray instead
    of quitting — automation and timers keep running in the background.
  - On **Windows only**, a notification is shown:
    *"Application is running in the background. To exit completely, right-click
    the tray icon and select Exit."*
  - The app no longer auto-quits on `window-all-closed` on Windows/Linux; full
    exit is only via the tray **Exit** menu item.
  - — `electron/main.ts`

### Build

- Version bumped to `1.0.12` in `package.json` and `src/constants/app.constants.ts`.

---

## [1.0.11] — 2026-06-26

**Author:** Bhargav Tibadiya

### Fixed

- **Screen lock skipped when both Screen Lock and Shutdown were enabled**
  - Combined post-stop flow now runs the **10-second screen lock countdown first**,
    locks the screen, and only then starts the **30-second shutdown countdown**.
    Previously shutdown ran both actions at the end of the shutdown timer with only
    a 1-second gap — on macOS the machine could power off before the lock screen
    appeared.
  - Shutdown countdown now triggers shutdown only; lock is never deferred to the
    final second.
  - Post-stop handlers use the **locked run snapshot** so the correct options apply
    even if UI state changes after stop.
  - macOS and Windows lock commands wait briefly after triggering so the lock UI
    can present before the next step.
  - — `src/App.tsx`, `electron/core/post-stop.ts`

### Build

- Version bumped to `1.0.11` in `package.json` and `src/constants/app.constants.ts`.

---

## [1.0.10] — 2026-06-26

**Author:** Bhargav Tibadiya

### Fixed

- **Sound effects silent in packaged EXE / DMG builds**
  - Absolute `/sound/...` paths resolve to the filesystem root under Electron's
    `file://` page load, so `HTMLAudioElement` could not find the MP3 files in
    production even though they were bundled via `extraResources`.
  - Preload now resolves absolute `file://` URLs from `resources/sound/`
    (packaged) or `public/sound/` (dev) and exposes them on `electronAPI.sound.urls`.
  - Vite `base` set to `./` so relative fallbacks work with `loadFile`, and a
    root-level build plugin copies sounds into `public/` before the renderer
    bundle is emitted.
  - — `electron/core/sound-paths.ts`, `electron/preload.ts`, `src/hooks/useSound.ts`,
    `vite.config.ts`, `electron/vite-copy-resources.ts`

### Build

- Version bumped to `1.0.10` in `package.json` and `src/constants/app.constants.ts`.

---

## [1.0.9] — 2026-06-26

**Author:** Bhargav Tibadiya

### Changed

- **Tray icon hover label shows pending time while running**
  - Replaced `AutoX — Running` / `AutoX — Stopped` with a status-first
    label: `Running - 2h 15m Pending` when a timer is set,
    `Running - No limit` when no timer is configured, and `Stopped` when idle.
  - The renderer syncs `remainingSeconds` to the main process over IPC so the
    tooltip updates every second while automation is active.
  - — `electron/core/tray.ts`, `electron/core/ipc.ts`, `electron/preload.ts`,
    `src/App.tsx`

### Build

- Version bumped to `1.0.9` in `package.json` and `src/constants/app.constants.ts`.

---

## [1.0.8] — 2026-06-26

**Author:** Bhargav Tibadiya

### Added

- **Sound effects for automation start, stop, and countdown**
  - `start-end.mp3` plays when the 10-second countdown finishes and automation
    actually starts, and again when automation stops (manual stop or timer expiry).
  - `second-beep.mp3` plays once per second during the 10-second pre-start
    countdown (not on button click).
  - New `useSound` hook (`src/hooks/useSound.ts`) handles playback via the
    Web Audio API (`HTMLAudioElement`).
  - Sound assets in `resources/sound/` are copied to `public/sound/` for the
    renderer and bundled via `extraResources` for packaged builds.
  - — `src/hooks/useSound.ts`, `src/App.tsx`, `electron/vite-copy-resources.ts`

### Changed

- **Removed Web Speech voice narration**
  - Dropped spoken announcements ("Automation starting in 10 seconds",
    "Automation started", "Automation stopped", shutdown warning) via the
    Web Speech API. Audio feedback is now **sound effects only**
    (`start-end.mp3` and `second-beep.mp3`).
  - Removed `src/hooks/useVoice.ts` and all `announce*` calls from `src/App.tsx`.

- **Theme mode simplified to light and dark only**
  - Removed the `system` option — the app no longer follows OS
    `prefers-color-scheme`.
  - Default theme is now **light** (was `system`).
  - The header toggle switches directly between light ↔ dark.
  - Legacy `system` values in `localStorage` migrate to light on next load.
  - — `src/hooks/useTheme.ts`, `src/App.tsx`, `tailwind.config.js`

### Build

- Version bumped to `1.0.8` in `package.json` and `src/constants/app.constants.ts`.

---

## [1.0.7] — 2026-06-26

**Author:** Bhargav Tibadiya

### Added

- **Dark / Light mode with system preference support**
  - New `useTheme` hook (`src/hooks/useTheme.ts`) manages three modes:
    `system` (follows OS preference), `light`, and `dark`.
  - The chosen mode is persisted in `localStorage` under `AutoX-theme`.
  - The hook applies the `dark` class to `<html>` — Tailwind's `class` dark
    strategy — so all `editorial-*` CSS-variable tokens automatically swap
    without per-element `dark:` prefixes.
  - Dark palette is **warm-dark editorial**: deep warm-brown bases
    (`#16130f`), cream-inverted text (`#f0ebe2`), brightened burgundy
    (`#c4677a`). Full token set documented in the design system docs.
  - Tailwind config updated to `darkMode: 'class'`.
  - — `tailwind.config.js`, `src/index.css`, `src/hooks/useTheme.ts`

- **Theme toggle button in header (replaces Developer Log)**
  - A **Sun / Moon toggle** in the top-right header row cycles through
    `system → light → dark → system` with a tooltip describing the current
    mode.
  - Removed the internal-only Developer Log panel and its Terminal button
    (`showDevLog`, `useDevLog`, associated state and JSX).
  - — `src/App.tsx`

- **Design system docs: Dark Mode section**
  - `theme-02-editorial-design-system.md` — Section 15: Dark Mode Token
    Overrides & Guidelines (CSS token sheet, contrast table, anti-patterns).
  - `theme-02-editorial-instructions.md` — Section 21: Dark Mode Construction
    Rules (background, typography, colour, toggle implementation, checklist).

### Changed

- **Start button follows design-system primary colour (burgundy)**
  - Removed the green override (`!bg-editorial-success`) from the Start
    button. The button now uses the `primary` variant's burgundy colour,
    consistent with the Editorial design system.
  - Stop button upgraded to the `danger` variant (red fill), providing
    clear visual distinction without hardcoded class overrides.
  - — `src/App.tsx`

- **Post-Stop Options: Shutdown now depends on Screen Lock**
  - Both **Screen Lock** and **Shutdown** start **unselected** by default.
  - **Shutdown is disabled** until **Screen Lock** is enabled. Only after
    Screen Lock is checked does Shutdown become selectable (a lock must
    always run before the machine powers off).
  - Disabling Screen Lock automatically clears Shutdown.
  - The same dependency is enforced in the **tray menu** — the Shutdown
    checkbox is greyed out until Screen Lock is checked.
  - Tooltips updated to describe the new dependency.
  - — `src/App.tsx`, `electron/core/tray.ts`

- **Tray icon: real app icon composited on status-coloured background**
  - The tray now uses **raw BGRA bitmap compositing** (not SVG-embedded PNG)
    to reliably show the AutoX app icon on a status-coloured rounded
    background: **green** (`#2d6a4f`) when running, **red** (`#9b2335`)
    when stopped.
  - Previous SVG + embedded base64-PNG approach failed silently in the
    Electron main process (which has no full SVG renderer for `<image>`
    elements), causing the tray to show only a small coloured dot.
    The new approach uses `nativeImage.toBitmap()` / `createFromBitmap()`
    directly — reliable on both Windows and macOS.
  - Falls back to pure SVG power-glyph icons only if bitmap pipeline fails.
  - — `electron/core/tray.ts`

- **Tab active pill respects dark mode**
  - Replaced hardcoded `bg-white` on active tab pills with
    `bg-editorial-surface`, which automatically uses the correct dark/light
    surface colour via CSS variable.
  - — `src/App.tsx`

### Fixed

- **Screen lock not working on Windows (only worked on macOS)**
  - The Windows lock used `execSync('rundll32.exe user32.dll,LockWorkStation')`,
    which routes through `cmd.exe` and can mis-parse the comma in the DLL
    entry point on some locales/configs, silently failing to lock.
  - Now uses `execFileSync('rundll32.exe', ['user32.dll,LockWorkStation'])` —
    the correct Win+L-equivalent API call launched directly without a shell.
  - macOS keeps `CGSession -suspend` as the primary lock and now falls back
    to the **Ctrl+Cmd+Q** keystroke if `CGSession` is unavailable.
  - Each lock attempt is logged so failures are visible in the activity log.
  - — `electron/core/post-stop.ts`

- **Multiple app instances could be launched**
  - The single-instance lock now reliably **reveals and focuses the existing
    window** when a second launch is attempted — restoring it from the tray
    or a minimized state, briefly forcing it to the foreground (Windows),
    and recreating the window if it had been fully closed to tray.
  - A second process never opens its own window; it exits immediately and
    hands focus to the already-running instance.
  - — `electron/main.ts`

- **Production build was broken (`tsc` failure)**
  - `automation.ts` referenced `payload.closeTracker`, which was missing
    from the `StartPayload` type, breaking `npm run build`. Added the
    optional `closeTracker?: boolean` field.
  - — `electron/core/types.ts`

- **App version was stale in the UI**
  - `APP_VERSION` was still `v1.0.0` in the footer. Bumped to `v1.0.7` and
    synced `package.json` to `1.0.7`.
  - — `src/constants/app.constants.ts`, `package.json`

---

## [1.0.6] — 2026-06-25

**Author:** Bhargav Tibadiya

### Fixed

- **Post-Stop Options not visible during an active run**
  - Close Upwork and Shutdown checkboxes were `disabled` while automation was
    running, which faded them to 40% opacity and made checked choices hard to see.
  - Post-stop options are now **read-only** during countdown and running states:
    checked values stay fully visible, but cannot be changed mid-run.
  - Choices are **snapshotted when Start is pressed** (`lockedPostStopOptions`)
    so the UI always reflects what will run on stop, not stale toggle state.
  - A small **"Locked for this run"** label appears in the Post-Stop Options
    section while automation is active.
  - — `src/components/ui/Checkbox.tsx` (`readOnly` prop); `src/App.tsx`

---

## [1.0.5] — 2026-06-25

**Author:** Bhargav Tibadiya

### Fixed

- **macOS crash: `Failed to load image from path '.../icon.ico'`**
  - `getWindowsWindowIcon()` was returning a `.ico` path on all platforms. On
    macOS, `BrowserWindow.setIcon()` cannot load `.ico` files and threw an uncaught
    exception in the `ready-to-show` handler.
  - `getWindowsWindowIcon()` now returns a path **only on Windows** (`win32`).
  - macOS/Linux use `icon.png` via `getAppIcon()` / `getAppIconPath()`.
  - Added `setWindowIconSafe()` in `electron/main.ts` — wraps `setIcon()` in
    try/catch and loads path strings via `nativeImage.createFromPath()` first.
  - Icon candidate order on macOS now prefers `.png` before `.ico` in all search
    paths (dev, packaged, and asar fallback).
  - — `electron/core/app-icon.ts`, `electron/main.ts`

---

## [1.0.4] — 2026-06-25

**Author:** Bhargav Tibadiya

### Fixed

- **Windows taskbar still showing Electron icon**
  - `electron/afterpack.cjs` now uses the correct **rcedit v5 API** (`version-string`
    nested object + dynamic ESM import). The previous flat keys (`product-name`,
    `file-description`, etc.) were silently ignored by rcedit v5, so the EXE icon
    and metadata were never applied correctly.
  - `electron/core/app-icon.ts` resolves icon paths at call-time (not module init),
    checks `process.cwd()/resources/icon.ico` for dev mode, and exposes
    `getWindowsWindowIcon()` for an absolute `.ico` path on Windows.
  - `electron/main.ts` passes an absolute **`.ico` path string** to `BrowserWindow`
    on Windows (Electron-recommended for taskbar icons), re-applies the icon on
    `ready-to-show`, and calls `app.setAppUserModelId()` before `app.whenReady()`.
  - `electron/vite-copy-resources.ts` copies icons on `buildStart` so dev mode has
    `dist-electron/resources/icon.ico` before Electron launches.
  - `scripts/generate-app-icon.mjs` — ICO now includes Windows 11 taskbar sizes
    (20, 24, 40 px) in addition to 16, 32, 48, 64, 128, 256.
  - `package.json` — added `directories.buildResources: resources` for
    electron-builder.

### Build

- Windows installer: `release/AutoX-Setup-1.0.4.exe`

---

## [1.0.3] — 2026-06-25

**Author:** Bhargav Tibadiya

### Fixed

- **App switching limited to 2-app back-and-forth (VS Code ↔ Chrome)**
  - `action_app_switch()` now uses explicit `keyDown` → `press('tab')` → `keyUp`
    instead of `pyautogui.hotkey(...)`, so the modifier is released immediately
    after a single Tab tap. The OS switches to the **most-recently-used previous
    app** only — no app-switcher overlay, no landing on a third app (e.g. Spotify).
  - A 350 ms settle pause runs after each switch so focus fully transfers before
    the next action.
  - — `scripts/lib/actions.py`

### Build

- Windows installer: `release/AutoX-Setup-1.0.3.exe`

---

## [1.0.2] — 2026-06-25

**Author:** Bhargav Tibadiya

### Fixed

- **Windows taskbar icon showing Electron (initial fix)**
  - Added `electron/afterpack.cjs` hook to embed icon via rcedit after packaging
    (`signAndEditExecutable: false` skips electron-builder's step to avoid
    winCodeSign symlink errors on Windows without Developer Mode).
  - `resources/icon.ico` and `icon.png` copied outside asar via `extraResources`.
  - `electron/core/app-icon.ts` checks `process.resourcesPath` first for packaged builds.
  - — `electron/afterpack.cjs`, `electron/core/app-icon.ts`, `package.json`

- **Timer far behind real time when window hidden to tray**
  - `backgroundThrottling: false` in `BrowserWindow` webPreferences.
  - Running timer in renderer anchors elapsed/remaining to `Date.now()` instead of
    counting `setInterval` ticks.
  - — `electron/main.ts`, `src/App.tsx`

- **Ctrl+Tab spinning between only two files/tabs**
  - Tab action holds Ctrl and presses Tab **1–5 times** (random) per action.
  - `action_ctrl_tab()` renamed to `action_ctrl_tab_multi()`.
  - Tab cycling weighted 4× in `BASIC_POOL`.
  - — `scripts/lib/actions.py`

- **Advanced mode app switching too frequent**
  - `action_app_switch` reduced from 2× to 1× in `ADVANCED_POOL` (~7% of actions).
  - — `scripts/lib/actions.py`

- **macOS: Python rocket icon in Dock**
  - `NSApplicationActivationPolicyProhibited` set via ctypes before `import pyautogui`.
  - — `scripts/lib/actions.py`

### Build

- Windows installer: `release/AutoX-Setup-1.0.2.exe`

---

## [1.0.1] — 2026-06-25

**Author:** Bhargav Tibadiya

### Fixed

- **Platform: keyboard shortcuts**
  - Advanced mode uses `Cmd+Tab` on macOS and `Alt+Tab` on Windows/Linux.
  - `action_alt_tab()` renamed to `action_app_switch()` with `sys.platform` branching.
  - — `scripts/lib/actions.py`

- **Platform: macOS Accessibility warning**
  - Checks `systemPreferences.isTrustedAccessibilityClient()` before spawning Python;
    logs a clear `WARN` with setup instructions if permission is missing.
  - — `electron/core/automation.ts`

- **UI tooltips**
  - Mode tooltips no longer use Windows-only shortcut wording.
  - Advanced mode: "Alt+Tab on Windows, Cmd+Tab on macOS".
  - — `src/App.tsx`

- **Docs: stale `keyboard` package references**
  - `docs/development/python-prerequisites.md` updated — only `pyautogui` is required.
  - Added macOS Accessibility permission setup section.

### Changed

- `scripts/advanced_mode.py` — docstring updated for platform-neutral app switching.
- `scripts/basic_mode.py` — minor docstring clarification.

### Added

- Windows/macOS packaging via **electron-builder** (`dist:win`, `dist:mac` scripts).

### Build

- Windows installer: `release/AutoX-Setup-1.0.1.exe`

---

## [1.0.0] — 2026-06-25

**Author:** Bhargav Tibadiya

### Added

- Initial release of **AutoX** desktop automation app.
- Electron 33 shell with React + Tailwind UI.
- **Basic mode** — `Ctrl+Tab`, scroll, arrow keys, page up/down (no app switching).
- **Advanced mode** — all Basic actions + application switching.
- System tray with start/stop/exit context menu.
- Auto-launch at OS login (production builds).
- Python prerequisites check and one-click install via pip.
- Close Upwork Desktop App on stop (Windows: `taskkill`; macOS: `osascript`).
- OS shutdown after automation ends with 30-second cancellable countdown.
- Persistent activity log with export to file.
- Voice announcements via Web Speech API.

### Build

- Windows installer: `AutoX-Setup-1.0.0.exe` (NSIS, x64).
- macOS disk image: `AutoX-1.0.0.dmg` (must be built on macOS).
