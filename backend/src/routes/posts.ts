import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { decodePostCursor, getPostById, listPosts } from '../repositories/list-posts.js';
import { getCommentTree } from '../repositories/comment-tree.js';

export function createPostsRouter(db: DatabaseSync): Router {
  const router = Router();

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

    response.status(200).json(listPosts(db, cursor, limit));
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
