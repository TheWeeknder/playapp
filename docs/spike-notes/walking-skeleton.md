# Walking skeleton

## Goal

Build the thinnest end-to-end version of playapp as real code in `src/`, joining Spike A (focus detection), Spike B (Spotify) and Spike C (the switching rules). The v1 success test: open VS Code, and within about 10 s the chosen playlist plays in the Spotify desktop app, with no clicks. A tray icon shows the status.

Date: 2026-12-20. Windows 11, Node 22.19, Electron 45.8.2.

## Design

- **Tooling:** plain `tsc` (ESM, `dist/`) + electron-builder. There's no renderer, so nothing needs bundling, and the native module stays a normal `node_modules` import.
  - `npm start`: build, then `electron .`.
  - `npm run package`: `electron-builder --dir`, producing `out/win-unpacked/`.
- **Tray app with no window:** a status line, plus "Sign in to Spotify", "Resume auto-switching" and "Quit". `src/preload` and `src/renderer` are empty.
- **One hardcoded profile:** `focus` = `["Code.exe"]`, with Spike C's default timings (10 s enter, 60 s leave, 5 min override). `Spotify.exe` stays in the default `ignoredApps` (D13). The timestamp clamp (D14) was already in Spike C and tested.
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
  - Tokens are encrypted with `safeStorage` in `userData/spotify-tokens.bin`.
  - The access token is refreshed a minute before expiry, and once on a 401. `invalid_grant` signs the user out.
- **Config:**
  - `.env` (`SPOTIFY_CLIENT_ID`) and `skeleton.config.json` (`focusPlaylistUri`): both are gitignored and have committed examples.
  - They're read from the repo root in dev, and from `%APPDATA%\playapp` when packaged.
  - If either is missing, the mock provider is used.
- **Logging:** to the console and to `%APPDATA%\playapp\playapp.log`. Logs contain process names only, never window titles or tokens.

## Results

**Automated:** 119 tests pass, and `tsc --noEmit`, `npm run lint` and `npm run build` are clean.
- 66 core tests moved from Spike C.
- 6 new `playResult` tests (5 in `play-result.test.ts`, 1 for the Switcher), plus random results in the property test.
- 20 Spotify provider tests against a fake Spotify: one or more per rule, with call counts.
- Spike B's error and PKCE tests.
- Tests for the play controller, config parsing and the process-name helper.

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

## Problems found

- **The intermittent Vitest error appeared twice:** `TypeError: Cannot read properties of undefined (reading 'config')`, in every test file before any test ran.
  - Each time, the brief's diagnostics showed the same thing:
    - `cwd` was the repo root.
    - `npm ls vitest --all` showed a single `vitest@5.1.2`.
    - `where.exe vitest` found no global Vitest.
  - Each time, **1 re-run** fixed it. Both times it was the first run right after new test files were added; other runs after new files passed.
  - So a duplicate root Vitest is ruled out as the cause. Root cause still unknown.
- **Electron 45 deprecates the sync `safeStorage` functions** (`isEncryptionAvailable`, `encryptString`, `decryptString`) and prints a warning. They still work. Move to the async versions.
- **Spotify share links include `?si=...`**, which the config check rejects ("must look like spotify:playlist:<id>"). The app refuses to start until it's removed.
- **Windows shell windows take focus when the tray is used:** `ShellExperienceHost.exe` and `ShellHost.exe` (tray overflow and notification area), plus `electron.exe` (or `playapp.exe` when packaged) when the tray menu opens. None is on the neutral list. They count as unlinked apps, so they would cancel a dwell that's counting down.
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
- **Electron 45's npm package doesn't download its binary during `npm install`.** It downloaded on first use, which worked, but an offline machine would fail at that point.
- **Pressing Ctrl+C** in the terminal that started the app stops it without going through Quit. That's expected, but it confused the first quit test.

## Decision

The architecture holds end to end; keep it for v1.
- Plain `tsc` + electron-builder is enough.
- paymo works in a packaged app with `asarUnpack: ["**/*.node"]` and quits cleanly, which answers Spike A's two open questions.
- The `playResult` input is the only change to Spike C's core.
- The Spotify rules from Spike B fit within the call budget: 1–3 calls per switch, and no polling.

## Open questions

- **"Paused by you" is barely reachable with one profile and no polling.** Spotify is only checked when playapp switches. With just `focus`, it switches once; returning to VS Code doesn't play again. So the override check only runs after a failed play, and "Paused by you" and "Resume" weren't tested by hand. Options: more profiles (switches happen naturally), a cheap check on returning to a linked app, or accept it.
- **Add to the neutral list?** `ShellExperienceHost.exe`, `ShellHost.exe` and playapp's own process. This is a core rule change, so it needs a decision first.
- **Retry after a failure:** the next linked focus event starts a new 10 s dwell. In a busy VS Code session that means a retry at most every ~10 s (2 calls each while Spotify is closed). Is a backoff needed?
- **Strip `?si=`** from playlist URIs automatically?
- **Packaged config:** the packaged app reads `.env` and `skeleton.config.json` from `%APPDATA%\playapp`. Where should the Client ID live in a real build? It isn't secret with PKCE, so it could ship with the app.
- **Device choice:** the Computer device named like this PC, or else the only one. With several computers and none matching, it reports "Spotify not open". Fine for v1?
- **Untested by hand:** Premium required, a non-allowlisted account, 429s, Resume after an override, and token refresh in the app. All are covered by unit tests with a fake Spotify.
- **npm audit:** move to `electron-builder@27.0.0-alpha.18` (a pre-release) now, or wait for a stable 27.x? It only affects building, not the shipped app. Not applied without a decision.
