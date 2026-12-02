/**
 * Admin Console — moderation queues and platform overview (admin role only;
 * the server enforces the role on every /api/admin call).
 */
import { DELETE, GET, POST, apiUrl, authHeaders, isRemoteApi } from '../api.js';
import { byId, esc, qsa, timeAgo, withBusy } from '../utils/helpers.js';
import { showToast } from '../utils/toast.js';
import { ico, catIcon } from '../utils/icons.js';

let tab = 'uploads';

const STAT_CARDS = [
  ['users', 'users', 'Members'],
  ['ticket', 'activeCoupons', 'Active coupons'],
  ['cart', 'purchases', 'Purchases'],
  ['swap', 'swaps', 'Swaps'],
  ['star', 'pointsInCirculation', 'Points in circulation'],
  ['bot', 'chatMessages', 'DropBot questions'],
];

const pill = (text, cls = 'badge-green') => `<span class="badge ${cls}">${esc(text)}</span>`;
const statusPill = s => pill(s, { pending: 'badge-gold', open: 'badge-gold', requested: 'badge-gold', approved: 'badge-green', upheld: 'badge-danger', rejected: 'badge-danger', paid: 'badge-green', dismissed: 'badge-blue' }[s] || 'badge-blue');

export async function initConsole() {
  const { stats } = await GET('/admin/overview');
  byId('console-stats').innerHTML = STAT_CARDS.map(([icon, key, label]) =>
    `<div class="ds-card"><div class="ds-icon">${ico(icon)}</div><div class="ds-val">${Number(stats[key]).toLocaleString('en-IN')}</div><div class="ds-label">${label}</div></div>`).join('');
  const badge = (id, n) => { const el = byId(id); el.textContent = n || ''; el.hidden = !n; };
  badge('cb-uploads', stats.pendingUploads);
  badge('cb-reports', stats.openReports);
  badge('cb-kyc', stats.pendingKyc);
  badge('cb-withdrawals', stats.pendingWithdrawals);
  badge('cb-support', stats.openTickets);
  await renderTab();
}

export function switchConsoleTab(btn) {
  qsa('.console-tabs .filter-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  tab = btn.dataset.tab;
  renderTab();
}

const actions = (buttons) => `<div class="console-actions">${buttons}</div>`;
const btn = (label, onclick, cls = 'btn-primary') => `<button class="btn ${cls} btn-sm" onclick="${onclick}">${label}</button>`;
const empty = text => `<p class="console-empty">${text}</p>`;

async function renderTab() {
  const panel = byId('console-panel');
  panel.innerHTML = '<div class="sk sk-box" style="height:120px"></div>';
  try {
    if (tab === 'uploads') {
      const { uploads } = await GET('/admin/uploads');
      panel.innerHTML = uploads.length ? uploads.map(u => `
        <div class="console-row">
          <div class="cart-item-icon">${esc(u.icon)}</div>
          <div style="flex:1;min-width:0">
            <div class="cart-item-name">${esc(u.brand)} · ${esc(u.disc)} ${pill(u.cat, 'badge-blue')}</div>
            <div class="cart-item-sub">by @${esc(u.username)} · trust ${u.trust} · expires ${esc(u.exp)} · ${u.cost} pts / ${u.pts} value · ${timeAgo(u.created_at)}</div>
            ${u.flags.length ? `<div class="console-flag">${ico('alert')} ${u.flags.map(esc).join(' · ')}</div>` : ''}
          </div>
          ${actions(btn('Approve', `moderate('uploads',${u.id},'approve',this)`) + btn('Reject', `moderate('uploads',${u.id},'reject',this)`, 'btn-outline'))}
        </div>`).join('') : empty('No uploads waiting for review 🎉');
    } else if (tab === 'reports') {
      const { reports } = await GET('/admin/reports');
      panel.innerHTML = reports.length ? reports.map(r => `
        <div class="console-row">
          <div style="flex:1;min-width:0">
            <div class="cart-item-name">${esc(r.ref)} · ${esc(r.type)} ${statusPill(r.status)}</div>
            <div class="cart-item-sub">Target: <strong>${esc(r.target)}</strong>${r.coupon_brand ? ` (${esc(r.coupon_brand)}, ${esc(r.coupon_status)})` : ' (no matching coupon)'} · by @${esc(r.reporter)} · ${timeAgo(r.created_at)}</div>
            <div class="console-quote">“${esc(r.description)}”</div>
          </div>
          ${r.status === 'open' ? actions(btn(r.coupon_id ? 'Uphold & remove' : 'Uphold', `resolveReport(${r.id},'uphold',this)`, 'btn-danger') + btn('Dismiss', `resolveReport(${r.id},'dismiss',this)`, 'btn-outline')) : ''}
        </div>`).join('') : empty('No reports yet.');
    } else if (tab === 'kyc') {
      const { submissions } = await GET('/admin/kyc');
      panel.innerHTML = submissions.length ? submissions.map(k => `
        <div class="console-row">
          <div style="flex:1;min-width:0">
            <div class="cart-item-name">${esc(k.full_name)} (@${esc(k.username)}) ${statusPill(k.status)}</div>
            <div class="cart-item-sub">${esc(k.doc_type)} ••${esc(k.doc_last4)} · ${esc(k.bank_name)} ••${esc(k.bank_acc_last4)} · ${esc(k.ifsc)} · DOB ${esc(k.dob)} · ${timeAgo(k.created_at)}</div>
            <div class="console-docs">${k.documents.length ? k.documents.map(d => `<a href="#" onclick="openKycDoc(${d.id});return false">${ico('paperclip')} ${esc(d.side)} (${Math.round(d.size_bytes / 1024)} KB)</a>`).join('') : '<span>No files (seeded demo submission)</span>'}</div>
          </div>
          ${k.status === 'pending' ? actions(btn('Approve', `moderate('kyc',${k.id},'approve',this)`) + btn('Reject', `moderate('kyc',${k.id},'reject',this)`, 'btn-outline')) : ''}
        </div>`).join('') : empty('No KYC submissions.');
    } else if (tab === 'withdrawals') {
      const { withdrawals } = await GET('/admin/withdrawals');
      panel.innerHTML = withdrawals.length ? withdrawals.map(w => `
        <div class="console-row">
          <div style="flex:1;min-width:0">
            <div class="cart-item-name">₹${w.amount_inr} · ${w.points} pts · @${esc(w.username)} ${statusPill(w.status)}</div>
            <div class="cart-item-sub">Request #${w.id} · ${timeAgo(w.created_at)} · demo payout (no money moves)</div>
          </div>
          ${w.status === 'requested' ? actions(btn('Mark paid', `moderate('withdrawals',${w.id},'pay',this)`) + btn('Reject & refund', `moderate('withdrawals',${w.id},'reject',this)`, 'btn-outline')) : ''}
        </div>`).join('') : empty('No withdrawal requests.');
    } else if (tab === 'support') {
      const { tickets } = await GET('/admin/support');
      panel.innerHTML = tickets.length ? tickets.map(t => `
        <div class="console-row">
          <div style="flex:1;min-width:0">
            <div class="cart-item-name">TKT-${String(t.id).padStart(5, '0')} · ${esc(t.subject)} ${statusPill(t.status === 'open' ? 'open' : 'approved')}</div>
            <div class="cart-item-sub">@${esc(t.username)} · ${esc(t.email)} · ${timeAgo(t.created_at)}</div>
            <div class="console-quote">“${esc(t.message)}”</div>
          </div>
          ${t.status === 'open' ? actions(btn('Resolve', `closeTicket(${t.id},this)`)) : ''}
        </div>`).join('') : empty('No support tickets.');
    } else if (tab === 'feedback') {
      const { feedback } = await GET('/admin/feedback');
      panel.innerHTML = feedback.length ? feedback.map(f => `
        <div class="console-row"><div style="flex:1;min-width:0">
          <div class="cart-item-name">${esc(f.type)} ${pill('@' + f.username, 'badge-blue')}</div>
          <div class="console-quote">“${esc(f.message)}”</div>
          <div class="cart-item-sub">${timeAgo(f.created_at)}</div>
        </div></div>`).join('') : empty('No feedback yet.');
    } else if (tab === 'news') {
      const { news } = await GET('/admin/news');
      panel.innerHTML = `
        <div class="console-form">
          <select class="form-select" id="news-kind"><option value="deal">Breaking deal</option><option value="update">Platform update</option></select>
          <input class="form-input" id="news-tag" placeholder="Tag, e.g. 🔥 Hot" maxlength="20">
          <select class="form-select" id="news-color"><option value="badge-green">Green</option><option value="badge-gold">Gold</option><option value="badge-blue">Blue</option><option value="badge-purple">Purple</option><option value="badge-danger">Red</option></select>
          <input class="form-input" id="news-title" placeholder="Headline shown on every dashboard" maxlength="140">
          <button class="btn btn-primary" onclick="publishNews(this)">Publish</button>
        </div>
        ${news.map(n => `
        <div class="console-row">
          <span class="badge ${esc(n.tag_color)}">${esc(n.tag)}</span>
          <div style="flex:1;min-width:0"><div class="cart-item-name">${esc(n.title)}</div><div class="cart-item-sub">${n.kind === 'deal' ? 'Breaking deal' : 'Platform update'} · ${esc(n.meta)}</div></div>
          ${actions(btn('Delete', `deleteNews(${n.id},this)`, 'btn-outline'))}
        </div>`).join('')}`;
    } else if (tab === 'emails') {
      const { emails } = await GET('/admin/emails');
      panel.innerHTML = `<p class="console-note">No email service is connected, so outgoing emails (welcome, password reset) are kept here and printed in the server terminal.</p>` +
        (emails.length ? emails.map(m => `
        <details class="console-mail"><summary><strong>${esc(m.subject)}</strong><span>to ${esc(m.to_email)} · ${timeAgo(m.created_at)}</span></summary>
          <pre>${esc(m.body)}</pre></details>`).join('') : empty('No emails sent yet.'));
    } else {
      const { users } = await GET('/admin/users');
      panel.innerHTML = `<div style="overflow-x:auto"><table class="console-table">
        <thead><tr><th>User</th><th>Role</th><th>KYC</th><th>Points</th><th>Trust</th><th>Flags</th></tr></thead>
        <tbody>${users.map(u => `<tr>
          <td><strong>@${esc(u.username)}</strong><div class="cart-item-sub">${esc(u.email)}</div></td>
          <td>${pill(u.role, u.role === 'admin' ? 'badge-purple' : 'badge-blue')}</td>
          <td>${statusPill(u.kyc_status)}</td>
          <td>${u.points.toLocaleString('en-IN')}</td>
          <td><div class="trust-meter"><span style="width:${u.trust}%"></span></div>${u.trust}</td>
          <td>${u.flags.length ? `<span class="console-flag">${u.flags.map(esc).join('<br>')}</span>` : 'None'}</td>
        </tr>`).join('')}</tbody></table></div>`;
    }
  } catch (err) {
    panel.innerHTML = empty(esc(err.message));
  }
}

export async function moderate(kind, id, decision, el) {
  await withBusy(el, async () => {
    try {
      await POST(`/admin/${kind}/${id}/${decision}`);
      showToast('Done. The user has been notified.', 'success');
      await initConsole();
    } catch (err) { showToast(err.message, 'error'); }
  });
}

export async function resolveReport(id, action, el) {
  await withBusy(el, async () => {
    try {
      await POST(`/admin/reports/${id}/resolve`, { action });
      showToast(action === 'uphold' ? 'Report upheld.' : 'Report dismissed.', 'success');
      await initConsole();
    } catch (err) { showToast(err.message, 'error'); }
  });
}

export async function closeTicket(id, el) {
  await withBusy(el, async () => {
    try {
      await POST(`/admin/support/${id}/close`, { reply: 'Our team has resolved your ticket. Thanks for your patience!' });
      showToast('Ticket resolved and the user notified.', 'success');
      await initConsole();
    } catch (err) { showToast(err.message, 'error'); }
  });
}

export async function publishNews(el) {
  await withBusy(el, async () => {
    try {
      await POST('/admin/news', {
        kind: byId('news-kind').value, tag: byId('news-tag').value.trim(),
        tagColor: byId('news-color').value, title: byId('news-title').value.trim(),
      });
      showToast('Published to every dashboard.', 'success');
      await renderTab();
    } catch (err) { showToast(err.message, 'error'); }
  });
}

export async function deleteNews(id, el) {
  await withBusy(el, async () => {
    try {
      await DELETE(`/admin/news/${id}`);
      showToast('News item deleted.', '');
      await renderTab();
    } catch (err) { showToast(err.message, 'error'); }
  });
}

/** Opens a KYC file in a new tab (fetched with the session, so it also works from GitHub Pages). */
export async function openKycDoc(id) {
  const tab = window.open('', '_blank');
  try {
    const res = await fetch(apiUrl(`/api/admin/kyc/documents/${id}`), {
      credentials: isRemoteApi ? 'include' : 'same-origin', headers: authHeaders(),
    });
    if (!res.ok) throw new Error(`Could not open the file (${res.status}).`);
    const url = URL.createObjectURL(await res.blob());
    if (tab) tab.location = url; else window.location = url;
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (err) {
    tab?.close();
    showToast(err.message, 'error');
  }
}
