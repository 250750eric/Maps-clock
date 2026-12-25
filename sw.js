// GPS 地圖時鐘 service worker（PWA 離線支援）
// 策略：
// - index.html / 導覽請求：network-first（有網路一定拿新版，離線才用快取），新版不會被舊快取擋住。
// - manifest、圖示：cache-first（很少變，版本號更新時一起清掉）。
// - Leaflet CDN（unpkg）：stale-while-revalidate，離線也能開地圖框架，背景更新。
// - 地圖圖磚（tile.openstreetmap.org 等）：不快取，直接走網路（圖磚量大、且要最新路況底圖）。
// 改版時把 VERSION +1，activate 會清掉舊快取。
const VERSION = 'v1';
const CACHE = 'maps-clock-' + VERSION;
const CORE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './apple-touch-icon.png'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.addAll(CORE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // 地圖圖磚：不攔截、不快取
  if (/tile\.openstreetmap\.org$/.test(url.hostname) || /\/\d+\/\d+\/\d+\.png$/.test(url.pathname)) return;

  // 導覽 / index.html：network-first，離線退回快取
  if (req.mode === 'navigate' || url.pathname.endsWith('/index.html') || url.pathname.endsWith('/Maps-clock/')) {
    event.respondWith(
      fetch(req)
        .then(res => {
          const copy = res.clone();
          caches.open(CACHE).then(cache => cache.put('./index.html', copy));
          return res;
        })
        .catch(() => caches.match('./index.html', { ignoreSearch: true }))
    );
    return;
  }

  // Leaflet CDN 與 Google Fonts：stale-while-revalidate
  if (url.hostname === 'unpkg.com' || url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(
      caches.match(req).then(cached => {
        const network = fetch(req).then(res => {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(CACHE).then(cache => cache.put(req, copy));
          }
          return res;
        }).catch(() => cached);
        return cached || network;
      })
    );
    return;
  }

  // 同源其他檔案（manifest、圖示）：cache-first
  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.match(req, { ignoreSearch: true }).then(cached => cached || fetch(req).then(res => {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(CACHE).then(cache => cache.put(req, copy));
        }
        return res;
      }))
    );
  }
});
