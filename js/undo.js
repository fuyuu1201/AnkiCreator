(() => {
    const { state, dom, utils, i18n } = AnkiApp;
    const t = (k, v) => (i18n ? i18n.t(k, v) : k);
    const IS_IPAD_OR_TOUCH = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const MAX_UNDO_STEPS = IS_IPAD_OR_TOUCH ? 16 : 32;

    const updateButton = () => {
        if (!dom.btnUndo) return;
        if (state.undoStack.length === 0) {
            dom.btnUndo.disabled = true;
            dom.btnUndo.title = t('undoNothingTitle');
        } else {
            dom.btnUndo.disabled = false;
            const last = state.undoStack[state.undoStack.length - 1];
            dom.btnUndo.title = t('undoActionTitle', { label: last.label });
        }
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
        const top = state.undoStack[state.undoStack.length - 1];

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

    const perform = async () => {
        if (state.undoStack.length === 0) return;
        const snap = state.undoStack.pop();
        updateButton();

        state.isRestoringUndo = true;
        try {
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

            if (snap.type === 'submit' && snap.createdNoteId) {
                try {
                    await AnkiApp.anki.apiCall('deleteNotes', { notes: [snap.createdNoteId] });
                    AnkiApp.stats?.decrement(1);
                    utils.showMessage(t('undoCardRemovedAnki'));
                } catch {
                    utils.showMessage(t('undoDraftRestored'));
                }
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
        }
    };

    dom.btnUndo.addEventListener('click', perform);
    window.addEventListener('anki-lang-changed', updateButton);
    AnkiApp.undo = { push, pushSnapshot, createSnapshot, perform, updateButton };
})();
