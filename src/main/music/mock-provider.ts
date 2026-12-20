import type { MusicProvider, PlayResult } from './music-provider.js';

/** Plays nothing: logs what would play. Used in tests and when there's no Spotify config. */
export class MockProvider implements MusicProvider {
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
}
