(() => {
    window.AnkiApp = window.AnkiApp || {};

    const APP_NAME = 'ankicreator';
    const APP_DISPLAY_NAME = 'AnkiCreator';
    const DB_NAME = 'ankicreator_e2ee_v1';
    const STORE_NAME = 'vaults';
    const DB_VERSION = 1;

    const SCHEMA_VERSION = 3;
    const SUPPORTED_SCHEMA_VERSIONS = new Set([2, 3]);
    const PAYLOAD_ALG = 'AES-256-GCM';
    const KDF_ALG = 'PBKDF2-SHA256';
    const VALID_ENCODINGS = new Set(['json', 'gzip+json']);
    const IV_BYTES = 12;
    const SALT_BYTES = 16;
    const DEK_BYTES = 32;
    const GCM_TAG_BYTES = 16;
    const WRAPPED_DEK_CT_BYTES = DEK_BYTES + GCM_TAG_BYTES;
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
        let bin;
        try {
            bin = atob(b64);
        } catch {
            throw makeError('e2ee/invalid-envelope', 'Malformed base64 field');
        }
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
        if (str.length < MIN_PASSPHRASE_LEN || str.length > MAX_PASSPHRASE_LEN || str.trim().length === 0) {
            throw makeError('e2ee/invalid-passphrase', `Passphrase must be ${MIN_PASSPHRASE_LEN}–${MAX_PASSPHRASE_LEN} non-whitespace characters`);
        }
        return str;
    };

    const buildDekAadV2 = (uid, keyId) => encoder.encode(`${uid}:${APP_NAME}:dek:${keyId}`);

    const buildDekAadV3 = (uid, keyId, purpose, kdf) => encoder.encode(
        `${uid}:${APP_NAME}:dek:${keyId}:${purpose}:${kdf.alg}:${kdf.iterations}:${kdf.salt}:v3`
    );

    const buildPayloadAadV2 = (uid, keyId) => encoder.encode(`${uid}:${APP_NAME}:payload:${keyId}:v2`);

    const buildPayloadAadV3 = (uid, keyId, meta, encoding) => {
        const canonicalHeader = JSON.stringify({
            v: SCHEMA_VERSION,
            uid,
            app: APP_NAME,
            keyId,
            kdf: { alg: meta.kdf.alg, iterations: meta.kdf.iterations, salt: meta.kdf.salt },
            recoveryKdf: { alg: meta.recoveryKdf.alg, iterations: meta.recoveryKdf.iterations, salt: meta.recoveryKdf.salt },
            wrappedDekPass: { iv: meta.wrappedDekPass.iv, ct: meta.wrappedDekPass.ct },
            wrappedDekRecovery: { iv: meta.wrappedDekRecovery.iv, ct: meta.wrappedDekRecovery.ct },
            alg: PAYLOAD_ALG,
            encoding
        });
        return encoder.encode(`${uid}:${APP_NAME}:payload:${keyId}:v3:${canonicalHeader}`);
    };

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
        const iv = randomBytes(IV_BYTES);
        const ctBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad }, kek, rawDek);
        return { iv: bytesToBase64(iv), ct: bytesToBase64(new Uint8Array(ctBuf)) };
    };

    const unwrapDek = async (wrapped, kek, aad, errCode) => {
        const iv = base64ToBytes(wrapped?.iv);
        const ct = base64ToBytes(wrapped?.ct);
        if (iv.byteLength !== IV_BYTES || ct.byteLength !== WRAPPED_DEK_CT_BYTES) {
            throw makeError('e2ee/invalid-envelope', 'Invalid wrapped DEK lengths');
        }
        try {
            const plainBuf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: aad }, kek, ct);
            const raw = new Uint8Array(plainBuf);
            if (raw.byteLength !== DEK_BYTES) {
                raw.fill(0);
                throw makeError('e2ee/invalid-envelope', 'Unexpected DEK length');
            }
            return raw;
        } catch (err) {
            if (err?.code) throw err;
            throw makeError(errCode, 'Decryption failed');
        }
    };

    const unwrapDekWithCompat = async (wrapped, kek, uid, keyId, purpose, kdf, schemaVersion, errCode) => {
        if (schemaVersion === 3) {
            try {
                return await unwrapDek(wrapped, kek, buildDekAadV3(uid, keyId, purpose, kdf), errCode);
            } catch (err) {
                if (err?.code !== errCode) throw err;
                // Seamless fallback for v2 vaults auto-upgraded to v3 by an already-unlocked device
                return unwrapDek(wrapped, kek, buildDekAadV2(uid, keyId), errCode);
            }
        }
        return unwrapDek(wrapped, kek, buildDekAadV2(uid, keyId), errCode);
    };

    const importNonExtractableDek = (rawDek) => crypto.subtle.importKey(
        'raw',
        rawDek,
        { name: 'AES-GCM', length: 256 },
        false,
        ['encrypt', 'decrypt']
    );

    const validateIterations = (val) => {
        if (typeof val !== 'number' || !Number.isInteger(val)) {
            throw makeError('e2ee/invalid-envelope', 'Invalid KDF iteration count');
        }
        if (val < MIN_KDF_ITERATIONS || val > MAX_KDF_ITERATIONS) {
            throw makeError('e2ee/invalid-envelope', 'KDF iteration count out of safe bounds');
        }
        return val;
    };

    const validateKdfDescriptor = (raw) => {
        if (!isPlainObject(raw) || raw.alg !== KDF_ALG || typeof raw.salt !== 'string') {
            throw makeError('e2ee/invalid-envelope', 'Invalid KDF descriptor');
        }
        const iterations = validateIterations(raw.iterations);
        const saltBytes = base64ToBytes(raw.salt);
        if (saltBytes.byteLength !== SALT_BYTES) {
            throw makeError('e2ee/invalid-envelope', 'Invalid KDF salt length');
        }
        return { alg: KDF_ALG, iterations, salt: raw.salt };
    };

    const validateWrappedKey = (raw) => {
        if (!isPlainObject(raw) || typeof raw.iv !== 'string' || typeof raw.ct !== 'string') {
            throw makeError('e2ee/invalid-envelope', 'Missing wrapped DEK');
        }
        const iv = base64ToBytes(raw.iv);
        const ct = base64ToBytes(raw.ct);
        if (iv.byteLength !== IV_BYTES || ct.byteLength !== WRAPPED_DEK_CT_BYTES) {
            throw makeError('e2ee/invalid-envelope', 'Invalid wrapped DEK lengths');
        }
        return { iv: raw.iv, ct: raw.ct };
    };

    const projectVaultMeta = (rawMeta) => {
        if (!isPlainObject(rawMeta)) throw makeError('e2ee/invalid-envelope', 'Invalid vault metadata');
        return {
            kdf: validateKdfDescriptor(rawMeta.kdf),
            recoveryKdf: validateKdfDescriptor(rawMeta.recoveryKdf),
            wrappedDekPass: validateWrappedKey(rawMeta.wrappedDekPass),
            wrappedDekRecovery: validateWrappedKey(rawMeta.wrappedDekRecovery)
        };
    };

    const isEncryptedEnvelope = (docData) => (
        isPlainObject(docData)
        && docData.encrypted === true
        && SUPPORTED_SCHEMA_VERSIONS.has(docData.schemaVersion)
        && docData.app === APP_NAME
        && isPlainObject(docData.payload)
        && docData.payload.alg === PAYLOAD_ALG
        && typeof docData.payload.encoding === 'string'
        && VALID_ENCODINGS.has(docData.payload.encoding)
        && typeof docData.payload.ct === 'string'
        && docData.payload.ct.length >= 20
        && typeof docData.payload.iv === 'string'
        && docData.payload.iv.length >= 12
        && typeof docData.keyId === 'string'
        && KEY_ID_RE.test(docData.keyId)
    );

    const validateEnvelopeMeta = (envelope) => {
        if (!isEncryptedEnvelope(envelope)) throw makeError('e2ee/invalid-envelope', 'Malformed encrypted envelope');
        const payloadIv = base64ToBytes(envelope.payload.iv);
        const payloadCt = base64ToBytes(envelope.payload.ct);
        if (payloadIv.byteLength !== IV_BYTES || payloadCt.byteLength < GCM_TAG_BYTES) {
            throw makeError('e2ee/invalid-envelope', 'Invalid payload ciphertext or IV length');
        }
        const projected = projectVaultMeta(envelope);
        return {
            schemaVersion: envelope.schemaVersion,
            keyId: envelope.keyId,
            encoding: envelope.payload.encoding,
            kdf: projected.kdf,
            recoveryKdf: projected.recoveryKdf,
            wrappedDekPass: projected.wrappedDekPass,
            wrappedDekRecovery: projected.wrappedDekRecovery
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
        if (!vault?.uid || !vault?.dek || !KEY_ID_RE.test(vault?.keyId || '')) return false;
        let cleanMeta;
        try {
            cleanMeta = projectVaultMeta(vault.meta);
        } catch {
            return false;
        }
        try {
            const db = await openDB();
            await new Promise((resolve, reject) => {
                const tx = db.transaction(STORE_NAME, 'readwrite');
                tx.objectStore(STORE_NAME).put({
                    uid: vault.uid,
                    keyId: vault.keyId,
                    dek: vault.dek,
                    meta: cleanMeta,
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
            const cleanMeta = projectVaultMeta(record.meta);
            return { uid: record.uid, keyId: record.keyId, dek: record.dek, meta: cleanMeta };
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

    const clearAllLocalVaults = async () => {
        try {
            const db = await openDB();
            await new Promise((resolve) => {
                const tx = db.transaction(STORE_NAME, 'readwrite');
                tx.objectStore(STORE_NAME).clear();
                tx.oncomplete = () => resolve();
                tx.onerror = () => resolve();
                tx.onabort = () => resolve();
            });
        } catch {}
    };

    const decryptEnvelope = async (uid, vault, envelope) => {
        if (!uid || !vault?.dek || !vault?.keyId) throw makeError('e2ee/locked', 'Vault is locked');
        const meta = validateEnvelopeMeta(envelope);
        if (meta.keyId !== vault.keyId) throw makeError('e2ee/key-mismatch', 'Cloud vault key changed on another device');
        const payloadAad = meta.schemaVersion === 3
            ? buildPayloadAadV3(uid, meta.keyId, meta, meta.encoding)
            : buildPayloadAadV2(uid, meta.keyId);
        let plainBytes;
        try {
            const plainBuf = await crypto.subtle.decrypt(
                { name: 'AES-GCM', iv: base64ToBytes(envelope.payload.iv), additionalData: payloadAad },
                vault.dek,
                base64ToBytes(envelope.payload.ct)
            );
            plainBytes = new Uint8Array(plainBuf);
        } catch {
            throw makeError('e2ee/decrypt-failed', 'Could not decrypt cloud payload');
        }
        const jsonBytes = meta.encoding === 'gzip+json' ? await decompressBytesBounded(plainBytes) : plainBytes;
        try {
            return JSON.parse(decoder.decode(jsonBytes));
        } catch {
            throw makeError('e2ee/invalid-payload', 'Corrupted decrypted cloud payload');
        }
    };

    const createVault = async (uid, passphrase) => {
        if (!uid) throw makeError('e2ee/invalid-uid', 'Missing uid');
        const cleanPass = validatePassphrase(passphrase);
        const rawDek = randomBytes(DEK_BYTES);
        try {
            const keyId = bytesToHex(randomBytes(16));
            const passSalt = randomBytes(SALT_BYTES);
            const recSalt = randomBytes(SALT_BYTES);
            const recoveryKey = generateRecoveryKey();
            const kdf = { alg: KDF_ALG, iterations: PASS_KDF_ITERATIONS, salt: bytesToBase64(passSalt) };
            const recoveryKdf = { alg: KDF_ALG, iterations: RECOVERY_KDF_ITERATIONS, salt: bytesToBase64(recSalt) };
            const passAad = buildDekAadV3(uid, keyId, 'pass', kdf);
            const recAad = buildDekAadV3(uid, keyId, 'recovery', recoveryKdf);
            const [passKek, recKek] = await Promise.all([
                deriveKek(cleanPass, passSalt, PASS_KDF_ITERATIONS),
                deriveKek(normalizeRecoveryKey(recoveryKey), recSalt, RECOVERY_KDF_ITERATIONS)
            ]);
            const [wrappedDekPass, wrappedDekRecovery] = await Promise.all([
                wrapDek(rawDek, passKek, passAad),
                wrapDek(rawDek, recKek, recAad)
            ]);
            const dek = await importNonExtractableDek(rawDek);
            const meta = { kdf, recoveryKdf, wrappedDekPass, wrappedDekRecovery };
            const vault = { uid, keyId, dek, meta };
            return { vault, recoveryKey };
        } finally {
            rawDek.fill(0);
        }
    };

    const unlockVaultWithPassphrase = async (uid, envelope, passphrase) => {
        if (!uid) throw makeError('e2ee/invalid-uid', 'Missing uid');
        if (typeof passphrase !== 'string' || !passphrase || passphrase.length > MAX_PASSPHRASE_LEN) {
            throw makeError('e2ee/wrong-passphrase', 'Passphrase required');
        }
        const meta = validateEnvelopeMeta(envelope);
        const kek = await deriveKek(passphrase, base64ToBytes(meta.kdf.salt), meta.kdf.iterations);
        const rawDek = await unwrapDekWithCompat(
            meta.wrappedDekPass,
            kek,
            uid,
            meta.keyId,
            'pass',
            meta.kdf,
            meta.schemaVersion,
            'e2ee/wrong-passphrase'
        );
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
            // Verify full envelope authenticity (including v3 metadata AAD) before trusting unlocked vault
            await decryptEnvelope(uid, vault, envelope);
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
        const oldRawDek = await unwrapDekWithCompat(
            meta.wrappedDekRecovery,
            recKek,
            uid,
            meta.keyId,
            'recovery',
            meta.recoveryKdf,
            meta.schemaVersion,
            'e2ee/wrong-recovery-key'
        );
        const newRawDek = randomBytes(DEK_BYTES);
        try {
            const oldDek = await importNonExtractableDek(oldRawDek);
            const oldVault = {
                uid,
                keyId: meta.keyId,
                dek: oldDek,
                meta: {
                    kdf: meta.kdf,
                    recoveryKdf: meta.recoveryKdf,
                    wrappedDekPass: meta.wrappedDekPass,
                    wrappedDekRecovery: meta.wrappedDekRecovery
                }
            };
            const plainPayload = await decryptEnvelope(uid, oldVault, envelope);

            // Rotate DEK, keyId, and recovery key for forward secrecy & lost-device revocation
            const newKeyId = bytesToHex(randomBytes(16));
            const newPassSalt = randomBytes(SALT_BYTES);
            const newRecSalt = randomBytes(SALT_BYTES);
            const newRecoveryKey = generateRecoveryKey();
            const kdf = { alg: KDF_ALG, iterations: PASS_KDF_ITERATIONS, salt: bytesToBase64(newPassSalt) };
            const recoveryKdf = { alg: KDF_ALG, iterations: RECOVERY_KDF_ITERATIONS, salt: bytesToBase64(newRecSalt) };
            const [newPassKek, newRecKek] = await Promise.all([
                deriveKek(cleanNewPass, newPassSalt, PASS_KDF_ITERATIONS),
                deriveKek(normalizeRecoveryKey(newRecoveryKey), newRecSalt, RECOVERY_KDF_ITERATIONS)
            ]);
            const [wrappedDekPass, wrappedDekRecovery] = await Promise.all([
                wrapDek(newRawDek, newPassKek, buildDekAadV3(uid, newKeyId, 'pass', kdf)),
                wrapDek(newRawDek, newRecKek, buildDekAadV3(uid, newKeyId, 'recovery', recoveryKdf))
            ]);
            const newDek = await importNonExtractableDek(newRawDek);
            const vault = {
                uid,
                keyId: newKeyId,
                dek: newDek,
                meta: { kdf, recoveryKdf, wrappedDekPass, wrappedDekRecovery }
            };
            return { vault, recoveryKey: newRecoveryKey, plainPayload };
        } finally {
            oldRawDek.fill(0);
            newRawDek.fill(0);
        }
    };

    const encryptPayload = async (uid, vault, plainPayloadObj) => {
        if (!uid || !vault?.dek || !KEY_ID_RE.test(vault?.keyId || '') || !vault?.meta) {
            throw makeError('e2ee/locked', 'Vault is locked');
        }
        const cleanMeta = projectVaultMeta(vault.meta);
        const jsonBytes = encoder.encode(JSON.stringify(plainPayloadObj));
        const { encoding, bytes } = await compressBytes(jsonBytes);
        const iv = randomBytes(IV_BYTES);
        const ctBuf = await crypto.subtle.encrypt(
            { name: 'AES-GCM', iv, additionalData: buildPayloadAadV3(uid, vault.keyId, cleanMeta, encoding) },
            vault.dek,
            bytes
        );
        return {
            schemaVersion: SCHEMA_VERSION,
            encrypted: true,
            app: APP_NAME,
            keyId: vault.keyId,
            updatedAt: Date.now(),
            kdf: cleanMeta.kdf,
            recoveryKdf: cleanMeta.recoveryKdf,
            wrappedDekPass: cleanMeta.wrappedDekPass,
            wrappedDekRecovery: cleanMeta.wrappedDekRecovery,
            payload: { alg: PAYLOAD_ALG, encoding, iv: bytesToBase64(iv), ct: bytesToBase64(new Uint8Array(ctBuf)) }
        };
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
        SUPPORTED_SCHEMA_VERSIONS: [2, 3],
        MIN_PASSPHRASE_LEN,
        MAX_PASSPHRASE_LEN,
        isEncryptedEnvelope,
        validateEnvelopeMeta,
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
        deleteLocalVault,
        clearAllLocalVaults
    };
})();
