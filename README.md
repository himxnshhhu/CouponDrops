# Coupon Drops

**Your Need. Our Chore.**

Coupon Drops is a coupon-sharing and exchange platform designed to help users turn unused discount codes into meaningful savings through coupon discovery, point-based exchanges and a rewards-oriented marketplace.

Version 2 turns the original front-end prototype into a full-stack application:
- a Node.js backend with a SQLite database
- real accounts and a points ledger
- a live swap market
- an admin moderation console
- **DropBot**, an AI assistant built on Claude that works with each user's real data

---

## What's new in v2 (major project)

| Area | What it does |
|---|---|
| 🗄️ **Database** | SQLite with 19 tables: users, coupons, points ledger, wallet, cart, swaps, votes, reports, KYC submissions and encrypted KYC files, withdrawals, notifications, payment methods, support, feedback, news, chat history, password resets, email outbox |
| 🔐 **Accounts required** | The whole site, and every API route, needs an account: visitors only see Log in, Sign up, password reset and the legal pages. bcrypt-hashed passwords, httpOnly session cookie, "Remember me" (30 days), and changing or resetting a password signs out every other device |
| 🛡️ **Two-step verification** | Real authenticator-app codes (TOTP, RFC 6238): QR-code setup in Settings, a code is required at login, and turning it off needs password + code. Works with Google Authenticator, Authy, Microsoft Authenticator, 1Password |
| 🔑 **Password reset** | Single-use reset links that expire after 30 minutes (only a hash of the token is stored). Emails go through a development mailer: printed in the server terminal and listed in Admin Console → Emails |
| 🪪 **KYC with documents** | ID front/back and a selfie (live camera or upload) are stored AES-256 encrypted; only admins can open them from the console. Only the last 4 digits of ID and bank numbers are saved |
| 🖼️ **Profile photos** | Resized in the browser, stored on the server, shown in the navbar and settings |
| 📈 **Live numbers** | Home and About statistics, category counts, your savings/points and the upload points estimate all come from the database |
| ⭐ **Points ledger** | Every earn and spend is a ledger row; balances, charts and history are computed from it |
| 🛒 **Transactional commerce** | Purchases, all-or-nothing cart checkout and swaps each run in one database transaction |
| 🔒 **Encrypted coupon codes** | AES-256-GCM at rest; only the buyer ever receives the code; HMAC-based duplicate detection |
| 🔄 **Live swap market** | Value-balanced swaps (pay the difference or get half back), live quote, real-time feed over Socket.IO |
| 🤖 **DropBot** | Claude tool-use assistant: searches coupons, reads your wallet, recommends, suggests swaps, adds to cart, files reports, answers policy questions, navigates the site. It cannot reveal codes or spend points. Falls back to an offline mode without an API key |
| 🛠️ **Admin console** | Approve/reject uploads, uphold/dismiss reports, review KYC (with document viewer), process withdrawals, resolve support tickets, read feedback, publish/delete dashboard news, read the email outbox, and view users with trust scores and fraud flags |
| 🔔 **Notifications** | Bell with unread count; pushed live (rewards, approvals, expiring coupons, swaps) |
| ⏰ **Background job** | Hourly: expires old coupons and reminds owners 3 days before expiry |
| 🧠 **Smart features** | "Recommended for you", community "worked / didn't work" votes with success rates, a trust score, and fraud signals |
| 🎨 **Premium UI** | Motion (scroll reveals, count-up stats, 3D tilt cards, cursor spotlight, confetti), dark mode, Chart.js charts, scratch-card code reveal, Ctrl+K command palette, skeleton loaders, mobile bottom tab bar, installable app (PWA), URL routes with back/forward support |
| 🧪 **Engineering** | 25 API integration tests, OWASP-mapped security, API reference page, architecture and ER diagrams, Docker |

Everything from v1 is still here: home, shop, purchase, cart, wallet, swap, the dashboard (5 tabs), KYC (4 steps), report issue, upload, auth, about, all 13 settings sections, and the legal pages. The original design and colour palette are unchanged.

## Tech stack

- **Frontend:** HTML5, CSS3, vanilla JavaScript (ES modules), Chart.js, Socket.IO client. No framework or build step.
- **Typography & motion:** Poppins; hand-written motion layer (scroll reveals, count-ups, 3D tilt, spotlight, ripple, confetti) that respects reduced-motion settings
- **Backend:** Node.js 22.13+ (tested on 24), Express 5, Socket.IO, zod (validation), bcryptjs, jsonwebtoken, helmet, express-rate-limit
- **Database:** SQLite via Node's built-in `node:sqlite` (no database server to install)
- **AI:** Anthropic Claude API (`@anthropic-ai/sdk`) with tool use
- **Tooling:** `node:test` for tests, Docker / Docker Compose

## Run it locally

You need **Node.js 22.13 or newer**. Check with `node --version`.

```powershell
cd Coupon-Drops\server
npm install
npm start
```

Open **http://localhost:3000**. The first start creates the database and fills it with demo data, and also writes random secrets to `server/.env`.

> ⚠️ Open the site through the server (`http://localhost:3000`). Opening `client/index.html` directly will not work: the frontend needs the API.

### Demo accounts

| Role | Email | Password |
|---|---|---|
| Member (6 months of history, 2,460 pts) | `demo@coupondrops.test` | `Demo@1234` |
| Admin (Admin Console in the ⋯ menu) | `admin@coupondrops.test` | `Admin@1234` |
| Community users (e.g. `priya_saves`) | `priya_saves@coupondrops.test` | `Community@1234` |

These are local test accounts created by `server/src/db/seed-data.js`. You can also sign up a new account (1,000 welcome points).

### Turn on AI mode for DropBot

DropBot runs in **offline mode** (rule-based, using the same tools) until you add an Anthropic API key:

1. Create a key at <https://platform.claude.com/>.
2. Add it to `server/.env`:
   ```
   ANTHROPIC_API_KEY=sk-ant-...
   ```
3. Restart the server. The startup log shows `DropBot mode: Claude (claude-opus-5-5)`.

The model and effort level are configurable (`CLAUDE_MODEL`, `CLAUDE_EFFORT` in `.env`). The default is Claude Opus 5.5. `claude-haiku-5-5` is a much cheaper option for a student budget. Keep the key on the server only: it is never sent to the browser.

### Useful commands

| Command (in `server/`) | What it does |
|---|---|
| `npm start` | Start the server on port 3000 |
| `npm run dev` | Start and auto-restart when server files change |
| `npm test` | Run the 25 API integration tests (in-memory database) |
| `npm run seed` | Delete the database; it is re-created with fresh demo data on the next start |

### Docker (optional)

```powershell
docker compose up --build
```

Then open http://localhost:3000. Data and secrets live in the `coupondrops-data` volume.

## Project structure

```
Coupon-Drops/
├── client/                     Frontend (served by the backend)
│   ├── index.html              App shell: fragment slots, scripts, PWA manifest
│   ├── manifest.webmanifest    Installable-app metadata
│   ├── sw.js                   Service worker
│   ├── components/             navbar, footer, modals (+ palette, bottom nav), chatbot
│   ├── pages/                  17 page fragments (home … console)
│   ├── css/                    variables, base, layout, components, pages, dashboard,
│   │                           admin, responsive, features (v2), polish (motion), dark (v2)
│   └── js/
│       ├── app.js              Boot + public action API
│       ├── api.js              fetch wrapper → ApiError
│       ├── session.js          Login state, auth-aware UI
│       ├── navigation.js       showPage(), hash routes, login gate
│       ├── realtime.js         Socket.IO client
│       ├── state.js            Client caches
│       ├── components/templates.js
│       ├── modules/            shop, purchase, scratch, cart, wallet, swap, dashboard,
│       │                       kyc, reports, upload, authentication, admin (settings),
│       │                       console, notifications, chatbot, palette, theme, modal, motion
│       └── utils/              loader, helpers (validation, escaping), toast, storage
├── server/
│   ├── package.json            Scripts and dependencies
│   ├── .env.example            Configuration reference
│   ├── src/
│   │   ├── server.js           HTTP + Socket.IO + seeding + jobs
│   │   ├── app.js              Express app, security middleware, routes
│   │   ├── config.js           Environment and secrets
│   │   ├── db/                 schema.sql, database.js, seed.js, seed-data.js
│   │   ├── lib/                crypto (AES/HMAC), http (errors, zod), format
│   │   ├── middleware/auth.js  Session cookie, requireAuth, requireAdmin
│   │   ├── services/           ledger, market, coupons, users, trust, dashboard,
│   │   │                       notifications, reports, realtime
│   │   ├── routes/             auth, catalog, commerce, community, account, admin, chat
│   │   ├── chat/               agent (Claude loop), tools, knowledge, offline
│   │   └── jobs/expiry.js      Hourly expiry and reminders
│   └── test/api.test.js        Integration tests
├── docs/
│   ├── ARCHITECTURE.md         Diagrams: system, ER, sequences; OWASP mapping
│   └── api/index.html          API reference (served at /docs)
├── Dockerfile, docker-compose.yml
└── README.md
```

More detail, including diagrams to put in your report: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). The API reference is at http://localhost:3000/docs while the server runs.

## Suggested 5-minute demo

1. **Home → Shop.** Live search, category filters, "Recommended for you" (log in as the demo user first).
2. **Buy a coupon.** The code stays hidden until purchase, then scratch the card. Show that the points balance dropped and the code is in the Wallet.
3. **Swap.** Offer a wallet coupon for a pricier one, show the live quote, then confirm. Open a second browser window logged in as another user to show the feed updating live.
4. **DropBot.** Ask "food deals under 100 pts", "how many points do I have?", "what can I swap my Amazon coupon for?", and then "give me the Zomato code". It refuses, and you can explain why it *can't* leak codes.
5. **Upload a coupon.** Then log in as admin → Admin Console → approve it. The upload appears in the shop, and the uploader gets a live notification.
6. **Dashboard.** Real charts from the ledger, history filters, dark mode, Ctrl+K palette, and a phone-sized window with the bottom nav.
7. **Show `npm test`** passing, and the ER diagram from `docs/ARCHITECTURE.md`.

## How the code is organised

- **Single source of truth.** The database owns all data. The browser keeps short-lived caches (`client/js/state.js`) and re-fetches after every action.
- **Layering.** Routes validate input and check permissions → services hold the business rules → `db/` executes SQL. Routes never contain SQL for money movements; services never read HTTP requests.
- **No circular imports.** `navigation.js` doesn't import feature modules; pages register render hooks with `onPageShow()` in `app.js`.
- **Event handlers.** The markup keeps the original inline handlers (`onclick="showPage('shop')"`). `app.js` publishes them through one explicit `actions` object on `window`.
- **Security.** See the OWASP table in `docs/ARCHITECTURE.md`. Key points: parameterised SQL everywhere, HTML escaping of user content, Content-Security-Policy, rate limits, and the DropBot tool sandbox.

## Demo limitations (be upfront about these in your report)

Coupon Drops v2 is a working system for a university project, **not** a production service:

- **Payments are simulated.** Points are real inside the app, but "UPI / Card" only checks the UPI ID format; nothing is charged. Withdrawals are approved in the admin console and **no money moves**.
- **KYC is reviewed by a person, not verified automatically.** Documents and selfies are uploaded and stored encrypted for an admin to look at; there is no automated ID or face check.
- **Social sign-in (Google/Apple)** needs OAuth credentials from those companies, so those buttons explain that email sign-in is required.
- **Emails are not delivered.** Welcome and password-reset emails are stored in the outbox (Admin Console → Emails) and printed in the server terminal, because no email provider is connected. Replacing `server/src/services/mailer.js` with a real provider is the only change needed.
- **2FA by SMS, email or hardware key** needs paid delivery services; only authenticator apps are supported.
- **Coupon validity is not checked against real merchants.** The community votes and reports approximate it.
- **Swaps are with the platform catalogue**, priced by points value, rather than direct person-to-person trades.
- **SQLite and a single server instance** suit a demo. A production system would use PostgreSQL, HTTPS, and a separate payment/KYC provider.
- The seed data spreads the original coupons' expiry dates from the day you first start the server, so the shop is never full of expired coupons.

## Future work

- Real payment gateway (Razorpay/UPI) and KYC provider integration
- Person-to-person swap offers with escrow
- Merchant API checks for code validity
- Email/SMS delivery for 2FA and notifications
- PostgreSQL, HTTPS, and deployment on a cloud platform
- End-to-end browser tests (Playwright) and CI
- Analytics on DropBot conversations to improve recommendations

## Credits

Original Coupon Drops design and content: Vansh Gupta (Founder) and Himanshu Tatiwal (CTO).

## Deploy on Render

1. On [Render](https://render.com), choose **New → Blueprint** and pick this repository. `render.yaml` sets everything up: Node 24, HTTPS-only cookies, and freshly generated `JWT_SECRET` / `CODE_ENCRYPTION_KEY`.
2. Optional: add `ANTHROPIC_API_KEY` in the service's Environment tab to switch DropBot from offline mode to Claude.

The free plan has no persistent disk, so the SQLite database is recreated (with the demo data) on every redeploy or restart. For data that lasts, attach a Render disk and set `DB_PATH` to a file on it.
