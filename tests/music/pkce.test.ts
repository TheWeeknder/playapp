import { describe, expect, it } from 'vitest';
import { challengeFromVerifier, generateState, generateVerifier, isValidState } from '../../src/main/music/spotify/pkce.js';

describe('PKCE', () => {
  it('matches the RFC 7636 Appendix B test vector', () => {
    const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
    expect(challengeFromVerifier(verifier)).toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
  });

  it('generates verifiers of 43-128 allowed characters, different each time', () => {
    const a = generateVerifier();
    const b = generateVerifier();
    for (const v of [a, b]) {
      expect(v.length).toBeGreaterThanOrEqual(43);
      expect(v.length).toBeLessThanOrEqual(128);
      expect(v).toMatch(/^[A-Za-z0-9\-._~]+$/);
    }
    expect(a).not.toBe(b);
  });

  it('challenge is base64url without padding', () => {
    expect(challengeFromVerifier(generateVerifier())).toMatch(/^[A-Za-z0-9\-_]{43}$/);
  });
});

describe('state check', () => {
  const expected = generateState();

  it('accepts the exact state', () => {
    expect(isValidState(expected, expected)).toBe(true);
  });

  it('rejects a different, missing, or different-length state', () => {
    expect(isValidState(expected, generateState())).toBe(false);
    expect(isValidState(expected, null)).toBe(false);
    expect(isValidState(expected, '')).toBe(false);
    expect(isValidState(expected, `${expected}x`)).toBe(false);
  });
});
