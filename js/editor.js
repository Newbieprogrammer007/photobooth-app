// Editor slot untuk bingkai unggahan sendiri.
import { makeAnalysis, detectSlots, slotFromTap, sortSlots, prepareHoles, makeBgCache, rectRegion, buildOverlay } from './custom-frames.js';
import { backgroundProbability } from './segment.js';

const $ = id => document.getElementById(id);
const DEG = Math.PI / 180;
const CORNERS = [[-1, -1], [1, -1], [-1, 1], [1, 1]];

export function openEditor(work, defaultName) {
  return new Promise(resolve => {
    const el = $('editor'), cv = $('editorCanvas'), ctx = cv.getContext('2d');
    const status = $('editorStatus'), tapBtn = $('edTapBtn'), addBtn = $('edAddBtn'), delBtn = $('edDelBtn');
    const detBtn = $('edDetectBtn'), tolIn = $('edTol'), rotIn = $('edRot'), nameIn = $('edName');
    const keepBtn = $('edKeepBtn'), undoBtn = $('edUndoBtn'), keepClearBtn = $('edKeepClearBtn');
    const copyBtn = $('edCopy'), pasteUndo = $('edPasteUndo'), pasteDone = $('edPasteDone');
    const fullBtn = $('edFull'), peopleBtn = $('edPeople'), allBtn = $('edApplyAll');
    let paste = null, closed = false, saving = false;
    // Objek yang tetap di depan foto: dipilih sendiri dengan mengetuk (bukan ditebak). Satu lapisan seukuran gambar.
    const WW = work.width, WH = work.height;
    let keepMask = new Uint8Array(WW * WH), undoStack = [], workPx = null;
    // Pratinjau lubang: bingkai seperti nanti tersimpan (lubang tampil kotak-kotak). Dihitung ulang setelah slot dilepas.
    let preview = null, prevTimer = 0, checker = null;
    function schedulePreview() {
      preview = null; clearTimeout(prevTimer);
      prevTimer = setTimeout(() => {
        try { preview = buildOverlay(work, finalSlots()); } catch (e) { preview = null; console.info(e); }
        draw();
      }, 200);
    }
    const an = makeAnalysis(work);
    let slots = detectSlots(an), sel = -1, mode = 'select', lastTap = -1, drag = null, holesBusy = false;
    let holesReady = Promise.resolve(), holesJobs = 0;
    const bgCache = makeBgCache(work);
    // Template berisi foto contoh: pisahkan latar foto dari orangnya (bisa beberapa detik).
    // Dijalankan berurutan; hasil model disimpan di bgCache untuk slot yang nanti digeser.
    function runHoles() {
      if (!slots.some(s => s.kind === 'photo' && !s.hole && s.region && !s.moved)) return;
      const list = slots; holesBusy = true; holesJobs++;
      holesReady = holesReady
        .then(() => !closed && list === slots && prepareHoles(work, list.slice(), backgroundProbability, bgCache))
        .catch(e => console.info('Latar foto gagal dipisahkan', e))
        .then(() => { if (--holesJobs === 0) holesBusy = false; if (!closed && !holesBusy) { schedulePreview(); setStatus(); } });
    }
    nameIn.value = defaultName;
    $('edFixedBackground').checked = false;

    // ukuran tampilan
    const dispScale = Math.min(1, 1400 / Math.max(work.width, work.height));
    cv.width = Math.round(work.width * dispScale); cv.height = Math.round(work.height * dispScale);

    function setStatus(extra) {
      const n = slots.length; $('edClearBtn').disabled = !n;
      if (paste) {
        pasteUndo.disabled = n === paste.start;
        status.textContent = `${n} slot · ${n - paste.start} ditempel` + (extra ? ' · ' + extra : '');
        return;
      }
      status.textContent = n
        ? `${n} slot ditemukan.${holesBusy && slots.some(s => s.kind === 'photo' && !s.hole) ? ' Memisahkan latar foto dari orangnya…' : ''}${extra ? ' ' + extra : ''}`
        : 'Belum ada slot yang terdeteksi. Tekan "Tambah slot" untuk menaruh kotak foto, lalu geser dan ubah ukurannya. Bisa juga "Ketuk area foto" lalu ketuk bagian polos.';
    }
    function setMode(m) {
      mode = mode === m ? 'select' : m;
      tapBtn.setAttribute('aria-pressed', String(mode === 'tap'));
      keepBtn.setAttribute('aria-pressed', String(mode === 'keep'));
      if (mode === 'tap') setStatus('Ketuk bagian polos yang mau dijadikan tempat foto.');
      else if (mode === 'keep') setStatus('Ketuk karakter di dalam slot yang harus tetap di depan foto (ketuk tiap bagian warnanya). Ketuk lagi untuk membatalkan. Atur "Kepekaan" kalau pilihan terlalu sedikit atau terlalu banyak.');
      else if (mode === 'add') setStatus('Seret di gambar untuk membuat kotak slot.');
      else setStatus();
    }
    function select(i) {
      sel = i; delBtn.disabled = sel < 0;
      const s = slots[sel];
      copyBtn.disabled = !s;
      $('edSelected').textContent = s ? 'Slot ' + (i + 1) : 'Pilih slot pada gambar';
      $('edModes').hidden = !s;
      fullBtn.setAttribute('aria-pressed', String(s?.kind === 'full'));
      peopleBtn.setAttribute('aria-pressed', String(s?.kind === 'photo'));
      allBtn.disabled = slots.length < 2 || !['full', 'photo'].includes(s?.kind);
      allBtn.textContent = 'Terapkan ke semua slot (' + slots.length + ')';
      rotIn.disabled = !s;
      rotIn.value = Math.round(s?.rot || 0);
      draw();
    }
    function setFill(kind, targets) {
      if (mode !== 'select') setMode(mode);
      lastTap = -1;
      for (const s of targets) {
        if (s.kind === kind) continue;
        s.kind = kind;
        delete s.region; delete s.hole; delete s.moved;
        if (kind === 'photo') s.region = photoRegion(s);
      }
      runHoles(); schedulePreview(); select(sel);
      setStatus(targets.length > 1 ? 'Mode diterapkan ke semua slot.' : '');
    }
    function photoRegion(s) {
      return rectRegion(s.type === 'quad' ? quadToMask(s) : s);
    }
    function startPaste() {
      const s = slots[sel];
      if (!s || drag) return;
      // Salin geometri saja. Lubang orang dihitung dari piksel di tujuan.
      const { type, w, h, rot, mask } = s;
      const shape = { type, w, h, rot, mask, kind: s.kind === 'photo' ? 'photo' : 'full' };
      if (s.pts) shape.pts = s.pts.map(([x, y]) => [x - s.x, y - s.y]);
      paste = { shape, start: slots.length, source: sel };
      lastTap = -1;
      $('edOptions').hidden = true; $('edPasteTools').hidden = false;
      setMode('paste'); select(-1);
      cv.scrollIntoView({ block: 'nearest' });
      pasteDone.focus({ preventScroll: true });
    }
    function pasteAt(p) {
      if (hit(p) >= 0) { setStatus('Slot sudah ada di sini.'); return; }
      const s = { ...paste.shape };
      s.x = p.x - s.w / 2; s.y = p.y - s.h / 2;
      if (s.pts) s.pts = s.pts.map(([x, y]) => [x + s.x, y + s.y]);
      if (s.kind === 'photo') s.region = photoRegion(s);
      slots.push(s); runHoles(); schedulePreview(); setStatus(); draw();
    }
    function undoPaste() {
      if (!paste || slots.length === paste.start) return;
      slots.pop(); schedulePreview(); setStatus(); draw();
    }
    function finishPaste() {
      const i = slots.length > paste.start ? slots.length - 1 : paste.source;
      paste = null; $('edOptions').hidden = false; $('edPasteTools').hidden = true;
      setMode('select'); select(i); copyBtn.focus({ preventScroll: true });
    }
    function draw() {
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height);
      if (preview && !drag) {
        if (!checker) { const p = document.createElement('canvas'); p.width = p.height = 16; const q = p.getContext('2d'); q.fillStyle = '#e5e7eb'; q.fillRect(0, 0, 16, 16); q.fillStyle = '#9ca3af'; q.fillRect(0, 0, 8, 8); q.fillRect(8, 8, 8, 8); checker = ctx.createPattern(p, 'repeat'); }
        ctx.fillStyle = checker; ctx.fillRect(0, 0, cv.width, cv.height);
        ctx.drawImage(preview, 0, 0, cv.width, cv.height);
      } else ctx.drawImage(work, 0, 0, cv.width, cv.height);
      ctx.setTransform(dispScale, 0, 0, dispScale, 0, 0);
      const lw = 3 / dispScale;
      slots.forEach((s, i) => {
        const on = i === sel, col = on ? '#F97316' : '#2563EB';
        if (s.kind === 'photo' && s.hole) {
          ctx.save(); ctx.globalAlpha = 0.5; ctx.drawImage(tint(s.hole.canvas, col), s.hole.x, s.hole.y, s.hole.w, s.hole.h); ctx.restore();
        }
        if (s.type === 'quad') {
          ctx.beginPath(); s.pts.forEach(([x, y], k) => k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath();
          if (!preview || drag) { ctx.fillStyle = on ? 'rgba(249,115,22,.28)' : 'rgba(37,99,235,.28)'; ctx.fill(); }
          ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.stroke();
          if (on) for (const [x, y] of s.pts) { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, Math.max(18 / dispScale, scr(12)), 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 3 / dispScale; ctx.stroke(); }
        } else {
          ctx.save(); const cx = s.x + s.w / 2, cy = s.y + s.h / 2;
          ctx.translate(cx, cy); ctx.rotate((s.rot || 0) * DEG);
          if (s.mask && !s.hole) {
            ctx.save(); ctx.globalAlpha = .45; ctx.drawImage(tint(s.mask, col), -s.w / 2, -s.h / 2, s.w, s.h); ctx.restore();
          } else if (!s.hole) {
            ctx.fillStyle = on ? 'rgba(249,115,22,.28)' : 'rgba(37,99,235,.28)'; ctx.fillRect(-s.w / 2, -s.h / 2, s.w, s.h);
          }
          ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.strokeRect(-s.w / 2, -s.h / 2, s.w, s.h);
          if (on) for (const [sx, sy] of CORNERS) { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(sx * s.w / 2, sy * s.h / 2, Math.max(18 / dispScale, scr(12)), 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 3 / dispScale; ctx.stroke(); }
          ctx.restore();
        }
        const r = 22 / dispScale;
        ctx.fillStyle = col; ctx.beginPath(); ctx.arc(s.x + s.w / 2, s.y + s.h / 2, r, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.font = `900 ${r * 1.2}px system-ui,sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(String(i + 1), s.x + s.w / 2, s.y + s.h / 2 + 1);
      });
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    }
    const tints = new WeakMap();
    function tint(m, col) {
      const key = col; let mm = tints.get(m); if (!mm) { mm = {}; tints.set(m, mm); }
      if (mm[key]) return mm[key];
      const c = document.createElement('canvas'); c.width = m.width; c.height = m.height;
      const t = c.getContext('2d'); t.drawImage(m, 0, 0); t.globalCompositeOperation = 'source-in'; t.fillStyle = col; t.fillRect(0, 0, c.width, c.height);
      return (mm[key] = c);
    }

    // ukuran di layar (px CSS) -> ukuran di gambar
    function scr(px) { const w = cv.getBoundingClientRect().width || cv.width; return px * work.width / w; }
    function toImg(e) {
      const r = cv.getBoundingClientRect();
      return { x: ((e.clientX - r.left) / r.width) * work.width, y: ((e.clientY - r.top) / r.height) * work.height };
    }
    function hit(p) {
      for (let i = slots.length - 1; i >= 0; i--) {
        const s = slots[i];
        if (s.type === 'quad') { if (inPoly(s.pts, p.x, p.y)) return i; continue; }
        if (s.type === 'mask') {
          const l = local(s, p);
          if (Math.abs(l.x) >= s.w / 2 || Math.abs(l.y) >= s.h / 2) continue;
          const mx = Math.floor((l.x / s.w + .5) * s.mask.width), my = Math.floor((l.y / s.h + .5) * s.mask.height);
          if (s.mask.getContext('2d').getImageData(mx, my, 1, 1).data[3] > 0) return i;
        } else {
          const l = local(s, p); if (Math.abs(l.x) <= s.w / 2 && Math.abs(l.y) <= s.h / 2) return i;
        }
      }
      return -1;
    }
    function local(s, p) {
      const cx = s.x + s.w / 2, cy = s.y + s.h / 2, a = -(s.rot || 0) * DEG, dx = p.x - cx, dy = p.y - cy;
      return { x: dx * Math.cos(a) - dy * Math.sin(a), y: dx * Math.sin(a) + dy * Math.cos(a) };
    }
    function colorAt(x, y) {
      const ax = Math.min(an.w - 1, Math.max(0, Math.round(x * an.k))), ay = Math.min(an.h - 1, Math.max(0, Math.round(y * an.k)));
      const i = ay * an.w + ax; return [an.R[i], an.G[i], an.B[i]];
    }

    function onDown(e) {
      if (!e.isPrimary || e.button !== 0 || saving) return;
      cv.setPointerCapture(e.pointerId);
      const p = toImg(e);
      if (paste) { pasteAt(p); return; }
      if (mode === 'tap') {
        const ax = Math.min(an.w - 1, Math.max(0, Math.round(p.x * an.k))), ay = Math.min(an.h - 1, Math.max(0, Math.round(p.y * an.k)));
        const s = slotFromTap(an, ax, ay, +tolIn.value);
        if (s) { slots.push(s); lastTap = slots.length - 1; select(lastTap); schedulePreview(); setStatus('Atur "Kepekaan" kalau sorotan kurang pas.'); }
        return;
      }
      if (mode === 'keep') { tapKeep(p); return; }
      if (mode === 'add') { drag = { kind: 'new', p0: p, p1: p }; return; }
      const s = slots[sel];
      if (s && s.type === 'quad') {
        const hr = Math.max(28 / dispScale, scr(24));
        const k = s.pts.findIndex(([x, y]) => Math.hypot(p.x - x, p.y - y) < hr);
        if (k >= 0) { drag = { kind: 'corner', s, k }; return; }
      }
      if (s && s.type !== 'quad') {
        const l = local(s, p), hr = Math.max(28 / dispScale, scr(24)); // area sentuh min. ~48px di layar
        for (const [sx, sy] of CORNERS) if (Math.hypot(l.x - sx * s.w / 2, l.y - sy * s.h / 2) < hr) {
          // sudut seberang tetap diam
          const a = (s.rot || 0) * DEG, ca = Math.cos(a), sa = Math.sin(a), ox = -sx * s.w / 2, oy = -sy * s.h / 2;
          const ax = s.x + s.w / 2 + ox * ca - oy * sa, ay = s.y + s.h / 2 + ox * sa + oy * ca;
          unPhoto(s); drag = { kind: 'resize', s, sx, sy, ax, ay }; return;
        }
      }
      const i = hit(p);
      select(i);
      if (i >= 0) drag = { kind: 'move', s: slots[i], last: p };
    }
    function onMove(e) {
      if (!drag) return;
      const p = toImg(e);
      if (drag.kind === 'new') { drag.p1 = p; draw(); ctx.strokeStyle = '#F97316'; ctx.lineWidth = 3; const a = drag.p0; ctx.strokeRect(a.x * dispScale, a.y * dispScale, (p.x - a.x) * dispScale, (p.y - a.y) * dispScale); }
      else if (drag.kind === 'corner') {
        // hanya satu titik yang pindah (seperti crop di aplikasi scan); tolak bentuk yang tepinya bersilangan
        const pts = drag.s.pts.map(q => q.slice());
        pts[drag.k] = [Math.min(work.width, Math.max(0, p.x)), Math.min(work.height, Math.max(0, p.y))];
        if (validQuad(pts)) { unPhoto(drag.s); drag.s.pts = pts; syncBox(drag.s); draw(); }
      }
      else if (drag.kind === 'move') {
        const s = drag.s, dx = p.x - drag.last.x, dy = p.y - drag.last.y;
        if (!dx && !dy) return;
        unPhoto(s);
        if (s.pts) s.pts.forEach(q => { q[0] += dx; q[1] += dy; });
        s.x += dx; s.y += dy; drag.last = p; draw();
      }
      else if (drag.kind === 'resize') {
        const { s, sx, sy, ax, ay } = drag, a = (s.rot || 0) * DEG, ca = Math.cos(a), sa = Math.sin(a);
        // jarak penunjuk dari sudut seberang, dalam arah kotak (yang mungkin diputar)
        const vx = p.x - ax, vy = p.y - ay, lx = vx * ca + vy * sa, ly = -vx * sa + vy * ca;
        const nw = Math.max(40, lx * sx), nh = Math.max(40, ly * sy);
        const hx = sx * nw / 2, hy = sy * nh / 2;
        const ncx = ax + hx * ca - hy * sa, ncy = ay + hx * sa + hy * ca;
        s.w = nw; s.h = nh; s.x = ncx - nw / 2; s.y = ncy - nh / 2; draw();
      }
    }
    function onUp() {
      if (drag && drag.kind === 'new') {
        const a = drag.p0, b = drag.p1, x = Math.min(a.x, b.x), y = Math.min(a.y, b.y), w = Math.abs(b.x - a.x), h = Math.abs(b.y - a.y);
        if (w > 30 && h > 30) {
          slots.push({ type: 'rect', x, y, w, h, rot: 0, kind: 'manual', color: colorAt(x + w / 2, y + h / 2), tol: 30 });
          select(slots.length - 1); setMode('add');
        } else draw();
      }
      if (drag?.s) rehole(drag.s);
      const moved = !!drag; drag = null; if (moved) schedulePreview(); else draw();
    }
    function onTol() {
      const s = slots[lastTap];
      if (!s || !s.tap) return;
      const ns = slotFromTap(an, s.tap[0], s.tap[1], +tolIn.value);
      if (ns) { slots[lastTap] = ns; select(lastTap); schedulePreview(); }
    }
    // Jendela foto yang digeser/diubah: lubangnya dihitung ulang di posisi baru setelah dilepas,
    // jadi orang di template tetap di depan foto kamera.
    function unPhoto(s) { if (s.kind === 'photo') { delete s.hole; s.moved = true; } }
    function rehole(s) {
      if (s.kind !== 'photo' || !s.moved) return;
      s.moved = false; delete s.hole; s.region = photoRegion(s); runHoles(); setStatus();
    }
    let rotTimer = 0;
    function finishRotation() {
      clearTimeout(rotTimer);
      slots.forEach(rehole);
    }
    function onRot() {
      const s = slots[sel]; if (!s) return;
      const degrees = +rotIn.value;
      if (s.mask && s.kind !== 'photo' && s.kind !== 'full') setFill('full', [s]);
      unPhoto(s);
      if (s.type === 'quad') {
        const a = (degrees - (s.rot || 0)) * DEG, c = Math.cos(a), sn = Math.sin(a);
        const cx = s.pts.reduce((t, q) => t + q[0], 0) / 4, cy = s.pts.reduce((t, q) => t + q[1], 0) / 4;
        s.pts = s.pts.map(([x, y]) => [cx + (x - cx) * c - (y - cy) * sn, cy + (x - cx) * sn + (y - cy) * c]);
        syncBox(s);
      }
      s.rot = degrees; rotIn.value = degrees;
      draw(); schedulePreview();
      clearTimeout(rotTimer); rotTimer = setTimeout(finishRotation, 250);
    }
    // Tambah slot: kotak siap pakai di tengah bingkai, langsung terpilih; geser untuk memindah,
    // tarik bulatan di pojok kanan bawah untuk mengubah ukuran (sama seperti slot lain).
    function onAdd() {
      if (mode !== 'select') setMode(mode);
      const n = slots.filter(s => s.kind === 'manual').length;
      let w = work.width * 0.45, h = w * 4 / 3;
      if (h > work.height * 0.45) { h = work.height * 0.45; w = h * 3 / 4; }
      const step = Math.min(work.width, work.height) * 0.05 * (n % 5);
      const x = Math.min(work.width - w, Math.max(0, (work.width - w) / 2 + step));
      const y = Math.min(work.height - h, Math.max(0, (work.height - h) / 2 + step));
      const q = { type: 'quad', pts: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], rot: 0, kind: 'manual', color: colorAt(x + w / 2, y + h / 2), tol: 30 };
      syncBox(q); slots.push(q);
      lastTap = -1; select(slots.length - 1); schedulePreview();
      setStatus('Geser kotak ke tempat foto, lalu tarik tiap bulatan oranye ke sudut tempat foto (tiap sudut bisa digeser sendiri, cocok untuk bingkai miring).');
    }
    function onDel() { if (sel >= 0) { slots.splice(sel, 1); lastTap = -1; select(-1); setStatus(); schedulePreview(); } }
    function onClear() { slots = []; lastTap = -1; select(-1); setStatus(); $('edClearBtn').disabled = true; schedulePreview(); }
    // ---- objek di depan ----
    function updKeepUi() { undoBtn.disabled = !undoStack.length; keepClearBtn.disabled = !keepMask.some(v => v); }
    function pushUndo() { undoStack.push(keepMask.slice()); if (undoStack.length > 15) undoStack.shift(); }
    function tapKeep(p) {
      const i = slots.findIndex(s => s.type === 'quad' && inPoly(s.pts, p.x, p.y));
      if (i < 0) { setStatus('Ketuk di dalam slot tambahan (kotak bernomor) pada karakter yang mau tetap di depan.'); return; }
      const s = slots[i], X = Math.floor(p.x), Y = Math.floor(p.y);
      s.kind = 'manual'; delete s.hole; delete s.region;
      select(i);
      if (!workPx) workPx = work.getContext('2d').getImageData(0, 0, WW, WH).data;
      const bx0 = Math.max(0, Math.floor(s.x)), by0 = Math.max(0, Math.floor(s.y)), bx1 = Math.min(WW - 1, Math.ceil(s.x + s.w)), by1 = Math.min(WH - 1, Math.ceil(s.y + s.h));
      const inR = (x, y) => x >= bx0 && y >= by0 && x <= bx1 && y <= by1 && inPoly(s.pts, x + 0.5, y + 0.5);
      const start = Y * WW + X; pushUndo();
      const q = [start], nb = (p, f) => { const x = p % WW, y = (p / WW) | 0; if (x > 0) f(p - 1, x - 1, y); if (x < WW - 1) f(p + 1, x + 1, y); if (y > 0) f(p - WW, x, y - 1); if (y < WH - 1) f(p + WW, x, y + 1); };
      const d = workPx, j0 = start * 4, sr = d[j0], sg = d[j0 + 1], sb = d[j0 + 2];
      const nearT = t2 => n => { const j = n * 4, dr = d[j] - sr, dg = d[j + 1] - sg, db = d[j + 2] - sb; return dr * dr + dg * dg + db * db <= t2; };
      let area = 0;
      for (let y = by0; y <= by1; y++) for (let x = bx0; x <= bx1; x++) if (inR(x, y)) area++;
      let extra = '';
      if (keepMask[start]) {
        // ketuk lagi objek yang sudah dipilih: batalkan hanya bagian berwarna serupa yang tersambung
        const tol = (+tolIn.value) * 1.6, near = nearT(tol * tol); keepMask[start] = 0;
        while (q.length) nb(q.pop(), (n, x, y) => { if (keepMask[n] && inR(x, y) && near(n)) { keepMask[n] = 0; q.push(n); } });
      } else {
        // isi dari titik ketuk; kalau melebar ke sebagian besar slot (warna objek mirip kardus), kepekaan diturunkan otomatis
        let tol = (+tolIn.value) * 1.6, added = [];
        for (;;) {
          added = [start]; const seen = new Set([start]), near = nearT(tol * tol), qq = [start];
          while (qq.length) nb(qq.pop(), (n, x, y) => { if (!seen.has(n) && !keepMask[n] && inR(x, y) && near(n)) { seen.add(n); added.push(n); qq.push(n); } });
          if (added.length <= area * 0.2 || tol <= 6) break;
          tol = Math.max(6, tol * 0.6);
        }
        if (tol < (+tolIn.value) * 1.6) extra = ' Warna objek mirip latar, jadi kepekaan diturunkan otomatis; ketuk bagian lain objek kalau belum semua terpilih.';
        for (const n of added) keepMask[n] = 1;
        // lubang kecil di dalam objek (mata, garis tepi, bayangan) ikut dipertahankan supaya tidak bolong
        const seen = new Uint8Array(WW * WH);
        for (let y = by0; y <= by1; y++) for (let x = bx0; x <= bx1; x++) {
          const p0 = y * WW + x; if (seen[p0] || keepMask[p0] || !inR(x, y)) continue;
          const comp = [p0]; seen[p0] = 1; let touchesEdge = false;
          for (let k = 0; k < comp.length; k++) nb(comp[k], (n, nx, ny) => { if (!inR(nx, ny)) { touchesEdge = true; return; } if (!seen[n] && !keepMask[n]) { seen[n] = 1; comp.push(n); } });
          if (!touchesEdge && comp.length < area * 0.03) for (const c of comp) keepMask[c] = 1;
        }
      }
      updKeepUi(); schedulePreview(); if (extra) setStatus(extra.trim());
    }
    function onUndo() { if (!undoStack.length) return; keepMask = undoStack.pop(); updKeepUi(); schedulePreview(); }
    function onKeepClear() { if (!keepMask.some(v => v)) return; pushUndo(); keepMask.fill(0); updKeepUi(); schedulePreview(); }
    // slot seperti nanti tersimpan (slot segi empat -> masker + bagian objek di depan)
    function finalSlots() {
      return slots.map(s => {
        if (s.type !== 'quad') return s;
        const m = quadToMask(s);
        if (s.kind !== 'manual') return { ...m, kind: s.kind, hole: s.hole };
        let any = false; const kc = document.createElement('canvas'); kc.width = m.w; kc.height = m.h;
        const kt = kc.getContext('2d'), kd = kt.createImageData(m.w, m.h);
        for (let y = 0; y < m.h; y++) { const gy = m.y + y; if (gy < 0 || gy >= WH) continue;
          for (let x = 0; x < m.w; x++) { const gx = m.x + x; if (gx < 0 || gx >= WW) continue; if (keepMask[gy * WW + gx]) { kd.data[(y * m.w + x) * 4 + 3] = 255; any = true; } } }
        if (any) { kt.putImageData(kd, 0, 0); m.keep = kc; }
        return m;
      });
    }
    function onDetect() { slots = detectSlots(an); lastTap = -1; runHoles(); select(-1); setStatus(); schedulePreview(); }
    function setSaving(value) {
      saving = value;
      $('edOptions').inert = value;
      $('edSave').disabled = value;
      $('edSave').textContent = value ? 'Memisahkan latar…' : 'Simpan bingkai';
    }
    function close(result) {
      closed = true; el.hidden = true; clearTimeout(rotTimer);
      copyBtn.onclick = pasteUndo.onclick = pasteDone.onclick = fullBtn.onclick = peopleBtn.onclick = allBtn.onclick = null;
      setSaving(false); $('edOptions').hidden = false; $('edPasteTools').hidden = true;
      cv.removeEventListener('pointerdown', onDown); cv.removeEventListener('pointermove', onMove);
      cv.removeEventListener('pointerup', onUp); cv.removeEventListener('pointercancel', onUp);
      tapBtn.onclick = addBtn.onclick = delBtn.onclick = detBtn.onclick = $('edClearBtn').onclick = null;
      tolIn.oninput = rotIn.oninput = keepBtn.onclick = undoBtn.onclick = keepClearBtn.onclick = null; clearTimeout(prevTimer); $('edSave').onclick = $('edCancel').onclick = null;
      document.removeEventListener('keydown', onKey);
      resolve(result);
    }
    function onKey(e) {
      if (e.key === 'Escape') { if (paste) finishPaste(); else close(null); return; }
      if (!saving && !paste && (e.key === 'Delete' || e.key === 'Backspace') && document.activeElement === document.body) onDel();
    }

    cv.addEventListener('pointerdown', onDown); cv.addEventListener('pointermove', onMove);
    cv.addEventListener('pointerup', onUp); cv.addEventListener('pointercancel', onUp);
    tapBtn.onclick = () => setMode('tap'); addBtn.onclick = onAdd;
    copyBtn.onclick = startPaste; pasteUndo.onclick = undoPaste; pasteDone.onclick = finishPaste;
    fullBtn.onclick = () => setFill('full', [slots[sel]]);
    peopleBtn.onclick = () => setFill('photo', [slots[sel]]);
    allBtn.onclick = () => setFill(slots[sel].kind, slots);
    delBtn.onclick = onDel; detBtn.onclick = onDetect; keepBtn.onclick = () => setMode('keep'); undoBtn.onclick = onUndo; keepClearBtn.onclick = onKeepClear; $('edClearBtn').onclick = onClear; tolIn.oninput = onTol; rotIn.oninput = onRot;
    $('edCancel').onclick = () => close(null);
    $('edSave').onclick = async () => {
      if (!slots.length) { setStatus(); status.textContent = 'Tambahkan minimal satu slot dulu.'; return; }
      if (saving || drag || paste) return;
      finishRotation();
      // tunggu hanya kalau ada slot (yang masih dipakai) yang lubangnya belum siap
      const missing = () => slots.findIndex(s => s.kind === 'photo' && !s.hole);
      if (missing() >= 0) {
        setSaving(true);
        status.textContent = 'Tunggu sebentar, latar foto sedang dipisahkan…';
        await holesReady;
        if (closed) return;
        setSaving(false);
        if (missing() >= 0) {
          select(missing()); setStatus(`Periksa posisi slot ${sel + 1} atau pilih Ganti seluruh foto.`); return;
        }
      }
      close({ name: nameIn.value.trim() || defaultName, slots: sortSlots(finalSlots()), fixedBackground: $('edFixedBackground').checked });
    };
    document.addEventListener('keydown', onKey);

    el.hidden = false; runHoles(); mode = 'select'; setMode('select'); select(-1); setStatus(); updKeepUi(); schedulePreview();
    el.scrollTop = 0; tapBtn.focus({ preventScroll: true });
  });
}

// ---- slot segi empat bebas (4 titik) ----
function syncBox(s) {
  const xs = s.pts.map(q => q[0]), ys = s.pts.map(q => q[1]);
  s.x = Math.min(...xs); s.y = Math.min(...ys); s.w = Math.max(...xs) - s.x; s.h = Math.max(...ys) - s.y;
}
function inPoly(pts, x, y) {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
  }
  return c;
}
function cross(o, a, b) { return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]); }
function segX(a, b, c, d) { return cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0; }
function validQuad(p) {
  // seperti crop di aplikasi scan: bentuk harus cembung (tidak bersilangan/melekuk) dan luasnya wajar
  if (segX(p[0], p[1], p[2], p[3]) || segX(p[1], p[2], p[3], p[0])) return false;
  const sg = [0, 1, 2, 3].map(i => Math.sign(cross(p[i], p[(i + 1) % 4], p[(i + 2) % 4])));
  if (!sg.every(v => v === sg[0]) || sg[0] === 0) return false;
  let area = 0; for (let i = 0; i < 4; i++) { const [x1, y1] = p[i], [x2, y2] = p[(i + 1) % 4]; area += x1 * y2 - x2 * y1; }
  return Math.abs(area) / 2 > 1600;
}
// Simpan sebagai slot masker (jalur gambar yang sudah ada): foto dipotong mengikuti bentuk segi empat.
function quadToMask(s) {
  const x = Math.floor(s.x), y = Math.floor(s.y), w = Math.max(1, Math.ceil(s.x + s.w) - x), h = Math.max(1, Math.ceil(s.y + s.h) - y);
  const k = Math.min(1, 1200 / Math.max(w, h));
  const m = document.createElement('canvas'); m.width = Math.max(1, Math.round(w * k)); m.height = Math.max(1, Math.round(h * k));
  const t = m.getContext('2d'); t.fillStyle = '#000'; t.beginPath();
  s.pts.forEach(([px, py], i) => { const X = (px - x) * k, Y = (py - y) * k; i ? t.lineTo(X, Y) : t.moveTo(X, Y); });
  t.closePath(); t.fill();
  return { type: 'mask', x, y, w, h, mask: m, kind: 'manual', color: s.color, tol: s.tol, quad: s.pts.map(q => q.slice()) };
}
