// 오프라인 지원 서비스 워커 — 파일을 바꿔 배포할 때는 VERSION 숫자를 올려주세요
const VERSION = 'kana-dojo-v4';
const ASSETS = [
  './', './index.html', './config.js', './manifest.webmanifest', './css/style.css',
  './js/app.js', './js/data.js', './js/quiz.js', './js/romaji.js', './js/share.js', './js/storage.js',
  './js/strokes.js', './js/tts.js', './js/writing.js', './js/vocab.js', './js/vocabquiz.js', './js/vocabui.js',
  './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// 같은 출처 파일: 네트워크 우선(최신 반영) → 실패하면 캐시 (오프라인)
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  e.respondWith(
    fetch(req).then((res) => {
      if (res && res.ok) {
        const copy = res.clone();
        caches.open(VERSION).then((c) => c.put(req, copy));
      }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true }).then((r) => r || caches.match('./index.html'))),
  );
});
