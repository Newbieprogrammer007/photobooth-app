// Mesin gambar bingkai: dipakai untuk kamera langsung, thumbnail, dan unduhan resolusi tinggi.
import { roundRect, tornRect, heart, drawTextLayer } from './draw.js';
import { filterOps, cssFilter, applyMatrix, canvasFilterSupported } from './filters.js';
import { drawStickers, drawStickerUi } from './stickers.js';
import { paintEffects } from './effects.js';
import { fishEyeExtent } from './fisheye.js';

const DEG = Math.PI / 180;

export function srcSize(src) {
  return {
    w: src.videoWidth || src.naturalWidth || src.width,
    h: src.videoHeight || src.naturalHeight || src.height,
  };
}

// Titik fokus dan area potong adalah pecahan ukuran foto asli. Batasnya dihitung
// ulang untuk tiap slot, termasuk saat foto ditukar atau berganti bingkai.
export function cropArea(src, w, h, crop, extent) {
  const { w: sw, h: sh } = srcSize(src);
  const ratio = (w / h) / (sw / sh);
  const width = Math.min(1, Math.min(1, ratio) * (1 + (extent?.x ?? 0))) / crop.zoom;
  const height = Math.min(1, Math.min(1, 1 / ratio) * (1 + (extent?.y ?? 0))) / crop.zoom;
  return {
    x: Math.max(0, Math.min(1 - width, crop.x - width / 2)),
    y: Math.max(0, Math.min(1 - height, crop.y - height / 2)),
    width, height,
  };
}

const centered = { x: .5, y: .5, zoom: 1 };
function drawCover(ctx, src, w, h, mirror, crop, filter) {
  const { w: sw, h: sh } = srcSize(src);
  if (!sw || !sh) return;
  const extent = fishEyeExtent(filter, sw / sh, w / h);
  const rect = cropArea(src, w, h, crop ?? centered, extent);
  if (mirror) {
    ctx.save(); ctx.translate(w, 0); ctx.scale(-1, 1);
  }
  ctx.drawImage(src, rect.x * sw, rect.y * sh, rect.width * sw, rect.height * sh, 0, 0, w, h);
  if (mirror) ctx.restore();
  return extent;
}

function withSlotTransform(ctx, s, fn) {
  ctx.save();
  if (s.rot) {
    const cx = s.x + s.w / 2, cy = s.y + s.h / 2;
    ctx.translate(cx, cy); ctx.rotate(s.rot * DEG); ctx.translate(-cx, -cy);
  }
  fn(); ctx.restore();
}

function drawCard(ctx, s) {
  const c = s.card; if (!c) return;
  const x = s.x - c.pad, y = s.y - c.pad, w = s.w + c.pad * 2, h = s.h + c.pad + c.bottom;
  ctx.save();
  if (c.shadow) { ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 24; ctx.shadowOffsetY = 10; }
  if (c.torn) tornRect(ctx, x, y, w, h, Math.round(s.x + s.y), 8); else roundRect(ctx, x, y, w, h, c.radius || 0);
  ctx.fillStyle = c.color; ctx.fill();
  ctx.restore();
  if (c.heart) heart(ctx, s.x + s.w / 2, s.y + s.h + c.bottom / 2 + 6, Math.min(40, c.bottom * 0.4), c.heart);
}

const tmpCanvas = document.createElement('canvas');
const coverCanvas = document.createElement('canvas');

// Foto/kamera digambar "cover" ke kanvas sementara seukuran slot (piksel layar), lalu difilter.
const previewCache = new WeakMap();
function filteredCover(src, tw, th, mirror, crop, opts, frame, index) {
  const filter = opts.filter;
  // Saat kamera aktif, foto yang sudah jadi tidak perlu diproses lagi di setiap gambar video.
  const cacheable = src._id && opts.live && filter;
  const cached = cacheable && previewCache.get(src);
  if (cached && cached.filter === filter && cached.crop === crop && cached.index === index &&
      cached.gray === frame.grayscale && cached.canvas.width === tw && cached.canvas.height === th) return cached.canvas;
  const ops = filterOps(filter, frame.grayscale);
  if (coverCanvas.width !== tw || coverCanvas.height !== th) { coverCanvas.width = tw; coverCanvas.height = th; }
  const t = coverCanvas.getContext('2d', { willReadFrequently: !canvasFilterSupported() });
  t.setTransform(1, 0, 0, 1, 0, 0); t.clearRect(0, 0, tw, th);
  const native = ops.length && canvasFilterSupported();
  if (native) t.filter = cssFilter(ops);
  const extent = drawCover(t, src, tw, th, mirror, crop, filter);
  if (native) t.filter = 'none';
  else if (ops.length) t.putImageData(applyMatrix(t.getImageData(0, 0, tw, th), ops), 0, 0);
  paintEffects(t, filter, index, frame.grayscale, src._capturedAt, extent);
  if (cacheable) {
    const canvas = document.createElement('canvas');
    canvas.width = tw; canvas.height = th;
    canvas.getContext('2d').drawImage(coverCanvas, 0, 0);
    previewCache.set(src, { canvas, filter, crop, index, gray: frame.grayscale });
  }
  return coverCanvas;
}

// Strip kembar memakai satu indeks foto untuk dua posisi. Pakai hasil filter
// yang sama agar kamera dan animasi tidak perlu diproses dua kali.
function drawCopies(ctx, repeatX, draw) {
  draw();
  if (!repeatX) return;
  ctx.save(); ctx.translate(repeatX, 0); draw(); ctx.restore();
}

function drawSlotContent(ctx, frame, s, i, opts, scale, repeatX) {
  const live = opts.live && opts.live.index === i ? opts.live : null;
  const src = live ? live.video : (opts.sources ? opts.sources[i] : null);
  const crop = opts.crop ?? src?._crop;
  if (s.type === 'mask') {
    if (!src) return placeholder(ctx, frame, s, i, opts);
    // gambar foto ke kanvas sementara lalu potong dengan masker
    const tw = Math.max(1, Math.round(s.w * scale)), th = Math.max(1, Math.round(s.h * scale));
    if (tmpCanvas.width !== tw || tmpCanvas.height !== th) { tmpCanvas.width = tw; tmpCanvas.height = th; }
    const t = tmpCanvas.getContext('2d');
    t.setTransform(1, 0, 0, 1, 0, 0); t.globalCompositeOperation = 'source-over'; t.clearRect(0, 0, tw, th);
    t.drawImage(filteredCover(src, tw, th, live && live.mirror, crop, opts, frame, i), 0, 0);
    t.globalCompositeOperation = 'destination-in';
    t.drawImage(s.mask, 0, 0, tw, th);
    t.globalCompositeOperation = 'source-over';
    ctx.drawImage(tmpCanvas, s.x, s.y, s.w, s.h);
    return;
  }
  let image;
  drawCopies(ctx, repeatX, () => withSlotTransform(ctx, s, () => {
    if (!frame.custom) drawCard(ctx, s);
    ctx.save();
    // sedikit diperbesar di bingkai unggahan supaya tidak ada celah di tepi lubang
    const g = frame.custom ? 2 : 0;
    roundRect(ctx, s.x - g, s.y - g, s.w + g * 2, s.h + g * 2, frame.custom ? 0 : (s.r ?? 0));
    ctx.clip();
    if (src) {
      const bw = s.w + g * 2, bh = s.h + g * 2;
      const tw = Math.max(1, Math.round(bw * scale)), th = Math.max(1, Math.round(bh * scale));
      image ??= filteredCover(src, tw, th, live && live.mirror, crop, opts, frame, i);
      ctx.drawImage(image, s.x - g, s.y - g, bw, bh);
    } else placeholderFill(ctx, frame, s, i, opts);
    ctx.restore();
    if (s.stroke) { ctx.strokeStyle = s.stroke; ctx.lineWidth = s.strokeW || 6; roundRect(ctx, s.x, s.y, s.w, s.h, s.r ?? 0); ctx.stroke(); }
  }));
}

function placeholderFill(ctx, frame, s, i, opts) {
  ctx.fillStyle = frame.slotFill || '#E2E8F0';
  ctx.fillRect(s.x - 4, s.y - 4, s.w + 8, s.h + 8);
  if (opts.numbers !== false) {
    ctx.fillStyle = frame.numColor || '#94A3B8';
    ctx.font = `900 ${Math.round(Math.min(s.w, s.h) * 0.32)}px system-ui,sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(i + 1), s.x + s.w / 2, s.y + s.h / 2);
  }
}
function placeholder(ctx, frame, s, i, opts) {
  ctx.save();
  ctx.globalAlpha = 0.9;
  ctx.drawImage(maskTint(s), s.x, s.y, s.w, s.h);
  ctx.restore();
  if (opts.numbers !== false) {
    ctx.fillStyle = '#64748B'; ctx.font = `900 ${Math.round(Math.min(s.w, s.h) * 0.25)}px system-ui,sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(i + 1), s.x + s.w / 2, s.y + s.h / 2);
  }
}
const tintCache = new WeakMap();
function maskTint(s) {
  let c = tintCache.get(s.mask);
  if (c) return c;
  c = document.createElement('canvas'); c.width = s.mask.width; c.height = s.mask.height;
  const t = c.getContext('2d'); t.drawImage(s.mask, 0, 0); t.globalCompositeOperation = 'source-in';
  t.fillStyle = '#CBD5E1'; t.fillRect(0, 0, c.width, c.height);
  tintCache.set(s.mask, c); return c;
}

// Latar statis disimpan per bingkai dan ukuran supaya tidak digambar ulang setiap frame kamera.
const bgCache = new Map();
const textFields = new WeakMap();
export function frameTextFields(frame) {
  const layers = textFields.get(frame);
  return [...(layers?.bg || []), ...(layers?.fg || [])];
}
function bgLayer(frame, scale, which, texts) {
  if (frame.custom || !frame[which]) return null;
  const key = which + ':' + frame.id + '@' + scale.toFixed(4);
  const cached = bgCache.get(key);
  if (cached && cached.texts === texts) return cached.canvas;
  if (bgCache.size > 24) bgCache.clear();
  const c = document.createElement('canvas');
  c.width = Math.round(frame.w * scale); c.height = Math.round(frame.h * scale);
  const t = c.getContext('2d'); t.setTransform(scale, 0, 0, scale, 0, 0);
  const fields = drawTextLayer(t, which, texts, () => frame[which](t, frame.w, frame.h));
  if (!textFields.has(frame)) textFields.set(frame, {});
  textFields.get(frame)[which] = fields;
  bgCache.set(key, { canvas: c, texts }); return c;
}
export function clearBgCache() { bgCache.clear(); }

// Tampilkan slot yang sedang diatur secara tegak, termasuk masker dan dekorasi di depannya.
export function renderCropPreview(canvas, frame, index, opts) {
  const s = frame.slots[index], ctx = canvas.getContext('2d');
  const scale = canvas.width / s.w;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.scale(scale, canvas.height / s.h);
  ctx.rotate(-(s.rot || 0) * DEG);
  ctx.translate(-s.x - s.w / 2, -s.y - s.h / 2);
  drawSlotContent(ctx, frame, s, index, opts, scale);
  const fg = frame.custom ? frame.overlay : bgLayer(frame, Math.min(1, scale), 'fg', opts.texts);
  if (fg) ctx.drawImage(fg, 0, 0, frame.w, frame.h);
  if (opts.stickers?.length) drawStickers(ctx, opts.stickers);
}

// opts: { sources, live:{index, video, mirror}, numbers, ui:{selected:Set, active, dropTarget} }
export function renderFrame(ctx, frame, scale, opts = {}) {
  const W = frame.w, H = frame.h;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const bg = bgLayer(frame, scale, 'bg', opts.texts);
  if (bg) ctx.drawImage(bg, 0, 0);
  else { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, Math.round(W * scale), Math.round(H * scale)); }
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  frame.slots.forEach((s, i) => drawSlotContent(ctx, frame, s, i, opts, scale, frame.repeatX));
  if (frame.custom) ctx.drawImage(frame.overlay, 0, 0, W, H);
  else {
    const fg = bgLayer(frame, scale, 'fg', opts.texts);
    if (fg) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(fg, 0, 0); ctx.setTransform(scale, 0, 0, scale, 0, 0); }
  }
  if (opts.stickers && opts.stickers.length) drawStickers(ctx, opts.stickers);
  if (opts.ui) drawCopies(ctx, frame.repeatX, () => drawUi(ctx, frame, opts.ui));
  if (opts.ui && opts.ui.sticker >= 0 && opts.stickers && opts.stickers[opts.ui.sticker]) {
    drawStickerUi(ctx, opts.stickers[opts.ui.sticker], Math.max(frame.w, frame.h) / 260, opts.ui.handleR);
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

function drawUi(ctx, frame, ui) {
  const lw = Math.max(frame.w, frame.h) / 160;
  frame.slots.forEach((s, i) => {
    let color = null, dash = null;
    if (ui.dropTarget === i) color = '#F97316';
    else if (ui.selected && ui.selected.has(i)) color = '#2563EB';
    else if (ui.active === i) { color = 'rgba(37,99,235,.9)'; dash = [lw * 3, lw * 2]; }
    if (!color) return;
    withSlotTransform(ctx, s, () => {
      ctx.strokeStyle = color; ctx.lineWidth = lw; if (dash) ctx.setLineDash(dash);
      ctx.strokeRect(s.x + lw / 2, s.y + lw / 2, s.w - lw, s.h - lw);
      ctx.setLineDash([]);
      if (ui.selected && ui.selected.has(i)) {
        const order = [...ui.selected].indexOf(i) + 1, r = lw * 5;
        ctx.fillStyle = color; ctx.beginPath(); ctx.arc(s.x + r * 1.4, s.y + r * 1.4, r, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.font = `900 ${r * 1.2}px system-ui,sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(String(order), s.x + r * 1.4, s.y + r * 1.45);
      }
    });
  });
}

// Uji titik (dalam koordinat bingkai) terhadap slot; yang paling atas menang.
export function hitSlot(frame, px, py) {
  if (frame.repeatX && px >= frame.repeatX) px -= frame.repeatX;
  for (let i = frame.slots.length - 1; i >= 0; i--) {
    const s = frame.slots[i];
    if (s.type === 'mask') {
      if (px < s.x || py < s.y || px > s.x + s.w || py > s.y + s.h) continue;
      const mx = Math.floor(((px - s.x) / s.w) * s.mask.width), my = Math.floor(((py - s.y) / s.h) * s.mask.height);
      const a = maskAlpha(s, mx, my);
      if (a > 100) return i;
      continue;
    }
    let x = px, y = py;
    if (s.rot) {
      const cx = s.x + s.w / 2, cy = s.y + s.h / 2, a = -s.rot * DEG;
      const dx = px - cx, dy = py - cy;
      x = cx + dx * Math.cos(a) - dy * Math.sin(a); y = cy + dx * Math.sin(a) + dy * Math.cos(a);
    }
    if (x >= s.x && x <= s.x + s.w && y >= s.y && y <= s.y + s.h) return i;
  }
  return -1;
}
const alphaCache = new WeakMap();
function maskAlpha(s, x, y) {
  let d = alphaCache.get(s.mask);
  if (!d) { d = s.mask.getContext('2d').getImageData(0, 0, s.mask.width, s.mask.height).data; alphaCache.set(s.mask, d); }
  return d[(y * s.mask.width + x) * 4 + 3] || 0;
}

export function renderToCanvas(frame, longSide, opts = {}, c = document.createElement('canvas')) {
  const scale = longSide / Math.max(frame.w, frame.h);
  const width = Math.round(frame.w * scale), height = Math.round(frame.h * scale);
  if (c.width !== width) c.width = width;
  if (c.height !== height) c.height = height;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, width, height);
  renderFrame(ctx, frame, scale, opts);
  return c;
}
