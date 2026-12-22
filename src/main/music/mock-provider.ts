import type { MusicProvider, PlaylistListResult, PlaylistSource, PlayResult } from './music-provider.js';

/** Fixed playlists so the settings window can be used and demoed without Spotify. */
export const MOCK_PLAYLISTS = [
  { uri: 'mock:focus', name: 'Focus (mock)', trackCount: 12 },
  { uri: 'mock:chill', name: 'Chill (mock)', trackCount: 30 },
  { uri: 'mock:energy', name: 'Energy (mock)', trackCount: null },
] as const;

/** Plays nothing: logs what would play. Used in tests and when there's no Spotify config. */
export class MockProvider implements MusicProvider, PlaylistSource {
  readonly name = 'mock';
  readonly played: string[] = [];
  private readonly log: (message: string) => void;

  constructor(log: (message: string) => void) {
    this.log = log;
  }

  async play(playlistUri: string, options: { force: boolean }): Promise<PlayResult> {
    this.played.push(playlistUri);
    this.log(`[mock] would play ${playlistUri}${options.force ? ' (forced)' : ''}`);
    return { outcome: 'ok' };
  }

  async listPlaylists(): Promise<PlaylistListResult> {
    return { ok: true, playlists: MOCK_PLAYLISTS.map((p) => ({ ...p, cover: null })) }; // no covers: placeholders show
  }

  async playlistLength(): Promise<number | null> {
    return null; // no lengths in mock mode
  }
}
