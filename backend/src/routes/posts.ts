import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { decodePostCursor, listPosts } from '../repositories/list-posts.js';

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

  return router;
}
