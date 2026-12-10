import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const databasePath = process.env.KLASSENDECK_DB
  ? resolve(process.env.KLASSENDECK_DB)
  : fileURLToPath(new URL('../data/klassendeck.sqlite', import.meta.url));

export function openDatabase(path = databasePath) {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS accounts (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      username TEXT NOT NULL COLLATE NOCASE UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('admin','teacher')),
      created_at INTEGER NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS single_admin ON accounts(role) WHERE role = 'admin';
    CREATE TABLE IF NOT EXISTS invitations (
      id INTEGER PRIMARY KEY,
      recipient TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      created_by INTEGER NOT NULL REFERENCES accounts(id),
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      redeemed_at INTEGER,
      redeemed_by INTEGER REFERENCES accounts(id),
      revoked_at INTEGER,
      CHECK (redeemed_at IS NULL OR revoked_at IS NULL)
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires_at);
  `);
  // Additive migration for existing installations; never recreate or reset accounts.
  transaction(db, () => {
    const columns = new Set(db.prepare('PRAGMA table_info(accounts)').all().map(row => row.name));
    if (!columns.has('access_status')) db.exec("ALTER TABLE accounts ADD COLUMN access_status TEXT NOT NULL DEFAULT 'active' CHECK(access_status IN ('active','restricted','blocked'))");
    if (!columns.has('access_reason')) db.exec("ALTER TABLE accounts ADD COLUMN access_reason TEXT NOT NULL DEFAULT ''");
    if (!columns.has('access_updated_at')) db.exec('ALTER TABLE accounts ADD COLUMN access_updated_at INTEGER');
  });
  return db;
}

export function transaction(db, work) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
