import type { DatabaseSync } from 'node:sqlite';

export interface PostSearchResult {
  id: number;
  authorId: number;
  title: string;
  content: string;
  createdAt: string;
  rank: number;
}

interface PostSearchRow {
  id: number;
  author_id: number;
  title: string;
  content: string;
  created_at: string;
  rank: number;
}

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

export function searchPosts(
  db: DatabaseSync,
  query: string,
  limit = DEFAULT_LIMIT,
): PostSearchResult[] {
  const term = query.trim();
  if (term.length === 0) return [];
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
    throw new RangeError(`limit must be between 1 and ${MAX_LIMIT}`);
  }

  const rows = db.prepare(`
    SELECT p.id, p.author_id, p.title, p.content, p.created_at,
           bm25(posts_fts) AS rank
    FROM posts_fts
    JOIN posts p ON p.id = posts_fts.rowid
    WHERE posts_fts MATCH ? AND p.deleted_at IS NULL
    ORDER BY rank, p.created_at DESC, p.id DESC
    LIMIT ?
  `).all(term, limit) as unknown as PostSearchRow[];

  return rows.map((row) => ({
    id: row.id,
    authorId: row.author_id,
    title: row.title,
    content: row.content,
    createdAt: row.created_at,
    rank: row.rank,
  }));
}
