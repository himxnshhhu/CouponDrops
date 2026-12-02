/**
 * Scratch-card reveal: a canvas layer over the code box that the user scratches
 * off with the mouse or a finger. Once ~45% is cleared (or after "Reveal"),
 * the layer fades out and onReveal() runs. Respects reduced-motion settings.
 */
export function mountScratchCard(box, onReveal) {
  box.querySelector('.scratch-layer')?.remove();
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const rect = box.getBoundingClientRect();
  if (reduce || !rect.width) { onReveal(); return; }

  const wrap = document.createElement('div');
  wrap.className = 'scratch-layer';
  const canvas = document.createElement('canvas');
  const ratio = window.devicePixelRatio || 1;
  canvas.width = rect.width * ratio;
  canvas.height = rect.height * ratio;
  const ctx = canvas.getContext('2d');
  ctx.scale(ratio, ratio);

  // Gold foil with sparkles and a prompt.
  const grad = ctx.createLinearGradient(0, 0, rect.width, rect.height);
  grad.addColorStop(0, '#f5a623');
  grad.addColorStop(0.5, '#ffd27a');
  grad.addColorStop(1, '#d4881a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, rect.width, rect.height);
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  for (let i = 0; i < 40; i++) ctx.fillRect(Math.random() * rect.width, Math.random() * rect.height, 2, 2);
  ctx.fillStyle = '#5a3d00';
  ctx.font = "600 14px 'Poppins', sans-serif";
  ctx.textAlign = 'center';
  ctx.fillText('✨ Scratch here to reveal ✨', rect.width / 2, rect.height / 2 + 5);

  const skip = document.createElement('button');
  skip.className = 'scratch-skip';
  skip.type = 'button';
  skip.textContent = 'Reveal';

  wrap.append(canvas, skip);
  box.style.position = 'relative';
  box.appendChild(wrap);

  let done = false;
  const reveal = () => {
    if (done) return;
    done = true;
    wrap.classList.add('is-gone');
    setTimeout(() => wrap.remove(), 450);
    onReveal();
  };

  let drawing = false;
  let strokes = 0;
  const scratch = e => {
    if (!drawing) return;
    const r = canvas.getBoundingClientRect();
    const p = e.touches ? e.touches[0] : e;
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    ctx.arc(p.clientX - r.left, p.clientY - r.top, 18, 0, Math.PI * 2);
    ctx.fill();
    if (++strokes % 8 === 0 && clearedRatio() > 0.45) reveal();
    e.preventDefault();
  };
  const clearedRatio = () => {
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let clear = 0;
    for (let i = 3; i < data.length; i += 64) if (data[i] === 0) clear++;
    return clear / (data.length / 64);
  };

  canvas.addEventListener('pointerdown', e => { drawing = true; scratch(e); });
  canvas.addEventListener('pointermove', scratch);
  window.addEventListener('pointerup', () => { drawing = false; }, { once: false });
  canvas.addEventListener('touchmove', scratch, { passive: false });
  skip.addEventListener('click', reveal);
}
