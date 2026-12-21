# playapp

A Windows desktop app that detects which app is focused and automatically plays the Spotify playlist linked to it.

Status: dashboard milestone done (settings window, SQLite storage, Keep current music). Windows only.

## Before you start

Copy `.env.example` to `.env` and set `SPOTIFY_CLIENT_ID` to your Spotify app's Client ID. Without it, playapp runs with the mock provider. `.env` is gitignored.

## Folder structure

- `docs/`: design doc, decision log and spike notes.
- `spikes/`: throwaway experiments, each with its own `package.json` (excluded from root lint/typecheck/tests).
- `src/`: app source, split into Electron `main`, `preload`, `renderer` and `shared` code.
- `tests/`: Vitest tests.
- `scripts/`: helper scripts for development.

## Scripts

- `npm start`: build and run the app.
- `npm run build`: compile main, preload and renderer into `dist/`.
- `npm run package`: build an unpacked app in `out/` with electron-builder.
- `npm run typecheck`: type-check both tsconfigs (main and renderer) with `tsc` (no output files).
- `npm run lint`: lint with ESLint.
- `npm test`: run the tests in `tests/` once with Vitest.
- `npm run format`: format all files with Prettier.
