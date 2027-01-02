(() => {
    const { state, dom, utils, i18n } = AnkiApp;
    const t = (k, v) => (i18n ? i18n.t(k, v) : k);
    const IS_IPAD_OR_TOUCH = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const MAX_UNDO_STEPS = IS_IPAD_OR_TOUCH ? 16 : 32;

    const getActiveScope = () => state.editingCardId || null;

    const findLastScopedIndex = (scope = getActiveScope()) => {
        for (let i = state.undoStack.length - 1; i >= 0; i--) {
            if ((state.undoStack[i].editingCardId || null) === scope) return i;
        }
        return -1;
    };

    const updateButton = () => {
        if (!dom.btnUndo) return;
        const idx = findLastScopedIndex();
        if (idx === -1) {
            dom.btnUndo.disabled = true;
            dom.btnUndo.title = t('undoNothingTitle');
        } else {
            dom.btnUndo.disabled = false;
            const last = state.undoStack[idx];
            dom.btnUndo.title = t('undoActionTitle', { label: last.label });
        }
    };

    const purgeEditingScope = (cardId) => {
        if (!cardId) return;
        state.undoStack = state.undoStack.filter((s) => (s.editingCardId || null) !== cardId);
        updateButton();
    };

    const isSameCaptureList = (a, b) =>
        a.length === b.length &&
        a.every((c, i) =>
            c.id === b[i].id &&
            c.dataUrl === b[i].dataUrl &&
            JSON.stringify(c.annotations || []) === JSON.stringify(b[i].annotations || [])
        );

    const isSameTags = (a = [], b = []) =>
        a.length === b.length && a.every((t, i) => t === b[i]);

    const createSnapshot = (label, type = 'action', extra = {}) => ({
        label,
        type,
        editingCardId: state.editingCardId || null,
        front: dom.frontInput.value,
        back: dom.backInput.value,
        captures: {
            recto: state.captures.recto.map(utils.cloneCapture),
            verso: state.captures.verso.map(utils.cloneCapture)
        },
        tags: [...(state.activeTags || [])],
        targetCapture: state.targetCapture,
        ...extra
    });

    const pushSnapshot = (snap) => {
        if (state.isRestoringUndo || !snap) return;
        const snapScope = snap.editingCardId || null;
        const topIdx = findLastScopedIndex(snapScope);
        const top = topIdx !== -1 ? state.undoStack[topIdx] : null;

        if (
            top &&
            !['submit', 'export_add', 'export_clear'].includes(snap.type) &&
            top.front === snap.front &&
            top.back === snap.back &&
            isSameCaptureList(top.captures.recto, snap.captures.recto) &&
            isSameCaptureList(top.captures.verso, snap.captures.verso) &&
            isSameTags(top.tags, snap.tags)
        ) {
            return;
        }

        if (snap.type !== 'typing') {
            state.lastTypingPushTime = 0;
            state.lastTypingField = null;
        }

        state.undoStack.push(snap);
        if (state.undoStack.length > MAX_UNDO_STEPS) state.undoStack.shift();
        updateButton();
    };

    const push = (label, type = 'action', extra = {}) => {
        if (state.isRestoringUndo) return;
        pushSnapshot(createSnapshot(label, type, extra));
    };

    let isPerformingUndo = false;

    const perform = async () => {
        if (isPerformingUndo) return;
        const idx = findLastScopedIndex();
        if (idx === -1) return;
        isPerformingUndo = true;
        const [snap] = state.undoStack.splice(idx, 1);
        updateButton();

        try {
            const frontBefore = dom.frontInput.value;
            const backBefore = dom.backInput.value;
            const draftGenBefore = state.draftGeneration;

            if (snap.type === 'submit' && snap.createdNoteId) {
                try {
                    await AnkiApp.anki.apiCall('deleteNotes', { notes: [snap.createdNoteId] });
                } catch (err) {
                    state.undoStack.splice(Math.min(idx, state.undoStack.length), 0, snap);
                    if (state.undoStack.length > MAX_UNDO_STEPS) state.undoStack.shift();
                    updateButton();
                    if (err?.isAnkiConnectTimeout) {
                        utils.showMessage(t('undoAnkiTimeoutErr'), true);
                    } else {
                        utils.showMessage(t('undoAnkiDeleteFailedErr'), true);
                    }
                    return;
                }
            }

            const userEditedDuringAwait = Boolean(
                snap.type === 'submit' &&
                snap.createdNoteId &&
                (
                    dom.frontInput.value !== frontBefore ||
                    dom.backInput.value !== backBefore ||
                    state.draftGeneration !== draftGenBefore
                )
            );

            if (!userEditedDuringAwait) {
                state.isRestoringUndo = true;
                try {
                    utils.bumpDraftGeneration?.();
                    dom.frontInput.value = snap.front;
                    dom.backInput.value = snap.back;
                    state.captures = {
                        recto: snap.captures.recto.map(utils.cloneCapture),
                        verso: snap.captures.verso.map(utils.cloneCapture)
                    };
                    if (Array.isArray(snap.tags)) {
                        AnkiApp.editor?.setActiveTags?.(snap.tags, { pushUndo: false });
                    }

                    state.targetCapture = snap.targetCapture || 'verso';
                    dom.btnTargetRecto.classList.toggle('active', state.targetCapture === 'recto');
                    dom.btnTargetVerso.classList.toggle('active', state.targetCapture === 'verso');

                    AnkiApp.editor.renderCaptures();
                    AnkiApp.editor.saveDraft?.();
                    utils.updateMathPreview('recto');
                    utils.updateMathPreview('verso');
                    state.lastTypingPushTime = 0;
                    state.lastTypingField = null;
                } finally {
                    state.isRestoringUndo = false;
                }
            }

            if (snap.type === 'submit' && snap.createdNoteId) {
                AnkiApp.stats?.decrement(1);
                utils.showMessage(t('undoCardRemovedAnki'));
            } else if (snap.type === 'export_add' && snap.exportedCardId) {
                if (AnkiApp.exporter) {
                    await AnkiApp.exporter.removeCardById(snap.exportedCardId);
                }
                AnkiApp.stats?.decrement(1);
                utils.showMessage(t('undoCardRemovedApkg'));
            } else {
                utils.showMessage(t('undoPerformed', { label: snap.label }));
            }
        } finally {
            state.isRestoringUndo = false;
            isPerformingUndo = false;
        }
    };

    dom.btnUndo.addEventListener('click', perform);
    window.addEventListener('anki-lang-changed', updateButton);
    AnkiApp.undo = { push, pushSnapshot, createSnapshot, perform, updateButton, purgeEditingScope };
})();
