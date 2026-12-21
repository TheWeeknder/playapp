# Dashboard milestone: SQLite data layer + settings window

## Goal

Move profiles, app links, playlists and settings from the gitignored `skeleton.config.json` into SQLite (D8), and add a settings window, opened from the tray, to manage them. The v1 success test must keep passing: focus a linked app and its playlist starts after the dwell.

Date: 2026-12-20. Windows 11, Node 22.19 (tests), Electron 45.8.2 (bundles Node 24.24.0). No new dependencies.

## Design

- **Storage (D21, D22):**
  - `%APPDATA%\playapp\playapp.db` (Electron's `userData`), in dev and packaged. Never in the repo.
  - Built-in `node:sqlite` (`DatabaseSync`). It works in both runtimes: SQLite 3.50.4 under Node 22 (with an `ExperimentalWarning` in tests) and 3.54.1 in Electron. Foreign keys are on by default, and set explicitly anyway.
  - The `Db` wrapper (`src/main/db/database.ts`) sets `foreign_keys`, `busy_timeout=2000` and WAL, and has nested transactions through savepoints.
  - Migration 1 creates:
    - `profiles`: `AUTOINCREMENT` ids, never reused (D29); unique case-insensitive names of 1–40 characters.
    - `profile_apps`: the process name is the primary key, so an app belongs to one profile.
    - `profile_playlists`: one per profile, with the name as a display cache only.
    - `ignored_apps`: seeded with `Spotify.exe`.
    - `settings`: one row, with the D30 bounds as `CHECK`s.
    - `meta`.
  - Backups come from `VACUUM INTO`.
- **Layers:**
  - **Repositories** behind interfaces (`Store`).
  - **Services** check the input and give readable errors (`ValidationError` with a code: invalid, conflict, notFound, unavailable).
  - **`ConfigService`** builds the core's config from active profiles only (D24). A write and the rebuild share one transaction, so an invalid config rolls the write back. It notifies once per change.
  - **The core** never sees SQL.
- **Live changes (D23):**
  - The pure input `configChanged` and `Switcher.updateConfig()`.
  - The state gained `focusedApp` (in memory) and `currentPlaylistId`.
  - The rule is in the design doc, section 6.
- **Import (D28):**
  - Runs once at the first start: the old flat format becomes profile `focus` with `Code.exe`, and the profiles format is imported as is. The file is kept.
  - A failure is logged without details, shown in the window, and retried at the next start.
  - It's skipped when profiles already exist.
- **Settings window (D25, D26):**
  - `app://settings/renderer/settings.html`. The protocol serves only `dist/renderer/**` and `dist/shared/**` `.html`/`.js`/`.css`, with `nosniff` and the CSP as a header (and a meta tag).
  - The window has sandbox, context isolation, no Node integration and `webSecurity`. `will-navigate` is cancelled, `window.open` is denied, and every permission request is refused. DevTools are on only when not packaged.
  - Closing the window doesn't quit the tray app (`window-all-closed` is handled).
  - **Preload:** a sandboxed preload must be CommonJS, so it's `preload.cts` → `preload.cjs`, and it may only `require('electron')`. It exposes `window.playapp.invoke(channel, request)` for 15 allowlisted channels, and `onStateChanged`.
  - **IPC:**
    - The main process refuses any sender outside `app://settings/` and validates every request: types, lengths, no unknown keys.
    - Handlers return `Result`s and never throw. Unexpected errors become a generic message plus a log line.
    - The window's views are built from types with no token fields, and a test checks that no response contains a token or an email.
  - **Renderer:**
    - Plain TS compiled by its own `tsconfig.renderer.json` (with DOM); the root config excludes `src/renderer`. `npm run typecheck` runs both.
    - `h()` builds elements with text nodes only (no HTML strings) and attaches listeners (no inline handlers).
    - A re-render keeps focus and cursor in the input being typed in.
  - **Screens:**
    - Profiles: list, create, rename, delete, apps, playlist, test playback.
    - Settings: timings, ignore list, Spotify account.
- **App picker (D27):**
  - Apps focused this session (the last 20, in memory, process name and exe description).
  - "Show running apps" (`tasklist /fo csv /nh`, session 0 left out).
  - Typing.
  - The built-in neutral apps and playapp's own process are never offered.
- **Playlists:**
  - `GET /me/playlists?limit=50`, following `next` up to 40 pages. `null` items, items with no URI or name, and duplicates are skipped, and `total` is ignored. Only the count is logged.
  - The mock lists 3 fixed `mock:` playlists.
  - Names are refreshed in the display cache each time the picker loads. They're never logged.
- **Test playback:** plays the profile's playlist with `force`, queued with the automatic plays. The result isn't reported to the core, and the window shows it like the tray does.
- **Logs:** profiles are named by id, never by name (D29). Still no titles, tokens or playlist names.

## Results

**Automated:** 344 tests pass. `npx tsc --noEmit`, `npm run typecheck`, `npm run lint` and `npm run build` are clean after every commit, all run from `C:\…`.

| Commit | What | Tests after |
|---|---|---|
| `4f5c1a6` | `node:sqlite` wrapper and migrations: constraints, every bound just inside and outside, backup, newer DB refused | 179 |
| `6f8f0aa` | Repositories on `:memory:` | 188 |
| `56e61d9` | Live config updates: every D23 case, random `configChanged` in the property test, built-in neutral apps rejected | 216 |
| `e07704c` | Services: every message, inactive profiles, rollback, one notification per change | 244 |
| `56b351f` | One-time import | 250 |
| `e099f3d` | Profiles from SQLite | 251 |
| `02ce407` | Playlist listing against a fake Spotify (paging, skips, cap, call counts), test playback | 260 |
| `d42e419` | IPC validators and handlers, sender check, no-token check, `tasklist` parsing, recent apps | 292 |
| `85d81ea` | `app://` resolver (traversal, encoded paths, other files refused), CSP matches the HTML, state hub | 313 |
| `057c4b7` | `model.ts`: sorting, summaries, app candidates, playlist filter, rename and selection rules | 322 |
| `c82e7e4` | `model.ts`: setting fields and bounds, change request, account text | 344 |

**Smoke runs** (Electron with `--user-data-dir=<temp>`, so the real `userData` wasn't touched; the temp folder was deleted afterwards):
- after `e099f3d`: 2 profiles imported, and a play failed as `signedOut` after 10 s, as expected with no tokens;
- after `85d81ea`: started cleanly with the protocol and IPC registered.

A build check confirmed that every import in `dist/renderer` resolves to a URL the protocol serves.

**Manual (2026-12-20):**

| Check | Result |
|---|---|
| v1 success test after the switch to SQLite (`e099f3d`) | **Passed** |
| Window security in DevTools: no `require`/`process`, only `invoke` and `onStateChanged`, unknown channel rejected, inline script blocked, navigation blocked | **Passed** |
| Profile editor: create, apps (recent, running, typed), playlist picker, error messages, typing during an update | **Passed** |
| Real Spotify: picker lists every playlist, test playback | **Passed** |
| Sign-in from the window: signed out, "Signing in…", signed in, tray updates | **Passed** |
| Timings (every limit) and ignore list in the window | **Passed** |
| Editing while running (D23): change the playing profile's playlist, delete it, move an app during a wait | **Passed** |
| `explorer.exe` linked: taskbar, "Show hidden icons" and desktop clicks stay neutral | **Failed**: "Show hidden icons" switched the music to the `explorer.exe` profile. Fixed (see Problems found); **Passed** on re-test after `55b4982` |
| Mock mode: whole window | **Passed** |
| `npm run package`: window opens, `node:sqlite` works | **Passed** |

## Added after the milestone: Keep current music (D31)

Asked for by a user who wants to read or research without the music changing.

- **Core:** inputs `hold` (a duration, or `null` for until released) and `release`; `State.hold`.
  - While held, no wait starts and nothing plays.
  - The hold end is a deadline like the pause end.
  - At the end, or on release, the focused app is looked at again.
  - The property test adds random holds and checks that nothing plays while one covers the input time.
- **Main process:**
  - `Switcher.hold/release`, and `onHoldChanged` (which also fires when the timer runs out).
  - `PlayController.allowSwitching()`, so music picked by hand during a hold isn't treated as an override.
  - Resume and "Let playapp switch again" end both the hold and the override pause.
- **Tray:** a "Keep current music" submenu with 30 minutes, 1 hour, 2 hours and "Until I turn it off". While it's on, the menu shows its status and "Let playapp switch again".
- **Window:** the same choices in the header on every tab.
- **IPC:** `hold:start` (presets or `null` only) and `hold:stop`.
- **Logs:** `hold: on (60 min)` and `hold: off (by you)` / `hold: off (timer)`.
- **Tests:** 365 pass (`5c74655`: core, Switcher and PlayController; `765ec63`: words, validators and handlers).

**Manual (2026-12-20):**

| Check | Result |
|---|---|
| "Until I turn it off", then another profile's app for over 60 s: no switch; tray and window show it | **Passed** |
| "Let playapp switch again" (tray and window): the wait starts, then that profile plays | **Passed** |
| "30 minutes": the end time shown is right, and it ends on its own | **Passed** |
| Music changed by hand during a hold, then released: it switches, with no "Paused by you" | **Passed** |
| Restart while held: switching is on again | **Passed** |

## Problems found

- **"Show hidden icons" counted as File Explorer** (manual check 8). With `explorer.exe` linked, clicking the taskbar's "Show hidden icons" button switched the music after the leave wait.
  - A throwaway console-only script (not committed) showed that the flyout is `explorer.exe` titled `System tray overflow window.` (with the full stop), which wasn't on the neutral list. An empty-taskbar click is `""`, which already was.
  - The title is now neutral, with a test built from the real clicks.
  - The log line couldn't show it, because `focus: explorer.exe` looked the same for both kinds of window. Ignored focuses are now logged as `focus: explorer.exe (ignored)` (still no title).

- **PowerShell 5.1 breaks `git commit -m` messages that contain double quotes:** the commit failed with `error: pathspec '…' did not match`. Commits are made with `git commit -F <file>` instead.
- **The URL parser removes `.` and `..` (and `%2e`) before the protocol handler sees the path.** So `renderer/./settings.html` is simply the settings page. One test expectation was wrong and was fixed. Encoded paths still can't escape, because `%` and `\` aren't allowed.
- **Electron quits when its last window closes**, which a tray app must not do: `app.on('window-all-closed', () => {})`.
- **`tasklist` lists about 380 processes**, about 160 of them in session 0 (services). Session 0 is left out, and the list is only fetched on request.
- **The Vitest drive-letter problem is unchanged.** Checks still run from `C:\…`.

## Open questions

- **`Program Manager`:** still not seen live. In the check-8 diagnostic the desktop showed as `""`, which is already neutral. It's kept in case other setups use it.
- **Window titles are in the Windows display language.** The neutral `explorer.exe` titles are the English ones; another language or a Windows update may need new entries.
- **`node:sqlite` is experimental:** re-check it at every Electron major upgrade. The `Db` wrapper is the only file that would change.
- ~~There is no sign-out in the window, and no "sign in with another account". Needed for v1?~~ **Answered by D33** ([daily-use notes](daily-use.md)): "Sign out" was added; "another account" was left out, and the window says how to switch.
- **Renamed profiles:** logs use ids only, so old log lines can't be matched to names. A deliberate privacy trade-off.
- **Recent apps start empty after every launch**, since they're kept in memory only. Typing and "Show running apps" cover the first use.
