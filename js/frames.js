// Daftar bingkai bawaan. Tambah bingkai baru cukup dengan satu entri di FRAMES.
// Setiap slot: { x, y, w, h, rot (derajat), r (sudut bulat), card (bingkai polaroid opsional) }.
import * as D from './draw.js';
import { arcadeFrames } from './arcade.js';

export const CATEGORIES = [
  'Klasik', 'Pernikahan', 'Ulang Tahun', 'Liburan & Tahun Baru', 'Wisuda',
  'Lucu & Ceria', 'Minimalis', 'Estetik',
];

const { SANS, SERIF, SCRIPT_FONT, MONO } = D;

// ---------- Pembantu tata letak ----------
function vstrip(n, o = {}) {
  const W = o.W || 600, pad = o.pad ?? 40, gap = o.gap ?? 28, top = o.top ?? pad, foot = o.foot ?? 230;
  const sw = W - pad * 2, sh = o.sh || Math.round(sw * 0.75);
  const slots = [];
  for (let i = 0; i < n; i++) slots.push({ x: pad, y: top + i * (sh + gap), w: sw, h: sh, r: o.r ?? 14 });
  return { w: W, h: top + n * sh + (n - 1) * gap + foot, slots, footY: top + n * sh + (n - 1) * gap + foot * 0.45 };
}
function hstrip(n, o = {}) {
  const pad = o.pad ?? 36, gap = o.gap ?? 24, sh = o.sh || 420, sw = o.sw || 560, foot = o.foot ?? 150;
  const W = pad * 2 + n * sw + (n - 1) * gap;
  const slots = [];
  for (let i = 0; i < n; i++) slots.push({ x: pad + i * (sw + gap), y: pad, w: sw, h: sh, r: o.r ?? 14 });
  return { w: W, h: pad + sh + foot, slots, footY: pad + sh + foot * 0.5 };
}
function grid(cols, rows, o = {}) {
  const W = o.W || 1200, pad = o.pad ?? 50, gap = o.gap ?? 28, top = o.top ?? pad, foot = o.foot ?? 220;
  const sw = (W - pad * 2 - gap * (cols - 1)) / cols, sh = o.sh || Math.round(sw * (o.ratio || 0.75));
  const slots = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++)
    slots.push({ x: pad + c * (sw + gap), y: top + r * (sh + gap), w: sw, h: sh, r: o.r ?? 16 });
  const bottom = top + rows * sh + (rows - 1) * gap;
  return { w: W, h: bottom + foot, slots, footY: bottom + foot * 0.45 };
}
function footer(y, o = {}) {
  return (ctx, W) => {
    const { title = 'Photobooth', color = '#1f2937', font = `800 ${Math.round(W * 0.07)}px ${SANS}`,
      dateColor = color, dateFont = `600 ${Math.round(W * 0.03)}px ${SANS}`, gap = W * 0.06 } = o;
    if (title) D.text(ctx, title, W / 2, y, font, color);
    D.text(ctx, o.date ?? D.todayText(), W / 2, y + (title ? gap : 0), dateFont, dateColor);
  };
}
const card = (pad, bottom, color = '#fff', extra = {}) => ({ pad, bottom, color, radius: 6, shadow: true, ...extra });

// ---------- Bingkai ----------
export const FRAMES = [];
function add(f) {
  // Warna dan ornamen strip adalah bagian kertas cetak. Desain dengan
  // latar di luar cetakan sudah merupakan komposisi utuh.
  if (f.category === 'Estetik') f.fixedBackground = true;
  FRAMES.push(f);
}

// ===== Klasik =====
{
  const L = vstrip(3);
  add({ id: 'strip3', name: 'Strip 3 foto', category: 'Klasik', ...L,
    bg: (c, W, H) => { D.fillBg(c, W, H, '#F97316'); D.roundRect(c, 14, 14, W - 28, H - 28, 26); c.fillStyle = '#FFF7ED'; c.fill(); },
    fg: footer(L.footY, { color: '#9A3412' }) });
}
{
  const L = vstrip(4, { sh: 360 });
  add({ id: 'strip4', name: 'Strip 4 foto', category: 'Klasik', ...L,
    bg: (c, W, H) => { D.fillBg(c, W, H, '#2563EB'); D.roundRect(c, 14, 14, W - 28, H - 28, 26); c.fillStyle = '#EFF6FF'; c.fill(); },
    fg: footer(L.footY, { color: '#1E3A8A' }) });
}
{
  const L = grid(2, 2);
  add({ id: 'grid2x2', name: 'Grid 2×2', category: 'Klasik', ...L,
    bg: (c, W, H) => { D.fillBg(c, W, H, '#EC4899'); D.roundRect(c, 16, 16, W - 32, H - 32, 30); c.fillStyle = '#FDF2F8'; c.fill(); },
    fg: footer(L.footY, { color: '#9D174D' }) });
}
{
  const L = grid(2, 3, { ratio: 0.8 });
  add({ id: 'grid2x3', name: 'Grid 2×3', category: 'Klasik', ...L,
    bg: (c, W, H) => { D.fillBg(c, W, H, '#0F766E'); D.roundRect(c, 16, 16, W - 32, H - 32, 30); c.fillStyle = '#F0FDFA'; c.fill(); },
    fg: footer(L.footY, { color: '#115E59' }) });
}
add({ id: 'polaroid', name: 'Polaroid', category: 'Klasik', w: 1000, h: 1200,
  slots: [{ x: 80, y: 80, w: 840, h: 840, r: 4 }],
  bg: (c, W, H) => { D.fillBg(c, W, H, '#fff'); c.strokeStyle = '#E5E7EB'; c.lineWidth = 6; c.strokeRect(3, 3, W - 6, H - 6); },
  fg: (c, W) => { D.text(c, 'Photobooth', W / 2, 1030, `${Math.round(W * 0.075)}px ${SCRIPT_FONT}`, '#334155'); D.text(c, D.todayText(), W / 2, 1110, `600 ${Math.round(W * 0.032)}px ${SANS}`, '#64748B'); },
  frameShadow: true });
{
  const L = hstrip(3);
  add({ id: 'striph3', name: 'Strip horizontal', category: 'Klasik', ...L,
    bg: (c, W, H) => { D.fillBg(c, W, H, '#7C3AED'); D.roundRect(c, 12, 12, W - 24, H - 24, 24); c.fillStyle = '#F5F3FF'; c.fill(); },
    fg: (c, W, H) => { D.text(c, `Photobooth · ${D.todayText()}`, W / 2, L.footY, `800 ${Math.round(H * 0.07)}px ${SANS}`, '#5B21B6'); } });
}

// ===== Pernikahan =====
{
  const L = vstrip(3, { pad: 70, top: 110, foot: 300 });
  add({ id: 'emas-klasik', name: 'Emas Klasik', category: 'Pernikahan', ...L, slotFill: '#F5EBDD',
    bg: (c, W, H) => {
      D.fillBg(c, W, H, '#FBF6EC');
      c.strokeStyle = '#C9A24D'; c.lineWidth = 5; c.strokeRect(24, 24, W - 48, H - 48);
      c.lineWidth = 2; c.strokeRect(38, 38, W - 76, H - 76);
      [[48, 48], [W - 48, 48], [48, H - 48], [W - 48, H - 48]].forEach(([x, y]) => D.heart(c, x, y + 6, 22, '#C9A24D'));
      D.text(c, '♡', W / 2, 70, `${40}px ${SERIF}`, '#C9A24D');
    },
    fg: (c, W) => {
      const y = L.footY - 40;
      c.strokeStyle = '#C9A24D'; c.lineWidth = 2;
      c.beginPath(); c.moveTo(W * 0.2, y); c.lineTo(W * 0.42, y); c.moveTo(W * 0.58, y); c.lineTo(W * 0.8, y); c.stroke();
      D.heart(c, W / 2, y + 6, 22, '#C9A24D');
      D.text(c, 'Photobooth', W / 2, y + 70, `italic 600 ${Math.round(W * 0.075)}px ${SERIF}`, '#8B6B2E');
      D.text(c, D.todayText(), W / 2, y + 120, `${Math.round(W * 0.032)}px ${SERIF}`, '#8B6B2E');
    } });
}
add({ id: 'kolase-romantis', name: 'Kolase Romantis', category: 'Pernikahan', w: 1200, h: 1500, slotFill: '#F3E8E2',
  slots: [{ x: 70, y: 90, w: 1060, h: 700, r: 18 }, { x: 70, y: 830, w: 515, h: 400, r: 18 }, { x: 615, y: 830, w: 515, h: 400, r: 18 }],
  bg: (c, W, H) => { D.fillBg(c, W, H, ['#FFF1F2', '#FDE7D8']); c.strokeStyle = '#E8B4B8'; c.lineWidth = 6; D.roundRect(c, 28, 28, W - 56, H - 56, 34); c.stroke(); },
  fg: (c, W) => {
    D.heart(c, 1100, 120, 60, '#E11D48');
    D.heart(c, 120, 800, 34, '#FB7185');
    D.text(c, 'Selamanya', W / 2, 1320, `${Math.round(W * 0.07)}px ${SCRIPT_FONT}`, '#9F1239');
    D.text(c, `Photobooth · ${D.todayText()}`, W / 2, 1410, `600 ${Math.round(W * 0.028)}px ${SERIF}`, '#9F1239');
  } });
add({ id: 'cinta-pink', name: 'Cinta Merah Muda', category: 'Pernikahan', w: 800, h: 1500, slotFill: '#FCE7F3',
  slots: [{ x: 70, y: 90, w: 660, h: 560, r: 280 > 0 ? 24 : 0 }, { x: 70, y: 690, w: 660, h: 560, r: 24 }],
  bg: (c, W, H) => {
    D.fillBg(c, W, H, '#FBCFE8');
    const r = D.rng(7);
    for (let i = 0; i < 40; i++) D.heart(c, r() * W, r() * H, 14 + r() * 26, `rgba(236,72,153,${0.15 + r() * 0.3})`);
  },
  fg: footer(1340, { color: '#9D174D', font: `${Math.round(800 * 0.08)}px ${SCRIPT_FONT}`, dateFont: `700 ${24}px ${SANS}`, gap: 56 }) });

// ===== Ulang Tahun =====
{
  const L = grid(2, 2, { top: 170, foot: 230 });
  add({ id: 'konfeti', name: 'Konfeti', category: 'Ulang Tahun', ...L,
    bg: (c, W, H) => {
      const g = c.createLinearGradient(0, 0, W, 0);
      ['#EF4444', '#F59E0B', '#EAB308', '#22C55E', '#3B82F6', '#A855F7'].forEach((col, i) => g.addColorStop(i / 5, col));
      c.fillStyle = g; c.fillRect(0, 0, W, H);
      D.roundRect(c, 20, 20, W - 40, H - 40, 30); c.fillStyle = '#FFFBEB'; c.fill();
      D.confetti(c, W, H, 140, ['#EF4444', '#F59E0B', '#22C55E', '#3B82F6', '#A855F7', '#EC4899'], 11, 18);
      D.text(c, 'Selamat Ulang Tahun!', W / 2, 100, `900 ${Math.round(W * 0.06)}px ${SANS}`, '#DB2777');
    },
    fg: footer(L.footY, { color: '#7C2D12' }) });
}
add({ id: 'pesta-balon', name: 'Pesta Balon', category: 'Ulang Tahun', w: 800, h: 1920, slotFill: '#E0F2FE',
  slots: vstrip(3, { W: 800, pad: 90, top: 200 }).slots,
  bg: (c, W, H) => {
    D.fillBg(c, W, H, ['#E0F7FF', '#FFF0F6']);
    [[70, 90, '#EF4444'], [160, 60, '#F59E0B'], [W - 80, 80, '#3B82F6'], [W - 170, 50, '#22C55E'], [60, H - 330, '#A855F7'], [W - 60, H - 360, '#EC4899']]
      .forEach(([x, y, col]) => D.balloon(c, x, y, 44, col));
  },
  fg: footer(1760, { color: '#BE185D', title: 'Yay, Pesta!' }) });
add({ id: 'polaroid-miring', name: 'Polaroid Miring', category: 'Ulang Tahun', w: 1000, h: 1250, fixedBackground: true,
  slots: [{ x: 150, y: 170, w: 700, h: 700, rot: -6, r: 2, card: card(40, 170, '#fff') }],
  bg: (c, W, H) => { D.fillBg(c, W, H, '#FDE68A'); D.dots(c, W, H, 70, 10, '#F59E0B'); },
  fg: (c, W) => {
    c.save(); c.translate(500, 1010); c.rotate(-6 * Math.PI / 180);
    D.text(c, 'Hari Spesial!', 0, 0, `${70}px ${SCRIPT_FONT}`, '#B45309'); c.restore();
    D.text(c, `Photobooth · ${D.todayText()}`, W / 2, 1180, `700 ${30}px ${SANS}`, '#92400E');
    D.tape(c, 500, 150, 220, 56, -0.08, 'rgba(244,114,182,.85)');
  } });

// ===== Liburan & Tahun Baru =====
{
  const L = grid(2, 2, { top: 170, foot: 240 });
  add({ id: 'tahun-baru', name: 'Tahun Baru', category: 'Liburan & Tahun Baru', ...L, slotFill: '#1E293B', numColor: '#64748B',
    bg: (c, W, H) => {
      D.fillBg(c, W, H, ['#0B1736', '#1E1B4B']);
      const r = D.rng(3);
      for (let i = 0; i < 90; i++) D.sparkle(c, r() * W, r() * H, 4 + r() * 14, `rgba(253,224,71,${0.4 + r() * 0.6})`);
      D.text(c, 'Selamat Tahun Baru', W / 2, 100, `900 ${Math.round(W * 0.06)}px ${SERIF}`, '#FDE047');
    },
    fg: footer(L.footY, { color: '#FDE68A' }) });
}
add({ id: 'natal', name: 'Natal Bersalju', category: 'Liburan & Tahun Baru', w: 640, h: 1650, slotFill: '#E2E8F0',
  slots: vstrip(3, { W: 640, pad: 60, top: 150 }).slots,
  bg: (c, W, H) => {
    D.fillBg(c, W, H, ['#14532D', '#166534']);
    const r = D.rng(21);
    for (let i = 0; i < 45; i++) D.snowflake(c, r() * W, r() * H, 8 + r() * 16, 'rgba(255,255,255,.75)');
    c.fillStyle = '#B91C1C'; c.fillRect(0, 0, W, 26); c.fillRect(0, H - 26, W, 26);
    D.text(c, 'Selamat Natal', W / 2, 85, `${56}px ${SCRIPT_FONT}`, '#FEF3C7');
  },
  fg: footer(1500, { color: '#FEF3C7' }) });
add({ id: 'pantai', name: 'Pantai Tropis', category: 'Liburan & Tahun Baru', w: 700, h: 1700, slotFill: '#E0F2FE',
  slots: vstrip(3, { W: 700, pad: 70, top: 220 }).slots,
  bg: (c, W, H) => {
    D.fillBg(c, W, H, ['#38BDF8', '#FDE68A']);
    c.fillStyle = '#FACC15'; c.beginPath(); c.arc(W - 110, 110, 70, 0, Math.PI * 2); c.fill();
    c.strokeStyle = '#FACC15'; c.lineWidth = 6;
    for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; c.beginPath(); c.moveTo(W - 110 + Math.cos(a) * 85, 110 + Math.sin(a) * 85); c.lineTo(W - 110 + Math.cos(a) * 110, 110 + Math.sin(a) * 110); c.stroke(); }
    for (let k = 0; k < 3; k++) {
      c.fillStyle = ['#0EA5E9', '#38BDF8', '#7DD3FC'][k];
      c.beginPath(); c.moveTo(0, H - 220 + k * 50);
      for (let x = 0; x <= W; x += 20) c.lineTo(x, H - 220 + k * 50 + Math.sin(x / 50 + k) * 14);
      c.lineTo(W, H); c.lineTo(0, H); c.fill();
    }
    D.text(c, 'Liburan!', 60, 110, `${76}px ${SCRIPT_FONT}`, '#fff', 'left');
  },
  fg: footer(1610, { color: '#fff' }) });
add({ id: 'lebaran', name: 'Lebaran', category: 'Liburan & Tahun Baru', w: 680, h: 1700, slotFill: '#ECFDF5',
  slots: vstrip(3, { W: 680, pad: 70, top: 210 }).slots,
  bg: (c, W, H) => {
    D.fillBg(c, W, H, ['#065F46', '#047857']);
    c.fillStyle = '#FDE68A'; c.beginPath(); c.arc(110, 110, 60, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#065F46'; c.beginPath(); c.arc(135, 95, 55, 0, Math.PI * 2); c.fill();
    D.star(c, 200, 70, 16, '#FDE68A');
    const ketupat = (x, y, s) => {
      c.save(); c.translate(x, y); c.rotate(Math.PI / 4);
      c.fillStyle = '#A3E635'; c.fillRect(-s / 2, -s / 2, s, s);
      c.strokeStyle = '#3F6212'; c.lineWidth = 3;
      for (let i = 1; i < 4; i++) { c.beginPath(); c.moveTo(-s / 2 + (s * i) / 4, -s / 2); c.lineTo(-s / 2 + (s * i) / 4, s / 2); c.moveTo(-s / 2, -s / 2 + (s * i) / 4); c.lineTo(s / 2, -s / 2 + (s * i) / 4); c.stroke(); }
      c.restore();
      c.strokeStyle = '#FDE68A'; c.lineWidth = 3; c.beginPath(); c.moveTo(x, y - s * 0.7); c.lineTo(x, y - s * 1.6); c.stroke();
    };
    ketupat(W - 90, 160, 60); ketupat(W - 190, 130, 44); ketupat(70, H - 220, 50);
    D.text(c, 'Selamat Idul Fitri', W / 2 + 60, 160, `${44}px ${SCRIPT_FONT}`, '#FEF3C7');
  },
  fg: footer(1560, { color: '#FEF3C7', title: 'Mohon Maaf Lahir & Batin', font: `700 ${34}px ${SERIF}` }) });
{
  const L = grid(2, 2, { W: 1100, top: 190, foot: 250 });
  add({ id: 'imlek', name: 'Imlek', category: 'Liburan & Tahun Baru', ...L, slotFill: '#FEE2E2',
    bg: (c, W, H) => {
      D.fillBg(c, W, H, '#B91C1C');
      c.strokeStyle = 'rgba(250,204,21,.35)'; c.lineWidth = 3;
      for (let y = 40; y < H; y += 80) for (let x = 40; x < W; x += 80) { c.beginPath(); c.arc(x, y, 22, 0, Math.PI * 2); c.stroke(); c.strokeRect(x - 7, y - 7, 14, 14); }
      const lantern = (x, y, s) => {
        c.strokeStyle = '#FACC15'; c.lineWidth = 3; c.beginPath(); c.moveTo(x, 0); c.lineTo(x, y - s); c.stroke();
        c.fillStyle = '#DC2626'; c.beginPath(); c.ellipse(x, y, s * 0.9, s, 0, 0, Math.PI * 2); c.fill();
        c.strokeStyle = '#FACC15'; c.lineWidth = 3; c.stroke();
        c.fillStyle = '#FACC15'; c.fillRect(x - s * 0.4, y - s - 8, s * 0.8, 14); c.fillRect(x - s * 0.4, y + s - 6, s * 0.8, 14);
        c.beginPath(); c.moveTo(x, y + s + 8); c.lineTo(x, y + s + 50); c.stroke();
      };
      lantern(110, 110, 55); lantern(W - 110, 110, 55);
      D.text(c, 'Gong Xi Fa Cai', W / 2, 105, `900 ${70}px ${SERIF}`, '#FACC15');
    },
    fg: footer(L.footY, { color: '#FEF3C7' }) });
}

// ===== Wisuda =====
add({ id: 'toga', name: 'Toga Navy', category: 'Wisuda', w: 680, h: 1720, slotFill: '#E2E8F0',
  slots: vstrip(3, { W: 680, pad: 70, top: 240 }).slots,
  bg: (c, W, H) => {
    D.fillBg(c, W, H, '#1E3A8A');
    c.strokeStyle = '#FBBF24'; c.lineWidth = 6; c.strokeRect(22, 22, W - 44, H - 44);
    // topi toga
    const x = W / 2, y = 110;
    c.fillStyle = '#0F172A';
    c.beginPath(); c.moveTo(x - 120, y); c.lineTo(x, y - 50); c.lineTo(x + 120, y); c.lineTo(x, y + 50); c.closePath(); c.fill();
    c.fillRect(x - 60, y + 20, 120, 45);
    c.strokeStyle = '#FBBF24'; c.lineWidth = 5; c.beginPath(); c.moveTo(x, y); c.lineTo(x + 95, y + 25); c.lineTo(x + 95, y + 85); c.stroke();
    c.fillStyle = '#FBBF24'; c.beginPath(); c.arc(x + 95, y + 92, 10, 0, Math.PI * 2); c.fill();
    D.text(c, 'Selamat Wisuda!', W / 2, 205, `900 ${44}px ${SERIF}`, '#FDE68A');
  },
  fg: footer(1590, { color: '#FDE68A', title: 'Class of ' + new Date().getFullYear(), font: `800 ${40}px ${SERIF}` }) });
add({ id: 'kolase-wisuda', name: 'Kolase Wisuda', category: 'Wisuda', w: 1200, h: 1500, slotFill: '#E2E8F0',
  slots: [{ x: 70, y: 220, w: 640, h: 900, r: 12 }, { x: 750, y: 220, w: 380, h: 430, r: 12 }, { x: 750, y: 690, w: 380, h: 430, r: 12 }],
  bg: (c, W, H) => {
    D.fillBg(c, W, H, ['#0F172A', '#1E3A8A']);
    c.fillStyle = '#FBBF24'; c.fillRect(0, 150, W, 8); c.fillRect(0, 1170, W, 8);
    D.text(c, 'SELAMAT WISUDA', W / 2, 90, `900 ${78}px ${SERIF}`, '#FBBF24');
    const r = D.rng(9); for (let i = 0; i < 26; i++) D.star(c, r() * W, 1200 + r() * 280, 6 + r() * 12, 'rgba(251,191,36,.7)');
  },
  fg: footer(1290, { color: '#FDE68A', title: 'Langkah Baru Dimulai', font: `italic 700 ${54}px ${SERIF}` }) });

// ===== Lucu & Ceria =====
// Lubang di strip kiri miring 2°. Tepi slot sedikit masuk ke bawah PNG
// agar tidak muncul garis putih saat kamera, pratinjau dan unduhan diskalakan.
add({ id: 'spider-man-brand-new-day', name: 'Spider-Man Brand New Day', category: 'Lucu & Ceria',
  w: 1350, h: 2400, artwork: 'icons/frame-spider-man-brand-new-day.png', fixedBackground: true,
  slotFill: '#132849', numColor: '#d7e7ff',
  slots: [
    { x: 201, y: 305, w: 456, h: 383, rot: 2 },
    { x: 188, y: 692, w: 456, h: 362, rot: 2 },
    { x: 175, y: 1057, w: 456, h: 370, rot: 2 },
    { x: 162, y: 1431, w: 456, h: 376, rot: 2 },
  ] });
arcadeFrames.forEach(add);
{
  const L = grid(2, 2, { top: 160, foot: 230, r: 6 });
  add({ id: 'komik-pop', name: 'Komik Pop', category: 'Lucu & Ceria', ...L, slotFill: '#FEF9C3',
    slots: L.slots.map(s => ({ ...s, stroke: '#111', strokeW: 8 })),
    bg: (c, W, H) => { D.fillBg(c, W, H, '#FACC15'); D.halftone(c, W, H, 28, 'rgba(239,68,68,.55)', 9); },
    fg: (c, W) => {
      D.burst(c, 150, 90, 95, '#EF4444', '#111');
      D.text(c, 'WOW!', 150, 92, `900 ${54}px ${SANS}`, '#fff');
      D.bubble(c, W - 380, 30, 320, 110, 'Cheese!', { tail: 'br' });
      D.text(c, `Photobooth · ${D.todayText()}`, W / 2, L.footY + 10, `900 ${46}px ${SANS}`, '#111');
    } });
}
add({ id: 'retro80', name: 'Retro 80an', category: 'Lucu & Ceria', w: 700, h: 1720, slotFill: '#312E81', numColor: '#A5B4FC',
  slots: vstrip(3, { W: 700, pad: 70, top: 200 }).slots,
  bg: (c, W, H) => {
    D.fillBg(c, W, H, ['#2E1065', '#F472B6']);
    c.fillStyle = '#FDBA74'; c.beginPath(); c.arc(W / 2, H - 200, 180, Math.PI, 0); c.fill();
    c.fillStyle = '#2E1065'; for (let i = 0; i < 6; i++) c.fillRect(W / 2 - 180, H - 230 + i * 18, 360, 6);
    c.strokeStyle = 'rgba(34,211,238,.8)'; c.lineWidth = 3;
    for (let i = 0; i < 10; i++) { c.beginPath(); c.moveTo(0, H - 200 + i * 22); c.lineTo(W, H - 200 + i * 22); c.stroke(); }
    for (let i = -8; i <= 8; i++) { c.beginPath(); c.moveTo(W / 2 + i * 20, H - 200); c.lineTo(W / 2 + i * 120, H); c.stroke(); }
    D.text(c, 'RETRO VIBES', W / 2, 110, `italic 900 ${66}px ${SANS}`, '#FDE047');
  },
  fg: footer(1600, { color: '#fff' }) });
{
  const L = vstrip(4, { sh: 360, top: 60 });
  add({ id: 'polkadot', name: 'Polkadot', category: 'Lucu & Ceria', ...L, slotFill: '#fff',
    bg: (c, W, H) => { D.fillBg(c, W, H, '#FDE047'); D.dots(c, W, H, 60, 14, '#fff'); },
    fg: footer(L.footY, { color: '#A16207' }) });
}

// ===== Minimalis =====
{
  const L = vstrip(3, { pad: 50, foot: 220, r: 0 });
  add({ id: 'putih', name: 'Putih Bersih', category: 'Minimalis', ...L, slotFill: '#E5E7EB',
    bg: (c, W, H) => { D.fillBg(c, W, H, '#fff'); c.strokeStyle = '#E5E7EB'; c.lineWidth = 8; c.strokeRect(4, 4, W - 8, H - 8); },
    fg: footer(L.footY, { color: '#111827', font: `300 ${46}px ${SANS}`, dateFont: `500 ${20}px ${SANS}`, dateColor: '#6B7280' }) });
}
{
  const L = grid(2, 2, { r: 22 });
  add({ id: 'pastel', name: 'Pastel Lembut', category: 'Minimalis', ...L, slotFill: '#F3E8FF',
    bg: (c, W, H) => { D.fillBg(c, W, H, ['#FDF4FF', '#E0F2FE', 'h']); c.fillStyle = 'rgba(196,181,253,.35)'; c.beginPath(); c.arc(W * 0.85, H * 0.9, 220, 0, Math.PI * 2); c.fill(); c.beginPath(); c.arc(W * 0.1, H * 0.05, 160, 0, Math.PI * 2); c.fill(); },
    fg: footer(L.footY, { color: '#6D28D9', font: `600 ${70}px ${SANS}` }) });
}
{
  const L = vstrip(3, { W: 560, pad: 90, foot: 200, r: 0, gap: 30 });
  add({ id: 'film-bw', name: 'Film Hitam Putih', category: 'Minimalis', ...L, slotFill: '#262626', numColor: '#525252', grayscale: true,
    bg: (c, W, H) => {
      D.fillBg(c, W, H, '#111');
      c.fillStyle = '#f5f5f5';
      for (let y = 20; y < H - 20; y += 44) { D.roundRect(c, 24, y, 30, 22, 4); c.fill(); D.roundRect(c, W - 54, y, 30, 22, 4); c.fill(); }
    },
    fg: footer(L.footY, { color: '#f5f5f5', font: `800 ${40}px ${SANS}`, dateFont: `500 ${20}px ${MONO}` }) });
}

// ===== Estetik (format story 9:16) =====
const SW = 1080, SH = 1920;
add({ id: 'piringan-hitam', name: 'Piringan Hitam', category: 'Estetik', w: SW, h: SH, slotFill: '#1f1f1f', numColor: '#666',
  slots: [
    { x: 330, y: 130, w: 520, h: 520, rot: -8, r: 2, card: card(36, 120) },
    { x: 520, y: 720, w: 500, h: 500, rot: 12, r: 2, card: card(36, 120) },
    { x: 330, y: 1300, w: 520, h: 520, rot: -6, r: 2, card: card(36, 120) },
  ],
  bg: (c, W, H) => {
    D.fillBg(c, W, H, '#fafafa');
    const cx = 60, cy = 980, R = 900;
    c.fillStyle = '#0d0d0d'; c.beginPath(); c.arc(cx, cy, R, 0, Math.PI * 2); c.fill();
    c.strokeStyle = 'rgba(255,255,255,.06)'; c.lineWidth = 2;
    for (let r = 340; r < R - 10; r += 14) { c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.stroke(); }
    c.strokeStyle = 'rgba(255,255,255,.18)'; c.lineWidth = 30;
    c.beginPath(); c.arc(cx, cy, R * 0.7, -0.9, -0.5); c.stroke();
    c.beginPath(); c.arc(cx, cy, R * 0.55, 0.6, 0.85); c.stroke();
    c.fillStyle = '#e9e7e1'; c.beginPath(); c.arc(cx, cy, 300, 0, Math.PI * 2); c.fill();
    c.strokeStyle = '#999'; c.lineWidth = 3; c.strokeRect(cx - 300, cy - 120, 360, 240);
    c.save(); c.translate(cx + 200, cy); c.rotate(Math.PI / 2); D.text(c, 'STEREO', 0, 0, `800 ${42}px ${SANS}`, '#555'); c.restore();
  },
  fg: (c) => {
    c.save(); c.translate(590, 1740); c.rotate(-6 * Math.PI / 180);
    D.text(c, `${D.todayText()}`, 0, 0, `${40}px ${SCRIPT_FONT}`, '#475569'); c.restore();
  } });

add({ id: 'doodle-pop', name: 'Doodle Pop', category: 'Estetik', w: SW, h: SH, slotFill: '#9ca3af', numColor: '#e5e7eb',
  slots: (() => {
    const s = []; const x0 = 140, y0 = 380, w = 370, h = 400, gx = 60, gy = 34;
    for (let r = 0; r < 3; r++) for (let col = 0; col < 2; col++) s.push({ x: x0 + col * (w + gx), y: y0 + r * (h + gy), w, h, r: 0 });
    return s;
  })(),
  bg: (c, W, H) => {
    D.fillBg(c, W, H, '#f3f4f6');
    ['#16a34a', '#dc2626', '#facc15', '#3b82f6'].forEach((col, i) => { c.fillStyle = col; c.beginPath(); c.arc(W / 2 - 105 + i * 70, 130, 34, 0, Math.PI * 2); c.fill(); });
    c.fillStyle = '#121212'; c.fillRect(100, 240, W - 200, H - 340);
    // pita catur di tengah
    for (let i = 0; i < 8; i++) for (let j = 0; j < 2; j++) { c.fillStyle = (i + j) % 2 ? '#fff' : '#121212'; c.fillRect(W / 2 - 24 + j * 24, 880 + i * 24, 24, 24); }
  },
  fg: (c, W) => {
    D.text(c, 'yay!', 260, 320, `900 ${110}px ${SANS}`, '#fff');
    D.tape(c, 360, 420, 330, 60, -0.12, '#16a34a', 'HAPPY DAY', '#111');
    D.sparkle(c, 560, 300, 30, '#fff'); D.sparkle(c, 960, 520, 40, '#fff');
    c.strokeStyle = '#fff'; c.lineWidth = 14; c.lineCap = 'round'; c.beginPath(); c.moveTo(620, 640); c.lineTo(760, 480); c.stroke(); D.star(c, 775, 465, 40, '#fff', 4, 0.3);
    D.squiggle(c, 70, 850, 120, 22, '#facc15', 10, 4);
    for (let i = 0; i < 5; i++) D.star(c, 240 + i * 55, 1170, 22, '#dc2626');
    D.zigzag(c, 360, 1260, 220, 30, '#fff', 8);
    D.text(c, 'smile!', 860, 1240, `italic 900 ${70}px ${SANS}`, '#fff');
    D.tape(c, 850, 1320, 340, 54, 0.1, '#16a34a', D.todayText(), '#111', `800 ${26}px ${SANS}`);
    D.heart(c, 700, 1600, 50, '#facc15');
    D.tape(c, 820, 1690, 340, 80, 0, '#dc2626', 'BEST MOMENT', '#fff', `800 ${36}px ${SANS}`);
    D.burst(c, 230, 1530, 60, '#fff', null, 8);
    D.squiggle(c, W - 160, 300, 120, 18, '#3b82f6', 8, 3);
  } });

add({ id: 'komik-merah', name: 'Komik Merah', category: 'Estetik', w: SW, h: SH, slotFill: '#111', numColor: '#555',
  slots: [
    { x: 560, y: 230, w: 400, h: 420, rot: 4, r: 0, card: card(30, 100, '#fff', { heart: '#dc2626' }) },
    { x: 110, y: 640, w: 400, h: 420, rot: -5, r: 0, card: card(30, 100, '#fff', { heart: '#dc2626' }) },
    { x: 560, y: 1150, w: 400, h: 420, rot: 3, r: 0, card: card(30, 100, '#fff', { heart: '#dc2626' }) },
  ],
  bg: (c, W, H) => { D.comicPage(c, W, H, 4); D.web(c, 0, 0, 380, '#b91c1c', 0, Math.PI / 2, 5, 7, 6); },
  fg: (c) => {
    D.bubble(c, 120, 1180, 330, 140, 'WOW!');
    D.bubble(c, 120, 260, 300, 120, 'CLICK!', { tail: 'br' });
    D.burst(c, 300, 1650, 120, '#dc2626', '#111'); D.text(c, 'SMILE!', 300, 1652, `900 ${48}px ${SANS}`, '#fff');
    D.spider(c, 860, 1700, 120, '#b91c1c');
  } });

add({ id: 'komik-polaroid', name: 'Komik Polaroid', category: 'Estetik', w: SW, h: SH, slotFill: '#111', numColor: '#555',
  slots: [{ x: 160, y: 420, w: 760, h: 820, r: 0, card: card(60, 220, '#8f1d22') }],
  bg: (c, W, H) => { D.comicPage(c, W, H, 12, { paper: '#d9d4c7' }); c.fillStyle = 'rgba(0,0,0,.35)'; c.fillRect(0, 0, W, H); },
  fg: (c, W) => {
    D.spider(c, 180, 360, 200, '#7f1d1d');
    D.web(c, 120, 1460, 260, '#7f1d1d', -Math.PI, Math.PI, 5, 11, 5);
    D.text(c, 'Photobooth', W / 2, 1360, `${86}px ${SCRIPT_FONT}`, '#fde68a');
    D.text(c, D.todayText(), W / 2, 1430, `700 ${32}px ${SANS}`, '#fde68a');
    D.burst(c, 860, 1640, 150, '#fde047', '#111'); D.text(c, 'CHEESE!', 860, 1642, `900 ${54}px ${SANS}`, '#b91c1c');
  } });

add({ id: 'boarding-pass', name: 'Boarding Pass', category: 'Estetik', w: SW, h: SH, slotFill: '#2a2220', numColor: '#6b5f5a',
  slots: [
    { x: 60, y: 620, w: 520, h: 780, rot: -4, r: 0, card: card(50, 160, '#f8f8f8') },
    { x: 560, y: 560, w: 470, h: 700, rot: 3, r: 0, card: card(50, 160, '#d4d4d4') },
  ],
  bg: (c, W, H) => {
    D.fillBg(c, W, H, ['#3b4252', '#c08457']);
    D.cloud(c, 820, 180, 520, '#9ca3af', '#6b7280');
    D.cloud(c, 700, 1700, 900, '#9ca3af', '#6b7280');
  },
  fg: (c, W) => {
    c.save(); c.translate(430, 300); c.rotate(0.03);
    D.shadowed(c, 30, 12, 'rgba(0,0,0,.35)', () => { D.roundRect(c, -400, -190, 840, 380, 24); c.fillStyle = '#e5e7eb'; c.fill(); });
    c.fillStyle = '#2563eb'; c.fillRect(-400, -190, 840, 60);
    D.text(c, '✈ BOARDING PASS', -370, -160, `800 ${32}px ${SANS}`, '#fff', 'left');
    const f = (l, v, x, y) => { D.text(c, l, x, y, `600 ${20}px ${SANS}`, '#374151', 'left'); D.text(c, v, x, y + 34, `700 ${34}px ${SANS}`, '#111', 'left'); };
    f('FLIGHT', 'PB2026', -370, -100); f('BOARDING', '07:20', -190, -100); f('SEAT', '10B', -20, -100);
    f('FROM', 'RUMAH', -370, 0); f('TO', 'KENANGAN', -190, 0);
    f('DATE', D.todayText(), -370, 90);
    c.setLineDash([10, 8]); c.strokeStyle = '#6b7280'; c.lineWidth = 3; c.beginPath(); c.moveTo(150, -130); c.lineTo(150, 190); c.stroke(); c.setLineDash([]);
    // pesawat sederhana
    c.fillStyle = '#1f2937'; c.save(); c.translate(300, 40); c.rotate(-0.3);
    c.beginPath(); c.ellipse(0, 0, 90, 16, 0, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.moveTo(-10, 0); c.lineTo(-40, -80); c.lineTo(10, -80); c.lineTo(30, 0); c.lineTo(10, 80); c.lineTo(-40, 80); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(-70, 0); c.lineTo(-95, -36); c.lineTo(-75, -36); c.lineTo(-55, 0); c.lineTo(-75, 36); c.lineTo(-95, 36); c.closePath(); c.fill();
    c.restore(); c.restore();
    D.cloud(c, 820, 1440, 480, '#d1d5db', '#9ca3af');
    D.text(c, 'bon voyage', W / 2, 1830, `${64}px ${SCRIPT_FONT}`, '#fff');
  } });

add({ id: 'kenangan', name: 'Kenangan', category: 'Estetik', w: SW, h: SH, slotFill: '#1a1a1a', numColor: '#555',
  slots: [
    { x: 40, y: 500, w: 500, h: 370, rot: 1, r: 0, card: card(22, 22, '#efe6d2', { torn: true }) },
    { x: 610, y: 330, w: 420, h: 330, rot: -6, r: 0, card: card(30, 30, '#e9dcc0', { torn: true }) },
    { x: 60, y: 960, w: 470, h: 520, rot: -4, r: 0, card: card(30, 30, '#efe6d2', { torn: true }) },
    { x: 540, y: 820, w: 430, h: 470, rot: 2, r: 0, card: card(30, 70, '#ebe4d6', { torn: true }) },
  ],
  bg: (c, W, H) => {
    D.fillBg(c, W, H, '#d6b98c');
    c.strokeStyle = 'rgba(120,85,40,.18)'; c.lineWidth = 3;
    for (let y = 0; y < H; y += 9) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y + 4); c.stroke(); }
    // potongan koran
    c.save(); c.translate(260, 380); c.rotate(-0.05); c.fillStyle = '#f1efe9'; D.tornRect(c, -230, -70, 470, 140, 3, 10); c.fill();
    D.text(c, 'News·wor·thy', -200, -20, `800 ${44}px ${SERIF}`, '#222', 'left');
    c.fillStyle = '#999'; for (let i = 0; i < 3; i++) c.fillRect(-200, 15 + i * 16, 400, 6);
    c.restore();
    // garis not balok
    c.strokeStyle = 'rgba(30,30,30,.45)'; c.lineWidth = 2;
    for (let k = 0; k < 2; k++) for (let i = 0; i < 5; i++) { const y = 1500 + k * 120 + i * 14; c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }
    c.fillStyle = 'rgba(30,30,30,.7)'; [[120, 1520], [300, 1640], [760, 1515], [900, 1650]].forEach(([x, y]) => { c.beginPath(); c.ellipse(x, y, 12, 9, -0.4, 0, Math.PI * 2); c.fill(); c.fillRect(x + 9, y - 50, 3, 50); });
  },
  fg: (c, W) => {
    const letters = Array.from(D.frameLabel(c, 'kenangan', 8));
    const cols = ['#5b3a29', '#c2410c', '#b91c1c', '#1d4ed8', '#7c2d12', '#ea580c', '#365314', '#9a3412'];
    const bgs = ['#f5f0e6', '#fcd9c4', '#e9d5b7', '#dbeafe', '#f5f0e6', '#fde68a', '#e7e5e4', '#fed7aa'];
    letters.forEach((ch, i) => {
      const x = 90 + (8 - letters.length) * 57.5 + i * 115, y = 170;
      c.save(); c.translate(x, y); c.rotate((i % 2 ? 1 : -1) * 0.06);
      c.fillStyle = bgs[i]; c.fillRect(-52, -80, 104, 150);
      c.font = `900 120px ${SERIF}`; c.fillStyle = cols[i]; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(ch, 0, -2, 100); c.restore();
    });
    // gulungan film
    c.fillStyle = '#0ea5e9'; D.roundRect(c, 140, 1560, 190, 110, 14); c.fill();
    D.text(c, 'ROLL35', 235, 1600, `900 ${34}px ${SANS}`, '#fff'); D.text(c, '35mm · 100 ISO', 235, 1640, `700 ${18}px ${SANS}`, '#e0f2fe');
    c.fillStyle = '#3f2a1d'; c.fillRect(190, 1670, 90, 250);
    c.fillStyle = '#d6b98c'; for (let y = 1680; y < 1920; y += 26) { c.fillRect(196, y, 12, 14); c.fillRect(262, y, 12, 14); }
    // label with love
    c.save(); c.translate(760, 1370); c.rotate(-0.05);
    D.shadowed(c, 12, 6, 'rgba(0,0,0,.35)', () => { D.roundRect(c, -150, -45, 300, 90, 16); c.fillStyle = '#d4c7a1'; c.fill(); });
    c.strokeStyle = '#8a7a52'; c.lineWidth = 4; D.roundRect(c, -140, -36, 280, 72, 12); c.stroke();
    D.text(c, 'with love', 0, 2, `${50}px ${SCRIPT_FONT}`, '#4b3f22'); c.restore();
    D.text(c, `· ${D.todayText()} ·`, W / 2, 1870, `700 ${28}px ${SERIF}`, '#3f2a1d');
  } });

add({ id: 'malam-romantis', name: 'Malam Romantis', category: 'Estetik', w: SW, h: SH, slotFill: '#1c0507', numColor: '#5a2a2e',
  slots: [
    { x: 100, y: 80, w: 430, h: 470, rot: 0, r: 0, card: card(22, 90, '#efe8d8') },
    { x: 600, y: 600, w: 410, h: 450, rot: 0, r: 0, card: card(22, 90, '#efe8d8') },
    { x: 100, y: 690, w: 400, h: 450, rot: 0, r: 0, card: card(22, 90, '#efe8d8') },
    { x: 590, y: 1250, w: 420, h: 450, rot: 0, r: 0, card: card(22, 90, '#efe8d8') },
  ],
  bg: (c, W, H) => { D.fillBg(c, W, H, '#140205'); },
  fg: (c) => {
    D.star(c, 540, 70, 60, '#efe0b9'); D.star(c, 110, 610, 70, '#dc2626'); D.star(c, 1000, 580, 60, '#dc2626');
    D.star(c, 500, 1260, 60, '#efe0b9'); D.star(c, 1010, 1820, 70, '#dc2626');
    // amplop
    c.save(); c.translate(820, 250); c.rotate(0.08);
    D.shadowed(c, 14, 6, 'rgba(0,0,0,.5)', () => { c.fillStyle = '#ece3d3'; c.fillRect(-200, -120, 400, 240); });
    c.strokeStyle = '#b8ab92'; c.lineWidth = 3; c.beginPath(); c.moveTo(-200, -120); c.lineTo(0, 30); c.lineTo(200, -120); c.stroke();
    D.heart(c, 0, 40, 60, '#b91c1c'); c.restore();
    // bekas ciuman
    c.save(); c.translate(560, 560); c.rotate(-0.2); c.fillStyle = '#b91c1c';
    c.beginPath(); c.moveTo(-110, 0); c.quadraticCurveTo(-60, -70, 0, -30); c.quadraticCurveTo(60, -70, 110, 0); c.quadraticCurveTo(50, -8, 0, 6); c.quadraticCurveTo(-50, -8, -110, 0); c.fill();
    c.beginPath(); c.moveTo(-110, 8); c.quadraticCurveTo(0, 90, 110, 8); c.quadraticCurveTo(50, 22, 0, 18); c.quadraticCurveTo(-50, 22, -110, 8); c.fill();
    c.restore();
    // hati sidik jari
    c.save(); D.heart(c, 340, 1420, 220, '#991b1b');
    c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 3;
    for (let r = 14; r < 120; r += 12) { c.beginPath(); c.ellipse(340, 1380, r, r * 1.2, 0, 0.2, Math.PI * 2 - 0.4); c.stroke(); }
    c.restore();
    D.text(c, 'with love', 300, 1780, `${70}px ${SCRIPT_FONT}`, '#efe0b9');
    D.text(c, D.todayText(), 300, 1850, `600 ${28}px ${SANS}`, '#efe0b9');
  } });

add({ id: 'laba-laba-merah', name: 'Laba-laba Merah', category: 'Estetik', w: SW, h: SH, slotFill: '#111', numColor: '#555',
  slots: [
    { x: 460, y: 200, w: 470, h: 480, rot: 5, r: 0, card: card(30, 100, '#fff', { heart: '#dc2626' }) },
    { x: 120, y: 760, w: 470, h: 480, rot: -6, r: 0, card: card(30, 100, '#fff', { heart: '#dc2626' }) },
    { x: 500, y: 1290, w: 450, h: 460, rot: 3, r: 0, card: card(30, 100, '#fff', { heart: '#dc2626' }) },
  ],
  bg: (c, W, H) => {
    D.fillBg(c, W, H, ['#1d4ed8', '#dc2626']);
    D.halftone(c, W, H, 36, 'rgba(0,0,0,.18)', 10);
    D.web(c, W / 2, H / 2, 1300, 'rgba(255,255,255,.35)', -Math.PI, Math.PI, 9, 16, 4);
  },
  fg: (c, W) => {
    c.strokeStyle = '#111'; c.lineWidth = 3; c.beginPath(); c.moveTo(220, 0); c.lineTo(220, 420); c.stroke();
    D.spider(c, 220, 470, 120, '#111');
    D.spider(c, 900, 1210, 90, '#b91c1c');
    D.bubble(c, 90, 300, 300, 120, 'THWIP!');
    D.bubble(c, 650, 1150 - 420, 280, 110, 'WOW!', { tail: 'br' });
    D.bubble(c, 120, 1330, 300, 120, 'CLICK!');
    D.burst(c, 300, 1700, 130, '#fde047', '#111'); D.text(c, 'SMILE!', 300, 1702, `900 ${50}px ${SANS}`, '#dc2626');
    D.text(c, D.todayText(), W - 60, 1880, `800 ${30}px ${SANS}`, '#fff', 'right');
  } });

export function frameById(id) { return FRAMES.find(f => f.id === id); }
