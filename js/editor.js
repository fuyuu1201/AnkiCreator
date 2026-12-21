(() => {
    const { state, dom, utils, i18n } = AnkiApp;
    const t = (k, v) => (i18n ? i18n.t(k, v) : k);
    const sideLabel = (side) => (i18n ? i18n.sideLabel(side) : (side === 'verso' ? 'Verso' : 'Recto'));

    const RECTO_SHORTCUTS_STORAGE_KEY = 'anki_recto_shortcuts_v1';
    const DEFAULT_RECTO_SHORTCUTS_BY_LANG = {
        fr: [
            { label: 'Démo', text: 'Démonstration de ' },
            { label: 'Déf', text: 'Définition de ' },
            { label: 'Thm', text: 'Théorème de ' },
            { label: 'Prop', text: 'Proposition : ' },
            { label: 'Rel', text: 'Relation de ' },
            { label: 'Princ', text: 'Principe de ' },
            { label: 'Loi', text: 'Loi de ' },
            { label: 'Form', text: 'Formule de ' },
            { label: 'Éq', text: 'Équation de ' }
        ],
        en: [
            { label: 'Proof', text: 'Proof of ' },
            { label: 'Def', text: 'Definition of ' },
            { label: 'Thm', text: 'Theorem of ' },
            { label: 'Prop', text: 'Proposition: ' },
            { label: 'Rel', text: 'Relation: ' },
            { label: 'Princ', text: 'Principle of ' },
            { label: 'Law', text: 'Law of ' },
            { label: 'Form', text: 'Formula for ' },
            { label: 'Eq', text: 'Equation of ' }
        ]
    };

    const getDefaultRectoShortcuts = () => {
        const lang = i18n?.getLang?.() === 'en' ? 'en' : 'fr';
        return DEFAULT_RECTO_SHORTCUTS_BY_LANG[lang];
    };

    const cloneShortcuts = (list) => list.map((item) => ({
        label: String(item.label ?? ''),
        text: String(item.text ?? '')
    }));

    const hasCustomShortcutsSaved = () => {
        try {
            return localStorage.getItem(RECTO_SHORTCUTS_STORAGE_KEY) !== null;
        } catch {
            return false;
        }
    };

    const loadRectoShortcuts = () => {
        try {
            const raw = localStorage.getItem(RECTO_SHORTCUTS_STORAGE_KEY);
            if (raw === null) return cloneShortcuts(getDefaultRectoShortcuts());
            const parsed = JSON.parse(raw);
            if (!Array.isArray(parsed)) return cloneShortcuts(getDefaultRectoShortcuts());
            return parsed
                .filter((item) => item && typeof item.label === 'string' && typeof item.text === 'string' && item.label.trim() && item.text.trim())
                .map((item) => ({ label: item.label.trim(), text: item.text }));
        } catch {
            return cloneShortcuts(getDefaultRectoShortcuts());
        }
    };

    const saveRectoShortcuts = (list) => {
        try {
            localStorage.setItem(RECTO_SHORTCUTS_STORAGE_KEY, JSON.stringify(list));
        } catch {}
    };

    let rectoShortcuts = loadRectoShortcuts();

    // Ciblage des captures (Recto vs Verso)
    dom.btnTargetRecto.addEventListener('click', () => {
        state.targetCapture = 'recto';
        dom.btnTargetRecto.classList.add('active');
        dom.btnTargetVerso.classList.remove('active');
        dom.rectoContainer.classList.remove('hidden');
        if (state.captures.recto.length === 0) {
            dom.rectoContainer.innerHTML = `<div class="text-xs text-gray-500 text-center m-auto">${utils.escapeHtml(t('readyForCapture'))}</div>`;
        }
        if (state.captures.verso.length === 0) {
            dom.versoContainer.classList.add('hidden');
        }
    });

    dom.btnTargetVerso.addEventListener('click', () => {
        state.targetCapture = 'verso';
        dom.btnTargetVerso.classList.add('active');
        dom.btnTargetRecto.classList.remove('active');
        dom.versoContainer.classList.remove('hidden');
        if (state.captures.recto.length === 0) {
            dom.rectoContainer.classList.add('hidden');
        }
    });

    // Mode Édition auto : ouvre immédiatement l'éditeur d'annotation après chaque capture
    const QUICK_EDIT_STORAGE_KEY = 'anki_creator_quick_edit';
    const syncQuickEditBtn = () => {
        if (!dom.btnQuickEdit) return;
        const on = Boolean(state.quickEditMode);
        dom.btnQuickEdit.classList.toggle('active', on);
        dom.btnQuickEdit.setAttribute('aria-pressed', on ? 'true' : 'false');
    };
    dom.btnQuickEdit?.addEventListener('click', () => {
        state.quickEditMode = !state.quickEditMode;
        try { localStorage.setItem(QUICK_EDIT_STORAGE_KEY, state.quickEditMode ? '1' : '0'); } catch {}
        syncQuickEditBtn();
    });
    syncQuickEditBtn();

    // Détection de la position du curseur dans un bloc LaTeX (\( … \), \[ … \], $$ … $$)
    const mathEnvStatusEl = document.getElementById('math-env-status');
    const mathEnvStatusLabelEl = document.getElementById('math-env-status-label');
    const mathEnvTipEl = document.getElementById('math-env-tip');
    const mathSymbolsSectionEl = document.getElementById('math-symbols-section');
    const mathDelimButtons = Array.from(document.querySelectorAll('#math-env-bar [data-math-delim]'));

    const closeMathEnvTip = () => {
        if (!mathEnvTipEl || mathEnvTipEl.classList.contains('hidden')) return;
        mathEnvTipEl.classList.add('hidden');
        mathEnvStatusEl?.setAttribute('aria-expanded', 'false');
    };

    mathEnvStatusEl?.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!mathEnvTipEl) return;
        const willOpen = mathEnvTipEl.classList.contains('hidden');
        mathEnvTipEl.classList.toggle('hidden', !willOpen);
        mathEnvStatusEl.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    });

    document.addEventListener('click', (e) => {
        if (!mathEnvTipEl || mathEnvTipEl.classList.contains('hidden')) return;
        if (!mathEnvTipEl.contains(e.target) && !mathEnvStatusEl?.contains(e.target)) {
            closeMathEnvTip();
        }
    });

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') closeMathEnvTip();
    });

    const isCursorInsideLatex = (text = '', cursorPos = 0) => {
        const limit = Math.max(0, Math.min(cursorPos, text.length));
        let inInline = false;
        let inBlock = false;
        let inDollarBlock = false;
        let i = 0;

        while (i < limit) {
            const ch = text[i];
            if (ch === '\\' && i + 1 < limit) {
                const next = text[i + 1];
                if (next === '\\') {
                    i += 2;
                    continue;
                }
                if (next === '(' && !inBlock && !inDollarBlock) {
                    inInline = true;
                    i += 2;
                    continue;
                }
                if (next === ')' && inInline) {
                    inInline = false;
                    i += 2;
                    continue;
                }
                if (next === '[' && !inInline && !inDollarBlock) {
                    inBlock = true;
                    i += 2;
                    continue;
                }
                if (next === ']' && inBlock) {
                    inBlock = false;
                    i += 2;
                    continue;
                }
            }
            if (ch === '$' && text[i + 1] === '$' && !inInline && !inBlock) {
                inDollarBlock = !inDollarBlock;
                i += 2;
                continue;
            }
            i += 1;
        }
        return inInline || inBlock || inDollarBlock;
    };

    const updateMathEnvState = () => {
        if (!mathEnvStatusEl) return;
        const target = state.activeMathTarget || dom.frontInput;
        const text = target?.value || '';
        const pos = typeof target?.selectionStart === 'number' ? target.selectionStart : text.length;
        const inside = isCursorInsideLatex(text, pos);

        if (mathEnvStatusLabelEl) {
            mathEnvStatusLabelEl.textContent = inside ? t('mathEnvActive') : t('mathEnvStepHint');
        } else {
            mathEnvStatusEl.textContent = inside ? t('mathEnvActive') : t('mathEnvStepHint');
        }
        mathEnvStatusEl.title = inside ? t('mathEnvActiveTitle') : t('mathEnvStepHintTitle');
        mathEnvStatusEl.classList.toggle('is-inside', inside);
        mathEnvStatusEl.classList.toggle('is-outside', !inside);

        mathDelimButtons.forEach((btn) => btn.classList.toggle('is-needed', !inside));
        mathSymbolsSectionEl?.classList.toggle('is-outside-math', !inside);
        if (inside) closeMathEnvTip();
    };

    // Focus et suivi de frappe
    const focusCardField = (side) => {
        if (!dom.deckDropdown.classList.contains('hidden')) {
            AnkiApp.anki.closeDeckDropdown();
        }
        const targetEl = side === 'verso' ? dom.backInput : dom.frontInput;
        utils.setMathTarget(targetEl, side === 'verso' ? 'Verso' : 'Recto');
        targetEl.focus();
        const len = targetEl.value.length;
        targetEl.setSelectionRange(len, len);
        updateMathEnvState();
    };

    dom.frontInput.addEventListener('focus', () => utils.setMathTarget(dom.frontInput, 'Recto'));
    dom.backInput.addEventListener('focus', () => utils.setMathTarget(dom.backInput, 'Verso'));
    dom.frontInput.addEventListener('input', () => {
        utils.updateMathPreview('recto');
        updateMathEnvState();
    });
    dom.backInput.addEventListener('input', () => {
        utils.updateMathPreview('verso');
        updateMathEnvState();
    });

    ['keyup', 'click', 'select'].forEach((evt) => {
        dom.frontInput.addEventListener(evt, updateMathEnvState);
        dom.backInput.addEventListener(evt, updateMathEnvState);
    });
    document.addEventListener('selectionchange', () => {
        if (document.activeElement === dom.frontInput || document.activeElement === dom.backInput) {
            updateMathEnvState();
        }
    });

    const attachTypingUndo = (textareaEl, side) => {
        textareaEl.addEventListener('keydown', (e) => {
            if (e.metaKey || e.ctrlKey || e.altKey) return;
            const isEditKey = e.key.length === 1 || ['Backspace', 'Delete', 'Enter'].includes(e.key);
            if (!isEditKey) return;

            const now = Date.now();
            if (now - state.lastTypingPushTime > 1200 || state.lastTypingField !== side) {
                AnkiApp.undo.push(side === 'recto' ? t('undoTypingFront') : t('undoTypingBack'), 'typing');
            }
            state.lastTypingPushTime = now;
            state.lastTypingField = side;
        });
    };
    attachTypingUndo(dom.frontInput, 'recto');
    attachTypingUndo(dom.backInput, 'verso');

    // Insertion Math & Préfixes
    const insertMath = (startStr, endStr) => {
        const target = state.activeMathTarget || dom.frontInput;
        const side = target === dom.backInput ? 'verso' : 'recto';
        AnkiApp.undo.push(t('undoFormula', { side: sideLabel(side) }));

        const startPos = target.selectionStart;
        const endPos = target.selectionEnd;
        const text = target.value;
        const selected = text.substring(startPos, endPos);

        target.value = text.substring(0, startPos) + startStr + selected + endStr + text.substring(endPos);
        const newPos = startPos + startStr.length + selected.length;
        target.setSelectionRange(newPos, newPos);
        target.focus();
        utils.updateMathPreview(side);
        updateMathEnvState();
        saveDraft();
    };

    const insertPrefix = (prefix) => {
        AnkiApp.undo.push(t('undoShortcut', { label: prefix.trim() }));
        utils.setMathTarget(dom.frontInput, 'Recto');
        const currentVal = dom.frontInput.value;
        const knownPrefixes = rectoShortcuts.map((s) => s.text).filter(Boolean);
        const matchedPrefix = knownPrefixes.find((p) => currentVal.startsWith(p));

        let nextCursorPos = prefix.length;
        if (matchedPrefix) {
            dom.frontInput.value = prefix + currentVal.slice(matchedPrefix.length);
            nextCursorPos = prefix.length;
        } else if (currentVal.trim() === '') {
            dom.frontInput.value = prefix;
            nextCursorPos = prefix.length;
        } else {
            const startPos = dom.frontInput.selectionStart;
            const endPos = dom.frontInput.selectionEnd;
            dom.frontInput.value = currentVal.substring(0, startPos) + prefix + currentVal.substring(endPos);
            nextCursorPos = startPos + prefix.length;
        }

        dom.frontInput.focus();
        dom.frontInput.setSelectionRange(nextCursorPos, nextCursorPos);
        utils.updateMathPreview('recto');
        updateMathEnvState();
        saveDraft();
    };

    // --- Rendu & personnalisation des raccourcis Recto ---
    const prefixesBar = document.getElementById('recto-prefixes-bar');
    const shortcutsDialog = document.getElementById('recto-shortcuts-dialog');
    const shortcutsListEl = document.getElementById('recto-shortcuts-list');
    const shortcutsFeedbackEl = document.getElementById('recto-shortcuts-feedback');

    let draftShortcuts = [];

    const setShortcutsFeedback = (msg = '') => {
        if (!shortcutsFeedbackEl) return;
        if (!msg) {
            shortcutsFeedbackEl.textContent = '';
            shortcutsFeedbackEl.classList.add('hidden');
        } else {
            shortcutsFeedbackEl.textContent = msg;
            shortcutsFeedbackEl.classList.remove('hidden');
        }
    };

    const renderRectoPrefixesBar = () => {
        if (!prefixesBar) return;
        prefixesBar.innerHTML = '';

        rectoShortcuts.forEach((shortcut) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'prefix-btn text-[10px] px-2 py-0.5';
            btn.textContent = shortcut.label;
            btn.title = t('insertShortcutTitle', { text: shortcut.text });
            btn.addEventListener('click', () => insertPrefix(shortcut.text));
            prefixesBar.appendChild(btn);
        });

        const customizeBtn = document.createElement('button');
        customizeBtn.type = 'button';
        customizeBtn.id = 'btn-customize-prefixes';
        customizeBtn.className = 'prefix-btn prefix-customize-btn text-[10px] px-2 py-0.5';
        customizeBtn.title = t('customizeShortcutsTitle');
        customizeBtn.setAttribute('aria-label', t('customizeShortcutsAria'));
        customizeBtn.innerHTML = rectoShortcuts.length === 0
            ? `${AnkiApp.icons?.edit || '✎'}<span>${utils.escapeHtml(t('shortcutsBtnFallback'))}</span>`
            : `${AnkiApp.icons?.edit || '✎'}`;
        customizeBtn.addEventListener('click', openShortcutsDialog);
        prefixesBar.appendChild(customizeBtn);
    };

    const renderShortcutsEditorRows = (focusIndex = null) => {
        if (!shortcutsListEl) return;
        shortcutsListEl.innerHTML = '';

        if (draftShortcuts.length === 0) {
            const empty = document.createElement('div');
            empty.className = 'text-xs text-gray-500 text-center py-6';
            empty.textContent = t('shortcutsEmpty');
            shortcutsListEl.appendChild(empty);
            return;
        }

        draftShortcuts.forEach((item, idx) => {
            const row = document.createElement('div');
            row.className = 'shortcut-editor-row bg-theme-dark border border-theme-border rounded-lg p-1.5';

            const moveGroup = document.createElement('div');
            moveGroup.className = 'shortcut-move-group';

            const upBtn = document.createElement('button');
            upBtn.type = 'button';
            upBtn.className = 'prefix-btn shortcut-move-btn disabled:opacity-35 disabled:pointer-events-none';
            upBtn.textContent = '▲';
            upBtn.title = t('shortcutsMoveUp');
            upBtn.setAttribute('aria-label', `${t('shortcutsMoveUp')} #${idx + 1}`);
            upBtn.disabled = idx === 0;
            upBtn.addEventListener('click', () => {
                if (idx === 0) return;
                const tmp = draftShortcuts[idx - 1];
                draftShortcuts[idx - 1] = draftShortcuts[idx];
                draftShortcuts[idx] = tmp;
                renderShortcutsEditorRows();
            });

            const downBtn = document.createElement('button');
            downBtn.type = 'button';
            downBtn.className = 'prefix-btn shortcut-move-btn disabled:opacity-35 disabled:pointer-events-none';
            downBtn.textContent = '▼';
            downBtn.title = t('shortcutsMoveDown');
            downBtn.setAttribute('aria-label', `${t('shortcutsMoveDown')} #${idx + 1}`);
            downBtn.disabled = idx === draftShortcuts.length - 1;
            downBtn.addEventListener('click', () => {
                if (idx >= draftShortcuts.length - 1) return;
                const tmp = draftShortcuts[idx + 1];
                draftShortcuts[idx + 1] = draftShortcuts[idx];
                draftShortcuts[idx] = tmp;
                renderShortcutsEditorRows();
            });

            moveGroup.appendChild(upBtn);
            moveGroup.appendChild(downBtn);

            const labelInput = document.createElement('input');
            labelInput.type = 'text';
            labelInput.value = item.label;
            labelInput.placeholder = t('shortcutsLabelPlaceholder');
            labelInput.maxLength = 24;
            labelInput.autocomplete = 'off';
            labelInput.setAttribute('aria-label', `${t('shortcutsColBtn')} #${idx + 1}`);
            labelInput.className = 'shortcut-label-input rounded px-2 py-1.5 text-xs';
            labelInput.addEventListener('input', (e) => {
                draftShortcuts[idx].label = e.target.value;
                setShortcutsFeedback('');
            });

            const textInput = document.createElement('input');
            textInput.type = 'text';
            textInput.value = item.text;
            textInput.placeholder = t('shortcutsTextPlaceholder');
            textInput.autocomplete = 'off';
            textInput.setAttribute('aria-label', `${t('shortcutsColText')} #${idx + 1}`);
            textInput.className = 'shortcut-text-input rounded px-2 py-1.5 text-xs';
            textInput.addEventListener('input', (e) => {
                draftShortcuts[idx].text = e.target.value;
                setShortcutsFeedback('');
            });

            labelInput.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    textInput.focus();
                }
            });

            textInput.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    const nextLabel = shortcutsListEl.querySelectorAll('.shortcut-label-input')[idx + 1];
                    if (nextLabel) nextLabel.focus();
                    else document.getElementById('btn-shortcuts-save')?.focus();
                }
            });

            const delBtn = document.createElement('button');
            delBtn.type = 'button';
            delBtn.className = 'text-gray-400 hover:text-red-400 w-6 h-6 flex items-center justify-center rounded text-sm font-bold shrink-0';
            delBtn.title = t('shortcutsDelete');
            delBtn.setAttribute('aria-label', `${t('shortcutsDelete')} #${idx + 1}`);
            delBtn.textContent = '×';
            delBtn.addEventListener('click', () => {
                draftShortcuts.splice(idx, 1);
                setShortcutsFeedback('');
                renderShortcutsEditorRows();
            });

            row.appendChild(moveGroup);
            row.appendChild(labelInput);
            row.appendChild(textInput);
            row.appendChild(delBtn);
            shortcutsListEl.appendChild(row);

            if (focusIndex === idx) {
                requestAnimationFrame(() => {
                    labelInput.focus();
                    labelInput.scrollIntoView({ block: 'nearest' });
                });
            }
        });
    };

    const openShortcutsDialog = () => {
        if (!shortcutsDialog) return;
        draftShortcuts = cloneShortcuts(rectoShortcuts);
        setShortcutsFeedback('');
        renderShortcutsEditorRows();
        if (typeof shortcutsDialog.showModal === 'function') {
            shortcutsDialog.showModal();
        } else {
            shortcutsDialog.setAttribute('open', '');
        }
        requestAnimationFrame(() => {
            const firstInput = shortcutsListEl?.querySelector('.shortcut-label-input');
            if (firstInput) firstInput.focus();
            else document.getElementById('btn-shortcuts-add')?.focus();
        });
    };

    const closeShortcutsDialog = () => {
        if (!shortcutsDialog) return;
        if (typeof shortcutsDialog.close === 'function' && shortcutsDialog.open) {
            shortcutsDialog.close();
        } else {
            shortcutsDialog.removeAttribute('open');
        }
    };

    const saveShortcutsFromDialog = () => {
        const cleaned = [];
        for (let i = 0; i < draftShortcuts.length; i++) {
            const rawLabel = draftShortcuts[i].label;
            const rawText = draftShortcuts[i].text;
            const trimmedLabel = rawLabel.trim();
            const trimmedText = rawText.trim();

            if (!trimmedLabel && !trimmedText) continue;

            if (!trimmedLabel || !trimmedText) {
                setShortcutsFeedback(t('shortcutsIncompleteErr', { num: i + 1 }));
                const targetClass = !trimmedLabel ? '.shortcut-label-input' : '.shortcut-text-input';
                shortcutsListEl?.querySelectorAll(targetClass)[i]?.focus();
                return;
            }

            cleaned.push({ label: trimmedLabel, text: rawText });
        }

        rectoShortcuts = cleaned;
        saveRectoShortcuts(rectoShortcuts);
        renderRectoPrefixesBar();
        closeShortcutsDialog();
        utils.showMessage(t('shortcutsSavedMsg'));
    };

    document.getElementById('btn-close-shortcuts-dialog')?.addEventListener('click', closeShortcutsDialog);
    document.getElementById('btn-shortcuts-cancel')?.addEventListener('click', closeShortcutsDialog);
    document.getElementById('btn-shortcuts-save')?.addEventListener('click', saveShortcutsFromDialog);

    document.getElementById('btn-shortcuts-add')?.addEventListener('click', () => {
        setShortcutsFeedback('');
        draftShortcuts.push({ label: '', text: '' });
        renderShortcutsEditorRows(draftShortcuts.length - 1);
    });

    document.getElementById('btn-shortcuts-reset')?.addEventListener('click', () => {
        setShortcutsFeedback('');
        draftShortcuts = cloneShortcuts(getDefaultRectoShortcuts());
        renderShortcutsEditorRows();
    });

    // Repli light-dismiss pour les navigateurs sans support natif de <dialog closedby="any"> (Safari/iPadOS)
    if (shortcutsDialog && !('closedBy' in HTMLDialogElement.prototype)) {
        const isOutsideDialog = (e) => {
            const r = shortcutsDialog.getBoundingClientRect();
            return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
        };
        let pressedOutside = false;
        shortcutsDialog.addEventListener('pointerdown', (e) => {
            pressedOutside = isOutsideDialog(e);
        });
        shortcutsDialog.addEventListener('pointerup', (e) => {
            if (pressedOutside && isOutsideDialog(e)) closeShortcutsDialog();
            pressedOutside = false;
        });
    }

    renderRectoPrefixesBar();
    utils.setMathTarget(state.activeMathTarget || dom.frontInput, sideLabel((state.activeMathTarget === dom.backInput) ? 'verso' : 'recto'));

    // Gestion des captures d'images
    const createImageNode = (cap, target) => {
        const div = document.createElement('div');
        div.className = 'relative group w-full bg-white rounded border border-theme-border flex-shrink-0';

        const img = document.createElement('img');
        img.src = cap.dataUrl;
        img.className = 'w-full object-contain rounded cursor-pointer';
        img.title = t('annotateImgTitle');
        img.onclick = () => {
            AnkiApp.annotator?.open(cap.id, target);
        };

        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.innerHTML = '✎';
        editBtn.title = t('annotateBtnTitle');
        editBtn.className = 'capture-edit-btn absolute top-1 right-7 bg-theme-dark/90 hover:bg-theme-accent hover:text-black text-white border border-theme-border w-5 h-5 flex items-center justify-center rounded-full text-[11px] font-bold opacity-0 group-hover:opacity-100 transition-opacity shadow';
        editBtn.onclick = (e) => {
            e.stopPropagation();
            AnkiApp.annotator?.open(cap.id, target);
        };

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.innerHTML = '×';
        delBtn.title = t('deleteCaptureTitle');
        delBtn.className = 'capture-del-btn absolute top-1 right-1 bg-red-500 hover:bg-red-600 text-white w-5 h-5 flex items-center justify-center rounded-full text-xs font-bold opacity-0 group-hover:opacity-100 transition-opacity shadow';
        delBtn.onclick = (e) => {
            e.stopPropagation();
            AnkiApp.undo.push(t('undoDeleteCapture', { side: sideLabel(target) }));
            state.captures[target] = state.captures[target].filter(c => c.id !== cap.id);
            renderCaptures();
        };

        div.appendChild(img);
        if (cap.annotations && cap.annotations.length > 0) {
            const badge = document.createElement('span');
            badge.textContent = t('annotatedBadge');
            badge.className = 'pointer-events-none absolute bottom-1 left-1 bg-black/75 text-white text-[9px] font-bold px-1.5 py-0.5 rounded';
            div.appendChild(badge);
        }
        div.appendChild(editBtn);
        div.appendChild(delBtn);
        return div;
    };

    const renderCaptures = () => {
        dom.rectoContainer.innerHTML = '';
        if (state.captures.recto.length > 0) {
            dom.rectoContainer.classList.remove('hidden');
            state.captures.recto.forEach(cap => dom.rectoContainer.appendChild(createImageNode(cap, 'recto')));
        } else if (state.targetCapture !== 'recto') {
            dom.rectoContainer.classList.add('hidden');
        } else {
            dom.rectoContainer.classList.remove('hidden');
            dom.rectoContainer.innerHTML = `<div class="text-xs text-gray-500 text-center m-auto">${utils.escapeHtml(t('readyForCapture'))}</div>`;
        }

        Array.from(dom.versoContainer.children).forEach(c => { if (c.id !== 'verso-placeholder') c.remove(); });
        if (state.captures.verso.length > 0) {
            dom.versoContainer.classList.remove('hidden');
            dom.versoPlaceholder.style.display = 'none';
            state.captures.verso.forEach(cap => dom.versoContainer.appendChild(createImageNode(cap, 'verso')));
        } else if (state.targetCapture !== 'verso') {
            dom.versoContainer.classList.add('hidden');
            dom.versoPlaceholder.style.display = 'flex';
        } else {
            dom.versoContainer.classList.remove('hidden');
            dom.versoPlaceholder.style.display = 'flex';
        }

        const mobileCardBadge = document.getElementById('mobile-card-badge');
        if (mobileCardBadge) {
            const totalCaps = state.captures.recto.length + state.captures.verso.length;
            mobileCardBadge.textContent = String(totalCaps);
            mobileCardBadge.classList.toggle('hidden', totalCaps === 0);
        }
        updateMathEnvState();
    };

    const addCaptureDataUrl = (dataUrl) => {
        const targetSide = state.targetCapture;
        AnkiApp.undo.push(t('undoAddCapture', { side: sideLabel(targetSide) }));
        const id = Date.now().toString() + Math.random().toString(36).slice(2, 6);

        state.captures[targetSide].push({ id, dataUrl, originalDataUrl: null, annotations: [] });
        renderCaptures();

        if (state.quickEditMode && AnkiApp.annotator?.open) {
            AnkiApp.annotator.open(id, targetSide);
            return;
        }

        if (targetSide === 'recto') {
            dom.rectoContainer.classList.remove('hidden');
        } else if (dom.frontInput.value.trim() === '' && !('ontouchstart' in window)) {
            // Évite d'ouvrir le clavier virtuel iPad à chaque capture
            dom.frontInput.focus();
        }

        if (AnkiApp.mobile?.isMobileViewport?.() && state.mobilePane === 'pdf') {
            utils.showMessage(t('captureAddedMsg', { side: sideLabel(targetSide) }));
        }
    };

    // Collage presse-papier (Cmd/Ctrl + V)
    document.addEventListener('paste', (e) => {
        const items = e.clipboardData?.items;
        if (!items) return;
        let hasImage = false;
        for (const item of items) {
            if (item.type.startsWith('image/')) {
                hasImage = true;
                e.preventDefault();
                const blob = item.getAsFile();
                const reader = new FileReader();
                reader.onload = async (ev) => {
                    const compressed = await utils.compressImageDataUrl(ev.target.result);
                    addCaptureDataUrl(compressed);
                };
                reader.readAsDataURL(blob);
                break;
            }
        }
        if (!hasImage && (e.target === dom.frontInput || e.target === dom.backInput)) {
            AnkiApp.undo.push(e.target === dom.frontInput ? t('undoPasteFront') : t('undoPasteBack'));
        }
    });

    window.insertMath = insertMath;
    window.insertPrefix = insertPrefix;
    window.focusCardField = focusCardField;

    // Sauvegarde automatique du brouillon texte (protège contre le rechargement d'onglet sur iPad)
    const DRAFT_STORAGE_KEY = 'anki_creator_draft_v1';
    let draftSaveTimer = null;

    const saveDraft = () => {
        clearTimeout(draftSaveTimer);
        draftSaveTimer = setTimeout(() => {
            try {
                const payload = {
                    front: dom.frontInput.value,
                    back: dom.backInput.value,
                    targetCapture: state.targetCapture
                };
                if (!payload.front && !payload.back) {
                    localStorage.removeItem(DRAFT_STORAGE_KEY);
                } else {
                    localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(payload));
                }
            } catch {}
        }, 250);
    };

    const clearDraft = () => {
        clearTimeout(draftSaveTimer);
        try { localStorage.removeItem(DRAFT_STORAGE_KEY); } catch {}
    };

    const restoreDraft = () => {
        try {
            const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
            if (!raw) return;
            const saved = JSON.parse(raw);
            if (saved.front) {
                dom.frontInput.value = saved.front;
                utils.updateMathPreview('recto');
            }
            if (saved.back) {
                dom.backInput.value = saved.back;
                utils.updateMathPreview('verso');
            }
            if (saved.targetCapture === 'recto') {
                dom.btnTargetRecto.click();
            }
        } catch {}
    };

    dom.frontInput.addEventListener('input', saveDraft);
    dom.backInput.addEventListener('input', saveDraft);
    restoreDraft();
    updateMathEnvState();

    window.addEventListener('anki-lang-changed', () => {
        if (!hasCustomShortcutsSaved()) {
            rectoShortcuts = cloneShortcuts(getDefaultRectoShortcuts());
        }
        renderRectoPrefixesBar();
        renderCaptures();
        const activeTarget = state.activeMathTarget || dom.frontInput;
        utils.setMathTarget(activeTarget, sideLabel(activeTarget === dom.backInput ? 'verso' : 'recto'));
        updateMathEnvState();
    });

    AnkiApp.editor = {
        getDefaultRectoShortcuts,
        getRectoShortcuts: () => cloneShortcuts(rectoShortcuts),
        openShortcutsDialog,
        focusCardField,
        insertPrefix,
        renderCaptures,
        addCaptureDataUrl,
        updateMathEnvState,
        saveDraft,
        clearDraft
    };
})();
