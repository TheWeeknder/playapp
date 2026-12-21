import { describe, expect, it } from 'vitest';
import { HOLD_CHOICES, holdChoiceLabel, holdText } from '../../src/shared/hold.js';

describe('keep current music: words', () => {
  it('offers 30 minutes, 1 hour, 2 hours and until turned off, in that order', () => {
    expect(HOLD_CHOICES.map(holdChoiceLabel)).toEqual(['30 minutes', '1 hour', '2 hours', 'Until I turn it off']);
  });

  it('says until when, or that the user turns it off, and nothing when off', () => {
    const fake = (ms: number) => `T${ms}`;
    expect(holdText({ on: true, until: 1_000 }, fake)).toBe('Keeping current music until T1000');
    expect(holdText({ on: true, until: null }, fake)).toBe('Keeping current music until you turn it off');
    expect(holdText({ on: false }, fake)).toBeNull();
  });
});
