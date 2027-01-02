(() => {
    const { state, utils, i18n } = AnkiApp;
    const t = (k, v) => (i18n ? i18n.t(k, v) : k);
    const sideLabel = (side) => (i18n ? i18n.sideLabel(side) : (side === 'verso' ? 'Verso' : 'Recto'));

    const modal = document.getElementById('annotate-modal');
    if (!modal) return;

    const targetBadge = document.getElementById('ann-target-badge');
    const viewport = document.getElementById('ann-viewport');
    const zoomSizer = document.getElementById('ann-zoom-sizer');
    const canvas = document.getElementById('ann-canvas');
    const ctx = canvas.getContext('2d');

    const textPopover = document.getElementById('ann-text-popover');
    const textInput = document.getElementById('ann-text-input');
    const btnTextOk = document.getElementById('btn-ann-text-ok');

    const btnZoomOut = document.getElementById('btn-ann-zoom-out');
    const btnZoomReset = document.getElementById('btn-ann-zoom-reset');
    const btnZoomIn = document.getElementById('btn-ann-zoom-in');

    const btnUndo = document.getElementById('btn-ann-undo');
    const btnClear = document.getElementById('btn-ann-clear');
    const btnClose = document.getElementById('btn-ann-close');
    const btnCancel = document.getElementById('btn-ann-cancel');
    const btnSaveSplit = document.getElementById('btn-ann-save-split');
    const btnSave = document.getElementById('btn-ann-save');

    const toolButtons = Array.from(modal.querySelectorAll('[data-ann-tool]'));
    const colorButtons = Array.from(modal.querySelectorAll('[data-ann-color]'));
    const widthButtons = Array.from(modal.querySelectorAll('[data-ann-width]'));

    const MIN_ZOOM = 0.5;
    const MAX_ZOOM = 5.0;
    const MIN_MASK_PX = 10;

    let currentCapId = null;
    let currentSide = 'verso';
    let baseImg = null;
    let fitScale = 1;       // Échelle pour ajuster l'image entière dans la fenêtre
    let zoomFactor = 1;     // Multiplicateur utilisateur (1 = ajusté, >1 = zoomé)
    let ops = [];
    let modalUndoStack = [];

    let activeTool = 'pen'; // 'pen' | 'arrow' | 'rect' | 'mask' | 'text' | 'eraser' | 'pan'
    let activeColor = '#dc2626';
    let activeWidth = 3.5;

    let isDrawing = false;
    let activePointerId = null;
    let draftOp = null;
    let hoveredEraseIndex = -1;
    let pendingTextNorm = null;

    // État déplacement / redimensionnement d'un bloc occultant existant
    let selectedMaskIndex = -1;
    let draggingMaskIndex = -1;
    let maskDragMode = null; // null | 'move' | 'nw' | 'ne' | 'sw' | 'se'
    let dragMaskPointerId = null;
    let dragStartNorm = null;
    let dragOrigCoords = null;
    let dragMaskSnapshot = null;
    let dragHasMoved = false;
    let hoveredMaskIndex = -1;
    let hoveredMaskHandle = null; // null | 'move' | 'nw' | 'ne' | 'sw' | 'se'

    // État déplacement (pan) souris / Espace / outil Main
    let spacePressed = false;
    let isPanning = false;
    let panPointerId = null;
    let panStartClient = { x: 0, y: 0 };
    let panStartScroll = { left: 0, top: 0 };

    // État pincement tactile à 2 doigts (zoom + déplacement)
    let pinchStartDist = 0;
    let pinchStartZoom = 1;
    let lastPinchMid = null;

    const cloneOps = (list) => JSON.parse(JSON.stringify(list || []));
    const isOpen = () => !modal.classList.contains('hidden');

    const getEffectiveScale = () => fitScale * zoomFactor;

    const resetMaskDragState = (restoreCoords = false) => {
        if (restoreCoords && draggingMaskIndex !== -1 && dragOrigCoords && ops[draggingMaskIndex]) {
            ops[draggingMaskIndex].x1 = dragOrigCoords.x1;
            ops[draggingMaskIndex].y1 = dragOrigCoords.y1;
            ops[draggingMaskIndex].x2 = dragOrigCoords.x2;
            ops[draggingMaskIndex].y2 = dragOrigCoords.y2;
        }
        if (dragMaskPointerId !== null && canvas.hasPointerCapture?.(dragMaskPointerId)) {
            try { canvas.releasePointerCapture(dragMaskPointerId); } catch {}
        }
        draggingMaskIndex = -1;
        maskDragMode = null;
        dragMaskPointerId = null;
        dragStartNorm = null;
        dragOrigCoords = null;
        dragMaskSnapshot = null;
        dragHasMoved = false;
    };

    const getDisplaySize = () => {
        if (!baseImg) return { w: 400, h: 300 };
        const imgW = baseImg.naturalWidth || baseImg.width || 600;
        const imgH = baseImg.naturalHeight || baseImg.height || 400;
        const s = getEffectiveScale();
        return {
            w: Math.max(80, Math.round(imgW * s)),
            h: Math.max(60, Math.round(imgH * s))
        };
    };

    const updateZoomUI = () => {
        if (btnZoomReset) {
            btnZoomReset.textContent = `${Math.round(zoomFactor * 100)}%`;
        }
    };

    const updateToolbarUI = () => {
        toolButtons.forEach((btn) => {
            btn.classList.toggle('active', btn.dataset.annTool === activeTool);
        });
        colorButtons.forEach((btn) => {
            btn.classList.toggle('active', btn.dataset.annColor === activeColor);
        });
        widthButtons.forEach((btn) => {
            btn.classList.toggle('active', parseFloat(btn.dataset.annWidth) === activeWidth);
        });
        let needsRedraw = false;
        if (activeTool !== 'eraser' && hoveredEraseIndex !== -1) {
            hoveredEraseIndex = -1;
            needsRedraw = true;
        }
        if (activeTool !== 'mask' && (hoveredMaskIndex !== -1 || selectedMaskIndex !== -1)) {
            hoveredMaskIndex = -1;
            hoveredMaskHandle = null;
            selectedMaskIndex = -1;
            needsRedraw = true;
        }
        if (needsRedraw) redraw();
        updateCursor();
    };

    const getResizeCursor = (handle) => {
        if (handle === 'nw' || handle === 'se') return 'nwse-resize';
        if (handle === 'ne' || handle === 'sw') return 'nesw-resize';
        return null;
    };

    const updateCursor = () => {
        if (isPanning) {
            canvas.style.cursor = 'grabbing';
        } else if (draggingMaskIndex !== -1) {
            canvas.style.cursor = getResizeCursor(maskDragMode) || 'grabbing';
        } else if (spacePressed || activeTool === 'pan') {
            canvas.style.cursor = 'grab';
        } else if (activeTool === 'mask' && hoveredMaskIndex !== -1) {
            canvas.style.cursor = getResizeCursor(hoveredMaskHandle) || 'move';
        } else if (activeTool === 'text') {
            canvas.style.cursor = 'text';
        } else if (activeTool === 'eraser') {
            canvas.style.cursor = 'pointer';
        } else {
            canvas.style.cursor = 'crosshair';
        }
    };

    const updateHistoryButtons = () => {
        btnUndo.disabled = modalUndoStack.length === 0;
        btnClear.disabled = ops.length === 0;
        const hasMask = ops.some(op => op.type === 'mask');
        if (btnSaveSplit) {
            btnSaveSplit.classList.toggle('hidden', !hasMask);
        }
        if (btnSave) {
            btnSave.classList.toggle('bg-theme-accent', !hasMask);
            btnSave.classList.toggle('text-black', !hasMask);
            btnSave.classList.toggle('shadow', !hasMask);
            btnSave.classList.toggle('prefix-btn', hasMask);
        }
    };

    const pushModalUndo = () => {
        modalUndoStack.push(cloneOps(ops));
        if (modalUndoStack.length > 50) modalUndoStack.shift();
        updateHistoryButtons();
    };

    const performModalUndo = () => {
        if (modalUndoStack.length === 0) return;
        resetMaskDragState(false);
        ops = modalUndoStack.pop();
        hoveredEraseIndex = -1;
        hoveredMaskIndex = -1;
        hoveredMaskHandle = null;
        selectedMaskIndex = -1;
        updateHistoryButtons();
        updateCursor();
        redraw();
    };

    const hideTextPopover = () => {
        textPopover.classList.add('hidden');
        textPopover.classList.remove('flex');
        textInput.value = '';
        pendingTextNorm = null;
    };

    const commitPendingText = () => {
        if (!pendingTextNorm) return;
        const raw = textInput.value.trim();
        const pos = pendingTextNorm;
        hideTextPopover();
        if (!raw) return;

        const { w: dispW } = getDisplaySize();
        const sizeRatio = Math.max(0.02, (14 + activeWidth * 1.6) / (dispW || 500));

        pushModalUndo();
        ops.push({
            type: 'text',
            x: pos.x,
            y: pos.y,
            text: raw,
            color: activeColor,
            sizeRatio
        });
        updateHistoryButtons();
        redraw();
    };

    const openTextPopoverAt = (normX, normY, clientX, clientY) => {
        if (pendingTextNorm && textInput.value.trim()) {
            commitPendingText();
        }
        pendingTextNorm = { x: normX, y: normY };

        const modalCard = modal.firstElementChild;
        const cardRect = modalCard.getBoundingClientRect();
        const popW = Math.min(260, Math.max(185, cardRect.width - 24));
        const left = Math.max(12, Math.min(cardRect.width - popW - 12, clientX - cardRect.left - 16));
        const top = Math.max(56, Math.min(cardRect.height - 56, clientY - cardRect.top - 20));

        textPopover.style.width = `${popW}px`;
        textPopover.style.left = `${left}px`;
        textPopover.style.top = `${top}px`;
        textPopover.classList.remove('hidden');
        textPopover.classList.add('flex');
        textInput.value = '';
        requestAnimationFrame(() => textInput.focus());
    };

    // Distance point-segment pour la gomme intelligente
    const distToSegment = (px, py, x1, y1, x2, y2) => {
        const dx = x2 - x1;
        const dy = y2 - y1;
        const lenSq = dx * dx + dy * dy;
        if (lenSq === 0) return Math.hypot(px - x1, py - y1);
        const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
        return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
    };

    const getTextLayout = (targetCtx, op, w, h) => {
        const fontSize = Math.max(12, Math.round((op.sizeRatio || 0.036) * w));
        targetCtx.save();
        targetCtx.font = `700 ${fontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
        const textW = targetCtx.measureText(op.text).width;
        targetCtx.restore();

        const padX = Math.max(4, fontSize * 0.28);
        const padY = Math.max(2, fontSize * 0.16);
        const boxW = textW + padX * 2;
        const boxH = fontSize + padY * 2;

        const minTx = padX + 2;
        const maxTx = Math.max(minTx, w - textW - padX - 2);
        const tx = Math.max(minTx, Math.min(maxTx, op.x * w));

        const minTy = boxH / 2 + 2;
        const maxTy = Math.max(minTy, h - boxH / 2 - 2);
        const ty = Math.max(minTy, Math.min(maxTy, op.y * h));

        return { fontSize, padX, padY, boxW, boxH, tx, ty, left: tx - padX, top: ty - boxH / 2 };
    };

    const findOpAtNormalized = (nx, ny) => {
        const { w, h } = getDisplaySize();
        const px = nx * w;
        const py = ny * h;
        const hitRadius = 16;

        for (let i = ops.length - 1; i >= 0; i--) {
            const op = ops[i];
            if (op.type === 'pen') {
                const pts = op.points || [];
                if (pts.length === 1) {
                    if (Math.hypot(px - pts[0].x * w, py - pts[0].y * h) <= hitRadius) return i;
                }
                for (let j = 1; j < pts.length; j++) {
                    const d = distToSegment(px, py, pts[j - 1].x * w, pts[j - 1].y * h, pts[j].x * w, pts[j].y * h);
                    if (d <= hitRadius) return i;
                }
            } else if (op.type === 'arrow') {
                const d = distToSegment(px, py, op.x1 * w, op.y1 * h, op.x2 * w, op.y2 * h);
                if (d <= hitRadius) return i;
            } else if (op.type === 'rect' || op.type === 'mask') {
                const rx1 = Math.min(op.x1, op.x2) * w;
                const ry1 = Math.min(op.y1, op.y2) * h;
                const rx2 = Math.max(op.x1, op.x2) * w;
                const ry2 = Math.max(op.y1, op.y2) * h;
                const onEdge =
                    distToSegment(px, py, rx1, ry1, rx2, ry1) <= hitRadius ||
                    distToSegment(px, py, rx2, ry1, rx2, ry2) <= hitRadius ||
                    distToSegment(px, py, rx2, ry2, rx1, ry2) <= hitRadius ||
                    distToSegment(px, py, rx1, ry2, rx1, ry1) <= hitRadius;
                const inside = px >= rx1 && px <= rx2 && py >= ry1 && py <= ry2;
                if (onEdge || inside) return i;
            } else if (op.type === 'text' && op.text) {
                const box = getTextLayout(ctx, op, w, h);
                const padHit = 6;
                if (
                    px >= box.left - padHit &&
                    px <= box.left + box.boxW + padHit &&
                    py >= box.top - padHit &&
                    py <= box.top + box.boxH + padHit
                ) {
                    return i;
                }
            }
        }
        return -1;
    };

    // Détection d'un coin (poignée) sur un bloc occultant donné
    const getMaskCornerHit = (op, px, py, w, h, hitRadius) => {
        const rx1 = Math.min(op.x1, op.x2) * w;
        const ry1 = Math.min(op.y1, op.y2) * h;
        const rx2 = Math.max(op.x1, op.x2) * w;
        const ry2 = Math.max(op.y1, op.y2) * h;
        const rw = rx2 - rx1;
        const rh = ry2 - ry1;

        const inside = px >= rx1 && px <= rx2 && py >= ry1 && py <= ry2;
        // Sur les petits blocs, on garde le centre saisissable pour le déplacement
        const effectiveR = inside
            ? Math.min(hitRadius, Math.max(5, Math.min(rw, rh) * 0.34))
            : hitRadius;

        const corners = [
            { name: 'nw', x: rx1, y: ry1 },
            { name: 'ne', x: rx2, y: ry1 },
            { name: 'sw', x: rx1, y: ry2 },
            { name: 'se', x: rx2, y: ry2 }
        ];

        let bestHandle = null;
        let bestDist = Infinity;
        for (const c of corners) {
            const d = Math.hypot(px - c.x, py - c.y);
            if (d <= effectiveR && d < bestDist) {
                bestDist = d;
                bestHandle = c.name;
            }
        }
        return bestHandle;
    };

    // Détection dédiée d'un bloc occultant ou de ses poignées sous le pointeur
    const findMaskHitAtNormalized = (nx, ny, pointerType = 'mouse') => {
        const { w, h } = getDisplaySize();
        const px = nx * w;
        const py = ny * h;
        const hitRadius = pointerType === 'touch' ? 18 : 11;

        // Priorité aux poignées du bloc actuellement sélectionné
        if (selectedMaskIndex >= 0 && ops[selectedMaskIndex]?.type === 'mask') {
            const corner = getMaskCornerHit(ops[selectedMaskIndex], px, py, w, h, hitRadius);
            if (corner) return { index: selectedMaskIndex, handle: corner };
        }

        for (let i = ops.length - 1; i >= 0; i--) {
            const op = ops[i];
            if (op.type !== 'mask') continue;

            const corner = getMaskCornerHit(op, px, py, w, h, hitRadius);
            if (corner) return { index: i, handle: corner };

            const rx1 = Math.min(op.x1, op.x2) * w;
            const ry1 = Math.min(op.y1, op.y2) * h;
            const rx2 = Math.max(op.x1, op.x2) * w;
            const ry2 = Math.max(op.y1, op.y2) * h;
            if (px >= rx1 && px <= rx2 && py >= ry1 && py <= ry2) {
                return { index: i, handle: 'move' };
            }
        }
        return { index: -1, handle: null };
    };

    // Rendu d'une opération vectorielle sur un contexte quelconque (aperçu ou export haute def)
    const renderOp = (targetCtx, op, w, h, isEraseHighlight = false, isMaskActive = false, activeHandle = null) => {
        targetCtx.save();
        if (isEraseHighlight) {
            targetCtx.globalAlpha = 0.45;
            targetCtx.shadowColor = '#ef4444';
            targetCtx.shadowBlur = 10;
        }
        targetCtx.strokeStyle = isEraseHighlight ? '#ef4444' : op.color;
        targetCtx.fillStyle = isEraseHighlight ? '#ef4444' : op.color;
        targetCtx.lineCap = 'round';
        targetCtx.lineJoin = 'round';

        const baseStroke = Math.max(1.5, (op.widthRatio || 0.008) * w);

        if (op.type === 'pen') {
            const pts = op.points || [];
            if (pts.length === 0) {
                targetCtx.restore();
                return;
            }
            if (pts.length === 1) {
                const p0 = pts[0];
                const mult = p0.p ? (0.65 + p0.p * 0.8) : 1;
                targetCtx.beginPath();
                targetCtx.arc(p0.x * w, p0.y * h, (baseStroke * mult) / 2, 0, Math.PI * 2);
                targetCtx.fill();
            } else {
                for (let i = 1; i < pts.length; i++) {
                    const prev = pts[i - 1];
                    const curr = pts[i];
                    const prevX = prev.x * w;
                    const prevY = prev.y * h;
                    const currX = curr.x * w;
                    const currY = curr.y * h;
                    const midX = (prevX + currX) / 2;
                    const midY = (prevY + currY) / 2;
                    const mult = curr.p ? (0.65 + curr.p * 0.8) : 1;

                    targetCtx.lineWidth = Math.max(1.2, baseStroke * mult);
                    targetCtx.beginPath();
                    if (i === 1) {
                        targetCtx.moveTo(prevX, prevY);
                        targetCtx.lineTo(midX, midY);
                    } else {
                        const prev2 = pts[i - 2];
                        const startMidX = ((prev2.x * w) + prevX) / 2;
                        const startMidY = ((prev2.y * h) + prevY) / 2;
                        targetCtx.moveTo(startMidX, startMidY);
                        targetCtx.quadraticCurveTo(prevX, prevY, midX, midY);
                    }
                    targetCtx.stroke();
                }
                const last = pts[pts.length - 1];
                const beforeLast = pts[pts.length - 2];
                targetCtx.beginPath();
                targetCtx.moveTo(((beforeLast.x * w) + (last.x * w)) / 2, ((beforeLast.y * h) + (last.y * h)) / 2);
                targetCtx.lineTo(last.x * w, last.y * h);
                targetCtx.stroke();
            }
        } else if (op.type === 'arrow') {
            const x1 = op.x1 * w;
            const y1 = op.y1 * h;
            const x2 = op.x2 * w;
            const y2 = op.y2 * h;
            const dx = x2 - x1;
            const dy = y2 - y1;
            const len = Math.hypot(dx, dy);
            if (len >= 2) {
                const angle = Math.atan2(dy, dx);
                const headLen = Math.min(len * 0.45, Math.max(10, baseStroke * 3.8));
                const headAngle = Math.PI / 6.5;

                targetCtx.lineWidth = baseStroke;
                targetCtx.beginPath();
                targetCtx.moveTo(x1, y1);
                targetCtx.lineTo(
                    x2 - headLen * 0.72 * Math.cos(angle),
                    y2 - headLen * 0.72 * Math.sin(angle)
                );
                targetCtx.stroke();

                targetCtx.beginPath();
                targetCtx.moveTo(x2, y2);
                targetCtx.lineTo(
                    x2 - headLen * Math.cos(angle - headAngle),
                    y2 - headLen * Math.sin(angle - headAngle)
                );
                targetCtx.lineTo(
                    x2 - headLen * Math.cos(angle + headAngle),
                    y2 - headLen * Math.sin(angle + headAngle)
                );
                targetCtx.closePath();
                targetCtx.fill();
            }
        } else if (op.type === 'rect') {
            const rx = Math.min(op.x1, op.x2) * w;
            const ry = Math.min(op.y1, op.y2) * h;
            const rw = Math.abs(op.x2 - op.x1) * w;
            const rh = Math.abs(op.y2 - op.y1) * h;
            if (rw >= 2 && rh >= 2) {
                targetCtx.lineWidth = baseStroke;
                targetCtx.save();
                targetCtx.globalAlpha = 0.08;
                targetCtx.fillRect(rx, ry, rw, rh);
                targetCtx.restore();
                targetCtx.strokeRect(rx, ry, rw, rh);
            }
        } else if (op.type === 'mask') {
            const rx = Math.min(op.x1, op.x2) * w;
            const ry = Math.min(op.y1, op.y2) * h;
            const rw = Math.abs(op.x2 - op.x1) * w;
            const rh = Math.abs(op.y2 - op.y1) * h;
            if (rw >= 2 && rh >= 2) {
                targetCtx.fillStyle = isEraseHighlight ? '#ef4444' : op.color;
                targetCtx.fillRect(rx, ry, rw, rh);

                targetCtx.lineWidth = isMaskActive
                    ? Math.max(2, baseStroke * 0.75)
                    : Math.max(1.25, baseStroke * 0.5);
                targetCtx.strokeStyle = (isEraseHighlight || isMaskActive)
                    ? '#ffffff'
                    : 'rgba(255, 255, 255, 0.55)';
                if (isMaskActive && !isEraseHighlight) {
                    targetCtx.setLineDash([5, 3]);
                }
                targetCtx.strokeRect(rx + 0.5, ry + 0.5, Math.max(1, rw - 1), Math.max(1, rh - 1));
                targetCtx.setLineDash([]);

                if (rw >= 22 && rh >= 16) {
                    const qSize = Math.max(11, Math.min(26, Math.round(Math.min(rw, rh) * 0.52)));
                    targetCtx.font = `800 ${qSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
                    targetCtx.textAlign = 'center';
                    targetCtx.textBaseline = 'middle';
                    targetCtx.fillStyle = 'rgba(255, 255, 255, 0.88)';
                    targetCtx.fillText('?', rx + rw / 2, ry + rh / 2 + 0.5);
                }

                // Poignées d'édition aux 4 coins (uniquement en aperçu interactif)
                if (isMaskActive && !isEraseHighlight) {
                    const corners = [
                        { name: 'nw', x: rx, y: ry },
                        { name: 'ne', x: rx + rw, y: ry },
                        { name: 'sw', x: rx, y: ry + rh },
                        { name: 'se', x: rx + rw, y: ry + rh }
                    ];
                    for (const c of corners) {
                        const isHot = activeHandle === c.name;
                        const r = isHot ? 6 : 5;
                        const cx = Math.max(r + 1, Math.min(w - r - 1, c.x));
                        const cy = Math.max(r + 1, Math.min(h - r - 1, c.y));

                        targetCtx.beginPath();
                        targetCtx.arc(cx, cy, r, 0, Math.PI * 2);
                        targetCtx.fillStyle = isHot ? '#2563eb' : '#ffffff';
                        targetCtx.fill();
                        targetCtx.lineWidth = 1.75;
                        targetCtx.strokeStyle = isHot ? '#ffffff' : '#0f172a';
                        targetCtx.stroke();
                    }
                }
            }
        } else if (op.type === 'text' && op.text) {
            const box = getTextLayout(targetCtx, op, w, h);
            targetCtx.font = `700 ${box.fontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
            targetCtx.textBaseline = 'middle';

            targetCtx.fillStyle = 'rgba(255, 255, 255, 0.9)';
            targetCtx.beginPath();
            if (targetCtx.roundRect) {
                targetCtx.roundRect(box.left, box.top, box.boxW, box.boxH, Math.max(3, box.fontSize * 0.22));
            } else {
                targetCtx.rect(box.left, box.top, box.boxW, box.boxH);
            }
            targetCtx.fill();

            targetCtx.fillStyle = isEraseHighlight ? '#ef4444' : op.color;
            targetCtx.fillText(op.text, box.tx, box.ty);
        }

        targetCtx.restore();
    };

    const redraw = () => {
        if (!baseImg) return;
        const { w, h } = getDisplaySize();
        if (!w || !h) return;

        // Plafond dynamique du DPR pour garder une fluidité parfaite même à 500 % de zoom
        const rawDpr = window.devicePixelRatio || 1;
        const maxSidePx = 3200;
        const dprCap = Math.min(rawDpr, maxSidePx / Math.max(w, h));
        const dpr = Math.max(1, dprCap);

        const targetW = Math.round(w * dpr);
        const targetH = Math.round(h * dpr);
        if (canvas.width !== targetW || canvas.height !== targetH) {
            canvas.width = targetW;
            canvas.height = targetH;
        }

        ctx.save();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(baseImg, 0, 0, w, h);

        ops.forEach((op, idx) => {
            const isMaskTool = activeTool === 'mask';
            const isMaskActive = isMaskTool && (
                idx === draggingMaskIndex ||
                (draggingMaskIndex === -1 && (idx === hoveredMaskIndex || idx === selectedMaskIndex))
            );
            let activeHandle = null;
            if (idx === draggingMaskIndex) {
                activeHandle = maskDragMode;
            } else if (draggingMaskIndex === -1 && idx === hoveredMaskIndex) {
                activeHandle = hoveredMaskHandle;
            }
            renderOp(ctx, op, w, h, idx === hoveredEraseIndex, isMaskActive, activeHandle);
        });
        if (draftOp) {
            renderOp(ctx, draftOp, w, h, false, false, null);
        }
        ctx.restore();
    };

    const computeFitScale = () => {
        if (!baseImg) return 1;
        const availW = Math.max(240, viewport.clientWidth - 28);
        const availH = Math.max(200, viewport.clientHeight - 28);
        const imgW = baseImg.naturalWidth || baseImg.width || 600;
        const imgH = baseImg.naturalHeight || baseImg.height || 400;
        // Permet d'agrandir confortablement les petites captures jusqu'à 3.2x
        return Math.min(availW / imgW, availH / imgH, 3.2);
    };

    const syncCanvasLayout = () => {
        if (!baseImg || !isOpen()) return;
        const { w, h } = getDisplaySize();
        canvas.style.width = `${w}px`;
        canvas.style.height = `${h}px`;
        if (zoomSizer) {
            zoomSizer.style.width = `${w}px`;
            zoomSizer.style.height = `${h}px`;
        }
        updateZoomUI();
        redraw();
    };

    // Zoom centré sur un point écran (focalClientX, focalClientY)
    const applyZoom = (newZoomFactor, focalClientX = null, focalClientY = null) => {
        if (!baseImg || !isOpen()) return;
        const prevZoom = zoomFactor;
        const clamped = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, newZoomFactor));
        if (Math.abs(clamped - prevZoom) < 0.001) return;

        const vpRect = viewport.getBoundingClientRect();
        const canvasRect = canvas.getBoundingClientRect();
        const styles = getComputedStyle(viewport);
        const padLeft = parseFloat(styles.paddingLeft) || 0;
        const padRight = parseFloat(styles.paddingRight) || 0;
        const padTop = parseFloat(styles.paddingTop) || 0;
        const padBottom = parseFloat(styles.paddingBottom) || 0;

        const focalX = focalClientX !== null ? focalClientX : (vpRect.left + vpRect.width / 2);
        const focalY = focalClientY !== null ? focalClientY : (vpRect.top + vpRect.height / 2);

        const relX = focalX - canvasRect.left;
        const relY = focalY - canvasRect.top;
        const offsetX = focalX - vpRect.left;
        const offsetY = focalY - vpRect.top;

        zoomFactor = clamped;
        const { w: newW, h: newH } = getDisplaySize();
        const ratio = zoomFactor / prevZoom;

        syncCanvasLayout();

        const innerW = viewport.clientWidth - padLeft - padRight;
        const innerH = viewport.clientHeight - padTop - padBottom;
        const newContentLeft = padLeft + Math.max(0, (innerW - newW) / 2);
        const newContentTop = padTop + Math.max(0, (innerH - newH) / 2);

        viewport.scrollLeft = Math.max(0, newContentLeft + relX * ratio - offsetX);
        viewport.scrollTop = Math.max(0, newContentTop + relY * ratio - offsetY);
    };

    const resetZoomToFit = () => {
        if (!baseImg || !isOpen()) return;
        fitScale = computeFitScale();
        zoomFactor = 1;
        syncCanvasLayout();
        viewport.scrollLeft = 0;
        viewport.scrollTop = 0;
    };

    const getNormalizedPoint = (e) => {
        const rect = canvas.getBoundingClientRect();
        const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / (rect.width || 1)));
        const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / (rect.height || 1)));
        const p = e.pointerType === 'pen' && typeof e.pressure === 'number' && e.pressure > 0 ? e.pressure : 0;
        return { x, y, p };
    };

    // Événements de dessin / gomme / déplacement sur le canvas
    canvas.addEventListener('pointerdown', (e) => {
        if (!baseImg) return;
        if (!e.isPrimary) return;
        if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 1) return;

        // Mode déplacement (outil Main, barre Espace maintenue ou clic molette)
        if (spacePressed || activeTool === 'pan' || e.button === 1) {
            e.preventDefault();
            isPanning = true;
            panPointerId = e.pointerId;
            panStartClient = { x: e.clientX, y: e.clientY };
            panStartScroll = { left: viewport.scrollLeft, top: viewport.scrollTop };
            canvas.setPointerCapture(e.pointerId);
            updateCursor();
            return;
        }

        e.preventDefault();
        const pt = getNormalizedPoint(e);

        if (activeTool === 'text') {
            openTextPopoverAt(pt.x, pt.y, e.clientX, e.clientY);
            return;
        }

        if (pendingTextNorm) {
            commitPendingText();
        }

        if (activeTool === 'eraser') {
            const hitIdx = findOpAtNormalized(pt.x, pt.y);
            if (hitIdx !== -1) {
                pushModalUndo();
                ops.splice(hitIdx, 1);
                hoveredEraseIndex = -1;
                updateHistoryButtons();
                redraw();
            }
            isDrawing = true;
            activePointerId = e.pointerId;
            canvas.setPointerCapture(e.pointerId);
            return;
        }

        // Si l'outil Occulter est actif et qu'on clique sur un bloc ou une poignée, on le déplace / redimensionne
        if (activeTool === 'mask') {
            const hit = findMaskHitAtNormalized(pt.x, pt.y, e.pointerType);
            if (hit.index !== -1) {
                const targetOp = ops[hit.index];
                dragMaskSnapshot = cloneOps(ops);

                const minX = Math.min(targetOp.x1, targetOp.x2);
                const maxX = Math.max(targetOp.x1, targetOp.x2);
                const minY = Math.min(targetOp.y1, targetOp.y2);
                const maxY = Math.max(targetOp.y1, targetOp.y2);

                draggingMaskIndex = hit.index;
                selectedMaskIndex = hit.index;
                maskDragMode = hit.handle;
                dragMaskPointerId = e.pointerId;
                dragStartNorm = { x: pt.x, y: pt.y };
                dragOrigCoords = {
                    x1: targetOp.x1,
                    y1: targetOp.y1,
                    x2: targetOp.x2,
                    y2: targetOp.y2,
                    minX,
                    maxX,
                    minY,
                    maxY
                };
                dragHasMoved = false;
                hoveredMaskIndex = hit.index;
                hoveredMaskHandle = hit.handle;
                canvas.setPointerCapture(e.pointerId);
                updateCursor();
                redraw();
                return;
            }
            selectedMaskIndex = -1;
            hoveredMaskIndex = -1;
            hoveredMaskHandle = null;
        }

        isDrawing = true;
        activePointerId = e.pointerId;
        canvas.setPointerCapture(e.pointerId);

        const { w: dispW } = getDisplaySize();
        const widthRatio = activeWidth / (dispW || 500);

        if (activeTool === 'pen') {
            draftOp = {
                type: 'pen',
                color: activeColor,
                widthRatio,
                points: [pt]
            };
        } else if (activeTool === 'arrow' || activeTool === 'rect' || activeTool === 'mask') {
            draftOp = {
                type: activeTool,
                color: activeColor,
                widthRatio,
                x1: pt.x,
                y1: pt.y,
                x2: pt.x,
                y2: pt.y
            };
        }
        redraw();
    });

    canvas.addEventListener('pointermove', (e) => {
        if (isPanning && e.pointerId === panPointerId) {
            e.preventDefault();
            viewport.scrollLeft = panStartScroll.left - (e.clientX - panStartClient.x);
            viewport.scrollTop = panStartScroll.top - (e.clientY - panStartClient.y);
            return;
        }

        // Déplacement ou redimensionnement d'un bloc occultant saisi
        if (draggingMaskIndex !== -1 && e.pointerId === dragMaskPointerId) {
            e.preventDefault();
            const op = ops[draggingMaskIndex];
            if (!op || !dragOrigCoords || !dragStartNorm) return;

            const pt = getNormalizedPoint(e);

            if (maskDragMode === 'move') {
                const dx = Math.max(-dragOrigCoords.minX, Math.min(1 - dragOrigCoords.maxX, pt.x - dragStartNorm.x));
                const dy = Math.max(-dragOrigCoords.minY, Math.min(1 - dragOrigCoords.maxY, pt.y - dragStartNorm.y));

                if (Math.abs(dx) > 0.0005 || Math.abs(dy) > 0.0005) {
                    dragHasMoved = true;
                }

                op.x1 = dragOrigCoords.x1 + dx;
                op.x2 = dragOrigCoords.x2 + dx;
                op.y1 = dragOrigCoords.y1 + dy;
                op.y2 = dragOrigCoords.y2 + dy;
            } else {
                const { w, h } = getDisplaySize();
                const minNormW = Math.min(0.25, MIN_MASK_PX / (w || 1));
                const minNormH = Math.min(0.25, MIN_MASK_PX / (h || 1));

                let nextX1 = dragOrigCoords.minX;
                let nextX2 = dragOrigCoords.maxX;
                let nextY1 = dragOrigCoords.minY;
                let nextY2 = dragOrigCoords.maxY;

                if (maskDragMode === 'nw' || maskDragMode === 'sw') {
                    const maxAllowedX = Math.max(0, dragOrigCoords.maxX - minNormW);
                    nextX1 = Math.max(0, Math.min(maxAllowedX, pt.x));
                }
                if (maskDragMode === 'ne' || maskDragMode === 'se') {
                    const minAllowedX = Math.min(1, dragOrigCoords.minX + minNormW);
                    nextX2 = Math.min(1, Math.max(minAllowedX, pt.x));
                }
                if (maskDragMode === 'nw' || maskDragMode === 'ne') {
                    const maxAllowedY = Math.max(0, dragOrigCoords.maxY - minNormH);
                    nextY1 = Math.max(0, Math.min(maxAllowedY, pt.y));
                }
                if (maskDragMode === 'sw' || maskDragMode === 'se') {
                    const minAllowedY = Math.min(1, dragOrigCoords.minY + minNormH);
                    nextY2 = Math.min(1, Math.max(minAllowedY, pt.y));
                }

                if (
                    Math.abs(nextX1 - dragOrigCoords.minX) > 0.0005 ||
                    Math.abs(nextX2 - dragOrigCoords.maxX) > 0.0005 ||
                    Math.abs(nextY1 - dragOrigCoords.minY) > 0.0005 ||
                    Math.abs(nextY2 - dragOrigCoords.maxY) > 0.0005
                ) {
                    dragHasMoved = true;
                }

                op.x1 = nextX1;
                op.x2 = nextX2;
                op.y1 = nextY1;
                op.y2 = nextY2;
            }

            redraw();
            return;
        }

        // Prévisualisation au survol de la gomme
        if (!isDrawing && activeTool === 'eraser' && e.pointerType === 'mouse') {
            const pt = getNormalizedPoint(e);
            const hitIdx = findOpAtNormalized(pt.x, pt.y);
            if (hitIdx !== hoveredEraseIndex) {
                hoveredEraseIndex = hitIdx;
                redraw();
            }
            return;
        }

        // Prévisualisation au survol d'un bloc occultant ou de ses poignées
        if (!isDrawing && activeTool === 'mask' && e.pointerType === 'mouse') {
            const pt = getNormalizedPoint(e);
            const hit = findMaskHitAtNormalized(pt.x, pt.y, e.pointerType);
            if (hit.index !== hoveredMaskIndex || hit.handle !== hoveredMaskHandle) {
                hoveredMaskIndex = hit.index;
                hoveredMaskHandle = hit.handle;
                updateCursor();
                redraw();
            }
            return;
        }

        if (!isDrawing || e.pointerId !== activePointerId) return;
        e.preventDefault();
        const pt = getNormalizedPoint(e);

        if (activeTool === 'eraser') {
            const hitIdx = findOpAtNormalized(pt.x, pt.y);
            if (hitIdx !== -1) {
                pushModalUndo();
                ops.splice(hitIdx, 1);
                hoveredEraseIndex = -1;
                updateHistoryButtons();
                redraw();
            }
            return;
        }

        if (!draftOp) return;

        if (draftOp.type === 'pen') {
            const { w, h } = getDisplaySize();
            const last = draftOp.points[draftOp.points.length - 1];
            const dist = Math.hypot((pt.x - last.x) * w, (pt.y - last.y) * h);
            if (dist >= 1.2) {
                draftOp.points.push(pt);
                redraw();
            }
        } else if (draftOp.type === 'arrow' || draftOp.type === 'rect' || draftOp.type === 'mask') {
            draftOp.x2 = pt.x;
            draftOp.y2 = pt.y;
            redraw();
        }
    });

    const finishStroke = (e) => {
        if (isPanning && (!e?.pointerId || e.pointerId === panPointerId)) {
            if (panPointerId !== null && canvas.hasPointerCapture?.(panPointerId)) {
                try { canvas.releasePointerCapture(panPointerId); } catch {}
            }
            isPanning = false;
            panPointerId = null;
            updateCursor();
            return;
        }

        if (draggingMaskIndex !== -1 && (!e?.pointerId || e.pointerId === dragMaskPointerId)) {
            const wasCancelled = e?.type === 'pointercancel';
            const moved = dragHasMoved;
            const snapshot = dragMaskSnapshot;

            resetMaskDragState(wasCancelled);

            if (!wasCancelled && moved && snapshot) {
                modalUndoStack.push(snapshot);
                if (modalUndoStack.length > 50) modalUndoStack.shift();
                updateHistoryButtons();
            }

            if (!wasCancelled && e?.pointerType === 'mouse') {
                const pt = getNormalizedPoint(e);
                const hit = findMaskHitAtNormalized(pt.x, pt.y, e.pointerType);
                hoveredMaskIndex = hit.index;
                hoveredMaskHandle = hit.handle;
            } else {
                hoveredMaskIndex = -1;
                hoveredMaskHandle = null;
            }

            updateCursor();
            redraw();
            return;
        }

        if (!isDrawing) return;
        if (activePointerId !== null && e?.pointerId !== undefined && e.pointerId !== activePointerId) return;

        if (activePointerId !== null && canvas.hasPointerCapture?.(activePointerId)) {
            try { canvas.releasePointerCapture(activePointerId); } catch {}
        }

        isDrawing = false;
        activePointerId = null;

        if (!draftOp) return;
        const opToCommit = draftOp;
        draftOp = null;

        let valid = true;
        if (opToCommit.type === 'arrow') {
            const { w, h } = getDisplaySize();
            const pxDist = Math.hypot(
                (opToCommit.x2 - opToCommit.x1) * (w || 1),
                (opToCommit.y2 - opToCommit.y1) * (h || 1)
            );
            valid = pxDist >= 4;
        } else if (opToCommit.type === 'rect' || opToCommit.type === 'mask') {
            const { w, h } = getDisplaySize();
            const pxW = Math.abs(opToCommit.x2 - opToCommit.x1) * (w || 1);
            const pxH = Math.abs(opToCommit.y2 - opToCommit.y1) * (h || 1);
            valid = pxW >= 2 && pxH >= 2 && Math.hypot(pxW, pxH) >= 4;
        }

        if (valid) {
            pushModalUndo();
            ops.push(opToCommit);
            if (opToCommit.type === 'mask') {
                selectedMaskIndex = ops.length - 1;
            }
            updateHistoryButtons();
        }
        redraw();
    };

    canvas.addEventListener('pointerup', finishStroke);
    canvas.addEventListener('pointercancel', finishStroke);
    canvas.addEventListener('pointerleave', () => {
        let needsRedraw = false;
        if (hoveredEraseIndex !== -1) {
            hoveredEraseIndex = -1;
            needsRedraw = true;
        }
        if ((hoveredMaskIndex !== -1 || hoveredMaskHandle !== null) && draggingMaskIndex === -1) {
            hoveredMaskIndex = -1;
            hoveredMaskHandle = null;
            updateCursor();
            needsRedraw = true;
        }
        if (needsRedraw) redraw();
    });

    // Zoom molette / pincement trackpad dans l'éditeur d'annotation
    viewport.addEventListener('wheel', (e) => {
        if (!isOpen() || !baseImg) return;
        if (e.ctrlKey || e.metaKey) {
            e.preventDefault();
            e.stopPropagation();
            let delta = e.deltaY;
            if (e.deltaMode === 1) delta *= 16;
            else if (e.deltaMode === 2) delta *= 100;
            delta = Math.max(-55, Math.min(55, delta));
            applyZoom(zoomFactor * Math.exp(-delta * 0.0055), e.clientX, e.clientY);
        }
    }, { passive: false });

    // Pincement tactile à 2 doigts (zoom + déplacement simultané sur iPad)
    const getTouchMetrics = (t1, t2) => ({
        dist: Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY),
        midX: (t1.clientX + t2.clientX) / 2,
        midY: (t1.clientY + t2.clientY) / 2
    });

    viewport.addEventListener('touchstart', (e) => {
        if (!isOpen() || !baseImg) return;
        if (e.touches.length === 2) {
            e.preventDefault();
            // Annule tout trait ou manipulation accidentelle démarrée juste avant le second doigt
            if (isDrawing) {
                isDrawing = false;
                activePointerId = null;
                draftOp = null;
                redraw();
            }
            if (draggingMaskIndex !== -1) {
                resetMaskDragState(true);
                hoveredMaskIndex = -1;
                hoveredMaskHandle = null;
                updateCursor();
                redraw();
            }
            const m = getTouchMetrics(e.touches[0], e.touches[1]);
            pinchStartDist = m.dist || 1;
            pinchStartZoom = zoomFactor;
            lastPinchMid = { x: m.midX, y: m.midY };
        }
    }, { passive: false });

    viewport.addEventListener('touchmove', (e) => {
        if (!isOpen() || !baseImg) return;
        if (e.touches.length === 2 && pinchStartDist > 0) {
            e.preventDefault();
            const m = getTouchMetrics(e.touches[0], e.touches[1]);
            if (lastPinchMid) {
                viewport.scrollLeft -= (m.midX - lastPinchMid.x);
                viewport.scrollTop -= (m.midY - lastPinchMid.y);
            }
            lastPinchMid = { x: m.midX, y: m.midY };
            applyZoom(pinchStartZoom * (m.dist / pinchStartDist), m.midX, m.midY);
        }
    }, { passive: false });

    viewport.addEventListener('touchend', (e) => {
        if (e.touches.length < 2) {
            pinchStartDist = 0;
            lastPinchMid = null;
        }
    });

    // Boutons zoom
    btnZoomIn?.addEventListener('click', () => applyZoom(zoomFactor * 1.25));
    btnZoomOut?.addEventListener('click', () => applyZoom(zoomFactor / 1.25));
    btnZoomReset?.addEventListener('click', resetZoomToFit);

    // Contrôles de la barre d'outils
    toolButtons.forEach((btn) => {
        btn.addEventListener('click', () => {
            if (pendingTextNorm) commitPendingText();
            activeTool = btn.dataset.annTool;
            updateToolbarUI();
        });
    });

    colorButtons.forEach((btn) => {
        btn.addEventListener('click', () => {
            activeColor = btn.dataset.annColor;
            if (activeTool === 'eraser' || activeTool === 'pan') {
                activeTool = 'pen';
            }
            updateToolbarUI();
        });
    });

    widthButtons.forEach((btn) => {
        btn.addEventListener('click', () => {
            activeWidth = parseFloat(btn.dataset.annWidth) || 3.5;
            updateToolbarUI();
        });
    });

    btnUndo.addEventListener('click', () => {
        if (pendingTextNorm) {
            hideTextPopover();
            return;
        }
        performModalUndo();
    });

    btnClear.addEventListener('click', () => {
        if (pendingTextNorm) hideTextPopover();
        if (ops.length === 0) return;
        resetMaskDragState(false);
        pushModalUndo();
        ops = [];
        hoveredEraseIndex = -1;
        hoveredMaskIndex = -1;
        hoveredMaskHandle = null;
        selectedMaskIndex = -1;
        updateHistoryButtons();
        updateCursor();
        redraw();
    });

    btnTextOk.addEventListener('click', commitPendingText);
    textInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            e.stopPropagation();
            commitPendingText();
        } else if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            hideTextPopover();
        }
    });

    const closeModal = () => {
        isDrawing = false;
        isPanning = false;
        spacePressed = false;
        activePointerId = null;
        panPointerId = null;
        draftOp = null;
        hoveredEraseIndex = -1;
        hoveredMaskIndex = -1;
        hoveredMaskHandle = null;
        selectedMaskIndex = -1;
        resetMaskDragState(false);
        hideTextPopover();
        modal.classList.add('hidden');
        AnkiApp.modalFocus?.deactivate(modal);
        canvas.width = 0;
        canvas.height = 0;
        baseImg = null;
        currentCapId = null;
    };

    const renderFlattenedDataUrl = (opsSubset, fallbackOriginalUrl) => {
        if ((!opsSubset || opsSubset.length === 0) && fallbackOriginalUrl) {
            return fallbackOriginalUrl;
        }
        const naturalW = baseImg.naturalWidth || baseImg.width || 1;
        const naturalH = baseImg.naturalHeight || baseImg.height || 1;

        const outCanvas = document.createElement('canvas');
        outCanvas.width = naturalW;
        outCanvas.height = naturalH;
        try {
            const outCtx = outCanvas.getContext('2d', { alpha: false });
            outCtx.fillStyle = '#ffffff';
            outCtx.fillRect(0, 0, naturalW, naturalH);
            outCtx.drawImage(baseImg, 0, 0, naturalW, naturalH);

            for (const op of opsSubset) {
                renderOp(outCtx, op, naturalW, naturalH, false);
            }
            // Qualité légèrement supérieure (0.84) pour préserver la netteté des traits colorés fins
            return utils.compressCanvasToDataUrl(outCanvas, { webpQuality: 0.84, jpegQuality: 0.85 });
        } finally {
            outCanvas.width = 0;
            outCanvas.height = 0;
        }
    };

    const saveAndClose = () => {
        if (pendingTextNorm) commitPendingText();
        if (!baseImg || !currentCapId) {
            closeModal();
            return;
        }

        const list = state.captures[currentSide] || [];
        const cap = list.find(c => c.id === currentCapId);
        if (!cap) {
            closeModal();
            return;
        }

        if (JSON.stringify(ops) === JSON.stringify(cap.annotations || [])) {
            closeModal();
            return;
        }

        const origUrl = cap.originalDataUrl || cap.dataUrl;
        const natW = baseImg.naturalWidth || baseImg.width || cap.naturalWidth || 0;
        const natH = baseImg.naturalHeight || baseImg.height || cap.naturalHeight || 0;

        AnkiApp.undo.push(t('undoAnnotation', { side: sideLabel(currentSide) }));
        // Stockage non destructif : on conserve une seule image de base propre + calque vectoriel SVG
        cap.dataUrl = origUrl;
        cap.originalDataUrl = null;
        cap.annotations = cloneOps(ops);
        cap.naturalWidth = natW;
        cap.naturalHeight = natH;

        AnkiApp.editor.renderCaptures();
        closeModal();
        utils.showMessage(ops.length > 0 ? t('annSavedMsg') : t('annClearedMsg'));
    };

    // Place l'image avec cadres occultants au Recto et l'image révélée au Verso (1 seule image de base partagée)
    const saveSplitAndClose = () => {
        if (pendingTextNorm) commitPendingText();
        if (!baseImg || !currentCapId) {
            closeModal();
            return;
        }

        const list = state.captures[currentSide] || [];
        const cap = list.find(c => c.id === currentCapId);
        if (!cap) {
            closeModal();
            return;
        }

        const origUrl = cap.originalDataUrl || cap.dataUrl;
        const natW = baseImg.naturalWidth || baseImg.width || cap.naturalWidth || 0;
        const natH = baseImg.naturalHeight || baseImg.height || cap.naturalHeight || 0;
        const maskedOps = cloneOps(ops);
        const revealedOps = cloneOps(ops.filter(op => op.type !== 'mask'));

        AnkiApp.undo.push(t('undoOcclusion'));

        if (currentSide === 'recto') {
            cap.dataUrl = origUrl;
            cap.originalDataUrl = null;
            cap.annotations = maskedOps;
            cap.naturalWidth = natW;
            cap.naturalHeight = natH;

            state.captures.verso.push({
                id: Date.now().toString() + Math.random().toString(36).slice(2, 6),
                dataUrl: origUrl,
                originalDataUrl: null,
                annotations: revealedOps,
                naturalWidth: natW,
                naturalHeight: natH
            });
        } else {
            // Retire la capture non masquée du Verso pour la remplacer par le couple Recto masqué + Verso révélé
            state.captures.verso = state.captures.verso.filter(c => c.id !== currentCapId);

            state.captures.recto.push({
                id: currentCapId,
                dataUrl: origUrl,
                originalDataUrl: null,
                annotations: maskedOps,
                naturalWidth: natW,
                naturalHeight: natH
            });

            state.captures.verso.push({
                id: Date.now().toString() + Math.random().toString(36).slice(2, 6),
                dataUrl: origUrl,
                originalDataUrl: null,
                annotations: revealedOps,
                naturalWidth: natW,
                naturalHeight: natH
            });
        }

        AnkiApp.editor.renderCaptures();
        closeModal();
        utils.showMessage(t('annSplitSavedMsg'));
    };

    btnClose.addEventListener('click', closeModal);
    btnCancel.addEventListener('click', closeModal);
    btnSaveSplit?.addEventListener('click', saveSplitAndClose);
    btnSave.addEventListener('click', saveAndClose);
    modal.addEventListener('click', (e) => {
        if (e.target === modal) closeModal();
    });

    // Raccourcis clavier isolés pendant l'ouverture de la modale
    document.addEventListener('keydown', (e) => {
        if (!isOpen()) return;
        if (e.target === textInput) return;

        if (e.code === 'Space') {
            if (!spacePressed && !isDrawing && !isPanning && e.target?.closest?.('button, a, input, textarea, select, [role="button"]')) {
                return;
            }
            e.preventDefault();
            e.stopPropagation();
            if (!e.repeat) {
                spacePressed = true;
                updateCursor();
            }
            return;
        }

        const isCmdZ = (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'z';

        if (isCmdZ) {
            e.preventDefault();
            e.stopPropagation();
            performModalUndo();
        } else if ((e.metaKey || e.ctrlKey) && ['+', '=', '-'].includes(e.key)) {
            e.preventDefault();
            e.stopPropagation();
            applyZoom(e.key === '-' ? zoomFactor / 1.25 : zoomFactor * 1.25);
        } else if ((e.metaKey || e.ctrlKey) && e.key === '0') {
            e.preventDefault();
            e.stopPropagation();
            resetZoomToFit();
        } else if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            if (pendingTextNorm) hideTextPopover();
            else closeModal();
        } else if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
            e.preventDefault();
            e.stopPropagation();
            if (ops.some(op => op.type === 'mask')) {
                saveSplitAndClose();
            } else {
                saveAndClose();
            }
        }
    }, true);

    document.addEventListener('keyup', (e) => {
        if (e.code === 'Space' && spacePressed) {
            spacePressed = false;
            updateCursor();
        }
    }, true);

    if ('ResizeObserver' in window) {
        const ro = new ResizeObserver(() => {
            if (!isOpen() || !baseImg) return;
            fitScale = computeFitScale();
            syncCanvasLayout();
        });
        ro.observe(viewport);
    }

    const open = (capId, side = 'verso') => {
        const list = state.captures[side] || [];
        const cap = list.find(c => c.id === capId);
        if (!cap) return;

        currentCapId = capId;
        currentSide = side;

        ops = cloneOps(cap.annotations || []);
        modalUndoStack = [];
        draftOp = null;
        isDrawing = false;
        isPanning = false;
        spacePressed = false;
        activePointerId = null;
        panPointerId = null;
        hoveredEraseIndex = -1;
        hoveredMaskIndex = -1;
        hoveredMaskHandle = null;
        selectedMaskIndex = -1;
        resetMaskDragState(false);
        hideTextPopover();

        if (activeTool === 'pan') activeTool = 'pen';

        if (targetBadge) {
            targetBadge.textContent = sideLabel(side);
        }

        updateToolbarUI();
        updateHistoryButtons();

        const img = new Image();
        img.onload = () => {
            baseImg = img;
            modal.classList.remove('hidden');
            AnkiApp.modalFocus?.activate(modal);
            requestAnimationFrame(() => {
                resetZoomToFit();
            });
        };
        img.onerror = () => {
            utils.showMessage(t('annLoadErr'), true);
        };
        img.src = cap.originalDataUrl || cap.dataUrl;
    };

    AnkiApp.annotator = { open };
})();