/**
 * Readable errors for Spotify API failures (from Spike B).
 * Spotify's docs don't list NO_ACTIVE_DEVICE / PREMIUM_REQUIRED, but Spike B tests D and J saw both.
 * When `reason` is missing, the message falls back to a hint based on the status code.
 */
export class SpotifyApiError extends Error {
  constructor(
    readonly status: number,
    readonly reason: string | undefined,
    message: string,
  ) {
    super(message);
    this.name = new.target.name;
  }
}
export class NoActiveDeviceError extends SpotifyApiError {}
export class PremiumRequiredError extends SpotifyApiError {}
export class NotAllowlistedError extends SpotifyApiError {}
/** 403 "Restriction violated": the action isn't allowed in the player's current state. */
export class RestrictedError extends SpotifyApiError {}
export class RateLimitedError extends SpotifyApiError {}
export class QuotaExceededError extends SpotifyApiError {
  constructor(
    readonly retryAfterSeconds: number,
    message: string,
  ) {
    super(429, 'QUOTA_EXCEEDED', message);
  }
}

/** Maps a failed response (status + raw body text) to an error class with a readable message. */
export function mapSpotifyError(status: number, bodyText: string, retryAfterSeconds = 1): SpotifyApiError {
  const { message, reason } = parseErrorBody(bodyText);

  if (status === 404 && reason === 'NO_ACTIVE_DEVICE') {
    return new NoActiveDeviceError(status, reason, 'No active Spotify device. Open the Spotify app.');
  }
  if (status === 403 && reason === 'PREMIUM_REQUIRED') {
    return new PremiumRequiredError(status, reason, 'Playback needs Spotify Premium.');
  }
  if (status === 403 && /not (be )?registered/i.test(message)) {
    return new NotAllowlistedError(
      status,
      reason,
      `This Spotify account isn't allowlisted for the app (Dashboard → User Management). Spotify said: "${message}"`,
    );
  }
  if (status === 403 && /restriction violated/i.test(message)) {
    return new RestrictedError(status, reason, `Not allowed right now. Spotify said: "${message}"`);
  }
  if (status === 429 && reason === 'QUOTA_EXCEEDED') {
    return new QuotaExceededError(
      retryAfterSeconds,
      `Quota exceeded. Spotify says to wait ${retryAfterSeconds} s; not waiting.`,
    );
  }
  if (status === 429) {
    return new RateLimitedError(status, reason, `Rate limited (429). Retry-After: ${retryAfterSeconds} s.`);
  }
  const label = reason ?? statusHint(status);
  const labelText = label === undefined ? '' : ` (${label})`;
  return new SpotifyApiError(status, reason, `Spotify API error ${status}${labelText}: ${message || 'no message'}`);
}

/** A short explanation for a status code, used when Spotify sends no `reason`. */
function statusHint(status: number): string | undefined {
  if (status === 401) return 'not signed in or token rejected';
  if (status === 403) return 'forbidden';
  if (status === 404) return 'not found: the playlist or device may no longer exist';
  if (status >= 500) return 'Spotify server error';
  return undefined;
}

/** Retry-After is in seconds. Spotify's docs default to 1 s when it's missing. */
export function parseRetryAfter(header: string | null): number {
  const seconds = Number(header);
  return header !== null && Number.isFinite(seconds) && seconds >= 0 ? seconds : 1;
}

/** Spotify errors look like {"error":{"status":403,"message":"...","reason":"..."}}, but some are plain text. */
function parseErrorBody(bodyText: string): { message: string; reason: string | undefined } {
  try {
    const json = JSON.parse(bodyText) as { error?: { message?: unknown; reason?: unknown } | string };
    if (typeof json.error === 'object' && json.error !== null) {
      return {
        message: typeof json.error.message === 'string' ? json.error.message : '',
        reason: typeof json.error.reason === 'string' ? json.error.reason : undefined,
      };
    }
    if (typeof json.error === 'string') return { message: json.error, reason: undefined };
  } catch {
    // not JSON: use the raw text below
  }
  return { message: bodyText.trim(), reason: undefined };
}
