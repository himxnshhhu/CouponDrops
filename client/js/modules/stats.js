/**
 * Live platform numbers (home hero, categories, About page) from /api/stats.
 * Elements opt in with data-stat="key" (dot paths allowed, e.g. "me.saved")
 * and an optional data-format of inr | pts | pct. Category pills use data-cat.
 */
import { GET } from '../api.js';
import { state } from '../state.js';
import { qsa } from '../utils/helpers.js';
import { animateNumber } from './motion.js';

const FORMAT = {
  inr: v => `₹${Math.round(v).toLocaleString('en-IN')}`,
  pts: v => `${Math.round(v).toLocaleString('en-IN')} pts`,
  pct: v => `${Math.round(v)}%`,
  num: v => Math.round(v).toLocaleString('en-IN'),
};

const pick = (obj, path) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), obj);

export async function renderStats() {
  if (!state.user) return;
  let s;
  try {
    s = await GET('/stats');
  } catch {
    return; // keep whatever is shown
  }
  s.me = { ...s.me, points: state.user.points };
  qsa('[data-stat]').forEach(el => {
    const value = pick(s, el.dataset.stat);
    el.dataset.counted = '1'; // stop the generic count-up from re-reading the text
    if (value == null) { el.textContent = 'New'; return; }
    if (el.dataset.value === undefined) el.dataset.value = '0'; // count up from zero the first time
    animateNumber(el, Number(value), FORMAT[el.dataset.format || 'num']);
  });
  qsa('[data-cat]').forEach(el => {
    const n = s.categories[el.dataset.cat] || 0;
    el.textContent = `${n} ${n === 1 ? 'coupon' : 'coupons'} live`;
  });
}
