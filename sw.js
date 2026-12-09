// Offline support: precache the app and every theme listed in themes/themes.json,
// then serve same-origin requests from the cache while refreshing it in the
// background (stale-while-revalidate). Bump VERSION when core files change.
const VERSION = 'v1';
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
        for (const f of [t.tile, t.cardBack, t.celebrationImage, t.soundFile, ...(t.cheerImages ?? [])]) {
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
    const cached = await cache.match(request, { ignoreSearch: true });
    const refresh = fetch(request).then((res) => {
      if (res.ok) cache.put(request, res.clone());
      return res;
    }).catch(() => null);
    if (cached) {
      event.waitUntil(refresh);
      return cached;
    }
    return (await refresh) ?? (request.mode === 'navigate' ? cache.match('index.html') : Response.error());
  })());
});
