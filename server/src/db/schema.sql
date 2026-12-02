-- Coupon Drops database schema (SQLite).
-- All timestamps are ISO-8601 UTC strings. Points are integers.

CREATE TABLE IF NOT EXISTS users (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  email               TEXT    NOT NULL UNIQUE COLLATE NOCASE,
  password_hash       TEXT    NOT NULL,
  first_name          TEXT    NOT NULL,
  last_name           TEXT    NOT NULL,
  username            TEXT    NOT NULL UNIQUE COLLATE NOCASE,
  phone               TEXT,
  bio                 TEXT,
  role                TEXT    NOT NULL DEFAULT 'user' CHECK (role IN ('user','admin')),
  referral_code       TEXT    NOT NULL UNIQUE,
  referred_by         INTEGER REFERENCES users(id),
  username_changed_at TEXT,
  tfa_enabled         INTEGER NOT NULL DEFAULT 0,
  tfa_method          TEXT    NOT NULL DEFAULT 'app',
  notify_enabled      INTEGER NOT NULL DEFAULT 1,
  privacy_public      INTEGER NOT NULL DEFAULT 1,   -- show username in the public swap feed
  marketing_opt_in    INTEGER NOT NULL DEFAULT 0,
  linked_google       INTEGER NOT NULL DEFAULT 0,
  theme               TEXT    NOT NULL DEFAULT 'light' CHECK (theme IN ('light','dark')),
  language            TEXT    NOT NULL DEFAULT 'English (India)',
  currency            TEXT    NOT NULL DEFAULT 'INR (₹)',
  timezone            TEXT    NOT NULL DEFAULT 'IST (UTC+5:30)',
  date_format         TEXT    NOT NULL DEFAULT 'DD/MM/YYYY',
  kyc_status          TEXT    NOT NULL DEFAULT 'none' CHECK (kyc_status IN ('none','pending','approved','rejected')),
  created_at          TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  deleted_at          TEXT
);

CREATE TABLE IF NOT EXISTS coupons (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  brand       TEXT    NOT NULL,
  cat         TEXT    NOT NULL,
  icon        TEXT    NOT NULL,
  code_enc    TEXT    NOT NULL,             -- AES-256-GCM ciphertext, never returned in listings
  code_hash   TEXT    NOT NULL,             -- HMAC of the normalised code, for duplicate detection
  disc        TEXT    NOT NULL,
  exp         TEXT    NOT NULL,             -- ISO date (YYYY-MM-DD)
  pts         INTEGER NOT NULL,             -- points value (swaps, uploader reward)
  cost        INTEGER NOT NULL,             -- shop price in points
  est_saving  INTEGER NOT NULL DEFAULT 100, -- estimated rupee saving when used
  descr       TEXT    NOT NULL DEFAULT '',
  min_order   TEXT,
  terms       TEXT,
  status      TEXT    NOT NULL DEFAULT 'active' CHECK (status IN ('pending','active','rejected','expired','removed')),
  uploader_id INTEGER REFERENCES users(id),
  created_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_coupons_status ON coupons(status);
CREATE INDEX IF NOT EXISTS idx_coupons_hash ON coupons(code_hash);

-- Double-entry style points ledger: the balance is SUM(amount) for a user.
CREATE TABLE IF NOT EXISTS ledger (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL REFERENCES users(id),
  amount      INTEGER NOT NULL,
  type        TEXT    NOT NULL,
  description TEXT    NOT NULL,
  ref_id      INTEGER,
  created_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_ledger_user ON ledger(user_id, created_at);

-- Coupons a user owns.
CREATE TABLE IF NOT EXISTS wallet_items (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id        INTEGER NOT NULL REFERENCES users(id),
  coupon_id      INTEGER NOT NULL REFERENCES coupons(id),
  source         TEXT    NOT NULL CHECK (source IN ('purchase','checkout','swap')),
  price_pts      INTEGER NOT NULL DEFAULT 0,
  payment_method TEXT    NOT NULL DEFAULT 'points' CHECK (payment_method IN ('points','upi','swap')),
  status         TEXT    NOT NULL DEFAULT 'active' CHECK (status IN ('active','used','swapped','expired')),
  acquired_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  used_at        TEXT
);
CREATE INDEX IF NOT EXISTS idx_wallet_user ON wallet_items(user_id, status);
CREATE INDEX IF NOT EXISTS idx_wallet_coupon ON wallet_items(coupon_id, acquired_at);

CREATE TABLE IF NOT EXISTS cart_items (
  user_id   INTEGER NOT NULL REFERENCES users(id),
  coupon_id INTEGER NOT NULL REFERENCES coupons(id),
  added_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (user_id, coupon_id)
);

CREATE TABLE IF NOT EXISTS swaps (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id           INTEGER NOT NULL REFERENCES users(id),
  offered_item_id   INTEGER NOT NULL REFERENCES wallet_items(id),
  offered_coupon_id INTEGER NOT NULL REFERENCES coupons(id),
  wanted_coupon_id  INTEGER NOT NULL REFERENCES coupons(id),
  received_item_id  INTEGER REFERENCES wallet_items(id),
  pts_delta         INTEGER NOT NULL DEFAULT 0,   -- points the user paid (+) or received (-)
  created_at        TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- "Worked / didn't work" community votes, one per user per coupon.
CREATE TABLE IF NOT EXISTS votes (
  user_id    INTEGER NOT NULL REFERENCES users(id),
  coupon_id  INTEGER NOT NULL REFERENCES coupons(id),
  worked     INTEGER NOT NULL,
  created_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (user_id, coupon_id)
);

CREATE TABLE IF NOT EXISTS reports (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  ref         TEXT    NOT NULL UNIQUE,
  reporter_id INTEGER NOT NULL REFERENCES users(id),
  type        TEXT    NOT NULL,
  target      TEXT    NOT NULL,
  brand       TEXT,
  description TEXT    NOT NULL,
  email       TEXT,
  coupon_id   INTEGER REFERENCES coupons(id),
  status      TEXT    NOT NULL DEFAULT 'open' CHECK (status IN ('open','upheld','dismissed')),
  created_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  resolved_at TEXT
);

-- KYC: only masked document/bank numbers are stored (privacy by design).
CREATE TABLE IF NOT EXISTS kyc_submissions (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id        INTEGER NOT NULL REFERENCES users(id),
  full_name      TEXT    NOT NULL,
  dob            TEXT    NOT NULL,
  gender         TEXT    NOT NULL,
  phone          TEXT    NOT NULL,
  email          TEXT    NOT NULL,
  address        TEXT    NOT NULL,
  doc_type       TEXT    NOT NULL,
  doc_last4      TEXT    NOT NULL,
  bank_holder    TEXT    NOT NULL,
  bank_acc_last4 TEXT    NOT NULL,
  ifsc           TEXT    NOT NULL,
  bank_name      TEXT    NOT NULL,
  status         TEXT    NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  created_at     TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  reviewed_at    TEXT
);

CREATE TABLE IF NOT EXISTS withdrawals (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id),
  points     INTEGER NOT NULL,
  amount_inr INTEGER NOT NULL,
  status     TEXT    NOT NULL DEFAULT 'requested' CHECK (status IN ('requested','paid','rejected')),
  created_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS notifications (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id),
  type       TEXT    NOT NULL,
  title      TEXT    NOT NULL,
  body       TEXT    NOT NULL,
  page       TEXT,
  is_read    INTEGER NOT NULL DEFAULT 0,
  created_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id, is_read);

CREATE TABLE IF NOT EXISTS payment_methods (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id),
  kind       TEXT    NOT NULL CHECK (kind IN ('card','upi')),
  label      TEXT    NOT NULL,   -- masked, e.g. "•••• 4321" or "abc@okaxis"
  detail     TEXT    NOT NULL,   -- e.g. "Visa · Expires 08/28"
  is_primary INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS support_tickets (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id),
  subject    TEXT    NOT NULL,
  message    TEXT    NOT NULL,
  status     TEXT    NOT NULL DEFAULT 'open',
  created_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS feedback (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id),
  type       TEXT    NOT NULL,
  message    TEXT    NOT NULL,
  created_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS news (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  kind       TEXT    NOT NULL CHECK (kind IN ('deal','update')),
  tag        TEXT    NOT NULL,
  tag_color  TEXT    NOT NULL,
  title      TEXT    NOT NULL,
  meta       TEXT    NOT NULL,
  created_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- DropBot conversation history (text only).
CREATE TABLE IF NOT EXISTS chat_messages (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id),
  role       TEXT    NOT NULL CHECK (role IN ('user','assistant')),
  content    TEXT    NOT NULL,
  created_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_chat_user ON chat_messages(user_id, id);

-- ===== v2.4 additions =====

-- Password reset tokens (only a SHA-256 hash of the token is stored).
CREATE TABLE IF NOT EXISTS password_resets (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id),
  token_hash TEXT    NOT NULL UNIQUE,
  expires_at TEXT    NOT NULL,
  used_at    TEXT,
  created_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- KYC files (front/back of ID, selfie), AES-256-GCM encrypted at rest.
CREATE TABLE IF NOT EXISTS kyc_documents (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  submission_id INTEGER NOT NULL REFERENCES kyc_submissions(id),
  user_id       INTEGER NOT NULL REFERENCES users(id),
  side          TEXT    NOT NULL CHECK (side IN ('front','back','selfie')),
  mime          TEXT    NOT NULL,
  size_bytes    INTEGER NOT NULL,
  data_enc      TEXT    NOT NULL,
  created_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- Development mailer: emails are stored here (and printed to the server log)
-- instead of being sent, because no email provider is configured.
CREATE TABLE IF NOT EXISTS outbox (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  to_email   TEXT    NOT NULL,
  subject    TEXT    NOT NULL,
  body       TEXT    NOT NULL,
  created_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
