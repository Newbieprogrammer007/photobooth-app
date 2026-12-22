// Service worker Photobooth: aplikasi tetap bisa dibuka tanpa internet setelah kunjungan pertama.
// - File aplikasi (HTML/JS/CSS): ambil dari jaringan dulu supaya pembaruan langsung terlihat; kalau offline pakai cache.
// - Aset CDN (MediaPipe, model): pakai cache lalu perbarui di belakang (stale-while-revalidate).
// Naikkan VERSION setiap kali daftar file berubah.
const VERSION = 'v13';
const SHELL = `pb-shell-${VERSION}`;
const CDN = `pb-cdn-${VERSION}`;
const SHELL_FILES = [
  './', './index.html', './style.css', './manifest.webmanifest',
  './js/app.js', './js/anim.js', './js/arcade.js', './js/crop.js', './js/custom-frames.js', './js/draw.js', './js/editor.js', './js/filters.js',
  './js/effects.js', './js/effect-controls.js', './js/fisheye.js', './js/frames.js', './js/poses.js', './js/render.js', './js/segment.js', './js/stickers.js',
  './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png', './icons/apple-touch-icon.png',
  './icons/frame-spider-man-brand-new-day.png',
  './js/background.js', './js/pan-zoom.js', './js/video.js', './js/mp4-muxer.js',
];
const CDN_HOSTS = ['cdn.jsdelivr.net', 'storage.googleapis.com'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(SHELL_FILES.map(path => new Request(path, { cache: 'reload' })))));
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keep = [SHELL, CDN];
    for (const k of await caches.keys()) if (k.startsWith('pb-') && !keep.includes(k)) await caches.delete(k);
    await self.clients.claim();
  })());
});

// Halaman meminta versi baru langsung aktif (tombol "Muat ulang")
self.addEventListener('message', e => { if (e.data === 'skipWaiting') self.skipWaiting(); });

async function networkFirst(req) {
  const cache = await caches.open(SHELL);
  try {
    const res = await fetch(req, { cache: 'no-cache' });
    if (res && res.status === 200 && res.type === 'basic') cache.put(req, res.clone());
    return res;
  } catch (err) {
    const hit = await cache.match(req, { ignoreSearch: true }) || (req.mode === 'navigate' && await cache.match('./index.html'));
    if (hit) return hit;
    throw err;
  }
}

async function staleWhileRevalidate(req) {
  const cache = await caches.open(CDN);
  const hit = await cache.match(req);
  const update = fetch(req).then(res => {
    if (res && (res.status === 200 || res.type === 'opaque')) cache.put(req, res.clone());
    return res;
  }).catch(() => hit);
  return hit || update;
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) { e.respondWith(networkFirst(req)); return; }
  if (CDN_HOSTS.includes(url.hostname)) e.respondWith(staleWhileRevalidate(req));
});
