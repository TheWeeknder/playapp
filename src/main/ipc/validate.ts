import { PLAYLIST_INPUT_MAX, PLAYLIST_NAME_MAX, PROCESS_NAME_MAX, PROFILE_NAME_MAX } from '../../shared/limits.js';
import { HOLD_PRESETS_MIN } from '../../shared/hold.js';
import { GLASS_LEVELS, type Channel, type PlayerAction, type Request } from '../../shared/ipc.js';
import { ValidationError } from '../data/validation.js';

/**
 * Checks for everything the settings window sends. The window is trusted code, but its input is
 * still checked here, in the main process: right types, sane lengths, no unknown keys.
 * Business rules (bounds, duplicates, neutral apps) are checked again by the services.
 */

/** Only the settings page served by playapp's own app:// protocol may call the API. */
export function isTrustedSender(url: string | undefined): boolean {
  return url !== undefined && url.startsWith('app://settings/');
}

function fail(message: string, field?: string): never {
  throw new ValidationError('invalid', `Invalid request: ${message}`, field);
}

function none(input: unknown): undefined {
  if (input !== undefined && input !== null) fail('this call takes no arguments.');
  return undefined;
}

/** `{ on: true | false }`, for the startup and notification switches. */
function onOff(input: unknown): { on: boolean } {
  const { on } = object(input, ['on']);
  if (typeof on !== 'boolean') fail('"on" must be true or false.', 'on');
  return { on };
}

/** A plain object with exactly the allowed keys (the required ones must be present). */
function object(input: unknown, required: string[], optional: string[] = []): Record<string, unknown> {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) fail('expected an object.');
  const record = input as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!required.includes(key) && !optional.includes(key)) fail(`unknown field "${key}".`, key);
  }
  for (const key of required) if (!(key in record)) fail(`"${key}" is missing.`, key);
  return record;
}

function string(value: unknown, field: string, max: number): string {
  if (typeof value !== 'string') fail(`"${field}" must be text.`, field);
  if (value.length > max) fail(`"${field}" is too long.`, field);
  return value;
}

function integer(value: unknown, field: string, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    fail(`"${field}" must be a whole number from ${min} to ${max}.`, field);
  }
  return value;
}

const PLAYER_ACTIONS: readonly PlayerAction[] = ['previous', 'next', 'pause', 'play'];
const profileId = (value: unknown) => integer(value, 'profileId', 1, Number.MAX_SAFE_INTEGER);
const processName = (value: unknown) => string(value, 'processName', PROCESS_NAME_MAX);
const profileName = (value: unknown) => string(value, 'name', PROFILE_NAME_MAX * 4); // trimmed and limited by the service

type Validators = { [C in Channel]: (input: unknown) => Request<C> };

export const VALIDATORS: Validators = {
  'state:get': none,
  'apps:recent': none,
  'apps:running': (input) => {
    const { all } = object(input, ['all']);
    if (typeof all !== 'boolean') fail('"all" must be true or false.', 'all');
    return { all };
  },
  'playlists:list': none,
  'playlists:cover': (input) => ({ uri: string(object(input, ['uri']).uri, 'uri', PLAYLIST_INPUT_MAX) }),
  'playlists:length': (input) => ({ uri: string(object(input, ['uri']).uri, 'uri', PLAYLIST_INPUT_MAX) }),
  'playlists:open': (input) => ({ uri: string(object(input, ['uri']).uri, 'uri', PLAYLIST_INPUT_MAX) }),
  'nowplaying:get': none,
  'nowplaying:open': none,
  'player:control': (input) => {
    const { action } = object(input, ['action']);
    const known = PLAYER_ACTIONS.find((a) => a === action);
    if (known === undefined) fail(`"action" must be ${PLAYER_ACTIONS.join(', ')}.`, 'action');
    return { action: known };
  },
  'player:volume': (input) => ({ percent: integer(object(input, ['percent']).percent, 'percent', 0, 100) }),
  'account:sign-in': none,
  'account:sign-out': none,
  'hold:stop': none,
  'notifications:set': onOff,
  'glass:set': (input) => {
    const { level } = object(input, ['level']);
    const known = GLASS_LEVELS.find((l) => l === level);
    if (known === undefined) fail(`"level" must be ${GLASS_LEVELS.join(', ')}.`, 'level');
    return { level: known };
  },
  'startup:set': onOff,
  'hold:start': (input) => {
    const { minutes } = object(input, ['minutes']);
    if (minutes === null) return { minutes };
    const preset = HOLD_PRESETS_MIN.find((m) => m === minutes);
    if (preset === undefined) fail(`"minutes" must be ${HOLD_PRESETS_MIN.join(', ')} or null.`, 'minutes');
    return { minutes: preset };
  },
  'profiles:create': (input) => {
    const o = object(input, ['name']);
    return { name: profileName(o.name) };
  },
  'profiles:rename': (input) => {
    const o = object(input, ['profileId', 'name']);
    return { profileId: profileId(o.profileId), name: profileName(o.name) };
  },
  'profiles:delete': (input) => ({ profileId: profileId(object(input, ['profileId']).profileId) }),
  'profiles:add-app': (input) => {
    const o = object(input, ['profileId', 'processName']);
    return { profileId: profileId(o.profileId), processName: processName(o.processName) };
  },
  'profiles:remove-app': (input) => {
    const o = object(input, ['profileId', 'processName']);
    return { profileId: profileId(o.profileId), processName: processName(o.processName) };
  },
  'profiles:set-playlist': (input) => {
    const o = object(input, ['profileId', 'playlist'], ['name']);
    const name = o.name === undefined || o.name === null ? null : string(o.name, 'name', PLAYLIST_NAME_MAX);
    return { profileId: profileId(o.profileId), playlist: string(o.playlist, 'playlist', PLAYLIST_INPUT_MAX), name };
  },
  'settings:update': (input) => {
    const o = object(input, [], ['enterDwellSec', 'leaveDwellSec', 'overrideMin']);
    if (Object.keys(o).length === 0) fail('nothing to change.');
    const request: Request<'settings:update'> = {};
    // Wide ranges here; the exact bounds (D30) are checked by the settings service.
    if (o.enterDwellSec !== undefined) request.enterDwellSec = integer(o.enterDwellSec, 'enterDwellSec', 0, 100_000);
    if (o.leaveDwellSec !== undefined) request.leaveDwellSec = integer(o.leaveDwellSec, 'leaveDwellSec', 0, 100_000);
    if (o.overrideMin !== undefined) request.overrideMin = integer(o.overrideMin, 'overrideMin', 0, 100_000);
    return request;
  },
  'ignored:add': (input) => ({ processName: processName(object(input, ['processName']).processName) }),
  'ignored:remove': (input) => ({ processName: processName(object(input, ['processName']).processName) }),
  'playback:test': (input) => ({ profileId: profileId(object(input, ['profileId']).profileId) }),
};
