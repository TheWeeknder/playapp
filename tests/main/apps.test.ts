import { describe, expect, it } from 'vitest';
import { RecentApps } from '../../src/main/apps/recent-apps.js';
import { parseProcessNames, parseTasklistCsv } from '../../src/main/apps/running-apps.js';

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

describe('parseTasklistCsv', () => {
  it('returns user-session exe names, deduplicated and sorted, without services (session 0)', () => {
    const csv = [
      '"System Idle Process","0","Services","0","8 K"',
      '"svchost.exe","1200","Services","0","12,000 K"',
      '"Code.exe","4000","Console","1","300,000 K"',
      '"code.exe","4001","Console","1","120,000 K"',
      '"msedge.exe","5000","Konsole","1","90,000 K"', // localized session name: still counted
      '"Registry","100","Services","0","1 K"',
      '"ApplicationFrameHost.exe","6000","Console","1","20,000 K"',
      '',
    ].join('\r\n');
    expect(parseTasklistCsv(csv)).toEqual(['ApplicationFrameHost.exe', 'Code.exe', 'msedge.exe']);
  });

  it('ignores lines that are not tasklist rows', () => {
    expect(parseTasklistCsv('INFO: No tasks are running which match the specified criteria.')).toEqual([]);
  });
});

describe('parseProcessNames (D39)', () => {
  it('adds .exe, skips blank lines, dedupes ignoring case and sorts', () => {
    const out = 'msedge\r\nCode\r\n\r\n  code  \r\nApplicationFrameHost\r\nmsedge\r\n';
    expect(parseProcessNames(out)).toEqual(['ApplicationFrameHost.exe', 'Code.exe', 'msedge.exe']);
  });

  it('gives an empty list for empty output', () => {
    expect(parseProcessNames('')).toEqual([]);
    expect(parseProcessNames('\r\n')).toEqual([]);
  });
});
