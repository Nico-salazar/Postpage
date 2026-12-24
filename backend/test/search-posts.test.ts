import assert from 'node:assert/strict';
import test from 'node:test';
import { migrate } from '../src/database/migrations.js';
import { openDatabase } from '../src/database/sqlite.js';
import { searchPosts } from '../src/repositories/search-posts.js';

test('searches title and content and tracks post edits and deletion', async () => {
  const db = openDatabase(':memory:');
  try {
    await migrate(db);
    db.exec(`
      INSERT INTO users (id, username, email, password_hash)
        VALUES (1, 'reader', 'reader@example.com', 'fixture');
      INSERT INTO posts (id, author_id, title, content)
        VALUES (1, 1, 'React patterns', 'A guide to component design');
    `);

    assert.equal(searchPosts(db, 'react')[0]?.id, 1);
    assert.equal(searchPosts(db, 'component')[0]?.id, 1);
    assert.deepEqual(searchPosts(db, '   '), []);

    db.prepare('UPDATE posts SET title = ?, content = ? WHERE id = 1')
      .run('TypeScript patterns', 'A guide to typed components');
    assert.deepEqual(searchPosts(db, 'react'), []);
    assert.equal(searchPosts(db, 'typescript')[0]?.id, 1);

    db.prepare('UPDATE posts SET deleted_at = ? WHERE id = 1').run('2026-01-01T00:00:00Z');
    assert.deepEqual(searchPosts(db, 'typescript'), []);

    db.prepare('UPDATE posts SET deleted_at = NULL WHERE id = 1').run();
    assert.equal(searchPosts(db, 'typescript')[0]?.id, 1);

    db.prepare('DELETE FROM posts WHERE id = 1').run();
    assert.deepEqual(searchPosts(db, 'typescript'), []);
  } finally {
    db.close();
  }
});

test('limits search result counts', async () => {
  const db = openDatabase(':memory:');
  try {
    await migrate(db);
    assert.throws(() => searchPosts(db, 'sqlite', 0), RangeError);
    assert.throws(() => searchPosts(db, 'sqlite', 101), RangeError);
  } finally {
    db.close();
  }
});
