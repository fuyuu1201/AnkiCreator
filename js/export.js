(() => {
    const { state, dom, utils, i18n } = AnkiApp;
    const t = (k, v) => (i18n ? i18n.t(k, v) : k);
    const plural = (n) => (i18n ? i18n.plural(n) : (n > 1 ? 's' : ''));

    const DB_NAME = 'AnkiPdfCreatorExportDB';
    const DB_VERSION = 2;
    const CARDS_STORE = 'cards';
    const MEDIA_STORE = 'media';
    const ANKI_CREATOR_MODEL_MOD = 1700000000;
    const TAB_ID = `tab_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    const randomGuid = () => {
        const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!#$%&()*+,-./:;<=>?@[]^_`{|}~';
        let out = '';
        for (let i = 0; i < 10; i++) out += chars[Math.floor(Math.random() * chars.length)];
        return out;
    };

    const queueChannel = (() => {
        try {
            if (window.location.protocol === 'file:' || typeof BroadcastChannel !== 'function') return null;
            return new BroadcastChannel('ankicreator_queue_sync_v1');
        } catch {
            return null;
        }
    })();

    const notifyOtherTabs = () => {
        try { queueChannel?.postMessage({ type: 'queue-updated', tabId: TAB_ID }); } catch {}
    };

    const DEFAULT_MODEL_CSS = `.card {
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
    font-size: 20px;
    text-align: center;
    line-height: 1.5;
}
img {
    max-width: 100%;
    height: auto;
    margin: 8px auto;
    display: block;
}`;

    let sqlInstancePromise = null;
    let editingBackup = null;
    let editingBaseRev = 0;
    let modalExportStyle = 'super'; // 'super' | 'zip'
    let inlineEditingDeckPath = null;
    let modalSearchQuery = '';
    const openAccordionPaths = new Set();

    // --- Utilitaires binaires & SHA-1 ---
    const stripHtml = (html) => {
        const raw = String(html || '');
        if (typeof Document !== 'undefined' && typeof Document.parseHTML === 'function') {
            return (Document.parseHTML(raw).body?.textContent || '').trim();
        }
        const doc = new DOMParser().parseFromString(raw, 'text/html');
        return (doc.body?.textContent || '').trim();
    };

    const base64ToUint8Array = (b64) => {
        const pure = b64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
        const binStr = atob(pure);
        const bytes = new Uint8Array(binStr.length);
        for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
        return bytes;
    };

    const sha1Hex = (msg) => {
        const utf8 = unescape(encodeURIComponent(msg));
        const words = [];
        for (let i = 0; i < utf8.length; i++) words[i >> 2] |= (utf8.charCodeAt(i) & 0xff) << (24 - (i % 4) * 8);
        const bitLen = utf8.length * 8;
        words[bitLen >> 5] |= 0x80 << (24 - (bitLen % 32));
        words[((bitLen + 64 >> 9) << 4) + 15] = bitLen;

        let h0 = 0x67452301, h1 = 0xEFCDAB89, h2 = 0x98BADCFE, h3 = 0x10325476, h4 = 0xC3D2E1F0;
        const w = new Array(80);
        const rol = (n, c) => (n << c) | (n >>> (32 - c));

        for (let i = 0; i < words.length; i += 16) {
            let a = h0, b = h1, c = h2, d = h3, e = h4;
            for (let j = 0; j < 80; j++) {
                w[j] = j < 16 ? (words[i + j] | 0) : rol(w[j - 3] ^ w[j - 8] ^ w[j - 14] ^ w[j - 16], 1);
                let f, k;
                if (j < 20) { f = (b & c) | ((~b) & d); k = 0x5A827999; }
                else if (j < 40) { f = b ^ c ^ d; k = 0x6ED9EBA1; }
                else if (j < 60) { f = (b & c) | (b & d) | (c & d); k = 0x8F1BBCDC; }
                else { f = b ^ c ^ d; k = 0xCA62C1D6; }
                const temp = (rol(a, 5) + f + e + k + w[j]) | 0;
                e = d; d = c; c = rol(b, 30); b = a; a = temp;
            }
            h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0; h4 = (h4 + e) | 0;
        }
        return [h0, h1, h2, h3, h4].map(n => (n >>> 0).toString(16).padStart(8, '0')).join('');
    };

    const quickBytesHash = (u8) => {
        let h1 = 0x811c9dc5;
        let h2 = 0x9e3779b9;
        const len = u8.length;
        for (let i = 0; i < len; i++) {
            const b = u8[i];
            h1 ^= b;
            h1 = Math.imul(h1, 16777619);
            h2 ^= b ^ (i & 0xff);
            h2 = Math.imul(h2, 2246822519);
        }
        return `${len}_${(h1 >>> 0).toString(16)}_${(h2 >>> 0).toString(16)}`;
    };

    const dataUrlToMediaRecord = (cap, fallbackId) => {
        const dataUrl = cap.originalDataUrl || cap.dataUrl || (cap.base64 ? `data:image/webp;base64,${cap.base64}` : '');
        const mimeMatch = /^data:(image\/[a-zA-Z0-9+.-]+);/.exec(dataUrl);
        const mime = mimeMatch ? mimeMatch[1] : 'image/webp';
        const ext = utils.getImageExtension(dataUrl);
        const u8 = base64ToUint8Array(utils.extractBase64(dataUrl));
        const id = `m_${Date.now()}_${Math.random().toString(36).slice(2, 8)}_${fallbackId || 0}`;
        const annotations = Array.isArray(cap.annotations) ? JSON.parse(JSON.stringify(cap.annotations)) : [];
        const width = Number(cap.naturalWidth) > 0 ? Math.round(Number(cap.naturalWidth)) : 0;
        const height = Number(cap.naturalHeight) > 0 ? Math.round(Number(cap.naturalHeight)) : 0;
        // Stocke un Uint8Array brut (évite UnknownError sur les Blobs IndexedDB dans WebKit/Safari)
        return {
            record: { id, data: u8, mime, ext, bytes: u8.byteLength, hash: quickBytesHash(u8) },
            ref: { id, ext, bytes: u8.byteLength, annotations, width, height }
        };
    };

    const mediaRecordToUint8Array = async (rec) => {
        if (!rec) return null;
        if (rec.data instanceof Uint8Array) return rec.data;
        if (rec.data instanceof ArrayBuffer) return new Uint8Array(rec.data);
        if (ArrayBuffer.isView(rec.data)) return new Uint8Array(rec.data.buffer, rec.data.byteOffset, rec.data.byteLength);
        if (rec.blob) return new Uint8Array(await blobToArrayBuffer(rec.blob));
        return null;
    };

    const mediaRecordToDataUrl = async (rec) => {
        if (!rec) return null;
        if (rec.blob) return blobToDataUrl(rec.blob);
        if (rec.data) {
            const u8 = await mediaRecordToUint8Array(rec);
            if (!u8) return null;
            return blobToDataUrl(new Blob([u8], { type: rec.mime || 'image/webp' }));
        }
        return null;
    };

    const blobToDataUrl = (blob) => new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
    });

    const blobToArrayBuffer = (blob) => {
        if (blob && typeof blob.arrayBuffer === 'function') {
            return blob.arrayBuffer();
        }
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = () => reject(reader.error);
            reader.readAsArrayBuffer(blob);
        });
    };

    // --- IndexedDB v2 (cards légers + media Blobs hors-RAM) ---
    const openDB = () => new Promise((resolve, reject) => {
        if (!window.indexedDB) return reject(new Error('IndexedDB indisponible'));
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
            const db = req.result;
            if (!db.objectStoreNames.contains(CARDS_STORE)) {
                db.createObjectStore(CARDS_STORE, { keyPath: 'id' });
            }
            if (!db.objectStoreNames.contains(MEDIA_STORE)) {
                db.createObjectStore(MEDIA_STORE, { keyPath: 'id' });
            }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });

    const withTx = async (storeNames, mode, callback) => {
        const db = await openDB();
        try {
            return await new Promise((resolve, reject) => {
                const tx = db.transaction(storeNames, mode);
                let resultPromiseOrReq;
                try {
                    resultPromiseOrReq = callback(tx);
                } catch (err) {
                    reject(err);
                    return;
                }
                tx.oncomplete = () => resolve(resultPromiseOrReq?.result);
                tx.onerror = () => reject(tx.error);
                tx.onabort = () => reject(tx.error || new Error('Transaction IndexedDB interrompue'));
            });
        } finally {
            db.close();
        }
    };

    const getMediaRecord = async (mediaId) => {
        try {
            return await withTx([MEDIA_STORE], 'readonly', (tx) => tx.objectStore(MEDIA_STORE).get(mediaId));
        } catch {
            return null;
        }
    };

    const saveCardWithMediaToDB = async (cardMeta, mediaRecords = [], removedMediaIds = []) => {
        try {
            const keepIds = new Set(mediaRecords.map((r) => r.id));
            for (const m of [...(cardMeta?.rectoMedia || []), ...(cardMeta?.versoMedia || [])]) {
                if (m?.id) keepIds.add(m.id);
            }
            await withTx([CARDS_STORE, MEDIA_STORE], 'readwrite', (tx) => {
                const mediaStore = tx.objectStore(MEDIA_STORE);
                const cardsStore = tx.objectStore(CARDS_STORE);
                const writeAll = (liveExisting) => {
                    const toDelete = new Set(removedMediaIds);
                    if (liveExisting) {
                        for (const m of [...(liveExisting.rectoMedia || []), ...(liveExisting.versoMedia || [])]) {
                            if (m?.id && !keepIds.has(m.id)) toDelete.add(m.id);
                        }
                    }
                    for (const oldId of toDelete) {
                        if (!keepIds.has(oldId)) mediaStore.delete(oldId);
                    }
                    for (const rec of mediaRecords) mediaStore.put(rec);
                    cardsStore.put(cardMeta);
                };
                if (cardMeta?.id) {
                    const existingReq = cardsStore.get(cardMeta.id);
                    existingReq.onsuccess = () => writeAll(existingReq.result);
                    existingReq.onerror = () => writeAll(null);
                } else {
                    writeAll(null);
                }
            });
        } catch (e) {
            console.warn('Persistance IndexedDB échouée :', e);
            throw e;
        }
    };

    const saveManyCardsMetaToDB = async (cards) => {
        try {
            await withTx([CARDS_STORE], 'readwrite', (tx) => {
                const store = tx.objectStore(CARDS_STORE);
                for (const card of cards) store.put(card);
            });
        } catch (e) {
            console.warn('Persistance IndexedDB échouée :', e);
            throw e;
        }
    };

    const deleteCardAndMediaFromDB = async (cardId, mediaIds = []) => {
        try {
            await withTx([CARDS_STORE, MEDIA_STORE], 'readwrite', (tx) => {
                tx.objectStore(CARDS_STORE).delete(cardId);
                const mediaStore = tx.objectStore(MEDIA_STORE);
                for (const mid of mediaIds) mediaStore.delete(mid);
            });
        } catch (e) {
            console.warn('Suppression IndexedDB ignorée :', e);
        }
    };

    const deleteCardsAndMediaFromDB = async (cardIds = [], mediaIds = []) => {
        try {
            await withTx([CARDS_STORE, MEDIA_STORE], 'readwrite', (tx) => {
                const cardsStore = tx.objectStore(CARDS_STORE);
                const mediaStore = tx.objectStore(MEDIA_STORE);
                for (const cid of cardIds) cardsStore.delete(cid);
                for (const mid of mediaIds) mediaStore.delete(mid);
            });
        } catch (e) {
            console.warn('Suppression IndexedDB ignorée :', e);
        }
    };

    const getCardMetaFromDB = async (cardId) => {
        try {
            return await withTx([CARDS_STORE], 'readonly', (tx) => tx.objectStore(CARDS_STORE).get(cardId)) || null;
        } catch {
            return null;
        }
    };

    const loadQueueFromDB = async () => {
        try {
            const rawItems = await withTx([CARDS_STORE], 'readonly', (tx) => tx.objectStore(CARDS_STORE).getAll());
            const migratedList = [];

            for (const item of (rawItems || [])) {
                try {
                    const hasLegacyCaptures = Array.isArray(item.rectoCaptures) || Array.isArray(item.versoCaptures);
                    if (hasLegacyCaptures && !Array.isArray(item.rectoMedia)) {
                        const mediaRecords = [];
                        const rectoMedia = [];
                        const versoMedia = [];
                        (item.rectoCaptures || []).forEach((cap, idx) => {
                            const { record, ref } = dataUrlToMediaRecord(cap, `r${idx}`);
                            mediaRecords.push(record);
                            rectoMedia.push(ref);
                        });
                        (item.versoCaptures || []).forEach((cap, idx) => {
                            const { record, ref } = dataUrlToMediaRecord(cap, `v${idx}`);
                            mediaRecords.push(record);
                            versoMedia.push(ref);
                        });
                        const lightCard = {
                            id: item.id,
                            guid: typeof item.guid === 'string' && item.guid ? item.guid : randomGuid(),
                            rectoText: item.rectoText || '',
                            versoText: item.versoText || '',
                            rectoMedia,
                            versoMedia,
                            deckPath: item.deckPath || 'Default',
                            modelName: item.modelName || 'Basique',
                            tags: Array.isArray(item.tags) ? utils.parseTags(item.tags) : [],
                            createdAt: item.createdAt || Date.now(),
                            updatedAt: Number(item.updatedAt) || Number(item.createdAt) || 0
                        };
                        await saveCardWithMediaToDB(lightCard, mediaRecords);
                        migratedList.push(lightCard);
                    } else {
                        const hadGuid = typeof item.guid === 'string' && item.guid.length > 0;
                        const normalized = {
                            id: item.id,
                            guid: hadGuid ? item.guid : randomGuid(),
                            rectoText: item.rectoText || '',
                            versoText: item.versoText || '',
                            rectoMedia: Array.isArray(item.rectoMedia) ? item.rectoMedia : [],
                            versoMedia: Array.isArray(item.versoMedia) ? item.versoMedia : [],
                            deckPath: item.deckPath || 'Default',
                            modelName: item.modelName || 'Basique',
                            tags: Array.isArray(item.tags) ? utils.parseTags(item.tags) : [],
                            createdAt: item.createdAt || Date.now(),
                            updatedAt: Number(item.updatedAt) || Number(item.createdAt) || 0
                        };
                        if (!hadGuid) {
                            await saveManyCardsMetaToDB([normalized]).catch(() => {});
                        }
                        migratedList.push(normalized);
                    }
                } catch (cardErr) {
                    console.warn('Migration de carte ignorée (enregistrement corrompu) :', item?.id, cardErr);
                }
            }

            return migratedList.sort((a, b) => a.createdAt - b.createdAt);
        } catch {
            return [];
        }
    };

    // --- Gestion du chemin hiérarchique & mémoire multi-paquets ---
    const getCleanSegments = () => {
        const cleaned = state.exportPathSegments.map(s => s.trim()).filter(Boolean);
        return cleaned.length > 0 ? cleaned : ['Default'];
    };

    const getDeckPath = () => getCleanSegments().join('::');

    const savePathSegments = () => {
        try { localStorage.setItem('anki_export_path_segments', JSON.stringify(state.exportPathSegments)); } catch {}
        AnkiApp.cloudSync?.markPrefsDirty?.();
    };

    const saveDeckPathsMemory = () => {
        try { localStorage.setItem('anki_saved_deck_paths_v1', JSON.stringify(state.savedDeckPaths)); } catch {}
        AnkiApp.cloudSync?.schedulePush?.();
    };

    const registerDeckPathInMemory = (pathStr) => {
        const clean = AnkiApp.favorites?.normalize(pathStr) || String(pathStr || '').trim();
        if (!clean || clean === 'Default') return;
        try {
            const raw = localStorage.getItem('anki_saved_deck_paths_v1');
            if (raw !== null) {
                const parsed = JSON.parse(raw);
                if (Array.isArray(parsed)) {
                    state.savedDeckPaths = parsed.map(String).filter(Boolean);
                }
            }
        } catch {}
        if (!state.savedDeckPaths.includes(clean)) {
            state.savedDeckPaths.push(clean);
            AnkiApp.cloudSync?.clearTombstone?.('savedDeckPaths', clean);
            saveDeckPathsMemory();
        }
    };

    const getDeckGroupsFromQueue = () => {
        const map = new Map();
        state.exportQueue.forEach((card) => {
            const p = (card.deckPath || 'Default').trim() || 'Default';
            if (!map.has(p)) map.set(p, []);
            map.get(p).push(card);
        });
        return map;
    };

    const getAllDecksInMemory = () => {
        const counts = new Map();
        state.exportQueue.forEach((c) => {
            const p = (c.deckPath || 'Default').trim() || 'Default';
            counts.set(p, (counts.get(p) || 0) + 1);
        });
        state.savedDeckPaths.forEach((p) => {
            if (!counts.has(p)) counts.set(p, 0);
        });
        const cur = getDeckPath();
        if (cur && !counts.has(cur)) counts.set(cur, 0);
        return Array.from(counts.entries()).map(([path, count]) => ({ path, count }));
    };

    const setPathFromString = (pathStr, focusLast = false) => {
        const parts = String(pathStr || '').split('::').map(s => s.trim()).filter(Boolean);
        state.exportPathSegments = parts.length > 0 ? parts : ['Default'];
        savePathSegments();
        syncAllPathBuilders(focusLast ? state.exportPathSegments.length - 1 : null);
    };

    const startNewDeck = () => {
        const currentClean = getCleanSegments();
        registerDeckPathInMemory(currentClean.join('::'));

        const cfgContent = document.getElementById('config-content');
        const cfgChevron = document.getElementById('config-chevron');
        if (cfgContent && cfgContent.classList.contains('hidden')) {
            cfgContent.classList.remove('hidden');
            cfgContent.classList.add('flex');
            cfgChevron?.classList.add('rotate-180');
            document.getElementById('btn-toggle-config')?.setAttribute('aria-expanded', 'true');
        }

        if (currentClean.length >= 2) {
            state.exportPathSegments = [...currentClean.slice(0, -1), ''];
        } else {
            state.exportPathSegments = [...currentClean, ''];
        }
        savePathSegments();
        syncAllPathBuilders(state.exportPathSegments.length - 1);
        utils.showMessage(t('newDeckReadyMsg'));
    };

    const sanitizeFilename = (name) => {
        const clean = String(name || '').replace(/[<>:"/\\|?*\x00-\x1F]/g, '_').trim();
        return clean || 'Anki_Export';
    };

    // --- Favoris de chemins (ajout inline, ajout direct dans le panneau) ---
    const toggleInlineFavAdd = (show) => {
        const row = document.getElementById('apkg-fav-inline-add');
        const input = document.getElementById('apkg-fav-inline-input');
        if (!row) return;
        const willShow = typeof show === 'boolean' ? show : row.classList.contains('hidden');
        row.classList.toggle('hidden', !willShow);
        row.classList.toggle('flex', willShow);
        if (willShow && input) {
            input.value = getDeckPath();
            requestAnimationFrame(() => {
                input.focus();
                input.select();
            });
        }
    };

    const confirmInlineFavAdd = () => {
        const input = document.getElementById('apkg-fav-inline-input');
        const clean = AnkiApp.favorites?.normalize(input?.value || '');
        if (!clean) {
            return utils.showMessage(t('invalidPathMsg'), true);
        }
        const added = AnkiApp.favorites.add(clean);
        setPathFromString(clean);
        toggleInlineFavAdd(false);
        utils.showMessage(added ? t('favSavedMsg', { path: clean }) : t('pathAppliedMsg', { path: clean }));
    };

    const renderFavoritesInto = (containerEl, { onSelect, activePath = '' } = {}) => {
        if (!containerEl || !AnkiApp.favorites) return;
        const favs = AnkiApp.favorites.getAll();
        containerEl.innerHTML = '';

        favs.forEach((favPath) => {
            const parts = favPath.split('::');
            const shortLabel = parts[parts.length - 1];
            const isActive = activePath === favPath || activePath.startsWith(`${favPath}::`);

            const chip = document.createElement('div');
            chip.className = `fav-path-chip group inline-flex items-center gap-0.5 rounded border px-1.5 py-0.5 text-[10px] transition-colors ${
                isActive
                    ? 'border-theme-accent bg-theme-accent/20 text-theme-accent font-bold'
                    : 'border-theme-border bg-theme-bg text-gray-300 hover:border-theme-accent'
            }`;

            const applyBtn = document.createElement('button');
            applyBtn.type = 'button';
            applyBtn.className = 'truncate max-w-[130px] text-left';
            applyBtn.title = t('applyFavTitle', { path: favPath });
            applyBtn.textContent = shortLabel;
            applyBtn.addEventListener('click', () => onSelect?.(favPath));

            const delBtn = document.createElement('button');
            delBtn.type = 'button';
            delBtn.className = 'fav-chip-remove text-gray-400 hover:text-red-400 leading-none px-0.5';
            delBtn.title = t('removeFavTitle', { path: favPath });
            delBtn.setAttribute('aria-label', t('removeFavTitle', { path: favPath }));
            delBtn.textContent = '×';
            delBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                AnkiApp.favorites.remove(favPath);
            });

            chip.appendChild(applyBtn);
            chip.appendChild(delBtn);
            containerEl.appendChild(chip);
        });

        const addFavBtn = document.createElement('button');
        addFavBtn.type = 'button';
        addFavBtn.className = 'prefix-btn text-[10px] px-1.5 py-0.5';
        addFavBtn.title = t('addFavTitle');
        addFavBtn.textContent = '+';
        addFavBtn.addEventListener('click', () => toggleInlineFavAdd());
        containerEl.appendChild(addFavBtn);
    };

    const renderDecksMemoryBar = () => {
        const wrapper = document.getElementById('apkg-decks-memory-wrapper');
        const listEl = document.getElementById('apkg-decks-memory-list');
        if (!wrapper || !listEl) return;

        const decks = getAllDecksInMemory();
        const showBar = state.appMode === 'apkg' && (decks.length > 1 || state.exportQueue.length > 0);
        wrapper.classList.toggle('hidden', !showBar);
        wrapper.classList.toggle('flex', showBar);
        if (!showBar) return;

        const currentPath = getDeckPath();
        listEl.innerHTML = '';

        decks.forEach(({ path, count }) => {
            const isActive = path === currentPath;
            const leaf = path.split('::').pop();

            const pill = document.createElement('div');
            pill.className = `inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] transition-colors ${
                isActive
                    ? 'border-theme-accent bg-theme-accent text-black font-bold'
                    : 'border-theme-border bg-theme-bg text-gray-300 hover:border-theme-accent'
            }`;

            const selectBtn = document.createElement('button');
            selectBtn.type = 'button';
            selectBtn.className = 'inline-flex items-center gap-1 max-w-[140px]';
            selectBtn.title = `${path} (${count})`;
            selectBtn.innerHTML = `<span class="truncate">${utils.escapeHtml(leaf)}</span><span class="font-mono">(${count})</span>`;
            selectBtn.addEventListener('click', () => setPathFromString(path));
            pill.appendChild(selectBtn);

            if (count === 0 && !isActive) {
                const rmBtn = document.createElement('button');
                rmBtn.type = 'button';
                rmBtn.className = 'opacity-65 hover:text-red-400 leading-none px-0.5';
                rmBtn.title = t('removeEmptyDeckTitle');
                rmBtn.textContent = '×';
                rmBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    state.savedDeckPaths = state.savedDeckPaths.filter(p => p !== path);
                    AnkiApp.cloudSync?.recordTombstone?.('savedDeckPaths', path);
                    saveDeckPathsMemory();
                    renderDecksMemoryBar();
                });
                pill.appendChild(rmBtn);
            }

            listEl.appendChild(pill);
        });
    };

    const updateFavoriteButtonsState = () => {
        const fullPath = getDeckPath();
        const isFav = AnkiApp.favorites?.has(fullPath);
        ['btn-save-fav-config', 'btn-save-fav-modal'].forEach((id) => {
            const btn = document.getElementById(id);
            if (!btn) return;
            btn.innerHTML = isFav ? AnkiApp.icons.starFilled : AnkiApp.icons.starOutline;
            btn.title = isFav
                ? t('removeFavTitle', { path: fullPath })
                : t('savePathFavTitle', { path: fullPath });
            btn.classList.toggle('text-theme-accent', !!isFav);
        });
    };

    const updatePathTextLightweight = () => {
        const fullPath = getDeckPath();
        const modalPreview = document.getElementById('apkg-path-preview-modal');
        if (modalPreview) modalPreview.textContent = fullPath;
        if (state.appMode === 'apkg') utils.updateActiveDeckBadge(fullPath);
        updateFavoriteButtonsState();

        const filenameInput = document.getElementById('apkg-filename-input');
        if (filenameInput && !filenameInput.dataset.userEdited) {
            const deckGroups = getDeckGroupsFromQueue();
            const overrideAll = document.getElementById('apkg-override-all-paths')?.checked ?? false;
            if (deckGroups.size > 1 && !overrideAll) {
                const roots = new Set(Array.from(deckGroups.keys()).map(p => p.split('::')[0]));
                const prefix = roots.size === 1 ? Array.from(roots)[0] : 'Anki';
                filenameInput.value = sanitizeFilename(`${prefix}_Super_Paquet`);
            } else {
                const leaf = getCleanSegments().pop();
                filenameInput.value = sanitizeFilename(leaf);
            }
        }
    };

    const updatePathPreviews = () => {
        updatePathTextLightweight();
        const fullPath = getDeckPath();
        renderDecksMemoryBar();
        renderFavoritesInto(document.getElementById('apkg-favorites-config'), {
            activePath: fullPath,
            onSelect: (favPath) => setPathFromString(favPath)
        });
    };

    const renderPathBuilderInto = (containerEl, focusIndex = null, { compact = false } = {}) => {
        if (!containerEl) return;
        containerEl.innerHTML = '';

        state.exportPathSegments.forEach((seg, idx) => {
            if (idx > 0) {
                const sep = document.createElement('span');
                sep.className = compact
                    ? 'apkg-crumb-sep text-[10px] font-mono font-semibold text-theme-accent select-none'
                    : 'text-[11px] font-mono font-bold text-theme-accent select-none';
                sep.textContent = '::';
                containerEl.appendChild(sep);
            }

            const pill = document.createElement('div');
            pill.className = compact
                ? 'apkg-crumb-seg flex items-center gap-0.5 rounded px-1 py-0.5'
                : 'flex items-center bg-theme-bg border border-theme-border rounded px-1.5 py-0.5 gap-1 focus-within:border-theme-accent';

            const input = document.createElement('input');
            input.type = 'text';
            input.value = seg;
            input.placeholder = idx === 0 ? t('folderPlaceholder') : t('subfolderPlaceholder');
            input.className = compact
                ? 'inline-clean-input bg-transparent text-xs text-theme-text focus:outline-none min-w-[60px] max-w-[155px]'
                : 'inline-clean-input bg-transparent text-xs text-theme-text focus:outline-none min-w-[66px] max-w-[165px]';
            const calcSegWidth = (val) => {
                const phLen = (input.placeholder || '').length;
                const charBasis = val.length > 0 ? val.length : Math.max(seg.length, phLen);
                return `${Math.max(compact ? 66 : 74, (charBasis + 1.5) * (compact ? 6.8 : 7.2))}px`;
            };
            input.style.width = calcSegWidth(seg);

            input.addEventListener('input', (e) => {
                const val = e.target.value;
                if (val.includes('::')) {
                    const splitParts = val.split('::');
                    state.exportPathSegments.splice(idx, 1, ...splitParts);
                    savePathSegments();
                    syncAllPathBuilders(idx + splitParts.length - 1);
                    return;
                }
                state.exportPathSegments[idx] = val;
                input.style.width = calcSegWidth(val);
                savePathSegments();
                updatePathTextLightweight();
            });

            input.addEventListener('blur', () => { renderDecksMemoryBar(); });

            input.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    e.stopPropagation();
                    state.exportPathSegments.splice(idx + 1, 0, '');
                    savePathSegments();
                    syncAllPathBuilders(idx + 1);
                } else if (e.key === 'Backspace' && input.value === '' && state.exportPathSegments.length > 1) {
                    e.preventDefault();
                    state.exportPathSegments.splice(idx, 1);
                    savePathSegments();
                    syncAllPathBuilders(Math.max(0, idx - 1));
                }
            });

            pill.appendChild(input);

            if (state.exportPathSegments.length > 1) {
                const delBtn = document.createElement('button');
                delBtn.type = 'button';
                delBtn.className = compact
                    ? 'apkg-crumb-del text-gray-500 hover:text-red-400 text-xs leading-none px-0.5'
                    : 'text-gray-500 hover:text-red-400 text-xs leading-none px-0.5';
                delBtn.title = t('deleteLevelTitle');
                delBtn.setAttribute('aria-label', t('deleteLevelTitle'));
                delBtn.textContent = '×';
                delBtn.addEventListener('click', () => {
                    state.exportPathSegments.splice(idx, 1);
                    savePathSegments();
                    syncAllPathBuilders();
                });
                pill.appendChild(delBtn);
            }

            containerEl.appendChild(pill);

            if (focusIndex === idx) {
                requestAnimationFrame(() => {
                    input.focus();
                    input.setSelectionRange(input.value.length, input.value.length);
                });
            }
        });

        const addBtn = document.createElement('button');
        addBtn.type = 'button';
        addBtn.className = compact
            ? 'apkg-add-level-btn apkg-crumb-add text-[10px] px-1.5 py-0.5 font-semibold ml-auto'
            : 'prefix-btn apkg-add-level-btn text-[10px] px-1.5 py-0.5 font-semibold';
        addBtn.title = t('addSubfolderTitle');
        addBtn.textContent = compact ? t('addLevelBtn') : t('addSubfolderBtn');
        addBtn.addEventListener('click', () => {
            state.exportPathSegments.push('');
            savePathSegments();
            syncAllPathBuilders(state.exportPathSegments.length - 1);
        });
        containerEl.appendChild(addBtn);
    };

    const syncAllPathBuilders = (focusIndex = null) => {
        const modal = document.getElementById('export-apkg-modal');
        const isModalOpen = modal && !modal.classList.contains('hidden');
        renderPathBuilderInto(document.getElementById('apkg-path-builder-config'), !isModalOpen ? focusIndex : null, { compact: true });
        renderPathBuilderInto(document.getElementById('apkg-path-builder-modal'), isModalOpen ? focusIndex : null, { compact: false });
        updatePathPreviews();
    };

    // --- Édition d'une carte déjà dans le lot ---
    const updateEditingUI = () => {
        const banner = document.getElementById('editing-card-banner');
        const bannerText = document.getElementById('editing-card-label');
        const btnSubmit = document.getElementById('btn-submit');
        const isEditing = !!state.editingCardId;

        if (banner) {
            banner.classList.toggle('hidden', !isEditing);
            banner.classList.toggle('flex', isEditing);
        }
        if (isEditing) {
            const idx = state.exportQueue.findIndex(c => c.id === state.editingCardId);
            if (bannerText) {
                bannerText.textContent = idx !== -1
                    ? t('editingCardNum', { num: idx + 1 })
                    : t('editingCardBanner');
            }
            if (btnSubmit) btnSubmit.textContent = t('saveEditBtn');
        } else {
            updateQueueUI();
        }
    };

    const loadCapturesFromMediaRefs = async (refs = []) => {
        const list = [];
        let missingCount = 0;
        for (const ref of refs) {
            const rec = await getMediaRecord(ref.id);
            const dataUrl = await mediaRecordToDataUrl(rec);
            if (dataUrl) {
                list.push({
                    id: ref.id,
                    dataUrl,
                    originalDataUrl: null,
                    annotations: Array.isArray(ref.annotations) ? JSON.parse(JSON.stringify(ref.annotations)) : [],
                    naturalWidth: Number(ref.width) > 0 ? Math.round(Number(ref.width)) : 0,
                    naturalHeight: Number(ref.height) > 0 ? Math.round(Number(ref.height)) : 0
                });
            } else {
                missingCount++;
            }
        }
        return { captures: list, missingCount };
    };

    const startEditingCard = async (cardId) => {
        const card = state.exportQueue.find(c => c.id === cardId);
        if (!card) return;

        const [rectoRes, versoRes] = await Promise.all([
            loadCapturesFromMediaRefs(card.rectoMedia),
            loadCapturesFromMediaRefs(card.versoMedia)
        ]);

        if (rectoRes.missingCount + versoRes.missingCount > 0) {
            utils.showMessage(t('editMissingMediaErr'), true);
            return;
        }

        if (!state.editingCardId) {
            editingBackup = {
                front: dom.frontInput.value,
                back: dom.backInput.value,
                captures: {
                    recto: state.captures.recto.map(utils.cloneCapture),
                    verso: state.captures.verso.map(utils.cloneCapture)
                },
                pathSegments: [...state.exportPathSegments],
                modelName: dom.modelInput.value,
                tags: [...(state.activeTags || [])]
            };
        }

        utils.bumpDraftGeneration?.();
        state.editingCardId = card.id;
        editingBaseRev = Number(card.updatedAt) || Number(card.createdAt) || 0;
        dom.frontInput.value = card.rectoText || '';
        dom.backInput.value = card.versoText || '';
        state.captures = { recto: rectoRes.captures, verso: versoRes.captures };
        AnkiApp.editor?.setActiveTags?.(card.tags || [], { pushUndo: false });
        if (card.modelName) {
            dom.modelInput.value = card.modelName;
            const lbl = document.getElementById('model-summary-label');
            if (lbl) lbl.textContent = card.modelName;
        }
        setPathFromString(card.deckPath || 'Default');

        AnkiApp.editor.renderCaptures();
        utils.updateMathPreview('recto');
        utils.updateMathPreview('verso');
        closeExportModal({ restoreFocus: false });
        updateEditingUI();
        AnkiApp.undo?.updateButton?.();
        dom.frontInput.focus();
        utils.showMessage(t('cardLoadedForEditMsg'));
    };

    const cancelEditingCard = (restoreBackup = true) => {
        if (!state.editingCardId) return;
        const finishedEditId = state.editingCardId;
        state.editingCardId = null;
        editingBaseRev = 0;
        utils.bumpDraftGeneration?.();

        if (restoreBackup && editingBackup) {
            dom.frontInput.value = editingBackup.front;
            dom.backInput.value = editingBackup.back;
            state.captures = {
                recto: editingBackup.captures.recto.map(utils.cloneCapture),
                verso: editingBackup.captures.verso.map(utils.cloneCapture)
            };
            AnkiApp.editor?.setActiveTags?.(editingBackup.tags || [], { pushUndo: false });
            state.exportPathSegments = [...editingBackup.pathSegments];
            dom.modelInput.value = editingBackup.modelName;
            const lbl = document.getElementById('model-summary-label');
            if (lbl) lbl.textContent = editingBackup.modelName || 'Basique';
            savePathSegments();
            syncAllPathBuilders();
            AnkiApp.editor.renderCaptures();
            utils.updateMathPreview('recto');
            utils.updateMathPreview('verso');
        }
        editingBackup = null;
        AnkiApp.undo?.purgeEditingScope?.(finishedEditId);
        updateEditingUI();
    };

    // --- Mise à jour de l'interface selon le mode ---
    const updateQueueUI = () => {
        const count = state.exportQueue.length;
        const deckGroups = getDeckGroupsFromQueue();
        const deckCount = deckGroups.size;
        const countLabel = document.getElementById('apkg-queue-count');
        const btnOpenModal = document.getElementById('btn-open-export-modal');
        const btnSubmit = document.getElementById('btn-submit');

        if (countLabel) {
            if (deckCount > 1) {
                const mainSpan = document.createElement('span');
                mainSpan.className = 'apkg-queue-main';
                mainSpan.textContent = t('queueCardsReady', { count, s: plural(count) });
                const subSpan = document.createElement('span');
                subSpan.className = 'apkg-queue-sub';
                subSpan.textContent = t('queueDecksCount', { decks: deckCount, s: plural(deckCount) });
                countLabel.replaceChildren(mainSpan, subSpan);
            } else if (count === 0) {
                countLabel.textContent = t('queueEmptyLabel');
            } else {
                countLabel.textContent = t('queueCardsReady', { count, s: plural(count) });
            }
            countLabel.disabled = count === 0;
        }
        if (btnOpenModal) btnOpenModal.disabled = count === 0;
        if (btnSubmit && state.appMode === 'apkg') {
            if (state.editingCardId) btnSubmit.textContent = t('saveEditBtn');
            else btnSubmit.textContent = count > 0 ? t('addToBatchCountBtn', { count }) : t('addToBatchBtn');
        }
        renderDecksMemoryBar();
    };

    const setMode = (mode) => {
        const targetMode = mode === 'apkg' ? 'apkg' : 'direct';
        if (targetMode !== 'apkg' && state.editingCardId) cancelEditingCard(true);
        state.appMode = targetMode;
        try { localStorage.setItem('anki_creator_mode', state.appMode); } catch {}
        AnkiApp.cloudSync?.markPrefsDirty?.();

        const isApkg = state.appMode === 'apkg';
        const btnDirect = document.getElementById('btn-mode-direct');
        const btnApkg = document.getElementById('btn-mode-apkg');
        const directSection = document.getElementById('deck-picker-wrapper');
        const pathConfig = document.getElementById('apkg-path-config-wrapper');
        const exportBar = document.getElementById('apkg-export-bar');
        const btnSync = document.getElementById('btn-sync-decks');
        const btnSubmit = document.getElementById('btn-submit');
        const statusDot = document.getElementById('status-dot');
        const statusText = document.getElementById('status-text');

        if (btnDirect && btnApkg) {
            btnDirect.classList.toggle('bg-theme-accent', !isApkg);
            btnDirect.classList.toggle('text-black', !isApkg);
            btnDirect.classList.toggle('text-gray-400', isApkg);
            btnDirect.setAttribute('aria-pressed', !isApkg ? 'true' : 'false');
            btnApkg.classList.toggle('bg-theme-accent', isApkg);
            btnApkg.classList.toggle('text-black', isApkg);
            btnApkg.classList.toggle('text-gray-400', !isApkg);
            btnApkg.setAttribute('aria-pressed', isApkg ? 'true' : 'false');
        }

        if (directSection) directSection.classList.toggle('hidden', isApkg);
        if (pathConfig) {
            pathConfig.classList.toggle('hidden', !isApkg);
            pathConfig.classList.toggle('flex', isApkg);
        }
        if (exportBar) {
            exportBar.classList.toggle('hidden', !isApkg);
            exportBar.classList.toggle('flex', isApkg);
        }
        if (btnSync) btnSync.classList.toggle('hidden', isApkg);
        const apiKeyRow = document.getElementById('settings-ankiconnect-key-row');
        if (apiKeyRow) {
            apiKeyRow.classList.toggle('hidden', isApkg);
            apiKeyRow.classList.toggle('flex', !isApkg);
        }
        const statusPill = document.getElementById('status-pill');
        if (statusPill) {
            statusPill.classList.toggle('hidden', isApkg);
            statusPill.classList.toggle('flex', !isApkg);
        }

        if (isApkg) {
            if (dom.msgBox?.dataset?.ankiError === '1') {
                dom.msgBox.classList.add('hidden');
                dom.msgBox.dataset.ankiError = '';
            }
            if (statusDot) statusDot.className = 'w-2 h-2 rounded-full bg-amber-400 shadow-[0_0_5px_#fbbf24]';
            if (statusText) statusText.textContent = t('statusApkgMode');
            syncAllPathBuilders();
            updateQueueUI();
            utils.updateActiveDeckBadge(getDeckPath());
        } else {
            if (btnSubmit) btnSubmit.textContent = t('createCardBtn');
            renderDecksMemoryBar();
            utils.updateActiveDeckBadge(dom.deckHiddenInput.value || 'Default');
            if (AnkiApp.anki && AnkiApp.anki.checkAnki) AnkiApp.anki.checkAnki();
        }
    };

    // --- Ajout / Modification / Suppression de cartes (Blobs off-RAM) ---
    let isAddingCard = false;

    const addSyntheticDemoCard = async ({ rectoText = '', versoText = '', deckPath = null } = {}) => {
        const cardItem = {
            id: `tour_card_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            guid: randomGuid(),
            rectoText: String(rectoText || ''),
            versoText: String(versoText || ''),
            rectoMedia: [],
            versoMedia: [],
            deckPath: deckPath || getDeckPath(),
            modelName: dom.modelInput?.value?.trim?.() || t('defaultModelName'),
            tags: [],
            createdAt: Date.now()
        };
        try {
            await saveCardWithMediaToDB(cardItem, []);
        } catch (err) {
            console.warn('Carte de démo non persistée :', err);
        }
        state.exportQueue.push(cardItem);
        updateQueueUI();
        return cardItem.id;
    };

    const addCurrentCard = async () => {
        if (isAddingCard) return;
        const rectoText = dom.frontInput.value.trim();
        const versoText = dom.backInput.value.trim();
        const modelName = dom.modelInput.value.trim() || t('defaultModelName');
        const deckPath = getDeckPath();
        const tags = AnkiApp.editor?.getActiveTags?.() || [];

        if (!rectoText && state.captures.recto.length === 0) return utils.showMessage(t('frontEmptyErr'), true);
        if (!versoText && state.captures.verso.length === 0) return utils.showMessage(t('backEmptyErr'), true);

        isAddingCard = true;
        try {
        try { localStorage.setItem('anki_last_model', modelName); } catch {}
        registerDeckPathInMemory(deckPath);

        const mediaRecords = [];
        const rectoMedia = [];
        const versoMedia = [];
        state.captures.recto.forEach((cap, idx) => {
            const { record, ref } = dataUrlToMediaRecord(cap, `r${idx}`);
            mediaRecords.push(record);
            rectoMedia.push(ref);
        });
        state.captures.verso.forEach((cap, idx) => {
            const { record, ref } = dataUrlToMediaRecord(cap, `v${idx}`);
            mediaRecords.push(record);
            versoMedia.push(ref);
        });

        const showIdbWriteError = (err) => {
            const isQuota = err?.name === 'QuotaExceededError' || /quota/i.test(String(err?.message || ''));
            utils.showMessage(t(isQuota ? 'idbQuotaErr' : 'idbSaveErr'), true);
        };

        if (state.editingCardId) {
            const finishedEditId = state.editingCardId;
            const existing = state.exportQueue.find(c => c.id === finishedEditId);
            const latestInDb = existing ? await getCardMetaFromDB(finishedEditId) : null;
            const latestRev = latestInDb ? (Number(latestInDb.updatedAt) || Number(latestInDb.createdAt) || 0) : 0;
            const hasConcurrentEdit = Boolean(existing && latestInDb && editingBaseRev > 0 && latestRev > editingBaseRev);
            let savedAsCopy = false;

            if (hasConcurrentEdit) {
                const copyNow = Date.now();
                const copyCard = {
                    id: `card_${copyNow}_${Math.random().toString(36).slice(2, 7)}`,
                    guid: randomGuid(),
                    rectoText,
                    versoText,
                    rectoMedia,
                    versoMedia,
                    deckPath,
                    modelName,
                    tags,
                    createdAt: copyNow,
                    updatedAt: copyNow
                };
                try {
                    await saveCardWithMediaToDB(copyCard, mediaRecords);
                } catch (err) {
                    showIdbWriteError(err);
                    return;
                }
                state.exportQueue = await loadQueueFromDB();
                savedAsCopy = true;
            } else if (existing) {
                const oldMediaIds = [
                    ...(existing.rectoMedia || []).map(m => m.id),
                    ...(existing.versoMedia || []).map(m => m.id)
                ];
                const updatedCard = {
                    ...existing,
                    guid: typeof existing.guid === 'string' && existing.guid ? existing.guid : randomGuid(),
                    rectoText,
                    versoText,
                    rectoMedia,
                    versoMedia,
                    deckPath,
                    modelName,
                    tags,
                    updatedAt: Math.max(Date.now(), latestRev + 1)
                };
                try {
                    await saveCardWithMediaToDB(updatedCard, mediaRecords, oldMediaIds);
                } catch (err) {
                    showIdbWriteError(err);
                    return;
                }
                Object.assign(existing, updatedCard);
            } else {
                const copyNow = Date.now();
                const recreatedCard = {
                    id: finishedEditId,
                    guid: randomGuid(),
                    rectoText,
                    versoText,
                    rectoMedia,
                    versoMedia,
                    deckPath,
                    modelName,
                    tags,
                    createdAt: copyNow,
                    updatedAt: copyNow
                };
                try {
                    await saveCardWithMediaToDB(recreatedCard, mediaRecords);
                } catch (err) {
                    showIdbWriteError(err);
                    return;
                }
                state.exportQueue.push(recreatedCard);
            }
            state.editingCardId = null;
            editingBackup = null;
            editingBaseRev = 0;
            utils.bumpDraftGeneration?.();
            AnkiApp.undo?.purgeEditingScope?.(finishedEditId);
            notifyOtherTabs();

            dom.frontInput.value = '';
            dom.backInput.value = '';
            utils.updateMathPreview('recto');
            utils.updateMathPreview('verso');
            state.captures = { recto: [], verso: [] };
            AnkiApp.editor.renderCaptures();
            AnkiApp.editor.clearActiveTagsIfNotSticky?.();
            AnkiApp.editor.clearDraft?.();
            utils.setMathTarget(dom.frontInput, t('frontLabel'));
            updateEditingUI();
            updateQueueUI();
            utils.showMessage(t(savedAsCopy ? 'multiTabEditSavedAsCopyMsg' : 'cardEditedMsg'));
            return;
        }

        const createNow = Date.now();
        const cardItem = {
            id: `card_${createNow}_${Math.random().toString(36).slice(2, 7)}`,
            guid: randomGuid(),
            rectoText,
            versoText,
            rectoMedia,
            versoMedia,
            deckPath,
            modelName,
            tags,
            createdAt: createNow,
            updatedAt: createNow
        };

        try {
            await saveCardWithMediaToDB(cardItem, mediaRecords);
        } catch (err) {
            showIdbWriteError(err);
            return;
        }

        AnkiApp.undo.push(t('undoExportAdd'), 'export_add', { exportedCardId: cardItem.id });
        utils.bumpDraftGeneration?.();

        state.exportQueue.push(cardItem);
        notifyOtherTabs();
        AnkiApp.stats?.increment(1);
        updateQueueUI();

        dom.frontInput.value = '';
        dom.backInput.value = '';
        utils.updateMathPreview('recto');
        utils.updateMathPreview('verso');
        state.captures = { recto: [], verso: [] };
        AnkiApp.editor.renderCaptures();
        AnkiApp.editor.clearActiveTagsIfNotSticky?.();
        AnkiApp.editor.clearDraft?.();
        utils.setMathTarget(dom.frontInput, t('frontLabel'));

        utils.showMessage(t('cardAddedToBatchMsg', { deck: deckPath.split('::').pop(), count: state.exportQueue.length }));
        } finally {
            isAddingCard = false;
        }
    };

    const removeCardById = async (cardId) => {
        if (state.editingCardId === cardId) cancelEditingCard(false);
        const idx = state.exportQueue.findIndex(c => c.id === cardId);
        if (idx !== -1) {
            const [removed] = state.exportQueue.splice(idx, 1);
            const mediaIds = [
                ...(removed.rectoMedia || []).map(m => m.id),
                ...(removed.versoMedia || []).map(m => m.id)
            ];
            await deleteCardAndMediaFromDB(cardId, mediaIds);
            notifyOtherTabs();
            updateQueueUI();
            renderModalCardList();
        }
    };

    const applyDeckRenameInQueue = async (oldPath, rawNewPath) => {
        const newPath = AnkiApp.favorites?.normalize(rawNewPath) || String(rawNewPath || '').trim();
        inlineEditingDeckPath = null;
        if (!newPath || newPath === oldPath) { renderModalCardList(); return; }

        const changedPairs = [];
        state.exportQueue.forEach((card) => {
            if ((card.deckPath || 'Default') === oldPath) {
                changedPairs.push({ card, next: { ...card, deckPath: newPath } });
            }
        });
        try {
            await saveManyCardsMetaToDB(changedPairs.map((p) => p.next));
        } catch (err) {
            const isQuota = err?.name === 'QuotaExceededError' || /quota/i.test(String(err?.message || ''));
            utils.showMessage(t(isQuota ? 'idbQuotaErr' : 'idbSaveErr'), true);
            renderModalCardList();
            return;
        }
        changedPairs.forEach(({ card }) => {
            card.deckPath = newPath;
        });
        notifyOtherTabs();

        state.savedDeckPaths = state.savedDeckPaths.map(p => (p === oldPath ? newPath : p));
        registerDeckPathInMemory(newPath);
        saveDeckPathsMemory();

        if (openAccordionPaths.has(oldPath)) {
            openAccordionPaths.delete(oldPath);
            openAccordionPaths.add(newPath);
        }
        if (getDeckPath() === oldPath) setPathFromString(newPath);
        updateQueueUI();
        renderModalCardList();
        utils.showMessage(t('deckRenamedMsg', { path: newPath }));
    };

    const clearQueue = async (askConfirm = true) => {
        const count = state.exportQueue.length;
        if (count === 0) return;
        if (askConfirm && !window.confirm(t('confirmClearQueue', { count, s: plural(count) }))) {
            return;
        }
        if (state.editingCardId) cancelEditingCard(false);
        const cardIds = state.exportQueue.map((c) => c.id);
        const mediaIds = state.exportQueue.flatMap((c) => [
            ...(c.rectoMedia || []).map((m) => m.id),
            ...(c.versoMedia || []).map((m) => m.id)
        ]);
        state.exportQueue = [];
        state.savedDeckPaths = [];
        inlineEditingDeckPath = null;
        openAccordionPaths.clear();
        saveDeckPathsMemory();
        await deleteCardsAndMediaFromDB(cardIds, mediaIds);
        notifyOtherTabs();
        updateQueueUI();
        renderModalCardList();
        utils.showMessage(t('batchCleared'));
    };

    // --- Modale pré-exportation 2 colonnes (accordéons + recherche) ---
    const setModalExportStyle = (style) => {
        modalExportStyle = style === 'zip' ? 'zip' : 'super';
        const btnSuper = document.getElementById('btn-export-style-super');
        const btnZip = document.getElementById('btn-export-style-zip');
        const filenameRow = document.getElementById('apkg-filename-block');

        if (btnSuper && btnZip) {
            const isSuper = modalExportStyle === 'super';
            btnSuper.classList.toggle('active', isSuper);
            btnZip.classList.toggle('active', !isSuper);
        }
        if (filenameRow) filenameRow.classList.toggle('hidden', modalExportStyle === 'zip');
        updateModalExportButtons();
    };

    const updateModalExportButtons = () => {
        const deckGroups = getDeckGroupsFromQueue();
        const deckCount = deckGroups.size;
        const totalCards = state.exportQueue.length;
        const styleBlock = document.getElementById('apkg-export-style-block');
        const overrideBox = document.getElementById('apkg-override-details');
        const overrideAll = document.getElementById('apkg-override-all-paths')?.checked ?? false;
        const btnDownload = document.getElementById('btn-download-apkg');

        if (styleBlock) {
            styleBlock.classList.toggle('hidden', deckCount <= 1);
            styleBlock.classList.toggle('flex', deckCount > 1);
        }
        if (overrideBox) {
            overrideBox.classList.toggle('hidden', deckCount <= 1 && modalExportStyle === 'super');
        }
        if (deckCount <= 1) {
            modalExportStyle = 'super';
            const filenameRow = document.getElementById('apkg-filename-block');
            if (filenameRow) filenameRow.classList.remove('hidden');
        }

        if (btnDownload) {
            btnDownload.disabled = totalCards === 0;
            if (deckCount > 1 && modalExportStyle === 'zip') {
                btnDownload.textContent = t('downloadSeparateZipBtn', { count: deckCount });
            } else if (deckCount > 1 && !overrideAll) {
                btnDownload.textContent = t('downloadSuperApkgBtn', { count: deckCount });
            } else {
                btnDownload.textContent = t('downloadApkgBtn');
            }
        }
    };

    const renderModalCardList = () => {
        const listEl = document.getElementById('apkg-modal-card-list');
        const summaryEl = document.getElementById('apkg-modal-summary');
        const searchWrap = document.getElementById('apkg-modal-search-wrap');
        if (!listEl) return;

        const totalCards = state.exportQueue.length;
        const deckGroups = getDeckGroupsFromQueue();
        const deckCount = deckGroups.size;

        let totalImages = 0;
        let totalMediaBytes = 0;
        state.exportQueue.forEach((c) => {
            [...(c.rectoMedia || []), ...(c.versoMedia || [])].forEach((m) => {
                totalImages++;
                totalMediaBytes += Number(m.bytes) || 0;
            });
        });

        if (summaryEl) {
            const sizePart = totalImages > 0 ? ` · ~${utils.formatBytes(totalMediaBytes)}` : '';
            summaryEl.textContent = t('exportSummary', {
                cards: totalCards,
                cs: plural(totalCards),
                decks: deckCount,
                ds: plural(deckCount),
                imgs: totalImages,
                is: plural(totalImages),
                size: sizePart
            });
        }

        if (searchWrap) searchWrap.classList.toggle('hidden', totalCards < 6);

        listEl.innerHTML = '';
        if (totalCards === 0) {
            listEl.innerHTML = `<div class="text-xs text-gray-500 text-center py-6">${utils.escapeHtml(t('noCardsInBatch'))}</div>`;
            updateModalExportButtons();
            return;
        }

        const normQ = modalSearchQuery.trim().toLowerCase();
        const defaultExpandAll = totalCards <= 25 || normQ.length > 0;

        let renderedGroups = 0;
        let globalIndex = 0;

        for (const [deckPath, cards] of deckGroups.entries()) {
            const deckMatches = normQ && deckPath.toLowerCase().includes(normQ);
            const filteredCards = normQ && !deckMatches
                ? cards.filter(c =>
                    (c.rectoText || '').toLowerCase().includes(normQ) ||
                    (c.versoText || '').toLowerCase().includes(normQ) ||
                    (Array.isArray(c.tags) && c.tags.some(tag => tag.toLowerCase().includes(normQ)))
                )
                : cards;

            if (filteredCards.length === 0) {
                globalIndex += cards.length;
                continue;
            }
            renderedGroups++;

            const isExpanded = defaultExpandAll || openAccordionPaths.has(deckPath) || inlineEditingDeckPath === deckPath;
            const groupEl = document.createElement('div');
            groupEl.className = 'flex flex-col gap-1.5 bg-theme-dark border border-theme-border rounded-lg p-2.5';

            const groupHeader = document.createElement('div');
            groupHeader.className = 'flex flex-wrap items-center justify-between gap-2';

            const toggleBtn = document.createElement('button');
            toggleBtn.type = 'button';
            toggleBtn.className = 'flex items-center gap-1.5 min-w-[150px] flex-1 text-left text-xs font-mono font-bold text-theme-accent';
            toggleBtn.title = t('toggleDeckCardsTitle', { path: deckPath });
            toggleBtn.innerHTML = `
                <svg class="w-3.5 h-3.5 shrink-0 transition-transform ${isExpanded ? 'rotate-180' : ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7"/></svg>
                ${AnkiApp.icons.deck}
                <span class="truncate">${utils.escapeHtml(deckPath)}</span>
            `;
            toggleBtn.addEventListener('click', () => {
                if (defaultExpandAll && !openAccordionPaths.has(deckPath)) {
                    cardsWrapper.classList.toggle('hidden');
                    toggleBtn.querySelector('svg')?.classList.toggle('rotate-180');
                    return;
                }
                if (isExpanded) openAccordionPaths.delete(deckPath);
                else openAccordionPaths.add(deckPath);
                renderModalCardList();
            });

            const groupActions = document.createElement('div');
            groupActions.className = 'flex items-center gap-1.5 shrink-0 ml-auto';

            const countBadge = document.createElement('span');
            countBadge.className = 'text-[10px] font-mono text-gray-400';
            countBadge.textContent = `${filteredCards.length} ${i18n?.isEnglish?.() ? 'card' : 'carte'}${plural(filteredCards.length)}`;

            const renameBtn = document.createElement('button');
            renameBtn.type = 'button';
            renameBtn.className = 'prefix-btn text-[10px] px-2 py-0.5 inline-flex items-center gap-1';
            renameBtn.title = t('renamePathTitle');
            renameBtn.innerHTML = inlineEditingDeckPath === deckPath
                ? `<span>${utils.escapeHtml(t('closeLabel'))}</span>`
                : `${AnkiApp.icons.edit}<span>${utils.escapeHtml(t('renamePathBtn'))}</span>`;
            renameBtn.addEventListener('click', () => {
                inlineEditingDeckPath = inlineEditingDeckPath === deckPath ? null : deckPath;
                renderModalCardList();
            });

            const singleExportBtn = document.createElement('button');
            singleExportBtn.type = 'button';
            singleExportBtn.className = 'prefix-btn text-[10px] px-2 py-0.5 inline-flex items-center gap-1';
            singleExportBtn.title = t('downloadSingleDeckTitle');
            singleExportBtn.innerHTML = `${AnkiApp.icons.download}<span>.apkg</span>`;
            singleExportBtn.addEventListener('click', () => downloadSingleDeckFromQueue(deckPath, cards, singleExportBtn));

            groupActions.appendChild(countBadge);
            groupActions.appendChild(renameBtn);
            if (deckCount > 1) groupActions.appendChild(singleExportBtn);

            groupHeader.appendChild(toggleBtn);
            groupHeader.appendChild(groupActions);
            groupEl.appendChild(groupHeader);

            if (inlineEditingDeckPath === deckPath) {
                const editorBar = document.createElement('div');
                editorBar.className = 'flex items-center gap-1.5 bg-theme-bg border border-theme-accent rounded p-1.5 mt-1';

                const pathInput = document.createElement('input');
                pathInput.type = 'text';
                pathInput.value = deckPath;
                pathInput.className = 'inline-clean-input bg-transparent text-xs font-mono text-theme-text flex-1 min-w-0 focus:outline-none';
                pathInput.placeholder = t('renamePathPlaceholder');
                pathInput.addEventListener('keydown', (e) => {
                    if (e.key === 'Enter') { e.preventDefault(); applyDeckRenameInQueue(deckPath, pathInput.value); }
                    else if (e.key === 'Escape') { e.preventDefault(); inlineEditingDeckPath = null; renderModalCardList(); }
                });

                const okBtn = document.createElement('button');
                okBtn.type = 'button';
                okBtn.className = 'bg-theme-accent text-black text-[11px] font-bold px-2.5 py-1 rounded shrink-0';
                okBtn.textContent = 'OK';
                okBtn.addEventListener('click', () => applyDeckRenameInQueue(deckPath, pathInput.value));

                editorBar.appendChild(pathInput);
                editorBar.appendChild(okBtn);
                groupEl.appendChild(editorBar);

                requestAnimationFrame(() => { pathInput.focus(); pathInput.select(); });
            }

            const cardsWrapper = document.createElement('div');
            cardsWrapper.className = isExpanded ? 'flex flex-col gap-1.5 pt-1.5 border-t border-theme-border/50' : 'hidden';

            if (isExpanded) {
                filteredCards.forEach((card) => {
                    globalIndex++;
                    const row = document.createElement('div');
                    row.className = 'flex items-center justify-between gap-2 bg-theme-bg border border-theme-border rounded px-2.5 py-1.5 text-xs';

                    const rCount = (card.rectoMedia || []).length;
                    const vCount = (card.versoMedia || []).length;
                    const imgCount = rCount + vCount;
                    const titleText = card.rectoText || (rCount > 0 ? t('frontImgFallback') : t('cardDefaultTitle', { num: globalIndex }));

                    const tagsList = Array.isArray(card.tags) ? card.tags : [];
                    const tagsHtml = tagsList.length > 0
                        ? `<div class="flex flex-wrap gap-1 mt-0.5">${tagsList.map(tag => `<span class="tag-chip tag-chip-mini">${utils.escapeHtml(tag)}</span>`).join('')}</div>`
                        : '';

                    row.innerHTML = `
                        <div class="min-w-0 flex-1">
                            <div class="truncate font-medium text-theme-text">${globalIndex}. ${utils.escapeHtml(titleText)}</div>
                            <div class="text-[10px] text-gray-500 truncate">${imgCount > 0 ? t('imgCountLabel', { count: imgCount, s: plural(imgCount) }) : t('textOnly')} · ${utils.escapeHtml(card.modelName || t('defaultModelName'))}</div>
                            ${tagsHtml}
                        </div>
                    `;

                    const rowActions = document.createElement('div');
                    rowActions.className = 'flex items-center gap-1 shrink-0';

                    const editBtn = document.createElement('button');
                    editBtn.type = 'button';
                    editBtn.className = 'prefix-btn p-1 inline-flex items-center justify-center';
                    editBtn.title = t('editCardInEditorTitle');
                    editBtn.innerHTML = AnkiApp.icons.edit;
                    editBtn.addEventListener('click', () => startEditingCard(card.id));

                    const delBtn = document.createElement('button');
                    delBtn.type = 'button';
                    delBtn.className = 'text-gray-400 hover:text-red-400 px-1.5 py-0.5 rounded text-xs font-bold';
                    delBtn.title = t('removeCardFromBatchTitle');
                    delBtn.textContent = '×';
                    delBtn.addEventListener('click', () => removeCardById(card.id));

                    rowActions.appendChild(editBtn);
                    rowActions.appendChild(delBtn);
                    row.appendChild(rowActions);
                    cardsWrapper.appendChild(row);
                });
            } else {
                globalIndex += filteredCards.length;
            }

            groupEl.appendChild(cardsWrapper);
            listEl.appendChild(groupEl);
        }

        if (renderedGroups === 0) {
            listEl.innerHTML = `<div class="text-xs text-gray-500 text-center py-6">${utils.escapeHtml(t('noCardsMatchSearch'))}</div>`;
        }

        updateModalExportButtons();
    };

    const openExportModal = () => {
        if (state.exportQueue.length === 0) return utils.showMessage(t('addCardBeforeExport'), true);
        const modal = document.getElementById('export-apkg-modal');
        inlineEditingDeckPath = null;
        modalExportStyle = 'super';
        modalSearchQuery = '';

        const searchInput = document.getElementById('apkg-modal-search');
        if (searchInput) searchInput.value = '';
        const overrideCheckbox = document.getElementById('apkg-override-all-paths');
        if (overrideCheckbox) overrideCheckbox.checked = false;
        const overrideDetails = document.getElementById('apkg-override-details');
        if (overrideDetails) overrideDetails.open = false;
        const filenameInput = document.getElementById('apkg-filename-input');
        if (filenameInput) delete filenameInput.dataset.userEdited;

        modal.classList.remove('hidden');
        setModalExportStyle('super');
        syncAllPathBuilders();
        renderModalCardList();
        AnkiApp.modalFocus?.activate(modal);

        // Précharge JSZip + SQLite/WASM avant le clic sur Télécharger (évite l'expiration du geste sur iPadOS)
        getSqlJs().catch(() => {});
    };

    const closeExportModal = (options = {}) => {
        const modal = document.getElementById('export-apkg-modal');
        if (!modal || modal.classList.contains('hidden')) return;
        inlineEditingDeckPath = null;
        modal.classList.add('hidden');
        AnkiApp.modalFocus?.deactivate(modal, { restoreFocus: options.restoreFocus !== false });
    };

    // --- Moteur SQLite + JSZip (chargé à la demande) ---
    const fieldChecksum = (sfld) => parseInt(sha1Hex(sfld).slice(0, 8), 16);

    const deterministicAnkiId = (namespace, label) => {
        const norm = String(label || '').trim().toLowerCase();
        const hex = sha1Hex(`ankicreator:v1:${namespace}:${norm}`).slice(0, 12);
        return 1400000000000 + (parseInt(hex, 16) % 7000000000000);
    };

    const ensureApkgEngine = async () => {
        if (typeof window.__ANKI_ENSURE_APKG_LIBS__ === 'function') {
            await window.__ANKI_ENSURE_APKG_LIBS__();
        }
    };

    const getSqlJs = async () => {
        await ensureApkgEngine();
        if (!sqlInstancePromise) {
            if (typeof window.initSqlJs !== 'function') {
                throw new Error(t('sqlLibMissingErr'));
            }
            let initPromise;
            if (typeof window.__SQL_WASM_B64__ === 'string' && window.__SQL_WASM_B64__.length > 0) {
                const wasmBytes = base64ToUint8Array(window.__SQL_WASM_B64__);
                initPromise = window.initSqlJs({ wasmBinary: wasmBytes.buffer }).then((SQL) => {
                    window.__SQL_WASM_B64__ = null;
                    return SQL;
                });
            } else if (window.__ANKI_OFFLINE_STATUS__?.sql === 'local') {
                initPromise = window.initSqlJs({ locateFile: (file) => `lib/${file}` });
            } else {
                const SQL_WASM_CDN_URL = 'https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.10.3/sql-wasm.wasm';
                const SQL_WASM_SHA384_B64 = 'kSm0AH9ho89napVfNFf/kCRTH6xBoCS3qf/ATGJeYFQFKiegBMLhQ3aUIZBlYLpa';
                initPromise = (async () => {
                    const resp = await fetch(SQL_WASM_CDN_URL, { mode: 'cors', credentials: 'omit' });
                    if (!resp.ok) throw new Error(`sql-wasm.wasm HTTP ${resp.status}`);
                    const buf = await resp.arrayBuffer();
                    if (!window.crypto?.subtle) throw new Error('WebCrypto required to verify CDN sql-wasm.wasm');
                    const hash = new Uint8Array(await crypto.subtle.digest('SHA-384', buf));
                    const actualB64 = btoa(String.fromCharCode(...hash));
                    if (actualB64 !== SQL_WASM_SHA384_B64) {
                        throw new Error('CDN sql-wasm.wasm integrity mismatch');
                    }
                    return window.initSqlJs({ wasmBinary: buf });
                })();
            }
            sqlInstancePromise = initPromise.catch((err) => {
                sqlInstancePromise = null;
                throw err;
            });
        }
        return sqlInstancePromise;
    };

    const isIOSOrIPadOS = () => (
        /iPad|iPhone|iPod/.test(navigator.userAgent) ||
        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
    );

    let activeReadyDownloadUrl = null;

    const getShareableFile = (blob, filename) => {
        if (typeof File !== 'function' || typeof navigator.share !== 'function') return null;
        const candidates = [blob.type || 'application/octet-stream', ''];
        for (const mime of candidates) {
            try {
                const fileObj = new File([blob], filename, { type: mime });
                if (!navigator.canShare || navigator.canShare({ files: [fileObj] })) {
                    return fileObj;
                }
            } catch {
                // Ignore et tente le type suivant
            }
        }
        return null;
    };

    let activeReadyDownloadKeyHandler = null;
    let activeReadyDownloadCloseTimer = null;

    const showIOSDownloadSheet = (blob, filename) => {
        if (activeReadyDownloadCloseTimer) {
            clearTimeout(activeReadyDownloadCloseTimer);
            activeReadyDownloadCloseTimer = null;
        }
        const existing = document.getElementById('anki-ios-download-sheet');
        if (existing) {
            AnkiApp.modalFocus?.deactivate(existing, { restoreFocus: false });
            existing.remove();
        }
        if (activeReadyDownloadKeyHandler) {
            document.removeEventListener('keydown', activeReadyDownloadKeyHandler, true);
            activeReadyDownloadKeyHandler = null;
        }
        if (activeReadyDownloadUrl) {
            URL.revokeObjectURL(activeReadyDownloadUrl);
            activeReadyDownloadUrl = null;
        }

        const myUrl = URL.createObjectURL(blob);
        activeReadyDownloadUrl = myUrl;
        let myKeyHandler = null;
        let myCloseTimer = null;
        let closed = false;

        const overlay = document.createElement('div');
        overlay.id = 'anki-ios-download-sheet';
        overlay.className = 'fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 backdrop-blur';
        overlay.style.zIndex = '60';
        overlay.setAttribute('role', 'dialog');
        overlay.setAttribute('aria-modal', 'true');

        const card = document.createElement('div');
        card.className = 'bg-theme-panel border border-theme-border rounded-xl p-5 w-full shadow-2xl relative flex flex-col gap-3.5 text-theme-text';
        card.style.maxWidth = '24rem';

        const closeSheet = () => {
            if (closed) return;
            closed = true;
            if (myCloseTimer) {
                clearTimeout(myCloseTimer);
                if (activeReadyDownloadCloseTimer === myCloseTimer) {
                    activeReadyDownloadCloseTimer = null;
                }
                myCloseTimer = null;
            }
            overlay.remove();
            if (myKeyHandler) {
                document.removeEventListener('keydown', myKeyHandler, true);
                if (activeReadyDownloadKeyHandler === myKeyHandler) {
                    activeReadyDownloadKeyHandler = null;
                }
                myKeyHandler = null;
            }
            AnkiApp.modalFocus?.deactivate(overlay);
            if (activeReadyDownloadUrl === myUrl) {
                activeReadyDownloadUrl = null;
            }
            setTimeout(() => URL.revokeObjectURL(myUrl), 60000);
        };

        myKeyHandler = (e) => {
            if (e.key === 'Escape') {
                e.preventDefault();
                e.stopImmediatePropagation();
                closeSheet();
            }
        };
        activeReadyDownloadKeyHandler = myKeyHandler;
        document.addEventListener('keydown', myKeyHandler, true);

        const closeIconBtn = document.createElement('button');
        closeIconBtn.type = 'button';
        closeIconBtn.className = 'absolute top-4 right-4 text-gray-400 hover:text-white transition-colors';
        closeIconBtn.title = t('closeEscTitle');
        closeIconBtn.innerHTML = '<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"></path></svg>';
        closeIconBtn.addEventListener('click', closeSheet);

        const header = document.createElement('div');
        header.className = 'pr-6 flex flex-col gap-0.5';

        const title = document.createElement('h2');
        title.className = 'text-lg font-bold text-theme-accent';
        title.textContent = t('iosSheetTitle');

        const desc = document.createElement('p');
        desc.className = 'text-xs text-gray-400';
        desc.textContent = t('iosSheetDesc');

        header.appendChild(title);
        header.appendChild(desc);

        const fileBox = document.createElement('div');
        fileBox.className = 'bg-theme-dark border border-theme-border rounded-lg px-3 py-2 flex items-center gap-2 text-xs font-mono text-theme-text';

        const fileIcon = document.createElement('span');
        fileIcon.className = 'text-theme-accent shrink-0 flex items-center';
        fileIcon.innerHTML = AnkiApp.icons?.deck || '<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M12 3L2 8.5 12 14l10-5.5L12 3z"/><path stroke-linecap="round" stroke-linejoin="round" d="M2 13.5L12 19l10-5.5"/></svg>';

        const fileNameEl = document.createElement('span');
        fileNameEl.className = 'break-words flex-1 min-w-0';
        fileNameEl.style.wordBreak = 'break-all';
        fileNameEl.textContent = filename;

        fileBox.appendChild(fileIcon);
        fileBox.appendChild(fileNameEl);

        const actions = document.createElement('div');
        actions.className = 'flex flex-col gap-2 pt-1';

        const shareFile = getShareableFile(blob, filename);
        if (shareFile) {
            const shareBtn = document.createElement('button');
            shareBtn.type = 'button';
            shareBtn.className = 'w-full bg-theme-accent text-black font-bold py-2.5 px-4 rounded-lg shadow transition-opacity hover:opacity-90 text-sm flex items-center justify-center gap-2';
            shareBtn.innerHTML = `<svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M4 12v7a2 2 0 002 2h12a2 2 0 002-2v-7M16 6l-4-4-4 4M12 2v13"/></svg><span>${utils.escapeHtml(t('iosShareBtn'))}</span>`;
            shareBtn.addEventListener('click', async () => {
                try {
                    await navigator.share({ files: [shareFile], title: filename });
                    closeSheet();
                } catch (err) {
                    if (err?.name !== 'AbortError') {
                        utils.showMessage(t('iosShareUnavailable'), true);
                    }
                }
            });
            actions.appendChild(shareBtn);
        }

        const dlLink = document.createElement('a');
        dlLink.href = myUrl;
        dlLink.download = filename;
        dlLink.className = shareFile
            ? 'prefix-btn w-full rounded-lg font-bold text-xs flex items-center justify-center gap-2'
            : 'w-full bg-theme-accent text-black font-bold py-2.5 px-4 rounded-lg shadow transition-opacity hover:opacity-90 text-sm flex items-center justify-center gap-2';
        dlLink.style.textDecoration = 'none';
        dlLink.style.boxSizing = 'border-box';
        if (shareFile) {
            dlLink.style.padding = '0.625rem 1rem';
        }
        dlLink.innerHTML = `<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M12 3v12m0 0l-4-4m4 4l4-4M4 19h16"/></svg><span>${utils.escapeHtml(t('iosDownloadBtn'))}</span>`;
        dlLink.addEventListener('click', () => {
            if (myCloseTimer) clearTimeout(myCloseTimer);
            myCloseTimer = setTimeout(closeSheet, 1500);
            activeReadyDownloadCloseTimer = myCloseTimer;
        });
        actions.appendChild(dlLink);

        const cancelBtn = document.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.className = 'w-full py-1.5 text-xs text-gray-400 hover:text-white transition-colors';
        cancelBtn.textContent = t('closeLabel');
        cancelBtn.addEventListener('click', closeSheet);
        actions.appendChild(cancelBtn);

        card.appendChild(closeIconBtn);
        card.appendChild(header);
        card.appendChild(fileBox);
        card.appendChild(actions);
        overlay.appendChild(card);
        overlay.addEventListener('click', (e) => { if (e.target === overlay) closeSheet(); });
        document.body.appendChild(overlay);
        AnkiApp.modalFocus?.activate(overlay);
    };

    const triggerBlobDownload = (blob, filename) => {
        if (isIOSOrIPadOS()) {
            showIOSDownloadSheet(blob, filename);
            return;
        }
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        setTimeout(() => {
            link.remove();
            URL.revokeObjectURL(url);
        }, 60000);
    };

    const buildApkgBlobForCards = async (cards, { forcedDeckPath = null, idSeed = null } = {}) => {
        await ensureApkgEngine();
        if (typeof window.JSZip !== 'function') throw new Error(t('jszipLibMissingErr'));
        const SQL = await getSqlJs();
        const db = new SQL.Database();
        let sqliteBinary;
        const zip = new window.JSZip();
        const mediaMap = {};
        const mediaFilenameByHash = new Map();
        let mediaIndex = 0;

        try {
            const nowMs = Date.now();
            const baseId = Number.isFinite(idSeed) ? idSeed : nowMs;
            const nowSec = Math.floor(nowMs / 1000);
            const fallbackModelName = dom.modelInput.value.trim() || 'Basique';

            db.run(`
                CREATE TABLE col (
                    id integer primary key, crt integer not null, mod integer not null,
                    scm integer not null, ver integer not null, dty integer not null,
                    usn integer not null, ls integer not null, conf text not null,
                    models text not null, decks text not null, dconf text not null,
                    tags text not null
                );
                CREATE TABLE notes (
                    id integer primary key, guid text not null, mid integer not null,
                    mod integer not null, usn integer not null, tags text not null,
                    flds text not null, sfld text not null, csum integer not null,
                    flags integer not null, data text not null
                );
                CREATE TABLE cards (
                    id integer primary key, nid integer not null, did integer not null,
                    ord integer not null, mod integer not null, usn integer not null,
                    type integer not null, queue integer not null, due integer not null,
                    ivl integer not null, factor integer not null, reps integer not null,
                    lapses integer not null, left integer not null, odue integer not null,
                    odid integer not null, flags integer not null, data text not null
                );
                CREATE TABLE revlog (
                    id integer primary key, cid integer not null, usn integer not null,
                    ease integer not null, ivl integer not null, lastIvl integer not null,
                    factor integer not null, time integer not null, type integer not null
                );
                CREATE TABLE graves (
                    usn integer not null, oid integer not null, type integer not null
                );
                CREATE INDEX ix_notes_usn on notes (usn);
                CREATE INDEX ix_cards_usn on cards (usn);
                CREATE INDEX ix_revlog_usn on revlog (usn);
                CREATE INDEX ix_cards_nid on cards (nid);
                CREATE INDEX ix_cards_sched on cards (did, queue, due);
                CREATE INDEX ix_revlog_cid on revlog (cid);
                CREATE INDEX ix_notes_csum on notes (csum);
            `);

            const decksObj = {
                '1': {
                    id: 1, name: 'Default', mod: nowSec, usn: 0,
                    lrnToday: [0, 0], revToday: [0, 0], newToday: [0, 0], timeToday: [0, 0],
                    collapsed: false, browserCollapsed: false, desc: '', dyn: 0, conf: 1,
                    extendNew: 0, extendRev: 0
                }
            };
            const deckPathToId = new Map([['Default', 1]]);

            const ensureDeckId = (pathStr) => {
                const parts = String(pathStr || '').split('::').map(s => s.trim()).filter(Boolean);
                if (parts.length === 0) return 1;
                let lastDid = 1;
                for (let i = 1; i <= parts.length; i++) {
                    const prefixPath = parts.slice(0, i).join('::');
                    if (prefixPath === 'Default') { lastDid = 1; continue; }
                    if (!deckPathToId.has(prefixPath)) {
                        let did = deterministicAnkiId('deck', prefixPath);
                        while (decksObj[String(did)]) did++;
                        deckPathToId.set(prefixPath, did);
                        decksObj[String(did)] = {
                            id: did, name: prefixPath, mod: nowSec, usn: 0,
                            lrnToday: [0, 0], revToday: [0, 0], newToday: [0, 0], timeToday: [0, 0],
                            collapsed: false, browserCollapsed: false, desc: '', dyn: 0, conf: 1,
                            extendNew: 0, extendRev: 0
                        };
                    }
                    lastDid = deckPathToId.get(prefixPath);
                }
                return lastDid;
            };

            const resolvedDeckIds = cards.map((item) => ensureDeckId(forcedDeckPath || item.deckPath || 'Default'));
            const uniqueLeafDids = [...new Set(resolvedDeckIds)];
            const primaryDeckId = uniqueLeafDids[0] || 1;

            const modelsObj = {};
            const modelNameToId = new Map();
            const ensureModelId = (rawModelName) => {
                const name = (rawModelName || fallbackModelName).trim() || t('defaultModelName');
                if (modelNameToId.has(name)) return modelNameToId.get(name);
                let mid = deterministicAnkiId('model', name);
                while (modelsObj[String(mid)]) mid++;
                modelNameToId.set(name, mid);
                const useEnglishFields = name.toLowerCase() === 'basic' || i18n?.isEnglish?.();
                const frontFld = useEnglishFields ? 'Front' : 'Recto';
                const backFld = useEnglishFields ? 'Back' : 'Verso';
                const cardTmplName = useEnglishFields ? 'Card 1' : 'Carte 1';
                modelsObj[String(mid)] = {
                    id: mid, name, type: 0, mod: ANKI_CREATOR_MODEL_MOD, usn: -1, sortf: 0, did: primaryDeckId,
                    tmpls: [{
                        name: cardTmplName, ord: 0, qfmt: `{{${frontFld}}}`,
                        afmt: `{{FrontSide}}\n\n<hr id=answer>\n\n{{${backFld}}}`,
                        bqfmt: '', bafmt: '', did: null, bfont: '', bsize: 0
                    }],
                    flds: [
                        { name: frontFld, ord: 0, sticky: false, rtl: false, font: 'Arial', size: 20, media: [] },
                        { name: backFld, ord: 1, sticky: false, rtl: false, font: 'Arial', size: 20, media: [] }
                    ],
                    css: DEFAULT_MODEL_CSS,
                    latexPre: '\\documentclass[12pt]{article}\n\\special{papersize=3in,5in}\n\\usepackage[utf8]{inputenc}\n\\usepackage{amssymb,amsmath}\n\\pagestyle{empty}\n\\setlength{\\parindent}{0in}\n\\begin{document}\n',
                    latexPost: '\\end{document}',
                    latexsvg: false,
                    req: [[0, 'any', [0]]]
                };
                return mid;
            };

            const resolvedModelIds = cards.map((item) => ensureModelId(item.modelName));
            const primaryModelId = resolvedModelIds[0] || ensureModelId(fallbackModelName);

            const confObj = {
                activeDecks: uniqueLeafDids.length > 0 ? uniqueLeafDids : [primaryDeckId],
                curDeck: primaryDeckId, newSpread: 0, collapseTime: 1200, timeLim: 0,
                estTimes: true, dueCounts: true, curModel: String(primaryModelId),
                nextPos: cards.length + 1, sortType: 'noteFld', sortBackwards: false, addToCur: true
            };

            const dconfObj = {
                '1': {
                    id: 1, name: 'Default', mod: 0, usn: 0, maxTaken: 60, autoplay: true, timer: 0, replayq: true,
                    new: { bury: false, delays: [1, 10], initialFactor: 2500, ints: [1, 4, 0], order: 1, perDay: 20 },
                    rev: { bury: false, ease4: 1.3, ivlFct: 1, maxIvl: 36500, perDay: 200, hardFactor: 1.2 },
                    lapse: { delays: [10], leechAction: 1, leechFails: 8, minInt: 1, mult: 0 }
                }
            };

            const insertCol = db.prepare('INSERT INTO col VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
            try {
                insertCol.run([
                    1, nowSec, nowMs, nowMs, 11, 0, 0, 0,
                    JSON.stringify(confObj), JSON.stringify(modelsObj),
                    JSON.stringify(decksObj), JSON.stringify(dconfObj), '{}'
                ]);
            } finally {
                insertCol.free();
            }

            let missingMediaCount = 0;
            const buildSideHtmlAsync = async (rawText, mediaRefs, sidePrefix, cardIdx) => {
                const parts = [];
                if (rawText) parts.push(utils.formatTextHtml(rawText));
                for (let imgIdx = 0; imgIdx < (mediaRefs || []).length; imgIdx++) {
                    const ref = mediaRefs[imgIdx];
                    const rec = await getMediaRecord(ref.id);
                    const u8 = await mediaRecordToUint8Array(rec);
                    if (!u8) {
                        missingMediaCount++;
                        continue;
                    }
                    const hashKey = rec.hash || ref.id;
                    let filename = mediaFilenameByHash.get(hashKey);
                    if (!filename) {
                        const rawExt = String(rec.ext || ref.ext || 'webp').toLowerCase().replace(/[^a-z0-9]/g, '');
                        const ext = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'avif'].includes(rawExt) ? rawExt : 'webp';
                        filename = `cap_${sidePrefix}_${nowMs}_${cardIdx}_${imgIdx}.${ext}`;
                        const zipKey = String(mediaIndex++);
                        mediaMap[zipKey] = filename;
                        zip.file(zipKey, u8, { compression: 'STORE' });
                        mediaFilenameByHash.set(hashKey, filename);
                    }
                    parts.push(utils.buildAnnotatedImageHtml(filename, ref.annotations, ref.width, ref.height));
                }
                return parts.join('<br>');
            };

            const insertNote = db.prepare('INSERT INTO notes VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
            const insertCard = db.prepare('INSERT INTO cards VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
            try {
                for (let idx = 0; idx < cards.length; idx++) {
                    const item = cards[idx];
                    const nid = baseId + 1000 + idx * 2;
                    const cid = nid + 1;
                    const did = resolvedDeckIds[idx];
                    const mid = resolvedModelIds[idx];

                    const rectoHtml = await buildSideHtmlAsync(item.rectoText, item.rectoMedia, 'r', idx);
                    const versoHtml = await buildSideHtmlAsync(item.versoText, item.versoMedia, 'v', idx);
                    const flds = `${rectoHtml}\x1f${versoHtml}`;
                    const sfld = stripHtml(rectoHtml) || `Carte ${idx + 1}`;
                    const csum = fieldChecksum(sfld);
                    const tagsField = utils.formatAnkiTagsField(item.tags || []);

                    const stableGuid = typeof item.guid === 'string' && item.guid ? item.guid : randomGuid();
                    insertNote.run([nid, stableGuid, mid, nowSec, -1, tagsField, flds, sfld, csum, 0, '']);
                    insertCard.run([cid, nid, did, 0, nowSec, -1, 0, 0, idx + 1, 0, 0, 0, 0, 0, 0, 0, 0, '']);
                }
            } finally {
                insertNote.free();
                insertCard.free();
            }

            if (missingMediaCount > 0) {
                utils.showMessage(t('exportMissingMediaWarn', { count: missingMediaCount }), true);
            }

            sqliteBinary = db.export();
        } finally {
            db.close();
        }

        zip.file('collection.anki2', sqliteBinary, { compression: 'DEFLATE' });
        zip.file('media', JSON.stringify(mediaMap), { compression: 'DEFLATE' });

        return zip.generateAsync({ type: 'blob', mimeType: 'application/octet-stream' });
    };

    const downloadSingleDeckFromQueue = async (deckPath, cards, triggerBtn) => {
        if (!cards || cards.length === 0) return;
        const oldHtml = triggerBtn?.innerHTML;
        if (triggerBtn) { triggerBtn.disabled = true; triggerBtn.textContent = '...'; }
        try {
            const blob = await buildApkgBlobForCards(cards, { forcedDeckPath: deckPath });
            const leaf = deckPath.split('::').pop() || 'Paquet';
            const filename = `${sanitizeFilename(leaf)}.apkg`;
            triggerBlobDownload(blob, filename);
            utils.showMessage(isIOSOrIPadOS() ? t('deckReadyMsg', { name: filename }) : t('deckDownloadedMsg', { name: filename }));
        } catch (err) {
            console.error(err);
            utils.showMessage(t('exportApkgError', { msg: err.message }), true);
        } finally {
            if (triggerBtn) { triggerBtn.disabled = false; triggerBtn.innerHTML = oldHtml; }
        }
    };

    const generateAndDownloadExport = async () => {
        if (state.exportQueue.length === 0) return;

        const deckGroups = getDeckGroupsFromQueue();
        if (deckGroups.size > 1 && modalExportStyle === 'zip') return generateAndDownloadSeparateZip();

        const btnDownload = document.getElementById('btn-download-apkg');
        const originalText = btnDownload.textContent;
        btnDownload.disabled = true;
        btnDownload.textContent = t('generatingApkg');

        try {
            const overrideAllPaths = document.getElementById('apkg-override-all-paths')?.checked ?? false;
            const forcedPath = overrideAllPaths ? getDeckPath() : null;
            const apkgBlob = await buildApkgBlobForCards(state.exportQueue, { forcedDeckPath: forcedPath });

            const rawName = document.getElementById('apkg-filename-input')?.value || getCleanSegments().pop();
            const finalFilename = `${sanitizeFilename(rawName).replace(/\.apkg$/i, '')}.apkg`;

            closeExportModal({ restoreFocus: !isIOSOrIPadOS() });
            triggerBlobDownload(apkgBlob, finalFilename);
            utils.showMessage(isIOSOrIPadOS() ? t('fileReadyMsg', { name: finalFilename }) : t('fileDownloadedMsg', { name: finalFilename }));
        } catch (err) {
            console.error(err);
            utils.showMessage(t('exportApkgError', { msg: err.message }), true);
        } finally {
            btnDownload.disabled = false;
            btnDownload.textContent = originalText;
            updateModalExportButtons();
        }
    };

    const generateAndDownloadSeparateZip = async () => {
        const deckGroups = getDeckGroupsFromQueue();
        if (deckGroups.size <= 1) return;

        const btn = document.getElementById('btn-download-apkg');
        const originalText = btn.textContent;
        btn.disabled = true;
        btn.textContent = t('compilingZip');

        try {
            await ensureApkgEngine();
            const bundleZip = new window.JSZip();
            const usedNames = new Map();
            let nextIdSeed = Date.now();
            for (const [deckPath, cards] of deckGroups.entries()) {
                const blob = await buildApkgBlobForCards(cards, { forcedDeckPath: deckPath, idSeed: nextIdSeed });
                nextIdSeed += Math.max(1000, cards.length * 2 + 10);
                const leaf = sanitizeFilename(deckPath.split('::').pop() || 'Paquet');
                const count = usedNames.get(leaf) || 0;
                usedNames.set(leaf, count + 1);
                const filename = count === 0 ? `${leaf}.apkg` : `${leaf}_${count + 1}.apkg`;
                bundleZip.file(filename, blob, { compression: 'STORE' });
            }
            const zipBlob = await bundleZip.generateAsync({ type: 'blob' });
            closeExportModal({ restoreFocus: !isIOSOrIPadOS() });
            triggerBlobDownload(zipBlob, 'Paquets_Anki_Separes.zip');
            utils.showMessage(isIOSOrIPadOS() ? t('zipReadyMsg', { count: deckGroups.size }) : t('zipDownloadedMsg', { count: deckGroups.size }));
        } catch (err) {
            console.error(err);
            utils.showMessage(t('exportZipError', { msg: err.message }), true);
        } finally {
            btn.disabled = false;
            btn.textContent = originalText;
            updateModalExportButtons();
        }
    };

        const init = async () => {
        state.exportQueue = await loadQueueFromDB();
        state.exportQueue.forEach((c) => registerDeckPathInMemory(c.deckPath));

        window.addEventListener('anki-saved-decks-changed', () => {
            updateQueueUI();
        });

        queueChannel?.addEventListener('message', async (ev) => {
            if (!ev?.data || ev.data.type !== 'queue-updated' || ev.data.tabId === TAB_ID) return;
            const prevEditingCard = state.editingCardId
                ? state.exportQueue.find((c) => c.id === state.editingCardId)
                : null;
            state.exportQueue = await loadQueueFromDB();
            if (state.editingCardId) {
                const updatedEditingCard = state.exportQueue.find((c) => c.id === state.editingCardId);
                if (
                    !updatedEditingCard ||
                    (prevEditingCard && JSON.stringify(prevEditingCard) !== JSON.stringify(updatedEditingCard))
                ) {
                    utils.showMessage(t('multiTabEditConflictWarn'), true);
                }
            }
            updateQueueUI();
            const exportModal = document.getElementById('export-apkg-modal');
            if (exportModal && !exportModal.classList.contains('hidden')) {
                renderModalCardList();
            }
        });

        document.getElementById('btn-mode-direct')?.addEventListener('click', () => setMode('direct'));
        document.getElementById('btn-mode-apkg')?.addEventListener('click', () => setMode('apkg'));
        document.getElementById('apkg-queue-count')?.addEventListener('click', openExportModal);
        document.getElementById('btn-open-export-modal')?.addEventListener('click', openExportModal);
        document.getElementById('btn-close-export-modal')?.addEventListener('click', closeExportModal);
        document.getElementById('btn-download-apkg')?.addEventListener('click', generateAndDownloadExport);
        document.getElementById('btn-export-style-super')?.addEventListener('click', () => setModalExportStyle('super'));
        document.getElementById('btn-export-style-zip')?.addEventListener('click', () => setModalExportStyle('zip'));
        document.getElementById('btn-clear-apkg-queue')?.addEventListener('click', () => clearQueue(true));
        document.getElementById('btn-new-deck-bar')?.addEventListener('click', startNewDeck);
        document.getElementById('btn-cancel-edit-card')?.addEventListener('click', () => cancelEditingCard(true));

        document.getElementById('btn-fav-inline-ok')?.addEventListener('click', confirmInlineFavAdd);
        document.getElementById('btn-fav-inline-cancel')?.addEventListener('click', () => toggleInlineFavAdd(false));
        document.getElementById('apkg-fav-inline-input')?.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') { e.preventDefault(); confirmInlineFavAdd(); }
            else if (e.key === 'Escape') { e.preventDefault(); toggleInlineFavAdd(false); }
        });

        document.getElementById('apkg-modal-search')?.addEventListener('input', (e) => {
            modalSearchQuery = e.target.value || '';
            renderModalCardList();
        });

        const toggleCurrentFavorite = () => {
            const path = getDeckPath();
            const added = AnkiApp.favorites?.toggle(path);
            utils.showMessage(added ? t('favSavedMsg', { path }) : t('favRemovedMsg', { path }));
        };
        document.getElementById('btn-save-fav-config')?.addEventListener('click', toggleCurrentFavorite);
        document.getElementById('btn-save-fav-modal')?.addEventListener('click', toggleCurrentFavorite);

        document.getElementById('apkg-override-all-paths')?.addEventListener('change', () => {
            const filenameInput = document.getElementById('apkg-filename-input');
            if (filenameInput) delete filenameInput.dataset.userEdited;
            updatePathTextLightweight();
            updateModalExportButtons();
        });

        const filenameInput = document.getElementById('apkg-filename-input');
        filenameInput?.addEventListener('input', () => { filenameInput.dataset.userEdited = '1'; });

        const exportModal = document.getElementById('export-apkg-modal');
        exportModal?.addEventListener('click', (e) => { if (e.target === exportModal) closeExportModal(); });

        window.addEventListener('anki-favorites-changed', updatePathPreviews);
        window.addEventListener('anki-lang-changed', () => {
            syncAllPathBuilders();
            updateEditingUI();
            updateQueueUI();
            if (state.appMode === 'direct') {
                const btnSubmit = document.getElementById('btn-submit');
                if (btnSubmit) btnSubmit.textContent = t('createCardBtn');
            } else {
                const statusText = document.getElementById('status-text');
                if (statusText) statusText.textContent = t('statusApkgMode');
            }
            const exportModalEl = document.getElementById('export-apkg-modal');
            if (exportModalEl && !exportModalEl.classList.contains('hidden')) {
                renderModalCardList();
            }
        });

        syncAllPathBuilders();
        updateQueueUI();
        setMode(state.appMode);
    };

    const setPathSegments = (segments) => {
        if (!Array.isArray(segments)) return;
        const cleaned = segments
            .flatMap((s) => String(s ?? '').split('::'))
            .map((s) => s.trim().slice(0, 100))
            .filter(Boolean)
            .slice(0, 20);
        if (cleaned.length === 0) return;
        state.exportPathSegments = cleaned;
        savePathSegments();
        syncAllPathBuilders();
    };

    const setSavedDeckPaths = (paths) => {
        if (!Array.isArray(paths)) return;
        const MAX_SAVED_DECKS = 500;
        const seen = new Set();
        const cleaned = [];
        for (const p of paths) {
            if (cleaned.length >= MAX_SAVED_DECKS) break;
            const norm = AnkiApp.favorites?.normalize(String(p ?? '').slice(0, 300)) || String(p ?? '').slice(0, 300).trim();
            if (!norm || norm === 'Default' || seen.has(norm)) continue;
            seen.add(norm);
            cleaned.push(norm);
        }
        if (paths.length > 0 && cleaned.length === 0) return;
        state.savedDeckPaths = cleaned;
        saveDeckPathsMemory();
        updateQueueUI();
    };

    AnkiApp.exporter = {
        init, setMode, addCurrentCard, addSyntheticDemoCard, removeCardById, clearQueue,
        getDeckPath, getSqlJs, ensureApkgEngine, deterministicAnkiId,
        startNewDeck, cancelEditingCard, triggerBlobDownload,
        setPathSegments, setSavedDeckPaths, closeModal: closeExportModal
    };
})();
