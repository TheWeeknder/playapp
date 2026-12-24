export const APP_NAME_MAX = 100;

/** A program's official name, trimmed and capped, or null when it has none (D52). */
export function cleanAppName(name: string | null | undefined): string | null {
  return name?.trim().slice(0, APP_NAME_MAX).trim() || null;
}

/**
 * Official app names (the exe's file description, as Task Manager shows it) seen this session,
 * by process name, ignoring case (D52). In memory only; the names of linked apps are saved with
 * them in the database. Never window titles, and never logged.
 */
export class AppNames {
  private readonly names = new Map<string, string>();

  /** A later name replaces an earlier one; an empty name is ignored. */
  remember(processName: string, name: string | null | undefined): void {
    const clean = cleanAppName(name);
    if (clean !== null) this.names.set(processName.toLowerCase(), clean);
  }

  nameOf(processName: string): string | null {
    return this.names.get(processName.trim().toLowerCase()) ?? null;
  }
}
