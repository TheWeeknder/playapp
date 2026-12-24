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
| D8 | SQLite for local storage | Built (`node:sqlite`, see D21) |
| D9 | Unlinked apps never change what's playing | Decided |
| D10 | TypeScript strict mode, Vitest, ESLint | Decided |
| D11 | Neutral windows are ignored completely (see section 5; the desktop is not one, D48) | Decided |
| D12 | The dwell timer pauses while the PC is locked (detected by LockApp.exe) | Built (Spike C) |
| D13 | `Spotify.exe` is neutral by default: the user's ignore list starts with it, and the user can remove it. Ignored apps behave exactly like neutral windows. | Built |
| D14 | Clamp input timestamps to max(previous, current). | Decided |
| D15 | Reactive Premium detection: the app can't tell Premium from Free in advance, so it learns it from a 403 `PREMIUM_REQUIRED` on `play` and tells the user that playback needs Premium. | Decided |
| D16 | Pre-switch `GET /me/player`: if `context.uri` is already the target, don't send `play`. Never restart what's already playing. | Decided |
| D17 | Manual override detection via `is_playing` + `context.uri`, only after playapp has started a playlist this session. | Decided |
| D18 | Play with `device_id` when no device is active: list devices and play on the computer's device. An empty list means "open Spotify". | Decided |
| D19 | Tolerant 2xx and 403 handling: treat any 2xx as success without parsing the body, and treat `403 Restriction violated` as "not allowed in the current state". | Decided |
| D20 | `GET /me` allowlist check after login: a 403 "not registered" means the account isn't on the app's allowlist. | Decided |
| D21 | SQLite through Node's built-in `node:sqlite` (no native dependency), behind a small `Db` wrapper so the driver can be swapped. Only SQL that SQLite 3.50 supports (the tests run on Node 22, the app on Electron's Node 24). | Built |
| D22 | Schema versions in `PRAGMA user_version`. Migrations are forward-only, one transaction each. An existing database is copied to `playapp.db.bak-v<old>` first, and a database newer than the app is refused with a message. | Built |
| D23 | Profile and settings edits apply live (rule below). | Built |
| D24 | An incomplete profile (no apps or no playlist) is saved but inactive: it's left out of the switching config, and the window marks it "inactive". | Built |
| D25 | Settings window in plain TypeScript: no framework, no bundler. View logic lives in pure `model.ts` functions tested in Vitest; the DOM is checked by hand. | Built |
| D26 | Electron security: the page is served from a custom `app://settings/` protocol (only `dist/renderer` and `dist/shared`), with sandbox, context isolation, no Node integration, a CSP, navigation and new windows blocked, and permission requests denied. A typed preload exposes allowlisted channels; the main process checks the sender and validates every request. No token reaches the window. | Built |
| D27 | App picker: apps focused this session (in memory, process name and exe description only), `tasklist` on demand (Get-Process since D52), or typing the name. Window titles are never used. | Built |
| D28 | One-time import of `skeleton.config.json` into the database. The file is kept; a failed import is shown in the window and retried at the next start. | Built |
| D29 | Profile ids are database integers that are never reused. Logs name profiles by id, never by name. | Built |
| D30 | Settings bounds: enter dwell 3–120 s, leave dwell 5–600 s, manual-override pause 1–60 min. Checked in the window, the main process and the schema. | Built |
| D31 | "Keep current music": the user can stop playapp switching, for 30 minutes, 1 hour, 2 hours or until turned off, from the tray or the window. While it's on nothing is sent to Spotify and no wait starts. When it ends (timer or "Let playapp switch again", which Resume also does) the focused app starts the normal wait, and the next play skips the manual-override check. In memory only: a restart starts with switching on. | Built |
| D32 | One copy of playapp at a time (Electron's single-instance lock). A second copy quits and the first opens its settings window. The lock is per userData folder and exe name, so `npm start` (electron.exe) and the packaged app (playapp.exe) can still run together: quit one first. | Built |
| D33 | "Sign out" in the window deletes the saved tokens on this PC; the music playing keeps playing. There is no "sign in with another account": `show_dialog` isn't on Spotify's PKCE page, so the window says how to switch (sign out here, sign out of Spotify in the browser, sign in). Spotify has no revoke call for this flow, so playapp stays approved in the account until the user removes its access there. | Built |
| D34 | "Start playapp when I sign in to Windows": off by default, packaged app only, stored only in Windows' startup list (Electron's login-item settings), never in the database. The checkbox shows whether Windows will really launch it. | Built |
| D35 | First-run steps: while no profile is active, the Profiles tab shows four steps with ticks. With no profiles at all, the window opens by itself at start. | Built |
| D36 | Installer builds have the Spotify Client ID built in (`dist/client-id.json`, written by `npm run dist` from `.env`, never committed). The packaged app reads a `.env` in its data folder first, so it can override it; dev reads only the repo's `.env`. Spotify's docs don't treat the Client ID as secret in PKCE, and only allowlisted accounts (the owner plus up to 5) can use the app. It is never logged. | Built |
| D37 | Windows installer: per-user one-click NSIS (no admin; installs to `%LOCALAPPDATA%\Programs\playapp`), unsigned, no auto-update. appId `dev.playapp.app` must not change: the installer's upgrade GUID is derived from it. Uninstalling keeps `%APPDATA%\playapp`. | Built |
| D38 | Windows 11 look for the settings window: system fonts (Segoe UI Variable, Segoe Fluent Icons), light and dark colours, and a sidebar (profiles, Keep current music, Settings) in place of the tabs. The Windows accent colour reaches the page through `AppState.accent` and a CSS variable set from script, which the CSP allows. Mica behind the page on Windows 11 22H2 and later, a plain colour before that. | Built; look replaced by D42 |
| D39 | "Running now" lists only apps with a main window by default: Windows PowerShell `Get-Process`, filtered on `MainWindowHandle` (a number) in a user session, so no window title is ever read; `tasklist` can only filter by window with `/v`, which returns titles. "Show all running apps" brings back the full `tasklist` list. Either list is shown 10 at a time with Previous / Next. Apps that hide in the tray have no window, so they are only in the full list. | Built |
| D40 | App icon: a window outline with a play triangle in front of it (the window in focus plays), one colour `#7b61ff` (3.8:1 on both the light and dark taskbar). Sources `assets/icon.svg` and `assets/icon-small.svg` (thicker, for 16–24 px); `assets/icon.ico` (16–256 px) is the exe, installer and window icon, and `tray.png` with `@1.25x`/`@1.5x`/`@2x` the tray icon. Rendered once with the logo-design skill's tools; nothing is added to the build. | Built |
| D41 | Playlist covers in the picker, following Spotify's rules. The main process takes the smallest image from each playlist's `images` (largest first, URLs expire in under a day), only `https` on `i.scdn.co`, `mosaic.scdn.co` or `*.spotifycdn.com`, and keeps the URLs to itself: the window gets `hasCover` and asks `playlists:cover` by URI for a `data:` URL (the CSP already allows `img-src data:`). Downloads: 4 at a time, 10 s timeout, at most 512 KB, JPEG/PNG/WebP only. Covers live in memory only, cleared on each new list, on sign-out and at quit (Developer Terms: temporary caching only), and are never logged. Shown 40 px, uncropped (`object-fit: contain`), 4px corners. Each row has "Open Spotify" (`playlists:open`, only `spotify:playlist:<id>`, opened in the Spotify app), and Spotify's full logo sits above the list, 80 px wide: the official black logo on the light theme and the white one on dark (the green logo is only for pure black or white backgrounds). The protocol serves only `renderer/*.svg` as images. | Built |
| D42 | Dark glass redesign: the window is always dark (`nativeTheme.themeSource = 'dark'`), Acrylic behind a dark veil (see D47) on Windows 11 22H2 and later, a plain `#111417` before that, and the title "playapp". The sidebar shows the playapp icon, a status dot (green while running or playing, amber while paused or on hold, grey when signed out or stopped) with the tray status, Now playing, profile cards (playlist cover or a coloured initial, an "inactive" badge, a 3-bar equalizer on the playing profile from `AppState.playingProfileId`), a **New profile** button, the Keep current music card (accent-coloured while on) and Settings. The profile page and Settings use glass cards; the picker becomes rounded rows. The bars and the dot stand still when paused and when Windows asks for less motion. The ambient light takes the album cover's average colour (a 16×16 canvas, set through a CSS variable from script): the cover itself is never blurred or changed. Only the white Spotify logo is used now. Replaces D38's look; D38's fonts, accent colour and sidebar stay. | Built |
| D43 | Now Playing as the main page: `GET /me/player` every 5 s, only while the window is shown and not minimized, again 0.5 s after a control and at the song's end if sooner. The view has the song, artists, progress, duration, volume, which controls Spotify allows (`actions.disallows`) and the playlist URI; podcasts and ads get a card with no controls. Controls use one `player:control {action}` channel (previous, next, pause, play) and `player:volume {percent}` (whole numbers 0–100), sent when the slider is let go; play also clears "Paused by you", like the tray's Resume. Album art: the smallest image at least 300 px wide, through D41's host check and download limits, one at a time in memory, sent as a `data:` URL; shown uncropped with 8px corners next to the white Spotify logo, and **Open Spotify** opens the song (`nowplaying:open`, only from the last view). Song and artist names are display only: never logged or stored. The log records only changes of kind. | Built |
| D44 | Playlist lengths in the picker ("35 songs · 4 hours, 7 minutes"): `GET /playlists/{id}/items?limit=100` with a `fields` filter for `next` and each item's `duration_ms`, one call per 100 songs, at most 20 pages; if the filtered first page fails it is tried once without the filter. 2 playlists at a time, after the covers; "…" until a length arrives, left out if it can't be read. Lengths live in memory only, cleared with each new list and on sign-out. | Built |
| D45 | Windows notifications on playlist switches: after each automatic play, Electron's `Notification` (no new dependency) shows "Now playing: <playlist>" / "For your <profile> apps" ("<profile>'s playlist" when the name isn't known), or "The playlist didn't start" with the reason. The same problem shows once in a row until a play works, so a closed Spotify doesn't pop up on every switch; Test playback shows nothing ("Paused by you" got its own notice in D49). A click opens the window. On by default; the Notifications checkbox in Settings, kept in the `meta` table (`notifySwitches`), so no migration. Windows only shows toasts for an app ID that a Start menu shortcut carries (checked: the exe path or an unregistered ID are dropped), so playapp always uses the installer's `dev.playapp.app`; with `npm start` toasts show only on a PC where playapp is installed. The icon is playapp's, not the cover: Windows reads toast images from files, and covers stay in memory (D41). Playlist and profile names go only into the notification, which Windows keeps in its notification centre; playapp logs only `notify: switch` or `notify: problem (<reason>)`. | Built |
| D46 | A Now Playing box in the sidebar, above Keep current music: a 56 px cover (uncropped, 8px corners; a click opens the big Now playing page), the song and artists (cut off with "…"), a thin progress bar, back / play-pause / next, and the white Spotify logo at its 70 px minimum, next to the artwork. It shows only for a song, playing or paused, and hides on the big page so the player isn't shown twice; empty states stay on the big page. Volume stays on the big page. Both players share `controlRow()`, with their own `data-key`s so `patch()` keeps the focus; the window's one-second tick moves whichever bar is on screen. It uses D43's refresh, so no new calls to Spotify. | Built |
| D47 | "Window glass" in Settings: Clear, Balanced (default) or Solid, saved in the `meta` table (`windowGlass`; an unknown value reads as Balanced). It sets how thick playapp's dark veil over the Acrylic is (15%, 35%, 62% black; Solid is D42's original look) and how strong the cover's glow is (35%, 45%, 70% of the tint at the top right, about half that at the bottom left). The window applies it with `data-glass` on the root element, set from script like the accent colour. Windows sets the limits: its own Acrylic blur and tint stay underneath at every level, the glass needs Windows 11 22H2 or later with Transparency effects on, an inactive window loses its Acrylic, and older Windows keeps the plain dark background. | Built |
| D48 | The desktop stops a pending switch. Going to the desktop (minimize, Win+D) often gives another window focus for a split second first; with the desktop neutral (D11), that window's dwell kept running and its playlist started while the user was on the desktop (seen live with `msedge.exe` for 0.6 s). Now `explorer.exe` with title `""` or `Program Manager` counts as no app: the candidate is dropped, what's playing stays (D9), and `focusedApp` is cleared so a config change can't map it to an `explorer.exe` profile. An empty-taskbar click also shows as `""` and does the same: the focus library gives no window class to tell them apart. That only restarts a pending dwell; the replayed real logs for Alt-Tab and taskbar switching still give the same plays. The overlays, Search, the tray and the lock screen stay neutral. The log marks it `focus: explorer.exe (desktop)`. If `explorer.exe` is on the ignore list, the desktop is ignored like any explorer window. | Built |
| D49 | Notifications for the manual-override pause. When a play finds the user's own music (D17: changed or paused in Spotify), a notification says "Switching paused" and for how many minutes (the pause setting). When the pause runs out by itself, "Switching again" shows, and the tray and window drop "Paused by you" for Idle; the next play still checks for an override, so if the user's music is still on, switching pauses again and says so. Ending the pause yourself (Resume, Let playapp switch again, Play) shows nothing, since you did it. The Switcher reports the pause end like the hold end (`onPauseOver`), so the core is unchanged. Same checkbox as D45, now "Show a notification when playapp switches or pauses" (same `notifySwitches` key, so the choice is kept). Logs `notify: paused`, `pause: off (timer)` and `notify: switching again`. | Built |
| D50 | A Resume switching button in the window. While switching is paused ("Paused by you", D17/D49), the sidebar's Keep current music card turns amber with "Switching paused", the end time and a highlighted **Resume switching** button, so it is on every page; it goes back when the pause ends (button, tray, Play, or the timer). If Keep current music is on too, its own card shows, and its Let playapp switch again button already ends both. No new IPC channel: the button uses `hold:stop`, whose `letSwitchAgain` ends the hold and the pause. `AppState.pausedUntil` comes from the core's `pausedUntil` (`realScheduler` uses `Date.now()`). The state is now published after `switcher.resumeAuto()` and when the pause runs out, since the status changed a moment before the core resumed. The tray's "Resume auto-switching" is renamed "Resume switching" to match. | Built |
| D51 | Shorter default timings: 5 s before the first playlist, 5 s before switching playlists and a 1-minute pause after you change the music yourself (were 10 s, 60 s and 5 min). Migration 1 has shipped, so migration 2 updates the settings row: each timing still at its old default moves, and one the user changed is kept (someone who chose exactly an old default value moves too; that can't be told apart). New installs run both migrations, so they start with the new values. The core's `DEFAULTS` stay as they were: only tests use them, and the app always passes the saved settings. | Built |
| D52 | Apps are shown by their official name: the exe's FileDescription, the name Task Manager shows (e.g. "Visual Studio Code"), with the file under it; an app without one shows its file name without ".exe". Running now reads names with Windows PowerShell `Get-Process` (`ProcessName` and `Description`, never a title) for both the windowed and the "all" list, which replaces `tasklist` (measured here: 11 windowed apps in about 0.1 s, all 210 processes in about 0.4 s; timeout 10 s). Names seen this session (focus readings, running lists) are kept in memory (`AppNames`). Linked apps keep theirs in `profile_apps.display_name` (migration 3, 1–100 characters): set by main on add, so the window never sends a name, or filled the first time an app typed in by hand is focused. Display only: the core and the config still use file names, so naming never rebuilds the config. Names are app names, not personal data, and are never logged. | Built |
| D53 | The installer always creates the desktop icon (`createDesktopShortcut: "always"`), also when installing over an older version, even if the user deleted it. The taskbar icon and the notification header come from the Start menu shortcut that carries the app ID `dev.playapp.app`. A second shortcut with the same ID, such as an `Electron.lnk` left over from development, can make Windows show the Electron icon and name instead; the fix is to delete it. | Built |

## 5. Neutral windows

A neutral window is ignored completely (D11). Focusing it never starts, cancels or resets the dwell timer, and never changes the current profile or what's playing. When focus leaves it, switching carries on as if it had never been focused.

**Built-in neutral windows:**

| Window | Why |
|---|---|
| `SearchHost.exe` | Start menu and search |
| `LockApp.exe` | Lock screen; while it has focus the dwell timer pauses (D12) |
| `ShellExperienceHost.exe`, `ShellHost.exe` | Tray overflow and notification area, which take focus when the user opens playapp's tray icon |
| `explorer.exe` with title `Task Switching`, `TaskbarExtendedUIFlyout`, `UnlockingWindow` or `System tray overflow window.` | Alt-Tab, the taskbar's flyouts, the "Show hidden icons" flyout (`System tray overflow window.`, with the full stop) and the unlock animation. File Explorer folder windows are also `explorer.exe` but have other titles, so they are **not** neutral. Titles are in the Windows display language. |
| No focused window | Nothing to match |

**The desktop is not neutral** (D48): `explorer.exe` with title `""` or `Program Manager` counts as no app. It drops a pending switch and keeps what is playing, and never maps to a profile, even when `explorer.exe` is linked. An empty-taskbar click also shows as `""`, so it does the same.

**Also neutral:**
- **playapp's own process**, so using its tray menu or settings window doesn't cancel a dwell. It is the basename of the running executable: `electron.exe` in dev, `playapp.exe` when packaged. So `electron.exe` is never neutral in the packaged build.
- **The ignore list**, a table in `playapp.db` that the user edits in the settings window. It starts with `Spotify.exe` (D13), because the music app is a control surface, not an activity, and the user can remove it.

The settings window shows the built-in entries and playapp's own process read-only.

**Rules:**
- Process names are compared case-insensitively.
- The built-in neutral apps and playapp's own process can't be linked to a profile or added to the ignore list. An app can't be in both a profile and the ignore list.
- `explorer.exe` can be linked: then File Explorer windows count as that profile's app, while the overlay titles above stay neutral.
- The `explorer.exe` check is the only place a window title is read (D3 still holds for matching profiles). Titles are never stored or logged; the log marks an ignored focus as `focus: explorer.exe (ignored)`.

## 6. Live config changes (D23)

An edit in the settings window is written and the switching config rebuilt in one transaction; if the new config is invalid, the write is rolled back. The core then gets a `configChanged` input:

1. **Re-map:** the focused app is looked up again in the new config.
2. **Pending dwell:** it stays, with its deadline unchanged, only if the focused app still maps to the same profile. Otherwise it's dropped; if the app now maps to another profile, a new dwell starts now. A dwell for a deleted profile never plays.
3. **Profile that is playing:**
   - **Deleted:** nothing is sent and the music keeps playing; the next linked app uses the enter dwell.
   - **Apps changed:** nothing is sent (an app that's no longer linked follows D9).
   - **Playlist changed:** the profile no longer counts as playing, so if its app is focused, the new playlist starts after the enter dwell, never instantly (D16 still prevents a restart of the same playlist).
4. **Timings changed:** running dwells and pauses keep their deadlines; new values apply from the next one.
5. **Manual-override pause:** kept.
6. **A play still in flight for a deleted profile:** its result is ignored.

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
