/**
 * Reusable HTML template builders. Markup and inline styles match the original
 * build so the rendered output looks the same; new bits (success rate, owner
 * badge, skeletons) reuse the existing badge and card styles.
 * Text from the server is escaped with esc() before it is inserted.
 */
import { esc } from '../utils/helpers.js';
import { ico, catIcon } from '../utils/icons.js';

/** Shop coupon card (code hidden until purchase). */
export const couponCard = c => `
    <div class="coupon-card" onclick="openPurchase(${c.id})" tabindex="0" onkeydown="if(event.key==='Enter')openPurchase(${c.id})">
      <div class="cc-header">
        <div class="cc-brand"><div class="cc-icon">${catIcon(c.cat)}</div><div><div class="cc-name">${esc(c.brand)}</div><div class="cc-cat">${esc(c.cat)}${c.uploader ? ` · by ${esc(c.uploader)}` : ''}</div></div></div>
        <span class="badge badge-green">${esc(c.disc)}</span>
      </div>
      <div class="cc-code-box">
        <div class="cc-code" style="filter:blur(5px);user-select:none">••••••••••</div>
        <div class="cc-desc">Click to view &amp; purchase</div>
      </div>
      <div class="cc-footer">
        <span>Expires: ${esc(c.exp)}</span>
        ${c.successRate !== null && c.successRate !== undefined ? `<span class="cc-rate" title="${c.votes} community votes">${ico('check')} ${c.successRate}% worked</span>` : ''}
        <span class="cc-pts">${c.cost} pts</span>
      </div>
    </div>
  `;

/** Grey shimmering placeholder cards shown while the shop loads. */
export const skeletonCards = (n = 6) => Array.from({ length: n }, () => `
    <div class="coupon-card skeleton-card" aria-hidden="true">
      <div class="cc-header"><div class="cc-brand"><div class="sk sk-icon"></div><div><div class="sk sk-line" style="width:90px"></div><div class="sk sk-line" style="width:60px"></div></div></div><div class="sk sk-pill"></div></div>
      <div class="sk sk-box"></div>
      <div class="cc-footer"><div class="sk sk-line" style="width:110px"></div><div class="sk sk-pill"></div></div>
    </div>`).join('');

/** Compact recommendation card. */
export const recoCard = c => `
    <div class="reco-card" onclick="openPurchase(${c.id})">
      <div class="cc-icon">${catIcon(c.cat)}</div>
      <div class="reco-text"><div class="reco-brand">${esc(c.brand)}</div><div class="reco-disc">${esc(c.disc)}</div><div class="reco-why">${esc(c.reason)}</div></div>
      <span class="cc-pts">${c.cost} pts</span>
    </div>`;

/** News / alert list item. */
export const newsItem = ({ tag, tagColor, title, meta, onclick }) =>
  `<div class="news-item"><span class="news-tag badge ${esc(tagColor)}">${esc(tag)}</span><div class="news-title" onclick="${onclick}">${esc(title)}</div><div class="news-meta">${esc(meta)}</div></div>`;

/** Simple centred empty state (same look as the original wallet empty state). */
export const emptyState = (icon, title, text, action = '') =>
  `<div style="text-align:center;padding:60px 20px;color:var(--muted)"><div style="font-size:48px;margin-bottom:12px">${icon}</div><h3 style="font-family:var(--font-display);font-size:18px;font-weight:700;color:var(--dark);margin-bottom:8px">${title}</h3><p style="margin-bottom:20px;font-size:14px">${text}</p>${action}</div>`;
