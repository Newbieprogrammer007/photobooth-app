import { renderFrame, renderToCanvas, cropArea } from './render.js';
import { applyMatrix, canvasFilterSupported } from './filters.js';
import { fileToWorkCanvas } from './custom-frames.js';

// Latar mengelilingi hasil cetak. Dimensi dan dekorasi bingkai aslinya tetap.
const story = { w: 1350, h: 2400 };
export const resultSize = (frame, bg) => bg && !frame.fixedBackground ? story : frame;
const narrow = frame => frame.w / frame.h < .55;

// Satu geometri untuk pratinjau, unduhan, serta pemilihan foto dan stiker.
export function placements(frame, bg) {
  const pair = bg.layout === 'pair', side = pair && narrow(frame);
  const angle = bg.layout === 'straight' ? 0 : side ? .16 : .095;
  const dx = pair ? (side ? .19 : .055) : 0, dy = pair ? (side ? .085 : .205) : 0;
  const c = Math.cos(angle), s = Math.sin(angle);
  const scale = bg.size / 110 * Math.min(
    story.w * (.97 - 2 * dx) / (frame.w * c + frame.h * s),
    story.h * (.97 - 2 * dy) / (frame.h * c + frame.w * s)
  );
  return (pair ? [1, -1] : [-1]).map(sign => ({
    x: story.w * (.5 + sign * dx), y: story.h * (.5 - sign * dy), angle: sign * angle, scale,
  }));
}

export function framePoint(frame, bg, u, v, copy) {
  if (!bg) return { x: u * frame.w, y: v * frame.h };
  const parts = placements(frame, bg);
  for (let i = copy ?? parts.length - 1; i >= 0; i--) {
    const p = parts[i], c = Math.cos(p.angle), s = Math.sin(p.angle);
    const dx = (u * story.w - p.x) / p.scale, dy = (v * story.h - p.y) / p.scale;
    const x = frame.w / 2 + dx * c + dy * s, y = frame.h / 2 + dy * c - dx * s;
    if (copy != null || (x >= 0 && x <= frame.w && y >= 0 && y <= frame.h)) return { x, y, copy: i };
  }
  return { x: -Infinity, y: -Infinity };
}

// Gunakan hanya bagian foto yang dipilih, termasuk posisi dan zoom dari galeri.
function cover(ctx, src, slot, x, y, w, h) {
  const area = slot ? cropArea(src, slot.w, slot.h, src._crop || { x: .5, y: .5, zoom: 1 })
    : { x: 0, y: 0, width: 1, height: 1 };
  const sw = area.width * src.width, sh = area.height * src.height;
  const k = Math.min(sw / w, sh / h);
  ctx.drawImage(src, area.x * src.width + (sw - w * k) / 2, area.y * src.height + (sh - h * k) / 2,
    w * k, h * k, x, y, w, h);
}

function paintBackground(ctx, frame, bg, sources) {
  const { width: w, height: h } = ctx.canvas;
  ctx.fillStyle = bg.kind === 'solid' ? bg.color : '#f1eee9';
  ctx.fillRect(0, 0, w, h);
  if (bg.kind === 'solid') return;
  if (bg.kind === 'image') return cover(ctx, bg.image, null, 0, 0, w, h);
  const mono = bg.kind === 'mono';
  ctx.save();
  if (mono && canvasFilterSupported()) ctx.filter = 'grayscale(1)';
  const cols = sources.length > 4 ? 2 : 1, rows = Math.ceil(sources.length / cols);
  const gap = Math.max(1, Math.round(w * .006));
  sources.forEach((src, i) => {
    if (!src) return;
    const row = Math.floor(i / cols), col = i % cols;
    const count = Math.min(cols, sources.length - row * cols);
    const x = Math.round(col * (w + gap) / count), y = Math.round(row * (h + gap) / rows);
    const right = Math.round((col + 1) * (w + gap) / count) - gap;
    const bottom = Math.round((row + 1) * (h + gap) / rows) - gap;
    cover(ctx, src, frame.slots[i], x, y, right - x, bottom - y);
  });
  ctx.restore();
  if (mono && !canvasFilterSupported()) ctx.putImageData(applyMatrix(ctx.getImageData(0, 0, w, h), [['grayscale', 1]]), 0, 0);
  ctx.fillStyle = mono ? 'rgba(255,255,255,.19)' : 'rgba(255,248,238,.32)';
  ctx.fillRect(0, 0, w, h);
}

export function drawResult(ctx, frame, scale, opts) {
  const bg = opts.background;
  if (!bg || frame.fixedBackground) return renderFrame(ctx, frame, scale, opts);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  paintBackground(ctx, frame, bg, opts.sources);
  const parts = placements(frame, bg);
  const strip = renderToCanvas(frame, Math.max(frame.w, frame.h) * parts[0].scale * scale, opts);
  for (const p of parts) {
    ctx.save();
    ctx.scale(scale, scale);
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);
    ctx.scale(p.scale, p.scale);
    ctx.shadowColor = 'rgba(18,12,10,.38)';
    ctx.shadowBlur = 24 * scale; ctx.shadowOffsetY = 15 * scale;
    ctx.drawImage(strip, -frame.w / 2, -frame.h / 2, frame.w, frame.h);
    ctx.restore();
  }
}

export function resultCanvas(frame, longSide, opts) {
  if (!opts.background || frame.fixedBackground) return renderToCanvas(frame, longSide, opts);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(longSide * story.w / story.h); canvas.height = longSide;
  drawResult(canvas.getContext('2d'), frame, longSide / story.h, opts);
  return canvas;
}

export function editBackground(frame, opts, apply) {
  if (frame.fixedBackground) return;
  const $ = id => document.getElementById(id);
  const dialog = $('bgDialog'), preview = $('bgPreview'), file = $('bgFile');
  const choices = dialog.querySelectorAll('[data-bg]'), layouts = dialog.querySelectorAll('[data-arrange]');
  const draft = { kind: 'mono', layout: narrow(frame) ? 'pair' : 'tilt', size: 100, color: '#b3c9ab', ...opts.background };
  const events = new AbortController();
  const on = (el, type, fn) => el.addEventListener(type, fn, { signal: events.signal });
  const message = text => { $('bgMessage').hidden = !text; $('bgMessage').textContent = text; };
  const selection = kind => kind === 'none' ? null : { ...draft, kind };
  function thumbnail(button) {
    button.querySelector('canvas')?.remove();
    if (button.dataset.bg === 'image' && !draft.image) return;
    const thumb = resultCanvas(frame, 160, { ...opts, background: selection(button.dataset.bg) });
    thumb.setAttribute('aria-hidden', 'true');
    button.prepend(thumb);
  }
  function update() {
    choices.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.bg === draft.kind)));
    layouts.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.arrange === draft.layout)));
    $('bgImage').hidden = !draft.image;
    $('bgOptions').hidden = draft.kind === 'none';
    $('bgColorRow').hidden = draft.kind !== 'solid';
    $('bgPercent').value = draft.size + '%';
    const background = selection(draft.kind);
    const { w, h } = resultSize(frame, background);
    const scale = 840 / Math.max(w, h);
    preview.width = Math.round(w * scale); preview.height = Math.round(h * scale);
    drawResult(preview.getContext('2d'), frame, scale, { ...opts, background });
  }
  $('bgSize').value = draft.size; $('bgColor').value = draft.color;
  message('');
  choices.forEach(b => {
    thumbnail(b);
    on(b, 'click', () => { draft.kind = b.dataset.bg; message(''); update(); });
  });
  layouts.forEach(b => on(b, 'click', () => { draft.layout = b.dataset.arrange; update(); }));
  on($('bgSize'), 'input', e => { draft.size = +e.target.value; update(); });
  on($('bgColor'), 'input', e => {
    draft.color = e.target.value;
    thumbnail(dialog.querySelector('[data-bg=solid]')); update();
  });
  on($('bgUpload'), 'click', () => file.click());
  on(file, 'change', async () => {
    const image = file.files[0]; file.value = '';
    if (!image) return;
    $('bgSave').disabled = $('bgUpload').disabled = true;
    message('Membuka gambar…');
    try {
      const src = await fileToWorkCanvas(image);
      if (events.signal.aborted) return;
      if (!src.width || !src.height) throw new Error('Gambar kosong');
      draft.image = src; draft.kind = 'image';
      thumbnail($('bgImage')); message(''); update();
    } catch {
      if (!events.signal.aborted) message('Gambar tidak bisa dibuka. Coba JPG atau PNG lain.');
    } finally {
      if (!events.signal.aborted) $('bgSave').disabled = $('bgUpload').disabled = false;
    }
  });
  on($('bgCancel'), 'click', () => dialog.close());
  on($('bgSave'), 'click', () => {
    if (draft.kind !== 'image') delete draft.image;
    apply(selection(draft.kind));
    dialog.close();
  });
  on(dialog, 'close', () => {
    events.abort();
    $('bgSave').disabled = $('bgUpload').disabled = false;
    choices.forEach(b => b.querySelector('canvas')?.remove());
    preview.width = 0;
  });
  update();
  dialog.showModal();
  dialog.querySelector('.bg-scroll').scrollTop = 0;
}
