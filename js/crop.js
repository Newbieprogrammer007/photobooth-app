import { cropArea, renderCropPreview } from './render.js';
import { fishEyeExtent, fishEyePoint } from './fisheye.js';

const $ = id => document.getElementById(id);
const dialog = $('cropDialog'), canvas = $('cropCanvas'), zoom = $('cropZoom');
const center = { x: .5, y: .5 };
export const defaultCrop = Object.freeze({ ...center, zoom: 1 });

// Simpan perubahan sebagai draf sampai pengguna menekan Terapkan.
export function editGalleryPhotos(frame, opts, initial, thumbnail, onApply) {
  const { sources } = opts;
  const choices = $('cropChoices'), drafts = new Map(), pointers = new Map();
  const events = new AbortController();
  const listen = (el, type, fn) => el.addEventListener(type, fn, { signal: events.signal });
  let index, photo, slot, crop, raf = 0;

  function paint() {
    raf = 0;
    renderCropPreview(canvas, frame, index, { ...opts, crop });
  }
  function update() {
    zoom.value = Math.round(crop.zoom * 100);
    $('cropPercent').textContent = zoom.value + '%';
    zoom.setAttribute('aria-valuetext', zoom.value + '%');
    $('cropLess').disabled = crop.zoom <= 1;
    $('cropMore').disabled = crop.zoom >= 4;
    if (!raf) raf = requestAnimationFrame(paint);
  }
  function choose(i) {
    pointers.clear();
    index = i; photo = sources[i]; slot = frame.slots[i];
    crop = drafts.get(photo) ?? photo._crop;
    $('cropTitle').textContent = 'Atur foto ' + (i + 1);
    for (const btn of choices.children) btn.setAttribute('aria-pressed', String(+btn.value === i));
    const scale = 1000 / Math.max(slot.w, slot.h);
    canvas.width = Math.max(1, Math.round(slot.w * scale));
    canvas.height = Math.max(1, Math.round(slot.h * scale));
    update();
  }
  sources.forEach((src, i) => {
    if (!src?._crop) return;
    const btn = document.createElement('button'), img = document.createElement('img');
    btn.type = 'button'; btn.value = i; btn.setAttribute('aria-label', 'Foto ' + (i + 1));
    img.src = thumbnail(src); img.alt = '';
    const number = document.createElement('span'); number.textContent = i + 1;
    btn.append(img, number); choices.appendChild(btn);
    listen(btn, 'click', () => choose(i));
  });
  choices.hidden = choices.childElementCount < 2;

  // Pertahankan titik foto di bawah jari saat mencubit, termasuk ketika titik tengah bergeser.
  function move(amount, from = center, to = from) {
    const extent = fishEyeExtent(opts.filter, photo.width / photo.height, slot.w / slot.h);
    if (extent) {
      const strength = (opts.filter.intensity ?? 100) / 100;
      from = fishEyePoint(from, slot.w, slot.h, strength, extent);
      to = fishEyePoint(to, slot.w, slot.h, strength, extent);
    }
    const area = value => cropArea(photo, slot.w, slot.h, value, extent);
    const before = area(crop);
    const factor = Math.max(1, Math.min(4, amount));
    const after = area({ ...crop, zoom: factor });
    const bounded = area({
      zoom: factor,
      x: before.x + from.x * before.width + (.5 - to.x) * after.width,
      y: before.y + from.y * before.height + (.5 - to.y) * after.height,
    });
    crop = { zoom: factor, x: bounded.x + bounded.width / 2, y: bounded.y + bounded.height / 2 };
    drafts.set(photo, crop);
    update();
  }
  function gesture() {
    const [a, b = a] = pointers.values();
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((a.clientX + b.clientX) / 2 - rect.left) / rect.width,
      y: ((a.clientY + b.clientY) / 2 - rect.top) / rect.height,
      distance: Math.max(1, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)),
    };
  }
  listen(canvas, 'pointerdown', e => {
    if (e.button !== 0 || pointers.size >= 2) return;
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, e);
  });
  listen(canvas, 'pointermove', e => {
    if (!pointers.has(e.pointerId)) return;
    const from = gesture();
    pointers.set(e.pointerId, e);
    const to = gesture();
    move(crop.zoom * to.distance / from.distance, from, to);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    listen(canvas, type, e => pointers.delete(e.pointerId));
  }
  listen(canvas, 'wheel', e => {
    e.preventDefault();
    const r = canvas.getBoundingClientRect();
    move(crop.zoom * Math.exp(-e.deltaY * (e.deltaMode ? .04 : .0015)),
      { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height });
  });
  listen(canvas, 'keydown', e => {
    const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!delta) return;
    e.preventDefault();
    const step = e.shiftKey ? .1 : .02;
    move(crop.zoom, center, { x: .5 + delta[0] * step, y: .5 + delta[1] * step });
  });
  listen(zoom, 'input', () => move(+zoom.value / 100));
  listen($('cropLess'), 'click', () => move(crop.zoom - .25));
  listen($('cropMore'), 'click', () => move(crop.zoom + .25));
  listen($('cropReset'), 'click', () => {
    crop = defaultCrop; drafts.set(photo, crop); update();
  });
  listen($('cropCancel'), 'click', () => dialog.close());
  listen($('cropSave'), 'click', () => {
    for (const [src, value] of drafts) src._crop = value;
    dialog.close();
    if (drafts.size) onApply();
  });
  listen(dialog, 'close', () => {
    events.abort(); cancelAnimationFrame(raf);
    choices.replaceChildren(); canvas.width = canvas.height = 1;
  });
  choose(initial);
  dialog.showModal();
  choices.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
