import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { callCounts } from './call-counter.js';
import {
  ACCOUNTS_URL,
  getClientId,
  REDIRECT_HOST,
  REDIRECT_PATH,
  REDIRECT_PORT,
  SCOPES,
} from './env.js';
import { openBrowser } from './open-browser.js';
import { challengeFromVerifier, generateState, generateVerifier, isValidState } from './pkce.js';
import { saveTokens, type Tokens } from './token-store.js';

const LOGIN_TIMEOUT_MS = 5 * 60_000;

/** Authorization Code with PKCE (S256): system browser + loopback redirect. No client secret. */
export async function login(): Promise<Tokens> {
  const clientId = getClientId();
  const verifier = generateVerifier();
  const state = generateState();

  const server = await listenWithFallback();
  const { port } = server.address() as AddressInfo;
  const redirectUri = `http://${REDIRECT_HOST}:${port}${REDIRECT_PATH}`;

  const authorizeUrl = new URL('/authorize', ACCOUNTS_URL);
  authorizeUrl.search = new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    redirect_uri: redirectUri,
    state,
    scope: SCOPES.join(' '),
    code_challenge_method: 'S256',
    code_challenge: challengeFromVerifier(verifier),
  }).toString();

  console.log(`Opening the browser. If it doesn't open, visit:\n${authorizeUrl}\n`);
  openBrowser(authorizeUrl.toString());

  let code: string;
  try {
    code = await waitForCallback(server, state);
  } finally {
    server.closeAllConnections();
    server.close();
  }

  const json = await tokenRequest({
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri, // must equal the one sent to /authorize
    client_id: clientId,
    code_verifier: verifier,
  });
  const tokens = toTokens(json);
  saveTokens(tokens);
  return tokens;
}

/** Gets a new access token. Spotify may also rotate the refresh token: if so, keep the new one. */
export async function refreshTokens(current: Tokens): Promise<Tokens> {
  const json = await tokenRequest({
    grant_type: 'refresh_token',
    refresh_token: current.refreshToken,
    client_id: getClientId(), // PKCE: client_id in the body, no secret
  });
  const tokens = toTokens(json, current.refreshToken);
  saveTokens(tokens);
  return tokens;
}

/** Listens on 127.0.0.1:8888, or on a free port if 8888 is busy (same /callback path). */
async function listenWithFallback(): Promise<Server> {
  try {
    return await listen(REDIRECT_PORT);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EADDRINUSE') throw error;
    console.log(`Port ${REDIRECT_PORT} is busy; using a free port with the same ${REDIRECT_PATH} path.`);
    return listen(0);
  }
}

function listen(port: number): Promise<Server> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(port, REDIRECT_HOST, () => resolve(server));
  });
}

/** Resolves with the authorization code once Spotify redirects back; checks `state` and `error`. */
function waitForCallback(server: Server, expectedState: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Login timed out after 5 minutes.')), LOGIN_TIMEOUT_MS);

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
      else if (!isValidState(expectedState, url.searchParams.get('state'))) failure = 'State mismatch: possible CSRF, login aborted.';
      else if (code === null) failure = 'No authorization code in the callback.';

      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(page(failure === null ? 'Logged in. You can close this tab.' : 'Login failed. You can close this tab and check the terminal.'));

      clearTimeout(timer);
      if (failure !== null) reject(new Error(failure));
      else resolve(code as string);
    });
  });
}

function page(message: string): string {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>playapp spike</title></head><body style="font-family:sans-serif;padding:2rem"><p>${message}</p></body></html>`;
}

type TokenResponse = {
  access_token: string;
  token_type: string;
  scope: string;
  expires_in: number;
  refresh_token?: string;
};

/** POSTs a form to the token endpoint. Errors include Spotify's `error` code, never the tokens. */
async function tokenRequest(params: Record<string, string>): Promise<TokenResponse> {
  callCounts.token++;
  const response = await fetch(`${ACCOUNTS_URL}/api/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params),
  });
  const json = (await response.json().catch(() => ({}))) as Partial<TokenResponse> & {
    error?: string;
    error_description?: string;
  };

  if (!response.ok) {
    if (json.error === 'invalid_grant' && params['grant_type'] === 'refresh_token') {
      throw new Error('Refresh token rejected (invalid_grant). Run login again.');
    }
    throw new Error(`Token request failed: ${response.status} ${json.error ?? ''} ${json.error_description ?? ''}`.trim());
  }
  if (typeof json.access_token !== 'string' || typeof json.expires_in !== 'number') {
    throw new Error('Token response is missing access_token or expires_in.');
  }
  return json as TokenResponse;
}

function toTokens(json: TokenResponse, previousRefreshToken?: string): Tokens {
  const refreshToken = json.refresh_token ?? previousRefreshToken;
  if (refreshToken === undefined) throw new Error('Token response has no refresh_token.');
  return {
    accessToken: json.access_token,
    refreshToken,
    expiresAt: Date.now() + json.expires_in * 1000,
    scope: json.scope,
  };
}
