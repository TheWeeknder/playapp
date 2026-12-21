import { initialState, step } from './step.js';
import type { Config, Effect, Input, PlayOutcome } from './types.js';

export type TimerHandle = unknown;

/** The clock and timers, injected so tests can use a fake one. The real app passes Node's. */
export interface Scheduler {
  now(): number;
  setTimeout(fn: () => void, ms: number): TimerHandle;
  clearTimeout(handle: TimerHandle): void;
}

/**
 * Thin runtime wrapper around step(): stamps each input with scheduler.now(), keeps the state,
 * forwards effects, and keeps exactly one timer armed for state.nextDeadline.
 */
export class Switcher {
  private state = initialState();
  private timer: TimerHandle | undefined;
  private disposed = false;
  private config: Config;
  private readonly scheduler: Scheduler;
  private readonly onEffect: (effect: Effect) => void;

  constructor(config: Config, scheduler: Scheduler, onEffect: (effect: Effect) => void) {
    this.config = config;
    this.scheduler = scheduler;
    this.onEffect = onEffect;
  }

  focus(processName: string, title: string): void {
    this.send({ kind: 'focus', processName, title, timestamp: this.scheduler.now() });
  }

  noFocus(): void {
    this.send({ kind: 'none', timestamp: this.scheduler.now() });
  }

  manualOverride(): void {
    this.send({ kind: 'manualOverride', timestamp: this.scheduler.now() });
  }

  resumeAuto(): void {
    this.send({ kind: 'resumeAuto', timestamp: this.scheduler.now() });
  }

  /** Profiles or settings changed while running: switch to `config` and apply the D23 rule. */
  updateConfig(config: Config): void {
    if (this.disposed) return;
    this.config = config;
    this.send({ kind: 'configChanged', timestamp: this.scheduler.now() });
  }

  /** Report what the music provider did with a play effect. */
  playResult(profileId: string, outcome: PlayOutcome): void {
    this.send({ kind: 'playResult', profileId, outcome, timestamp: this.scheduler.now() });
  }

  /** Cancels the pending timer. Later calls are ignored. */
  dispose(): void {
    this.disposed = true;
    this.clearTimer();
  }

  private send(input: Input): void {
    if (this.disposed) return;
    const result = step(this.state, input, this.config);
    this.state = result.state;
    this.armTimer();
    for (const effect of result.effects) this.onEffect(effect);
  }

  /** One timer at most: for the next deadline, if there is one. */
  private armTimer(): void {
    this.clearTimer();
    const deadline = this.state.nextDeadline;
    if (deadline === null) return;
    const delay = Math.max(0, deadline - this.scheduler.now());
    this.timer = this.scheduler.setTimeout(() => {
      this.timer = undefined;
      this.send({ kind: 'tick', timestamp: this.scheduler.now() });
    }, delay);
  }

  private clearTimer(): void {
    if (this.timer !== undefined) {
      this.scheduler.clearTimeout(this.timer);
      this.timer = undefined;
    }
  }
}
