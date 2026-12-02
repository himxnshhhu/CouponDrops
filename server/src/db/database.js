/**
 * SQLite connection (Node's built-in node:sqlite driver — no native build step)
 * plus a small transaction helper.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { config } from '../config.js';

const here = path.dirname(fileURLToPath(import.meta.url));

function open(dbPath) {
  if (dbPath !== ':memory:') fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const conn = new DatabaseSync(dbPath);
  conn.exec('PRAGMA foreign_keys = ON;');
  if (dbPath !== ':memory:') conn.exec('PRAGMA journal_mode = WAL;');
  conn.exec(fs.readFileSync(path.join(here, 'schema.sql'), 'utf8'));
  migrate(conn);
  return conn;
}

/**
 * Columns added after the first release. CREATE TABLE IF NOT EXISTS doesn't
 * alter existing tables, so older database files get them added here.
 */
const COLUMN_MIGRATIONS = [
  ['users', 'avatar_mime', 'TEXT'],
  ['users', 'avatar_data', 'TEXT'],           // base64 image, ≤ 300 KB
  ['users', 'avatar_updated_at', 'TEXT'],
  ['users', 'totp_secret', 'TEXT'],           // encrypted; set once 2FA is confirmed
  ['users', 'totp_pending', 'TEXT'],          // encrypted; during setup
  ['users', 'session_version', 'INTEGER NOT NULL DEFAULT 0'],
  ['support_tickets', 'closed_at', 'TEXT'],
];

function migrate(conn) {
  for (const [table, column, type] of COLUMN_MIGRATIONS) {
    const exists = conn.prepare(`PRAGMA table_info(${table})`).all().some(c => c.name === column);
    if (!exists) conn.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
  }
}

export const db = open(config.dbPath);

/** Prepared-statement cache. */
const cache = new Map();
function stmt(sql) {
  let s = cache.get(sql);
  if (!s) { s = db.prepare(sql); cache.set(sql, s); }
  return s;
}

export const get = (sql, ...params) => stmt(sql).get(...params);
export const all = (sql, ...params) => stmt(sql).all(...params);
export const run = (sql, ...params) => stmt(sql).run(...params);

let depth = 0;
/**
 * Run `fn` inside a transaction. Everything commits together or nothing does,
 * which keeps points and coupon ownership consistent (e.g. checkout).
 * Nested calls join the outer transaction.
 */
export function transaction(fn) {
  if (depth > 0) return fn();
  db.exec('BEGIN IMMEDIATE');
  depth++;
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  } finally {
    depth--;
  }
}

export const nowIso = () => new Date().toISOString();
