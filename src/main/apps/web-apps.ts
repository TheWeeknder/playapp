import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import type { Readable, Writable } from 'node:stream';
import type { AppChoice } from '../../shared/ipc.js';
import { PROCESS_NAME_MAX } from '../../shared/limits.js';
import type { FocusReading } from '../focus/focus-watcher.js';
import { cleanAppName } from './app-names.js';

const BROWSERS: ReadonlySet<string> = new Set(['msedge.exe', 'chrome.exe', 'brave.exe']);
const ANSWER_MS = 2_000;
const MAX_STARTS = 3;

export function isBrowser(processName: string): boolean {
  return BROWSERS.has(processName.toLowerCase());
}

/**
 * The web app behind a browser window, or null for the browser itself. Edge's web apps have a package
 * ID ("example.com-1A2B3C4D_x!App"); the older kind, also Chrome's and Brave's, contains "_crx_".
 */
export function webAppFrom(browser: string, appId: string, name: string): AppChoice | null {
  if (!isBrowser(browser) || !/!App$|_crx_/i.test(appId) || /[\\/:*?"<>|]/.test(appId)) return null;
  const processName = `${appId}@${browser.toLowerCase()}`;
  if (processName.length > PROCESS_NAME_MAX) return null;
  const site = /^(.+)-[0-9a-f]{8}_/i.exec(appId)?.[1];
  return { processName, description: cleanAppName(name) ?? cleanAppName(site) ?? 'Web app' };
}

/** The helper's answer: base64 of "<process name>\t<app ID>\t<name>" lines (base64 keeps every letter intact). */
export function parseAnswer(line: string): AppChoice[] {
  const apps = new Map<string, AppChoice>();
  for (const row of Buffer.from(line, 'base64').toString('utf8').split('\n')) {
    const [browser = '', appId = '', name = ''] = row.split('\t');
    const app = webAppFrom(browser, appId, name);
    if (app !== null) apps.set(app.processName.toLowerCase(), app);
  }
  return [...apps.values()];
}

/** Puts each open web app right after its browser in the Running now list. */
export function withWebApps(apps: AppChoice[], webApps: AppChoice[]): AppChoice[] {
  const of = (browser: string) => webApps.filter((w) => w.processName.toLowerCase().endsWith(`@${browser.toLowerCase()}`));
  return apps.flatMap((app) => [app, ...of(app.processName)]);
}

/**
 * Passes focus readings on, with the web app for a browser window. Browser windows wait for the
 * helper's answer; if focus moves on before it arrives, that reading is dropped.
 */
export function resolveWebApps(
  ask: (browser: string) => Promise<AppChoice | null>,
  onFocus: (reading: FocusReading, webApp: AppChoice | null) => void,
): (reading: FocusReading) => void {
  let latest = 0;
  return (reading) => {
    const turn = ++latest;
    if (reading === null || !isBrowser(reading.processName)) {
      onFocus(reading, null);
      return;
    }
    void ask(reading.processName).then((app) => {
      if (turn === latest) onFocus(reading, app);
    });
  };
}

/**
 * Reads each window's Windows app ID, which the focus library doesn't give, and the app's name in
 * Start. "focused" answers for the focused window, anything else for all visible ones. It never reads titles.
 */
const SCRIPT = `
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public static class AppWindows {
  [StructLayout(LayoutKind.Sequential, Pack = 4)] public struct Key { public Guid Format; public uint Id; }
  [StructLayout(LayoutKind.Sequential)] public struct Value { public ushort Type, A, B, C; public IntPtr Data, More; }
  [ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  public interface Store { int GetCount(out uint n); int GetAt(uint i, out Key k); int GetValue(ref Key k, out Value v); }
  delegate bool Each(IntPtr window, IntPtr data);
  [DllImport("shell32.dll")] static extern int SHGetPropertyStoreForWindow(IntPtr window, ref Guid id, out Store store);
  [DllImport("ole32.dll")] static extern int PropVariantClear(ref Value v);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern bool EnumWindows(Each each, IntPtr data);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint pid);
  static void Add(IntPtr window, List<string> list) {
    Guid id = typeof(Store).GUID; Store store;
    if (SHGetPropertyStoreForWindow(window, ref id, out store) != 0) return;
    Key key = new Key { Format = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"), Id = 5 }; Value v;
    if (store.GetValue(ref key, out v) == 0) {
      uint pid; GetWindowThreadProcessId(window, out pid);
      if (v.Type == 31) list.Add(pid + "\\t" + Marshal.PtrToStringUni(v.Data));
      PropVariantClear(ref v);
    }
    Marshal.ReleaseComObject(store);
  }
  public static string[] Read(bool focused) {
    List<string> list = new List<string>();
    if (focused) Add(GetForegroundWindow(), list);
    else EnumWindows((w, d) => { if (IsWindowVisible(w)) Add(w, list); return true; }, IntPtr.Zero);
    return list.ToArray();
  }
}
'@
$start = (New-Object -ComObject Shell.Application).NameSpace('shell:AppsFolder')
$names = @{}
while ($null -ne ($question = [Console]::In.ReadLine())) {
  $rows = foreach ($window in [AppWindows]::Read($question -eq 'focused')) {
    try {
      $id = $window.Split([char]9)
      $exe = [Diagnostics.Process]::GetProcessById($id[0]).ProcessName + '.exe'
      if (@('${[...BROWSERS].join("','")}') -notcontains $exe) { continue }
      if (-not $names[$id[1]]) { $names[$id[1]] = [string]$start.ParseName($id[1]).Name }
      $exe + [char]9 + $id[1] + [char]9 + $names[$id[1]]
    } catch { }
  }
  [Console]::Out.WriteLine([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($rows -join [char]10)))
}
`;

/** The parts of the helper process that WebApps uses. */
export type Helper = {
  stdin: Writable;
  stdout: Readable;
  on(event: 'error' | 'exit', listener: () => void): unknown;
};

/** Windows PowerShell (built in: no dependency). It ends by itself when its input closes, so also with playapp. */
function startHelper(): Helper {
  return spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', SCRIPT], {
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'ignore'],
  });
}

type Waiting = { done(apps: AppChoice[]): void; timer: ReturnType<typeof setTimeout> };

/**
 * The web apps with open windows (D56), read by one hidden helper that starts when first needed.
 * No answer in 2 s, or no helper: no web apps, so the browser counts as itself, as before D56.
 */
export class WebApps {
  private helper: Helper | null = null;
  private starts = 0;
  private waiting: Waiting[] = [];

  constructor(private readonly start: () => Helper = startHelper) {}

  /** The web app whose window is focused now, or null for a normal window of this browser. */
  async focused(browser: string): Promise<AppChoice | null> {
    const [app] = await this.ask('focused');
    return app?.processName.endsWith(`@${browser.toLowerCase()}`) ? app : null;
  }

  /** Every web app with a visible window. */
  open(): Promise<AppChoice[]> {
    return this.ask('all');
  }

  /** Unanswered questions stay unanswered: playapp is quitting. */
  stop(): void {
    this.starts = MAX_STARTS;
    for (const w of this.waiting) clearTimeout(w.timer);
    this.waiting = [];
    this.helper?.stdin.end();
    this.helper = null;
  }

  private ask(question: 'focused' | 'all'): Promise<AppChoice[]> {
    const helper = this.helper ?? this.launch();
    if (helper === null) return Promise.resolve([]);
    return new Promise((done) => {
      // Stays in line after a timeout: answers come in order, so its late one must be matched to it.
      this.waiting.push({ done, timer: setTimeout(() => done([]), ANSWER_MS) });
      helper.stdin.write(`${question}\n`);
    });
  }

  private launch(): Helper | null {
    if (this.starts >= MAX_STARTS) return null; // it keeps failing here (e.g. PowerShell is blocked)
    this.starts++;
    const helper = this.start();
    const ended = () => {
      if (this.helper !== helper) return;
      this.helper = null;
      for (const w of this.waiting.splice(0)) this.answer(w, []);
    };
    helper.on('error', ended);
    helper.on('exit', ended);
    helper.stdin.on('error', ended);
    createInterface({ input: helper.stdout }).on('line', (line) => {
      const next = this.helper === helper ? this.waiting.shift() : undefined;
      if (next !== undefined) this.answer(next, parseAnswer(line));
    });
    this.helper = helper;
    return helper;
  }

  private answer(waiting: Waiting, apps: AppChoice[]): void {
    clearTimeout(waiting.timer);
    waiting.done(apps);
  }
}
