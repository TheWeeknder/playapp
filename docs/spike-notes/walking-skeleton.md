# Walking skeleton

## Goal

Build the thinnest end-to-end version of playapp as real code in `src/`, joining Spike A (focus detection), Spike B (Spotify) and Spike C (the switching rules). The v1 success test: open VS Code, and within about 10 s the chosen playlist plays in the Spotify desktop app, with no clicks. A tray icon shows the status.

Date: 2026-12-20. Windows 11, Node 22.19, Electron 45.8.2.

## Design

- **Tooling:** plain `tsc` (ESM, `dist/`) + electron-builder. There's no renderer, so nothing needs bundling, and the native module stays a normal `node_modules` import.
  - `npm start`: build, then `electron .`.
  - `npm run package`: `electron-builder --dir`, producing `out/win-unpacked/`.
- **Tray app with no window:** a status line, plus "Sign in to Spotify", "Resume auto-switching" and "Quit". `src/preload` and `src/renderer` are empty.
- **Profiles:** first one hardcoded profile, `focus` = `["Code.exe"]`. Since `a923a06` they're read from `skeleton.config.json` (see Config). With no config file, the mock uses that one profile. Spike C's default timings apply (10 s enter, 60 s leave, 5 min override). `Spotify.exe` stays in the default `ignoredApps` (D13). The timestamp clamp (D14) was already in Spike C and tested.
- **Neutral windows (D11, extended in the cleanup):**
  - `ShellExperienceHost.exe` and `ShellHost.exe` join the built-in neutral set.
  - playapp's own process is passed in as `config.ownProcess` (`path.win32.basename(process.execPath)`: `electron.exe` in dev, `playapp.exe` packaged) and is always neutral.
  - So opening the tray or its menu never cancels a dwell, and `electron.exe` isn't neutral in the packaged build.
  - A profile can't contain playapp's own process.
- **Data flow:**
  1. paymo reports a focus change; the Switcher passes it to `step()`.
  2. `step()` emits a play effect.
  3. `PlayController` runs one play at a time on the `MusicProvider`.
  4. The result goes back to the core as `playResult`, and to the tray as a status line.
- **`playResult` (the open design point, approved):**
  - Input: `{ kind: 'playResult', profileId, outcome: 'ok' | 'overridden' | 'failed' }`.
  - `overridden`: a 5-minute pause, like a manual override.
  - `failed`: no pause, and no retry until the next linked focus event.
  - Both clear `currentProfileId`. A late result for an older play is ignored.
- **Spotify switch flow:**
  1. `GET /me/player`.
  2. If the target playlist is already playing, done, with no play sent (1 call).
  3. Paused, or a playlist other than the one playapp last started, is an override (1 call). This applies only after playapp's first successful play, and not right after Resume.
  4. With an active device, `PUT play` (2 calls). If the target playlist is merely paused, play resumes it instead of restarting it.
  5. Otherwise, get the device list, pick the Computer device named like this PC (or else the only one), and `PUT play?device_id=` (3 calls).
  - Per switch, the API call count is logged.
- **Errors:**
  - `PREMIUM_REQUIRED` stops further calls until the next sign-in.
  - 403 "Restriction violated" and `disallows` mean "not allowed right now".
  - When there's no `reason`, the message falls back to a status-code hint.
  - Any 2xx is success; PUT bodies are never parsed.
- **Auth:**
  - PKCE on `127.0.0.1`, any free port, `/callback`; the browser opens with `shell.openExternal`.
  - Tokens are encrypted with `safeStorage`'s **async** functions in `userData/spotify-tokens.bin`.
    - The store takes the encryption as a small `SecretBox`, so it's tested without Electron.
    - It decrypts once at startup and keeps the tokens in memory.
    - It re-encrypts when Electron reports `shouldReEncrypt`.
  - The access token is refreshed a minute before expiry, and once on a 401. `invalid_grant` signs the user out.
- **Config:**
  - `.env` (`SPOTIFY_CLIENT_ID`) and `skeleton.config.json`: both are gitignored and have committed examples.
  - `skeleton.config.json` is `{ "profiles": [{ "id", "apps", "playlist" }, ...] }` (since `a923a06`; before that, a single `focusPlaylistUri`, which is now rejected with a message showing the new shape). Errors name the profile. Duplicate ids and apps are rejected by `createConfig`.
  - They're read from the repo root in dev, and from `%APPDATA%\playapp` when packaged.
  - Each `playlist` accepts:
    - a playlist link (`https://open.spotify.com/playlist/<id>`, also with `intl-xx/`);
    - a `spotify:playlist:<id>` URI;
    - a bare ID.
  - Anything from `?` or `#` (e.g. `?si=`) is dropped, and the value is normalised to a URI. The ID must be exactly 22 base-62 characters; anything else stops startup with a message listing the accepted forms.
  - If either is missing, the mock provider is used.
- **Logging:** to the console and to `%APPDATA%\playapp\playapp.log`. Logs contain process names only, never window titles or tokens.

## Results

**Automated:** 156 tests pass after the cleanup (160 after the several-profiles change, which replaced the 3 config-parsing tests with 7), and `tsc --noEmit`, `npm run lint` and `npm run build` are clean.
- 66 core tests moved from Spike C.
- 6 new `playResult` tests (5 in `play-result.test.ts`, 1 for the Switcher), plus random results in the property test.
- 20 Spotify provider tests against a fake Spotify: one or more per rule, with call counts.
- Spike B's error and PKCE tests.
- Tests for the play controller, config parsing and the process-name helper.
- **Cleanup additions (+36 net; one older config test was folded into the new ones):**
  - **9 neutral-window and config tests**, including the real tray sequence from the logs (Code → ShellExperienceHost → own process → ShellHost → Code), which still plays at exactly 10 000 ms.
  - **6 token-store tests** with a fake `SecretBox`.
  - **22 playlist-input tests** (9 accepted forms, 13 rejected).

**Token storage check (cleanup):** your real `spotify-tokens.bin` was written by the old sync `encryptString` at sign-in. A throwaway Electron script opened it with the new async store, using the same `userData` folder as playapp. Result:
- signed in: yes;
- has a refresh token: yes;
- re-encrypted: no.

So existing sign-ins survive the switch. No token values were printed.

**Manual (2026-12-20):**

| Check | Result |
|---|---|
| **v1 success test** | **Passed.** Signed in, clicked into VS Code: the playlist started **10.6 s** later (10 s dwell plus about 0.6 s of API calls). **3 API calls**, because Spotify was open but idle: player, devices, then play with the device id. |
| Play before signing in | `failed (signedOut)` with **0 API calls**. After sign-in, the next VS Code focus played. |
| Sign-in on a free port | Worked on port 61091, although only `127.0.0.1:8888/callback` is registered. This confirms Spotify's docs: any loopback port works with PKCE. |
| Restart while signed in | The tokens loaded from `safeStorage`; no new sign-in was needed. |
| Spotify closed | `failed (spotifyNotOpen)` after **2 API calls** (player, empty device list). Tray showed "Spotify not open". |
| **Packaged build** (`npm run package`) | paymo's `.node` files are in `resources/app.asar.unpacked` (`asarUnpack: ["**/*.node"]`). The packaged `playapp.exe` detected `Code.exe`, and the mock provider played exactly **10.0 s** later. |
| **Quit (packaged)** | **Clean.** Tray → Quit logged `quitting`, and `tasklist` then found no `playapp.exe`. paymo's watch thread doesn't block quitting. |

### Several profiles, manual test (2026-12-20)

Two profiles: `focus` = `Code.exe` and `browse` = `msedge.exe`, each with its own playlist. Spotify was open, and the user was signed in.

| Step | Result |
|---|---|
| VS Code focused | `play focus: ok` **10.8 s** after the focus event, 3 API calls. |
| Edge focused while `focus` played | `play browse: ok` **60.6 s** later (the leave timer), 2 API calls. |
| Music changed by hand in Spotify, then back to VS Code | `play focus: overridden` after **1 API call** (`GET /me/player` only, so no `play` was sent, as D16/D17 say). That result sets the tray status to "Paused by you". The 60 s count started at the first return to VS Code (10:34:17) and ended 60.4 s later. A visit to `Spotify.exe` (10:34:28) and two `explorer.exe` events in between didn't reset it, which confirms D11 and D13 in the real app. |
| Resume (tray) | `play focus: ok` 10.5 s after VS Code was focused again, 2 API calls (`GET /me/player` + `play`; the override check is skipped after Resume). Opening the tray menu showed as `electron.exe`, playapp's own process, which is neutral. |

The log has process names only.

## Problems found

- **The intermittent Vitest error, root cause found: the drive-letter case of the working directory.** The error is `TypeError: Cannot read properties of undefined (reading 'config')`, in every test file before any test ran.
  - It appeared 3 times in this work. Each time, the brief's diagnostics showed:
    - the repo root as `cwd`;
    - a single `vitest@5.1.2` in `npm ls vitest --all`;
    - no global Vitest from `where.exe vitest`.
  - The third time, `cwd` printed as **`c:\…`** instead of `C:\…`.
  - **Reproduction:** `npm test` started with `cwd` exactly `c:\JP\Developer\PERSONAL\playapp` failed **3 of 3** runs. With `C:\JP\Developer\PERSONAL\playapp` it passed **3 of 3** (120/120).
  - Terminals started by VS Code often get the lowercase drive letter. That explains why it looked intermittent, and the 7-run streaks in Spikes A and C.
  - **Fix attempted (2026-12-20, time-boxed), didn't work.** In the error, the run root prints as `C:/…`, but the test workers get a second copy of Vitest's runner. Two `vitest.config.ts` changes were tried, each tested with `cwd` exactly `c:\…`:
    - upper-casing the drive letter with `process.chdir()` in the config: still failed 3 of 3 (and `C:\…` passed 3 of 3), because the Vitest CLI has already loaded from the lowercase path by then;
    - `root: process.cwd()` (keeping the lowercase): still failed 2 of 2.
  - A wrapper script that fixes the drive letter before starting Vitest would probably work, but it's more than a config change, so it wasn't added. The config file was removed.
  - **Workaround (kept):** run the checks from `C:\…` (PowerShell's `Set-Location C:\…` normalises it).
- **Fixed in the cleanup:**
  - **The sync `safeStorage` functions are deprecated in Electron 45**, and the app printed warnings. It now uses the async versions (`de2bb1b`; tests and real check in `113d832`).
  - **Spotify Share links include `?si=...`**, which the config check rejected, so the app refused to start. Links, URIs and bare IDs are all accepted now (`3555781`).
  - **Windows shell windows take focus when the tray is used:** `ShellExperienceHost.exe` and `ShellHost.exe` (tray overflow and notification area), plus `electron.exe` (`playapp.exe` packaged) when the tray menu opens. They counted as unlinked apps and would cancel a dwell. They're neutral now (`80893d2`).
- **Tray clicks weren't logged**, so the Resume time in the several-profiles test had to be inferred. Now Sign in logs `tray: sign in`, Resume logs `tray: resume` (or `tray: resume (nothing to resume)`), and Quit already logged `quitting`.
- **ESM gotcha for later Electron scripts:** a top-level `await app.whenReady()` in an ESM main file never resolves, because Electron fires "ready" only after the entry module has finished loading. The token check script hung until it used `app.whenReady().then(...)`. playapp's `index.ts` already does it that way.
- **`npm audit`: 13 vulnerabilities (12 moderate, 1 high)**, all under `electron-builder@26.18.0` (a dev dependency). They're in build tools only; none is in the shipped app. **Not fixed** (checked 2026-12-20):
  - **High:** `tar` ≤8.0.1 (path-escape and denial-of-service advisories), used by `app-builder-lib` and `@electron/rebuild` → `node-gyp`.
  - **Moderate:**
    - `@electron/asar` 3.2.1–4.3.1 (via `glob`);
    - `@electron/universal` ≤3.0.3;
    - `app-builder-lib`, `dmg-builder`, `electron-builder` and `electron-builder-squirrel-windows` (the 26.x chain);
    - `electron-winstaller` (via `@electron/asar` and `temp`);
    - `glob` ≤14.0.5;
    - `minimatch` 7.0.0–11.0.7;
    - `rimraf` (via `glob`);
    - `semver` 7.0.0–7.8.5;
    - `temp` (via `rimraf`).
  - **What would fix them:** no stable electron-builder release does. `latest` 26.18.0 and the `v26` tag 26.18.1 are both in the affected range.
    - **`electron-builder@27.0.0-alpha.18`** (the `next` tag, a pre-release) is the first version whose `app-builder-lib` moves to `tar ^8.0.2`, `@electron/asar ^4.3.2`, `@electron/universal ^3.0.6`, `minimatch ^11.0.1` and `semver ~7.8.6`.
  - **What the npm commands would do:**
    - `npm audit fix` (non-forced, dry run only) would move the chain to 26.18.1, which still pins `tar ^7.5.7`, `@electron/asar 3.4.1`, `semver ~7.7.3` and `minimatch ^10.2.5`, so the findings would remain.
    - `npm audit fix --force` would **downgrade** electron-builder to 24.13.3. Not used.
  - **Decision (2026-12-20):** stay on electron-builder 26.18.0. Re-check `npm audit` when a stable electron-builder release fixes these findings.
- **Electron 45's npm package doesn't download its binary during `npm install`.** It downloaded on first use, which worked, but an offline machine would fail at that point.
- **Pressing Ctrl+C** in the terminal that started the app stops it without going through Quit. That's expected, but it confused the first quit test.

## Decision

The architecture holds end to end; keep it for v1.
- Plain `tsc` + electron-builder is enough.
- paymo works in a packaged app with `asarUnpack: ["**/*.node"]` and quits cleanly, which answers Spike A's two open questions.
- Spike C's core changed in only two ways: the `playResult` input, and (in the cleanup) the extra neutral windows plus `ownProcess`.
- The Spotify rules from Spike B fit within the call budget: 1–3 calls per switch, and no polling.

## Open questions

- **Vitest drive-letter problem:** the config fixes didn't work (see Problems found). Add a wrapper script for `npm test`, report it upstream, or keep running checks from `C:\…`?
- **Retry after a failure:** the next linked focus event starts a new 10 s dwell. In a busy VS Code session that means a retry at most every ~10 s (2 calls each while Spotify is closed). Is a backoff needed?
- **Packaged config:** the packaged app reads `.env` and `skeleton.config.json` from `%APPDATA%\playapp`. Where should the Client ID live in a real build? It isn't secret with PKCE, so it could ship with the app.
- **Device choice:** the Computer device named like this PC, or else the only one. With several computers and none matching, it reports "Spotify not open". Fine for v1?
- **Untested by hand:** Premium required, a non-allowlisted account, 429s and token refresh in the app. ("Paused by you" and Resume were tested with two profiles; see Results.) All are covered by unit tests with a fake Spotify.
