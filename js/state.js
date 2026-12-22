window.AnkiApp = window.AnkiApp || {};

const safeGetItem = (key, fallback = null) => {
    try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; }
};

const safeSetItem = (key, value) => {
    try { localStorage.setItem(key, value); } catch {}
};

const isInitialEnglish = () => AnkiApp.i18n?.isEnglish?.() ?? (document.documentElement.lang === 'en');

const getDefaultSegments = () => (isInitialEnglish() ? ['Course', 'Maths'] : ['Cours', 'Maths']);

const safeReadSegments = () => {
    try {
        const raw = safeGetItem('anki_export_path_segments', null);
        if (raw === null) return getDefaultSegments();
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) && parsed.length > 0 ? parsed.map(String) : getDefaultSegments();
    } catch {
        return getDefaultSegments();
    }
};

const getDefaultPathFavorites = () => (
    isInitialEnglish()
        ? ['Course::Maths', 'Course::Sciences', 'Course::Languages']
        : ['Cours::Maths', 'Cours::Sciences', 'Cours::Langues']
);

const safeReadFavorites = () => {
    try {
        const raw = safeGetItem('anki_path_favorites_v1', null);
        if (raw === null) return getDefaultPathFavorites();
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed.map(String).filter(Boolean) : getDefaultPathFavorites();
    } catch {
        return getDefaultPathFavorites();
    }
};

const safeReadSavedDecks = () => {
    try {
        const parsed = JSON.parse(safeGetItem('anki_saved_deck_paths_v1', '[]'));
        return Array.isArray(parsed) ? parsed.map(String).filter(Boolean) : [];
    } catch {
        return [];
    }
};

// Détection unique au démarrage pour éviter un double encodage PNG -> JPEG sur Safari/WebKit
const SUPPORTS_WEBP_ENCODE = (() => {
    try {
        const c = document.createElement('canvas');
        c.width = 1;
        c.height = 1;
        const ok = c.toDataURL('image/webp').startsWith('data:image/webp');
        c.width = 0;
        c.height = 0;
        return ok;
    } catch {
        return false;
    }
})();

AnkiApp.state = {
    pdfDoc: null,
    pdfTabs: [],
    activePdfTabId: null,
    baseScale: 1.2,
    currentScale: 1.2,
    baseLayerWidth: 0,
    baseLayerHeight: 0,
    captures: { recto: [], verso: [] },
    targetCapture: 'verso',
    quickEditMode: safeGetItem('anki_creator_quick_edit', '0') === '1',
    activeMathTarget: null,
    ankiDecks: [],
    filteredDecks: [],
    highlightedDeckIndex: -1,
    currentTheme: safeGetItem('anki_creator_theme', 'forest'),
    undoStack: [],
    lastTypingPushTime: 0,
    lastTypingField: null,
    isRestoringUndo: false,
    appMode: safeGetItem('anki_creator_mode', 'apkg'),
    exportQueue: [],
    exportPathSegments: safeReadSegments(),
    savedDeckPaths: safeReadSavedDecks(),
    pathFavorites: safeReadFavorites(),
    editingCardId: null,
    touchCaptureMode: 'scroll', // 'scroll' (défilement 1 doigt + appui long) ou 'draw' (capture directe 1 doigt)
    pdfTextMode: false, // Sélection de texte PDF (couche texte PDF.js sans OCR)
    pdfTextAutoExit: safeGetItem('anki_creator_text_auto_exit', '1') !== '0', // Revenir automatiquement en mode Capture après envoi
    mobilePane: 'card' // 'card' | 'pdf' sur écran < 768px
};

AnkiApp.dom = {
    leftPanel: document.getElementById('left-panel'),
    resizer: document.getElementById('resizer'),
    pdfContainer: document.getElementById('pdf-container'),
    pdfTabsBar: document.getElementById('pdf-tabs-bar'),
    pdfPageNav: document.getElementById('pdf-page-nav'),
    pdfPageInput: document.getElementById('pdf-page-input'),
    pdfPageTotal: document.getElementById('pdf-page-total'),
    btnPrevPage: document.getElementById('btn-prev-page'),
    btnNextPage: document.getElementById('btn-next-page'),
    fileNameLabel: document.getElementById('file-name'),
    openPdfLabel: document.getElementById('btn-open-pdf-label'),
    zoomSizer: document.getElementById('pdf-zoom-sizer'),
    zoomLayer: document.getElementById('pdf-zoom-layer'),
    rectoContainer: document.getElementById('recto-container'),
    versoContainer: document.getElementById('verso-container'),
    versoPlaceholder: document.getElementById('verso-placeholder'),
    btnTargetRecto: document.getElementById('btn-target-recto'),
    btnTargetVerso: document.getElementById('btn-target-verso'),
    btnQuickEdit: document.getElementById('btn-quick-edit'),
    btnUndo: document.getElementById('btn-undo'),
    frontInput: document.getElementById('card-front'),
    backInput: document.getElementById('card-back'),
    mathTargetBadge: document.getElementById('math-target-badge'),
    previewRectoWrapper: document.getElementById('math-preview-recto-wrapper'),
    previewRecto: document.getElementById('math-preview-recto'),
    previewVersoWrapper: document.getElementById('math-preview-verso-wrapper'),
    previewVerso: document.getElementById('math-preview-verso'),
    msgBox: document.getElementById('msg-box'),
    deckHiddenInput: document.getElementById('deck-name'),
    deckSearchInput: document.getElementById('deck-search'),
    deckDropdown: document.getElementById('deck-dropdown'),
    deckListEl: document.getElementById('deck-list'),
    deckCountEl: document.getElementById('deck-count'),
    modelInput: document.getElementById('model-name')
};

AnkiApp.state.activeMathTarget = AnkiApp.dom.frontInput;

const mathPreviewTimeouts = { recto: null, verso: null };

AnkiApp.utils = {
    escapeHtml(str = '') {
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    },

    formatTextHtml(rawText = '') {
        return AnkiApp.utils.escapeHtml(rawText).replace(/\n/g, '<br>');
    },

    extractBase64(input) {
        if (!input) return '';
        const raw = typeof input === 'string' ? input : (input.dataUrl || input.base64 || '');
        const commaIdx = raw.indexOf(',');
        return commaIdx !== -1 ? raw.slice(commaIdx + 1) : raw;
    },

    cloneCapture(c) {
        const dataUrl = c.dataUrl || (c.base64 ? `data:image/webp;base64,${c.base64}` : '');
        const hasDistinctOrig = c.originalDataUrl && c.originalDataUrl !== dataUrl;
        return {
            id: c.id,
            dataUrl,
            originalDataUrl: hasDistinctOrig ? c.originalDataUrl : null,
            annotations: Array.isArray(c.annotations) ? JSON.parse(JSON.stringify(c.annotations)) : []
        };
    },

    showMessage(msg, isError = false, options = {}) {
        const { msgBox } = AnkiApp.dom;
        const isHtml = Boolean(options?.html);
        const durationMs = Number(options?.durationMs) > 0 ? Number(options.durationMs) : 4000;
        if (isHtml) {
            msgBox.innerHTML = msg;
            msgBox.className = `p-2.5 mb-2 rounded text-xs text-left leading-snug border ${isError ? 'bg-red-500/20 border-red-500/60 text-theme-text' : 'bg-green-500/20 border-theme-border text-green-400'}`;
        } else {
            msgBox.textContent = msg;
            msgBox.className = `p-2 mb-2 rounded text-xs font-bold ${isError ? 'bg-red-500/20 text-red-400' : 'bg-green-500/20 text-green-400'}`;
        }
        msgBox.dataset.ankiError = options?.ankiError ? '1' : '';
        msgBox.classList.remove('hidden');
        clearTimeout(msgBox._hideTimer);
        msgBox._hideTimer = setTimeout(() => msgBox.classList.add('hidden'), durationMs);

        const mobileToast = document.getElementById('mobile-toast');
        if (mobileToast && window.innerWidth < 768 && AnkiApp.state.mobilePane === 'pdf') {
            mobileToast.textContent = isHtml ? (options?.plainText || msgBox.textContent || '') : msg;
            mobileToast.className = `md:hidden fixed top-3 left-1/2 -translate-x-1/2 z-40 w-max max-w-[calc(100vw-1.5rem)] px-3 py-1.5 rounded-lg border bg-theme-panel/95 backdrop-blur shadow-xl text-xs font-bold pointer-events-none whitespace-normal break-words text-center leading-snug ${
                isError ? 'border-red-500/60 text-red-400' : 'border-theme-border text-theme-accent'
            }`;
            clearTimeout(mobileToast._hideTimer);
            mobileToast._hideTimer = setTimeout(() => mobileToast.classList.add('hidden'), Math.min(durationMs, 5000));
        }
    },

    setMathTarget(textareaEl, label) {
        AnkiApp.state.activeMathTarget = textareaEl;
        const sideKey = textareaEl === AnkiApp.dom.backInput ? 'verso' : 'recto';
        const displaySide = AnkiApp.i18n ? AnkiApp.i18n.sideLabel(sideKey) : label;
        AnkiApp.dom.mathTargetBadge.textContent = AnkiApp.i18n
            ? AnkiApp.i18n.t('mathTargetPrefix', { side: displaySide })
            : `Cible : ${displaySide}`;
        AnkiApp.editor?.updateMathEnvState?.();
    },

    updateMathPreview(side = 'recto') {
        const { dom } = AnkiApp;
        const inputEl = side === 'verso' ? dom.backInput : dom.frontInput;
        const wrapperEl = side === 'verso' ? dom.previewVersoWrapper : dom.previewRectoWrapper;
        const boxEl = side === 'verso' ? dom.previewVerso : dom.previewRecto;

        clearTimeout(mathPreviewTimeouts[side]);
        mathPreviewTimeouts[side] = setTimeout(() => {
            const val = inputEl.value.trim();
            const hasLatex = /\\[\(\[]|\$\$|\$[^$\n]+\$|\\begin\{[a-z*]+\}/i.test(val);
            if (!val || !hasLatex) {
                wrapperEl.classList.add('hidden');
                wrapperEl.classList.remove('flex');
                boxEl.innerHTML = '';
                return;
            }
            wrapperEl.classList.remove('hidden');
            wrapperEl.classList.add('flex');
            boxEl.innerHTML = AnkiApp.utils.formatTextHtml(inputEl.value);
            if (window.MathJax && MathJax.typesetPromise) {
                MathJax.typesetPromise([boxEl]).catch((err) => console.log(err.message));
            }
        }, 250);
    },

    compressCanvasToDataUrl(sourceCanvas, {
        maxWidth = 1400,
        maxHeight = 2800,
        maxPixels = 2500000,
        maxDimension = null,
        webpQuality = 0.80,
        jpegQuality = 0.82
    } = {}) {
        const srcW = sourceCanvas.width || 1;
        const srcH = sourceCanvas.height || 1;
        const effectiveMaxW = maxDimension || maxWidth;
        const effectiveMaxH = maxDimension || maxHeight;

        let scale = Math.min(1, effectiveMaxW / srcW, effectiveMaxH / srcH);
        if (maxPixels && (srcW * scale) * (srcH * scale) > maxPixels) {
            scale = Math.min(scale, Math.sqrt(maxPixels / (srcW * srcH)));
        }

        const targetW = Math.max(1, Math.round(srcW * scale));
        const targetH = Math.max(1, Math.round(srcH * scale));

        const out = document.createElement('canvas');
        out.width = targetW;
        out.height = targetH;
        try {
            const ctx = out.getContext('2d', { alpha: false });
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, targetW, targetH);
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(sourceCanvas, 0, 0, targetW, targetH);

            const compressed = SUPPORTS_WEBP_ENCODE
                ? out.toDataURL('image/webp', webpQuality)
                : out.toDataURL('image/jpeg', jpegQuality);

            if (targetW * targetH <= 220000) {
                const pngFallback = out.toDataURL('image/png');
                if (pngFallback.length < compressed.length) {
                    return pngFallback;
                }
            }

            return compressed;
        } finally {
            out.width = 0;
            out.height = 0;
        }
    },

    compressImageDataUrl(rawDataUrl, options = {}) {
        return new Promise((resolve) => {
            const img = new Image();
            img.onload = () => {
                const canvas = document.createElement('canvas');
                try {
                    const srcW = img.naturalWidth || img.width || 1;
                    const srcH = img.naturalHeight || img.height || 1;
                    canvas.width = srcW;
                    canvas.height = srcH;
                    const ctx = canvas.getContext('2d');
                    ctx.drawImage(img, 0, 0);

                    const compressed = AnkiApp.utils.compressCanvasToDataUrl(canvas, options);

                    const effectiveMaxW = options.maxDimension || options.maxWidth || 1400;
                    const effectiveMaxH = options.maxDimension || options.maxHeight || 2800;
                    const maxPixels = options.maxPixels ?? 2500000;
                    const withinBounds = srcW <= effectiveMaxW && srcH <= effectiveMaxH && (srcW * srcH) <= maxPixels;

                    if (withinBounds && compressed.length >= rawDataUrl.length) {
                        if (/^data:image\/(webp|jpeg|jpg);/i.test(rawDataUrl)) {
                            resolve(rawDataUrl);
                            return;
                        }
                        if (/^data:image\/png;/i.test(rawDataUrl)) {
                            const data = ctx.getImageData(0, 0, srcW, srcH).data;
                            let isOpaque = true;
                            for (let i = 3; i < data.length; i += 4) {
                                if (data[i] < 250) {
                                    isOpaque = false;
                                    break;
                                }
                            }
                            if (isOpaque) {
                                resolve(rawDataUrl);
                                return;
                            }
                        }
                    }

                    resolve(compressed);
                } catch {
                    resolve(rawDataUrl);
                } finally {
                    canvas.width = 0;
                    canvas.height = 0;
                }
            };
            img.onerror = () => resolve(rawDataUrl);
            img.src = rawDataUrl;
        });
    },

    getImageExtension(dataUrl) {
        const match = /^data:image\/([a-zA-Z0-9+.-]+);/.exec(dataUrl || '');
        if (!match) return 'webp';
        const subtype = match[1].toLowerCase();
        return subtype === 'jpeg' ? 'jpg' : subtype;
    },

    formatBytes(bytes) {
        const kb = AnkiApp.i18n ? AnkiApp.i18n.t('unitKB') : 'Ko';
        const mb = AnkiApp.i18n ? AnkiApp.i18n.t('unitMB') : 'Mo';
        if (!bytes || bytes <= 0) return `0 ${kb}`;
        if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} ${kb}`;
        const formatted = (bytes / (1024 * 1024)).toFixed(1);
        return `${AnkiApp.i18n?.isEnglish?.() ? formatted : formatted.replace('.', ',')} ${mb}`;
    }
};

// --- Icônes SVG minimalistes (zéro emoji clavier) ---
AnkiApp.icons = {
    starOutline: '<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M11.48 3.5l2.36 4.78 5.28.77-3.82 3.72.9 5.25L11.48 15.5 6.76 18.02l.9-5.25-3.82-3.72 5.28-.77L11.48 3.5z"/></svg>',
    starFilled: '<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.5"><path stroke-linecap="round" stroke-linejoin="round" d="M11.48 3.5l2.36 4.78 5.28.77-3.82 3.72.9 5.25L11.48 15.5 6.76 18.02l.9-5.25-3.82-3.72 5.28-.77L11.48 3.5z"/></svg>',
    deck: '<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M12 3L2 8.5 12 14l10-5.5L12 3z"/><path stroke-linecap="round" stroke-linejoin="round" d="M2 13.5L12 19l10-5.5"/></svg>',
    cardMini: '<svg class="w-3 h-3 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 9h8M8 14h5"/></svg>',
    edit: '<svg class="w-3 h-3 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M15.232 5.232l3.536 3.536M4 20h4.586a1 1 0 00.707-.293l10.914-10.914a2 2 0 000-2.828l-1.172-1.172a2 2 0 00-2.828 0L5.293 15.707A1 1 0 005 16.414V20z"/></svg>',
    download: '<svg class="w-3 h-3 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M7 10l5 5 5-5M12 15V4"/></svg>',
    chevron: '<svg class="details-chevron w-3.5 h-3.5 shrink-0 transition-transform" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7"/></svg>',
    checkCircle: '<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>',
    globe: '<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 010 18M12 3a14 14 0 000 18"/></svg>'
};

AnkiApp.utils.updateActiveDeckBadge = (fullPath) => {
    const badge = document.getElementById('config-active-deck-badge');
    if (!badge) return;
    const clean = String(fullPath || '').trim() || 'Default';
    AnkiApp.state.activeDeckBadgePath = clean;
    const leaf = clean.split('::').pop() || clean;
    badge.textContent = leaf;
    badge.title = AnkiApp.i18n ? AnkiApp.i18n.t('activeDeckTitle', { path: clean }) : `Paquet actif : ${clean}`;
};

window.addEventListener('anki-lang-changed', () => {
    if (AnkiApp.state.activeDeckBadgePath) {
        AnkiApp.utils.updateActiveDeckBadge(AnkiApp.state.activeDeckBadgePath);
    }
});

// --- Gestionnaire de favoris de chemins personnalisables (localStorage par utilisateur, zéro prompt) ---
const normalizePathStr = (raw) =>
    String(raw || '').split('::').map(s => s.trim()).filter(Boolean).join('::');

const saveFavorites = () => {
    safeSetItem('anki_path_favorites_v1', JSON.stringify(AnkiApp.state.pathFavorites));
    window.dispatchEvent(new CustomEvent('anki-favorites-changed'));
};

AnkiApp.favorites = {
    normalize: normalizePathStr,
    getAll() { return AnkiApp.state.pathFavorites; },
    has(rawPath) {
        const clean = normalizePathStr(rawPath);
        return !!clean && AnkiApp.state.pathFavorites.includes(clean);
    },
    add(rawPath) {
        const clean = normalizePathStr(rawPath);
        if (!clean || AnkiApp.state.pathFavorites.includes(clean)) return false;
        AnkiApp.state.pathFavorites.push(clean);
        saveFavorites();
        return true;
    },
    remove(rawPath) {
        const clean = normalizePathStr(rawPath);
        const idx = AnkiApp.state.pathFavorites.indexOf(clean);
        if (idx === -1) return false;
        AnkiApp.state.pathFavorites.splice(idx, 1);
        saveFavorites();
        return true;
    },
    toggle(rawPath) {
        const clean = normalizePathStr(rawPath);
        if (!clean) return false;
        if (this.has(clean)) { this.remove(clean); return false; }
        this.add(clean);
        return true;
    },
    setAll(rawList) {
        if (!Array.isArray(rawList)) return;
        const seen = new Set();
        const cleanList = [];
        rawList.forEach((item) => {
            const clean = normalizePathStr(item);
            if (!clean || seen.has(clean)) return;
            seen.add(clean);
            cleanList.push(clean);
        });
        if (rawList.length > 0 && cleanList.length === 0) return;
        AnkiApp.state.pathFavorites = cleanList;
        saveFavorites();
    }
};

// --- Compteur discret de cartes créées aujourd'hui ---
const DAILY_STATS_KEY = 'anki_daily_stats_v1';

const getTodayKey = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

const readDailyStats = () => {
    const today = getTodayKey();
    try {
        const parsed = JSON.parse(safeGetItem(DAILY_STATS_KEY, 'null'));
        if (parsed && parsed.date === today && typeof parsed.count === 'number') {
            return { date: today, count: Math.max(0, parsed.count) };
        }
    } catch {}
    return { date: today, count: 0 };
};

const writeDailyStats = (stats) => { safeSetItem(DAILY_STATS_KEY, JSON.stringify(stats)); };

AnkiApp.stats = {
    getCount() { return readDailyStats().count; },
    render() {
        const el = document.getElementById('daily-card-counter');
        if (!el) return;
        const count = this.getCount();
        const i18n = AnkiApp.i18n;
        const shortText = i18n ? i18n.t('dailyCountShort', { count }) : `${count} ajd`;
        el.innerHTML = `${AnkiApp.icons.cardMini}<span>${shortText}</span>`;
        el.title = i18n
            ? i18n.t('dailyCountTitle', { count, s: i18n.plural(count) })
            : `${count} carte${count > 1 ? 's' : ''} créée${count > 1 ? 's' : ''} aujourd'hui (cliquer pour remettre à 0)`;
    },
    increment(delta = 1) {
        const stats = readDailyStats();
        stats.count = Math.max(0, stats.count + delta);
        writeDailyStats(stats);
        this.render();
    },
    decrement(delta = 1) { this.increment(-delta); },
    reset() {
        writeDailyStats({ date: getTodayKey(), count: 0 });
        this.render();
    }
};
