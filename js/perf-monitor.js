(() => {
    const TAP_TARGET = 5;
    const TAP_MAX_GAP_MS = 750;
    const UPDATE_INTERVAL_MS = 750;
    const STORAGE_INTERVAL_MS = 4000;

    let tapCount = 0;
    let lastTapTime = 0;

    let panel = null;
    let bodyEl = null;
    let miniStatsEl = null;
    let btnCollapse = null;
    let isVisible = false;
    let isCollapsed = false;

    let rafId = null;
    let updateTimer = null;
    let lastFrameTime = 0;
    let frameCount = 0;
    let fpsSampleStart = 0;
    let currentFps = 0;
    let avgFrameMs = 0;
    let maxFrameMs = 0;
    let frameTimeSum = 0;
    let frameSamples = 0;

    let cachedStorage = null;
    let lastStoragePoll = 0;

    const formatBytes = (bytes) => {
        if (!Number.isFinite(bytes) || bytes <= 0) return '0 o';
        if (bytes < 1024) return `${Math.round(bytes)} o`;
        if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
        if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
        return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} Go`;
    };

    const getCanvasStats = () => {
        const canvases = document.querySelectorAll('canvas');
        let totalBytes = 0;
        let pdfBytes = 0;
        let overlayBytes = 0;
        let otherBytes = 0;
        let pdfPagesRendered = 0;
        let activeCanvases = 0;

        canvases.forEach((c) => {
            const w = c.width || 0;
            const h = c.height || 0;
            if (w <= 0 || h <= 0) return;
            activeCanvases++;
            const bytes = w * h * 4; // RGBA 32-bit en VRAM/GPU
            totalBytes += bytes;
            if (c.classList.contains('pdf-canvas')) {
                pdfBytes += bytes;
                pdfPagesRendered++;
            } else if (c.classList.contains('overlay-canvas')) {
                overlayBytes += bytes;
            } else {
                otherBytes += bytes;
            }
        });

        return {
            totalCount: canvases.length,
            activeCanvases,
            pdfPagesRendered,
            totalBytes,
            pdfBytes,
            overlayBytes,
            otherBytes
        };
    };

    const getAppMemoryStats = () => {
        const state = window.AnkiApp?.state;
        if (!state) {
            return {
                activeCaptures: 0,
                activeCapBytes: 0,
                undoSteps: 0,
                undoUniqueBytes: 0,
                exportQueueCount: 0,
                tabsTotal: 0,
                tabsLoaded: 0,
                tabsPdfSize: 0,
                totalPdfPages: 0,
                zoomPct: 100
            };
        }

        const seenStrings = new Set();
        const countStrBytes = (str) => {
            if (typeof str !== 'string' || !str) return 0;
            if (seenStrings.has(str)) return 0;
            seenStrings.add(str);
            return str.length * 2; // UTF-16 approximatif en mémoire JS
        };

        const recto = state.captures?.recto || [];
        const verso = state.captures?.verso || [];
        let activeCapBytes = 0;
        for (const c of [...recto, ...verso]) {
            activeCapBytes += countStrBytes(c.dataUrl);
            activeCapBytes += countStrBytes(c.originalDataUrl);
        }

        const undoStack = state.undoStack || [];
        let undoUniqueBytes = 0;
        for (const snap of undoStack) {
            const list = [
                ...(snap.captures?.recto || []),
                ...(snap.captures?.verso || [])
            ];
            for (const c of list) {
                undoUniqueBytes += countStrBytes(c.dataUrl);
                undoUniqueBytes += countStrBytes(c.originalDataUrl);
            }
        }

        const tabs = state.pdfTabs || [];
        const tabsLoaded = tabs.filter((t) => !!t.pdfDoc).length;
        const tabsPdfSize = tabs.reduce((acc, t) => acc + (t.fileSize || 0), 0);

        return {
            activeCaptures: recto.length + verso.length,
            activeCapBytes,
            undoSteps: undoStack.length,
            undoUniqueBytes,
            exportQueueCount: (state.exportQueue || []).length,
            tabsTotal: tabs.length,
            tabsLoaded,
            tabsPdfSize,
            totalPdfPages: state.pdfDoc?.numPages || 0,
            zoomPct: Math.round((state.currentScale || 1) * 100)
        };
    };

    const getLocalStorageStats = () => {
        try {
            let bytes = 0;
            const keys = localStorage.length;
            for (let i = 0; i < keys; i++) {
                const k = localStorage.key(i) || '';
                const v = localStorage.getItem(k) || '';
                bytes += (k.length + v.length) * 2;
            }
            return { keys, bytes };
        } catch {
            return { keys: 0, bytes: 0 };
        }
    };

    const pollStorageEstimate = async () => {
        const now = performance.now();
        if (now - lastStoragePoll < STORAGE_INTERVAL_MS) return;
        lastStoragePoll = now;
        if (!navigator.storage?.estimate) return;
        try {
            const est = await navigator.storage.estimate();
            cachedStorage = {
                usage: est.usage || 0,
                quota: est.quota || 0
            };
        } catch {
            // Ignorer sur contextes restreints (ex: file://)
        }
    };

    const getFpsColor = (fps) => {
        if (fps >= 50) return '#4ade80';
        if (fps >= 30) return '#facc15';
        return '#f87171';
    };

    const getGpuColor = (bytes) => {
        const mb = bytes / (1024 * 1024);
        if (mb < 80) return '#4ade80';
        if (mb < 160) return '#facc15';
        return '#f87171';
    };

    const formatLibBadge = (val) => {
        const map = {
            local: ['#4ade80', 'local'],
            cdn: ['#60a5fa', 'cdn'],
            lazy: ['#94a3b8', 'veille'],
            pending: ['#facc15', '…'],
            missing: ['#f87171', 'absent']
        };
        const [color, label] = map[val] || ['#94a3b8', val || '?'];
        return `<span style="color:${color};font-weight:700">${label}</span>`;
    };

    const buildSnapshot = () => {
        const canvas = getCanvasStats();
        const app = getAppMemoryStats();
        const ls = getLocalStorageStats();
        const domNodes = document.getElementsByTagName('*').length;
        const mem = performance.memory
            ? {
                  used: performance.memory.usedJSHeapSize,
                  total: performance.memory.totalJSHeapSize,
                  limit: performance.memory.jsHeapSizeLimit
              }
            : null;
        const offline = window.__ANKI_OFFLINE_STATUS__ || {};

        return {
            fps: currentFps,
            avgFrameMs,
            maxFrameMs,
            domNodes,
            mem,
            deviceMemoryGb: navigator.deviceMemory || null,
            cores: navigator.hardwareConcurrency || null,
            canvas,
            app,
            localStorage: ls,
            storage: cachedStorage,
            offline
        };
    };

    const renderStats = () => {
        if (!isVisible || !panel) return;
        pollStorageEstimate();

        const s = buildSnapshot();
        const fpsColor = getFpsColor(s.fps);
        const gpuColor = getGpuColor(s.canvas.totalBytes);

        if (miniStatsEl) {
            const heapShort = s.mem ? ` · JS ${formatBytes(s.mem.used)}` : '';
            miniStatsEl.innerHTML =
                `<span style="color:${fpsColor}">${s.fps} FPS</span> · ` +
                `<span style="color:${gpuColor}">GPU ${formatBytes(s.canvas.totalBytes)}</span>${heapShort}`;
        }

        if (isCollapsed || !bodyEl) return;

        const heapHtml = s.mem
            ? `<span>${formatBytes(s.mem.used)} <span style="color:#94a3b8">/ ${formatBytes(s.mem.limit)}</span></span>`
            : `<span style="color:#94a3b8">Non exposé (WebKit/Safari)</span>`;

        const storageHtml = s.storage
            ? `${formatBytes(s.storage.usage)} <span style="color:#94a3b8">/ ${formatBytes(s.storage.quota)}</span>`
            : `<span style="color:#94a3b8">Indisponible (${location.protocol})</span>`;

        const hwParts = [];
        if (s.cores) hwParts.push(`${s.cores} cœurs`);
        if (s.deviceMemoryGb) hwParts.push(`${s.deviceMemoryGb} Go RAM`);
        const hwInfo = hwParts.length ? ` · ${hwParts.join(' · ')}` : '';

        const row = (label, value) =>
            `<div style="display:flex;justify-content:space-between;align-items:baseline;gap:10px;line-height:1.45;">` +
            `<span style="color:#94a3b8;white-space:nowrap;">${label}</span>` +
            `<span style="text-align:right;font-variant-numeric:tabular-nums;">${value}</span>` +
            `</div>`;

        const section = (title, content) =>
            `<div style="padding:6px 0;border-top:1px solid rgba(148,163,184,0.16);">` +
            `<div style="font-size:9px;letter-spacing:0.08em;text-transform:uppercase;color:#64748b;margin-bottom:3px;font-weight:700;">${title}</div>` +
            content +
            `</div>`;

        bodyEl.innerHTML =
            `<div style="padding-bottom:6px;">` +
            row('Fluidité', `<strong style="color:${fpsColor}">${s.fps} FPS</strong> <span style="color:#94a3b8">(moy ${s.avgFrameMs.toFixed(1)} ms · pic ${s.maxFrameMs.toFixed(0)} ms)</span>`) +
            row('DOM / Matériel', `${s.domNodes} nœuds<span style="color:#94a3b8">${hwInfo}</span>`) +
            `</div>` +
            section(
                'Mémoire GPU / Canvas (estimée)',
                row('Total Canvas', `<strong style="color:${gpuColor}">${formatBytes(s.canvas.totalBytes)}</strong> <span style="color:#94a3b8">(${s.canvas.activeCanvases} actifs)</span>`) +
                row('Pages PDF / Overlays', `${formatBytes(s.canvas.pdfBytes)} <span style="color:#94a3b8">/ ${formatBytes(s.canvas.overlayBytes)}</span>`) +
                (s.canvas.otherBytes > 0 ? row('Annotation / Autres', formatBytes(s.canvas.otherBytes)) : '')
            ) +
            section(
                'Mémoire JS & Application',
                row('Heap JS', heapHtml) +
                row('Captures actives', `${s.app.activeCaptures} <span style="color:#94a3b8">(${formatBytes(s.app.activeCapBytes)})</span>`) +
                row('Historique Undo', `${s.app.undoSteps} étapes <span style="color:#94a3b8">(+${formatBytes(s.app.undoUniqueBytes)})</span>`) +
                row('File .apkg', `${s.app.exportQueueCount} carte${s.app.exportQueueCount > 1 ? 's' : ''}`)
            ) +
            section(
                'PDF & Onglets',
                row('Pages rendues', `${s.canvas.pdfPagesRendered} <span style="color:#94a3b8">/ ${s.app.totalPdfPages} · Zoom ${s.app.zoomPct}%</span>`) +
                row('Onglets PDF', `${s.app.tabsLoaded}/${s.app.tabsTotal} chargés <span style="color:#94a3b8">(${formatBytes(s.app.tabsPdfSize)})</span>`)
            ) +
            section(
                'Stockage & Moteurs',
                row('localStorage', `${formatBytes(s.localStorage.bytes)} <span style="color:#94a3b8">(${s.localStorage.keys} clés)</span>`) +
                row('IndexedDB + Cache', storageHtml) +
                row(
                    'Libs',
                    `PDF ${formatLibBadge(s.offline.pdf)} · ` +
                    `Math ${formatLibBadge(s.offline.mathjax)} · ` +
                    `Zip ${formatLibBadge(s.offline.jszip)} · ` +
                    `SQL ${formatLibBadge(s.offline.sql)}`
                )
            );
    };

    const tickFps = (now) => {
        if (!isVisible) {
            rafId = null;
            return;
        }
        if (lastFrameTime > 0) {
            const dt = now - lastFrameTime;
            frameTimeSum += dt;
            frameSamples++;
            if (dt > maxFrameMs) maxFrameMs = dt;
        }
        lastFrameTime = now;
        frameCount++;

        if (fpsSampleStart === 0) fpsSampleStart = now;
        const elapsed = now - fpsSampleStart;
        if (elapsed >= 500) {
            currentFps = Math.round((frameCount * 1000) / elapsed);
            avgFrameMs = frameSamples > 0 ? frameTimeSum / frameSamples : 0;
            frameCount = 0;
            frameTimeSum = 0;
            frameSamples = 0;
            fpsSampleStart = now;
            // Atténue doucement le pic après chaque fenêtre
            maxFrameMs = maxFrameMs * 0.75;
        }

        rafId = requestAnimationFrame(tickFps);
    };

    const startMonitoring = () => {
        if (!rafId) {
            lastFrameTime = 0;
            frameCount = 0;
            fpsSampleStart = 0;
            frameTimeSum = 0;
            frameSamples = 0;
            maxFrameMs = 0;
            rafId = requestAnimationFrame(tickFps);
        }
        if (!updateTimer) {
            renderStats();
            updateTimer = setInterval(renderStats, UPDATE_INTERVAL_MS);
        }
    };

    const stopMonitoring = () => {
        if (rafId) {
            cancelAnimationFrame(rafId);
            rafId = null;
        }
        if (updateTimer) {
            clearInterval(updateTimer);
            updateTimer = null;
        }
    };

    const copyDiagnostics = async (btn) => {
        const snap = buildSnapshot();
        const payload = JSON.stringify(
            {
                timestamp: new Date().toISOString(),
                userAgent: navigator.userAgent,
                viewport: `${window.innerWidth}x${window.innerHeight} @${window.devicePixelRatio || 1}x`,
                ...snap
            },
            null,
            2
        );
        try {
            await navigator.clipboard.writeText(payload);
            const prev = btn.textContent;
            btn.textContent = '✓';
            setTimeout(() => { btn.textContent = prev; }, 1200);
        } catch {
            console.log('[AnkiCreator PerfDiag]', payload);
            window.AnkiApp?.utils?.showMessage?.('Diagnostic affiché dans la console.');
        }
    };

    const createPanel = () => {
        if (panel) return;

        panel = document.createElement('div');
        panel.id = 'anki-perf-monitor';
        panel.style.cssText = [
            'position:fixed',
            'right:12px',
            'bottom:12px',
            'z-index:99999',
            'width:305px',
            'max-width:calc(100vw - 24px)',
            'background:rgba(15,20,26,0.94)',
            'color:#e2e8f0',
            'border:1px solid rgba(148,163,184,0.3)',
            'border-radius:10px',
            'box-shadow:0 12px 32px rgba(0,0,0,0.45)',
            'backdrop-filter:blur(10px)',
            '-webkit-backdrop-filter:blur(10px)',
            'font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace',
            'font-size:11px',
            'overflow:hidden',
            'user-select:none'
        ].join(';');

        const header = document.createElement('div');
        header.style.cssText = [
            'display:flex',
            'align-items:center',
            'justify-content:space-between',
            'gap:6px',
            'padding:7px 9px',
            'background:rgba(30,41,59,0.75)',
            'cursor:grab',
            'touch-action:none'
        ].join(';');

        const titleWrap = document.createElement('div');
        titleWrap.style.cssText = 'display:flex;flex-direction:column;min-width:0;';

        const titleEl = document.createElement('span');
        titleEl.textContent = 'Ressources système';
        titleEl.style.cssText = 'font-weight:700;font-size:11px;color:#f8fafc;letter-spacing:0.02em;';

        miniStatsEl = document.createElement('span');
        miniStatsEl.style.cssText = 'font-size:10px;color:#cbd5e1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';
        miniStatsEl.textContent = 'Mesure…';

        titleWrap.appendChild(titleEl);
        titleWrap.appendChild(miniStatsEl);

        const controls = document.createElement('div');
        controls.style.cssText = 'display:flex;align-items:center;gap:4px;shrink:0;';

        const makeBtn = (label, title) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.textContent = label;
            b.title = title;
            b.style.cssText = [
                'background:rgba(148,163,184,0.16)',
                'color:#e2e8f0',
                'border:1px solid rgba(148,163,184,0.22)',
                'border-radius:5px',
                'width:22px',
                'height:22px',
                'display:flex',
                'align-items:center',
                'justify-content:center',
                'font-size:11px',
                'cursor:pointer',
                'padding:0'
            ].join(';');
            return b;
        };

        const btnCopy = makeBtn('⧉', 'Copier le diagnostic JSON');
        btnCollapse = makeBtn('−', 'Replier / Déplier');
        const btnClose = makeBtn('×', 'Fermer (Alt+Shift+P)');

        btnCopy.addEventListener('click', (e) => {
            e.stopPropagation();
            copyDiagnostics(btnCopy);
        });

        btnCollapse.addEventListener('click', (e) => {
            e.stopPropagation();
            isCollapsed = !isCollapsed;
            bodyEl.style.display = isCollapsed ? 'none' : 'block';
            btnCollapse.textContent = isCollapsed ? '+' : '−';
            if (!isCollapsed) renderStats();
        });

        btnClose.addEventListener('click', (e) => {
            e.stopPropagation();
            setVisible(false);
        });

        controls.appendChild(btnCopy);
        controls.appendChild(btnCollapse);
        controls.appendChild(btnClose);

        header.appendChild(titleWrap);
        header.appendChild(controls);

        bodyEl = document.createElement('div');
        bodyEl.style.cssText = 'padding:8px 10px 6px;max-height:70vh;overflow-y:auto;';

        panel.appendChild(header);
        panel.appendChild(bodyEl);
        document.body.appendChild(panel);

        // Déplacement par glisser-déposer sur l'en-tête (souris & tactile)
        let dragId = null;
        let dragOffsetX = 0;
        let dragOffsetY = 0;

        header.addEventListener('pointerdown', (e) => {
            if (e.target.closest('button')) return;
            dragId = e.pointerId;
            const rect = panel.getBoundingClientRect();
            dragOffsetX = e.clientX - rect.left;
            dragOffsetY = e.clientY - rect.top;
            panel.style.left = `${rect.left}px`;
            panel.style.top = `${rect.top}px`;
            panel.style.right = 'auto';
            panel.style.bottom = 'auto';
            header.style.cursor = 'grabbing';
            header.setPointerCapture?.(e.pointerId);
        });

        header.addEventListener('pointermove', (e) => {
            if (dragId === null || e.pointerId !== dragId) return;
            const maxX = Math.max(0, window.innerWidth - panel.offsetWidth);
            const maxY = Math.max(0, window.innerHeight - panel.offsetHeight);
            const nextX = Math.max(0, Math.min(maxX, e.clientX - dragOffsetX));
            const nextY = Math.max(0, Math.min(maxY, e.clientY - dragOffsetY));
            panel.style.left = `${nextX}px`;
            panel.style.top = `${nextY}px`;
        });

        const endDrag = (e) => {
            if (dragId === null || (e && e.pointerId !== dragId)) return;
            header.releasePointerCapture?.(dragId);
            dragId = null;
            header.style.cursor = 'grab';
        };
        header.addEventListener('pointerup', endDrag);
        header.addEventListener('pointercancel', endDrag);
    };

    const setVisible = (next) => {
        isVisible = !!next;
        if (isVisible) {
            createPanel();
            panel.style.display = 'block';
            startMonitoring();
        } else {
            stopMonitoring();
            if (panel) panel.style.display = 'none';
        }
    };

    const toggle = () => setVisible(!isVisible);

    // Déclencheur caché : 5 taps/clics rapides sur le logo ou le titre dans l'en-tête
    const bindSecretTrigger = () => {
        const triggers = [
            document.getElementById('logo-forest'),
            document.getElementById('logo-space'),
            document.getElementById('logo-minimal'),
            document.getElementById('logo-scrapbook'),
            document.getElementById('logo-pastel'),
            document.getElementById('app-title')
        ].filter(Boolean);

        const brandContainer = triggers[0]?.parentElement;
        if (brandContainer) {
            brandContainer.style.userSelect = 'none';
            brandContainer.style.touchAction = 'manipulation';
        }

        const onTap = () => {
            const now = performance.now();
            if (now - lastTapTime <= TAP_MAX_GAP_MS) {
                tapCount++;
            } else {
                tapCount = 1;
            }
            lastTapTime = now;

            if (tapCount >= TAP_TARGET) {
                tapCount = 0;
                lastTapTime = 0;
                toggle();
            }
        };

        triggers.forEach((el) => {
            el.addEventListener('click', onTap);
        });
    };

    // Raccourci clavier discret : Alt + Shift + P
    document.addEventListener('keydown', (e) => {
        if (e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyP') {
            e.preventDefault();
            toggle();
        }
    });

    bindSecretTrigger();

    window.AnkiApp = window.AnkiApp || {};
    window.AnkiApp.perfMonitor = { toggle, open: () => setVisible(true), close: () => setVisible(false) };
})();