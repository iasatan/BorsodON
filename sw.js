const scope = self.registration.scope;
const prefix = `borsodon-shell:${scope}:`;
const version = `${prefix}v4`;
const index = new URL('index.html', scope).href;
const shell = new Set([
  'index.html', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png',
  'css/style.css', 'data/municipalities.json',
  'js/app.js', 'js/dates.js', 'js/events.js', 'js/filters.js', 'js/geo.js',
  'js/miskolc.js', 'js/source-list.js', 'js/sources.js', 'js/storage.js',
  'js/adapters/feeds.js', 'js/adapters/listings.js', 'js/adapters/markup.js',
  'site/adapters/mkk.js', 'site/adapters/official.js', 'site/adapters/radar.js',
  'site/adapters/shared.js', 'site/adapters/visit.js',
  'site/lib/discovery.js', 'site/lib/events.js', 'site/lib/ical.js'
].map(path => new URL(path, scope).href));

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(version);
    await cache.addAll([...shell].map(url => new Request(url, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(key => key.startsWith(prefix) && key !== version).map(key => caches.delete(key))
  )));
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  const page = event.request.mode === 'navigate' && [scope, index].includes(url.origin + url.pathname);
  if (!page && !shell.has(url.href)) return;
  event.respondWith(caches.open(version).then(async cache =>
    await cache.match(page ? index : url.href) ?? fetch(event.request)
  ));
});
