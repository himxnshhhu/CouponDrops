/**
 * API integration tests (node:test, no extra dependencies).
 * Each run uses a fresh in-memory database seeded with the demo data.
 *   npm test
 */
process.env.NODE_ENV = 'test';
delete process.env.ANTHROPIC_API_KEY; // DropBot runs in offline mode during tests

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

const { createApp } = await import('../src/app.js');
const { seed } = await import('../src/db/seed.js');
const { ADMIN, DEMO } = await import('../src/db/seed-data.js');
const { runTool } = await import('../src/chat/tools.js');
const { get } = await import('../src/db/database.js');
const { totp } = await import('../src/lib/totp.js');

let server;
let base;

before(async () => {
  seed();
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

/** Tiny client that keeps the session cookie. */
function agent() {
  let cookie = '';
  const call = async (method, path, body) => {
    const res = await fetch(base + path, {
      method,
      headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const set = res.headers.get('set-cookie');
    if (set) { cookie = set.split(';')[0]; call.lastSetCookie = set; }
    const data = await res.json().catch(() => null);
    return { status: res.status, data, headers: res.headers };
  };
  return call;
}

async function login(email, password) {
  const a = agent();
  const r = await a('POST', '/api/auth/login', { email, password });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return a;
}
const demo = () => login(DEMO.email, DEMO.password);
const admin = () => login(ADMIN.email, ADMIN.password);
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

async function newUser(email = `u${Date.now()}${Math.random()}@test.dev`) {
  const a = agent();
  const r = await a('POST', '/api/auth/signup', { firstName: 'Test', lastName: 'User', email, password: 'Passw0rd!', acceptTerms: true });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  return { a, user: r.data.user };
}

test('every API route needs an account, including browsing', async () => {
  const a = agent();
  for (const path of ['/api/coupons', '/api/coupons/trending', '/api/stats', '/api/dashboard', '/api/swaps/feed', '/api/chat']) {
    assert.equal((await a('GET', path)).status, 401, path);
  }
  assert.equal((await a('GET', '/api/config')).status, 200, 'config stays public');
});

test('catalogue lists 20 active coupons and never exposes codes', async () => {
  const r = await (await demo())('GET', '/api/coupons');
  assert.equal(r.status, 200);
  assert.equal(r.data.coupons.length, 20);
  const body = JSON.stringify(r.data);
  for (const code of ['SWGY40NOW', 'ZOM50FIRST', 'NF1MFREE']) assert.ok(!body.includes(code), `${code} leaked`);
  assert.equal(r.data.coupons[0].code, undefined);
});

test('search and category filter', async () => {
  const a = await demo();
  assert.equal((await a('GET', '/api/coupons?q=zom')).data.coupons.length, 1);
  assert.equal((await a('GET', '/api/coupons?cat=Travel')).data.coupons.length, 3);
});

test('sign-up validation, welcome bonus and login', async () => {
  const a = agent();
  const bad = await a('POST', '/api/auth/signup', { firstName: 'A', lastName: 'B', email: 'x@y.dev', password: 'short', acceptTerms: true });
  assert.equal(bad.status, 400);
  const noTerms = await a('POST', '/api/auth/signup', { firstName: 'A', lastName: 'B', email: 'x@y.dev', password: 'Passw0rd!', acceptTerms: false });
  assert.equal(noTerms.status, 400);
  const { user } = await newUser('login.test@test.dev');
  assert.equal(user.points, 1000);
  const wrong = await agent()('POST', '/api/auth/login', { email: 'login.test@test.dev', password: 'nope' });
  assert.equal(wrong.status, 401);
  const ok = await agent()('POST', '/api/auth/login', { email: 'login.test@test.dev', password: 'Passw0rd!' });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.user.passwordHash, undefined);
});

test('protected routes require a session', async () => {
  const a = agent();
  assert.equal((await a('GET', '/api/wallet')).status, 401);
  assert.equal((await a('POST', '/api/cart', { couponId: 1 })).status, 401);
});

test('purchase debits points, reveals the code, adds cashback and blocks duplicates', async () => {
  const { a } = await newUser();
  const r = await a('POST', '/api/purchases', { couponId: 1, method: 'points' }); // Swiggy, 80 pts, 120 value
  assert.equal(r.status, 201);
  assert.equal(r.data.code, 'SWGY40NOW');
  assert.equal(r.data.balance, 1000 - 80 + 12);
  const again = await a('POST', '/api/purchases', { couponId: 1, method: 'points' });
  assert.equal(again.status, 409);
  const wallet = await a('GET', '/api/wallet');
  assert.equal(wallet.data.items[0].code, 'SWGY40NOW');
});

test('UPI purchase validates the UPI ID and does not spend points', async () => {
  const { a } = await newUser();
  assert.equal((await a('POST', '/api/purchases', { couponId: 2, method: 'upi', upiId: 'bad' })).status, 400);
  const ok = await a('POST', '/api/purchases', { couponId: 2, method: 'upi', upiId: 'me@okaxis' });
  assert.equal(ok.status, 201);
  assert.equal(ok.data.balance, 1000 + 15);
});

test('checkout is all-or-nothing when points run out', async () => {
  const { a } = await newUser();
  for (const id of [7, 8, 9, 10, 11, 15, 17, 18, 19, 20, 1, 2, 14]) await a('POST', '/api/cart', { couponId: id });
  const before = (await a('GET', '/api/wallet')).data;
  const total = (await a('GET', '/api/cart')).data.total;
  assert.ok(total > 1000);
  const r = await a('POST', '/api/cart/checkout');
  assert.equal(r.status, 402);
  const after = (await a('GET', '/api/wallet')).data;
  assert.equal(after.summary.points, before.summary.points, 'no points were taken');
  assert.equal(after.items.length, 0, 'no coupons were added');
});

test('checkout of an affordable cart', async () => {
  const { a } = await newUser();
  await a('POST', '/api/cart', { couponId: 3 });
  await a('POST', '/api/cart', { couponId: 6 });
  assert.equal((await a('POST', '/api/cart', { couponId: 3 })).status, 409, 'duplicate cart item rejected');
  const r = await a('POST', '/api/cart/checkout');
  assert.equal(r.status, 200);
  assert.equal(r.data.count, 2);
  assert.equal((await a('GET', '/api/cart')).data.items.length, 0);
});

test('swap charges the points difference and moves ownership', async () => {
  const { a } = await newUser();
  await a('POST', '/api/purchases', { couponId: 6, method: 'points' }); // Meesho, 60 pts value
  const item = (await a('GET', '/api/wallet')).data.items[0];
  const bal = (await a('GET', '/api/wallet')).data.summary.points;
  const quote = await a('GET', `/api/swaps/quote?offerItemId=${item.itemId}&wantCouponId=7`); // Netflix 200
  assert.equal(quote.data.delta, 140);
  const r = await a('POST', '/api/swaps', { offerItemId: item.itemId, wantCouponId: 7 });
  assert.equal(r.status, 201);
  assert.equal(r.data.balance, bal - 140);
  const items = (await a('GET', '/api/wallet')).data.items;
  assert.deepEqual(items.map(i => i.brand), ['Netflix']);
  const same = await a('POST', '/api/swaps', { offerItemId: items[0].itemId, wantCouponId: 7 });
  assert.equal(same.status, 400);
  const feed = await a('GET', '/api/swaps/feed');
  assert.match(feed.data.feed[0].msg, /swapped Meesho for Netflix/);
});

test('uploads go to moderation; duplicates are rejected; admin approval publishes them', async () => {
  const { a } = await newUser();
  const dup = await a('POST', '/api/coupons', { brand: 'Swiggy', category: 'Food Delivery', code: 'swgy40now', disc: '40% OFF', expiry: '2099-01-01' });
  assert.equal(dup.status, 409);
  const up = await a('POST', '/api/coupons', { brand: 'TestBrand', category: 'Gaming', code: 'TEST123', disc: '₹50 OFF', expiry: '2099-01-01' });
  assert.equal(up.status, 201);
  assert.equal((await a('GET', '/api/coupons?q=testbrand')).data.coupons.length, 0, 'pending uploads are hidden');
  assert.equal((await a('GET', '/api/admin/uploads')).status, 403, 'non-admins blocked');
  const admin = agent();
  await admin('POST', '/api/auth/login', { email: ADMIN.email, password: ADMIN.password });
  assert.equal((await admin('POST', `/api/admin/uploads/${up.data.id}/approve`)).status, 200);
  assert.equal((await a('GET', '/api/coupons?q=testbrand')).data.coupons.length, 1);
});

test('uploader earns points when their coupon is bought', async () => {
  const demo = agent();
  await demo('POST', '/api/auth/login', { email: DEMO.email, password: DEMO.password });
  const before = (await demo('GET', '/api/wallet')).data.summary.points;
  const { a } = await newUser();
  const hotstar = (await a('GET', '/api/coupons?q=hotstar')).data.coupons[0];
  await a('POST', '/api/purchases', { couponId: hotstar.id, method: 'points' });
  const after = (await demo('GET', '/api/wallet')).data.summary.points;
  assert.equal(after - before, hotstar.pts);
});

test('withdrawals need approved KYC; KYC stores only masked numbers', async () => {
  const { a, user } = await newUser();
  assert.equal((await a('POST', '/api/wallet/withdraw', { points: 600 })).status, 403);
  const kyc = await a('POST', '/api/kyc', {
    firstName: 'Test', lastName: 'User', dob: '1995-01-01', gender: 'Female', phone: '+91 90000 00000', email: 'k@test.dev',
    address: '1 Test Road, Pune', docType: 'PAN Card', docNumber: 'ABCDE1234F', bankHolder: 'Test User',
    accountNumber: '123456789012', ifsc: 'SBIN0001234', bankName: 'SBI',
    documents: { front: PNG, selfie: PNG },
  });
  assert.equal(kyc.status, 201);
  const row = get('SELECT * FROM kyc_submissions WHERE user_id = ?', user.id);
  assert.equal(row.bank_acc_last4, '9012');
  assert.ok(!JSON.stringify(row).includes('123456789012'));
  const admin = agent();
  await admin('POST', '/api/auth/login', { email: ADMIN.email, password: ADMIN.password });
  await admin('POST', `/api/admin/kyc/${row.id}/approve`);
  assert.equal((await a('POST', '/api/wallet/withdraw', { points: 100 })).status, 400, 'below minimum');
  const w = await a('POST', '/api/wallet/withdraw', { points: 600 });
  assert.equal(w.status, 201);
  assert.equal(w.data.amountInr, 60);
});

test('reports get an ID and link to the coupon by code', async () => {
  const { a } = await newUser();
  const r = await a('POST', '/api/reports', { type: 'Expired Code', target: 'SWGY40NOW', description: 'It says expired.' });
  assert.equal(r.status, 201);
  assert.match(r.data.ref, /^RPT-\d{4}$/);
  assert.equal(r.data.linkedCoupon, true);
});

test('DropBot tools never return coupon codes', async () => {
  const demo = get('SELECT * FROM users WHERE email = ?', DEMO.email);
  const outputs = [
    runTool(demo, 'search_coupons', {}),
    runTool(demo, 'get_my_wallet', {}),
    runTool(demo, 'get_recommendations', {}),
    runTool(demo, 'search_help', { question: 'how do withdrawals work' }),
  ];
  const text = JSON.stringify(outputs);
  for (const code of ['SWGY40NOW', 'AMZN200OFF', 'NF1MFREE', 'MMT500FLY']) assert.ok(!text.includes(code), `${code} leaked`);
  assert.ok(runTool(demo, 'search_coupons', { max_cost: 'lots' }).error, 'invalid input rejected');
});

test('DropBot offline mode answers balance and search questions', async () => {
  const a = agent();
  await a('POST', '/api/auth/login', { email: DEMO.email, password: DEMO.password });
  const bal = await a('POST', '/api/chat', { message: 'How many points do I have?' });
  assert.equal(bal.status, 200);
  assert.match(bal.data.reply, /pts/);
  const food = await a('POST', '/api/chat', { message: 'food deals under 100 points' });
  assert.match(food.data.reply, /Swiggy|Zomato|Blinkit/);
  const code = await a('POST', '/api/chat', { message: 'give me the code for Zomato' });
  assert.match(code.data.reply, /never have access/);
});

test('settings persist: preferences, username rule, password change', async () => {
  const { a } = await newUser();
  const p = await a('PATCH', '/api/account/preferences', { theme: 'dark', tfaMethod: 'app' });
  assert.equal(p.data.user.prefs.theme, 'dark');
  assert.equal(p.data.user.prefs.tfaEnabled, false, '2FA is only enabled through its own setup flow');
  assert.equal((await a('POST', '/api/account/username', { username: 'new_name_1', password: 'wrong' })).status, 401);
  assert.equal((await a('POST', '/api/account/username', { username: 'new_name_1', password: 'Passw0rd!' })).status, 200);
  assert.equal((await a('POST', '/api/account/username', { username: 'new_name_2', password: 'Passw0rd!' })).status, 400, '30-day rule');
  const pw = await a('POST', '/api/account/password', { current: 'Passw0rd!', next: 'N3w!Password', confirm: 'N3w!Password' });
  assert.equal(pw.status, 200);
});

test('dashboard returns real aggregates for the demo user', async () => {
  const a = agent();
  await a('POST', '/api/auth/login', { email: DEMO.email, password: DEMO.password });
  const d = (await a('GET', '/api/dashboard')).data;
  assert.equal(d.monthlySavings.length, 6);
  assert.equal(d.weekly.length, 7);
  assert.ok(d.stats.couponsUsed > 0);
  assert.ok(d.history.length > 0);
  assert.equal(d.trending.length, 10);
});

test('KYC documents are stored encrypted and only admins can open them', async () => {
  const row = get(`SELECT d.* FROM kyc_documents d ORDER BY d.id DESC LIMIT 1`);
  assert.ok(row, 'documents saved');
  assert.ok(!row.data_enc.includes('iVBORw0KGgo'), 'stored encrypted, not as plain base64');
  const { a } = await newUser();
  assert.equal((await a('GET', `/api/admin/kyc/documents/${row.id}`)).status, 403);
  const res = await fetch(`${base}/api/admin/kyc/documents/${row.id}`, { headers: { cookie: (await adminCookie()) } });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'image/png');
});

async function adminCookie() {
  const a = agent();
  await a('POST', '/api/auth/login', { email: ADMIN.email, password: ADMIN.password });
  return a.lastSetCookie.split(';')[0];
}

test('remember me sets a 30-day cookie; otherwise a browser-session cookie', async () => {
  await newUser('remember@test.dev');
  const a = agent();
  await a('POST', '/api/auth/login', { email: 'remember@test.dev', password: 'Passw0rd!', remember: true });
  assert.match(a.lastSetCookie, /Max-Age=2592000/);
  const b = agent();
  await b('POST', '/api/auth/login', { email: 'remember@test.dev', password: 'Passw0rd!' });
  assert.doesNotMatch(b.lastSetCookie, /Max-Age/);
});

test('forgot / reset password: one-time link, then other sessions are signed out', async () => {
  const { a: oldSession } = await newUser('reset@test.dev');
  const anon = agent();
  const f = await anon('POST', '/api/auth/forgot', { email: 'reset@test.dev' });
  assert.equal(f.status, 200);
  const unknown = await anon('POST', '/api/auth/forgot', { email: 'nobody@test.dev' });
  assert.deepEqual(unknown.data, f.data, 'same answer for unknown emails');
  const mail = get(`SELECT body FROM outbox WHERE to_email = 'reset@test.dev' AND subject LIKE 'Reset%' ORDER BY id DESC`);
  const token = mail.body.match(/token=([\w-]+)/)[1];
  assert.equal((await anon('POST', '/api/auth/reset', { token, password: 'short' })).status, 400);
  const r = await anon('POST', '/api/auth/reset', { token, password: 'NewPassw0rd' });
  assert.equal(r.status, 200);
  assert.equal((await anon('POST', '/api/auth/reset', { token, password: 'Another1pw' })).status, 400, 'token is single-use');
  assert.equal((await oldSession('GET', '/api/wallet')).status, 401, 'old session signed out');
  assert.equal((await agent()('POST', '/api/auth/login', { email: 'reset@test.dev', password: 'NewPassw0rd' })).status, 200);
});

test('two-factor authentication: setup, login needs a code, disable', async () => {
  const { a } = await newUser('tfa@test.dev');
  const setup = await a('POST', '/api/account/2fa/setup');
  assert.equal(setup.status, 200);
  assert.match(setup.data.qr, /^data:image\/png;base64,/);
  const secret = setup.data.secret.replace(/\s/g, '');
  assert.equal((await a('POST', '/api/account/2fa/enable', { code: '000000' })).status, 400);
  const en = await a('POST', '/api/account/2fa/enable', { code: totp(secret) });
  assert.equal(en.status, 200);
  assert.equal(en.data.user.prefs.tfaEnabled, true);

  const b = agent();
  const step1 = await b('POST', '/api/auth/login', { email: 'tfa@test.dev', password: 'Passw0rd!' });
  assert.equal(step1.data.twoFactorRequired, true);
  assert.equal((await b('GET', '/api/wallet')).status, 401, 'no session before the code');
  assert.equal((await b('POST', '/api/auth/login/2fa', { token: step1.data.twoFactorToken, code: '123456' })).status, 401);
  const step2 = await b('POST', '/api/auth/login/2fa', { token: step1.data.twoFactorToken, code: totp(secret) });
  assert.equal(step2.status, 200);
  assert.equal((await b('GET', '/api/wallet')).status, 200);

  const off = await b('POST', '/api/account/2fa/disable', { password: 'Passw0rd!', code: totp(secret) });
  assert.equal(off.data.user.prefs.tfaEnabled, false);
});

test('profile photo upload, fetch and removal', async () => {
  const { a } = await newUser();
  assert.equal((await a('POST', '/api/account/avatar', { image: 'data:text/html;base64,PGgxPg==' })).status, 400);
  const up = await a('POST', '/api/account/avatar', { image: PNG });
  assert.equal(up.status, 200);
  assert.match(up.data.user.avatarUrl, /^\/api\/account\/avatar\?v=/);
  const del = await a('DELETE', '/api/account/avatar');
  assert.equal(del.data.user.avatarUrl, null);
});

test('live stats and upload points estimate', async () => {
  const a = await demo();
  const s = (await a('GET', '/api/stats')).data;
  assert.ok(s.members >= 7 && s.activeCoupons >= 20);
  assert.equal(typeof s.categories.Food, 'number');
  const e = (await a('GET', '/api/coupons/estimate?disc=%E2%82%B9200%20OFF')).data;
  assert.ok(e.pts >= 60 && e.pts <= 200 && e.cost < e.pts);
});

test('admin sees support tickets, feedback, news and the email outbox', async () => {
  const u = await demo();
  await u('POST', '/api/account/support', { subject: 'Cannot redeem', message: 'The checkout keeps failing for me.' });
  const ad = await admin();
  const t = (await ad('GET', '/api/admin/support')).data.tickets[0];
  assert.equal(t.subject, 'Cannot redeem');
  assert.equal((await ad('POST', `/api/admin/support/${t.id}/close`, { reply: 'Fixed!' })).status, 200);
  assert.equal((await ad('POST', '/api/admin/news', { kind: 'deal', tag: '🆕 New', tagColor: 'badge-green', title: 'Test headline for news' })).status, 201);
  assert.ok((await ad('GET', '/api/admin/emails')).data.emails.length > 0);
  assert.equal((await u('GET', '/api/admin/emails')).status, 403);
});
