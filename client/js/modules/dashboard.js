/**
 * User dashboard — every figure comes from /api/dashboard (the user's real
 * ledger and wallet). Charts use Chart.js (served from /vendor).
 */
import { GET } from '../api.js';
import { byId, esc, formatInr, qsa } from '../utils/helpers.js';
import { newsItem } from '../components/templates.js';
import { animateNumber } from './motion.js';
import { ico, catIcon } from '../utils/icons.js';

let data = null;
const charts = {};

const STATUS_COLOR = { Used: 'var(--muted)', Active: 'var(--green)', Expired: 'var(--danger)', Swapped: 'var(--purple)' };
const CAT_COLORS = ['#1a7a4a', '#3b82f6', '#7c3aed', '#f5a623', '#e53e3e', '#2ea06a', '#0ea5e9', '#d946ef', '#5a7065'];

/* ===== TABS ===== */
export function switchDashTab(link, tab) {
  const panel = byId('dash-tab-' + tab);
  if (!panel) return;
  qsa('.dash-nav a').forEach(a => a.classList.remove('active'));
  if (link) link.classList.add('active');
  qsa('.dash-tab').forEach(t => { t.style.display = 'none'; });
  panel.style.display = 'block';
  // Charts inside a hidden tab have no size; resize them when shown.
  Object.values(charts).forEach(c => c.resize());
}

export async function initDashboard() {
  data = await GET('/dashboard');
  renderStats();
  renderSavingsChart();
  renderRecentTx();
  renderCatBreakdown();
  renderTrendingMini();
  renderFullHistory();
  renderPtsChart();
  renderCatPie();
  renderWeeklyChart();
  renderFullTrending();
  renderNews();
}

function renderStats() {
  const s = data.stats;
  byId('dash-greeting').textContent = data.greeting;
  byId('dash-period').textContent = `Here's your savings summary for ${data.period}.`;
  animateNumber(byId('ds-saved'), s.totalSaved, v => formatInr(Math.round(v)));
  const ch = byId('ds-saved-change');
  const thisMonth = data.monthlySavings.at(-1).v;
  // Early in a month a % change is misleading, so show the amount until the 15th.
  ch.textContent = new Date().getDate() < 15
    ? `↑ ${formatInr(thisMonth)} saved this month`
    : `${s.savedChange >= 0 ? '↑' : '↓'} ${Math.abs(s.savedChange)}% vs last month`;
  ch.className = `ds-change ${new Date().getDate() < 15 || s.savedChange >= 0 ? 'up' : 'down'}`;
  animateNumber(byId('dash-coupon-count'), s.couponsUsed);
  byId('ds-used-change').textContent = `↑ ${s.usedThisMonth} this month`;
  animateNumber(byId('ds-points'), s.points);
  byId('ds-points-change').textContent = `↑ ${s.earnedRecent.toLocaleString('en-IN')} earned (30 days)`;
  animateNumber(byId('ds-swaps'), s.swaps);
  byId('ds-swaps-change').textContent = `↑ ${s.swapsRecent} in 30 days`;
}

/* ===== CHARTS ===== */
const css = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

function barChart(id, rows, { highlight, color, light, format }) {
  const canvas = byId(id);
  if (!canvas || !window.Chart) return;
  charts[id]?.destroy();
  const muted = css('--muted');
  charts[id] = new window.Chart(canvas, {
    type: 'bar',
    data: {
      labels: rows.map(r => r.m),
      datasets: [{
        data: rows.map(r => r.v),
        backgroundColor: rows.map(r => (r.m === highlight ? color : light)),
        hoverBackgroundColor: color,
        borderRadius: 6,
        borderSkipped: 'bottom',
        maxBarThickness: 42,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 700, easing: 'easeOutQuart' },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: css('--tooltip-bg') || '#111a14', padding: 8, cornerRadius: 6, displayColors: false,
          callbacks: { label: ctx => format(ctx.parsed.y) },
        },
      },
      scales: {
        x: { grid: { display: false }, border: { display: false }, ticks: { color: muted, font: { family: 'Poppins', size: 10, weight: 500 } } },
        y: { display: false, beginAtZero: true },
      },
    },
  });
}

export function renderSavingsChart() {
  const last = data.monthlySavings.at(-1).m;
  barChart('savings-chart', data.monthlySavings, { highlight: last, color: css('--green'), light: css('--green-light'), format: v => `₹${v}` });
}

export function renderPtsChart() {
  const last = data.pointsByMonth.at(-1).m;
  barChart('pts-chart', data.pointsByMonth, { highlight: last, color: css('--gold'), light: css('--gold-light'), format: v => `${v} pts` });
}

export function renderWeeklyChart() {
  const max = Math.max(...data.weekly.map(d => d.v));
  const top = data.weekly.find(d => d.v === max)?.m;
  barChart('weekly-chart', data.weekly, { highlight: top, color: css('--green'), light: css('--green-light'), format: v => `${v} coupons` });
}

export function renderCatPie() {
  const list = byId('cat-pie');
  const canvas = byId('cat-pie-chart');
  const rows = data.categoryBreakdown;
  if (list) {
    list.innerHTML = rows.length ? rows.map((d, i) => `
    <div style="display:flex;align-items:center;gap:10px">
      <div style="width:10px;height:10px;border-radius:3px;background:${CAT_COLORS[i % CAT_COLORS.length]};flex-shrink:0"></div>
      <div style="flex:1;font-size:13px;color:var(--dark)">${esc(d.name)}</div>
      <div style="font-family:var(--font-display);font-weight:700;font-size:14px;color:var(--dark)">${d.n}</div>
      <div style="font-size:12px;color:var(--muted)">${d.pct}%</div>
    </div>`).join('') : '<p style="font-size:13px;color:var(--muted)">No coupons yet.</p>';
  }
  if (!canvas || !window.Chart) return;
  charts.pie?.destroy();
  charts.pie = new window.Chart(canvas, {
    type: 'doughnut',
    data: { labels: rows.map(r => r.name), datasets: [{ data: rows.map(r => r.n), backgroundColor: CAT_COLORS, borderWidth: 0, hoverOffset: 6 }] },
    options: { responsive: true, maintainAspectRatio: false, cutout: '68%', plugins: { legend: { display: false } }, animation: { animateRotate: true, duration: 800 } },
  });
}

/* ===== LISTS ===== */
export function renderRecentTx() {
  const el = byId('recent-tx');
  if (!el) return;
  el.innerHTML = data.recentTx.map(t => `
    <div class="tx-item">
      <div class="tx-icon ${t.type}">${esc(t.icon)}</div>
      <div class="tx-info"><div class="tx-name">${esc(t.name)}</div><div class="tx-date">${esc(t.date)}</div></div>
      <div class="tx-amount ${t.type}">${esc(t.amount)}</div>
    </div>`).join('');
}

export function renderCatBreakdown() {
  const el = byId('cat-breakdown');
  if (!el) return;
  el.innerHTML = data.categoryBreakdown.slice(0, 5).map((c, i) => `
    <div>
      <div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:5px"><span style="font-weight:500;color:var(--dark)">${esc(c.name)}</span><span style="color:var(--muted)">${c.pct}%</span></div>
      <div style="height:8px;background:var(--bg);border-radius:100px;overflow:hidden"><div class="grow-bar" style="height:100%;width:${c.pct}%;background:${CAT_COLORS[i % CAT_COLORS.length]};border-radius:100px"></div></div>
    </div>`).join('');
}

const trendRow = (c, i, full) => `
    <div class="trend-item" onclick="openPurchase(${c.id})" style="cursor:pointer">
      <div class="trend-rank">#${i + 1}</div>
      <div class="trend-info"><div class="trend-name">${esc(c.brand)}</div><div class="trend-sub">${esc(c.disc)} · ${esc(c.cat)}${full ? ` · Expires ${esc(c.exp)}` : ''}</div></div>
      ${full ? `<div style="text-align:right">
        <span class="trend-badge badge-green">${ico('flame')} ${c.redeemed7d} redeemed this week</span>
        <div style="font-size:11px;color:var(--muted);margin-top:4px">${c.cost} pts${c.successRate !== null ? ` · ${ico('check')} ${c.successRate}%` : ''}</div>
      </div>` : `<span class="trend-badge badge-green">${ico('flame')} Hot</span>`}
    </div>`;

export function renderTrendingMini() {
  const el = byId('dash-trending-mini');
  if (el) el.innerHTML = data.trending.slice(0, 3).map((c, i) => trendRow(c, i, false)).join('');
}

export function renderFullTrending() {
  const el = byId('full-trending');
  if (el) el.innerHTML = data.trending.map((c, i) => trendRow(c, i, true)).join('');
}

export function renderFullHistory() {
  const el = byId('full-history');
  if (!el || !data) return;
  const filter = byId('history-filter')?.value || 'All time';
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const threeMonths = new Date(now.getFullYear(), now.getMonth() - 2, 1);
  const rows = data.history.filter(h => {
    const d = new Date(h.acquiredAt);
    if (filter === 'This month') return d >= monthStart;
    if (filter === 'Last month') return d >= lastMonthStart && d < monthStart;
    if (filter === 'Last 3 months') return d >= threeMonths;
    return true;
  });
  if (!rows.length) {
    el.innerHTML = '<p style="font-size:14px;color:var(--muted);padding:20px 0;text-align:center">No transactions in this period.</p>';
    return;
  }
  el.innerHTML = `<div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse">
    <thead><tr style="border-bottom:2px solid var(--border)">${['Coupon', 'Source', 'Date', 'Cost', 'Status'].map(h => `<th style="text-align:left;padding:10px 14px;font-size:12px;font-weight:700;color:var(--muted);text-transform:uppercase;letter-spacing:0.5px">${h}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(h => `<tr style="border-bottom:1px solid var(--bg)">
      <td style="padding:14px"><div style="display:flex;align-items:center;gap:10px"><span style="font-size:20px">${esc(h.icon)}</span><span style="font-weight:600;font-size:14px;color:var(--dark)">${esc(h.name)}</span></div></td>
      <td style="padding:14px;font-size:13px;color:var(--muted);text-transform:capitalize">${esc(h.source)}</td>
      <td style="padding:14px;font-size:13px;color:var(--muted);white-space:nowrap">${esc(h.date)}</td>
      <td style="padding:14px;font-size:14px;font-weight:700;color:var(--danger);white-space:nowrap">${esc(h.pts)}</td>
      <td style="padding:14px"><span style="font-size:12px;font-weight:700;color:${STATUS_COLOR[h.status] || 'var(--muted)'}">${esc(h.status)}</span></td>
    </tr>`).join('')}</tbody>
  </table></div>`;
}

export function renderNews() {
  const deals = byId('news-deals');
  const expiring = byId('news-expiring');
  const updates = byId('news-updates');
  if (deals) deals.innerHTML = data.news.deals.map(n => newsItem({ ...n, onclick: "showToast('Opening article...','')" })).join('');
  if (expiring) {
    expiring.innerHTML = data.expiring.map(c => `
    <div class="news-item">
      <span class="news-tag badge badge-danger">${ico('alert')} Expiring</span>
      <div class="news-title" onclick="openPurchase(${c.id})">${esc(c.brand)} · ${esc(c.disc)}</div>
      <div class="news-meta">Expires: ${esc(c.exp)} · ${c.cost} pts</div>
    </div>`).join('');
  }
  if (updates) updates.innerHTML = data.news.updates.map(n => newsItem({ ...n, onclick: "showToast('Opening update...','')" })).join('');
}

/** Re-draw charts with the current theme colours (after toggling dark mode). */
export function refreshChartColors() {
  if (!data) return;
  renderSavingsChart();
  renderPtsChart();
  renderWeeklyChart();
}
