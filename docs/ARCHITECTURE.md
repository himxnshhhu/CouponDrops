# Coupon Drops: Architecture

This document is written for the project report. The diagrams use Mermaid and render on GitHub, or you can paste them into <https://mermaid.live> to export images.

## 1. System overview

```mermaid
flowchart LR
  subgraph Browser["Browser (client/)"]
    UI["HTML pages + components<br/>(loaded by loader.js)"]
    JS["ES modules<br/>shop · cart · wallet · swap · dashboard<br/>kyc · reports · settings · console · DropBot"]
    SW["Service worker<br/>(installable PWA)"]
  end

  subgraph Server["Node.js server (server/)"]
    EX["Express app<br/>helmet · rate limits · cookie auth"]
    RT["REST routes /api/*"]
    SV["Services<br/>ledger · market · coupons · trust · dashboard"]
    BOT["DropBot agent<br/>tool-use loop + offline fallback"]
    IO["Socket.IO<br/>live feed + notifications"]
    JOB["Expiry job (hourly)"]
  end

  DB[("SQLite<br/>coupondrops.db")]
  CL["Claude API<br/>(Anthropic)"]

  UI --> JS
  JS -- "fetch JSON (httpOnly cookie)" --> RT
  JS <-- "WebSocket events" --> IO
  EX --> RT --> SV --> DB
  RT --> BOT --> SV
  BOT -- "messages + tools" --> CL
  SV --> IO
  JOB --> DB
```

## 2. Layers

| Layer | Folder | Responsibility |
|---|---|---|
| Presentation | `client/pages`, `client/components`, `client/css` | Markup and styles (original design kept; v2 additions in `features.css`, `dark.css`) |
| Client logic | `client/js` | API calls, rendering, navigation (hash routes), session, realtime |
| HTTP API | `server/src/routes` | Validation (zod), auth checks, HTTP status codes |
| Business logic | `server/src/services` | Points ledger, purchases, swaps, trust score, recommendations, dashboard aggregates |
| AI assistant | `server/src/chat` | Tool definitions, Claude loop, knowledge base, offline mode |
| Data | `server/src/db` | Schema, connection, transactions, seed data |

## 3. Database (ER diagram)

```mermaid
erDiagram
  USERS ||--o{ LEDGER : "earns / spends"
  USERS ||--o{ WALLET_ITEMS : owns
  USERS ||--o{ CART_ITEMS : has
  USERS ||--o{ SWAPS : makes
  USERS ||--o{ VOTES : casts
  USERS ||--o{ REPORTS : files
  USERS ||--o{ KYC_SUBMISSIONS : submits
  USERS ||--o{ WITHDRAWALS : requests
  USERS ||--o{ NOTIFICATIONS : receives
  USERS ||--o{ PAYMENT_METHODS : saves
  USERS ||--o{ CHAT_MESSAGES : sends
  USERS ||--o{ COUPONS : uploads
  USERS ||--o{ PASSWORD_RESETS : requests
  KYC_SUBMISSIONS ||--o{ KYC_DOCUMENTS : includes
  COUPONS ||--o{ WALLET_ITEMS : "instance of"
  COUPONS ||--o{ CART_ITEMS : in
  COUPONS ||--o{ VOTES : rated
  COUPONS ||--o{ REPORTS : about
  WALLET_ITEMS ||--o| SWAPS : "offered in"

  USERS { int id PK; text email UK; text password_hash; text username UK; text role; text kyc_status; text theme }
  COUPONS { int id PK; text brand; text cat; text code_enc; text code_hash; text exp; int pts; int cost; text status; int uploader_id FK }
  LEDGER { int id PK; int user_id FK; int amount; text type; text description; text created_at }
  WALLET_ITEMS { int id PK; int user_id FK; int coupon_id FK; text source; text status; text acquired_at; text used_at }
  SWAPS { int id PK; int user_id FK; int offered_item_id FK; int wanted_coupon_id FK; int pts_delta }
  REPORTS { int id PK; text ref UK; int reporter_id FK; int coupon_id FK; text status }
  KYC_SUBMISSIONS { int id PK; int user_id FK; text doc_last4; text bank_acc_last4; text status }
  KYC_DOCUMENTS { int id PK; int submission_id FK; text side; text mime; text data_enc }
  PASSWORD_RESETS { int id PK; int user_id FK; text token_hash UK; text expires_at; text used_at }
  OUTBOX { int id PK; text to_email; text subject; text body }
```

Full column list: [`server/src/db/schema.sql`](../server/src/db/schema.sql).

**Design decisions**
- **Points ledger instead of a balance column.** Every earn/spend is an immutable row, and the balance is `SUM(amount)`. This gives a full audit trail and the dashboard charts for free, and a balance can never drift out of sync.
- **Transactions.** Purchase, checkout and swap each run in one SQLite transaction. A failed balance check rolls everything back (tested: an over-budget checkout leaves points and wallet untouched).
- **Encrypted codes.** `code_enc` is AES-256-GCM ciphertext. `code_hash` (HMAC-SHA256) detects duplicate uploads and links reports to coupons without storing plaintext.
- **Privacy by design.** KYC stores only the last 4 characters of document and bank numbers; the document images are AES-256-GCM encrypted and served only to admins. Deleted accounts are anonymised.
- **Sessions.** Every JWT carries the user's `session_version`; changing or resetting the password increments it, which invalidates every other session. Accounts with 2FA get a 5-minute "password OK" token first and a session only after a valid TOTP code.
- **Login wall.** Every `/api/*` route except `/auth/*`, `/config` and `/health` requires a session, and the frontend shows only the login, sign-up, reset and legal pages until you sign in.

## 4. Key flows

### Purchase

```mermaid
sequenceDiagram
  actor U as User
  participant C as Browser
  participant A as API
  participant DB as SQLite
  U->>C: Purchase & Reveal Code
  C->>A: POST /api/purchases {couponId, method}
  A->>DB: BEGIN
  A->>DB: check coupon active, not owned, balance ≥ cost
  A->>DB: ledger −cost, wallet_items +1, ledger +cashback, uploader +pts
  A->>DB: COMMIT
  A-->>C: { code, cashback, balance }
  C->>U: Scratch card reveals the code
  A--)C: Socket.IO "notification" to the uploader
```

### DropBot (Claude tool use)

```mermaid
sequenceDiagram
  actor U as User
  participant W as Chat widget
  participant S as /api/chat
  participant C as Claude API
  participant T as Tools (run as the user)
  U->>W: "Food deals under 100 pts?"
  W->>S: POST {message}
  S->>C: system prompt + history + tool definitions
  C-->>S: tool_use search_coupons{category:"Food", max_cost:100}
  S->>T: validate input (zod), query database
  T-->>S: coupons (never codes)
  S->>C: tool_result
  C-->>S: final text answer
  S-->>W: {reply, actions}
  W->>U: Answer (+ navigate / refresh cart)
```

**Why the bot can't leak codes:** the tools are the bot's only access to data, and no tool returns a coupon code. The user id comes from the session, never from the model. Spending points is not a tool, so the bot can add to the cart, but only the user can buy. The test `DropBot tools never return coupon codes` checks this.

Without `ANTHROPIC_API_KEY`, `chat/offline.js` answers common intents with the same tools, so the feature still demos offline.

## 5. Security checklist (OWASP Top 10 mapping)

| Risk | Mitigation in Coupon Drops |
|---|---|
| A01 Broken access control | `requireAuth` / `requireAdmin` middleware; every query is scoped to `req.user.id`; admin routes return 403 for members (tested) |
| A02 Cryptographic failures | bcrypt password hashes; AES-256-GCM coupon codes; secrets generated into `.env`, never committed |
| A03 Injection | Parameterised SQL everywhere (`?` placeholders); output escaped with `esc()` before insertion into HTML |
| A04 Insecure design | Ledger + transactions; bot cannot spend points; all-or-nothing checkout |
| A05 Security misconfiguration | `helmet` headers incl. Content-Security-Policy; `x-powered-by` off; JSON body size limit |
| A07 Identification & auth failures | Rate-limited login/signup/reset; same response for unknown emails; httpOnly SameSite cookie; TOTP two-step verification; single-use hashed reset tokens; sessions revoked on password change |
| A08 Data integrity | zod validation on every request body; tool inputs validated before execution |
| A09 Logging | Server logs unexpected errors; ledger is an audit log of every points movement |

## 6. Testing

`server/test/api.test.js` (run `npm test`) spins up the app against a fresh in-memory database and covers auth, catalogue privacy, purchases, checkout atomicity, swaps, moderation, uploader rewards, KYC/withdrawals, reports, settings, the dashboard, and DropBot safety. All 25 tests pass.
