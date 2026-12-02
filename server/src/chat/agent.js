/**
 * DropBot — Claude tool-use loop (Anthropic Messages API).
 *
 * Flow per user message:
 *   1. Load the last few turns of this user's conversation from the database.
 *   2. Ask Claude with the tool definitions; when it calls tools, run them as
 *      the logged-in user and send the results back; repeat until it answers.
 *   3. Return the reply text plus any UI actions (navigate, refresh cart).
 *
 * Model, effort and the server-side refusal fallback are configured in
 * server/.env (CLAUDE_MODEL, CLAUDE_EFFORT).
 */
import Anthropic from '@anthropic-ai/sdk';
import { config } from '../config.js';
import { TOOL_DEFINITIONS, runTool } from './tools.js';

const MAX_TOOL_ROUNDS = 6;

let client = null;
const getClient = () => (client ??= new Anthropic());

// Stable system prompt (no timestamps or per-user data) so it can be cached.
const SYSTEM = `You are DropBot, the friendly assistant inside Coupon Drops ("Your Need. Our Chore."), a coupon-sharing and exchange platform in India.

What you can do, always through your tools:
- Find coupons (search_coupons), give personal recommendations (get_recommendations).
- Answer questions about the user's own points, wallet and savings (get_my_wallet).
- Suggest swaps for a coupon the user owns (suggest_swaps).
- Add coupons to the cart (add_to_cart) and open pages of the site (open_page).
- File reports about bad coupons or users (file_report) after confirming the details with the user.
- Explain rules and policies (search_help). Base policy answers only on what search_help returns.

Rules:
- You never have access to coupon codes and must never invent one. If asked for a code, explain that codes are revealed only after purchase, in the user's Wallet.
- You cannot spend points or buy anything. Offer to add coupons to the cart, then let the user check out themselves.
- Use tool results for any fact about prices, points or availability; do not guess numbers.
- Prices are in points (pts); 10 pts = ₹1.
- Keep replies short and friendly: 1–4 sentences, or a short bulleted list when listing coupons (brand, discount, cost). Plain text with simple "- " bullets and **bold**; no tables or headings.
- Reply in the language the user writes in.
- If a request is unrelated to coupons, savings or this site, politely steer back.`;

const textOf = content => content.filter(b => b.type === 'text').map(b => b.text).join('\n').trim();

/**
 * @param {object} user          the logged-in user row
 * @param {Array<{role:string,content:string}>} history  prior text turns (oldest first)
 * @param {string} message       the new user message
 */
export async function askClaude(user, history, message) {
  const messages = [...history, { role: 'user', content: message }];
  const actions = [];
  const toolsUsed = [];

  for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
    const response = await getClient().beta.messages.create({
      model: config.anthropicModel,
      max_tokens: 16000,
      system: SYSTEM,
      tools: TOOL_DEFINITIONS,
      messages,
      cache_control: { type: 'ephemeral' },
      output_config: { effort: config.anthropicEffort },
      // If a safety classifier declines, the API retries on a fallback model automatically.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
    });

    if (response.stop_reason === 'refusal') {
      return { reply: "Sorry, I can't help with that one. Ask me about coupons, points, swaps or your wallet!", actions, toolsUsed };
    }

    const toolCalls = response.content.filter(b => b.type === 'tool_use');
    if (response.stop_reason !== 'tool_use' || toolCalls.length === 0) {
      return { reply: textOf(response.content) || 'Done!', actions, toolsUsed };
    }

    // Keep the full assistant content (including thinking blocks) unchanged.
    messages.push({ role: 'assistant', content: response.content });
    const results = toolCalls.map(call => {
      const output = runTool(user, call.name, call.input);
      toolsUsed.push(call.name);
      if (output?.action) actions.push(output.action);
      return {
        type: 'tool_result',
        tool_use_id: call.id,
        content: JSON.stringify(output),
        ...(output?.error ? { is_error: true } : {}),
      };
    });
    messages.push({ role: 'user', content: results }); // all results in one message
  }
  return { reply: "That took more steps than I expected. Could you rephrase or narrow it down?", actions, toolsUsed };
}

/** Map SDK errors to friendly messages (typed classes, most specific first). */
export function describeError(err) {
  if (err instanceof Anthropic.AuthenticationError) return 'DropBot is not configured correctly (invalid API key). Using offline mode.';
  if (err instanceof Anthropic.PermissionDeniedError) return 'DropBot does not have access to the configured model. Using offline mode.';
  if (err instanceof Anthropic.RateLimitError) return 'DropBot is busy right now. Using offline mode for this answer.';
  if (err instanceof Anthropic.BadRequestError) return 'DropBot could not process that request. Using offline mode.';
  if (err instanceof Anthropic.APIConnectionError) return 'DropBot could not reach the AI service. Using offline mode.';
  if (err instanceof Anthropic.APIError) return `The AI service returned an error (${err.status}). Using offline mode.`;
  return null;
}
