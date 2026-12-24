import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { AuthError, loginUser, registerUser } from '../services/auth.js';

export function createAuthRouter(db: DatabaseSync): Router {
  const router = Router();

  router.post('/register', async (request, response, next) => {
    const { username, email, password } = request.body ?? {};
    if (typeof username !== 'string' || typeof email !== 'string' || typeof password !== 'string') {
      response.status(400).json({ error: 'username, email and password are required' });
      return;
    }
    try {
      response.status(201).json(await registerUser(db, { username, email, password }));
    } catch (error) {
      if (error instanceof AuthError) {
        response.status(error.status).json({ error: error.message });
        return;
      }
      next(error);
    }
  });

  router.post('/login', async (request, response, next) => {
    const { email, password } = request.body ?? {};
    if (typeof email !== 'string' || typeof password !== 'string') {
      response.status(400).json({ error: 'email and password are required' });
      return;
    }
    try {
      response.status(200).json(await loginUser(db, { email, password }));
    } catch (error) {
      if (error instanceof AuthError) {
        response.status(error.status).json({ error: error.message });
        return;
      }
      next(error);
    }
  });

  return router;
}
