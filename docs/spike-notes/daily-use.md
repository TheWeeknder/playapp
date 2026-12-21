# Daily-use milestone

## Goal

Make playapp something to leave running every day: one copy at a time, sign out from the window, start with Windows, and first-run steps for a new setup.

Date: 2026-12-21. Windows 11, Electron 45.8.2. No new dependencies: everything used is Electron's own API.

## Docs checked first

- **Electron (`app` API):**
  - **`requestSingleInstanceLock()`:** if it returns false, the copy should quit. The lock is "scoped to the application's user data directory" and, on Windows, "the same executable name". So `npm start` (electron.exe) and the packaged app (playapp.exe) don't block each other, though they share `playapp.db`.
  - **`setLoginItemSettings` and `getLoginItemSettings`:** `path` defaults to `process.execPath`. `executableWillLaunchAtLogin` is false when the entry is turned off in Task Manager or Windows Settings.
- **Spotify:**
  - **`show_dialog`** is listed only on the Authorization Code page, not on the PKCE page playapp follows. So there is no "sign in with another account" button (D33).
  - **Revoking:** there's no revoke endpoint. A refresh token "stops working when the user removes your app's access from their Spotify account".
  - **Sign-in lifetime:** refresh tokens last 180 days from sign-in. After that, playapp shows "Signed out" (`invalid_grant`, as before).
  - **The December 2026 changelog** changes nothing playapp uses. Development Mode is renamed to the "Personal tier".

## Design

- **One copy (D32), in `index.ts`:**
  - The lock is taken before anything else. A second copy logs `another copy is running, so this one quits` and quits.
  - The first copy logs `second copy started: opening settings` and opens its window.
  - The log file is set up before the check, so the packaged app logs this too.
- **Sign out (D33):**
  - **What it does:** `SpotifyAuth.signOut()` deletes `spotify-tokens.bin` and the copy in memory. `SpotifyProvider.signedOut()` forgets the playlist playapp last started and any "Premium required" result, so a later account isn't judged by the old one.
  - **What it leaves alone:** the music playing keeps playing, and the hold is kept. Switches fail as "Signed out" until you sign in again.
  - **When it's refused:** while a sign-in is waiting for the browser (`conflict`), and in mock mode (`unavailable`).
  - **IPC:** `account:sign-out`.
  - **Window:** "Sign out" when signed in, plus how to use another account.
  - **Log:** `sign out`.
- **Start with Windows (D34):**
  - **Code:** `src/main/startup.ts` wraps Electron's login-item calls.
  - **The checkbox** "Start playapp when I sign in to Windows" is in the Settings tab.
  - **Packaged only:** in `npm start` it's disabled, nothing is read or registered, and `startup:set` returns `unavailable`.
  - **Where it's stored:** only in Windows' startup list (`HKCU\…\Run`), never in the database.
  - **What it shows:** `executableWillLaunchAtLogin`. Ticking it also turns it back on if it was turned off in Task Manager.
  - **At login:** playapp starts in the tray, with no window.
  - **Log:** `start with Windows: on|off`.
- **First-run steps (D35):**
  - **The steps:**
    1. Sign in to Spotify (already done in mock mode);
    2. Create a profile;
    3. Add an app to it;
    4. Pick a playlist for it.
  - **When they show:** at the top of the Profiles tab, in the list and in the editor, while no profile is active. The last step is ticked only when one profile has both an app and a playlist.
  - **At start:** with no profiles at all, the window opens by itself (log `no profiles yet: opening settings`).

## Results

**Automated:** 389 tests pass. `npx tsc --noEmit`, `npm run typecheck`, `npm run lint` and `npm run build` are clean after every commit, all run from `C:\…`.

| Commit | What | Tests after |
|---|---|---|
| `5989997` | One copy at a time (Electron wiring only, no tests) | 370 |
| `b17faf1` | Sign out: tokens deleted, provider state reset, IPC refusals, button only when signed in | 378 |
| `7436591` | Start with Windows: packaged on and off, dev reads and registers nothing, validator and IPC | 384 |
| `f969019` | First-run steps: each tick, an app and a playlist on different profiles, mock mode, when shown | 389 |

**Smoke runs** (each with `--user-data-dir=<temp>`, stopped by PID, and the temp folder deleted afterwards):
- **after `5989997`:** two dev copies; the second quit, and the first logged `second copy started: opening settings`;
- **after `b17faf1` and `7436591`:** a clean dev start, and Windows' startup list was the same before and after;
- **after `f969019`:** the packaged app (rebuilt with `npm run package`) with an empty folder logged `profiles: 0 active`, then `no profiles yet: opening settings`.

A build check confirmed that every import in `dist/renderer` resolves to a URL the protocol serves.

**Manual (2026-12-21):**

| Check | Result |
|---|---|
| Second copy: `npm start` twice; the second quits and the first opens its settings window | **Passed** |
| Sign out: the status says signed out, `spotify-tokens.bin` is gone, music keeps playing, the next switch says signed out; signing in again works | **Passed** |
| Start with Windows: disabled in `npm start`; in the packaged app, on → sign out of Windows and back in → playapp is in the tray; off → it doesn't start | **Passed** |
| First run: packaged app with an empty folder (`playapp.exe --user-data-dir=<empty folder>`, mock mode since there's no `.env`): the window opens with the 4 steps, ticks appear, the box goes when a profile is active | **Passed** |

## Caveats

- **The startup entry points at `out\win-unpacked\playapp.exe`.** Rebuilding keeps that path, but deleting `out/` breaks it until the next `npm run package`.
- **The packaged app reads `.env` and `skeleton.config.json` from `%APPDATA%\playapp`**, not from the repo.
- **`npm start` and the packaged app can run at the same time** (D32). Quit one before starting the other.
- **First run can't be seen in dev:** a fresh data folder still imports the profiles from the repo's `skeleton.config.json`.

## Open questions

- ~~An installer: the app is still an unpacked folder (`electron-builder --dir`). A real installer would give a fixed install path for the startup entry.~~ **Answered by D37** ([sharing notes](sharing.md)): `npm run dist` builds a per-user installer.
- **Tray "Sign in to Spotify"** is always shown, even when signed in. The window shows the right buttons.
