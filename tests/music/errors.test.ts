import { describe, expect, it } from 'vitest';
import {
  mapSpotifyError,
  NoActiveDeviceError,
  NotAllowlistedError,
  parseRetryAfter,
  PremiumRequiredError,
  QuotaExceededError,
  RestrictedError,
  RateLimitedError,
  SpotifyApiError,
} from '../../src/main/music/spotify/errors.js';

// Fake response bodies; no network.
const body = (status: number, message: string, reason?: string) =>
  JSON.stringify({ error: { status, message, ...(reason === undefined ? {} : { reason }) } });

describe('mapSpotifyError', () => {
  it('404 NO_ACTIVE_DEVICE -> NoActiveDeviceError ("open Spotify")', () => {
    const error = mapSpotifyError(404, body(404, 'Player command failed: No active device found', 'NO_ACTIVE_DEVICE'));
    expect(error).toBeInstanceOf(NoActiveDeviceError);
    expect(error.message).toMatch(/Open the Spotify app/);
  });

  it('403 PREMIUM_REQUIRED -> PremiumRequiredError', () => {
    const error = mapSpotifyError(403, body(403, 'Player command failed: Premium required', 'PREMIUM_REQUIRED'));
    expect(error).toBeInstanceOf(PremiumRequiredError);
  });

  it('403 for a user who is not allowlisted (JSON body) -> NotAllowlistedError', () => {
    const error = mapSpotifyError(403, body(403, 'Check settings on developer.spotify.com/dashboard, the user may not be registered.'));
    expect(error).toBeInstanceOf(NotAllowlistedError);
    expect(error.message).toMatch(/User Management/);
  });

  it('403 for a user who is not allowlisted (plain-text body) -> NotAllowlistedError', () => {
    expect(mapSpotifyError(403, 'User not registered in the Developer Dashboard')).toBeInstanceOf(NotAllowlistedError);
  });

  it('other 403s stay generic, with status and Spotify\'s message', () => {
    const error = mapSpotifyError(403, body(403, 'Insufficient client scope'));
    expect(error.constructor).toBe(SpotifyApiError);
    expect(error.message).toBe('Spotify API error 403 (forbidden): Insufficient client scope');
  });

  it('429 QUOTA_EXCEEDED -> QuotaExceededError with the wait time', () => {
    const error = mapSpotifyError(429, body(429, 'Too many requests', 'QUOTA_EXCEEDED'), 7200);
    expect(error).toBeInstanceOf(QuotaExceededError);
    expect((error as QuotaExceededError).retryAfterSeconds).toBe(7200);
  });

  it('429 without a reason -> RateLimitedError', () => {
    expect(mapSpotifyError(429, body(429, 'Too many requests'), 3)).toBeInstanceOf(RateLimitedError);
  });

  it('anything else -> SpotifyApiError with status, reason and message', () => {
    const error = mapSpotifyError(400, body(400, 'invalid id', 'SOME_REASON'));
    expect(error.status).toBe(400);
    expect(error.reason).toBe('SOME_REASON');
    expect(error.message).toBe('Spotify API error 400 (SOME_REASON): invalid id');
  });

  it('handles non-JSON and empty bodies', () => {
    expect(mapSpotifyError(502, 'Bad gateway').message).toBe('Spotify API error 502 (Spotify server error): Bad gateway');
    expect(mapSpotifyError(500, '').message).toBe('Spotify API error 500 (Spotify server error): no message');
  });
});

describe('mapSpotifyError: skeleton additions', () => {
  it('403 "Restriction violated" (Spike B, pausing while paused) -> RestrictedError', () => {
    const error = mapSpotifyError(403, body(403, 'Player command failed: Restriction violated'));
    expect(error).toBeInstanceOf(RestrictedError);
  });

  it('falls back to a status hint when the reason is missing', () => {
    expect(mapSpotifyError(404, body(404, 'Not found')).message).toBe(
      'Spotify API error 404 (not found: the playlist or device may no longer exist): Not found',
    );
    expect(mapSpotifyError(401, '').message).toMatch(/not signed in or token rejected/);
  });
});

describe('parseRetryAfter', () => {
  it('reads seconds, defaults to 1 s when missing or invalid', () => {
    expect(parseRetryAfter('5')).toBe(5);
    expect(parseRetryAfter(null)).toBe(1);
    expect(parseRetryAfter('soon')).toBe(1);
  });
});
