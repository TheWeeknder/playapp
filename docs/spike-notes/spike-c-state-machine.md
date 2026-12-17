# Spike C: State machine

## Goal

Build and test the core "when should the music switch?" logic as pure code: focus events in, "play profile X" effects out. No Electron, Spotify, OS calls, real timers or storage. The code should move into `src/main/core/` unchanged.

Date: 2026-12-17. Code: `spikes/c-state-machine/`.

## Design

- **Pure reducer:** `step(state, input, config) → { state, effects }`. The state is plain data: `currentProfileId`, `focusedProfileId`, `candidate { profileId, deadline }`, `pausedUntil`, `lockedSince`, `nextDeadline`, `lastTimestamp`. **Titles are never stored.**
- **Inputs:** `focus` (process name + title), `none`, `tick`, `manualOverride`, `resumeAuto`. Each carries a `timestamp`, the only way time enters.
- **Effect:** `{ type: 'play', profileId, playlistId }`. Resuming vs restarting is the playback layer's job.
- **Time never goes backwards:** each input's timestamp is clamped to `max(previous, current)` (`lastTimestamp`), so a system clock change can't break the machine.
- **Time catch-up:** every `step()` first fires all deadlines ≤ the input's timestamp, each at its own deadline time. A late tick therefore never loses a finished dwell.
- **Rules:**
  - **Neutral windows** are ignored completely: `SearchHost.exe`, `LockApp.exe`, `none`, and `explorer.exe` titled `""`, `Task Switching`, `TaskbarExtendedUIFlyout` or `UnlockingWindow`. `isNeutral()` is the only code that reads a title.
  - **Ignored apps** (`config.ignoredApps`, user-editable, default `["Spotify.exe"]`) are invisible, exactly like neutral windows. A user-supplied list replaces the default, and an app can't be both ignored and in a profile.
  - **Unlinked app** (neither linked nor ignored): cancels the candidate and never changes what is playing.
  - **Linked app ≠ playing profile:** becomes the candidate. Dwell is 10 s if nothing is playing, 60 s if something else is. Another app in the same profile keeps the timer; a different profile restarts it; returning to the playing profile cancels it. When the dwell finishes, play.
  - **Manual override:** pauses for 300 s and drops the candidate. When the pause ends (by time or `resumeAuto`), a fresh dwell starts from that moment.
  - **Locked PC:** the dwell **pauses** while the PC is locked and continues with its remaining time after unlock (it doesn't restart).
    - Locked = a `LockApp.exe` focus event. `none` alone doesn't count, because it also fires on UAC prompts.
    - Unlocked = the next focus event that isn't `LockApp.exe` (in the real log, explorer `UnlockingWindow`).
    - While locked, no new dwell starts. The manual-override timer keeps running; if it ends during the lock, its fresh dwell starts at unlock.
- **Config:** `createConfig()` validates. It rejects an app in two profiles (case-insensitive), a profile with no apps, an app both in a profile and in `ignoredApps`, a duplicate profile id, and non-positive or non-finite timings.
- **Runtime:** `Switcher(config, scheduler, onEffect)` stamps inputs with `scheduler.now()` and keeps **one** timer armed for `state.nextDeadline`. `dispose()` cancels it. Tests use a manual `FakeScheduler`.

## Results

- **66 tests pass**, `tsc --noEmit` (strict) is clean, and no real timers or clock are used in `src/` or `tests/`.
- Your 5 real Spike A logs (`tests/fixtures/`, titles redacted) drive scenarios 1, 3, 5, 6 and 8. The longer scenarios (2, 4, 7, 9–12, 14, 15) are marked synthetic.

| # | Scenario | Result |
|---|---|---|
| 1 | Quick Alt-Tab Code → Roblox → Code (real log), focus playing | No play, even at +120 s |
| 2 | Code for 10 s, nothing playing | Plays focus once at 10 000 ms, not at 9 999 |
| 3 | Roblox 5.2 s / Teams 2.8 s (real logs) | Neither plays. Focus's dwell restarts on return (plays at 20 411 ms in the Roblox log) |
| 4 | Gaming playing, Teams 30 s / 60 s | No play / plays productivity at exactly 60 000 ms |
| 5 | Search, explorer overlays, flyout, no-focus during a dwell (real logs) | Dwell neither cancelled nor restarted. A neutral input changes no decision state, only `lastTimestamp` (`LockApp.exe` aside, see L) |
| 6 | Lock → unlock while focus plays (real log) | No effects, no re-trigger |
| 7 | Code → WindowsTerminal → Code | Timer not reset, one play |
| 8 | Unlinked app: cmd.exe (real log), Notepad.exe | Cancels the candidate (nothing at 10 000; fresh dwell from 16 399). Never changes what plays |
| 9 | Back to the playing profile before the dwell ends | Candidate cancelled |
| 10 | Staying on / returning to the playing profile | Never plays it again |
| 11 | Manual override | Nothing during the pause; fresh dwell from expiry; `resumeAuto` ends it early |
| 12 | Identical timestamps / duplicate events | One play only |
| 13 | Config validation | Clear errors for each bad config |
| 14 | `code.exe` / `CODE.EXE` vs `Code.exe` | Same profile, timer not reset |
| 15 | Switcher + FakeScheduler | Fires once at the right fake time; one timer at a time; `dispose()` cancels |
| L | PC locked during a dwell (real lock log + synthetic) | Dwell paused: real log plays at 13 103 ms instead of 10 000 (locked 2034 → 5137). Nothing plays during a long lock. Leave dwells pause too. Repeated LockApp events don't restart the lock. `none` alone doesn't pause |
| I | Ignore list | `Spotify.exe` (any casing) is ignored by default and does not cancel a dwell. `ignoredApps: []` makes it unlinked again; a custom list replaces the default |
| T | Timestamp going backwards (clock change) | Roblox reported at 50 000 after Code at 100 000 is treated as 100 000: gaming plays at 110 000, not 60 000. A backwards tick fires nothing |
| P | 1 000 seeded random sequences × 60 inputs | Never throws, never plays the current profile, `nextDeadline` never in the past |

## Problems found

- **The intermittent Vitest error from Spike A appeared again:** `TypeError: Cannot read properties of undefined (reading 'config')`, in every test file before any test ran.
  - `npm test` runs in Spike C: runs 1–3 normal, **runs 4–10 failed (7 in a row)**, runs 11–23 normal.
  - At the same time, `npx vitest run` passed (42/42) and `npm test -- tests/config.test.ts` passed. The failing files included `config.test.ts`, which was unchanged since it last passed.
  - Spike A also had exactly 7 failures in a row before it recovered.
  - Not fixed and not worked around. Root cause still unknown.
- No other problems: no new dependencies were needed (`@types/node` wasn't required), and the install reported 0 vulnerabilities.

## Decision

Adopt this design for `src/main/core/` as is: the pure `step()` reducer, `nextDeadline`, and a thin `Switcher` with an injected `Scheduler`. Rules are tested without waiting real time, and all timing goes through one place. No library is needed. The open questions below should be settled in the design doc first, because some of them change rules.

## Open questions

### Decided

- **(a) Unlinked apps** cancel a pending candidate. **Spotify.exe** is on a user-editable **ignore list** by default: it's the control surface for music, not an activity. Ignored apps are invisible; unlinked apps cancel. (Built.)
- **(b) App starts while a linked app is focused:** keep the 10 s enter dwell. It matches the success test, and instant playback on launch could be jarring.
- **(c) Manual override vs. a pending candidate:** keep as built. The override drops the candidate; when the pause ends, a fresh dwell starts from that moment if the focused profile differs from the playing one. A second override restarts the pause; `resumeAuto` when not paused is ignored.
- **Locking the PC during a dwell:** the dwell pauses while locked (see Design). (Built.)
- **Pause music on lock:** not in v1. Music keeps playing, which is the least surprising behaviour. Possibly a setting later.
- **Late deadlines:** a deadline that passed before the next input fires at its deadline time, so a delayed tick never loses a finished dwell.
- **Timestamps going backwards:** clamped to `max(previous, current)`. (Built.)
- **"chill" profile:** fine as is. The tests use focus, gaming and productivity.

### Still open

- **Lock edge cases:**
  - The ~280 ms of `none` before `LockApp.exe` still counts toward the dwell.
  - If the watcher ever reports something other than `LockApp.exe` while the PC is still locked, the dwell would resume early.
- **How users edit the ignore list** (UI / design-doc item, outside this spike).
- Should the intermittent Vitest failure be investigated now that it has happened in two spikes?
