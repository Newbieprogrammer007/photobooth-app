// Lapisan lokal pada foto, sebelum dipotong oleh bentuk slot dan diberi bingkai.
import { rng } from './draw.js';
import { canvasFilterSupported } from './filters.js';

let grainTile;
function filmGrain(ctx, w, h, amount) {
  if (!grainTile) {
    grainTile = document.createElement('canvas');
    grainTile.width = grainTile.height = 192;
    const g = grainTile.getContext('2d'), image = g.createImageData(192, 192), rand = rng(873);
    for (let i = 0; i < image.data.length; i += 4) {
      const value = (rand() + rand()) * 127.5;
      image.data[i] = image.data[i + 1] = image.data[i + 2] = value;
      image.data[i + 3] = 255;
    }
    g.putImageData(image, 0, 0);
  }
  ctx.save();
  const k = Math.max(1, Math.max(w, h) / 600);
  ctx.scale(k, k);
  ctx.globalCompositeOperation = 'overlay';
  ctx.globalAlpha = amount * .52;
  ctx.fillStyle = ctx.createPattern(grainTile, 'repeat');
  ctx.fillRect(0, 0, w / k, h / k);
  ctx.restore();
}

// Buramkan salinan kecil saja agar pratinjau kamera tetap ringan.
const soft = document.createElement('canvas');
function bloom(ctx, w, h, amount) {
  const scale = Math.min(1, 96 / Math.max(w, h));
  const sw = Math.max(1, Math.round(w * scale)), sh = Math.max(1, Math.round(h * scale));
  if (soft.width !== sw || soft.height !== sh) { soft.width = sw; soft.height = sh; }
  const t = soft.getContext('2d');
  t.clearRect(0, 0, sw, sh);
  if (canvasFilterSupported()) t.filter = 'contrast(1.45) brightness(.86) blur(1.6px)';
  t.drawImage(ctx.canvas, 0, 0, sw, sh);
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = amount * .72;
  ctx.drawImage(soft, 0, 0, w, h);
  ctx.restore();
}

function sharpen(ctx, w, h, amount) {
  const image = ctx.getImageData(0, 0, w, h), d = image.data;
  const row = 4 * w, k = amount * .42;
  // Baca piksel asli di baris atas dan kiri sebelum menimpanya.
  const above = d.slice(0, row);
  for (let y = 1; y < h - 1; y++) {
    const base = y * row;
    for (let j = 4; j < row - 4; j += 4) {
      for (let c = 0; c < 3; c++) {
        const i = base + j + c, v = d[i];
        const left = j === 4 ? d[i - 4] : above[j - 4 + c];
        d[i] = v + k * (4 * v - left - d[i + 4] - above[j + c] - d[i + row]);
        above[j + c] = v;
      }
    }
  }
  ctx.putImageData(image, 0, 0);
}

function sparkles(ctx, w, h, amount, index, gray) {
  const rand = rng(1541 + index * 37), size = Math.min(w, h);
  ctx.save();
  ctx.fillStyle = gray ? '#fff' : '#fffef2'; ctx.shadowColor = gray ? '#eee' : '#ffe5a2'; ctx.shadowBlur = size * .018;
  for (let i = 0; i < 18; i++) {
    // Pertahankan posisi bintang antar-frame GIF dan sisakan area wajah di tengah.
    const x = i % 2 ? .045 + rand() * .22 : .735 + rand() * .22;
    const y = .065 + rand() * .84, r = size * (.011 + rand() ** 2 * .042);
    ctx.save(); ctx.translate(x * w, y * h); ctx.rotate(rand() * .6 - .3);
    ctx.globalAlpha = amount * (.6 + rand() * .4);
    ctx.beginPath(); ctx.moveTo(0, -r * 1.4);
    ctx.quadraticCurveTo(r * .08, -r * .08, r, 0);
    ctx.quadraticCurveTo(r * .08, r * .08, 0, r * 1.4);
    ctx.quadraticCurveTo(-r * .08, r * .08, -r, 0);
    ctx.quadraticCurveTo(-r * .08, -r * .08, 0, -r * 1.4);
    ctx.fill(); ctx.restore();
  }
  ctx.restore();
}

function stamp(ctx, w, h, amount, gray) {
  const now = new Date(), pad = n => String(n).padStart(2, '0');
  const date = [pad(now.getDate()), pad(now.getMonth() + 1), now.getFullYear()].join('.');
  const size = Math.min(w * .05, h * .085);
  ctx.save();
  ctx.font = 'bold ' + size + 'px "Courier New", monospace';
  ctx.textAlign = 'right'; ctx.textBaseline = 'bottom';
  ctx.globalAlpha = amount;
  ctx.shadowColor = gray ? '#181818' : '#26160f'; ctx.shadowBlur = size * .16;
  ctx.fillStyle = gray ? '#eee' : '#ffb249';
  ctx.strokeStyle = gray ? 'rgba(12,12,12,.58)' : 'rgba(28,12,4,.58)'; ctx.lineWidth = size * .07;
  ctx.strokeText(date, w * .95, h * .945);
  ctx.fillText(date, w * .95, h * .945);
  ctx.restore();
}

export function paintEffects(ctx, f, index, gray) {
  if (!f) return;
  const { width: w, height: h } = ctx.canvas;
  const strength = (f.intensity ?? 100) / 100;
  const digicam = f.id === 'digicam' ? strength : 0;
  const japanese = f.id === 'japanese' ? strength : 0;
  const korean = f.id === 'korean' ? strength : 0;
  function tint(mode, color, alpha) {
    ctx.save();
    ctx.globalCompositeOperation = mode; ctx.globalAlpha = alpha;
    ctx.fillStyle = color; ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }
  if (!gray) {
    if (korean) tint('soft-light', '#ffb2bf', .33 * korean);
    if (japanese) {
      tint('screen', '#348078', .22 * japanese);
      tint('multiply', '#fff2d6', .44 * japanese);
    }
    if (digicam) tint('soft-light', '#a6cbff', .45 * digicam);
    if (f.id === 'cinematic' && strength) {
      tint('screen', '#006d7b', .38 * strength);
      tint('multiply', '#ffcc9c', .52 * strength);
      tint('soft-light', '#ff9f57', .23 * strength);
    }
    if (f.temperature) tint('soft-light', f.temperature > 0 ? '#ff8a28' : '#3d9aff', Math.abs(f.temperature) / 100);
  }
  if (digicam) {
    const edge = ctx.createRadialGradient(w/2, h/2, 0, w/2, h/2, Math.hypot(w,h)/2);
    edge.addColorStop(0, '#fff'); edge.addColorStop(.5, '#ffffff00'); edge.addColorStop(1, '#000');
    tint('overlay', edge, .48 * digicam);
  }
  if (f.sharpness) sharpen(ctx, w, h, f.sharpness / 100);
  const glow = korean * .16 + (1 - korean * .16) * (f.glow || 0) / 100;
  if (glow) bloom(ctx, w, h, glow);
  if (f.leak) {
    const leak = ctx.createRadialGradient(0, h * .78, 0, 0, h * .78, w * .78);
    leak.addColorStop(0, gray ? '#fff' : '#fff6a4');
    leak.addColorStop(.26, gray ? '#aaa' : '#ff6c19');
    leak.addColorStop(.55, gray ? '#444' : '#cb154282');
    leak.addColorStop(1, '#0000');
    tint('screen', leak, f.leak / 100);
  }
  const baseGrain = japanese * .18 + digicam * .28;
  const grain = baseGrain + (1 - baseGrain) * (f.grain || 0) / 100;
  if (grain) filmGrain(ctx, w, h, grain);
  if (f.sparkle) sparkles(ctx, w, h, f.sparkle / 100, index, gray);
  if (f.stamp) stamp(ctx, w, h, f.stamp / 100, gray);
}
