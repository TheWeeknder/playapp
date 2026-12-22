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

/** The notification for an automatic play, or null when there is nothing to say ("Paused by you"). */
export function switchNotice(result: PlayResult, profile: { name: string; playlistName: string | null }): Notice | null {
  if (result.outcome === 'overridden') return null;
  if (result.outcome === 'failed') return { title: "The playlist didn't start", body: PROBLEMS[result.reason] };
  return {
    title: `Now playing: ${profile.playlistName ?? `${profile.name}'s playlist`}`,
    body: `For your ${profile.name} apps`,
  };
}

type NotifierDeps = {
  isOn: () => boolean;
  show: (notice: Notice) => void;
  log: (message: string) => void;
};

/**
 * Shows a notification after each automatic play (D45), while the setting is on. The same
 * problem shows once in a row, until a play works, so a closed Spotify doesn't pop up on every
 * app switch. Logs only the kind of notification.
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
    const notice = switchNotice(result, profile);
    if (notice === null || repeated || !this.deps.isOn()) return;
    this.deps.show(notice);
    this.deps.log(problem === null ? 'notify: switch' : `notify: problem (${problem})`);
  }
}

const KEY = 'notifySwitches';

/** "Show a notification when the playlist changes": on unless turned off, kept in the meta table. */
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
