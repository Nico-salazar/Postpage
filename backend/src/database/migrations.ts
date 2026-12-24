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
  {
    version: 4,
    sql: `
      CREATE VIRTUAL TABLE posts_fts USING fts5(
        title,
        content,
        content='posts',
        content_rowid='id',
        tokenize='unicode61 remove_diacritics 2'
      );

      INSERT INTO posts_fts (rowid, title, content)
        SELECT id, title, content FROM posts WHERE deleted_at IS NULL;

      CREATE TRIGGER posts_fts_insert AFTER INSERT ON posts
      WHEN new.deleted_at IS NULL
      BEGIN
        INSERT INTO posts_fts (rowid, title, content)
        VALUES (new.id, new.title, new.content);
      END;

      CREATE TRIGGER posts_fts_update AFTER UPDATE OF title, content ON posts
      WHEN old.deleted_at IS NULL AND new.deleted_at IS NULL
      BEGIN
        INSERT INTO posts_fts (posts_fts, rowid, title, content)
        VALUES ('delete', old.id, old.title, old.content);
        INSERT INTO posts_fts (rowid, title, content)
        VALUES (new.id, new.title, new.content);
      END;

      CREATE TRIGGER posts_fts_soft_delete AFTER UPDATE OF deleted_at ON posts
      WHEN old.deleted_at IS NULL AND new.deleted_at IS NOT NULL
      BEGIN
        INSERT INTO posts_fts (posts_fts, rowid, title, content)
        VALUES ('delete', old.id, old.title, old.content);
      END;

      CREATE TRIGGER posts_fts_restore AFTER UPDATE OF deleted_at ON posts
      WHEN old.deleted_at IS NOT NULL AND new.deleted_at IS NULL
      BEGIN
        INSERT INTO posts_fts (rowid, title, content)
        VALUES (new.id, new.title, new.content);
      END;

      CREATE TRIGGER posts_fts_delete AFTER DELETE ON posts
      WHEN old.deleted_at IS NULL
      BEGIN
        INSERT INTO posts_fts (posts_fts, rowid, title, content)
        VALUES ('delete', old.id, old.title, old.content);
      END;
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
