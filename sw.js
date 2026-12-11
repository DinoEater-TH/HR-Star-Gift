/* ============================================================
   HR Star Gift — sw.js (Service Worker)
   ทำให้เว็บติดตั้งเป็น PWA ได้ และเปิดใช้งานซ้ำได้เร็วขึ้น
   หมายเหตุ: ไม่แคชข้อมูลจาก Appwrite (คนละโดเมน) และไม่แคชคำขอ POST
   ============================================================ */

const CACHE_VERSION = 'hrsg-cache-v1.0.17';
const PRECACHE = [
  './',
  './index.html',
  './login.html',
  './player.html',
  './admin.html',
  './board.html',
  './404.html',
  './manifest.webmanifest',
  './css/main.css',
  './css/animation.css',
  './css/player.css',
  './css/admin.css',
  './css/board.css',
  './js/app.js',
  './js/config.js',
  './js/ui.js',
  './js/auth.js',
  './js/guest.js',
  './js/data.js',
  './js/appwrite-backend.js',
  './js/audio.js',
  './js/starfield.js',
  './js/home.js',
  './js/login.js',
  './js/player.js',
  './js/admin.js',
  './js/board.js',
  './js/image-utils.js',
  './js/vendor/qrcode-generator.js',
  './js/demo/demo-backend.js',
  './assets/images/logo.svg',
  './assets/icons/icon.svg',
  './assets/images/prizes/phone.svg',
  './assets/images/prizes/giftcard.svg',
  './assets/images/prizes/bottle.svg',
  './assets/images/prizes/shirt.svg',
  './assets/images/prizes/special.svg',
  './assets/images/prizes/voucher.svg',
  './assets/images/prizes/prize-default.svg',
  './assets/images/avatars/avatar-1.svg',
  './assets/images/avatars/avatar-2.svg',
  './assets/images/avatars/avatar-3.svg',
  './assets/images/avatars/avatar-4.svg',
  './assets/images/avatars/avatar-5.svg',
  './assets/images/avatars/avatar-6.svg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION)
      .then((cache) => cache.addAll(PRECACHE))
      .catch(() => { /* ถ้าบางไฟล์โหลดไม่ได้ ให้ติดตั้งต่อ */ })
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // หน้าเว็บ: ดึงจากเครือข่ายก่อน เพื่อให้ได้เวอร์ชันล่าสุดเสมอ
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy)).catch(() => {});
          return response;
        })
        .catch(() => caches.match(request).then((cached) => cached || caches.match('./index.html')))
    );
    return;
  }

  // CSS / JS / manifest: ดึงจากเครือข่ายก่อนเสมอ เพื่อไม่ให้ผู้ใช้ค้างเวอร์ชันเก่า
  // (เว็บจะอัปเดตทันทีเมื่อ deploy รุ่นใหม่ และยังเปิดแบบออฟไลน์ได้จากแคชสำรอง)
  const isCode =
    request.destination === 'style' ||
    request.destination === 'script' ||
    /\.(?:css|js|mjs|webmanifest)$/i.test(url.pathname);

  if (isCode) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy)).catch(() => {});
          }
          return response;
        })
        .catch(() => caches.match(request))
    );
    return;
  }

  // รูปภาพ/ฟอนต์: ใช้แคชก่อน แล้วอัปเดตเบื้องหลัง
  event.respondWith(
    caches.match(request).then((cached) => {
      const network = fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy)).catch(() => {});
          }
          return response;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});
