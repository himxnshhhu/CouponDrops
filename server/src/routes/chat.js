/** /api/chat — DropBot. Uses Claude when an API key is configured, otherwise offline mode. */
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { all, run } from '../db/database.js';
import { config } from '../config.js';
import { parse, z } from '../lib/http.js';
import { requireAuth } from '../middleware/auth.js';
import { askClaude, describeError } from '../chat/agent.js';
import { offlineReply } from '../chat/offline.js';

const router = Router();
router.use(requireAuth);

const limiter = rateLimit({
  windowMs: 60_000,
  limit: config.isTest ? 1000 : 20,
  keyGenerator: req => String(req.user.id),
  message: { error: 'You are sending messages too quickly. Please wait a moment.' },
  standardHeaders: 'draft-8',
  legacyHeaders: false,
});

const HISTORY_TURNS = 12;

function history(userId) {
  const rows = all('SELECT role, content FROM chat_messages WHERE user_id = ? ORDER BY id DESC LIMIT ?', userId, HISTORY_TURNS).reverse();
  while (rows.length && rows[0].role !== 'user') rows.shift(); // must start with a user turn
  return rows.map(r => ({ role: r.role, content: r.content }));
}

router.get('/', (req, res) => {
  res.json({
    mode: config.chatEnabled ? 'ai' : 'offline',
    messages: all('SELECT role, content, created_at FROM chat_messages WHERE user_id = ? ORDER BY id DESC LIMIT 40', req.user.id).reverse(),
  });
});

router.post('/', limiter, async (req, res) => {
  const { message } = parse(z.object({ message: z.string().trim().min(1, 'Type a message first.').max(1000, 'Messages are limited to 1000 characters.') }), req.body);
  const prior = history(req.user.id);

  let result;
  let mode = 'offline';
  let notice = null;
  if (config.chatEnabled) {
    try {
      result = await askClaude(req.user, prior, message);
      mode = 'ai';
    } catch (err) {
      notice = describeError(err);
      if (!notice) throw err;
      console.warn('[chat] falling back to offline mode:', err.message);
    }
  }
  result ??= offlineReply(req.user, message);

  run('INSERT INTO chat_messages (user_id, role, content) VALUES (?, ?, ?)', req.user.id, 'user', message);
  run('INSERT INTO chat_messages (user_id, role, content) VALUES (?, ?, ?)', req.user.id, 'assistant', result.reply);
  res.json({ reply: result.reply, actions: result.actions || [], mode, notice, toolsUsed: result.toolsUsed || [] });
});

router.delete('/', (req, res) => {
  run('DELETE FROM chat_messages WHERE user_id = ?', req.user.id);
  res.json({ ok: true });
});

export default router;
