/** The Spotify tokens playapp keeps. Never log them. */
export type Tokens = {
  accessToken: string;
  refreshToken: string;
  expiresAt: number; // ms since epoch
  scope: string;
};

/** Where tokens live. The app uses safeStorage; tests use memory. load() reads a cached copy. */
export interface TokenStore {
  load(): Tokens | null;
  save(tokens: Tokens): Promise<void>;
  clear(): Promise<void>;
}

/** In-memory store, for tests. */
export class MemoryTokenStore implements TokenStore {
  private tokens: Tokens | null;

  constructor(tokens: Tokens | null = null) {
    this.tokens = tokens;
  }

  load(): Tokens | null {
    return this.tokens;
  }

  async save(tokens: Tokens): Promise<void> {
    this.tokens = tokens;
  }

  async clear(): Promise<void> {
    this.tokens = null;
  }
}
