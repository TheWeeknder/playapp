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
    nextDeadline: null,
  };
}

/**
 * The whole switching logic: (state, input) -> new state + effects. Pure: no clock, no timers.
 * 1. Catch up on time: fire every deadline up to input.timestamp, each at its own deadline time.
 * 2. Apply the input itself.
 */
export function step(state: State, input: Input, config: Config): StepResult {
  const effects: Effect[] = [];
  let next = fireDueDeadlines(state, input.timestamp, config, effects);
  next = applyInput(next, input, config);
  return { state: next, effects };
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
      // Neutral windows are ignored completely. ('none' is always neutral; the second
      // check only tells TypeScript that `input` is a 'focus' input below.)
      if (isNeutral(input) || input.kind === 'none') return state;
      const focusedProfileId = config.profileByApp.get(appKey(input.processName)) ?? null;
      return reevaluate({ ...state, focusedProfileId }, input.timestamp, config);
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
  }
}

/** Decide what the candidate should be, given what is focused and what is playing. */
function reevaluate(state: State, now: number, config: Config): State {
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

/** Recompute nextDeadline: the earliest moment something must happen. */
function withDeadline(state: State): State {
  return { ...state, nextDeadline: state.pausedUntil ?? state.candidate?.deadline ?? null };
}

function playEffect(profileId: string, config: Config): Effect {
  const profile = config.profiles.find((p) => p.id === profileId);
  if (profile === undefined) throw new Error(`Unknown profile "${profileId}".`);
  return { type: 'play', profileId, playlistId: profile.playlistId };
}
