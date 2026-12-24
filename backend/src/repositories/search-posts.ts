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
  author: string;
}

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

export function searchPosts(
  db: DatabaseSync,
  query: string,
  limit = DEFAULT_LIMIT,
  filters: { author?: string; tag?: string } = {},
): Array<PostSearchResult & { author: string }> {
  const term = query.trim();
  if (term.length === 0) return [];
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
    throw new RangeError(`limit must be between 1 and ${MAX_LIMIT}`);
  }

  const conditions = ['posts_fts MATCH ?', 'p.deleted_at IS NULL'];
  const bindings: (string | number)[] = [term];
  if (filters.author) {
    conditions.push('u.username = ? COLLATE NOCASE');
    bindings.push(filters.author);
  }
  if (filters.tag) {
    conditions.push('EXISTS (SELECT 1 FROM post_tags pt JOIN tags t ON t.id = pt.tag_id WHERE pt.post_id = p.id AND t.name = ? COLLATE NOCASE)');
    bindings.push(filters.tag);
  }
  bindings.push(limit);
  const rows = db.prepare(`
    SELECT p.id, p.author_id, p.title, p.content, p.created_at, u.username AS author,
           bm25(posts_fts) AS rank
    FROM posts_fts
    JOIN posts p ON p.id = posts_fts.rowid
    JOIN users u ON u.id = p.author_id
    WHERE ${conditions.join(' AND ')}
    ORDER BY rank, p.created_at DESC, p.id DESC
    LIMIT ?
  `).all(...bindings) as unknown as (PostSearchRow & { author: string })[];

  return rows.map((row) => ({
    id: row.id,
    authorId: row.author_id,
    title: row.title,
    content: row.content,
    createdAt: row.created_at,
    rank: row.rank,
    author: row.author,
  }));
}
