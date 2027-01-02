const CACHE_PREFIX = 'ankicreator-';
const CACHE_NAME = 'ankicreator-v95-offline-1';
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
    './css/organic.css',
    './lib/fonts/silkscreen-latin-400.woff2',
    './lib/fonts/silkscreen-latin-700.woff2',
    './lib/fonts/silkscreen-latin-ext-400.woff2',
    './lib/fonts/silkscreen-latin-ext-700.woff2',
    './lib/fonts/ibm-plex-sans-latin-400.woff2',
    './lib/fonts/ibm-plex-sans-latin-ext-400.woff2',
    './lib/fonts/ibm-plex-sans-latin-500.woff2',
    './lib/fonts/ibm-plex-sans-latin-ext-500.woff2',
    './lib/fonts/ibm-plex-sans-latin-600.woff2',
    './lib/fonts/ibm-plex-sans-latin-ext-600.woff2',
    './lib/fonts/ibm-plex-mono-latin-400.woff2',
    './lib/fonts/ibm-plex-mono-latin-ext-400.woff2',
    './lib/fonts/ibm-plex-mono-latin-500.woff2',
    './lib/fonts/ibm-plex-mono-latin-ext-500.woff2',
    './lib/fonts/STIXTwoMath-Regular.woff2',
    './lib/fonts/newsreader-latin-500.woff2',
    './lib/fonts/newsreader-latin-ext-500.woff2',
    './lib/fonts/newsreader-latin-600.woff2',
    './lib/fonts/newsreader-latin-ext-600.woff2',
    './lib/fonts/newsreader-latin-600-italic.woff2',
    './js/boot-theme.js',
    './js/mathjax-config.js',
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
    './js/webp-tool.js',
    './js/tour.js',
    './js/main.js',
    './js/config.js',
    './js/cloud-crypto.js',
    './js/cloud-sync.js'
];

// Mis en cache s'ils existent sur le serveur, sans bloquer l'installation s'ils sont absents
const OPTIONAL_ASSETS = [
    './lib/pdf.min.js',
    './lib/pdf.worker.min.js',
    './lib/tex-mml-svg.js',
    './lib/fzstd.min.js',
    './lib/jszip.min.js',
    './lib/sql-wasm.js',
    './lib/sql-wasm-data.js',
    './lib/sql-wasm.wasm',
    './lib/webp_enc.js',
    './lib/webp_enc.wasm',
    './lib/webp_enc_classic.js',
    './lib/webp_enc_data.js',
    './lib/firebase/firebase-app.js',
    './lib/firebase/firebase-auth.js',
    './lib/firebase/firebase-firestore.js'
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
        await cache.addAll(CORE_ASSETS.map((url) => new Request(url, { cache: 'reload' })));
        await cacheFreshAssets(cache, OPTIONAL_ASSETS);
        await self.skipWaiting();
    })());
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((keys) =>
            Promise.all(
                keys
                    .filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME)
                    .map((k) => caches.delete(k))
            )
        ).then(() => self.clients.claim())
    );
});

const isIndexRequest = (req, url) => {
    try {
        const scopePath = new URL(self.registration.scope).pathname;
        return url.pathname === scopePath || url.pathname === `${scopePath}index.html`;
    } catch {
        return url.pathname === '/' || url.pathname.endsWith('/index.html');
    }
};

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

const BYPASS_HOSTS = [
    'gstatic.com',
    'apis.google.com',
    'firebaseapp.com',
    'googleapis.com',
    'firebaseio.com'
];

const isFirebaseOrGoogleHost = (hostname) => {
    const h = String(hostname || '').toLowerCase();
    return BYPASS_HOSTS.some((domain) => h === domain || h.endsWith(`.${domain}`));
};

self.addEventListener('fetch', (event) => {
    const req = event.request;
    if (req.method !== 'GET') return;
    if (req.url.startsWith('http://127.0.0.1:8765') || req.url.startsWith('http://localhost:8765')) return;

    let url;
    try {
        url = new URL(req.url);
    } catch {
        return;
    }
    if (isFirebaseOrGoogleHost(url.hostname)) {
        return;
    }
    if ((url.protocol !== 'http:' && url.protocol !== 'https:') || url.origin !== self.location.origin) {
        return;
    }

    // Réseau prioritaire pour HTML/JS/CSS (mise à jour immédiate sur iPad, repli cache hors-ligne)
    if (isAppCodeRequest(req)) {
        const isIdx = isIndexRequest(req, url);
        const cacheKey = isIdx ? './index.html' : req;
        const shouldCacheResponse = (res) => {
            if (!res || res.status !== 200) return false;
            if (isIdx) {
                const ct = (res.headers.get('content-type') || '').toLowerCase();
                return ct.includes('text/html');
            }
            if (req.mode === 'navigate') return false;
            return true;
        };
        event.respondWith(
            fetch(req).then((res) => {
                if (shouldCacheResponse(res)) {
                    const copy = res.clone();
                    event.waitUntil(
                        caches.open(CACHE_NAME).then((cache) => cache.put(cacheKey, copy)).catch(() => {})
                    );
                }
                return res;
            }).catch(() =>
                caches.match(cacheKey).then((cached) =>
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
                if (res && res.status === 200) {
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
