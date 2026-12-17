# Spike A: window focus detection

Throwaway experiment: can Node/TypeScript on Windows detect, in real time, which desktop app is focused?
Findings go in [docs/spike-notes/spike-a-window-detection.md](../../docs/spike-notes/spike-a-window-detection.md).

Requires Windows and Node 22+ (get-windows needs Node 22; @paymoapp/active-window needs 20.11+).

## Install

```sh
cd spikes/a-window-detection
npm install
```

## Run

```sh
npm start                        # uses @paymoapp/active-window (event-driven)
npm start -- --lib get-windows   # uses get-windows (polls every 500 ms)
```

Press Ctrl+C to stop. One line is printed each time the focused window (process, PID or title) changes:

```
2026-12-17 02:43:13.101  Code.exe  pid=25760  "index.ts - playapp - Visual Studio Code"  C:\...\Code.exe
2026-12-17 02:43:20.512  (no focused window)
```

Format: local time, exe name, PID, window title, exe path (or `(no path)` if the library couldn't read it).

## Test

```sh
npm test   # unit tests for the change-detection helper (src/dedupe.ts)
```

## Files

- `src/focus.ts`: `FocusEvent` type, `FocusWatcher` interface, exe-name helper.
- `src/dedupe.ts`: decides whether a new reading counts as a change.
- `src/watchers/paymo-watcher.ts`: watcher using `@paymoapp/active-window` (subscribe API).
- `src/watchers/polling-watcher.ts`: watcher using `get-windows` (polling).
- `src/index.ts`: CLI that picks a watcher with `--lib` and prints changes.
