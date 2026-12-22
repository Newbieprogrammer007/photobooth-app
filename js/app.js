import { FRAMES, CATEGORIES, frameById } from './frames.js';
import { renderToCanvas, hitSlot, frameTextFields } from './render.js';
import { drawResult, resultCanvas, editBackground, framePoint, placements, resultSize } from './background.js';
import { FaceCounter, poseList, peopleSvg } from './poses.js';
import { CUSTOM_CATEGORY, fileToWorkCanvas, loadImage, saveCustom, loadCustomFrames, dbDel } from './custom-frames.js';
import { openEditor } from './editor.js';
import { defaultCrop, editGalleryPhotos } from './crop.js';
import { photoSettings } from './filters.js';
import { setupEffectControls } from './effect-controls.js';
import { EMOJIS, TEXT_COLORS, hitSticker, measure } from './stickers.js';
import { startBurst, makeBoomerang, hasBursts } from './anim.js';

const $ = id => document.getElementById(id);
const store = {
  get(k, d) { try { const v = localStorage.getItem('pb.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('pb.' + k, JSON.stringify(v)); } catch { /* abaikan */ } },
};
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------------- State ----------------
let customFrames = [];
const allFrames = () => FRAMES.concat(customFrames);
const findFrame = id => allFrames().find(f => f.id === id);
const initialFrame = frameById(store.get('frame', 'strip3')) || FRAMES[0];
let frame = initialFrame.artwork ? FRAMES[0] : initialFrame;
let category = store.get('cat', initialFrame.category);
let photos = [];            // indeks < jumlah slot = slot; sisanya = foto cadangan
let mode = 'select';        // 'select' | 'result'
let background = null;
let parked = null, activeStrip = 0, addingStrip = false;
const activeBackground = () => mode === 'result' && !shooting && !addingStrip && !frame.fixedBackground ? background : null;
let selected = new Set();   // indeks foto (slot atau cadangan)
let shooting = false, retakeTarget = -1;
let stream = null, facing = 'user', cameraOn = false;
let dropTarget = -1;
let filter = photoSettings(store.get('filter', null));
let comparing = false;
let stickers = [], selSticker = -1, textColor = '#FFFFFF';
let frameEdits = new Map();
const currentTexts = () => frameEdits.get(frame.id);
const savedDelay = store.get('delay', 3);
let delay = [3, 5, 10].includes(savedDelay) ? savedDelay : 3;

const n = () => frame.slots.length;
const filledSlots = () => photos.slice(0, n()).filter(Boolean).length;
const allFilled = () => filledSlots() === n();
const firstEmpty = () => { for (let i = 0; i < n(); i++) if (!photos[i]) return i; return -1; };

// Kamera, galeri, dan alat edit bekerja pada satu strip aktif. Strip lainnya
// menyimpan referensi foto asli agar pindah strip tidak menggandakan memori.
function currentStrip() {
  return { frame, photos, category, filter, stickers, frameEdits, textColor };
}
function composition() {
  const bg = activeBackground();
  if (!parked || !bg) return { background: bg };
  const other = { frame: parked.frame, sources: parked.photos.slice(0, parked.frame.slots.length),
    filter: parked.filter, stickers: parked.stickers, texts: parked.frameEdits.get(parked.frame.id) };
  return { background: bg, active: activeStrip, other };
}
const canAnimate = list => hasBursts(list) || hasBursts(composition().other?.sources ?? []);

// ---------------- Elemen ----------------
const stageWrap = $('stageWrap'), stageEl = $('stage'), canvas = $('stageCanvas'), sctx = canvas.getContext('2d');
const camMsg = $('camMessage'), countdownEl = $('countdown'), flashEl = $('flash');
const startBtn = $('startBtn'), switchBtn = $('switchBtn'), shootBtn = $('shootBtn'), shootHint = $('shootHint');
const video = document.createElement('video');
video.setAttribute('playsinline', ''); video.muted = true; video.autoplay = true;
Object.assign(video.style, { position: 'absolute', width: '1px', height: '1px', opacity: '0', pointerEvents: 'none' });
document.body.appendChild(video);

// ---------------- Ukuran panggung ----------------
let dispScale = 1, dpr = 1, lastWrapW = 0;
function layoutStage(force) {
  const wrapW = stageWrap.clientWidth;
  if (!force && Math.abs(wrapW - lastWrapW) < 2) return;
  lastWrapW = wrapW;
  const size = resultSize(frame, activeBackground());
  const tall = size.h / size.w > 1.55;
  stageWrap.classList.toggle('tall', tall);
  // tinggi maksimum memakai tinggi layar "kecil" yang stabil
  const vh = (window.visualViewport && Math.min(window.innerHeight, screen.height)) || window.innerHeight;
  // landscape HP/tablet: kamera di kiri memakai seluruh tinggi layar
  const maxH = landMq.matches ? Math.max(180, window.innerHeight - 20) : Math.max(320, Math.min(vh * 0.78, 1100));
  const cs = getComputedStyle(stageWrap);
  const availW = wrapW - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0); // saran gaya melayang di atas kamera
  dispScale = Math.min(availW / size.w, maxH / size.h);
  dpr = Math.min(2, window.devicePixelRatio || 1);
  const cssW = Math.round(size.w * dispScale), cssH = Math.round(size.h * dispScale);
  canvas.style.width = cssW + 'px'; canvas.style.height = cssH + 'px';
  stageEl.style.width = cssW + 'px'; stageEl.style.height = cssH + 'px';
  const pw = Math.round(cssW * dpr), ph = Math.round(cssH * dpr);
  if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
  draw();
}
new ResizeObserver(() => layoutStage(false)).observe(stageWrap);

// ---------------- Tata letak landscape HP/tablet ----------------
// Kiri: kamera + bingkai. Kanan: satu panel menu (filter, kontrol, pilih bingkai / hasil) yang digulir sendiri.
// berdasarkan ukuran & orientasi (simulator perangkat sering tidak mengirim info sentuh); sentuh landscape berapa pun ukurannya
const LAND_Q = '(orientation: landscape) and (max-width: 1400px), (orientation: landscape) and (hover: none) and (pointer: coarse)';
const landMq = matchMedia(LAND_Q);
const landItems = ['#cropBtn', '#photoTools', '.filter-box', '.controls', '#shootBtn', '#shootHint', '#resetBox'].map(q => document.querySelector(q));
const landTools = document.createElement('div'); landTools.className = 'land-tools';
function applyLand() {
  const on = landMq.matches, cam = document.querySelector('.camera-card'), side = document.querySelector('.side-card');
  if (on === document.body.classList.contains('land')) { layoutStage(true); return; }
  document.body.classList.toggle('land', on); document.documentElement.classList.toggle('land', on);
  // tombol shutter, lampu, dan kartu saran gaya pindah ke kolom kamera (di samping layar, bukan menutupi foto)
  const floaters = [$('poseShowBtn'), $('poseCard'), $('shutterBar')];
  if (on) {
    if ($('fxDialog').open) { $('fxDialog').close(); landTab[mode] = 'efek'; }
    landItems.forEach(el => landTools.appendChild(el)); side.prepend(landTools); floaters.forEach(el => cam.appendChild(el)); $('shutterBar').prepend($('poseShowBtn'));
  } else {
    landItems.forEach(el => cam.appendChild(el)); $('fxBody').prepend($('effectPanel'));
    $('photoTools').after($('fxOpen'));
    landTools.remove(); floaters.forEach(el => stageEl.appendChild(el));
    if (comparing) comparePhoto(false);
  }
  layoutStage(true);
}
landMq.addEventListener?.('change', () => { applyLand(); renderLandTabs(); });

// Di layar satu kolom, letakkan tindakan strip tepat di bawah pratinjau.
const stacked = matchMedia('(max-width: 899px) and (orientation: portrait)');
function placeStripTools() {
  const tools = [$('stripDraft'), $('stripPicker')];
  if (stacked.matches) stageWrap.after(...tools);
  else $('frameTextBox').before(...tools);
}
stacked.addEventListener('change', placeStripTools);
placeStripTools();

// Menu per kategori di panel kanan (landscape). Elemen yang ada hanya ditandai data-lt, tidak digandakan.
const LAND_TABS = {
  select: [['bingkai', 'Bingkai', 'M4 3h16v18H4zM7.5 6.5h9v5h-9zM7.5 13.5h9v4h-9z'], ['efek', 'Efek', 'M12 3l2.2 5.6L20 9l-4.5 3.8L17 19l-5-3.2L7 19l1.5-6.2L4 9l5.8-.4z']],
  result: [['foto', 'Foto', 'M4 8h3l2-3h6l2 3h3v11H4zM12 9.7a3.3 3.3 0 1 0 0 6.6 3.3 3.3 0 0 0 0-6.6z'], ['efek', 'Efek', 'M12 3l2.2 5.6L20 9l-4.5 3.8L17 19l-5-3.2L7 19l1.5-6.2L4 9l5.8-.4z'],
    ['stiker', 'Stiker', 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM8.5 10h.01M15.5 10h.01M8 14.5c1 1.5 2.4 2.2 4 2.2s3-.7 4-2.2'], ['unduh', 'Unduh', 'M12 4v11m-5-5 5 5 5-5M5 20h14']],
};
const landTab = { select: 'bingkai', result: 'unduh' };
const landTabBar = document.createElement('div'); landTabBar.className = 'land-tabs'; landTabBar.setAttribute('role', 'tablist'); landTabBar.setAttribute('aria-label', 'Menu');
(function markLand() {
  const mark = (el, v) => el && el.setAttribute('data-lt', v);
  mark($('photoTools'), 'bingkai foto');
  mark(document.querySelector('.filter-box'), 'efek'); mark(document.querySelector('.controls'), 'bingkai');
  mark($('shootBtn'), 'bingkai'); mark($('shootHint'), 'bingkai'); mark($('resetBox'), 'bingkai unduh'); mark($('selectPanel'), 'bingkai');
  for (const el of $('resultPanel').children) {
    if (el.classList.contains('sticker-box')) mark(el, 'stiker');
    else if (el.matches('#bgOpen, #stripAdd')) mark(el, 'foto unduh');
    else if (el.matches('.download-row, #videoBtn, #downloadMsg, #videoPreview, #changeFrameBtn')) mark(el, 'unduh');
    else mark(el, 'foto');
  }
})();
function renderLandTabs() {
  const on = document.body.classList.contains('land'), side = document.querySelector('.side-card');
  if (!on) { landTabBar.remove(); document.body.removeAttribute('data-ltab'); return; }
  const m = mode === 'result' ? 'result' : 'select', tabs = LAND_TABS[m];
  if (landTabBar.dataset.mode !== m) {
    landTabBar.dataset.mode = m; landTabBar.innerHTML = '';
    for (const [id, name, d] of tabs) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'land-tab'; b.dataset.tab = id; b.setAttribute('role', 'tab');
      b.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg><span>${name}</span>`;
      b.onclick = () => { landTab[m] = id; renderLandTabs(); side.scrollTop = 0; };
      landTabBar.appendChild(b);
    }
  }
  if (landTabBar.parentNode !== side) side.prepend(landTabBar);
  const cur = landTab[m];
  if (cur !== 'efek' && comparing) comparePhoto(false);
  document.body.dataset.ltab = cur;
  landTabBar.querySelectorAll('.land-tab').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === cur)));
}
// cadangan: beberapa browser/simulator tidak mengirim event 'change' media query saat ukuran berubah
let landRaf = 0;
window.addEventListener('resize', () => { cancelAnimationFrame(landRaf); landRaf = requestAnimationFrame(() => {
  if (document.body.classList.contains('touch-shutter') !== touchShutter.matches) applyTouchMode();
  applyLand(); renderLandTabs();
}); });
window.addEventListener('orientationchange', () => setTimeout(() => layoutStage(true), 250));

// ---------------- Gambar ----------------
function activeSlot() {
  if (!cameraOn || mode === 'result' && retakeTarget < 0) return -1;
  if (retakeTarget >= 0) return retakeTarget;
  return mode === 'select' ? firstEmpty() : -1;
}
function draw() {
  const a = activeSlot(), previewOpen = $('fxDialog').open;
  drawResult(sctx, frame, dispScale * dpr, {
    ...composition(),
    sources: photos.slice(0, n()).map((p, i) => (i === a ? null : p)),
    live: a >= 0 && video.readyState >= 2 ? { index: a, video: camSource(slotAspect(a)), mirror: facing === 'user' } : null,
    filter: comparing ? null : filter, stickers, texts: currentTexts(),
    ui: previewOpen ? null : {
      selected: mode === 'result' ? new Set([...selected].filter(i => i < n())) : null, active: a, dropTarget,
      sticker: mode === 'result' ? selSticker : -1, handleR: handleRadius(),
    },
  });
  if (previewOpen) {
    const preview = $('fxPreview');
    if (preview.width !== canvas.width) preview.width = canvas.width;
    if (preview.height !== canvas.height) preview.height = canvas.height;
    preview.getContext('2d').drawImage(canvas, 0, 0);
  }
}
let rafId = 0, lastT = 0;
function loop(t) {
  rafId = 0;
  if (activeSlot() < 0) { draw(); return; }
  if (t - lastT >= 33) { lastT = t; draw(); }
  rafId = requestAnimationFrame(loop);
}
function kick() { if (!rafId) rafId = requestAnimationFrame(loop); }
function refresh() { draw(); kick(); }

// ---------------- Kamera ----------------
function showMsg(t) { camMsg.textContent = t; camMsg.hidden = !t; }
async function startCamera() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    showMsg('Browser ini tidak mendukung kamera, atau halaman belum dibuka lewat HTTPS.'); return false;
  }
  stopCamera();
  showMsg('Meminta izin kamera…');
  try {
    const wantWide = lens === 0.5 && facing === 'environment' && lensInfo.wideId && !lensInfo.zoom;
    const vc = wantWide ? { deviceId: { exact: lensInfo.wideId } } : { facingMode: { ideal: facing } };
    // efek 0,5 tiruan: minta bidang pandang sensor penuh (4:3, resolusi tinggi); 16:9 biasanya hasil potongan
    const fullFov = lens === 0.5 && !wantWide && !(facing === 'environment' && lensInfo.zoom);
    const res = fullFov ? { width: { ideal: 2560 }, height: { ideal: 1920 }, aspectRatio: { ideal: 4 / 3 } } : { width: { ideal: 1920 }, height: { ideal: 1080 } };
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { ...vc, ...res }, audio: false });
    } catch (e) {
      if (!wantWide) throw e;
      // kamera ultra-wide gagal dibuka: kembali ke kamera biasa
      lensInfo.wideId = null;
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
    }
    video.srcObject = stream;
    await video.play().catch(() => {});
    if (video.readyState < 2) await new Promise(r => video.addEventListener('loadeddata', r, { once: true }));
    cameraOn = true; showMsg('');
    await detectLenses();
    startBtn.textContent = 'Kamera aktif'; startBtn.disabled = true; switchBtn.disabled = false;
    faces.start(video); showPoseUi();
    updateUi(); refresh();
    return true;
  } catch (err) {
    const denied = err && (err.name === 'NotAllowedError' || err.name === 'SecurityError');
    showMsg(denied ? 'Izin kamera ditolak. Izinkan kamera di pengaturan browser, lalu coba lagi.' : 'Kamera tidak ditemukan atau sedang dipakai aplikasi lain.');
    startBtn.disabled = false; startBtn.textContent = 'Coba lagi';
    cameraOn = false; updateUi(); return false;
  }
}
function stopCamera() {
  if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; }
  cameraOn = false; faces.stop();
}
startBtn.onclick = startCamera;
switchBtn.onclick = () => { facing = facing === 'user' ? 'environment' : 'user'; lens = 1; startCamera(); };

// ---------------- Lensa 0,5× ----------------
// 1) Lensa sungguhan kalau ada: zoom < 1 (Android) atau kamera "Ultra Wide" (iPhone, kamera belakang).
// 2) Kalau tidak ada (kamera depan, webcam): efek lensa lebar tiruan (cembung + vignette) lewat WebGL,
//    dipakai di pratinjau, foto, dan video. Ditandai "efek" supaya jujur.
let lens = store.get('lens', 1) === 0.5 ? 0.5 : 1;
const lensInfo = { zoom: null, wideId: null };
async function detectLenses() {
  lensInfo.zoom = null;
  const track = stream && stream.getVideoTracks()[0];
  const caps = track && track.getCapabilities ? track.getCapabilities() : {};
  if (facing === 'environment' && caps.zoom && caps.zoom.min < 0.95) lensInfo.zoom = caps.zoom;
  if (!lensInfo.wideId) {
    try {
      const devs = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput');
      const wide = devs.find(d => /ultra[\s-]?wide|ultrawide|0[.,]5\s*x/i.test(d.label) && !/front|depan|depth|face/i.test(d.label));
      if (wide) lensInfo.wideId = wide.deviceId;
      console.info('[lensa] kamera:', devs.map(d => d.label || '(tanpa label)'), 'ultra-wide:', wide ? wide.label : 'tidak ada');
    } catch (e) {}
  }
  console.info('[lensa] arah:', facing, 'zoom:', caps.zoom || 'tidak didukung', 'jalur 0,5:', realWide() ? (lensInfo.zoom ? 'zoom kamera' : 'kamera ultra-wide') : 'efek tiruan');
  if (lens === 0.5 && realWide()) {
    if (lensInfo.zoom) { try { await track.applyConstraints({ advanced: [{ zoom: Math.max(lensInfo.zoom.min, 0.5) }] }); } catch (e) {} }
    else if (track && track.getSettings && track.getSettings().deviceId !== lensInfo.wideId) setTimeout(startCamera, 0);
  }
  renderLens();
}
const realWide = () => facing === 'environment' && !!(lensInfo.zoom || lensInfo.wideId);
const fakeWide = () => cameraOn && lens === 0.5 && !realWide() && !!wideFx();
function renderLens() {
  const bar = $('lensBar'); bar.hidden = !cameraOn || shooting || mode === 'result' || (!realWide() && !wideFx());
  bar.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.lens === lens)));
  bar.classList.toggle('fake', !realWide());
}
let lensToast = 0;
async function setLens(v) {
  if (v === lens || shooting) return;
  const wasWideDevice = lensInfo.wideId && !lensInfo.zoom && stream && stream.getVideoTracks()[0]?.getSettings?.().deviceId === lensInfo.wideId;
  lens = v; store.set('lens', v);
  const track = stream && stream.getVideoTracks()[0];
  if (realWide()) {
    if (lensInfo.zoom && track) { try { await track.applyConstraints({ advanced: [{ zoom: v === 0.5 ? Math.max(lensInfo.zoom.min, 0.5) : 1 }] }); } catch (e) {} }
    else await startCamera();
  } else if (wasWideDevice) await startCamera();
  else {
    await startCamera(); // stream sensor penuh (0,5) atau biasa (1)
    if (v === 0.5) showMsg('Lensa ultra-wide tidak tersedia di kamera ini, memakai efek lensa lebar.');
    clearTimeout(lensToast); lensToast = setTimeout(() => { if (cameraOn) showMsg(''); }, 2500);
  }
  renderLens(); refresh();
}
// Efek lensa lebar tiruan: memperlihatkan LEBIH banyak isi kamera di slot (objek di tengah ~71% dari 1×),
// lalu tepi diregangkan seperti lensa ultra-wide supaya slot tetap terisi penuh tanpa bar kosong.
// Per sumbu: f(q) = a·q + b·q³, dengan a = skala "cover" × WIDE_Z (lebih lebar di tengah) dan f(1) = tepi frame kamera.
const WIDE_Z = 1.4;
let wideGl = null;
function wideFx() {
  if (wideGl !== null) return wideGl;
  try {
    const cv = document.createElement('canvas');
    const gl = cv.getContext('webgl', { preserveDrawingBuffer: true, premultipliedAlpha: false });
    if (!gl) return (wideGl = false);
    const sh = (type, src) => { const o = gl.createShader(type); gl.shaderSource(o, src); gl.compileShader(o); return o; };
    const pr = gl.createProgram();
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, 'attribute vec2 p;varying vec2 v;void main(){v=p*.5+.5;v.y=1.-v.y;gl_Position=vec4(p,0.,1.);}'));
    gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, [
      'precision mediump float;varying vec2 v;uniform sampler2D t;uniform vec2 A;uniform vec2 B;',
      'void main(){vec2 q=v*2.-1.;vec2 s=A*q+B*q*q*q;vec2 uv=s*.5+.5;vec4 c=texture2D(t,uv);',
      'float r2=dot(q,q)*.5;float vig=1.-.22*smoothstep(.45,1.,r2);gl_FragColor=vec4(c.rgb*vig,1.);}'].join('')));
    gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return (wideGl = false);
    gl.useProgram(pr);
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    wideGl = { cv, gl, aLoc: gl.getUniformLocation(pr, 'A'), bLoc: gl.getUniformLocation(pr, 'B'), last: -1, key: '' };
  } catch (e) { wideGl = false; }
  return wideGl;
}
function slotAspect(i) { const s = i >= 0 && frame.slots[i]; return s && s.w && s.h ? s.w / s.h : null; }
// Sumber gambar kamera untuk pratinjau, foto, dan video (aspect = rasio slot tujuan).
function camSource(aspect) {
  if (!fakeWide() || video.readyState < 2) return video;
  const fx = wideFx(), { cv, gl } = fx, vw = video.videoWidth, vh = video.videoHeight;
  const va = vw / vh, sa = aspect || va;
  // kanvas keluaran berasio slot, setinggi/selebar video
  const ow = sa >= va ? vw : Math.round(vh * sa), oh = sa >= va ? Math.round(vw / sa) : vh;
  const key = ow + 'x' + oh, now = performance.now();
  if (now - fx.last < 8 && fx.key === key) return cv; // sudah diperbarui di bingkai ini
  fx.last = now; fx.key = key;
  if (cv.width !== ow || cv.height !== oh) { cv.width = ow; cv.height = oh; gl.viewport(0, 0, ow, oh); }
  // skala "cover" 1× per sumbu (bagian video yang terlihat di slot)
  const cx = sa < va ? sa / va : 1, cy = sa < va ? 1 : va / sa;
  const coef = c => { const a = Math.min(c * WIDE_Z, 1.5); return [a, 1 - a]; }; // f(1)=1: tepi = tepi frame kamera
  const [ax, bx] = coef(cx), [ay, by] = coef(cy);
  try {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
    gl.uniform2f(fx.aLoc, ax, ay); gl.uniform2f(fx.bLoc, bx, by);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  } catch (e) { return video; }
  return cv;
}
$('lensBar').querySelectorAll('button').forEach(b => { b.onclick = () => setLens(+b.dataset.lens); });
window.addEventListener('pagehide', stopCamera);
document.addEventListener('visibilitychange', () => { if (!document.hidden) kick(); });

// ---------------- Memotret ----------------
let captureCount = 0;
const timerBtns = $('timerOptions').querySelectorAll('button');
function renderTimer() {
  timerBtns.forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.seconds === delay)));
}
timerBtns.forEach(b => b.onclick = () => {
  delay = +b.dataset.seconds;
  store.set('delay', delay);
  renderTimer();
});
renderTimer();
const sleep = ms => new Promise(r => setTimeout(r, ms));
function capture() {
  const src = camSource(slotAspect(activeSlot())), w = src.videoWidth || src.width, h = src.videoHeight || src.height;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const t = c.getContext('2d');
  if (facing === 'user') { t.translate(w, 0); t.scale(-1, 1); }
  t.drawImage(src, 0, 0, w, h);
  c._id = ++captureCount;
  c._capturedAt = Date.now();
  return c;
}
async function shootInto(targets) {
  if (!cameraOn && !(await startCamera())) return;
  shooting = true; faces.paused = true; galleryMessage(''); updateUi();
  if (!landMq.matches) stageEl.scrollIntoView({ block: 'center', behavior: reduceMotion ? 'instant' : 'smooth' });
  for (const idx of targets) {
    retakeTarget = idx; hidePoseForShot(false); refresh();
    $('progressText').textContent = `Foto ${idx + 1} dari ${n()}`;
    let stopBurst;
    for (let k = delay; k > 0; k--) {
      if (k === 1) {
        hidePoseForShot(true);
        stopBurst = startBurst(() => camSource(slotAspect(idx)), facing === 'user');
      }
      countdownEl.textContent = String(k); countdownEl.hidden = false;
      await sleep(1000);
    }
    countdownEl.hidden = true;
    const burst = stopBurst();
    photos[idx] = capture(); photos[idx]._burst = await burst;
    resetVideo();
    if (!reduceMotion) { flashEl.hidden = false; setTimeout(() => { flashEl.hidden = true; }, 350); }
    nextPose(); await sleep(450);
  }
  retakeTarget = -1; shooting = false; faces.paused = false; hideForShot = false;
  selected.clear();
  if (allFilled()) { mode = 'result'; frameBackup = null; }
  updateUi(); refresh(); scheduleBlob();
  if (addingStrip && allFilled()) focusPanel($('stripDraft'));
}
// HP/tablet: tombol shutter di dalam layar kamera menggantikan Aktifkan kamera + Mulai foto
// shutter: layar sempit (potret HP/tablet), perangkat sentuh, atau tata letak landscape
const touchShutter = matchMedia('(max-width: 899px), (hover: none) and (pointer: coarse), ' + LAND_Q);
function applyTouchMode() { document.body.classList.toggle('touch-shutter', touchShutter.matches); updateUi(); }
touchShutter.addEventListener?.('change', applyTouchMode);
$('shutterBtn').onclick = async () => {
  if (shooting) return;
  if (!cameraOn) { $('stage').scrollIntoView({ block: 'center', behavior: 'smooth' }); await startCamera(); return; }
  shootBtn.click();
};
$('shutterSwitchBtn').onclick = () => switchBtn.click();
shootBtn.onclick = () => {
  const targets = [];
  for (let i = 0; i < n(); i++) if (!photos[i]) targets.push(i);
  if (targets.length) shootInto(targets);
};

// ---------------- Foto dari galeri ----------------
const galleryInput = $('galleryInput');
function galleryMessage(text) {
  $('galleryMsg').textContent = text;
  $('galleryMsg').hidden = !text;
}
$('galleryBtn').onclick = () => galleryInput.click();
galleryInput.onchange = async () => {
  const files = Array.from(galleryInput.files);
  galleryInput.value = '';
  if (!files.length || shooting) return;
  const targets = mode === 'result' ? [...selected] : [];
  for (let i = 0; i < n(); i++) if (!photos[i]) targets.push(i);
  // Batasi jumlah kanvas besar yang ditahan di memori ponsel.
  const parkedExtras = parked ? Math.max(0, parked.photos.length - parked.frame.slots.length) : 0;
  const extraLimit = Math.max(0, 6 - parkedExtras - Math.max(0, photos.length - n()));
  const capacity = targets.length + extraLimit;
  const main = document.querySelector('main');
  main.inert = true;
  let added = 0, failed = 0;
  try {
    for (const file of files) {
      if (added >= capacity) break;
      galleryMessage(`Membuka foto ${added + failed + 1} dari ${files.length}…`);
      try {
        const photo = await fileToWorkCanvas(file);
        if (!photo.width || !photo.height) throw new Error('Ukuran foto tidak valid');
        photo._id = ++captureCount;
        photo._capturedAt = Date.now();
        photo._crop = defaultCrop;
        photos[targets[added] ?? photos.length] = photo;
        added++;
      } catch { failed++; }
    }
  } finally { main.inert = false; }
  const remaining = files.length - added - failed;
  const messages = [];
  if (failed) messages.push(`${failed} foto tidak bisa dibuka. Coba JPG, PNG, atau WebP.`);
  if (remaining) messages.push(`${remaining} foto tidak dimasukkan. Maksimal 6 foto cadangan.`);
  if (added) {
    showMsg(''); selected.clear(); selectSticker(-1);
    $('downloadMsg').textContent = '';
    if (allFilled()) {
      mode = 'result'; frameBackup = null;
      landTab.result = messages.length || added > targets.length ? 'foto' : 'unduh';
    } else messages.unshift(`${filledSlots()} dari ${n()} slot terisi. Tambah dari galeri atau lanjut dengan kamera.`);
    updateUi(); refresh(); scheduleBlob();
    focusPanel(addingStrip && allFilled() ? $('stripDraft') : stageEl);
  }
  galleryMessage(messages.join(' '));
};

// ---------------- Posisi foto galeri ----------------
function openCrop(index) {
  if (shooting || !photos[index]?._crop || index >= n()) return;
  editGalleryPhotos(frame, {
    sources: photos.slice(0, n()), filter, stickers, texts: currentTexts(),
  }, index, photoThumb, () => {
    $('downloadMsg').textContent = '';
    resetVideo(); refresh(); scheduleBlob();
  });
}
function selectedGallery() {
  return [...selected].find(i => i < n() && photos[i]?._crop);
}
$('cropBtn').onclick = () => openCrop(selectedGallery() ?? photos.findIndex(p => p?._crop));

// ---------------- Teks bawaan bingkai ----------------
let fieldsFrame;
function renderFrameFields() {
  const fields = frameTextFields(frame);
  const box = $('frameTextBox'), container = $('frameFields');
  fieldsFrame = frame;
  box.hidden = !fields.length;
  container.replaceChildren();
  fields.forEach(({ key, original, limit }, i) => {
    const label = document.createElement('label');
    label.className = 'field';
    label.textContent = `Teks ${i + 1} · ${original}`;
    const input = document.createElement('input');
    input.type = 'text'; input.maxLength = limit; input.autocomplete = 'off';
    input.placeholder = 'Tanpa teks'; input.value = currentTexts()?.[key] ?? original;
    input.oninput = () => {
      frameEdits.set(frame.id, { ...currentTexts(), [key]: input.value });
      resetVideo(); draw(); scheduleBlob();
    };
    label.appendChild(input); container.appendChild(label);
  });
}
$('restoreText').onclick = () => {
  frameEdits.delete(frame.id); renderFrameFields(); resetVideo(); draw(); scheduleBlob();
};

// ---------------- Panel pilih bingkai ----------------
// Muat PNG saat kategorinya dibuka. Jangan simpan thumbnail tanpa lapisan depan.
function loadArtwork(f) {
  return f.loading ??= loadImage(f.artwork).then(image => {
    f.fg = (ctx, w, h) => ctx.drawImage(image, 0, 0, w, h);
  }).catch(err => { delete f.loading; throw err; });
}
const thumbFrameCache = new Map();
function frameThumb(f) {
  let c = thumbFrameCache.get(f.id);
  if (!c) { c = renderToCanvas(f, 200, { numbers: true }); thumbFrameCache.set(f.id, c); }
  const out = document.createElement('canvas'); out.width = c.width; out.height = c.height;
  out.getContext('2d').drawImage(c, 0, 0); out.setAttribute('aria-hidden', 'true');
  return out;
}
function renderTabs() {
  const tabs = $('catTabs'); tabs.innerHTML = '';
  CATEGORIES.concat(CUSTOM_CATEGORY).forEach(cat => {
    if (parked && cat !== CUSTOM_CATEGORY && !FRAMES.some(f => f.category === cat && !f.fixedBackground)) return;
    const b = document.createElement('button');
    b.className = 'cat-tab'; b.type = 'button'; b.role = 'tab'; b.textContent = cat;
    b.setAttribute('aria-selected', String(cat === category)); b.tabIndex = cat === category ? 0 : -1;
    b.onclick = () => { category = cat; store.set('cat', cat); renderTabs(); renderFrameList(); };
    tabs.appendChild(b);
  });
  const cur = tabs.querySelector('[aria-selected="true"]');
  if (cur) tabs.scrollLeft += cur.getBoundingClientRect().left - tabs.getBoundingClientRect().left + (cur.offsetWidth - tabs.clientWidth) / 2;
  tabs.onkeydown = e => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const list = [...tabs.children]; const i = list.findIndex(x => x.getAttribute('aria-selected') === 'true');
    const j = (i + (e.key === 'ArrowRight' ? 1 : -1) + list.length) % list.length;
    list[j].click(); tabs.children[j].focus();
  };
}
function renderFrameList() {
  const list = $('frameList'); list.innerHTML = '';
  const items = allFrames().filter(f => f.category === category && !(parked && f.fixedBackground));
  if (category === CUSTOM_CATEGORY) {
    const up = document.createElement('button');
    up.type = 'button'; up.className = 'frame-item upload-item';
    up.innerHTML = '<span class="plus" aria-hidden="true">+</span><span class="fname">Unggah bingkai</span><span class="fcount">PNG, JPG, WebP</span>';
    up.onclick = () => $('uploadInput').click();
    up.disabled = shooting;
    list.appendChild(up);
  }
  items.forEach(f => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'frame-item'; b.setAttribute('aria-pressed', String(f.id === frame.id));
    b.setAttribute('aria-label', `${f.name}, ${f.slots.length} foto`); b.disabled = shooting;
    const pending = f.artwork && !f.fg;
    const thumb = pending ? document.createElement('canvas') : frameThumb(f);
    b.appendChild(thumb);
    const nm = document.createElement('span'); nm.className = 'fname'; nm.textContent = f.name; b.appendChild(nm);
    const ct = document.createElement('span'); ct.className = 'fcount'; ct.textContent = `${f.slots.length} foto`; b.appendChild(ct);
    if (pending) {
      thumb.width = Math.round(200 * f.w / f.h); thumb.height = 200; thumb.setAttribute('aria-hidden', 'true');
      b.disabled = true; b.dataset.loading = 'true'; ct.textContent = 'Memuat…';
      loadArtwork(f).then(() => {
        if (!b.isConnected) return;
        thumb.replaceWith(frameThumb(f));
        ct.textContent = `${f.slots.length} foto`;
        delete b.dataset.loading; b.disabled = shooting;
      }).catch(() => { ct.textContent = 'Gagal dimuat. Buka ulang kategori.'; });
    }
    // dari 'Ganti bingkai', mengetuk bingkai yang sedang dipakai = batal (stiker dsb. tetap)
    b.onclick = () => { if (frameBackup && f.id === frame.id && f.id === frameBackup.frameId) $('cancelFrameBtn').click(); else setFrame(f.id); };
    if (f.custom && parked?.frame.id !== f.id) {
      const del = document.createElement('span');
      del.className = 'fdel'; del.textContent = '×'; del.role = 'button'; del.tabIndex = 0; del.setAttribute('aria-label', `Hapus ${f.name}`);
      const ask = ev => { ev.stopPropagation(); askDelete(f, list); };
      del.onclick = ask; del.onkeydown = ev => { if (ev.key === 'Enter' || ev.key === ' ') ask(ev); };
      b.appendChild(del);
    }
    list.appendChild(b);
  });
  if (category === CUSTOM_CATEGORY && !items.length) {
    const p = document.createElement('p'); p.className = 'hint'; p.style.gridColumn = '1/-1';
    p.textContent = 'Unggah gambar template (misalnya dari Pinterest) yang punya kotak kosong untuk foto. Gambar hanya disimpan di perangkat ini.';
    list.appendChild(p);
  }
  const cur = list.querySelector('[aria-pressed="true"]');
  if (cur && !document.body.classList.contains('intro-open')) cur.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
function askDelete(f, list) {
  list.querySelectorAll('.del-confirm').forEach(x => x.remove());
  const box = document.createElement('div'); box.className = 'del-confirm';
  box.innerHTML = `<span>Hapus "${escapeHtml(f.name)}"?</span>`;
  const yes = document.createElement('button'); yes.className = 'btn btn-small btn-danger'; yes.type = 'button'; yes.textContent = 'Ya, hapus';
  const no = document.createElement('button'); no.className = 'btn btn-small'; no.type = 'button'; no.textContent = 'Batal';
  yes.onclick = async () => {
    await dbDel(f.id).catch(() => {});
    customFrames = customFrames.filter(x => x.id !== f.id); thumbFrameCache.delete(f.id);
    if (frame.id === f.id) setFrame(FRAMES[0].id, true);
    renderFrameList();
  };
  no.onclick = () => box.remove();
  box.append(yes, no); list.prepend(box); no.focus();
}
const escapeHtml = s => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function setFrame(id, keepCategory) {
  const f = findFrame(id); if (!f || shooting || (f.artwork && !f.fg) || (parked && f.fixedBackground)) return;
  frame = f; store.set('frame', f.id); galleryMessage('');
  if (!keepCategory) { category = f.category; }
  // pindahkan foto ke bingkai baru sesuai urutan; yang tidak muat jadi foto cadangan
  const list = photos.filter(Boolean);
  photos = list.slice();
  while (photos.length < n()) photos.push(null);
  selected.clear(); clearStickers(); resetVideo();
  if (mode === 'result' && !allFilled()) mode = 'select';
  renderTabs(); renderFrameList(); layoutStage(true); updateUi(); refresh(); scheduleBlob();
  updatePoseText();
}

// ---------------- Panel hasil ----------------
const thumbCache = new WeakMap();
function photoThumb(p) {
  let u = thumbCache.get(p);
  if (!u) {
    const c = document.createElement('canvas'); const k = 160 / Math.max(p.width, p.height);
    c.width = Math.round(p.width * k); c.height = Math.round(p.height * k);
    c.getContext('2d').drawImage(p, 0, 0, c.width, c.height);
    u = c.toDataURL('image/jpeg', 0.8); thumbCache.set(p, u);
  }
  return u;
}
function renderTray() {
  const tray = $('tray'); tray.innerHTML = '';
  const extras = [];
  for (let i = n(); i < photos.length; i++) if (photos[i]) extras.push(i);
  $('trayBox').hidden = extras.length === 0;
  extras.forEach(i => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'tray-item' + (selected.has(i) ? ' selected' : '');
    b.dataset.index = String(i); b.setAttribute('aria-label', `Foto cadangan ${i - n() + 1}`); b.setAttribute('aria-pressed', String(selected.has(i)));
    const img = document.createElement('img'); img.src = photoThumb(photos[i]); img.alt = '';
    b.appendChild(img);
    b.onclick = () => { if (!suppressClick) toggleSelect(i); };
    attachDrag(b, () => i);
    tray.appendChild(b);
  });
}
function toggleSelect(i) {
  if (selected.has(i)) selected.delete(i);
  else { if (selected.size >= 2) selected.delete([...selected][0]); selected.add(i); }
  if (selected.size && landMq.matches && landTab.result !== 'foto') {
    landTab.result = 'foto';
    document.querySelector('.side-card').scrollTop = 0;
  }
  updateUi(); draw();
}
function swapPhotos(a, b) {
  if (a === b) return;
  [photos[a], photos[b]] = [photos[b], photos[a]];
  resetVideo(); selected.clear(); updateUi(); draw(); scheduleBlob();
}
$('retakeBtn').onclick = () => {
  const targets = [...selected].filter(i => i < n()).sort((a, b) => a - b);
  if (targets.length) { selected.clear(); shootInto(targets); }
};
$('swapBtn').onclick = () => { const [a, b] = [...selected]; if (b !== undefined) swapPhotos(a, b); };
$('clearSelBtn').onclick = () => { selected.clear(); updateUi(); draw(); };
// Cadangan keadaan hasil saat "Ganti bingkai" ditekan, untuk tombol "Batal ganti bingkai".
let frameBackup = null;
$('changeFrameBtn').onclick = () => {
  frameBackup = {
    frameId: frame.id, category, photos: photos.slice(), filter: { ...filter }, texts: currentTexts(),
    crops: photos.map(p => p?._crop),
    stickers: stickers.map(s => ({ ...s })),
  };
  mode = 'select'; selected.clear(); selSticker = -1; updateUi(); draw(); renderFrameList();
};
$('cancelFrameBtn').onclick = () => {
  const b = frameBackup; if (!b || shooting) return;
  frameBackup = null;
  if (!findFrame(b.frameId)) { updateUi(); return; }   // bingkai lama sudah dihapus
  if (frame.id !== b.frameId) setFrame(b.frameId);
  frameEdits.set(frame.id, b.texts); renderFrameFields();
  category = b.category; store.set('cat', category);
  photos = b.photos.slice(); filter = { ...b.filter }; store.set('filter', filter);
  b.crops.forEach((crop, i) => { if (crop) photos[i]._crop = crop; });
  stickers = b.stickers.map(s => ({ ...s })); selSticker = -1;
  selected.clear(); mode = 'result';
  renderTabs(); renderFrameList(); syncEffects(filter); resetVideo();
  updateUi(); stickersChanged(); refresh(); scheduleBlob();
  $('changeFrameBtn').focus();
};
$('seeResultBtn').onclick = () => { if (allFilled()) { frameBackup = null; mode = 'result'; updateUi(); draw(); scheduleBlob(); } };

// ---------------- Dua strip berbeda ----------------
function useStrip(state, index, nextMode) {
  ({ frame, photos, category, filter, stickers, frameEdits, textColor } = state);
  activeStrip = index; mode = nextMode; frameBackup = null;
  selSticker = -1; selected.clear(); dropTarget = -1;
  $('stripConfirm').hidden = $('resetConfirm').hidden = true;
  $('stickerText').value = $('downloadMsg').textContent = '';
  galleryMessage(''); fieldsFrame = null;
  store.set('frame', frame.id); store.set('cat', category); store.set('filter', filter);
  syncEffects(filter); renderStickerTools(); updatePoseText();
  renderTabs(); renderFrameList(); layoutStage(true); updateUi(); stickersChanged(); refresh();
}
function switchStrip(index) {
  if (!parked || addingStrip || shooting || mode !== 'result' || index === activeStrip) return;
  const next = parked;
  parked = currentStrip();
  useStrip(next, index, 'result');
}
function focusPanel(el) {
  if (landMq.matches) document.querySelector('.side-card').scrollTop = 0;
  else if (stacked.matches && el === $('stripDraft') && allFilled()) el.scrollIntoView({ block: 'end' });
  else el.scrollIntoView({ block: 'nearest' });
}
$('stripA').onclick = () => switchStrip(0);
$('stripB').onclick = () => switchStrip(1);
$('stripAdd').onclick = () => {
  if (parked || shooting || mode !== 'result' || frame.fixedBackground) return;
  parked = currentStrip(); addingStrip = true;
  landTab.select = 'bingkai';
  useStrip({ frame, category: frame.category, photos: Array(n()).fill(null), filter: { ...filter },
    stickers: [], frameEdits: new Map(), textColor }, 1, 'select');
  focusPanel($('stripDraft'));
};
$('stripCancel').onclick = () => {
  if (!addingStrip || shooting) return;
  const original = parked;
  parked = null; addingStrip = false; landTab.result = 'unduh';
  useStrip(original, 0, 'result');
  focusPanel($('stripAdd'));
};
$('stripApply').onclick = () => {
  if (!addingStrip || shooting || !allFilled()) return;
  addingStrip = false; landTab.result = 'unduh';
  background = { kind: 'mono', color: '#b3c9ab', ...background, layout: 'pair', source: 'first' };
  useStrip(currentStrip(), 1, 'result');
  focusPanel(landMq.matches ? $('stripPicker') : stageEl);
};
$('stripRemove').onclick = () => { $('stripConfirm').hidden = false; $('stripKeep').focus(); };
$('stripKeep').onclick = () => { $('stripConfirm').hidden = true; };
$('stripDelete').onclick = () => {
  if (!parked || shooting || addingStrip) return;
  const first = activeStrip === 0 ? currentStrip() : parked;
  parked = null;
  background = { ...background, layout: 'straight', source: 'first' };
  delete background.second; delete background.first;
  useStrip(first, 0, 'result');
};

// Latar hanya untuk sesi ini. Pilihan disembunyikan selama mengganti bingkai.
$('bgOpen').onclick = () => {
  if (mode !== 'result' || shooting || addingStrip || frame.fixedBackground) return;
  editBackground(frame, { sources: photos.slice(0, n()), filter, stickers, texts: currentTexts(), ...composition() }, value => {
    background = value;
    $('downloadMsg').textContent = '';
    resetVideo(); updateUi(); scheduleBlob();
  });
};

// reset
$('resetBtn').onclick = () => { $('resetConfirm').hidden = false; $('resetNo').focus(); };
$('resetNo').onclick = () => { $('resetConfirm').hidden = true; };
$('resetYes').onclick = () => {
  photos = new Array(n()).fill(null); selected.clear(); mode = 'select'; $('resetConfirm').hidden = true;
  frameEdits.clear(); renderFrameFields(); galleryMessage('');
  $('frameTextBox').open = false;
  background = null; parked = null; activeStrip = 0; addingStrip = false;
  renderTabs(); renderFrameList();
  clearStickers(); resetVideo(); frameBackup = null;
  updateUi(); refresh();
};

// ---------------- Pilih dan seret di bingkai ----------------
let suppressClick = false;
function stagePoint(e, copy) {
  const r = canvas.getBoundingClientRect();
  return framePoint(frame, activeBackground(), (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height, copy, composition());
}
canvas.addEventListener('click', e => {
  if (suppressClick || shooting) return;
  const p = stagePoint(e), i = hitSlot(frame, p.x, p.y);
  if (mode === 'select') { openCrop(i); return; }
  if (i >= 0 && photos[i]) toggleSelect(i);
});
canvas.addEventListener('mousemove', e => {
  const p = stagePoint(e), i = hitSlot(frame, p.x, p.y);
  canvas.classList.toggle('picking', !shooting && i >= 0 && (mode === 'result' || !!photos[i]?._crop));
});
attachDrag(canvas, e => {
  if (mode !== 'result' || shooting) return -1;
  const p = stagePoint(e); const i = hitSlot(frame, p.x, p.y);
  return i >= 0 && photos[i] ? i : -1;
});

let dragging = null;
document.addEventListener('touchmove', e => { if (dragging && dragging.active) e.preventDefault(); }, { passive: false });
function attachDrag(el, getIndex) {
  el.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    const idx = getIndex(e); if (idx < 0) return;
    dragging = { idx, x0: e.clientX, y0: e.clientY, active: false, touch: e.pointerType !== 'mouse', t0: performance.now(), id: e.pointerId, el };
    if (dragging.touch) dragging.timer = setTimeout(() => { if (dragging && !dragging.moved) beginDrag(e); }, 280);
  });
}
function beginDrag(e) {
  if (!dragging || dragging.active) return;
  dragging.active = true;
  try { dragging.el.setPointerCapture(dragging.id); } catch { /* abaikan */ }
  const g = document.createElement('div'); g.className = 'drag-ghost';
  const img = document.createElement('img'); img.src = photoThumb(photos[dragging.idx]); g.appendChild(img);
  document.body.appendChild(g); dragging.ghost = g; moveGhost(e.clientX ?? dragging.x0, e.clientY ?? dragging.y0);
  if (navigator.vibrate) navigator.vibrate(15);
}
function moveGhost(x, y) { if (dragging && dragging.ghost) { dragging.ghost.style.left = x + 'px'; dragging.ghost.style.top = y + 'px'; } }
function dropIndexAt(x, y) {
  const el = document.elementFromPoint(x, y);
  if (!el) return -1;
  const ti = el.closest && el.closest('.tray-item');
  if (ti) return +ti.dataset.index;
  if (el === canvas) {
    const p = stagePoint({ clientX: x, clientY: y });
    if (p.copy != null && parked && p.copy !== activeStrip) return -1;
    return hitSlot(frame, p.x, p.y);
  }
  return -1;
}
document.addEventListener('pointermove', e => {
  if (!dragging || e.pointerId !== dragging.id) return;
  const d = Math.hypot(e.clientX - dragging.x0, e.clientY - dragging.y0);
  if (!dragging.active) {
    if (d > 8) {
      dragging.moved = true;
      if (dragging.touch) { clearTimeout(dragging.timer); dragging = null; return; } // geser halaman biasa
      beginDrag(e);
    } else return;
  }
  moveGhost(e.clientX, e.clientY);
  const t = dropIndexAt(e.clientX, e.clientY);
  const nt = t !== dragging.idx ? t : -1;
  const slotT = nt >= 0 && nt < n() ? nt : -1;
  if (slotT !== dropTarget) { dropTarget = slotT; draw(); }
  document.querySelectorAll('.tray-item').forEach(b => b.classList.toggle('droptarget', +b.dataset.index === nt));
});
function endDrag(e, cancel) {
  if (!dragging || (e && e.pointerId !== dragging.id)) return;
  clearTimeout(dragging.timer);
  if (dragging.active) {
    const t = cancel ? -1 : dropIndexAt(e.clientX, e.clientY);
    dragging.ghost && dragging.ghost.remove();
    const from = dragging.idx;
    dragging = null; dropTarget = -1;
    document.querySelectorAll('.tray-item').forEach(b => b.classList.remove('droptarget'));
    suppressClick = true; setTimeout(() => { suppressClick = false; }, 50);
    if (t >= 0 && t !== from && photos[t] !== undefined) swapPhotos(from, t); else draw();
  } else dragging = null;
}
document.addEventListener('pointerup', e => endDrag(e, false));
document.addEventListener('pointercancel', e => endDrag(e, true));

// ---------------- Unduh ----------------
let blobPromise = null, blobTimer = 0;
function scheduleBlob() {
  blobPromise = null; clearTimeout(blobTimer);
  if (mode !== 'result' || addingStrip || shooting || !allFilled()) return;
  blobTimer = setTimeout(() => { blobPromise = makeBlob(); }, 300);
}
function makeBlob() {
  const c = resultCanvas(frame, 2400, { sources: photos.slice(0, n()), numbers: false, filter, stickers, texts: currentTexts(), ...composition() });
  return new Promise(r => c.toBlob(r, 'image/png'));
}
function fileName(ext = 'png') {
  const d = new Date(), p = x => String(x).padStart(2, '0');
  return `photobooth-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.${ext}`;
}
const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
// Simpan file: di iPhone lewat menu Bagikan, selain itu unduhan biasa.
async function saveBlob(blob, name, msg, okText) {
  const file = new File([blob], name, { type: blob.type });
  if (isIOS && navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'Photobooth' }); msg.textContent = okText; return; }
    catch (e) { if (e.name === 'AbortError') { msg.textContent = ''; return; } }
  }
  const url = URL.createObjectURL(blob);
  if (isIOS) {
    window.open(url, '_blank'); msg.textContent = 'Tekan lama gambar untuk menyimpan.';
  } else {
    const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    msg.textContent = okText;
  }
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
$('downloadBtn').onclick = async () => {
  const btn = $('downloadBtn'), msg = $('downloadMsg');
  btn.disabled = true; msg.textContent = 'Menyiapkan foto…';
  try {
    const blob = await (blobPromise || makeBlob());
    await saveBlob(blob, fileName('png'), msg, 'Foto tersimpan.');
  } catch (e) {
    console.error(e); msg.textContent = 'Gagal menyiapkan foto. Coba lagi.';
  } finally { btn.disabled = false; }
};

// ---------------- Video boomerang ----------------
let videoResult = null, videoJob = null;
const preview = $('videoPreview'), previewBtn = $('videoBtn'), videoDl = $('videoDlBtn');
function showVideoPreview(show) {
  preview.hidden = !show;
  previewBtn.textContent = show ? 'Tutup pratinjau video' : 'Pratinjau video HD';
  previewBtn.setAttribute('aria-expanded', String(show));
  if (!show) { preview.pause(); return; }
  if (!preview.hasAttribute('src')) preview.src = URL.createObjectURL(videoResult.blob);
  preview.play().catch(() => {}); // Kontrol putar tetap tersedia jika autoplay diblokir.
}
function resetVideo() {
  videoJob?.abort();
  videoResult = null;
  showVideoPreview(false);
  if (preview.hasAttribute('src')) {
    URL.revokeObjectURL(preview.src); preview.removeAttribute('src'); preview.load();
  }
}
async function prepareVideo(download) {
  const msg = $('downloadMsg'), list = photos.slice(0, n());
  if (!canAnimate(list) || videoJob || addingStrip) return;
  const job = new AbortController();
  videoJob = job;
  previewBtn.disabled = videoDl.disabled = true;
  try {
    if (!videoResult) {
      msg.textContent = 'Menyiapkan video HD…';
      const result = await makeBoomerang(frame, list, {
        filter, stickers, texts: currentTexts(), ...composition(),
      }, p => {
        if (!job.signal.aborted) msg.textContent = `Membuat video HD… ${Math.round(p * 100)}%`;
      }, job.signal);
      if (job.signal.aborted) return;
      videoResult = result;
    }
    const { blob, ext } = videoResult;
    const format = ext === 'mp4' ? 'MP4' : 'WebM';
    msg.textContent = ext === 'mp4' ? '' : 'Browser ini menggunakan video WebM karena MP4 tidak tersedia.';
    if (download) await saveBlob(blob, fileName(ext), msg, `Video HD (${format}) tersimpan.`);
    else showVideoPreview(true);
  } catch (err) {
    if (!job.signal.aborted) {
      console.error(err);
      msg.textContent = 'Gagal menyiapkan video HD. Coba lagi di Chrome atau Safari terbaru.';
    }
  } finally {
    if (job.signal.aborted) msg.textContent = '';
    videoJob = null;
    previewBtn.disabled = videoDl.disabled = false;
  }
}
previewBtn.onclick = () => preview.hidden ? prepareVideo(false) : showVideoPreview(false);
videoDl.onclick = () => prepareVideo(true);

// ---------------- Efek foto ----------------
function comparePhoto(before) {
  comparing = before;
  $('fxBefore').setAttribute('aria-pressed', String(before));
  $('fxAfter').setAttribute('aria-pressed', String(!before));
  draw();
}
const syncEffects = setupEffectControls(filter, value => {
  filter = value;
  store.set('filter', filter);
  resetVideo(); scheduleBlob(); comparePhoto(false);
}, comparePhoto);
$('fxOpen').onclick = () => { $('fxDialog').showModal(); draw(); };
$('fxDone').onclick = () => $('fxDialog').close();
$('fxDialog').onclose = () => {
  $('fxPreview').width = 1;
  comparePhoto(false);
};

// ---------------- Stiker & teks ----------------
function handleRadius() {
  const bg = activeBackground();
  return 22 / Math.max(.0001, dispScale * (bg ? placements(frame, bg, composition())[activeStrip].scale : 1));
}
function stickersChanged() {
  resetVideo(); scheduleBlob(); draw();
  $('clearStickersBtn').hidden = stickers.length === 0;
  canvas.style.touchAction = mode === 'result' && stickers.length ? 'none' : '';
  const s = stickers[selSticker];
  $('addTextBtn').textContent = s && s.kind === 'text' ? 'Ubah teks' : 'Tambah teks';
}
function clearStickers() { stickers = []; selSticker = -1; stickersChanged(); $('stickerText').value = ''; }
function addSticker(s) {
  // letakkan di tengah bingkai dengan sedikit acak supaya tidak menumpuk persis
  const jitter = () => (Math.random() - 0.5) * Math.min(frame.w, frame.h) * 0.15;
  s.x = frame.w / 2 + jitter(); s.y = frame.h / 2 + jitter(); s.rot = 0;
  stickers.push(s); selSticker = stickers.length - 1; stickersChanged();
}
function renderStickerTools() {
  const grid = $('emojiGrid'); grid.innerHTML = '';
  EMOJIS.forEach(em => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'emoji-btn'; b.textContent = em;
    b.setAttribute('aria-label', `Tambah stiker ${em}`);
    b.onclick = () => addSticker({ kind: 'emoji', text: em, size: Math.min(frame.w, frame.h) * 0.2, color: '#000' });
    grid.appendChild(b);
  });
  const row = $('colorRow'); row.innerHTML = '';
  TEXT_COLORS.forEach(c => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'color-btn'; b.style.background = c;
    b.setAttribute('aria-label', `Warna teks ${c}`); b.setAttribute('aria-pressed', String(c === textColor));
    b.onclick = () => {
      textColor = c; renderStickerTools();
      const s = stickers[selSticker]; if (s && s.kind === 'text') { s.color = c; stickersChanged(); }
    };
    row.appendChild(b);
  });
}
$('addTextBtn').onclick = () => {
  const text = $('stickerText').value.trim();
  const s = stickers[selSticker];
  if (s && s.kind === 'text') {
    if (!text) { $('stickerText').focus(); return; }
    s.text = text; s.color = textColor; stickersChanged(); return;
  }
  if (!text) { $('stickerText').focus(); return; }
  addSticker({ kind: 'text', text, color: textColor, size: Math.min(frame.w, frame.h) * 0.14 });
};
$('stickerText').onkeydown = e => { if (e.key === 'Enter') $('addTextBtn').click(); };
$('clearStickersBtn').onclick = clearStickers;
function selectSticker(i) {
  selSticker = i;
  const s = stickers[i];
  if (s && s.kind === 'text') { $('stickerText').value = s.text; textColor = s.color; renderStickerTools(); }
  else if (!s) $('stickerText').value = '';
  stickersChanged();
}
document.addEventListener('keydown', e => {
  if (mode !== 'result' || selSticker < 0 || $('cropDialog').open || $('fxDialog').open || $('bgDialog').open) return;
  const tag = document.activeElement && document.activeElement.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;
  if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); stickers.splice(selSticker, 1); selectSticker(-1); }
  else if (e.key === 'Escape') selectSticker(-1);
});

// Seret, ubah ukuran, putar (pegangan biru atau dua jari), hapus (pegangan merah).
const stPointers = new Map();
let stGesture = null;
function gestureFromPointers() {
  const s = stickers[selSticker]; if (!s) return null;
  const pts = [...stPointers.values()];
  if (pts.length >= 2) {
    const [a, b] = pts;
    return { kind: 'pinch', s, d0: Math.hypot(b.x - a.x, b.y - a.y), a0: Math.atan2(b.y - a.y, b.x - a.x), size0: s.size, rot0: s.rot || 0,
      c0: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, x0: s.x, y0: s.y };
  }
  return null;
}
canvas.addEventListener('pointerdown', e => {
  if (mode !== 'result' || shooting) return;
  const p = stagePoint(e, stPointers.values().next().value?.copy);
  if (!Number.isFinite(p.x)) { if (selSticker >= 0) selectSticker(-1); return; }
  if (p.copy != null && parked && !addingStrip) switchStrip(p.copy);
  if (stGesture && stPointers.size >= 1 && stickers[selSticker]) {
    // jari kedua: mulai cubit/putar
    stPointers.set(e.pointerId, p); try { canvas.setPointerCapture(e.pointerId); } catch { /* abaikan */ }
    stGesture = gestureFromPointers() || stGesture;
    e.stopImmediatePropagation(); e.preventDefault(); return;
  }
  const hit = hitSticker(stickers, selSticker, p.x, p.y, handleRadius());
  if (!hit) { if (selSticker >= 0) selectSticker(-1); return; }
  e.stopImmediatePropagation(); e.preventDefault();
  suppressClick = true;
  if (hit.part === 'del') { stickers.splice(hit.index, 1); selectSticker(-1); return; }
  if (hit.index !== selSticker) selectSticker(hit.index);
  // pindahkan ke paling atas
  if (hit.part === 'body' && selSticker !== stickers.length - 1) {
    const [s] = stickers.splice(selSticker, 1); stickers.push(s); selSticker = stickers.length - 1;
  }
  const s = stickers[selSticker];
  stPointers.clear(); stPointers.set(e.pointerId, p);
  try { canvas.setPointerCapture(e.pointerId); } catch { /* abaikan */ }
  stGesture = hit.part === 'scale'
    ? { kind: 'scale', s, d0: Math.hypot(p.x - s.x, p.y - s.y), a0: Math.atan2(p.y - s.y, p.x - s.x), size0: s.size, rot0: s.rot || 0 }
    : { kind: 'move', s, dx: s.x - p.x, dy: s.y - p.y };
  draw();
}, { capture: true });
canvas.addEventListener('pointermove', e => {
  if (!stGesture || !stPointers.has(e.pointerId)) return;
  const p = stagePoint(e, stPointers.get(e.pointerId).copy); stPointers.set(e.pointerId, p);
  const g = stGesture, s = g.s, minSize = Math.min(frame.w, frame.h) * 0.03, maxSize = Math.max(frame.w, frame.h) * 0.8;
  if (g.kind === 'move') { s.x = p.x + g.dx; s.y = p.y + g.dy; }
  else if (g.kind === 'scale') {
    const d = Math.hypot(p.x - s.x, p.y - s.y), a = Math.atan2(p.y - s.y, p.x - s.x);
    s.size = Math.min(maxSize, Math.max(minSize, g.size0 * d / Math.max(1, g.d0))); s.rot = g.rot0 + a - g.a0;
  } else if (g.kind === 'pinch') {
    const [a, b] = [...stPointers.values()];
    const d = Math.hypot(b.x - a.x, b.y - a.y), ang = Math.atan2(b.y - a.y, b.x - a.x);
    s.size = Math.min(maxSize, Math.max(minSize, g.size0 * d / Math.max(1, g.d0))); s.rot = g.rot0 + ang - g.a0;
    s.x = g.x0 + (a.x + b.x) / 2 - g.c0.x; s.y = g.y0 + (a.y + b.y) / 2 - g.c0.y;
  }
  measure(s); draw();
  e.stopImmediatePropagation();
}, { capture: true });
function stickerPointerEnd(e) {
  if (!stPointers.has(e.pointerId)) return;
  stPointers.delete(e.pointerId);
  e.stopImmediatePropagation();
  if (stPointers.size === 0) { stGesture = null; setTimeout(() => { suppressClick = false; }, 50); stickersChanged(); }
  else if (stGesture && stGesture.kind === 'pinch') {
    // sisa satu jari: lanjut geser
    const [p] = [...stPointers.values()], s = stGesture.s;
    stGesture = { kind: 'move', s, dx: s.x - p.x, dy: s.y - p.y };
  }
}
canvas.addEventListener('pointerup', stickerPointerEnd, { capture: true });
canvas.addEventListener('pointercancel', stickerPointerEnd, { capture: true });

// ---------------- Bingkai saya (unggah) ----------------
$('uploadInput').onchange = async e => {
  const file = e.target.files && e.target.files[0]; e.target.value = '';
  if (file) await handleUpload(file);
};
const listEl = $('frameList');
listEl.addEventListener('dragover', e => { if (category === CUSTOM_CATEGORY) { e.preventDefault(); listEl.classList.add('dragover'); } });
listEl.addEventListener('dragleave', () => listEl.classList.remove('dragover'));
listEl.addEventListener('drop', e => {
  listEl.classList.remove('dragover');
  if (category !== CUSTOM_CATEGORY) return;
  e.preventDefault(); const f = e.dataTransfer.files && e.dataTransfer.files[0];
  if (f && /^image\//.test(f.type)) handleUpload(f);
});
async function handleUpload(file) {
  let work;
  try { work = await fileToWorkCanvas(file); } catch { alertInline('Gambar tidak bisa dibuka. Coba file PNG atau JPG lain.'); return; }
  const result = await openEditor(work, 'Bingkai saya ' + (customFrames.length + 1));
  if (!result) return;
  const id = 'custom-' + Date.now().toString(36);
  try {
    const f = await saveCustom({ id, work, ...result });
    customFrames.push(f); category = CUSTOM_CATEGORY; store.set('cat', category);
    if (parked && f.fixedBackground) {
      alertInline('Bingkai tersimpan. Gunakan secara terpisah karena sudah memiliki latar.');
      return;
    }
    setFrame(f.id);
  } catch (e) { console.error(e); alertInline('Bingkai gagal disimpan di perangkat ini.'); }
}
function alertInline(t) { $('progressText').textContent = t; }

// ---------------- Saran gaya ----------------
const poseCard = $('poseCard'), poseShowBtn = $('poseShowBtn'), poseCount = $('poseCount');
let poseHidden = store.get('poseHidden', false), poseIdx = 0, detected = 0, detectorState = 'loading', manualCount = null, hideForShot = false;
const faces = new FaceCounter(
  c => { detected = c; if (manualCount === null) { poseIdx = 0; updatePoseText(true); } updateCountLabel(); },
  st => {
    if (st === 'failed' && detectorState !== 'failed') { detectorState = 'failed'; if (manualCount === null) { manualCount = 1; poseCount.value = '1'; } updateCountLabel(); updatePoseText(); }
    else if (st === 'ready') { detectorState = 'ready'; updateCountLabel(); }
    else if (st === 'noface' || st === 'ok') { const h = $('poseHint'); h.hidden = st !== 'noface' || manualCount !== null; h.textContent = 'Mendekat sedikit ke kamera supaya wajah terdeteksi.'; }
  });
const effCount = () => manualCount ?? (detected || 1);
function updateCountLabel() {
  const o = poseCount.options[0];
  o.textContent = detectorState === 'failed' ? 'Otomatis (tidak tersedia)' : detectorState === 'loading' ? 'Mendeteksi…' : `Terdeteksi: ${detected} orang`;
  o.disabled = detectorState === 'failed';
}
function updatePoseText(animate) {
  const list = poseList(effCount(), frame.category);
  const [title, desc] = list[poseIdx % list.length];
  $('poseTitle').textContent = title; $('poseDesc').textContent = desc;
  $('poseIcon').innerHTML = peopleSvg(effCount());
  if (animate && !reduceMotion) { poseCard.classList.remove('pose-anim'); void poseCard.offsetWidth; poseCard.classList.add('pose-anim'); }
}
function nextPose() { poseIdx++; updatePoseText(true); }
function showPoseUi() {
  // saran gaya hanya saat memotret; di panel hasil kartu tidak menutupi foto
  const visible = cameraOn && !hideForShot && (mode !== 'result' || shooting);
  poseCard.classList.toggle('during-shot', shooting);
  poseCard.hidden = !visible || poseHidden;
  // HP/tablet: tombol lampu selalu di samping shutter dan berfungsi membuka/menutup kartu
  const toggle = touchShutter.matches;
  poseShowBtn.hidden = shooting || !visible || (!toggle && !poseHidden);
  poseShowBtn.setAttribute('aria-label', poseHidden ? 'Tampilkan saran gaya' : 'Sembunyikan saran gaya');
  poseShowBtn.setAttribute('aria-pressed', String(!poseHidden));
}
function hidePoseForShot(v) { hideForShot = v; showPoseUi(); }
$('poseHideBtn').onclick = () => { poseHidden = true; store.set('poseHidden', true); showPoseUi(); poseShowBtn.focus(); };
poseShowBtn.onclick = () => { poseHidden = !poseHidden; store.set('poseHidden', poseHidden); showPoseUi(); if (!poseHidden && !touchShutter.matches) $('poseHideBtn').focus(); };
$('poseNextBtn').onclick = nextPose;
poseCount.onchange = () => { manualCount = poseCount.value === 'auto' ? null : +poseCount.value; poseIdx = 0; updatePoseText(true); $('poseHint').hidden = true; };

// ---------------- UI umum ----------------
let stageBackground = null;
function updateUi() {
  const result = mode === 'result';
  $('stripDraft').hidden = !addingStrip;
  $('stripDraft').inert = shooting;
  $('stripCount').textContent = `${filledSlots()} / ${n()} foto`;
  $('stripApply').disabled = !allFilled() || shooting;
  $('stripHelp').textContent = allFilled() ? 'Strip 2 siap digabungkan dengan strip 1.'
    : 'Pilih bingkai, lalu ambil foto atau isi dari galeri. Strip 1 tetap tersimpan.';
  $('stripPicker').hidden = !parked || addingStrip || !result || shooting;
  $('stripName').textContent = frame.name;
  $('stripA').setAttribute('aria-pressed', String(activeStrip === 0));
  $('stripB').setAttribute('aria-pressed', String(activeStrip === 1));
  $('stripAdd').hidden = !result || !!parked || !!frame.fixedBackground;
  $('bgOpen').hidden = !result || addingStrip || !!frame.fixedBackground;
  $('bgLabel').textContent = parked || background?.layout === 'pair' ? 'Atur strip & latar' : background ? 'Ganti latar belakang' : 'Tambah latar belakang';
  $('downloadBtn').parentElement.hidden = addingStrip;
  if (stageBackground !== activeBackground()) {
    stageBackground = activeBackground();
    layoutStage(true);
  }
  if (fieldsFrame !== frame) renderFrameFields();
  $('photoTools').hidden = shooting;
  $('fxOpen').disabled = shooting;
  $('effectPanel').inert = shooting;
  if (shooting && comparing) comparePhoto(false);
  $('cropBtn').hidden = shooting || !photos.slice(0, n()).some(p => p?._crop);
  const galleryIndex = selectedGallery();
  $('cropLabel').textContent = galleryIndex === undefined ? 'Atur posisi & zoom' : `Atur posisi & zoom foto ${galleryIndex + 1}`;
  $('frameTextBox').inert = shooting;
  $('resultPanel').inert = shooting;
  $('galleryLabel').textContent = !result ? 'Dari galeri' : selected.size ? 'Ganti dari galeri' : 'Tambah cadangan';
  const animated = !addingStrip && canAnimate(photos.slice(0, n()));
  $('videoBtn').hidden = $('videoDlBtn').hidden = !animated;
  switchBtn.disabled = !cameraOn || shooting;
  $('selectPanel').hidden = result; $('resultPanel').hidden = !result;
  const empty = firstEmpty() >= 0, any = photos.some(Boolean);
  shootBtn.textContent = filledSlots() > 0 && empty ? 'Lanjut foto' : 'Mulai foto';
  shootBtn.disabled = shooting || !empty || result;
  shootHint.textContent = shooting ? 'Bersiap… lihat ke kamera!'
    : result ? 'Semua slot sudah terisi.'
    : !cameraOn ? (touchShutter.matches ? 'Ketuk tombol bulat untuk mengaktifkan kamera atau pilih foto dari galeri.' : 'Aktifkan kamera atau pilih foto dari galeri.')
    : empty ? `${frame.name}: ${n()} foto. Tekan tombol untuk mulai.` : 'Bingkai sudah penuh.';
  $('progressText').textContent = shooting ? `Foto ${Math.min(n(), filledSlots() + 1)} dari ${n()}` : (any ? `${filledSlots()} dari ${n()} slot terisi.` : `${frame.name} · ${n()} foto.`);
  $('seeResultBtn').hidden = !(allFilled() && !result);
  $('cancelFrameBtn').hidden = !(frameBackup && !result && !shooting);
  $('resetBox').hidden = !any || shooting || addingStrip;
  const sel = [...selected];
  const slotSel = sel.filter(i => i < n());
  $('retakeBtn').disabled = shooting || slotSel.length === 0;
  $('retakeBtn').textContent = slotSel.length > 1 ? `Ulang ${slotSel.length} foto ini` : 'Ulang foto ini';
  $('swapBtn').disabled = shooting || sel.length !== 2;
  $('clearSelBtn').disabled = sel.length === 0;
  document.querySelectorAll('.frame-item').forEach(b => { b.disabled = shooting || !!b.dataset.loading; });
  if (result) renderTray();
  canvas.style.touchAction = result && stickers.length ? 'none' : '';
  const bar = $('shutterBar'), sh = $('shutterBtn');
  const showBar = touchShutter.matches && !result && !shooting && (empty || !cameraOn);
  bar.hidden = !showBar; $('stage').classList.toggle('has-shutter', showBar);
  sh.classList.toggle('off', !cameraOn);
  sh.setAttribute('aria-label', !cameraOn ? 'Aktifkan kamera' : filledSlots() > 0 ? 'Lanjut foto' : 'Mulai foto');
  $('shutterSwitchBtn').hidden = !cameraOn;
  if (typeof renderLandTabs === 'function') renderLandTabs();
  renderLens();
  showPoseUi();
}

// ---------------- Mulai ----------------
// ---------------- Tampilan pembuka ----------------
// Muncul setiap kali halaman dibuka atau di-refresh (bukan saat Ulangi dari awal di dalam aplikasi).
(function intro() {
  const box = $('intro'), btn = $('introStart'), skip = $('introSkip');
  box.hidden = false; document.body.classList.add('intro-open');
  setTimeout(() => btn.focus(), 50);
  const close = () => {
    document.body.classList.remove('intro-open'); box.classList.add('closing');
    if (landMq.matches) document.querySelector('.side-card').scrollTop = 0;
    setTimeout(() => { box.hidden = true; }, 360);
    document.removeEventListener('keydown', onKey);
    window.scrollTo(0, 0);
  };
  const onKey = e => {
    if (e.key === 'Escape') { close(); skip.blur(); }
    else if (e.key === 'Tab') {
      const buttons = [...box.querySelectorAll('button:not([hidden])')];
      const index = buttons.indexOf(document.activeElement);
      e.preventDefault(); buttons[(index + (e.shiftKey ? -1 : 1) + buttons.length) % buttons.length].focus();
    }
  };
  document.addEventListener('keydown', onKey);
  btn.onclick = () => { close(); $('stage').scrollIntoView({ block: 'center' }); startCamera(); };
  skip.onclick = () => { close(); };
  $('introGallery').onclick = () => { close(); galleryInput.click(); };
})();

// ---------------- Aplikasi yang bisa di-install (PWA) ----------------
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
let installEvt = null;
function renderInstall() {
  const can = !!installEvt && !standalone();
  $('installBtn').hidden = !can; $('installBtn2').hidden = !can;
  // iPhone/iPad Safari tidak punya tombol install otomatis: tampilkan petunjuk
  $('iosInstallHint').hidden = !(isIOS && !standalone() && !installEvt);
}
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; renderInstall(); });
window.addEventListener('appinstalled', () => { installEvt = null; renderInstall(); });
async function doInstall() {
  if (!installEvt) return;
  installEvt.prompt();
  try { await installEvt.userChoice; } catch (e) {}
  installEvt = null; renderInstall();
}
$('installBtn').onclick = doInstall; $('installBtn2').onclick = doInstall;
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  window.addEventListener('load', async () => {
    try {
      const reg = await navigator.serviceWorker.register('sw.js');
      const offer = w => { $('updateToast').hidden = false; $('updateBtn').onclick = () => w.postMessage('skipWaiting'); };
      if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const w = reg.installing;
        w && w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) offer(w); });
      });
      let reloaded = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloaded && !$('updateToast').hidden) { reloaded = true; location.reload(); } });
    } catch (e) { console.info('Service worker tidak aktif:', e && e.message); }
  });
}

(async function init() {
  renderInstall();
  applyLand(); renderLandTabs();
  document.body.classList.toggle('touch-shutter', touchShutter.matches);
  photos = new Array(n()).fill(null);
  updateCountLabel(); updatePoseText();
  renderStickerTools();
  renderTabs(); renderFrameList(); layoutStage(true); updateUi();
  const savedArt = initialFrame.artwork ? loadArtwork(initialFrame).catch(() => null) : null;
  customFrames = await loadCustomFrames();
  await savedArt;
  const saved = store.get('frame', null);
  const target = findFrame(saved);
  if (target && saved !== frame.id && (!target.artwork || target.fg) && !shooting && !photos.some(Boolean)) setFrame(saved);
  else if (category === CUSTOM_CATEGORY) renderFrameList();
})();

// untuk pengujian otomatis
window.__pb = { get state() { return { frame: frame.id, mode, photos: photos.map(Boolean), ids: photos.map(p => (p ? p._id : 0)), selected: [...selected] }; }, setFrame, swapPhotos, allFrames };
