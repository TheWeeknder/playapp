import { appKey } from './config.js';
import { isNeutral } from './neutral.js';
import type { Config, Effect, Input, State, StepResult } from './types.js';

/** Nothing playing, nothing focused, no timers. */
export function initialState(): State {
  return {
    currentProfileId: null,
    focusedProfileId: null,
    candidate: null,
    pausedUntil: null,
    lockedSince: null,
    nextDeadline: null,
    lastTimestamp: null,
  };
}

/**
 * The whole switching logic: (state, input) -> new state + effects. Pure: no clock, no timers.
 * 0. Never let time go backwards (e.g. a system clock change): use max(previous, current).
 * 1. Catch up on time: fire every deadline up to that time, each at its own deadline time.
 * 2. Apply the input itself.
 */
export function step(state: State, rawInput: Input, config: Config): StepResult {
  const timestamp = Math.max(rawInput.timestamp, state.lastTimestamp ?? rawInput.timestamp);
  const input: Input = { ...rawInput, timestamp };

  const effects: Effect[] = [];
  let next = fireDueDeadlines(state, timestamp, config, effects);
  next = applyInput(next, input, config);
  return { state: { ...next, lastTimestamp: timestamp }, effects };
}

function fireDueDeadlines(state: State, now: number, config: Config, effects: Effect[]): State {
  while (state.nextDeadline !== null && state.nextDeadline <= now) {
    if (state.pausedUntil !== null) {
      // The manual override ran out: look at what is focused as of the pause end.
      const pauseEnd = state.pausedUntil;
      state = reevaluate({ ...state, pausedUntil: null }, pauseEnd, config);
    } else if (state.candidate !== null) {
      // The candidate stayed focused for its whole dwell: it becomes the current profile.
      const profileId = state.candidate.profileId;
      effects.push(playEffect(profileId, config));
      state = withDeadline({ ...state, currentProfileId: profileId, candidate: null });
    }
  }
  return state;
}

function applyInput(state: State, input: Input, config: Config): State {
  switch (input.kind) {
    case 'tick':
      return state; // time catch-up already happened
    case 'focus':
    case 'none': {
      const next = updateLock(state, input, config);
      // Neutral windows are otherwise ignored. ('none' is always neutral; the second
      // check only tells TypeScript that `input` is a 'focus' input below.)
      if (isNeutral(input, config) || input.kind === 'none') return next;
      const focusedProfileId = config.profileByApp.get(appKey(input.processName)) ?? null;
      return reevaluate({ ...next, focusedProfileId }, input.timestamp, config);
    }
    case 'manualOverride':
      // Pause auto-switching (a second override restarts the pause). Any pending candidate is dropped.
      return withDeadline({
        ...state,
        pausedUntil: input.timestamp + config.manualOverrideMs,
        candidate: null,
      });
    case 'resumeAuto':
      if (state.pausedUntil === null) return state; // not paused: nothing to resume
      return reevaluate({ ...state, pausedUntil: null }, input.timestamp, config);
    case 'playResult':
      // 'ok' changes nothing, and a late result for an older play is ignored.
      if (input.outcome === 'ok' || input.profileId !== state.currentProfileId) return state;
      if (input.outcome === 'overridden') {
        // The user's own music is playing: treat it like a manual override, and it isn't ours.
        return withDeadline({
          ...state,
          currentProfileId: null,
          pausedUntil: input.timestamp + config.manualOverrideMs,
          candidate: null,
        });
      }
      // Failed: nothing of ours is playing. No retry now; the next linked focus starts a fresh dwell.
      return withDeadline({ ...state, currentProfileId: null });
  }
}

/**
 * The lock screen (LockApp.exe) pauses the dwell; the next other focused window ends the lock.
 * 'none' alone doesn't lock or unlock: it also happens on UAC prompts.
 */
function updateLock(state: State, input: Input, config: Config): State {
  if (input.kind !== 'focus') return state;
  const isLockScreen = appKey(input.processName) === 'lockapp.exe';

  if (isLockScreen) {
    if (state.lockedSince !== null) return state; // already locked: keep the original start
    return withDeadline({ ...state, lockedSince: input.timestamp });
  }
  if (state.lockedSince === null) return state;

  // Unlocked: time spent locked doesn't count, so push the dwell deadline back by that much.
  const lockedFor = input.timestamp - state.lockedSince;
  const candidate = state.candidate && {
    ...state.candidate,
    deadline: state.candidate.deadline + lockedFor,
  };
  return reevaluate({ ...state, lockedSince: null, candidate }, input.timestamp, config);
}

/** Decide what the candidate should be, given what is focused and what is playing. */
function reevaluate(state: State, now: number, config: Config): State {
  if (state.lockedSince !== null) {
    return withDeadline(state); // while locked, no dwell starts or changes (updateLock re-checks on unlock)
  }
  const focused = state.focusedProfileId;
  if (state.pausedUntil !== null || focused === null || focused === state.currentProfileId) {
    // Paused, unlinked app, or back on the playing profile: no candidate.
    return withDeadline({ ...state, candidate: null });
  }
  if (state.candidate?.profileId === focused) {
    return withDeadline(state); // same candidate profile: keep its timer running
  }
  const dwell = state.currentProfileId === null ? config.enterDwellMs : config.leaveDwellMs;
  return withDeadline({ ...state, candidate: { profileId: focused, deadline: now + dwell } });
}

/** Recompute nextDeadline: the earliest moment something must happen. A locked dwell has none. */
function withDeadline(state: State): State {
  const dwellDeadline = state.lockedSince === null ? state.candidate?.deadline : undefined;
  return { ...state, nextDeadline: state.pausedUntil ?? dwellDeadline ?? null };
}

function playEffect(profileId: string, config: Config): Effect {
  const profile = config.profiles.find((p) => p.id === profileId);
  if (profile === undefined) throw new Error(`Unknown profile "${profileId}".`);
  return { type: 'play', profileId, playlistId: profile.playlistId };
}
