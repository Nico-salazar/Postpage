import assert from 'node:assert/strict';
import test from 'node:test';
import { migrate } from '../src/database/migrations.js';
import { openDatabase } from '../src/database/sqlite.js';
import { getCommentTree } from '../src/repositories/comment-tree.js';

test('loads nested comments in one tree and preserves deleted parents', async () => {
  const db = openDatabase(':memory:');
  try {
    await migrate(db);
    db.exec(`
      INSERT INTO users (id, username, email, password_hash) VALUES (1, 'test', 'test@example.com', 'fixture');
      INSERT INTO posts (id, author_id, title, content) VALUES (1, 1, 'First', 'Body'), (2, 1, 'Second', 'Body');
      INSERT INTO comments (id, post_id, author_id, parent_id, content, deleted_at) VALUES
        (1, 1, 1, NULL, 'Root', NULL),
        (2, 1, 1, 1, 'Deleted', '2026-01-01T00:00:00Z'),
        (3, 1, 1, 2, 'Level 3', NULL),
        (4, 1, 1, 3, 'Level 4', NULL),
        (5, 1, 1, 4, 'Level 5', NULL),
        (6, 1, 1, 1, 'Sibling', NULL),
        (7, 2, 1, NULL, 'Other post', NULL);
    `);
    const roots = getCommentTree(db, 1);
    assert.equal(roots.length, 1);
    const root = roots[0]!;
    assert.deepEqual(root.children.map((node) => node.id), [2, 6]);
    const deleted = root.children[0]!;
    assert.equal(deleted.deleted, true);
    assert.equal(deleted.content, null);
    assert.equal(deleted.children[0]?.children[0]?.children[0]?.id, 5);
    assert.deepEqual(getCommentTree(db, 2).map((node) => node.id), [7]);
    assert.deepEqual(getCommentTree(db, 999), []);
  } finally {
    db.close();
  }
});
