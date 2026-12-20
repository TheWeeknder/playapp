/** Why a play didn't happen. The tray turns this into its status line. */
export type FailReason =
  | 'signedOut'
  | 'spotifyNotOpen'
  | 'premiumRequired'
  | 'notAllowlisted'
  | 'notAllowedNow'
  | 'error';

export type PlayResult =
  | { outcome: 'ok' }
  | { outcome: 'overridden' } // the user's own music is playing or paused: nothing was sent
  | { outcome: 'failed'; reason: FailReason; message: string };

/** Something that can start a playlist. The core never talks to it directly; index.ts does. */
export interface MusicProvider {
  readonly name: string;
  /** `force` skips the manual-override check once (after "Resume auto-switching"). */
  play(playlistUri: string, options: { force: boolean }): Promise<PlayResult>;
}
