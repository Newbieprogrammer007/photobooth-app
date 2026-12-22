// Pemisah orang dan latar (MediaPipe Image Segmenter), dipakai untuk template yang sudah berisi
// foto contoh: latar foto dijadikan tempat kamera, orangnya tetap tampil di atas.
// Semua berjalan di perangkat. Kalau model tidak bisa dimuat (misalnya offline), hasilnya null.

const MP_VERSION = '1.4.0';
const MP_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}/vision_bundle.mjs`;
const MP_WASM = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}/wasm`;
const MODEL = 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite';

let loading = null;

function load() {
  if (!loading) {
    loading = (async () => {
      const vision = await import(/* @vite-ignore */ MP_URL);
      const fileset = await vision.FilesetResolver.forVisionTasks(MP_WASM);
      return vision.ImageSegmenter.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: MODEL, delegate: 'CPU' },
        runningMode: 'IMAGE', outputCategoryMask: false, outputConfidenceMasks: true,
      });
    })().catch(e => { console.info('Pemisah latar tidak tersedia, memakai deteksi warna.', e && e.message); return null; });
  }
  return loading;
}

// Mengembalikan Float32Array (w*h) peluang "latar" untuk setiap piksel kanvas, atau null.
export async function backgroundProbability(canvas) {
  const seg = await load();
  if (!seg) return null;
  try {
    const res = seg.segment(canvas);
    const masks = res.confidenceMasks;
    if (!masks || !masks.length) return null;
    const bg = masks[0];   // kategori 0 = latar
    const w = bg.width, h = bg.height, src = bg.getAsFloat32Array();
    let out = new Float32Array(src);
    if (w !== canvas.width || h !== canvas.height) out = resample(out, w, h, canvas.width, canvas.height);
    masks.forEach(m => m.close());
    return out;
  } catch (e) {
    console.info('Pemisah latar gagal', e && e.message);
    return null;
  }
}

function resample(src, sw, sh, dw, dh) {
  const out = new Float32Array(dw * dh);
  for (let y = 0; y < dh; y++) {
    const fy = Math.min(sh - 1, Math.max(0, (y + 0.5) * sh / dh - 0.5)), y0 = Math.floor(fy), y1 = Math.min(sh - 1, y0 + 1), ty = fy - y0;
    for (let x = 0; x < dw; x++) {
      const fx = Math.min(sw - 1, Math.max(0, (x + 0.5) * sw / dw - 0.5)), x0 = Math.floor(fx), x1 = Math.min(sw - 1, x0 + 1), tx = fx - x0;
      const a = src[y0 * sw + x0] * (1 - tx) + src[y0 * sw + x1] * tx;
      const b = src[y1 * sw + x0] * (1 - tx) + src[y1 * sw + x1] * tx;
      out[y * dw + x] = a * (1 - ty) + b * ty;
    }
  }
  return out;
}
