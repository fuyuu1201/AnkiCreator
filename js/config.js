(() => {
    const { state, dom, utils, i18n } = AnkiApp;
    const t = (k, v) => (i18n ? i18n.t(k, v) : k);

    const CONFIG_FORMAT = 'ankicreator-config';
    const SCHEMA_VERSION = 1;
    const APP_VERSION = '1.1.0';
    const MAX_CONFIG_FILE_BYTES = 5 * 1024 * 1024;
    const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

    const isValidDailyStats = (val) => (
        Boolean(val) &&
        typeof val === 'object' &&
        typeof val.date === 'string' &&
        DATE_KEY_RE.test(val.date) &&
        typeof val.count === 'number' &&
        Number.isInteger(val.count) &&
        val.count >= 0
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
        const minimalMode = readStorage('anki_creator_minimal_mode', 'dark') === 'light' ? 'light' : 'dark';
        const appMode = state.appMode === 'direct' ? 'direct' : 'apkg';
        const quickEditMode = Boolean(state.quickEditMode);
        const mathKeyboardOpen = readStorage('anki_math_kb_open', '0') === '1';
        const tourSeen = readStorage('anki_creator_tour_seen_v1', '0') === '1';
        const captureQuality = state.captureQuality || 'standard';
        const keepTags = Boolean(state.keepTags);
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

        const lastDeck = (dom.deckInput?.value || readStorage('anki_last_deck', '') || '').trim() || null;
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
                tourSeen,
                captureQuality,
                keepTags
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
        if (settings.language === 'fr' || settings.language === 'en') {
            AnkiApp.i18n?.setLang?.(settings.language);
        }

        // 2. Variante clair/sombre du thème Minimal
        if (settings.minimalMode === 'dark' || settings.minimalMode === 'light') {
            AnkiApp.themes?.setMinimalMode?.(settings.minimalMode, { animate: false });
        }

        // 3. Thème principal
        const validThemes = AnkiApp.themes?.THEME_ORDER || ['forest', 'space', 'minimal', 'scrapbook', 'pastel'];
        if (typeof settings.theme === 'string' && validThemes.includes(settings.theme)) {
            AnkiApp.themes?.applyTheme?.(settings.theme);
        }

        // 4. Mode (.apkg / AnkiConnect)
        if (settings.appMode === 'apkg' || settings.appMode === 'direct') {
            AnkiApp.exporter?.setMode?.(settings.appMode);
        }

        // 5. Édition auto
        if (typeof settings.quickEditMode === 'boolean') {
            AnkiApp.editor?.setQuickEditMode?.(settings.quickEditMode);
        }

        // 6. Clavier mathématique ouvert/replié
        if (typeof settings.mathKeyboardOpen === 'boolean') {
            AnkiApp.ui?.setMathKeyboardOpen?.(settings.mathKeyboardOpen);
        }

        // 7. Tutoriel déjà vu
        if (typeof settings.tourSeen === 'boolean') {
            if (settings.tourSeen) writeStorage('anki_creator_tour_seen_v1', '1');
            else removeStorage('anki_creator_tour_seen_v1');
        }

        // 8. Chemins favoris
        if (Array.isArray(decks.favorites)) {
            AnkiApp.favorites?.setAll?.(decks.favorites);
        }

        // 9. Segments du chemin actif
        if (Array.isArray(decks.exportPathSegments)) {
            AnkiApp.exporter?.setPathSegments?.(decks.exportPathSegments);
        }

        // 10. Chemins de paquets mémorisés
        if (Array.isArray(decks.savedDeckPaths)) {
            AnkiApp.exporter?.setSavedDeckPaths?.(decks.savedDeckPaths);
        }

        // 11. Dernier paquet AnkiConnect
        if (typeof decks.lastDeck === 'string' && decks.lastDeck.trim()) {
            const cleanDeck = decks.lastDeck.trim();
            writeStorage('anki_last_deck', cleanDeck);
            if (dom.deckInput) dom.deckInput.value = cleanDeck;
            if (dom.deckSearchInput) dom.deckSearchInput.value = cleanDeck;
        }

        // 12. Dernier type de note (modèle)
        if (typeof decks.lastModel === 'string' && decks.lastModel.trim()) {
            const cleanModel = decks.lastModel.trim();
            writeStorage('anki_last_model', cleanModel);
            if (dom.modelInput) dom.modelInput.value = cleanModel;
            AnkiApp.ui?.syncModelSummaryLabel?.();
        }

        // 13. Raccourcis Recto (appliqués après setLang pour ne pas être écrasés par les défauts de langue)
        if (Array.isArray(shortcuts.recto)) {
            AnkiApp.editor?.setRectoShortcuts?.(shortcuts.recto);
        }

        // 14. Raccourcis clavier Math LaTeX
        if (Array.isArray(shortcuts.math)) {
            AnkiApp.editor?.setMathShortcuts?.(shortcuts.math);
        }

        // 15. Qualité de capture, tags favoris & option conserver les tags
        if (typeof settings.captureQuality === 'string') {
            utils?.setCaptureQuality?.(settings.captureQuality);
        }
        if (typeof settings.keepTags === 'boolean') {
            AnkiApp.editor?.setKeepTags?.(settings.keepTags);
        }
        if (Array.isArray(tagsCfg.saved)) {
            AnkiApp.editor?.setSavedTags?.(tagsCfg.saved);
        }

        // 16. Statistiques quotidiennes (optionnel)
        if (isValidDailyStats(optional.dailyStats)) {
            writeStorage('anki_daily_stats_v1', JSON.stringify({
                date: optional.dailyStats.date,
                count: optional.dailyStats.count
            }));
            AnkiApp.stats?.render?.();
        }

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
