const CACHE_NAME = 'ankicreator-v57-offline-1';
const CORE_ASSETS = [
    './',
    './index.html',
    './manifest.json',
    './favicon.svg',
    './apple-touch-icon.png',
    './icon-192.png',
    './icon-512.png',
    './css/tailwind-offline.css',
    './css/base.css',
    './css/themes.css',
    './js/offline-loader.js',
    './js/i18n.js',
    './js/state.js',
    './js/themes.js',
    './js/undo.js',
    './js/editor.js',
    './js/annotate.js',
    './js/pdf-viewer.js',
    './js/anki.js',
    './js/export.js',
    './js/apkg-paths.js',
    './js/main.js'
];

// Mis en cache s'ils existent sur le serveur, sans bloquer l'installation s'ils sont absents
const OPTIONAL_ASSETS = [
    './js/perf-monitor.js',
    './docs/screenshots/scanned-notes-space.png',
    './docs/screenshots/annotator-occlusion.png',
    './docs/screenshots/export-modal.png',
    './docs/screenshots/math-keyboard-space.png',
    './lib/pdf.min.js',
    './lib/pdf.worker.min.js',
    './lib/tex-mml-svg.js',
    './lib/fzstd.min.js',
    './lib/jszip.min.js',
    './lib/sql-wasm.js',
    './lib/sql-wasm-data.js',
    './lib/sql-wasm.wasm'
];

const cacheFreshAssets = async (cache, urls) => {
    await Promise.allSettled(
        urls.map(async (url) => {
            const res = await fetch(new Request(url, { cache: 'reload' }));
            if (res && res.ok) {
                await cache.put(url, res);
            }
        })
    );
};

self.addEventListener('install', (event) => {
    event.waitUntil((async () => {
        const cache = await caches.open(CACHE_NAME);
        await cacheFreshAssets(cache, CORE_ASSETS);
        await cacheFreshAssets(cache, OPTIONAL_ASSETS);
        await self.skipWaiting();
    })());
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((keys) =>
            Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
        ).then(() => self.clients.claim())
    );
});

const isAppCodeRequest = (req) => {
    const url = new URL(req.url);
    if (url.origin !== self.location.origin) return false;
    return (
        req.mode === 'navigate' ||
        url.pathname.endsWith('.html') ||
        url.pathname.endsWith('.js') ||
        url.pathname.endsWith('.css') ||
        url.pathname.endsWith('/manifest.json')
    ) && !url.pathname.includes('/lib/');
};

self.addEventListener('fetch', (event) => {
    const req = event.request;
    if (req.method !== 'GET') return;
    if (req.url.startsWith('http://127.0.0.1:8765') || req.url.startsWith('http://localhost:8765')) return;

    // Réseau prioritaire pour HTML/JS/CSS (mise à jour immédiate sur iPad, repli cache hors-ligne)
    if (isAppCodeRequest(req)) {
        event.respondWith(
            fetch(req).then((res) => {
                if (res && res.status === 200) {
                    const copy = res.clone();
                    event.waitUntil(
                        caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {})
                    );
                }
                return res;
            }).catch(() =>
                caches.match(req).then((cached) =>
                    cached || (req.mode === 'navigate' ? caches.match('./index.html') : undefined)
                )
            )
        );
        return;
    }

    // Cache prioritaire + mise à jour en arrière-plan pour lib/ et médias
    event.respondWith(
        caches.match(req).then((cached) => {
            const networkFetch = fetch(req).then((res) => {
                if (res && (res.status === 200 || res.type === 'opaque')) {
                    const copy = res.clone();
                    caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
                }
                return res;
            }).catch(() => cached);

            if (cached) {
                event.waitUntil(networkFetch);
                return cached;
            }
            return networkFetch;
        })
    );
});
