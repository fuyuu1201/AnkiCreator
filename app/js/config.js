(() => {
    const { state, dom, utils, i18n } = AnkiApp;
    const t = (k, v) => (i18n ? i18n.t(k, v) : k);

    const CONFIG_FORMAT = 'ankicreator-config';
    const SCHEMA_VERSION = 1;
    const APP_VERSION = '1.6.0';
    const MAX_CONFIG_FILE_BYTES = 512 * 1024;
    const MAX_SHORTCUTS = 200;
    const MAX_SHORTCUT_LABEL_LEN = 64;
    const MAX_SHORTCUT_TEXT_LEN = 1000;
    const MAX_DECK_PATHS = 500;
    const MAX_DECK_PATH_LEN = 300;
    const MAX_PATH_SEGMENTS = 20;
    const MAX_SEGMENT_LEN = 100;
    const MAX_MODEL_LEN = 120;
    const MAX_TAGS = 1000;
    const MAX_TAG_LEN = 100;
    const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

    const BASE_DEFAULTS = {
        language: 'fr',
        theme: 'forest',
        minimalMode: 'dark',
        appMode: 'apkg',
        quickEditMode: false,
        mathKeyboardOpen: false,
        tagsOpen: false,
        tourSeen: false,
        captureQuality: 'standard',
        keepTags: true,
        hideMathEnvHint: false
    };

    const isValidDailyStats = (val) => (
        Boolean(val) &&
        typeof val === 'object' &&
        typeof val.date === 'string' &&
        DATE_KEY_RE.test(val.date) &&
        typeof val.count === 'number' &&
        Number.isInteger(val.count) &&
        val.count >= 0 &&
        val.count <= 100000
    );

    // Chaîne de migrations séquentielles (v -> v+1) pour préserver la compatibilité entre versions
    const MIGRATIONS = {
        // Exemple futur : 1: (cfg) => ({ ...cfg, schemaVersion: 2 })
    };

    const readStorage = (key, fallback = null) => {
        try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; }
    };

    const writeStorage = (key, value) => {
        try { localStorage.setItem(key, value); } catch {}
    };

    const removeStorage = (key) => {
        try { localStorage.removeItem(key); } catch {}
    };

    const readDailyStatsRaw = () => {
        try {
            const raw = readStorage('anki_daily_stats_v1', null);
            if (!raw) return null;
            const parsed = JSON.parse(raw);
            if (isValidDailyStats(parsed)) {
                return { date: parsed.date, count: parsed.count };
            }
        } catch {}
        return null;
    };

    const buildConfig = () => {
        const currentLang = i18n?.getLang?.() === 'en' ? 'en' : 'fr';
        const validThemes = AnkiApp.themes?.THEME_ORDER || ['forest', 'space', 'minimal', 'scrapbook', 'pastel'];
        const currentTheme = validThemes.includes(state.currentTheme) ? state.currentTheme : 'forest';
        const minimalMode = 'dark';
        const appMode = state.appMode === 'direct' ? 'direct' : 'apkg';
        const quickEditMode = Boolean(state.quickEditMode);
        const mathKeyboardOpen = readStorage('anki_math_kb_open', '0') === '1';
        const tagsOpen = readStorage('anki_tags_open', '0') === '1';
        const tourSeen = readStorage('anki_creator_tour_seen_v1', '0') === '1';
        const captureQuality = state.captureQuality || BASE_DEFAULTS.captureQuality;
        const keepTags = Boolean(state.keepTags);
        const hideMathEnvHint = Boolean(state.hideMathEnvHint);
        const savedTags = AnkiApp.editor?.getSavedTags?.() || [];

        const favorites = Array.isArray(AnkiApp.favorites?.getAll?.())
            ? [...AnkiApp.favorites.getAll()]
            : [];
        const exportPathSegments = Array.isArray(state.exportPathSegments)
            ? [...state.exportPathSegments]
            : [];
        const savedDeckPaths = Array.isArray(state.savedDeckPaths)
            ? [...state.savedDeckPaths]
            : [];

        const lastDeck = (dom.deckHiddenInput?.value || readStorage('anki_last_deck', '') || '').trim() || null;
        const lastModel = (dom.modelInput?.value || readStorage('anki_last_model', '') || '').trim() || null;

        const rectoShortcuts = AnkiApp.editor?.getRectoShortcuts?.() || [];
        const mathShortcuts = AnkiApp.editor?.getMathShortcuts?.() || [];

        return {
            format: CONFIG_FORMAT,
            schemaVersion: SCHEMA_VERSION,
            appVersion: APP_VERSION,
            exportedAt: new Date().toISOString(),
            settings: {
                language: currentLang,
                theme: currentTheme,
                minimalMode,
                appMode,
                quickEditMode,
                mathKeyboardOpen,
                tagsOpen,
                tourSeen,
                captureQuality,
                keepTags,
                hideMathEnvHint
            },
            tags: {
                saved: savedTags
            },
            decks: {
                favorites,
                exportPathSegments,
                savedDeckPaths,
                lastDeck,
                lastModel
            },
            shortcuts: {
                recto: rectoShortcuts,
                math: mathShortcuts
            },
            optional: {
                dailyStats: readDailyStatsRaw()
            }
        };
    };

    const migrateConfig = (raw) => {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
            throw new Error(t('configImportInvalidErr'));
        }
        if (raw.format !== CONFIG_FORMAT) {
            throw new Error(t('configImportInvalidErr'));
        }
        const version = raw.schemaVersion;
        if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
            throw new Error(t('configImportInvalidErr'));
        }

        let cfg = JSON.parse(JSON.stringify(raw));
        let curVersion = version;
        while (curVersion < SCHEMA_VERSION && typeof MIGRATIONS[curVersion] === 'function') {
            cfg = MIGRATIONS[curVersion](cfg);
            curVersion = typeof cfg.schemaVersion === 'number' ? cfg.schemaVersion : curVersion + 1;
        }
        return cfg;
    };

    const applyConfig = (rawCfg) => {
        const cfg = migrateConfig(rawCfg);
        const settings = cfg.settings && typeof cfg.settings === 'object' ? cfg.settings : {};
        const decks = cfg.decks && typeof cfg.decks === 'object' ? cfg.decks : {};
        const shortcuts = cfg.shortcuts && typeof cfg.shortcuts === 'object' ? cfg.shortcuts : {};
        const tagsCfg = cfg.tags && typeof cfg.tags === 'object' ? cfg.tags : {};
        const optional = cfg.optional && typeof cfg.optional === 'object' ? cfg.optional : {};

        // 1. Langue
        const language = (settings.language === 'fr' || settings.language === 'en')
            ? settings.language
            : BASE_DEFAULTS.language;
        AnkiApp.i18n?.setLang?.(language);

        // 2. Minimal mode normalisé vers 'dark' (Minimal clair supprimé ; les anciennes configs 'light' restent compatibles)
        const minimalMode = 'dark';
        AnkiApp.themes?.setMinimalMode?.(minimalMode, { animate: false });

        // 3. Thème principal
        const validThemes = AnkiApp.themes?.THEME_ORDER || ['forest', 'space', 'minimal', 'scrapbook', 'pastel'];
        const theme = (typeof settings.theme === 'string' && validThemes.includes(settings.theme))
            ? settings.theme
            : BASE_DEFAULTS.theme;
        AnkiApp.themes?.applyTheme?.(theme);

        // 4. Mode (.apkg / AnkiConnect)
        const appMode = (settings.appMode === 'apkg' || settings.appMode === 'direct')
            ? settings.appMode
            : BASE_DEFAULTS.appMode;
        AnkiApp.exporter?.setMode?.(appMode);

        // 5. Édition auto
        const quickEditMode = typeof settings.quickEditMode === 'boolean'
            ? settings.quickEditMode
            : BASE_DEFAULTS.quickEditMode;
        AnkiApp.editor?.setQuickEditMode?.(quickEditMode);

        // 6. Clavier mathématique et Tags ouverts/repliés
        const mathKeyboardOpen = typeof settings.mathKeyboardOpen === 'boolean'
            ? settings.mathKeyboardOpen
            : BASE_DEFAULTS.mathKeyboardOpen;
        AnkiApp.ui?.setMathKeyboardOpen?.(mathKeyboardOpen);

        const tagsOpen = typeof settings.tagsOpen === 'boolean'
            ? settings.tagsOpen
            : BASE_DEFAULTS.tagsOpen;
        AnkiApp.ui?.setTagsOpen?.(tagsOpen);

        // 7. Tutoriel déjà vu
        const tourSeen = typeof settings.tourSeen === 'boolean'
            ? settings.tourSeen
            : BASE_DEFAULTS.tourSeen;
        if (tourSeen) writeStorage('anki_creator_tour_seen_v1', '1');
        else removeStorage('anki_creator_tour_seen_v1');

        // 8. Chemins favoris (plafonnés)
        if (Array.isArray(decks.favorites)) {
            AnkiApp.favorites?.setAll?.(decks.favorites.slice(0, MAX_DECK_PATHS).map((p) => String(p ?? '').slice(0, MAX_DECK_PATH_LEN)));
        }

        // 9. Segments du chemin actif (plafonnés)
        if (Array.isArray(decks.exportPathSegments)) {
            AnkiApp.exporter?.setPathSegments?.(decks.exportPathSegments.slice(0, MAX_PATH_SEGMENTS).map((s) => String(s ?? '').slice(0, MAX_SEGMENT_LEN)));
        }

        // 10. Chemins de paquets mémorisés (plafonnés)
        if (Array.isArray(decks.savedDeckPaths)) {
            AnkiApp.exporter?.setSavedDeckPaths?.(decks.savedDeckPaths.slice(0, MAX_DECK_PATHS).map((p) => String(p ?? '').slice(0, MAX_DECK_PATH_LEN)));
        }

        // 11. Dernier paquet AnkiConnect
        if (typeof decks.lastDeck === 'string' && decks.lastDeck.trim()) {
            const cleanDeck = decks.lastDeck.trim().slice(0, MAX_DECK_PATH_LEN);
            writeStorage('anki_last_deck', cleanDeck);
            if (dom.deckHiddenInput) dom.deckHiddenInput.value = cleanDeck;
            if (dom.deckSearchInput) {
                dom.deckSearchInput.value = cleanDeck.split('::').pop() || cleanDeck;
                dom.deckSearchInput.title = cleanDeck;
            }
            if (state.appMode !== 'apkg') utils?.updateActiveDeckBadge?.(cleanDeck);
        }

        // 12. Dernier type de note (modèle)
        if (typeof decks.lastModel === 'string' && decks.lastModel.trim()) {
            const cleanModel = decks.lastModel.trim().slice(0, MAX_MODEL_LEN);
            writeStorage('anki_last_model', cleanModel);
            if (dom.modelInput) dom.modelInput.value = cleanModel;
            AnkiApp.ui?.syncModelSummaryLabel?.();
        }

        // 13. Raccourcis Recto (appliqués après setLang pour ne pas être écrasés par les défauts de langue)
        if (Array.isArray(shortcuts.recto)) {
            const cappedRecto = shortcuts.recto.slice(0, MAX_SHORTCUTS).map((item) => (
                item && typeof item === 'object'
                    ? {
                        ...item,
                        label: typeof item.label === 'string' ? item.label.slice(0, MAX_SHORTCUT_LABEL_LEN) : item.label,
                        text: typeof item.text === 'string' ? item.text.slice(0, MAX_SHORTCUT_TEXT_LEN) : item.text
                    }
                    : item
            ));
            AnkiApp.editor?.setRectoShortcuts?.(cappedRecto);
        }

        // 14. Raccourcis clavier Math LaTeX
        if (Array.isArray(shortcuts.math)) {
            const VALID_MATH_FONTS = new Set(['math', 'mono', 'serif']);
            const VALID_MATH_GLYPHS = new Set(['frac', 'vec', 'bar', 'hat', 'dot', 'ddot', 'sqrt', 'nsqrt', 'int', 'sum', 'lim', 'mat2', 'sys']);
            const VALID_TITLE_KEY_RE = /^math[A-Za-z0-9]+Title$/;
            const cappedMath = shortcuts.math.slice(0, MAX_SHORTCUTS).map((item) => (
                item && typeof item === 'object'
                    ? {
                        label: typeof item.label === 'string' ? item.label.slice(0, MAX_SHORTCUT_LABEL_LEN) : '',
                        snippet: typeof item.snippet === 'string' ? item.snippet.slice(0, MAX_SHORTCUT_TEXT_LEN) : '',
                        group: item.group === 'extra' ? 'extra' : 'main',
                        style: item.style === 'greek' ? 'greek' : 'op',
                        font: typeof item.font === 'string' && VALID_MATH_FONTS.has(item.font) ? item.font : '',
                        glyph: typeof item.glyph === 'string' && VALID_MATH_GLYPHS.has(item.glyph) ? item.glyph : '',
                        titleKey: typeof item.titleKey === 'string' && VALID_TITLE_KEY_RE.test(item.titleKey) ? item.titleKey : ''
                    }
                    : null
            )).filter(Boolean);
            AnkiApp.editor?.setMathShortcuts?.(cappedMath);
        }

        // 15. Qualité de capture, indicateur LaTeX, tags favoris & option conserver les tags
        const captureQuality = (typeof settings.captureQuality === 'string' && settings.captureQuality)
            ? settings.captureQuality
            : BASE_DEFAULTS.captureQuality;
        utils?.setCaptureQuality?.(captureQuality);

        const keepTags = typeof settings.keepTags === 'boolean'
            ? settings.keepTags
            : BASE_DEFAULTS.keepTags;
        AnkiApp.editor?.setKeepTags?.(keepTags);

        const hideMathEnvHint = typeof settings.hideMathEnvHint === 'boolean'
            ? settings.hideMathEnvHint
            : BASE_DEFAULTS.hideMathEnvHint;
        AnkiApp.editor?.setHideMathEnvHint?.(hideMathEnvHint);

        const cappedSavedTags = Array.isArray(tagsCfg.saved)
            ? tagsCfg.saved.slice(0, MAX_TAGS).map((tag) => String(tag ?? '').slice(0, MAX_TAG_LEN))
            : [];
        AnkiApp.editor?.setSavedTags?.(cappedSavedTags);

        // 16. Statistiques quotidiennes (optionnel)
        if (isValidDailyStats(optional.dailyStats)) {
            writeStorage('anki_daily_stats_v1', JSON.stringify({
                date: optional.dailyStats.date,
                count: optional.dailyStats.count
            }));
            AnkiApp.stats?.render?.();
        }

        AnkiApp.cloudSync?.markPrefsDirty?.();
        return cfg;
    };

    const showFeedback = (message, isError = false) => {
        const el = document.getElementById('config-sync-feedback');
        if (!el) return;
        el.textContent = message;
        el.classList.remove('hidden', 'text-red-400', 'text-theme-accent');
        el.classList.add(isError ? 'text-red-400' : 'text-theme-accent');
    };

    const fallbackDownload = (blob, filename) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    };

    const exportConfig = () => {
        const cfg = buildConfig();
        const json = JSON.stringify(cfg, null, 2);
        const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
        const dateStamp = new Date().toISOString().slice(0, 10);
        const filename = `ankicreator-config-${dateStamp}.json`;

        if (typeof AnkiApp.exporter?.triggerBlobDownload === 'function') {
            AnkiApp.exporter.triggerBlobDownload(blob, filename);
        } else {
            fallbackDownload(blob, filename);
        }

        const msg = t('configExportSuccess', { filename });
        showFeedback(msg, false);
        utils?.showMessage?.(msg);
        return cfg;
    };

    const importConfigFromFile = async (file) => {
        if (!file) return null;
        try {
            if (typeof file.size === 'number' && file.size > MAX_CONFIG_FILE_BYTES) {
                throw new Error(t('configImportInvalidErr'));
            }
            const text = await file.text();
            let parsed;
            try {
                parsed = JSON.parse(text);
            } catch {
                throw new Error(t('configImportInvalidErr'));
            }
            const cfg = applyConfig(parsed);
            const isFuture = typeof cfg.schemaVersion === 'number' && cfg.schemaVersion > SCHEMA_VERSION;
            const msg = isFuture
                ? t('configImportFutureWarn', { version: cfg.schemaVersion })
                : t('configImportSuccess');
            showFeedback(msg, false);
            utils?.showMessage?.(msg);
            return cfg;
        } catch (err) {
            const errMsg = err?.message || t('configImportInvalidErr');
            showFeedback(errMsg, true);
            utils?.showMessage?.(errMsg, true);
            return null;
        }
    };

    const initUi = () => {
        const btnExport = document.getElementById('btn-export-config');
        const btnImport = document.getElementById('btn-import-config');
        const inputImport = document.getElementById('config-import-input');

        btnExport?.addEventListener('click', () => exportConfig());
        btnImport?.addEventListener('click', () => inputImport?.click());
        inputImport?.addEventListener('change', async () => {
            const file = inputImport.files?.[0];
            try {
                if (file) await importConfigFromFile(file);
            } finally {
                inputImport.value = '';
            }
        });
    };

    initUi();

    AnkiApp.config = {
        CONFIG_FORMAT,
        SCHEMA_VERSION,
        buildConfig,
        migrateConfig,
        applyConfig,
        exportConfig,
        importConfigFromFile
    };
})();
