import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * PKCE code verifier: random, 43-128 chars of [A-Za-z0-9-._~].
 * 64 random bytes in base64url = 86 chars of [A-Za-z0-9-_], which fits.
 */
export function generateVerifier(): string {
  return randomBytes(64).toString('base64url');
}

/** S256 code challenge: base64url(SHA-256(verifier)), no padding (RFC 7636). */
export function challengeFromVerifier(verifier: string): string {
  return createHash('sha256').update(verifier, 'ascii').digest('base64url');
}

/** Random `state` for CSRF protection on the callback. */
export function generateState(): string {
  return randomBytes(16).toString('base64url');
}

/** True only if the callback's state matches exactly (constant-time compare). */
export function isValidState(expected: string, received: string | null): boolean {
  if (received === null) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(received);
  return a.length === b.length && timingSafeEqual(a, b);
}
