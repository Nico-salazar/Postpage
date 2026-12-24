import express from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { healthRouter } from './routes/health.js';
import { createPostsRouter } from './routes/posts.js';

export function createApp(db: DatabaseSync) {
  const app = express();

  app.use(express.json());
  app.use('/health', healthRouter);
  app.use('/api/posts', createPostsRouter(db));

  return app;
}
