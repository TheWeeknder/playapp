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

/**
 * A playlist the user can pick in the settings window. `name` is display only: never log it.
 * `cover` is a temporary Spotify image URL (D41): it stays in the main process, never stored or logged.
 */
export type PlaylistChoice = { uri: string; name: string; trackCount: number | null; cover: string | null };

export type PlaylistListResult =
  | { ok: true; playlists: PlaylistChoice[] }
  | { ok: false; reason: FailReason; message: string };

/** The user's playlists, for the playlist picker. */
export interface PlaylistSource {
  listPlaylists(): Promise<PlaylistListResult>;
  /** Total length in ms (D44), or null when unknown. */
  playlistLength(uri: string): Promise<number | null>;
}

/** Something that can start a playlist. The core never talks to it directly; index.ts does. */
export interface MusicProvider {
  readonly name: string;
  /** `force` skips the manual-override check once (after "Resume auto-switching"). */
  play(playlistUri: string, options: { force: boolean }): Promise<PlayResult>;
}
