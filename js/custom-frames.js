// "Bingkai saya": unggah gambar template sendiri, deteksi slot foto otomatis, editor slot,
// dan penyimpanan di perangkat (IndexedDB). Tidak ada gambar yang diunggah ke server.

const MAX_SIDE = 2400;     // resolusi kerja bingkai unggahan
const AN_SIDE = 420;       // resolusi analisis deteksi
export const CUSTOM_CATEGORY = 'Bingkai saya';

// ---------------- IndexedDB ----------------
function db() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('photobooth', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('frames', { keyPath: 'id' });
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
async function tx(mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction('frames', mode); const st = t.objectStore('frames');
    const out = fn(st);
    t.oncomplete = () => res(out && out.result !== undefined ? out.result : out);
    t.onerror = () => rej(t.error);
  });
}
export const dbAll = () => tx('readonly', st => st.getAll());
export const dbPut = rec => tx('readwrite', st => st.put(rec));
export const dbDel = id => tx('readwrite', st => st.delete(id));

// ---------------- Pembantu gambar ----------------
export function loadImage(src) {
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
}
function canvasOf(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function toBlob(c, type = 'image/png') { return new Promise(r => c.toBlob(r, type)); }

export async function fileToWorkCanvas(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const k = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const c = canvasOf(Math.round(img.naturalWidth * k), Math.round(img.naturalHeight * k));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c;
  } finally { URL.revokeObjectURL(url); }
}

// ---------------- Analisis ----------------
export function makeAnalysis(work) {
  const k = Math.min(1, AN_SIDE / Math.max(work.width, work.height));
  const w = Math.max(1, Math.round(work.width * k)), h = Math.max(1, Math.round(work.height * k));
  const c = canvasOf(w, h); const t = c.getContext('2d');
  t.drawImage(work, 0, 0, w, h);
  const d = t.getImageData(0, 0, w, h).data;
  // blur 3x3 supaya noise JPG tidak memecah area polos
  const R = new Float32Array(w * h), G = new Float32Array(w * h), B = new Float32Array(w * h), A = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) A[i] = d[i * 4 + 3];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let r = 0, g = 0, b = 0, n = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
      const j = (yy * w + xx) * 4; r += d[j]; g += d[j + 1]; b += d[j + 2]; n++;
    }
    const i = y * w + x; R[i] = r / n; G[i] = g / n; B[i] = b / n;
  }
  return { w, h, k, R, G, B, A, work };
}

function erode(bin, w, h, r) { return morph(bin, w, h, r, true); }
function dilate(bin, w, h, r) { return morph(bin, w, h, r, false); }
function morph(bin, w, h, r, isErode) {
  if (r <= 0) return bin.slice();
  const tmp = new Uint8Array(w * h), out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    let run = 0; // hitung dengan jendela geser
    const row = y * w;
    const pre = new Int32Array(w + 1);
    for (let x = 0; x < w; x++) pre[x + 1] = pre[x] + bin[row + x];
    for (let x = 0; x < w; x++) {
      const a = Math.max(0, x - r), b = Math.min(w - 1, x + r); run = pre[b + 1] - pre[a];
      tmp[row + x] = isErode ? (run === b - a + 1 ? 1 : 0) : (run > 0 ? 1 : 0);
    }
  }
  const col = new Int32Array(h + 1);
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) col[y + 1] = col[y] + tmp[y * w + x];
    for (let y = 0; y < h; y++) {
      const a = Math.max(0, y - r), b = Math.min(h - 1, y + r); const run = col[b + 1] - col[a];
      out[y * w + x] = isErode ? (run === b - a + 1 ? 1 : 0) : (run > 0 ? 1 : 0);
    }
  }
  return out;
}

function components(bin, w, h) {
  const lab = new Int32Array(w * h).fill(-1), comps = [];
  const q = new Int32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (!bin[i] || lab[i] >= 0) continue;
    const id = comps.length; let qh = 0, qt = 0; q[qt++] = i; lab[i] = id;
    const pix = [];
    while (qh < qt) {
      const p = q[qh++]; pix.push(p);
      const x = p % w, y = (p / w) | 0;
      if (x > 0 && bin[p - 1] && lab[p - 1] < 0) { lab[p - 1] = id; q[qt++] = p - 1; }
      if (x < w - 1 && bin[p + 1] && lab[p + 1] < 0) { lab[p + 1] = id; q[qt++] = p + 1; }
      if (y > 0 && bin[p - w] && lab[p - w] < 0) { lab[p - w] = id; q[qt++] = p - w; }
      if (y < h - 1 && bin[p + w] && lab[p + w] < 0) { lab[p + w] = id; q[qt++] = p + w; }
    }
    comps.push(pix);
  }
  return comps;
}

function hull(points) {
  points.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const p of points) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  for (let i = points.length - 1; i >= 0; i--) { const p = points[i]; while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
  up.pop(); lo.pop(); return lo.concat(up);
}
// Persegi panjang berputar dengan luas terkecil (rotating calipers sederhana).
function minAreaRect(hp) {
  let best = null;
  for (let i = 0; i < hp.length; i++) {
    const a = hp[i], b = hp[(i + 1) % hp.length];
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const c = Math.cos(-ang), s = Math.sin(-ang);
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const p of hp) { const x = p[0] * c - p[1] * s, y = p[0] * s + p[1] * c; if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; }
    const area = (maxX - minX) * (maxY - minY);
    if (!best || area < best.area) {
      const mx = (minX + maxX) / 2, my = (minY + maxY) / 2, ci = Math.cos(ang), si = Math.sin(ang);
      best = { area, cx: mx * ci - my * si, cy: mx * si + my * ci, w: maxX - minX, h: maxY - minY, ang };
    }
  }
  if (!best) return null;
  // normalkan sudut ke -45..45 derajat
  let deg = best.ang * 180 / Math.PI, w = best.w, h = best.h;
  while (deg > 45) { deg -= 90; [w, h] = [h, w]; }
  while (deg < -45) { deg += 90; [w, h] = [h, w]; }
  return { cx: best.cx, cy: best.cy, w, h, rot: Math.abs(deg) < 0.8 ? 0 : deg, area: best.area };
}

function compGeometry(pix, w) {
  const rows = new Map();
  for (const p of pix) {
    const x = p % w, y = (p / w) | 0; const r = rows.get(y);
    if (!r) rows.set(y, [x, x]); else { if (x < r[0]) r[0] = x; if (x > r[1]) r[1] = x; }
  }
  const pts = [];
  rows.forEach(([a, b], y) => { pts.push([a, y], [b + 1, y], [a, y + 1], [b + 1, y + 1]); });
  return minAreaRect(hull(pts));
}

function borderTouch(pix, w, h) {
  let n = 0;
  for (const p of pix) { const x = p % w, y = (p / w) | 0; if (x === 0 || y === 0 || x === w - 1 || y === h - 1) n++; }
  return n / (2 * (w + h));
}

function rectSlotFromGeo(geo, an, kind, color) {
  const k = an.k;
  return { type: 'rect', x: (geo.cx - geo.w / 2) / k, y: (geo.cy - geo.h / 2) / k, w: geo.w / k, h: geo.h / k, rot: geo.rot, kind, color };
}

function maskSlotFromPix(pix, an, kind, color) {
  const { w, h } = an;
  let bin = new Uint8Array(w * h); pix.forEach(p => { bin[p] = 1; });
  bin = erode(dilate(bin, w, h, 2), w, h, 2);   // tutup lubang kecil
  bin = dilate(bin, w, h, 2);                   // sedikit melebar supaya foto masuk ke bawah tepi stiker
  let minX = w, minY = h, maxX = 0, maxY = 0;
  for (let i = 0; i < w * h; i++) if (bin[i]) { const x = i % w, y = (i / w) | 0; if (x < minX) minX = x; if (y < minY) minY = y; if (x > maxX) maxX = x; if (y > maxY) maxY = y; }
  const mw = maxX - minX + 1, mh = maxY - minY + 1;
  const m = canvasOf(mw, mh); const mt = m.getContext('2d'); const id = mt.createImageData(mw, mh);
  for (let y = 0; y < mh; y++) for (let x = 0; x < mw; x++) if (bin[(y + minY) * w + (x + minX)]) { const j = (y * mw + x) * 4; id.data[j] = id.data[j + 1] = id.data[j + 2] = 255; id.data[j + 3] = 255; }
  mt.putImageData(id, 0, 0);
  const k = an.k;
  return { type: 'mask', x: minX / k, y: minY / k, w: mw / k, h: mh / k, mask: m, kind, color };
}

function rectish(geo, minFill, area) {
  if (!geo || geo.w < 4 || geo.h < 4) return false;
  const ar = geo.w / geo.h;
  return area / (geo.w * geo.h) >= minFill && ar > 1 / 3.2 && ar < 3.2;
}

// Kalau kotak menempel dengan stiker gelap (piringan hitam, kepala kartun), kikis bertahap
// sampai inti kotaknya terpisah, lalu lebarkan lagi sebesar kikisan.
function refineGeo(pix, w, h, r, minArea) {
  const geo = compGeometry(pix, w);
  if (rectish(geo, 0.86, pix.length)) return geo;
  const bin = new Uint8Array(w * h); pix.forEach(p => { bin[p] = 1; });
  for (const m of [2, 3, 5, 8, 12]) {
    const r2 = r * m;
    const er = erode(bin, w, h, r2);
    const comps = components(er, w, h);
    if (!comps.length) break;
    comps.sort((a, b) => b.length - a.length);
    const core = comps[0];
    if (core.length < minArea * 0.25) break;
    const g = compGeometry(core, w);
    if (rectish(g, 0.86, core.length)) { g.w += r2 * 2; g.h += r2 * 2; return g; }
  }
  return rectish(geo, 0.68, pix.length) ? geo : null;
}

// ---------------- Template berisi foto contoh ----------------
// Strip photobooth yang jendelanya sudah berisi foto (misalnya template idola): jendela foto
// dicari dari warna bingkai, lalu latar fotonya dipisahkan dari orangnya (lihat prepareHoles).
const WIN_SIDE = 1600;
const dist2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;

function modeColor(d, idxs) {
  const bins = new Map();
  for (const i of idxs) {
    const j = i * 4, key = (d[j] >> 4) << 8 | (d[j + 1] >> 4) << 4 | (d[j + 2] >> 4);
    let b = bins.get(key); if (!b) bins.set(key, b = [0, 0, 0, 0]);
    b[0] += d[j]; b[1] += d[j + 1]; b[2] += d[j + 2]; b[3]++;
  }
  let best = null; bins.forEach(b => { if (!best || b[3] > best[3]) best = b; });
  return best ? [best[0] / best[3], best[1] / best[3], best[2] / best[3]] : null;
}

// Pada kisi foto dengan garis pemisah penuh, pakaian gelap bisa menyatu
// dengan bingkai. Gunakan batas baris/kolom bila ukurannya konsisten.
function photoGrid(d, w, h, k, color) {
  const rows = new Uint32Array(h), cols = new Uint32Array(w);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = (y * w + x) * 4;
    if (Math.max(Math.abs(d[p] - color[0]), Math.abs(d[p+1] - color[1]), Math.abs(d[p+2] - color[2])) < 18) {
      rows[y]++; cols[x]++;
    }
  }
  function spans(counts, length) {
    const line = i => counts[i] >= length * .985;
    if (!line(0) || !line(counts.length - 1)) return [];
    const cells = [];
    for (let i = 0; i < counts.length;) {
      if (line(i)) { i++; continue; }
      const start = i;
      while (!line(i)) i++;
      const size = i - start;
      if (size < counts.length * .12 || (cells.length && Math.abs(size - cells[0][1]) > size * .05)) return [];
      cells.push([start, size]);
    }
    return cells;
  }
  const xs = spans(cols, h), ys = spans(rows, w);
  if (xs.length < 2 || ys.length < 2 || xs.length * ys.length > 12) return null;
  const slots = [];
  for (const [y, height] of ys) for (const [x, width] of xs) {
    // Biarkan deteksi biasa menangani kotak polos dan dekorasinya.
    const samples = [];
    for (let i = 1; i < 16; i++) for (let j = 1; j < 16; j++)
      samples.push((y + Math.floor(i * height / 16)) * w + x + Math.floor(j * width / 16));
    const base = modeColor(d, samples);
    if (samples.filter(i => dist2([d[i*4], d[i*4+1], d[i*4+2]], base) > 30 ** 2).length < samples.length * .2) return null;
    const slot = { type: 'rect', x: x / k, y: y / k, w: width / k, h: height / k, rot: 0, kind: 'photo', color };
    slot.region = rectRegion(slot);
    slots.push(slot);
  }
  return slots;
}

export function detectWindows(work) {
  const k = Math.min(1, WIN_SIDE / Math.max(work.width, work.height));
  const w = Math.max(1, Math.round(work.width * k)), h = Math.max(1, Math.round(work.height * k)), N = w * h;
  const c = canvasOf(w, h); const t = c.getContext('2d'); t.drawImage(work, 0, 0, w, h);
  const d = t.getImageData(0, 0, w, h).data;
  let transparent = 0; for (let i = 0; i < N; i++) if (d[i * 4 + 3] < 40) transparent++;
  if (transparent > N * 0.02) return null;          // template berlubang: pakai deteksi transparan
  const px = i => [d[i * 4], d[i * 4 + 1], d[i * 4 + 2]];

  // 1. Latar halaman di luar strip (kalau ada): warna terbanyak di tepi gambar.
  const border = [];
  for (let x = 0; x < w; x++) border.push(x, (h - 1) * w + x);
  for (let y = 1; y < h - 1; y++) border.push(y * w, y * w + w - 1);
  const page = modeColor(d, border);
  const grid = photoGrid(d, w, h, k, page);
  if (grid) return grid;
  const P = new Uint8Array(N), q = [];
  for (const i of border) if (!P[i] && dist2(px(i), page) <= 24 * 24) { P[i] = 1; q.push(i); }
  while (q.length) {
    const p = q.pop(), x = p % w, y = (p / w) | 0;
    for (const n of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1]) {
      if (n >= 0 && !P[n] && dist2(px(n), page) <= 24 * 24) { P[n] = 1; q.push(n); }
    }
  }
  let pageCount = 0; for (let i = 0; i < N; i++) pageCount += P[i];

  // 2. Warna bingkai: piksel tepat di dalam batas latar halaman, atau tepi gambar kalau bingkainya penuh.
  let ring = [];
  if (pageCount > N * 0.02) {
    for (let i = 0; i < N; i++) {
      if (P[i]) continue; const x = i % w, y = (i / w) | 0;
      if ((x > 0 && P[i - 1]) || (x < w - 1 && P[i + 1]) || (y > 0 && P[i - w]) || (y < h - 1 && P[i + w])) ring.push(i);
    }
  } else { P.fill(0); ring = border; }
  if (ring.length < 20) return null;
  // ambil sedikit lebih ke dalam supaya tidak kena piksel campuran di tepi
  const inner = [];
  for (const i of ring) {
    const x = i % w, y = (i / w) | 0;
    for (const o of [4, 8, 12]) for (const [dx, dy] of [[o, 0], [-o, 0], [0, o], [0, -o]]) {
      const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
      const j = yy * w + xx; if (!P[j] && (pageCount <= N * 0.02 || dist2(px(j), page) > 40 * 40)) inner.push(j);
    }
  }
  const frame = modeColor(d, inner.length ? inner : ring);
  if (pageCount > N * 0.02 && dist2(frame, page) < 30 * 30) return null;

  // 3. Piksel berwarna bingkai. Jendela = area lain yang tertutup bingkai.
  const FT = 15 * 15, F = new Uint8Array(N);
  for (let i = 0; i < N; i++) F[i] = !P[i] && dist2(px(i), frame) <= FT ? 1 : 0;
  const open = new Uint8Array(N); for (let i = 0; i < N; i++) open[i] = P[i] || F[i] ? 0 : 1;
  const wins = [];
  for (const pix of components(open, w, h)) {
    if (pix.length < N * 0.03 || borderTouch(pix, w, h) > 0) continue;
    const geo = compGeometry(pix, w);
    if (!geo || geo.w < 8 || geo.h < 8) continue;
    const fill = pix.length / (geo.w * geo.h);
    if (fill < 0.7) continue;
    wins.push({ pix, geo });
  }
  if (!wins.length) return null;
  // Jendela yang polos (kotak putih/hitam biasa) ditangani deteksi lama yang menjaga stiker.
  const busy = wins.some(({ pix }) => {
    const m = modeColor(d, pix); let near = 0;
    for (const i of pix) if (dist2(px(i), m) <= 30 * 30) near++;
    return near / pix.length < 0.9;
  });
  if (!busy) return null;

  return sortSlots(wins.map(({ geo }) => {
    const s = { type: 'rect', x: (geo.cx - geo.w / 2) / k, y: (geo.cy - geo.h / 2) / k, w: geo.w / k, h: geo.h / k, rot: geo.rot, kind: 'photo', color: frame };
    // wilayah yang boleh jadi lubang: tepat di dalam kotak jendela
    const bx = Math.max(0, Math.floor(s.x * k) - 1), by = Math.max(0, Math.floor(s.y * k) - 1);
    const bw = Math.min(w, Math.ceil((s.x + s.w) * k) + 2) - bx, bh = Math.min(h, Math.ceil((s.y + s.h) * k) + 2) - by;
    const ca = Math.cos(-(geo.rot || 0) * Math.PI / 180), sa = Math.sin(-(geo.rot || 0) * Math.PI / 180);
    const inRect = (x, y) => { const dx = x + 0.5 - geo.cx, dy = y + 0.5 - geo.cy; return Math.abs(dx * ca - dy * sa) <= geo.w / 2 && Math.abs(dx * sa + dy * ca) <= geo.h / 2; };
    const m = canvasOf(bw, bh), mt = m.getContext('2d'), id = mt.createImageData(bw, bh);
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
      const gx = bx + x, gy = by + y;
      if (inRect(gx, gy)) id.data[(y * bw + x) * 4 + 3] = 255;
    }
    mt.putImageData(id, 0, 0);
    s.region = { canvas: m, x: bx / k, y: by / k, w: bw / k, h: bh / k };
    return s;
  }));
}

// Hitung lubang (latar foto) untuk slot 'photo'. s.hole = { canvas, x, y, w, h } dengan
// alfa 255 = latar (kamera terlihat), 0 = orang/bingkai (tetap tampil).
// cache (opsional) = makeBgCache(work): hasil model per piksel disimpan supaya slot yang
// digeser atau diubah ukurannya tidak perlu menjalankan model lagi.
export function makeBgCache(work) {
  const map = new Float32Array(work.width * work.height); map.fill(-1);
  return { map, w: work.width, h: work.height };
}

// Wilayah slot kotak (boleh miring) untuk slot 'photo' yang digeser atau diubah ukurannya.
export function rectRegion(s) {
  const a = (s.rot || 0) * Math.PI / 180, ca = Math.abs(Math.cos(a)), sa = Math.abs(Math.sin(a));
  const bw = s.w * ca + s.h * sa, bh = s.w * sa + s.h * ca, cx = s.x + s.w / 2, cy = s.y + s.h / 2;
  const x = cx - bw / 2, y = cy - bh / 2;
  const k = Math.min(1, 800 / Math.max(bw, bh));
  const m = canvasOf(Math.max(1, Math.round(bw * k)), Math.max(1, Math.round(bh * k))), t = m.getContext('2d');
  t.setTransform(k, 0, 0, k, 0, 0); t.translate(bw / 2, bh / 2); t.rotate(a);
  if (s.mask) t.drawImage(s.mask, -s.w / 2, -s.h / 2, s.w, s.h);
  else t.fillRect(-s.w / 2, -s.h / 2, s.w, s.h);
  return { canvas: m, x, y, w: bw, h: bh };
}

async function backgroundFor(crop, x0, y0, inReg, segmenter, cache) {
  const cw = crop.width, ch = crop.height;
  let regN = 0, covered = 0;
  if (cache) {
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
      const i = y * cw + x; if (!inReg[i]) continue; regN++;
      if (cache.map[(y0 + y) * cache.w + x0 + x] >= 0) covered++;
    }
  }
  let fresh = null;
  if (!cache || covered < regN * 0.9) {
    fresh = segmenter ? await segmenter(crop) : null;
    if (!fresh && !(cache && covered)) return null;
  }
  const out = new Float32Array(cw * ch);
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
    const i = y * cw + x, g = cache ? (y0 + y) * cache.w + x0 + x : -1;
    const cached = cache ? cache.map[g] : -1;
    if (cached >= 0) out[i] = cached;
    else if (fresh) { out[i] = fresh[i]; if (cache && inReg[i]) cache.map[g] = fresh[i]; }
    else out[i] = 0;   // belum pernah dianalisis (misalnya bingkai): tetap tampil
  }
  return out;
}

export async function prepareHoles(work, slots, segmenter, cache) {
  for (const s of slots) {
    if (s.kind !== 'photo' || s.hole || !s.region) continue;
    const r = s.region;
    const x0 = Math.max(0, Math.floor(r.x)), y0 = Math.max(0, Math.floor(r.y));
    const x1 = Math.min(work.width, Math.ceil(r.x + r.w)), y1 = Math.min(work.height, Math.ceil(r.y + r.h));
    const cw = x1 - x0, ch = y1 - y0; if (cw < 4 || ch < 4) continue;
    const crop = canvasOf(cw, ch); const ct = crop.getContext('2d'); ct.drawImage(work, -x0, -y0);
    const img = ct.getImageData(0, 0, cw, ch).data;
    // wilayah slot di resolusi penuh
    const reg = canvasOf(cw, ch); const rt = reg.getContext('2d');
    rt.imageSmoothingEnabled = false;
    rt.drawImage(r.canvas, (r.x - x0), (r.y - y0), r.w, r.h);
    const rd = rt.getImageData(0, 0, cw, ch).data;
    const inReg = new Uint8Array(cw * ch); for (let i = 0; i < cw * ch; i++) inReg[i] = rd[i * 4 + 3] > 127 ? 1 : 0;

    let bg = segmenter ? await backgroundFor(crop, x0, y0, inReg, segmenter, cache) : null;
    if (bg) bg = refineWithColor(bg, img, inReg, cw, ch);
    else bg = floodBackground(img, inReg, cw, ch);

    const out = canvasOf(cw, ch), ot = out.getContext('2d'), od = ot.createImageData(cw, ch);
    for (let i = 0; i < cw * ch; i++) {
      if (!inReg[i]) continue;
      const v = bg[i]; const a = v <= 0.35 ? 0 : v >= 0.65 ? 1 : (v - 0.35) / 0.3;
      od.data[i * 4 + 3] = Math.round(a * 255);
    }
    ot.putImageData(od, 0, 0);
    if (s.kind === 'photo' && s.region === r && !s.moved) s.hole = { canvas: out, x: x0, y: y0, w: cw, h: ch };
  }
}

// Pinggiran jendela: deretan piksel yang mulus dan panjang dianggap latar.
function perimeterSeeds(img, inReg, w, h) {
  const path = [];
  const inset = 5;
  for (let x = inset; x < w - inset; x++) path.push(inset * w + x);
  for (let y = inset; y < h - inset; y++) path.push(y * w + w - 1 - inset);
  for (let x = w - 1 - inset; x >= inset; x--) path.push((h - 1 - inset) * w + x);
  for (let y = h - 1 - inset; y >= inset; y--) path.push(y * w + inset);
  const runs = []; let cur = [];
  const diff = (a, b) => Math.max(Math.abs(img[a * 4] - img[b * 4]), Math.abs(img[a * 4 + 1] - img[b * 4 + 1]), Math.abs(img[a * 4 + 2] - img[b * 4 + 2]));
  for (let i = 0; i < path.length; i++) {
    const p = path[i];
    if (!inReg[p]) { if (cur.length) runs.push(cur); cur = []; continue; }
    if (cur.length && diff(cur[cur.length - 1], p) > 10) { runs.push(cur); cur = []; }
    cur.push(p);
  }
  if (cur.length) runs.push(cur);
  const seeds = [];
  for (const r of runs) if (r.length >= path.length * 0.06) seeds.push(...r);
  return seeds;
}

function floodBackground(img, inReg, w, h) {
  const out = new Float32Array(w * h), q = perimeterSeeds(img, inReg, w, h);
  for (const p of q) out[p] = 1;
  while (q.length) {
    const p = q.pop(), x = p % w, y = (p / w) | 0;
    for (const n of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1]) {
      if (n < 0 || out[n] || !inReg[n]) continue;
      const dd = Math.max(Math.abs(img[n * 4] - img[p * 4]), Math.abs(img[n * 4 + 1] - img[p * 4 + 1]), Math.abs(img[n * 4 + 2] - img[p * 4 + 2]));
      if (dd <= 4) { out[n] = 1; q.push(n); }
    }
  }
  return cleanMask(out, w, h);
}

// Hasil model dirapikan: piksel ragu-ragu yang warnanya menyambung mulus dengan latar ikut jadi latar.
function refineWithColor(bg, img, inReg, w, h) {
  const out = new Float32Array(bg);
  const q = [];
  for (let i = 0; i < w * h; i++) if (inReg[i] && bg[i] >= 0.9) q.push(i);
  const seen = new Uint8Array(w * h); for (const i of q) seen[i] = 1;
  while (q.length) {
    const p = q.pop(), x = p % w, y = (p / w) | 0;
    for (const n of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1]) {
      if (n < 0 || seen[n] || !inReg[n] || bg[n] < 0.15) continue;
      const dd = Math.max(Math.abs(img[n * 4] - img[p * 4]), Math.abs(img[n * 4 + 1] - img[p * 4 + 1]), Math.abs(img[n * 4 + 2] - img[p * 4 + 2]));
      if (dd <= 5) { seen[n] = 1; out[n] = Math.max(out[n], 0.9); q.push(n); }
    }
  }
  return out;
}

// Tutup lubang kecil dan buang bintik kecil.
function cleanMask(m, w, h) {
  const bin = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) bin[i] = m[i] > 0.5 ? 1 : 0;
  const r = Math.max(1, Math.round(Math.min(w, h) / 200));
  const closed = erode(dilate(bin, w, h, r), w, h, r);
  const out = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) out[i] = closed[i];
  return out;
}

// Deteksi otomatis. Urutan: area transparan, jendela foto berisi gambar, kotak hitam, lalu area polos.
export function detectSlots(an) {
  const { w, h, R, G, B, A } = an, N = w * h, minArea = N * 0.02;
  if (an.work) {
    let alphaN = 0; for (let i = 0; i < N; i++) if (A[i] < 40) alphaN++;
    if (alphaN < N * 0.02) { const win = detectWindows(an.work); if (win && win.length) return win; }
  }
  const passes = [
    { kind: 'alpha', bin: () => { const b = new Uint8Array(N); for (let i = 0; i < N; i++) b[i] = A[i] < 40 ? 1 : 0; return b; } },
    { kind: 'dark', bin: (tol) => { const b = new Uint8Array(N); for (let i = 0; i < N; i++) { if (A[i] < 40) continue; const mx = Math.max(R[i], G[i], B[i]), mn = Math.min(R[i], G[i], B[i]); const lum = 0.299 * R[i] + 0.587 * G[i] + 0.114 * B[i]; b[i] = lum < tol && mx - mn < 50 ? 1 : 0; } return b; } },
  ];
  for (const pass of passes) {
    for (const [tol, rf] of [[48, 0.012], [62, 0.022]]) {
      const r = Math.max(1, Math.round(Math.min(w, h) * rf));
      let bin = pass.bin(tol);
      bin = dilate(erode(bin, w, h, r), w, h, r);   // buka: putus garis tinta tipis dan stiker yang menempel
      const found = [];
      for (const pix of components(bin, w, h)) {
        if (pix.length < minArea) continue;
        if (borderTouch(pix, w, h) > 0.1) continue;
        const geo = refineGeo(pix, w, h, r, minArea);
        if (!geo) continue;
        found.push(rectSlotFromGeo(geo, an, pass.kind, [0, 0, 0]));
      }
      if (found.length) return sortSlots(found);
      if (pass.kind === 'alpha') break;
    }
  }
  // Area polos berwarna (putih, pink, krem, dst.)
  const visited = new Uint8Array(N), found = [];
  const step = Math.max(3, Math.round(Math.min(w, h) / 60));
  for (let y = step; y < h - step; y += step) for (let x = step; x < w - step; x += step) {
    const i = y * w + x; if (visited[i] || A[i] < 40) continue;
    const pix = flood(an, x, y, 22, visited);
    if (pix.length < N * 0.04) continue;
    if (borderTouch(pix, w, h) > 0.3) continue;
    const color = [R[i], G[i], B[i]];
    const geo = compGeometry(pix, w);
    if (rectish(geo, 0.9, pix.length)) found.push(rectSlotFromGeo(geo, an, 'color', color));
    else found.push(maskSlotFromPix(pix, an, 'color', color));
  }
  return sortSlots(found);
}

export function flood(an, sx, sy, tol, visited) {
  const { w, h, R, G, B, A } = an; const s = sy * w + sx;
  const r0 = R[s], g0 = G[s], b0 = B[s], t2 = tol * tol;
  const seen = visited || new Uint8Array(w * h);
  const out = [], q = [s]; seen[s] = 1;
  while (q.length) {
    const p = q.pop(); out.push(p);
    const x = p % w, y = (p / w) | 0;
    const nb = [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1];
    for (const n of nb) {
      if (n < 0 || seen[n] || A[n] < 40) continue;
      const dr = R[n] - r0, dg = G[n] - g0, db = B[n] - b0;
      if (dr * dr + dg * dg + db * db <= t2) { seen[n] = 1; q.push(n); }
    }
  }
  return out;
}

export function slotFromTap(an, ax, ay, tol) {
  const pix = flood(an, ax, ay, tol);
  if (pix.length < 30) return null;
  const i = ay * an.w + ax, color = [an.R[i], an.G[i], an.B[i]];
  const geo = compGeometry(pix, an.w);
  const s = rectish(geo, 0.92, pix.length) ? rectSlotFromGeo(geo, an, 'color', color) : maskSlotFromPix(pix, an, 'color', color);
  s.tol = tol; s.tap = [ax, ay];
  return s;
}

export function sortSlots(slots) {
  return slots.sort((a, b) => {
    const ay = a.y + a.h / 2, by = b.y + b.h / 2;
    if (Math.abs(ay - by) > Math.min(a.h, b.h) * 0.35) return ay - by;
    return (a.x + a.w / 2) - (b.x + b.w / 2);
  });
}

// ---------------- Overlay dengan lubang ----------------
// Bagian lubang dibuat tembus pandang; stiker yang menutupi tepi lubang tetap terlihat.
export function buildOverlay(work, slots) {
  const W = work.width, H = work.height;
  const c = canvasOf(W, H); const t = c.getContext('2d'); t.drawImage(work, 0, 0);
  const id = t.getImageData(0, 0, W, H), d = id.data;
  for (const s of slots) {
    if (s.kind === 'alpha' || s.kind === 'full') continue;
    if (s.kind === 'photo') {
      if (!s.hole) continue;
      const hd = s.hole.canvas.getContext('2d').getImageData(0, 0, s.hole.w, s.hole.h).data;
      for (let y = 0; y < s.hole.h; y++) for (let x = 0; x < s.hole.w; x++) {
        const a = hd[(y * s.hole.w + x) * 4 + 3]; if (!a) continue;
        const gx = s.hole.x + x, gy = s.hole.y + y; if (gx >= W || gy >= H) continue;
        const j = (gy * W + gx) * 4 + 3; d[j] = Math.round(d[j] * (255 - a) / 255);
      }
      continue;
    }
    const inRegion = regionTester(s, W, H);
    if (s.kind === 'manual') {
      // slot tambahan: seluruh bentuk slot jadi foto, kecuali objek yang dipilih pengguna (s.keep)
      const kx0 = Math.max(0, Math.floor(s.x)), ky0 = Math.max(0, Math.floor(s.y)), kx1 = Math.min(W - 1, Math.ceil(s.x + s.w)), ky1 = Math.min(H - 1, Math.ceil(s.y + s.h));
      const kd = s.keep ? s.keep.getContext('2d').getImageData(0, 0, s.keep.width, s.keep.height).data : null;
      const kw = s.keep ? s.keep.width : 0, kh = s.keep ? s.keep.height : 0;
      for (let y = ky0; y <= ky1; y++) for (let x = kx0; x <= kx1; x++) {
        if (!inRegion(x, y)) continue;
        if (kd) { const mx = Math.floor((x - s.x) * kw / s.w), my = Math.floor((y - s.y) * kh / s.h); if (mx >= 0 && my >= 0 && mx < kw && my < kh && kd[(my * kw + mx) * 4 + 3]) continue; }
        d[(y * W + x) * 4 + 3] = 0;
      }
      continue;
    }
    const seedColor = s.kind === 'dark' ? null : s.color;
    const tol = s.kind === 'dark' ? 0 : Math.max(26, (s.tol || 22) + 8);
    const isHole = (j) => {
      const r = d[j], g = d[j + 1], b = d[j + 2];
      if (!seedColor) { const lum = 0.299 * r + 0.587 * g + 0.114 * b; return lum < 70 && Math.max(r, g, b) - Math.min(r, g, b) < 60; }
      const dr = r - seedColor[0], dg = g - seedColor[1], db = b - seedColor[2];
      return dr * dr + dg * dg + db * db <= tol * tol;
    };
    // isi dari beberapa titik benih di dalam slot, hanya di dalam wilayah slot
    const seen = new Uint8Array(W * H); const q = [];
    const bx0 = Math.max(0, Math.floor(s.x)), by0 = Math.max(0, Math.floor(s.y));
    const bx1 = Math.min(W - 1, Math.ceil(s.x + s.w)), by1 = Math.min(H - 1, Math.ceil(s.y + s.h));
    const gs = Math.max(4, Math.round(Math.min(s.w, s.h) / 12));
    for (let y = by0 + gs; y < by1; y += gs) for (let x = bx0 + gs; x < bx1; x += gs) {
      const p = y * W + x; if (inRegion(x, y) && isHole(p * 4) && !seen[p]) { seen[p] = 1; q.push(p); }
    }
    let cleared = 0;
    while (q.length) {
      const p = q.pop(); d[p * 4 + 3] = 0; cleared++;
      const x = p % W, y = (p / W) | 0;
      for (const n of [x > 0 ? p - 1 : -1, x < W - 1 ? p + 1 : -1, y > 0 ? p - W : -1, y < H - 1 ? p + W : -1]) {
        if (n < 0 || seen[n]) continue; seen[n] = 1;
        const nx = n % W, ny = (n / W) | 0;
        if (inRegion(nx, ny) && isHole(n * 4)) q.push(n);
      }
    }
  }
  t.putImageData(id, 0, 0);
  // Mode penuh mengikuti bentuk dan rotasi slot, apa pun warna foto aslinya.
  t.globalCompositeOperation = 'destination-out';
  for (const s of slots) if (s.kind === 'full') {
    t.save();
    t.translate(s.x + s.w / 2, s.y + s.h / 2);
    t.rotate((s.rot || 0) * Math.PI / 180);
    if (s.mask) t.drawImage(s.mask, -s.w / 2, -s.h / 2, s.w, s.h);
    else t.fillRect(-s.w / 2, -s.h / 2, s.w, s.h);
    t.restore();
  }
  t.globalCompositeOperation = 'source-over';
  return c;
}

function regionTester(s, W, H) {
  if (s.type === 'mask') {
    const m = s.mask, md = m.getContext('2d').getImageData(0, 0, m.width, m.height).data;
    return (x, y) => {
      if (x < s.x || y < s.y || x >= s.x + s.w || y >= s.y + s.h) return false;
      const mx = Math.min(m.width - 1, Math.floor(((x - s.x) / s.w) * m.width)), my = Math.min(m.height - 1, Math.floor(((y - s.y) / s.h) * m.height));
      return md[(my * m.width + mx) * 4 + 3] > 0;
    };
  }
  const g = 3; // sedikit melebar
  const cx = s.x + s.w / 2, cy = s.y + s.h / 2, a = -(s.rot || 0) * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a);
  return (x, y) => {
    const dx = x - cx, dy = y - cy; const rx = dx * ca - dy * sa, ry = dx * sa + dy * ca;
    return Math.abs(rx) <= s.w / 2 + g && Math.abs(ry) <= s.h / 2 + g;
  };
}

// ---------------- Simpan / muat ----------------
export async function saveCustom(rec) {
  const slots = rec.slots.map(s => {
    const o = { type: s.type, x: s.x, y: s.y, w: s.w, h: s.h, rot: s.rot || 0, kind: s.kind, color: s.color, tol: s.tol };
    if (s.type === 'mask') o.maskData = s.mask.toDataURL('image/png');
    if (s.keep) o.keepData = s.keep.toDataURL('image/png');
    return o;
  });
  const overlay = buildOverlay(rec.work, rec.slots);
  const [imageBlob, overlayBlob] = await Promise.all([toBlob(rec.work), toBlob(overlay)]);
  const stored = { id: rec.id, name: rec.name, w: rec.work.width, h: rec.work.height, fixedBackground: !!rec.fixedBackground, slots, imageBlob, overlayBlob, created: Date.now() };
  await dbPut(stored);
  return toFrame(stored, overlay, rec.slots);
}

export async function loadCustomFrames() {
  let recs = [];
  try { recs = await dbAll(); } catch (e) { console.info('IndexedDB tidak tersedia', e); return []; }
  recs.sort((a, b) => a.created - b.created);
  const out = [];
  for (const r of recs) {
    try {
      const url = URL.createObjectURL(r.overlayBlob);
      const img = await loadImage(url); URL.revokeObjectURL(url);
      const ov = canvasOf(r.w, r.h); ov.getContext('2d').drawImage(img, 0, 0);
      const slots = [];
      for (const s of r.slots) {
        const o = { ...s };
        if (s.type === 'mask') { const mi = await loadImage(s.maskData); const m = canvasOf(mi.width, mi.height); m.getContext('2d').drawImage(mi, 0, 0); o.mask = m; }
        if (s.keepData) { const ki = await loadImage(s.keepData); const k = canvasOf(ki.width, ki.height); k.getContext('2d').drawImage(ki, 0, 0); o.keep = k; }
        slots.push(o);
      }
      out.push(toFrame(r, ov, slots));
    } catch (e) { console.info('Bingkai tersimpan rusak, dilewati', e); }
  }
  return out;
}

function toFrame(rec, overlay, slots) {
  return {
    id: rec.id, name: rec.name, category: CUSTOM_CATEGORY, custom: true,
    w: rec.w, h: rec.h, overlay, fixedBackground: !!rec.fixedBackground,
    slots: slots.map(s => ({ ...s, r: 0 })),
  };
}

export async function loadOriginal(id) {
  const recs = await dbAll(); const r = recs.find(x => x.id === id); if (!r) return null;
  const url = URL.createObjectURL(r.imageBlob); const img = await loadImage(url); URL.revokeObjectURL(url);
  const c = canvasOf(r.w, r.h); c.getContext('2d').drawImage(img, 0, 0); return c;
}

