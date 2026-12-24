import assert from 'node:assert/strict';
import test from 'node:test';
import { openDatabase } from '../src/database/sqlite.js';
import { seedDatabase } from '../src/database/seed-data.js';

test('seeds 50 users, 200 posts and nested comments repeatably', async () => {
  const db = openDatabase(':memory:');
  try {
    const firstRun = await seedDatabase(db);
    const secondRun = await seedDatabase(db);
    assert.equal(firstRun.users, 50);
    assert.equal(firstRun.posts, 200);
    assert.equal(secondRun.createdPosts, 0);
    assert.equal(secondRun.createdComments, 0);
    assert.equal(db.prepare('SELECT count(*) AS count FROM users').get()?.count, 50);
    assert.equal(db.prepare('SELECT count(*) AS count FROM posts').get()?.count, 200);

    const postCommentStats = db.prepare(`
      WITH RECURSIVE tree(post_id, id, depth) AS (
        SELECT post_id, id, 1 FROM comments WHERE parent_id IS NULL
        UNION ALL
        SELECT c.post_id, c.id, tree.depth + 1
        FROM comments c JOIN tree ON c.parent_id = tree.id
      )
      SELECT p.id, count(tree.id) AS comment_count, max(tree.depth) AS max_depth
      FROM posts p LEFT JOIN tree ON tree.post_id = p.id
      GROUP BY p.id
      ORDER BY p.id
    `).all() as Array<{ id: number; comment_count: number; max_depth: number | null }>;
    assert.equal(postCommentStats.length, 200);
    assert.equal(postCommentStats.every((post) => post.comment_count >= 3), true);
    assert.equal(postCommentStats.every((post) => (post.max_depth ?? 0) >= 3), true);
  } finally {
    db.close();
  }
});
