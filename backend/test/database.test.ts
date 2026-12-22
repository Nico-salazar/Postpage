import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { Worker } from 'node:worker_threads';
import { openDatabase, writeTransaction } from '../src/database/sqlite.js';

test('configures WAL and rolls back failed transactions', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'postpage-sqlite-'));
  const db = openDatabase(join(directory, 'test.sqlite'));
  try {
    assert.equal(db.prepare('PRAGMA journal_mode').get()?.journal_mode, 'wal');
    assert.equal(db.prepare('PRAGMA foreign_keys').get()?.foreign_keys, 1);
    db.exec('CREATE TABLE items (id INTEGER PRIMARY KEY)');
    await assert.rejects(writeTransaction(db, () => {
      db.exec('INSERT INTO items VALUES (1)');
      throw new Error('rollback');
    }), /rollback/);
    assert.equal(db.prepare('SELECT count(*) AS count FROM items').get()?.count, 0);
  } finally {
    db.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test('retries a write while another connection holds the lock', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'postpage-sqlite-'));
  const path = join(directory, 'test.sqlite');
  const db = openDatabase(path);
  db.exec('CREATE TABLE items (id INTEGER PRIMARY KEY)');
  const worker = new Worker(`
    const { parentPort, workerData } = require('node:worker_threads');
    const { DatabaseSync } = require('node:sqlite');
    const connection = new DatabaseSync(workerData);
    connection.exec('BEGIN IMMEDIATE');
    parentPort.postMessage('locked');
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 250);
    connection.exec('COMMIT');
    connection.close();
  `, { eval: true, workerData: path });

  try {
    const [message] = await once(worker, 'message');
    assert.equal(message, 'locked');
    await writeTransaction(db, () => db.exec('INSERT INTO items VALUES (1)'));
    assert.equal(db.prepare('SELECT count(*) AS count FROM items').get()?.count, 1);
  } finally {
    await worker.terminate();
    db.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
