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
            let prev = [];
            const rawPrev = localStorage.getItem(RECTO_SHORTCUTS_STORAGE_KEY);
            if (rawPrev) {
                const parsed = JSON.parse(rawPrev);
                if (Array.isArray(parsed)) prev = parsed;
            }
            const prevKeys = new Set(prev.filter((i) => i && typeof i.label === 'string' && typeof i.text === 'string').map((i) => `${i.label.trim()}\u0000${i.text}`));
            const nextKeys = new Set(list.filter((i) => i && typeof i.label === 'string' && typeof i.text === 'string').map((i) => `${i.label.trim()}\u0000${i.text}`));
            for (const k of prevKeys) {
                if (!nextKeys.has(k)) AnkiApp.cloudSync?.recordTombstone?.('rectoShortcuts', k);
            }
            for (const k of nextKeys) {
                if (!prevKeys.has(k)) AnkiApp.cloudSync?.clearTombstone?.('rectoShortcuts', k);
            }
            localStorage.setItem(RECTO_SHORTCUTS_STORAGE_KEY, JSON.stringify(list));
            AnkiApp.cloudSync?.markShortcutsDirty?.();
        } catch {}
    };

    let rectoShortcuts = loadRectoShortcuts();

    const CROP_VIEWFINDER_SVG = `<svg class="capture-dropzone-icon w-5 h-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M4 9V5.5A1.5 1.5 0 015.5 4H9M15 4h3.5A1.5 1.5 0 0120 5.5V9M20 15v3.5a1.5 1.5 0 01-1.5 1.5H15M9 20H5.5A1.5 1.5 0 014 18.5V15"/><rect x="8.5" y="8.5" width="7" height="7" rx="0.8" stroke-dasharray="2 1.8"/></svg>`;

    // Ciblage des captures (Recto vs Verso)
    dom.btnTargetRecto.addEventListener('click', () => {
        state.targetCapture = 'recto';
        dom.btnTargetRecto.classList.add('active');
        dom.btnTargetVerso.classList.remove('active');
        dom.rectoContainer.classList.remove('hidden');
        if (state.captures.recto.length === 0) {
            dom.rectoContainer.innerHTML = `<div class="capture-dropzone-empty flex flex-col items-center justify-center gap-1.5 text-xs text-center p-3 m-auto pointer-events-none">${CROP_VIEWFINDER_SVG}<span>${utils.escapeHtml(t('readyForCapture'))}</span></div>`;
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
    const setQuickEditMode = (on) => {
        state.quickEditMode = Boolean(on);
        try { localStorage.setItem(QUICK_EDIT_STORAGE_KEY, state.quickEditMode ? '1' : '0'); } catch {}
        syncQuickEditBtn();
        AnkiApp.cloudSync?.markPrefsDirty?.();
    };
    dom.btnQuickEdit?.addEventListener('click', () => {
        setQuickEditMode(!state.quickEditMode);
    });
    syncQuickEditBtn();

    // Détection de la position du curseur dans un bloc LaTeX (\( … \), \[ … \])
    const HIDE_MATH_ENV_HINT_KEY = 'anki_hide_math_env_hint';
    const mathEnvStatusEl = document.getElementById('math-env-status');
    const mathEnvStatusLabelEl = document.getElementById('math-env-status-label');
    const mathEnvTipEl = document.getElementById('math-env-tip');
    const btnHideMathEnvHint = document.getElementById('btn-hide-math-env-hint');
    const btnToggleMathEnvHint = document.getElementById('btn-toggle-math-env-hint');
    const mathEnvHintToggleLabelEl = document.getElementById('math-env-hint-toggle-label');
    const mathSymbolsSectionEl = document.getElementById('math-symbols-section');
    const mathDelimButtons = Array.from(document.querySelectorAll('#math-env-bar [data-math-delim]'));

    const closeMathEnvTip = () => {
        if (!mathEnvTipEl || mathEnvTipEl.classList.contains('hidden')) return;
        mathEnvTipEl.classList.add('hidden');
        mathEnvStatusEl?.setAttribute('aria-expanded', 'false');
    };

    const syncMathEnvHintUI = () => {
        const hidden = Boolean(state.hideMathEnvHint);
        mathEnvStatusEl?.classList.toggle('hidden', hidden);
        if (hidden) closeMathEnvTip();
        if (btnToggleMathEnvHint) {
            btnToggleMathEnvHint.setAttribute('aria-checked', String(!hidden));
            btnToggleMathEnvHint.classList.toggle('bg-theme-accent', !hidden);
            btnToggleMathEnvHint.classList.toggle('text-black', !hidden);
        }
        if (mathEnvHintToggleLabelEl) {
            mathEnvHintToggleLabelEl.textContent = t(hidden ? 'toggleHidden' : 'toggleShown');
        }
    };

    const setHideMathEnvHint = (hidden) => {
        state.hideMathEnvHint = Boolean(hidden);
        try { localStorage.setItem(HIDE_MATH_ENV_HINT_KEY, state.hideMathEnvHint ? '1' : '0'); } catch {}
        syncMathEnvHintUI();
        AnkiApp.cloudSync?.markPrefsDirty?.();
    };

    btnHideMathEnvHint?.addEventListener('click', (e) => {
        e.stopPropagation();
        setHideMathEnvHint(true);
    });

    btnToggleMathEnvHint?.addEventListener('click', () => {
        setHideMathEnvHint(!state.hideMathEnvHint);
    });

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
        let i = 0;

        while (i < limit) {
            const ch = text[i];
            if (ch === '\\' && i + 1 < limit) {
                const next = text[i + 1];
                if (next === '\\') {
                    i += 2;
                    continue;
                }
                if (next === '(' && !inBlock) {
                    inInline = true;
                    i += 2;
                    continue;
                }
                if (next === ')' && inInline) {
                    inInline = false;
                    i += 2;
                    continue;
                }
                if (next === '[' && !inInline) {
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
            i += 1;
        }
        return inInline || inBlock;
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

    // --- Navigation Tab entre les arrêts LaTeX ({} et #) ---
    const mathTabStops = new WeakMap();

    const getLatexBlockBounds = (text = '', cursorPos = 0) => {
        const limit = Math.max(0, Math.min(cursorPos, text.length));
        let mode = null; // 'inline' | 'block' | null
        let blockStart = -1;
        let i = 0;

        while (i < limit) {
            const ch = text[i];
            if (ch === '\\' && i + 1 < text.length) {
                const next = text[i + 1];
                if (next === '\\') {
                    i += 2;
                    continue;
                }
                if (next === '(' && !mode) {
                    mode = 'inline';
                    blockStart = i;
                    i += 2;
                    continue;
                }
                if (next === ')' && mode === 'inline') {
                    mode = null;
                    blockStart = -1;
                    i += 2;
                    continue;
                }
                if (next === '[' && !mode) {
                    mode = 'block';
                    blockStart = i;
                    i += 2;
                    continue;
                }
                if (next === ']' && mode === 'block') {
                    mode = null;
                    blockStart = -1;
                    i += 2;
                    continue;
                }
            }
            i += 1;
        }
        if (!mode) return null;

        const closeChar = mode === 'inline' ? ')' : ']';
        let j = Math.max(blockStart + 2, limit);
        while (j < text.length) {
            if (text[j] === '\\' && j + 1 < text.length) {
                const next = text[j + 1];
                if (next === '\\') {
                    j += 2;
                    continue;
                }
                if (next === closeChar) {
                    return { mode, blockStart, closeStart: j, blockEnd: j + 2 };
                }
            }
            j += 1;
        }
        return { mode, blockStart, closeStart: text.length, blockEnd: text.length };
    };

    const adjustMathTabStopsOnInput = (textareaEl) => {
        const entry = mathTabStops.get(textareaEl);
        if (!entry) return;
        const prev = entry.lastValue;
        const next = textareaEl.value;
        if (prev === next) return;

        let p = 0;
        const minLen = Math.min(prev.length, next.length);
        while (p < minLen && prev[p] === next[p]) p++;
        let s = 0;
        while (s < minLen - p && prev[prev.length - 1 - s] === next[next.length - 1 - s]) s++;

        const prevEnd = prev.length - s;
        const delta = next.length - prev.length;
        const updated = [];
        entry.stops.forEach((pos) => {
            if (pos <= p) updated.push(pos);
            else if (pos >= prevEnd) updated.push(pos + delta);
        });
        entry.stops = updated.filter((v, idx, arr) => v >= 0 && v <= next.length && (idx === 0 || v > arr[idx - 1]));
        entry.lastValue = next;
    };

    const findFallbackLatexStop = (text, cursorPos, bounds) => {
        const limit = bounds ? bounds.closeStart : text.length;
        for (let i = cursorPos; i < limit; i++) {
            if (text[i] === '}') {
                if (text[i + 1] === '{') return i + 2;
                return i + 1;
            }
        }
        if (bounds && bounds.blockEnd <= text.length && bounds.blockEnd > cursorPos) {
            return bounds.blockEnd;
        }
        return -1;
    };

    const attachLatexTabNavigation = (textareaEl) => {
        textareaEl.addEventListener('keydown', (e) => {
            if (e.key !== 'Tab' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
            const text = textareaEl.value;
            const pos = typeof textareaEl.selectionStart === 'number' ? textareaEl.selectionStart : text.length;
            const bounds = getLatexBlockBounds(text, pos);
            if (!bounds) {
                mathTabStops.delete(textareaEl);
                return;
            }

            const entry = mathTabStops.get(textareaEl);
            if (entry && entry.lastValue === text && entry.stops.length > 0) {
                const idx = entry.stops.findIndex((s) => s > pos && s <= bounds.blockEnd);
                if (idx !== -1) {
                    const targetPos = entry.stops[idx];
                    e.preventDefault();
                    entry.stops = entry.stops.slice(idx + 1);
                    if (entry.stops.length === 0) mathTabStops.delete(textareaEl);
                    textareaEl.setSelectionRange(targetPos, targetPos);
                    updateMathEnvState();
                    return;
                }
                mathTabStops.delete(textareaEl);
            }

            const nextStop = findFallbackLatexStop(text, pos, bounds);
            if (nextStop !== -1) {
                e.preventDefault();
                textareaEl.setSelectionRange(nextStop, nextStop);
                updateMathEnvState();
            }
        });
    };

    dom.frontInput.addEventListener('focus', () => utils.setMathTarget(dom.frontInput, 'Recto'));
    dom.backInput.addEventListener('focus', () => utils.setMathTarget(dom.backInput, 'Verso'));
    dom.frontInput.addEventListener('input', () => {
        adjustMathTabStopsOnInput(dom.frontInput);
        utils.updateMathPreview('recto');
        updateMathEnvState();
    });
    dom.backInput.addEventListener('input', () => {
        adjustMathTabStopsOnInput(dom.backInput);
        utils.updateMathPreview('verso');
        updateMathEnvState();
    });
    attachLatexTabNavigation(dom.frontInput);
    attachLatexTabNavigation(dom.backInput);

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
    const parseMathSnippet = (snippet) => {
        const s = String(snippet || '');
        const stops = [];
        let cleaned = '';

        if (s.includes('#')) {
            for (let i = 0; i < s.length; i++) {
                if (s[i] === '#') stops.push(cleaned.length);
                else cleaned += s[i];
            }
            if (stops.length > 0 && stops[stops.length - 1] < cleaned.length) {
                stops.push(cleaned.length);
            }
        } else {
            cleaned = s;
            let idx = 0;
            while ((idx = cleaned.indexOf('{}', idx)) !== -1) {
                stops.push(idx + 1);
                idx += 2;
            }
            if (stops.length > 0 && stops[stops.length - 1] < cleaned.length) {
                stops.push(cleaned.length);
            }
        }

        const deduped = stops.filter((v, i, arr) => i === 0 || v > arr[i - 1]);
        return { cleaned, stops: deduped };
    };

    const insertMathSnippet = (snippet) => {
        const target = state.activeMathTarget || dom.frontInput;
        const side = target === dom.backInput ? 'verso' : 'recto';
        AnkiApp.undo.push(t('undoFormula', { side: sideLabel(side) }));

        const { cleaned, stops } = parseMathSnippet(snippet);
        const startPos = target.selectionStart;
        const endPos = target.selectionEnd;
        const text = target.value;
        const selected = text.substring(startPos, endPos);

        let inserted = cleaned;
        let newCursor;
        let remainingStops = [];

        if (stops.length > 0) {
            const first = stops[0];
            inserted = cleaned.slice(0, first) + selected + cleaned.slice(first);
            newCursor = startPos + first + selected.length;
            remainingStops = stops.slice(1).map((pos) => startPos + pos + selected.length);
        } else {
            inserted = cleaned + selected;
            newCursor = startPos + inserted.length;
        }

        target.value = text.substring(0, startPos) + inserted + text.substring(endPos);
        target.setSelectionRange(newCursor, newCursor);
        if (remainingStops.length > 0) {
            const existing = mathTabStops.get(target);
            const merged = remainingStops.slice();
            if (existing && existing.lastValue === text) {
                existing.stops.forEach((oldPos) => {
                    if (oldPos >= endPos) merged.push(oldPos + inserted.length - selected.length);
                });
            }
            mathTabStops.set(target, {
                stops: merged.sort((a, b) => a - b).filter((v, i, arr) => i === 0 || v > arr[i - 1]),
                lastValue: target.value
            });
        }
        target.focus();
        utils.updateMathPreview(side);
        updateMathEnvState();
        saveDraft();
    };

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
        const exitPos = newPos + endStr.length;
        target.setSelectionRange(newPos, newPos);
        if (endStr && (endStr.includes('\\)') || endStr.includes('\\]'))) {
            mathTabStops.set(target, {
                stops: [exitPos],
                lastValue: target.value
            });
        }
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
    let prefixesExpanded = false;
    const VISIBLE_PREFIX_LIMIT = 5;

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

        const hasOverflow = rectoShortcuts.length > VISIBLE_PREFIX_LIMIT;
        const shown = (hasOverflow && !prefixesExpanded)
            ? rectoShortcuts.slice(0, VISIBLE_PREFIX_LIMIT)
            : rectoShortcuts;

        prefixesBar.classList.toggle('is-expanded', prefixesExpanded || !hasOverflow);

        shown.forEach((shortcut) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'prefix-btn text-[10px] px-2 py-0.5';
            btn.textContent = shortcut.label;
            btn.title = t('insertShortcutTitle', { text: shortcut.text });
            btn.addEventListener('click', () => insertPrefix(shortcut.text));
            prefixesBar.appendChild(btn);
        });

        if (hasOverflow) {
            const moreBtn = document.createElement('button');
            moreBtn.type = 'button';
            moreBtn.id = 'btn-prefixes-more';
            moreBtn.className = 'prefix-btn prefix-more-btn text-[10px] px-2 py-0.5';
            moreBtn.setAttribute('aria-expanded', prefixesExpanded ? 'true' : 'false');
            const hiddenCount = rectoShortcuts.length - VISIBLE_PREFIX_LIMIT;
            moreBtn.textContent = prefixesExpanded
                ? (t('lessShortcutsLabel') || '−')
                : (t('moreShortcutsLabel', { n: hiddenCount }) || `+${hiddenCount}`);
            moreBtn.title = prefixesExpanded
                ? (t('lessShortcutsTitle') || 'Réduire les raccourcis')
                : (t('moreShortcutsTitle') || 'Afficher les autres raccourcis');
            moreBtn.addEventListener('click', () => {
                prefixesExpanded = !prefixesExpanded;
                renderRectoPrefixesBar();
            });
            prefixesBar.appendChild(moreBtn);
        }

        const customizeBtn = document.createElement('button');
        customizeBtn.type = 'button';
        customizeBtn.id = 'btn-customize-prefixes';
        customizeBtn.className = 'prefix-btn prefix-customize-btn text-[10px] px-2 py-0.5';
        customizeBtn.title = t('customizeShortcutsTitle');
        customizeBtn.setAttribute('aria-label', t('customizeShortcutsAria'));
        const editIconSvg = AnkiApp.icons?.edit || '<svg class="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M15.232 5.232l3.536 3.536M4 20h4l10.5-10.5a2.121 2.121 0 00-3-3L5 17v3z"/></svg>';
        customizeBtn.innerHTML = rectoShortcuts.length === 0
            ? `${editIconSvg}<span>${utils.escapeHtml(t('shortcutsBtnFallback'))}</span>`
            : `${editIconSvg}`;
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
        AnkiApp.modalFocus?.trackNativeDialog(shortcutsDialog);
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

    // --- Clavier Math LaTeX entièrement personnalisable (Principal + Tiroir « Plus ») ---
    const MATH_SHORTCUTS_KEY = 'anki_creator_math_shortcuts_v1';
    const DEFAULT_MATH_SHORTCUTS = [
        // Principal : structures & opérateurs essentiels
        { label: 'Frac', snippet: '\\frac{}{}', group: 'main', style: 'op', titleKey: 'mathFracTitle' },
        { label: 'x²', snippet: '^{}', group: 'main', style: 'op', font: 'mono', titleKey: 'mathExpTitle' },
        { label: 'x₂', snippet: '_{}', group: 'main', style: 'op', font: 'mono', titleKey: 'mathSubTitle' },
        { label: 'U', snippet: '\\underline{}', group: 'main', style: 'op', glyph: 'underline', titleKey: 'mathComplexTitle' },
        { label: 'u', snippet: '\\vec{}', group: 'main', style: 'op', font: 'serif', glyph: 'vec', titleKey: 'mathVecTitle' },
        { label: '| |', snippet: '|#|', group: 'main', style: 'op', font: 'mono', titleKey: 'mathAbsTitle' },
        { label: '√', snippet: '\\sqrt{}', group: 'main', style: 'op', titleKey: 'mathSqrtTitle' },
        { label: '∫', snippet: '\\int_{}^{} ', group: 'main', style: 'op', font: 'serif', titleKey: 'mathIntTitle' },
        { label: '∑', snippet: '\\sum_{}^{} ', group: 'main', style: 'op', font: 'serif', titleKey: 'mathSumTitle' },
        // Principal : logique, ensembles & grec fréquent
        { label: '∀', snippet: '\\forall ', group: 'main', style: 'op', font: 'serif', titleKey: 'mathForallTitle' },
        { label: '∃', snippet: '\\exists ', group: 'main', style: 'op', font: 'serif', titleKey: 'mathExistsTitle' },
        { label: '∈', snippet: '\\in ', group: 'main', style: 'op', font: 'serif', titleKey: 'mathInTitle' },
        { label: '⊂', snippet: '\\subset ', group: 'main', style: 'op', font: 'serif', titleKey: 'mathSubsetTitle' },
        { label: '⇒', snippet: '\\implies ', group: 'main', style: 'op', font: 'serif', titleKey: 'mathImpliesTitle' },
        { label: '⇔', snippet: '\\iff ', group: 'main', style: 'op', font: 'serif', titleKey: 'mathIffTitle' },
        { label: '→', snippet: '\\to ', group: 'main', style: 'op', font: 'serif', titleKey: 'mathToTitle' },
        { label: '∞', snippet: '\\infty', group: 'main', style: 'op', font: 'serif', titleKey: 'mathInftyTitle' },
        { label: 'Δ', snippet: '\\Delta ', group: 'main', style: 'greek', font: 'serif', titleKey: 'mathDeltaCapTitle' },
        { label: 'φ', snippet: '\\varphi ', group: 'main', style: 'greek', font: 'serif', titleKey: 'mathPhiTitle' },
        { label: 'ω', snippet: '\\omega ', group: 'main', style: 'greek', font: 'serif', titleKey: 'mathOmegaTitle' },
        { label: 'α', snippet: '\\alpha ', group: 'main', style: 'greek', font: 'serif', titleKey: 'mathAlphaTitle' },
        { label: 'β', snippet: '\\beta ', group: 'main', style: 'greek', font: 'serif', titleKey: 'mathBetaTitle' },
        { label: 'θ', snippet: '\\theta ', group: 'main', style: 'greek', font: 'serif', titleKey: 'mathThetaTitle' },
        { label: 'π', snippet: '\\pi ', group: 'main', style: 'greek', font: 'serif', titleKey: 'mathPiTitle' },
        // Tiroir « Plus » : symboles secondaires
        { label: '∄', snippet: '\\nexists ', group: 'extra', style: 'op', font: 'serif', titleKey: 'mathNexistsTitle' },
        { label: 'ℝ', snippet: '\\mathbb{R}', group: 'extra', style: 'op', font: 'serif', titleKey: 'mathRealsTitle' },
        { label: 'ℂ', snippet: '\\mathbb{C}', group: 'extra', style: 'op', font: 'serif', titleKey: 'mathComplexSetTitle' },
        { label: '𝕂', snippet: '\\mathbb{K}', group: 'extra', style: 'op', font: 'serif', titleKey: 'mathFieldKTitle' },
        { label: '≈', snippet: '\\approx ', group: 'extra', style: 'op', font: 'serif', titleKey: 'mathApproxTitle' },
        { label: '≠', snippet: '\\neq ', group: 'extra', style: 'op', font: 'serif', titleKey: 'mathNeqTitle' },
        { label: '≤', snippet: '\\le ', group: 'extra', style: 'op', font: 'serif', titleKey: 'mathLeTitle' },
        { label: '≥', snippet: '\\ge ', group: 'extra', style: 'op', font: 'serif', titleKey: 'mathGeTitle' },
        { label: 'd/dt', snippet: '\\frac{\\mathrm{d}#}{\\mathrm{d}t}', group: 'extra', style: 'op', font: 'mono', titleKey: 'mathDerivTitle' },
        { label: 'lim', snippet: '\\lim_{# \\to #} ', group: 'extra', style: 'op', font: 'mono', titleKey: 'mathLimTitle' },
        { label: 'γ', snippet: '\\gamma ', group: 'extra', style: 'greek', font: 'serif', titleKey: 'mathGammaTitle' },
        { label: 'δ', snippet: '\\delta ', group: 'extra', style: 'greek', font: 'serif', titleKey: 'mathDeltaTitle' },
        { label: 'ε', snippet: '\\epsilon ', group: 'extra', style: 'greek', font: 'serif', titleKey: 'mathEpsilonTitle' },
        { label: 'λ', snippet: '\\lambda ', group: 'extra', style: 'greek', font: 'serif', titleKey: 'mathLambdaTitle' },
        { label: 'μ', snippet: '\\mu ', group: 'extra', style: 'greek', font: 'serif', titleKey: 'mathMuTitle' },
        { label: 'ρ', snippet: '\\rho ', group: 'extra', style: 'greek', font: 'serif', titleKey: 'mathRhoTitle' },
        { label: 'σ', snippet: '\\sigma ', group: 'extra', style: 'greek', font: 'serif', titleKey: 'mathSigmaTitle' },
        { label: 'Ω', snippet: '\\Omega ', group: 'extra', style: 'greek', font: 'serif', titleKey: 'mathOmegaCapTitle' }
    ];

    const cloneMathShortcuts = (list) => list.map((s) => ({
        label: String(s.label || ''),
        snippet: String(s.snippet || ''),
        group: s.group === 'extra' ? 'extra' : 'main',
        style: s.style === 'greek' ? 'greek' : 'op',
        font: s.font || '',
        glyph: s.glyph || '',
        titleKey: s.titleKey || ''
    }));

    const loadMathShortcuts = () => {
        try {
            const raw = localStorage.getItem(MATH_SHORTCUTS_KEY);
            if (!raw) return cloneMathShortcuts(DEFAULT_MATH_SHORTCUTS);
            const parsed = JSON.parse(raw);
            if (!Array.isArray(parsed)) return cloneMathShortcuts(DEFAULT_MATH_SHORTCUTS);
            return parsed
                .filter((s) => s && typeof s.label === 'string' && typeof s.snippet === 'string' && s.label.trim() && s.snippet.trim())
                .map((s) => ({
                    label: s.label.trim(),
                    snippet: s.snippet,
                    group: s.group === 'extra' ? 'extra' : 'main',
                    style: s.style === 'greek' ? 'greek' : 'op',
                    font: s.font || '',
                    glyph: s.glyph || '',
                    titleKey: s.titleKey || ''
                }));
        } catch {
            return cloneMathShortcuts(DEFAULT_MATH_SHORTCUTS);
        }
    };

    const saveMathShortcuts = (list) => {
        try {
            let prev = [];
            const rawPrev = localStorage.getItem(MATH_SHORTCUTS_KEY);
            if (rawPrev) {
                const parsed = JSON.parse(rawPrev);
                if (Array.isArray(parsed)) prev = parsed;
            }
            const prevKeys = new Set(prev.filter((s) => s && typeof s.label === 'string' && typeof s.snippet === 'string').map((s) => `${s.label.trim()}\u0000${s.snippet}`));
            const nextKeys = new Set(list.filter((s) => s && typeof s.label === 'string' && typeof s.snippet === 'string').map((s) => `${s.label.trim()}\u0000${s.snippet}`));
            for (const k of prevKeys) {
                if (!nextKeys.has(k)) AnkiApp.cloudSync?.recordTombstone?.('mathShortcuts', k);
            }
            for (const k of nextKeys) {
                if (!prevKeys.has(k)) AnkiApp.cloudSync?.clearTombstone?.('mathShortcuts', k);
            }
            localStorage.setItem(MATH_SHORTCUTS_KEY, JSON.stringify(list));
            AnkiApp.cloudSync?.markShortcutsDirty?.();
        } catch {}
    };

    const splitMathSnippet = (snippet) => {
        const s = String(snippet || '');
        const hashIdx = s.indexOf('#');
        if (hashIdx !== -1) {
            return [s.slice(0, hashIdx), s.slice(hashIdx + 1)];
        }
        const braceIdx = s.indexOf('{}');
        if (braceIdx !== -1) {
            return [s.slice(0, braceIdx + 1), s.slice(braceIdx + 1)];
        }
        return [s, ''];
    };

    let mathShortcuts = loadMathShortcuts();
    let mathExtraExpanded = false;
    let draftMathShortcuts = [];
    let mathEditorTab = 'main';

    const mathMainGridEl = document.getElementById('math-main-grid');
    const mathExtraPanelEl = document.getElementById('math-extra-panel');
    const mathShortcutsDialog = document.getElementById('math-shortcuts-dialog');
    const mathShortcutsListEl = document.getElementById('math-shortcuts-list');
    const mathShortcutsFeedbackEl = document.getElementById('math-shortcuts-feedback');
    const btnMathTabMain = document.getElementById('btn-math-tab-main');
    const btnMathTabExtra = document.getElementById('btn-math-tab-extra');

    const setMathShortcutsFeedback = (msg = '') => {
        if (!mathShortcutsFeedbackEl) return;
        if (!msg) {
            mathShortcutsFeedbackEl.textContent = '';
            mathShortcutsFeedbackEl.classList.add('hidden');
        } else {
            mathShortcutsFeedbackEl.textContent = msg;
            mathShortcutsFeedbackEl.classList.remove('hidden');
        }
    };

    const isAsciiWordMathLabel = (label) => /^[A-Za-z0-9/\s]{2,}$/.test(String(label || '').trim());

    const createMathKeyButton = (item) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        const useMathGlyphFont = Boolean(item.glyph) || !isAsciiWordMathLabel(item.label) || item.label === 'x²' || item.label === 'x₂';
        const fontCls = useMathGlyphFont ? ' math-glyph-btn' : (item.font === 'mono' ? ' font-mono' : '');
        btn.className = `math-btn ${item.style === 'greek' ? 'math-greek-btn' : 'math-op-btn'}${fontCls}`;
        const tooltip = item.titleKey ? t(item.titleKey) : item.snippet.replaceAll('#', '');
        btn.title = tooltip;
        if (item.glyph === 'underline' && item.label === 'U') {
            btn.innerHTML = '<span class="math-glyph-underline">U</span>';
        } else if (item.glyph === 'vec' && item.label === 'u') {
            btn.setAttribute('aria-label', tooltip);
            btn.innerHTML = '<span class="math-vec-glyph" aria-hidden="true"><span class="math-vec-arrow">→</span><span class="math-vec-letter">u</span></span>';
        } else {
            btn.textContent = item.label;
        }
        btn.addEventListener('mousedown', (e) => e.preventDefault());
        btn.addEventListener('click', () => {
            insertMathSnippet(item.snippet);
        });
        return btn;
    };

    const renderMathKeyboard = () => {
        if (!mathMainGridEl || !mathExtraPanelEl) return;
        mathMainGridEl.innerHTML = '';
        mathExtraPanelEl.innerHTML = '';

        const mainItems = mathShortcuts.filter((s) => s.group !== 'extra');
        const extraItems = mathShortcuts.filter((s) => s.group === 'extra');

        mainItems.forEach((item) => mathMainGridEl.appendChild(createMathKeyButton(item)));
        extraItems.forEach((item) => mathExtraPanelEl.appendChild(createMathKeyButton(item)));

        if (extraItems.length === 0) {
            mathExtraExpanded = false;
        } else {
            const toggleBtn = document.createElement('button');
            toggleBtn.type = 'button';
            toggleBtn.id = 'btn-toggle-extra-math';
            toggleBtn.className = 'math-btn math-delim-btn math-drawer-toggle-btn';
            toggleBtn.textContent = mathExtraExpanded ? t('mathLessBtn') : t('mathMoreBtn');
            toggleBtn.title = t('mathMoreTitle');
            toggleBtn.setAttribute('aria-expanded', mathExtraExpanded ? 'true' : 'false');
            toggleBtn.addEventListener('mousedown', (e) => e.preventDefault());
            toggleBtn.addEventListener('click', () => {
                mathExtraExpanded = !mathExtraExpanded;
                mathExtraPanelEl.classList.toggle('hidden', !mathExtraExpanded);
                mathExtraPanelEl.classList.toggle('flex', mathExtraExpanded);
                toggleBtn.textContent = mathExtraExpanded ? t('mathLessBtn') : t('mathMoreBtn');
                toggleBtn.setAttribute('aria-expanded', mathExtraExpanded ? 'true' : 'false');
            });
            mathMainGridEl.appendChild(toggleBtn);
        }

        mathExtraPanelEl.classList.toggle('hidden', !mathExtraExpanded || extraItems.length === 0);
        mathExtraPanelEl.classList.toggle('flex', mathExtraExpanded && extraItems.length > 0);
    };

    const syncMathEditorTabs = () => {
        const mainCount = draftMathShortcuts.filter((s) => s.group !== 'extra').length;
        const extraCount = draftMathShortcuts.filter((s) => s.group === 'extra').length;
        if (btnMathTabMain) {
            btnMathTabMain.classList.toggle('active', mathEditorTab === 'main');
            btnMathTabMain.textContent = `${t('mathTabMain')} (${mainCount})`;
        }
        if (btnMathTabExtra) {
            btnMathTabExtra.classList.toggle('active', mathEditorTab === 'extra');
            btnMathTabExtra.textContent = `${t('mathTabExtra')} (${extraCount})`;
        }
    };

    const renderMathShortcutsEditorRows = (focusDraftIdx = null) => {
        if (!mathShortcutsListEl) return;
        syncMathEditorTabs();
        mathShortcutsListEl.innerHTML = '';

        const visibleIndices = [];
        draftMathShortcuts.forEach((item, idx) => {
            if ((item.group === 'extra' ? 'extra' : 'main') === mathEditorTab) {
                visibleIndices.push(idx);
            }
        });

        if (visibleIndices.length === 0) {
            const empty = document.createElement('div');
            empty.className = 'text-xs text-gray-500 text-center py-6';
            empty.textContent = t('mathEditEmpty');
            mathShortcutsListEl.appendChild(empty);
            return;
        }

        visibleIndices.forEach((draftIdx, pos) => {
            const item = draftMathShortcuts[draftIdx];
            const row = document.createElement('div');
            row.className = 'shortcut-editor-row bg-theme-dark border border-theme-border rounded-lg p-1.5';

            const moveGroup = document.createElement('div');
            moveGroup.className = 'shortcut-move-group';

            const upBtn = document.createElement('button');
            upBtn.type = 'button';
            upBtn.className = 'prefix-btn shortcut-move-btn disabled:opacity-35 disabled:pointer-events-none';
            upBtn.textContent = '▲';
            upBtn.title = t('shortcutsMoveUp');
            upBtn.disabled = pos === 0;
            upBtn.addEventListener('click', () => {
                if (pos === 0) return;
                const prevDraftIdx = visibleIndices[pos - 1];
                const tmp = draftMathShortcuts[prevDraftIdx];
                draftMathShortcuts[prevDraftIdx] = draftMathShortcuts[draftIdx];
                draftMathShortcuts[draftIdx] = tmp;
                renderMathShortcutsEditorRows();
            });

            const downBtn = document.createElement('button');
            downBtn.type = 'button';
            downBtn.className = 'prefix-btn shortcut-move-btn disabled:opacity-35 disabled:pointer-events-none';
            downBtn.textContent = '▼';
            downBtn.title = t('shortcutsMoveDown');
            downBtn.disabled = pos === visibleIndices.length - 1;
            downBtn.addEventListener('click', () => {
                if (pos >= visibleIndices.length - 1) return;
                const nextDraftIdx = visibleIndices[pos + 1];
                const tmp = draftMathShortcuts[nextDraftIdx];
                draftMathShortcuts[nextDraftIdx] = draftMathShortcuts[draftIdx];
                draftMathShortcuts[draftIdx] = tmp;
                renderMathShortcutsEditorRows();
            });

            moveGroup.appendChild(upBtn);
            moveGroup.appendChild(downBtn);

            const labelInput = document.createElement('input');
            labelInput.type = 'text';
            labelInput.value = item.label;
            labelInput.placeholder = t('shortcutsLabelPlaceholder');
            labelInput.maxLength = 16;
            labelInput.autocomplete = 'off';
            labelInput.className = 'shortcut-label-input rounded px-2 py-1.5 text-xs';
            labelInput.addEventListener('input', (e) => {
                draftMathShortcuts[draftIdx].label = e.target.value;
                // Efface le glyph special si l'utilisateur change le texte
                if (draftMathShortcuts[draftIdx].glyph && e.target.value !== 'U' && e.target.value !== 'u') {
                    draftMathShortcuts[draftIdx].glyph = '';
                }
                draftMathShortcuts[draftIdx].titleKey = '';
                setMathShortcutsFeedback('');
            });

            const snippetInput = document.createElement('input');
            snippetInput.type = 'text';
            snippetInput.value = item.snippet;
            snippetInput.placeholder = t('mathLatexPlaceholder');
            snippetInput.autocomplete = 'off';
            snippetInput.autocorrect = 'off';
            snippetInput.autocapitalize = 'off';
            snippetInput.spellcheck = false;
            snippetInput.className = 'shortcut-text-input font-mono rounded px-2 py-1.5 text-xs';
            snippetInput.addEventListener('input', (e) => {
                draftMathShortcuts[draftIdx].snippet = e.target.value;
                draftMathShortcuts[draftIdx].titleKey = '';
                setMathShortcutsFeedback('');
            });

            const moveSecBtn = document.createElement('button');
            moveSecBtn.type = 'button';
            moveSecBtn.className = 'prefix-btn text-[10px] font-semibold px-1.5 py-1 w-16 justify-center shrink-0';
            moveSecBtn.textContent = mathEditorTab === 'main' ? t('mathMoveToExtra') : t('mathMoveToMain');
            moveSecBtn.title = mathEditorTab === 'main' ? t('mathMoveToExtraTitle') : t('mathMoveToMainTitle');
            moveSecBtn.addEventListener('click', () => {
                draftMathShortcuts[draftIdx].group = mathEditorTab === 'main' ? 'extra' : 'main';
                renderMathShortcutsEditorRows();
            });

            const delBtn = document.createElement('button');
            delBtn.type = 'button';
            delBtn.className = 'text-gray-400 hover:text-red-400 w-6 h-6 flex items-center justify-center rounded text-sm font-bold shrink-0';
            delBtn.title = t('shortcutsDelete');
            delBtn.textContent = '×';
            delBtn.addEventListener('click', () => {
                draftMathShortcuts.splice(draftIdx, 1);
                setMathShortcutsFeedback('');
                renderMathShortcutsEditorRows();
            });

            const insertStopBtn = document.createElement('button');
            insertStopBtn.type = 'button';
            insertStopBtn.className = 'prefix-btn math-insert-stop-btn font-mono text-[10px] font-bold px-1.5 py-1 shrink-0';
            insertStopBtn.textContent = '#';
            insertStopBtn.title = t('mathInsertStopTitle');
            insertStopBtn.setAttribute('aria-label', t('mathInsertStopTitle'));
            insertStopBtn.addEventListener('mousedown', (e) => e.preventDefault());
            insertStopBtn.addEventListener('click', () => {
                const start = typeof snippetInput.selectionStart === 'number' ? snippetInput.selectionStart : snippetInput.value.length;
                const end = typeof snippetInput.selectionEnd === 'number' ? snippetInput.selectionEnd : start;
                const val = snippetInput.value;
                snippetInput.value = val.slice(0, start) + '#' + val.slice(end);
                draftMathShortcuts[draftIdx].snippet = snippetInput.value;
                draftMathShortcuts[draftIdx].titleKey = '';
                setMathShortcutsFeedback('');
                snippetInput.focus();
                snippetInput.setSelectionRange(start + 1, start + 1);
            });

            row.appendChild(moveGroup);
            row.appendChild(labelInput);
            row.appendChild(snippetInput);
            row.appendChild(insertStopBtn);
            row.appendChild(moveSecBtn);
            row.appendChild(delBtn);
            mathShortcutsListEl.appendChild(row);

            if (focusDraftIdx === draftIdx) {
                requestAnimationFrame(() => {
                    labelInput.focus();
                    labelInput.scrollIntoView({ block: 'nearest' });
                });
            }
        });
    };

    const openMathShortcutsDialog = () => {
        if (!mathShortcutsDialog) return;
        draftMathShortcuts = cloneMathShortcuts(mathShortcuts);
        mathEditorTab = 'main';
        setMathShortcutsFeedback('');
        renderMathShortcutsEditorRows();
        AnkiApp.modalFocus?.trackNativeDialog(mathShortcutsDialog);
        if (typeof mathShortcutsDialog.showModal === 'function') {
            mathShortcutsDialog.showModal();
        } else {
            mathShortcutsDialog.setAttribute('open', '');
        }
    };

    const closeMathShortcutsDialog = () => {
        if (!mathShortcutsDialog) return;
        if (typeof mathShortcutsDialog.close === 'function' && mathShortcutsDialog.open) {
            mathShortcutsDialog.close();
        } else {
            mathShortcutsDialog.removeAttribute('open');
        }
    };

    const saveMathShortcutsFromDialog = () => {
        const cleaned = [];
        for (let i = 0; i < draftMathShortcuts.length; i++) {
            const item = draftMathShortcuts[i];
            const lbl = item.label.trim();
            const snip = item.snippet;
            if (!lbl && !snip.trim()) continue;
            if (!lbl || !snip.trim()) {
                mathEditorTab = item.group === 'extra' ? 'extra' : 'main';
                renderMathShortcutsEditorRows();
                setMathShortcutsFeedback(t('mathEditIncompleteErr', { num: i + 1 }));
                return;
            }
            cleaned.push({ ...item, label: lbl, snippet: snip });
        }

        mathShortcuts = cleaned;
        saveMathShortcuts(mathShortcuts);
        renderMathKeyboard();
        closeMathShortcutsDialog();
        utils.showMessage(t('mathEditSavedMsg'));
    };

    btnMathTabMain?.addEventListener('click', () => {
        mathEditorTab = 'main';
        renderMathShortcutsEditorRows();
    });
    btnMathTabExtra?.addEventListener('click', () => {
        mathEditorTab = 'extra';
        renderMathShortcutsEditorRows();
    });
    document.getElementById('btn-customize-math-shortcuts')?.addEventListener('click', openMathShortcutsDialog);
    document.getElementById('btn-close-math-shortcuts-dialog')?.addEventListener('click', closeMathShortcutsDialog);
    document.getElementById('btn-math-shortcuts-cancel')?.addEventListener('click', closeMathShortcutsDialog);
    document.getElementById('btn-math-shortcuts-save')?.addEventListener('click', saveMathShortcutsFromDialog);
    document.getElementById('btn-math-shortcuts-add')?.addEventListener('click', () => {
        setMathShortcutsFeedback('');
        draftMathShortcuts.push({ label: '', snippet: '', group: mathEditorTab, style: 'op', font: '', glyph: '', titleKey: '' });
        renderMathShortcutsEditorRows(draftMathShortcuts.length - 1);
    });
    document.getElementById('btn-math-shortcuts-reset')?.addEventListener('click', () => {
        setMathShortcutsFeedback('');
        draftMathShortcuts = cloneMathShortcuts(DEFAULT_MATH_SHORTCUTS);
        renderMathShortcutsEditorRows();
    });

    if (mathShortcutsDialog && !('closedBy' in HTMLDialogElement.prototype)) {
        const isOutsideMathDlg = (e) => {
            const r = mathShortcutsDialog.getBoundingClientRect();
            return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
        };
        let pressedOutsideMath = false;
        mathShortcutsDialog.addEventListener('pointerdown', (e) => { pressedOutsideMath = isOutsideMathDlg(e); });
        mathShortcutsDialog.addEventListener('pointerup', (e) => {
            if (pressedOutsideMath && isOutsideMathDlg(e)) closeMathShortcutsDialog();
            pressedOutsideMath = false;
        });
    }

    renderMathKeyboard();
    utils.setMathTarget(state.activeMathTarget || dom.frontInput, sideLabel((state.activeMathTarget === dom.backInput) ? 'verso' : 'recto'));

    // Gestion des captures d'images (image de base propre + calque SVG non destructif)
    const EDIT_PENCIL_SVG = '<svg class="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M15.232 5.232l3.536 3.536M4 20h4l10.5-10.5a2.121 2.121 0 00-3-3L5 17v3z"/></svg>';

    const createImageNode = (cap, target) => {
        const div = document.createElement('div');
        div.className = 'capture-thumb-card relative group w-full bg-white rounded border border-theme-border flex-shrink-0 p-1.5 flex items-center justify-center';

        const previewWrap = document.createElement('div');
        previewWrap.className = 'capture-preview-wrap relative inline-block max-w-full leading-none cursor-pointer';
        previewWrap.title = t('annotateImgTitle');
        previewWrap.onclick = () => {
            AnkiApp.annotator?.open(cap.id, target);
        };

        const img = document.createElement('img');
        img.src = cap.originalDataUrl || cap.dataUrl;
        img.className = 'block max-w-full w-auto h-auto max-h-[220px] object-contain';
        img.style.margin = '0';
        previewWrap.appendChild(img);

        const hasAnnotations = Array.isArray(cap.annotations) && cap.annotations.length > 0;
        if (hasAnnotations) {
            const mountOverlay = (w, h) => {
                previewWrap.querySelector('svg[data-ann-overlay="1"]')?.remove();
                const svgMarkup = utils.buildAnnotationSvg(cap.annotations, w, h);
                if (!svgMarkup) return;
                const holder = document.createElement('div');
                holder.innerHTML = svgMarkup;
                const svgEl = holder.firstElementChild;
                if (svgEl) {
                    svgEl.setAttribute('data-ann-overlay', '1');
                    previewWrap.appendChild(svgEl);
                }
            };

            if (cap.naturalWidth > 0 && cap.naturalHeight > 0) {
                mountOverlay(cap.naturalWidth, cap.naturalHeight);
            }
            img.addEventListener('load', () => {
                const nw = img.naturalWidth || 0;
                const nh = img.naturalHeight || 0;
                if (nw > 0 && nh > 0 && (cap.naturalWidth !== nw || cap.naturalHeight !== nh)) {
                    cap.naturalWidth = nw;
                    cap.naturalHeight = nh;
                    mountOverlay(nw, nh);
                } else if (!previewWrap.querySelector('svg[data-ann-overlay="1"]') && nw > 0 && nh > 0) {
                    mountOverlay(nw, nh);
                }
            }, { once: true });
        } else {
            img.addEventListener('load', () => {
                if (img.naturalWidth > 0 && !cap.naturalWidth) cap.naturalWidth = img.naturalWidth;
                if (img.naturalHeight > 0 && !cap.naturalHeight) cap.naturalHeight = img.naturalHeight;
            }, { once: true });
        }

        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.innerHTML = EDIT_PENCIL_SVG;
        editBtn.title = t('annotateBtnTitle');
        editBtn.setAttribute('aria-label', t('annotateBtnTitle'));
        editBtn.className = 'capture-edit-btn absolute top-1.5 right-7 bg-theme-dark/90 hover:bg-theme-accent hover:text-black text-white border border-theme-border w-5 h-5 flex items-center justify-center rounded-full opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity shadow';
        editBtn.onclick = (e) => {
            e.stopPropagation();
            AnkiApp.annotator?.open(cap.id, target);
        };

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.innerHTML = '×';
        delBtn.title = t('deleteCaptureTitle');
        delBtn.setAttribute('aria-label', t('deleteCaptureTitle'));
        delBtn.className = 'capture-del-btn absolute top-1.5 right-1.5 bg-red-500 hover:bg-red-600 text-white w-5 h-5 flex items-center justify-center rounded-full text-xs font-bold opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity shadow';
        delBtn.onclick = (e) => {
            e.stopPropagation();
            AnkiApp.undo.push(t('undoDeleteCapture', { side: sideLabel(target) }));
            state.captures[target] = state.captures[target].filter(c => c.id !== cap.id);
            renderCaptures();
        };

        div.appendChild(previewWrap);
        if (hasAnnotations) {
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
            dom.rectoContainer.innerHTML = `<div class="capture-dropzone-empty flex flex-col items-center justify-center gap-1.5 text-xs text-center p-3 m-auto pointer-events-none">${CROP_VIEWFINDER_SVG}<span>${utils.escapeHtml(t('readyForCapture'))}</span></div>`;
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

    const addCaptureDataUrl = (dataUrl, dims = null, options = {}) => {
        if (
            typeof options.expectedDraftGeneration === 'number' &&
            options.expectedDraftGeneration !== state.draftGeneration
        ) {
            return;
        }
        const targetSide = options.targetSide === 'recto' || options.targetSide === 'verso'
            ? options.targetSide
            : state.targetCapture;
        AnkiApp.undo.push(t('undoAddCapture', { side: sideLabel(targetSide) }));
        const id = Date.now().toString() + Math.random().toString(36).slice(2, 6);

        state.captures[targetSide].push({
            id,
            dataUrl,
            originalDataUrl: null,
            annotations: [],
            naturalWidth: Number(dims?.width) > 0 ? Math.round(Number(dims.width)) : 0,
            naturalHeight: Number(dims?.height) > 0 ? Math.round(Number(dims.height)) : 0
        });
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
    const MAX_PASTE_IMAGE_BYTES = 64 * 1024 * 1024;
    const ALLOWED_PASTE_IMAGE_MIMES = new Set([
        'image/png',
        'image/jpeg',
        'image/jpg',
        'image/webp',
        'image/gif',
        'image/bmp',
        'image/avif'
    ]);

    document.addEventListener('paste', (e) => {
        const items = e.clipboardData?.items;
        if (!items) return;
        let hasImage = false;
        for (const item of items) {
            if (item.type.startsWith('image/')) {
                hasImage = true;
                e.preventDefault();
                if (!ALLOWED_PASTE_IMAGE_MIMES.has(item.type.toLowerCase())) {
                    utils.showMessage(t('pasteUnsupportedImgErr'), true);
                    break;
                }
                const blob = item.getAsFile();
                if (!blob || blob.size > MAX_PASTE_IMAGE_BYTES) {
                    utils.showMessage(t('pasteUnsupportedImgErr'), true);
                    break;
                }
                if (AnkiApp.webpTool?.isActive?.()) {
                    AnkiApp.webpTool.addImageBlob(blob, 'clipboard');
                    break;
                }
                const capturedSide = state.targetCapture;
                const capturedGen = state.draftGeneration;
                const reader = new FileReader();
                reader.onload = async (ev) => {
                    const compressed = await utils.compressImageDataUrl(ev.target.result, { rejectOnError: true });
                    if (!compressed) {
                        utils.showMessage(t('pasteUnsupportedImgErr'), true);
                        return;
                    }
                    addCaptureDataUrl(compressed, null, {
                        targetSide: capturedSide,
                        expectedDraftGeneration: capturedGen
                    });
                };
                reader.readAsDataURL(blob);
                break;
            }
        }
        if (!hasImage && (e.target === dom.frontInput || e.target === dom.backInput)) {
            AnkiApp.undo.push(e.target === dom.frontInput ? t('undoPasteFront') : t('undoPasteBack'));
        }
    });

    document.querySelectorAll('#math-env-bar button[data-math-open]').forEach((btn) => {
        btn.addEventListener('mousedown', (e) => e.preventDefault());
        btn.addEventListener('click', () => {
            insertMath(btn.dataset.mathOpen || '', btn.dataset.mathClose || '');
        });
    });

    window.insertMath = insertMath;
    window.insertPrefix = insertPrefix;
    window.focusCardField = focusCardField;

    // --- Gestion des tags & tags favoris (accès rapide) ---
    const SAVED_TAGS_KEY = 'anki_saved_tags_v1';
    const KEEP_TAGS_KEY = 'anki_keep_tags_v1';
    const tagsInputEl = document.getElementById('card-tags-input');
    const activeTagsListEl = document.getElementById('active-tags-list');
    const savedTagsWrapperEl = document.getElementById('saved-tags-wrapper');
    const savedTagsListEl = document.getElementById('saved-tags-list');
    const btnSaveTagEl = document.getElementById('btn-save-tag');
    const btnTagsStickyEl = document.getElementById('btn-tags-sticky');
    const ankiTagsDatalistEl = document.getElementById('anki-tags-datalist');

    const syncSavedTagsFromStorage = () => {
        try {
            const raw = localStorage.getItem(SAVED_TAGS_KEY);
            if (raw === null) return;
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) {
                state.savedTags = utils.parseTags(parsed);
            }
        } catch {}
    };

    const saveSavedTagsToStorage = () => {
        try { localStorage.setItem(SAVED_TAGS_KEY, JSON.stringify(state.savedTags)); } catch {}
    };

    window.addEventListener('anki-saved-tags-changed', () => {
        renderTagsUI();
    });

    const tagsContentEl = document.getElementById('tags-content');
    const tagsHeaderSummaryEl = document.getElementById('tags-header-summary');
    const tagsCollapsedKeepIconEl = document.getElementById('tags-collapsed-keep-icon');

    const syncTagsHeaderSummary = () => {
        if (!tagsHeaderSummaryEl) return;
        const isCollapsed = tagsContentEl ? tagsContentEl.classList.contains('hidden') : false;
        const active = utils.parseTags(state.activeTags || []);
        const keepOn = Boolean(state.keepTags);

        if (tagsCollapsedKeepIconEl) {
            const showIcon = isCollapsed && keepOn && active.length > 0;
            tagsCollapsedKeepIconEl.classList.toggle('hidden', !showIcon);
        }

        if (!isCollapsed || active.length === 0) {
            tagsHeaderSummaryEl.innerHTML = '';
            tagsHeaderSummaryEl.classList.add('hidden');
            tagsHeaderSummaryEl.classList.remove('flex');
            return;
        }

        tagsHeaderSummaryEl.innerHTML = '';
        if (active.length <= 2) {
            active.forEach((tag) => {
                const pill = document.createElement('span');
                pill.className = 'tags-summary-pill';
                pill.textContent = tag;
                pill.title = tag;
                tagsHeaderSummaryEl.appendChild(pill);
            });
        } else {
            const countEl = document.createElement('span');
            countEl.className = 'tags-summary-count';
            countEl.textContent = keepOn
                ? t('tagsSummaryKept', { count: active.length })
                : t('tagsSummaryCount', { count: active.length });
            tagsHeaderSummaryEl.appendChild(countEl);
        }
        tagsHeaderSummaryEl.classList.remove('hidden');
        tagsHeaderSummaryEl.classList.add('flex');
    };

    const syncKeepTagsBtn = () => {
        if (!btnTagsStickyEl) return;
        const on = Boolean(state.keepTags);
        btnTagsStickyEl.classList.toggle('active', on);
        btnTagsStickyEl.setAttribute('aria-pressed', on ? 'true' : 'false');
        syncTagsHeaderSummary();
    };

    const setKeepTags = (on) => {
        state.keepTags = Boolean(on);
        try { localStorage.setItem(KEEP_TAGS_KEY, state.keepTags ? '1' : '0'); } catch {}
        syncKeepTagsBtn();
        AnkiApp.cloudSync?.markPrefsDirty?.();
    };

    const renderTagsUI = () => {
        if (activeTagsListEl) {
            activeTagsListEl.innerHTML = '';
            (state.activeTags || []).forEach((tag) => {
                const chip = document.createElement('span');
                chip.className = 'tag-chip';

                const label = document.createElement('span');
                label.className = 'truncate max-w-[140px]';
                label.textContent = tag;

                const rm = document.createElement('button');
                rm.type = 'button';
                rm.className = 'tag-chip-remove';
                rm.title = t('removeTagTitle', { tag });
                rm.textContent = '×';
                rm.addEventListener('click', (e) => {
                    e.stopPropagation();
                    AnkiApp.undo?.push?.(t('undoTagsChange'));
                    state.activeTags = state.activeTags.filter((x) => x.toLowerCase() !== tag.toLowerCase());
                    renderTagsUI();
                    saveDraft();
                });

                chip.appendChild(label);
                chip.appendChild(rm);
                activeTagsListEl.appendChild(chip);
            });
        }

        if (savedTagsListEl) {
            savedTagsListEl.innerHTML = '';
            const list = state.savedTags || [];
            if (savedTagsWrapperEl) {
                savedTagsWrapperEl.classList.toggle('hidden', list.length === 0);
                savedTagsWrapperEl.classList.toggle('flex', list.length > 0);
            }
            const activeLower = new Set((state.activeTags || []).map((x) => x.toLowerCase()));
            list.forEach((tag) => {
                const isActive = activeLower.has(tag.toLowerCase());
                const pill = document.createElement('span');
                pill.className = `saved-tag-pill ${isActive ? 'is-active' : ''}`;

                const toggleBtn = document.createElement('button');
                toggleBtn.type = 'button';
                toggleBtn.className = 'saved-tag-toggle';
                toggleBtn.textContent = tag;
                toggleBtn.title = isActive ? t('savedTagActiveTitle', { tag }) : t('savedTagToggleTitle', { tag });
                toggleBtn.addEventListener('click', () => {
                    AnkiApp.undo?.push?.(t('undoTagsChange'));
                    if (isActive) {
                        state.activeTags = state.activeTags.filter((x) => x.toLowerCase() !== tag.toLowerCase());
                    } else {
                        state.activeTags = utils.parseTags([...state.activeTags, tag]);
                    }
                    renderTagsUI();
                    saveDraft();
                });

                const delBtn = document.createElement('button');
                delBtn.type = 'button';
                delBtn.className = 'saved-tag-delete';
                delBtn.textContent = '×';
                delBtn.title = t('unsaveTagTitle', { tag });
                delBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    syncSavedTagsFromStorage();
                    state.savedTags = state.savedTags.filter((x) => x.toLowerCase() !== tag.toLowerCase());
                    saveSavedTagsToStorage();
                    AnkiApp.cloudSync?.recordTombstone?.('savedTags', tag.toLowerCase());
                    AnkiApp.cloudSync?.schedulePush?.();
                    renderTagsUI();
                });

                pill.appendChild(toggleBtn);
                pill.appendChild(delBtn);
                savedTagsListEl.appendChild(pill);
            });
        }

        syncKeepTagsBtn();
    };

    const addActiveTagsFromRaw = (raw, { pushUndo = false } = {}) => {
        const parsed = utils.parseTags(raw);
        if (parsed.length === 0) return false;
        const merged = utils.parseTags([...(state.activeTags || []), ...parsed]);
        const changed = merged.length !== (state.activeTags || []).length;
        if (!changed) return false;
        if (pushUndo) AnkiApp.undo?.push?.(t('undoTagsChange'));
        state.activeTags = merged;
        renderTagsUI();
        saveDraft();
        return true;
    };

    const commitPendingTagInput = ({ pushUndo = false } = {}) => {
        if (!tagsInputEl) return false;
        const raw = tagsInputEl.value;
        if (!raw || !raw.trim()) {
            tagsInputEl.value = '';
            return false;
        }
        tagsInputEl.value = '';
        return addActiveTagsFromRaw(raw, { pushUndo });
    };

    const setActiveTags = (list, { pushUndo = false, save = true } = {}) => {
        const clean = utils.parseTags(list || []);
        if (pushUndo) AnkiApp.undo?.push?.(t('undoTagsChange'));
        state.activeTags = clean;
        if (tagsInputEl) tagsInputEl.value = '';
        renderTagsUI();
        if (save) saveDraft();
    };

    const getActiveTags = () => {
        commitPendingTagInput({ pushUndo: false });
        return utils.parseTags(state.activeTags || []);
    };

    const clearActiveTagsIfNotSticky = () => {
        if (tagsInputEl) tagsInputEl.value = '';
        if (!state.keepTags) {
            state.activeTags = [];
            renderTagsUI();
        }
    };

    const getSavedTags = () => utils.parseTags(state.savedTags || []);

    const setSavedTags = (list) => {
        state.savedTags = utils.parseTags(list || []).slice(0, 1000).map((tag) => tag.slice(0, 100));
        saveSavedTagsToStorage();
        renderTagsUI();
    };

    const setAnkiTagsAutocomplete = (list) => {
        const clean = utils.parseTags(list || []);
        state.ankiTags = clean;
        if (!ankiTagsDatalistEl) return;
        ankiTagsDatalistEl.innerHTML = '';
        clean.forEach((tag) => {
            const opt = document.createElement('option');
            opt.value = tag;
            ankiTagsDatalistEl.appendChild(opt);
        });
    };

    tagsInputEl?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ',' || e.key === ' ') {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) return;
            if (tagsInputEl.value.trim()) {
                e.preventDefault();
                commitPendingTagInput({ pushUndo: true });
            } else if (e.key === ',' || e.key === ' ') {
                e.preventDefault();
            }
        } else if (e.key === 'Backspace' && tagsInputEl.value === '' && state.activeTags.length > 0) {
            AnkiApp.undo?.push?.(t('undoTagsChange'));
            state.activeTags = state.activeTags.slice(0, -1);
            renderTagsUI();
            saveDraft();
        }
    });

    tagsInputEl?.addEventListener('blur', () => {
        if (tagsInputEl.value.trim()) {
            commitPendingTagInput({ pushUndo: true });
        }
    });

    btnSaveTagEl?.addEventListener('click', () => {
        const typedRaw = tagsInputEl?.value || '';
        const typed = utils.parseTags(typedRaw);
        if (typed.length > 0) {
            tagsInputEl.value = '';
            addActiveTagsFromRaw(typed, { pushUndo: false });
        }
        const toSave = typed.length > 0 ? typed : (state.activeTags || []);
        if (toSave.length === 0) {
            tagsInputEl?.focus();
            utils.showMessage(t('tagSaveEmptyHint'), true);
            return;
        }
        syncSavedTagsFromStorage();
        const prevLen = state.savedTags.length;
        state.savedTags = utils.parseTags([...state.savedTags, ...toSave]);
        saveSavedTagsToStorage();
        toSave.forEach((tag) => AnkiApp.cloudSync?.clearTombstone?.('savedTags', tag.toLowerCase()));
        AnkiApp.cloudSync?.schedulePush?.();
        renderTagsUI();
        utils.showMessage(state.savedTags.length > prevLen ? t('tagSavedMsg') : t('tagAlreadySavedMsg'));
    });

    btnTagsStickyEl?.addEventListener('click', () => {
        setKeepTags(!state.keepTags);
        utils.showMessage(t(state.keepTags ? 'tagsKeepOnMsg' : 'tagsKeepOffMsg'));
    });

    // --- Sélecteur de qualité de capture (Compact / Standard / Haute) ---
    const captureQualityBtns = Array.from(document.querySelectorAll('[data-capture-quality]'));
    const qualitySummaryLabelEl = document.getElementById('quality-summary-label');
    const qualityHintEl = document.getElementById('capture-quality-hint');
    const QUALITY_META = {
        compact: { labelKey: 'qualityCompact', hintKey: 'qualityHintCompact' },
        standard: { labelKey: 'qualityStandard', hintKey: 'qualityHintStandard' },
        high: { labelKey: 'qualityHigh', hintKey: 'qualityHintHigh' }
    };
    const syncCaptureQualityUI = () => {
        const current = QUALITY_META[state.captureQuality] ? state.captureQuality : 'standard';
        captureQualityBtns.forEach((btn) => {
            const active = btn.dataset.captureQuality === current;
            btn.classList.toggle('active', active);
            btn.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
        if (qualitySummaryLabelEl) {
            qualitySummaryLabelEl.textContent = t(QUALITY_META[current].labelKey);
        }
        if (qualityHintEl) {
            qualityHintEl.textContent = t(QUALITY_META[current].hintKey);
        }
    };
    captureQualityBtns.forEach((btn) => {
        btn.addEventListener('click', () => {
            const key = btn.dataset.captureQuality;
            utils.setCaptureQuality(key);
        });
    });
    window.addEventListener('anki-capture-quality-changed', syncCaptureQualityUI);
    syncCaptureQualityUI();

    // Sauvegarde automatique du brouillon texte (protège contre le rechargement d'onglet sur iPad)
    const DRAFT_STORAGE_KEY = 'anki_creator_draft_v1';
    const DRAFT_TAB_ID = (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function')
        ? crypto.randomUUID()
        : `tab_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    let draftSaveTimer = null;

    const persistDraftNow = () => {
        try {
            const payload = {
                ownerTabId: DRAFT_TAB_ID,
                front: dom.frontInput.value,
                back: dom.backInput.value,
                targetCapture: state.targetCapture,
                tags: [...(state.activeTags || [])],
                updatedAt: Date.now()
            };
            if (!payload.front && !payload.back && payload.tags.length === 0) {
                const existingRaw = localStorage.getItem(DRAFT_STORAGE_KEY);
                if (existingRaw) {
                    const existing = JSON.parse(existingRaw);
                    if (existing?.ownerTabId && existing.ownerTabId !== DRAFT_TAB_ID) return;
                }
                localStorage.removeItem(DRAFT_STORAGE_KEY);
                AnkiApp.cloudSync?.recordTombstone?.('drafts', 'active');
                AnkiApp.cloudSync?.schedulePush?.();
            } else {
                localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(payload));
                AnkiApp.cloudSync?.clearTombstone?.('drafts', 'active');
                AnkiApp.cloudSync?.schedulePush?.();
            }
        } catch {}
    };

    const saveDraft = () => {
        clearTimeout(draftSaveTimer);
        draftSaveTimer = setTimeout(() => {
            draftSaveTimer = null;
            persistDraftNow();
        }, 250);
    };

    const flushDraftSave = () => {
        if (!draftSaveTimer) return;
        clearTimeout(draftSaveTimer);
        draftSaveTimer = null;
        persistDraftNow();
    };

    const clearDraft = () => {
        clearTimeout(draftSaveTimer);
        try {
            const existingRaw = localStorage.getItem(DRAFT_STORAGE_KEY);
            if (existingRaw) {
                const existing = JSON.parse(existingRaw);
                if (existing?.ownerTabId && existing.ownerTabId !== DRAFT_TAB_ID) {
                    return;
                }
            }
            if (state.keepTags && (state.activeTags || []).length > 0) {
                localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify({
                    ownerTabId: DRAFT_TAB_ID,
                    front: '',
                    back: '',
                    targetCapture: state.targetCapture,
                    tags: [...state.activeTags],
                    updatedAt: Date.now()
                }));
                AnkiApp.cloudSync?.clearTombstone?.('drafts', 'active');
                AnkiApp.cloudSync?.schedulePush?.();
            } else {
                localStorage.removeItem(DRAFT_STORAGE_KEY);
                AnkiApp.cloudSync?.recordTombstone?.('drafts', 'active');
                AnkiApp.cloudSync?.schedulePush?.();
            }
        } catch {}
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
            if (Array.isArray(saved.tags) && saved.tags.length > 0) {
                state.activeTags = utils.parseTags(saved.tags);
            }
            if (saved.targetCapture === 'recto') {
                dom.btnTargetRecto.click();
            }
        } catch {}
    };

    dom.frontInput.addEventListener('input', saveDraft);
    dom.backInput.addEventListener('input', saveDraft);
    restoreDraft();
    renderTagsUI();
    updateMathEnvState();
    syncMathEnvHintUI();

    window.addEventListener('anki-lang-changed', () => {
        if (!hasCustomShortcutsSaved()) {
            rectoShortcuts = cloneShortcuts(getDefaultRectoShortcuts());
        }
        renderRectoPrefixesBar();
        renderMathKeyboard();
        renderCaptures();
        renderTagsUI();
        syncCaptureQualityUI();
        const activeTarget = state.activeMathTarget || dom.frontInput;
        utils.setMathTarget(activeTarget, sideLabel(activeTarget === dom.backInput ? 'verso' : 'recto'));
        updateMathEnvState();
        syncMathEnvHintUI();
    });

    const setRectoShortcuts = (list) => {
        if (!Array.isArray(list)) return;
        const cleaned = list
            .slice(0, 200)
            .filter((item) => item && typeof item.label === 'string' && typeof item.text === 'string' && item.label.trim() && item.text.trim())
            .map((item) => ({ label: item.label.trim().slice(0, 64), text: item.text.slice(0, 1000) }));
        if (list.length > 0 && cleaned.length === 0) return;
        rectoShortcuts = cleaned;
        saveRectoShortcuts(rectoShortcuts);
        renderRectoPrefixesBar();
    };

    const VALID_MATH_FONTS = new Set(['math', 'mono', 'serif']);
    const VALID_MATH_GLYPHS = new Set(['frac', 'vec', 'bar', 'hat', 'dot', 'ddot', 'sqrt', 'nsqrt', 'int', 'sum', 'lim', 'mat2', 'sys']);
    const VALID_TITLE_KEY_RE = /^math[A-Za-z0-9]+Title$/;

    const setMathShortcuts = (list) => {
        if (!Array.isArray(list)) return;
        const cleaned = list
            .slice(0, 200)
            .filter((s) => s && typeof s.label === 'string' && typeof s.snippet === 'string' && s.label.trim() && s.snippet.trim())
            .map((s) => ({
                label: s.label.trim().slice(0, 64),
                snippet: s.snippet.slice(0, 1000),
                group: s.group === 'extra' ? 'extra' : 'main',
                style: s.style === 'greek' ? 'greek' : 'op',
                font: typeof s.font === 'string' && VALID_MATH_FONTS.has(s.font) ? s.font : '',
                glyph: typeof s.glyph === 'string' && VALID_MATH_GLYPHS.has(s.glyph) ? s.glyph : '',
                titleKey: typeof s.titleKey === 'string' && VALID_TITLE_KEY_RE.test(s.titleKey) ? s.titleKey : ''
            }));
        if (list.length > 0 && cleaned.length === 0) return;
        mathShortcuts = cleaned;
        saveMathShortcuts(mathShortcuts);
        renderMathKeyboard();
    };

    AnkiApp.editor = {
        getDefaultRectoShortcuts,
        getRectoShortcuts: () => cloneShortcuts(rectoShortcuts),
        setRectoShortcuts,
        getMathShortcuts: () => cloneMathShortcuts(mathShortcuts),
        setMathShortcuts,
        setQuickEditMode,
        openShortcutsDialog,
        openMathShortcutsDialog,
        focusCardField,
        insertPrefix,
        renderCaptures,
        addCaptureDataUrl,
        updateMathEnvState,
        syncMathEnvHintUI,
        setHideMathEnvHint,
        saveDraft,
        flushDraftSave,
        clearDraft,
        getActiveTags,
        setActiveTags,
        commitPendingTagInput,
        clearActiveTagsIfNotSticky,
        getSavedTags,
        setSavedTags,
        setKeepTags,
        setAnkiTagsAutocomplete,
        renderTagsUI,
        syncTagsHeaderSummary
    };
})();
