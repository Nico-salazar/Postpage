import type { DatabaseSync } from 'node:sqlite';

export interface PostCursor {
  createdAt: string;
  id: number;
}

export interface PostListItem {
  id: number;
  title: string;
  content: string;
  createdAt: string;
  author: string;
}

export interface PostPage {
  items: PostListItem[];
  nextCursor: string | null;
}

export function getPostById(db: DatabaseSync, postId: number): PostListItem | null {
  const row = db.prepare(`
    SELECT p.id, p.title, p.content, p.created_at, u.username AS author
    FROM posts p JOIN users u ON u.id = p.author_id
    WHERE p.id = ? AND p.deleted_at IS NULL
  `).get(postId) as unknown as PostRow | undefined;
  if (!row) return null;
  return {
    id: row.id,
    title: row.title,
    content: row.content,
    createdAt: row.created_at,
    author: row.author,
  };
}

interface PostRow {
  id: number;
  title: string;
  content: string;
  created_at: string;
  author: string;
}

const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 50;

export function encodePostCursor(cursor: PostCursor): string {
  return Buffer.from(JSON.stringify(cursor)).toString('base64url');
}

export function decodePostCursor(value: string): PostCursor | null {
  try {
    const parsed: unknown = JSON.parse(Buffer.from(value, 'base64url').toString('utf8'));
    if (typeof parsed !== 'object' || parsed === null) return null;
    if (!('createdAt' in parsed) || !('id' in parsed)) return null;
    if (typeof parsed.createdAt !== 'string' || !Number.isInteger(parsed.id) || typeof parsed.id !== 'number') {
      return null;
    }
    if (Number.isNaN(Date.parse(parsed.createdAt)) || parsed.id < 1) return null;
    return { createdAt: parsed.createdAt, id: parsed.id };
  } catch {
    return null;
  }
}

export function listPosts(
  db: DatabaseSync,
  cursor: PostCursor | null,
  limit = DEFAULT_LIMIT,
): PostPage {
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
    throw new RangeError(`limit must be between 1 and ${MAX_LIMIT}`);
  }

  const rows = (cursor
    ? db.prepare(`
        SELECT p.id, p.title, p.content, p.created_at, u.username AS author
        FROM posts p JOIN users u ON u.id = p.author_id
        WHERE p.deleted_at IS NULL
          AND (p.created_at < ? OR (p.created_at = ? AND p.id < ?))
        ORDER BY p.created_at DESC, p.id DESC
        LIMIT ?
      `).all(cursor.createdAt, cursor.createdAt, cursor.id, limit + 1)
    : db.prepare(`
        SELECT p.id, p.title, p.content, p.created_at, u.username AS author
        FROM posts p JOIN users u ON u.id = p.author_id
        WHERE p.deleted_at IS NULL
        ORDER BY p.created_at DESC, p.id DESC
        LIMIT ?
      `).all(limit + 1)) as unknown as PostRow[];

  const hasMore = rows.length > limit;
  const pageRows = hasMore ? rows.slice(0, limit) : rows;
  const items = pageRows.map((row) => ({
    id: row.id,
    title: row.title,
    content: row.content,
    createdAt: row.created_at,
    author: row.author,
  }));
  const last = pageRows.at(-1);

  return {
    items,
    nextCursor: hasMore && last
      ? encodePostCursor({ createdAt: last.created_at, id: last.id })
      : null,
  };
}
