(() => {
    const { utils, i18n } = AnkiApp;
    const t = (k, v) => (i18n ? i18n.t(k, v) : k);
    const plural = (n) => (i18n ? i18n.plural(n) : (n > 1 ? 's' : ''));

    const loadedFiles = []; // [{ id, filename, outputName, sourceFile, sourceBuffer, dbEntryName, schemaType, isCompressedDb, totalCards, decks }]
    let feedbackTimer = null;

    const DEFAULT_MODEL_CSS = '.card {\n font-family: arial;\n font-size: 20px;\n text-align: center;\n}\n';
    const DEFAULT_LATEX_PRE = '\\documentclass[12pt]{article}\n\\special{papersize=3in,5in}\n\\usepackage[utf8]{inputenc}\n\\usepackage{amssymb,amsmath}\n\\pagestyle{empty}\n\\setlength{\\parindent}{0in}\n\\begin{document}\n';
    const DEFAULT_LATEX_POST = '\\end{document}';

    const utf8Decoder = new TextDecoder('utf-8');

    const sanitizeFilename = (name) => {
        const clean = String(name || '').replace(/[<>:"/\\|?*\x00-\x1F]/g, '_').trim();
        return clean || 'paquet_modifie';
    };

    const splitPath = (pathStr) => {
        const parts = String(pathStr || '').split('::').map(s => s.trim()).filter(Boolean);
        return parts.length > 0 ? parts : ['Default'];
    };

    const joinSegments = (segments) => {
        const cleaned = (segments || []).map(s => s.trim()).filter(Boolean);
        return cleaned.length > 0 ? cleaned.join('::') : 'Default';
    };

    const isDeckModified = (deck) => joinSegments(deck.segments) !== deck.originalPath;
    const isFileModified = (fileItem) => fileItem.decks.some(isDeckModified);

    const showModalFeedback = (msg, isError = false) => {
        const box = document.getElementById('apkg-paths-feedback');
        if (box) {
            box.textContent = msg;
            box.className = `p-2 rounded text-xs font-bold text-center ${
                isError ? 'bg-red-500/20 text-red-400' : 'bg-green-500/20 text-green-400'
            }`;
            box.classList.remove('hidden');
            clearTimeout(feedbackTimer);
            feedbackTimer = setTimeout(() => box.classList.add('hidden'), 5500);
        }
        utils.showMessage(msg, isError);
    };

    const ensureEngine = async () => {
        if (AnkiApp.exporter?.ensureApkgEngine) {
            await AnkiApp.exporter.ensureApkgEngine();
        } else if (typeof window.__ANKI_ENSURE_APKG_LIBS__ === 'function') {
            await window.__ANKI_ENSURE_APKG_LIBS__();
        }
        if (typeof window.fzstd?.decompress !== 'function' && typeof window.__ANKI_ENSURE_FZSTD__ === 'function') {
            await window.__ANKI_ENSURE_FZSTD__();
        }
    };

    const decodeBase64ToUint8 = (b64) => {
        const bin = atob(b64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return bytes;
    };

    const getSqlJs = async () => {
        await ensureEngine();
        if (AnkiApp.exporter?.getSqlJs) return AnkiApp.exporter.getSqlJs();
        if (typeof window.initSqlJs !== 'function') {
            throw new Error(t('sqlLibMissingErr'));
        }
        if (typeof window.__SQL_WASM_B64__ === 'string' && window.__SQL_WASM_B64__.length > 0) {
            return window.initSqlJs({
                wasmBinary: decodeBase64ToUint8(window.__SQL_WASM_B64__)
            });
        }
        return window.initSqlJs({
            locateFile: (file) => `lib/${file}`
        });
    };

    const deterministicDeckId = (label) => {
        if (AnkiApp.exporter?.deterministicAnkiId) {
            return AnkiApp.exporter.deterministicAnkiId('deck', label);
        }
        let hash = 2166136261;
        const str = String(label || '').trim().toLowerCase();
        for (let i = 0; i < str.length; i++) {
            hash ^= str.charCodeAt(i);
            hash = Math.imul(hash, 16777619);
        }
        return 1400000000000 + ((hash >>> 0) * 1000);
    };

    // =========================================================================
    // ZSTANDARD + PROTOBUF (Anki 2.1.50+ / 23.10+ / 24+ / AnkiMobile iPad)
    // =========================================================================

    const MAX_APKG_FILE_BYTES = 512 * 1024 * 1024;
    const MAX_DECOMPRESSED_TOTAL_BYTES = 1024 * 1024 * 1024;
    const MAX_SINGLE_ENTRY_BYTES = 512 * 1024 * 1024;
    const MAX_MEDIA_ENTRIES = 50000;

    const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
    const isPlainObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
    const sanitizePlainObject = (obj) => {
        const clean = {};
        if (!isPlainObject(obj)) return clean;
        for (const [k, v] of Object.entries(obj)) {
            if (DANGEROUS_KEYS.has(k)) continue;
            clean[k] = v;
        }
        return clean;
    };

    const isZstdAt = (bytes, offset = 0) => (
        bytes instanceof Uint8Array &&
        offset + 4 <= bytes.length &&
        bytes[offset] === 0x28 &&
        bytes[offset + 1] === 0xB5 &&
        bytes[offset + 2] === 0x2F &&
        bytes[offset + 3] === 0xFD
    );

    const isZstdSkippableAt = (bytes, offset = 0) => (
        bytes instanceof Uint8Array &&
        offset + 8 <= bytes.length &&
        (bytes[offset] & 0xF0) === 0x50 &&
        bytes[offset + 1] === 0x2A &&
        bytes[offset + 2] === 0x4D &&
        bytes[offset + 3] === 0x18
    );

    const isZstdBytes = (bytes) => isZstdAt(bytes, 0);

    const MAX_ZSTD_WINDOW_BYTES = 128n * 1024n * 1024n;
    const MAX_ZSTD_FRAMES = 4096;

    // Walks every concatenated Zstd frame (RFC 8878) and skippable frame to block multi-frame window/FCS pre-allocation bombs
    const validateAllZstdFrames = (bytes, maxBytes) => {
        const limit = BigInt(Math.max(0, maxBytes));
        const maxSingleWin = limit < MAX_ZSTD_WINDOW_BYTES ? limit : MAX_ZSTD_WINDOW_BYTES;
        let offset = 0;
        let cumulativeDeclared = 0n;
        let cumulativeWindow = 0n;
        let frameCount = 0;

        while (offset < bytes.length) {
            if (++frameCount > MAX_ZSTD_FRAMES) {
                throw new Error(t('apkgTooLargeErr'));
            }
            if (isZstdSkippableAt(bytes, offset)) {
                const frameSize = (
                    (bytes[offset + 4]) |
                    (bytes[offset + 5] << 8) |
                    (bytes[offset + 6] << 16) |
                    (bytes[offset + 7] << 24)
                ) >>> 0;
                const nextOffset = offset + 8 + frameSize;
                if (nextOffset <= offset || nextOffset > bytes.length) break;
                offset = nextOffset;
                continue;
            }
            if (!isZstdAt(bytes, offset)) break;
            if (offset + 5 > bytes.length) break;

            const fhd = bytes[offset + 4];
            const fcsFlag = (fhd >>> 6) & 0x03;
            const singleSegment = (fhd & 0x20) !== 0;
            const checksumFlag = (fhd & 0x04) !== 0;
            const dictIdFlag = fhd & 0x03;

            offset += 5;
            if (!singleSegment) {
                if (offset >= bytes.length) break;
                const wd = bytes[offset++];
                const exponent = wd >>> 3;
                const mantissa = wd & 0x07;
                const windowBase = 1n << BigInt(10 + exponent);
                const winSize = windowBase + (windowBase >> 3n) * BigInt(mantissa);
                if (winSize > maxSingleWin) {
                    throw new Error(t('apkgTooLargeErr'));
                }
                cumulativeWindow += winSize;
                if (cumulativeWindow > limit) {
                    throw new Error(t('apkgTooLargeErr'));
                }
            }

            const dictIdSize = dictIdFlag === 3 ? 4 : dictIdFlag;
            offset += dictIdSize;

            let fcsSize = 0;
            if (fcsFlag === 0) fcsSize = singleSegment ? 1 : 0;
            else if (fcsFlag === 1) fcsSize = 2;
            else if (fcsFlag === 2) fcsSize = 4;
            else if (fcsFlag === 3) fcsSize = 8;

            if (fcsSize > 0) {
                if (offset + fcsSize > bytes.length) break;
                let val = 0n;
                for (let i = 0; i < fcsSize; i++) {
                    val |= BigInt(bytes[offset + i]) << BigInt(i * 8);
                }
                if (fcsFlag === 1) val += 256n;
                offset += fcsSize;
                if (val > limit) {
                    throw new Error(t('apkgTooLargeErr'));
                }
                cumulativeDeclared += val;
                if (cumulativeDeclared > limit) {
                    throw new Error(t('apkgTooLargeErr'));
                }
            }

            let reachedEnd = false;
            while (offset + 3 <= bytes.length) {
                const bh = bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16);
                offset += 3;
                const lastBlock = (bh & 1) !== 0;
                const blockType = (bh >>> 1) & 3;
                const blockSize = bh >>> 3;

                if (blockType === 3) {
                    throw new Error(t('apkgTooLargeErr'));
                }
                if (blockType === 1) {
                    cumulativeDeclared += BigInt(blockSize);
                    if (blockSize > maxBytes || cumulativeDeclared > limit) {
                        throw new Error(t('apkgTooLargeErr'));
                    }
                    if (offset + 1 > bytes.length) break;
                    offset += 1;
                } else {
                    const nextOffset = offset + blockSize;
                    if (nextOffset > bytes.length) {
                        offset = bytes.length;
                        break;
                    }
                    offset = nextOffset;
                }
                if (lastBlock) {
                    reachedEnd = true;
                    break;
                }
            }

            if (!reachedEnd) break;
            if (checksumFlag) {
                if (offset + 4 > bytes.length) break;
                offset += 4;
            }
        }
    };

    const readZipEntryBounded = (entry, maxBytes = MAX_SINGLE_ENTRY_BYTES) => {
        if (!entry) return Promise.resolve(new Uint8Array(0));
        if (maxBytes <= 0) return Promise.reject(new Error(t('apkgTooLargeErr')));
        const declared = entry._data?.uncompressedSize;
        if (typeof declared === 'number' && (declared < 0 || declared > maxBytes)) {
            return Promise.reject(new Error(t('apkgTooLargeErr')));
        }
        if (typeof entry.internalStream !== 'function') {
            return entry.async('uint8array').then((buf) => {
                if (buf.byteLength > maxBytes) throw new Error(t('apkgTooLargeErr'));
                return buf;
            });
        }

        return new Promise((resolve, reject) => {
            const chunks = [];
            let total = 0;
            let settled = false;
            let stream;
            try {
                stream = entry.internalStream('uint8array');
            } catch (err) {
                reject(err);
                return;
            }

            const fail = (err) => {
                if (settled) return;
                settled = true;
                chunks.length = 0;
                try { stream.pause?.(); } catch {}
                reject(err);
            };

            stream
                .on('data', (chunk) => {
                    if (settled || !chunk || chunk.byteLength === 0) return;
                    total += chunk.byteLength;
                    if (total > maxBytes) {
                        fail(new Error(t('apkgTooLargeErr')));
                        return;
                    }
                    chunks.push(chunk instanceof Uint8Array ? chunk : new Uint8Array(chunk));
                })
                .on('error', (err) => fail(err))
                .on('end', () => {
                    if (settled) return;
                    settled = true;
                    if (chunks.length === 0) {
                        resolve(new Uint8Array(0));
                        return;
                    }
                    if (chunks.length === 1) {
                        resolve(chunks[0]);
                        return;
                    }
                    const out = new Uint8Array(total);
                    let pos = 0;
                    for (const c of chunks) {
                        out.set(c, pos);
                        pos += c.byteLength;
                    }
                    resolve(out);
                })
                .resume();
        });
    };

    const ensureZstdLibrary = async () => {
        if (typeof window.fzstd?.decompress === 'function' || typeof window.fzstd?.Decompress === 'function') {
            return window.fzstd;
        }
        if (typeof window.__ANKI_ENSURE_FZSTD__ === 'function') {
            await window.__ANKI_ENSURE_FZSTD__();
        }
        if (typeof window.fzstd?.decompress === 'function' || typeof window.fzstd?.Decompress === 'function') {
            return window.fzstd;
        }
        throw new Error(t('zstdLibMissingErr'));
    };

    const maybeDecompressZstd = async (bytes, maxBytes = MAX_SINGLE_ENTRY_BYTES) => {
        if (maxBytes <= 0) throw new Error(t('apkgTooLargeErr'));
        if (!isZstdBytes(bytes)) {
            if (bytes && bytes.byteLength > maxBytes) {
                throw new Error(t('apkgTooLargeErr'));
            }
            return bytes;
        }
        validateAllZstdFrames(bytes, maxBytes);
        const fz = await ensureZstdLibrary();
        if (typeof fz.Decompress === 'function') {
            const chunks = [];
            let totalOut = 0;
            const dec = new fz.Decompress((chunk) => {
                if (!chunk || chunk.byteLength === 0) return;
                totalOut += chunk.byteLength;
                if (totalOut > maxBytes) {
                    throw new Error(t('apkgTooLargeErr'));
                }
                chunks.push(new Uint8Array(chunk));
            });
            dec.push(bytes, true);
            if (chunks.length === 0) return new Uint8Array(0);
            if (chunks.length === 1) return chunks[0];
            const out = new Uint8Array(totalOut);
            let offset = 0;
            for (const c of chunks) {
                out.set(c, offset);
                offset += c.byteLength;
            }
            return out;
        }
        const out = fz.decompress(bytes);
        if (out && out.byteLength > maxBytes) {
            throw new Error(t('apkgTooLargeErr'));
        }
        return out;
    };

    const readVarintBigInt = (bytes, state) => {
        let result = 0n;
        let shift = 0n;
        while (state.offset < bytes.length) {
            const b = bytes[state.offset++];
            result |= BigInt(b & 0x7f) << shift;
            if ((b & 0x80) === 0) return result;
            shift += 7n;
            if (shift > 70n) {
                state.truncated = true;
                return result;
            }
        }
        state.truncated = true;
        return result;
    };

    const readProtobufFields = (bytes, { strict = false, maxFields = 0 } = {}) => {
        const fields = [];
        if (!(bytes instanceof Uint8Array) || bytes.length === 0) return fields;
        const state = { offset: 0, truncated: false };
        while (state.offset < bytes.length) {
            if (maxFields > 0 && fields.length >= maxFields) {
                throw new Error(t('apkgTooManyEntriesErr'));
            }
            const tagBig = readVarintBigInt(bytes, state);
            if (state.truncated || tagBig === 0n || tagBig > 0xFFFFFFFFn) {
                if (strict) throw new Error(t('apkgDamagedMediaErr'));
                break;
            }
            const tag = Number(tagBig);
            const fieldNum = tag >>> 3;
            const wireType = tag & 7;
            if (fieldNum === 0) {
                if (strict) throw new Error(t('apkgDamagedMediaErr'));
                break;
            }
            if (wireType === 0) {
                const val = readVarintBigInt(bytes, state);
                if (state.truncated) {
                    if (strict) throw new Error(t('apkgDamagedMediaErr'));
                    break;
                }
                fields.push({ fieldNum, wireType, val });
            } else if (wireType === 1) {
                if (state.offset + 8 > bytes.length) {
                    if (strict) throw new Error(t('apkgDamagedMediaErr'));
                    break;
                }
                fields.push({ fieldNum, wireType, bytes: bytes.subarray(state.offset, state.offset + 8) });
                state.offset += 8;
            } else if (wireType === 2) {
                const lenBig = readVarintBigInt(bytes, state);
                if (state.truncated || lenBig > BigInt(bytes.length)) {
                    if (strict) throw new Error(t('apkgDamagedMediaErr'));
                    break;
                }
                const len = Number(lenBig);
                if (len < 0 || state.offset + len > bytes.length) {
                    if (strict) throw new Error(t('apkgDamagedMediaErr'));
                    break;
                }
                fields.push({ fieldNum, wireType, bytes: bytes.subarray(state.offset, state.offset + len) });
                state.offset += len;
            } else if (wireType === 5) {
                if (state.offset + 4 > bytes.length) {
                    if (strict) throw new Error(t('apkgDamagedMediaErr'));
                    break;
                }
                fields.push({ fieldNum, wireType, bytes: bytes.subarray(state.offset, state.offset + 4) });
                state.offset += 4;
            } else {
                if (strict) throw new Error(t('apkgDamagedMediaErr'));
                break;
            }
        }
        if (strict && state.offset !== bytes.length) {
            throw new Error(t('apkgDamagedMediaErr'));
        }
        return fields;
    };

    const MAX_MEDIA_MAP_BYTES = 16 * 1024 * 1024; // 16 MB cap for media metadata map

    const decodeMediaEntriesProtobuf = (bytes) => {
        const map = Object.create(null);
        let idx = 0;
        for (const f of readProtobufFields(bytes, { strict: true, maxFields: MAX_MEDIA_ENTRIES + 64 })) {
            if (f.fieldNum === 1 && f.wireType === 2) {
                if (idx >= MAX_MEDIA_ENTRIES) {
                    throw new Error(t('apkgTooManyEntriesErr'));
                }
                let name = '';
                for (const sub of readProtobufFields(f.bytes, { strict: true, maxFields: 32 })) {
                    if (sub.fieldNum === 1 && sub.wireType === 2) {
                        name = utf8Decoder.decode(sub.bytes);
                    }
                }
                if (name) {
                    map[String(idx)] = name;
                }
                idx++;
            }
        }
        return Object.assign({}, map);
    };

    const hasNumberedMediaEntries = (zip) =>
        Object.keys(zip.files).some((k) => /^\d+$/.test(k) && !zip.files[k].dir);

    const extractMediaMapFromZip = async (zip, maxBytes = MAX_MEDIA_MAP_BYTES, onBytesUsed = null) => {
        const effectiveMaxBytes = Math.min(maxBytes, MAX_MEDIA_MAP_BYTES);
        const hasNumbered = hasNumberedMediaEntries(zip);
        const mediaEntry = zip.file('media');
        if (!mediaEntry) {
            if (hasNumbered) throw new Error(t('apkgDamagedMediaErr'));
            return {};
        }
        const rawBytes = await readZipEntryBounded(mediaEntry, effectiveMaxBytes);
        if (!rawBytes || rawBytes.length === 0) {
            if (hasNumbered) throw new Error(t('apkgDamagedMediaErr'));
            return {};
        }

        const bytes = await maybeDecompressZstd(rawBytes, effectiveMaxBytes);
        onBytesUsed?.(bytes ? bytes.byteLength : 0);
        if (!bytes || bytes.length === 0) {
            if (hasNumbered) throw new Error(t('apkgDamagedMediaErr'));
            return {};
        }

        // Ignore optional UTF-8 BOM (EF BB BF) + leading whitespace
        let startIdx = 0;
        if (bytes.length >= 3 && bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF) {
            startIdx = 3;
        }
        let firstNonWs = startIdx;
        while (
            firstNonWs < bytes.length &&
            (bytes[firstNonWs] === 0x20 || bytes[firstNonWs] === 0x09 || bytes[firstNonWs] === 0x0A || bytes[firstNonWs] === 0x0D)
        ) {
            firstNonWs++;
        }

        let map;
        if (firstNonWs < bytes.length && bytes[firstNonWs] === 0x7B /* '{' */) {
            let parsed;
            try {
                parsed = JSON.parse(utf8Decoder.decode(bytes.subarray(startIdx)));
            } catch {
                throw new Error(t('apkgDamagedMediaErr'));
            }
            if (!isPlainObject(parsed)) {
                throw new Error(t('apkgDamagedMediaErr'));
            }
            map = sanitizePlainObject(parsed);
        } else {
            map = decodeMediaEntriesProtobuf(bytes);
        }
        if (Object.keys(map).length > MAX_MEDIA_ENTRIES) {
            throw new Error(t('apkgTooManyEntriesErr'));
        }

        if (hasNumbered && Object.keys(map).length === 0) {
            throw new Error(t('apkgDamagedMediaErr'));
        }
        return map;
    };

    const decodeNotetypeConfig = (bytes) => {
        const cfg = {
            kind: 0,
            sortf: 0,
            css: DEFAULT_MODEL_CSS,
            hasCss: false,
            latexPre: DEFAULT_LATEX_PRE,
            hasLatexPre: false,
            latexPost: DEFAULT_LATEX_POST,
            hasLatexPost: false,
            latexsvg: false,
            originalStockKind: 0
        };
        for (const f of readProtobufFields(bytes)) {
            if (f.fieldNum === 1 && f.wireType === 0) cfg.kind = Number(f.val);
            else if (f.fieldNum === 2 && f.wireType === 0) cfg.sortf = Number(f.val);
            else if (f.fieldNum === 3 && f.wireType === 2) { cfg.css = utf8Decoder.decode(f.bytes); cfg.hasCss = true; }
            else if (f.fieldNum === 5 && f.wireType === 2) { cfg.latexPre = utf8Decoder.decode(f.bytes); cfg.hasLatexPre = true; }
            else if (f.fieldNum === 6 && f.wireType === 2) { cfg.latexPost = utf8Decoder.decode(f.bytes); cfg.hasLatexPost = true; }
            else if (f.fieldNum === 7 && f.wireType === 0) cfg.latexsvg = f.val !== 0n;
            else if (f.fieldNum === 9 && f.wireType === 0) cfg.originalStockKind = Number(f.val);
        }
        return cfg;
    };

    const decodeFieldConfig = (bytes) => {
        const cfg = {
            sticky: false,
            rtl: false,
            font: 'Arial',
            size: 20,
            description: '',
            plainText: false,
            collapsed: false,
            excludeFromSearch: false,
            id: null,
            tag: null,
            preventDeletion: false
        };
        for (const f of readProtobufFields(bytes)) {
            if (f.fieldNum === 1 && f.wireType === 0) cfg.sticky = f.val !== 0n;
            else if (f.fieldNum === 2 && f.wireType === 0) cfg.rtl = f.val !== 0n;
            else if (f.fieldNum === 3 && f.wireType === 2) cfg.font = utf8Decoder.decode(f.bytes) || 'Arial';
            else if (f.fieldNum === 4 && f.wireType === 0) cfg.size = Number(f.val) || 20;
            else if (f.fieldNum === 5 && f.wireType === 2) cfg.description = utf8Decoder.decode(f.bytes);
            else if (f.fieldNum === 6 && f.wireType === 0) cfg.plainText = f.val !== 0n;
            else if (f.fieldNum === 7 && f.wireType === 0) cfg.collapsed = f.val !== 0n;
            else if (f.fieldNum === 8 && f.wireType === 0) cfg.excludeFromSearch = f.val !== 0n;
            else if (f.fieldNum === 9 && f.wireType === 0) {
                const signedId = BigInt.asIntN(64, f.val);
                if (signedId >= BigInt(Number.MIN_SAFE_INTEGER) && signedId <= BigInt(Number.MAX_SAFE_INTEGER)) {
                    cfg.id = Number(signedId);
                }
            }
            else if (f.fieldNum === 10 && f.wireType === 0) cfg.tag = Number(f.val);
            else if (f.fieldNum === 11 && f.wireType === 0) cfg.preventDeletion = f.val !== 0n;
        }
        return cfg;
    };

    const decodeTemplateConfig = (bytes) => {
        const cfg = {
            qfmt: '',
            afmt: '',
            bqfmt: '',
            bafmt: '',
            did: null,
            bfont: '',
            bsize: 0
        };
        for (const f of readProtobufFields(bytes)) {
            if (f.fieldNum === 1 && f.wireType === 2) cfg.qfmt = utf8Decoder.decode(f.bytes);
            else if (f.fieldNum === 2 && f.wireType === 2) cfg.afmt = utf8Decoder.decode(f.bytes);
            else if (f.fieldNum === 3 && f.wireType === 2) cfg.bqfmt = utf8Decoder.decode(f.bytes);
            else if (f.fieldNum === 4 && f.wireType === 2) cfg.bafmt = utf8Decoder.decode(f.bytes);
            else if (f.fieldNum === 5 && f.wireType === 0) cfg.did = f.val > 0n ? Number(f.val) : null;
            else if (f.fieldNum === 6 && f.wireType === 2) cfg.bfont = utf8Decoder.decode(f.bytes);
            else if (f.fieldNum === 7 && f.wireType === 0) cfg.bsize = Number(f.val) || 0;
        }
        return cfg;
    };

    const hasTable = (db, tableName) => {
        const res = db.exec("SELECT name FROM sqlite_master WHERE type='table' AND name = ?", [tableName]);
        return res.length > 0 && res[0].values.length > 0;
    };

    const pickDbEntryName = (zip) => {
        // PRIORITÉ STRICTE : collection.anki21b (vrai contenu Anki 2.1.50+) AVANT collection.anki2 (base leurre 1 carte !)
        if (zip.file('collection.anki21b')) return 'collection.anki21b';
        if (zip.file('collection.anki21')) return 'collection.anki21';
        if (zip.file('collection.anki2')) return 'collection.anki2';
        return null;
    };

    const assertSafeApkgSchema = (db) => {
        if (!hasTable(db, 'col') || !hasTable(db, 'notes') || !hasTable(db, 'cards')) {
            throw new Error(t('apkgInvalidErr'));
        }
    };

    const openApkgDatabase = async (zip, dbEntryName, SQL, maxBytes = MAX_SINGLE_ENTRY_BYTES) => {
        const entry = zip.file(dbEntryName);
        if (!entry) throw new Error(t('apkgDbNotFoundErr', { name: dbEntryName }));
        const rawBytes = await readZipEntryBounded(entry, maxBytes);
        const dbBytes = await maybeDecompressZstd(rawBytes, maxBytes);
        const db = new SQL.Database(dbBytes);
        try {
            assertSafeApkgSchema(db);
        } catch (err) {
            db.close();
            throw err;
        }
        return { db, bytesUsed: dbBytes.byteLength };
    };

    const extractModelsAsV11 = (db, nowSec) => {
        // Schéma v18 (tables notetypes, fields, templates)
        if (hasTable(db, 'notetypes') && hasTable(db, 'fields') && hasTable(db, 'templates')) {
            const fieldsByNt = new Map();
            const fRes = db.exec('SELECT ntid, ord, name, config FROM fields ORDER BY ntid, ord');
            if (fRes.length > 0) {
                for (const [ntid, ord, name, cfgBytes] of fRes[0].values) {
                    const key = String(ntid);
                    if (!fieldsByNt.has(key)) fieldsByNt.set(key, []);
                    const fc = decodeFieldConfig(cfgBytes instanceof Uint8Array ? cfgBytes : null);
                    fieldsByNt.get(key).push({
                        name: String(name ?? ''),
                        ord: Number(ord) || 0,
                        sticky: fc.sticky,
                        rtl: fc.rtl,
                        font: fc.font,
                        size: fc.size,
                        description: fc.description,
                        plainText: fc.plainText,
                        collapsed: fc.collapsed,
                        excludeFromSearch: fc.excludeFromSearch,
                        ...(fc.id !== null ? { id: fc.id } : {}),
                        ...(fc.tag !== null ? { tag: fc.tag } : {}),
                        ...(fc.preventDeletion ? { preventDeletion: true } : {}),
                        media: []
                    });
                }
            }

            const tmplsByNt = new Map();
            const tRes = db.exec('SELECT ntid, ord, name, config FROM templates ORDER BY ntid, ord');
            if (tRes.length > 0) {
                for (const [ntid, ord, name, cfgBytes] of tRes[0].values) {
                    const key = String(ntid);
                    if (!tmplsByNt.has(key)) tmplsByNt.set(key, []);
                    const tc = decodeTemplateConfig(cfgBytes instanceof Uint8Array ? cfgBytes : null);
                    tmplsByNt.get(key).push({
                        name: String(name ?? ''),
                        ord: Number(ord) || 0,
                        qfmt: tc.qfmt,
                        afmt: tc.afmt,
                        bqfmt: tc.bqfmt,
                        bafmt: tc.bafmt,
                        did: tc.did,
                        bfont: tc.bfont,
                        bsize: tc.bsize
                    });
                }
            }

            const models = Object.create(null);
            const ntRes = db.exec('SELECT id, name, mtime_secs, usn, config FROM notetypes');
            if (ntRes.length > 0) {
                for (const [id, name, mtimeSecs, , cfgBytes] of ntRes[0].values) {
                    const key = String(id);
                    if (DANGEROUS_KEYS.has(key)) continue;
                    const nc = decodeNotetypeConfig(cfgBytes instanceof Uint8Array ? cfgBytes : null);
                    const flds = fieldsByNt.get(key) || [];
                    const tmpls = tmplsByNt.get(key) || [];
                    models[key] = {
                        id: Number(id),
                        name: String(name ?? 'Basique'),
                        type: nc.kind === 1 ? 1 : 0,
                        mod: Number(mtimeSecs) || nowSec,
                        usn: 0,
                        sortf: nc.sortf || 0,
                        did: 1,
                        tmpls,
                        flds,
                        css: nc.css,
                        latexPre: nc.latexPre,
                        latexPost: nc.latexPost,
                        latexsvg: nc.latexsvg,
                        ...(nc.originalStockKind ? { originalStockKind: nc.originalStockKind } : {}),
                        req: tmpls.map((_, idx) => [idx, 'any', [0]]),
                        tags: [],
                        vers: []
                    };
                }
            }
            if (Object.keys(models).length > 0) return models;
        }

        // Schéma v11 classique (JSON dans col.models)
        const colRes = db.exec('SELECT models FROM col LIMIT 1');
        if (colRes.length > 0 && colRes[0].values.length > 0 && colRes[0].values[0][0]) {
            try {
                const parsed = JSON.parse(colRes[0].values[0][0]);
                if (isPlainObject(parsed)) return sanitizePlainObject(parsed);
            } catch {}
        }
        return {};
    };

    const extractDeckNamesById = (db) => {
        const map = new Map();
        if (hasTable(db, 'decks')) {
            const res = db.exec('SELECT id, name FROM decks');
            if (res.length > 0) {
                for (const [id, rawName] of res[0].values) {
                    const displayPath = String(rawName || 'Default').replace(/\x1f/g, '::');
                    map.set(String(id), displayPath);
                }
            }
            if (map.size > 0) return map;
        }

        const colRes = db.exec('SELECT decks FROM col LIMIT 1');
        if (colRes.length > 0 && colRes[0].values.length > 0 && colRes[0].values[0][0]) {
            try {
                const decksObj = JSON.parse(colRes[0].values[0][0]);
                if (isPlainObject(decksObj)) {
                    for (const [did, deckData] of Object.entries(decksObj)) {
                        if (DANGEROUS_KEYS.has(did) || !isPlainObject(deckData)) continue;
                        map.set(String(did), String(deckData.name || 'Default'));
                    }
                }
            } catch {}
        }
        return map;
    };

    const fnv1aHashBytes = (bytes) => {
        let h1 = 0x811c9dc5;
        let h2 = 0x9e3779b9;
        for (let i = 0; i < bytes.length; i++) {
            const b = bytes[i];
            h1 ^= b;
            h1 = Math.imul(h1, 16777619);
            h2 ^= b ^ (i & 0xff);
            h2 = Math.imul(h2, 2246822519);
        }
        return `${bytes.length}:${(h1 >>> 0).toString(16)}:${(h2 >>> 0).toString(16)}`;
    };

    const inspectApkgFile = async (file) => {
        if (file && typeof file.size === 'number' && file.size > MAX_APKG_FILE_BYTES) {
            throw new Error(t('apkgTooLargeErr'));
        }
        await ensureEngine();
        if (typeof window.JSZip !== 'function') {
            throw new Error(t('jszipLibMissingErr'));
        }

        // Conserver le buffer en mémoire évite les erreurs iOS/iPadOS Safari sur iCloud Drive lors de l'export
        const buffer = await file.arrayBuffer();
        const zip = await window.JSZip.loadAsync(buffer);
        if (Object.keys(zip.files).length > MAX_MEDIA_ENTRIES + 50) {
            throw new Error(t('apkgTooManyEntriesErr'));
        }

        const dbEntryName = pickDbEntryName(zip);
        if (!dbEntryName) {
            throw new Error(t('apkgInvalidFileErr', { name: file.name }));
        }

        // Fail closed early if media map is damaged or missing while numbered media files exist
        await extractMediaMapFromZip(zip, MAX_SINGLE_ENTRY_BYTES);

        const SQL = await getSqlJs();
        const { db } = await openApkgDatabase(zip, dbEntryName, SQL);

        try {
            const hasDecksTable = hasTable(db, 'decks');
            const deckNamesById = extractDeckNamesById(db);

            const cardCountByDid = new Map();
            let totalCards = 0;
            const countRes = db.exec('SELECT did, COUNT(*) FROM cards GROUP BY did');
            if (countRes.length > 0) {
                for (const [did, cnt] of countRes[0].values) {
                    const countNum = Number(cnt) || 0;
                    cardCountByDid.set(String(did), countNum);
                    totalCards += countNum;
                }
            }

            const allDecks = [];
            for (const [did, path] of deckNamesById.entries()) {
                allDecks.push({
                    originalDid: String(did),
                    originalPath: path,
                    segments: splitPath(path),
                    cardCount: cardCountByDid.get(String(did)) || 0
                });
            }

            // S'il existe des cartes dont le did n'était pas listé dans decks, les inclure quand même
            for (const [did, cnt] of cardCountByDid.entries()) {
                if (!deckNamesById.has(did) && cnt > 0) {
                    allDecks.push({
                        originalDid: did,
                        originalPath: 'Default',
                        segments: ['Default'],
                        cardCount: cnt
                    });
                }
            }

            let editableDecks = allDecks.filter(d => d.cardCount > 0);
            if (editableDecks.length === 0) {
                const nonDefault = allDecks.filter(d => d.originalDid !== '1');
                editableDecks = nonDefault.length > 0 ? nonDefault : allDecks;
            }
            editableDecks.sort((a, b) => a.originalPath.localeCompare(b.originalPath, 'fr', { numeric: true }));

            const baseOutputName = sanitizeFilename(file.name.replace(/\.apkg$/i, ''));

            return {
                id: `apkg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                filename: file.name,
                outputName: baseOutputName,
                sourceFile: file,
                sourceBuffer: buffer,
                dbEntryName,
                schemaType: hasDecksTable ? 'v18' : 'v11',
                isCompressedDb: dbEntryName === 'collection.anki21b',
                totalCards,
                decks: editableDecks
            };
        } finally {
            db.close();
        }
    };

    const decodeHtmlEntities = (str) =>
        String(str || '')
            .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
                const cp = parseInt(hex, 16);
                return Number.isFinite(cp) && cp >= 0 && cp <= 0x10FFFF ? String.fromCodePoint(cp) : _;
            })
            .replace(/&#(\d+);/g, (_, dec) => {
                const cp = parseInt(dec, 10);
                return Number.isFinite(cp) && cp >= 0 && cp <= 0x10FFFF ? String.fromCodePoint(cp) : _;
            })
            .replace(/&quot;/gi, '"')
            .replace(/&#39;|&apos;/gi, "'")
            .replace(/&lt;/gi, '<')
            .replace(/&gt;/gi, '>')
            .replace(/&amp;/gi, '&');

    const encodeHtmlAttr = (str) =>
        String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');

    const MEDIA_REF_RE = /\b(src\s*=\s*")([^"]*)(")|\b(src\s*=\s*')([^']*)(')|\b(src\s*=\s*)([^\s>"']+)()|(\[sound:)([^\]]+)(\])/gi;

    const replaceAllMediaRefs = (text, mediaRenameMap) => {
        if (!text || mediaRenameMap.size === 0) return text;
        const encodedLookup = new Map();
        for (const [oldName, newName] of mediaRenameMap.entries()) {
            const encUri = encodeURI(oldName);
            if (encUri !== oldName && !mediaRenameMap.has(encUri)) {
                encodedLookup.set(encUri, encodeURI(newName));
            }
            const encComp = encodeURIComponent(oldName);
            if (encComp !== oldName && !mediaRenameMap.has(encComp) && !encodedLookup.has(encComp)) {
                encodedLookup.set(encComp, encodeURIComponent(newName));
            }
        }
        return String(text).replace(MEDIA_REF_RE, (full, p1, v1, s1, p2, v2, s2, p3, v3, s3, p4, v4, s4) => {
            const isDbl = p1 !== undefined;
            const isSgl = p2 !== undefined;
            const isUnq = p3 !== undefined;
            const pre = isDbl ? p1 : (isSgl ? p2 : (isUnq ? p3 : p4));
            const rawVal = isDbl ? v1 : (isSgl ? v2 : (isUnq ? v3 : v4));
            const post = isDbl ? s1 : (isSgl ? s2 : (isUnq ? s3 : s4));

            const decoded = decodeHtmlEntities(rawVal);
            let mapped = mediaRenameMap.get(decoded);
            if (mapped === undefined) {
                mapped = encodedLookup.get(decoded);
            }
            if (mapped === undefined) return full;

            if (isDbl || isSgl) return `${pre}${encodeHtmlAttr(mapped)}${post}`;
            if (isUnq) {
                const attrVal = encodeHtmlAttr(mapped);
                return /\s/.test(mapped) ? `${pre}"${attrVal}"` : `${pre}${attrVal}`;
            }
            return `${pre}${mapped}${post}`;
        });
    };

    const sanitizeImportedMediaFilename = (raw) => {
        if (typeof raw !== 'string') return '';
        let cleaned = raw.replace(/[\x00-\x1F\x7F]/g, '').trim();
        if (!cleaned) return '';
        if (cleaned.includes('/') || cleaned.includes('\\') || cleaned.includes('..')) {
            const parts = cleaned.split(/[\\/]+/).filter((p) => p && p !== '.' && p !== '..');
            cleaned = parts.length > 0 ? parts[parts.length - 1] : '';
        }
        cleaned = cleaned.replace(/^[a-zA-Z]:/, '').replace(/["'<>:|?*]/g, '_').trim();
        if (!cleaned || cleaned === '.' || cleaned === '..') return '';
        return cleaned;
    };

    const getSourceArrayBuffer = async (fileItem) => {
        if (fileItem.sourceBuffer && fileItem.sourceBuffer.byteLength > 0) {
            return fileItem.sourceBuffer;
        }
        const buf = await fileItem.sourceFile.arrayBuffer();
        fileItem.sourceBuffer = buf;
        return buf;
    };

    /**
     * Construit un fichier .apkg universel, 100 % propre (schéma v11 standard : collection.anki2 + media JSON)
     * à partir d'UN ou PLUSIEURS fichiers sources (v11 collection.anki2 / collection.anki21 OU v18 collection.anki21b Zstd).
     *
     * Avantages clés :
     * - Supprime définitivement collection.anki21b et meta qui empêchaient Anki de voir les nouveaux chemins.
     * - Évite le crash SQLite "no such collation sequence: unicase" dans sql.js sur les tables v18.
     * - Décompresse automatiquement les médias Zstd et décode le fichier media Protobuf.
     * - Ne recrée jamais les anciens dossiers parents vides après renommage.
     * - Compatible Anki Desktop (Mac/Win/Linux), AnkiMobile (iPad/iPhone) et AnkiDroid, même hors-ligne.
     */
    const buildCleanV11ApkgBlob = async (fileItems) => {
        if (!fileItems || fileItems.length === 0) {
            throw new Error(t('apkgNoFilesToExportErr'));
        }

        await ensureEngine();
        const SQL = await getSqlJs();
        const outDb = new SQL.Database();
        const outZip = new window.JSZip();
        const nowMs = Date.now();
        const nowSec = Math.floor(nowMs / 1000);
        const isSingleFile = fileItems.length === 1;

        let outSqliteBinary;
        let outCrt = nowSec;
        const mergedMediaMap = {};

        try {
            outDb.run(`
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

            const mergedDecks = {
                '1': {
                    id: 1, name: 'Default', mod: nowSec, usn: 0,
                    lrnToday: [0, 0], revToday: [0, 0], newToday: [0, 0], timeToday: [0, 0],
                    collapsed: false, browserCollapsed: false, desc: '', dyn: 0, conf: 1,
                    extendNew: 0, extendRev: 0
                }
            };
            const mergedDeckPathToId = new Map([['Default', 1]]);

            const ensureDeckId = (pathStr, preferredLeafDid = null) => {
                const parts = splitPath(pathStr);
                let lastDid = 1;
                for (let i = 1; i <= parts.length; i++) {
                    const prefix = parts.slice(0, i).join('::');
                    if (prefix === 'Default') {
                        lastDid = 1;
                        continue;
                    }
                    if (!mergedDeckPathToId.has(prefix)) {
                        const isLeaf = i === parts.length;
                        let did = null;
                        if (
                            isLeaf &&
                            preferredLeafDid &&
                            preferredLeafDid !== 1 &&
                            !Number.isNaN(preferredLeafDid) &&
                            !mergedDecks[String(preferredLeafDid)]
                        ) {
                            did = preferredLeafDid;
                        } else {
                            did = deterministicDeckId(prefix);
                            while (mergedDecks[String(did)] || did === 1) did++;
                        }
                        mergedDeckPathToId.set(prefix, did);
                        mergedDecks[String(did)] = {
                            id: did, name: prefix, mod: nowSec, usn: 0,
                            lrnToday: [0, 0], revToday: [0, 0], newToday: [0, 0], timeToday: [0, 0],
                            collapsed: false, browserCollapsed: false, desc: '', dyn: 0, conf: 1,
                            extendNew: 0, extendRev: 0
                        };
                    }
                    lastDid = mergedDeckPathToId.get(prefix);
                }
                return lastDid;
            };

            const mergedModels = {};
            const modelSigToId = new Map();
            let mergedDconf = {
                '1': {
                    id: 1, name: 'Default', mod: 0, usn: 0, maxTaken: 60, autoplay: true, timer: 0,
                    replayq: true,
                    new: { bury: false, delays: [1, 10], initialFactor: 2500, ints: [1, 4, 0], order: 1, perDay: 20 },
                    rev: { bury: false, ease4: 1.3, ivlFct: 1, maxIvl: 36500, perDay: 200, hardFactor: 1.2 },
                    lapse: { delays: [10], leechAction: 1, leechFails: 8, minInt: 1, mult: 0 }
                }
            };

            const usedMediaHashesByName = new Map();
            let mergedMediaIdx = 0;
            let nextIdCursor = nowMs + 5000;
            const usedNoteIds = new Set();
            const usedCardIds = new Set();
            const usedRevlogIds = new Set();
            const leafDids = new Set();

            const allocUniqueId = (preferredId, usedSet) => {
                const num = Number(preferredId);
                if (Number.isSafeInteger(num) && num > 0 && !usedSet.has(num)) {
                    usedSet.add(num);
                    return num;
                }
                while (usedSet.has(nextIdCursor)) nextIdCursor++;
                const chosen = nextIdCursor++;
                usedSet.add(chosen);
                return chosen;
            };

            const insertNote = outDb.prepare('INSERT INTO notes VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
            const insertCard = outDb.prepare('INSERT INTO cards VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
            const insertRevlog = outDb.prepare('INSERT INTO revlog VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');

            let totalDecompressedBytes = 0;

            try {
                for (let fIdx = 0; fIdx < fileItems.length; fIdx++) {
                    const fileItem = fileItems[fIdx];
                    const freshBuf = await getSourceArrayBuffer(fileItem);
                    const srcZip = await window.JSZip.loadAsync(freshBuf);
                    const remainingBudgetForDb = Math.min(MAX_SINGLE_ENTRY_BYTES, MAX_DECOMPRESSED_TOTAL_BYTES - totalDecompressedBytes);
                    const { db: srcDb, bytesUsed: dbBytesUsed } = await openApkgDatabase(srcZip, fileItem.dbEntryName, SQL, remainingBudgetForDb);
                    totalDecompressedBytes += dbBytesUsed;
                    if (totalDecompressedBytes > MAX_DECOMPRESSED_TOTAL_BYTES) {
                        srcDb.close();
                        throw new Error(t('apkgTooLargeErr'));
                    }

                    try {
                        // 1. Lire crt (date de création collection) et dconf (si v11)
                        let srcCrt = nowSec;
                        try {
                            const colMeta = srcDb.exec('SELECT crt, dconf FROM col LIMIT 1');
                            if (colMeta.length > 0 && colMeta[0].values.length > 0) {
                                const parsedCrt = Number(colMeta[0].values[0][0]);
                                if (parsedCrt > 0) srcCrt = parsedCrt;
                                if (fIdx === 0) {
                                    outCrt = srcCrt;
                                    const rawDconf = colMeta[0].values[0][1];
                                    if (rawDconf && typeof rawDconf === 'string' && rawDconf.trim().startsWith('{')) {
                                        const parsedDconf = JSON.parse(rawDconf);
                                        if (isPlainObject(parsedDconf)) {
                                            const safeDconf = sanitizePlainObject(parsedDconf);
                                            if (Object.keys(safeDconf).length > 0) {
                                                mergedDconf = safeDconf;
                                            }
                                        }
                                    }
                                }
                            }
                        } catch {}

                        const dueDayOffset = isSingleFile ? 0 : Math.round((srcCrt - outCrt) / 86400);

                        // 2. Extraire et décompresser les médias (JSON v2 OU Protobuf+Zstd v3)
                        const mediaRenameMap = new Map();
                        const remainingForMap = Math.min(MAX_SINGLE_ENTRY_BYTES, MAX_DECOMPRESSED_TOTAL_BYTES - totalDecompressedBytes);
                        const srcMediaMap = await extractMediaMapFromZip(srcZip, remainingForMap, (used) => {
                            totalDecompressedBytes += used;
                        });
                        if (totalDecompressedBytes > MAX_DECOMPRESSED_TOTAL_BYTES) {
                            throw new Error(t('apkgTooLargeErr'));
                        }
                        const mediaEntries = Object.entries(srcMediaMap);
                        if (mediaEntries.length > MAX_MEDIA_ENTRIES) {
                            throw new Error(t('apkgTooManyEntriesErr'));
                        }
                        for (const [zipKey, origFilename] of mediaEntries) {
                            const fileInZip = srcZip.file(zipKey);
                            if (!fileInZip || typeof origFilename !== 'string' || !origFilename) continue;
                            const sanitizedOrig = sanitizeImportedMediaFilename(origFilename);
                            if (!sanitizedOrig) continue;
                            const remainingBudget = Math.min(MAX_SINGLE_ENTRY_BYTES, MAX_DECOMPRESSED_TOTAL_BYTES - totalDecompressedBytes);
                            const rawData = await readZipEntryBounded(fileInZip, remainingBudget);
                            const data = await maybeDecompressZstd(rawData, remainingBudget);
                            totalDecompressedBytes += data.byteLength;
                            if (totalDecompressedBytes > MAX_DECOMPRESSED_TOTAL_BYTES) {
                                throw new Error(t('apkgTooLargeErr'));
                            }
                            const hashSig = fnv1aHashBytes(data);

                            let finalFilename = sanitizedOrig;
                            if (finalFilename !== origFilename) {
                                mediaRenameMap.set(origFilename, finalFilename);
                            }
                            if (usedMediaHashesByName.has(finalFilename)) {
                                if (usedMediaHashesByName.get(finalFilename) === hashSig) {
                                    // Média strictement identique déjà inclus : on réutilise sans doublon ni renommage
                                    continue;
                                }
                                let attempt = 1;
                                let candidate = `m${fIdx + 1}_${finalFilename}`;
                                while (usedMediaHashesByName.has(candidate)) {
                                    attempt++;
                                    candidate = `m${fIdx + 1}_${attempt}_${finalFilename}`;
                                }
                                mediaRenameMap.set(origFilename, candidate);
                                finalFilename = candidate;
                            }

                            usedMediaHashesByName.set(finalFilename, hashSig);
                            const outKey = String(mergedMediaIdx++);
                            mergedMediaMap[outKey] = finalFilename;
                            outZip.file(outKey, data, { compression: 'STORE' });
                        }

                        // 3. Construire le mapping des paquets modifiés (sans recréer les anciens dossiers parents vides)
                        const srcDeckNamesById = extractDeckNamesById(srcDb);
                        const didMap = new Map();
                        fileItem.decks.forEach((deck) => {
                            const targetPath = joinSegments(deck.segments);
                            const keepOrigId = isSingleFile && targetPath === deck.originalPath && deck.originalDid !== '1';
                            const mergedDid = ensureDeckId(targetPath, keepOrigId ? Number(deck.originalDid) : null);
                            didMap.set(String(deck.originalDid), mergedDid);
                            leafDids.add(mergedDid);
                        });

                        const resolveDeckId = (origDid) => {
                            const key = String(origDid);
                            if (didMap.has(key)) return didMap.get(key);
                            const fallbackName = srcDeckNamesById.get(key) || 'Default';
                            const resolved = ensureDeckId(fallbackName);
                            didMap.set(key, resolved);
                            return resolved;
                        };

                        // 4. Extraire & normaliser les types de notes (v11 JSON ou v18 Protobuf)
                        const srcModels = extractModelsAsV11(srcDb, nowSec);
                        const midMap = new Map();
                        const firstLeafDid = Array.from(leafDids)[0] || 1;

                        for (const [origMidStr, modelObj] of Object.entries(srcModels)) {
                            if (DANGEROUS_KEYS.has(origMidStr) || !isPlainObject(modelObj)) continue;
                            const fldsSig = (modelObj.flds || []).map(f => f.name).join('|');
                            const tmplsSig = (modelObj.tmpls || []).map(t => `${t.name}:${t.qfmt}:${t.afmt}`).join('|');
                            const sig = `${modelObj.name || ''}::${modelObj.type || 0}::${fldsSig}::${tmplsSig}::${modelObj.css || ''}`;

                            if (!isSingleFile && modelSigToId.has(sig)) {
                                midMap.set(origMidStr, modelSigToId.get(sig));
                            } else {
                                let chosenMid = Number(modelObj.id || origMidStr);
                                if (!chosenMid || Number.isNaN(chosenMid) || mergedModels[String(chosenMid)]) {
                                    chosenMid = nextIdCursor++;
                                    while (mergedModels[String(chosenMid)]) chosenMid++;
                                }
                                const cloned = JSON.parse(JSON.stringify(modelObj));
                                cloned.id = chosenMid;
                                const origModelMod = Number(modelObj.mod);
                                cloned.mod = Number.isFinite(origModelMod) && origModelMod > 0 ? Math.trunc(origModelMod) : nowSec;
                                cloned.did = firstLeafDid;
                                // Remapper un éventuel Deck Override (tmpl.did) vers le nouveau chemin
                                if (Array.isArray(cloned.tmpls)) {
                                    cloned.tmpls.forEach((t) => {
                                        if (t && t.did != null && Number(t.did) > 0) {
                                            const mapped = didMap.get(String(t.did));
                                            t.did = mapped || null;
                                        }
                                    });
                                }
                                mergedModels[String(chosenMid)] = cloned;
                                modelSigToId.set(sig, chosenMid);
                                midMap.set(origMidStr, chosenMid);
                            }
                        }

                        // 5. Copier les notes
                        const nidMap = new Map();
                        const notesRes = srcDb.exec('SELECT id, guid, mid, mod, usn, tags, flds, sfld, csum, flags, data FROM notes');
                        if (notesRes.length > 0) {
                            for (const row of notesRes[0].values) {
                                const oldNid = String(row[0]);
                                const newNid = allocUniqueId(row[0], usedNoteIds);
                                nidMap.set(oldNid, newNid);
                                const newMid = midMap.get(String(row[2])) || Number(row[2]);
                                const flds = replaceAllMediaRefs(String(row[6] ?? ''), mediaRenameMap);
                                const sfld = mediaRenameMap.size > 0 && typeof row[7] === 'string'
                                    ? replaceAllMediaRefs(row[7], mediaRenameMap)
                                    : (row[7] ?? '');
                                const origNoteMod = Number(row[3]);
                                const noteMod = Number.isFinite(origNoteMod) && origNoteMod > 0 ? Math.trunc(origNoteMod) : nowSec;
                                insertNote.run([
                                    newNid, row[1], newMid, noteMod, -1,
                                    row[5] ?? '', flds, sfld, row[8] ?? 0, row[9] ?? 0, row[10] ?? ''
                                ]);
                            }
                        }

                        // 6. Copier les cartes vers leurs nouveaux chemins
                        const cidMap = new Map();
                        const cardsRes = srcDb.exec('SELECT id, nid, did, ord, mod, usn, type, queue, due, ivl, factor, reps, lapses, left, odue, odid, flags, data FROM cards');
                        if (cardsRes.length > 0) {
                            for (const row of cardsRes[0].values) {
                                const newNid = nidMap.get(String(row[1]));
                                if (!newNid) continue;
                                const newCid = allocUniqueId(row[0], usedCardIds);
                                cidMap.set(String(row[0]), newCid);

                                const newDid = resolveDeckId(row[2]);
                                const oldOdue = Number(row[14]) || 0;
                                const oldOdid = Number(row[15]) || 0;

                                const cardType = Number(row[6]) || 0;
                                const cardQueue = Number(row[7]) || 0;
                                // Output decks are always normal (dyn: 0), so clear filtered-deck odid/odue invariants
                                let due = oldOdid > 0 && oldOdue > 0 ? oldOdue : (Number(row[8]) || 0);
                                const newOdue = 0;
                                const newOdid = 0;
                                if (dueDayOffset !== 0 && cardType === 2 && due > 0 && due < 1000000 && (cardQueue === 2 || cardQueue < 0)) {
                                    due = Math.max(0, due + dueDayOffset);
                                }

                                insertCard.run([
                                    newCid, newNid, newDid, row[3] ?? 0, nowSec, -1,
                                    cardType, cardQueue, due, row[9] ?? 0, row[10] ?? 0, row[11] ?? 0,
                                    row[12] ?? 0, row[13] ?? 0, newOdue, newOdid, row[16] ?? 0, row[17] ?? ''
                                ]);
                            }
                        }

                        // 7. Préserver l'historique de révision (revlog) s'il est présent
                        if (hasTable(srcDb, 'revlog')) {
                            try {
                                const revRes = srcDb.exec('SELECT id, cid, usn, ease, ivl, lastIvl, factor, time, type FROM revlog');
                                if (revRes.length > 0) {
                                    for (const row of revRes[0].values) {
                                        const newCid = cidMap.get(String(row[1]));
                                        if (!newCid) continue;
                                        const newRevId = allocUniqueId(row[0], usedRevlogIds);
                                        insertRevlog.run([
                                            newRevId, newCid, -1, row[3], row[4], row[5], row[6], row[7], row[8]
                                        ]);
                                    }
                                }
                            } catch {}
                        }
                    } finally {
                        srcDb.close();
                    }
                }
            } finally {
                insertNote.free();
                insertCard.free();
                insertRevlog.free();
            }

            const activeDeckIds = Array.from(leafDids);
            const primaryDid = activeDeckIds[0] || 1;
            const firstModelId = Object.keys(mergedModels)[0] || '1';

            const confObj = {
                activeDecks: activeDeckIds.length > 0 ? activeDeckIds : [1],
                curDeck: primaryDid,
                newSpread: 0,
                collapseTime: 1200,
                timeLim: 0,
                estTimes: true,
                dueCounts: true,
                curModel: String(firstModelId),
                nextPos: 1,
                sortType: 'noteFld',
                sortBackwards: false,
                addToCur: true
            };

            const insertCol = outDb.prepare('INSERT INTO col VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
            try {
                insertCol.run([
                    1, outCrt, nowMs, nowMs, 11, 0, 0, 0,
                    JSON.stringify(confObj),
                    JSON.stringify(mergedModels),
                    JSON.stringify(mergedDecks),
                    JSON.stringify(mergedDconf),
                    '{}'
                ]);
            } finally {
                insertCol.free();
            }

            outSqliteBinary = outDb.export();
        } finally {
            outDb.close();
        }

        outZip.file('collection.anki2', outSqliteBinary, { compression: 'DEFLATE' });
        outZip.file('media', JSON.stringify(mergedMediaMap), { compression: 'DEFLATE' });

        return outZip.generateAsync({
            type: 'blob',
            mimeType: 'application/octet-stream'
        });
    };

    const rebuildApkgBlob = async (fileItem) => buildCleanV11ApkgBlob([fileItem]);

    const mergeLoadedFilesIntoSuperApkg = async () => {
        if (loadedFiles.length < 2) return null;
        return buildCleanV11ApkgBlob(loadedFiles);
    };

    const triggerDownload = (blob, filename) => {
        if (AnkiApp.exporter?.triggerBlobDownload) {
            AnkiApp.exporter.triggerBlobDownload(blob, filename);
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

    const togglePathsFavAdd = (show) => {
        const row = document.getElementById('apkg-paths-fav-add-row');
        const input = document.getElementById('apkg-paths-fav-add-input');
        if (!row) return;
        const willShow = typeof show === 'boolean' ? show : row.classList.contains('hidden');
        row.classList.toggle('hidden', !willShow);
        row.classList.toggle('flex', willShow);
        if (willShow && input) {
            input.value = '';
            requestAnimationFrame(() => input.focus());
        }
    };

    const confirmPathsFavAdd = () => {
        const input = document.getElementById('apkg-paths-fav-add-input');
        const clean = AnkiApp.favorites?.normalize(input?.value || '');
        if (!clean) return showModalFeedback(t('pathsFavEmptyErr'), true);
        AnkiApp.favorites.add(clean);
        togglePathsFavAdd(false);
        showModalFeedback(t('pathsFavAddedMsg', { path: clean }));
    };

    const renderBatchFavorites = () => {
        const container = document.getElementById('apkg-paths-favorites');
        if (!container || !AnkiApp.favorites) return;
        const favs = AnkiApp.favorites.getAll();
        container.innerHTML = '';

        favs.forEach((favPath) => {
            const shortLabel = favPath.split('::').pop();
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'prefix-btn text-[10px] px-2 py-0.5 inline-flex items-center gap-1';
            btn.title = t('applyFavTitle', { path: favPath });
            btn.innerHTML = `${AnkiApp.icons.starOutline}<span>${utils.escapeHtml(shortLabel)}</span>`;
            btn.addEventListener('click', () => applyBatchFavoriteBase(favPath));
            container.appendChild(btn);
        });

        const addBtn = document.createElement('button');
        addBtn.type = 'button';
        addBtn.className = 'prefix-btn text-[10px] px-1.5 py-0.5';
        addBtn.title = t('pathsAddFavTitle');
        addBtn.textContent = t('pathsAddFavBtn');
        addBtn.addEventListener('click', () => togglePathsFavAdd());
        container.appendChild(addBtn);
    };

    const applyTargetPathToAllDecks = (targetPath, keepLeaf) => {
        const baseParts = splitPath(targetPath);
        let count = 0;

        loadedFiles.forEach((fileItem) => {
            fileItem.decks.forEach((deck) => {
                const currentParts = splitPath(joinSegments(deck.segments));
                const leaf = currentParts[currentParts.length - 1];
                if (keepLeaf && leaf && leaf !== 'Default' && leaf !== baseParts[baseParts.length - 1]) {
                    deck.segments = [...baseParts, leaf];
                } else {
                    deck.segments = [...baseParts];
                }
                count++;
            });
        });

        renderFileList();
        return { count, normalizedPath: baseParts.join('::') };
    };

    const applyBatchFavoriteBase = (favPath) => {
        if (loadedFiles.length === 0) return;
        const keepLeaf = document.getElementById('apkg-batch-keep-leaf')?.checked ?? true;
        const { count, normalizedPath } = applyTargetPathToAllDecks(favPath, keepLeaf);
        showModalFeedback(
            keepLeaf
                ? t('pathsBaseAppliedKeep', { path: normalizedPath, count, s: plural(count) })
                : t('pathsBaseAppliedAll', { path: normalizedPath, count, s: plural(count) })
        );
    };

    let activeBatchTab = 'fav';

    const setBatchTab = (tab) => {
        activeBatchTab = ['fav', 'replace', 'prefix'].includes(tab) ? tab : 'fav';
        const tabs = [
            { id: 'fav', btn: 'btn-apkg-tab-fav', panel: 'apkg-batch-panel-fav' },
            { id: 'replace', btn: 'btn-apkg-tab-replace', panel: 'apkg-batch-panel-replace' },
            { id: 'prefix', btn: 'btn-apkg-tab-prefix', panel: 'apkg-batch-panel-prefix' }
        ];
        tabs.forEach((entry) => {
            const isActive = entry.id === activeBatchTab;
            const btn = document.getElementById(entry.btn);
            const panel = document.getElementById(entry.panel);
            if (btn) {
                btn.classList.toggle('active', isActive);
                btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
                btn.setAttribute('tabindex', isActive ? '0' : '-1');
            }
            if (panel) {
                panel.classList.toggle('hidden', !isActive);
                panel.classList.toggle('flex', isActive);
            }
        });
        updateReplaceKeepLeafState();
    };

    const updateReplaceKeepLeafState = () => {
        const findVal = (document.getElementById('apkg-batch-find')?.value || '').trim();
        const row = document.getElementById('apkg-batch-keep-leaf-row');
        const checkbox = document.getElementById('apkg-batch-keep-leaf');
        const show = activeBatchTab === 'fav' || activeBatchTab === 'replace';
        const disableForFind = activeBatchTab === 'replace' && findVal.length > 0;
        if (row) {
            row.classList.toggle('hidden', !show);
            row.classList.toggle('flex', show);
            row.classList.toggle('opacity-50', disableForFind);
            row.classList.toggle('pointer-events-none', disableForFind);
        }
        if (checkbox) {
            checkbox.disabled = disableForFind;
        }
        const detectedWrap = document.getElementById('apkg-batch-detected-bases');
        if (detectedWrap) {
            detectedWrap.querySelectorAll('button[data-base-path]').forEach((btn) => {
                btn.classList.toggle('active', btn.dataset.basePath === findVal);
            });
        }
    };

    const renderBatchFindSuggestions = () => {
        const datalist = document.getElementById('apkg-batch-find-suggestions');
        const detectedWrap = document.getElementById('apkg-batch-detected-bases');
        const baseCandidates = new Set();
        const allPrefixes = new Set();

        loadedFiles.forEach((fileItem) => {
            fileItem.decks.forEach((deck) => {
                const parts = splitPath(joinSegments(deck.segments));
                if (parts.length > 1) {
                    baseCandidates.add(parts.slice(0, -1).join('::'));
                } else if (parts[0] && parts[0] !== 'Default') {
                    baseCandidates.add(parts[0]);
                }
                for (let i = 1; i <= parts.length; i++) {
                    const prefix = parts.slice(0, i).join('::');
                    if (prefix !== 'Default') allPrefixes.add(prefix);
                }
            });
        });

        if (datalist) {
            datalist.innerHTML = '';
            allPrefixes.forEach((prefix) => {
                const opt = document.createElement('option');
                opt.value = prefix;
                datalist.appendChild(opt);
            });
        }

        if (detectedWrap) {
            detectedWrap.innerHTML = '';
            const bases = Array.from(baseCandidates).slice(0, 6);
            if (bases.length === 0) {
                detectedWrap.classList.add('hidden');
                detectedWrap.classList.remove('flex');
            } else {
                detectedWrap.classList.remove('hidden');
                detectedWrap.classList.add('flex');
                const label = document.createElement('span');
                label.className = 'text-[10px] text-gray-500 shrink-0';
                label.textContent = t('pathsTargetLabel');
                detectedWrap.appendChild(label);

                bases.forEach((basePath) => {
                    const btn = document.createElement('button');
                    btn.type = 'button';
                    btn.dataset.basePath = basePath;
                    btn.className = 'toggle-btn text-[10px] px-1.5 py-0.5 truncate max-w-[165px]';
                    btn.title = t('pathsTargetTitle', { path: basePath });
                    btn.textContent = basePath;
                    btn.addEventListener('click', () => {
                        const findInput = document.getElementById('apkg-batch-find');
                        if (!findInput) return;
                        findInput.value = findInput.value.trim() === basePath ? '' : basePath;
                        updateReplaceKeepLeafState();
                        document.getElementById('apkg-batch-replace')?.focus();
                    });
                    detectedWrap.appendChild(btn);
                });
            }
        }

        updateReplaceKeepLeafState();
    };

    const renderDeckSegmentBuilder = (containerEl, fileItem, deck, previewEl, badgeEl, focusIndex = null) => {
        containerEl.innerHTML = '';

        const refreshVisualState = () => {
            const currentPath = joinSegments(deck.segments);
            const modified = isDeckModified(deck);
            previewEl.textContent = currentPath;
            badgeEl.classList.toggle('hidden', !modified);
            const diffLine = previewEl.parentElement;
            if (diffLine?.classList?.contains('apkg-deck-diff-line')) {
                diffLine.classList.toggle('hidden', !modified);
            }
            updateSummaryAndButtons();
        };

        deck.segments.forEach((seg, idx) => {
            if (idx > 0) {
                const sep = document.createElement('span');
                sep.className = 'text-[11px] font-mono font-bold text-theme-accent select-none';
                sep.textContent = '::';
                containerEl.appendChild(sep);
            }

            const pill = document.createElement('div');
            pill.className = 'flex items-center bg-theme-bg border border-theme-border rounded px-1.5 py-0.5 gap-1 focus-within:border-theme-accent';

            const input = document.createElement('input');
            input.type = 'text';
            input.value = seg;
            input.placeholder = idx === 0 ? t('folderPlaceholder') : t('subfolderNumPlaceholder', { num: idx });
            input.className = 'inline-clean-input bg-transparent text-xs text-theme-text focus:outline-none min-w-[60px] max-w-[155px]';
            input.style.width = `${Math.max(64, (seg.length + 2) * 7.5)}px`;

            const syncSegmentValue = (val) => {
                if (val.includes('::')) {
                    const splitParts = val.split('::');
                    deck.segments.splice(idx, 1, ...splitParts);
                    renderDeckSegmentBuilder(containerEl, fileItem, deck, previewEl, badgeEl, idx + splitParts.length - 1);
                    return;
                }
                deck.segments[idx] = val;
                input.style.width = `${Math.max(64, (val.length + 2) * 7.5)}px`;
                refreshVisualState();
            };

            input.addEventListener('input', (e) => syncSegmentValue(e.target.value));
            input.addEventListener('change', (e) => {
                if (deck.segments[idx] !== e.target.value) syncSegmentValue(e.target.value);
            });

            input.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    e.stopPropagation();
                    deck.segments.splice(idx + 1, 0, '');
                    renderDeckSegmentBuilder(containerEl, fileItem, deck, previewEl, badgeEl, idx + 1);
                } else if (e.key === 'Backspace' && input.value === '' && deck.segments.length > 1) {
                    e.preventDefault();
                    deck.segments.splice(idx, 1);
                    renderDeckSegmentBuilder(containerEl, fileItem, deck, previewEl, badgeEl, Math.max(0, idx - 1));
                }
            });

            pill.appendChild(input);

            if (deck.segments.length > 1) {
                const delBtn = document.createElement('button');
                delBtn.type = 'button';
                delBtn.className = 'text-gray-500 hover:text-red-400 text-xs leading-none px-0.5';
                delBtn.title = t('deleteLevelTitle');
                delBtn.textContent = '×';
                delBtn.addEventListener('click', () => {
                    deck.segments.splice(idx, 1);
                    renderDeckSegmentBuilder(containerEl, fileItem, deck, previewEl, badgeEl);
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
        addBtn.className = 'prefix-btn text-[10px] px-1.5 py-0.5 font-semibold';
        addBtn.textContent = t('addLevelBtn');
        addBtn.addEventListener('click', () => {
            deck.segments.push('');
            renderDeckSegmentBuilder(containerEl, fileItem, deck, previewEl, badgeEl, deck.segments.length - 1);
        });
        containerEl.appendChild(addBtn);

        refreshVisualState();
    };

    const updateSummaryAndButtons = () => {
        const summaryEl = document.getElementById('apkg-paths-summary');
        const statusBadge = document.getElementById('apkg-paths-status-badge');
        const batchBar = document.getElementById('apkg-paths-batch-bar');
        const btnDownloadAll = document.getElementById('btn-apkg-paths-download-all');
        const btnMerge = document.getElementById('btn-apkg-paths-merge');
        const btnClearAll = document.getElementById('btn-apkg-paths-clear');

        const totalFiles = loadedFiles.length;
        const totalDecks = loadedFiles.reduce((acc, f) => acc + f.decks.length, 0);
        const totalCards = loadedFiles.reduce((acc, f) => acc + f.totalCards, 0);
        const modifiedCount = loadedFiles.filter(isFileModified).length;

        if (summaryEl) {
            summaryEl.textContent = t('pathsSubtitleEmpty');
        }
        if (statusBadge) {
            if (totalFiles === 0) {
                statusBadge.classList.add('hidden');
                statusBadge.textContent = '';
            } else {
                const modPart = modifiedCount > 0 ? t('pathsModifiedPart', { count: modifiedCount, s: plural(modifiedCount) }) : '';
                statusBadge.textContent = t('pathsSummaryLoaded', {
                    files: totalFiles,
                    fs: plural(totalFiles),
                    decks: totalDecks,
                    ds: plural(totalDecks),
                    cards: totalCards,
                    cs: plural(totalCards),
                    mod: modPart
                });
                statusBadge.classList.remove('hidden');
            }
        }

        if (batchBar) {
            batchBar.classList.toggle('hidden', totalFiles === 0);
            batchBar.classList.toggle('flex', totalFiles > 0);
        }

        const workspace = document.getElementById('apkg-paths-workspace');
        if (workspace) {
            workspace.classList.toggle('hidden', totalFiles === 0);
            workspace.classList.toggle('grid', totalFiles > 0);
        }

        const webpLauncher = document.getElementById('apkg-paths-webp-launcher');
        if (webpLauncher) {
            webpLauncher.classList.toggle('hidden', totalFiles > 0);
        }

        const dropzone = document.getElementById('apkg-paths-dropzone');
        if (dropzone) {
            dropzone.classList.toggle('is-compact', totalFiles > 0);
            dropzone.classList.toggle('py-2', totalFiles > 0);
            dropzone.classList.toggle('py-8', totalFiles === 0);
            const titleSpan = dropzone.querySelector('[data-i18n="pathsImportTitle"], [data-i18n="pathsImportMoreBtn"]');
            if (titleSpan) titleSpan.textContent = totalFiles > 0 ? t('pathsImportMoreBtn') : t('pathsImportTitle');
            const subSpan = document.getElementById('apkg-paths-drop-status');
            if (subSpan) subSpan.classList.toggle('hidden', totalFiles > 0);
        }

        if (btnMerge) {
            btnMerge.classList.toggle('hidden', totalFiles < 2);
            btnMerge.disabled = totalFiles < 2;
            btnMerge.textContent = t('pathsMergeCountBtn', { count: totalDecks });
        }

        if (btnDownloadAll) {
            btnDownloadAll.disabled = totalFiles === 0;
            btnDownloadAll.textContent = totalFiles > 1
                ? t('pathsDownloadSepZipBtn')
                : t('pathsDownloadModifiedBtn');
            btnDownloadAll.classList.toggle('bg-theme-accent', totalFiles <= 1);
            btnDownloadAll.classList.toggle('text-black', totalFiles <= 1);
            btnDownloadAll.classList.toggle('anki-btn-secondary', totalFiles > 1);
            btnDownloadAll.classList.remove('prefix-btn');
        }

        if (btnClearAll) {
            btnClearAll.classList.toggle('hidden', totalFiles === 0);
        }
    };

    const renderFileList = () => {
        const listEl = document.getElementById('apkg-paths-list');
        if (!listEl) return;

        renderBatchFavorites();
        renderBatchFindSuggestions();
        listEl.innerHTML = '';

        if (loadedFiles.length === 0) {
            listEl.innerHTML =
                `<div class="text-xs text-gray-500 text-center py-6">${utils.escapeHtml(t('pathsNoFileLoaded'))}</div>`;
            updateSummaryAndButtons();
            return;
        }

        loadedFiles.forEach((fileItem) => {
            const card = document.createElement('div');
            card.className = 'apkg-file-row py-3 first:pt-1 flex flex-col gap-2 border-b border-theme-border/60 last:border-b-0';

            const header = document.createElement('div');
            header.className = 'flex flex-wrap items-center justify-between gap-2';

            const infoCol = document.createElement('div');
            infoCol.className = 'min-w-0 flex-1 flex flex-col gap-0.5';

            const nameRow = document.createElement('div');
            nameRow.className = 'flex items-center gap-1 min-w-0';
            nameRow.innerHTML = `<span class="text-theme-accent shrink-0" aria-hidden="true">${AnkiApp.icons.deck}</span>`;

            const nameInput = document.createElement('input');
            nameInput.type = 'text';
            nameInput.value = fileItem.outputName;
            nameInput.title = t('pathsOutputNameTitle');
            nameInput.className = 'inline-clean-input bg-transparent text-xs font-bold text-theme-text focus:outline-none min-w-[80px] flex-1 truncate';
            nameInput.addEventListener('input', (e) => {
                fileItem.outputName = e.target.value;
            });

            const extSpan = document.createElement('span');
            extSpan.className = 'text-[11px] font-mono text-gray-500 shrink-0';
            extSpan.textContent = '.apkg';

            nameRow.appendChild(nameInput);
            nameRow.appendChild(extSpan);

            if (fileItem.decks.length > 1) {
                const superBadge = document.createElement('span');
                superBadge.className = 'text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-theme-accent/20 text-theme-accent border border-theme-accent shrink-0 ml-1';
                superBadge.textContent = 'Super .apkg';
                nameRow.appendChild(superBadge);
            }

            const metaLine = document.createElement('div');
            metaLine.className = 'text-[10px] text-gray-400';
            const formatTag = fileItem.isCompressedDb ? t('pathsRecentFormatTag') : '';
            metaLine.textContent = `${fileItem.totalCards} ${i18n?.isEnglish?.() ? 'card' : 'carte'}${plural(fileItem.totalCards)} · ${fileItem.decks.length} ${i18n?.isEnglish?.() ? 'deck' : 'paquet'}${plural(fileItem.decks.length)}${formatTag}`;

            infoCol.appendChild(nameRow);
            infoCol.appendChild(metaLine);

            const actions = document.createElement('div');
            actions.className = 'flex items-center gap-1.5 shrink-0';

            const dlBtn = document.createElement('button');
            dlBtn.type = 'button';
            dlBtn.className = 'prefix-btn text-[11px] font-bold px-2.5 py-1';
            dlBtn.textContent = t('pathsDownloadSingleBtn');
            dlBtn.addEventListener('click', async () => {
                const oldTxt = dlBtn.textContent;
                dlBtn.disabled = true;
                dlBtn.textContent = t('pathsExporting');
                try {
                    const blob = await rebuildApkgBlob(fileItem);
                    const outName = `${sanitizeFilename(fileItem.outputName.replace(/\.apkg$/i, ''))}.apkg`;
                    triggerDownload(blob, outName);
                    showModalFeedback(t('pathsDownloadedMsg', { name: outName }));
                } catch (err) {
                    console.error(err);
                    showModalFeedback(t('genericError', { msg: err.message }), true);
                } finally {
                    dlBtn.disabled = false;
                    dlBtn.textContent = oldTxt;
                }
            });

            const removeBtn = document.createElement('button');
            removeBtn.type = 'button';
            removeBtn.className = 'text-gray-400 hover:text-red-400 px-1.5 py-0.5 text-sm font-bold';
            removeBtn.title = t('pathsRemoveFileTitle');
            removeBtn.textContent = '×';
            removeBtn.addEventListener('click', () => {
                const idx = loadedFiles.findIndex(f => f.id === fileItem.id);
                if (idx !== -1) {
                    loadedFiles.splice(idx, 1);
                    renderFileList();
                }
            });

            actions.appendChild(dlBtn);
            actions.appendChild(removeBtn);
            header.appendChild(infoCol);
            header.appendChild(actions);
            card.appendChild(header);

            fileItem.decks.forEach((deck) => {
                const deckBox = document.createElement('div');
                deckBox.className = 'flex flex-col gap-1.5 pl-1 pt-1.5';

                const topRow = document.createElement('div');
                topRow.className = 'flex items-center justify-between gap-2 text-[10px]';
                topRow.innerHTML = `
                    <span class="text-gray-400 truncate" title="${utils.escapeHtml(t('pathsOrigPathTitle'))}">
                        <span class="font-mono text-gray-300">${utils.escapeHtml(deck.originalPath)}</span>
                        <span class="text-gray-500 ml-1">(${deck.cardCount} ${i18n?.isEnglish?.() ? 'card' : 'carte'}${plural(deck.cardCount)})</span>
                    </span>
                `;

                const rightTags = document.createElement('div');
                rightTags.className = 'flex items-center gap-1.5 shrink-0';

                const modBadge = document.createElement('span');
                modBadge.className = 'hidden text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-theme-accent text-black';
                modBadge.textContent = t('pathsModifiedBadge');

                const resetBtn = document.createElement('button');
                resetBtn.type = 'button';
                resetBtn.className = 'text-[10px] text-gray-400 hover:text-theme-accent underline';
                resetBtn.title = t('pathsResetTitle');
                resetBtn.textContent = t('pathsResetBtn');
                resetBtn.addEventListener('click', () => {
                    deck.segments = splitPath(deck.originalPath);
                    renderDeckSegmentBuilder(builderEl, fileItem, deck, previewEl, modBadge);
                });

                rightTags.appendChild(modBadge);
                rightTags.appendChild(resetBtn);
                topRow.appendChild(rightTags);

                const builderEl = document.createElement('div');
                builderEl.className = 'flex flex-wrap items-center gap-1';

                const previewLine = document.createElement('div');
                previewLine.className = 'apkg-deck-diff-line hidden text-[11px] font-mono text-gray-400 truncate';
                previewLine.innerHTML = `<span class="text-gray-500">${utils.escapeHtml(deck.originalPath)}</span> <span class="text-gray-500">→</span> `;
                const previewEl = document.createElement('span');
                previewEl.className = 'text-theme-accent font-semibold';
                previewLine.appendChild(previewEl);

                deckBox.appendChild(topRow);
                deckBox.appendChild(builderEl);
                deckBox.appendChild(previewLine);
                card.appendChild(deckBox);

                renderDeckSegmentBuilder(builderEl, fileItem, deck, previewEl, modBadge);
            });

            listEl.appendChild(card);
        });

        updateSummaryAndButtons();
    };

    const handleFiles = async (fileList) => {
        const files = Array.from(fileList || []).filter(f => /\.apkg$/i.test(f.name));
        if (files.length === 0) {
            return showModalFeedback(t('pathsSelectAtLeastOne'), true);
        }

        const dropLabel = document.getElementById('apkg-paths-drop-status');
        if (dropLabel) dropLabel.textContent = t('pathsReadingStatus');

        let added = 0;
        const errors = [];

        for (const file of files) {
            try {
                const parsed = await inspectApkgFile(file);
                loadedFiles.push(parsed);
                added++;
            } catch (err) {
                console.error(err);
                errors.push(err.message);
            }
        }

        if (dropLabel) {
            dropLabel.textContent = t('pathsDropStatus');
        }

        renderFileList();

        if (errors.length > 0) {
            showModalFeedback(errors[0], true);
        } else if (added > 0) {
            const box = document.getElementById('apkg-paths-feedback');
            if (box) box.classList.add('hidden');
        }
    };

    const applyBatchReplace = () => {
        if (loadedFiles.length === 0) return;
        const findInput = document.getElementById('apkg-batch-find');
        const findVal = (findInput?.value || '').trim();
        const replaceVal = (document.getElementById('apkg-batch-replace')?.value || '').trim();

        if (!findVal && !replaceVal) {
            return showModalFeedback(t('pathsReplaceMissingErr'), true);
        }

        if (!findVal) {
            const cleanParts = replaceVal.split('::').map(s => s.trim()).filter(Boolean);
            if (cleanParts.length === 0) {
                return showModalFeedback(t('pathsReplaceInvalidErr'), true);
            }
            const keepLeaf = document.getElementById('apkg-batch-keep-leaf')?.checked ?? true;
            const { count, normalizedPath } = applyTargetPathToAllDecks(cleanParts.join('::'), keepLeaf);
            return showModalFeedback(
                keepLeaf
                    ? t('pathsBaseAppliedKeep', { path: normalizedPath, count, s: plural(count) })
                    : t('pathsBaseAppliedAll', { path: normalizedPath, count, s: plural(count) })
            );
        }

        let touched = 0;
        loadedFiles.forEach((fileItem) => {
            fileItem.decks.forEach((deck) => {
                const current = joinSegments(deck.segments);
                if (current.includes(findVal)) {
                    const updated = current.split(findVal).join(replaceVal);
                    deck.segments = splitPath(updated);
                    touched++;
                }
            });
        });

        if (touched > 0 && findInput) {
            const stillExists = loadedFiles.some(f => f.decks.some(d => joinSegments(d.segments).includes(findVal)));
            if (!stillExists) findInput.value = '';
        }

        renderFileList();
        showModalFeedback(
            touched > 0
                ? t('pathsUpdatedCountMsg', { count: touched, s: plural(touched) })
                : t('pathsNotFoundMsg', { val: findVal }),
            touched === 0
        );
    };

    const applyBatchPrefix = () => {
        const prefixInput = document.getElementById('apkg-batch-prefix');
        const rawPrefix = (prefixInput?.value || '').trim();
        if (!rawPrefix) {
            return showModalFeedback(t('pathsPrefixEmptyErr'), true);
        }
        const prefixParts = rawPrefix.split('::').map(s => s.trim()).filter(Boolean);
        if (prefixParts.length === 0) return;

        loadedFiles.forEach((fileItem) => {
            fileItem.decks.forEach((deck) => {
                const cleanedCurrent = deck.segments.map(s => s.trim()).filter(Boolean);
                deck.segments = [...prefixParts, ...cleanedCurrent];
            });
        });

        if (prefixInput) prefixInput.value = '';
        renderFileList();
        showModalFeedback(t('pathsPrefixAddedMsg', { prefix: prefixParts.join('::') }));
    };

    const downloadMergedSuperApkg = async () => {
        if (loadedFiles.length < 2) return;
        const btn = document.getElementById('btn-apkg-paths-merge');
        const oldTxt = btn.textContent;
        btn.disabled = true;
        btn.textContent = t('pathsMerging');
        try {
            const blob = await mergeLoadedFilesIntoSuperApkg();
            const outName = `${sanitizeFilename('Super_Paquet_Anki')}.apkg`;
            triggerDownload(blob, outName);
            showModalFeedback(t('pathsMergedDoneMsg', { name: outName }));
        } catch (err) {
            console.error(err);
            showModalFeedback(t('pathsMergeErr', { msg: err.message }), true);
        } finally {
            btn.disabled = false;
            btn.textContent = oldTxt;
            updateSummaryAndButtons();
        }
    };

    const downloadAll = async () => {
        if (loadedFiles.length === 0) return;
        const btn = document.getElementById('btn-apkg-paths-download-all');
        const originalTxt = btn.textContent;
        btn.disabled = true;
        btn.textContent = t('pathsCompiling');

        try {
            if (loadedFiles.length === 1) {
                const fileItem = loadedFiles[0];
                const blob = await rebuildApkgBlob(fileItem);
                const outName = `${sanitizeFilename(fileItem.outputName.replace(/\.apkg$/i, ''))}.apkg`;
                triggerDownload(blob, outName);
                showModalFeedback(t('pathsDownloadedMsg', { name: outName }));
                return;
            }

            const bundleZip = new window.JSZip();
            const usedNames = new Map();

            for (const fileItem of loadedFiles) {
                const apkgBlob = await rebuildApkgBlob(fileItem);
                const baseName = sanitizeFilename(fileItem.outputName.replace(/\.apkg$/i, ''));
                const count = usedNames.get(baseName) || 0;
                usedNames.set(baseName, count + 1);
                const uniqueName = count === 0 ? `${baseName}.apkg` : `${baseName}_${count + 1}.apkg`;
                bundleZip.file(uniqueName, apkgBlob, { compression: 'STORE' });
            }

            const zipBlob = await bundleZip.generateAsync({ type: 'blob' });
            triggerDownload(zipBlob, 'Paquets_Anki_Modifies.zip');
            showModalFeedback(t('pathsZipExportedMsg', { count: loadedFiles.length, name: 'Paquets_Anki_Modifies.zip' }));
        } catch (err) {
            console.error(err);
            showModalFeedback(t('pathsExportErr', { msg: err.message }), true);
        } finally {
            btn.disabled = false;
            btn.textContent = originalTxt;
            updateSummaryAndButtons();
        }
    };

    const openModal = () => {
        const modal = document.getElementById('apkg-paths-modal');
        const box = document.getElementById('apkg-paths-feedback');
        if (box) box.classList.add('hidden');
        modal?.classList.remove('hidden');
        renderFileList();
        AnkiApp.modalFocus?.activate(modal);
    };

    const closeModal = () => {
        const modal = document.getElementById('apkg-paths-modal');
        if (!modal || modal.classList.contains('hidden')) return;
        modal.classList.add('hidden');
        AnkiApp.modalFocus?.deactivate(modal);
    };

    const init = () => {
        const modal = document.getElementById('apkg-paths-modal');
        const fileInput = document.getElementById('apkg-paths-file-input');
        const dropzone = document.getElementById('apkg-paths-dropzone');

        document.getElementById('btn-open-apkg-paths')?.addEventListener('click', openModal);
        document.getElementById('btn-close-apkg-paths')?.addEventListener('click', closeModal);
        document.getElementById('btn-apkg-batch-replace')?.addEventListener('click', applyBatchReplace);
        document.getElementById('btn-apkg-batch-prefix')?.addEventListener('click', applyBatchPrefix);
        document.getElementById('btn-apkg-paths-merge')?.addEventListener('click', downloadMergedSuperApkg);
        document.getElementById('btn-apkg-paths-download-all')?.addEventListener('click', downloadAll);
        document.getElementById('btn-apkg-paths-clear')?.addEventListener('click', () => {
            loadedFiles.length = 0;
            renderFileList();
        });

        document.getElementById('apkg-batch-find')?.addEventListener('input', updateReplaceKeepLeafState);
        document.getElementById('apkg-batch-find')?.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') { e.preventDefault(); applyBatchReplace(); }
        });
        document.getElementById('apkg-batch-replace')?.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') { e.preventDefault(); applyBatchReplace(); }
        });
        document.getElementById('apkg-batch-prefix')?.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') { e.preventDefault(); applyBatchPrefix(); }
        });

        modal?.addEventListener('click', (e) => {
            if (e.target === modal) closeModal();
        });

        fileInput?.addEventListener('change', (e) => {
            if (e.target.files?.length) handleFiles(e.target.files);
            e.target.value = '';
        });

        const modalCard = modal?.querySelector('.anki-modal-card') || modal?.firstElementChild;
        if (dropzone) {
            ['dragenter', 'dragover'].forEach((evt) => {
                dropzone.addEventListener(evt, (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    dropzone.classList.add('drag-over');
                });
            });
            ['dragleave', 'drop'].forEach((evt) => {
                dropzone.addEventListener(evt, (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    dropzone.classList.remove('drag-over');
                });
            });
            dropzone.addEventListener('drop', (e) => {
                if (e.dataTransfer?.files?.length) {
                    handleFiles(e.dataTransfer.files);
                }
            });
        }
        if (modalCard) {
            ['dragenter', 'dragover'].forEach((evt) => {
                modalCard.addEventListener(evt, (e) => {
                    if (!e.dataTransfer?.types?.includes('Files')) return;
                    e.preventDefault();
                    dropzone?.classList.add('drag-over');
                });
            });
            modalCard.addEventListener('dragleave', (e) => {
                if (!modalCard.contains(e.relatedTarget)) dropzone?.classList.remove('drag-over');
            });
            modalCard.addEventListener('drop', (e) => {
                dropzone?.classList.remove('drag-over');
                if (e.target.closest('#apkg-paths-dropzone')) return;
                if (e.dataTransfer?.files?.length) {
                    e.preventDefault();
                    handleFiles(e.dataTransfer.files);
                }
            });
        }

        const tabOrder = ['fav', 'replace', 'prefix'];
        tabOrder.forEach((tabId) => {
            const btn = document.getElementById(`btn-apkg-tab-${tabId}`);
            btn?.addEventListener('click', () => setBatchTab(tabId));
            btn?.addEventListener('keydown', (e) => {
                if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
                e.preventDefault();
                const idx = tabOrder.indexOf(tabId);
                const next = tabOrder[(idx + (e.key === 'ArrowRight' ? 1 : -1) + tabOrder.length) % tabOrder.length];
                setBatchTab(next);
                document.getElementById(`btn-apkg-tab-${next}`)?.focus();
            });
        });
        setBatchTab('fav');

        document.getElementById('btn-apkg-paths-fav-ok')?.addEventListener('click', confirmPathsFavAdd);
        document.getElementById('apkg-paths-fav-add-input')?.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') { e.preventDefault(); confirmPathsFavAdd(); }
            else if (e.key === 'Escape') { e.preventDefault(); togglePathsFavAdd(false); }
        });

        window.addEventListener('anki-favorites-changed', renderBatchFavorites);
        window.addEventListener('anki-lang-changed', () => {
            renderBatchFavorites();
            if (loadedFiles.length > 0) renderFileList();
            else updateSummaryAndButtons();
        });
    };

    AnkiApp.apkgPaths = { init, openModal, closeModal };
})();
