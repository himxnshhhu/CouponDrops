/**
 * Database seeding.
 *
 *   npm run seed          wipe and re-seed (keeps your .env secrets)
 *   (automatic)           server.js seeds an empty database on first start
 *
 * Creates the original 20 coupons, an admin, a demo user with six months of
 * realistic history, community users (trending, swap feed, votes) and a few
 * items waiting in the admin moderation queues.
 */
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { config } from '../config.js';
import { get, run, transaction } from './database.js';
import { encryptCode, hashCode } from '../lib/crypto.js';
import { addDays } from '../lib/format.js';
import { createUser } from '../services/users.js';
import * as data from './seed-data.js';

const iso = d => d.toISOString();
const dateOnly = d => d.toISOString().slice(0, 10);
const daysAgo = (n, hour = 12) => { const d = addDays(new Date(), -n); d.setUTCHours(hour, 0, 0, 0); return d; };
const minutesAgo = n => new Date(Date.now() - n * 60_000);

function insertCoupon(c, { uploaderId = null, status = 'active' } = {}) {
  const { lastInsertRowid } = run(
    `INSERT INTO coupons (brand, cat, icon, code_enc, code_hash, disc, exp, pts, cost, est_saving, descr, status, uploader_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    c.brand, c.cat, c.icon, encryptCode(c.code), hashCode(c.code), c.disc,
    dateOnly(addDays(new Date(), c.expDays)), c.pts ?? 100, c.cost ?? 70, c.estSaving ?? 100,
    c.desc, status, uploaderId,
  );
  return Number(lastInsertRowid);
}

function ledgerAt(userId, amount, type, description, when, refId = null) {
  run('INSERT INTO ledger (user_id, amount, type, description, ref_id, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    userId, amount, type, description, refId, iso(when));
}

/** Give `userId` a coupon at a past date, with the matching ledger entries. */
function own(userId, couponId, { acquired, used = null, status = 'active', source = 'purchase' }) {
  const c = get('SELECT * FROM coupons WHERE id = ?', couponId);
  const price = source === 'swap' ? 0 : c.cost;
  const { lastInsertRowid } = run(
    `INSERT INTO wallet_items (user_id, coupon_id, source, price_pts, payment_method, status, acquired_at, used_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    userId, couponId, source, price, source === 'swap' ? 'swap' : 'points', status, iso(acquired), used ? iso(used) : null,
  );
  if (price) {
    ledgerAt(userId, -price, 'purchase', `Bought ${c.brand} ${c.disc}`, acquired, couponId);
    ledgerAt(userId, Math.floor(c.pts * 0.1), 'cashback', `Cashback on ${c.brand}`, acquired, couponId);
    if (c.uploader_id && c.uploader_id !== userId) {
      ledgerAt(c.uploader_id, c.pts, 'upload_reward', `Your ${c.brand} coupon was redeemed`, acquired, couponId);
    }
  }
  return Number(lastInsertRowid);
}

export function isSeeded() {
  return !!get('SELECT 1 FROM users LIMIT 1');
}

export function seed() {
  transaction(() => {
    const ids = {};
    ids.admin = createUser(data.ADMIN);
    ids.demo = createUser(data.DEMO);
    for (const u of data.COMMUNITY) ids[u.username] = createUser(u);

    // Backdate welcome bonuses so the history reads naturally.
    run(`UPDATE ledger SET created_at = ? WHERE type = 'signup_bonus'`, iso(daysAgo(190)));
    run(`UPDATE notifications SET created_at = ?, is_read = 1`, iso(daysAgo(190)));
    run(`UPDATE users SET created_at = ?`, iso(daysAgo(190)));

    // Catalogue: three of the originals are attributed to the demo user as uploads.
    const demoUploads = new Set(['Hotstar', 'Ajio', 'Garena']);
    const coupon = {};
    for (const c of data.COUPONS) {
      coupon[c.brand] = insertCoupon(c, { uploaderId: demoUploads.has(c.brand) ? ids.demo : null });
    }
    for (const p of data.PENDING_UPLOADS) {
      insertCoupon({ ...p, pts: 110, cost: 75 }, { uploaderId: ids[p.by], status: 'pending' });
    }

    // Demo user: six months of purchases and redemptions (drives every chart).
    const D = ids.demo;
    const history = [
      ['Meesho', 172, 168], ['IRCTC', 160, 150], ['PharmEasy', 140, 133], ['Blinkit', 128, 120],
      ['Myntra', 100, 95], ['1mg', 90, 84], ['Zomato', 70, 64], ['OYO', 62, 55],
      ['Nykaa', 40, 33], ['Udemy', 36, 30], ['PharmEasy', 25, 22], ['Flipkart', 12, 6],
      ['Myntra', 9, 4], ['Swiggy', 4, 1],
    ];
    for (const [brand, bought, used] of history) {
      own(D, coupon[brand], { acquired: daysAgo(bought), used: daysAgo(used), status: 'used' });
    }
    own(D, coupon.Spotify, { acquired: daysAgo(150), status: 'expired' });
    const oyo = own(D, coupon.Steam, { acquired: daysAgo(20), status: 'swapped' });
    const mmt = own(D, coupon.MakeMyTrip, { acquired: daysAgo(19), source: 'swap' });
    run(`INSERT INTO swaps (user_id, offered_item_id, offered_coupon_id, wanted_coupon_id, received_item_id, pts_delta, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`, D, oyo, coupon.Steam, coupon.MakeMyTrip, mmt, 20, iso(daysAgo(19)));
    ledgerAt(D, -20, 'swap', 'Swap top-up: Steam → MakeMyTrip', daysAgo(19), coupon.MakeMyTrip);
    own(D, coupon.Amazon, { acquired: daysAgo(3) });
    own(D, coupon.Netflix, { acquired: daysAgo(2) });

    // Community activity: recent purchases make the trending list, votes give success rates.
    const community = data.COMMUNITY.map(u => ids[u.username]);
    const buys = [
      ['Zomato', 0, 1, 2, 3], ['Netflix', 0, 2, 4], ['Swiggy', 1, 3, 4], ['Hotstar', 0, 1],
      ['Ajio', 2, 3], ['Spotify', 1, 4], ['Amazon', 2], ['Garena', 3], ['Udemy', 0], ['Nykaa', 4],
    ];
    buys.forEach(([brand, ...who], i) => who.forEach((idx, j) => {
      own(community[idx], coupon[brand], { acquired: daysAgo(1 + ((i + j) % 6), 9 + j) });
    }));
    const vote = (u, brand, worked) => run('INSERT OR IGNORE INTO votes (user_id, coupon_id, worked) VALUES (?, ?, ?)', u, coupon[brand], worked);
    community.forEach((u, i) => { vote(u, 'Zomato', 1); vote(u, 'Netflix', i !== 3 ? 1 : 0); vote(u, 'Hotstar', 1); });
    vote(community[0], 'Swiggy', 1); vote(community[1], 'Swiggy', 0); vote(community[2], 'Ajio', 1);

    // Original live swap feed.
    for (const [user, from, to, mins] of data.SWAP_FEED) {
      const uid = ids[user];
      const item = own(uid, coupon[from], { acquired: daysAgo(7), status: 'swapped' });
      const got = own(uid, coupon[to], { acquired: minutesAgo(mins), source: 'swap' });
      run(`INSERT INTO swaps (user_id, offered_item_id, offered_coupon_id, wanted_coupon_id, received_item_id, pts_delta, created_at)
           VALUES (?, ?, ?, ?, ?, 0, ?)`, uid, item, coupon[from], coupon[to], got, iso(minutesAgo(mins)));
    }

    // Moderation queues for the admin console.
    run(`INSERT INTO reports (ref, reporter_id, type, target, brand, description, email, coupon_id)
         VALUES ('RPT-4821', ?, 'Expired Code', 'BLINK100GRO', 'Blinkit', 'Checkout says the code has expired.', NULL, ?)`,
    community[0], coupon.Blinkit);
    run(`INSERT INTO kyc_submissions (user_id, full_name, dob, gender, phone, email, address, doc_type, doc_last4,
           bank_holder, bank_acc_last4, ifsc, bank_name)
         VALUES (?, 'Rohan Demo', '1999-04-12', 'Male', '+91 90000 00001', 'rohan_deals@coupondrops.test',
           'Mumbai, Maharashtra 400001', 'PAN Card', '4F7K', 'Rohan Demo', '7781', 'SBIN0001234', 'State Bank of India')`,
    community[1]);
    run(`UPDATE users SET kyc_status = 'pending' WHERE id = ?`, community[1]);
    run(`UPDATE users SET kyc_status = 'approved' WHERE id IN (?, ?)`, community[3], D);
    const { lastInsertRowid: wid } = run('INSERT INTO withdrawals (user_id, points, amount_inr) VALUES (?, 600, 60)', community[3]);
    ledgerAt(community[3], -600, 'withdrawal', `Withdrawal request #${wid} (₹60)`, daysAgo(1), Number(wid));

    // Top the demo balance up to the original 2,460 pts.
    const bal = get('SELECT COALESCE(SUM(amount),0) AS b FROM ledger WHERE user_id = ?', D).b;
    if (bal !== 2460) ledgerAt(D, 2460 - bal, 'cashback', 'Festive points campaign', daysAgo(45));

    // Demo user's saved payment methods (masked) and a few notifications.
    run(`INSERT INTO payment_methods (user_id, kind, label, detail, is_primary) VALUES (?, 'card', '•••• •••• •••• 4321', 'Visa · Expires 08/28', 1)`, D);
    run(`INSERT INTO payment_methods (user_id, kind, label, detail, is_primary) VALUES (?, 'upi', 'abc@okaxis', 'UPI · Axis Bank', 0)`, D);
    run(`UPDATE users SET phone = '+91 9876543210' WHERE id = ?`, D);
    const note = (title, body, page, when) => run(
      'INSERT INTO notifications (user_id, type, title, body, page, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      D, 'info', title, body, page, iso(when));
    note('Your Hotstar coupon was redeemed', '+120 pts: someone used your Hotstar 50% OFF upload.', 'wallet', daysAgo(1));
    note('Coupon expiring soon', 'Your Amazon ₹200 OFF expires soon. Use it before it lapses.', 'wallet', minutesAgo(90));

    for (const n of data.NEWS) {
      const when = daysAgo(n.daysAgo);
      const meta = `${when.toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })}${n.read ? ' · ' + n.read : ''}`;
      run('INSERT INTO news (kind, tag, tag_color, title, meta, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        n.kind, n.tag, n.tag_color, n.title, meta, iso(when));
    }
  });
}

// CLI: `npm run seed` resets the database file and seeds it again.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--reset') && config.dbPath !== ':memory:') {
    const { db } = await import('./database.js');
    db.close();
    for (const suffix of ['', '-wal', '-shm']) fs.rmSync(config.dbPath + suffix, { force: true });
    console.log('Database deleted. It is recreated and seeded the next time you run: npm start');
  } else {
    if (isSeeded()) console.log('Database already seeded.');
    else { seed(); console.log('Seeded.'); }
  }
}
