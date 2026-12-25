import { appKey } from './config.js';
import { isDesktop, isNeutral } from './neutral.js';
import type { Config, Effect, Input, State, StepResult } from './types.js';

/** Nothing playing, nothing focused, no timers. */
export function initialState(): State {
  return {
    currentProfileId: null,
    currentPlaylistId: null,
    focusedApp: null,
    focusedProfileId: null,
    candidate: null,
    pausedUntil: null,
    hold: null,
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
    const holdEnd = state.hold?.until ?? null;
    if (holdEnd !== null && holdEnd === state.nextDeadline) {
      // "Keep current music" ran out: like a release, as of its end time.
      state = reevaluate({ ...state, hold: null }, holdEnd, config);
    } else if (state.pausedUntil !== null && state.pausedUntil === state.nextDeadline) {
      // The manual override ran out: look at what is focused as of the pause end.
      const pauseEnd = state.pausedUntil;
      state = reevaluate({ ...state, pausedUntil: null }, pauseEnd, config);
    } else if (state.candidate !== null) {
      // The candidate stayed focused for its whole dwell: it becomes the current profile.
      const candidateId = state.candidate.profileId;
      const profile = config.profiles.find((p) => p.id === candidateId);
      if (profile === undefined) {
        // Its profile was deleted (D23): drop the candidate, never play it.
        state = withDeadline({ ...state, candidate: null });
        continue;
      }
      effects.push({ type: 'play', profileId: profile.id, playlistId: profile.playlistId });
      state = withDeadline({
        ...state,
        currentProfileId: profile.id,
        currentPlaylistId: profile.playlistId,
        candidate: null,
      });
    } else {
      break; // nothing is due after all (never expected): don't loop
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
      // The desktop (D48) counts as no app: a pending switch is dropped and the music stays.
      // focusedApp stays null too, so a config change can't map it to explorer.exe's profile.
      if (isDesktop(input)) return reevaluate({ ...next, focusedApp: null, focusedProfileId: null }, input.timestamp, config);
      const focusedApp = appKey(input.processName);
      const focusedProfileId = config.profileByApp.get(focusedApp) ?? null;
      return reevaluate({ ...next, focusedApp, focusedProfileId }, input.timestamp, config);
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
    case 'hold':
      // "Keep current music" (D31): a new hold replaces the old one. Any pending candidate is dropped.
      return withDeadline({
        ...state,
        hold: { until: input.durationMs === null ? null : input.timestamp + input.durationMs },
        candidate: null,
      });
    case 'release':
      if (state.hold === null) return state;
      return reevaluate({ ...state, hold: null }, input.timestamp, config);
    case 'playResult':
      // 'ok' changes nothing, and a late result for an older play is ignored.
      if (input.outcome === 'ok' || input.profileId !== state.currentProfileId) return state;
      if (input.outcome === 'overridden') {
        // The user's own music is playing: treat it like a manual override, and it isn't ours.
        return withDeadline({
          ...state,
          currentProfileId: null,
          currentPlaylistId: null,
          pausedUntil: input.timestamp + config.manualOverrideMs,
          candidate: null,
        });
      }
      // Failed: nothing of ours is playing. No retry now; the next linked focus starts a fresh dwell.
      return withDeadline({ ...state, currentProfileId: null, currentPlaylistId: null });
    case 'configChanged':
      return applyConfigChange(state, input.timestamp, config, input.pauseDeltaMs ?? 0);
  }
}

/**
 * Profiles or settings were edited while running (D23). `config` is the new one. Nothing is ever
 * sent from here: the change takes effect through the normal dwell rules.
 * - The last focused app is mapped again: it may now be unlinked or belong to another profile.
 * - A pending candidate keeps its deadline only if that app still maps to the same profile.
 * - The playing profile is forgotten (currentProfileId = null) if it was deleted or its playlist
 *   changed, so focusing its app plays the new playlist after the enter dwell. What's playing in
 *   Spotify is left alone.
 * - New dwell times apply from the next dwell; existing deadlines are kept.
 * - A running manual-override pause gets the new length (D58): its end moves by `pauseDeltaMs`. If
 *   that has already passed, the pause is due now.
 */
function applyConfigChange(state: State, now: number, config: Config, pauseDeltaMs: number): State {
  const current = config.profiles.find((p) => p.id === state.currentProfileId);
  const keepCurrent = current !== undefined && current.playlistId === state.currentPlaylistId;
  const focusedProfileId = state.focusedApp === null ? null : (config.profileByApp.get(state.focusedApp) ?? null);
  return reevaluate(
    {
      ...state,
      currentProfileId: keepCurrent ? state.currentProfileId : null,
      currentPlaylistId: keepCurrent ? state.currentPlaylistId : null,
      focusedProfileId,
      pausedUntil: state.pausedUntil === null ? null : Math.max(now, state.pausedUntil + pauseDeltaMs),
    },
    now,
    config,
  );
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
  if (state.pausedUntil !== null || state.hold !== null || focused === null || focused === state.currentProfileId) {
    // Paused, held, unlinked app, or back on the playing profile: no candidate.
    return withDeadline({ ...state, candidate: null });
  }
  if (state.candidate?.profileId === focused) {
    return withDeadline(state); // same candidate profile: keep its timer running
  }
  const dwell = state.currentProfileId === null ? config.enterDwellMs : config.leaveDwellMs;
  return withDeadline({ ...state, candidate: { profileId: focused, deadline: now + dwell } });
}

/**
 * Recompute nextDeadline: the earliest of the pause end, the hold end and the dwell end.
 * A locked dwell has none.
 */
function withDeadline(state: State): State {
  const dwellDeadline = state.lockedSince === null ? (state.candidate?.deadline ?? null) : null;
  const deadlines = [state.pausedUntil, state.hold?.until ?? null, dwellDeadline].filter((d): d is number => d !== null);
  return { ...state, nextDeadline: deadlines.length === 0 ? null : Math.min(...deadlines) };
}
