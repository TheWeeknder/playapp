# Spike C: switching state machine

The "when should the music switch?" logic as a **pure reducer**: no OS calls, no timers, no clock, no Spotify.
Designed to move into `src/main/core/` unchanged. Findings: [docs/spike-notes/spike-c-state-machine.md](../../docs/spike-notes/spike-c-state-machine.md).

## Commands

```sh
cd spikes/c-state-machine
npm install
npm test           # all scenarios (Vitest, fake clock only)
npx tsc --noEmit   # strict type check
```

## How it works

```ts
const config = createConfig({ profiles: [{ id: 'focus', playlistId: '...', apps: ['Code.exe'] }] });
let state = initialState();
const { state: next, effects } = step(state, { kind: 'focus', processName: 'Code.exe', title: '', timestamp: 0 }, config);
// effects: [] now; a { kind: 'tick', timestamp: 10_000 } later returns [{ type: 'play', profileId: 'focus', ... }]
```

- Time only enters through `timestamp`. `state.nextDeadline` says when the next `tick` is needed.
- `Switcher` does that for you: give it a `Scheduler` (`now`, `setTimeout`, `clearTimeout`) and an `onEffect` callback.

## Files

- `src/types.ts`: inputs, effects, config and state types.
- `src/config.ts`: `createConfig()`. Applies defaults, validates profiles and timings, builds the app → profile lookup.
- `src/neutral.ts`: `isNeutral()`, the windows that are ignored completely (the only code that reads a title).
- `src/step.ts`: `initialState()` and `step()`, the whole state machine.
- `src/switcher.ts`: `Switcher`, the runtime wrapper that keeps one timer armed for `nextDeadline`.
- `tests/fixtures/`: focus sequences from real Spike A logs (titles redacted).
- `tests/helpers/`: test profiles, a `run()` helper and `FakeScheduler` (manual clock).
- `tests/*.test.ts`: scenarios 1–15 and a seeded random property test.
