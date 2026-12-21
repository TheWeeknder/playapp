import { describe, expect, it } from 'vitest';
import { accentColor } from '../../src/main/app-state.js';

describe('accentColor', () => {
  it("turns Electron's RRGGBBAA into #rrggbb", () => {
    expect(accentColor('0078D4FF')).toBe('#0078d4');
  });

  it('accepts six digits without alpha', () => {
    expect(accentColor('e81123')).toBe('#e81123');
  });

  it('gives null for anything that is not a colour', () => {
    expect(accentColor('')).toBeNull();
    expect(accentColor('0078')).toBeNull();
    expect(accentColor('zz78d4ff')).toBeNull();
    expect(accentColor('#0078d4')).toBeNull();
  });
});
