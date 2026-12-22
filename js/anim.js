// Animasi boomerang: setiap foto punya burst pendek (photo._burst, ~1 detik sebelum jepret).
// Semua slot memutar burst-nya maju lalu mundur di dalam bingkai, lalu disimpan sebagai GIF
// (gifenc dari CDN). Kalau GIF gagal, dipakai video WebM/MP4 dari MediaRecorder.
import { renderToCanvas } from './render.js';

const GIFENC_URL = 'https://cdn.jsdelivr.net/npm/gifenc@1.0.3/dist/gifenc.esm.js';
export const ANIM_SIDE = 720;
const DELAY = 90; // ms per gambar

export function hasBursts(photos) { return photos.some(p => p && p._burst && p._burst.length > 1); }

// Urutan gambar boomerang: 0..N-1 lalu N-2..1
function sequence(photos) {
  const n = Math.max(...photos.map(p => (p && p._burst ? p._burst.length : 1)));
  const idx = []; for (let i = 0; i < n; i++) idx.push(i); for (let i = n - 2; i > 0; i--) idx.push(i);
  return { n, idx };
}
function sourcesAt(photos, k, n) {
  return photos.map(p => {
    if (!p || !p._burst || !p._burst.length) return p;
    const b = p._burst; return b[Math.min(b.length - 1, Math.round(k * (b.length - 1) / Math.max(1, n - 1)))];
  });
}
const tick = () => new Promise(r => setTimeout(r, 0));

export async function renderFrames(frame, photos, opts, onProgress) {
  const { n, idx } = sequence(photos), out = [];
  const cache = new Map();
  for (let j = 0; j < idx.length; j++) {
    const k = idx[j];
    if (!cache.has(k)) {
      cache.set(k, renderToCanvas(frame, ANIM_SIDE, { ...opts, sources: sourcesAt(photos, k, n), numbers: false }));
      await tick();
    }
    out.push(cache.get(k));
    onProgress && onProgress((j + 1) / idx.length * 0.5);
  }
  return out;
}

export async function makeBoomerang(frame, photos, opts, onProgress) {
  const canvases = await renderFrames(frame, photos, opts, onProgress);
  try {
    return await encodeGif(canvases, onProgress);
  } catch (e) {
    console.info('GIF tidak tersedia, memakai video.', e && e.message);
    return encodeVideo(canvases);
  }
}

async function encodeGif(canvases, onProgress) {
  const { GIFEncoder, quantize, applyPalette } = await import(/* @vite-ignore */ GIFENC_URL);
  const w = canvases[0].width, h = canvases[0].height, gif = GIFEncoder();
  const done = new Map();
  for (let j = 0; j < canvases.length; j++) {
    const c = canvases[j];
    let f = done.get(c);
    if (!f) {
      const data = c.getContext('2d').getImageData(0, 0, w, h).data;
      const palette = quantize(data, 256, { format: 'rgb444' });
      f = { index: applyPalette(data, palette, 'rgb444'), palette };
      done.set(c, f);
    }
    gif.writeFrame(f.index, w, h, { palette: f.palette, delay: DELAY, repeat: 0 });
    onProgress && onProgress(0.5 + (j + 1) / canvases.length * 0.5);
    await tick();
  }
  gif.finish();
  return { blob: new Blob([gif.bytes()], { type: 'image/gif' }), ext: 'gif' };
}

function encodeVideo(canvases) {
  return new Promise((resolve, reject) => {
    if (typeof MediaRecorder === 'undefined') { reject(new Error('Perekam video tidak tersedia')); return; }
    const c = document.createElement('canvas'); c.width = canvases[0].width; c.height = canvases[0].height;
    const t = c.getContext('2d'); t.drawImage(canvases[0], 0, 0);
    const type = ['video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find(x => MediaRecorder.isTypeSupported(x));
    if (!type) { reject(new Error('Format video tidak didukung')); return; }
    const rec = new MediaRecorder(c.captureStream(30), { mimeType: type, videoBitsPerSecond: 2_500_000 });
    const parts = [];
    rec.ondataavailable = e => { if (e.data.size) parts.push(e.data); };
    rec.onstop = () => resolve({ blob: new Blob(parts, { type: type.split(';')[0] }), ext: type.startsWith('video/mp4') ? 'mp4' : 'webm' });
    rec.start();
    let j = 0, loops = 0;
    const timer = setInterval(() => {
      t.drawImage(canvases[j], 0, 0);
      j++; if (j >= canvases.length) { j = 0; loops++; }
      if (loops >= 3) { clearInterval(timer); rec.stop(); }
    }, DELAY);
  });
}
