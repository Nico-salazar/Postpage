import type { DatabaseSync } from 'node:sqlite';

export interface CommentNode {
  id: number;
  postId: number;
  authorId: number;
  author: string;
  parentId: number | null;
  content: string | null;
  createdAt: string;
  updatedAt: string | null;
  deleted: boolean;
  children: CommentNode[];
}

interface CommentRow {
  id: number;
  post_id: number;
  author_id: number;
  author: string;
  parent_id: number | null;
  content: string;
  created_at: string;
  updated_at: string | null;
  deleted_at: string | null;
}

export function getCommentTree(db: DatabaseSync, postId: number): CommentNode[] {
  const rows = db.prepare(`
    WITH RECURSIVE thread(id, depth) AS (
      SELECT id, 0 FROM comments WHERE post_id = ? AND parent_id IS NULL
      UNION ALL
      SELECT c.id, thread.depth + 1
      FROM comments c JOIN thread ON c.parent_id = thread.id
      WHERE c.post_id = ?
    )
    SELECT c.*, u.username AS author
    FROM thread JOIN comments c ON c.id = thread.id
    JOIN users u ON u.id = c.author_id
    ORDER BY thread.depth, c.created_at, c.id
  `).all(postId, postId) as unknown as CommentRow[];

  const nodes = new Map<number, CommentNode>();
  const roots: CommentNode[] = [];

  for (const row of rows) {
    const node: CommentNode = {
      id: row.id,
      postId: row.post_id,
      authorId: row.author_id,
      author: row.author,
      parentId: row.parent_id,
      content: row.deleted_at === null ? row.content : null,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      deleted: row.deleted_at !== null,
      children: [],
    };
    nodes.set(node.id, node);
    if (node.parentId === null) {
      roots.push(node);
    } else {
      const parent = nodes.get(node.parentId);
      if (!parent) throw new Error('Comment parent missing from thread');
      parent.children.push(node);
    }
  }
  return roots;
}
