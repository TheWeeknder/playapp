# Spike A: Window detection

## Goal

## Library tried

Both libraries sit behind the same `FocusWatcher` interface in `spikes/a-window-detection/`. Pick one with `npm start -- --lib paymo` (default) or `--lib get-windows`. Info below is from each library's README, typings and native source, checked 2026-12-17.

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

| Scenario                               | Detected process name? | Title? | Latency/notes |
| -------------------------------------- | ---------------------- | ------ | ------------- |
| VS Code                                |                        |        |               |
| Microsoft Teams                        |                        |        |               |
| Chrome                                 |                        |        |               |
| Spotify desktop app                    |                        |        |               |
| Fullscreen/windowed game (e.g. Roblox) |                        |        |               |
| Elevated (run-as-administrator) app    |                        |        |               |
| Task Manager                           |                        |        |               |
| Windows lock screen / desktop          |                        |        |               |

## Problems found

Setup (2026-12-17, Node 22.19, npm 10.9, Windows 11):

- **Both libraries installed and ran first time.** Both printed `Code.exe` + title + PID + path for VS Code.
- **`npm audit`: 1 high-severity issue** in `tar` 7.5.24, pulled in by `get-windows` → `@mapbox/node-pre-gyp`. It's only used at install time to unpack get-windows' downloaded binary. Not fixed (`npm audit fix` is available). Another point against get-windows.
- **Intermittent Vitest failure.** The first 7 runs of the spike's tests failed with `TypeError: Cannot read properties of undefined (reading 'config')` at the first `describe(...)`. After that, 16 runs in a row passed with no changes. Same shell, Node, npm and environment in failing and passing runs. Root cause not found. Suspect: Vitest loading two copies of itself (the repo root and this spike each have their own `vitest`). Revisit if it comes back.
- npm installed **TypeScript 7** in the spike (the root project has TypeScript 6). Type check passes; noted in case of differences.

## Decision (which library, why)

## Open questions
