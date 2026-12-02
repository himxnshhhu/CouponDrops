/**
 * Offline DropBot: a rule-based fallback used when no ANTHROPIC_API_KEY is set
 * (or the API is unreachable). It matches simple intents and answers with the
 * same tools, so the demo still works without an internet connection.
 */
import { runTool } from './tools.js';

const CAT_WORDS = {
  Food: ['food', 'pizza', 'eat', 'grocery', 'groceries', 'swiggy', 'zomato', 'blinkit', 'delivery'],
  'E-Commerce': ['shopping', 'amazon', 'flipkart', 'meesho', 'electronics', 'ecommerce', 'e-commerce'],
  Subscription: ['subscription', 'netflix', 'spotify', 'hotstar', 'music', 'streaming', 'ott'],
  Travel: ['travel', 'flight', 'hotel', 'train', 'trip', 'oyo', 'irctc', 'makemytrip'],
  Health: ['health', 'medicine', 'pharma', 'pharmacy', '1mg'],
  Gaming: ['game', 'gaming', 'steam', 'garena', 'free fire'],
  Fashion: ['fashion', 'clothes', 'myntra', 'ajio', 'nykaa', 'beauty'],
  Education: ['course', 'courses', 'education', 'udemy', 'learn'],
};

const list = coupons => coupons.map(c => `- **${c.brand}** · ${c.discount} · ${c.cost_pts} pts${c.reason ? ` (${c.reason})` : ''}`).join('\n');

export function offlineReply(user, message) {
  const text = message.toLowerCase();
  const actions = [];

  if (/\b(code|reveal)\b/.test(text) && /\b(give|show|tell|what|reveal)\b/.test(text)) {
    return { reply: 'I never have access to coupon codes. A code is revealed only after you buy it, and then it stays in your **Wallet**.', actions };
  }
  const cat = Object.entries(CAT_WORDS).find(([, words]) => words.some(w => text.includes(w)))?.[0];
  const maxCost = Number(text.match(/(?:under|below|less than|max)\s*(\d+)/)?.[1]) || undefined;

  if (!cat && !maxCost && /\b(points?|balance|wallet|how much|saved|savings)\b/.test(text)) {
    const w = runTool(user, 'get_my_wallet', {});
    const active = w.coupons.filter(c => c.status === 'active');
    return {
      reply: `You have **${w.points} pts** (≈ ₹${w.rupee_value}) and ${active.length} active coupon${active.length === 1 ? '' : 's'}`
        + (active.length ? `: ${active.map(c => c.brand).join(', ')}.` : '.')
        + ` You've saved ₹${w.saved_this_month_inr} this month.`,
      actions,
    };
  }
  if (/\b(swap|exchange|trade)\b/.test(text)) {
    const w = runTool(user, 'get_my_wallet', {});
    const active = w.coupons.filter(c => c.status === 'active');
    if (!active.length) return { reply: "You don't have an active coupon to swap yet. Buy one in the Shop first!", actions };
    const mentioned = active.find(c => text.includes(c.brand.toLowerCase())) || active[0];
    const s = runTool(user, 'suggest_swaps', { item_id: mentioned.item_id });
    const lines = s.options.slice(0, 4).map(o => `- **${o.brand}** ${o.discount} · ${o.points_to_pay > 0 ? `pay ${o.points_to_pay} pts` : o.points_to_pay < 0 ? `get ${-o.points_to_pay} pts back` : 'even swap'}`);
    return { reply: `Good swaps for your **${mentioned.brand}** coupon:\n${lines.join('\n')}\nOpen the Swap page to confirm one.`, actions };
  }
  if (/\b(recommend|suggest|for me|best deal|what should)\b/.test(text)) {
    const r = runTool(user, 'get_recommendations', {});
    return { reply: `Here are some picks for you:\n${list(r.coupons.slice(0, 4))}`, actions };
  }
  if (/\b(kyc|withdraw|withdrawal|cash ?out|bank)\b/.test(text) || /\b(how|policy|rule|terms|privacy|upload|trust|report)\b/.test(text)) {
    const h = runTool(user, 'search_help', { question: message });
    if (h.sections.length) return { reply: h.sections.slice(0, 2).map(s => `**${s.title}:** ${s.text}`).join('\n\n'), actions };
  }
  if (cat || maxCost || /\b(find|search|coupon|deal|offer|discount)\b/.test(text)) {
    const brand = Object.values(CAT_WORDS).flat().find(w => text.includes(w) && !['food', 'travel', 'health', 'fashion', 'gaming', 'game'].includes(w));
    const r = runTool(user, 'search_coupons', { category: cat, max_cost: maxCost, query: brand && !cat ? brand : undefined });
    if (!r.count) return { reply: 'I could not find a matching coupon right now. Try another category or a higher points limit.', actions };
    return { reply: `I found ${r.count} coupon${r.count === 1 ? '' : 's'}:\n${list(r.coupons.slice(0, 5))}\nWant me to add one to your cart?`, actions };
  }
  return {
    reply: "Hi! I'm DropBot. I can find coupons (\"food deals under 100 pts\"), check your points, suggest swaps, and explain KYC or withdrawals. What would you like?",
    actions,
  };
}
