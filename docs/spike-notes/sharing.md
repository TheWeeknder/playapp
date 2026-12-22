# Sharing milestone: installer + install guide

## Goal

Let someone else use playapp on their own PC: a Windows installer that works without a `.env`, and a guide written for them ([install-guide.md](../install-guide.md)).

Date: 2026-12-21. Windows 11, Electron 45.8.2, electron-builder 26.18.0. No new dependencies.

## Docs checked first

- **Spotify (access tiers, User Management, PKCE pages):**
  - **Allowlist:** a Personal-tier app allows "The app owner and up to five other Spotify users you add in User Management". Each user is added by full name and "the email address of their Spotify account". The email must match exactly, or the user gets a 403.
  - **Premium:** "The app owner needs Spotify Premium"; users need it for playback control.
  - **The tier** is "for personal, non-commercial use".
  - **The Client ID:** PKCE is for desktop apps "where a secret can't be kept safe". The docs never call the Client ID secret (D36).
- **electron-builder:** the website didn't load for the fetch tool, so I read the installed package's `scheme.json` (26.18.0) instead. NSIS defaults:
  - **Install type:** `oneClick: true`, `perMachine: false`.
  - **Shortcuts:** desktop and Start menu.
  - **After install:** `runAfterFinish: true`.
  - **On uninstall:** `deleteAppDataOnUninstall: false`.
  - **Upgrades:** the upgrade GUID is "generated from the app ID … changing your appId will break silent upgrades" (D37).

## Design

- **Built-in Client ID (D36), in `src/main/config/client-id.ts`:**
  - **Dev:** the repo's `.env` only.
  - **Packaged:** `%APPDATA%\playapp\.env`, then `dist/client-id.json`, otherwise mock mode.
  - **Writing it:** `scripts/write-client-id.mjs` writes the file for `npm run dist` only, and fails without an ID. It prints only the first 6 characters.
  - **Log:** the start line says `Client ID: .env` or `Client ID: built in`, never the ID.
- **Installer (D37):**
  - `npm run dist` builds `out/playapp Setup <version>.exe`, a per-user one-click NSIS installer.
  - **appId:** `dev.playapp.app`, changed from `dev.playapp.skeleton` before anyone installed.
  - **Version:** 0.4.0.
  - `npm run package` still makes the unpacked folder.

## Your steps to share it

1. **Add them:** your friend sends you their full name and Spotify account email. In the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard), open your app, then **User Management**, and add them. That's up to 5 people besides you.
2. **Build:** quit any running playapp from `out\win-unpacked` first, or the build fails with `EPERM`. Then run `npm run dist`.
3. **Send:** send `out\playapp Setup 0.4.0.exe` and the install guide.

## Results

**Automated:** 401 tests pass. `npx tsc --noEmit`, `npm run typecheck`, `npm run lint` and `npm run build` are clean after every commit, all run from `C:\…`.

| Commit | What | Tests after |
|---|---|---|
| `0abb6cb` | Built-in Client ID: source order, dev ignores it, malformed files count as missing | 401 |
| `18ca37f` | Installer: `npm run dist`, appId, version | 401 |

**Builds and smoke runs:**
- **The first `npm run dist`** failed with `EPERM … unlink 'out\win-unpacked\dxcompiler.dll'`, because the packaged copy was running from that folder. Most of the folder had already been deleted. After quitting it, the build passed.
- **Downloads:** electron-builder downloaded its NSIS and 7-Zip tools for the build.
- **The built-in file:** `dist/client-id.json` is inside `app.asar`, and git doesn't see it (`dist/` is ignored).
- **A packaged start** with an empty data folder logged `provider: spotify, Client ID: built in`. Stopped by PID, and the folder deleted.

**Manual (2026-12-21):**

| Check | Result |
|---|---|
| Install on your PC: SmartScreen "More info → Run anyway", no admin prompt, installs to `%LOCALAPPDATA%\Programs\playapp`, starts in the tray | **Passed:** no admin prompt, installed to `%LOCALAPPDATA%\Programs\playapp`, started by itself. No SmartScreen warning, as expected for a file built on this PC (no download mark); a downloaded copy should still show it |
| Built-in ID: with `%APPDATA%\playapp\.env` renamed away, sign-in still works and the log says `Client ID: built in` | **Passed** |
| Start with Windows from the installed app: it starts at login (untick it in the `out\win-unpacked` copy first) | **Passed** after a fix: the startup entry first still pointed at `out\win-unpacked\playapp.exe` (see Problems found). After ticking it in the installed app and signing in again, the installed `playapp.exe` started about a minute after sign-in |
| Install over it again: profiles and sign-in are kept | **Passed** |
| Uninstall: gone from Apps, `%APPDATA%\playapp` kept | Skipped: kept installed |
| Friend: before being added, "isn't allowed to use playapp yet"; after, sign-in and playback work (Premium) | **Passed** with 0.5.1 (`playapp Setup 0.5.1.exe`): a tester installed it on their own laptop, signed in, a playlist played, and switching between profiles works. The browser flagged the download as "isn't commonly downloaded" (see Notes). Not reported: the message before being added, and whether SmartScreen showed |

## Problems found

- **Two packaged copies share one startup entry.** Both `out\win-unpacked` and the installed app write it as `electron.app.playapp` in `HKCU\…\Run`, so whichever ticks or unticks last wins. Each copy judges the checkbox by its own path.
  - **Seen in check 3:** the entry still pointed at the old folder copy, so that copy was the one starting at login.
  - **Fixed on this PC:** ticking the box again in the installed app.
  - **Rule:** use only the installed app once it's installed. Your friend has only one copy.

## Notes

- **The browser warns before Windows does.** On the tester's laptop the browser said the installer "isn't commonly downloaded" and to make sure they trust it, as it does for new, unsigned files. The install guide now says how to keep the file in Edge and Chrome (`caa57d9`).
- **Playback goes to the active device.** With Spotify already playing on a phone, focusing a linked app switched the playlist on the phone (D18: playapp plays on this PC only when nothing is active). Making it always move playback to this PC would be a separate feature.

## Caveats

- **The installer is unsigned,** so SmartScreen warns when a downloaded copy is run (not one built on the same PC).
- **There's no auto-update:** send a new installer for each version.
- **Anyone with the installer has your Client ID.** Only allowlisted accounts can use it.
- **Limits:** 5 people besides you, and everyone needs Premium for playback.
- **Installed and `out\win-unpacked` copies share `%APPDATA%\playapp`** and block each other (same exe name). `npm start` doesn't block either of them (D32).
