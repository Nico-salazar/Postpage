import express from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { healthRouter } from './routes/health.js';
import { createPostsRouter } from './routes/posts.js';
import { createAuthRouter } from './routes/auth.js';

export function createApp(db: DatabaseSync) {
  const app = express();

  app.use(express.json());
  app.use('/health', healthRouter);
  app.use('/api/auth', createAuthRouter(db));
  app.use('/api/posts', createPostsRouter(db));

  app.use((error: unknown, _request: express.Request, response: express.Response, _next: express.NextFunction) => {
    console.error('Request failed:', error);
    response.status(500).json({ error: 'Internal server error' });
  });

  return app;
}
