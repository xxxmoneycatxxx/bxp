/* Ball x Pit Evolution Helper — service worker.
   Icons never change once shipped: cache-first.
   App shell (index.html etc.): network-first so updates arrive immediately,
   with the cache as an offline fallback. */
const VERSION = 'bxp-v11';
const SHELL = ['.', 'index.html', 'data.js', 'i18n.js', 'app.css', 'app.js', 'vue.global.prod.js', 'manifest.json', 'favicon.ico'];

self.addEventListener('install', (e) => {
    e.waitUntil(caches.open(VERSION + '-shell').then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
    e.waitUntil(
        caches.keys().then((keys) =>
            Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k)))
        ).then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', (e) => {
    const url = new URL(e.request.url);
    if (e.request.method !== 'GET' || url.origin !== location.origin) return;

    if (url.pathname.includes('/images/')) {
        e.respondWith(
            caches.open(VERSION + '-img').then((cache) =>
                cache.match(e.request).then((hit) =>
                    hit || fetch(e.request).then((res) => {
                        if (res.ok) cache.put(e.request, res.clone());
                        return res;
                    })
                )
            )
        );
        return;
    }

    e.respondWith(
        fetch(e.request).then((res) => {
            if (res.ok) {
                const copy = res.clone();
                caches.open(VERSION + '-shell').then((c) => c.put(e.request, copy));
            }
            return res;
        }).catch(() => caches.match(e.request))
    );
});
