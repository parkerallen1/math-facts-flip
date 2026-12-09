// Offline support: precache the app and every theme listed in themes/themes.json.
// Requests go to the network first and fall back to the cache when offline.
// Bump VERSION when the CORE file list changes.
const VERSION = 'v2';
const CACHE = `math-facts-flip-${VERSION}`;

const CORE = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/app.css',
  'js/app.js',
  'js/logic.js',
  'js/storage.js',
  'js/speech.js',
  'js/sound.js',
  'js/themes.js',
  'js/confetti.js',
  'fonts/Lexend-Regular.ttf',
  'fonts/Lexend-SemiBold.ttf',
  'fonts/Lexend-Bold.ttf',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'themes/themes.json',
];

async function themeFiles() {
  try {
    const list = await (await fetch('themes/themes.json', { cache: 'no-cache' })).json();
    const files = [];
    for (const id of list.themes ?? []) {
      const base = `themes/${id}/`;
      files.push(`${base}theme.json`);
      try {
        const t = await (await fetch(`${base}theme.json`, { cache: 'no-cache' })).json();
        for (const f of [t.tile, t.cardBack, t.celebrationImage, t.soundFile, t.credits, ...(t.cheerImages ?? [])]) {
          if (typeof f === 'string' && !f.includes('..') && !f.includes('/')) files.push(base + encodeURIComponent(f));
        }
      } catch { /* skip a broken theme */ }
    }
    return files;
  } catch {
    return [];
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(CORE);
    // Theme files are best-effort: a missing teacher image must not break install.
    await Promise.all((await themeFiles()).map((url) => cache.add(url).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith('math-facts-flip-') && key !== CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    // Network first (so teacher changes show up right away when online), with a
    // short timeout, then fall back to the cached copy when offline or slow.
    const network = fetch(request).then((res) => {
      if (res.ok) cache.put(request, res.clone());
      return res;
    });
    const timeout = new Promise((resolve) => setTimeout(resolve, 3000, null));
    try {
      const res = await Promise.race([network, timeout]);
      if (res) return res;
    } catch { /* offline */ }
    const cached = await cache.match(request, { ignoreSearch: true })
      ?? (request.mode === 'navigate' ? await cache.match('index.html') : null);
    if (cached) return cached;
    return network.catch(() => Response.error());
  })());
});
