// Alat gambar bersama untuk bingkai. Semua digambar dengan kanvas, tanpa gambar dari luar.

export const SCRIPT_FONT = "'Segoe Script','Brush Script MT','Lucida Handwriting',cursive";
export const SANS = "system-ui,-apple-system,'Segoe UI',Roboto,sans-serif";
export const SERIF = "Georgia,'Times New Roman',serif";
export const MONO = "'Courier New',Courier,monospace";

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function todayText() {
  return new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
}

// Setiap lapisan menggambar tulisan dalam urutan tetap, termasuk di pita dan balon.
// Simpan posisi per konteks agar dua tulisan yang sama bisa diedit terpisah.
const textLayers = new WeakMap();
export function drawTextLayer(ctx, layer, values, paint) {
  const fields = [];
  textLayers.set(ctx, { layer, values, fields });
  try { paint(); } finally { textLayers.delete(ctx); }
  return fields;
}
export function frameLabel(ctx, original, limit = 48) {
  const state = textLayers.get(ctx);
  if (!state || original === '♡') return original;
  const key = state.layer + state.fields.length;
  state.fields.push({ key, original, limit });
  return state.values?.[key] ?? original;
}
function paintLabel(ctx, original, x, y, width) {
  const value = frameLabel(ctx, original);
  if (value === original) return ctx.fillText(original, x, y);
  if (!value) return;
  // Latar dan posisi huruf tetap sama. Perkecil tulisan panjang agar muat.
  const transform = ctx.getTransform();
  const frameWidth = ctx.canvas.width / Math.hypot(transform.a, transform.b);
  const centered = !transform.e && Math.abs(x - frameWidth / 2) < 2;
  const maxWidth = width ?? (centered ? frameWidth * .91 : ctx.measureText(original).width * 1.08);
  ctx.fillText(value, x, y, maxWidth);
}

export function roundRect(ctx, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function fillBg(ctx, W, H, fill) {
  if (Array.isArray(fill)) {
    const g = ctx.createLinearGradient(0, 0, fill[2] === 'h' ? W : 0, fill[2] === 'h' ? 0 : H);
    g.addColorStop(0, fill[0]); g.addColorStop(1, fill[1]);
    ctx.fillStyle = g;
  } else ctx.fillStyle = fill;
  ctx.fillRect(0, 0, W, H);
}

export function star(ctx, cx, cy, r, color, points = 5, inner = 0.45, rot = -Math.PI / 2) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const rr = i % 2 === 0 ? r : r * inner;
    const a = rot + (i * Math.PI) / points;
    ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fillStyle = color; ctx.fill();
}

export function sparkle(ctx, cx, cy, r, color) { star(ctx, cx, cy, r, color, 4, 0.22); }

export function heart(ctx, cx, cy, s, color, stroke) {
  ctx.beginPath();
  ctx.moveTo(cx, cy + s * 0.35);
  ctx.bezierCurveTo(cx - s * 0.9, cy - s * 0.25, cx - s * 0.45, cy - s * 0.95, cx, cy - s * 0.45);
  ctx.bezierCurveTo(cx + s * 0.45, cy - s * 0.95, cx + s * 0.9, cy - s * 0.25, cx, cy + s * 0.35);
  ctx.closePath();
  if (color) { ctx.fillStyle = color; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = s * 0.08; ctx.stroke(); }
}

export function dots(ctx, W, H, step, r, color, offset = 0) {
  ctx.fillStyle = color;
  for (let y = 0, row = 0; y < H + step; y += step, row++) {
    for (let x = (row % 2 ? step / 2 : 0) + offset; x < W + step; x += step) {
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
  }
}

export function halftone(ctx, W, H, step, color, maxR) {
  ctx.fillStyle = color;
  for (let y = 0; y < H + step; y += step) {
    for (let x = 0; x < W + step; x += step) {
      const t = (x / W + y / H) / 2;
      const r = maxR * (0.25 + 0.75 * Math.abs(Math.sin(t * Math.PI * 2)));
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
  }
}

export function confetti(ctx, W, H, n, colors, seed, size = 14) {
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    const x = r() * W, y = r() * H, c = colors[Math.floor(r() * colors.length)];
    ctx.save(); ctx.translate(x, y); ctx.rotate(r() * Math.PI);
    ctx.fillStyle = c;
    const k = r();
    if (k < 0.4) ctx.fillRect(-size / 2, -size / 4, size, size / 2);
    else if (k < 0.75) { ctx.beginPath(); ctx.arc(0, 0, size / 2.6, 0, Math.PI * 2); ctx.fill(); }
    else star(ctx, 0, 0, size / 1.6, c);
    ctx.restore();
  }
}

export function snowflake(ctx, cx, cy, r, color) {
  ctx.save(); ctx.translate(cx, cy); ctx.strokeStyle = color; ctx.lineWidth = Math.max(1.5, r / 7); ctx.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    ctx.rotate(Math.PI / 3);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -r);
    ctx.moveTo(0, -r * 0.55); ctx.lineTo(-r * 0.25, -r * 0.8);
    ctx.moveTo(0, -r * 0.55); ctx.lineTo(r * 0.25, -r * 0.8);
    ctx.stroke();
  }
  ctx.restore();
}

export function cloud(ctx, cx, cy, w, color, shade) {
  const h = w * 0.45;
  const blobs = [[-0.32, 0.1, 0.22], [-0.1, -0.12, 0.28], [0.18, -0.05, 0.25], [0.36, 0.12, 0.18], [0, 0.15, 0.3]];
  if (shade) {
    ctx.fillStyle = shade;
    blobs.forEach(([x, y, r]) => { ctx.beginPath(); ctx.arc(cx + x * w, cy + y * h + h * 0.12, r * w, 0, Math.PI * 2); ctx.fill(); });
  }
  ctx.fillStyle = color;
  blobs.forEach(([x, y, r]) => { ctx.beginPath(); ctx.arc(cx + x * w, cy + y * h, r * w, 0, Math.PI * 2); ctx.fill(); });
}

export function balloon(ctx, cx, cy, r, color) {
  ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(cx, cy + r * 1.15);
  ctx.bezierCurveTo(cx - r * 0.4, cy + r * 1.8, cx + r * 0.4, cy + r * 2.3, cx, cy + r * 3);
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.ellipse(cx, cy, r * 0.85, r * 1.05, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.moveTo(cx - r * 0.15, cy + r * 1.2); ctx.lineTo(cx + r * 0.15, cy + r * 1.2); ctx.lineTo(cx, cy + r * 1.02); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.45)';
  ctx.beginPath(); ctx.ellipse(cx - r * 0.3, cy - r * 0.4, r * 0.18, r * 0.3, -0.5, 0, Math.PI * 2); ctx.fill();
}

export function web(ctx, cx, cy, r, color, startA, endA, rings = 5, spokes = 7, lw = 3) {
  ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.lineCap = 'round';
  const angs = [];
  for (let i = 0; i < spokes; i++) angs.push(startA + ((endA - startA) * i) / (spokes - 1));
  angs.forEach(a => { ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); ctx.stroke(); });
  for (let k = 1; k <= rings; k++) {
    const rr = (r * k) / rings;
    ctx.beginPath();
    angs.forEach((a, i) => {
      const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(x, y);
      else {
        const pa = angs[i - 1], ma = (a + pa) / 2, sag = rr * 0.82;
        ctx.quadraticCurveTo(cx + Math.cos(ma) * sag, cy + Math.sin(ma) * sag, x, y);
      }
    });
    ctx.stroke();
  }
  ctx.restore();
}

export function spider(ctx, cx, cy, s, color) {
  ctx.save(); ctx.translate(cx, cy); ctx.fillStyle = color; ctx.strokeStyle = color; ctx.lineCap = 'round'; ctx.lineWidth = s * 0.07;
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const a = (-0.9 + i * 0.55);
      ctx.beginPath(); ctx.moveTo(0, -s * 0.05 + i * s * 0.08);
      const kx = side * s * 0.55, ky = Math.sin(a) * s * 0.55;
      ctx.lineTo(kx, ky - s * 0.15);
      ctx.lineTo(side * s * 0.8, ky + (i - 1.5) * s * 0.25);
      ctx.stroke();
    }
  }
  ctx.beginPath(); ctx.ellipse(0, s * 0.22, s * 0.2, s * 0.3, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(0, -s * 0.15, s * 0.14, s * 0.16, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

export function burst(ctx, cx, cy, r, fill, stroke, points = 12) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const rr = i % 2 === 0 ? r : r * 0.68;
    const a = (i * Math.PI) / points;
    ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
  }
  ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = r * 0.06; ctx.stroke(); }
}

export function bubble(ctx, x, y, w, h, text, opts = {}) {
  const { fill = '#fff', stroke = '#111', font = `900 ${h * 0.42}px ${SANS}`, color = '#111', tail = 'bl' } = opts;
  ctx.save();
  ctx.fillStyle = fill; ctx.strokeStyle = stroke; ctx.lineWidth = Math.max(3, h * 0.06);
  ctx.beginPath(); ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
  ctx.fill(); ctx.stroke();
  const tx = tail === 'bl' ? x + w * 0.25 : x + w * 0.75;
  ctx.beginPath(); ctx.moveTo(tx - w * 0.06, y + h * 0.88); ctx.lineTo(tx - (tail === 'bl' ? w * 0.12 : -w * 0.12), y + h * 1.25); ctx.lineTo(tx + w * 0.08, y + h * 0.9);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = fill; ctx.beginPath(); ctx.ellipse(x + w / 2, y + h / 2, w / 2 - ctx.lineWidth, h / 2 - ctx.lineWidth, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = color; ctx.font = font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  paintLabel(ctx, text, x + w / 2, y + h / 2 + 2, w * .88);
  ctx.restore();
}

// Latar "halaman komik": panel bergaris tinta, titik halftone, gelembung.
export function comicPage(ctx, W, H, seed, opts = {}) {
  const { paper = '#f4efe2', ink = '#1b1b1b', dot = 'rgba(0,0,0,.10)' } = opts;
  fillBg(ctx, W, H, paper);
  halftone(ctx, W, H, W / 60, dot, W / 260);
  const r = rng(seed);
  ctx.strokeStyle = ink; ctx.lineWidth = W / 160;
  let y = 0;
  while (y < H) {
    const h = H * (0.14 + r() * 0.12);
    let x = 0;
    while (x < W) {
      const w = W * (0.3 + r() * 0.4);
      ctx.strokeRect(x + W * 0.01, y + W * 0.01, Math.min(w, W - x) - W * 0.02, h - W * 0.02);
      // garis aksi tipis
      ctx.save(); ctx.globalAlpha = 0.25; ctx.lineWidth = W / 500;
      for (let k = 0; k < 6; k++) {
        const sx = x + r() * w, sy = y + r() * h;
        ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + (r() - 0.5) * w * 0.4, sy + (r() - 0.5) * h * 0.4); ctx.stroke();
      }
      ctx.restore();
      x += w;
    }
    y += h;
  }
}

export function tape(ctx, x, y, w, h, angle, color, text, textColor = '#111', font) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(angle);
  ctx.fillStyle = color;
  ctx.beginPath();
  const z = h * 0.18;
  ctx.moveTo(-w / 2, -h / 2);
  for (let i = 0; i <= 6; i++) ctx.lineTo(-w / 2 + (w * i) / 6, -h / 2 + (i % 2 ? z : 0));
  for (let i = 6; i >= 0; i--) ctx.lineTo(-w / 2 + (w * i) / 6, h / 2 - (i % 2 ? z : 0));
  ctx.closePath(); ctx.fill();
  if (text) {
    ctx.fillStyle = textColor; ctx.font = font || `800 ${h * 0.5}px ${SANS}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; paintLabel(ctx, text, 0, 2, w * .94);
  }
  ctx.restore();
}

export function squiggle(ctx, x, y, w, amp, color, lw, waves = 6) {
  ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(x, y);
  for (let i = 1; i <= waves * 8; i++) {
    const t = i / (waves * 8);
    ctx.lineTo(x + w * t, y + Math.sin(t * waves * Math.PI * 2) * amp);
  }
  ctx.stroke(); ctx.restore();
}

export function zigzag(ctx, x, y, w, amp, color, lw, n = 7) {
  ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x, y);
  for (let i = 1; i <= n; i++) ctx.lineTo(x + (w * i) / n, y + (i % 2 ? -amp : 0));
  ctx.stroke(); ctx.restore();
}

export function text(ctx, str, x, y, font, color, align = 'center', baseline = 'middle') {
  ctx.font = font; ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = baseline;
  paintLabel(ctx, str, x, y);
}

export function shadowed(ctx, blur, offY, color, fn) {
  ctx.save(); ctx.shadowColor = color; ctx.shadowBlur = blur; ctx.shadowOffsetY = offY; fn(); ctx.restore();
}

export function tornRect(ctx, x, y, w, h, seed, jag) {
  const r = rng(seed);
  ctx.beginPath();
  const step = jag * 2;
  ctx.moveTo(x, y);
  for (let i = step; i < w; i += step) ctx.lineTo(x + i, y + (r() - 0.5) * jag);
  for (let i = step; i < h; i += step) ctx.lineTo(x + w + (r() - 0.5) * jag, y + i);
  for (let i = w; i > 0; i -= step) ctx.lineTo(x + i, y + h + (r() - 0.5) * jag);
  for (let i = h; i > 0; i -= step) ctx.lineTo(x + (r() - 0.5) * jag, y + i);
  ctx.closePath();
}
