import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { Worker } from 'node:worker_threads';
import { openDatabase, writeTransaction } from '../src/database/sqlite.js';
import { migrate } from '../src/database/migrations.js';

test('migrates tables once and keeps replies within their post', async () => {
  const db = openDatabase(':memory:');
  try {
    await migrate(db);
    await migrate(db);
    assert.equal(db.prepare('SELECT count(*) AS count FROM schema_migrations').get()?.count, 2);
    const indexes = db.prepare("PRAGMA index_list('posts')").all();
    assert.deepEqual(
      indexes.map((index) => index.name).sort(),
      ['idx_posts_active_author_cursor', 'idx_posts_active_cursor'].sort(),
    );
    assert.equal(indexes.every((index) => index.partial === 1), true);
    db.exec(`
      INSERT INTO users (id, username, email, password_hash) VALUES (1, 'test', 'test@example.com', 'fixture');
      INSERT INTO posts (id, author_id, title, content) VALUES (1, 1, 'First', 'Body'), (2, 1, 'Second', 'Body');
      INSERT INTO comments (id, post_id, author_id, content) VALUES (1, 1, 1, 'Parent');
      INSERT INTO comments (id, post_id, author_id, parent_id, content) VALUES (2, 1, 1, 1, 'Reply');
      INSERT INTO tags (id, name) VALUES (1, 'typescript');
      INSERT INTO post_tags (post_id, tag_id) VALUES (1, 1);
    `);
    assert.throws(() => db.exec(
      "INSERT INTO comments (post_id, author_id, parent_id, content) VALUES (2, 1, 1, 'Invalid reply')"
    ));
  } finally {
    db.close();
  }
});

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
