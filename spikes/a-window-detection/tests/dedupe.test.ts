import { describe, expect, it } from 'vitest';
import { isChange } from '../src/dedupe.js';
import type { FocusEvent } from '../src/focus.js';

const vscode: FocusEvent = {
  processName: 'Code.exe',
  title: 'index.ts - playapp - Visual Studio Code',
  pid: 1234,
  path: 'C:\\Program Files\\Microsoft VS Code\\Code.exe',
  timestamp: 1000,
};

describe('isChange', () => {
  it('same window read twice is not a change (timestamp and path ignored)', () => {
    expect(isChange(vscode, { ...vscode, timestamp: 2000, path: undefined })).toBe(false);
  });

  it('title change is a change (e.g. new Chrome tab)', () => {
    expect(isChange(vscode, { ...vscode, title: 'other.ts - playapp - Visual Studio Code' })).toBe(
      true,
    );
  });

  it('different pid is a change (e.g. second instance of the same app)', () => {
    expect(isChange(vscode, { ...vscode, pid: 5678 })).toBe(true);
  });

  it('different process name is a change', () => {
    expect(isChange(vscode, { ...vscode, processName: 'chrome.exe' })).toBe(true);
  });

  it('window -> no window and back are changes', () => {
    expect(isChange(vscode, null)).toBe(true);
    expect(isChange(null, vscode)).toBe(true);
  });

  it('no window -> no window is not a change', () => {
    expect(isChange(null, null)).toBe(false);
  });
});
