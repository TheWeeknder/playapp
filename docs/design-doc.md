# playapp design doc (v0.2)

## Decisions

| ID | Decision | Status |
|---|---|---|
| D1 | Windows-first | Decided |
| D2 | Profile model: many apps → one profile → one playlist; one profile per rule | Decided |
| D3 | Match by process name only (basename of the exe path), never by window title | Confirmed by Spike A |
| D4 | Spotify auth: Authorization Code + PKCE through the system browser; tokens stored with Electron safeStorage | Decided |
| D5 | Music behind a MusicProvider interface, with a mock provider for demos and tests | Decided |
| D6 | Switching logic as a pure state machine, separate from OS and Spotify code | Built (Spike C) |
| D7 | Electron + TypeScript (not Tauri) | Decided |
| D8 | SQLite for local storage | Decided |
| D9 | Unlinked apps never change what's playing | Decided |
| D10 | TypeScript strict mode, Vitest, ESLint | Decided |
| D11 | Neutral windows are ignored completely (see section 5) | Decided |
| D12 | The dwell timer pauses while the PC is locked (detected by LockApp.exe) | Built (Spike C) |
| D13 | `Spotify.exe` is neutral: it is in `ignoredApps` by default, which behaves exactly like a neutral window. | Decided |
| D14 | Clamp input timestamps to max(previous, current). | Decided |
| D15 | Reactive Premium detection: the app can't tell Premium from Free in advance, so it learns it from a 403 `PREMIUM_REQUIRED` on `play` and tells the user that playback needs Premium. | Decided |
| D16 | Pre-switch `GET /me/player`: if `context.uri` is already the target, don't send `play`. Never restart what's already playing. | Decided |
| D17 | Manual override detection via `is_playing` + `context.uri`, only after playapp has started a playlist this session. | Decided |
| D18 | Play with `device_id` when no device is active: list devices and play on the computer's device. An empty list means "open Spotify". | Decided |
| D19 | Tolerant 2xx and 403 handling: treat any 2xx as success without parsing the body, and treat `403 Restriction violated` as "not allowed in the current state". | Decided |
| D20 | `GET /me` allowlist check after login: a 403 "not registered" means the account isn't on the app's allowlist. | Decided |

## 5. Neutral windows

A neutral window is ignored completely (D11). Focusing it never starts, cancels or resets the dwell timer, and never changes the current profile or what's playing. When focus leaves it, switching carries on as if it had never been focused.

**Built-in neutral windows:**

| Window | Why |
|---|---|
| `SearchHost.exe` | Start menu and search |
| `LockApp.exe` | Lock screen; while it has focus the dwell timer pauses (D12) |
| `ShellExperienceHost.exe`, `ShellHost.exe` | Tray overflow and notification area, which take focus when the user opens playapp's tray icon |
| `explorer.exe` with title `""`, `Task Switching`, `TaskbarExtendedUIFlyout` or `UnlockingWindow` | Alt-Tab, taskbar flyouts and the unlock animation. File Explorer folder windows are also `explorer.exe` but have other titles, so they are **not** neutral. |
| No focused window | Nothing to match |

**Also neutral:**
- **playapp's own process**, so using its tray menu doesn't cancel a dwell. It is the basename of the running executable: `electron.exe` in dev, `playapp.exe` when packaged. So `electron.exe` is never neutral in the packaged build. It can't be in a profile.
- **The ignore list** (`ignoredApps`). It defaults to `Spotify.exe` (D13), because the music app is a control surface, not an activity. Setting the list replaces the default. An app can't be in both a profile and the ignore list.

**Rules:**
- Process names are compared case-insensitively.
- The `explorer.exe` check is the only place a window title is read (D3 still holds for matching profiles). Titles are never stored or logged.

## Spikes

| Spike | Question | Status |
|---|---|---|
| A | Window detection | Done ([notes](spike-notes/spike-a-window-detection.md)) |
| B | Spotify auth and playback (Q1, Q2) | Done ([notes](spike-notes/spike-b-spotify.md)) |
| C | State machine | Done ([notes](spike-notes/spike-c-state-machine.md)) |

## Resolved questions

- **Q1.** Which Spotify Web API endpoints actually work for a new Development Mode / "Personal tier" app owned by a Premium account: listing my playlists, reading playback state, starting playback?
  **Resolved (Spike B):** every one playapp needs. `GET /me`, `GET /me/playlists`, `GET /me/player/devices`, `GET /me/player`, `PUT /me/player/play`, `PUT /me/player/pause` and token refresh all worked (owner on Premium).
- **Q2.** What happens when there is no active Spotify device, and what happens for a non-Premium user?
  **Resolved (Spike B):**
  - Spotify closed: the device list is empty, and `play` fails with 404 `NO_ACTIVE_DEVICE`.
  - Spotify open but idle: the same 404 without `device_id`, but `play` with the device's id starts playback (D18).
  - Non-Premium: login and every read work. `play` fails with 403 `PREMIUM_REQUIRED`, and nothing can be detected up front (D15).
