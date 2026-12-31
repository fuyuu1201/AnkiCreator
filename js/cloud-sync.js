(() => {
    window.AnkiApp = window.AnkiApp || {};
    const { state, dom, utils, i18n } = AnkiApp;
    const t = (k, v) => (i18n ? i18n.t(k, v) : k);

    const FIREBASE_SDK_VERSION = '13.5.1';
    const FIREBASE_SDK_BASE = `https://www.gstatic.com/firebasejs/${FIREBASE_SDK_VERSION}`;
    const FIREBASE_CONFIG = {
        apiKey: 'AIzaSyBWXsMl_A99uZbOgqNH-H-Erl_bKVu-IP8',
        authDomain: 'fuyuu-study-sync.firebaseapp.com',
        projectId: 'fuyuu-study-sync',
        storageBucket: 'fuyuu-study-sync.firebasestorage.app',
        messagingSenderId: '1021188001499',
        appId: '1:1021188001499:web:4195224c6845b4ba1486fe'
    };

    const CLOUD_SCHEMA_VERSION = 1;
    const SYNC_ENABLED_KEY = 'anki_cloud_sync_enabled_v1';
    const MANUAL_SYNC_LIMIT_KEY = 'anki_cloud_manual_sync_limit_v1';
    const TOMBSTONES_KEY = 'anki_cloud_tombstones_v1';
    const ITEM_ADDED_AT_KEY = 'anki_cloud_item_added_at_v1';
    const PREFS_UPDATED_AT_KEY = 'anki_cloud_prefs_updated_at_v1';
    const SHORTCUTS_UPDATED_AT_KEY = 'anki_cloud_shortcuts_updated_at_v1';
    const DRAFT_STORAGE_KEY = 'anki_creator_draft_v1';
    const DAILY_STATS_KEY = 'anki_daily_stats_v1';

    const TOMBSTONE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
    const MAX_FUTURE_SKEW_MS = 5 * 60 * 1000;
    const MAX_CLOUD_PAYLOAD_BYTES = 800 * 1024;
    const PUSH_DEBOUNCE_MS = 2500;
    const FOCUS_PULL_THROTTLE_MS = 60 * 1000;
    const MANUAL_SYNC_COOLDOWN_MS = 5 * 1000;
    const MANUAL_SYNC_BURST_MAX = 5;
    const MANUAL_SYNC_BURST_WINDOW_MS = 60 * 1000;
    const MANUAL_SYNC_LOCKOUT_MS = 60 * 1000;

    const MAX_DECK_PATHS = 500;
    const MAX_DECK_PATH_LEN = 300;
    const MAX_PATH_SEGMENTS = 20;
    const MAX_SEGMENT_LEN = 100;
    const MAX_MODEL_LEN = 120;
    const MAX_TAGS = 1000;
    const MAX_TAG_LEN = 100;
    const MAX_SHORTCUTS = 200;
    const MAX_SHORTCUT_LABEL_LEN = 64;
    const MAX_SHORTCUT_TEXT_LEN = 1000;
    const MAX_DAILY_STATS_DAYS = 30;
    const MAX_DRAFTS = 20;
    const MAX_DRAFT_TEXT_LEN = 20000;
    const MAX_DRAFT_TAGS = 200;
    const MAX_TOMBSTONES_PER_BUCKET = 1000;

    const VALID_THEMES = new Set(['forest', 'space', 'minimal', 'scrapbook', 'pastel']);
    const VALID_QUALITY = new Set(['compact', 'standard', 'high']);
    const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
    const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
    const TOMBSTONE_BUCKETS = [
        'favorites',
        'savedDeckPaths',
        'savedTags',
        'rectoShortcuts',
        'mathShortcuts',
        'drafts'
    ];
    const ADDED_AT_BUCKETS = [
        'favorites',
        'savedDeckPaths',
        'savedTags',
        'rectoShortcuts',
        'mathShortcuts'
    ];
    const DATA_URI_RE = /\bdata:[a-z0-9.+-]+\/[a-z0-9.+-]+(?:;[^\s"'<>),]*)?,[^\s"'<>)]*/gi;
    const BLOB_URI_RE = /\bblob:[^\s"'<>)]+/gi;

    const hasOwn = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

    const isPlainObject = (val) => {
        if (!val || typeof val !== 'object' || Array.isArray(val)) return false;
        const proto = Object.getPrototypeOf(val);
        return proto === Object.prototype || proto === null;
    };

    const isSafeKey = (key) => typeof key === 'string' && key.length > 0 && key.length <= 1200 && !DANGEROUS_KEYS.has(key);

    const safeGetStorage = (key, fallback = null) => {
        try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; }
    };

    const safeSetStorage = (key, value) => {
        try { localStorage.setItem(key, value); } catch {}
    };

    const safeRemoveStorage = (key) => {
        try { localStorage.removeItem(key); } catch {}
    };

    const isFileProtocol = () => {
        try { return window.location.protocol === 'file:'; } catch { return false; }
    };

    const isSyncEnabledFlag = () => safeGetStorage(SYNC_ENABLED_KEY, '0') === '1';

    const clampStr = (val, maxLen) => (typeof val === 'string' ? val.slice(0, maxLen) : '');

    const stripMediaUris = (val) => {
        if (typeof val !== 'string') return '';
        return val
            .replace(DATA_URI_RE, '')
            .replace(BLOB_URI_RE, '');
    };

    const clampTimestamp = (ts, nowMs = Date.now()) => {
        const maxTs = Math.floor(nowMs + MAX_FUTURE_SKEW_MS);
        return Math.min(Math.floor(ts), maxTs);
    };

    const normalizeDeckPath = (raw) =>
        String(raw ?? '').split('::').map((s) => s.trim()).filter(Boolean).join('::').slice(0, MAX_DECK_PATH_LEN);

    const normalizeTag = (raw) =>
        String(raw ?? '').replace(/[\s\u0000-\u001f\u007f]+/g, '').trim().slice(0, MAX_TAG_LEN);

    const rectoShortcutKey = (item) => `${item.label}\u0000${item.text}`;
    const mathShortcutKey = (item) => `${item.label}\u0000${item.snippet}`;

    const createEmptyTimestampMap = (buckets) => {
        const out = {};
        for (const bucket of buckets) out[bucket] = {};
        return out;
    };

    const sanitizeTimestampBuckets = (raw, buckets, nowMs = Date.now()) => {
        const out = {};
        for (const bucket of buckets) {
            const cleanBucket = {};
            const src = isPlainObject(raw) && hasOwn(raw, bucket) ? raw[bucket] : null;
            if (isPlainObject(src)) {
                const entries = [];
                for (const key of Object.keys(src)) {
                    if (!isSafeKey(key)) continue;
                    const ts = src[key];
                    if (typeof ts !== 'number' || !Number.isFinite(ts) || ts <= 0) continue;
                    const clamped = clampTimestamp(ts, nowMs);
                    if (nowMs - clamped > TOMBSTONE_TTL_MS) continue;
                    entries.push([key, clamped]);
                }
                entries.sort((a, b) => b[1] - a[1]);
                for (let i = 0; i < Math.min(entries.length, MAX_TOMBSTONES_PER_BUCKET); i++) {
                    cleanBucket[entries[i][0]] = entries[i][1];
                }
            }
            out[bucket] = cleanBucket;
        }
        return out;
    };

    const sanitizeTombstones = (raw, nowMs = Date.now()) =>
        sanitizeTimestampBuckets(raw, TOMBSTONE_BUCKETS, nowMs);

    const sanitizeItemAddedAt = (raw, nowMs = Date.now()) =>
        sanitizeTimestampBuckets(raw, ADDED_AT_BUCKETS, nowMs);

    const sanitizePreferences = (raw) => {
        const p = isPlainObject(raw) ? raw : {};
        const out = {};
        const updatedAt = hasOwn(p, 'updatedAt') && typeof p.updatedAt === 'number' && Number.isFinite(p.updatedAt) && p.updatedAt >= 0
            ? Math.floor(p.updatedAt)
            : 0;
        out.updatedAt = updatedAt;

        if (hasOwn(p, 'language') && (p.language === 'fr' || p.language === 'en')) out.language = p.language;
        if (hasOwn(p, 'theme') && typeof p.theme === 'string' && VALID_THEMES.has(p.theme)) out.theme = p.theme;
        if (hasOwn(p, 'minimalMode') && (p.minimalMode === 'dark' || p.minimalMode === 'light')) out.minimalMode = 'dark';
        if (hasOwn(p, 'appMode') && (p.appMode === 'apkg' || p.appMode === 'direct')) out.appMode = p.appMode;

        const boolKeys = [
            'quickEditMode',
            'mathKeyboardOpen',
            'tagsOpen',
            'tourSeen',
            'keepTags',
            'hideMathEnvHint',
            'pdfTextAutoExit'
        ];
        for (const k of boolKeys) {
            if (hasOwn(p, k) && typeof p[k] === 'boolean') out[k] = p[k];
        }

        if (hasOwn(p, 'captureQuality') && typeof p.captureQuality === 'string' && VALID_QUALITY.has(p.captureQuality)) {
            out.captureQuality = p.captureQuality;
        }

        if (hasOwn(p, 'exportPathSegments') && Array.isArray(p.exportPathSegments)) {
            const segs = p.exportPathSegments
                .slice(0, MAX_PATH_SEGMENTS)
                .filter((s) => typeof s === 'string')
                .map((s) => s.trim().slice(0, MAX_SEGMENT_LEN))
                .filter(Boolean);
            if (segs.length > 0) out.exportPathSegments = segs;
        }

        if (hasOwn(p, 'lastDeck')) {
            out.lastDeck = typeof p.lastDeck === 'string' && p.lastDeck.trim()
                ? p.lastDeck.trim().slice(0, MAX_DECK_PATH_LEN)
                : null;
        }

        if (hasOwn(p, 'lastModel')) {
            out.lastModel = typeof p.lastModel === 'string' && p.lastModel.trim()
                ? p.lastModel.trim().slice(0, MAX_MODEL_LEN)
                : null;
        }

        return out;
    };

    const sanitizePathArray = (raw) => {
        if (!Array.isArray(raw)) return [];
        const seen = new Set();
        const out = [];
        for (const item of raw) {
            if (out.length >= MAX_DECK_PATHS) break;
            if (typeof item !== 'string') continue;
            const norm = normalizeDeckPath(item);
            if (!norm || seen.has(norm)) continue;
            seen.add(norm);
            out.push(norm);
        }
        return out;
    };

    const sanitizeTagArray = (raw) => {
        if (!Array.isArray(raw)) return [];
        const seen = new Set();
        const out = [];
        for (const item of raw) {
            if (out.length >= MAX_TAGS) break;
            if (typeof item !== 'string') continue;
            const clean = normalizeTag(item);
            if (!clean) continue;
            const lower = clean.toLowerCase();
            if (seen.has(lower)) continue;
            seen.add(lower);
            out.push(clean);
        }
        return out;
    };

    const sanitizeRectoShortcuts = (raw) => {
        if (!Array.isArray(raw)) return [];
        const seen = new Set();
        const out = [];
        for (const item of raw) {
            if (out.length >= MAX_SHORTCUTS) break;
            if (!isPlainObject(item)) continue;
            const label = hasOwn(item, 'label') && typeof item.label === 'string'
                ? stripMediaUris(item.label).trim().slice(0, MAX_SHORTCUT_LABEL_LEN)
                : '';
            const text = hasOwn(item, 'text') && typeof item.text === 'string'
                ? stripMediaUris(item.text).slice(0, MAX_SHORTCUT_TEXT_LEN)
                : '';
            if (!label || !text.trim()) continue;
            const key = rectoShortcutKey({ label, text });
            if (seen.has(key)) continue;
            seen.add(key);
            out.push({ label, text });
        }
        return out;
    };

    const MATH_TITLE_KEY_RE = /^math[A-Za-z0-9]+Title$/;
    const VALID_MATH_FONTS = new Set(['mono', 'serif']);
    const VALID_MATH_GLYPHS = new Set(['underline', 'vec']);

    const sanitizeMathShortcuts = (raw) => {
        if (!Array.isArray(raw)) return [];
        const seen = new Set();
        const out = [];
        for (const item of raw) {
            if (out.length >= MAX_SHORTCUTS) break;
            if (!isPlainObject(item)) continue;
            const label = hasOwn(item, 'label') && typeof item.label === 'string'
                ? stripMediaUris(item.label).trim().slice(0, MAX_SHORTCUT_LABEL_LEN)
                : '';
            const snippet = hasOwn(item, 'snippet') && typeof item.snippet === 'string'
                ? stripMediaUris(item.snippet).slice(0, MAX_SHORTCUT_TEXT_LEN)
                : '';
            if (!label || !snippet.trim()) continue;
            const key = mathShortcutKey({ label, snippet });
            if (seen.has(key)) continue;
            seen.add(key);
            const clean = {
                label,
                snippet,
                group: hasOwn(item, 'group') && item.group === 'extra' ? 'extra' : 'main',
                style: hasOwn(item, 'style') && item.style === 'greek' ? 'greek' : 'op',
                font: hasOwn(item, 'font') && typeof item.font === 'string' && VALID_MATH_FONTS.has(item.font) ? item.font : '',
                glyph: hasOwn(item, 'glyph') && typeof item.glyph === 'string' && VALID_MATH_GLYPHS.has(item.glyph) ? item.glyph : '',
                titleKey: hasOwn(item, 'titleKey') && typeof item.titleKey === 'string' && MATH_TITLE_KEY_RE.test(item.titleKey) ? item.titleKey : ''
            };
            out.push(clean);
        }
        return out;
    };

    const sanitizeDailyStats = (raw) => {
        const out = {};
        if (!isPlainObject(raw)) return out;
        const entries = [];
        for (const key of Object.keys(raw)) {
            if (!isSafeKey(key) || !DATE_KEY_RE.test(key)) continue;
            const count = raw[key];
            if (typeof count !== 'number' || !Number.isInteger(count) || count < 0 || count > 100000) continue;
            entries.push([key, count]);
        }
        entries.sort((a, b) => b[0].localeCompare(a[0]));
        for (let i = 0; i < Math.min(entries.length, MAX_DAILY_STATS_DAYS); i++) {
            out[entries[i][0]] = entries[i][1];
        }
        return out;
    };

    const sanitizeDrafts = (raw, nowMs = Date.now()) => {
        const out = {};
        if (!isPlainObject(raw)) return out;
        const entries = [];
        for (const key of Object.keys(raw)) {
            if (!isSafeKey(key) || key.length > 100) continue;
            const item = raw[key];
            if (!isPlainObject(item)) continue;
            const id = key;
            const front = hasOwn(item, 'front') ? clampStr(stripMediaUris(item.front), MAX_DRAFT_TEXT_LEN) : '';
            const back = hasOwn(item, 'back') ? clampStr(stripMediaUris(item.back), MAX_DRAFT_TEXT_LEN) : '';
            const tags = hasOwn(item, 'tags') ? sanitizeTagArray(item.tags).slice(0, MAX_DRAFT_TAGS) : [];
            const targetCapture = hasOwn(item, 'targetCapture') && item.targetCapture === 'recto' ? 'recto' : 'verso';
            const updatedAt = hasOwn(item, 'updatedAt') && typeof item.updatedAt === 'number' && Number.isFinite(item.updatedAt) && item.updatedAt >= 0
                ? (item.updatedAt > 0 ? clampTimestamp(item.updatedAt, nowMs) : 0)
                : 0;
            if (!front && !back && tags.length === 0 && updatedAt === 0) continue;
            entries.push([id, { id, front, back, tags, targetCapture, updatedAt }]);
        }
        entries.sort((a, b) => b[1].updatedAt - a[1].updatedAt);
        for (let i = 0; i < Math.min(entries.length, MAX_DRAFTS); i++) {
            out[entries[i][0]] = entries[i][1];
        }
        return out;
    };

    const stripDangerousKeys = (val, depth = 0) => {
        if (depth > 8) return undefined;
        if (val === null || val === undefined) return val;
        if (typeof val !== 'object') return val;
        if (Array.isArray(val)) return val.map((item) => stripDangerousKeys(item, depth + 1));
        if (!isPlainObject(val)) return undefined;
        const clean = {};
        for (const key of Object.keys(val)) {
            if (!isSafeKey(key)) continue;
            clean[key] = stripDangerousKeys(val[key], depth + 1);
        }
        return clean;
    };

    const sanitizeCloudPayload = (raw, nowMs = Date.now()) => {
        const src = isPlainObject(raw) ? raw : {};
        const schemaVersion = hasOwn(src, 'schemaVersion') && typeof src.schemaVersion === 'number' && Number.isInteger(src.schemaVersion) && src.schemaVersion >= 1
            ? src.schemaVersion
            : CLOUD_SCHEMA_VERSION;
        const updatedAt = hasOwn(src, 'updatedAt') && typeof src.updatedAt === 'number' && Number.isFinite(src.updatedAt) && src.updatedAt >= 0
            ? Math.floor(src.updatedAt)
            : 0;

        const shortcutsSrc = hasOwn(src, 'shortcuts') && isPlainObject(src.shortcuts) ? src.shortcuts : {};
        const shortcutsUpdatedAt = hasOwn(src, 'shortcutsUpdatedAt') && typeof src.shortcutsUpdatedAt === 'number' && Number.isFinite(src.shortcutsUpdatedAt) && src.shortcutsUpdatedAt > 0
            ? clampTimestamp(src.shortcutsUpdatedAt, nowMs)
            : 0;

        return {
            schemaVersion,
            updatedAt,
            preferences: sanitizePreferences(hasOwn(src, 'preferences') ? src.preferences : null),
            favorites: sanitizePathArray(hasOwn(src, 'favorites') ? src.favorites : null),
            savedDeckPaths: sanitizePathArray(hasOwn(src, 'savedDeckPaths') ? src.savedDeckPaths : null),
            savedTags: sanitizeTagArray(hasOwn(src, 'savedTags') ? src.savedTags : null),
            shortcuts: {
                recto: sanitizeRectoShortcuts(hasOwn(shortcutsSrc, 'recto') ? shortcutsSrc.recto : null),
                math: sanitizeMathShortcuts(hasOwn(shortcutsSrc, 'math') ? shortcutsSrc.math : null)
            },
            shortcutsUpdatedAt,
            dailyStats: sanitizeDailyStats(hasOwn(src, 'dailyStats') ? src.dailyStats : null),
            drafts: sanitizeDrafts(hasOwn(src, 'drafts') ? src.drafts : null, nowMs),
            tombstones: sanitizeTombstones(hasOwn(src, 'tombstones') ? src.tombstones : null, nowMs),
            itemAddedAt: sanitizeItemAddedAt(hasOwn(src, 'itemAddedAt') ? src.itemAddedAt : null, nowMs)
        };
    };

    const checkPayloadSize = (payload) => {
        const json = JSON.stringify(payload);
        const bytes = typeof TextEncoder !== 'undefined'
            ? new TextEncoder().encode(json).byteLength
            : json.length;
        return {
            bytes,
            maxBytes: MAX_CLOUD_PAYLOAD_BYTES,
            ok: bytes <= MAX_CLOUD_PAYLOAD_BYTES
        };
    };

    const mergeTimestampBuckets = (localT, remoteT, buckets, nowMs = Date.now()) => {
        const out = createEmptyTimestampMap(buckets);
        for (const bucket of buckets) {
            const lb = isPlainObject(localT) && isPlainObject(localT[bucket]) ? localT[bucket] : {};
            const rb = isPlainObject(remoteT) && isPlainObject(remoteT[bucket]) ? remoteT[bucket] : {};
            const combined = {};
            for (const key of Object.keys(lb)) {
                if (!isSafeKey(key)) continue;
                const ts = lb[key];
                if (typeof ts !== 'number' || !Number.isFinite(ts) || ts <= 0) continue;
                const clamped = clampTimestamp(ts, nowMs);
                if (nowMs - clamped <= TOMBSTONE_TTL_MS) combined[key] = clamped;
            }
            for (const key of Object.keys(rb)) {
                if (!isSafeKey(key)) continue;
                const ts = rb[key];
                if (typeof ts !== 'number' || !Number.isFinite(ts) || ts <= 0) continue;
                const clamped = clampTimestamp(ts, nowMs);
                if (nowMs - clamped <= TOMBSTONE_TTL_MS) {
                    combined[key] = Math.max(combined[key] || 0, clamped);
                }
            }
            out[bucket] = combined;
        }
        return sanitizeTimestampBuckets(out, buckets, nowMs);
    };

    const mergeCloudState = (localRaw, remoteRaw, nowMs = Date.now()) => {
        const local = sanitizeCloudPayload(localRaw, nowMs);
        const remote = sanitizeCloudPayload(remoteRaw, nowMs);
        const tombstones = mergeTimestampBuckets(local.tombstones, remote.tombstones, TOMBSTONE_BUCKETS, nowMs);
        const itemAddedAt = mergeTimestampBuckets(local.itemAddedAt, remote.itemAddedAt, ADDED_AT_BUCKETS, nowMs);

        // If an item was re-added AFTER it was tombstoned, the newer add wins and drops the stale tombstone
        for (const bucket of ADDED_AT_BUCKETS) {
            const tb = tombstones[bucket];
            const ab = itemAddedAt[bucket];
            for (const key of Object.keys(tb)) {
                if (hasOwn(ab, key) && ab[key] > tb[key]) {
                    delete tb[key];
                }
            }
            for (const key of Object.keys(ab)) {
                if (hasOwn(tb, key) && tb[key] >= ab[key]) {
                    delete ab[key];
                }
            }
        }

        // Union favorites & savedDeckPaths, honoring tombstones
        const mergePaths = (a, b, tombstoneBucket) => {
            const seen = new Set();
            const out = [];
            for (const p of [...a, ...b]) {
                if (out.length >= MAX_DECK_PATHS) break;
                if (hasOwn(tombstoneBucket, p)) continue;
                if (seen.has(p)) continue;
                seen.add(p);
                out.push(p);
            }
            return out;
        };

        // Union favorites & savedDeckPaths (remote-first so identical sets converge with 0 writes)
        const favorites = mergePaths(remote.favorites, local.favorites, tombstones.favorites);
        const savedDeckPaths = mergePaths(remote.savedDeckPaths, local.savedDeckPaths, tombstones.savedDeckPaths);

        // Union savedTags (case-insensitive dedup, remote-first), honoring tombstones
        const seenTags = new Set();
        const savedTags = [];
        for (const tag of [...remote.savedTags, ...local.savedTags]) {
            if (savedTags.length >= MAX_TAGS) break;
            const lower = tag.toLowerCase();
            if (hasOwn(tombstones.savedTags, lower)) continue;
            if (seenTags.has(lower)) continue;
            seenTags.add(lower);
            savedTags.push(tag);
        }

        // Union shortcuts, honoring tombstones; newer shortcutsUpdatedAt controls order (ties favor remote)
        const localWinsShortcuts = local.shortcutsUpdatedAt > remote.shortcutsUpdatedAt;
        const rectoOrder = localWinsShortcuts
            ? [...local.shortcuts.recto, ...remote.shortcuts.recto]
            : [...remote.shortcuts.recto, ...local.shortcuts.recto];
        const mathOrder = localWinsShortcuts
            ? [...local.shortcuts.math, ...remote.shortcuts.math]
            : [...remote.shortcuts.math, ...local.shortcuts.math];

        const seenRecto = new Set();
        const recto = [];
        for (const item of rectoOrder) {
            if (recto.length >= MAX_SHORTCUTS) break;
            const key = rectoShortcutKey(item);
            if (hasOwn(tombstones.rectoShortcuts, key)) continue;
            if (seenRecto.has(key)) continue;
            seenRecto.add(key);
            recto.push(item);
        }

        const seenMath = new Set();
        const math = [];
        for (const item of mathOrder) {
            if (math.length >= MAX_SHORTCUTS) break;
            const key = mathShortcutKey(item);
            if (hasOwn(tombstones.mathShortcuts, key)) continue;
            if (seenMath.has(key)) continue;
            seenMath.add(key);
            math.push(item);
        }

        // Daily stats: take max per date, retain up to 30 most recent dates
        const statsMap = {};
        for (const key of Object.keys(local.dailyStats)) {
            statsMap[key] = local.dailyStats[key];
        }
        for (const key of Object.keys(remote.dailyStats)) {
            const existing = hasOwn(statsMap, key) ? statsMap[key] : 0;
            statsMap[key] = Math.max(existing, remote.dailyStats[key]);
        }
        const dailyStats = sanitizeDailyStats(statsMap);

        // Drafts: merge by id + updatedAt, honoring tombstones
        const mergedDraftsRaw = {};
        const allDraftIds = new Set([...Object.keys(local.drafts), ...Object.keys(remote.drafts)]);
        for (const id of allDraftIds) {
            const ld = hasOwn(local.drafts, id) ? local.drafts[id] : null;
            const rd = hasOwn(remote.drafts, id) ? remote.drafts[id] : null;
            let winner = null;
            if (ld && rd) winner = rd.updatedAt > ld.updatedAt ? rd : ld;
            else winner = ld || rd;
            if (!winner) continue;
            const delAt = hasOwn(tombstones.drafts, id) ? tombstones.drafts[id] : 0;
            if (delAt >= (winner.updatedAt || 0) && delAt > 0) continue;
            mergedDraftsRaw[id] = winner;
        }
        const drafts = sanitizeDrafts(mergedDraftsRaw, nowMs);

        // Preferences: higher updatedAt wins (tie or missing remote prefers local)
        const remoteWinsPrefs = remote.preferences.updatedAt > local.preferences.updatedAt;
        const preferences = remoteWinsPrefs
            ? { ...local.preferences, ...remote.preferences }
            : { ...remote.preferences, ...local.preferences };

        return {
            schemaVersion: CLOUD_SCHEMA_VERSION,
            updatedAt: Math.max(local.updatedAt, remote.updatedAt, Math.floor(nowMs)),
            preferences,
            favorites,
            savedDeckPaths,
            savedTags,
            shortcuts: { recto, math },
            shortcutsUpdatedAt: Math.max(local.shortcutsUpdatedAt, remote.shortcutsUpdatedAt),
            dailyStats,
            drafts,
            tombstones,
            itemAddedAt
        };
    };

    const canonicalizeValue = (val) => {
        if (Array.isArray(val)) return val.map(canonicalizeValue);
        if (isPlainObject(val)) {
            const out = {};
            for (const key of Object.keys(val).sort()) {
                out[key] = canonicalizeValue(val[key]);
            }
            return out;
        }
        return val;
    };

    const hasMeaningfulDiff = (a, b) => {
        if (!a || !b) return true;
        const norm = (x) => JSON.stringify(canonicalizeValue({ ...x, updatedAt: 0 }));
        return norm(a) !== norm(b);
    };

    const inferAlternateProvider = (attemptedProvider) => (
        attemptedProvider === 'github' ? 'google' : 'github'
    );

    const providerDisplayName = (providerId) => (providerId === 'github' ? 'GitHub' : 'Google');

    const formatAuthErrorKey = (err, attemptedProvider) => {
        const code = err?.code || '';
        if (code === 'auth/account-exists-with-different-credential') {
            const alt = inferAlternateProvider(attemptedProvider);
            return { key: 'cloudErrAccountExists', vars: { provider: providerDisplayName(alt) } };
        }
        if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
            return { key: 'cloudErrPopupClosed', vars: null };
        }
        if (code === 'auth/popup-blocked') {
            return { key: 'cloudErrPopupBlocked', vars: null };
        }
        if (code === 'auth/network-request-failed') {
            return { key: 'cloudErrNetwork', vars: null };
        }
        return { key: 'cloudErrGeneric', vars: null };
    };

    const formatAuthError = (err, attemptedProvider) => {
        const info = formatAuthErrorKey(err, attemptedProvider);
        return t(info.key, info.vars);
    };

    // --- Tombstone persistence helpers ---
    const readLocalTombstones = (nowMs = Date.now()) => {
        try {
            const raw = safeGetStorage(TOMBSTONES_KEY, null);
            if (!raw) return sanitizeTombstones({}, nowMs);
            return sanitizeTombstones(JSON.parse(raw), nowMs);
        } catch {
            return sanitizeTombstones({}, nowMs);
        }
    };

    const writeLocalTombstones = (tombstones, nowMs = Date.now()) => {
        const clean = sanitizeTombstones(tombstones, nowMs);
        safeSetStorage(TOMBSTONES_KEY, JSON.stringify(clean));
        return clean;
    };

    const readLocalItemAddedAt = (nowMs = Date.now()) => {
        try {
            const raw = safeGetStorage(ITEM_ADDED_AT_KEY, null);
            if (!raw) return sanitizeItemAddedAt({}, nowMs);
            return sanitizeItemAddedAt(JSON.parse(raw), nowMs);
        } catch {
            return sanitizeItemAddedAt({}, nowMs);
        }
    };

    const writeLocalItemAddedAt = (map, nowMs = Date.now()) => {
        const clean = sanitizeItemAddedAt(map, nowMs);
        safeSetStorage(ITEM_ADDED_AT_KEY, JSON.stringify(clean));
        return clean;
    };

    const readPrefsUpdatedAt = () => {
        const raw = Number(safeGetStorage(PREFS_UPDATED_AT_KEY, '0'));
        return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 0;
    };

    const writePrefsUpdatedAt = (ts) => {
        const clean = Number.isFinite(ts) && ts > 0 ? Math.floor(ts) : Date.now();
        safeSetStorage(PREFS_UPDATED_AT_KEY, String(clean));
        return clean;
    };

    const readShortcutsUpdatedAt = () => {
        const raw = Number(safeGetStorage(SHORTCUTS_UPDATED_AT_KEY, '0'));
        return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 0;
    };

    const writeShortcutsUpdatedAt = (ts) => {
        const clean = Number.isFinite(ts) && ts > 0 ? Math.floor(ts) : Date.now();
        safeSetStorage(SHORTCUTS_UPDATED_AT_KEY, String(clean));
        return clean;
    };

    // --- Local state snapshot & apply ---
    let isApplyingCloudState = false;

    const getTodayKey = () => {
        const now = new Date();
        return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    };

    const readLocalDailyStatsMap = () => {
        const map = {};
        try {
            const raw = safeGetStorage(DAILY_STATS_KEY, null);
            if (!raw) return map;
            const parsed = JSON.parse(raw);
            if (isPlainObject(parsed) && typeof parsed.date === 'string' && DATE_KEY_RE.test(parsed.date) && Number.isInteger(parsed.count) && parsed.count >= 0) {
                map[parsed.date] = parsed.count;
            }
        } catch {}
        return map;
    };

    const readLocalDraftsMap = (nowMs = Date.now()) => {
        const out = {};
        let storedFront = '';
        let storedBack = '';
        let storedTags = [];
        let storedTarget = 'verso';
        let storedUpdatedAt = 0;
        try {
            const raw = safeGetStorage(DRAFT_STORAGE_KEY, null);
            if (raw) {
                const parsed = JSON.parse(raw);
                if (isPlainObject(parsed)) {
                    storedFront = typeof parsed.front === 'string' ? parsed.front : '';
                    storedBack = typeof parsed.back === 'string' ? parsed.back : '';
                    storedTags = Array.isArray(parsed.tags) ? parsed.tags : [];
                    storedTarget = parsed.targetCapture === 'recto' ? 'recto' : 'verso';
                    storedUpdatedAt = typeof parsed.updatedAt === 'number' && Number.isFinite(parsed.updatedAt) && parsed.updatedAt > 0
                        ? clampTimestamp(parsed.updatedAt, nowMs)
                        : 0;
                }
            }
        } catch {}

        // Prefer live textarea content if user typed inside the 250ms draftSaveTimer debounce window
        const domFront = typeof dom.frontInput?.value === 'string' ? dom.frontInput.value : storedFront;
        const domBack = typeof dom.backInput?.value === 'string' ? dom.backInput.value : storedBack;
        const domDiffers = domFront !== storedFront || domBack !== storedBack;
        const front = clampStr(stripMediaUris(domDiffers ? domFront : storedFront), MAX_DRAFT_TEXT_LEN);
        const back = clampStr(stripMediaUris(domDiffers ? domBack : storedBack), MAX_DRAFT_TEXT_LEN);
        const tags = sanitizeTagArray(Array.isArray(state.activeTags) && state.activeTags.length > 0 ? state.activeTags : storedTags).slice(0, MAX_DRAFT_TAGS);
        const targetCapture = state.targetCapture === 'recto' ? 'recto' : storedTarget;
        const updatedAt = domDiffers ? Math.floor(nowMs) : storedUpdatedAt;

        if (front || back || tags.length > 0) {
            out.active = {
                id: 'active',
                front,
                back,
                tags,
                targetCapture,
                updatedAt
            };
        }
        return out;
    };

    const buildLocalCloudPayload = (nowMs = Date.now()) => {
        const prefsUpdatedAt = readPrefsUpdatedAt();
        const shortcutsUpdatedAt = readShortcutsUpdatedAt();
        const cfg = AnkiApp.config?.buildConfig?.() || {};
        const s = isPlainObject(cfg.settings) ? cfg.settings : {};
        const d = isPlainObject(cfg.decks) ? cfg.decks : {};
        const sc = isPlainObject(cfg.shortcuts) ? cfg.shortcuts : {};
        const tg = isPlainObject(cfg.tags) ? cfg.tags : {};

        const rawPayload = {
            schemaVersion: CLOUD_SCHEMA_VERSION,
            updatedAt: Math.max(prefsUpdatedAt, shortcutsUpdatedAt, Math.floor(nowMs)),
            preferences: {
                updatedAt: prefsUpdatedAt,
                language: s.language || (i18n?.getLang?.() === 'en' ? 'en' : 'fr'),
                theme: s.theme || state.currentTheme || 'forest',
                minimalMode: 'dark',
                appMode: s.appMode || (state.appMode === 'direct' ? 'direct' : 'apkg'),
                quickEditMode: Boolean(s.quickEditMode ?? state.quickEditMode),
                mathKeyboardOpen: Boolean(s.mathKeyboardOpen ?? (safeGetStorage('anki_math_kb_open', '0') === '1')),
                tagsOpen: Boolean(s.tagsOpen ?? (safeGetStorage('anki_tags_open', '0') === '1')),
                tourSeen: Boolean(s.tourSeen ?? (safeGetStorage('anki_creator_tour_seen_v1', '0') === '1')),
                captureQuality: s.captureQuality || state.captureQuality || 'standard',
                keepTags: Boolean(s.keepTags ?? state.keepTags),
                hideMathEnvHint: Boolean(s.hideMathEnvHint ?? state.hideMathEnvHint),
                pdfTextAutoExit: Boolean(state.pdfTextAutoExit),
                exportPathSegments: Array.isArray(d.exportPathSegments) ? d.exportPathSegments : state.exportPathSegments,
                lastDeck: d.lastDeck ?? null,
                lastModel: d.lastModel ?? null
            },
            favorites: Array.isArray(d.favorites) ? d.favorites : (state.pathFavorites || []),
            savedDeckPaths: Array.isArray(d.savedDeckPaths) ? d.savedDeckPaths : (state.savedDeckPaths || []),
            savedTags: Array.isArray(tg.saved) ? tg.saved : (state.savedTags || []),
            shortcuts: {
                recto: Array.isArray(sc.recto) ? sc.recto : [],
                math: Array.isArray(sc.math) ? sc.math : []
            },
            shortcutsUpdatedAt,
            dailyStats: readLocalDailyStatsMap(),
            drafts: readLocalDraftsMap(nowMs),
            tombstones: readLocalTombstones(nowMs),
            itemAddedAt: readLocalItemAddedAt(nowMs)
        };
        return sanitizeCloudPayload(rawPayload, nowMs);
    };

    const applyCloudStateToLocal = (mergedRaw) => {
        const merged = sanitizeCloudPayload(mergedRaw, Date.now());
        isApplyingCloudState = true;
        try {
            const p = merged.preferences || {};
            if (p.language === 'fr' || p.language === 'en') AnkiApp.i18n?.setLang?.(p.language);
            if (p.minimalMode === 'dark' || p.minimalMode === 'light') AnkiApp.themes?.setMinimalMode?.('dark', { animate: false });
            if (typeof p.theme === 'string' && VALID_THEMES.has(p.theme)) AnkiApp.themes?.applyTheme?.(p.theme);
            if (p.appMode === 'apkg' || p.appMode === 'direct') AnkiApp.exporter?.setMode?.(p.appMode);
            if (typeof p.quickEditMode === 'boolean') AnkiApp.editor?.setQuickEditMode?.(p.quickEditMode);
            if (typeof p.mathKeyboardOpen === 'boolean') AnkiApp.ui?.setMathKeyboardOpen?.(p.mathKeyboardOpen);
            if (typeof p.tagsOpen === 'boolean') AnkiApp.ui?.setTagsOpen?.(p.tagsOpen);
            if (typeof p.tourSeen === 'boolean') {
                if (p.tourSeen) safeSetStorage('anki_creator_tour_seen_v1', '1');
                else safeRemoveStorage('anki_creator_tour_seen_v1');
            }
            if (typeof p.captureQuality === 'string' && VALID_QUALITY.has(p.captureQuality)) {
                utils?.setCaptureQuality?.(p.captureQuality);
            }
            if (typeof p.keepTags === 'boolean') AnkiApp.editor?.setKeepTags?.(p.keepTags);
            if (typeof p.hideMathEnvHint === 'boolean') AnkiApp.editor?.setHideMathEnvHint?.(p.hideMathEnvHint);
            if (typeof p.pdfTextAutoExit === 'boolean') {
                state.pdfTextAutoExit = p.pdfTextAutoExit;
                safeSetStorage('anki_creator_text_auto_exit', p.pdfTextAutoExit ? '1' : '0');
                AnkiApp.pdf?.syncTextAutoExitUi?.();
            }
            if (Array.isArray(p.exportPathSegments) && p.exportPathSegments.length > 0) {
                AnkiApp.exporter?.setPathSegments?.(p.exportPathSegments);
            }
            if (typeof p.lastDeck === 'string' && p.lastDeck.trim()) {
                const cleanDeck = p.lastDeck.trim().slice(0, MAX_DECK_PATH_LEN);
                safeSetStorage('anki_last_deck', cleanDeck);
                if (dom.deckHiddenInput) dom.deckHiddenInput.value = cleanDeck;
                if (dom.deckSearchInput) {
                    dom.deckSearchInput.value = cleanDeck.split('::').pop() || cleanDeck;
                    dom.deckSearchInput.title = cleanDeck;
                }
                if (state.appMode !== 'apkg') utils?.updateActiveDeckBadge?.(cleanDeck);
            }
            if (typeof p.lastModel === 'string' && p.lastModel.trim()) {
                const cleanModel = p.lastModel.trim().slice(0, MAX_MODEL_LEN);
                safeSetStorage('anki_last_model', cleanModel);
                if (dom.modelInput) dom.modelInput.value = cleanModel;
                AnkiApp.ui?.syncModelSummaryLabel?.();
            }
            if (typeof p.updatedAt === 'number' && p.updatedAt > 0) {
                writePrefsUpdatedAt(p.updatedAt);
            }

            // Favorites, saved decks, saved tags (explicitly allow clearing to empty array when tombstoned)
            state.pathFavorites = [...merged.favorites];
            safeSetStorage('anki_path_favorites_v1', JSON.stringify(state.pathFavorites));
            window.dispatchEvent(new CustomEvent('anki-favorites-changed'));

            state.savedDeckPaths = [...merged.savedDeckPaths];
            safeSetStorage('anki_saved_deck_paths_v1', JSON.stringify(state.savedDeckPaths));
            window.dispatchEvent(new CustomEvent('anki-saved-decks-changed'));

            if (AnkiApp.editor?.setSavedTags) {
                AnkiApp.editor.setSavedTags(merged.savedTags);
            } else {
                state.savedTags = [...merged.savedTags];
                safeSetStorage('anki_saved_tags_v1', JSON.stringify(state.savedTags));
                window.dispatchEvent(new CustomEvent('anki-saved-tags-changed'));
            }

            if (Array.isArray(merged.shortcuts?.recto)) {
                AnkiApp.editor?.setRectoShortcuts?.(merged.shortcuts.recto);
            }
            if (Array.isArray(merged.shortcuts?.math)) {
                AnkiApp.editor?.setMathShortcuts?.(merged.shortcuts.math);
            }
            if (typeof merged.shortcutsUpdatedAt === 'number' && merged.shortcutsUpdatedAt > 0) {
                writeShortcutsUpdatedAt(merged.shortcutsUpdatedAt);
            }

            // Daily stats for today
            const today = getTodayKey();
            if (hasOwn(merged.dailyStats, today)) {
                safeSetStorage(DAILY_STATS_KEY, JSON.stringify({
                    date: today,
                    count: merged.dailyStats[today]
                }));
                AnkiApp.stats?.render?.();
            }

            // Active text-only draft (never clobber focused inputs or DRAFT_STORAGE_KEY while typing)
            const frontFocused = document.activeElement === dom.frontInput;
            const backFocused = document.activeElement === dom.backInput;
            const isTypingDraft = frontFocused || backFocused;

            if (hasOwn(merged.drafts, 'active')) {
                const draft = merged.drafts.active;
                if (!isTypingDraft) {
                    safeSetStorage(DRAFT_STORAGE_KEY, JSON.stringify({
                        front: draft.front,
                        back: draft.back,
                        tags: draft.tags,
                        targetCapture: draft.targetCapture,
                        updatedAt: draft.updatedAt
                    }));
                }
                if (!frontFocused && dom.frontInput && dom.frontInput.value !== draft.front) {
                    dom.frontInput.value = draft.front;
                    utils?.updateMathPreview?.('recto');
                }
                if (!backFocused && dom.backInput && dom.backInput.value !== draft.back) {
                    dom.backInput.value = draft.back;
                    utils?.updateMathPreview?.('verso');
                }
                if (!isTypingDraft && AnkiApp.editor?.setActiveTags) {
                    AnkiApp.editor.setActiveTags(draft.tags, { pushUndo: false, save: false });
                }
            } else if (hasOwn(merged.tombstones.drafts, 'active')) {
                if (!isTypingDraft) {
                    safeRemoveStorage(DRAFT_STORAGE_KEY);
                    if (dom.frontInput) dom.frontInput.value = '';
                    if (dom.backInput) dom.backInput.value = '';
                    utils?.updateMathPreview?.('recto');
                    utils?.updateMathPreview?.('verso');
                    if (AnkiApp.editor?.setActiveTags) {
                        AnkiApp.editor.setActiveTags([], { pushUndo: false, save: false });
                    }
                }
            }

            writeLocalTombstones(merged.tombstones);
            writeLocalItemAddedAt(merged.itemAddedAt);
        } finally {
            isApplyingCloudState = false;
        }
        return merged;
    };

    // --- Runtime SDK & UI state ---
    let sdkLoaderOverride = null;
    let loaderEpoch = 0;
    let loadedSdk = null;
    let prewarmPromise = null;
    let isPrewarming = false;
    let pullInFlightPromise = null;
    let manualSyncLimitMemory = { timestamps: [], cooldownUntil: 0, lockoutUntil: 0 };
    let manualSyncTimerId = null;
    let authUnsub = null;
    let currentUser = null;
    let syncEnabledSession = isSyncEnabledFlag();
    let isSigningIn = false;
    let pushTimer = null;
    let hasPendingPush = false;
    let localMutationSeq = 0;
    let lastFocusPullAt = 0;
    let lastSyncStatus = { state: 'idle', timeStr: '', isError: false };
    let lastFeedback = null; // { key, vars, isError }
    let isSigningOut = false;
    let vaultState = 'none'; // 'none' | 'needs-setup' | 'needs-unlock' | 'unlocked'
    let activeVault = null;
    let pendingRemoteEnvelope = null;
    let pendingLegacyPayload = null;
    let lastRecoveryKey = null;
    let showRecoveryForm = false;
    let showResetForm = false;
    let pendingDeleteReauth = false;
    let isVaultBusy = false;

    const getCrypto = () => AnkiApp.cloudCrypto;

    const getVaultUsername = () => {
        const identity = currentUser?.email || currentUser?.displayName || currentUser?.uid || 'account';
        return getCrypto()?.formatVaultUsername?.(identity) || `AnkiCreator — ${identity}`;
    };

    const setPanelVisible = (el, visible) => {
        if (!el) return;
        el.hidden = !visible;
        el.classList.toggle('hidden', !visible);
    };

    const clearVaultMemory = () => {
        vaultState = 'none';
        activeVault = null;
        pendingRemoteEnvelope = null;
        pendingLegacyPayload = null;
        lastRecoveryKey = null;
        showRecoveryForm = false;
        showResetForm = false;
        pendingDeleteReauth = false;
        const danger = document.getElementById('cloud-danger-zone');
        if (danger) danger.open = false;
        setPanelVisible(document.getElementById('cloud-delete-data-confirm'), false);
        setPanelVisible(document.getElementById('cloud-delete-account-confirm'), false);
        setPanelVisible(document.getElementById('btn-cloud-delete-reauth'), false);
    };

    const getElements = () => ({
        fileNotice: document.getElementById('cloud-sync-file-notice'),
        signedOutBox: document.getElementById('cloud-sync-signed-out'),
        signedInBox: document.getElementById('cloud-sync-signed-in'),
        vaultBody: document.getElementById('cloud-sync-vault-body'),
        tabSyncDot: document.getElementById('settings-tab-sync-dot'),
        btnGoogle: document.getElementById('btn-cloud-signin-google'),
        btnGithub: document.getElementById('btn-cloud-signin-github'),
        btnSyncNow: document.getElementById('btn-cloud-sync-now'),
        btnSignOut: document.getElementById('btn-cloud-signout'),
        userEmail: document.getElementById('cloud-sync-user-email'),
        providerBadge: document.getElementById('cloud-sync-provider-badge'),
        statusDot: document.getElementById('cloud-sync-status-dot'),
        statusText: document.getElementById('cloud-sync-status-text'),
        feedback: document.getElementById('cloud-sync-feedback'),
        setupForm: document.getElementById('cloud-e2ee-setup-form'),
        setupDesc: document.getElementById('cloud-e2ee-setup-desc'),
        setupUsername: document.getElementById('cloud-e2ee-setup-username'),
        setupPass: document.getElementById('cloud-e2ee-setup-pass'),
        setupSubmit: document.getElementById('btn-cloud-e2ee-setup-submit'),
        unlockForm: document.getElementById('cloud-e2ee-unlock-form'),
        unlockUsername: document.getElementById('cloud-e2ee-unlock-username'),
        unlockPass: document.getElementById('cloud-e2ee-unlock-pass'),
        unlockSubmit: document.getElementById('btn-cloud-e2ee-unlock-submit'),
        btnUseRecovery: document.getElementById('btn-cloud-e2ee-use-recovery'),
        btnResetTrigger: document.getElementById('btn-cloud-e2ee-reset-trigger'),
        recoveryForm: document.getElementById('cloud-e2ee-recovery-form'),
        recoveryUsername: document.getElementById('cloud-e2ee-recovery-username'),
        recoveryKeyInput: document.getElementById('cloud-e2ee-recovery-key-input'),
        recoveryNewPass: document.getElementById('cloud-e2ee-recovery-new-pass'),
        recoverySubmit: document.getElementById('btn-cloud-e2ee-recovery-submit'),
        recoveryCancel: document.getElementById('btn-cloud-e2ee-recovery-cancel'),
        resetForm: document.getElementById('cloud-e2ee-reset-form'),
        resetUsername: document.getElementById('cloud-e2ee-reset-username'),
        resetNewPass: document.getElementById('cloud-e2ee-reset-new-pass'),
        resetSubmit: document.getElementById('btn-cloud-e2ee-reset-submit'),
        resetCancel: document.getElementById('btn-cloud-e2ee-reset-cancel'),
        recoveryCard: document.getElementById('cloud-e2ee-recovery-card'),
        recoveryCode: document.getElementById('cloud-e2ee-rk-value'),
        btnRkCopy: document.getElementById('btn-cloud-e2ee-rk-copy'),
        btnRkDownload: document.getElementById('btn-cloud-e2ee-rk-download'),
        btnRkDone: document.getElementById('btn-cloud-e2ee-rk-done'),
        btnDeleteData: document.getElementById('btn-cloud-delete-data'),
        deleteDataConfirm: document.getElementById('cloud-delete-data-confirm'),
        btnDeleteDataYes: document.getElementById('btn-cloud-delete-data-yes'),
        btnDeleteDataNo: document.getElementById('btn-cloud-delete-data-no'),
        btnDeleteAccount: document.getElementById('btn-cloud-delete-account'),
        deleteAccountConfirm: document.getElementById('cloud-delete-account-confirm'),
        btnDeleteAccountYes: document.getElementById('btn-cloud-delete-account-yes'),
        btnDeleteAccountNo: document.getElementById('btn-cloud-delete-account-no'),
        btnDeleteReauth: document.getElementById('btn-cloud-delete-reauth')
    });

    const renderFeedbackText = (message, isError = false) => {
        const { feedback } = getElements();
        if (!feedback) return;
        if (!message) {
            feedback.textContent = '';
            feedback.classList.add('hidden');
            return;
        }
        feedback.textContent = message;
        feedback.classList.remove('hidden', 'text-red-400', 'text-theme-accent');
        feedback.classList.add(isError ? 'text-red-400' : 'text-theme-accent');
    };

    const showFeedback = (message, isError = false) => {
        lastFeedback = null;
        renderFeedbackText(message, isError);
    };

    const showFeedbackKey = (key, isError = false, vars = null) => {
        lastFeedback = { key, vars, isError };
        renderFeedbackText(t(key, vars), isError);
    };

    const handleFirestoreError = (err, showUserFeedback = false) => {
        const code = err?.code || '';
        if (code === 'permission-denied') {
            setStatus('error');
            showFeedbackKey('cloudErrPermission', true);
            return;
        }
        if (code === 'resource-exhausted') {
            setStatus('error');
            showFeedbackKey('cloudErrQuota', true);
            return;
        }
        if (navigator.onLine === false || code === 'unavailable') {
            setStatus('offline');
            if (showUserFeedback) showFeedbackKey('cloudErrNetwork', true);
            return;
        }
        setStatus('error');
        if (showUserFeedback) showFeedbackKey('cloudErrGeneric', true);
    };

    const setStatus = (stateName, timeStr = '') => {
        lastSyncStatus = { state: stateName, timeStr, isError: stateName === 'error' };
        const { statusDot, statusText, tabSyncDot } = getElements();
        const dotClasses = ['is-synced', 'is-syncing', 'is-error', 'is-offline', 'is-setup', 'is-locked'];
        const activeClass = dotClasses.includes(`is-${stateName}`) ? `is-${stateName}` : null;
        if (statusDot) {
            statusDot.classList.remove(...dotClasses);
            if (activeClass) statusDot.classList.add(activeClass);
        }
        if (tabSyncDot) {
            tabSyncDot.classList.remove(...dotClasses);
            if (activeClass) tabSyncDot.classList.add(activeClass);
            setPanelVisible(tabSyncDot, Boolean(currentUser));
        }
        if (statusText) {
            if (stateName === 'syncing') statusText.textContent = t('cloudStatusSyncing');
            else if (stateName === 'synced') statusText.textContent = t('cloudStatusSynced', { time: timeStr || formatShortTime(Date.now()) });
            else if (stateName === 'offline') statusText.textContent = t('cloudStatusOffline');
            else if (stateName === 'setup') statusText.textContent = t('cloudStatusSetup');
            else if (stateName === 'locked') statusText.textContent = t('cloudStatusLocked');
            else if (stateName === 'error') statusText.textContent = t('cloudStatusError');
            else statusText.textContent = t('cloudStatusIdle');
        }
    };

    const formatShortTime = (ts) => {
        try {
            return new Date(ts).toLocaleTimeString(i18n?.getLang?.() === 'en' ? 'en-US' : 'fr-FR', {
                hour: '2-digit',
                minute: '2-digit'
            });
        } catch {
            return new Date(ts).toISOString().slice(11, 16);
        }
    };

    const detectUserProviderLabel = (user) => {
        const pid = user?.providerData?.[0]?.providerId || '';
        if (pid.includes('github')) return 'GitHub';
        if (pid.includes('google')) return 'Google';
        return 'Cloud';
    };

    const syncUi = () => {
        const els = getElements();
        const fileMode = isFileProtocol();

        if (fileMode) {
            els.fileNotice?.classList.remove('hidden');
            els.signedOutBox?.classList.add('hidden');
            els.signedInBox?.classList.add('hidden');
            if (els.btnGoogle) els.btnGoogle.disabled = true;
            if (els.btnGithub) els.btnGithub.disabled = true;
            return;
        }

        els.fileNotice?.classList.add('hidden');
        const disableSignIn = isPrewarming;
        if (els.btnGoogle) {
            els.btnGoogle.disabled = disableSignIn;
            els.btnGoogle.setAttribute('aria-busy', disableSignIn ? 'true' : 'false');
        }
        if (els.btnGithub) {
            els.btnGithub.disabled = disableSignIn;
            els.btnGithub.setAttribute('aria-busy', disableSignIn ? 'true' : 'false');
        }

        if (currentUser) {
            setPanelVisible(els.signedOutBox, false);
            setPanelVisible(els.signedInBox, true);
            setPanelVisible(els.vaultBody, true);
            setPanelVisible(els.tabSyncDot, true);
            if (els.userEmail) els.userEmail.textContent = currentUser.email || currentUser.displayName || 'Account';
            if (els.providerBadge) els.providerBadge.textContent = detectUserProviderLabel(currentUser);
            const canSync = vaultState === 'unlocked';
            const manualLimit = getManualSyncBlockInfo();
            if (els.btnSyncNow) {
                setPanelVisible(els.btnSyncNow, canSync);
                els.btnSyncNow.disabled = !canSync || Boolean(pullInFlightPromise) || isVaultBusy || manualLimit.blocked;
                const baseLabel = t('cloudSyncNowBtn');
                els.btnSyncNow.textContent = manualLimit.blocked
                    ? `${baseLabel} (${Math.ceil(manualLimit.remainingMs / 1000)}s)`
                    : baseLabel;
            }
            if (canSync && manualLimit.blocked) {
                scheduleManualSyncTimer();
            } else if (manualSyncTimerId) {
                clearTimeout(manualSyncTimerId);
                manualSyncTimerId = null;
            }
            const statusFallback = lastSyncStatus.state === 'idle'
                ? (vaultState === 'needs-setup' ? 'setup' : vaultState === 'needs-unlock' ? 'locked' : 'idle')
                : lastSyncStatus.state;
            setStatus(statusFallback, lastSyncStatus.timeStr);

            const vUser = getVaultUsername();
            for (const input of [els.setupUsername, els.unlockUsername, els.recoveryUsername, els.resetUsername]) {
                if (input) input.value = vUser;
            }
            let activePanel = 'none';
            if (lastRecoveryKey) activePanel = 'recovery-card';
            else if (vaultState === 'needs-setup') activePanel = 'setup';
            else if (vaultState === 'needs-unlock') {
                if (showRecoveryForm) activePanel = 'recovery';
                else if (showResetForm) activePanel = 'reset';
                else activePanel = 'unlock';
            }

            if (els.setupDesc && activePanel === 'setup') {
                els.setupDesc.textContent = t(pendingLegacyPayload ? 'cloudE2eeSetupLegacyDesc' : 'cloudE2eeSetupDesc');
            }
            setPanelVisible(els.setupForm, activePanel === 'setup');
            setPanelVisible(els.unlockForm, activePanel === 'unlock');
            setPanelVisible(els.recoveryForm, activePanel === 'recovery');
            setPanelVisible(els.resetForm, activePanel === 'reset');
            setPanelVisible(els.recoveryCard, activePanel === 'recovery-card');
            if (els.recoveryCode) els.recoveryCode.textContent = lastRecoveryKey || '';

            for (const btn of [els.setupSubmit, els.unlockSubmit, els.recoverySubmit, els.resetSubmit]) {
                if (btn) btn.disabled = isVaultBusy;
            }
            setPanelVisible(els.btnDeleteReauth, pendingDeleteReauth);
        } else {
            setPanelVisible(els.signedInBox, false);
            setPanelVisible(els.vaultBody, false);
            setPanelVisible(els.tabSyncDot, false);
            setPanelVisible(els.signedOutBox, true);
        }

        if (lastFeedback && els.feedback && !els.feedback.classList.contains('hidden')) {
            renderFeedbackText(t(lastFeedback.key, lastFeedback.vars), lastFeedback.isError);
        }
    };

    const defaultSdkLoader = async () => {
        const [appMod, authMod, fsMod] = await Promise.all([
            import(`${FIREBASE_SDK_BASE}/firebase-app.js`),
            import(`${FIREBASE_SDK_BASE}/firebase-auth.js`),
            import(`${FIREBASE_SDK_BASE}/firebase-firestore.js`)
        ]);
        const app = appMod.getApps?.().length ? appMod.getApp() : appMod.initializeApp(FIREBASE_CONFIG);
        const auth = authMod.getAuth(app);
        const db = fsMod.getFirestore(app);
        const googleProvider = new authMod.GoogleAuthProvider();
        const githubProvider = new authMod.GithubAuthProvider();
        return {
            app,
            auth,
            db,
            googleProvider,
            githubProvider,
            GoogleAuthProvider: authMod.GoogleAuthProvider,
            GithubAuthProvider: authMod.GithubAuthProvider,
            signInWithPopup: authMod.signInWithPopup,
            reauthenticateWithPopup: authMod.reauthenticateWithPopup,
            deleteUser: authMod.deleteUser,
            signOut: authMod.signOut,
            onAuthStateChanged: authMod.onAuthStateChanged,
            doc: fsMod.doc,
            getDoc: fsMod.getDoc,
            setDoc: fsMod.setDoc,
            deleteDoc: fsMod.deleteDoc
        };
    };

    const getDocRef = (sdk, uid) => sdk.doc(sdk.db, 'users', uid, 'apps', 'ankicreator');
    const getSiblingDocRef = (sdk, uid) => sdk.doc(sdk.db, 'users', uid, 'apps', 'focusboard');

    const attachAuthListener = (sdk) => {
        if (authUnsub || typeof sdk.onAuthStateChanged !== 'function') return;
        authUnsub = sdk.onAuthStateChanged(sdk.auth, (user) => {
            if (user) {
                // Same-origin safety (C1): never silently opt in to AnkiCreator sync just because
                // a sibling app on fuyuu1201.github.io signed into the shared Firebase Auth session.
                if (!syncEnabledSession && !isSyncEnabledFlag()) {
                    currentUser = null;
                    syncUi();
                    return;
                }
                syncEnabledSession = true;
                currentUser = user;
                if (!isSigningOut) {
                    safeSetStorage(SYNC_ENABLED_KEY, '1');
                    syncUi();
                    lastFocusPullAt = Date.now();
                    pullAndMerge({ pushIfChanged: true }).catch(() => {});
                } else {
                    syncUi();
                }
            } else {
                cancelPendingPush();
                clearVaultMemory();
                currentUser = null;
                if (!isSigningIn) {
                    syncEnabledSession = false;
                    safeRemoveStorage(SYNC_ENABLED_KEY);
                }
                setStatus('idle');
                syncUi();
            }
        });
    };

    const prewarm = () => {
        if (isFileProtocol()) return Promise.resolve(null);
        if (loadedSdk) return Promise.resolve(loadedSdk);
        if (prewarmPromise) return prewarmPromise;

        const loader = sdkLoaderOverride || defaultSdkLoader;
        const myEpoch = loaderEpoch;
        isPrewarming = true;
        syncUi();
        prewarmPromise = Promise.resolve()
            .then(() => loader())
            .then((sdk) => {
                if (myEpoch !== loaderEpoch) return null;
                loadedSdk = sdk;
                attachAuthListener(sdk);
                return sdk;
            })
            .catch(() => {
                if (myEpoch === loaderEpoch) prewarmPromise = null;
                return null;
            })
            .finally(() => {
                if (myEpoch === loaderEpoch) {
                    isPrewarming = false;
                    syncUi();
                }
            });
        return prewarmPromise;
    };

    const pushToCloud = async (payloadOverride = null) => {
        const cryptoMod = getCrypto();
        if (isFileProtocol() || !loadedSdk || !currentUser || !syncEnabledSession) return false;
        if (!cryptoMod || vaultState !== 'unlocked' || !activeVault) {
            if (vaultState === 'needs-setup') setStatus('setup');
            else if (vaultState === 'needs-unlock') setStatus('locked');
            return false;
        }
        if (navigator.onLine === false) {
            setStatus('offline');
            return false;
        }
        const pushUid = currentUser.uid;
        const seqAtStart = localMutationSeq;
        const payload = payloadOverride ? sanitizeCloudPayload(payloadOverride, Date.now()) : buildLocalCloudPayload(Date.now());
        let envelope;
        try {
            envelope = await cryptoMod.encryptPayload(pushUid, activeVault, payload);
        } catch {
            setStatus('error');
            showFeedbackKey('cloudErrGeneric', true);
            return false;
        }
        if (!currentUser || currentUser.uid !== pushUid || !syncEnabledSession || vaultState !== 'unlocked') return false;
        const sizeInfo = checkPayloadSize(envelope);
        if (!sizeInfo.ok) {
            setStatus('error');
            showFeedbackKey('cloudErrPayloadTooLarge', true);
            utils?.showMessage?.(t('cloudErrPayloadTooLarge'), true);
            return false;
        }
        try {
            setStatus('syncing');
            await loadedSdk.setDoc(getDocRef(loadedSdk, pushUid), envelope);
            if (!currentUser || currentUser.uid !== pushUid || !syncEnabledSession) return false;
            if (localMutationSeq === seqAtStart) {
                cancelPendingPush();
            } else {
                schedulePush();
            }
            setStatus('synced', formatShortTime(Date.now()));
            return true;
        } catch (err) {
            if (!currentUser || currentUser.uid !== pushUid || !syncEnabledSession) return false;
            handleFirestoreError(err, false);
            return false;
        }
    };

    const pullAndMerge = ({ pushIfChanged = false, showSuccessToast = false } = {}) => {
        const cryptoMod = getCrypto();
        if (isFileProtocol() || !loadedSdk || !currentUser || !syncEnabledSession || !cryptoMod) return Promise.resolve(null);
        if (pullInFlightPromise) return pullInFlightPromise;
        if (navigator.onLine === false) {
            setStatus('offline');
            if (showSuccessToast) showFeedbackKey('cloudErrNetwork', true);
            return Promise.resolve(null);
        }

        const syncUid = currentUser.uid;
        pullInFlightPromise = (async () => {
            try {
                setStatus('syncing');
                syncUi();
                const snap = await loadedSdk.getDoc(getDocRef(loadedSdk, syncUid));
                if (!currentUser || currentUser.uid !== syncUid || !syncEnabledSession) return null;

                if (!activeVault) {
                    activeVault = await cryptoMod.loadLocalVault(syncUid);
                    if (!currentUser || currentUser.uid !== syncUid || !syncEnabledSession) return null;
                }

                const nowMs = Date.now();
                const seqAtSnapshot = localMutationSeq;
                const localPayload = buildLocalCloudPayload(nowMs);

                // Case A: Fresh account (no remote doc yet)
                if (!snap || !snap.exists()) {
                    if (activeVault) {
                        vaultState = 'unlocked';
                        pendingRemoteEnvelope = null;
                        pendingLegacyPayload = null;
                        const env = await cryptoMod.encryptPayload(syncUid, activeVault, localPayload);
                        const sz = checkPayloadSize(env);
                        if (!sz.ok) {
                            setStatus('error');
                            showFeedbackKey('cloudErrPayloadTooLarge', true);
                            utils?.showMessage?.(t('cloudErrPayloadTooLarge'), true);
                            return localPayload;
                        }
                        if (!currentUser || currentUser.uid !== syncUid || !syncEnabledSession) return null;
                        await loadedSdk.setDoc(getDocRef(loadedSdk, syncUid), env);
                        if (localMutationSeq === seqAtSnapshot) cancelPendingPush();
                        else schedulePush();
                        setStatus('synced', formatShortTime(Date.now()));
                        return localPayload;
                    }
                    vaultState = 'needs-setup';
                    pendingRemoteEnvelope = null;
                    pendingLegacyPayload = null;
                    cancelPendingPush();
                    setStatus('setup');
                    return null;
                }

                const remoteRawDoc = snap.data();

                // Case B: Encrypted v2 envelope
                if (cryptoMod.isEncryptedEnvelope(remoteRawDoc)) {
                    if (activeVault && activeVault.keyId === remoteRawDoc.keyId) {
                        let decrypted;
                        try {
                            decrypted = await cryptoMod.decryptEnvelope(syncUid, activeVault, remoteRawDoc);
                        } catch {
                            await cryptoMod.deleteLocalVault(syncUid);
                            activeVault = null;
                            pendingRemoteEnvelope = remoteRawDoc;
                            vaultState = 'needs-unlock';
                            cancelPendingPush();
                            setStatus('locked');
                            showFeedbackKey('cloudE2eeDecryptErr', true);
                            return null;
                        }
                        if (!currentUser || currentUser.uid !== syncUid || !syncEnabledSession) return null;
                        if (remoteRawDoc.wrappedDekPass && remoteRawDoc.kdf) {
                            activeVault.meta = {
                                kdf: remoteRawDoc.kdf,
                                recoveryKdf: remoteRawDoc.recoveryKdf,
                                wrappedDekPass: remoteRawDoc.wrappedDekPass,
                                wrappedDekRecovery: remoteRawDoc.wrappedDekRecovery
                            };
                            cryptoMod.saveLocalVault(activeVault).catch(() => {});
                        }
                        vaultState = 'unlocked';
                        pendingRemoteEnvelope = null;
                        pendingLegacyPayload = null;
                        const remoteSanitized = sanitizeCloudPayload(stripDangerousKeys(decrypted), nowMs);
                        const merged = mergeCloudState(localPayload, remoteSanitized, nowMs);
                        applyCloudStateToLocal(merged);

                        if (pushIfChanged && hasMeaningfulDiff(remoteSanitized, merged)) {
                            const env = await cryptoMod.encryptPayload(syncUid, activeVault, merged);
                            const sizeInfo = checkPayloadSize(env);
                            if (!sizeInfo.ok) {
                                setStatus('error');
                                showFeedbackKey('cloudErrPayloadTooLarge', true);
                                utils?.showMessage?.(t('cloudErrPayloadTooLarge'), true);
                                return merged;
                            }
                            if (!currentUser || currentUser.uid !== syncUid || !syncEnabledSession) return null;
                            await loadedSdk.setDoc(getDocRef(loadedSdk, syncUid), env);
                            if (!currentUser || currentUser.uid !== syncUid || !syncEnabledSession) return null;
                        }

                        if (localMutationSeq === seqAtSnapshot) cancelPendingPush();
                        else schedulePush();
                        setStatus('synced', formatShortTime(Date.now()));
                        if (showSuccessToast) {
                            const msg = t('cloudSyncSuccess');
                            showFeedbackKey('cloudSyncSuccess', false);
                            utils?.showMessage?.(msg);
                        }
                        return merged;
                    }

                    if (activeVault && activeVault.keyId !== remoteRawDoc.keyId) {
                        await cryptoMod.deleteLocalVault(syncUid);
                        activeVault = null;
                        showFeedbackKey('cloudE2eeKeyRotated', false);
                    }
                    pendingRemoteEnvelope = remoteRawDoc;
                    pendingLegacyPayload = null;
                    vaultState = 'needs-unlock';
                    cancelPendingPush();
                    setStatus('locked');
                    return null;
                }

                // Case C: Legacy plaintext v1 doc
                const legacySanitized = sanitizeCloudPayload(stripDangerousKeys(remoteRawDoc), nowMs);
                if (activeVault) {
                    vaultState = 'unlocked';
                    pendingRemoteEnvelope = null;
                    pendingLegacyPayload = null;
                    const merged = mergeCloudState(localPayload, legacySanitized, nowMs);
                    applyCloudStateToLocal(merged);
                    const env = await cryptoMod.encryptPayload(syncUid, activeVault, merged);
                    const sizeInfo = checkPayloadSize(env);
                    if (!sizeInfo.ok) {
                        setStatus('error');
                        showFeedbackKey('cloudErrPayloadTooLarge', true);
                        utils?.showMessage?.(t('cloudErrPayloadTooLarge'), true);
                        return merged;
                    }
                    await loadedSdk.setDoc(getDocRef(loadedSdk, syncUid), env);
                    if (localMutationSeq === seqAtSnapshot) cancelPendingPush();
                    else schedulePush();
                    setStatus('synced', formatShortTime(Date.now()));
                    return merged;
                }

                pendingLegacyPayload = legacySanitized;
                pendingRemoteEnvelope = null;
                vaultState = 'needs-setup';
                cancelPendingPush();
                setStatus('setup');
                return null;
            } catch (err) {
                if (!currentUser || currentUser.uid !== syncUid || !syncEnabledSession) return null;
                handleFirestoreError(err, true);
                return null;
            } finally {
                pullInFlightPromise = null;
                syncUi();
            }
        })();
        return pullInFlightPromise;
    };

    const setupVault = async (passphrase) => {
        const cryptoMod = getCrypto();
        if (!cryptoMod || !loadedSdk || !currentUser || !syncEnabledSession) return false;
        const setupInput = getElements().setupPass;
        try {
            cryptoMod.validatePassphrase(passphrase);
        } catch {
            setupInput?.setAttribute('aria-invalid', 'true');
            setupInput?.focus();
            showFeedbackKey('cloudE2eeInvalidPass', true);
            return false;
        }
        setupInput?.removeAttribute('aria-invalid');
        isVaultBusy = true;
        showFeedback('');
        syncUi();
        try {
            const uid = currentUser.uid;
            const { vault, recoveryKey } = await cryptoMod.createVault(uid, passphrase);
            if (!currentUser || currentUser.uid !== uid || !syncEnabledSession) return false;
            activeVault = vault;
            vaultState = 'unlocked';
            lastRecoveryKey = recoveryKey;
            showRecoveryForm = false;
            showResetForm = false;
            const nowMs = Date.now();
            const localPayload = buildLocalCloudPayload(nowMs);
            const merged = pendingLegacyPayload ? mergeCloudState(localPayload, pendingLegacyPayload, nowMs) : localPayload;
            applyCloudStateToLocal(merged);
            pendingLegacyPayload = null;
            pendingRemoteEnvelope = null;
            if (setupInput) setupInput.value = '';
            const ok = await pushToCloud(merged);
            if (ok) showFeedback('');
            cryptoMod.saveToBrowserPasswordManager(getVaultUsername(), passphrase).catch(() => {});
            return ok;
        } catch {
            showFeedbackKey('cloudErrGeneric', true);
            return false;
        } finally {
            isVaultBusy = false;
            syncUi();
        }
    };

    const unlockVault = async (passphrase) => {
        const cryptoMod = getCrypto();
        if (!cryptoMod || !loadedSdk || !currentUser || !syncEnabledSession) return false;
        const unlockInput = getElements().unlockPass;
        isVaultBusy = true;
        showFeedback('');
        syncUi();
        try {
            const uid = currentUser.uid;
            let envelope = pendingRemoteEnvelope;
            if (!envelope) {
                const snap = await loadedSdk.getDoc(getDocRef(loadedSdk, uid));
                if (snap && snap.exists() && cryptoMod.isEncryptedEnvelope(snap.data())) {
                    envelope = snap.data();
                } else {
                    await pullAndMerge({ pushIfChanged: true });
                    return vaultState === 'unlocked';
                }
            }
            const vault = await cryptoMod.unlockVaultWithPassphrase(uid, envelope, passphrase);
            if (!currentUser || currentUser.uid !== uid || !syncEnabledSession) return false;
            activeVault = vault;
            vaultState = 'unlocked';
            pendingRemoteEnvelope = null;
            unlockInput?.removeAttribute('aria-invalid');
            if (unlockInput) unlockInput.value = '';
            cryptoMod.saveToBrowserPasswordManager(getVaultUsername(), passphrase).catch(() => {});
            const merged = await pullAndMerge({ pushIfChanged: true, showSuccessToast: false });
            if (merged) showFeedbackKey('cloudE2eeUnlockSuccess', false);
            return Boolean(merged);
        } catch (err) {
            if (err?.code === 'e2ee/wrong-passphrase') {
                unlockInput?.setAttribute('aria-invalid', 'true');
                unlockInput?.focus();
                showFeedbackKey('cloudE2eeWrongPass', true);
            } else {
                showFeedbackKey('cloudE2eeDecryptErr', true);
            }
            setStatus('locked');
            return false;
        } finally {
            isVaultBusy = false;
            syncUi();
        }
    };

    const recoverVault = async (recoveryKey, newPassphrase) => {
        const cryptoMod = getCrypto();
        if (!cryptoMod || !loadedSdk || !currentUser || !syncEnabledSession) return false;
        const newPassInput = getElements().recoveryNewPass;
        const rkInput = getElements().recoveryKeyInput;
        try {
            cryptoMod.validatePassphrase(newPassphrase);
        } catch {
            newPassInput?.setAttribute('aria-invalid', 'true');
            newPassInput?.focus();
            showFeedbackKey('cloudE2eeInvalidPass', true);
            return false;
        }
        newPassInput?.removeAttribute('aria-invalid');
        isVaultBusy = true;
        showFeedback('');
        syncUi();
        try {
            const uid = currentUser.uid;
            let envelope = pendingRemoteEnvelope;
            if (!envelope) {
                const snap = await loadedSdk.getDoc(getDocRef(loadedSdk, uid));
                if (snap && snap.exists() && cryptoMod.isEncryptedEnvelope(snap.data())) {
                    envelope = snap.data();
                } else {
                    await pullAndMerge({ pushIfChanged: true });
                    return vaultState === 'unlocked';
                }
            }
            const vault = await cryptoMod.recoverVaultWithKey(uid, envelope, recoveryKey, newPassphrase);
            if (!currentUser || currentUser.uid !== uid || !syncEnabledSession) return false;
            const decrypted = await cryptoMod.decryptEnvelope(uid, vault, envelope);
            activeVault = vault;
            vaultState = 'unlocked';
            pendingRemoteEnvelope = null;
            showRecoveryForm = false;
            rkInput?.removeAttribute('aria-invalid');
            if (rkInput) rkInput.value = '';
            if (newPassInput) newPassInput.value = '';
            const nowMs = Date.now();
            const remoteSanitized = sanitizeCloudPayload(stripDangerousKeys(decrypted), nowMs);
            const merged = mergeCloudState(buildLocalCloudPayload(nowMs), remoteSanitized, nowMs);
            applyCloudStateToLocal(merged);
            const ok = await pushToCloud(merged);
            if (ok) showFeedbackKey('cloudE2eeRecoverSuccess', false);
            cryptoMod.saveToBrowserPasswordManager(getVaultUsername(), newPassphrase).catch(() => {});
            return ok;
        } catch (err) {
            if (err?.code === 'e2ee/wrong-recovery-key') {
                rkInput?.setAttribute('aria-invalid', 'true');
                rkInput?.focus();
                showFeedbackKey('cloudE2eeWrongRecovery', true);
            } else {
                showFeedbackKey('cloudE2eeDecryptErr', true);
            }
            setStatus('locked');
            return false;
        } finally {
            isVaultBusy = false;
            syncUi();
        }
    };

    const resetEncryptedCloud = async (newPassphrase) => {
        const cryptoMod = getCrypto();
        if (!cryptoMod || !loadedSdk || !currentUser || !syncEnabledSession) return false;
        const passInput = getElements().resetNewPass;
        try {
            cryptoMod.validatePassphrase(newPassphrase);
        } catch {
            passInput?.setAttribute('aria-invalid', 'true');
            passInput?.focus();
            showFeedbackKey('cloudE2eeInvalidPass', true);
            return false;
        }
        passInput?.removeAttribute('aria-invalid');
        isVaultBusy = true;
        showFeedback('');
        syncUi();
        try {
            const uid = currentUser.uid;
            await cryptoMod.deleteLocalVault(uid);
            const { vault, recoveryKey } = await cryptoMod.createVault(uid, newPassphrase);
            if (!currentUser || currentUser.uid !== uid || !syncEnabledSession) return false;
            activeVault = vault;
            vaultState = 'unlocked';
            pendingRemoteEnvelope = null;
            pendingLegacyPayload = null;
            lastRecoveryKey = recoveryKey;
            showResetForm = false;
            if (passInput) passInput.value = '';
            const ok = await pushToCloud(buildLocalCloudPayload(Date.now()));
            if (ok) showFeedback('');
            cryptoMod.saveToBrowserPasswordManager(getVaultUsername(), newPassphrase).catch(() => {});
            return ok;
        } catch {
            showFeedbackKey('cloudErrGeneric', true);
            return false;
        } finally {
            isVaultBusy = false;
            syncUi();
        }
    };

    const deleteAppCloudData = async () => {
        const cryptoMod = getCrypto();
        if (isFileProtocol() || !loadedSdk || !currentUser) return false;
        cancelPendingPush();
        const uid = currentUser.uid;
        try {
            await loadedSdk.deleteDoc(getDocRef(loadedSdk, uid));
            if (cryptoMod) await cryptoMod.deleteLocalVault(uid);
            syncEnabledSession = false;
            safeRemoveStorage(SYNC_ENABLED_KEY);
            clearVaultMemory();
            currentUser = null;
            setStatus('idle');
            syncUi();
            showFeedbackKey('cloudDeleteDataSuccess', false);
            utils?.showMessage?.(t('cloudDeleteDataSuccess'));
            return true;
        } catch (err) {
            handleFirestoreError(err, true);
            showFeedbackKey('cloudDeleteFailed', true);
            return false;
        }
    };

    const deleteDocsAndAuthUser = async (sdk, uid) => {
        const deleteSafe = async (ref) => {
            try {
                await sdk.deleteDoc(ref);
            } catch (err) {
                if (err?.code === 'not-found') return;
                throw err;
            }
        };
        await deleteSafe(getDocRef(sdk, uid));
        await deleteSafe(getSiblingDocRef(sdk, uid));
        await sdk.deleteUser(sdk.auth.currentUser);
    };

    const finishAccountDeletion = () => {
        const cryptoMod = getCrypto();
        const uid = currentUser?.uid;
        if (uid && cryptoMod) cryptoMod.deleteLocalVault(uid).catch(() => {});
        syncEnabledSession = false;
        safeRemoveStorage(SYNC_ENABLED_KEY);
        clearVaultMemory();
        currentUser = null;
        setStatus('idle');
        syncUi();
        showFeedbackKey('cloudDeleteAccountSuccess', false);
        utils?.showMessage?.(t('cloudDeleteAccountSuccess'));
    };

    const deleteCloudAccount = async () => {
        if (isFileProtocol() || !loadedSdk || !currentUser || !loadedSdk.auth?.currentUser) return false;
        cancelPendingPush();
        try {
            await deleteDocsAndAuthUser(loadedSdk, currentUser.uid);
            finishAccountDeletion();
            return true;
        } catch (err) {
            if (err?.code === 'auth/requires-recent-login') {
                pendingDeleteReauth = true;
                showFeedbackKey('cloudDeleteReauthNeeded', false);
                syncUi();
                return false;
            }
            handleFirestoreError(err, true);
            showFeedbackKey('cloudDeleteFailed', true);
            return false;
        }
    };

    const reauthAndDeleteAccount = () => {
        if (isFileProtocol() || !loadedSdk || !loadedSdk.auth?.currentUser) return Promise.resolve(false);
        const providerName = detectUserProviderLabel(currentUser).toLowerCase() === 'github' ? 'github' : 'google';
        const provider = providerName === 'github'
            ? (loadedSdk.GithubAuthProvider ? new loadedSdk.GithubAuthProvider() : loadedSdk.githubProvider)
            : (loadedSdk.GoogleAuthProvider ? new loadedSdk.GoogleAuthProvider() : loadedSdk.googleProvider);
        return loadedSdk.reauthenticateWithPopup(loadedSdk.auth.currentUser, provider)
            .then(() => deleteDocsAndAuthUser(loadedSdk, loadedSdk.auth.currentUser.uid))
            .then(() => {
                finishAccountDeletion();
                return true;
            })
            .catch((err) => {
                const info = formatAuthErrorKey(err, providerName);
                showFeedbackKey(info.key, true, info.vars);
                return false;
            });
    };

    const cancelPendingPush = () => {
        if (pushTimer) {
            clearTimeout(pushTimer);
            pushTimer = null;
        }
        hasPendingPush = false;
    };

    const schedulePush = () => {
        if (isApplyingCloudState || isFileProtocol() || !currentUser || !syncEnabledSession) return;
        localMutationSeq += 1;
        hasPendingPush = true;
        if (vaultState !== 'unlocked' || !activeVault) return;
        if (pushTimer) clearTimeout(pushTimer);
        pushTimer = setTimeout(() => {
            pushTimer = null;
            pushToCloud().catch(() => {});
        }, PUSH_DEBOUNCE_MS);
    };

    const markPrefsDirty = () => {
        if (isApplyingCloudState) return;
        localMutationSeq += 1;
        writePrefsUpdatedAt(Date.now());
        schedulePush();
    };

    const markShortcutsDirty = () => {
        if (isApplyingCloudState) return;
        localMutationSeq += 1;
        writeShortcutsUpdatedAt(Date.now());
        schedulePush();
    };

    const recordTombstone = (bucket, key) => {
        if (isApplyingCloudState || !TOMBSTONE_BUCKETS.includes(bucket) || !isSafeKey(key)) return;
        const now = Date.now();
        const ts = readLocalTombstones(now);
        ts[bucket][key] = now;
        writeLocalTombstones(ts, now);
        if (ADDED_AT_BUCKETS.includes(bucket)) {
            const added = readLocalItemAddedAt(now);
            if (hasOwn(added[bucket], key)) {
                delete added[bucket][key];
                writeLocalItemAddedAt(added, now);
            }
        }
    };

    const clearTombstone = (bucket, key) => {
        if (isApplyingCloudState || !TOMBSTONE_BUCKETS.includes(bucket) || !isSafeKey(key)) return;
        const now = Date.now();
        const ts = readLocalTombstones(now);
        if (hasOwn(ts[bucket], key)) {
            delete ts[bucket][key];
            writeLocalTombstones(ts, now);
        }
        if (ADDED_AT_BUCKETS.includes(bucket)) {
            const added = readLocalItemAddedAt(now);
            added[bucket][key] = now;
            writeLocalItemAddedAt(added, now);
        }
    };

    const handlePopupSignInResult = async (popupPromise, providerName) => {
        try {
            showFeedback('');
            const cred = await popupPromise;
            const signedUser = cred?.user || loadedSdk?.auth?.currentUser || null;
            if (signedUser) {
                // Explicit opt-in: also covers shared-session UIDs where onAuthStateChanged may not re-fire
                syncEnabledSession = true;
                currentUser = signedUser;
                safeSetStorage(SYNC_ENABLED_KEY, '1');
                syncUi();
                lastFocusPullAt = Date.now();
                await pullAndMerge({ pushIfChanged: true, showSuccessToast: true });
            }
            return currentUser;
        } catch (err) {
            const info = formatAuthErrorKey(err, providerName);
            showFeedbackKey(info.key, true, info.vars);
            setStatus('error');
            return null;
        } finally {
            isSigningIn = false;
        }
    };

    const signIn = (providerName) => {
        if (isFileProtocol()) {
            syncUi();
            return Promise.resolve(null);
        }
        const normalized = providerName === 'github' ? 'github' : 'google';

        // Safari gesture safety: when pre-warmed on Settings open, call signInWithPopup synchronously
        if (loadedSdk) {
            isSigningIn = true;
            const provider = normalized === 'github' ? loadedSdk.githubProvider : loadedSdk.googleProvider;
            const popupPromise = loadedSdk.signInWithPopup(loadedSdk.auth, provider);
            return handlePopupSignInResult(popupPromise, normalized);
        }

        // Fast-click / retry-after-offline fallback: never invoke signInWithPopup asynchronously after await
        return prewarm().then((sdk) => {
            if (!sdk) {
                showFeedbackKey('cloudErrNetwork', true);
                return null;
            }
            showFeedbackKey('cloudErrSdkLoading', false);
            return null;
        });
    };

    const signOut = async () => {
        isSigningOut = true;
        try {
            if (hasPendingPush && loadedSdk && currentUser && syncEnabledSession && vaultState === 'unlocked' && activeVault && navigator.onLine !== false) {
                if (pushTimer) {
                    clearTimeout(pushTimer);
                    pushTimer = null;
                }
                await pushToCloud().catch(() => {});
            } else {
                cancelPendingPush();
            }
            const prevUid = currentUser?.uid;
            syncEnabledSession = false;
            clearVaultMemory();
            safeRemoveStorage(SYNC_ENABLED_KEY);
            if (prevUid && getCrypto()) {
                await getCrypto().deleteLocalVault(prevUid);
            }
            if (loadedSdk?.signOut && loadedSdk?.auth) {
                await loadedSdk.signOut(loadedSdk.auth).catch(() => {});
            }
            currentUser = null;
            setStatus('idle');
            syncUi();
            const msg = t('cloudSignOutSuccess');
            showFeedbackKey('cloudSignOutSuccess', false);
            utils?.showMessage?.(msg);
        } finally {
            isSigningOut = false;
        }
    };

    const readManualSyncLimit = (nowMs = Date.now()) => {
        let raw = manualSyncLimitMemory;
        const stored = safeGetStorage(MANUAL_SYNC_LIMIT_KEY);
        if (stored) {
            try {
                const parsed = JSON.parse(stored);
                if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) raw = parsed;
            } catch {}
        }
        const timestamps = Array.isArray(raw.timestamps)
            ? raw.timestamps
                .filter((ts) => Number.isFinite(ts) && ts <= nowMs && nowMs - ts <= MANUAL_SYNC_BURST_WINDOW_MS)
                .sort((a, b) => a - b)
                .slice(-20)
            : [];
        const rawCooldown = Number.isFinite(raw.cooldownUntil) ? Math.min(raw.cooldownUntil, nowMs + MANUAL_SYNC_COOLDOWN_MS) : 0;
        const rawLockout = Number.isFinite(raw.lockoutUntil) ? Math.min(raw.lockoutUntil, nowMs + MANUAL_SYNC_LOCKOUT_MS) : 0;
        manualSyncLimitMemory = {
            timestamps,
            cooldownUntil: rawCooldown > nowMs ? rawCooldown : 0,
            lockoutUntil: rawLockout > nowMs ? rawLockout : 0
        };
        return manualSyncLimitMemory;
    };

    const writeManualSyncLimit = (limitState) => {
        manualSyncLimitMemory = limitState;
        safeSetStorage(MANUAL_SYNC_LIMIT_KEY, JSON.stringify(limitState));
    };

    const getManualSyncBlockInfo = (nowMs = Date.now()) => {
        const limitState = readManualSyncLimit(nowMs);
        if (limitState.lockoutUntil > nowMs) {
            return { blocked: true, reason: 'lockout', remainingMs: limitState.lockoutUntil - nowMs };
        }
        if (limitState.cooldownUntil > nowMs) {
            return { blocked: true, reason: 'cooldown', remainingMs: limitState.cooldownUntil - nowMs };
        }
        return { blocked: false, reason: null, remainingMs: 0 };
    };

    const scheduleManualSyncTimer = () => {
        if (manualSyncTimerId) {
            clearTimeout(manualSyncTimerId);
            manualSyncTimerId = null;
        }
        const info = getManualSyncBlockInfo();
        if (!info.blocked) return;
        const delay = Math.min(1000, Math.max(100, info.remainingMs + 25));
        manualSyncTimerId = setTimeout(() => {
            manualSyncTimerId = null;
            syncUi();
        }, delay);
    };

    const consumeManualSyncAttempt = (nowMs = Date.now()) => {
        const limitState = readManualSyncLimit(nowMs);
        if (limitState.lockoutUntil > nowMs) {
            return { allowed: false, reason: 'lockout', remainingMs: limitState.lockoutUntil - nowMs };
        }
        if (limitState.cooldownUntil > nowMs) {
            return { allowed: false, reason: 'cooldown', remainingMs: limitState.cooldownUntil - nowMs };
        }
        if (limitState.timestamps.length >= MANUAL_SYNC_BURST_MAX) {
            const nextState = {
                timestamps: limitState.timestamps,
                cooldownUntil: 0,
                lockoutUntil: nowMs + MANUAL_SYNC_LOCKOUT_MS
            };
            writeManualSyncLimit(nextState);
            return { allowed: false, reason: 'lockout', remainingMs: MANUAL_SYNC_LOCKOUT_MS };
        }
        const nextState = {
            timestamps: [...limitState.timestamps, nowMs],
            cooldownUntil: nowMs + MANUAL_SYNC_COOLDOWN_MS,
            lockoutUntil: 0
        };
        writeManualSyncLimit(nextState);
        return { allowed: true, reason: null, remainingMs: MANUAL_SYNC_COOLDOWN_MS };
    };

    const resetManualSyncLimiter = () => {
        if (manualSyncTimerId) {
            clearTimeout(manualSyncTimerId);
            manualSyncTimerId = null;
        }
        manualSyncLimitMemory = { timestamps: [], cooldownUntil: 0, lockoutUntil: 0 };
        safeRemoveStorage(MANUAL_SYNC_LIMIT_KEY);
    };

    const syncNow = () => {
        if (isFileProtocol() || !loadedSdk || !currentUser || !syncEnabledSession) return Promise.resolve(null);
        if (pullInFlightPromise) return pullInFlightPromise;
        const gate = consumeManualSyncAttempt();
        if (!gate.allowed) {
            if (gate.reason === 'lockout') {
                showFeedbackKey('cloudErrManualSyncTimeout', true, { seconds: Math.ceil(gate.remainingMs / 1000) });
            }
            syncUi();
            return Promise.resolve(null);
        }
        lastFocusPullAt = Date.now();
        syncUi();
        return pullAndMerge({ pushIfChanged: true, showSuccessToast: true });
    };

    const _setSdkLoaderForTest = (fn) => {
        loaderEpoch += 1;
        if (authUnsub) {
            try { authUnsub(); } catch {}
            authUnsub = null;
        }
        cancelPendingPush();
        clearVaultMemory();
        resetManualSyncLimiter();
        sdkLoaderOverride = typeof fn === 'function' ? fn : null;
        loadedSdk = null;
        prewarmPromise = null;
        isPrewarming = false;
        isSigningIn = false;
        pullInFlightPromise = null;
        currentUser = null;
        syncEnabledSession = isSyncEnabledFlag();
        lastFeedback = null;
        syncUi();
    };

    const _getInternalStateForTest = () => ({
        hasPendingPush: Boolean(hasPendingPush || pushTimer),
        isSignedIn: Boolean(currentUser),
        syncEnabled: isSyncEnabledFlag(),
        syncEnabledSession,
        vaultState,
        sdkVersion: FIREBASE_SDK_VERSION,
        maxPayloadBytes: MAX_CLOUD_PAYLOAD_BYTES,
        tombstoneTtlMs: TOMBSTONE_TTL_MS
    });

    const flushOnHide = () => {
        if (isFileProtocol() || !currentUser || !syncEnabledSession || vaultState !== 'unlocked' || !activeVault) return;
        AnkiApp.editor?.flushDraftSave?.();
        if (hasPendingPush || pushTimer) {
            if (pushTimer) {
                clearTimeout(pushTimer);
                pushTimer = null;
            }
            pushToCloud().catch(() => {});
        }
    };

    const togglePasswordVisibility = (btn) => {
        const targetId = btn?.getAttribute('data-target');
        const input = targetId ? document.getElementById(targetId) : null;
        if (!input) return;
        const showing = input.type === 'text';
        input.type = showing ? 'password' : 'text';
        btn.setAttribute('aria-pressed', showing ? 'false' : 'true');
        btn.textContent = t(showing ? 'cloudE2eeShow' : 'cloudE2eeHide');
    };

    const init = () => {
        const els = getElements();
        els.btnGoogle?.addEventListener('click', () => signIn('google'));
        els.btnGithub?.addEventListener('click', () => signIn('github'));
        els.btnSyncNow?.addEventListener('click', () => syncNow());
        els.btnSignOut?.addEventListener('click', () => signOut());

        els.setupForm?.addEventListener('submit', (e) => {
            e.preventDefault();
            setupVault(els.setupPass?.value || '');
        });
        els.unlockForm?.addEventListener('submit', (e) => {
            e.preventDefault();
            unlockVault(els.unlockPass?.value || '');
        });
        els.recoveryForm?.addEventListener('submit', (e) => {
            e.preventDefault();
            recoverVault(els.recoveryKeyInput?.value || '', els.recoveryNewPass?.value || '');
        });
        els.resetForm?.addEventListener('submit', (e) => {
            e.preventDefault();
            resetEncryptedCloud(els.resetNewPass?.value || '');
        });

        for (const input of [els.setupPass, els.unlockPass, els.recoveryKeyInput, els.recoveryNewPass, els.resetNewPass]) {
            input?.addEventListener('input', () => input.removeAttribute('aria-invalid'));
        }

        els.btnUseRecovery?.addEventListener('click', () => {
            showRecoveryForm = true;
            showResetForm = false;
            showFeedback('');
            syncUi();
            els.recoveryKeyInput?.focus();
        });
        els.recoveryCancel?.addEventListener('click', () => {
            showRecoveryForm = false;
            showFeedback('');
            syncUi();
        });
        els.btnResetTrigger?.addEventListener('click', () => {
            showResetForm = true;
            showRecoveryForm = false;
            showFeedback('');
            syncUi();
            els.resetNewPass?.focus();
        });
        els.resetCancel?.addEventListener('click', () => {
            showResetForm = false;
            showFeedback('');
            syncUi();
        });

        els.btnRkCopy?.addEventListener('click', async () => {
            if (!lastRecoveryKey) return;
            try {
                await navigator.clipboard.writeText(lastRecoveryKey);
                showFeedbackKey('cloudE2eeRkCopied', false);
            } catch {}
        });
        els.btnRkDownload?.addEventListener('click', () => {
            if (!lastRecoveryKey) return;
            const text = `AnkiCreator Recovery Key\nAccount: ${getVaultUsername()}\nKey: ${lastRecoveryKey}\n\nKeep this file somewhere safe (Apple Passwords, Bitwarden, or offline backup).`;
            const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = 'ankicreator-recovery-key.txt';
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
        });
        els.btnRkDone?.addEventListener('click', () => {
            lastRecoveryKey = null;
            syncUi();
        });

        els.btnDeleteData?.addEventListener('click', () => {
            setPanelVisible(els.deleteDataConfirm, true);
            setPanelVisible(els.deleteAccountConfirm, false);
        });
        els.btnDeleteDataNo?.addEventListener('click', () => {
            setPanelVisible(els.deleteDataConfirm, false);
        });
        els.btnDeleteDataYes?.addEventListener('click', async () => {
            setPanelVisible(els.deleteDataConfirm, false);
            await deleteAppCloudData();
        });
        els.btnDeleteAccount?.addEventListener('click', () => {
            setPanelVisible(els.deleteAccountConfirm, true);
            setPanelVisible(els.deleteDataConfirm, false);
        });
        els.btnDeleteAccountNo?.addEventListener('click', () => {
            setPanelVisible(els.deleteAccountConfirm, false);
        });
        els.btnDeleteAccountYes?.addEventListener('click', async () => {
            setPanelVisible(els.deleteAccountConfirm, false);
            await deleteCloudAccount();
        });
        els.btnDeleteReauth?.addEventListener('click', () => {
            reauthAndDeleteAccount();
        });

        document.querySelectorAll('#cloud-sync-bar .cloud-e2ee-toggle-pass').forEach((btn) => {
            btn.addEventListener('click', () => togglePasswordVisibility(btn));
        });

        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'hidden') {
                flushOnHide();
            } else if (document.visibilityState === 'visible') {
                if (!isFileProtocol() && currentUser && syncEnabledSession) {
                    const now = Date.now();
                    if (now - lastFocusPullAt >= FOCUS_PULL_THROTTLE_MS) {
                        lastFocusPullAt = now;
                        pullAndMerge({ pushIfChanged: false }).catch(() => {});
                    }
                }
            }
        });

        window.addEventListener('pagehide', flushOnHide);

        window.addEventListener('online', () => {
            if (isFileProtocol() || !currentUser || !syncEnabledSession) return;
            if (hasPendingPush) pushToCloud().catch(() => {});
            else if (lastSyncStatus.state === 'offline') pullAndMerge({ pushIfChanged: false }).catch(() => {});
        });

        window.addEventListener('offline', () => {
            if (currentUser && syncEnabledSession) setStatus('offline');
        });

        window.addEventListener('anki-lang-changed', () => {
            syncUi();
        });

        // Multi-tab sign-out sync: if another tab removes SYNC_ENABLED_KEY, reflect signed-out state here
        window.addEventListener('storage', (e) => {
            if (e.key !== SYNC_ENABLED_KEY) return;
            if (e.newValue !== '1') {
                cancelPendingPush();
                clearVaultMemory();
                syncEnabledSession = false;
                currentUser = null;
                setStatus('idle');
                syncUi();
            }
        });

        syncUi();

        // Zero network requests on anonymous / offline / file:// boot
        if (!isFileProtocol() && isSyncEnabledFlag()) {
            prewarm();
        }
    };

    init();

    AnkiApp.cloudSync = {
        FIREBASE_SDK_VERSION,
        MAX_CLOUD_PAYLOAD_BYTES,
        TOMBSTONE_TTL_MS,
        SYNC_ENABLED_KEY,
        isFileProtocol,
        prewarm,
        signIn,
        signOut,
        setupVault,
        unlockVault,
        recoverVault,
        resetEncryptedCloud,
        deleteAppCloudData,
        deleteCloudAccount,
        reauthAndDeleteAccount,
        syncNow,
        schedulePush,
        pushToCloud,
        pullAndMerge,
        markPrefsDirty,
        markShortcutsDirty,
        recordTombstone,
        clearTombstone,
        sanitizeCloudPayload,
        mergeCloudState,
        hasMeaningfulDiff,
        stripMediaUris,
        checkPayloadSize,
        inferAlternateProvider,
        formatAuthError,
        buildLocalCloudPayload,
        applyCloudStateToLocal,
        _setSdkLoaderForTest,
        _resetManualSyncLimiterForTest: () => { resetManualSyncLimiter(); syncUi(); },
        _getInternalStateForTest
    };
})();
