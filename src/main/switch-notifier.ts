import type { MetaRepository } from './data/repositories.js';
import type { FailReason, PlayResult } from './music/music-provider.js';

/** A Windows notification's text. Names are shown, never logged or stored by playapp (D45). */
export type Notice = { title: string; body: string };

const PROBLEMS: Record<FailReason, string> = {
  signedOut: 'Sign in to Spotify in playapp.',
  spotifyNotOpen: "Spotify isn't open. Open the Spotify app on this PC.",
  premiumRequired: 'Spotify only lets apps start music for Premium accounts.',
  notAllowlisted: "This Spotify account isn't allowed to use playapp yet.",
  notAllowedNow: "Spotify didn't allow it right now. playapp will try again on your next switch.",
  error: 'Details are in playapp.log.',
};

/** The notification for an automatic play. 'overridden' paused switching for `pauseMinutes` (D49). */
export function switchNotice(
  result: PlayResult,
  profile: { name: string; playlistName: string | null },
  pauseMinutes: number,
): Notice {
  if (result.outcome === 'overridden') {
    const minutes = `${pauseMinutes} minute${pauseMinutes === 1 ? '' : 's'}`;
    return {
      title: 'You paused/changed the music.',
      body: `playapp will now pause switching for ${minutes}. Click here to resume or extend pause in settings.`,
    };
  }
  if (result.outcome === 'failed') return { title: "The playlist didn't start", body: PROBLEMS[result.reason] };
  return {
    title: `Now playing: ${profile.playlistName ?? `${profile.name}'s playlist`}`,
    body: `For your ${profile.name} apps`,
  };
}

/** The manual-override pause ran out by itself (D49). */
export function pauseOverNotice(): Notice {
  return { title: 'Switching again', body: 'playapp will follow your apps again.' };
}

type NotifierDeps = {
  isOn: () => boolean;
  /** The manual-override pause length, in minutes. */
  pauseMinutes: () => number;
  show: (notice: Notice) => void;
  log: (message: string) => void;
};

/**
 * Shows a notification after each automatic play (D45) and when the manual-override pause runs
 * out (D49), while the setting is on. The same problem shows once in a row, until a play works,
 * so a closed Spotify doesn't pop up on every app switch. Logs only the kind of notification.
 */
export class SwitchNotifier {
  private lastProblem: FailReason | null = null;
  private readonly deps: NotifierDeps;

  constructor(deps: NotifierDeps) {
    this.deps = deps;
  }

  played(result: PlayResult, profile: { name: string; playlistName: string | null }): void {
    const problem = result.outcome === 'failed' ? result.reason : null;
    const repeated = problem !== null && problem === this.lastProblem;
    if (result.outcome !== 'overridden') this.lastProblem = problem;
    if (repeated || !this.deps.isOn()) return;
    this.deps.show(switchNotice(result, profile, this.deps.pauseMinutes()));
    if (result.outcome === 'overridden') this.deps.log('notify: paused');
    else this.deps.log(problem === null ? 'notify: switch' : `notify: problem (${problem})`);
  }

  /** The manual-override pause ran out by itself (not a Resume by the user). */
  pauseOver(): void {
    if (!this.deps.isOn()) return;
    this.deps.show(pauseOverNotice());
    this.deps.log('notify: switching again');
  }
}

const KEY = 'notifySwitches';

/** "Show a notification when playapp switches or pauses": on unless turned off, kept in the meta table. */
export class NotifySetting {
  private readonly meta: MetaRepository;

  constructor(meta: MetaRepository) {
    this.meta = meta;
  }

  isOn(): boolean {
    return this.meta.get(KEY) !== 'off';
  }

  set(on: boolean): boolean {
    this.meta.set(KEY, on ? 'on' : 'off');
    return on;
  }
}
