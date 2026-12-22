// Filter foto. Setiap filter adalah daftar fungsi filter CSS (semuanya linear), jadi bisa dipakai
// lewat ctx.filter (Chrome, Firefox, Edge) atau sebagai matriks warna per piksel (Safari).

export const FILTERS = [
  { id: 'normal', name: 'Normal', ops: [] },
  { id: 'warm', name: 'Hangat', ops: [['sepia', 0.22], ['saturate', 1.25], ['hue-rotate', -6], ['brightness', 1.03]] },
  { id: 'cool', name: 'Dingin', ops: [['saturate', 0.9], ['hue-rotate', 14], ['contrast', 1.05], ['brightness', 1.03]] },
  { id: 'bw', name: 'Hitam putih', ops: [['grayscale', 1], ['contrast', 1.12]] },
  { id: 'vintage', name: 'Vintage', ops: [['sepia', 0.45], ['contrast', 0.88], ['saturate', 0.8], ['brightness', 1.06]] },
  // Retro: warna film tahun 70-an, hangat kemerahan dan pekat (beda dengan Vintage yang pudar)
  { id: 'retro', name: 'Retro', ops: [['sepia', 0.3], ['saturate', 1.5], ['hue-rotate', -15], ['contrast', 1.1], ['brightness', 1.02]] },
];

// f = { id, bright } ; gray = bingkai yang memang hitam putih (Film BW)
export function filterOps(f, gray) {
  const def = FILTERS.find(x => x.id === (f && f.id)) || FILTERS[0];
  const ops = def.ops.slice();
  const b = f && typeof f.bright === 'number' ? f.bright : 1;
  if (Math.abs(b - 1) > 0.005) ops.push(['brightness', b]);
  if (gray) ops.push(['grayscale', 1]);   // bingkai hitam putih tetap hitam putih
  return ops;
}

export function cssFilter(ops) {
  return ops.length ? ops.map(([n, v]) => `${n}(${n === 'hue-rotate' ? v + 'deg' : v})`).join(' ') : 'none';
}

// Matriks 4x5 (baris R,G,B; kolom r,g,b,offset) sesuai definisi Filter Effects.
function opMatrix(n, v) {
  switch (n) {
    case 'grayscale': { const s = 1 - Math.min(1, v); return [
      [0.2126 + 0.7874 * s, 0.7152 - 0.7152 * s, 0.0722 - 0.0722 * s, 0],
      [0.2126 - 0.2126 * s, 0.7152 + 0.2848 * s, 0.0722 - 0.0722 * s, 0],
      [0.2126 - 0.2126 * s, 0.7152 - 0.7152 * s, 0.0722 + 0.9278 * s, 0]]; }
    case 'sepia': { const s = 1 - Math.min(1, v); return [
      [0.393 + 0.607 * s, 0.769 - 0.769 * s, 0.189 - 0.189 * s, 0],
      [0.349 - 0.349 * s, 0.686 + 0.314 * s, 0.168 - 0.168 * s, 0],
      [0.272 - 0.272 * s, 0.534 - 0.534 * s, 0.131 + 0.869 * s, 0]]; }
    case 'saturate': return [
      [0.213 + 0.787 * v, 0.715 - 0.715 * v, 0.072 - 0.072 * v, 0],
      [0.213 - 0.213 * v, 0.715 + 0.285 * v, 0.072 - 0.072 * v, 0],
      [0.213 - 0.213 * v, 0.715 - 0.715 * v, 0.072 + 0.928 * v, 0]];
    case 'hue-rotate': { const a = v * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return [
      [0.213 + c * 0.787 - s * 0.213, 0.715 - c * 0.715 - s * 0.715, 0.072 - c * 0.072 + s * 0.928, 0],
      [0.213 - c * 0.213 + s * 0.143, 0.715 + c * 0.285 + s * 0.140, 0.072 - c * 0.072 - s * 0.283, 0],
      [0.213 - c * 0.213 - s * 0.787, 0.715 - c * 0.715 + s * 0.715, 0.072 + c * 0.928 + s * 0.072, 0]]; }
    case 'brightness': return [[v, 0, 0, 0], [0, v, 0, 0], [0, 0, v, 0]];
    case 'contrast': { const o = (0.5 - 0.5 * v) * 255; return [[v, 0, 0, o], [0, v, 0, o], [0, 0, v, o]]; }
  }
  return [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0]];
}

export function applyMatrix(imgData, ops) {
  const d = imgData.data, ms = ops.map(([n, v]) => opMatrix(n, v));
  for (let i = 0; i < d.length; i += 4) {
    let r = d[i], g = d[i + 1], b = d[i + 2];
    for (const m of ms) {
      const nr = m[0][0] * r + m[0][1] * g + m[0][2] * b + m[0][3];
      const ng = m[1][0] * r + m[1][1] * g + m[1][2] * b + m[1][3];
      const nb = m[2][0] * r + m[2][1] * g + m[2][2] * b + m[2][3];
      r = nr < 0 ? 0 : nr > 255 ? 255 : nr; g = ng < 0 ? 0 : ng > 255 ? 255 : ng; b = nb < 0 ? 0 : nb > 255 ? 255 : nb;
    }
    d[i] = r; d[i + 1] = g; d[i + 2] = b;
  }
  return imgData;
}

let ctxFilterOk = null;
export function canvasFilterSupported() {
  if (ctxFilterOk === null) {
    try {
      // gambar piksel merah dengan grayscale: kalau filter benar-benar jalan, hasilnya abu-abu
      const src = document.createElement('canvas'); src.width = src.height = 1;
      const st = src.getContext('2d'); st.fillStyle = '#f00'; st.fillRect(0, 0, 1, 1);
      const c = document.createElement('canvas'); c.width = c.height = 1;
      const t = c.getContext('2d');
      if (!('filter' in t)) ctxFilterOk = false;
      else {
        t.filter = 'grayscale(1)'; t.drawImage(src, 0, 0); t.filter = 'none';
        const d = t.getImageData(0, 0, 1, 1).data;
        ctxFilterOk = d[3] > 0 && Math.abs(d[0] - d[1]) < 12;
      }
    } catch { ctxFilterOk = false; }
  }
  return ctxFilterOk;
}