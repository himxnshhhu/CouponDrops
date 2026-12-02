/**
 * DropBot tools.
 *
 * Security by design: every tool runs as the logged-in user (the user id comes
 * from the session, never from the model), inputs are validated with zod, and
 * NO tool returns a coupon code. The bot therefore cannot leak a code, however
 * it is prompted. Spending points is deliberately not a tool: the bot can add
 * to the cart, but the user confirms the purchase themselves.
 */
import { z } from 'zod';
import { HttpError } from '../lib/http.js';
import { listActive, getActive, publicView, recommendations } from '../services/coupons.js';
import * as market from '../services/market.js';
import { createReport } from '../services/reports.js';
import { search } from './knowledge.js';

const PAGES = ['home', 'shop', 'swap', 'cart', 'wallet', 'dashboard', 'upload', 'kyc', 'report', 'about', 'admin', 'privacy', 'terms'];
const CATS = ['Food', 'E-Commerce', 'Subscription', 'Travel', 'Health', 'Gaming', 'Fashion', 'Education', 'Other'];

const brief = c => ({ id: c.id, brand: c.brand, category: c.cat, discount: c.disc, cost_pts: c.cost, value_pts: c.pts, expires: c.exp, success_rate: c.successRate });

/** Definitions sent to Claude (JSON Schema). Order is fixed so the prompt prefix caches. */
export const TOOL_DEFINITIONS = [
  {
    name: 'search_coupons',
    description: 'Search active coupons in the shop by keyword, category and/or maximum price in points. Returns brand, category, discount, cost, expiry and success rate. Never returns codes.',
    input_schema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Keyword, e.g. a brand ("Swiggy") or product ("pizza"). Empty for all.' },
        category: { type: 'string', enum: CATS, description: 'Shop category.' },
        max_cost: { type: 'integer', description: 'Only coupons costing at most this many points.' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'get_my_wallet',
    description: "The user's points balance, rupee value, savings and the coupons they own (brand, discount, expiry, status, item_id). Codes are not included; the user sees them in the Wallet page.",
    input_schema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'get_recommendations',
    description: 'Personalised coupon recommendations for the user, based on what they buy and what is popular.',
    input_schema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'suggest_swaps',
    description: "Swap options for one of the user's active wallet coupons, with the points the user would pay (positive) or get back (negative).",
    input_schema: {
      type: 'object',
      properties: { item_id: { type: 'integer', description: 'item_id from get_my_wallet.' } },
      required: ['item_id'],
      additionalProperties: false,
    },
  },
  {
    name: 'add_to_cart',
    description: "Add a coupon to the user's cart. This does not buy it or spend points; the user checks out themselves.",
    input_schema: {
      type: 'object',
      properties: { coupon_id: { type: 'integer' } },
      required: ['coupon_id'],
      additionalProperties: false,
    },
  },
  {
    name: 'file_report',
    description: 'File a report about a coupon or user. Confirm the details with the user before calling.',
    input_schema: {
      type: 'object',
      properties: {
        type: { type: 'string', enum: ['Invalid Coupon', 'Expired Code', 'Fake / Fraudulent', 'Duplicate', 'User Misconduct', 'Other Issue'] },
        target: { type: 'string', description: 'The coupon code or @username being reported.' },
        description: { type: 'string', description: 'What went wrong, in the user\'s words.' },
      },
      required: ['type', 'target', 'description'],
      additionalProperties: false,
    },
  },
  {
    name: 'search_help',
    description: 'Look up Coupon Drops rules and policies (points, swaps, uploads, KYC, withdrawals, trust score, terms, privacy). Use before answering any policy question.',
    input_schema: {
      type: 'object',
      properties: { question: { type: 'string' } },
      required: ['question'],
      additionalProperties: false,
    },
  },
  {
    name: 'open_page',
    description: 'Navigate the user\'s browser to a page of the site, e.g. after recommending they check out or complete KYC.',
    input_schema: {
      type: 'object',
      properties: { page: { type: 'string', enum: PAGES } },
      required: ['page'],
      additionalProperties: false,
    },
  },
];

const SCHEMAS = {
  search_coupons: z.object({ query: z.string().max(80).optional(), category: z.enum(CATS).optional(), max_cost: z.number().int().positive().optional() }),
  get_my_wallet: z.object({}),
  get_recommendations: z.object({}),
  suggest_swaps: z.object({ item_id: z.number().int().positive() }),
  add_to_cart: z.object({ coupon_id: z.number().int().positive() }),
  file_report: z.object({
    type: z.enum(['Invalid Coupon', 'Expired Code', 'Fake / Fraudulent', 'Duplicate', 'User Misconduct', 'Other Issue']),
    target: z.string().min(2).max(60),
    description: z.string().min(5).max(1000),
  }),
  search_help: z.object({ question: z.string().min(1).max(300) }),
  open_page: z.object({ page: z.enum(PAGES) }),
};

const HANDLERS = {
  search_coupons: (_u, { query = '', category, max_cost }) => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    let list = listActive({ cat: category || 'All' });
    if (words.length) list = list.filter(c => words.some(w => `${c.brand} ${c.cat} ${c.desc} ${c.disc}`.toLowerCase().includes(w)));
    if (max_cost) list = list.filter(c => c.cost <= max_cost);
    return { count: list.length, coupons: list.slice(0, 8).map(brief) };
  },
  get_my_wallet: user => {
    const s = market.walletSummary(user.id);
    const items = market.walletItems(user.id, { includeCodes: false });
    return {
      points: s.points, rupee_value: s.redeemableInr, saved_this_month_inr: s.savedThisMonth, uploads: s.uploads,
      kyc_status: user.kyc_status,
      coupons: items.slice(0, 15).map(i => ({ item_id: i.itemId, brand: i.brand, discount: i.disc, expires: i.exp, status: i.status, value_pts: i.pts })),
    };
  },
  get_recommendations: user => ({ coupons: recommendations(user.id, 5).map(c => ({ ...brief(c), reason: c.reason })) }),
  suggest_swaps: (user, { item_id }) => {
    const items = market.walletItems(user.id, { includeCodes: false });
    const item = items.find(i => i.itemId === item_id && i.status === 'active');
    if (!item) return { error: 'That item is not an active coupon in the wallet.' };
    const owned = new Set(items.filter(i => i.status === 'active').map(i => i.couponId));
    const options = listActive().filter(c => c.id !== item.couponId && !owned.has(c.id))
      .map(c => ({ ...brief(c), points_to_pay: market.swapQuote(item.pts, c.pts) }))
      .sort((a, b) => Math.abs(a.points_to_pay) - Math.abs(b.points_to_pay)).slice(0, 6);
    return { offering: `${item.brand} ${item.disc} (${item.pts} pts)`, options };
  },
  add_to_cart: (user, { coupon_id }) => {
    const c = getActive(coupon_id);
    if (!c) return { error: 'Coupon not found or no longer available.' };
    const cart = market.addToCart(user.id, coupon_id);
    return { added: `${c.brand} ${c.disc}`, cart_items: cart.items.length, cart_total_pts: cart.total, action: { type: 'cart' } };
  },
  file_report: (user, input) => createReport(user.id, { ...input, brand: '', email: '' }),
  search_help: (_u, { question }) => ({ sections: search(question) }),
  open_page: (_u, { page }) => ({ ok: true, action: { type: 'navigate', page } }),
};

/**
 * Run one tool call for `user`. Always returns a JSON-serialisable object;
 * failures come back as {error} so the model can explain them.
 */
export function runTool(user, name, rawInput) {
  const schema = SCHEMAS[name];
  if (!schema) return { error: `Unknown tool ${name}` };
  const parsed = schema.safeParse(rawInput ?? {});
  if (!parsed.success) return { error: `Invalid input: ${parsed.error.issues[0].message}` };
  try {
    return HANDLERS[name](user, parsed.data);
  } catch (err) {
    if (err instanceof HttpError) return { error: err.message };
    throw err;
  }
}

export { brief, publicView };
