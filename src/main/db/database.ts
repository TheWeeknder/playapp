import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { MIGRATIONS, migrate, type Migration } from './migrations.js';

export type SqlValue = SQLInputValue;

/**
 * The only file that imports node:sqlite (built into Electron's Node). Everything else uses this
 * small wrapper, so swapping to another SQLite library later only changes this file.
 */
export class Db {
  private readonly db: DatabaseSync;
  private depth = 0; // nested transaction() calls use savepoints

  private constructor(db: DatabaseSync) {
    this.db = db;
  }

  /**
   * Opens (or creates) the database and brings its schema up to date.
   * `file` is a path or ':memory:'. Before migrating an existing file, a backup copy is written
   * next to it as `<file>.bak-v<old version>`.
   */
  static open(file: string, migrations: readonly Migration[] = MIGRATIONS): Db {
    const db = new Db(new DatabaseSync(file));
    try {
      db.exec('PRAGMA foreign_keys = ON');
      db.exec('PRAGMA busy_timeout = 2000');
      if (file !== ':memory:') db.get('PRAGMA journal_mode = WAL');
      migrate(db, migrations, (fromVersion) => {
        if (file !== ':memory:') db.run('VACUUM INTO ?', `${file}.bak-v${fromVersion}`);
      });
      return db;
    } catch (error) {
      db.close();
      throw error;
    }
  }

  exec(sql: string): void {
    this.db.exec(sql);
  }

  run(sql: string, ...params: SqlValue[]): { changes: number; lastInsertRowid: number } {
    const result = this.db.prepare(sql).run(...params);
    return { changes: Number(result.changes), lastInsertRowid: Number(result.lastInsertRowid) };
  }

  get<T>(sql: string, ...params: SqlValue[]): T | undefined {
    return this.db.prepare(sql).get(...params) as T | undefined;
  }

  all<T>(sql: string, ...params: SqlValue[]): T[] {
    return this.db.prepare(sql).all(...params) as T[];
  }

  /** Runs `fn` atomically: everything it wrote is rolled back if it throws. Can be nested. */
  transaction<T>(fn: () => T): T {
    const savepoint = `sp${this.depth}`;
    this.exec(this.depth === 0 ? 'BEGIN IMMEDIATE' : `SAVEPOINT ${savepoint}`);
    this.depth++;
    try {
      const result = fn();
      this.depth--;
      this.exec(this.depth === 0 ? 'COMMIT' : `RELEASE ${savepoint}`);
      return result;
    } catch (error) {
      this.depth--;
      this.exec(this.depth === 0 ? 'ROLLBACK' : `ROLLBACK TO ${savepoint}; RELEASE ${savepoint}`);
      throw error;
    }
  }

  close(): void {
    this.db.close();
  }
}
