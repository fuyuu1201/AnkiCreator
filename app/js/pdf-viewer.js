(() => {
    const { state, dom, utils, i18n } = AnkiApp;
    const t = (k, v) => (i18n ? i18n.t(k, v) : k);
    // Defensive Safari 26.x shim for PDF.js 6.x ReadableStream async iteration
    if (typeof ReadableStream === 'function' && !ReadableStream.prototype[Symbol.asyncIterator]) {
        ReadableStream.prototype[Symbol.asyncIterator] = async function* () {
            const reader = this.getReader();
            try {
                while (true) {
                    const { value, done } = await reader.read();
                    if (done) return;
                    yield value;
                }
            } finally {
                reader.releaseLock();
            }
        };
    }
    if (window.pdfjsLib && window.__ANKI_PDF_WORKER_SRC__) {
        pdfjsLib.GlobalWorkerOptions.workerSrc = window.__ANKI_PDF_WORKER_SRC__;
    }

    const IS_IPAD_OR_TOUCH = /iPad|iPhone|iPod|Android/i.test(navigator.userAgent) ||
        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const MAX_RENDERED_PAGES = IS_IPAD_OR_TOUCH ? 6 : 12; // Cache LRU strict sur iPad (limite GPU WebKit)
    const MAX_PDF_PAGES = 10000;
    const MAX_PDF_CANVAS_SIDE = 4096;
    const MAX_PDF_CANVAS_PIXELS = IS_IPAD_OR_TOUCH ? 8_000_000 : 16_777_216;
    const VIEWPORT_MARGIN_PX = IS_IPAD_OR_TOUCH ? 450 : 750; // Préchargement réduit sur iPad
    const MIN_CAPTURE_SCALE = 2.4;  // Échelle cible minimale pour des captures nettes même dézoomé
    const CAPTURE_MAX_W = 1400;
    const CAPTURE_MAX_H = 2800;
    const LARGE_PDF_BYTES = 20 * 1024 * 1024; // Seuil 20 Mo : hibernation stricte & zéro pré-scan global

    let renderTimeout = null;
    let scrollRafId = null;
    let activeSessionId = 0;
    let currentVisiblePage = 1;
    let lastZoomFocal = null;

    // État de virtualisation du document actif
    let pageEntries = []; // [{ pageNum, wrapper, placeholderEl, baseWidth, baseHeight, renderedScale, renderingScale, renderPromise, renderTask, pdfCanvas, overlayCanvas, lastUsed }]
    let activeRenderCount = 0;
    const MAX_CONCURRENT_RENDERS = 2;

    // État tactile (pincement 2 doigts + verrouillage d'axe vertical)
    let pinchStartDist = 0;
    let pinchStartScale = 1.2;
    let lastPinchMid = null;
    let singleTouchAxis = null; // null | 'y' | 'x'
    let axisStartX = 0;
    let axisStartY = 0;
    let lastHorizPanX = 0;
    let lockedScrollLeft = 0;
    let unlockAxisTimer = null;

    // --- Bascule tactile : Défiler (appui long) vs Capturer directement ---
    const btnTouchMode = document.getElementById('btn-touch-mode');
    const touchModeIcon = document.getElementById('touch-mode-icon');
    const touchModeLabel = document.getElementById('touch-mode-label');

    // --- Mode Sélection de texte PDF (sans OCR, zéro conflit avec la capture) ---
    const btnTextSelectMode = document.getElementById('btn-text-select-mode');
    const btnTextAutoExit = document.getElementById('btn-text-auto-exit');
    const pdfTextPopover = document.getElementById('pdf-text-popover');
    const btnPdfTextFront = document.getElementById('btn-pdf-text-front');
    const btnPdfTextBack = document.getElementById('btn-pdf-text-back');
    const btnPdfTextCopy = document.getElementById('btn-pdf-text-copy');

    // --- Sélecteur compact des PDF chargés (popover) ---
    const pdfToolbarEl = document.getElementById('pdf-toolbar');
    const btnPdfSwitcher = document.getElementById('btn-pdf-switcher');
    const pdfSwitcherCount = document.getElementById('pdf-switcher-count');
    const pdfTabsPopover = document.getElementById('pdf-tabs-popover');
    const pdfTabsPopoverTitle = document.getElementById('pdf-tabs-popover-title');
    const pdfTabsPopoverList = document.getElementById('pdf-tabs-popover-list');
    const btnPdfPopoverAdd = document.getElementById('btn-pdf-popover-add');

    const ICON_SCROLL = '<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M12 5v14M8 9l4-4 4 4M8 15l4 4 4-4"/></svg>';
    const ICON_CAPTURE = '<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M6 2v4M2 6h4M18 22v-4M22 18h-4M6 6h12v12H6z"/></svg>';

    let isPdfCapturingTouch = false;
    let isPdfStylusActive = false;
    let lastStylusOrTouchTime = -Infinity;

    // Détection universelle du stylet (Android S Pen / USI, Apple Pencil, Surface Pen) avant touchstart
    dom.pdfContainer?.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'pen') {
            isPdfStylusActive = true;
            lastStylusOrTouchTime = performance.now();
        }
    }, { capture: true });

    const clearGlobalStylusFlag = (e) => {
        if (e.pointerType === 'pen') {
            isPdfStylusActive = false;
            lastStylusOrTouchTime = performance.now();
        }
    };
    window.addEventListener('pointerup', clearGlobalStylusFlag, { capture: true });
    window.addEventListener('pointercancel', clearGlobalStylusFlag, { capture: true });

    const syncPdfBackdropState = () => {
        document.documentElement.classList.toggle('pdf-open', !!state.pdfDoc);
    };

    const clearSingleTouchAxisLock = () => {
        clearTimeout(unlockAxisTimer);
        unlockAxisTimer = null;
        singleTouchAxis = null;
    };

    // Capture le point précis de la page visible sous (focalClientX, focalClientY)
    // afin de compenser exactement tout décalage de layout (zoom CSS, re-rendu, marges, arrondis)
    const captureViewportAnchor = (focalClientX = null, focalClientY = null) => {
        if (!state.pdfDoc || pageEntries.length === 0) return null;
        const containerRect = dom.pdfContainer.getBoundingClientRect();
        if (containerRect.width <= 0 || containerRect.height <= 0) return null;

        const isFocalInside =
            focalClientX !== null && focalClientY !== null &&
            focalClientX >= containerRect.left && focalClientX <= containerRect.right &&
            focalClientY >= containerRect.top && focalClientY <= containerRect.bottom;

        const clientX = isFocalInside ? focalClientX : (containerRect.left + containerRect.width / 2);
        const clientY = isFocalInside ? focalClientY : (containerRect.top + containerRect.height / 2);

        let lo = 0;
        let hi = pageEntries.length - 1;
        let anchorEntry = null;
        let anchorRect = null;

        while (lo <= hi) {
            const mid = (lo + hi) >> 1;
            const entry = pageEntries[mid];
            const rect = entry.wrapper.getBoundingClientRect();
            if (clientY < rect.top) {
                hi = mid - 1;
            } else if (clientY > rect.bottom) {
                lo = mid + 1;
            } else {
                anchorEntry = entry;
                anchorRect = rect;
                break;
            }
        }

        if (!anchorEntry) {
            const candidates = [];
            if (hi >= 0) candidates.push(pageEntries[hi]);
            if (lo < pageEntries.length) candidates.push(pageEntries[lo]);
            let bestDist = Infinity;
            for (const entry of candidates) {
                const rect = entry.wrapper.getBoundingClientRect();
                const dist = clientY < rect.top ? (rect.top - clientY) : Math.max(0, clientY - rect.bottom);
                if (dist < bestDist) {
                    bestDist = dist;
                    anchorEntry = entry;
                    anchorRect = rect;
                }
            }
        }

        if (!anchorEntry || !anchorRect || anchorRect.width <= 0 || anchorRect.height <= 0) return null;

        return {
            entry: anchorEntry,
            clientX,
            clientY,
            fracX: (clientX - anchorRect.left) / anchorRect.width,
            fracY: (clientY - anchorRect.top) / anchorRect.height
        };
    };

    const restoreViewportAnchor = (anchor) => {
        if (!anchor || !anchor.entry || !anchor.entry.wrapper.isConnected) return;
        const afterRect = anchor.entry.wrapper.getBoundingClientRect();
        if (afterRect.width <= 0 || afterRect.height <= 0) return;

        const currentX = afterRect.left + anchor.fracX * afterRect.width;
        const currentY = afterRect.top + anchor.fracY * afterRect.height;
        const deltaX = currentX - anchor.clientX;
        const deltaY = currentY - anchor.clientY;

        if (Math.abs(deltaX) > 0.01) {
            dom.pdfContainer.scrollLeft = Math.max(0, dom.pdfContainer.scrollLeft + deltaX);
        }
        if (Math.abs(deltaY) > 0.01) {
            dom.pdfContainer.scrollTop = Math.max(0, dom.pdfContainer.scrollTop + deltaY);
        }

        const currentTab = state.pdfTabs.find(t => t.id === state.activePdfTabId);
        if (currentTab) {
            currentTab.scrollLeft = dom.pdfContainer.scrollLeft;
            currentTab.scrollTop = dom.pdfContainer.scrollTop;
        }
    };

    const setTouchCaptureMode = (mode) => {
        state.touchCaptureMode = mode === 'draw' ? 'draw' : 'scroll';
        const isDraw = state.touchCaptureMode === 'draw';

        if (isDraw && state.pdfTextMode) {
            setPdfTextMode(false, false);
        }

        dom.pdfContainer.classList.toggle('capture-mode-draw', isDraw);
        if (btnTouchMode) btnTouchMode.classList.toggle('active', isDraw);
        if (touchModeIcon) touchModeIcon.innerHTML = isDraw ? ICON_CAPTURE : ICON_SCROLL;
        if (touchModeLabel) touchModeLabel.textContent = isDraw ? t('touchModeCapture') : t('touchModeScroll');
    };

    const hidePdfTextPopover = () => {
        if (!pdfTextPopover) return;
        pdfTextPopover.classList.add('hidden');
        pdfTextPopover.classList.remove('flex');
    };

    const cleanSelectedPdfText = (raw = '') => {
        return String(raw)
            .replace(/\r\n?/g, '\n')
            .replace(/-\n(?=[a-zà-öø-ÿ])/g, '')
            .replace(/\n{3,}/g, '\n\n')
            .split('\n\n')
            .map((para) => para.replace(/[ \t]*\n[ \t]*/g, ' ').replace(/[ \t]{2,}/g, ' ').trim())
            .filter(Boolean)
            .join('\n\n');
    };

    const getActivePdfSelection = () => {
        if (!state.pdfTextMode) return null;
        const sel = window.getSelection?.();
        if (!sel || sel.isCollapsed || sel.rangeCount === 0) return null;
        const anchorEl = sel.anchorNode?.nodeType === 1 ? sel.anchorNode : sel.anchorNode?.parentElement;
        const focusEl = sel.focusNode?.nodeType === 1 ? sel.focusNode : sel.focusNode?.parentElement;
        if (!anchorEl?.closest?.('.pdf-text-layer') && !focusEl?.closest?.('.pdf-text-layer')) return null;
        const text = cleanSelectedPdfText(sel.toString());
        if (!text) return null;
        return { sel, text, range: sel.getRangeAt(0) };
    };

    let textPopoverRaf = 0;
    const syncPdfTextPopover = () => {
        textPopoverRaf = 0;
        const info = getActivePdfSelection();
        if (!info || !pdfTextPopover) {
            hidePdfTextPopover();
            return;
        }
        const rect = info.range.getBoundingClientRect();
        if (!rect || (rect.width === 0 && rect.height === 0)) {
            hidePdfTextPopover();
            return;
        }
        const containerRect = dom.pdfContainer.getBoundingClientRect();
        if (rect.bottom < containerRect.top || rect.top > containerRect.bottom) {
            hidePdfTextPopover();
            return;
        }

        pdfTextPopover.classList.remove('hidden');
        pdfTextPopover.classList.add('flex');

        const popW = pdfTextPopover.offsetWidth || 180;
        const popH = pdfTextPopover.offsetHeight || 34;
        const centerX = Math.max(popW / 2 + 8, Math.min(window.innerWidth - popW / 2 - 8, rect.left + rect.width / 2));
        const aboveTop = rect.top - 8;
        const top = aboveTop - popH < containerRect.top + 4 ? (rect.bottom + popH + 10) : aboveTop;

        pdfTextPopover.style.left = `${Math.round(centerX)}px`;
        pdfTextPopover.style.top = `${Math.round(top)}px`;
    };

    const schedulePdfTextPopover = () => {
        if (!state.pdfTextMode) {
            hidePdfTextPopover();
            return;
        }
        if (!textPopoverRaf) {
            textPopoverRaf = requestAnimationFrame(syncPdfTextPopover);
        }
    };

    const sendSelectedPdfTextTo = (side) => {
        const info = getActivePdfSelection();
        if (!info) return;
        const targetEl = side === 'verso' ? dom.backInput : dom.frontInput;
        if (!targetEl) return;

        const sideLbl = i18n ? i18n.sideLabel(side) : (side === 'verso' ? 'Verso' : 'Recto');
        AnkiApp.undo?.push?.(t('undoInsertPdfText', { side: sideLbl }));

        const existing = targetEl.value || '';
        const sep = existing.length === 0 ? '' : (/\s$/.test(existing) ? '' : '\n');
        targetEl.value = existing + sep + info.text;
        utils.updateMathPreview(side);
        AnkiApp.editor?.updateMathEnvState?.();
        AnkiApp.editor?.saveDraft?.();

        try { info.sel.removeAllRanges(); } catch {}
        hidePdfTextPopover();
        if (state.pdfTextAutoExit && state.pdfTextMode) {
            setPdfTextMode(false, false);
            utils.showMessage(t('pdfTextAddedAutoExitMsg', { side: sideLbl }));
        } else {
            utils.showMessage(t('pdfTextAddedMsg', { side: sideLbl }));
        }
    };

    const copySelectedPdfText = async () => {
        const info = getActivePdfSelection();
        if (!info) return;
        try {
            if (navigator.clipboard?.writeText) {
                await navigator.clipboard.writeText(info.text);
            } else {
                document.execCommand('copy');
            }
            utils.showMessage(t('pdfTextCopiedMsg'));
        } catch {
            try { document.execCommand('copy'); } catch {}
        }
        hidePdfTextPopover();
    };

    [btnPdfTextFront, btnPdfTextBack, btnPdfTextCopy].forEach((btn) => {
        btn?.addEventListener('mousedown', (e) => e.preventDefault());
    });
    btnPdfTextFront?.addEventListener('click', () => sendSelectedPdfTextTo('recto'));
    btnPdfTextBack?.addEventListener('click', () => sendSelectedPdfTextTo('verso'));
    btnPdfTextCopy?.addEventListener('click', copySelectedPdfText);

    document.addEventListener('selectionchange', schedulePdfTextPopover);
    dom.pdfContainer?.addEventListener('mouseup', schedulePdfTextPopover);
    dom.pdfContainer?.addEventListener('touchend', () => setTimeout(schedulePdfTextPopover, 60));
    dom.pdfContainer?.addEventListener('scroll', hidePdfTextPopover, { passive: true });
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') hidePdfTextPopover();
    });

    const releasePageTextLayer = (entry) => {
        if (!entry) return;
        if (entry.textLayerTask) {
            try { entry.textLayerTask.cancel(); } catch {}
            entry.textLayerTask = null;
        }
        if (entry.textLayerEl) {
            entry.textLayerEl.remove();
            entry.textLayerEl = null;
        }
        entry.textLayerScale = null;
    };

    const renderPageTextLayer = async (entry, targetScale, sessionId) => {
        if (!state.pdfTextMode || !state.pdfDoc || sessionId !== activeSessionId || !entry?.pdfCanvas) return;
        if (typeof pdfjsLib?.TextLayer !== 'function') return;
        if (entry.textLayerEl && entry.textLayerScale === targetScale) return;

        releasePageTextLayer(entry);
        try {
            const page = await state.pdfDoc.getPage(entry.pageNum);
            if (!state.pdfTextMode || sessionId !== activeSessionId || !entry.pdfCanvas) return;

            const textContent = await page.getTextContent();
            if (!state.pdfTextMode || sessionId !== activeSessionId || !entry.pdfCanvas) return;
            if (!textContent?.items?.length) return;

            const viewport = page.getViewport({ scale: targetScale });
            const layerDiv = document.createElement('div');
            layerDiv.className = 'pdf-text-layer';
            layerDiv.style.setProperty('--total-scale-factor', String(viewport.scale));
            layerDiv.style.setProperty('--scale-round-x', '1px');
            layerDiv.style.setProperty('--scale-round-y', '1px');
            entry.wrapper.appendChild(layerDiv);
            entry.textLayerEl = layerDiv;
            entry.textLayerScale = targetScale;

            const textLayer = new pdfjsLib.TextLayer({
                textContentSource: textContent,
                container: layerDiv,
                viewport
            });
            entry.textLayerTask = textLayer;
            await textLayer.render();
            if (entry.textLayerTask === textLayer) entry.textLayerTask = null;
        } catch (err) {
            if (err?.name !== 'RenderingCancelledException' && err?.name !== 'AbortException') {
                // Ignorer silencieusement si la page a été évincée
            }
        }
    };

    const syncTextAutoExitUi = () => {
        const isOn = Boolean(state.pdfTextAutoExit);
        if (btnTextAutoExit) {
            btnTextAutoExit.classList.toggle('hidden', !state.pdfTextMode);
            btnTextAutoExit.classList.toggle('inline-flex', state.pdfTextMode);
            btnTextAutoExit.classList.toggle('active', isOn);
            btnTextAutoExit.setAttribute('aria-pressed', isOn ? 'true' : 'false');
        }
        pdfToolbarEl?.classList.toggle('has-text-mode', Boolean(state.pdfTextMode));
    };

    const setPdfTextMode = (enabled, announce = false) => {
        const next = Boolean(enabled);
        state.pdfTextMode = next;
        dom.pdfContainer.classList.toggle('pdf-text-mode', next);
        if (btnTextSelectMode) {
            btnTextSelectMode.classList.toggle('active', next);
            btnTextSelectMode.setAttribute('aria-pressed', next ? 'true' : 'false');
        }
        syncTextAutoExitUi();

        if (next) {
            if (state.touchCaptureMode === 'draw') {
                setTouchCaptureMode('scroll');
            }
            const sess = activeSessionId;
            pageEntries.forEach((entry) => {
                if (entry.pdfCanvas && entry.renderedScale) {
                    renderPageTextLayer(entry, entry.renderedScale, sess);
                }
            });
            if (announce) utils.showMessage(t('textModeOnMsg'));
        } else {
            hidePdfTextPopover();
            const info = getActivePdfSelection();
            if (info) {
                try { info.sel.removeAllRanges(); } catch {}
            }
            pageEntries.forEach(releasePageTextLayer);
            if (announce) utils.showMessage(t('textModeOffMsg'));
        }
    };

    btnTextSelectMode?.addEventListener('click', () => {
        setPdfTextMode(!state.pdfTextMode, true);
    });

    btnTextAutoExit?.addEventListener('click', () => {
        const next = !state.pdfTextAutoExit;
        state.pdfTextAutoExit = next;
        try { localStorage.setItem('anki_creator_text_auto_exit', next ? '1' : '0'); } catch {}
        AnkiApp.cloudSync?.markPrefsDirty?.();
        syncTextAutoExitUi();
        utils.showMessage(t(next ? 'textAutoExitOnMsg' : 'textAutoExitOffMsg'));
    });

    syncTextAutoExitUi();

    btnTouchMode?.addEventListener('click', () => {
        const nextMode = state.touchCaptureMode === 'scroll' ? 'draw' : 'scroll';
        setTouchCaptureMode(nextMode);
        utils.showMessage(
            nextMode === 'draw'
                ? t('touchModeDrawMsg')
                : t('touchModeScrollMsg')
        );
    });

    const extractImageFromCanvas = async (source, x, y, w, h, captureCtx = null) => {
        const isWebpMode = Boolean(captureCtx?.isWebpMode ?? AnkiApp.webpTool?.isActive?.());
        const targetSide = captureCtx?.targetSide || state.targetCapture;
        const expectedDraftGeneration = captureCtx?.expectedDraftGeneration ?? state.draftGeneration;
        const preset = isWebpMode ? AnkiApp.webpTool.getQualityPreset() : utils.getCaptureQualityPreset();
        let targetW = Math.max(1, Math.round(w));
        let targetH = Math.max(1, Math.round(h));
        const maxW = preset?.maxWidth || CAPTURE_MAX_W;
        const maxH = preset?.maxHeight || CAPTURE_MAX_H;
        const maxPx = preset?.maxPixels || MAX_PDF_CANVAS_PIXELS;
        const sideScale = Math.min(1, maxW / targetW, maxH / targetH, MAX_PDF_CANVAS_SIDE / targetW, MAX_PDF_CANVAS_SIDE / targetH);
        if (sideScale < 1) {
            targetW = Math.max(1, Math.round(targetW * sideScale));
            targetH = Math.max(1, Math.round(targetH * sideScale));
        }
        if (targetW * targetH > maxPx) {
            const areaScale = Math.sqrt(maxPx / (targetW * targetH));
            targetW = Math.max(1, Math.floor(targetW * areaScale));
            targetH = Math.max(1, Math.floor(targetH * areaScale));
        }
        const temp = document.createElement('canvas');
        temp.width = targetW;
        temp.height = targetH;
        try {
            temp.getContext('2d', { alpha: false }).drawImage(source, x, y, w, h, 0, 0, targetW, targetH);
            const compressedDataUrl = await utils.compressCanvasToDataUrlAsync(
                temp,
                isWebpMode ? { ...preset, forceWebp: true } : preset
            );
            if (isWebpMode) {
                AnkiApp.webpTool.addCapturedDataUrl(compressedDataUrl, {
                    width: temp.width,
                    height: temp.height,
                    source: 'pdf'
                });
                return;
            }
            AnkiApp.editor.addCaptureDataUrl(
                compressedDataUrl,
                { width: temp.width, height: temp.height },
                { targetSide, expectedDraftGeneration }
            );
        } finally {
            temp.width = 0;
            temp.height = 0;
        }
    };

    // Re-rend uniquement la zone découpée en haute netteté si le zoom affiché est sous-résolu
    const extractImage = async (source, x, y, w, h, pageNum = null, renderScale = 0) => {
        const isWebpMode = Boolean(AnkiApp.webpTool?.isActive?.());
        const captureCtx = {
            targetSide: state.targetCapture,
            expectedDraftGeneration: state.draftGeneration,
            isWebpMode
        };
        const preset = isWebpMode ? AnkiApp.webpTool.getQualityPreset() : utils.getCaptureQualityPreset();
        const minScale = preset.minCaptureScale ?? MIN_CAPTURE_SCALE;
        const maxW = preset.maxWidth ?? CAPTURE_MAX_W;
        const maxH = preset.maxHeight ?? CAPTURE_MAX_H;
        const docRef = state.pdfDoc;
        if (docRef && pageNum && renderScale > 0 && renderScale < minScale * 0.92) {
            const pdfX = x / renderScale;
            const pdfY = y / renderScale;
            const pdfW = Math.max(1, w / renderScale);
            const pdfH = Math.max(1, h / renderScale);
            const hiResScale = Math.min(minScale, maxW / pdfW, maxH / pdfH);

            if (hiResScale > renderScale * 1.15) {
                const temp = document.createElement('canvas');
                let hdPage = null;
                try {
                    hdPage = await docRef.getPage(pageNum);
                    if (docRef !== state.pdfDoc) return;

                    const hiViewport = hdPage.getViewport({ scale: hiResScale });
                    const cropW = Math.max(1, Math.round(pdfW * hiResScale));
                    const cropH = Math.max(1, Math.round(pdfH * hiResScale));
                    const offsetX = -Math.round(pdfX * hiResScale);
                    const offsetY = -Math.round(pdfY * hiResScale);

                    temp.width = cropW;
                    temp.height = cropH;
                    const tempCtx = temp.getContext('2d', { alpha: false });
                    tempCtx.fillStyle = '#ffffff';
                    tempCtx.fillRect(0, 0, cropW, cropH);

                    await hdPage.render({
                        canvas: temp,
                        canvasContext: tempCtx,
                        viewport: hiViewport,
                        transform: [1, 0, 0, 1, offsetX, offsetY]
                    }).promise;

                    const compressedDataUrl = await utils.compressCanvasToDataUrlAsync(
                        temp,
                        isWebpMode ? { ...preset, forceWebp: true } : preset
                    );
                    if (isWebpMode) {
                        AnkiApp.webpTool.addCapturedDataUrl(compressedDataUrl, {
                            width: cropW,
                            height: cropH,
                            source: 'pdf'
                        });
                        return;
                    }
                    AnkiApp.editor.addCaptureDataUrl(compressedDataUrl, { width: cropW, height: cropH }, captureCtx);
                    return;
                } catch (err) {
                    console.warn('Re-rendu HD de capture ignoré, repli canvas :', err);
                } finally {
                    temp.width = 0;
                    temp.height = 0;
                    try { hdPage?.cleanup?.(); } catch {}
                }
            }
        }

        if (source.width > 0 && source.height > 0) {
            await extractImageFromCanvas(source, x, y, w, h, captureCtx);
        }
    };

    const setupCaptureLogic = (overlay, sourceCanvas, outputScale, pageNum, targetScale) => {
        let isDrawing = false;
        let startX = 0, startY = 0;
        let lastPos = { x: 0, y: 0 };

        let holdTimer = null;
        let touchStartClient = { x: 0, y: 0 };
        const ctx = overlay.getContext('2d');
        const renderScale = (targetScale || 1) * (outputScale || 1);

        const getClampedCoords = (clientX, clientY) => {
            const rect = overlay.getBoundingClientRect();
            const scaleX = overlay.width / Math.max(1, rect.width);
            const scaleY = overlay.height / Math.max(1, rect.height);
            return {
                x: Math.max(0, Math.min(overlay.width, (clientX - rect.left) * scaleX)),
                y: Math.max(0, Math.min(overlay.height, (clientY - rect.top) * scaleY)),
                isInside: clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom
            };
        };

        const drawSelectionBox = (pos) => {
            ctx.clearRect(0, 0, overlay.width, overlay.height);
            ctx.fillStyle = state.currentTheme === 'space' ? 'rgba(23, 26, 32, 0.22)' : 'rgba(19, 24, 20, 0.2)';
            ctx.fillRect(0, 0, overlay.width, overlay.height);

            const w = pos.x - startX;
            const h = pos.y - startY;
            ctx.clearRect(startX, startY, w, h);

            const primaryStroke = state.currentTheme === 'space' ? '#7de2e6' : '#93be76';
            const cornerColor = state.currentTheme === 'space' ? '#d4e66c' : '#f6d878';

            ctx.strokeStyle = pos.isInside ? primaryStroke : cornerColor;
            ctx.lineWidth = 2;
            ctx.setLineDash([8, 6]);
            ctx.strokeRect(startX, startY, w, h);

            ctx.setLineDash([]);
            ctx.fillStyle = cornerColor;
            const cSize = 5;
            ctx.fillRect(startX - cSize / 2, startY - cSize / 2, cSize, cSize);
            ctx.fillRect(pos.x - cSize / 2, pos.y - cSize / 2, cSize, cSize);
        };

        const drawHoldReadyIndicator = (pos) => {
            ctx.clearRect(0, 0, overlay.width, overlay.height);
            const primaryStroke = state.currentTheme === 'space' ? '#7de2e6' : '#93be76';
            const cornerColor = state.currentTheme === 'space' ? '#d4e66c' : '#f6d878';
            const r = 18;

            ctx.beginPath();
            ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(246, 216, 120, 0.18)';
            ctx.fill();
            ctx.lineWidth = 2.5;
            ctx.strokeStyle = primaryStroke;
            ctx.stroke();

            ctx.fillStyle = cornerColor;
            ctx.beginPath();
            ctx.arc(pos.x, pos.y, 4, 0, Math.PI * 2);
            ctx.fill();
        };

        let activePenPointerId = null;

        const releasePenCapture = () => {
            if (activePenPointerId !== null && overlay.hasPointerCapture?.(activePenPointerId)) {
                try { overlay.releasePointerCapture(activePenPointerId); } catch {}
            }
            activePenPointerId = null;
        };

        const cleanupMouseListeners = () => {
            window.removeEventListener('mousemove', onWindowMouseMove);
            window.removeEventListener('mouseup', onWindowMouseUp);
            window.removeEventListener('keydown', onWindowKeyDown);
            document.body.style.userSelect = '';
        };

        const clearHoldTimer = () => {
            if (holdTimer) {
                clearTimeout(holdTimer);
                holdTimer = null;
            }
        };

        const cancelCapture = () => {
            clearHoldTimer();
            releasePenCapture();
            isPdfCapturingTouch = false;
            isPdfStylusActive = false;
            if (!isDrawing) return;
            isDrawing = false;
            ctx.clearRect(0, 0, overlay.width, overlay.height);
            cleanupMouseListeners();
        };

        const finishCapture = () => {
            clearHoldTimer();
            releasePenCapture();
            isPdfCapturingTouch = false;
            isPdfStylusActive = false;
            if (!isDrawing) return;
            isDrawing = false;
            ctx.clearRect(0, 0, overlay.width, overlay.height);
            cleanupMouseListeners();

            const w = Math.abs(lastPos.x - startX);
            const h = Math.abs(lastPos.y - startY);
            const x = Math.min(startX, lastPos.x);
            const y = Math.min(startY, lastPos.y);

            if (w > 12 && h > 12 && sourceCanvas.width > 0 && sourceCanvas.height > 0) {
                const ratioX = sourceCanvas.width / Math.max(1, overlay.width);
                const ratioY = sourceCanvas.height / Math.max(1, overlay.height);
                extractImage(
                    sourceCanvas,
                    x * ratioX,
                    y * ratioY,
                    w * ratioX,
                    h * ratioY,
                    pageNum,
                    renderScale
                );
            }
        };

        // --- Souris (Desktop / Trackpad) ---
        const onWindowMouseMove = (e) => {
            if (!isDrawing) return;
            if (!overlay.isConnected) return cancelCapture();
            const pos = getClampedCoords(e.clientX, e.clientY);
            lastPos = { x: pos.x, y: pos.y };
            drawSelectionBox(pos);
        };

        const onWindowMouseUp = (e) => {
            if (!isDrawing) return;
            if (overlay.isConnected) {
                const pos = getClampedCoords(e.clientX, e.clientY);
                lastPos = { x: pos.x, y: pos.y };
            }
            finishCapture();
        };

        const onWindowKeyDown = (e) => {
            if (e.key === 'Escape' && isDrawing) {
                e.preventDefault();
                cancelCapture();
            }
        };

        overlay.addEventListener('mousedown', (e) => {
            if (e.button !== 0) return;
            if (performance.now() - lastStylusOrTouchTime < 500) return;
            e.preventDefault();
            isDrawing = true;
            document.body.style.userSelect = 'none';
            const pos = getClampedCoords(e.clientX, e.clientY);
            startX = pos.x;
            startY = pos.y;
            lastPos = { x: pos.x, y: pos.y };
            drawSelectionBox(pos);

            window.addEventListener('mousemove', onWindowMouseMove);
            window.addEventListener('mouseup', onWindowMouseUp);
            window.addEventListener('keydown', onWindowKeyDown);
        });

        // --- Stylet universel (Android S Pen / USI, Apple Pencil, Surface Pen) via Pointer Events ---
        overlay.addEventListener('pointerdown', (e) => {
            if (e.pointerType !== 'pen') return;
            if (e.button !== 0 && e.button !== -1) return;
            e.preventDefault();
            clearHoldTimer();
            activePenPointerId = e.pointerId;
            isPdfStylusActive = true;
            isPdfCapturingTouch = true;
            isDrawing = true;
            lastStylusOrTouchTime = performance.now();
            document.body.style.userSelect = 'none';

            const pos = getClampedCoords(e.clientX, e.clientY);
            startX = pos.x;
            startY = pos.y;
            lastPos = { x: pos.x, y: pos.y };
            drawSelectionBox(pos);

            try { overlay.setPointerCapture(e.pointerId); } catch {}
            window.addEventListener('keydown', onWindowKeyDown);
        });

        overlay.addEventListener('pointermove', (e) => {
            if (activePenPointerId === null || e.pointerId !== activePenPointerId || !isDrawing) return;
            if (!overlay.isConnected) return cancelCapture();
            e.preventDefault();
            const pos = getClampedCoords(e.clientX, e.clientY);
            lastPos = { x: pos.x, y: pos.y };
            drawSelectionBox(pos);
        });

        overlay.addEventListener('pointerup', (e) => {
            if (activePenPointerId === null || e.pointerId !== activePenPointerId) return;
            e.preventDefault();
            lastStylusOrTouchTime = performance.now();
            if (overlay.isConnected) {
                const pos = getClampedCoords(e.clientX, e.clientY);
                lastPos = { x: pos.x, y: pos.y };
            }
            finishCapture();
        });

        overlay.addEventListener('pointercancel', (e) => {
            if (activePenPointerId === null || e.pointerId !== activePenPointerId) return;
            cancelCapture();
        });

        // --- Tactile intelligent & repli Apple Pencil (iPad / Android) ---
        overlay.addEventListener('touchstart', (e) => {
            lastStylusOrTouchTime = performance.now();

            // Si un stylet (Android/iPad) est actif, bloque le scroll natif Chrome/Safari et rejette la paume
            if (activePenPointerId !== null || isPdfStylusActive) {
                e.preventDefault();
                return;
            }

            if (e.touches.length !== 1) {
                cancelCapture();
                return;
            }

            const touch = e.touches[0];
            const isStylus = touch.touchType === 'stylus';
            const pos = getClampedCoords(touch.clientX, touch.clientY);

            startX = pos.x;
            startY = pos.y;
            lastPos = { x: pos.x, y: pos.y };
            touchStartClient = { x: touch.clientX, y: touch.clientY };

            if (isStylus || state.touchCaptureMode === 'draw') {
                e.preventDefault();
                isDrawing = true;
                isPdfCapturingTouch = true;
                document.body.style.userSelect = 'none';
                drawSelectionBox(pos);
            } else {
                clearHoldTimer();
                holdTimer = setTimeout(() => {
                    isDrawing = true;
                    isPdfCapturingTouch = true;
                    document.body.style.userSelect = 'none';
                    if (navigator.vibrate) navigator.vibrate(12);
                    drawHoldReadyIndicator(pos);
                }, 280);
            }
        }, { passive: false });

        overlay.addEventListener('touchmove', (e) => {
            if (activePenPointerId !== null || isPdfStylusActive) {
                e.preventDefault();
                return;
            }

            if (e.touches.length !== 1) {
                cancelCapture();
                return;
            }

            const touch = e.touches[0];

            if (!isDrawing) {
                const dist = Math.hypot(touch.clientX - touchStartClient.x, touch.clientY - touchStartClient.y);
                if (dist > 10) {
                    clearHoldTimer();
                }
                return;
            }

            e.preventDefault();
            const pos = getClampedCoords(touch.clientX, touch.clientY);
            lastPos = { x: pos.x, y: pos.y };
            drawSelectionBox(pos);
        }, { passive: false });

        overlay.addEventListener('touchend', (e) => {
            lastStylusOrTouchTime = performance.now();
            if (activePenPointerId !== null) return;
            clearHoldTimer();
            if (!isDrawing) return;
            e.preventDefault();
            finishCapture();
        }, { passive: false });

        overlay.addEventListener('touchcancel', () => {
            if (activePenPointerId !== null) return;
            cancelCapture();
        });
    };

    // --- Gestion mémoire & rendu double-tampon sans flash blanc ---
    const disposeCanvas = (canvas) => {
        if (!canvas) return;
        canvas.width = 0;
        canvas.height = 0;
        canvas.remove();
    };

    const releasePageCanvases = (entry) => {
        if (entry.renderTask) {
            try { entry.renderTask.cancel(); } catch { /* ignore */ }
            entry.renderTask = null;
        }
        releasePageTextLayer(entry);
        disposeCanvas(entry.pdfCanvas);
        entry.pdfCanvas = null;
        disposeCanvas(entry.overlayCanvas);
        entry.overlayCanvas = null;
        entry.renderedScale = null;
        entry.renderingScale = null;
        entry.renderPromise = null;
        if (entry.placeholderEl) {
            entry.placeholderEl.style.display = '';
        }
    };

    const enforceCanvasBudget = (protectedSet) => {
        const rendered = pageEntries.filter(e => e.pdfCanvas !== null && !protectedSet.has(e.pageNum));
        if (rendered.length + protectedSet.size <= MAX_RENDERED_PAGES) return;

        // Trie du plus ancien au plus récent pour évincer les pages éloignées
        rendered.sort((a, b) => a.lastUsed - b.lastUsed);
        let total = pageEntries.filter(e => e.pdfCanvas !== null).length;
        let evicted = 0;
        for (const candidate of rendered) {
            if (total <= MAX_RENDERED_PAGES) break;
            releasePageCanvases(candidate);
            total--;
            evicted++;
        }
        if (evicted > 0) {
            try { state.pdfDoc?.cleanup?.(); } catch {}
        }
    };

    const renderSinglePageEntry = async (entry, targetScale, sessionId) => {
        if (!state.pdfDoc || sessionId !== activeSessionId) return;
        if (entry.renderedScale === targetScale && entry.pdfCanvas) {
            entry.lastUsed = performance.now();
            return;
        }
        if (entry.renderPromise && entry.renderingScale === targetScale) {
            return entry.renderPromise;
        }

        // Annule uniquement un éventuel rendu en cours, MAIS conserve l'ancien canvas
        // affiché à l'écran jusqu'à ce que le nouveau soit prêt (aucun flash blanc au zoom).
        if (entry.renderTask) {
            try { entry.renderTask.cancel(); } catch { /* ignore */ }
            entry.renderTask = null;
        }
        entry.renderingScale = targetScale;

        const promise = (async () => {
            activeRenderCount++;
            let newPdfCanvas = null;
            let newOverlayCanvas = null;
            let swapped = false;

            try {
                const page = await state.pdfDoc.getPage(entry.pageNum);
                if (sessionId !== activeSessionId || entry.renderingScale !== targetScale) return;

                const viewport = page.getViewport({ scale: targetScale });
                const wPx = Math.floor(viewport.width);
                const hPx = Math.floor(viewport.height);

                const unscaledW = viewport.width / targetScale;
                const unscaledH = viewport.height / targetScale;
                if (Math.abs(entry.baseWidth - unscaledW) > 0.5 || Math.abs(entry.baseHeight - unscaledH) > 0.5) {
                    const anchor = captureViewportAnchor();
                    entry.baseWidth = unscaledW;
                    entry.baseHeight = unscaledH;
                    entry.wrapper.style.width = `${wPx}px`;
                    entry.wrapper.style.height = `${hPx}px`;
                    recomputeLayerBounds();
                    restoreViewportAnchor(anchor);
                }

                const maxDpr = IS_IPAD_OR_TOUCH ? (targetScale > 1.5 ? 1.25 : 1.5) : 2;
                let outputScale = Math.min(window.devicePixelRatio || 1, maxDpr);
                const safeVw = Math.max(1, viewport.width);
                const safeVh = Math.max(1, viewport.height);
                const maxSideScale = Math.min(MAX_PDF_CANVAS_SIDE / safeVw, MAX_PDF_CANVAS_SIDE / safeVh);
                const maxPixelScale = Math.sqrt(MAX_PDF_CANVAS_PIXELS / (safeVw * safeVh));
                outputScale = Math.max(0.05, Math.min(outputScale, maxSideScale, maxPixelScale));

                // Préparation hors-DOM (double-buffering)
                newPdfCanvas = document.createElement('canvas');
                newPdfCanvas.className = 'pdf-canvas';
                newPdfCanvas.width = Math.max(1, Math.min(MAX_PDF_CANVAS_SIDE, Math.floor(safeVw * outputScale)));
                newPdfCanvas.height = Math.max(1, Math.min(MAX_PDF_CANVAS_SIDE, Math.floor(safeVh * outputScale)));

                // Overlay 1x borné (évite les crashs GPU sur les /MediaBox géantes)
                const overlayScale = Math.min(1, maxSideScale, maxPixelScale);
                newOverlayCanvas = document.createElement('canvas');
                newOverlayCanvas.className = 'overlay-canvas';
                newOverlayCanvas.width = Math.max(1, Math.min(MAX_PDF_CANVAS_SIDE, Math.floor(wPx * overlayScale)));
                newOverlayCanvas.height = Math.max(1, Math.min(MAX_PDF_CANVAS_SIDE, Math.floor(hPx * overlayScale)));

                const transform = outputScale !== 1 ? [outputScale, 0, 0, outputScale, 0, 0] : null;
                const renderTask = page.render({
                    canvas: newPdfCanvas,
                    canvasContext: newPdfCanvas.getContext('2d', { alpha: false }),
                    transform,
                    viewport
                });
                entry.renderTask = renderTask;
                try {
                    await renderTask.promise;
                } finally {
                    // Libère immédiatement le gros bitmap scanné décompressé en mémoire PDF.js
                    try { page.cleanup(); } catch {}
                }

                if (sessionId === activeSessionId && entry.renderingScale === targetScale) {
                    setupCaptureLogic(newOverlayCanvas, newPdfCanvas, outputScale, entry.pageNum, targetScale);

                    const oldPdfCanvas = entry.pdfCanvas;
                    const oldOverlayCanvas = entry.overlayCanvas;

                    // Échange atomique dans le même frame : zéro flash blanc !
                    entry.wrapper.appendChild(newPdfCanvas);
                    entry.wrapper.appendChild(newOverlayCanvas);
                    if (entry.placeholderEl) {
                        entry.placeholderEl.style.display = 'none';
                    }

                    entry.pdfCanvas = newPdfCanvas;
                    entry.overlayCanvas = newOverlayCanvas;
                    entry.renderedScale = targetScale;
                    entry.lastUsed = performance.now();
                    swapped = true;

                    disposeCanvas(oldPdfCanvas);
                    disposeCanvas(oldOverlayCanvas);

                    if (state.pdfTextMode) {
                        renderPageTextLayer(entry, targetScale, sessionId);
                    }
                }
            } catch (err) {
                if (err?.name !== 'RenderingCancelledException') {
                    console.warn(`Rendu page ${entry.pageNum} interrompu :`, err);
                }
            } finally {
                if (!swapped) {
                    disposeCanvas(newPdfCanvas);
                    disposeCanvas(newOverlayCanvas);
                }
                entry.renderTask = null;
                if (entry.renderingScale === targetScale) {
                    entry.renderingScale = null;
                    entry.renderPromise = null;
                }
                activeRenderCount = Math.max(0, activeRenderCount - 1);
                scheduleVisiblePagesRender();
            }
        })();

        entry.renderPromise = promise;
        return promise;
    };

    // --- Compteur & navigation interactive par pages ---
    const updatePageIndicator = (currentPageNum, forceInputSync = false) => {
        const nav = dom.pdfPageNav;
        const mobilePdfBadge = document.getElementById('mobile-pdf-badge');
        if (!nav) return;

        const totalPages = pageEntries.length;
        if (!state.pdfDoc || totalPages === 0) {
            nav.classList.add('hidden');
            nav.classList.remove('flex');
            if (mobilePdfBadge) mobilePdfBadge.classList.add('hidden');
            return;
        }

        currentVisiblePage = Math.max(1, Math.min(totalPages, currentPageNum));
        nav.classList.remove('hidden');
        nav.classList.add('flex');

        if (dom.pdfPageTotal) {
            dom.pdfPageTotal.textContent = String(totalPages);
        }

        if (dom.pdfPageInput) {
            const digits = Math.max(2, String(totalPages).length);
            dom.pdfPageInput.style.width = `${Math.max(1.45, digits * 0.48 + 0.32)}rem`;
            if (forceInputSync || document.activeElement !== dom.pdfPageInput) {
                dom.pdfPageInput.value = String(currentVisiblePage);
            }
        }

        if (dom.btnPrevPage) dom.btnPrevPage.disabled = currentVisiblePage <= 1;
        if (dom.btnNextPage) dom.btnNextPage.disabled = currentVisiblePage >= totalPages;

        if (mobilePdfBadge) {
            mobilePdfBadge.textContent = `${currentVisiblePage}/${totalPages}`;
            mobilePdfBadge.classList.remove('hidden');
        }
    };

    const goToPage = (targetPageNum, behavior = 'smooth') => {
        if (!state.pdfDoc || pageEntries.length === 0) return;
        const clamped = Math.max(1, Math.min(pageEntries.length, Math.round(Number(targetPageNum) || 1)));
        const entry = pageEntries[clamped - 1];
        if (!entry) return;

        const containerRect = dom.pdfContainer.getBoundingClientRect();
        const wrapperRect = entry.wrapper.getBoundingClientRect();
        const styles = getComputedStyle(dom.pdfContainer);
        const padTop = parseFloat(styles.paddingTop) || 0;

        const targetScrollTop = Math.max(0, dom.pdfContainer.scrollTop + (wrapperRect.top - containerRect.top) - padTop);
        dom.pdfContainer.scrollTo({ top: targetScrollTop, behavior });

        updatePageIndicator(clamped, true);
        scheduleVisiblePagesRender();
    };

    const goToRelativePage = (delta) => {
        if (!state.pdfDoc || pageEntries.length === 0) return;
        goToPage(currentVisiblePage + delta, 'smooth');
    };

    // Événements du compteur de pages (flèches + saisie clavier)
    dom.btnPrevPage?.addEventListener('click', () => goToRelativePage(-1));
    dom.btnNextPage?.addEventListener('click', () => goToRelativePage(1));

    dom.pdfPageInput?.addEventListener('focus', () => {
        dom.pdfPageInput.select();
    });

    dom.pdfPageInput?.addEventListener('click', () => {
        dom.pdfPageInput.select();
    });

    dom.pdfPageInput?.addEventListener('input', () => {
        const cleaned = dom.pdfPageInput.value.replace(/[^0-9]/g, '');
        if (dom.pdfPageInput.value !== cleaned) {
            dom.pdfPageInput.value = cleaned;
        }
    });

    dom.pdfPageInput?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            const parsed = parseInt(dom.pdfPageInput.value, 10);
            if (!Number.isNaN(parsed)) {
                goToPage(parsed, 'smooth');
            } else {
                updatePageIndicator(currentVisiblePage, true);
            }
            dom.pdfPageInput.blur();
        } else if (e.key === 'Escape') {
            e.preventDefault();
            updatePageIndicator(currentVisiblePage, true);
            dom.pdfPageInput.blur();
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            goToRelativePage(-1);
            dom.pdfPageInput.select();
        } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            goToRelativePage(1);
            dom.pdfPageInput.select();
        }
    });

    dom.pdfPageInput?.addEventListener('blur', () => {
        const parsed = parseInt(dom.pdfPageInput.value, 10);
        if (!Number.isNaN(parsed) && parsed !== currentVisiblePage) {
            goToPage(parsed, 'smooth');
        } else {
            updatePageIndicator(currentVisiblePage, true);
        }
    });

    const scheduleVisiblePagesRender = () => {
        if (scrollRafId) return;
        scrollRafId = requestAnimationFrame(() => {
            scrollRafId = null;
            updateVisiblePages();
        });
    };

    const updateVisiblePages = () => {
        if (!state.pdfDoc || pageEntries.length === 0) return;

        const containerRect = dom.pdfContainer.getBoundingClientRect();
        const sizerRect = dom.zoomSizer.getBoundingClientRect();
        const cssScale = state.currentScale / (state.baseScale || 1);
        const viewTop = containerRect.top - VIEWPORT_MARGIN_PX;
        const viewBottom = containerRect.bottom + VIEWPORT_MARGIN_PX;
        const viewCenterY = (containerRect.top + containerRect.bottom) / 2;

        const toRender = [];
        const visibleCandidates = [];
        const protectedSet = new Set();
        let closestPageNum = 1;
        let closestDist = Infinity;

        for (const entry of pageEntries) {
            const top = sizerRect.top + (entry.topAtBase || 0) * cssScale;
            const bottom = top + (entry.heightAtBase || entry.wrapper.offsetHeight) * cssScale;
            const centerDist = Math.abs((top + bottom) / 2 - viewCenterY);
            if (centerDist < closestDist) {
                closestDist = centerDist;
                closestPageNum = entry.pageNum;
            }

            if (bottom >= viewTop && top <= viewBottom) {
                visibleCandidates.push({ entry, dist: centerDist });
                entry.lastUsed = performance.now();
            }
        }

        visibleCandidates.sort((a, b) => a.dist - b.dist);
        const maxProtected = Math.min(MAX_RENDERED_PAGES, visibleCandidates.length);
        for (let i = 0; i < maxProtected; i++) {
            const entry = visibleCandidates[i].entry;
            protectedSet.add(entry.pageNum);
            if (entry.renderedScale !== state.baseScale && !(entry.renderPromise && entry.renderingScale === state.baseScale)) {
                toRender.push(visibleCandidates[i]);
            }
        }

        updatePageIndicator(closestPageNum, false);
        enforceCanvasBudget(protectedSet);

        if (toRender.length === 0 || activeRenderCount >= MAX_CONCURRENT_RENDERS) return;

        // Priorité absolue aux pages les plus proches du centre de l'écran
        const sessionId = activeSessionId;
        const targetScale = state.baseScale;

        for (const item of toRender) {
            if (activeRenderCount >= MAX_CONCURRENT_RENDERS) break;
            renderSinglePageEntry(item.entry, targetScale, sessionId);
        }
    };

    const syncZoomSizer = (cssScale = 1) => {
        if (!state.baseLayerWidth || !state.baseLayerHeight) return;
        dom.zoomSizer.style.width = `${Math.round(state.baseLayerWidth * cssScale)}px`;
        dom.zoomSizer.style.height = `${Math.round(state.baseLayerHeight * cssScale)}px`;
    };

    const recomputeLayerBounds = () => {
        state.baseLayerWidth = dom.zoomLayer.offsetWidth;
        state.baseLayerHeight = dom.zoomLayer.offsetHeight;
        for (const entry of pageEntries) {
            entry.topAtBase = entry.wrapper.offsetTop;
            entry.heightAtBase = entry.wrapper.offsetHeight;
        }
        const cssScale = state.currentScale / (state.baseScale || 1);
        syncZoomSizer(cssScale);
    };

    /**
     * Construit instantanément l'ossature de toutes les pages (placeholders dimensionnés)
     * puis ne rend que les pages visibles à l'écran.
     */
    const mountVirtualizedDocument = async (tab, targetScale = state.currentScale, customScroll = null) => {
        const sessionId = ++activeSessionId;
        clearTimeout(renderTimeout);
        lastZoomFocal = null;

        // Libère les anciens canvas avant de monter le nouveau document
        pageEntries.forEach(releasePageCanvases);
        pageEntries = [];
        activeRenderCount = 0;

        const pdfDoc = tab.pdfDoc;
        const numPages = pdfDoc.numPages;

        // Récupère les dimensions de la page 1 (ou depuis le cache de l'onglet)
        if (!tab.pageMetrics) {
            let firstPage;
            try {
                firstPage = await pdfDoc.getPage(1);
            } catch {
                return;
            }
            if (sessionId !== activeSessionId) return;
            const vp1 = firstPage.getViewport({ scale: 1 });
            tab.pageMetrics = Array.from({ length: numPages }, () => ({
                width: vp1.width,
                height: vp1.height
            }));

            try { firstPage.cleanup(); } catch {}
            // Sur les petits PDF uniquement : vérifie les formats mixtes en arrière-plan
            // (sur les gros scans > 20 Mo ou sur iPad, chaque page s'auto-ajuste au rendu pour économiser la RAM)
            const isHeavyFile = (tab.fileSize || 0) > LARGE_PDF_BYTES;
            const probeRemainingPages = async () => {
                const BATCH = 20;
                for (let start = 2; start <= numPages; start += BATCH) {
                    if (sessionId !== activeSessionId) return;
                    const end = Math.min(numPages, start + BATCH - 1);
                    const batchChanges = [];
                    const batchPromises = [];
                    for (let p = start; p <= end; p++) {
                        batchPromises.push(
                            pdfDoc.getPage(p).then(pg => {
                                const vp = pg.getViewport({ scale: 1 });
                                tab.pageMetrics[p - 1] = { width: vp.width, height: vp.height };
                                const entry = pageEntries[p - 1];
                                if (entry && (Math.abs(entry.baseWidth - vp.width) > 0.5 || Math.abs(entry.baseHeight - vp.height) > 0.5)) {
                                    batchChanges.push({ entry, width: vp.width, height: vp.height });
                                }
                                try { pg.cleanup(); } catch {}
                            }).catch(() => {})
                        );
                    }
                    await Promise.all(batchPromises);
                    if (sessionId === activeSessionId && batchChanges.length > 0) {
                        const anchor = captureViewportAnchor();
                        for (const ch of batchChanges) {
                            ch.entry.baseWidth = ch.width;
                            ch.entry.baseHeight = ch.height;
                            ch.entry.wrapper.style.width = `${Math.floor(ch.width * state.baseScale)}px`;
                            ch.entry.wrapper.style.height = `${Math.floor(ch.height * state.baseScale)}px`;
                        }
                        recomputeLayerBounds();
                        restoreViewportAnchor(anchor);
                    }
                    await new Promise(r => setTimeout(r, 16));
                }
            };
            if (numPages > 1 && numPages <= 200 && !isHeavyFile && !IS_IPAD_OR_TOUCH) setTimeout(probeRemainingPages, 100);
        }

        if (!tab.hasCustomScale && window.innerWidth < 768 && tab.pageMetrics[0]?.width) {
            const availW = Math.max(240, dom.pdfContainer.clientWidth - 24);
            const fitMobileScale = Math.max(0.45, Math.min(1.4, availW / tab.pageMetrics[0].width));
            targetScale = fitMobileScale;
            tab.currentScale = fitMobileScale;
            state.currentScale = fitMobileScale;
            const zoomResetBtn = document.getElementById('btn-zoom-reset');
            if (zoomResetBtn) zoomResetBtn.textContent = `${Math.round(fitMobileScale * 100)}%`;
        }

        const cappedPages = Math.min(numPages, MAX_PDF_PAGES);
        const fragment = document.createDocumentFragment();
        for (let num = 1; num <= cappedPages; num++) {
            const metric = tab.pageMetrics[num - 1];
            const wrapper = document.createElement('div');
            wrapper.className = 'pdf-page-wrapper';
            wrapper.dataset.pageNum = String(num);
            wrapper.style.width = `${Math.floor(metric.width * targetScale)}px`;
            wrapper.style.height = `${Math.floor(metric.height * targetScale)}px`;

            const numLabel = document.createElement('span');
            numLabel.className = 'pdf-page-placeholder-num';
            numLabel.textContent = `Page ${num}`;
            wrapper.appendChild(numLabel);

            fragment.appendChild(wrapper);
            pageEntries.push({
                pageNum: num,
                wrapper,
                placeholderEl: numLabel,
                baseWidth: metric.width,
                baseHeight: metric.height,
                renderedScale: null,
                renderingScale: null,
                renderPromise: null,
                renderTask: null,
                pdfCanvas: null,
                overlayCanvas: null,
                lastUsed: 0
            });
        }

        dom.zoomLayer.replaceChildren(fragment);
        state.baseScale = targetScale;
        dom.zoomLayer.style.transform = 'scale(1)';

        recomputeLayerBounds();

        dom.pdfContainer.scrollLeft = customScroll ? customScroll.left : 0;
        dom.pdfContainer.scrollTop = customScroll ? customScroll.top : 0;

        updatePageIndicator(tab.currentPage || 1, true);
        updateVisiblePages();
    };

    const rescaleVisiblePages = (targetScale) => {
        if (!state.pdfDoc || pageEntries.length === 0) return;

        clearSingleTouchAxisLock();
        const anchor = captureViewportAnchor(
            lastZoomFocal ? lastZoomFocal.x : null,
            lastZoomFocal ? lastZoomFocal.y : null
        );

        for (const entry of pageEntries) {
            entry.wrapper.style.width = `${Math.floor(entry.baseWidth * targetScale)}px`;
            entry.wrapper.style.height = `${Math.floor(entry.baseHeight * targetScale)}px`;
        }

        state.baseScale = targetScale;
        dom.zoomLayer.style.transform = 'scale(1)';

        recomputeLayerBounds();
        restoreViewportAnchor(anchor);

        // Les canvas existants restent affichés (redimensionnés par CSS) pendant que
        // les nouveaux canvas haute netteté sont calculés en arrière-plan.
        updateVisiblePages();
    };

    const applyZoom = (newScale, focalClientX = null, focalClientY = null) => {
        const prevScale = state.currentScale;
        state.currentScale = Math.max(0.4, Math.min(newScale, 4.0));
        document.getElementById('btn-zoom-reset').textContent = `${Math.round(state.currentScale * 100)}%`;

        const activeTab = state.pdfTabs.find(t => t.id === state.activePdfTabId);
        if (activeTab) {
            activeTab.currentScale = state.currentScale;
            activeTab.hasCustomScale = true;
        }

        if (!state.pdfDoc || state.currentScale === prevScale) return;

        clearSingleTouchAxisLock();

        const anchor = captureViewportAnchor(focalClientX, focalClientY);
        lastZoomFocal = anchor ? { x: anchor.clientX, y: anchor.clientY } : null;

        const cssScale = state.currentScale / state.baseScale;
        syncZoomSizer(cssScale);
        dom.zoomLayer.style.transform = `scale(${cssScale})`;

        restoreViewportAnchor(anchor);

        clearTimeout(renderTimeout);
        const scheduleRerender = () => {
            renderTimeout = setTimeout(() => {
                if (!state.pdfDoc || Math.abs(state.baseScale - state.currentScale) <= 0.0001) return;
                if (document.body.style.userSelect === 'none' || pinchStartDist > 0) return scheduleRerender();
                rescaleVisiblePages(state.currentScale);
            }, 220);
        };
        scheduleRerender();
    };

    // --- Défilement continu : rendu paresseux + sauvegarde position ---
    dom.pdfContainer.addEventListener('scroll', () => {
        if (singleTouchAxis === 'y' && Math.abs(dom.pdfContainer.scrollLeft - lockedScrollLeft) > 0.5) {
            dom.pdfContainer.scrollLeft = lockedScrollLeft;
        }
        const currentTab = state.pdfTabs.find(t => t.id === state.activePdfTabId);
        if (currentTab) {
            currentTab.scrollLeft = dom.pdfContainer.scrollLeft;
            currentTab.scrollTop = dom.pdfContainer.scrollTop;
            currentTab.currentPage = currentVisiblePage;
        }
        scheduleVisiblePagesRender();
    }, { passive: true });

    window.addEventListener('resize', () => {
        if (state.pdfDoc) scheduleVisiblePagesRender();
    }, { passive: true });

    // --- Gestion des onglets PDF façon navigateur ---
    const saveCurrentTabViewport = () => {
        const currentTab = state.pdfTabs.find(t => t.id === state.activePdfTabId);
        if (!currentTab) return;
        currentTab.scrollLeft = dom.pdfContainer.scrollLeft;
        currentTab.scrollTop = dom.pdfContainer.scrollTop;
        currentTab.currentScale = state.currentScale;
        currentTab.currentPage = currentVisiblePage;
    };

    const formatTabDisplayName = (filename) => filename.replace(/\.pdf$/i, '');

    const closePdfTabsPopover = () => {
        if (!pdfTabsPopover || pdfTabsPopover.classList.contains('hidden')) return;
        pdfTabsPopover.classList.add('hidden');
        pdfTabsPopover.classList.remove('flex');
        btnPdfSwitcher?.setAttribute('aria-expanded', 'false');
    };

    const positionPdfTabsPopover = () => {
        if (!btnPdfSwitcher || !pdfTabsPopover || pdfTabsPopover.classList.contains('hidden')) return;
        const rect = btnPdfSwitcher.getBoundingClientRect();
        const popW = pdfTabsPopover.offsetWidth || 288;
        const left = Math.max(8, Math.min(window.innerWidth - popW - 8, rect.left));
        const top = rect.bottom + 6;
        pdfTabsPopover.style.left = `${Math.round(left)}px`;
        pdfTabsPopover.style.top = `${Math.round(top)}px`;
    };

    const renderPdfTabsPopoverList = () => {
        if (!pdfTabsPopoverList) return;
        if (pdfTabsPopoverTitle) {
            pdfTabsPopoverTitle.textContent = t('loadedPdfsHeading', { count: state.pdfTabs.length });
        }
        pdfTabsPopoverList.innerHTML = '';

        state.pdfTabs.forEach((tab) => {
            const isActive = tab.id === state.activePdfTabId;
            const pageCount = tab.pdfDoc?.numPages || tab.numPages || tab.pageMetrics?.length || 0;
            const row = document.createElement('div');
            row.className = `pdf-popover-item${isActive ? ' active' : ''}`;
            row.title = tab.name;

            const icon = document.createElement('span');
            icon.className = 'shrink-0 opacity-75 flex items-center';
            icon.innerHTML = `<svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z"/></svg>`;

            const infoWrap = document.createElement('div');
            infoWrap.className = 'min-w-0 flex-1 flex flex-col';
            const nameEl = document.createElement('span');
            nameEl.className = `text-xs truncate ${isActive ? 'font-bold' : 'font-medium text-theme-text'}`;
            nameEl.textContent = formatTabDisplayName(tab.name);
            infoWrap.appendChild(nameEl);
            if (pageCount > 0) {
                const subEl = document.createElement('span');
                subEl.className = 'text-[10px] font-mono text-gray-500';
                const curP = isActive ? currentVisiblePage : (tab.currentPage || 1);
                subEl.textContent = `${curP} / ${pageCount} p.`;
                infoWrap.appendChild(subEl);
            }

            const rightWrap = document.createElement('div');
            rightWrap.className = 'flex items-center gap-1 shrink-0';
            if (isActive) {
                const check = document.createElement('span');
                check.className = 'text-theme-accent flex items-center shrink-0';
                check.setAttribute('aria-hidden', 'true');
                check.innerHTML = '<svg class="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7"/></svg>';
                rightWrap.appendChild(check);
            }

            const closeBtn = document.createElement('button');
            closeBtn.type = 'button';
            closeBtn.className = 'pdf-tab-close';
            closeBtn.title = t('closeTabTitle');
            closeBtn.setAttribute('aria-label', t('closeTabAria', { name: tab.name }));
            closeBtn.textContent = '×';
            closeBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                closeTab(tab.id);
            });
            rightWrap.appendChild(closeBtn);

            row.addEventListener('click', () => {
                closePdfTabsPopover();
                if (tab.id !== state.activePdfTabId) switchToTab(tab.id);
            });

            row.appendChild(icon);
            row.appendChild(infoWrap);
            row.appendChild(rightWrap);
            pdfTabsPopoverList.appendChild(row);
        });
    };

    const togglePdfTabsPopover = () => {
        if (!pdfTabsPopover || state.pdfTabs.length === 0) return;
        if (!pdfTabsPopover.classList.contains('hidden')) {
            closePdfTabsPopover();
            return;
        }
        renderPdfTabsPopoverList();
        pdfTabsPopover.classList.remove('hidden');
        pdfTabsPopover.classList.add('flex');
        btnPdfSwitcher?.setAttribute('aria-expanded', 'true');
        positionPdfTabsPopover();
    };

    btnPdfSwitcher?.addEventListener('click', (e) => {
        e.stopPropagation();
        togglePdfTabsPopover();
    });
    btnPdfPopoverAdd?.addEventListener('click', () => {
        closePdfTabsPopover();
        document.getElementById('file-input')?.click();
    });
    document.addEventListener('click', (e) => {
        if (!pdfTabsPopover || pdfTabsPopover.classList.contains('hidden')) return;
        if (!pdfTabsPopover.contains(e.target) && !btnPdfSwitcher?.contains(e.target)) {
            closePdfTabsPopover();
        }
    });
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') closePdfTabsPopover();
    });
    window.addEventListener('resize', positionPdfTabsPopover, { passive: true });

    const renderPdfTabs = () => {
        const tabsBar = dom.pdfTabsBar;
        const fileNameLabel = dom.fileNameLabel;
        const openPdfLabel = dom.openPdfLabel;
        if (!tabsBar) return;

        const count = state.pdfTabs.length;
        pdfToolbarEl?.classList.toggle('has-pdfs', count > 0);
        pdfToolbarEl?.classList.toggle('has-multi-pdfs', count > 1);
        if (pdfSwitcherCount) pdfSwitcherCount.textContent = String(count);

        if (count === 0) {
            closePdfTabsPopover();
            tabsBar.classList.add('hidden');
            tabsBar.classList.remove('flex');
            tabsBar.innerHTML = '';
            if (dom.pdfPageNav) {
                dom.pdfPageNav.classList.add('hidden');
                dom.pdfPageNav.classList.remove('flex');
            }
            if (fileNameLabel) {
                fileNameLabel.textContent = t('noFile');
                fileNameLabel.classList.remove('hidden');
            }
            if (openPdfLabel) openPdfLabel.textContent = t('openPdfBtn');
            return;
        }

        if (fileNameLabel) fileNameLabel.classList.add('hidden');
        if (openPdfLabel) openPdfLabel.textContent = t('openPdfShort');
        tabsBar.classList.remove('hidden');
        tabsBar.classList.add('flex');
        tabsBar.innerHTML = '';
        if (pdfTabsPopover && !pdfTabsPopover.classList.contains('hidden')) {
            renderPdfTabsPopoverList();
        }

        state.pdfTabs.forEach((tab) => {
            const isActive = tab.id === state.activePdfTabId;
            const tabEl = document.createElement('div');
            tabEl.role = 'tab';
            tabEl.tabIndex = 0;
            tabEl.setAttribute('aria-selected', isActive ? 'true' : 'false');
            tabEl.dataset.tabId = tab.id;
            const pageCount = tab.pdfDoc?.numPages || tab.numPages || tab.pageMetrics?.length || 0;
            tabEl.title = pageCount > 0
                ? `${tab.name} (${pageCount} page${pageCount > 1 ? 's' : ''})`
                : tab.name;
            tabEl.className = `pdf-tab${isActive ? ' active' : ''}`;

            const iconSpan = document.createElement('span');
            iconSpan.className = 'shrink-0 opacity-75 flex items-center';
            iconSpan.innerHTML = `<svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z"></path></svg>`;

            const titleSpan = document.createElement('span');
            titleSpan.className = 'pdf-tab-title';
            titleSpan.textContent = formatTabDisplayName(tab.name);

            const closeBtn = document.createElement('button');
            closeBtn.type = 'button';
            closeBtn.className = 'pdf-tab-close';
            closeBtn.title = t('closeTabTitle');
            closeBtn.setAttribute('aria-label', t('closeTabAria', { name: tab.name }));
            closeBtn.textContent = '×';
            closeBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                closeTab(tab.id);
            });

            tabEl.addEventListener('click', () => {
                if (tab.id !== state.activePdfTabId) {
                    switchToTab(tab.id);
                }
            });

            tabEl.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    if (tab.id !== state.activePdfTabId) switchToTab(tab.id);
                }
            });

            tabEl.addEventListener('auxclick', (e) => {
                if (e.button === 1) {
                    e.preventDefault();
                    closeTab(tab.id);
                }
            });

            tabEl.appendChild(iconSpan);
            tabEl.appendChild(titleSpan);
            tabEl.appendChild(closeBtn);
            tabsBar.appendChild(tabEl);

            if (isActive) {
                requestAnimationFrame(() => {
                    tabEl.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });
                });
            }
        });
    };

    const hibernateTab = async (tab) => {
        if (!tab || !tab.pdfDoc || !tab.file) return;
        const docToFree = tab.pdfDoc;
        const urlToFree = tab.objectUrl;
        tab.numPages = tab.numPages || docToFree.numPages || null;
        tab.pdfDoc = null;
        tab.objectUrl = null;
        try { await docToFree.destroy(); } catch {}
        if (urlToFree) {
            try { URL.revokeObjectURL(urlToFree); } catch {}
        }
    };

    const hibernateInactiveTabs = (activeId) => {
        for (const tab of state.pdfTabs) {
            if (tab.id === activeId || !tab.pdfDoc || !tab.file) continue;
            // Sur iPad ou pour les gros PDF (> 20 Mo), libère immédiatement la RAM des onglets en arrière-plan
            if (IS_IPAD_OR_TOUCH || (tab.fileSize || 0) > LARGE_PDF_BYTES) {
                hibernateTab(tab);
            } else {
                try { tab.pdfDoc.cleanup?.(); } catch {}
            }
        }
    };

    const switchToTab = async (tabId) => {
        const targetTab = state.pdfTabs.find(t => t.id === tabId);
        if (!targetTab) return;

        if (AnkiApp.mobile?.isMobileViewport?.()) {
            AnkiApp.mobile.setMobilePane('pdf');
        }

        const prevActiveTabId = state.activePdfTabId;
        if (prevActiveTabId && prevActiveTabId !== tabId) {
            saveCurrentTabViewport();
        }

        clearTimeout(renderTimeout);
        state.activePdfTabId = targetTab.id;

        // Réveille l'onglet s'il n'était pas encore chargé ou avait été mis en veille
        if (!targetTab.pdfDoc && targetTab.file) {
            renderPdfTabs();
            if (dom.openPdfLabel) dom.openPdfLabel.textContent = t('openingPdf');
            try {
                if (!targetTab._wakePromise) {
                    targetTab._wakePromise = loadPdfDocumentFast(targetTab.file, targetTab.password || '')
                        .then((loaded) => {
                            targetTab._wakePromise = null;
                            if (!state.pdfTabs.includes(targetTab)) {
                                try { loaded.pdfDoc?.destroy?.(); } catch {}
                                if (loaded.objectUrl) URL.revokeObjectURL(loaded.objectUrl);
                                return null;
                            }
                            if (state.activePdfTabId !== targetTab.id && (IS_IPAD_OR_TOUCH || (targetTab.fileSize || 0) > LARGE_PDF_BYTES)) {
                                targetTab.numPages = targetTab.numPages || loaded.pdfDoc?.numPages || null;
                                try { loaded.pdfDoc?.destroy?.(); } catch {}
                                if (loaded.objectUrl) URL.revokeObjectURL(loaded.objectUrl);
                                return null;
                            }
                            if (targetTab.pdfDoc && targetTab.pdfDoc !== loaded.pdfDoc) {
                                try { targetTab.pdfDoc.destroy?.(); } catch {}
                            }
                            if (targetTab.objectUrl && targetTab.objectUrl !== loaded.objectUrl) {
                                URL.revokeObjectURL(targetTab.objectUrl);
                            }
                            targetTab.pdfDoc = loaded.pdfDoc;
                            targetTab.numPages = loaded.pdfDoc.numPages;
                            targetTab.objectUrl = loaded.objectUrl;
                            if (loaded.password) targetTab.password = loaded.password;
                            return loaded;
                        })
                        .catch((err) => {
                            targetTab._wakePromise = null;
                            throw err;
                        });
                }
                await targetTab._wakePromise;
                if (state.activePdfTabId !== targetTab.id || !state.pdfTabs.includes(targetTab)) {
                    return;
                }
            } catch (err) {
                if (!err?.isPasswordCancelled) console.error('Réveil onglet PDF échoué :', err);
                if (state.activePdfTabId === targetTab.id) {
                    const prevStillExists = prevActiveTabId && state.pdfTabs.some((tb) => tb.id === prevActiveTabId);
                    state.activePdfTabId = prevStillExists ? prevActiveTabId : (state.pdfTabs[0]?.id || null);
                }
                renderPdfTabs();
                showPdfLoadError(targetTab.name, err, true);
                if (dom.openPdfLabel) dom.openPdfLabel.textContent = state.pdfTabs.length > 0 ? t('openPdfShort') : t('openPdfBtn');
                return;
            }
        }

        if (!targetTab.pdfDoc) return;
        targetTab.numPages = targetTab.pdfDoc.numPages;

        state.pdfDoc = targetTab.pdfDoc;
        syncPdfBackdropState();
        state.currentScale = targetTab.currentScale || 1.2;
        state.baseScale = state.currentScale;

        document.getElementById('btn-zoom-reset').textContent = `${Math.round(state.currentScale * 100)}%`;
        const emptyState = document.getElementById('pdf-empty-state');
        if (emptyState) emptyState.style.display = 'none';

        renderPdfTabs();
        await mountVirtualizedDocument(targetTab, state.currentScale, {
            left: targetTab.scrollLeft || 0,
            top: targetTab.scrollTop || 0
        });

        if (state.activePdfTabId === targetTab.id && state.pdfTabs.includes(targetTab)) {
            hibernateInactiveTabs(targetTab.id);
        }
    };

    const closeTab = async (tabId) => {
        const idx = state.pdfTabs.findIndex(t => t.id === tabId);
        if (idx === -1) return;

        const [removed] = state.pdfTabs.splice(idx, 1);
        const wasActive = removed.id === state.activePdfTabId;

        if (state.pdfTabs.length === 0) {
            activeSessionId++;
            clearTimeout(renderTimeout);
            lastZoomFocal = null;
            pageEntries.forEach(releasePageCanvases);
            pageEntries = [];
            currentVisiblePage = 1;
            state.activePdfTabId = null;
            state.pdfDoc = null;
            syncPdfBackdropState();
            state.baseLayerWidth = 0;
            state.baseLayerHeight = 0;
            dom.zoomLayer.replaceChildren();
            dom.zoomSizer.style.width = '';
            dom.zoomSizer.style.height = '';
            const emptyState = document.getElementById('pdf-empty-state');
            if (emptyState) emptyState.style.display = '';
            renderPdfTabs();
            updatePageIndicator(1);
        } else if (wasActive) {
            const nextTab = state.pdfTabs[Math.min(idx, state.pdfTabs.length - 1)];
            await switchToTab(nextTab.id);
        } else {
            renderPdfTabs();
        }

        try {
            await removed.pdfDoc?.destroy?.();
        } catch {
            // Ignorer si déjà libéré
        }
        if (removed.objectUrl) {
            URL.revokeObjectURL(removed.objectUrl);
        }
    };

    const showPdfLoadError = (fileName, err, isReopen = false) => {
        if (err?.isPasswordCancelled) return;
        if (err?.isPdfJsMissing) {
            utils.showMessage(t('pdfOfflineMissingError'), true);
            return;
        }
        if (err?.name === 'PasswordException') {
            utils.showMessage(t('pdfPasswordError', { name: fileName }), true);
            return;
        }
        if (err?.name === 'InvalidPDFException' || err?.name === 'MissingPDFException') {
            utils.showMessage(t('pdfInvalidError', { name: fileName }), true);
            return;
        }
        utils.showMessage(t(isReopen ? 'pdfReopenError' : 'pdfOpenError', { name: fileName }), true);
    };

    const requestPdfPassword = (fileName, isRetry = false) => new Promise((resolve) => {
        const dialog = document.getElementById('pdf-password-dialog');
        const form = document.getElementById('pdf-password-form');
        const input = document.getElementById('pdf-password-input');
        const fileEl = document.getElementById('pdf-password-filename');
        const errEl = document.getElementById('pdf-password-error');
        const btnCancel = document.getElementById('btn-pdf-password-cancel');
        const btnClose = document.getElementById('btn-close-pdf-password');
        const btnToggle = document.getElementById('btn-pdf-password-toggle');
        const eyeOpen = document.getElementById('pdf-password-eye-open');
        const eyeClosed = document.getElementById('pdf-password-eye-closed');

        if (!dialog || !form || !input) {
            const fallback = window.prompt(
                isRetry ? t('pdfPwdWrongErr') : `${t('pdfPwdTitle')} — ${fileName}`
            );
            resolve(fallback);
            return;
        }

        if (fileEl) fileEl.textContent = fileName || '';
        if (errEl) errEl.classList.toggle('hidden', !isRetry);
        input.value = '';
        input.type = 'password';
        eyeOpen?.classList.remove('hidden');
        eyeClosed?.classList.add('hidden');

        let settled = false;
        const cleanupAndResolve = (val) => {
            if (settled) return;
            settled = true;
            form.removeEventListener('submit', onSubmit);
            btnCancel?.removeEventListener('click', onCancelClick);
            btnClose?.removeEventListener('click', onCancelClick);
            btnToggle?.removeEventListener('click', onToggleEye);
            dialog.removeEventListener('cancel', onDialogCancel);
            dialog.removeEventListener('click', onBackdropClick);
            input.value = '';
            if (dialog.open) dialog.close();
            resolve(val);
        };

        const onSubmit = (e) => {
            e.preventDefault();
            cleanupAndResolve(input.value);
        };
        const onCancelClick = () => cleanupAndResolve(null);
        const onDialogCancel = (e) => {
            e.preventDefault();
            cleanupAndResolve(null);
        };
        const onBackdropClick = (e) => {
            if (e.target === dialog) cleanupAndResolve(null);
        };
        const onToggleEye = () => {
            const showing = input.type === 'text';
            input.type = showing ? 'password' : 'text';
            eyeOpen?.classList.toggle('hidden', !showing);
            eyeClosed?.classList.toggle('hidden', showing);
            input.focus();
        };

        form.addEventListener('submit', onSubmit);
        btnCancel?.addEventListener('click', onCancelClick);
        btnClose?.addEventListener('click', onCancelClick);
        btnToggle?.addEventListener('click', onToggleEye);
        dialog.addEventListener('cancel', onDialogCancel);
        dialog.addEventListener('click', onBackdropClick);

        if (typeof dialog.showModal === 'function') {
            AnkiApp.modalFocus?.trackNativeDialog(dialog);
            if (!dialog.open) dialog.showModal();
        } else {
            dialog.setAttribute('open', '');
        }
        setTimeout(() => input.focus(), 30);
    });

    const awaitPdfLoadingTask = (loadingTask, fileName, passwordState) => new Promise((resolve, reject) => {
        let settled = false;
        const finishResolve = (doc) => {
            if (settled) return;
            settled = true;
            resolve(doc);
        };
        const finishReject = (err) => {
            if (settled) return;
            settled = true;
            reject(err);
        };

        const INCORRECT = window.pdfjsLib?.PasswordResponses?.INCORRECT_PASSWORD ?? 2;

        loadingTask.onPassword = async (updatePassword, reason) => {
            const isRetry = reason === INCORRECT;
            if (!isRetry && passwordState.value && !passwordState.triedInitial) {
                passwordState.triedInitial = true;
                updatePassword(passwordState.value);
                return;
            }
            const entered = await requestPdfPassword(fileName, isRetry);
            if (entered === null) {
                passwordState.cancelled = true;
                const cancelErr = new Error('PDF password prompt cancelled');
                cancelErr.isPasswordCancelled = true;
                try { loadingTask.destroy(); } catch {}
                finishReject(cancelErr);
                return;
            }
            passwordState.value = entered;
            passwordState.triedInitial = true;
            updatePassword(entered);
        };

        loadingTask.promise.then(finishResolve, (err) => {
            if (passwordState.cancelled) {
                const cancelErr = new Error('PDF password prompt cancelled');
                cancelErr.isPasswordCancelled = true;
                finishReject(cancelErr);
                return;
            }
            finishReject(err);
        });
    });

    /**
     * Lecture en tranches de 64 Ko directement sur disque via file.slice() + PDFDataRangeTransport :
     * évite de charger 100 Mo en RAM sur iPad (seules les pages consultées sont lues).
     */
    const loadPdfDocumentFast = async (file, initialPassword = '') => {
        if (!window.pdfjsLib && window.__ANKI_PDF_READY__) {
            try { await window.__ANKI_PDF_READY__; } catch {}
        }
        if (!window.pdfjsLib) {
            const err = new Error(t('pdfOfflineMissingError'));
            err.isPdfJsMissing = true;
            throw err;
        }

        const CHUNK_SIZE = 65536;
        const passwordState = { value: initialPassword || '', triedInitial: false, cancelled: false };

        if (file.size > 512 * 1024 && typeof pdfjsLib.PDFDataRangeTransport === 'function') {
            let transport = null;
            let rangeTask = null;
            try {
                const initialEnd = Math.min(CHUNK_SIZE, file.size);
                const initialBuf = await file.slice(0, initialEnd).arrayBuffer();
                transport = new pdfjsLib.PDFDataRangeTransport(file.size, new Uint8Array(initialBuf));
                let aborted = false;

                transport.requestDataRange = (begin, end) => {
                    if (aborted) return;
                    const safeEnd = Math.min(end, file.size);
                    file.slice(begin, safeEnd).arrayBuffer().then((buf) => {
                        if (!aborted) transport.onDataRange(begin, new Uint8Array(buf));
                    }).catch(() => {});
                };
                transport.abort = () => { aborted = true; };

                rangeTask = pdfjsLib.getDocument({
                    range: transport,
                    length: file.size,
                    rangeChunkSize: CHUNK_SIZE,
                    disableAutoFetch: true,
                    disableStream: true,
                    isEvalSupported: false
                });
                const pdfDoc = await awaitPdfLoadingTask(rangeTask, file.name, passwordState);
                return { pdfDoc, objectUrl: null, password: passwordState.value };
            } catch (rangeErr) {
                try { transport?.abort?.(); } catch {}
                try { await rangeTask?.destroy?.(); } catch {}
                if (rangeErr?.isPasswordCancelled || rangeErr?.name === 'PasswordException') throw rangeErr;
                console.warn('RangeTransport indisponible pour ce PDF, repli Object URL :', rangeErr);
            }
        }

        const objectUrl = URL.createObjectURL(file);
        let objTask = null;
        try {
            objTask = pdfjsLib.getDocument({
                url: objectUrl,
                rangeChunkSize: CHUNK_SIZE,
                disableAutoFetch: true,
                disableStream: false,
                isEvalSupported: false
            });
            const pdfDoc = await awaitPdfLoadingTask(objTask, file.name, passwordState);
            return { pdfDoc, objectUrl, password: passwordState.value };
        } catch (objErr) {
            try { await objTask?.destroy?.(); } catch {}
            URL.revokeObjectURL(objectUrl);
            if (objErr?.isPasswordCancelled || objErr?.name === 'PasswordException') throw objErr;
            const buffer = await file.arrayBuffer();
            const dataTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer), isEvalSupported: false });
            try {
                const pdfDoc = await awaitPdfLoadingTask(dataTask, file.name, passwordState);
                return { pdfDoc, objectUrl: null, password: passwordState.value };
            } catch (dataErr) {
                try { await dataTask?.destroy?.(); } catch {}
                throw dataErr;
            }
        }
    };

    const openPdfFiles = async (fileList) => {
        const allFiles = Array.from(fileList || []);
        const files = allFiles.filter(
            f => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')
        );
        if (files.length === 0) {
            if (allFiles.length > 0) utils.showMessage(t('pdfOnlyFilesErr'), true);
            return;
        }

        const hasLargeFile = files.some(f => f.size > 25 * 1024 * 1024);
        if (hasLargeFile && dom.openPdfLabel) {
            dom.openPdfLabel.textContent = t('openingPdf');
        }

        let firstTargetId = null;
        let newlyAddedCount = 0;

        for (let i = 0; i < files.length; i++) {
            const file = files[i];
            const fileKey = `${file.name}::${file.size}::${file.lastModified}`;
            const existing = state.pdfTabs.find(t => t.fileKey === fileKey);
            if (existing) {
                if (!firstTargetId) firstTargetId = existing.id;
                continue;
            }

            try {
                const tabId = `pdf_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 7)}`;
                const shouldPreload = !firstTargetId;
                let pdfDoc = null;
                let objectUrl = null;
                let password = '';
                if (shouldPreload) {
                    const loaded = await loadPdfDocumentFast(file);
                    pdfDoc = loaded.pdfDoc;
                    objectUrl = loaded.objectUrl;
                    password = loaded.password || '';
                }

                state.pdfTabs.push({
                    id: tabId,
                    fileKey,
                    name: file.name,
                    file,
                    fileSize: file.size || 0,
                    numPages: pdfDoc?.numPages || null,
                    pdfDoc,
                    objectUrl,
                    password,
                    pageMetrics: null,
                    currentScale: state.currentScale || 1.2,
                    currentPage: 1,
                    scrollTop: 0,
                    scrollLeft: 0
                });

                if (!firstTargetId) firstTargetId = tabId;
                newlyAddedCount++;
            } catch (err) {
                if (!err?.isPasswordCancelled) console.error('Erreur chargement PDF :', file.name, err);
                showPdfLoadError(file.name, err, false);
            }
        }

        if (firstTargetId) {
            await switchToTab(firstTargetId);
        } else if (dom.openPdfLabel) {
            dom.openPdfLabel.textContent = state.pdfTabs.length > 0 ? t('openPdfShort') : t('openPdfBtn');
        }

        if (newlyAddedCount > 1) {
            utils.showMessage(t('pdfsOpenedMsg', { count: newlyAddedCount }));
        }
    };

    // Défilement horizontal à la molette sur la barre d'onglets
    dom.pdfTabsBar?.addEventListener('wheel', (e) => {
        if (e.deltaY !== 0 && !e.ctrlKey) {
            dom.pdfTabsBar.scrollLeft += e.deltaY;
        }
    }, { passive: true });

    // --- Verrouillage d'axe vertical au doigt (quand zoomé) + Zoom 2 doigts ---
    const getTouchMetrics = (t1, t2) => ({
        dist: Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY),
        midX: (t1.clientX + t2.clientX) / 2,
        midY: (t1.clientY + t2.clientY) / 2
    });

    dom.pdfContainer.addEventListener('touchstart', (e) => {
        clearTimeout(unlockAxisTimer);
        if (isPdfStylusActive) {
            singleTouchAxis = null;
            return;
        }
        if (e.touches.length === 2 && state.pdfDoc) {
            singleTouchAxis = null;
            e.preventDefault();
            const m = getTouchMetrics(e.touches[0], e.touches[1]);
            pinchStartDist = m.dist || 1;
            pinchStartScale = state.currentScale;
            lastPinchMid = { x: m.midX, y: m.midY };
        } else if (e.touches.length === 1 && state.pdfDoc && state.touchCaptureMode !== 'draw' && !state.pdfTextMode) {
            const t = e.touches[0];
            if (t.touchType === 'stylus') { singleTouchAxis = null; return; }
            singleTouchAxis = null;
            axisStartX = t.clientX;
            axisStartY = t.clientY;
            lastHorizPanX = t.clientX;
            lockedScrollLeft = dom.pdfContainer.scrollLeft;
        }
    }, { passive: false });

    dom.pdfContainer.addEventListener('touchmove', (e) => {
        if (isPdfStylusActive) return;
        if (e.touches.length === 2 && state.pdfDoc && pinchStartDist > 0) {
            singleTouchAxis = null;
            e.preventDefault();
            const m = getTouchMetrics(e.touches[0], e.touches[1]);
            if (lastPinchMid) {
                dom.pdfContainer.scrollLeft -= (m.midX - lastPinchMid.x);
                dom.pdfContainer.scrollTop -= (m.midY - lastPinchMid.y);
            }
            lastPinchMid = { x: m.midX, y: m.midY };
            applyZoom(pinchStartScale * (m.dist / pinchStartDist), m.midX, m.midY);
            return;
        }

        if (e.touches.length === 1 && state.pdfDoc && state.touchCaptureMode !== 'draw' && !isPdfCapturingTouch && !state.pdfTextMode) {
            const t = e.touches[0];
            if (t.touchType === 'stylus') return;
            const dx = t.clientX - axisStartX;
            const dy = t.clientY - axisStartY;

            if (!singleTouchAxis && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) {
                if (Math.abs(dx) > 22 && Math.abs(dx) > Math.abs(dy) * 2.2) {
                    singleTouchAxis = 'x';
                    lastHorizPanX = t.clientX;
                } else {
                    singleTouchAxis = 'y';
                }
            }

            if (singleTouchAxis === 'x') {
                e.preventDefault();
                dom.pdfContainer.scrollLeft -= (t.clientX - lastHorizPanX);
                lastHorizPanX = t.clientX;
                lockedScrollLeft = dom.pdfContainer.scrollLeft;
            } else if (singleTouchAxis === 'y') {
                if (Math.abs(dom.pdfContainer.scrollLeft - lockedScrollLeft) > 0.5) {
                    dom.pdfContainer.scrollLeft = lockedScrollLeft;
                }
            }
        }
    }, { passive: false });

    dom.pdfContainer.addEventListener('touchend', (e) => {
        if (e.touches.length < 2) { pinchStartDist = 0; lastPinchMid = null; }
        if (e.touches.length === 0) {
            clearTimeout(unlockAxisTimer);
            unlockAxisTimer = setTimeout(() => { singleTouchAxis = null; }, 450);
        }
    });

    dom.pdfContainer.addEventListener('touchcancel', () => {
        singleTouchAxis = null;
        pinchStartDist = 0;
        lastPinchMid = null;
    });

    const fileInputEl = document.getElementById('file-input');
    fileInputEl?.addEventListener('change', async (e) => {
        await openPdfFiles(e.target.files);
        e.target.value = '';
    });

    // État vide interactif : cliquer sur le canevas vide (ou le bouton d'action) ouvre le sélecteur PDF
    const pdfEmptyStateEl = document.getElementById('pdf-empty-state');
    pdfEmptyStateEl?.addEventListener('click', (e) => {
        if (state.pdfDoc) return;
        const trigger = e.target.closest?.('[data-open-pdf-trigger]') || e.target.closest?.('#pdf-empty-state');
        if (!trigger) return;
        fileInputEl?.click();
    });

    // Glisser-déposer de un ou plusieurs PDF sur le panneau droit
    const rightPanel = document.getElementById('right-panel');
    let dragCounter = 0;
    rightPanel?.addEventListener('dragenter', (e) => {
        if (Array.from(e.dataTransfer?.types || []).includes('Files')) {
            e.preventDefault();
            dragCounter++;
            rightPanel.classList.add('pdf-drag-over');
        }
    });
    rightPanel?.addEventListener('dragover', (e) => {
        if (Array.from(e.dataTransfer?.types || []).includes('Files')) {
            e.preventDefault();
        }
    });
    rightPanel?.addEventListener('dragleave', () => {
        dragCounter = Math.max(0, dragCounter - 1);
        if (dragCounter === 0) rightPanel.classList.remove('pdf-drag-over');
    });
    rightPanel?.addEventListener('drop', async (e) => {
        dragCounter = 0;
        rightPanel.classList.remove('pdf-drag-over');
        if (e.dataTransfer?.files?.length) {
            e.preventDefault();
            await openPdfFiles(e.dataTransfer.files);
        }
    });

    document.getElementById('btn-zoom-in').addEventListener('click', () => applyZoom(state.currentScale * 1.15));
    document.getElementById('btn-zoom-out').addEventListener('click', () => applyZoom(state.currentScale / 1.15));
    document.getElementById('btn-zoom-reset').addEventListener('click', () => {
        if (window.innerWidth < 768 && state.pdfDoc && pageEntries[0]?.baseWidth) {
            const activeTab = state.pdfTabs.find(t => t.id === state.activePdfTabId);
            const availW = Math.max(240, dom.pdfContainer.clientWidth - 24);
            const fitMobileScale = Math.max(0.45, Math.min(1.4, availW / pageEntries[0].baseWidth));
            applyZoom(fitMobileScale);
            if (activeTab) activeTab.hasCustomScale = false;
            return;
        }
        applyZoom(1.2);
    });

    document.addEventListener('wheel', (e) => {
        if (e.ctrlKey) {
            const anyModalOpen = Boolean(document.querySelector('dialog[open]')) || ['annotate-modal', 'export-apkg-modal', 'apkg-paths-modal', 'settings-modal', 'tutorial-modal']
                .some(id => {
                    const el = document.getElementById(id);
                    return el && !el.classList.contains('hidden');
                });
            if (anyModalOpen) return;
            e.preventDefault();
            if (state.pdfDoc) {
                let delta = e.deltaY;
                if (e.deltaMode === 1) delta *= 16;
                else if (e.deltaMode === 2) delta *= 100;
                delta = Math.max(-55, Math.min(55, delta));
                applyZoom(state.currentScale * Math.exp(-delta * 0.0045), e.clientX, e.clientY);
            }
        }
    }, { passive: false });

    const onPaneShown = () => {
        if (!state.pdfDoc || pageEntries.length === 0) return;
        const activeTab = state.pdfTabs.find(t => t.id === state.activePdfTabId);
        if (activeTab && !activeTab.hasCustomScale && window.innerWidth < 768 && pageEntries[0]?.baseWidth) {
            const availW = Math.max(240, dom.pdfContainer.clientWidth - 24);
            const fitMobileScale = Math.max(0.45, Math.min(1.4, availW / pageEntries[0].baseWidth));
            if (Math.abs(fitMobileScale - state.currentScale) > 0.02) {
                state.currentScale = fitMobileScale;
                activeTab.currentScale = fitMobileScale;
                const zoomResetBtn = document.getElementById('btn-zoom-reset');
                if (zoomResetBtn) zoomResetBtn.textContent = `${Math.round(fitMobileScale * 100)}%`;
                rescaleVisiblePages(fitMobileScale);
                return;
            }
        }
        recomputeLayerBounds();
        updateVisiblePages();
    };

    window.addEventListener('anki-lang-changed', () => {
        setTouchCaptureMode(state.touchCaptureMode);
        renderPdfTabs();
    });

    AnkiApp.pdf = { applyZoom, setTouchCaptureMode, setPdfTextMode, syncTextAutoExitUi, openPdfFiles, switchToTab, closeTab, goToPage, goToRelativePage, onPaneShown };
})();