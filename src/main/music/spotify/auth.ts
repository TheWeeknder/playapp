import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Scheduler } from '../../core/switcher.js';
import { challengeFromVerifier, generateState, generateVerifier, isValidState } from './pkce.js';
import type { Tokens, TokenStore } from './tokens.js';

const ACCOUNTS_URL = 'https://accounts.spotify.com';
const SCOPES = 'playlist-read-private user-read-playback-state user-modify-playback-state';
const REDIRECT_HOST = '127.0.0.1'; // never "localhost" (Spotify rejects it)
const REDIRECT_PATH = '/callback'; // any loopback port is accepted with PKCE if the path matches
const LOGIN_TIMEOUT_MS = 5 * 60_000;
const REFRESH_EARLY_MS = 60_000; // refresh a bit before expiry, which saves a wasted 401 call

/** Thrown when there are no tokens, or Spotify rejected the refresh token. */
export class SignedOutError extends Error {}

/** What the API helper needs from auth. */
export interface TokenSource {
  isSignedIn(): boolean;
  accessToken(): Promise<string>;
  refresh(): Promise<string>;
}

export type AuthDeps = {
  clientId: string;
  store: TokenStore;
  openUrl: (url: string) => Promise<void>;
  fetch: typeof fetch;
  scheduler: Scheduler;
  log: (message: string) => void;
};

/** Authorization Code with PKCE (S256): system browser + loopback redirect. No client secret. */
export class SpotifyAuth implements TokenSource {
  private readonly deps: AuthDeps;
  tokenRequests = 0;

  constructor(deps: AuthDeps) {
    this.deps = deps;
  }

  isSignedIn(): boolean {
    return this.deps.store.load() !== null;
  }

  /**
   * Deletes the saved tokens on this PC (D33). Spotify has no revoke call for this flow, so the
   * app stays approved in the Spotify account until the user removes its access there.
   */
  async signOut(): Promise<void> {
    await this.deps.store.clear();
  }

  /** A valid access token, refreshed first if it expires within a minute. */
  async accessToken(): Promise<string> {
    const tokens = this.deps.store.load();
    if (tokens === null) throw new SignedOutError('Not signed in to Spotify.');
    if (tokens.expiresAt - this.deps.scheduler.now() > REFRESH_EARLY_MS) return tokens.accessToken;
    return this.refresh();
  }

  /** New access token. Spotify may also rotate the refresh token: if so, keep the new one. */
  async refresh(): Promise<string> {
    const current = this.deps.store.load();
    if (current === null) throw new SignedOutError('Not signed in to Spotify.');
    const json = await this.tokenRequest({
      grant_type: 'refresh_token',
      refresh_token: current.refreshToken,
      client_id: this.deps.clientId,
    });
    const tokens = this.toTokens(json, current.refreshToken);
    await this.deps.store.save(tokens);
    return tokens.accessToken;
  }

  /** Opens the browser, waits for the callback on 127.0.0.1 (a free port), and saves the tokens. */
  async login(): Promise<void> {
    const verifier = generateVerifier();
    const state = generateState();
    const server = await listen();
    const { port } = server.address() as AddressInfo;
    const redirectUri = `http://${REDIRECT_HOST}:${port}${REDIRECT_PATH}`;

    const url = new URL('/authorize', ACCOUNTS_URL);
    url.search = new URLSearchParams({
      client_id: this.deps.clientId,
      response_type: 'code',
      redirect_uri: redirectUri,
      state,
      scope: SCOPES,
      code_challenge_method: 'S256',
      code_challenge: challengeFromVerifier(verifier),
    }).toString();

    let code: string;
    try {
      this.deps.log(`sign in: waiting for Spotify on port ${port}`);
      await this.deps.openUrl(url.toString());
      code = await this.waitForCallback(server, state);
    } finally {
      server.closeAllConnections();
      server.close();
    }

    const json = await this.tokenRequest({
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri, // must equal the one sent to /authorize
      client_id: this.deps.clientId,
      code_verifier: verifier,
    });
    await this.deps.store.save(this.toTokens(json));
  }

  /** Resolves with the authorization code once Spotify redirects back; checks `error` and `state`. */
  private waitForCallback(server: Server, expectedState: string): Promise<string> {
    const { scheduler } = this.deps;
    return new Promise((resolve, reject) => {
      const timer = scheduler.setTimeout(
        () => reject(new Error('Sign-in timed out after 5 minutes.')),
        LOGIN_TIMEOUT_MS,
      );

      server.on('request', (req, res) => {
        const url = new URL(req.url ?? '/', `http://${REDIRECT_HOST}`);
        if (url.pathname !== REDIRECT_PATH) {
          res.writeHead(404).end();
          return;
        }
        const error = url.searchParams.get('error');
        const code = url.searchParams.get('code');
        let failure: string | null = null;
        if (error !== null) failure = `Spotify returned error "${error}".`;
        else if (!isValidState(expectedState, url.searchParams.get('state'))) failure = 'State mismatch: sign-in aborted.';
        else if (code === null) failure = 'No authorization code in the callback.';

        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(page(failure === null ? 'Signed in to playapp. You can close this tab.' : 'Sign-in failed. You can close this tab.'));

        scheduler.clearTimeout(timer);
        if (failure !== null) reject(new Error(failure));
        else resolve(code as string);
      });
    });
  }

  /** POSTs a form to the token endpoint. Errors include Spotify's `error` code, never the tokens. */
  private async tokenRequest(params: Record<string, string>): Promise<TokenResponse> {
    this.tokenRequests++;
    const response = await this.deps.fetch(`${ACCOUNTS_URL}/api/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(params),
    });
    const json = (await response.json().catch(() => ({}))) as Partial<TokenResponse> & { error?: string };

    if (!response.ok) {
      if (json.error === 'invalid_grant' && params['grant_type'] === 'refresh_token') {
        await this.deps.store.clear();
        throw new SignedOutError('Spotify rejected the saved sign-in (invalid_grant). Sign in again.');
      }
      throw new Error(`Token request failed: ${response.status} ${json.error ?? ''}`.trim());
    }
    if (typeof json.access_token !== 'string' || typeof json.expires_in !== 'number') {
      throw new Error('Token response is missing access_token or expires_in.');
    }
    return json as TokenResponse;
  }

  private toTokens(json: TokenResponse, previousRefreshToken?: string): Tokens {
    const refreshToken = json.refresh_token ?? previousRefreshToken;
    if (refreshToken === undefined) throw new Error('Token response has no refresh_token.');
    return {
      accessToken: json.access_token,
      refreshToken,
      expiresAt: this.deps.scheduler.now() + json.expires_in * 1000,
      scope: json.scope,
    };
  }
}

type TokenResponse = {
  access_token: string;
  scope: string;
  expires_in: number;
  refresh_token?: string;
};

function listen(): Promise<Server> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, REDIRECT_HOST, () => resolve(server)); // 0 = any free port
  });
}

function page(message: string): string {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>playapp</title></head><body style="font-family:sans-serif;padding:2rem"><p>${message}</p></body></html>`;
}
