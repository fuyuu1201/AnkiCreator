(() => {
    const { state, dom, utils, i18n } = AnkiApp;
    const t = (k, v) => (i18n ? i18n.t(k, v) : k);

    try {
        const savedModel = localStorage.getItem('anki_last_model');
        if (savedModel) {
            dom.modelInput.value = savedModel;
        } else if (i18n) {
            dom.modelInput.value = t('defaultModelName');
        }
    } catch {}

    const normalizeStr = (str) => str.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const formatDeckDisplay = (fullName) => fullName.split('::').pop();

    const selectDeck = (deckName) => {
        dom.deckHiddenInput.value = deckName;
        dom.deckSearchInput.value = formatDeckDisplay(deckName);
        dom.deckSearchInput.title = deckName;
        if (state.appMode !== 'apkg') utils.updateActiveDeckBadge(deckName);
        try { localStorage.setItem('anki_last_deck', deckName); } catch {}
        closeDeckDropdown();
    };

    const closeDeckDropdown = () => {
        dom.deckDropdown.classList.add('hidden');
        state.highlightedDeckIndex = -1;
        if (dom.deckHiddenInput.value) {
            dom.deckSearchInput.value = formatDeckDisplay(dom.deckHiddenInput.value);
        }
    };

    const scrollHighlightedDeckIntoView = () => {
        if (state.highlightedDeckIndex < 0) return;
        const activeItem = dom.deckListEl.querySelector(`[data-index="${state.highlightedDeckIndex}"]`);
        if (activeItem) activeItem.scrollIntoView({ block: 'nearest' });
    };

    const updateDeckHighlight = () => {
        Array.from(dom.deckListEl.children).forEach((el, idx) => {
            const active = idx === state.highlightedDeckIndex;
            el.classList.toggle('deck-active', active);
            el.classList.toggle('text-white', active);
            el.classList.toggle('text-theme-text', !active);
        });
        scrollHighlightedDeckIntoView();
    };

    const renderDeckList = (query = '') => {
        const normQuery = normalizeStr(query);
        state.filteredDecks = normQuery
            ? state.ankiDecks.filter(d => normalizeStr(d).includes(normQuery))
            : [...state.ankiDecks];

        dom.deckListEl.innerHTML = '';
        state.highlightedDeckIndex = state.filteredDecks.indexOf(dom.deckHiddenInput.value);
        if (state.highlightedDeckIndex === -1 && state.filteredDecks.length > 0) state.highlightedDeckIndex = 0;

        if (state.filteredDecks.length === 0) {
            dom.deckListEl.innerHTML = `<div class="p-3 text-xs text-gray-500 text-center">${utils.escapeHtml(t('noDecksFound'))}</div>`;
        } else {
            state.filteredDecks.forEach((fullName, idx) => {
                const parts = fullName.split('::');
                const leaf = parts[parts.length - 1];
                const parentPath = parts.slice(0, -1).join(' › ');
                const isSelected = fullName === dom.deckHiddenInput.value;
                const isHighlighted = idx === state.highlightedDeckIndex;

                const item = document.createElement('button');
                item.type = 'button';
                item.dataset.index = idx;
                item.className = `w-full text-left px-2.5 py-1.5 text-xs transition-colors flex flex-col gap-0.5 ${
                    isHighlighted ? 'deck-active text-white' : 'hover:bg-theme-panel text-theme-text'
                }`;

                const safeLeaf = utils.escapeHtml(leaf);
                const safeParent = utils.escapeHtml(parentPath);
                const checkSvg = '<svg class="w-3 h-3 text-theme-accent shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7"/></svg>';
                if (normQuery) {
                    item.innerHTML = `
                        <div class="flex items-center justify-between gap-1">
                            <span class="font-medium truncate">${safeLeaf}</span>
                            ${isSelected ? checkSvg : ''}
                        </div>
                        ${safeParent ? `<span class="text-[10px] text-gray-500 truncate">${safeParent}</span>` : ''}
                    `;
                } else {
                    const depth = parts.length - 1;
                    const indent = Math.min(Math.max(0, depth - 1), 12);
                    const prefix = depth > 0 ? `<span class="text-gray-500 mr-1">${'&nbsp;&nbsp;'.repeat(indent)}↳</span>` : '';
                    item.innerHTML = `
                        <div class="flex items-center justify-between gap-1">
                            <span class="truncate ${depth === 0 ? 'font-semibold text-white' : ''}">${prefix}${safeLeaf}</span>
                            ${isSelected ? checkSvg : ''}
                        </div>
                    `;
                }

                item.addEventListener('mousedown', (e) => e.preventDefault());
                item.addEventListener('click', () => selectDeck(fullName));
                dom.deckListEl.appendChild(item);
            });
        }

        dom.deckCountEl.firstElementChild.textContent = t('deckRatioCount', {
            filtered: state.filteredDecks.length,
            total: state.ankiDecks.length,
            s: i18n ? i18n.plural(state.ankiDecks.length) : (state.ankiDecks.length > 1 ? 's' : '')
        });
        scrollHighlightedDeckIntoView();
    };

    const openDeckDropdown = (showAll = false) => {
        renderDeckList(showAll ? '' : dom.deckSearchInput.value.trim());
        dom.deckDropdown.classList.remove('hidden');
    };

    dom.deckSearchInput.addEventListener('focus', () => { dom.deckSearchInput.select(); openDeckDropdown(true); });
    dom.deckSearchInput.addEventListener('input', () => openDeckDropdown(false));
    dom.deckSearchInput.addEventListener('keydown', (e) => {
        if (dom.deckDropdown.classList.contains('hidden')) {
            if (e.key === 'ArrowDown' || e.key === 'Enter') { e.preventDefault(); openDeckDropdown(true); }
            return;
        }
        if (e.key === 'ArrowDown' && state.filteredDecks.length > 0) {
            e.preventDefault();
            state.highlightedDeckIndex = (state.highlightedDeckIndex + 1) % state.filteredDecks.length;
            updateDeckHighlight();
        } else if (e.key === 'ArrowUp' && state.filteredDecks.length > 0) {
            e.preventDefault();
            state.highlightedDeckIndex = (state.highlightedDeckIndex - 1 + state.filteredDecks.length) % state.filteredDecks.length;
            updateDeckHighlight();
        } else if (e.key === 'Enter') {
            e.preventDefault();
            e.stopPropagation();
            if (state.highlightedDeckIndex >= 0 && state.filteredDecks[state.highlightedDeckIndex]) {
                selectDeck(state.filteredDecks[state.highlightedDeckIndex]);
            }
        } else if (e.key === 'Escape') {
            e.preventDefault();
            closeDeckDropdown();
            dom.deckSearchInput.blur();
        }
    });

    document.getElementById('btn-deck-dropdown').addEventListener('mousedown', (e) => {
        e.preventDefault();
        if (dom.deckDropdown.classList.contains('hidden')) dom.deckSearchInput.focus();
        else { closeDeckDropdown(); dom.deckSearchInput.blur(); }
    });

    document.addEventListener('pointerdown', (e) => {
        const wrapper = document.getElementById('deck-picker-wrapper');
        if (wrapper && !wrapper.contains(e.target) && !dom.deckDropdown.classList.contains('hidden')) {
            closeDeckDropdown();
        }
    });

    const ANKI_API_KEY_STORAGE_KEY = 'anki_connect_api_key_v1';

    const getApiKey = () => {
        try {
            const val = localStorage.getItem(ANKI_API_KEY_STORAGE_KEY);
            return typeof val === 'string' ? val.trim() : '';
        } catch {
            return '';
        }
    };

    const setApiKey = (rawVal) => {
        const clean = String(rawVal ?? '').trim();
        try {
            if (clean) localStorage.setItem(ANKI_API_KEY_STORAGE_KEY, clean);
            else localStorage.removeItem(ANKI_API_KEY_STORAGE_KEY);
        } catch {}
        return clean;
    };

    const apiKeyInputEl = document.getElementById('anki-api-key-input');
    if (apiKeyInputEl) {
        apiKeyInputEl.value = getApiKey();
        apiKeyInputEl.addEventListener('input', (e) => {
            setApiKey(e.target.value);
        });
        apiKeyInputEl.addEventListener('change', () => {
            if (state.appMode === 'direct') checkAnki();
        });
    }

    // API AnkiConnect
    const apiCall = async (action, params = {}, timeoutMs = 8000) => {
        // Protection anti-clickjacking : refuse les appels AnkiConnect si l'app est intégrée dans une iframe
        let isFramed = false;
        try {
            isFramed = window.self !== window.top;
        } catch {
            isFramed = true;
        }
        if (isFramed) {
            throw new Error('AnkiConnect is disabled inside an embedded frame.');
        }

        const controller = 'AbortController' in window ? new AbortController() : null;
        const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
        try {
            const payload = { action, version: 6, params };
            const apiKey = getApiKey();
            if (apiKey) payload.key = apiKey;

            let res;
            try {
                res = await fetch('http://127.0.0.1:8765', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload),
                    signal: controller ? controller.signal : undefined
                });
            } catch (networkErr) {
                const isTimeout = networkErr?.name === 'AbortError';
                const err = new Error(networkErr?.message || (isTimeout ? 'AnkiConnect timeout' : 'AnkiConnect unreachable'));
                if (isTimeout) err.isAnkiConnectTimeout = true;
                else err.isAnkiConnectUnreachable = true;
                throw err;
            }
            if (!res.ok) {
                throw new Error(`AnkiConnect HTTP ${res.status}`);
            }
            const result = await res.json();
            if (!result || typeof result !== 'object') {
                throw new Error('Invalid AnkiConnect response');
            }
            if (result.error) throw new Error(result.error);
            return result.result;
        } finally {
            if (timer) clearTimeout(timer);
        }
    };

    const showAnkiConnectUnreachableError = () => {
        utils.showMessage(t('ankiConnectUnreachableHtml'), true, {
            html: true,
            durationMs: 15000,
            ankiError: true,
            plainText: t('ankiConnectUnreachablePlain')
        });
        const switchBtn = dom.msgBox?.querySelector('#btn-err-switch-apkg');
        if (switchBtn) {
            switchBtn.addEventListener('click', () => {
                AnkiApp.exporter?.setMode('apkg');
                utils.showMessage(t('switchedToApkgMsg'));
            }, { once: true });
        }
    };

    const formatAnkiError = (err, { model = '', deck = '' } = {}) => {
        const raw = String(err?.message || err || '');
        const lower = raw.toLowerCase();
        if (lower.includes('api key')) {
            return t('ankiInvalidApiKeyErr');
        }
        if (lower.includes('model was not found')) {
            return t('ankiModelNotFoundErr', { model: model || raw });
        }
        if (lower.includes('duplicate')) {
            return t('ankiDuplicateErr');
        }
        if (lower.includes('deck was not found')) {
            return t('ankiDeckNotFoundErr', { deck: deck || raw });
        }
        return t('genericError', { msg: raw });
    };

    const fetchDecks = async (interactive = false) => {
        try {
            const deckNames = await apiCall('deckNames');
            if (!Array.isArray(deckNames)) {
                throw new Error('Invalid deckNames response');
            }
            const cleanDecks = deckNames
                .filter((d) => typeof d === 'string' && d.trim().length > 0)
                .slice(0, 2000)
                .map((d) => d.trim().slice(0, 300));
            state.ankiDecks = cleanDecks.sort((a, b) => a.localeCompare(b, 'fr', { numeric: true }));
            let lastDeck = null; try { lastDeck = localStorage.getItem('anki_last_deck'); } catch {}
            if (lastDeck && state.ankiDecks.includes(lastDeck)) selectDeck(lastDeck);
            else if (state.ankiDecks.length > 0) selectDeck(state.ankiDecks[0]);
            if (interactive) {
                const dot = document.getElementById('status-dot');
                const txt = document.getElementById('status-text');
                if (dot) dot.className = 'w-2 h-2 rounded-full bg-green-500 shadow-[0_0_5px_#22c55e]';
                if (txt) txt.textContent = t('statusConnected');
                utils.showMessage(t('decksSyncedMsg', {
                    count: state.ankiDecks.length,
                    s: i18n ? i18n.plural(state.ankiDecks.length) : (state.ankiDecks.length > 1 ? 's' : '')
                }));
            }
            // Récupération non bloquante des tags et modèles existants pour l'autocomplétion
            apiCall('getTags', {}, 2500).then((tags) => {
                if (Array.isArray(tags)) {
                    state.ankiTags = utils.parseTags(tags);
                    AnkiApp.editor?.setAnkiTagsAutocomplete?.(state.ankiTags);
                }
            }).catch(() => {});
            apiCall('modelNames', {}, 2500).then((models) => {
                const datalist = document.getElementById('anki-models-datalist');
                if (!datalist || !Array.isArray(models)) return;
                datalist.innerHTML = '';
                models.forEach((name) => {
                    const clean = String(name || '').trim();
                    if (!clean) return;
                    const opt = document.createElement('option');
                    opt.value = clean;
                    datalist.appendChild(opt);
                });
            }).catch(() => {});
        } catch (e) {
            console.warn('Impossible de récupérer les paquets', e);
            if (interactive) {
                if (e?.isAnkiConnectUnreachable) {
                    showAnkiConnectUnreachableError();
                    checkAnki();
                } else {
                    utils.showMessage(formatAnkiError(e), true);
                }
            }
        }
    };

    const checkAnki = async () => {
        const dot = document.getElementById('status-dot');
        const txt = document.getElementById('status-text');
        try {
            await apiCall('version', {}, 1800);
            dot.className = 'w-2 h-2 rounded-full bg-green-500 shadow-[0_0_5px_#22c55e]';
            txt.textContent = t('statusConnected');
            if (state.ankiDecks.length === 0) fetchDecks();
        } catch (e) {
            dot.className = 'w-2 h-2 rounded-full bg-red-500 shadow-[0_0_5px_#ef4444]';
            txt.textContent = t('statusDisconnected');
        }
    };

    const buildFieldHtml = (rawText, captureList, prefix, ts, picturesOut, filenameByData) => {
        const parts = [];
        if (rawText) parts.push(utils.formatTextHtml(rawText));
        captureList.forEach((cap, i) => {
            const baseUrl = cap.originalDataUrl || cap.dataUrl;
            const baseData = utils.extractBase64(baseUrl);
            let filename = filenameByData?.get(baseData);
            if (!filename) {
                const ext = utils.getImageExtension(baseUrl);
                filename = `cap_${prefix}_${ts}_${i}.${ext}`;
                picturesOut.push({ data: baseData, filename, fields: [] });
                if (filenameByData) filenameByData.set(baseData, filename);
            }
            parts.push(utils.buildAnnotatedImageHtml(filename, cap.annotations, cap.naturalWidth, cap.naturalHeight));
        });
        return parts.join('<br>');
    };

    let isSubmittingToAnki = false;

    const submitToAnki = async () => {
        if (state.appMode === 'apkg' && AnkiApp.exporter) {
            return AnkiApp.exporter.addCurrentCard();
        }
        if (isSubmittingToAnki) return;

        const submittedFrontRaw = dom.frontInput.value;
        const submittedBackRaw = dom.backInput.value;
        const rectoText = submittedFrontRaw.trim();
        const versoText = submittedBackRaw.trim();
        const deck = dom.deckHiddenInput.value.trim() || 'Default';
        const model = dom.modelInput.value.trim() || t('defaultModelName');

        if (!rectoText && state.captures.recto.length === 0) return utils.showMessage(t('frontEmptyErr'), true);
        if (!versoText && state.captures.verso.length === 0) return utils.showMessage(t('backEmptyErr'), true);

        const submittedRectoCaps = state.captures.recto.map(utils.cloneCapture);
        const submittedVersoCaps = state.captures.verso.map(utils.cloneCapture);
        const submittedRectoIds = new Set(submittedRectoCaps.map((c) => c.id));
        const submittedVersoIds = new Set(submittedVersoCaps.map((c) => c.id));
        const tags = AnkiApp.editor?.getActiveTags?.() || [];
        const submittedTagsKey = tags.join('\n');

        isSubmittingToAnki = true;
        const btn = document.getElementById('btn-submit');
        const originalTxt = btn.innerHTML;
        btn.innerHTML = utils.escapeHtml(t('sendingBtn'));
        btn.disabled = true;

        try {
            try {
                localStorage.setItem('anki_last_deck', deck);
                localStorage.setItem('anki_last_model', model);
            } catch {}

            // Détecte automatiquement les noms de champs du modèle Anki (ex: Front/Back ou Recto/Verso)
            let frontFieldName = (model.toLowerCase() === 'basic' || i18n?.isEnglish?.()) ? 'Front' : 'Recto';
            let backFieldName = (model.toLowerCase() === 'basic' || i18n?.isEnglish?.()) ? 'Back' : 'Verso';
            try {
                const fieldNames = await apiCall('modelFieldNames', { modelName: model }, 2500);
                if (
                    Array.isArray(fieldNames) &&
                    fieldNames.length >= 2 &&
                    typeof fieldNames[0] === 'string' && fieldNames[0].trim() &&
                    typeof fieldNames[1] === 'string' && fieldNames[1].trim()
                ) {
                    frontFieldName = fieldNames[0].trim().slice(0, 120);
                    backFieldName = fieldNames[1].trim().slice(0, 120);
                }
            } catch {}

            const ts = Date.now();
            const pictures = [];
            const filenameByData = new Map();
            const fieldsObj = {};
            fieldsObj[frontFieldName] = buildFieldHtml(rectoText, submittedRectoCaps, 'r', ts, pictures, filenameByData);
            fieldsObj[backFieldName] = buildFieldHtml(versoText, submittedVersoCaps, 'v', ts, pictures, filenameByData);

            const payload = {
                note: {
                    deckName: deck,
                    modelName: model,
                    fields: fieldsObj,
                    tags,
                    picture: pictures
                }
            };

            const pendingSnap = {
                ...AnkiApp.undo.createSnapshot(t('undoCreateCard'), 'submit'),
                front: submittedFrontRaw,
                back: submittedBackRaw,
                captures: { recto: submittedRectoCaps, verso: submittedVersoCaps },
                tags: [...tags]
            };

            const createdNoteId = await apiCall('addNote', payload);
            pendingSnap.createdNoteId = createdNoteId;
            AnkiApp.undo.pushSnapshot(pendingSnap);
            AnkiApp.stats?.increment(1);
            utils.showMessage(t('cardCreatedMsg'));

            const frontUnchanged = dom.frontInput.value === submittedFrontRaw;
            const backUnchanged = dom.backInput.value === submittedBackRaw;
            if (frontUnchanged) {
                dom.frontInput.value = '';
                utils.updateMathPreview('recto');
            }
            if (backUnchanged) {
                dom.backInput.value = '';
                utils.updateMathPreview('verso');
            }
            state.captures.recto = state.captures.recto.filter((c) => !submittedRectoIds.has(c.id));
            state.captures.verso = state.captures.verso.filter((c) => !submittedVersoIds.has(c.id));
            AnkiApp.editor.renderCaptures();

            const currentTagsKey = (state.activeTags || []).join('\n');
            if (frontUnchanged && backUnchanged && state.captures.recto.length === 0 && state.captures.verso.length === 0) {
                utils.bumpDraftGeneration?.();
                if (currentTagsKey === submittedTagsKey) {
                    AnkiApp.editor.clearActiveTagsIfNotSticky?.();
                }
                AnkiApp.editor.clearDraft?.();
                utils.setMathTarget(dom.frontInput, t('frontLabel'));
            } else {
                AnkiApp.editor.saveDraft?.();
            }
            checkAnki();
        } catch (err) {
            if (err?.isAnkiConnectTimeout) {
                utils.showMessage(t('ankiConnectTimeoutErr'), true);
            } else if (err?.isAnkiConnectUnreachable) {
                showAnkiConnectUnreachableError();
                checkAnki();
            } else {
                utils.showMessage(formatAnkiError(err, { model, deck }), true);
            }
        } finally {
            isSubmittingToAnki = false;
            btn.innerHTML = originalTxt;
            btn.disabled = false;
        }
    };

    document.getElementById('btn-sync-decks').addEventListener('click', () => fetchDecks(true));
    document.getElementById('btn-submit').addEventListener('click', submitToAnki);

    window.addEventListener('anki-lang-changed', () => {
        if (state.ankiDecks.length > 0 && !dom.deckDropdown.classList.contains('hidden')) {
            renderDeckList(dom.deckSearchInput.value.trim());
        }
        if (state.appMode === 'direct') {
            const dot = document.getElementById('status-dot');
            const txt = document.getElementById('status-text');
            if (txt && dot) {
                const isConnected = dot.classList.contains('bg-green-500') || dot.classList.contains('bg-emerald-500');
                txt.textContent = isConnected ? t('statusConnected') : t('statusDisconnected');
            }
        }
    });

    AnkiApp.anki = { apiCall, checkAnki, submitToAnki, closeDeckDropdown, updateDeckHighlight, getApiKey, setApiKey };
})();