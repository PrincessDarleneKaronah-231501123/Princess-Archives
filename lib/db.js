'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.join(__dirname, '..', 'data');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
const DB_PATH = path.join(DATA_DIR, 'archive.sqlite');

function initDatabase() {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });

  const db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS submissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      dossier_code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      photo_filename TEXT,
      photo_original_name TEXT,
      photo_mime TEXT,
      photo_size INTEGER,
      photo_caption TEXT,
      skip_reason TEXT,
      review_2026 TEXT,
      say_it_with_chest TEXT,
      one_last_thing TEXT,
      created_at TEXT NOT NULL,
      user_agent TEXT
    );

    CREATE TABLE IF NOT EXISTS admin_sessions (
      token_hash TEXT PRIMARY KEY,
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS member_sessions (
      token_hash TEXT PRIMARY KEY,
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_submissions_created_at
      ON submissions (created_at DESC);

    CREATE INDEX IF NOT EXISTS idx_sessions_expires_at
      ON admin_sessions (expires_at);

    CREATE INDEX IF NOT EXISTS idx_member_sessions_expires_at
      ON member_sessions (expires_at);
  `);

  // Safe migration for existing databases created before skip_reason was added
  const cols = db.prepare('PRAGMA table_info(submissions)').all();
  const hasSkipReason = cols.some((c) => c.name === 'skip_reason');
  if (!hasSkipReason) {
    db.exec('ALTER TABLE submissions ADD COLUMN skip_reason TEXT;');
  }

  const statements = {
    insertSubmission: db.prepare(`
      INSERT INTO submissions (
        dossier_code,
        name,
        photo_filename,
        photo_original_name,
        photo_mime,
        photo_size,
        photo_caption,
        skip_reason,
        review_2026,
        say_it_with_chest,
        one_last_thing,
        created_at,
        user_agent
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `),
    listSubmissions: db.prepare(`
      SELECT
        id,
        dossier_code,
        name,
        photo_filename,
        photo_original_name,
        photo_mime,
        photo_size,
        photo_caption,
        skip_reason,
        review_2026,
        say_it_with_chest,
        one_last_thing,
        created_at
      FROM submissions
      ORDER BY created_at DESC, id DESC
    `),
    getSubmissionById: db.prepare(`
      SELECT
        id,
        dossier_code,
        name,
        photo_filename,
        photo_original_name,
        photo_mime,
        photo_size,
        photo_caption,
        skip_reason,
        review_2026,
        say_it_with_chest,
        one_last_thing,
        created_at
      FROM submissions
      WHERE id = ?
    `),
    deleteSubmissionById: db.prepare(`
      DELETE FROM submissions WHERE id = ?
    `),
    insertSession: db.prepare(`
      INSERT INTO admin_sessions (token_hash, created_at, expires_at)
      VALUES (?, ?, ?)
    `),
    getSession: db.prepare(`
      SELECT token_hash, created_at, expires_at
      FROM admin_sessions
      WHERE token_hash = ?
    `),
    deleteSession: db.prepare(`
      DELETE FROM admin_sessions WHERE token_hash = ?
    `),
    pruneExpiredSessions: db.prepare(`
      DELETE FROM admin_sessions WHERE expires_at <= ?
    `),
    insertMemberSession: db.prepare(`
      INSERT INTO member_sessions (token_hash, created_at, expires_at)
      VALUES (?, ?, ?)
    `),
    getMemberSession: db.prepare(`
      SELECT token_hash, created_at, expires_at
      FROM member_sessions
      WHERE token_hash = ?
    `),
    deleteMemberSession: db.prepare(`
      DELETE FROM member_sessions WHERE token_hash = ?
    `),
    pruneExpiredMemberSessions: db.prepare(`
      DELETE FROM member_sessions WHERE expires_at <= ?
    `),
    stats: db.prepare(`
      SELECT
        COUNT(*) AS total_submissions,
        SUM(CASE WHEN photo_filename IS NOT NULL THEN 1 ELSE 0 END) AS total_photos,
        MAX(created_at) AS latest_submission_at
      FROM submissions
    `),
  };

  return { db, statements, UPLOADS_DIR, DB_PATH };
}

module.exports = { initDatabase, DATA_DIR, UPLOADS_DIR, DB_PATH };
