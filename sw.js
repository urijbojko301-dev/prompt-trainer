// Робота без інтернету. Спершу пробуємо мережу, щоб нові уроки з'являлися самі,
// а коли її немає або вона повільна, беремо збережену копію.
const CACHE = 'prompt-trainer';
const WAIT = 2000;
let slowUntil = 0; // після одного довгого очікування хвилину не чекаємо мережу для інших файлів
const FILES = [
  './', 'manifest.webmanifest', 'css/style.css', 'lessons.json', 'daily.json',
  'js/theme.js', 'js/app.js', 'js/ui.js', 'js/exercise.js', 'js/content.js', 'js/stats.js', 'js/store.js',
  'fonts/onest-cyrillic.woff2', 'fonts/onest-latin.woff2',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE)
    .then((cache) => cache.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

async function refresh(request, key) {
  const response = await fetch(request.mode === 'navigate' ? key : request, { cache: 'no-cache' });
  if (!response.ok) return response;
  const copy = response.clone();
  if (key.endsWith('.json')) {
    // Зіпсований файл уроків не має затерти робочу копію.
    try { JSON.parse(await copy.clone().text()); } catch { return response; }
  }
  await (await caches.open(CACHE)).put(key, copy);
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin) return;
  const key = request.mode === 'navigate' ? new URL('./', self.registration.scope).href : url.origin + url.pathname;

  event.respondWith((async () => {
    const saved = await (await caches.open(CACHE)).match(key);
    const fresh = refresh(request, key);
    event.waitUntil(fresh.catch(() => {}));
    if (!saved) return fresh;
    if (Date.now() < slowUntil) return saved;
    let timer;
    const slow = new Promise((resolve) => {
      timer = setTimeout(() => { slowUntil = Date.now() + 60000; resolve(saved); }, WAIT);
    });
    const quick = fresh.then((r) => (r.ok ? r : saved), () => saved).finally(() => clearTimeout(timer));
    return Promise.race([quick, slow]);
  })());
});
