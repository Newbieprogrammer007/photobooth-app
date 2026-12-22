// Mesin arcade 8-bit. Satuan desain per mesin 364 × 1094.
import { frameLabel, roundRect, MONO } from './draw.js';

const ink = '#080f15';
const red = {
  rail: '#ffd339', edge: '#e6a535', marquee: '#c54a1e', lip: '#923114',
  wall: '#8c1020', deck: '#c52917', base: '#78170d', shade: '#50130e', ball: '#ffaf08',
};
const blue = {
  rail: '#ff4778', edge: '#ed266a', marquee: '#3294aa', lip: '#246881',
  wall: '#1965a6', deck: '#038ac6', base: '#345587', shade: '#203e65', ball: '#ffdc30',
};

function poly(c, color, ...xy) {
  c.beginPath();
  c.moveTo(xy[0], xy[1]);
  for (let i = 2; i < xy.length; i += 2) c.lineTo(xy[i], xy[i + 1]);
  c.closePath();
  c.fillStyle = color; c.fill(); c.stroke();
}
function box(c, color, x, y, w, h) {
  c.fillStyle = color; c.fillRect(x, y, w, h); c.strokeRect(x, y, w, h);
}
function oval(c, color, x, y, rx, ry) {
  c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, 2 * Math.PI);
  c.fillStyle = color; c.fill(); c.stroke();
}

// QR untuk https://newbieprogrammer007.github.io/photobooth-app/ (versi 4, koreksi M).
const qr = [
  0x1fc81f27f, 0x104439441, 0x175851d5d, 0x175e2675d, 0x175ffea5d, 0x105700d41,
  0x1fd55557f, 0x1850f00, 0x17c8c857c, 0xfbedf66d, 0x1864e9516, 0x39c9cf1e,
  0x6a5159a, 0x196a7e47, 0x1bcf708d2, 0xa1660ad4, 0x18e4687b1, 0x20543e6f,
  0x257f4c76, 0x1b8012a3c, 0xde9255b9, 0x182cb3a69, 0x1158cd1d2, 0x16be9485e,
  0x167c5d5f2, 0x1a0b315, 0x1fca29b56, 0x1058efb1c, 0x175f301fa, 0x175d27393,
  0x1758f576c, 0x104d25edc, 0x1fd67e7e2,
];
function qrLabel(c) {
  // Sesuaikan modul ke piksel utuh untuk hasil cetak yang tajam.
  const { a, d, e, f } = c.getTransform();
  const unit = a < .75 ? 1.3 * a : Math.floor(1.36 * a);
  const x = Math.round(298 * a + e - 16.5 * unit), y = Math.round(1056 * d + f - 16.5 * unit);
  c.save(); c.resetTransform();
  c.fillStyle = '#fff';
  c.fillRect(x - 4 * unit, y - 4 * unit, 41 * unit, 41 * unit);
  c.fillStyle = ink;
  qr.forEach((row, j) => {
    for (let i = 0; i < qr.length; i++) {
      if (Math.floor(row / 2 ** (32 - i)) % 2) c.fillRect(x + i * unit, y + j * unit, unit, unit);
    }
  });
  c.restore();
}

function cabinet(c, p) {
  c.strokeStyle = ink; c.lineWidth = 1.9; c.lineJoin = 'round';
  // Dasar, laci dan rel berwarna.
  box(c, p.base, 20, 1019, 324, 79);
  for (const x of [20, 330]) box(c, p.edge, x, 1019, 14, 79);
  poly(c, p.base, 1, 959, 363, 959, 344, 1019, 20, 1019);
  c.fillStyle = p.shade; c.fillRect(17, 960, 330, 16);
  poly(c, p.edge, 1, 959, 15, 959, 34, 1019, 20, 1019);
  poly(c, p.edge, 363, 959, 349, 959, 330, 1019, 344, 1019);
  qrLabel(c);

  box(c, p.wall, 20, 95, 324, 803);
  for (const x of [20, 330]) box(c, p.edge, x, 95, 14, 803);
  for (const y of [362, 630]) {
    c.beginPath(); c.moveTo(20, y); c.lineTo(344, y); c.stroke();
  }
  const shadow = c.createLinearGradient(0, 95, 0, 120);
  shadow.addColorStop(0, '#0005'); shadow.addColorStop(1, '#0000');
  c.fillStyle = shadow; c.fillRect(35, 95, 294, 25);

  // Papan nama dan sisi bawahnya.
  poly(c, p.lip, 4, 85, 360, 85, 344, 96, 20, 96);
  box(c, p.marquee, 4, 19, 356, 66);
  for (const x of [4, 346]) box(c, p.rail, x, 19, 14, 66);
  c.fillStyle = '#ffffff24'; c.fillRect(19, 20, 326, 2);

  // Panel kontrol dengan perspektif.
  poly(c, p.deck, 20, 898, 344, 898, 363, 959, 1, 959);
  poly(c, p.rail, 20, 898, 34, 898, 15, 959, 1, 959);
  poly(c, p.rail, 330, 898, 344, 898, 363, 959, 349, 959);
  poly(c, '#d9dbd9', 68, 911, 128, 911, 137, 944, 59, 944);
  oval(c, '#465656', 98, 927, 16, 6);
  oval(c, ink, 98, 926, 12, 4);
  for (const [x, y, color, side] of [[204, 916, '#266cbc', '#12406b'], [245, 935, '#ed332a', '#971722'], [280, 914, '#15913b', '#025d21']]) {
    oval(c, '#d6dede', x, y + 9, 22, 7);
    box(c, side, x - 17, y, 34, 8);
    oval(c, side, x, y + 7, 17, 5);
    oval(c, color, x, y, 18, 5.8);
  }
}

const letters = {
  B: [30,17,17,30,17,17,30], A: [4,10,10,17,31,17,17],
  H: [17,17,17,31,17,17,17], e: [0,0,14,17,31,16,15], L: [16,16,16,16,16,16,31],
  P: [30,17,17,30,16,16,16], Y: [17,17,10,4,4,4,4], U: [17,17,17,17,17,17,14],
  S: [15,16,16,14,1,1,30], E: [31,16,16,30,16,16,31], C: [15,16,16,16,16,16,15],
  K: [17,18,20,24,20,18,17],
};
function bitmapText(c, text, x, y, w, h, color, outline) {
  const dx = w / (text.length * 6 - 1), dy = h / 7;
  c.beginPath();
  [...text].forEach((ch, i) => letters[ch].forEach((row, j) => {
    for (let k = 0; k < 5; k++) {
      if (row & (16 >> k)) c.rect(x + (i * 6 + k) * dx, y + j * dy, dx + .12, dy + .12);
    }
  }));
  if (outline) { c.lineWidth = 2.9; c.strokeStyle = outline; c.stroke(); }
  c.fillStyle = color; c.fill();
}
function marquee(c, title) {
  c.save();
  c.shadowBlur = 5; c.shadowColor = '#ffcf45';
  if (title === 'BAHeLA') {
    bitmapText(c, title, 61, 29, 242, 46, '#fffbe2', '#ffd250');
  } else if (title) {
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = '900 50px ' + MONO; c.lineWidth = 3; c.strokeStyle = '#ffd250'; c.fillStyle = '#fffbe2';
    c.strokeText(title, 182, 53, 302); c.fillText(title, 182, 53, 302);
  }
  c.restore();
}

function pixels(c, rows, x, y, size, palette) {
  rows.forEach((row, j) => [...row].forEach((ch, i) => {
    if (ch === '.') return;
    c.fillStyle = palette[ch]; c.fillRect(x + size * i, y + size * j, size + .1, size + .1);
  }));
}
const heart = [
  '..###..###..', '.#rrr##rrr#.', '#rwrrrrrrrr#', '#rwrrrrrrrr#', '#rrrrrrrrrd#',
  '.#rrrrrrrd#.', '..#rrrrrd#..', '...#rrrd#...', '....#rd#....', '.....##.....',
];
const cup = [
  '..##########..', '###wyyyyyo###.', '#y#wyyyyyo#oy#', '#y#wyoyyyo#oy#', '.##wyoyyyo###.',
  '..##wyyyo##...', '....#yyo#.....', '.....#y#......', '.....#y#......', '....#yyo#.....', '...#wyyyo#....', '..#########...',
];
const palette = { '#': ink, w: '#fff8c4', r: '#ff182d', d: '#bf0814', y: '#ffc625', o: '#d48500' };

function details(c, p) {
  c.strokeStyle = ink; c.lineWidth = 2; c.lineJoin = 'round';
  if (p === red) {
    const labels = ['PLAY', 'PAUSE', 'BACK'];
    ['#43ac69', '#ffbd43', '#f22c34'].forEach((color, i) => {
      const x = 76 + i * 74;
      roundRect(c, x, 320, 64, 15, 4); c.fillStyle = color; c.fill(); c.stroke();
      c.fillStyle = '#ffffff55'; c.fillRect(x + 3, 321, 58, 1.5);
      const w = labels[i].length * 9.6;
      bitmapText(c, labels[i], x + 32 - w / 2, 323, w, 9, ink);
    });
    for (let i = 0; i < 3; i++) pixels(c, heart, 60 + i * 28, 660, 2, palette);
  } else {
    for (let i = 0; i < 7; i++) {
      const x = 74 + i * 19, rx = [7,6,4,2,4,6,7][i];
      oval(c, '#f8ab0b', x, 592, rx, 8);
      c.fillStyle = '#fff2a2'; c.fillRect(x - rx * .55, 588, 1.6, 6);
      c.fillStyle = '#bc6800'; c.fillRect(x + rx * .28, 589, 1.4, 7);
    }
    for (let i = 0; i < 2; i++) pixels(c, cup, 254 + i * 31, 657, 2, palette);
  }
  box(c, '#a7b4b0', 92, 883, 12, 45);
  c.fillStyle = '#d7e6dd'; c.fillRect(94, 897, 3, 29);
  const ball = c.createRadialGradient(92, 874, 2, 98, 882, 18);
  ball.addColorStop(0, '#fff081'); ball.addColorStop(.54, p.ball); ball.addColorStop(1, '#e68800');
  c.lineWidth = 3; oval(c, ball, 98, 882, 18, 18);
}

function arcade(id, name, colors) {
  const twin = colors.length === 2, start = twin ? 4 : 2;
  function each(c, paint) {
    colors.forEach((p, i) => {
      c.save(); c.translate(start + i * 364, 0); paint(c, p); c.restore();
    });
  }
  return {
    id, name, category: 'Lucu & Ceria', w: twin ? 736 : 368, h: 1094,
    slotFill: '#182731', numColor: '#a0b9be',
    slots: [108, 376, 644].map(y => ({ x: start + 40, y, w: 284, h: 240, r: 20 })),
    repeatX: twin ? 364 : 0,
    bg(c, w, h) {
      c.fillStyle = '#021a23'; c.fillRect(0, 0, w, h);
      const glow = c.createRadialGradient(w / 2, 0, 0, w / 2, 0, w * .56);
      glow.addColorStop(0, '#c194283d'); glow.addColorStop(1, '#c1942800');
      c.fillStyle = glow; c.fillRect(0, 0, w, h);
      each(c, cabinet);
    },
    fg(c) {
      const title = frameLabel(c, 'BAHeLA', 24);
      each(c, (ctx, p) => { marquee(ctx, title); details(ctx, p); });
    },
  };
}

export const arcadeFrames = [
  arcade('arcade-duo', 'Arcade Duo', [red, blue]),
  arcade('arcade-red', 'Arcade Merah', [red]),
  arcade('arcade-blue', 'Arcade Biru', [blue]),
];
