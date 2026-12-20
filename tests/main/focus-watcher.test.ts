import { describe, expect, it } from 'vitest';
import { processNameFrom } from '../../src/main/focus/focus-watcher.js';

describe('processNameFrom', () => {
  it('uses the exe file name from the path', () => {
    expect(processNameFrom('C:\\Users\\me\\AppData\\Local\\Programs\\Microsoft VS Code\\Code.exe', 'Visual Studio Code')).toBe('Code.exe');
  });

  it("falls back to the library's name when the path is empty", () => {
    expect(processNameFrom('', 'Visual Studio Code')).toBe('Visual Studio Code');
  });
});
