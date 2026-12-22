import { describe, expect, it } from 'vitest';
import { GlassSetting } from '../../src/main/window/glass.js';

function meta(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  return { get: (key: string) => values.get(key) ?? null, set: (key: string, value: string) => void values.set(key, value) };
}

describe('GlassSetting (D47)', () => {
  it('is Balanced until a level is picked, and keeps the pick', () => {
    const store = meta();
    expect(new GlassSetting(store).get()).toBe('balanced');
    expect(new GlassSetting(store).set('clear')).toBe('clear');
    expect(new GlassSetting(store).get()).toBe('clear');
  });

  it('falls back to Balanced when the saved value is unknown', () => {
    expect(new GlassSetting(meta({ windowGlass: 'see-through' })).get()).toBe('balanced');
  });
});
