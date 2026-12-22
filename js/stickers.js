// Stiker emoji dan teks di atas bingkai. Koordinat dalam satuan bingkai (frame.w x frame.h).
// s = { kind: 'emoji'|'text', text, color, x, y (titik tengah), size (tinggi huruf), rot (radian) }

export const EMOJIS = ['❤️', '💖', '✨', '⭐', '🌸', '🎉', '👑', '😎', '😂', '🥰', '🔥', '🐰', '🍀', '🎀', '💌', '🌈'];
export const TEXT_COLORS = ['#FFFFFF', '#111827', '#F97316', '#E11D48', '#2563EB', '#16A34A', '#FACC15', '#A855F7'];
const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';

function font(s) {
  return s.kind === 'emoji' ? `${s.size}px ${EMOJI_FONT}` : `800 ${s.size}px system-ui,-apple-system,"Segoe UI",Roboto,sans-serif`;
}
function isDark(hex) {
  const n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  return 0.299 * r + 0.587 * g + 0.114 * b < 140;
}

const measureCtx = document.createElement('canvas').getContext('2d');
export function measure(s) {
  const key = s.kind + '|' + s.text + '|' + s.size;
  if (s._key !== key) {
    measureCtx.font = font(s);
    const lines = s.text.split('\n');
    s._w = Math.max(...lines.map(l => measureCtx.measureText(l).width), s.size * 0.6) + s.size * 0.2;
    s._h = s.size * 1.2 * lines.length;
    s._key = key;
  }
  return s;
}

export function drawStickers(ctx, list) {
  for (const s of list) {
    measure(s);
    ctx.save();
    ctx.translate(s.x, s.y); ctx.rotate(s.rot || 0);
    ctx.font = font(s); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const lines = s.text.split('\n'), lh = s.size * 1.2, y0 = -((lines.length - 1) * lh) / 2;
    lines.forEach((l, i) => {
      const y = y0 + i * lh;
      if (s.kind === 'text') {
        ctx.lineJoin = 'round'; ctx.lineWidth = s.size * 0.16;
        ctx.strokeStyle = isDark(s.color) ? 'rgba(255,255,255,.95)' : 'rgba(17,24,39,.85)';
        ctx.strokeText(l, 0, y);
        ctx.fillStyle = s.color;
      } else ctx.fillStyle = '#000';
      ctx.fillText(l, 0, y);
    });
    ctx.restore();
  }
}

// Titik pegangan (dalam satuan bingkai) untuk stiker terpilih.
export function handles(s, r) {
  measure(s);
  const c = Math.cos(s.rot || 0), sn = Math.sin(s.rot || 0);
  const at = (lx, ly) => ({ x: s.x + lx * c - ly * sn, y: s.y + lx * sn + ly * c });
  const hw = s._w / 2 + r * 0.4, hh = s._h / 2 + r * 0.4;
  return { del: at(-hw, -hh), scale: at(hw, hh), hw, hh };
}

export function drawStickerUi(ctx, s, lw, r) {
  const h = handles(s, r);
  ctx.save();
  ctx.translate(s.x, s.y); ctx.rotate(s.rot || 0);
  ctx.strokeStyle = '#2563EB'; ctx.lineWidth = lw; ctx.setLineDash([lw * 3, lw * 2]);
  ctx.strokeRect(-h.hw, -h.hh, h.hw * 2, h.hh * 2); ctx.setLineDash([]);
  ctx.restore();
  // hapus
  ctx.fillStyle = '#B91C1C'; ctx.beginPath(); ctx.arc(h.del.x, h.del.y, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = lw; ctx.stroke();
  const k = r * 0.4; ctx.beginPath();
  ctx.moveTo(h.del.x - k, h.del.y - k); ctx.lineTo(h.del.x + k, h.del.y + k);
  ctx.moveTo(h.del.x + k, h.del.y - k); ctx.lineTo(h.del.x - k, h.del.y + k); ctx.stroke();
  // ubah ukuran + putar
  ctx.fillStyle = '#2563EB'; ctx.beginPath(); ctx.arc(h.scale.x, h.scale.y, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#fff'; ctx.stroke();
  ctx.beginPath(); ctx.arc(h.scale.x, h.scale.y, r * 0.45, -Math.PI * 0.9, Math.PI * 0.4); ctx.stroke();
}

// Mengembalikan { index, part: 'del'|'scale'|'body' } atau null. r = jari-jari pegangan.
export function hitSticker(list, sel, px, py, r) {
  if (sel >= 0 && list[sel]) {
    const h = handles(list[sel], r);
    if (Math.hypot(px - h.del.x, py - h.del.y) <= r * 1.2) return { index: sel, part: 'del' };
    if (Math.hypot(px - h.scale.x, py - h.scale.y) <= r * 1.2) return { index: sel, part: 'scale' };
  }
  for (let i = list.length - 1; i >= 0; i--) {
    const s = measure(list[i]);
    const c = Math.cos(-(s.rot || 0)), sn = Math.sin(-(s.rot || 0));
    const dx = px - s.x, dy = py - s.y, lx = dx * c - dy * sn, ly = dx * sn + dy * c;
    if (Math.abs(lx) <= s._w / 2 + r * 0.3 && Math.abs(ly) <= s._h / 2 + r * 0.3) return { index: i, part: 'body' };
  }
  return null;
}
