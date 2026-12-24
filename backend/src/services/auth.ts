import { compare, hash } from 'bcryptjs';
import jwt, { type JwtPayload } from 'jsonwebtoken';
import type { DatabaseSync } from 'node:sqlite';

const ACCESS_TOKEN_TTL_SECONDS = 60 * 60;
const BCRYPT_ROUNDS = 12;

export interface PublicUser {
  id: number;
  username: string;
  email: string;
}

export class AuthError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = 'AuthError';
  }
}

function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error('JWT_SECRET must be set to a secret with at least 32 characters');
  }
  return secret;
}

function issueAccessToken(user: PublicUser): string {
  return jwt.sign({ username: user.username }, getJwtSecret(), {
    subject: String(user.id),
    expiresIn: ACCESS_TOKEN_TTL_SECONDS,
    issuer: 'postpage-api',
    audience: 'postpage-client',
    algorithm: 'HS256',
  });
}

export function verifyAccessToken(token: string): number | null {
  try {
    const payload = jwt.verify(token, getJwtSecret(), {
      issuer: 'postpage-api',
      audience: 'postpage-client',
      algorithms: ['HS256'],
    });
    if (typeof payload === 'string') return null;
    const subject = (payload as JwtPayload).sub;
    const userId = Number(subject);
    return Number.isInteger(userId) && userId > 0 ? userId : null;
  } catch {
    return null;
  }
}

export async function registerUser(
  db: DatabaseSync,
  input: { username: string; email: string; password: string },
): Promise<{ user: PublicUser; accessToken: string; expiresIn: number }> {
  const username = input.username.trim();
  const email = input.email.trim().toLowerCase();
  if (!/^[a-zA-Z0-9_.-]{3,30}$/.test(username)) {
    throw new AuthError('Username must be 3 to 30 characters and use letters, numbers, dot, underscore or hyphen', 400);
  }
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new AuthError('A valid email is required', 400);
  }
  if (input.password.length < 8 || input.password.length > 72) {
    throw new AuthError('Password must be between 8 and 72 characters', 400);
  }

  const existing = db.prepare('SELECT id FROM users WHERE username = ? OR email = ?').get(username, email);
  if (existing) throw new AuthError('Username or email is already registered', 409);

  const passwordHash = await hash(input.password, BCRYPT_ROUNDS);
  let insertedId: number | bigint;
  try {
    insertedId = db.prepare(
      'INSERT INTO users (username, email, password_hash) VALUES (?, ?, ?)'
    ).run(username, email, passwordHash).lastInsertRowid;
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'errcode' in error) {
      throw new AuthError('Username or email is already registered', 409);
    }
    throw error;
  }

  const user = { id: Number(insertedId), username, email };
  return { user, accessToken: issueAccessToken(user), expiresIn: ACCESS_TOKEN_TTL_SECONDS };
}

export async function loginUser(
  db: DatabaseSync,
  input: { email: string; password: string },
): Promise<{ user: PublicUser; accessToken: string; expiresIn: number }> {
  const email = input.email.trim().toLowerCase();
  const row = db.prepare(
    'SELECT id, username, email, password_hash FROM users WHERE email = ?'
  ).get(email) as (PublicUser & { password_hash: string }) | undefined;
  if (!row || !(await compare(input.password, row.password_hash))) {
    throw new AuthError('Email or password is incorrect', 401);
  }
  const user = { id: row.id, username: row.username, email: row.email };
  return { user, accessToken: issueAccessToken(user), expiresIn: ACCESS_TOKEN_TTL_SECONDS };
}
