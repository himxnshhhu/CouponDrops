/**
 * Motion & micro-interactions (vanilla JS, no library).
 *
 *  - Scroll reveal: cards and sections fade/slide in as they enter the screen,
 *    staggered per group. Works for content rendered later (MutationObserver).
 *  - Count-up numbers for stats and balances.
 *  - 3D tilt with a soft glow on coupon cards; parallax on the hero coupons.
 *  - Cursor spotlight on the dark sections, ripple on buttons.
 *  - Scroll progress bar, nav shadow on scroll, hero headline word animation.
 *  - celebrate(): a confetti burst for purchases, swaps and sign-ups.
 *
 * Everything is skipped when the visitor prefers reduced motion.
 */
const reduce = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const finePointer = () => window.matchMedia('(hover: hover) and (pointer: fine)').matches;

const REVEAL = [
  '.hero-stat', '.step-card', '.cat-pill', '.trust-item', '.cta-box', '.section-label', '.section-title', '.section-sub',
  '.val-card', '.team-card', '.stat-card', '.coupon-card:not(.skeleton-card)', '.reco-card', '.ds-card', '.dash-panel',
  '.wallet-stat', '.wallet-coupon', '.cart-item', '.trend-item', '.tx-item', '.news-item', '.feed-item',
  '.legal-toc', '.legal-page h2', '.report-type', '.tfa-method', '.settings-row', '.console-row', '.upload-box',
].join(',');
const TILT = '.coupon-card:not(.skeleton-card), .wallet-coupon, .reco-card, .step-card, .val-card';
const SPOTLIGHT = '.cats-bg, .cta-box, .shop-hero, .about-hero, .swap-hero, .wallet-balance-card, .purchase-coupon-card';
const COUNT = '.hero-stat strong, .stat-card strong, .fl-val';

let io = null;

/* ---------- Scroll reveal ---------- */
function prepareReveal(root = document) {
  if (!io) return;
  const els = root.querySelectorAll ? root.querySelectorAll(REVEAL) : [];
  const groups = new Map();
  els.forEach(el => {
    if (el.classList.contains('reveal') || el.closest('.modal-overlay, .chat-panel, .palette-overlay, .more-dropdown, .notif-panel')) return;
    const parent = el.parentElement;
    const i = groups.get(parent) ?? 0;
    groups.set(parent, i + 1);
    el.style.setProperty('--i', Math.min(i, 8));
    el.classList.add('reveal');
    io.observe(el);
  });
}

function onIntersect(entries) {
  entries.forEach(entry => {
    if (!entry.isIntersecting) return;
    const el = entry.target;
    el.classList.add('in');
    io.unobserve(el);
    el.querySelectorAll?.(COUNT).forEach(countUpText);
    if (el.matches(COUNT)) countUpText(el);
    // Drop the stagger delay afterwards so hover transitions feel instant.
    setTimeout(() => el.style.removeProperty('--i'), 900);
  });
}

/* ---------- Count-up numbers ---------- */
/** Animate the number inside an element's text, keeping prefix/suffix ("₹4.2Cr", "38,000+", "2,460 pts"). */
export function countUpText(el) {
  if (!el || el.dataset.counted || reduce()) return;
  const text = el.textContent;
  const m = text.match(/([\d,]*\.?\d+)/);
  if (!m) return;
  el.dataset.counted = '1';
  const target = parseFloat(m[1].replace(/,/g, ''));
  const decimals = (m[1].split('.')[1] || '').length;
  const useCommas = m[1].includes(',') || target >= 1000;
  const [before, after] = [text.slice(0, m.index), text.slice(m.index + m[1].length)];
  const fmt = v => {
    const n = decimals ? v.toFixed(decimals) : Math.round(v).toString();
    return useCommas ? Number(n).toLocaleString('en-IN', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }) : n;
  };
  const start = performance.now();
  const dur = 1100;
  const tick = now => {
    const t = Math.min(1, (now - start) / dur);
    const eased = 1 - Math.pow(1 - t, 4);
    el.textContent = before + fmt(target * eased) + after;
    if (t < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/** Animate an element from its current number to `value`, formatted by `format`. */
export function animateNumber(el, value, format = v => Math.round(v).toLocaleString('en-IN')) {
  if (!el) return;
  const from = parseFloat(String(el.dataset.value ?? el.textContent).replace(/[^\d.-]/g, '')) || 0;
  el.dataset.value = value;
  if (reduce() || from === value) { el.textContent = format(value); return; }
  const start = performance.now();
  const dur = 900;
  const tick = now => {
    const t = Math.min(1, (now - start) / dur);
    el.textContent = format(from + (value - from) * (1 - Math.pow(1 - t, 3)));
    if (t < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/* ---------- Tilt + glow ---------- */
function initTilt() {
  let active = null;
  document.addEventListener('pointermove', e => {
    const card = e.target.closest?.(TILT);
    if (active && active !== card) resetTilt(active);
    if (!card) { active = null; return; }
    active = card;
    card.classList.add('tilt', 'is-tilting');
    const r = card.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width;
    const py = (e.clientY - r.top) / r.height;
    const strength = card.matches('.step-card, .val-card') ? 4 : 7;
    card.style.setProperty('--rx', `${(px - 0.5) * strength}deg`);
    card.style.setProperty('--ry', `${(0.5 - py) * strength}deg`);
    card.style.setProperty('--gx', `${px * 100}%`);
    card.style.setProperty('--gy', `${py * 100}%`);
  }, { passive: true });
  document.addEventListener('pointerleave', () => active && resetTilt(active));
}
function resetTilt(card) {
  card.classList.remove('is-tilting');
  card.style.setProperty('--rx', '0deg');
  card.style.setProperty('--ry', '0deg');
}

/* ---------- Hero parallax ---------- */
function initHeroParallax() {
  const stack = document.querySelector('.coupon-stack');
  if (!stack) return;
  const wrap = stack.closest('.hero');
  wrap.addEventListener('pointermove', e => {
    const r = wrap.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width - 0.5;
    const py = (e.clientY - r.top) / r.height - 0.5;
    stack.style.setProperty('--rx', `${px * 14}deg`);
    stack.style.setProperty('--ry', `${-py * 10}deg`);
    const main = stack.querySelector('.c-main');
    const mr = main.getBoundingClientRect();
    main.style.setProperty('--gx', `${((e.clientX - mr.left) / mr.width) * 100}%`);
    main.style.setProperty('--gy', `${((e.clientY - mr.top) / mr.height) * 100}%`);
    stack.querySelectorAll('.float-el').forEach((f, i) => {
      f.style.translate = `${px * (i ? -24 : 24)}px ${py * (i ? -18 : 18)}px`;
    });
  });
  wrap.addEventListener('pointerleave', () => {
    stack.style.setProperty('--rx', '0deg');
    stack.style.setProperty('--ry', '0deg');
    stack.querySelectorAll('.float-el').forEach(f => { f.style.translate = '0 0'; });
  });
}

/* ---------- Hero headline: words rise in one by one ---------- */
function splitHeroHeadline() {
  const h1 = document.querySelector('.hero h1');
  if (!h1 || h1.dataset.split) return;
  h1.dataset.split = '1';
  let w = 0;
  const wrapWords = node => {
    [...node.childNodes].forEach(child => {
      if (child.nodeType === Node.TEXT_NODE) {
        const frag = document.createDocumentFragment();
        child.textContent.split(/(\s+)/).forEach(part => {
          if (!part) return;
          if (/^\s+$/.test(part)) { frag.append(part); return; }
          const span = document.createElement('span');
          span.className = 'word';
          span.style.setProperty('--w', w++);
          span.textContent = part;
          frag.append(span);
        });
        child.replaceWith(frag);
      } else if (child.nodeType === Node.ELEMENT_NODE && child.tagName !== 'BR') {
        if (child.classList.contains('hl')) {
          child.classList.add('word');
          child.style.setProperty('--w', w++);
        } else wrapWords(child);
      }
    });
  };
  wrapWords(h1);
}

/* ---------- Spotlight ---------- */
function initSpotlight() {
  document.addEventListener('pointermove', e => {
    const el = e.target.closest?.(SPOTLIGHT);
    if (!el) return;
    el.classList.add('spotlight');
    const r = el.getBoundingClientRect();
    el.style.setProperty('--mx', `${e.clientX - r.left}px`);
    el.style.setProperty('--my', `${e.clientY - r.top}px`);
  }, { passive: true });
}

/* ---------- Ripple ---------- */
function initRipple() {
  document.addEventListener('pointerdown', e => {
    const btn = e.target.closest?.('.btn, .filter-btn, .pay-opt, .chat-send');
    if (!btn || btn.disabled) return;
    const r = btn.getBoundingClientRect();
    const size = Math.max(r.width, r.height) * 2;
    const dot = document.createElement('span');
    dot.className = 'ripple';
    dot.style.cssText = `width:${size}px;height:${size}px;left:${e.clientX - r.left - size / 2}px;top:${e.clientY - r.top - size / 2}px`;
    btn.appendChild(dot);
    setTimeout(() => dot.remove(), 650);
  });
}

/* ---------- Scroll progress + nav shadow ---------- */
function initScroll() {
  const bar = document.createElement('div');
  bar.className = 'scroll-progress';
  document.body.appendChild(bar);
  let ticking = false;
  const update = () => {
    const max = document.documentElement.scrollHeight - innerHeight;
    bar.style.setProperty('--p', max > 0 ? (scrollY / max).toFixed(4) : 0);
    document.body.classList.toggle('scrolled', scrollY > 8);
    ticking = false;
  };
  addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
  update();
}

/* ---------- Counter badge bump ---------- */
function initBadgeBump() {
  const mo = new MutationObserver(muts => muts.forEach(m => {
    const el = m.target.nodeType === 1 ? m.target : m.target.parentElement;
    if (!el?.classList.contains('cart-count')) return;
    el.classList.remove('bump');
    void el.offsetWidth;
    el.classList.add('bump');
  }));
  document.querySelectorAll('.cart-count').forEach(el => mo.observe(el, { childList: true, characterData: true, subtree: true }));
}

/* ---------- Confetti ---------- */
const COLORS = ['#1a7a4a', '#2ea06a', '#f5a623', '#7fd8a8', '#ffd27a', '#3b82f6'];
/** Burst of confetti from a point (defaults to the screen centre). */
export function celebrate(x = innerWidth / 2, y = innerHeight / 3) {
  if (reduce()) return;
  for (let i = 0; i < 70; i++) {
    const c = document.createElement('div');
    c.className = 'confetti';
    c.style.background = COLORS[i % COLORS.length];
    document.body.appendChild(c);
    const angle = Math.random() * Math.PI * 2;
    const speed = 6 + Math.random() * 9;
    let vx = Math.cos(angle) * speed;
    let vy = Math.sin(angle) * speed - 7;
    let px = x; let py = y; let rot = Math.random() * 360; let life = 0;
    const spin = (Math.random() - 0.5) * 22;
    const step = () => {
      life++;
      vy += 0.35; vx *= 0.985;
      px += vx; py += vy; rot += spin;
      c.style.transform = `translate(${px}px, ${py}px) rotate(${rot}deg)`;
      c.style.opacity = String(Math.max(0, 1 - life / 90));
      if (life < 90) requestAnimationFrame(step); else c.remove();
    };
    requestAnimationFrame(step);
  }
}

/* ---------- Boot ---------- */
export function initMotion() {
  initScroll();
  initRipple();
  initBadgeBump();
  if (reduce()) return;
  splitHeroHeadline();
  io = new IntersectionObserver(onIntersect, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
  prepareReveal();
  new MutationObserver(muts => muts.forEach(m => m.addedNodes.forEach(n => {
    if (n.nodeType !== 1) return;
    if (n.matches?.(REVEAL)) prepareReveal(n.parentElement || document);
    else prepareReveal(n);
  }))).observe(document.body, { childList: true, subtree: true });
  if (finePointer()) {
    initTilt();
    initSpotlight();
    initHeroParallax();
  }
}

/** Re-run reveal for a page that just became visible (elements already in view). */
export function revealPage(page) {
  const el = document.getElementById('page-' + page);
  if (!el || !io) return;
  el.querySelectorAll('.reveal:not(.in)').forEach(r => { io.unobserve(r); io.observe(r); });
}
