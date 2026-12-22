import { drawResult, resultSize } from './background.js';
import { loadImage } from './custom-frames.js';
import { FPS, encodeVideo } from './video.js';

export const hasBursts = photos => photos.some(p => p?._burst?.length > 1);

// Simpan hanya detik terakhir. JPEG berkualitas tinggi membatasi penggunaan
// memori pada ponsel saat beberapa slot merekam gerakan sekaligus.
export function startBurst(source, mirror) {
  const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d', { alpha: false });
  const samples = [];
  let pending = 0;
  function sample() {
    if (pending >= 3 || samples.length >= FPS) return;
    const src = source(), w = src.videoWidth || src.width, h = src.videoHeight || src.height;
    if (!w || !h) return;
    if (samples.length === 0) {
      const scale = Math.min(1, 1920 / Math.max(w, h), Math.sqrt(1920 * 1080 / (w * h)));
      canvas.width = Math.round(w * scale); canvas.height = Math.round(h * scale);
      if (mirror) { ctx.translate(canvas.width, 0); ctx.scale(-1, 1); }
    }
    ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
    pending++;
    samples.push(new Promise(resolve => {
      canvas.toBlob(blob => { pending--; resolve(blob); }, 'image/jpeg', .95);
    }));
  }
  sample();
  const timer = setInterval(sample, 1000 / FPS);
  return async () => {
    clearInterval(timer);
    const frames = (await Promise.all(samples)).filter(Boolean);
    canvas.width = 0;
    return frames;
  };
}

async function decodePhoto(photo, step) {
  const burst = photo?._burst;
  if (!burst?.length || step === FPS) return photo;
  const blob = burst[Math.min(burst.length - 1, Math.floor(step * burst.length / FPS))];
  let image;
  if (window.createImageBitmap) image = await createImageBitmap(blob);
  else {
    const url = URL.createObjectURL(blob);
    try { image = await loadImage(url); } finally { URL.revokeObjectURL(url); }
  }
  image._capturedAt = photo._capturedAt;
  return image;
}

// Format video standar untuk media sosial. Seluruh bingkai tetap terlihat.
export async function makeBoomerang(frame, photos, opts, progress, signal) {
  const { w, h } = resultSize(frame, opts.background);
  const canvas = document.createElement('canvas');
  canvas.width = w > h ? 1920 : 1080;
  canvas.height = w > h ? 1080 : 1920;
  const ctx = canvas.getContext('2d', { alpha: false });
  const scale = Math.min(canvas.width / w, canvas.height / h);
  const layer = document.createElement('canvas');
  layer.width = Math.round(w * scale); layer.height = Math.round(h * scale);
  const t = layer.getContext('2d');
  const printCanvas = document.createElement('canvas');
  const other = opts.other && { ...opts.other, printCanvas: document.createElement('canvas'),
    backgroundSources: opts.other.sources };
  const draw = async index => {
    const step = index <= FPS ? index : 2 * FPS - index;
    const originals = other ? photos.concat(other.backgroundSources) : photos;
    const decoded = await Promise.all(originals.map(p => decodePhoto(p, step)));
    try {
      if (signal.aborted) throw signal.reason;
      const sources = decoded.slice(0, photos.length);
      if (other) other.sources = decoded.slice(photos.length);
      t.clearRect(0, 0, layer.width, layer.height);
      drawResult(t, frame, scale, { ...opts, other, sources, backgroundSources: photos, printCanvas, numbers: false });
      ctx.fillStyle = '#fff7ed';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(layer, Math.floor((canvas.width - layer.width) / 2), Math.floor((canvas.height - layer.height) / 2));
    } finally {
      decoded.forEach((src, i) => { if (src !== originals[i]) src.close?.(); });
    }
  };
  return encodeVideo(canvas, FPS * 2, 3, draw, progress, signal);
}
