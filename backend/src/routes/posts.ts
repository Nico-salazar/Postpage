import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { decodePostCursor, getPostById, listPosts } from '../repositories/list-posts.js';
import { getCommentTree } from '../repositories/comment-tree.js';
import { requireAuth } from '../middleware/require-auth.js';
import { writeTransaction } from '../database/sqlite.js';
import { searchPosts } from '../repositories/search-posts.js';

export function createPostsRouter(db: DatabaseSync): Router {
  const router = Router();

  router.post('/', requireAuth, async (request, response) => {
    const { title, content, tags } = request.body ?? {};
    if (typeof title !== 'string' || typeof content !== 'string') {
      response.status(400).json({ error: 'title and content are required' });
      return;
    }
    const normalizedTitle = title.trim();
    const normalizedContent = content.trim();
    if (normalizedTitle.length < 3 || normalizedTitle.length > 200) {
      response.status(400).json({ error: 'title must be between 3 and 200 characters' });
      return;
    }
    if (normalizedContent.length < 1 || normalizedContent.length > 20000) {
      response.status(400).json({ error: 'content must be between 1 and 20000 characters' });
      return;
    }
    if (tags !== undefined && (!Array.isArray(tags) || tags.length > 10 || tags.some((tag) => typeof tag !== 'string' || tag.trim().length < 1 || tag.trim().length > 30))) {
      response.status(400).json({ error: 'tags must be an array of up to 10 names, each 1 to 30 characters' });
      return;
    }

    const postId = await writeTransaction(db, () => {
      const result = db.prepare(
        'INSERT INTO posts (author_id, title, content) VALUES (?, ?, ?)'
      ).run(request.userId!, normalizedTitle, normalizedContent);
      const id = Number(result.lastInsertRowid);
      const insertTag = db.prepare('INSERT OR IGNORE INTO tags (name) VALUES (?)');
      const findTag = db.prepare('SELECT id FROM tags WHERE name = ?');
      const linkTag = db.prepare('INSERT OR IGNORE INTO post_tags (post_id, tag_id) VALUES (?, ?)');
      for (const rawTag of (tags ?? []) as string[]) {
        const name = rawTag.trim().toLowerCase();
        insertTag.run(name);
        const tag = findTag.get(name) as { id: number } | undefined;
        if (tag) linkTag.run(id, tag.id);
      }
      return id;
    });
    response.status(201).json(getPostById(db, postId));
  });

  router.get('/', (request, response) => {
    const rawCursor = request.query.cursor;
    if (rawCursor !== undefined && typeof rawCursor !== 'string') {
      response.status(400).json({ error: 'cursor must be a string' });
      return;
    }

    const cursor = typeof rawCursor === 'string' ? decodePostCursor(rawCursor) : null;
    if (typeof rawCursor === 'string' && !cursor) {
      response.status(400).json({ error: 'cursor is invalid' });
      return;
    }

    const rawLimit = request.query.limit;
    if (rawLimit !== undefined && typeof rawLimit !== 'string') {
      response.status(400).json({ error: 'limit must be a number' });
      return;
    }
    const limit = rawLimit === undefined ? 10 : Number(rawLimit);
    if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
      response.status(400).json({ error: 'limit must be between 1 and 50' });
      return;
    }

    const author = request.query.author;
    const tag = request.query.tag;
    if ((author !== undefined && typeof author !== 'string') || (tag !== undefined && typeof tag !== 'string')) {
      response.status(400).json({ error: 'author and tag must be strings' });
      return;
    }
    response.status(200).json(listPosts(db, cursor, limit, { author, tag }));
  });

  router.get('/search', (request, response) => {
    const query = request.query.q;
    const author = request.query.author;
    const tag = request.query.tag;
    const rawLimit = request.query.limit;
    if (typeof query !== 'string' || query.trim().length === 0 || query.length > 200) {
      response.status(400).json({ error: 'q must contain 1 to 200 characters' });
      return;
    }
    if ((author !== undefined && typeof author !== 'string') || (tag !== undefined && typeof tag !== 'string')) {
      response.status(400).json({ error: 'author and tag must be strings' });
      return;
    }
    const limit = rawLimit === undefined ? 20 : Number(rawLimit);
    if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
      response.status(400).json({ error: 'limit must be between 1 and 50' });
      return;
    }
    response.status(200).json({ items: searchPosts(db, query, limit, { author, tag }), nextCursor: null });
  });

  router.get('/:id/comments', (request, response) => {
    const postId = Number(request.params.id);
    if (!Number.isInteger(postId) || postId < 1) {
      response.status(400).json({ error: 'post id is invalid' });
      return;
    }
    if (!getPostById(db, postId)) {
      response.status(404).json({ error: 'post not found' });
      return;
    }
    response.status(200).json({ items: getCommentTree(db, postId) });
  });

  router.patch('/:id', requireAuth, async (request, response) => {
    const postId = Number(request.params.id);
    if (!Number.isInteger(postId) || postId < 1) {
      response.status(400).json({ error: 'post id is invalid' });
      return;
    }
    const { title, content } = request.body ?? {};
    if (title === undefined && content === undefined) {
      response.status(400).json({ error: 'title or content is required' });
      return;
    }
    if (title !== undefined && (typeof title !== 'string' || title.trim().length < 3 || title.trim().length > 200)) {
      response.status(400).json({ error: 'title must be between 3 and 200 characters' });
      return;
    }
    if (content !== undefined && (typeof content !== 'string' || content.trim().length < 1 || content.trim().length > 20000)) {
      response.status(400).json({ error: 'content must be between 1 and 20000 characters' });
      return;
    }
    const changed = await writeTransaction(db, () => {
      const post = db.prepare('SELECT id FROM posts WHERE id = ? AND author_id = ? AND deleted_at IS NULL')
        .get(postId, request.userId!);
      if (!post) return false;
      db.prepare(`
        UPDATE posts
        SET title = COALESCE(?, title), content = COALESCE(?, content),
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE id = ?
      `).run(title === undefined ? null : title.trim(), content === undefined ? null : content.trim(), postId);
      return true;
    });
    if (!changed) {
      response.status(404).json({ error: 'post not found' });
      return;
    }
    response.status(200).json(getPostById(db, postId));
  });

  router.delete('/:id', requireAuth, async (request, response) => {
    const postId = Number(request.params.id);
    if (!Number.isInteger(postId) || postId < 1) {
      response.status(400).json({ error: 'post id is invalid' });
      return;
    }
    const deleted = await writeTransaction(db, () => {
      const result = db.prepare(`
        UPDATE posts SET deleted_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE id = ? AND author_id = ? AND deleted_at IS NULL
      `).run(postId, request.userId!);
      return result.changes > 0;
    });
    if (!deleted) {
      response.status(404).json({ error: 'post not found' });
      return;
    }
    response.status(204).end();
  });

  router.post('/:id/comments', requireAuth, async (request, response) => {
    const postId = Number(request.params.id);
    if (!Number.isInteger(postId) || postId < 1) {
      response.status(400).json({ error: 'post id is invalid' });
      return;
    }
    const { content, parentId } = request.body ?? {};
    if (typeof content !== 'string' || content.trim().length < 1 || content.trim().length > 10000) {
      response.status(400).json({ error: 'content must be between 1 and 10000 characters' });
      return;
    }
    if (parentId !== undefined && (!Number.isInteger(parentId) || parentId < 1)) {
      response.status(400).json({ error: 'parentId must be a positive integer' });
      return;
    }

    const result = await writeTransaction(db, () => {
      const post = db.prepare('SELECT id FROM posts WHERE id = ? AND deleted_at IS NULL').get(postId);
      if (!post) return { error: 'post not found' as const };
      if (parentId !== undefined) {
        const parent = db.prepare('SELECT id FROM comments WHERE id = ? AND post_id = ?').get(parentId, postId);
        if (!parent) return { error: 'parent comment not found in this post' as const };
      }
      const insertedId: number | bigint = db.prepare(`
        INSERT INTO comments (post_id, author_id, parent_id, content)
        VALUES (?, ?, ?, ?)
      `).run(postId, request.userId!, parentId ?? null, content.trim()).lastInsertRowid;
      return { id: Number(insertedId) };
    });

    if ('error' in result) {
      response.status(404).json({ error: result.error });
      return;
    }
    const row = db.prepare(`
      SELECT c.id, c.post_id, c.author_id, u.username AS author, c.parent_id,
             c.content, c.created_at, c.updated_at, c.deleted_at
      FROM comments c JOIN users u ON u.id = c.author_id
      WHERE c.id = ?
    `).get(result.id) as {
      id: number; post_id: number; author_id: number; author: string; parent_id: number | null;
      content: string; created_at: string; updated_at: string | null; deleted_at: string | null;
    } | undefined;
    response.status(201).json(row ? {
      id: row.id,
      postId: row.post_id,
      authorId: row.author_id,
      author: row.author,
      parentId: row.parent_id,
      content: row.content,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      deleted: row.deleted_at !== null,
      children: [],
    } : null);
  });

  router.patch('/:id/comments/:commentId', requireAuth, async (request, response) => {
    const postId = Number(request.params.id);
    const commentId = Number(request.params.commentId);
    if (!Number.isInteger(postId) || postId < 1 || !Number.isInteger(commentId) || commentId < 1) {
      response.status(400).json({ error: 'post or comment id is invalid' });
      return;
    }
    const { content } = request.body ?? {};
    if (typeof content !== 'string' || content.trim().length < 1 || content.trim().length > 10000) {
      response.status(400).json({ error: 'content must be between 1 and 10000 characters' });
      return;
    }
    const changed = await writeTransaction(db, () => {
      const result = db.prepare(`
        UPDATE comments SET content = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE id = ? AND post_id = ? AND author_id = ? AND deleted_at IS NULL
      `).run(content.trim(), commentId, postId, request.userId!);
      return result.changes > 0;
    });
    if (!changed) {
      response.status(404).json({ error: 'comment not found' });
      return;
    }
    response.status(200).json({ items: getCommentTree(db, postId) });
  });

  router.delete('/:id/comments/:commentId', requireAuth, async (request, response) => {
    const postId = Number(request.params.id);
    const commentId = Number(request.params.commentId);
    if (!Number.isInteger(postId) || postId < 1 || !Number.isInteger(commentId) || commentId < 1) {
      response.status(400).json({ error: 'post or comment id is invalid' });
      return;
    }
    const deleted = await writeTransaction(db, () => {
      const result = db.prepare(`
        UPDATE comments SET deleted_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE id = ? AND post_id = ? AND author_id = ? AND deleted_at IS NULL
      `).run(commentId, postId, request.userId!);
      return result.changes > 0;
    });
    if (!deleted) {
      response.status(404).json({ error: 'comment not found' });
      return;
    }
    response.status(204).end();
  });

  router.get('/:id', (request, response) => {
    const postId = Number(request.params.id);
    if (!Number.isInteger(postId) || postId < 1) {
      response.status(400).json({ error: 'post id is invalid' });
      return;
    }
    const post = getPostById(db, postId);
    if (!post) {
      response.status(404).json({ error: 'post not found' });
      return;
    }
    response.status(200).json(post);
  });

  return router;
}
