// Saran gaya foto + deteksi jumlah wajah di perangkat (MediaPipe Face Detector).
// Gambar kamera tidak pernah dikirim ke mana pun.

const MP_VERSION = '1.4.0';
const MP_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}/vision_bundle.mjs`;
const MP_WASM = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}/wasm`;
const MODEL = 'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/latest/blaze_face_short_range.tflite';

export const POSES = {
  1: [
    ['Tangan di dagu', 'Topang dagu dengan satu tangan, tatap lensa dengan percaya diri.'],
    ['Lirik samping', 'Putar badan sedikit, lalu lirik ke kamera sambil senyum tipis.'],
    ['Tanda peace', 'Angkat dua jari di dekat pipi dan miringkan kepala sedikit.'],
    ['Tertawa lepas', 'Pura-pura dengar cerita lucu dan tertawa sambil menutup mulut.'],
    ['Pose berpikir', 'Letakkan telunjuk di pelipis dan pandang ke atas.'],
    ['Hati dengan tangan', 'Bentuk hati dengan dua tangan di depan dada.'],
    ['Kejutan!', 'Buka mulut lebar dan tempelkan kedua tangan di pipi.'],
  ],
  2: [
    ['Punggung ke punggung', 'Saling bersandar punggung, lipat tangan, senyum ke kamera.'],
    ['Hati berdua', 'Masing-masing membentuk setengah hati, satukan di tengah.'],
    ['Bisik rahasia', 'Satu orang berbisik, yang lain pura-pura kaget.'],
    ['Rangkulan', 'Rangkul bahu satu sama lain dan dekatkan kepala.'],
    ['Pipi ke pipi', 'Tempelkan pipi lalu senyum lebar bersama.'],
    ['Saling tunjuk', 'Saling menunjuk ke arah teman sambil tertawa.'],
    ['Tos!', 'Angkat tangan untuk tos tepat saat hitungan habis.'],
  ],
  3: [
    ['Tumpuk kepala', 'Berbaris rapat, kepala bertumpuk dari atas ke bawah.'],
    ['Lompat bareng', 'Hitung bersama lalu lompat saat foto diambil.'],
    ['Peace kompak', 'Semua angkat tanda peace dengan gaya berbeda.'],
    ['Formasi segitiga', 'Satu di depan agak jongkok, sisanya berdiri di belakang.'],
    ['Wajah lucu', 'Semua pasang ekspresi paling konyol yang bisa dibuat.'],
    ['Tunjuk kamera', 'Semua menunjuk ke kamera dengan wajah bersemangat.'],
    ['Pelukan grup', 'Saling rangkul erat dan miringkan badan ke satu arah.'],
  ],
  5: [
    ['Dua baris', 'Barisan depan jongkok, barisan belakang berdiri.'],
    ['Tangan ke atas', 'Semua angkat tangan tinggi-tinggi dan bersorak.'],
    ['Merapat ke tengah', 'Semua condong ke tengah supaya muat di bingkai.'],
    ['Gelombang', 'Miringkan badan bergantian kiri dan kanan.'],
    ['Pose superhero', 'Tangan di pinggang, dagu terangkat, gagah!'],
    ['Lingkaran tangan', 'Satukan tangan di tengah seperti mau bersorak tim.'],
    ['Candid seru', 'Ngobrol dan tertawa seperti biasa, abaikan kamera.'],
  ],
};
const THEMED = {
  'Pernikahan': [['Kening bersentuhan', 'Tempelkan kening, pejamkan mata, senyum lembut.'], ['Pegang cincin', 'Tunjukkan tangan dengan cincin ke arah kamera.']],
  'Ulang Tahun': [['Tiup lilin', 'Pura-pura meniup lilin dengan pipi menggembung.'], ['Topi pesta', 'Tunjuk kepala seolah memakai topi pesta.']],
  'Liburan & Tahun Baru': [['Hitung mundur', 'Angkat jari 3, 2, 1 lalu bersorak!'], ['Bersulang', 'Angkat gelas khayalan dan bersulang.']],
  'Wisuda': [['Lempar toga', 'Pura-pura melempar topi toga ke udara.'], ['Pegang ijazah', 'Gulung kertas dan pamerkan dengan bangga.']],
};

export function categoryOf(n) { return n <= 1 ? 1 : n === 2 ? 2 : n <= 4 ? 3 : 5; }

export function poseList(count, frameCategory) {
  const base = POSES[categoryOf(count)];
  const extra = THEMED[frameCategory] || [];
  return extra.length ? [extra[0], ...base.slice(0, 3), extra[1], ...base.slice(3)] : base;
}

// Ilustrasi orang sederhana sesuai jumlah (SVG).
export function peopleSvg(count) {
  const n = Math.min(count <= 1 ? 1 : count === 2 ? 2 : count <= 4 ? 3 : 5, 5);
  const w = 48, step = w / (n + 1);
  let s = '';
  for (let i = 1; i <= n; i++) {
    const x = step * i, r = n > 3 ? 3.4 : 5;
    s += `<circle cx="${x}" cy="${18 - r}" r="${r}" fill="#F97316"/><path d="M${x - r * 1.5} 40 Q${x - r * 1.5} ${22} ${x} ${22} Q${x + r * 1.5} 22 ${x + r * 1.5} 40Z" fill="#F97316"/>`;
  }
  return `<svg viewBox="0 0 48 44" aria-hidden="true">${s}</svg>`;
}

export class FaceCounter {
  constructor(onCount, onStatus) {
    this.onCount = onCount; this.onStatus = onStatus;
    this.detector = null; this.failed = false; this.loading = null;
    this.timer = null; this.video = null; this.paused = false;
    this.raw = 0; this.stable = 0; this.since = 0; this.noFaceSince = 0;
  }
  async load() {
    if (this.detector || this.failed) return;
    if (this.loading) return this.loading;
    this.loading = (async () => {
      try {
        const vision = await import(/* @vite-ignore */ MP_URL);
        const fileset = await vision.FilesetResolver.forVisionTasks(MP_WASM);
        this.detector = await vision.FaceDetector.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: MODEL, delegate: 'GPU' },
          runningMode: 'VIDEO', minDetectionConfidence: 0.5,
        });
        this.onStatus('ready');
      } catch (e) {
        console.info('Deteksi wajah tidak tersedia, memakai pilihan manual.', e && e.message);
        this.failed = true; this.onStatus('failed');
      }
    })();
    return this.loading;
  }
  start(video) {
    this.video = video;
    this.load().then(() => {
      if (!this.detector || this.timer) return;
      this.timer = setInterval(() => this.tick(), 250);
    });
  }
  stop() { clearInterval(this.timer); this.timer = null; }
  tick() {
    const v = this.video;
    if (this.paused || document.hidden || !v || v.readyState < 2 || !this.detector) return;
    let n = 0;
    try { n = this.detector.detectForVideo(v, performance.now()).detections.length; } catch { return; }
    const now = performance.now();
    if (n !== this.raw) { this.raw = n; this.since = now; }
    if (n === 0) { if (!this.noFaceSince) this.noFaceSince = now; } else this.noFaceSince = 0;
    if (now - this.since >= 1000 && n !== this.stable) { this.stable = n; this.onCount(n); }
    this.onStatus(this.noFaceSince && now - this.noFaceSince > 3000 ? 'noface' : 'ok');
  }
}
