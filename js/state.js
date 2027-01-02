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
        if (!Array.isArray(parsed) || parsed.length === 0) return getDefaultSegments();
        const cleaned = parsed.slice(0, 20).map((s) => String(s ?? '').slice(0, 100));
        return cleaned.length > 0 ? cleaned : getDefaultSegments();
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
        return Array.isArray(parsed)
            ? parsed.slice(0, 500).map((s) => String(s ?? '').trim().slice(0, 300)).filter(Boolean)
            : getDefaultPathFavorites();
    } catch {
        return getDefaultPathFavorites();
    }
};

const safeReadSavedDecks = () => {
    try {
        const parsed = JSON.parse(safeGetItem('anki_saved_deck_paths_v1', '[]'));
        return Array.isArray(parsed)
            ? parsed.slice(0, 500).map((s) => String(s ?? '').trim().slice(0, 300)).filter(Boolean)
            : [];
    } catch {
        return [];
    }
};

const CAPTURE_QUALITY_STORAGE_KEY = 'anki_capture_quality_v1';
const CAPTURE_QUALITY_PRESETS = {
    compact: {
        minCaptureScale: 1.8,
        maxWidth: 1000,
        maxHeight: 2000,
        maxPixels: 1400000,
        webpQuality: 0.72,
        jpegQuality: 0.74
    },
    standard: {
        minCaptureScale: 2.4,
        maxWidth: 1400,
        maxHeight: 2800,
        maxPixels: 2500000,
        webpQuality: 0.80,
        jpegQuality: 0.82
    },
    high: {
        minCaptureScale: 3.5,
        maxWidth: 2400,
        maxHeight: 4800,
        maxPixels: 6000000,
        webpQuality: 0.88,
        jpegQuality: 0.88
    }
};

const safeReadCaptureQuality = () => {
    const raw = safeGetItem(CAPTURE_QUALITY_STORAGE_KEY, 'standard');
    return Object.prototype.hasOwnProperty.call(CAPTURE_QUALITY_PRESETS, raw) ? raw : 'standard';
};

const SAVED_TAGS_STORAGE_KEY = 'anki_saved_tags_v1';
const KEEP_TAGS_STORAGE_KEY = 'anki_keep_tags_v1';

const normalizeTagValue = (raw) =>
    String(raw ?? '').replace(/[\s\u0000-\u001f\u007f]+/g, '').trim();

const parseTagsList = (input) => {
    const tokens = Array.isArray(input)
        ? input.flatMap((v) => String(v ?? '').split(/[\s,]+/))
        : String(input ?? '').split(/[\s,]+/);
    const seen = new Set();
    const out = [];
    for (const tok of tokens) {
        const clean = normalizeTagValue(tok);
        if (!clean) continue;
        const key = clean.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(clean);
    }
    return out;
};

const safeReadSavedTags = () => {
    try {
        const parsed = JSON.parse(safeGetItem(SAVED_TAGS_STORAGE_KEY, '[]'));
        return Array.isArray(parsed) ? parseTagsList(parsed.slice(0, 1000)).slice(0, 1000) : [];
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

let webpWasmPromise = null;
const loadClassicScript = (src) => new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.async = false;
    s.onload = () => resolve(src);
    s.onerror = () => {
        s.remove();
        reject(new Error(`Failed to load script: ${src}`));
    };
    document.head.appendChild(s);
});

const decodeBase64ToUint8 = (b64) => {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
};

const loadWebpWasmClassic = async () => {
    if (typeof window.__WebpEncModule__ !== 'function') {
        await loadClassicScript('lib/webp_enc_classic.js');
    }
    if (typeof window.__WEBP_ENC_WASM_B64__ !== 'string' || !window.__WEBP_ENC_WASM_B64__) {
        await loadClassicScript('lib/webp_enc_data.js');
    }
    if (typeof window.__WebpEncModule__ !== 'function' || typeof window.__WEBP_ENC_WASM_B64__ !== 'string') {
        throw new Error('Classic WebP WASM encoder unavailable');
    }
    const wasmBinary = decodeBase64ToUint8(window.__WEBP_ENC_WASM_B64__);
    return window.__WebpEncModule__({ wasmBinary });
};

const loadWebpWasmEncoder = () => {
    if (webpWasmPromise) return webpWasmPromise;
    webpWasmPromise = (async () => {
        // Sur file:// (ZIP hors-ligne dans Safari/iPad), dynamic import() est bloqué : on utilise les scripts classiques + WASM base64
        if (window.location.protocol === 'file:') {
            return loadWebpWasmClassic();
        }
        try {
            const jsUrl = new URL('lib/webp_enc.js', document.baseURI).href;
            const wasmUrl = new URL('lib/webp_enc.wasm', document.baseURI).href;
            const mod = await import(jsUrl);
            const factory = mod?.default;
            if (typeof factory !== 'function') {
                throw new Error('Invalid webp_enc module');
            }
            return await factory({ locateFile: () => wasmUrl });
        } catch {
            return loadWebpWasmClassic();
        }
    })().catch((err) => {
        webpWasmPromise = null;
        throw err;
    });
    return webpWasmPromise;
};

const uint8ToBase64 = (bytes) => {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const chunkSize = 0x8000;
    const parts = [];
    for (let i = 0; i < u8.length; i += chunkSize) {
        parts.push(String.fromCharCode.apply(null, u8.subarray(i, i + chunkSize)));
    }
    return btoa(parts.join(''));
};

const WEBP_WASM_DEFAULT_OPTIONS = {
    quality: 80,
    target_size: 0,
    target_PSNR: 0,
    method: 4,
    sns_strength: 50,
    filter_strength: 60,
    filter_sharpness: 0,
    filter_type: 1,
    partitions: 0,
    segments: 4,
    pass: 1,
    show_compressed: 0,
    preprocessing: 0,
    autofilter: 0,
    partition_limit: 0,
    alpha_compression: 1,
    alpha_filtering: 1,
    alpha_quality: 100,
    lossless: 0,
    exact: 0,
    image_hint: 0,
    emulate_jpeg_size: 0,
    thread_level: 0,
    low_memory: 0,
    near_lossless: 100,
    use_delta_palette: 0,
    use_sharp_yuv: 0
};

let svgMeasureCtx = null;
const getSvgMeasureCtx = () => {
    if (svgMeasureCtx) return svgMeasureCtx;
    try {
        const c = document.createElement('canvas');
        c.width = 1;
        c.height = 1;
        svgMeasureCtx = c.getContext('2d');
    } catch {
        svgMeasureCtx = null;
    }
    return svgMeasureCtx;
};

const SAFE_SVG_COLOR_RE = /^(?:#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})|rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)|rgba\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*(?:0|1|0?\.\d+)\s*\))$/;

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
    hideMathEnvHint: safeGetItem('anki_hide_math_env_hint', '0') === '1',
    activeMathTarget: null,
    ankiDecks: [],
    filteredDecks: [],
    highlightedDeckIndex: -1,
    currentTheme: safeGetItem('anki_creator_theme', 'forest'),
    undoStack: [],
    draftGeneration: 0,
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
    mobilePane: 'card', // 'card' | 'pdf' sur écran < 768px
    captureQuality: safeReadCaptureQuality(),
    activeTags: [],
    savedTags: safeReadSavedTags(),
    keepTags: safeGetItem(KEEP_TAGS_STORAGE_KEY, '1') !== '0',
    ankiTags: []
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

const ALLOWED_IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'avif']);

const TEX_COMMENT_GAP = '(?:%[^\\r\\n]*(?:\\r\\n|\\r|\\n)[ \\t]*)*';
const DANGEROUS_MATHJAX_CMDS = ['href', 'style', 'class', 'cssId', 'data', 'require', 'csname', 'mmlToken'];
const DANGEROUS_MATHJAX_MACRO_RE = new RegExp(
    `(\\\\+)(${DANGEROUS_MATHJAX_CMDS.map((cmd) => cmd.split('').join(TEX_COMMENT_GAP)).join('|')})(?!${TEX_COMMENT_GAP}[a-zA-Z])`,
    'g'
);

const neutralizeDangerousLatexMacros = (str = '') =>
    String(str).replace(DANGEROUS_MATHJAX_MACRO_RE, (full, slashes, cmd) =>
        (slashes.length % 2 === 1 ? slashes.slice(0, -1) + cmd : full)
    );

const ALLOWED_MJX_SVG_STYLE_PROPS = new Set(['vertical-align', 'width', 'height', 'min-width']);

const isSafeMjxSvgStyle = (styleText = '') => {
    const decls = String(styleText).split(';').map((d) => d.trim()).filter(Boolean);
    if (decls.length === 0) return false;
    return decls.every((decl) => {
        const colonIdx = decl.indexOf(':');
        if (colonIdx === -1) return false;
        const prop = decl.slice(0, colonIdx).trim().toLowerCase();
        return ALLOWED_MJX_SVG_STYLE_PROPS.has(prop);
    });
};

const stripUnsafePreviewLinks = (root) => {
    if (!root) return;
    root.querySelectorAll('[href], [xlink\\:href]').forEach((el) => {
        const href = el.getAttribute('href');
        const xlinkHref = el.getAttribute('xlink:href');
        if (href !== null && !/^#MJX-/i.test(href.trim())) el.removeAttribute('href');
        if (xlinkHref !== null && !/^#MJX-/i.test(xlinkHref.trim())) el.removeAttribute('xlink:href');
    });
    root.querySelectorAll('image, img').forEach((el) => el.remove());
    root.querySelectorAll('mjx-container [id]').forEach((el) => {
        if (!/^MJX-/i.test(el.getAttribute('id') || '')) el.removeAttribute('id');
    });
    root.querySelectorAll('mjx-container [style]').forEach((el) => {
        const isSvg = el.tagName.toLowerCase() === 'svg';
        if (!isSvg || !isSafeMjxSvgStyle(el.getAttribute('style'))) {
            el.removeAttribute('style');
        }
    });
    root.querySelectorAll('a').forEach((a) => {
        const parent = a.parentNode;
        if (!parent) return;
        while (a.firstChild) parent.insertBefore(a.firstChild, a);
        a.remove();
    });
};

const mathPreviewTimeouts = { recto: null, verso: null };

AnkiApp.utils = {
    escapeHtml(str = '') {
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    },

    formatTextHtml(rawText = '') {
        const stripped = String(rawText).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '');
        const neutralized = neutralizeDangerousLatexMacros(stripped);
        return AnkiApp.utils.escapeHtml(neutralized).replace(/\n/g, '<br>');
    },

    bumpDraftGeneration() {
        AnkiApp.state.draftGeneration = (Number(AnkiApp.state.draftGeneration) || 0) + 1;
        return AnkiApp.state.draftGeneration;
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
            annotations: Array.isArray(c.annotations) ? JSON.parse(JSON.stringify(c.annotations)) : [],
            naturalWidth: Number(c.naturalWidth) > 0 ? Math.round(Number(c.naturalWidth)) : 0,
            naturalHeight: Number(c.naturalHeight) > 0 ? Math.round(Number(c.naturalHeight)) : 0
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
        msgBox.setAttribute('role', isError ? 'alert' : 'status');
        msgBox.setAttribute('aria-live', isError ? 'assertive' : 'polite');
        msgBox.dataset.ankiError = options?.ankiError ? '1' : '';
        msgBox.classList.remove('hidden');
        clearTimeout(msgBox._hideTimer);
        msgBox._hideTimer = setTimeout(() => msgBox.classList.add('hidden'), durationMs);

        const mobileToast = document.getElementById('mobile-toast');
        if (mobileToast && window.innerWidth < 768 && AnkiApp.state.mobilePane === 'pdf') {
            mobileToast.textContent = isHtml ? (options?.plainText || msgBox.textContent || '') : msg;
            mobileToast.className = `md:hidden fixed left-1/2 -translate-x-1/2 z-40 w-max max-w-[calc(100vw-1.5rem)] px-3 py-1.5 rounded-lg border bg-theme-panel/95 backdrop-blur shadow-xl text-xs font-bold pointer-events-none whitespace-normal break-words text-center leading-snug ${
                isError ? 'border-red-500/60 text-red-400' : 'border-theme-border text-theme-accent'
            }`;
            mobileToast.setAttribute('role', isError ? 'alert' : 'status');
            mobileToast.setAttribute('aria-live', isError ? 'assertive' : 'polite');
            clearTimeout(mobileToast._hideTimer);
            mobileToast._hideTimer = setTimeout(() => mobileToast.classList.add('hidden'), Math.min(durationMs, 5000));
        }
    },

    setMathTarget(textareaEl) {
        AnkiApp.state.activeMathTarget = textareaEl;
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
            const hasLatex = /\\[\(\[]/.test(val);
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
                MathJax.typesetPromise([boxEl])
                    .then(() => stripUnsafePreviewLinks(boxEl))
                    .catch((err) => console.log(err.message));
            } else {
                stripUnsafePreviewLinks(boxEl);
            }
        }, 250);
    },

    getCaptureQualityPreset(key = AnkiApp.state.captureQuality) {
        return CAPTURE_QUALITY_PRESETS[key] || CAPTURE_QUALITY_PRESETS.standard;
    },

    setCaptureQuality(key) {
        const valid = Object.prototype.hasOwnProperty.call(CAPTURE_QUALITY_PRESETS, key) ? key : 'standard';
        AnkiApp.state.captureQuality = valid;
        safeSetItem(CAPTURE_QUALITY_STORAGE_KEY, valid);
        window.dispatchEvent(new CustomEvent('anki-capture-quality-changed', { detail: valid }));
        AnkiApp.cloudSync?.markPrefsDirty?.();
        return valid;
    },

    supportsNativeWebpEncode() {
        return SUPPORTS_WEBP_ENCODE;
    },

    normalizeTag(raw) {
        return normalizeTagValue(raw);
    },

    parseTags(input) {
        return parseTagsList(input);
    },

    formatAnkiTagsField(tags) {
        const clean = parseTagsList(tags);
        return clean.length > 0 ? ` ${clean.join(' ')} ` : '';
    },

    escapeXml(str = '') {
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    },

    sanitizeSvgColor(color, fallback = '#dc2626') {
        const raw = String(color || '').trim();
        return SAFE_SVG_COLOR_RE.test(raw) ? raw : fallback;
    },

    buildAnnotationSvg(ops, naturalW, naturalH) {
        if (!Array.isArray(ops) || ops.length === 0) return '';
        const W = Math.max(1, Math.round(Number(naturalW) || 1000));
        const H = Math.max(1, Math.round(Number(naturalH) || 1000));
        const r1 = (n) => Number(n.toFixed(1));
        const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
        const toX = (n) => (Number.isFinite(Number(n)) ? clamp(Number(n) * W, 0, W) : null);
        const toY = (n) => (Number.isFinite(Number(n)) ? clamp(Number(n) * H, 0, H) : null);

        const parts = [];

        for (const op of ops) {
            if (!op || typeof op !== 'object') continue;
            const color = AnkiApp.utils.sanitizeSvgColor(op.color, '#dc2626');
            const widthRatio = Number(op.widthRatio);
            const baseStroke = Math.max(1.5, (Number.isFinite(widthRatio) && widthRatio > 0 ? widthRatio : 0.008) * W);

            if (op.type === 'pen') {
                const rawPts = Array.isArray(op.points) ? op.points : [];
                const valid = [];
                for (const pt of rawPts) {
                    if (!pt || typeof pt !== 'object') continue;
                    const nx = Number(pt.x);
                    const ny = Number(pt.y);
                    if (!Number.isFinite(nx) || !Number.isFinite(ny)) continue;
                    valid.push({ x: clamp(nx, 0, 1), y: clamp(ny, 0, 1) });
                }
                if (valid.length === 0) continue;

                // Simplification légère des points trop rapprochés (conserve début & fin)
                const pts = [valid[0]];
                for (let i = 1; i < valid.length - 1; i++) {
                    const prev = pts[pts.length - 1];
                    const curr = valid[i];
                    if (Math.hypot(curr.x - prev.x, curr.y - prev.y) >= 0.0015) {
                        pts.push(curr);
                    }
                }
                if (valid.length > 1) pts.push(valid[valid.length - 1]);

                if (pts.length === 1) {
                    const cx = r1(pts[0].x * W);
                    const cy = r1(pts[0].y * H);
                    const radius = r1(baseStroke / 2);
                    parts.push(`<circle cx="${cx}" cy="${cy}" r="${radius}" fill="${color}"/>`);
                } else if (pts.length === 2) {
                    const x0 = r1(pts[0].x * W);
                    const y0 = r1(pts[0].y * H);
                    const x1 = r1(pts[1].x * W);
                    const y1 = r1(pts[1].y * H);
                    parts.push(`<path d="M${x0} ${y0}L${x1} ${y1}" fill="none" stroke="${color}" stroke-width="${r1(baseStroke)}" stroke-linecap="round" stroke-linejoin="round"/>`);
                } else {
                    const x0 = r1(pts[0].x * W);
                    const y0 = r1(pts[0].y * H);
                    const m0x = r1(((pts[0].x + pts[1].x) / 2) * W);
                    const m0y = r1(((pts[0].y + pts[1].y) / 2) * H);
                    let d = `M${x0} ${y0}L${m0x} ${m0y}`;
                    for (let i = 2; i < pts.length; i++) {
                        const prev = pts[i - 1];
                        const curr = pts[i];
                        const mx = r1(((prev.x + curr.x) / 2) * W);
                        const my = r1(((prev.y + curr.y) / 2) * H);
                        d += `Q${r1(prev.x * W)} ${r1(prev.y * H)} ${mx} ${my}`;
                    }
                    const last = pts[pts.length - 1];
                    d += `L${r1(last.x * W)} ${r1(last.y * H)}`;
                    parts.push(`<path d="${d}" fill="none" stroke="${color}" stroke-width="${r1(baseStroke)}" stroke-linecap="round" stroke-linejoin="round"/>`);
                }
            } else if (op.type === 'arrow') {
                const x1 = toX(op.x1);
                const y1 = toY(op.y1);
                const x2 = toX(op.x2);
                const y2 = toY(op.y2);
                if (x1 === null || y1 === null || x2 === null || y2 === null) continue;
                const dx = x2 - x1;
                const dy = y2 - y1;
                const len = Math.hypot(dx, dy);
                if (!Number.isFinite(len) || len < 2) continue;
                const angle = Math.atan2(dy, dx);
                const headLen = Math.min(len * 0.45, Math.max(10, baseStroke * 3.8));
                const headAngle = Math.PI / 6.5;
                const sx2 = x2 - headLen * 0.72 * Math.cos(angle);
                const sy2 = y2 - headLen * 0.72 * Math.sin(angle);
                const p1x = x2 - headLen * Math.cos(angle - headAngle);
                const p1y = y2 - headLen * Math.sin(angle - headAngle);
                const p2x = x2 - headLen * Math.cos(angle + headAngle);
                const p2y = y2 - headLen * Math.sin(angle + headAngle);
                parts.push(`<line x1="${r1(x1)}" y1="${r1(y1)}" x2="${r1(sx2)}" y2="${r1(sy2)}" stroke="${color}" stroke-width="${r1(baseStroke)}" stroke-linecap="round"/>`);
                parts.push(`<polygon points="${r1(x2)},${r1(y2)} ${r1(p1x)},${r1(p1y)} ${r1(p2x)},${r1(p2y)}" fill="${color}"/>`);
            } else if (op.type === 'rect') {
                const x1 = toX(op.x1);
                const y1 = toY(op.y1);
                const x2 = toX(op.x2);
                const y2 = toY(op.y2);
                if (x1 === null || y1 === null || x2 === null || y2 === null) continue;
                const rx = Math.min(x1, x2);
                const ry = Math.min(y1, y2);
                const rw = Math.abs(x2 - x1);
                const rh = Math.abs(y2 - y1);
                if (rw < 2 || rh < 2) continue;
                parts.push(`<rect x="${r1(rx)}" y="${r1(ry)}" width="${r1(rw)}" height="${r1(rh)}" fill="${color}" fill-opacity="0.08" stroke="${color}" stroke-width="${r1(baseStroke)}"/>`);
            } else if (op.type === 'mask') {
                const x1 = toX(op.x1);
                const y1 = toY(op.y1);
                const x2 = toX(op.x2);
                const y2 = toY(op.y2);
                if (x1 === null || y1 === null || x2 === null || y2 === null) continue;
                const rx = Math.min(x1, x2);
                const ry = Math.min(y1, y2);
                const rw = Math.abs(x2 - x1);
                const rh = Math.abs(y2 - y1);
                if (rw < 2 || rh < 2) continue;
                const borderW = Math.max(1.25, baseStroke * 0.5);
                const bx = r1(rx + 0.5);
                const by = r1(ry + 0.5);
                const bw = r1(Math.max(1, rw - 1));
                const bh = r1(Math.max(1, rh - 1));
                parts.push(`<rect x="${r1(rx)}" y="${r1(ry)}" width="${r1(rw)}" height="${r1(rh)}" fill="${color}" fill-opacity="1"/>`);
                parts.push(`<rect x="${bx}" y="${by}" width="${bw}" height="${bh}" fill="none" stroke="rgba(255,255,255,0.55)" stroke-width="${r1(borderW)}"/>`);
                if (rw >= 22 && rh >= 16) {
                    const qSize = Math.max(11, Math.min(26, Math.round(Math.min(rw, rh) * 0.52)));
                    parts.push(`<text x="${r1(rx + rw / 2)}" y="${r1(ry + rh / 2 + 0.5)}" fill="rgba(255,255,255,0.88)" font-family="-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif" font-size="${qSize}" font-weight="800" text-anchor="middle" dominant-baseline="central">?</text>`);
                }
            } else if (op.type === 'text') {
                const rawText = op.text !== undefined && op.text !== null ? String(op.text) : '';
                if (!rawText.trim()) continue;
                const nx = Number(op.x);
                const ny = Number(op.y);
                if (!Number.isFinite(nx) || !Number.isFinite(ny)) continue;
                const sizeRatio = Number(op.sizeRatio);
                const fontSize = Math.max(12, Math.round((Number.isFinite(sizeRatio) && sizeRatio > 0 ? sizeRatio : 0.036) * W));
                let textW = rawText.length * fontSize * 0.6;
                const mCtx = getSvgMeasureCtx();
                if (mCtx) {
                    try {
                        mCtx.font = `700 ${fontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
                        const measured = mCtx.measureText(rawText).width;
                        if (Number.isFinite(measured) && measured > 0) textW = measured;
                    } catch {}
                }
                const padX = Math.max(4, fontSize * 0.28);
                const padY = Math.max(2, fontSize * 0.16);
                const boxW = textW + padX * 2;
                const boxH = fontSize + padY * 2;
                const minTx = padX + 2;
                const maxTx = Math.max(minTx, W - textW - padX - 2);
                const tx = clamp(nx * W, minTx, maxTx);
                const minTy = boxH / 2 + 2;
                const maxTy = Math.max(minTy, H - boxH / 2 - 2);
                const ty = clamp(ny * H, minTy, maxTy);
                const left = tx - padX;
                const top = ty - boxH / 2;
                const radius = Math.max(3, fontSize * 0.22);
                const escaped = AnkiApp.utils.escapeXml(rawText);
                parts.push(`<rect x="${r1(left)}" y="${r1(top)}" width="${r1(boxW)}" height="${r1(boxH)}" rx="${r1(radius)}" ry="${r1(radius)}" fill="rgba(255,255,255,0.9)"/>`);
                parts.push(`<text x="${r1(tx)}" y="${r1(ty)}" fill="${color}" font-family="-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif" font-size="${fontSize}" font-weight="700" dominant-baseline="central">${escaped}</text>`);
            }
        }

        if (parts.length === 0) return '';
        return `<svg xmlns="http://www.w3.org/2000/svg" class="tex2jax_ignore" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" style="position:absolute;top:0;left:0;width:100%;height:100%;margin:0!important;padding:0!important;border:0!important;pointer-events:none;display:block;overflow:hidden;">${parts.join('')}</svg>`;
    },

    buildAnnotatedImageHtml(imgSrc, ops, naturalW, naturalH) {
        const safeSrc = AnkiApp.utils.escapeHtml(imgSrc || '');
        const svg = AnkiApp.utils.buildAnnotationSvg(ops, naturalW, naturalH);
        if (!svg) return `<img src="${safeSrc}">`;
        return `<div class="anki-ann-wrap tex2jax_ignore" style="position:relative;display:inline-block;max-width:100%;line-height:0;margin:8px auto;padding:0;border:0;vertical-align:top;overflow:hidden;"><img src="${safeSrc}" style="display:block;width:100%;max-width:100%;height:auto;margin:0!important;padding:0!important;border:0!important;">${svg}</div>`;
    },

    async encodeCanvasToWebpWasm(canvas, quality = 0.80) {
        const w = canvas?.width || 0;
        const h = canvas?.height || 0;
        if (w < 1 || h < 1) throw new Error('Invalid canvas dimensions for WebP encoding');
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Canvas 2D context unavailable');
        const imageData = ctx.getImageData(0, 0, w, h);
        const module = await loadWebpWasmEncoder();
        const q = Math.max(0, Math.min(100, Math.round(Number(quality) * 100)));
        const result = module.encode(imageData.data, imageData.width, imageData.height, {
            ...WEBP_WASM_DEFAULT_OPTIONS,
            quality: q
        });
        if (!result || !result.byteLength) throw new Error('WebP WASM encode returned empty buffer');
        return `data:image/webp;base64,${uint8ToBase64(result)}`;
    },

    compressCanvasToDataUrl(sourceCanvas, options = {}) {
        const preset = AnkiApp.utils.getCaptureQualityPreset();
        const maxWidth = options.maxWidth ?? preset.maxWidth;
        const maxHeight = options.maxHeight ?? preset.maxHeight;
        const maxPixels = options.maxPixels ?? preset.maxPixels;
        const maxDimension = options.maxDimension ?? null;
        const webpQuality = options.webpQuality ?? preset.webpQuality;
        const jpegQuality = options.jpegQuality ?? preset.jpegQuality;

        const srcW = sourceCanvas.naturalWidth || sourceCanvas.width || 1;
        const srcH = sourceCanvas.naturalHeight || sourceCanvas.height || 1;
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

    async compressCanvasToDataUrlAsync(sourceCanvas, options = {}) {
        const preset = AnkiApp.utils.getCaptureQualityPreset();
        const maxWidth = options.maxWidth ?? preset.maxWidth;
        const maxHeight = options.maxHeight ?? preset.maxHeight;
        const maxPixels = options.maxPixels ?? preset.maxPixels;
        const maxDimension = options.maxDimension ?? null;
        const webpQuality = options.webpQuality ?? preset.webpQuality;
        const jpegQuality = options.jpegQuality ?? preset.jpegQuality;
        const forceWasm = Boolean(options.forceWasm);
        const forceWebp = Boolean(options.forceWebp);

        const srcW = sourceCanvas.naturalWidth || sourceCanvas.width || 1;
        const srcH = sourceCanvas.naturalHeight || sourceCanvas.height || 1;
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

            let compressed = '';
            if (SUPPORTS_WEBP_ENCODE && !forceWasm) {
                compressed = out.toDataURL('image/webp', webpQuality);
            } else {
                try {
                    compressed = await AnkiApp.utils.encodeCanvasToWebpWasm(out, webpQuality);
                } catch (err) {
                    console.warn('WebP WASM fallback to JPEG:', err);
                    compressed = out.toDataURL('image/jpeg', jpegQuality);
                }
            }

            if (!forceWasm && !forceWebp && targetW * targetH <= 220000) {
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
            img.onload = async () => {
                try {
                    const srcW = img.naturalWidth || img.width || 1;
                    const srcH = img.naturalHeight || img.height || 1;

                    // Draw directly from <img> into the clamped output canvas (avoids allocating srcW x srcH before downscaling)
                    const compressed = await AnkiApp.utils.compressCanvasToDataUrlAsync(img, options);

                    const preset = AnkiApp.utils.getCaptureQualityPreset();
                    const effectiveMaxW = options.maxDimension || options.maxWidth || preset.maxWidth;
                    const effectiveMaxH = options.maxDimension || options.maxHeight || preset.maxHeight;
                    const maxPixels = options.maxPixels ?? preset.maxPixels;
                    const withinBounds = srcW <= effectiveMaxW && srcH <= effectiveMaxH && (srcW * srcH) <= maxPixels;

                    const forceWebp = Boolean(options.forceWebp);
                    if (withinBounds && compressed.length >= rawDataUrl.length) {
                        if (forceWebp) {
                            if (/^data:image\/webp;/i.test(rawDataUrl)) {
                                resolve(rawDataUrl);
                                return;
                            }
                        } else {
                            if (/^data:image\/(webp|jpeg|jpg);/i.test(rawDataUrl)) {
                                resolve(rawDataUrl);
                                return;
                            }
                            if (/^data:image\/png;/i.test(rawDataUrl)) {
                                const checkCanvas = document.createElement('canvas');
                                checkCanvas.width = srcW;
                                checkCanvas.height = srcH;
                                try {
                                    const checkCtx = checkCanvas.getContext('2d');
                                    checkCtx.drawImage(img, 0, 0);
                                    const data = checkCtx.getImageData(0, 0, srcW, srcH).data;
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
                                } finally {
                                    checkCanvas.width = 0;
                                    checkCanvas.height = 0;
                                }
                            }
                        }
                    }

                    resolve(compressed);
                } catch {
                    resolve(options.rejectOnError ? null : rawDataUrl);
                }
            };
            img.onerror = () => resolve(options.rejectOnError ? null : rawDataUrl);
            img.src = rawDataUrl;
        });
    },

    getImageExtension(dataUrl) {
        const match = /^data:image\/([a-zA-Z0-9]+);/.exec(dataUrl || '');
        if (!match) return 'webp';
        const subtype = match[1].toLowerCase();
        if (!ALLOWED_IMAGE_EXTENSIONS.has(subtype)) return 'webp';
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

const syncFavoritesFromStorage = () => {
    try {
        const raw = localStorage.getItem('anki_path_favorites_v1');
        if (raw === null) return;
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
            AnkiApp.state.pathFavorites = parsed.map(String).filter(Boolean);
        }
    } catch {}
};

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
        syncFavoritesFromStorage();
        const clean = normalizePathStr(rawPath);
        if (!clean || AnkiApp.state.pathFavorites.includes(clean)) return false;
        AnkiApp.state.pathFavorites.push(clean);
        saveFavorites();
        AnkiApp.cloudSync?.clearTombstone?.('favorites', clean);
        AnkiApp.cloudSync?.schedulePush?.();
        return true;
    },
    remove(rawPath) {
        syncFavoritesFromStorage();
        const clean = normalizePathStr(rawPath);
        const idx = AnkiApp.state.pathFavorites.indexOf(clean);
        if (idx === -1) return false;
        AnkiApp.state.pathFavorites.splice(idx, 1);
        saveFavorites();
        AnkiApp.cloudSync?.recordTombstone?.('favorites', clean);
        AnkiApp.cloudSync?.schedulePush?.();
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
        const MAX_FAVORITES = 500;
        const MAX_PATH_LEN = 300;
        const seen = new Set();
        const cleanList = [];
        for (const item of rawList) {
            if (cleanList.length >= MAX_FAVORITES) break;
            const clean = normalizePathStr(String(item ?? '').slice(0, MAX_PATH_LEN));
            if (!clean || seen.has(clean)) continue;
            seen.add(clean);
            cleanList.push(clean);
        }
        if (rawList.length > 0 && cleanList.length === 0) return;
        AnkiApp.state.pathFavorites = cleanList;
        saveFavorites();
        AnkiApp.cloudSync?.schedulePush?.();
    }
};

window.addEventListener('storage', (e) => {
    if (e.key === 'anki_path_favorites_v1') {
        AnkiApp.state.pathFavorites = safeReadFavorites();
        window.dispatchEvent(new CustomEvent('anki-favorites-changed'));
    } else if (e.key === SAVED_TAGS_STORAGE_KEY) {
        AnkiApp.state.savedTags = safeReadSavedTags();
        window.dispatchEvent(new CustomEvent('anki-saved-tags-changed'));
    } else if (e.key === 'anki_saved_deck_paths_v1') {
        AnkiApp.state.savedDeckPaths = safeReadSavedDecks();
        window.dispatchEvent(new CustomEvent('anki-saved-decks-changed'));
    }
});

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
        AnkiApp.cloudSync?.schedulePush?.();
    },
    decrement(delta = 1) { this.increment(-delta); },
    reset() {
        writeDailyStats({ date: getTodayKey(), count: 0 });
        this.render();
        AnkiApp.cloudSync?.schedulePush?.();
    }
};

// Gestionnaire partagé de focus (entrée, piège Tab, retour au déclencheur) pour les modales <div> et <dialog>
AnkiApp.modalFocus = (() => {
    const FOCUSABLE_SEL = 'button:not([disabled]), a[href], input:not([disabled]):not([type="hidden"]), textarea:not([disabled]), select:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';
    const stack = [];
    const metaMap = new WeakMap();
    const nativeOpeners = new WeakMap();
    let pendingRestoreRaf = 0;

    const getFocusable = (container) => {
        if (!container) return [];
        return Array.from(container.querySelectorAll(FOCUSABLE_SEL)).filter((el) => {
            if (el.closest('.hidden, [hidden]')) return false;
            const st = getComputedStyle(el);
            if (st.display === 'none' || st.visibility === 'hidden') return false;
            const r = el.getBoundingClientRect();
            return r.width > 0 && r.height > 0;
        });
    };

    const restoreOpener = (opener) => {
        if (opener && opener.isConnected && typeof opener.focus === 'function') {
            if (opener === document.body || opener.offsetParent !== null || getComputedStyle(opener).position === 'fixed') {
                try { opener.focus({ preventScroll: true }); } catch { opener.focus(); }
            }
        }
    };

    const onKeyDown = (e) => {
        if (e.key !== 'Tab' || stack.length === 0) return;
        const top = stack[stack.length - 1];
        if (!top || !top.isConnected || top.classList.contains('hidden')) return;
        if (document.querySelector('dialog[open]')) return;

        const focusables = getFocusable(top);
        if (focusables.length === 0) {
            e.preventDefault();
            top.focus?.({ preventScroll: true });
            return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement;
        if (!top.contains(active)) {
            e.preventDefault();
            (e.shiftKey ? last : first).focus({ preventScroll: true });
        } else if (e.shiftKey && active === first) {
            e.preventDefault();
            last.focus({ preventScroll: true });
        } else if (!e.shiftKey && active === last) {
            e.preventDefault();
            first.focus({ preventScroll: true });
        }
    };

    let lastInputModality = 'pointer';
    document.addEventListener('pointerdown', () => { lastInputModality = 'pointer'; }, true);
    document.addEventListener('keydown', (e) => {
        if (['Tab', 'Enter', ' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
            lastInputModality = 'keyboard';
        }
    }, true);

    document.addEventListener('keydown', onKeyDown, true);

    return {
        activate(modalEl, { initialFocusEl } = {}) {
            if (!modalEl) return;
            if (pendingRestoreRaf) {
                cancelAnimationFrame(pendingRestoreRaf);
                pendingRestoreRaf = 0;
            }
            const existingIdx = stack.indexOf(modalEl);
            if (existingIdx !== -1) stack.splice(existingIdx, 1);
            if (!metaMap.has(modalEl)) {
                metaMap.set(modalEl, { opener: document.activeElement });
            }
            stack.push(modalEl);

            requestAnimationFrame(() => {
                if (!modalEl.isConnected || modalEl.classList.contains('hidden')) return;
                if (initialFocusEl && initialFocusEl.isConnected && !initialFocusEl.disabled) {
                    initialFocusEl.focus({ preventScroll: true });
                    return;
                }
                if (lastInputModality !== 'keyboard') {
                    if (!modalEl.hasAttribute('tabindex')) modalEl.setAttribute('tabindex', '-1');
                    modalEl.focus({ preventScroll: true });
                    return;
                }
                const focusables = getFocusable(modalEl);
                if (focusables.length > 0) {
                    focusables[0].focus({ preventScroll: true });
                } else {
                    if (!modalEl.hasAttribute('tabindex')) modalEl.setAttribute('tabindex', '-1');
                    modalEl.focus({ preventScroll: true });
                }
            });
        },
        deactivate(modalEl, { restoreFocus = true } = {}) {
            if (!modalEl) return;
            const idx = stack.indexOf(modalEl);
            if (idx !== -1) stack.splice(idx, 1);
            const meta = metaMap.get(modalEl);
            metaMap.delete(modalEl);
            if (restoreFocus && stack.length === 0 && meta?.opener) {
                const openerToRestore = meta.opener;
                if (pendingRestoreRaf) cancelAnimationFrame(pendingRestoreRaf);
                pendingRestoreRaf = requestAnimationFrame(() => {
                    pendingRestoreRaf = 0;
                    if (stack.length === 0 && !document.querySelector('dialog[open]')) {
                        restoreOpener(openerToRestore);
                    }
                });
            } else if (restoreFocus && stack.length > 0) {
                const topModal = stack[stack.length - 1];
                const openerToRestore = meta?.opener;
                if (pendingRestoreRaf) cancelAnimationFrame(pendingRestoreRaf);
                pendingRestoreRaf = requestAnimationFrame(() => {
                    pendingRestoreRaf = 0;
                    if (
                        stack[stack.length - 1] !== topModal ||
                        !topModal.isConnected ||
                        topModal.classList.contains('hidden') ||
                        document.querySelector('dialog[open]')
                    ) {
                        return;
                    }
                    if (openerToRestore && topModal.contains(openerToRestore) && !openerToRestore.disabled) {
                        restoreOpener(openerToRestore);
                        return;
                    }
                    const focusables = getFocusable(topModal);
                    if (focusables.length > 0) {
                        try { focusables[0].focus({ preventScroll: true }); } catch { focusables[0].focus(); }
                    } else {
                        if (!topModal.hasAttribute('tabindex')) topModal.setAttribute('tabindex', '-1');
                        try { topModal.focus({ preventScroll: true }); } catch { topModal.focus(); }
                    }
                });
            }
        },
        trackNativeDialog(dialogEl, openerEl = document.activeElement) {
            if (!dialogEl) return;
            nativeOpeners.set(dialogEl, openerEl);
            if (!dialogEl.dataset.focusTracked) {
                dialogEl.dataset.focusTracked = '1';
                dialogEl.addEventListener('close', () => {
                    const op = nativeOpeners.get(dialogEl);
                    nativeOpeners.delete(dialogEl);
                    if (op) requestAnimationFrame(() => restoreOpener(op));
                });
            }
        }
    };
})();
