import { renderFrame, renderToCanvas, cropArea } from './render.js';
import { applyMatrix, canvasFilterSupported } from './filters.js';
import { fileToWorkCanvas } from './custom-frames.js';
import { bindPanZoom } from './pan-zoom.js';

// Latar mengelilingi hasil cetak. Dimensi dan dekorasi bingkai aslinya tetap.
const story = { w: 1350, h: 2400 };
export const resultSize = (frame, bg) => bg && !frame.fixedBackground ? story : frame;
const narrow = frame => frame.w / frame.h < .55;
const identity = { zoom: 1, x: 0, y: 0 };
const center = { x: .5, y: .5 };
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

// Bagian gambar galeri yang melampaui tepi story tetap bisa digeser pada 100%.
function imageSize(src, zoom) {
  const ratio = src.width / src.height * story.h / story.w;
  return { w: zoom * Math.max(1, ratio), h: zoom * Math.max(1, 1 / ratio) };
}

const radians = Math.PI / 180;
const wrapAngle = a => a > 180 ? a - 360 : a < -180 ? a + 360 : a;

// Urutan strip selalu sama, terlepas dari strip mana yang sedang diedit.
function strips(frame, opts) {
  const current = { ...opts, frame };
  if (!opts.other) return [current];
  return opts.active === 1 ? [opts.other, current] : [current, opts.other];
}

// Satu geometri untuk pratinjau, unduhan, serta pemilihan foto dan stiker.
export function placements(frame, bg, opts = {}) {
  const items = strips(frame, opts);
  const pair = bg.layout === 'pair', side = pair && narrow(items[0].frame);
  const angle = bg.layout === 'straight' ? 0 : side ? .16 : .095;
  const dx = pair ? (side ? .19 : .055) : 0, dy = pair ? (side ? .085 : .205) : 0;
  const c = Math.cos(angle), s = Math.sin(angle);
  return (pair ? [-1, 1] : [-1]).map((sign, index) => {
    const item = items[index] ?? items[0], { w, h } = item.frame;
    const key = pair ? (index ? 'second' : 'first') : 'print';
    const view = bg[key] ?? identity;
    // Skala dasar mengikuti sudut awal sehingga memutar strip tidak mengubah ukurannya.
    const scale = view.zoom / 1.1 * Math.min(
      story.w * (.97 - 2 * dx) / (w * c + h * s),
      story.h * (.97 - 2 * dy) / (h * c + w * s)
    );
    const degrees = view.degrees ?? Math.round(sign * angle / radians);
    return { item, key, scale, degrees, angle: degrees * radians,
      x: story.w * (.5 + sign * dx + view.x), y: story.h * (.5 - sign * dy + view.y) };
  });
}

export function framePoint(frame, bg, u, v, copy, opts = {}) {
  if (!bg) return { x: u * frame.w, y: v * frame.h };
  const parts = placements(frame, bg, opts);
  for (let i = copy ?? 0; i < parts.length; i++) {
    const p = parts[i], c = Math.cos(p.angle), s = Math.sin(p.angle);
    const { w, h } = p.item.frame;
    const dx = (u * story.w - p.x) / p.scale, dy = (v * story.h - p.y) / p.scale;
    const x = w / 2 + dx * c + dy * s, y = h / 2 + dy * c - dx * s;
    if (copy != null || (x >= 0 && x <= w && y >= 0 && y <= h)) return { x, y, copy: i };
  }
  return { x: -Infinity, y: -Infinity };
}

// Gunakan hanya bagian foto yang dipilih, termasuk posisi dan zoom dari galeri.
function cover(ctx, src, slot, x, y, w, h) {
  const area = cropArea(src, slot.w, slot.h, src._crop || { x: .5, y: .5, zoom: 1 });
  const sw = area.width * src.width, sh = area.height * src.height;
  const k = Math.min(sw / w, sh / h);
  ctx.drawImage(src, area.x * src.width + (sw - w * k) / 2, area.y * src.height + (sh - h * k) / 2,
    w * k, h * k, x, y, w, h);
}

function paintBackground(ctx, items, bg) {
  const { width: w, height: h } = ctx.canvas;
  ctx.fillStyle = bg.kind === 'solid' ? bg.color : '#f1eee9';
  ctx.fillRect(0, 0, w, h);
  if (bg.kind === 'solid') return;
  if (bg.kind === 'image') {
    const view = bg.imageView ?? identity, size = imageSize(bg.image, view.zoom);
    ctx.drawImage(bg.image, w * (.5 + view.x - size.w / 2), h * (.5 + view.y - size.h / 2), w * size.w, h * size.h);
    return;
  }
  const mono = bg.kind === 'mono';
  const chosen = bg.source === 'both' ? items : [items[bg.source === 'second' ? 1 : 0] ?? items[0]];
  const sources = chosen.flatMap(item => (item.backgroundSources ?? item.sources).map((src, i) => ({
    src, slot: item.frame.slots[i],
  })));
  const view = bg.photoView ?? identity;
  ctx.save();
  ctx.translate(w * ((1 - view.zoom) / 2 + view.x), h * ((1 - view.zoom) / 2 + view.y));
  ctx.scale(view.zoom, view.zoom);
  if (mono && canvasFilterSupported()) ctx.filter = 'grayscale(1)';
  const cols = sources.length > 4 ? 2 : 1, rows = Math.ceil(sources.length / cols);
  const gap = Math.max(1, Math.round(w * .006));
  sources.forEach(({ src, slot }, i) => {
    if (!src) return;
    const row = Math.floor(i / cols), col = i % cols;
    const count = Math.min(cols, sources.length - row * cols);
    const x = Math.round(col * (w + gap) / count), y = Math.round(row * (h + gap) / rows);
    const right = Math.round((col + 1) * (w + gap) / count) - gap;
    const bottom = Math.round((row + 1) * (h + gap) / rows) - gap;
    cover(ctx, src, slot, x, y, right - x, bottom - y);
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
  // Video hanya menggerakkan foto di dalam bingkai, bukan salinan di latar.
  paintBackground(ctx, strips(frame, opts), bg);
  const parts = placements(frame, bg, opts);
  const prints = new Map();
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i], item = p.item, { w, h } = item.frame;
    if (!prints.has(item)) {
      const largest = Math.max(...parts.filter(a => a.item === item).map(a => a.scale));
      const side = Math.min(2400, Math.max(w, h) * largest * scale);
      prints.set(item, item.printPreview ?? renderToCanvas(item.frame, side, item, item.printCanvas));
    }
    ctx.save();
    ctx.scale(scale, scale);
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);
    ctx.scale(p.scale, p.scale);
    ctx.shadowColor = 'rgba(18,12,10,.38)';
    ctx.shadowBlur = 24 * scale; ctx.shadowOffsetY = 15 * scale;
    ctx.drawImage(prints.get(item), -w / 2, -h / 2, w, h);
    ctx.restore();
  }
  if (opts.highlight != null && parts[opts.highlight]) {
    const p = parts[opts.highlight], { w, h } = p.item.frame;
    ctx.save();
    ctx.translate(scale * p.x, scale * p.y); ctx.rotate(p.angle);
    const dw = w * p.scale * scale, dh = h * p.scale * scale;
    ctx.strokeStyle = 'white'; ctx.lineWidth = 6; ctx.strokeRect(-dw/2, -dh/2, dw, dh);
    ctx.strokeStyle = '#c2410c'; ctx.lineWidth = 3; ctx.setLineDash([12, 8]);
    ctx.strokeRect(-dw/2, -dh/2, dw, dh);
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
  const draft = { kind: 'mono', layout: narrow(frame) ? 'pair' : 'tilt', source: 'first', color: '#b3c9ab', ...opts.background };
  const targets = dialog.querySelectorAll('[data-move]'), slider = $('bgSize');
  const sources = dialog.querySelectorAll('[data-source]'), rotation = $('bgAngle');
  const dual = !!opts.other;
  dialog.querySelector('[data-bg="none"]').hidden = dual;
  dialog.querySelector('.bg-choices').classList.toggle('paired', dual);
  // Cetakan tidak berubah saat digeser. Render sekali agar cubitan tetap lancar.
  opts = { ...opts, printPreview: renderToCanvas(frame, 1200, opts) };
  if (dual) opts.other = { ...opts.other, printPreview: renderToCanvas(opts.other.frame, 1200, opts.other) };
  let layer = opts.active === 1 ? 'second' : 'print', raf = 0;
  const index = () => layer === 'second' ? 1 : 0;
  const part = () => placements(frame, draft, opts)[index()];
  const viewKey = () => layer !== 'back' ? part().key : draft.kind === 'image' ? 'imageView' : 'photoView';
  const view = () => draft[viewKey()] ?? identity;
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
  function paint() {
    raf = 0;
    const background = selection(draft.kind);
    const { w, h } = resultSize(frame, background);
    const scale = 840 / Math.max(w, h);
    if (preview.width !== Math.round(w * scale)) preview.width = Math.round(w * scale);
    if (preview.height !== Math.round(h * scale)) preview.height = Math.round(h * scale);
    const highlight = layer !== 'back' && draft.layout === 'pair' ? index() : null;
    drawResult(preview.getContext('2d'), frame, scale, { ...opts, background, highlight });
  }
  function syncZoom() {
    slider.value = Math.round(view().zoom * 100);
    $('bgPercent').value = slider.value + '%';
    slider.setAttribute('aria-valuetext', slider.value + '%');
    if (layer !== 'back') {
      rotation.value = Math.round(part().degrees);
      $('bgDegrees').value = rotation.value + '°';
    }
    $('bgHint').textContent = layer === 'back' && draft.kind !== 'image' && view().zoom === 1
      ? 'Perbesar latar dulu agar bisa digeser.'
      : layer === 'back' ? 'Geser atau cubit latar di pratinjau.'
      : 'Seret untuk menggeser. Cubit atau putar dengan dua jari.';
    if (!raf) raf = requestAnimationFrame(paint);
  }
  function move(amount, from, to = from, turn = 0) {
    const before = view(), zoom = clamp(amount, slider.min / 100, slider.max / 100);
    if (layer !== 'back') {
      const p = part(), x = p.x / story.w, y = p.y / story.h;
      const pivot = from ?? { x, y }, target = to ?? pivot;
      const dx = (pivot.x - x) * story.w * zoom / before.zoom;
      const dy = (pivot.y - y) * story.h * zoom / before.zoom;
      const c = Math.cos(turn), s = Math.sin(turn);
      draft[p.key] = {
        zoom, degrees: wrapAngle(p.degrees + wrapAngle(turn / radians)),
        x: before.x - x + clamp(target.x - (dx*c - dy*s) / story.w, .06, .94),
        y: before.y - y + clamp(target.y - (dx*s + dy*c) / story.h, .06, .94),
      };
      syncZoom();
      return;
    }
    from ??= center; to ??= from;
    const size = viewKey() === 'imageView' ? imageSize(draft.image, zoom) : { w: zoom, h: zoom };
    // Titik di bawah jari tetap di tempatnya saat zoom. Latar harus menutup kanvas.
    const axis = (key, span) => {
      const limit = (span - 1) / 2;
      const offset = to[key] - .5 - (from[key] - .5 - before[key]) * zoom / before.zoom;
      return clamp(offset, -limit, limit);
    };
    draft[viewKey()] = { zoom, x: axis('x', size.w), y: axis('y', size.h) };
    syncZoom();
  }
  const clearPointers = bindPanZoom(preview, on, () => view().zoom, move, e => {
    if (layer === 'back' || draft.layout !== 'pair') return;
    const rect = preview.getBoundingClientRect();
    const u = (e.clientX - rect.left) / rect.width, v = (e.clientY - rect.top) / rect.height;
    // Bila kedua strip bertumpuk, utamakan yang dipilih lewat tombol.
    const pref = framePoint(frame, draft, u, v, index(), opts);
    const { w, h } = part().item.frame;
    if (pref.x >= 0 && pref.y >= 0 && pref.x <= w && pref.y <= h) return;
    const hit = framePoint(frame, draft, u, v, undefined, opts);
    if (hit.copy != null) { layer = hit.copy ? 'second' : 'print'; update(); }
  });
  function update() {
    clearPointers();
    const none = draft.kind === 'none', solid = draft.kind === 'solid';
    const pair = draft.layout === 'pair';
    if (none || (solid && layer === 'back') || (!pair && layer === 'second')) layer = 'print';
    targets[0].textContent = pair ? 'Strip 1' : 'Hasil foto';
    targets[1].hidden = !pair;
    $('bgRotation').hidden = layer === 'back';
    $('bgSources').hidden = !dual || !['mono', 'photo'].includes(draft.kind);
    sources.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.source === draft.source)));
    choices.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.bg === draft.kind)));
    layouts.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.arrange === draft.layout)));
    targets.forEach(b => {
      b.disabled = b.dataset.move === 'back' && solid;
      b.setAttribute('aria-pressed', String(b.dataset.move === layer));
    });
    $('bgImage').hidden = !draft.image;
    $('bgOptions').hidden = none || dual;
    $('bgMove').hidden = $('bgAdjust').hidden = none;
    $('bgColorRow').hidden = !solid;
    preview.setAttribute('aria-disabled', String(none));
    preview.tabIndex = none ? -1 : 0;
    const title = layer === 'back' ? 'latar' : pair ? 'strip ' + (index() + 1) : 'hasil foto';
    slider.setAttribute('aria-label', 'Zoom ' + title);
    $('bgReset').setAttribute('aria-label', 'Atur ulang ' + title);
    slider.min = layer === 'back' ? 100 : 35;
    slider.max = layer === 'back' ? 400 : 200;
    syncZoom();
  }
  $('bgColor').value = draft.color;
  message('');
  choices.forEach(b => {
    thumbnail(b);
    on(b, 'click', () => { draft.kind = b.dataset.bg; message(''); update(); });
  });
  layouts.forEach(b => on(b, 'click', () => { draft.layout = b.dataset.arrange; update(); }));
  sources.forEach(b => on(b, 'click', () => {
    draft.source = b.dataset.source;
    choices.forEach(choice => {
      if (['mono', 'photo'].includes(choice.dataset.bg)) thumbnail(choice);
    });
    update();
  }));
  targets.forEach(b => on(b, 'click', () => {
    layer = b.dataset.move;
    dialog.querySelector('.bg-scroll').scrollTop = 0;
    update();
  }));
  on(slider, 'input', () => move(+slider.value / 100));
  on(rotation, 'input', () => {
    draft[viewKey()] = { ...view(), degrees: +rotation.value };
    syncZoom();
  });
  on($('bgReset'), 'click', () => { delete draft[viewKey()]; syncZoom(); });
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
      draft.image = src; draft.kind = 'image'; delete draft.imageView; layer = 'back';
      thumbnail($('bgImage')); message(''); update();
      dialog.querySelector('.bg-scroll').scrollTop = 0;
    } catch {
      if (!events.signal.aborted) message('Gambar tidak bisa dibuka. Coba JPG atau PNG lain.');
    } finally {
      if (!events.signal.aborted) $('bgSave').disabled = $('bgUpload').disabled = false;
    }
  });
  on($('bgCancel'), 'click', () => dialog.close());
  on($('bgSave'), 'click', () => {
    if (draft.kind !== 'image') { delete draft.image; delete draft.imageView; }
    apply(selection(draft.kind));
    dialog.close();
  });
  on(dialog, 'close', () => {
    events.abort(); cancelAnimationFrame(raf);
    $('bgSave').disabled = $('bgUpload').disabled = false;
    choices.forEach(b => b.querySelector('canvas')?.remove());
    preview.width = 0;
  });
  update();
  dialog.showModal();
  dialog.querySelector('.bg-scroll').scrollTop = 0;
}
