# playapp

A Windows desktop app that detects which app is focused and automatically plays the Spotify playlist linked to it.

Status: early development (spikes)

## Folder structure

- `docs/`: design doc, decision log and spike notes.
- `spikes/`: throwaway experiments, each with its own `package.json` (excluded from root lint/typecheck/tests).
- `src/`: app source, split into Electron `main`, `preload`, `renderer` and `shared` code.
- `tests/`: Vitest tests.
- `scripts/`: helper scripts for development.

## Scripts

- `npm run typecheck`: type-check the project with `tsc` (no output files).
- `npm run lint`: lint with ESLint.
- `npm test`: run the tests in `tests/` once with Vitest.
- `npm run format`: format all files with Prettier.
