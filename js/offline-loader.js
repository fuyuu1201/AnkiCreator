(() => {
    const isFileProtocol = window.location.protocol === 'file:';
    const isOnline = () => navigator.onLine !== false;

    const status = {
        jszip: 'lazy',
        sql: 'lazy',
        fzstd: 'lazy',
        pdf: 'pending',
        mathjax: 'pending',
        wasmInline: false,
        protocol: window.location.protocol,
        isFullyOffline: false
    };
    window.__ANKI_OFFLINE_STATUS__ = status;

    const loadScript = (src, integrity = null) => new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = src;
        s.async = false;
        if (integrity) {
            s.integrity = integrity;
            s.crossOrigin = 'anonymous';
        }
        s.onload = () => resolve(src);
        s.onerror = () => {
            s.remove();
            reject(new Error(`Échec chargement : ${src}`));
        };
        document.head.appendChild(s);
    });

    const loadLocalThenCdn = async (localSrc, cdnSrc, statusKey, cdnIntegrity = null) => {
        try {
            await loadScript(localSrc);
            status[statusKey] = 'local';
            return 'local';
        } catch {
            if (!isOnline() || !cdnSrc) {
                status[statusKey] = 'missing';
                return 'missing';
            }
            try {
                await loadScript(cdnSrc, cdnIntegrity);
                status[statusKey] = 'cdn';
                return 'cdn';
            } catch {
                status[statusKey] = 'missing';
                return 'missing';
            }
        }
    };

    const loadPdfJs = async () => {
        if (isFileProtocol) {
            try {
                await loadScript('lib/pdf.worker.min.js');
            } catch {
                // Pas encore installé localement : repli CDN
            }
        }

        const source = await loadLocalThenCdn(
            'lib/pdf.min.js',
            'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.16.105/pdf.min.js',
            'pdf',
            'sha384-uLiAv4VcjM5H2Jsqzl8EajEaxPugj1CIzQaCjQ8c5//vC+elhxO5pZfXGxoLQi1W'
        );

        if (source === 'local') {
            window.__ANKI_PDF_WORKER_SRC__ = 'lib/pdf.worker.min.js';
        } else if (source === 'cdn') {
            // Verify SHA-384 digest on CDN worker and instantiate a same-origin Blob URL (CSP worker-src 'self' blob: safe)
            const WORKER_CDN_URL = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.16.105/pdf.worker.min.js';
            const WORKER_SHA384_B64 = 'cdzss87ZwpiG252tPQexupMwS1W1lTzzgy/UlNUHXW6h8aaJpBizRQk9j8Vj3zw9';
            try {
                const resp = await fetch(WORKER_CDN_URL, { mode: 'cors', credentials: 'omit' });
                if (resp.ok && window.crypto?.subtle) {
                    const buf = await resp.arrayBuffer();
                    const hash = new Uint8Array(await crypto.subtle.digest('SHA-384', buf));
                    const actualB64 = btoa(String.fromCharCode(...hash));
                    if (actualB64 === WORKER_SHA384_B64) {
                        window.__ANKI_PDF_WORKER_SRC__ = URL.createObjectURL(new Blob([buf], { type: 'application/javascript' }));
                    }
                }
            } catch {}
        }

        if (window.pdfjsLib && window.__ANKI_PDF_WORKER_SRC__) {
            window.pdfjsLib.GlobalWorkerOptions.workerSrc = window.__ANKI_PDF_WORKER_SRC__;
        }
    };

    let fzstdPromise = null;
    const ensureFzstd = () => {
        if (typeof window.fzstd?.decompress === 'function') {
            return Promise.resolve();
        }
        if (fzstdPromise) return fzstdPromise;

        fzstdPromise = (async () => {
            const source = await loadLocalThenCdn(
                'lib/fzstd.min.js',
                'https://cdn.jsdelivr.net/npm/fzstd@0.1.1/umd/index.js',
                'fzstd',
                'sha384-j11FJIL1HatEZOwEloCeZcNzDESMGs1ncTc2Kt0LgG0QpBU7lZHgyGU0Mif1OHeH'
            );
            if (source === 'missing') {
                fzstdPromise = null;
            }
            window.dispatchEvent(new CustomEvent('anki-offline-status-updated', { detail: status }));
        })();

        return fzstdPromise;
    };
    window.__ANKI_ENSURE_FZSTD__ = ensureFzstd;

    // Chargement à la demande de JSZip + sql.js + fzstd (économise ~15-20 Mo de RAM au démarrage sur iPad)
    let apkgLibsPromise = null;
    const ensureApkgLibs = () => {
        if (typeof window.JSZip === 'function' && typeof window.initSqlJs === 'function') {
            if (typeof window.fzstd?.decompress !== 'function') {
                return ensureFzstd();
            }
            return Promise.resolve();
        }
        if (apkgLibsPromise) return apkgLibsPromise;

        apkgLibsPromise = (async () => {
            const loadSql = async () => {
                const source = await loadLocalThenCdn(
                    'lib/sql-wasm.js',
                    'https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.10.3/sql-wasm.js',
                    'sql',
                    'sha384-8D3Rsfo535FqoC1pHCCQMrNf75UgzyoG/HQm9zOzITRrz3QKzecc2E7JXKGCXoWu'
                );
                if (source === 'local') {
                    try {
                        await loadScript('lib/sql-wasm-data.js');
                        if (typeof window.__SQL_WASM_B64__ === 'string' && window.__SQL_WASM_B64__.length > 0) {
                            status.wasmInline = true;
                        }
                    } catch {
                        // Optionnel si ouvert via serveur local http://localhost
                    }
                }
            };

            await Promise.all([
                loadLocalThenCdn(
                    'lib/jszip.min.js',
                    'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js',
                    'jszip',
                    'sha384-+mbV2IY1Zk/X1p/nWllGySJSUN8uMs+gUAN10Or95UBH0fpj6GfKgPmgC5EXieXG'
                ),
                loadSql(),
                ensureFzstd()
            ]);

            if (typeof window.JSZip !== 'function' || typeof window.initSqlJs !== 'function') {
                apkgLibsPromise = null;
                const fallbackMsg = document.documentElement.lang === 'en'
                    ? '.apkg engine unavailable offline: make sure the lib/ folder is complete or reconnect to the Internet.'
                    : 'Moteur .apkg indisponible hors-ligne : vérifie que le dossier lib/ est complet ou reconnecte-toi à Internet.';
                const msg = window.AnkiApp?.i18n?.t?.('apkgEngineOfflineErr') || fallbackMsg;
                throw new Error(msg);
            }

            status.isFullyOffline = (
                status.pdf === 'local' &&
                status.jszip === 'local' &&
                status.sql === 'local' &&
                status.fzstd === 'local'
            );
            window.dispatchEvent(new CustomEvent('anki-offline-status-updated', { detail: status }));
        })();

        return apkgLibsPromise;
    };

    window.__ANKI_ENSURE_APKG_LIBS__ = ensureApkgLibs;

    const loadMathJaxNonBlocking = () => {
        loadLocalThenCdn(
            'lib/tex-mml-svg.js',
            'https://cdn.jsdelivr.net/npm/mathjax@3.2.2/es5/tex-mml-svg.js',
            'mathjax',
            'sha384-msWocAZtTDh+149KSxjbRTGVfGbDjiff/j0JX1iu/A/GxxTWSu6ozNemlfkag/8d'
        ).then(() => {
            status.isFullyOffline = status.pdf === 'local' && (status.jszip === 'local' || status.jszip === 'lazy');
            window.dispatchEvent(new CustomEvent('anki-offline-status-updated', { detail: status }));
        });
    };

    const registerServiceWorker = () => {
        if ('serviceWorker' in navigator && (window.location.protocol === 'https:' || window.location.protocol === 'http:')) {
            navigator.serviceWorker.register('./sw.js').catch(() => {});
        }
    };

    const APP_SCRIPTS = [
        'js/i18n.js',
        'js/state.js',
        'js/themes.js',
        'js/undo.js',
        'js/editor.js',
        'js/annotate.js',
        'js/pdf-viewer.js',
        'js/anki.js',
        'js/export.js',
        'js/apkg-paths.js',
        'js/webp-tool.js',
        'js/tour.js',
        'js/main.js',
        'js/config.js',
        'js/cloud-crypto.js',
        'js/cloud-sync.js'
    ];

    const boot = async () => {
        registerServiceWorker();

        // Ne charge que PDF.js au démarrage (JSZip, sql.js & fzstd sont chargés à la demande)
        await loadPdfJs();
        status.isFullyOffline = status.pdf === 'local';
        loadMathJaxNonBlocking();

        for (const scriptPath of APP_SCRIPTS) {
            await loadScript(scriptPath);
        }

        window.dispatchEvent(new CustomEvent('anki-offline-status-updated', { detail: status }));
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot, { once: true });
    } else {
        boot();
    }
})();
