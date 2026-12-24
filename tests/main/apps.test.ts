import { describe, expect, it } from 'vitest';
import { RecentApps } from '../../src/main/apps/recent-apps.js';
import { AppNames, cleanAppName } from '../../src/main/apps/app-names.js';
import { parseProcessList } from '../../src/main/apps/running-apps.js';

describe('RecentApps', () => {
  it('keeps the most recent first, deduplicated ignoring case, up to the limit', () => {
    const recent = new RecentApps(3);
    recent.record('Code.exe', 'Visual Studio Code');
    recent.record('msedge.exe', 'Microsoft Edge');
    recent.record('code.EXE'); // moves to the front, keeps the description it had
    recent.record('Slack.exe', '  Slack  ');
    recent.record('Notepad.exe', '');
    expect(recent.list()).toEqual([
      { processName: 'Notepad.exe', description: null },
      { processName: 'Slack.exe', description: 'Slack' },
      { processName: 'code.EXE', description: 'Visual Studio Code' },
    ]);
  });

  it('caps a long description and returns copies', () => {
    const recent = new RecentApps();
    recent.record('a.exe', 'x'.repeat(500));
    const list = recent.list();
    expect(list[0]?.description).toHaveLength(100);
    list.pop();
    expect(recent.list()).toHaveLength(1);
  });
});

describe('parseProcessList (D39, D52)', () => {
  it('adds .exe, keeps the first non-empty name, dedupes ignoring case and sorts', () => {
    const out = [
      'msedge\tMicrosoft Edge',
      'Code\t',
      '',
      '  code  \tVisual Studio Code',
      'ApplicationFrameHost\tApplication Frame Host',
      'msedge\tSomething else',
      'Notepad\t  ',
      '',
    ].join('\r\n');
    expect(parseProcessList(out)).toEqual([
      { processName: 'ApplicationFrameHost.exe', description: 'Application Frame Host' },
      { processName: 'Code.exe', description: 'Visual Studio Code' },
      { processName: 'msedge.exe', description: 'Microsoft Edge' },
      { processName: 'Notepad.exe', description: null },
    ]);
  });

  it('caps a long name, and gives an empty list for empty output', () => {
    expect(parseProcessList(`a\t${'x'.repeat(500)}`)[0]?.description).toHaveLength(100);
    expect(parseProcessList('')).toEqual([]);
    expect(parseProcessList('\r\n')).toEqual([]);
  });
});

describe('AppNames (D52)', () => {
  it('looks names up ignoring case; a later name replaces an earlier one; empty names are ignored', () => {
    const names = new AppNames();
    names.remember('Code.exe', ' Visual Studio Code ');
    expect(names.nameOf('code.EXE')).toBe('Visual Studio Code');
    names.remember('code.exe', '');
    names.remember('CODE.exe', null);
    expect(names.nameOf('Code.exe')).toBe('Visual Studio Code');
    names.remember('Code.exe', 'VS Code');
    expect(names.nameOf(' Code.exe ')).toBe('VS Code');
    expect(names.nameOf('msedge.exe')).toBeNull();
  });

  it('cleanAppName trims, caps at 100 and turns empty into null', () => {
    expect(cleanAppName('  Spotify ')).toBe('Spotify');
    expect(cleanAppName('x'.repeat(150))).toHaveLength(100);
    expect(cleanAppName('   ')).toBeNull();
    expect(cleanAppName(undefined)).toBeNull();
  });
});
