const scope = self.registration.scope;
const home = new URL('./', scope).href;
const index = new URL('index.html', scope).href;
const assets = [
    'manifest.webmanifest',
    'kuvakkeet/pelihalli-180.png',
    'kuvakkeet/pelihalli-192.png',
    'kuvakkeet/pelihalli-512.png',
    'kuvakkeet/pelihalli-maskable.png'
].map(path => new URL(path, scope).href);
const cachePrefix = 'pelihalli:' + scope + ':';
const cacheName = cachePrefix + 'v1';

self.addEventListener('install', event => {
    event.waitUntil(caches.open(cacheName).then(cache => cache.addAll([home, ...assets])));
});

self.addEventListener('activate', event => {
    event.waitUntil((async () => {
        for (const name of await caches.keys()) {
            if (name.startsWith(cachePrefix) && name !== cacheName) await caches.delete(name);
        }
        await self.clients.claim();
    })());
});

self.addEventListener('fetch', event => {
    const request = event.request;
    if (request.method !== 'GET') return;
    if (request.mode === 'navigate' && (request.url === home || request.url === index)) {
        event.respondWith((async () => {
            const cache = await caches.open(cacheName);
            let response;
            try {
                response = await fetch(request);
            } catch (error) {
                const saved = await cache.match(home);
                if (saved) return saved;
                throw error;
            }
            if (response.ok && !response.redirected) {
                try { await cache.put(home, response.clone()); } catch (_) { /* Storage may be full. */ }
            }
            return response;
        })());
    } else if (assets.includes(request.url)) {
        event.respondWith(caches.open(cacheName).then(async cache =>
            (await cache.match(request)) || fetch(request)
        ));
    }
});
