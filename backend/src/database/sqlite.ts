import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';

const BUSY_TIMEOUT_MS = 100;
const MAX_ATTEMPTS = 4;
const RETRY_DELAY_MS = 25;

export function openDatabase(path = process.env.SQLITE_PATH ?? resolve('data', 'postpage.sqlite')): DatabaseSync {
  if (path !== ':memory:') {
    mkdirSync(dirname(resolve(path)), { recursive: true });
  }

  const db = new DatabaseSync(path, {
    enableForeignKeyConstraints: true,
    timeout: BUSY_TIMEOUT_MS,
  });

  try {
    const mode = db.prepare('PRAGMA journal_mode = WAL').get();
    if (path !== ':memory:' && mode?.journal_mode !== 'wal') {
      throw new Error('SQLite could not enable WAL mode');
    }
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

function isBusy(error: unknown): boolean {
  if (typeof error !== 'object' || error === null || !('errcode' in error)) return false;
  return typeof error.errcode === 'number' && (error.errcode & 0xff) === 5;
}

export async function writeTransaction<T>(db: DatabaseSync, work: () => T): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    let started = false;
    try {
      db.exec('BEGIN IMMEDIATE');
      started = true;
      const result = work();
      if (result instanceof Promise) {
        throw new TypeError('Transaction callback must be synchronous');
      }
      db.exec('COMMIT');
      return result;
    } catch (error) {
      if (started && db.isTransaction) db.exec('ROLLBACK');
      if (!isBusy(error) || attempt >= MAX_ATTEMPTS) throw error;
      await delay(RETRY_DELAY_MS * 2 ** (attempt - 1));
    }
  }
}
