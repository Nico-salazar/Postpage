import type { DatabaseSync } from 'node:sqlite';
import { writeTransaction } from './sqlite.js';

const migrations = [
  {
    version: 1,
    sql: `
      CREATE TABLE users (
        id INTEGER PRIMARY KEY,
        username TEXT NOT NULL UNIQUE,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      );
      CREATE TABLE posts (
        id INTEGER PRIMARY KEY,
        author_id INTEGER NOT NULL REFERENCES users(id),
        title TEXT NOT NULL,
        content TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        updated_at TEXT,
        deleted_at TEXT
      );
      CREATE TABLE comments (
        id INTEGER PRIMARY KEY,
        post_id INTEGER NOT NULL REFERENCES posts(id),
        author_id INTEGER NOT NULL REFERENCES users(id),
        parent_id INTEGER,
        content TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        updated_at TEXT,
        deleted_at TEXT,
        UNIQUE (post_id, id),
        FOREIGN KEY (post_id, parent_id) REFERENCES comments(post_id, id),
        CHECK (parent_id IS NULL OR parent_id != id)
      );
      CREATE TABLE tags (
        id INTEGER PRIMARY KEY,
        name TEXT NOT NULL UNIQUE
      );
      CREATE TABLE post_tags (
        post_id INTEGER NOT NULL REFERENCES posts(id),
        tag_id INTEGER NOT NULL REFERENCES tags(id),
        PRIMARY KEY (post_id, tag_id)
      );
    `,
  },
  {
    version: 2,
    sql: `
      CREATE INDEX idx_posts_active_cursor
        ON posts (created_at DESC, id DESC)
        WHERE deleted_at IS NULL;
      CREATE INDEX idx_posts_active_author_cursor
        ON posts (author_id, created_at DESC, id DESC)
        WHERE deleted_at IS NULL;
    `,
  },
  {
    version: 3,
    sql: `
      CREATE INDEX idx_comments_post_parent_created
        ON comments (post_id, parent_id, created_at, id);
      CREATE INDEX idx_post_tags_tag_post
        ON post_tags (tag_id, post_id);
    `,
  },
];

export async function migrate(db: DatabaseSync): Promise<void> {
  await writeTransaction(db, () => {
    db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    )`);
    const applied = db.prepare('SELECT version FROM schema_migrations');
    const versions = new Set(applied.all().map((row) => row.version));
    const record = db.prepare('INSERT INTO schema_migrations (version) VALUES (?)');
    for (const migration of migrations) {
      if (versions.has(migration.version)) continue;
      db.exec(migration.sql);
      record.run(migration.version);
    }
  });
}
