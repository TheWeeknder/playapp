/** The Spotify tokens playapp keeps. Never log them. */
export type Tokens = {
  accessToken: string;
  refreshToken: string;
  expiresAt: number; // ms since epoch
  scope: string;
};

/** Where tokens live. The app uses safeStorage; tests use memory. */
export interface TokenStore {
  load(): Tokens | null;
  save(tokens: Tokens): void;
  clear(): void;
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

  save(tokens: Tokens): void {
    this.tokens = tokens;
  }

  clear(): void {
    this.tokens = null;
  }
}
