/** What the focus watcher reports. 'none' = no focused window (lock screen, UAC prompt, ...). */
export type FocusInput =
  | { kind: 'focus'; processName: string; title: string; timestamp: number }
  | { kind: 'none'; timestamp: number };

/** Everything step() accepts. Time only ever enters through `timestamp` (ms). */
export type Input =
  | FocusInput
  | { kind: 'tick'; timestamp: number } // time passes, nothing else happens
  | { kind: 'manualOverride'; timestamp: number } // user took control: pause auto-switching
  | { kind: 'resumeAuto'; timestamp: number } // end the pause early
  | { kind: 'hold'; durationMs: number | null; timestamp: number } // "Keep current music": no switching (null = until released)
  | { kind: 'release'; timestamp: number } // end the hold
  | { kind: 'playResult'; profileId: string; outcome: PlayOutcome; timestamp: number } // what the music provider did with a play effect
  // Profiles or settings were edited: step() now gets the new config (D23). `pauseDeltaMs`: how much
  // longer (or, negative, shorter) the manual-override pause setting became (D58).
  | { kind: 'configChanged'; pauseDeltaMs?: number; timestamp: number };

/**
 * How a play effect ended: 'ok' = playing; 'overridden' = the user's own music is playing, so
 * nothing was sent; 'failed' = it couldn't play (no device, Premium required, network, ...).
 */
export type PlayOutcome = 'ok' | 'overridden' | 'failed';

/** What step() asks the outside world to do. */
export type Effect = { type: 'play'; profileId: string; playlistId: string };

export type ProfileConfig = { id: string; playlistId: string; apps: string[] };

/** Validated config, built by createConfig(). */
export type Config = {
  readonly profiles: readonly ProfileConfig[];
  readonly enterDwellMs: number; // nothing playing yet -> wait this long before playing
  readonly leaveDwellMs: number; // another profile playing -> wait this long before switching
  readonly manualOverrideMs: number; // how long a manual override pauses auto-switching
  /** lower-case process name -> profile id */
  readonly profileByApp: ReadonlyMap<string, string>;
  /** lower-case process names that are ignored completely (default: spotify.exe) */
  readonly ignoredApps: ReadonlySet<string>;
  /** playapp's own process, lower-case (electron.exe in dev, playapp.exe packaged): always neutral */
  readonly ownProcess: string | null;
};

/** "Keep current music": until = when it ends on its own, or null for "until released". */
export type Hold = { until: number | null };

/** A profile waiting for its dwell time to pass before it plays. */
export type Candidate = { profileId: string; deadline: number };

/** Plain data only. Titles are never stored here. */
export type State = {
  currentProfileId: string | null; // whose playlist is playing (null = nothing yet)
  currentPlaylistId: string | null; // the playlist sent for currentProfileId (null when that is null)
  focusedApp: string | null; // lower-case process name of the last non-neutral focus (never a title)
  focusedProfileId: string | null; // profile of the last non-neutral focus (null = unlinked or unknown)
  candidate: Candidate | null;
  pausedUntil: number | null; // end of a manual override
  hold: Hold | null; // "Keep current music" is on: nothing is played until it ends (D31)
  lockedSince: number | null; // PC locked since then: the dwell is paused
  nextDeadline: number | null; // earliest time step() needs a tick (pause end, hold end, or dwell end if unlocked)
  lastTimestamp: number | null; // latest input time seen; earlier timestamps are clamped up to it
};

export type StepResult = { state: State; effects: Effect[] };
