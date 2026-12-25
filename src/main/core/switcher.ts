import { isDesktop, isNeutral } from './neutral.js';
import { initialState, step } from './step.js';
import type { Config, Effect, Hold, Input, PlayOutcome } from './types.js';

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
  private readonly onHoldChanged: (hold: Hold | null) => void;
  private readonly onPauseOver: () => void;

  /**
   * `onHoldChanged` hears every change of "Keep current music", including its timer running out.
   * `onPauseOver` hears the manual-override pause running out by itself, not a resumeAuto (D49).
   */
  constructor(
    config: Config,
    scheduler: Scheduler,
    onEffect: (effect: Effect) => void,
    onHoldChanged: (hold: Hold | null) => void = () => {},
    onPauseOver: () => void = () => {},
  ) {
    this.config = config;
    this.scheduler = scheduler;
    this.onEffect = onEffect;
    this.onHoldChanged = onHoldChanged;
    this.onPauseOver = onPauseOver;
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

  /** "Keep current music" (D31) for `durationMs`, or until release() when null. */
  hold(durationMs: number | null): void {
    this.send({ kind: 'hold', durationMs, timestamp: this.scheduler.now() });
  }

  /** Ends "Keep current music". Returns whether it was on. */
  release(): boolean {
    if (this.disposed || this.state.hold === null) return false;
    this.send({ kind: 'release', timestamp: this.scheduler.now() });
    return true;
  }

  holdState(): Hold | null {
    return this.state.hold;
  }

  /** When the manual-override pause ends (scheduler time), or null when not paused (D50). */
  pausedUntil(): number | null {
    return this.state.pausedUntil;
  }

  /** The profile whose playlist was last started, or null (D42). */
  currentProfileId(): string | null {
    return this.state.currentProfileId;
  }

  /**
   * How the log marks this focus, by the current config: 'ignored' for a neutral window,
   * 'desktop' for the desktop (D48), else null. Never the title itself.
   */
  focusMark(processName: string, title: string): 'ignored' | 'desktop' | null {
    const input = { kind: 'focus' as const, processName, title, timestamp: this.scheduler.now() };
    if (isNeutral(input, this.config)) return 'ignored';
    return isDesktop(input) ? 'desktop' : null;
  }

  /** Profiles or settings changed while running: switch to `config` and apply the D23 rule. */
  updateConfig(config: Config): void {
    if (this.disposed) return;
    const pauseDeltaMs = config.manualOverrideMs - this.config.manualOverrideMs;
    this.config = config;
    this.send({ kind: 'configChanged', pauseDeltaMs, timestamp: this.scheduler.now() });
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
    const holdBefore = this.state.hold;
    const pausedBefore = this.state.pausedUntil !== null;
    this.state = result.state;
    this.armTimer();
    if (this.state.hold !== holdBefore) this.onHoldChanged(this.state.hold);
    if (pausedBefore && this.state.pausedUntil === null && input.kind !== 'resumeAuto') this.onPauseOver();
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
