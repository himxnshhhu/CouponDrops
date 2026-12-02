/** Formatting and category helpers shared by services. */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** '2026-04-30' -> 'Apr 30, 2026' (the original display format). */
export function displayDate(iso) {
  const d = new Date(iso.length === 10 ? iso + 'T00:00:00Z' : iso);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
}

export const shortDate = iso => {
  const d = new Date(iso);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
};

export const monthLabel = d => MONTHS[d.getUTCMonth()];

export const todayIso = () => new Date().toISOString().slice(0, 10);

export function addDays(date, days) {
  const d = new Date(date);
  d.setUTCDate(d.getUTCDate() + days);
  return d;
}

/** Shop categories (filter value -> upload label + default icon). */
export const CATEGORIES = {
  Food: { label: 'Food Delivery', icon: '🍕' },
  'E-Commerce': { label: 'E-Commerce', icon: '🛒' },
  Subscription: { label: 'Subscriptions', icon: '📱' },
  Travel: { label: 'Travel & Hotels', icon: '✈️' },
  Health: { label: 'Health & Pharma', icon: '💊' },
  Gaming: { label: 'Gaming', icon: '🎮' },
  Fashion: { label: 'Fashion', icon: '👗' },
  Education: { label: 'Education', icon: '🎓' },
  Other: { label: 'Other', icon: '🎟' },
};

/** Upload form label ("Food Delivery") -> category key ("Food"). */
export function categoryFromLabel(label) {
  const hit = Object.entries(CATEGORIES).find(([key, v]) => v.label === label || key === label);
  return hit ? hit[0] : 'Other';
}

/** Rough points value for an uploaded coupon, from its discount text. */
export function estimateValue(disc) {
  const text = String(disc);
  const rupees = text.match(/₹\s?(\d+)/);
  const pct = text.match(/(\d+)\s?%/);
  let saving = 100;
  if (rupees) saving = Number(rupees[1]);
  else if (pct) saving = Math.round(Number(pct[1]) * 3);
  else if (/free/i.test(text)) saving = 150;
  const pts = Math.max(60, Math.min(200, Math.round(saving * 0.6 + 40)));
  return { pts, cost: Math.round(pts * 0.7), estSaving: Math.max(20, saving) };
}
