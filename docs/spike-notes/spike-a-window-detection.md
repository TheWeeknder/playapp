# Spike A: Window detection

## Goal

Answer one question: can we reliably detect, in real time, which desktop app is focused on Windows, from Node/TypeScript, with negligible CPU cost? Specifically (Q3 in the design doc): does detection work for games, fullscreen apps, elevated (admin) windows and system UI?

Date: 2026-12-17. Environment: Node 22.19, npm 10.9, Windows 11.

## Library tried

Both libraries sit behind the same `FocusWatcher` interface in `spikes/a-window-detection/`. Pick one with `npm start -- --lib paymo` (default) or `--lib get-windows`. Info below is from each library's README, typings and native source, checked 2026-12-17. **Only paymo was tested by hand** (see Decision).

### @paymoapp/active-window 2.2.0 (`--lib paymo`)

- **API:** `ActiveWindow.initialize()` (must be called first), `getActiveWindow(): WindowInfo` (throws if nothing is focused), `subscribe(cb: (w: WindowInfo | null) => void): number`, `unsubscribe(id)`.
- **Event-driven.** The native code uses `SetWinEventHook` on a background thread, so there's no polling. It fires on focus changes **and** on title changes of the focused window (e.g. switching Chrome tabs). It sends `null` when nothing is focused.
- **Returns** `{ title, application, path, pid, icon, windows: { isUWPApp, uwpPackage } }`. No field is ever null; unreadable values come back as `''`.
  - `application` is the exe's **FileDescription** (e.g. "Visual Studio Code"), not the exe name. We use `basename(path)` (e.g. `Code.exe`) and fall back to `application` only when `path` is empty.
  - `icon` is a base64 PNG computed on **every** event. JS has no option to turn it off or cache it, so it's wasted CPU for us.
- **Install:** prebuilt binaries ship inside the npm package (Windows x64 + arm64). Nothing is downloaded or compiled. Needs Node ≥ 20.11.

### get-windows 10.0.0 (`--lib get-windows`)

- **API:** `activeWindow(): Promise<Result | undefined>`, `activeWindowSync()`, `openWindows()`. **No subscribe**, so the watcher polls every 500 ms.
- **Returns (Windows):** `{ platform, title, id (HWND), bounds, contentBounds, owner: { name, processId, path }, memoryUsage }`. `owner.name` is also the FileDescription, so we normalize it the same way.
- Returns `undefined` when nothing is focused, **and also** when it can't open the target process (likely for admin windows), **and also** when its native binary is missing (it silently uses a stub). Those three cases look identical to us.
- **Install:** ESM-only and needs **Node ≥ 22**. The binary is **downloaded from GitHub Releases during `npm install`** by `@mapbox/node-pre-gyp`. If the download fails, it falls back to compiling with `node-gyp`, which needs Visual Studio Build Tools and Python.

### Electron / native-module notes (for later)

- Both are **Node-API** addons (paymo: N-API v6; get-windows: N-API v9). Node-API binaries are ABI-stable, so they normally work in Electron **without** `electron-rebuild`. Still to be confirmed in a real Electron build.
- Both load a `.node` file from disk. When packaged, `.node` files must be **unpacked from the asar archive** (e.g. electron-builder `asarUnpack: ["**/*.node"]`).
- Call either library **only from the Electron main process** (README advice for paymo), never from the renderer.
- paymo runs its callbacks from a native background thread. Its source has the watch thread closing only when the addon is destroyed, not on `unsubscribe`. That's fine for a long-running app, but worth watching for app-quit hangs.
- get-windows depends on an install-time **network download** (bad for offline/CI builds), and a failed install is **silent** at runtime. An Electron build could ship the stub without anyone noticing.
- get-windows' `node-gyp` fallback needs a C++ toolchain on the build machine. paymo never needs one.

## Results

Tested with `--lib paymo` only. Window titles are redacted where they contained personal information.

| Scenario                               | Detected process name? | Title? | Latency/notes |
| -------------------------------------- | ---------------------- | ------ | ------------- |
| VS Code                                | Yes: `Code.exe` | Yes (file/workspace name) | Instant. Printed on every switch back. |
| Microsoft Teams                        | Yes: `ms-teams.exe` | Yes (chat/user info, redacted) | `explorer.exe` taskbar flyout fires ~110 ms before Teams. |
| Chrome                                 | Yes: `chrome.exe` | Yes: tab title + "- Google Chrome" | Title changes fire extra events. Tab-based matching is feasible for the stretch goal. |
| Spotify desktop app                    | Yes: `Spotify.exe` | Yes: "Spotify Premium" when idle | Track-title behaviour while playing not captured. |
| Fullscreen/windowed game (e.g. Roblox) | Yes: `RobloxPlayerBeta.exe` (windowed and fullscreen) | Yes: "Roblox" | Detected and switched cleanly. Roblox's fullscreen is borderless-style; exclusive-fullscreen games not tested. |
| Elevated (run-as-administrator) app | Yes: `cmd.exe` ("Administrator: Command Prompt") | Yes | Detected by a non-elevated watcher. Title changed from "Command Prompt" to "Administrator: Command Prompt" ~31 ms after the first event. A `(no focused window)` event just before it was likely the UAC consent prompt. |
| Task Manager                           | Yes: `Taskmgr.exe` | Yes: "Task Manager" | Instant. |
| Windows lock screen / desktop          | Lock: `(no focused window)` → `LockApp.exe` → `explorer.exe` ("UnlockingWindow") → app | Yes | Desktop/Search/Alt-Tab show up as `explorer.exe` / `SearchHost.exe` (see below). |

**CPU:** with the watcher idle, all three `node.exe` processes showed 00 CPU in Task Manager (Details tab).

**Other observed windows:** `SystemSettings.exe` (Settings) and the Windows snipping tool were detected as normal apps.

### System windows that steal focus briefly

These fire for a fraction of a second during normal use and are not apps the user works in:

- `explorer.exe` with title `""` and `"Task Switching"` (the Alt-Tab overlay). A single Alt-Tab fired about four events in ~100 ms.
- `explorer.exe` with title `"TaskbarExtendedUIFlyout"`, which fires before every taskbar-initiated switch.
- `explorer.exe` with title `"UnlockingWindow"` after the lock screen.
- `SearchHost.exe` ("Search").
- `LockApp.exe` and the `(no focused window)` state. The latter also appeared around what looks like a UAC prompt.

## Problems found

Setup (2026-12-17, Node 22.19, npm 10.9, Windows 11):

- **Both libraries installed and ran first time.** Both printed `Code.exe` + title + PID + path for VS Code.
- **`npm audit`: 1 high-severity issue** in `tar` 7.5.24, pulled in by `get-windows` → `@mapbox/node-pre-gyp`. It's only used at install time to unpack get-windows' downloaded binary. Not fixed (`npm audit fix` is available). Another point against get-windows.
- **Intermittent Vitest failure.** The first 7 runs of the spike's tests failed with `TypeError: Cannot read properties of undefined (reading 'config')` at the first `describe(...)`. After that, 16 runs in a row passed with no changes. Same shell, Node, npm and environment in failing and passing runs. Root cause not found. Suspect: Vitest loading two copies of itself (the repo root and this spike each have their own `vitest`). Revisit if it comes back.
- npm installed **TypeScript 7** in the spike (the root project has TypeScript 6). Type check passes; noted in case of differences.

Testing observations:

- **Titles are noisy and private.** Notepad's title shows the first line typed, so one sentence produced about 11 events with the same PID. Window titles can contain document text, email addresses and chat names. Matching must use `processName` only, and titles must never be stored or logged by the real app.
- **Titles can lag.** `cmd.exe` fired twice with different titles ~31 ms apart. Another reason not to treat title changes as focus changes.
- **Short focus spells are normal.** Every test switch lasted 1–5 s, shorter than the 10 s enter dwell, so none would have triggered a playlist change. These logs make good fixtures for the state machine tests (Spike C).

## Decision (which library, why)

**Use `@paymoapp/active-window` behind the `FocusWatcher` interface.**

- Event-driven (`SetWinEventHook`), so no polling, and idle CPU measured at 00.
- Detected every scenario tested: normal apps, a game in windowed and fullscreen mode, an elevated window, Task Manager and the lock screen.
- Prebuilt binaries ship in the npm package. No install-time download and no C++ toolchain.
- `get-windows` was **not tested by hand** (skipped for simplicity once paymo covered every requirement). Its drawbacks are the 500 ms polling, Node ≥ 22, an install-time binary download with a silent failure mode, and `undefined` results that are ambiguous. Keep it in the spike code as a documented fallback only.

Consequences for the design doc:

- **D3 confirmed:** match by `processName` (basename of `path`), never by title. Change detection compares process name only.
- **D11 (new):** a built-in neutral list that never changes the current profile and never resets a dwell timer: `SearchHost.exe`; `explorer.exe` with title `""`, `"Task Switching"`, `"TaskbarExtendedUIFlyout"` or `"UnlockingWindow"`; `LockApp.exe`; and the `(no focused window)` state.
- **Q3 resolved** for normal apps, borderless fullscreen games and elevated windows (confirmed: the watcher ran non-elevated).

## Open questions

- Does paymo load and work **inside a packaged Electron app**? Check the `.node` unpacking from asar (`asarUnpack`), and check Electron's main process only.
- Exclusive-fullscreen games (not just borderless) are untested.
- What happens on sleep/resume, virtual desktop switches and multiple monitors?
- What does Spotify's window title show while a track is playing, and how many events does that generate?
- What is the CPU and memory cost of paymo's per-event icon generation over a long session?
- Should the music **pause** when the PC locks, or keep playing? (Product decision for the design doc.)
- Does `app.quit()` hang because paymo's watch thread isn't closed on `unsubscribe`?
- Should the vitest duplication be fixed by hoisting a single Vitest to the root?