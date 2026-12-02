# Coupon Drops

**Your Need. Our Chore.**

Coupon Drops is a coupon-sharing and exchange platform. Users turn unused discount codes into savings: they upload coupons, buy them with points, swap them, and get help from **DropBot**, an AI assistant.

Version 2 (major project) turns the original frontend prototype into a full-stack application with a Node.js backend, a SQLite database, real accounts, a points ledger, a live swap market, an admin console and DropBot.

## 🔗 Links

| What | Link |
|---|---|
| 🌐 **Live website** (frontend, GitHub Pages) | **https://himxnshhhu.github.io/CouponDrops/** |
| ⚙️ **Backend API** (Render) | https://coupon-drops.onrender.com |
| ❤️ Backend health check | https://coupon-drops.onrender.com/api/health |
| 📖 API reference | https://coupon-drops.onrender.com/docs |
| 💻 Source code | https://github.com/himxnshhhu/CouponDrops |
| 🚀 Deploy workflow runs (GitHub Actions) | https://github.com/himxnshhhu/CouponDrops/actions |
| 🧩 Architecture and diagrams | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| 🕰️ Original v1 website (minor project) | https://github.com/himxnshhhu/CouponDrops-Prototype |

> The backend runs on Render's free plan. It sleeps after about 15 minutes without visitors, so **the first request after a break takes about 30 seconds**. Open the health-check link a minute before a demo to wake it up.

### Demo accounts

| Role | Email | Password |
|---|---|---|
| Member (6 months of history, 2,460 pts) | `demo@coupondrops.test` | `Demo@1234` |
| Admin (Admin Console in the ⋯ menu) | `admin@coupondrops.test` | `Admin@1234` |
| Community user | `priya_saves@coupondrops.test` | `Community@1234` |

These are demo accounts created by `server/src/db/seed-data.js`. You can also sign up (1,000 welcome points). On the free hosting plan the database resets to this demo data whenever the server restarts or redeploys.

---

## 1. How it is hosted

The project is split into two parts that are deployed separately, just like most real web apps:

```mermaid
flowchart LR
  U["👤 User's browser"]
  subgraph GH["GitHub"]
    REPO["Repository<br/>himxnshhhu/CouponDrops"]
    ACT["GitHub Actions<br/>pages.yml workflow"]
    PAGES["GitHub Pages<br/>frontend: HTML, CSS, JS"]
  end
  subgraph RENDER["Render"]
    API["Node.js + Express server<br/>REST API + Socket.IO"]
    DB[("SQLite database")]
  end
  CLAUDE["Claude API<br/>(optional, for DropBot)"]

  REPO -- "push to main" --> ACT -- "builds & publishes client/" --> PAGES
  REPO -- "push to main (auto deploy)" --> API
  U -- "loads the website" --> PAGES
  U -- "fetch /api/* (JSON)<br/>WebSocket" --> API
  API --> DB
  API -. "messages + tools" .-> CLAUDE
```

| Part | Where | How it gets deployed |
|---|---|---|
| **Frontend** (`client/`) | GitHub Pages | `.github/workflows/pages.yml` runs on every push to `main`: it copies the Chart.js and Socket.IO browser files into `client/vendor/`, writes the backend address (the `API_URL` repository variable) into `index.html`, and publishes the folder to Pages |
| **Backend** (`server/`) | Render web service | `render.yaml` (a Render *Blueprint*) describes the service: Node 24, `npm ci`, `npm start`, health check, and environment variables. Render redeploys automatically on every push |

**How the two talk to each other.** The Pages site is on `himxnshhhu.github.io` and the API is on `coupon-drops.onrender.com`, which are different sites, so:

- The server only accepts browser requests from the origins listed in `CLIENT_ORIGIN` (**CORS**). Requests from any other website are refused.
- After login the server returns a signed session token. Some browsers (Brave, Safari) block cookies between different sites, so the frontend stores the token and sends it in an `Authorization: Bearer …` header. When the server serves the page itself (local mode), an httpOnly cookie is used instead.

---

## 2. Features

| Area | What it does |
|---|---|
| 🔐 **Accounts required** | Every page and every API route needs an account; visitors only see Log in, Sign up, password reset and the legal pages. bcrypt-hashed passwords, "Remember me" (30 days), and changing or resetting a password signs out every other device |
| 🛡️ **Two-step verification** | Real authenticator-app codes (TOTP, RFC 6238) with QR-code setup. Works with Google Authenticator, Authy, Microsoft Authenticator, 1Password |
| 🔑 **Password reset** | Single-use links that expire after 30 minutes; only a hash of the token is stored |
| ⭐ **Points ledger** | Every earn and spend is a ledger row; balances, charts and history are computed from it |
| 🛒 **Transactional commerce** | Purchase, all-or-nothing cart checkout and swaps each run in one database transaction |
| 🔒 **Encrypted coupon codes** | AES-256-GCM at rest; only the buyer ever receives the code; HMAC duplicate detection |
| 🔄 **Live swap market** | Value-balanced swaps with a live quote and a real-time feed over Socket.IO |
| 🤖 **DropBot** | Claude tool-use assistant that searches coupons, reads your wallet, recommends, suggests swaps, adds to cart, files reports and answers policy questions. It cannot reveal codes or spend points. Works offline without an API key |
| 🪪 **KYC with documents** | ID front/back and a selfie stored AES-256 encrypted; only admins can open them. Only the last 4 digits of ID and bank numbers are kept |
| 🛠️ **Admin console** | Approve uploads, handle reports, review KYC, process withdrawals, resolve support tickets, read feedback, publish news, read the email outbox, view users with trust scores and fraud flags |
| 🔔 **Notifications** | Bell with unread count, pushed live |
| ⏰ **Background job** | Hourly: expires old coupons and reminds owners 3 days before expiry |
| 🧠 **Smart features** | "Recommended for you", community "worked / didn't work" votes, trust score, fraud signals |
| 🎨 **Premium UI** | Poppins font, scroll reveals, count-ups, 3D tilt cards, confetti, dark mode, Chart.js charts, scratch-card code reveal, Ctrl+K command palette, mobile bottom tab bar, installable app (PWA) |
| 🧪 **Engineering** | 25 API integration tests, OWASP-mapped security, API reference page, architecture and ER diagrams, Docker, CI deploys |

---

## 3. Tech stack

| Layer | Technology | Why |
|---|---|---|
| Frontend | HTML5, CSS3, vanilla JavaScript (ES modules) | No framework or build step; easy to read and explain |
| Charts / realtime | Chart.js, Socket.IO client | Dashboard charts; live swap feed and notifications |
| Backend | Node.js 24, **Express 5** | Popular, simple HTTP framework |
| Database | **SQLite** via Node's built-in `node:sqlite` | A real SQL database in one file; nothing to install |
| Validation | zod | Checks every request body before it is used |
| Security | bcryptjs, jsonwebtoken, helmet, express-rate-limit, `node:crypto` | Password hashing, sessions, security headers, brute-force protection, AES/HMAC/TOTP |
| AI | Anthropic Claude API (`@anthropic-ai/sdk`) with tool use | Powers DropBot |
| Testing | `node:test` | Built-in test runner; tests use an in-memory database |
| Hosting | GitHub Pages + GitHub Actions, Render | Free hosting for the frontend and the backend |

---

## 4. The backend explained

### 4.1 Layers

A request passes through four layers. Each layer has one job:

```mermaid
flowchart TB
  R["HTTP request<br/>e.g. POST /api/purchases"]
  M["① Middleware (app.js)<br/>helmet headers · CORS · JSON size limit ·<br/>rate limit · loadUser (session → req.user)"]
  RT["② Routes (src/routes/)<br/>zod validation · requireAuth / requireAdmin ·<br/>HTTP status codes"]
  SV["③ Services (src/services/)<br/>business rules: ledger, market, trust score…"]
  D["④ Data (src/db/)<br/>parameterised SQL · transactions"]
  DB[("SQLite")]
  R --> M --> RT --> SV --> D --> DB
```

| Folder | Responsibility |
|---|---|
| `server/src/server.js` | Entry point: creates the HTTP server and Socket.IO, seeds an empty database, starts the hourly job |
| `server/src/app.js` | Builds the Express app: security middleware, CORS, routes, serves the frontend locally |
| `server/src/config.js` | Reads environment variables; generates secrets on first run |
| `server/src/middleware/auth.js` | Sessions (JWT in a cookie or Bearer header), `requireAuth`, `requireAdmin` |
| `server/src/routes/` | 7 route files, **73 endpoints**: `auth`, `catalog`, `commerce`, `community`, `account`, `admin`, `chat` |
| `server/src/services/` | Business logic: `ledger`, `market`, `coupons`, `users`, `trust`, `dashboard`, `notifications`, `reports`, `mailer`, `realtime` |
| `server/src/db/` | `schema.sql` (tables), `database.js` (connection, transactions, migrations), `seed.js` + `seed-data.js` (demo data) |
| `server/src/lib/` | `crypto.js` (AES-256-GCM, HMAC), `totp.js` (2FA codes), `http.js` (errors, validation), `format.js` |
| `server/src/chat/` | DropBot: `agent.js` (Claude loop), `tools.js`, `knowledge.js` (help articles), `offline.js` (no-API-key mode) |
| `server/src/jobs/expiry.js` | Hourly job: expires coupons, sends reminders |

**Rule:** routes never contain SQL for money movements, and services never read HTTP requests. That keeps each part testable and easy to change.

### 4.2 Database (19 tables)

| Group | Tables |
|---|---|
| People | `users`, `password_resets`, `payment_methods` |
| Coupons | `coupons`, `votes`, `reports` |
| Money and items | `ledger`, `wallet_items`, `cart_items`, `swaps`, `withdrawals` |
| Verification | `kyc_submissions`, `kyc_documents` |
| Communication | `notifications`, `support_tickets`, `feedback`, `news`, `chat_messages`, `outbox` |

```mermaid
erDiagram
  USERS ||--o{ LEDGER : "earns / spends"
  USERS ||--o{ WALLET_ITEMS : owns
  USERS ||--o{ CART_ITEMS : has
  USERS ||--o{ SWAPS : makes
  USERS ||--o{ COUPONS : uploads
  USERS ||--o{ KYC_SUBMISSIONS : submits
  KYC_SUBMISSIONS ||--o{ KYC_DOCUMENTS : includes
  USERS ||--o{ NOTIFICATIONS : receives
  USERS ||--o{ CHAT_MESSAGES : sends
  COUPONS ||--o{ WALLET_ITEMS : "instance of"
  COUPONS ||--o{ VOTES : rated
  COUPONS ||--o{ REPORTS : about
```

The full ER diagram is in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), and every column is in [`server/src/db/schema.sql`](server/src/db/schema.sql).

**Key design decisions**

- **Points ledger instead of a balance column.** Every earn or spend is a new, never-edited row; the balance is `SUM(amount)`. This gives a full audit trail, powers the dashboard charts, and the balance can never drift out of sync.
- **Transactions.** A purchase deducts points, adds the coupon to the wallet, pays cashback and rewards the uploader, all inside one `BEGIN … COMMIT`. If any check fails (for example, not enough points), everything is rolled back.
- **Encrypted codes.** Coupon codes are stored as AES-256-GCM ciphertext (`code_enc`). An HMAC of the code (`code_hash`) detects duplicate uploads without storing the code in plain text.

### 4.3 Main flows

**Sign-up and login**
1. The password is hashed with **bcrypt** (never stored in plain text).
2. On login the server checks the hash and signs a **JWT** containing the user id, role and a `session_version`.
3. If 2FA is on, the server first returns a 5-minute "password OK" token; the session is only issued after a valid 6-digit **TOTP** code.
4. Changing or resetting the password increments `session_version`, so every old token stops working.

**Buying a coupon** (`POST /api/purchases`)
1. Check the coupon is active, not already owned, and the balance covers the cost.
2. In one transaction: ledger −cost, wallet +coupon, ledger +cashback, uploader +points.
3. Return the decrypted code to the buyer only, and push a live notification to the uploader.

**Swapping** (`POST /api/swaps`)
- Swapping up: you pay the points difference. Swapping down: you get half the difference back. The quote is computed by the server, never trusted from the browser.

**Trust score** (0–100, `services/trust.js`)
- Starts at 50: +4 per swap (max +20), +6 per approved upload (max +24), +15 for approved KYC, +1 / −3 per positive / negative vote on your uploads, −12 per upheld report against you.

### 4.4 DropBot (AI assistant)

```mermaid
sequenceDiagram
  actor U as User
  participant W as Chat widget
  participant S as POST /api/chat
  participant C as Claude API
  participant T as Tools (run as the user)
  U->>W: "Food deals under 100 pts?"
  W->>S: { message }
  S->>C: system prompt + history + tool definitions
  C-->>S: tool_use: search_coupons { category: "Food", max_cost: 100 }
  S->>T: validate input (zod), query the database
  T-->>S: coupons (never codes)
  S->>C: tool_result
  C-->>S: final answer
  S-->>W: { reply, actions }
```

- **8 tools:** `search_coupons`, `get_my_wallet`, `get_recommendations`, `suggest_swaps`, `add_to_cart`, `file_report`, `search_help`, `open_page`. At most 6 tool rounds per message.
- **Why it can't leak codes:** tools are the bot's only access to data, and no tool returns a coupon code. The user id comes from the session, never from the model. Spending points is not a tool, so the bot can add to the cart but only the user can buy. A test checks this.
- **Offline mode:** without `ANTHROPIC_API_KEY`, `chat/offline.js` recognises common questions and answers with the same tools, so the feature always works in a demo.

### 4.5 Realtime and background work

- **Socket.IO** pushes swap events to everyone (live feed) and notifications/balance changes to one user (each user joins a private room `user:<id>`).
- **Expiry job** (`jobs/expiry.js`) runs hourly: marks expired coupons and reminds owners 3 days before expiry.

### 4.6 Security (OWASP Top 10 mapping)

| Risk | How Coupon Drops handles it |
|---|---|
| Broken access control | `requireAuth` / `requireAdmin`; every query is scoped to the logged-in user; admin routes return 403 for members (tested) |
| Cryptographic failures | bcrypt passwords; AES-256-GCM coupon codes and KYC files; secrets in environment variables, never committed |
| Injection | Parameterised SQL (`?` placeholders) everywhere; user content HTML-escaped before display |
| Insecure design | Ledger + transactions; the bot cannot spend points; all-or-nothing checkout |
| Security misconfiguration | `helmet` headers including Content-Security-Policy; request size limits; CORS allow-list |
| Authentication failures | Rate-limited login/sign-up/reset; TOTP 2FA; single-use hashed reset tokens; sessions revoked on password change |
| Data integrity | zod validation on every request body and every DropBot tool input |
| Logging | The ledger is an audit log of every points movement |

### 4.7 API overview

All endpoints start with `/api`. Every endpoint except `/auth/*`, `/config` and `/health` needs a logged-in user. The full list with request/response examples is at **https://coupon-drops.onrender.com/docs**.

| Group | Examples |
|---|---|
| Auth | `POST /auth/signup`, `POST /auth/login`, `POST /auth/login/2fa`, `POST /auth/forgot`, `POST /auth/reset`, `GET /auth/me` |
| Catalogue | `GET /coupons`, `GET /coupons/:id`, `GET /coupons/estimate`, `GET /stats` |
| Commerce | `POST /purchases`, `GET/POST /cart`, `DELETE /cart/:couponId`, `POST /cart/checkout`, `GET /wallet`, `GET /swaps/quote`, `POST /swaps`, `POST /wallet/withdraw` |
| Community | `POST /coupons` (upload), `POST /coupons/:id/vote`, `GET /coupons/recommendations`, `POST /reports`, `POST /kyc`, `GET /dashboard`, `GET /notifications` |
| Account | profile, password, avatar, 2FA setup, payment methods, notifications |
| Admin | moderation queues, KYC documents, support, feedback, news, email outbox, users |
| DropBot | `GET /chat`, `POST /chat`, `DELETE /chat` |

### 4.8 Tests

`server/test/api.test.js` starts the app against a fresh in-memory database and runs **25 integration tests**: auth, catalogue privacy, purchases, checkout atomicity, swaps, moderation, uploader rewards, KYC and withdrawals, reports, settings, dashboard, and DropBot safety. Run them with `npm test` in `server/`.

---

## 5. Run it locally

You need **Node.js 22.13 or newer** (`node --version`).

```powershell
cd Coupon-Drops\server
npm install
npm start
```

Open **http://localhost:3000**. The first start creates the database with demo data and writes random secrets to `server/.env` (which is never committed).

| Command (in `server/`) | What it does |
|---|---|
| `npm start` | Start the server on port 3000 |
| `npm run dev` | Start and auto-restart when files change |
| `npm test` | Run the 25 integration tests |
| `npm run seed` | Reset the database to fresh demo data on the next start |

**Docker (optional):** `docker compose up --build`, then open http://localhost:3000.

**Turn on AI mode for DropBot:** add `ANTHROPIC_API_KEY=sk-ant-...` to `server/.env` (locally) or to the Render service's Environment tab (live), then restart. The default model is Claude Opus 5.5; `CLAUDE_MODEL=claude-haiku-5-5` is a much cheaper option. The key stays on the server and is never sent to the browser.

---

## 6. Deployment (how to redo it)

**Backend on Render**
1. On [Render](https://render.com), sign in with GitHub and choose **New → Blueprint**, then pick this repository.
2. `render.yaml` creates the web service with Node 24, secure cookies, `CLIENT_ORIGIN=https://himxnshhhu.github.io`, and freshly generated `JWT_SECRET` and `CODE_ENCRYPTION_KEY`.
3. Wait for **Live**, then copy the service address.

**Frontend on GitHub Pages**
1. Repository **Settings → Pages → Source: GitHub Actions**.
2. **Settings → Secrets and variables → Actions → Variables**: add `API_URL` = the Render address (here `https://coupon-drops.onrender.com`).
3. Push to `main` (or run the workflow from the Actions tab). The site appears at `https://<user>.github.io/<repository-name>/` (here `https://himxnshhhu.github.io/CouponDrops/`).

| Environment variable | Purpose |
|---|---|
| `JWT_SECRET` | Signs login sessions |
| `CODE_ENCRYPTION_KEY` | AES-256 key for coupon codes and KYC files |
| `CLIENT_ORIGIN` | Websites allowed to call the API (CORS), comma separated |
| `COOKIE_SECURE` | Marks the session cookie HTTPS-only |
| `TRUST_PROXY` | Trust Render's load balancer for client IPs (rate limiting) |
| `DB_PATH` | Where the SQLite file lives |
| `ANTHROPIC_API_KEY` | Optional: turns DropBot's Claude mode on |

The free Render plan has no persistent disk, so the database is recreated with demo data on every restart. For lasting data, attach a Render disk and set `DB_PATH` to a file on it.

---

## 7. Project structure

```
Coupon-Drops/
├── .github/workflows/pages.yml   Builds and publishes the frontend to GitHub Pages
├── render.yaml                   Render Blueprint for the backend
├── client/                       Frontend
│   ├── index.html                App shell (fragment slots, scripts, backend address)
│   ├── manifest.webmanifest, sw.js   Installable app (PWA)
│   ├── components/               navbar, footer, modals, chatbot
│   ├── pages/                    17 page fragments (home … console)
│   ├── css/                      variables, base, layout, components, pages, dashboard,
│   │                             admin, responsive, features, polish (motion), dark
│   └── js/
│       ├── app.js                Boot + action API for the HTML
│       ├── api.js                fetch wrapper, backend address, session token
│       ├── session.js            Login state
│       ├── navigation.js         Hash routes and the login gate
│       ├── realtime.js           Socket.IO client
│       ├── modules/              shop, purchase, cart, wallet, swap, dashboard, kyc,
│       │                         reports, upload, authentication, admin, console,
│       │                         notifications, chatbot, palette, theme, modal, motion…
│       └── utils/                loader, helpers, toast, storage
├── server/
│   ├── src/                      server.js, app.js, config.js, middleware/, routes/,
│   │                             services/, db/, lib/, chat/, jobs/  (see section 4.1)
│   ├── test/api.test.js          25 integration tests
│   └── .env.example              Configuration reference
├── docs/
│   ├── ARCHITECTURE.md           System, ER and sequence diagrams; OWASP mapping
│   └── api/index.html            API reference (served at /docs)
└── Dockerfile, docker-compose.yml
```

---

## 8. Viva guide

### 2-minute explanation

> "Coupon Drops is a marketplace for unused coupons. The **frontend** is plain HTML, CSS and JavaScript modules, hosted on **GitHub Pages** and deployed by a **GitHub Actions** workflow. The **backend** is a **Node.js / Express** REST API on **Render**, with a **SQLite** database of 19 tables.
>
> Users must create an account; passwords are **bcrypt**-hashed, sessions are signed **JWTs**, and there's optional **2FA** with authenticator apps. Points work like a bank statement: every change is a **ledger** row and the balance is the sum, and purchases and swaps run inside **database transactions** so they can never half-complete. Coupon codes are **encrypted with AES-256** and only revealed to the buyer.
>
> **Socket.IO** pushes live notifications and the swap feed. **DropBot** uses the **Claude API with tool use**: the model can only call 8 safe tools that run as the logged-in user, none of which return codes or spend points. An admin console handles moderation and KYC, and **25 automated tests** cover the main rules."

### Live demo order (5 minutes)

1. Open the health-check link first to wake the backend.
2. **Log in** as the demo member → **Shop**: search, filters, "Recommended for you".
3. **Buy a coupon** → scratch card reveals the code → points dropped, coupon in the **Wallet**.
4. **Swap** a wallet coupon for a pricier one → live quote → confirm.
5. **DropBot**: "food deals under 100 pts", "how many points do I have?", then "give me the Zomato code" (it refuses; explain why it *can't*).
6. **Upload a coupon** → log in as **admin** → Admin Console → approve it → it appears in the shop.
7. **Dashboard** charts from the ledger, dark mode, Ctrl+K palette, phone view.
8. Show the **GitHub Actions** run and `npm test` passing.

### Likely questions and answers

| Question | Answer |
|---|---|
| Why is the frontend on GitHub Pages and the backend on Render? | Pages only hosts static files (HTML/CSS/JS). The backend needs a running Node.js process and a database, so it runs on Render. This is the usual split in real apps |
| How does the frontend know where the backend is? | The workflow writes the `API_URL` variable into a `<meta name="cd-api">` tag in `index.html`; `client/js/api.js` reads it and sends every request there |
| What is CORS and why do you need it? | Browsers block a page from reading responses from another site unless that site allows it. The server allows only `https://himxnshhhu.github.io` (the `CLIENT_ORIGIN` setting) |
| Why SQLite and not MySQL/PostgreSQL? | It's a full SQL database in a single file, built into Node, with nothing to install, so it's ideal for a project. The SQL is standard, so moving to PostgreSQL later is straightforward |
| Why a ledger instead of a `points` column? | Every change is recorded, so there's a full history, the charts come for free, and the balance can't get out of sync |
| What happens if two things fail halfway through a purchase? | The purchase runs inside one transaction; if any step fails, SQLite rolls back every step |
| How are passwords stored? | Only a bcrypt hash (slow, salted). Even we can't read the original password |
| What is a JWT? | A signed token containing the user id and role. The server checks the signature on every request, so it can't be forged without the secret key |
| How does 2FA work? | TOTP: the server and the authenticator app share a secret and both compute a 6-digit code from the current time every 30 seconds |
| How do you stop SQL injection? | All queries use placeholders (`?`), so user input is never mixed into SQL text |
| How do you stop XSS? | User content is escaped with `esc()` before being put into HTML, and a Content-Security-Policy blocks outside scripts |
| How do you stop brute-force login? | Rate limiting: 30 attempts per 15 minutes on login, sign-up and reset |
| How does DropBot use your data safely? | The model never touches the database. It can only ask for one of 8 tools; the server validates the input, runs it as the logged-in user, and no tool returns codes |
| What if there's no API key? | DropBot switches to offline mode, which answers common questions with the same tools |
| How do live updates work? | Socket.IO keeps a WebSocket open; the server pushes events to everyone (swap feed) or to one user's private room (notifications) |
| How do you deploy a change? | `git push`. GitHub Actions republishes the frontend and Render redeploys the backend automatically |
| How did you test it? | 25 integration tests with Node's test runner against an in-memory database, plus manual testing in the browser |

---

## 9. Limitations (be upfront in the report)

- **Payments are simulated.** Points are real inside the app, but no money is charged or paid out; withdrawals are approved in the admin console only.
- **KYC is reviewed by a person**, not verified automatically.
- **Social sign-in (Google/Apple)** needs OAuth credentials from those companies, so email sign-in is used.
- **Emails are not delivered.** Welcome and reset emails go to the outbox (Admin Console → Emails) and the server log. Replacing `services/mailer.js` with a real provider is the only change needed.
- **2FA is authenticator-app only** (SMS/email codes need paid services).
- **Coupon validity is not checked with real merchants**; community votes and reports approximate it.
- **Free hosting:** the backend sleeps when idle and the database resets on restart. A production system would use PostgreSQL, persistent storage and a paid plan.

## 10. Future work

- Real payment gateway (Razorpay/UPI) and KYC provider
- Person-to-person swap offers with escrow
- Merchant API checks for code validity
- Email/SMS delivery for notifications and 2FA
- PostgreSQL with persistent storage
- End-to-end browser tests (Playwright) in CI

## Credits

Original Coupon Drops design and content: Vansh Gupta (Founder) and Himanshu Tatiwal (CTO).
