# playapp

A Windows-only tray app: it detects the focused desktop app and plays the Spotify playlist linked to that app's profile. Electron 45 + TypeScript (strict, NodeNext ESM), `node:sqlite`, Vitest, electron-builder (NSIS, per-user, unsigned).

- `src/main` (core, db, music, ipc, tray, window), `src/renderer` (plain `h()`/`patch()` views), `src/preload`, `src/shared`, `tests`.
- `docs/design-doc.md` records every decision as a D-numbered row; add one for each feature or behaviour change. `docs/install-guide.md` is the guide for users.
- `npm start` builds and runs; `npm run dist` builds the installer into `out/` (needs `.env`).

## How to work

- Explain briefly. Don't add what wasn't asked. If something is ambiguous, ask before guessing.
- Plan bigger changes first. Explain each changed file in 1–2 sentences.
- On an error, show the exact message and the diagnosis before fixing it.
- Keep code small.
- **Dependencies:** none without asking. List each one and the reason in the plan. No new runtime dependencies.

## Commits and pushes

- Commit only when asked or when an approved plan says so. Push only when asked.
- Conventional messages: `feat:`, `fix:`, `docs:`, `build:`, `style:`.
- Leave files you didn't change alone (for example the owner's own unstaged screenshots).
- **Before each push**, both of these must print nothing:
  - `git log origin/main..HEAD --name-only --format= | grep -iE "\.env|skeleton\.config|\.db$|token|\.bin$|client-id\.json"`
  - `git grep -nF "$(grep SPOTIFY_CLIENT_ID .env | cut -d= -f2 | tr -d '\r"' | cut -c1-6)"` (the Client ID's first characters, read from `.env`; never write them down)

## Privacy and security

The repo is public. Never put personal data or tokens in any committed file.

- Never store or log window titles, tokens, emails or device names.
- Never put playlist, song or artist names in commits, notes or summaries. Song and artist names are never logged or stored. Screenshots for docs use made-up data.
- Tokens are stored with Electron safeStorage, never in plain text. Never print a token in full; log at most its first 6 characters.
- The Client ID lives in `.env` (`SPOTIFY_CLIENT_ID=...`), which is gitignored. Never commit `.env` or the tokens file.
- Spotify sign-in: PKCE only, never the implicit grant or a client secret. Use the literal IP `127.0.0.1`, never `localhost`. Validate the `state` parameter on the callback.
- If Spotify's current documentation disagrees with these rules, say so and follow the documentation.
- Don't touch the `spikes/` folders.

## Code rules

- Database migrations are forward-only: never edit one that has shipped; add a new one.
- IPC is typed in `src/shared/ipc.ts`, allowlisted in `src/preload/preload.cts` and validated in `src/main/ipc/validate.ts`.
- The renderer's CSP blocks inline styles: use classes, or set CSS variables from script.

## Running checks (Windows)

- Run checks from PowerShell after `Set-Location C:\JP\Developer\PERSONAL\playapp`. The uppercase drive letter matters (a Vitest bug).
- `npm run typecheck`, `npm run lint`, `npm test` (only `tests/`). `npx vitest run` also runs the spike tests.
- If `reading 'config'` appears, run and show `node -e "console.log(process.cwd())"`, `npm ls vitest --all` and `where.exe vitest`.

## Gotchas

- Never put a `python -` heredoc in Bash: it hangs.
- PowerShell 5.1 file writes break the encoding: edit files with the Edit tool or sed.
- Never run `asar extract-file` in the repo root: it writes into the current folder and once overwrote `package.json`.
- The owner's `npm start` or installed playapp may be running: stop only processes you started.

## Releases

1. `npm version X.Y.Z --no-git-tag-version`.
2. Typecheck, lint, all tests, then `npm run dist`.
3. Check `npx asar list out/win-unpacked/resources/app.asar` (no extracting): `dist/client-id.json` is there, and no `.env`, config, database or saved tokens.
4. Commit `build: version X.Y.Z`, then an annotated tag `vX.Y.Z`.
