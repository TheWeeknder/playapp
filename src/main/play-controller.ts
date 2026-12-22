import type { Effect, PlayOutcome } from './core/types.js';
import type { MusicProvider, PlayResult } from './music/music-provider.js';

/**
 * Runs the core's play effects on the music provider, one at a time, and reports each result
 * back to the core (playResult) and to the tray (status text). The tray shows the profile's name
 * (`nameOf`); the log only ever gets the profile id, never names.
 */
export class PlayController {
  private chain: Promise<void> = Promise.resolve();
  private forceNext = false;
  private overridden = false;
  private readonly provider: MusicProvider;
  private readonly report: (profileId: string, outcome: PlayOutcome) => void;
  private readonly onStatus: (text: string) => void;
  private readonly log: (message: string) => void;
  private readonly nameOf: (profileId: string) => string;
  private readonly onPlayed: (profileId: string, result: PlayResult) => void;

  constructor(
    provider: MusicProvider,
    report: (profileId: string, outcome: PlayOutcome) => void,
    onStatus: (text: string) => void,
    log: (message: string) => void,
    nameOf: (profileId: string) => string = (profileId) => profileId,
    /** After each automatic play (not a test play): the switch notification (D45). */
    onPlayed: (profileId: string, result: PlayResult) => void = () => {},
  ) {
    this.provider = provider;
    this.report = report;
    this.onStatus = onStatus;
    this.log = log;
    this.nameOf = nameOf;
    this.onPlayed = onPlayed;
  }

  /** Queue a play effect. The returned promise settles when this play has finished. */
  handle(effect: Effect): Promise<void> {
    this.chain = this.chain.then(() => this.run(effect));
    return this.chain;
  }

  /** "Resume auto-switching": only after an override. The next play then skips the override check. */
  resume(): boolean {
    if (!this.overridden) return false;
    this.overridden = false;
    this.forceNext = true;
    this.onStatus('Idle');
    return true;
  }

  /**
   * The manual-override pause ran out by itself (D49): "Paused by you" is cleared. Unlike Resume,
   * the next play still checks for an override, so the user's own music is left alone (D17).
   */
  pauseOver(): void {
    if (!this.overridden) return;
    this.overridden = false;
    this.onStatus('Idle');
  }

  /**
   * "Keep current music" ended. The user may have picked other music meanwhile, which is expected,
   * so the next play skips the override check (like Resume).
   */
  allowSwitching(): void {
    this.overridden = false;
    this.forceNext = true;
  }

  /**
   * "Test playback" in the settings window (D15: Premium can only be found out by playing).
   * Plays `playlistUri` now, skipping the override check (the user asked for it), queued with the
   * automatic plays. The result goes to the tray and back to the caller, not to the core.
   */
  test(profileId: string, playlistUri: string): Promise<PlayResult> {
    const run = this.chain.then(async (): Promise<PlayResult> => {
      let result: PlayResult;
      try {
        result = await this.provider.play(playlistUri, { force: true });
      } catch (error) {
        result = { outcome: 'failed', reason: 'error', message: String(error) };
      }
      const detail = result.outcome === 'failed' ? ` (${result.reason}: ${result.message})` : '';
      this.log(`test play ${profileId}: ${result.outcome}${detail}`);
      this.onStatus(statusFor(this.nameOf(profileId), result));
      return result;
    });
    this.chain = run.then(() => undefined);
    return run;
  }

  private async run(effect: Effect): Promise<void> {
    const force = this.forceNext;
    this.forceNext = false;
    let result: PlayResult;
    try {
      result = await this.provider.play(effect.playlistId, { force });
    } catch (error) {
      result = { outcome: 'failed', reason: 'error', message: String(error) };
    }
    this.overridden = result.outcome === 'overridden';
    const detail = result.outcome === 'failed' ? ` (${result.reason}: ${result.message})` : '';
    this.log(`play ${effect.profileId}: ${result.outcome}${detail}`);
    this.report(effect.profileId, result.outcome);
    this.onStatus(statusFor(this.nameOf(effect.profileId), result));
    this.onPlayed(effect.profileId, result);
  }
}

/** The tray's status line for a play result. `profileName` is shown, never logged. */
export function statusFor(profileName: string, result: PlayResult): string {
  if (result.outcome === 'ok') return `Playing: ${profileName}`;
  if (result.outcome === 'overridden') return 'Paused by you';
  switch (result.reason) {
    case 'signedOut':
      return 'Signed out';
    case 'spotifyNotOpen':
      return 'Spotify not open';
    case 'premiumRequired':
      return 'Premium required';
    case 'notAllowlisted':
      return 'Account not allowlisted';
    case 'notAllowedNow':
      return 'Not allowed right now';
    case 'error':
      return 'Error (see log)';
  }
}
