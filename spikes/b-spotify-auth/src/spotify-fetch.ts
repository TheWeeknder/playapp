import { refreshTokens } from './auth.js';
import { callCounts } from './call-counter.js';
import { API_URL } from './env.js';
import { mapSpotifyError, parseRetryAfter, QuotaExceededError } from './errors.js';
import { loadTokens } from './token-store.js';

/**
 * The one way to call the Web API. Adds the bearer token, handles empty bodies (204),
 * refreshes once on 401, waits once on 429 (never loops), and maps failures to readable errors.
 * Returns the parsed JSON, or null for an empty body.
 */
export async function spotifyFetch(method: 'GET' | 'PUT', path: string, body?: unknown): Promise<unknown> {
  let tokens = loadTokens();
  let refreshed = false;
  let waitedFor429 = false;

  for (;;) {
    callCounts.api++;
    const response = await fetch(`${API_URL}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${tokens.accessToken}`,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();

    if (response.status === 401 && !refreshed) {
      console.log(`401 on ${method} ${path}: refreshing the access token and retrying once.`);
      refreshed = true;
      tokens = await refreshTokens(tokens);
      continue;
    }

    if (response.status === 429) {
      const waitSeconds = parseRetryAfter(response.headers.get('Retry-After'));
      const error = mapSpotifyError(429, text, waitSeconds);
      console.log(`429 on ${method} ${path}: Retry-After ${waitSeconds} s${error.reason ? ` (${error.reason})` : ''}.`);
      if (error instanceof QuotaExceededError || waitedFor429) throw error;
      waitedFor429 = true;
      await new Promise((resolve) => setTimeout(resolve, waitSeconds * 1000));
      continue;
    }

    if (!response.ok) throw mapSpotifyError(response.status, text);
    if (text === '') return null; // e.g. 204 No Content
    try {
      return JSON.parse(text);
    } catch {
      return text; // a success body that isn't JSON: return it as is so the spike can show it
    }
  }
}
