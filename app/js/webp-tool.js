(() => {
    const { state, utils } = AnkiApp;
    const t = (key, vars) => AnkiApp.i18n.t(key, vars);
    const plural = (n) => (n > 1 ? 's' : '');

    const MAX_IMAGE_BYTES = 64 * 1024 * 1024;
    const ALLOWED_IMAGE_MIMES = new Set([
        'image/png',
        'image/jpeg',
        'image/jpg',
        'image/webp',
        'image/gif',
        'image/bmp',
        'image/avif'
    ]);
    const ALLOWED_QUALITY = new Set(['compact', 'standard', 'high']);
    const WEBP_QUALITY_PRESETS = {
        compact: { minCaptureScale: 2.2, maxWidth: 1600, maxHeight: 3200, maxPixels: 3200000, webpQuality: 0.78, jpegQuality: 0.80 },
        standard: { minCaptureScale: 3.0, maxWidth: 2400, maxHeight: 4800, maxPixels: 7200000, webpQuality: 0.86, jpegQuality: 0.88 },
        high: { minCaptureScale: 4.0, maxWidth: 4096, maxHeight: 8192, maxPixels: 16777216, webpQuality: 0.92, jpegQuality: 0.92 }
    };

    let active = false;
    let quality = ALLOWED_QUALITY.has(state.captureQuality) ? state.captureQuality : 'standard';
    let items = [];
    let counter = 0;
    let feedbackTimer = null;
    let reencodeToken = 0;

    // État de la visionneuse / recadrage (type PDF)
    const MIN_STAGE_ZOOM = 0.2;
    const MAX_STAGE_ZOOM = 5;
    let editingItemId = null;
    let stageImg = null;
    let stageZoom = 1;
    let cropRect = null; // { x, y, w, h } en pixels naturels
    let isDraggingCrop = false;
    let dragStartCss = null;
    let activePointerId = null;

    const getQualityPreset = () => WEBP_QUALITY_PRESETS[quality] || WEBP_QUALITY_PRESETS.standard;

    const dataUrlToBytes = (dataUrl) => {
        const commaIdx = String(dataUrl || '').indexOf(',');
        if (commaIdx === -1) return new Uint8Array(0);
        const meta = dataUrl.slice(0, commaIdx);
        const body = dataUrl.slice(commaIdx + 1);
        if (/;base64/i.test(meta)) {
            const binary = atob(body);
            const out = new Uint8Array(binary.length);
            for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
            return out;
        }
        return new TextEncoder().encode(decodeURIComponent(body));
    };

    const dataUrlToBlob = (dataUrl) => new Blob([dataUrlToBytes(dataUrl)], { type: 'image/webp' });

    const sanitizeStem = (rawName, fallback) => {
        const base = String(rawName || '')
            .replace(/\.[^.\/\\]+$/, '')
            .replace(/[^a-zA-Z0-9._-]+/g, '-')
            .replace(/^-+|-+$/g, '')
            .slice(0, 60);
        return base || fallback;
    };

    const nextCaptureName = (rawName = '') => {
        counter += 1;
        const pad = String(counter).padStart(2, '0');
        const fallback = `capture-${pad}`;
        const stem = rawName ? sanitizeStem(rawName, fallback) : fallback;
        return `${stem}.webp`;
    };

    const measureDataUrlDims = (dataUrl) => new Promise((resolve) => {
        const img = new Image();
        img.onload = () => resolve({ width: img.naturalWidth || 0, height: img.naturalHeight || 0 });
        img.onerror = () => resolve({ width: 0, height: 0 });
        img.src = dataUrl;
    });

    const loadImage = (src) => new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('Image load failed'));
        img.src = src;
    });

    const showFeedback = (text, isError = false) => {
        const box = document.getElementById('webp-tool-feedback');
        if (!box) return;
        clearTimeout(feedbackTimer);
        box.textContent = text;
        box.className = isError
            ? 'text-[11px] text-center px-2.5 py-1 mx-3.5 mb-1.5 rounded font-semibold shrink-0 bg-red-950/60 border border-red-500/40 text-red-200'
            : 'text-[11px] text-center px-2.5 py-1 mx-3.5 mb-1.5 rounded font-semibold shrink-0 bg-theme-dark border border-theme-accent/40 text-theme-accent';
        feedbackTimer = setTimeout(() => {
            box.classList.add('hidden');
        }, 3200);
    };

    const syncQualityButtons = () => {
        document.querySelectorAll('[data-webp-quality]').forEach((btn) => {
            const isCurrent = btn.dataset.webpQuality === quality;
            btn.classList.toggle('active', isCurrent);
            btn.setAttribute('aria-pressed', isCurrent ? 'true' : 'false');
        });
    };

    const updateSummary = () => {
        const badge = document.getElementById('webp-tool-count-badge');
        const summary = document.getElementById('webp-tool-summary');
        const btnClear = document.getElementById('btn-webp-clear');
        const btnZip = document.getElementById('btn-webp-download-zip');

        const count = items.length;
        const totalBytes = items.reduce((acc, it) => acc + (Number(it.bytes) || 0), 0);
        if (badge) badge.textContent = String(count);
        if (summary) {
            summary.textContent = t('webpSummary', {
                count,
                s: plural(count),
                size: utils.formatBytes(totalBytes)
            });
        }
        if (btnClear) btnClear.disabled = count === 0;
        if (btnZip) {
            btnZip.disabled = count === 0;
            btnZip.textContent = t('webpDownloadZipBtn');
        }
    };

    const downloadSingle = (item) => {
        if (!item) return;
        const blob = dataUrlToBlob(item.dataUrl);
        AnkiApp.exporter?.triggerBlobDownload?.(blob, item.name);
    };

    const syncCropOverlayUI = () => {
        const box = document.getElementById('webp-crop-box');
        const badge = document.getElementById('webp-crop-badge');
        const canvas = document.getElementById('webp-stage-canvas');
        const btnReplace = document.getElementById('btn-webp-crop-replace');
        const btnExtract = document.getElementById('btn-webp-crop-extract');

        const valid = Boolean(cropRect && cropRect.w >= 8 && cropRect.h >= 8 && canvas && canvas.width > 0);
        if (btnReplace) btnReplace.disabled = !valid;
        if (btnExtract) btnExtract.disabled = !valid;

        if (!box || !canvas || !cropRect || cropRect.w < 2 || cropRect.h < 2) {
            box?.classList.add('hidden');
            return;
        }

        const rect = canvas.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) {
            box.classList.add('hidden');
            return;
        }
        const scaleX = rect.width / canvas.width;
        const scaleY = rect.height / canvas.height;
        box.style.left = `${cropRect.x * scaleX}px`;
        box.style.top = `${cropRect.y * scaleY}px`;
        box.style.width = `${cropRect.w * scaleX}px`;
        box.style.height = `${cropRect.h * scaleY}px`;
        box.classList.remove('hidden');
        if (badge) {
            badge.textContent = `${Math.round(cropRect.w)}×${Math.round(cropRect.h)} px`;
        }
    };

    const clearCrop = () => {
        cropRect = null;
        isDraggingCrop = false;
        dragStartCss = null;
        activePointerId = null;
        syncCropOverlayUI();
    };

    const MAX_STAGE_SIDE = 4096;
    const MAX_STAGE_PIXELS = 16 * 1024 * 1024; // 16 MP cap to prevent pixel-flood GPU OOM

    const clampCanvasDims = (rawW, rawH) => {
        let w = Math.max(1, Math.round(rawW || 1));
        let h = Math.max(1, Math.round(rawH || 1));
        const sideRatio = Math.min(1, MAX_STAGE_SIDE / w, MAX_STAGE_SIDE / h);
        if (sideRatio < 1) {
            w = Math.max(1, Math.round(w * sideRatio));
            h = Math.max(1, Math.round(h * sideRatio));
        }
        if (w * h > MAX_STAGE_PIXELS) {
            const areaRatio = Math.sqrt(MAX_STAGE_PIXELS / (w * h));
            w = Math.max(1, Math.floor(w * areaRatio));
            h = Math.max(1, Math.floor(h * areaRatio));
        }
        return { w, h };
    };

    const closeStage = () => {
        editingItemId = null;
        stageImg = null;
        clearCrop();
        const canvas = document.getElementById('webp-stage-canvas');
        if (canvas) {
            canvas.width = 0;
            canvas.height = 0;
        }
        const stage = document.getElementById('webp-image-stage');
        if (stage) {
            stage.classList.add('hidden');
            stage.classList.remove('flex');
        }
        renderList();
    };

    const computeFitZoom = (w, h) => {
        const viewport = document.getElementById('webp-stage-viewport');
        if (!viewport || w <= 0 || h <= 0) return 1;
        const availW = Math.max(120, viewport.clientWidth - 48);
        const availH = Math.max(120, viewport.clientHeight - 48);
        return Math.max(MIN_STAGE_ZOOM, Math.min(1, availW / w, availH / h));
    };

    const applyStageZoom = (nextZoom, anchor = null) => {
        const canvas = document.getElementById('webp-stage-canvas');
        const viewport = document.getElementById('webp-stage-viewport');
        const fitBtn = document.getElementById('btn-webp-zoom-fit');
        if (!canvas || canvas.width <= 0 || canvas.height <= 0) return;

        const prevZoom = stageZoom || 1;
        const clamped = Math.max(MIN_STAGE_ZOOM, Math.min(MAX_STAGE_ZOOM, nextZoom));

        let imgRelX = null;
        let imgRelY = null;
        let anchorOffsetX = 0;
        let anchorOffsetY = 0;
        if (anchor && viewport) {
            const cRect = canvas.getBoundingClientRect();
            const vRect = viewport.getBoundingClientRect();
            if (cRect.width > 0 && cRect.height > 0) {
                imgRelX = (anchor.clientX - cRect.left) / cRect.width;
                imgRelY = (anchor.clientY - cRect.top) / cRect.height;
                anchorOffsetX = anchor.clientX - vRect.left;
                anchorOffsetY = anchor.clientY - vRect.top;
            }
        }

        stageZoom = clamped;
        const dispW = Math.max(1, Math.round(canvas.width * stageZoom));
        const dispH = Math.max(1, Math.round(canvas.height * stageZoom));
        canvas.style.width = `${dispW}px`;
        canvas.style.height = `${dispH}px`;
        if (fitBtn) {
            fitBtn.textContent = `${Math.round(stageZoom * 100)}%`;
        }

        if (anchor && viewport && imgRelX !== null && imgRelY !== null && Math.abs(stageZoom - prevZoom) > 1e-4) {
            const cRect = canvas.getBoundingClientRect();
            const vRect = viewport.getBoundingClientRect();
            const newTargetX = (cRect.left - vRect.left) + imgRelX * cRect.width;
            const newTargetY = (cRect.top - vRect.top) + imgRelY * cRect.height;
            viewport.scrollLeft += newTargetX - anchorOffsetX;
            viewport.scrollTop += newTargetY - anchorOffsetY;
        }

        syncCropOverlayUI();
    };

    const zoomBy = (factor, anchor = null) => {
        if (!stageImg) return;
        const viewport = document.getElementById('webp-stage-viewport');
        let resolvedAnchor = anchor;
        if (!resolvedAnchor && viewport) {
            const vRect = viewport.getBoundingClientRect();
            resolvedAnchor = { clientX: vRect.left + vRect.width / 2, clientY: vRect.top + vRect.height / 2 };
        }
        applyStageZoom(stageZoom * factor, resolvedAnchor);
    };

    const zoomFit = () => {
        const canvas = document.getElementById('webp-stage-canvas');
        if (!canvas || canvas.width <= 0 || canvas.height <= 0) return;
        applyStageZoom(computeFitZoom(canvas.width, canvas.height));
    };

    const formatStageDims = (w, h, item) => {
        if (!item) return `${w}×${h}`;
        const outW = item.width || w;
        const outH = item.height || h;
        const size = utils.formatBytes(item.bytes || 0);
        if (w !== outW || h !== outH) {
            return `${outW}×${outH} · ${size}`;
        }
        return `${w}×${h} · ${size}`;
    };

    const drawStageImage = (img, item) => {
        const canvas = document.getElementById('webp-stage-canvas');
        const nameEl = document.getElementById('webp-stage-filename');
        const dimsEl = document.getElementById('webp-stage-dims');
        if (!canvas || !img) return;
        const { w, h } = clampCanvasDims(img.naturalWidth || img.width || 1, img.naturalHeight || img.height || 1);
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d', { alpha: false });
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        if (nameEl) nameEl.textContent = item?.name || 'image.webp';
        if (dimsEl) dimsEl.textContent = formatStageDims(w, h, item);
        clearCrop();
        applyStageZoom(computeFitZoom(w, h));
        requestAnimationFrame(() => {
            if (editingItemId === item?.id && stageImg === img) {
                applyStageZoom(computeFitZoom(w, h));
            }
        });
    };

    const openStage = async (itemId) => {
        const item = items.find((it) => it.id === itemId);
        if (!item) return;
        const stage = document.getElementById('webp-image-stage');
        if (!stage) return;
        try {
            const img = await loadImage(item.workingDataUrl || item.dataUrl);
            editingItemId = item.id;
            stageImg = img;
            stage.classList.remove('hidden');
            stage.classList.add('flex');
            drawStageImage(img, item);
            renderList();
        } catch {
            showFeedback(t('webpConvertErr'), true);
        }
    };

    const updateEditedItem = async (newDataUrl, newW, newH, workingDataUrl = null) => {
        const item = items.find((it) => it.id === editingItemId);
        if (!item) return null;
        if (!newDataUrl || !/^data:image\/webp;/i.test(newDataUrl)) {
            showFeedback(t('webpConvertErr'), true);
            return null;
        }
        const bytes = dataUrlToBytes(newDataUrl).byteLength;
        item.dataUrl = newDataUrl;
        if (workingDataUrl) item.workingDataUrl = workingDataUrl;
        item.width = Math.round(newW);
        item.height = Math.round(newH);
        item.bytes = bytes;
        const img = await loadImage(item.workingDataUrl || newDataUrl);
        stageImg = img;
        drawStageImage(img, item);
        renderList();
        return item;
    };

    const applyCrop = async (mode = 'replace') => {
        if (!stageImg || !cropRect || cropRect.w < 8 || cropRect.h < 8) return;
        const sx = Math.max(0, Math.round(cropRect.x));
        const sy = Math.max(0, Math.round(cropRect.y));
        const sw = Math.max(1, Math.min(stageImg.naturalWidth - sx, Math.round(cropRect.w)));
        const sh = Math.max(1, Math.min(stageImg.naturalHeight - sy, Math.round(cropRect.h)));
        const { w: outW, h: outH } = clampCanvasDims(sw, sh);
        const temp = document.createElement('canvas');
        temp.width = outW;
        temp.height = outH;
        try {
            const ctx = temp.getContext('2d', { alpha: false });
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, outW, outH);
            ctx.drawImage(stageImg, sx, sy, sw, sh, 0, 0, outW, outH);
            const workingUrl = temp.toDataURL('image/png');
            const encoded = await utils.compressCanvasToDataUrlAsync(temp, {
                ...getQualityPreset(),
                forceWebp: true
            });
            if (!encoded || !/^data:image\/webp;/i.test(encoded)) {
                showFeedback(t('webpConvertErr'), true);
                return;
            }
            const dims = await measureDataUrlDims(encoded);
            const w = dims.width || sw;
            const h = dims.height || sh;
            if (mode === 'extract') {
                const added = addCapturedDataUrl(encoded, {
                    width: w,
                    height: h,
                    sourceDataUrl: workingUrl,
                    workingDataUrl: workingUrl,
                    source: 'crop'
                });
                clearCrop();
                if (added) {
                    showFeedback(t('webpExtractedMsg', { size: utils.formatBytes(added.bytes) }));
                }
            } else {
                const updated = await updateEditedItem(encoded, w, h, workingUrl);
                if (updated) {
                    showFeedback(t('webpCroppedMsg', { size: utils.formatBytes(updated.bytes) }));
                }
            }
        } catch {
            showFeedback(t('webpConvertErr'), true);
        } finally {
            temp.width = 0;
            temp.height = 0;
        }
    };

    const transformStage = async (kind) => {
        if (!stageImg || !editingItemId) return;
        const srcW = stageImg.naturalWidth || stageImg.width || 1;
        const srcH = stageImg.naturalHeight || stageImg.height || 1;
        const isRot90 = kind === 'rot-l' || kind === 'rot-r';
        const { w: outW, h: outH } = clampCanvasDims(isRot90 ? srcH : srcW, isRot90 ? srcW : srcH);
        const drawW = isRot90 ? outH : outW;
        const drawH = isRot90 ? outW : outH;
        const temp = document.createElement('canvas');
        temp.width = outW;
        temp.height = outH;
        try {
            const ctx = temp.getContext('2d', { alpha: false });
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, outW, outH);
            ctx.save();
            if (kind === 'rot-r') {
                ctx.translate(outW, 0);
                ctx.rotate(Math.PI / 2);
            } else if (kind === 'rot-l') {
                ctx.translate(0, outH);
                ctx.rotate(-Math.PI / 2);
            } else if (kind === 'flip-h') {
                ctx.translate(outW, 0);
                ctx.scale(-1, 1);
            }
            ctx.drawImage(stageImg, 0, 0, srcW, srcH, 0, 0, drawW, drawH);
            ctx.restore();
            const workingUrl = temp.toDataURL('image/png');
            const encoded = await utils.compressCanvasToDataUrlAsync(temp, {
                ...getQualityPreset(),
                forceWebp: true
            });
            const dims = await measureDataUrlDims(encoded);
            await updateEditedItem(encoded, dims.width || outW, dims.height || outH, workingUrl);
        } catch {
            showFeedback(t('webpConvertErr'), true);
        } finally {
            temp.width = 0;
            temp.height = 0;
        }
    };

    const resetStage = async () => {
        const item = items.find((it) => it.id === editingItemId);
        if (!item || !item.sourceDataUrl) return;
        try {
            const sourceUrl = /^data:image\/webp;/i.test(item.sourceDataUrl)
                ? item.sourceDataUrl
                : await utils.compressImageDataUrl(item.sourceDataUrl, {
                    ...getQualityPreset(),
                    forceWebp: true,
                    rejectOnError: true
                });
            if (!sourceUrl || !/^data:image\/webp;/i.test(sourceUrl)) {
                showFeedback(t('webpConvertErr'), true);
                return;
            }
            const dims = await measureDataUrlDims(sourceUrl);
            await updateEditedItem(sourceUrl, dims.width, dims.height, item.sourceDataUrl);
        } catch {
            showFeedback(t('webpConvertErr'), true);
        }
    };

    const reencodeAllItems = async () => {
        const myToken = ++reencodeToken;
        const preset = getQualityPreset();
        for (const item of items) {
            if (myToken !== reencodeToken) return;
            const src = item.workingDataUrl || item.sourceDataUrl || item.dataUrl;
            if (!src) continue;
            try {
                const converted = await utils.compressImageDataUrl(src, {
                    ...preset,
                    forceWebp: true,
                    rejectOnError: true
                });
                if (myToken !== reencodeToken) return;
                if (!converted || !/^data:image\/webp;/i.test(converted)) continue;
                const dims = await measureDataUrlDims(converted);
                item.dataUrl = converted;
                item.width = dims.width || item.width;
                item.height = dims.height || item.height;
                item.bytes = dataUrlToBytes(converted).byteLength;
            } catch {
                // Keep existing item dataUrl on failure
            }
        }
        if (myToken !== reencodeToken) return;
        renderList();
        if (editingItemId) {
            const activeItem = items.find((it) => it.id === editingItemId);
            const dimsEl = document.getElementById('webp-stage-dims');
            const canvas = document.getElementById('webp-stage-canvas');
            if (activeItem && dimsEl && canvas) {
                dimsEl.textContent = formatStageDims(canvas.width, canvas.height, activeItem);
            }
        }
    };

    const renderList = () => {
        const listEl = document.getElementById('webp-items-list');
        if (!listEl) return;
        listEl.replaceChildren();

        if (items.length === 0) {
            const empty = document.createElement('div');
            empty.className = 'webp-empty-state text-xs text-gray-400 text-center py-8 px-3 leading-relaxed whitespace-pre-line';
            empty.textContent = t('webpEmptyState');
            listEl.appendChild(empty);
            updateSummary();
            return;
        }

        items.forEach((item) => {
            const card = document.createElement('div');
            card.className = `webp-item-card flex items-center gap-2.5 p-2 rounded-lg border border-theme-border bg-theme-dark/70${item.id === editingItemId ? ' is-editing' : ''}`;
            card.dataset.webpItemId = item.id;

            const thumb = document.createElement('img');
            thumb.src = item.dataUrl;
            thumb.alt = item.name;
            thumb.title = t('webpEditOneTitle');
            thumb.className = 'w-14 h-12 rounded object-contain bg-black/30 border border-theme-border shrink-0';
            thumb.addEventListener('click', () => openStage(item.id));

            const meta = document.createElement('div');
            meta.className = 'min-w-0 flex-1 flex flex-col gap-0.5';

            const nameEl = document.createElement('div');
            nameEl.className = 'text-xs font-semibold text-theme-text truncate';
            nameEl.textContent = item.name;
            nameEl.title = item.name;

            const detailParts = [];
            if (item.originalBytes > 0 && item.originalBytes > item.bytes) {
                const pct = Math.round((1 - item.bytes / item.originalBytes) * 100);
                detailParts.push(`${utils.formatBytes(item.originalBytes)} → ${utils.formatBytes(item.bytes)} (-${pct}%)`);
            } else {
                if (item.width > 0 && item.height > 0) detailParts.push(`${item.width}×${item.height}`);
                detailParts.push(utils.formatBytes(item.bytes));
            }
            const detailEl = document.createElement('div');
            detailEl.className = 'text-[10px] font-mono text-gray-400 truncate';
            detailEl.textContent = detailParts.join(' · ');
            if (item.width > 0 && item.height > 0) {
                detailEl.title = `${item.width}×${item.height} px`;
            }

            meta.append(nameEl, detailEl);

            const actions = document.createElement('div');
            actions.className = 'flex items-center gap-1 shrink-0';

            const btnEdit = document.createElement('button');
            btnEdit.type = 'button';
            btnEdit.className = 'prefix-btn p-1.5 rounded flex items-center justify-center';
            btnEdit.dataset.webpAction = 'edit';
            btnEdit.title = t('webpEditOneTitle');
            btnEdit.setAttribute('aria-label', t('webpEditOneTitle'));
            btnEdit.innerHTML = '<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M6 2v14a2 2 0 002 2h14"/><path stroke-linecap="round" stroke-linejoin="round" d="M18 22V8a2 2 0 00-2-2H2"/></svg>';
            btnEdit.addEventListener('click', () => openStage(item.id));

            const btnDl = document.createElement('button');
            btnDl.type = 'button';
            btnDl.className = 'prefix-btn p-1.5 rounded flex items-center justify-center';
            btnDl.dataset.webpAction = 'download';
            btnDl.title = t('webpDownloadOneTitle');
            btnDl.setAttribute('aria-label', t('webpDownloadOneTitle'));
            btnDl.innerHTML = '<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M12 3v12m0 0l-4-4m4 4l4-4M4 17v2a2 2 0 002 2h12a2 2 0 002-2v-2"/></svg>';
            btnDl.addEventListener('click', () => downloadSingle(item));

            const btnDel = document.createElement('button');
            btnDel.type = 'button';
            btnDel.className = 'prefix-btn p-1.5 rounded flex items-center justify-center text-red-400 hover:text-red-300';
            btnDel.dataset.webpAction = 'delete';
            btnDel.title = t('webpDeleteOneTitle');
            btnDel.setAttribute('aria-label', t('webpDeleteOneTitle'));
            btnDel.innerHTML = '<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>';
            btnDel.addEventListener('click', () => {
                const wasEditing = editingItemId === item.id;
                items = items.filter((it) => it.id !== item.id);
                if (wasEditing) closeStage();
                else renderList();
            });

            actions.append(btnEdit, btnDl, btnDel);
            card.append(thumb, meta, actions);
            listEl.appendChild(card);
        });

        updateSummary();
    };

    const addCapturedDataUrl = (dataUrl, meta = {}) => {
        if (typeof dataUrl !== 'string' || !/^data:image\/webp;/i.test(dataUrl)) {
            showFeedback(t('webpConvertErr'), true);
            return null;
        }
        const bytes = dataUrlToBytes(dataUrl).byteLength;
        const item = {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            name: nextCaptureName(meta.name || ''),
            dataUrl,
            sourceDataUrl: meta.sourceDataUrl || dataUrl,
            workingDataUrl: meta.workingDataUrl || meta.sourceDataUrl || dataUrl,
            width: Number(meta.width) > 0 ? Math.round(Number(meta.width)) : 0,
            height: Number(meta.height) > 0 ? Math.round(Number(meta.height)) : 0,
            bytes,
            originalBytes: Number(meta.originalBytes) > 0 ? Number(meta.originalBytes) : 0
        };
        items.push(item);
        renderList();
        const listEl = document.getElementById('webp-items-list');
        if (listEl) listEl.scrollTop = listEl.scrollHeight;

        const sizeText = utils.formatBytes(bytes);
        if (meta.source === 'pdf') {
            showFeedback(t('webpAddedFromPdf', { size: sizeText }));
            if (AnkiApp.mobile?.isMobileViewport?.() && state.mobilePane === 'pdf') {
                utils.showMessage(t('webpAddedFromPdf', { size: sizeText }));
            }
        }
        return item;
    };

    const readBlobAsDataUrl = (blob) => new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (ev) => resolve(ev.target.result);
        reader.onerror = () => reject(new Error('FileReader error'));
        reader.readAsDataURL(blob);
    });

    const addImageBlob = async (blob, sourceName = '') => {
        if (!blob || blob.size > MAX_IMAGE_BYTES) {
            showFeedback(t('pasteUnsupportedImgErr'), true);
            return false;
        }
        const mime = String(blob.type || '').toLowerCase();
        if (!ALLOWED_IMAGE_MIMES.has(mime)) {
            showFeedback(t('pasteUnsupportedImgErr'), true);
            return false;
        }
        try {
            const rawDataUrl = await readBlobAsDataUrl(blob);
            const preset = getQualityPreset();
            const converted = await utils.compressImageDataUrl(rawDataUrl, {
                ...preset,
                forceWebp: true,
                rejectOnError: true
            });
            if (!converted || !/^data:image\/webp;/i.test(converted)) {
                showFeedback(t('webpConvertErr'), true);
                return false;
            }
            let boundedWorkingUrl = rawDataUrl;
            try {
                const rawImg = await loadImage(rawDataUrl);
                const rw = rawImg.naturalWidth || rawImg.width || 1;
                const rh = rawImg.naturalHeight || rawImg.height || 1;
                const clamped = clampCanvasDims(rw, rh);
                if (clamped.w < rw || clamped.h < rh) {
                    const down = document.createElement('canvas');
                    down.width = clamped.w;
                    down.height = clamped.h;
                    try {
                        const dctx = down.getContext('2d', { alpha: false });
                        dctx.fillStyle = '#ffffff';
                        dctx.fillRect(0, 0, clamped.w, clamped.h);
                        dctx.drawImage(rawImg, 0, 0, rw, rh, 0, 0, clamped.w, clamped.h);
                        boundedWorkingUrl = down.toDataURL('image/png');
                    } finally {
                        down.width = 0;
                        down.height = 0;
                    }
                }
            } catch {}
            const dims = await measureDataUrlDims(converted);
            const rawName = blob.name || (sourceName && sourceName !== 'clipboard' ? sourceName : '');
            const added = addCapturedDataUrl(converted, {
                name: rawName,
                sourceDataUrl: boundedWorkingUrl,
                workingDataUrl: boundedWorkingUrl,
                width: dims.width,
                height: dims.height,
                originalBytes: blob.size,
                source: 'file'
            });
            if (added) {
                await openStage(added.id);
            }
            return Boolean(added);
        } catch {
            showFeedback(t('webpConvertErr'), true);
            return false;
        }
    };

    const handleFiles = async (fileList) => {
        const files = Array.from(fileList || []);
        if (!files.length) return;
        for (const file of files) {
            await addImageBlob(file, file.name);
        }
    };

    const downloadAllZip = async () => {
        if (items.length === 0) return;
        const btnZip = document.getElementById('btn-webp-download-zip');
        const origText = btnZip?.textContent || t('webpDownloadZipBtn');
        if (btnZip) {
            btnZip.disabled = true;
            btnZip.textContent = t('webpZipGenerating');
        }
        try {
            if (typeof window.JSZip !== 'function' && typeof window.__ANKI_ENSURE_APKG_LIBS__ === 'function') {
                await window.__ANKI_ENSURE_APKG_LIBS__();
            }
            if (typeof window.JSZip !== 'function') {
                throw new Error('JSZip unavailable');
            }
            const zip = new window.JSZip();
            const usedNames = new Set();
            items.forEach((item) => {
                let candidate = item.name || 'capture.webp';
                if (!/\.webp$/i.test(candidate)) candidate += '.webp';
                if (usedNames.has(candidate)) {
                    const stem = candidate.replace(/\.webp$/i, '');
                    let idx = 2;
                    while (usedNames.has(`${stem}-${idx}.webp`)) idx++;
                    candidate = `${stem}-${idx}.webp`;
                }
                usedNames.add(candidate);
                zip.file(candidate, dataUrlToBytes(item.dataUrl), { binary: true, compression: 'STORE' });
            });
            const blob = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
            const now = new Date();
            const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}-${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`;
            AnkiApp.exporter?.triggerBlobDownload?.(blob, `AnkiCreator-WebP-${stamp}.zip`);
        } catch (err) {
            console.error('WebP ZIP export error:', err);
            showFeedback(t('webpConvertErr'), true);
        } finally {
            if (btnZip) {
                btnZip.textContent = origText;
                btnZip.disabled = items.length === 0;
            }
        }
    };

    const bindStageEvents = () => {
        const canvas = document.getElementById('webp-stage-canvas');
        if (!canvas) return;

        const getClampedPoint = (e) => {
            const rect = canvas.getBoundingClientRect();
            const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
            const y = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
            return { x, y, rect };
        };

        const updateCropFromDrag = (e) => {
            if (!isDraggingCrop || !dragStartCss) return;
            const { x, y, rect } = getClampedPoint(e);
            if (rect.width <= 0 || rect.height <= 0 || canvas.width <= 0 || canvas.height <= 0) return;
            const leftCss = Math.min(dragStartCss.x, x);
            const topCss = Math.min(dragStartCss.y, y);
            const widthCss = Math.abs(x - dragStartCss.x);
            const heightCss = Math.abs(y - dragStartCss.y);
            const scaleX = canvas.width / rect.width;
            const scaleY = canvas.height / rect.height;
            cropRect = {
                x: leftCss * scaleX,
                y: topCss * scaleY,
                w: widthCss * scaleX,
                h: heightCss * scaleY
            };
            syncCropOverlayUI();
        };

        canvas.addEventListener('pointerdown', (e) => {
            if (e.button !== 0 && e.pointerType === 'mouse') return;
            if (!stageImg) return;
            e.preventDefault();
            activePointerId = e.pointerId;
            canvas.setPointerCapture?.(e.pointerId);
            isDraggingCrop = true;
            const pt = getClampedPoint(e);
            dragStartCss = { x: pt.x, y: pt.y };
            cropRect = { x: 0, y: 0, w: 0, h: 0 };
            syncCropOverlayUI();
        });

        canvas.addEventListener('pointermove', (e) => {
            if (!isDraggingCrop || e.pointerId !== activePointerId) return;
            e.preventDefault();
            updateCropFromDrag(e);
        });

        const endDrag = (e) => {
            if (!isDraggingCrop || e.pointerId !== activePointerId) return;
            updateCropFromDrag(e);
            isDraggingCrop = false;
            dragStartCss = null;
            activePointerId = null;
            if (cropRect && (cropRect.w < 8 || cropRect.h < 8)) {
                clearCrop();
            }
        };
        canvas.addEventListener('pointerup', endDrag);
        canvas.addEventListener('pointercancel', endDrag);

        window.addEventListener('resize', () => {
            if (editingItemId) syncCropOverlayUI();
        });

        document.getElementById('btn-webp-crop-replace')?.addEventListener('click', () => applyCrop('replace'));
        document.getElementById('btn-webp-crop-extract')?.addEventListener('click', () => applyCrop('extract'));
        document.getElementById('btn-webp-rotate-left')?.addEventListener('click', () => transformStage('rot-l'));
        document.getElementById('btn-webp-rotate-right')?.addEventListener('click', () => transformStage('rot-r'));
        document.getElementById('btn-webp-flip-h')?.addEventListener('click', () => transformStage('flip-h'));
        document.getElementById('btn-webp-reset')?.addEventListener('click', resetStage);
        document.getElementById('btn-webp-zoom-in')?.addEventListener('click', () => zoomBy(1.25));
        document.getElementById('btn-webp-zoom-out')?.addEventListener('click', () => zoomBy(1 / 1.25));
        document.getElementById('btn-webp-zoom-fit')?.addEventListener('click', zoomFit);
        document.getElementById('btn-webp-stage-close')?.addEventListener('click', closeStage);

        const viewport = document.getElementById('webp-stage-viewport');
        viewport?.addEventListener('wheel', (e) => {
            if (!editingItemId || !stageImg) return;
            if (!e.ctrlKey && !e.metaKey) return;
            e.preventDefault();
            const factor = Math.max(0.5, Math.min(2, Math.exp(-e.deltaY * 0.008)));
            applyStageZoom(stageZoom * factor, { clientX: e.clientX, clientY: e.clientY });
        }, { passive: false });
    };

    const open = () => {
        AnkiApp.apkgPaths?.closeModal?.();
        active = true;
        document.body.classList.add('webp-capture-mode');
        const scroll = document.getElementById('left-panel-scroll');
        const footer = document.getElementById('left-panel-footer');
        const panel = document.getElementById('webp-tool-panel');
        scroll?.classList.add('hidden');
        footer?.classList.add('hidden');
        if (panel) {
            panel.classList.remove('hidden');
            panel.classList.add('flex');
        }
        syncQualityButtons();
        renderList();
    };

    const close = () => {
        if (!active) return;
        closeStage();
        active = false;
        document.body.classList.remove('webp-capture-mode');
        const scroll = document.getElementById('left-panel-scroll');
        const footer = document.getElementById('left-panel-footer');
        const panel = document.getElementById('webp-tool-panel');
        if (panel) {
            panel.classList.add('hidden');
            panel.classList.remove('flex');
        }
        scroll?.classList.remove('hidden');
        footer?.classList.remove('hidden');
    };

    const init = () => {
        document.getElementById('btn-open-webp-mode')?.addEventListener('click', open);
        document.getElementById('btn-exit-webp-mode')?.addEventListener('click', close);
        document.getElementById('btn-webp-download-zip')?.addEventListener('click', downloadAllZip);
        document.getElementById('btn-webp-clear')?.addEventListener('click', () => {
            items = [];
            counter = 0;
            closeStage();
        });

        document.querySelectorAll('[data-webp-quality]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const next = btn.dataset.webpQuality;
                if (!ALLOWED_QUALITY.has(next) || next === quality) return;
                quality = next;
                syncQualityButtons();
                if (items.length > 0) {
                    reencodeAllItems();
                }
            });
        });

        const fileInput = document.getElementById('webp-file-input');
        fileInput?.addEventListener('change', async (e) => {
            await handleFiles(e.target.files);
            fileInput.value = '';
        });

        const dropzone = document.getElementById('webp-dropzone');
        const panel = document.getElementById('webp-tool-panel');
        [dropzone, panel].forEach((target) => {
            if (!target) return;
            target.addEventListener('dragover', (e) => {
                if (!active) return;
                e.preventDefault();
                dropzone?.classList.add('is-dragover');
            });
            target.addEventListener('dragleave', (e) => {
                if (e.currentTarget.contains(e.relatedTarget)) return;
                dropzone?.classList.remove('is-dragover');
            });
            target.addEventListener('drop', async (e) => {
                if (!active) return;
                e.preventDefault();
                e.stopPropagation();
                dropzone?.classList.remove('is-dragover');
                if (e.dataTransfer?.files?.length) {
                    await handleFiles(e.dataTransfer.files);
                }
            });
        });

        bindStageEvents();

        window.addEventListener('anki-lang-changed', () => {
            if (active) renderList();
        });

        syncQualityButtons();
    };

    AnkiApp.webpTool = {
        init,
        open,
        close,
        openStage,
        closeStage,
        zoomBy,
        zoomFit,
        isActive: () => active,
        getQualityPreset,
        addCapturedDataUrl,
        addImageBlob
    };
})();
