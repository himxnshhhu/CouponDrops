/**
 * DropBot chat widget. Messages go to /api/chat; the server answers with
 * Claude (tool use over the user's real data) or, without an API key, with the
 * offline rule-based assistant. Replies can carry UI actions (open a page,
 * refresh the cart) that the widget performs.
 */
import { DELETE, GET, POST } from '../api.js';
import { state } from '../state.js';
import { showPage } from '../navigation.js';
import { byId, miniMarkdown, esc } from '../utils/helpers.js';
import { showToast } from '../utils/toast.js';
import { loadCart } from './cart.js';
import { refreshUser } from '../session.js';

let loaded = false;
let sending = false;

const log = () => byId('chat-log');

function bubble(role, html, extraClass = '') {
  const el = document.createElement('div');
  el.className = `chat-msg chat-${role} ${extraClass}`;
  el.innerHTML = html;
  log().appendChild(el);
  log().scrollTop = log().scrollHeight;
  return el;
}

function greet() {
  const name = state.user ? esc(state.user.firstName) : 'there';
  bubble('bot', miniMarkdown(`Hi ${name}! 👋 I'm **DropBot**. I can find deals, check your points, suggest swaps and explain how things work. What can I do for you?`));
}

function renderMode(mode) {
  byId('chat-mode').textContent = mode === 'ai' ? 'AI assistant · powered by Claude' : 'Offline assistant mode';
  byId('chat-mode-dot').style.background = mode === 'ai' ? 'var(--green-mid)' : 'var(--gold)';
}

async function loadHistory() {
  if (loaded) return;
  loaded = true;
  log().innerHTML = '';
  if (!state.user) {
    bubble('bot', miniMarkdown("Hi! I'm **DropBot**. Log in so I can look at your wallet, points and recommendations."));
    bubble('bot', '<button class="btn btn-primary btn-sm" onclick="toggleChat();showPage(\'login\')">Log in</button>');
    byId('chat-chips').hidden = true;
    return;
  }
  byId('chat-chips').hidden = false;
  try {
    const { mode, messages } = await GET('/chat');
    renderMode(mode);
    if (!messages.length) greet();
    for (const m of messages) bubble(m.role === 'user' ? 'user' : 'bot', m.role === 'user' ? esc(m.content) : miniMarkdown(m.content));
  } catch (err) {
    bubble('bot', esc(err.message), 'is-error');
  }
}

export function openChat() {
  const panel = byId('chat-panel');
  if (!panel) return;
  panel.classList.add('open');
  panel.setAttribute('aria-hidden', 'false');
  byId('chat-fab').setAttribute('aria-expanded', 'true');
  document.body.classList.add('chat-open');
  loadHistory();
  setTimeout(() => byId('chat-input')?.focus(), 150);
}

export function toggleChat() {
  const panel = byId('chat-panel');
  if (panel?.classList.contains('open')) {
    panel.classList.remove('open');
    panel.setAttribute('aria-hidden', 'true');
    byId('chat-fab').setAttribute('aria-expanded', 'false');
    document.body.classList.remove('chat-open');
  } else {
    openChat();
  }
}

/** Reset when the user logs in or out. */
export function resetChat() {
  loaded = false;
  const l = log();
  if (l) l.innerHTML = ''; // never leave the previous user's conversation in the page
  if (!state.user && byId('chat-panel')?.classList.contains('open')) toggleChat();
  if (byId('chat-panel')?.classList.contains('open')) loadHistory();
}

export function sendChatSuggestion(btn) {
  byId('chat-input').value = btn.textContent.replace(/^\S+\s/, '');
  sendChat();
}

async function runActions(actions) {
  for (const a of actions) {
    if (a.type === 'navigate') showPage(a.page);
    if (a.type === 'cart') { await loadCart(); showToast('DropBot added a coupon to your cart 🛒', 'success'); }
  }
}

export async function sendChat() {
  const input = byId('chat-input');
  const text = input.value.trim();
  if (!text || sending) return;
  if (!state.user) { showToast('Log in to chat with DropBot.', ''); return; }
  sending = true;
  input.value = '';
  bubble('user', esc(text));
  const typing = bubble('bot', '<span class="typing"><i></i><i></i><i></i></span>', 'is-typing');
  try {
    const r = await POST('/chat', { message: text });
    typing.remove();
    renderMode(r.mode);
    if (r.notice) bubble('bot', esc(r.notice), 'is-notice');
    bubble('bot', miniMarkdown(r.reply));
    await runActions(r.actions || []);
    if ((r.toolsUsed || []).includes('add_to_cart')) await refreshUser();
  } catch (err) {
    typing.remove();
    bubble('bot', esc(err.message), 'is-error');
  } finally {
    sending = false;
    input.focus();
  }
}

export async function clearChat() {
  if (!state.user) return;
  await DELETE('/chat').catch(() => {});
  log().innerHTML = '';
  greet();
}

export function initChat() {
  // Mouse wheels only scroll vertically; turn that into sideways scrolling on the suggestion chips.
  byId('chat-chips')?.addEventListener('wheel', e => {
    const el = e.currentTarget;
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && el.scrollWidth > el.clientWidth) {
      el.scrollLeft += e.deltaY;
      e.preventDefault();
    }
  }, { passive: false });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && byId('chat-panel')?.classList.contains('open')) toggleChat();
  });
  GET('/config').then(c => renderMode(c.chatMode)).catch(() => {});
}
