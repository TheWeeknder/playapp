import { PROCESS_NAME_MAX, PROFILE_NAME_MAX } from '../../shared/limits.js';

/** 'unavailable': the music service can't do it right now (signed out, Spotify closed, ...). */
export type ErrorCode = 'invalid' | 'conflict' | 'notFound' | 'unavailable';

/** A user-facing error: `message` is shown as-is in the settings window. */
export class ValidationError extends Error {
  readonly code: ErrorCode;
  readonly field: string | undefined;

  constructor(code: ErrorCode, message: string, field?: string) {
    super(message);
    this.name = 'ValidationError';
    this.code = code;
    this.field = field;
  }
}

/** Trimmed profile name, 1-40 characters. */
export function checkProfileName(raw: string): string {
  const name = raw.trim();
  if (name === '') throw new ValidationError('invalid', 'Give the profile a name.', 'name');
  if (name.length > PROFILE_NAME_MAX) {
    throw new ValidationError('invalid', `Profile names can be at most ${PROFILE_NAME_MAX} characters.`, 'name');
  }
  return name;
}

const FILE_NAME = /^[^\\/:*?"<>|]+\.exe$/i;

/** Trimmed exe file name such as "Code.exe": no folder, no wildcard characters. */
export function checkProcessName(raw: string): string {
  const name = raw.trim();
  if (/[\\/]/.test(name)) {
    throw new ValidationError('invalid', 'Use just the program file name, such as Code.exe, not a folder path.', 'processName');
  }
  if (name.length > PROCESS_NAME_MAX || !FILE_NAME.test(name) || name.length < 5) {
    throw new ValidationError(
      'invalid',
      `"${name}" isn't a program file name. Use the .exe name, such as Code.exe.`,
      'processName',
    );
  }
  return name;
}
