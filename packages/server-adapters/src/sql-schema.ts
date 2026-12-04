/**
 * Portable DDL schemas for SQLite / Cloudflare D1 and PostgreSQL (Drizzle / Prisma).
 */

export const SQLITE_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS masadora_wallets (
  user_id TEXT PRIMARY KEY,
  balance INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS masadora_free_packs (
  user_id TEXT NOT NULL,
  pack_id TEXT NOT NULL,
  balance INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, pack_id)
);

CREATE TABLE IF NOT EXISTS masadora_owned (
  user_id TEXT NOT NULL,
  pack_id TEXT NOT NULL,
  card_id TEXT NOT NULL,
  finish TEXT NOT NULL,
  copies INTEGER NOT NULL DEFAULT 1,
  serial_number INTEGER,
  first_acquired_at TEXT NOT NULL,
  PRIMARY KEY (user_id, pack_id, card_id, finish)
);

CREATE TABLE IF NOT EXISTS masadora_equipped (
  user_id TEXT NOT NULL,
  card_id TEXT NOT NULL,
  finish TEXT NOT NULL,
  pack_id TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, card_id)
);

CREATE TABLE IF NOT EXISTS masadora_openings (
  opening_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  pack_id TEXT NOT NULL,
  pack_name TEXT NOT NULL,
  cost INTEGER NOT NULL,
  source TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  cards_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (user_id, idempotency_key)
);

CREATE TABLE IF NOT EXISTS masadora_serials (
  pack_id TEXT NOT NULL,
  card_id TEXT NOT NULL,
  finish TEXT NOT NULL,
  next_serial INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (pack_id, card_id, finish)
);
`;

export const POSTGRES_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS masadora_wallets (
  user_id TEXT PRIMARY KEY,
  balance INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS masadora_free_packs (
  user_id TEXT NOT NULL,
  pack_id TEXT NOT NULL,
  balance INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, pack_id)
);

CREATE TABLE IF NOT EXISTS masadora_owned (
  user_id TEXT NOT NULL,
  pack_id TEXT NOT NULL,
  card_id TEXT NOT NULL,
  finish TEXT NOT NULL,
  copies INTEGER NOT NULL DEFAULT 1,
  serial_number INTEGER,
  first_acquired_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, pack_id, card_id, finish)
);

CREATE TABLE IF NOT EXISTS masadora_equipped (
  user_id TEXT NOT NULL,
  card_id TEXT NOT NULL,
  finish TEXT NOT NULL,
  pack_id TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, card_id)
);

CREATE TABLE IF NOT EXISTS masadora_openings (
  opening_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  pack_id TEXT NOT NULL,
  pack_name TEXT NOT NULL,
  cost INTEGER NOT NULL,
  source TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  cards_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, idempotency_key)
);

CREATE TABLE IF NOT EXISTS masadora_serials (
  pack_id TEXT NOT NULL,
  card_id TEXT NOT NULL,
  finish TEXT NOT NULL,
  next_serial INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (pack_id, card_id, finish)
);
`;
