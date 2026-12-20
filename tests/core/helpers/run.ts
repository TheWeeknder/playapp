import { expect } from 'vitest';
import { initialState, step } from '../../../src/main/core/step.js';
import type { Config, Effect, Input, State } from '../../../src/main/core/types.js';

/** Feeds inputs to step() one by one; returns the final state and every effect with the input time. */
export function run(config: Config, inputs: Input[], state: State = initialState()) {
  const effects: (Effect & { at: number })[] = [];
  for (const input of inputs) {
    deepFreeze(state); // any mutation of the old state inside step() would throw
    const result = step(state, input, config);
    state = result.state;
    effects.push(...result.effects.map((e) => ({ ...e, at: input.timestamp })));
  }
  return { state, effects };
}

function deepFreeze(state: State): void {
  Object.freeze(state);
  if (state.candidate) Object.freeze(state.candidate);
}

export const tick =(timestamp: number): Input => ({ kind: 'tick', timestamp });

/**
 * A state where `app`'s profile is already playing: the app was focused long before t = 0
 * (from t = -100 000 ms, through its enter dwell). Checks that exactly one play happened.
 */
export function startPlaying(config: Config, app: string): State {
  const start = -100_000;
  const { state, effects } = run(config, [
    { kind: 'focus', processName: app, title: '<redacted>', timestamp: start },
    tick(start + config.enterDwellMs),
  ]);
  expect(effects).toHaveLength(1);
  return state;
}
