(() => {
    window.AnkiApp = window.AnkiApp || {};

    const APP_NAME = 'ankicreator';
    const APP_DISPLAY_NAME = 'AnkiCreator';
    const DB_NAME = 'ankicreator_e2ee_v1';
    const STORE_NAME = 'vaults';
    const DB_VERSION = 1;

    const SCHEMA_VERSION = 2;
    const MIN_PASSPHRASE_LEN = 8;
    const MAX_PASSPHRASE_LEN = 256;
    const PASS_KDF_ITERATIONS = 600000;
    const RECOVERY_KDF_ITERATIONS = 200000;
    const MIN_KDF_ITERATIONS = 100000;
    const MAX_KDF_ITERATIONS = 2000000;
    const MAX_DECOMPRESSED_BYTES = 4 * 1024 * 1024; // 4 MB decompression bomb cap
    const RECOVERY_ALPHABET = 'ABCDEFGHJKMNPQRSTVWXYZ23456789';
    const RECOVERY_CHARS_LEN = 24;
    const KEY_ID_RE = /^[0-9a-f]{32}$/;

    const encoder = new TextEncoder();
    const decoder = new TextDecoder();

    const makeError = (code, message) => {
        const err = new Error(message || code);
        err.code = code;
        return err;
    };

    const isPlainObject = (val) => Boolean(val) && typeof val === 'object' && !Array.isArray(val);

    const bytesToBase64 = (bytes) => {
        let bin = '';
        const chunk = 0x8000;
        for (let i = 0; i < bytes.length; i += chunk) {
            bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
        }
        return btoa(bin);
    };

    const base64ToBytes = (b64) => {
        if (typeof b64 !== 'string' || !b64) throw makeError('e2ee/invalid-envelope', 'Invalid base64 field');
        const bin = atob(b64);
        const out = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
        return out;
    };

    const bytesToHex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

    const randomBytes = (len) => {
        const out = new Uint8Array(len);
        crypto.getRandomValues(out);
        return out;
    };

    const generateRecoveryKey = () => {
        const maxAcceptable = Math.floor(256 / RECOVERY_ALPHABET.length) * RECOVERY_ALPHABET.length;
        const chars = [];
        while (chars.length < RECOVERY_CHARS_LEN) {
            const buf = randomBytes(32);
            for (let i = 0; i < buf.length && chars.length < RECOVERY_CHARS_LEN; i++) {
                if (buf[i] < maxAcceptable) {
                    chars.push(RECOVERY_ALPHABET[buf[i] % RECOVERY_ALPHABET.length]);
                }
            }
        }
        return chars.join('').match(/.{1,4}/g).join('-');
    };

    const normalizeRecoveryKey = (raw) => String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

    const validatePassphrase = (passphrase) => {
        const str = typeof passphrase === 'string' ? passphrase : '';
        if (str.length < MIN_PASSPHRASE_LEN || str.length > MAX_PASSPHRASE_LEN) {
            throw makeError('e2ee/invalid-passphrase', `Passphrase must be ${MIN_PASSPHRASE_LEN}–${MAX_PASSPHRASE_LEN} characters`);
        }
        return str;
    };

    const buildDekAad = (uid, keyId) => encoder.encode(`${uid}:${APP_NAME}:dek:${keyId}`);
    const buildPayloadAad = (uid, keyId) => encoder.encode(`${uid}:${APP_NAME}:payload:${keyId}:v2`);

    const deriveKek = async (secretStr, saltBytes, iterations) => {
        const baseKey = await crypto.subtle.importKey(
            'raw',
            encoder.encode(secretStr),
            'PBKDF2',
            false,
            ['deriveKey']
        );
        return crypto.subtle.deriveKey(
            { name: 'PBKDF2', salt: saltBytes, iterations, hash: 'SHA-256' },
            baseKey,
            { name: 'AES-GCM', length: 256 },
            false,
            ['encrypt', 'decrypt']
        );
    };

    const wrapDek = async (rawDek, kek, aad) => {
        const iv = randomBytes(12);
        const ctBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad }, kek, rawDek);
        return { iv: bytesToBase64(iv), ct: bytesToBase64(new Uint8Array(ctBuf)) };
    };

    const unwrapDek = async (wrapped, kek, aad, errCode) => {
        const iv = base64ToBytes(wrapped?.iv);
        const ct = base64ToBytes(wrapped?.ct);
        try {
            const plainBuf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: aad }, kek, ct);
            const raw = new Uint8Array(plainBuf);
            if (raw.byteLength !== 32) {
                raw.fill(0);
                throw makeError('e2ee/invalid-envelope', 'Unexpected DEK length');
            }
            return raw;
        } catch (err) {
            if (err?.code) throw err;
            throw makeError(errCode, 'Decryption failed');
        }
    };

    const importNonExtractableDek = (rawDek) => crypto.subtle.importKey(
        'raw',
        rawDek,
        { name: 'AES-GCM', length: 256 },
        false,
        ['encrypt', 'decrypt']
    );

    const clampIterations = (val, fallback) => {
        if (typeof val !== 'number' || !Number.isInteger(val)) return fallback;
        if (val < MIN_KDF_ITERATIONS || val > MAX_KDF_ITERATIONS) {
            throw makeError('e2ee/invalid-envelope', 'KDF iteration count out of safe bounds');
        }
        return val;
    };

    const isEncryptedEnvelope = (docData) => (
        isPlainObject(docData)
        && docData.encrypted === true
        && docData.schemaVersion === SCHEMA_VERSION
        && isPlainObject(docData.payload)
        && typeof docData.payload.ct === 'string'
        && typeof docData.payload.iv === 'string'
        && typeof docData.keyId === 'string'
        && KEY_ID_RE.test(docData.keyId)
    );

    const validateEnvelopeMeta = (envelope) => {
        if (!isEncryptedEnvelope(envelope)) throw makeError('e2ee/invalid-envelope', 'Malformed encrypted envelope');
        if (envelope.app !== APP_NAME) throw makeError('e2ee/invalid-envelope', 'Envelope app mismatch');
        const kdf = isPlainObject(envelope.kdf) ? envelope.kdf : null;
        const recoveryKdf = isPlainObject(envelope.recoveryKdf) ? envelope.recoveryKdf : null;
        if (!kdf || kdf.alg !== 'PBKDF2-SHA256' || typeof kdf.salt !== 'string') {
            throw makeError('e2ee/invalid-envelope', 'Invalid KDF descriptor');
        }
        if (!recoveryKdf || recoveryKdf.alg !== 'PBKDF2-SHA256' || typeof recoveryKdf.salt !== 'string') {
            throw makeError('e2ee/invalid-envelope', 'Invalid recovery KDF descriptor');
        }
        const passIterations = clampIterations(kdf.iterations, PASS_KDF_ITERATIONS);
        const recIterations = clampIterations(recoveryKdf.iterations, RECOVERY_KDF_ITERATIONS);
        if (!isPlainObject(envelope.wrappedDekPass) || !isPlainObject(envelope.wrappedDekRecovery)) {
            throw makeError('e2ee/invalid-envelope', 'Missing wrapped DEK');
        }
        return {
            keyId: envelope.keyId,
            kdf: { alg: 'PBKDF2-SHA256', iterations: passIterations, salt: kdf.salt },
            recoveryKdf: { alg: 'PBKDF2-SHA256', iterations: recIterations, salt: recoveryKdf.salt },
            wrappedDekPass: { iv: envelope.wrappedDekPass.iv, ct: envelope.wrappedDekPass.ct },
            wrappedDekRecovery: { iv: envelope.wrappedDekRecovery.iv, ct: envelope.wrappedDekRecovery.ct }
        };
    };

    const compressBytes = async (plainBytes) => {
        if (typeof CompressionStream !== 'function') return { encoding: 'json', bytes: plainBytes };
        const cs = new CompressionStream('gzip');
        const writer = cs.writable.getWriter();
        const writeDone = writer.write(plainBytes).then(() => writer.close());
        const chunks = [];
        let total = 0;
        const reader = cs.readable.getReader();
        while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            if (value) { chunks.push(value); total += value.byteLength; }
        }
        await writeDone;
        const out = new Uint8Array(total);
        let offset = 0;
        for (const c of chunks) { out.set(c, offset); offset += c.byteLength; }
        return { encoding: 'gzip+json', bytes: out };
    };

    const decompressBytesBounded = async (compressedBytes) => {
        if (typeof DecompressionStream !== 'function') {
            throw makeError('e2ee/unsupported-compression', 'Browser cannot decompress gzip payload');
        }
        const ds = new DecompressionStream('gzip');
        const writer = ds.writable.getWriter();
        const writePromise = writer.write(compressedBytes).then(() => writer.close()).catch(() => {});
        const reader = ds.readable.getReader();
        const chunks = [];
        let total = 0;
        while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            if (!value) continue;
            total += value.byteLength;
            if (total > MAX_DECOMPRESSED_BYTES) {
                try { await reader.cancel(); } catch {}
                throw makeError('e2ee/decompression-limit', 'Encrypted payload exceeds decompressed safety limit');
            }
            chunks.push(value);
        }
        await writePromise;
        const out = new Uint8Array(total);
        let offset = 0;
        for (const c of chunks) { out.set(c, offset); offset += c.byteLength; }
        return out;
    };

    let dbPromise = null;
    const openDB = () => {
        if (dbPromise) return dbPromise;
        dbPromise = new Promise((resolve, reject) => {
            if (!window.indexedDB) { reject(new Error('IndexedDB unavailable')); return; }
            const req = indexedDB.open(DB_NAME, DB_VERSION);
            req.onupgradeneeded = () => {
                const db = req.result;
                if (!db.objectStoreNames.contains(STORE_NAME)) {
                    db.createObjectStore(STORE_NAME, { keyPath: 'uid' });
                }
            };
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => { dbPromise = null; reject(req.error || new Error('IDB open failed')); };
        });
        return dbPromise;
    };

    const saveLocalVault = async (vault) => {
        if (!vault?.uid || !vault?.dek || !vault?.keyId) return false;
        try {
            const db = await openDB();
            await new Promise((resolve, reject) => {
                const tx = db.transaction(STORE_NAME, 'readwrite');
                tx.objectStore(STORE_NAME).put({
                    uid: vault.uid,
                    keyId: vault.keyId,
                    dek: vault.dek,
                    meta: vault.meta,
                    updatedAt: Date.now()
                });
                tx.oncomplete = () => resolve();
                tx.onerror = () => reject(tx.error || new Error('IDB put failed'));
                tx.onabort = () => reject(tx.error || new Error('IDB put aborted'));
            });
            return true;
        } catch {
            return false;
        }
    };

    const loadLocalVault = async (uid) => {
        if (!uid) return null;
        try {
            const db = await openDB();
            const record = await new Promise((resolve, reject) => {
                const tx = db.transaction(STORE_NAME, 'readonly');
                const req = tx.objectStore(STORE_NAME).get(uid);
                req.onsuccess = () => resolve(req.result || null);
                req.onerror = () => reject(req.error || new Error('IDB get failed'));
            });
            if (!record || !record.dek || !KEY_ID_RE.test(record.keyId || '') || !isPlainObject(record.meta)) {
                return null;
            }
            return { uid: record.uid, keyId: record.keyId, dek: record.dek, meta: record.meta };
        } catch {
            return null;
        }
    };

    const deleteLocalVault = async (uid) => {
        if (!uid) return;
        try {
            const db = await openDB();
            await new Promise((resolve) => {
                const tx = db.transaction(STORE_NAME, 'readwrite');
                tx.objectStore(STORE_NAME).delete(uid);
                tx.oncomplete = () => resolve();
                tx.onerror = () => resolve();
                tx.onabort = () => resolve();
            });
        } catch {}
    };

    const createVault = async (uid, passphrase) => {
        if (!uid) throw makeError('e2ee/invalid-uid', 'Missing uid');
        const cleanPass = validatePassphrase(passphrase);
        const rawDek = randomBytes(32);
        try {
            const keyId = bytesToHex(randomBytes(16));
            const passSalt = randomBytes(16);
            const recSalt = randomBytes(16);
            const recoveryKey = generateRecoveryKey();
            const aad = buildDekAad(uid, keyId);
            const [passKek, recKek] = await Promise.all([
                deriveKek(cleanPass, passSalt, PASS_KDF_ITERATIONS),
                deriveKek(normalizeRecoveryKey(recoveryKey), recSalt, RECOVERY_KDF_ITERATIONS)
            ]);
            const [wrappedDekPass, wrappedDekRecovery] = await Promise.all([
                wrapDek(rawDek, passKek, aad),
                wrapDek(rawDek, recKek, aad)
            ]);
            const dek = await importNonExtractableDek(rawDek);
            const meta = {
                kdf: { alg: 'PBKDF2-SHA256', iterations: PASS_KDF_ITERATIONS, salt: bytesToBase64(passSalt) },
                recoveryKdf: { alg: 'PBKDF2-SHA256', iterations: RECOVERY_KDF_ITERATIONS, salt: bytesToBase64(recSalt) },
                wrappedDekPass,
                wrappedDekRecovery
            };
            const vault = { uid, keyId, dek, meta };
            await saveLocalVault(vault);
            return { vault, recoveryKey };
        } finally {
            rawDek.fill(0);
        }
    };

    const unlockVaultWithPassphrase = async (uid, envelope, passphrase) => {
        if (!uid) throw makeError('e2ee/invalid-uid', 'Missing uid');
        if (typeof passphrase !== 'string' || !passphrase) throw makeError('e2ee/wrong-passphrase', 'Passphrase required');
        const meta = validateEnvelopeMeta(envelope);
        const kek = await deriveKek(passphrase, base64ToBytes(meta.kdf.salt), meta.kdf.iterations);
        const rawDek = await unwrapDek(meta.wrappedDekPass, kek, buildDekAad(uid, meta.keyId), 'e2ee/wrong-passphrase');
        try {
            const dek = await importNonExtractableDek(rawDek);
            const vault = {
                uid,
                keyId: meta.keyId,
                dek,
                meta: {
                    kdf: meta.kdf,
                    recoveryKdf: meta.recoveryKdf,
                    wrappedDekPass: meta.wrappedDekPass,
                    wrappedDekRecovery: meta.wrappedDekRecovery
                }
            };
            await saveLocalVault(vault);
            return vault;
        } finally {
            rawDek.fill(0);
        }
    };

    const recoverVaultWithKey = async (uid, envelope, recoveryKey, newPassphrase) => {
        if (!uid) throw makeError('e2ee/invalid-uid', 'Missing uid');
        const cleanNewPass = validatePassphrase(newPassphrase);
        const normalizedRec = normalizeRecoveryKey(recoveryKey);
        if (normalizedRec.length < 16) throw makeError('e2ee/wrong-recovery-key', 'Invalid recovery key');
        const meta = validateEnvelopeMeta(envelope);
        const recKek = await deriveKek(normalizedRec, base64ToBytes(meta.recoveryKdf.salt), meta.recoveryKdf.iterations);
        const aad = buildDekAad(uid, meta.keyId);
        const rawDek = await unwrapDek(meta.wrappedDekRecovery, recKek, aad, 'e2ee/wrong-recovery-key');
        try {
            const newPassSalt = randomBytes(16);
            const newPassKek = await deriveKek(cleanNewPass, newPassSalt, PASS_KDF_ITERATIONS);
            const wrappedDekPass = await wrapDek(rawDek, newPassKek, aad);
            const dek = await importNonExtractableDek(rawDek);
            const vault = {
                uid,
                keyId: meta.keyId,
                dek,
                meta: {
                    kdf: { alg: 'PBKDF2-SHA256', iterations: PASS_KDF_ITERATIONS, salt: bytesToBase64(newPassSalt) },
                    recoveryKdf: meta.recoveryKdf,
                    wrappedDekPass,
                    wrappedDekRecovery: meta.wrappedDekRecovery
                }
            };
            await saveLocalVault(vault);
            return vault;
        } finally {
            rawDek.fill(0);
        }
    };

    const encryptPayload = async (uid, vault, plainPayloadObj) => {
        if (!uid || !vault?.dek || !vault?.keyId || !vault?.meta) throw makeError('e2ee/locked', 'Vault is locked');
        const jsonBytes = encoder.encode(JSON.stringify(plainPayloadObj));
        const { encoding, bytes } = await compressBytes(jsonBytes);
        const iv = randomBytes(12);
        const ctBuf = await crypto.subtle.encrypt(
            { name: 'AES-GCM', iv, additionalData: buildPayloadAad(uid, vault.keyId) },
            vault.dek,
            bytes
        );
        return {
            schemaVersion: SCHEMA_VERSION,
            encrypted: true,
            app: APP_NAME,
            keyId: vault.keyId,
            updatedAt: Date.now(),
            kdf: vault.meta.kdf,
            recoveryKdf: vault.meta.recoveryKdf,
            wrappedDekPass: vault.meta.wrappedDekPass,
            wrappedDekRecovery: vault.meta.wrappedDekRecovery,
            payload: { alg: 'AES-256-GCM', encoding, iv: bytesToBase64(iv), ct: bytesToBase64(new Uint8Array(ctBuf)) }
        };
    };

    const decryptEnvelope = async (uid, vault, envelope) => {
        if (!uid || !vault?.dek || !vault?.keyId) throw makeError('e2ee/locked', 'Vault is locked');
        const meta = validateEnvelopeMeta(envelope);
        if (meta.keyId !== vault.keyId) throw makeError('e2ee/key-mismatch', 'Cloud vault key changed on another device');
        let plainBytes;
        try {
            const plainBuf = await crypto.subtle.decrypt(
                { name: 'AES-GCM', iv: base64ToBytes(envelope.payload.iv), additionalData: buildPayloadAad(uid, meta.keyId) },
                vault.dek,
                base64ToBytes(envelope.payload.ct)
            );
            plainBytes = new Uint8Array(plainBuf);
        } catch {
            throw makeError('e2ee/decrypt-failed', 'Could not decrypt cloud payload');
        }
        const encoding = envelope.payload.encoding || 'json';
        const jsonBytes = encoding === 'gzip+json' ? await decompressBytesBounded(plainBytes) : plainBytes;
        return JSON.parse(decoder.decode(jsonBytes));
    };

    const formatVaultUsername = (emailOrUid) => `${APP_DISPLAY_NAME} — ${String(emailOrUid || 'account').trim()}`;

    const saveToBrowserPasswordManager = async (username, password) => {
        try {
            if (typeof window.PasswordCredential === 'function' && navigator.credentials?.store) {
                const cred = new window.PasswordCredential({ id: username, password, name: username });
                await navigator.credentials.store(cred);
                return true;
            }
        } catch {}
        return false;
    };

    AnkiApp.cloudCrypto = {
        APP_NAME,
        APP_DISPLAY_NAME,
        SCHEMA_VERSION,
        MIN_PASSPHRASE_LEN,
        MAX_PASSPHRASE_LEN,
        isEncryptedEnvelope,
        validatePassphrase,
        normalizeRecoveryKey,
        formatVaultUsername,
        saveToBrowserPasswordManager,
        createVault,
        unlockVaultWithPassphrase,
        recoverVaultWithKey,
        encryptPayload,
        decryptEnvelope,
        loadLocalVault,
        saveLocalVault,
        deleteLocalVault
    };
})();
