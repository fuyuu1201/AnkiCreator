const fs = require('fs');
const os = require('os');
const path = require('path');
const { test, expect } = require('@playwright/test');
const { openApp } = require('./helpers');

test.describe('Pre-release audit regressions (#1-#15)', () => {
    test('#1: App boots cleanly when localStorage.getItem/setItem throw SecurityError', async ({ page }) => {
        const errors = [];
        page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
        page.on('console', (msg) => {
            if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
        });

        await page.addInitScript(() => {
            const throwSec = () => { throw new DOMException('Blocked by sandbox', 'SecurityError'); };
            Object.defineProperty(Storage.prototype, 'getItem', { value: throwSec, configurable: true });
            Object.defineProperty(Storage.prototype, 'setItem', { value: throwSec, configurable: true });
            Object.defineProperty(Storage.prototype, 'removeItem', { value: throwSec, configurable: true });
        });

        await page.route('https://apis.google.com/**', (route) => route.abort('blockedbyclient'));
        await page.goto('/?lang=en');
        await page.locator('#btn-submit').waitFor({ state: 'visible' });
        await page.waitForFunction(() => Boolean(window.AnkiApp?.exporter && window.AnkiApp?.apkgPaths), { timeout: 15000 });

        // exporter.init() and apkgPaths.init() must both have executed
        await expect(page.locator('#btn-open-apkg-paths')).toBeEnabled();
        await page.locator('#btn-open-apkg-paths').click();
        await expect(page.locator('#apkg-paths-modal')).toBeVisible();
        await page.locator('#btn-close-apkg-paths').click();
        await expect(page.locator('#apkg-paths-modal')).toBeHidden();

        await page.locator('#btn-settings').click();
        await page.locator('#btn-mode-direct').click();
        await page.locator('#btn-close-settings-modal').click();
        await expect(page.locator('#deck-picker-wrapper')).toBeVisible();
        await page.locator('#btn-settings').click();
        await page.locator('#btn-mode-apkg').click();
        await page.locator('#btn-close-settings-modal').click();
        await expect(page.locator('#apkg-path-config-wrapper')).toBeVisible();

        expect(errors).toEqual([]);
    });

    test('#2: Multi-tab clear while editing a queued card recreates and persists the edited card on Save', async ({ browser }) => {
        const context = await browser.newContext();
        const pageA = await context.newPage();
        const pageB = await context.newPage();
        try {
            const errorsA = await openApp(pageA, { lang: 'en' });
            const errorsB = await openApp(pageB, { lang: 'en' });

            // Queue card in Tab A
            await pageA.locator('#card-front').fill('Original Front');
            await pageA.locator('#card-back').fill('Original Back');
            await pageA.locator('#btn-submit').click();
            await expect(pageA.locator('#apkg-queue-count')).toContainText('1 card');

            // Reload Tab B so it sees the card, then start editing in Tab A
            await pageB.reload();
            await pageB.locator('#btn-submit').waitFor({ state: 'visible' });
            await expect(pageB.locator('#apkg-queue-count')).toContainText('1 card');

            await pageA.locator('#btn-open-export-modal').click();
            await pageA.locator('#apkg-modal-card-list button[title*="Edit"], #apkg-modal-card-list button[title*="Modify"]').first().click();
            await expect(pageA.locator('#editing-card-banner')).toBeVisible();

            // Clear queue in Tab B while Tab A is editing
            await pageB.locator('#btn-open-export-modal').click();
            pageB.once('dialog', (d) => d.accept());
            await pageB.locator('#btn-clear-apkg-queue').click();
            await expect(pageB.locator('#apkg-queue-count')).toContainText('No cards yet');

            // Wait for BroadcastChannel update in Tab A
            await expect(pageA.locator('#apkg-queue-count')).toContainText('No cards yet');

            // Save edited card in Tab A -> must recreate & persist it instead of discarding silently
            await pageA.locator('#card-front').fill('Saved After Remote Clear');
            await pageA.locator('#card-back').fill('Preserved Answer');
            await pageA.locator('#btn-submit').click();

            await expect(pageA.locator('#editing-card-banner')).toBeHidden();
            await expect(pageA.locator('#apkg-queue-count')).toContainText('1 card');

            await pageA.reload();
            await pageA.locator('#btn-submit').waitFor({ state: 'visible' });
            await expect(pageA.locator('#apkg-queue-count')).toContainText('1 card');
            await pageA.locator('#btn-open-export-modal').click();
            await expect(pageA.locator('#apkg-modal-card-list')).toContainText('Saved After Remote Clear');

            expect(errorsA).toEqual([]);
            expect(errorsB).toEqual([]);
        } finally {
            await context.close();
        }
    });

    test('#3a: Multi-frame Zstd with oversized Frame 2 window/FCS is rejected cleanly before allocation', async ({ page }) => {
        const errors = await openApp(page, { lang: 'en' });
        const tmpFile = path.join(os.tmpdir(), `anki_multiframe_zstd_${Date.now()}.apkg`);

        try {
            const b64 = await page.evaluate(async () => {
                await window.__ANKI_ENSURE_APKG_LIBS__();
                // Frame 1: valid tiny Zstd frame (raw block, last=1, 1 byte 'A', no checksum, singleSegment=1, FCS=1)
                const frame1 = new Uint8Array([
                    0x28, 0xB5, 0x2F, 0xFD,
                    0x20, // singleSegment=1, fcsFlag=0 (1-byte FCS)
                    0x01, // FCS = 1
                    0x09, 0x00, 0x00, // lastBlock=1, blockType=0 (raw), blockSize=1
                    0x41  // 'A'
                ]);
                // Frame 2: Zstd frame header declaring ~1.0 GB Window_Size (exponent=20, mantissa=0 => 1024 MB > 512 MB cap)
                const frame2 = new Uint8Array([
                    0x28, 0xB5, 0x2F, 0xFD,
                    0x00, // singleSegment=0, fcsFlag=0
                    0xA0, // wd = (20 << 3) | 0 => 2^(10+20) = 1 GB window
                    0x01, 0x00, 0x00 // lastBlock=1, raw, size=0
                ]);
                const combined = new Uint8Array(frame1.length + frame2.length);
                combined.set(frame1, 0);
                combined.set(frame2, frame1.length);

                const zip = new window.JSZip();
                zip.file('collection.anki21b', combined, { compression: 'STORE' });
                zip.file('media', '{}');
                return await zip.generateAsync({ type: 'base64' });
            });
            fs.writeFileSync(tmpFile, Buffer.from(b64, 'base64'));

            await page.locator('#btn-open-apkg-paths').click();
            await page.locator('#apkg-paths-file-input').setInputFiles(tmpFile);
            await expect(page.locator('#apkg-paths-feedback')).toBeVisible();
            await expect(page.locator('#apkg-paths-feedback')).toContainText(/too large|512|limit|trop volumineux/i);
        } finally {
            try { fs.unlinkSync(tmpFile); } catch {}
        }

        const unexpected = errors.filter((e) => !/too large|limit|trop volumineux/i.test(e));
        expect(unexpected).toEqual([]);
    });

    test('#3b: Oversized DEFLATE media map exceeding cap is rejected cleanly via streaming bounds', async ({ page }) => {
        const errors = await openApp(page, { lang: 'en' });
        const tmpFile = path.join(os.tmpdir(), `anki_big_media_${Date.now()}.apkg`);

        try {
            const b64 = await page.evaluate(async () => {
                const SQL = await window.AnkiApp.exporter.getSqlJs();
                const db = new SQL.Database();
                db.run(`
                    CREATE TABLE col (id integer primary key, crt integer not null, mod integer not null, scm integer not null, ver integer not null, dty integer not null, usn integer not null, ls integer not null, conf text not null, models text not null, decks text not null, dconf text not null, tags text not null);
                    CREATE TABLE notes (id integer primary key, guid text not null, mid integer not null, mod integer not null, usn integer not null, tags text not null, flds text not null, sfld text not null, csum integer not null, flags integer not null, data text not null);
                    CREATE TABLE cards (id integer primary key, nid integer not null, did integer not null, ord integer not null, mod integer not null, usn integer not null, type integer not null, queue integer not null, due integer not null, ivl integer not null, factor integer not null, reps integer not null, lapses integer not null, left integer not null, odue integer not null, odid integer not null, flags integer not null, data text not null);
                    CREATE TABLE revlog (id integer primary key, cid integer not null, usn integer not null, ease integer not null, ivl integer not null, lastIvl integer not null, factor integer not null, time integer not null, type integer not null);
                    CREATE TABLE graves (usn integer not null, oid integer not null, type integer not null);
                `);
                const nowSec = Math.floor(Date.now() / 1000);
                const models = { '1500000000001': { id: 1500000000001, name: 'Basic', type: 0, mod: nowSec, flds: [{ name: 'Front', ord: 0 }, { name: 'Back', ord: 1 }], tmpls: [{ name: 'Card 1', ord: 0, qfmt: '{{Front}}', afmt: '{{Back}}' }], css: '' } };
                const decks = { '1': { id: 1, name: 'Default' }, '1400000000001': { id: 1400000000001, name: 'BombDeck' } };
                db.run('INSERT INTO col VALUES (1, ?, ?, ?, 11, 0, 0, 0, ?, ?, ?, ?, ?)', [nowSec, nowSec * 1000, nowSec * 1000, '{}', JSON.stringify(models), JSON.stringify(decks), '{}', '{}']);

                const zip = new window.JSZip();
                zip.file('collection.anki2', db.export());
                db.close();
                zip.file('media', '{}', { compression: 'DEFLATE' });
                const rawZip = await zip.generateAsync({ type: 'uint8array' });

                // Patch ZIP Central Directory & Local File Header uncompressedSize for 'media' to 0x20000001 (512 MB + 1)
                const view = new DataView(rawZip.buffer, rawZip.byteOffset, rawZip.byteLength);
                const target = new TextEncoder().encode('media');
                for (let i = 0; i <= rawZip.length - 46; i++) {
                    const sig = view.getUint32(i, true);
                    if (sig === 0x04034b50) { // LFH
                        const nameLen = view.getUint16(i + 26, true);
                        if (nameLen === 5 && target.every((b, idx) => rawZip[i + 30 + idx] === b)) {
                            view.setUint32(i + 22, 0x20000001, true);
                        }
                    } else if (sig === 0x02014b50) { // CDH
                        const nameLen = view.getUint16(i + 28, true);
                        if (nameLen === 5 && target.every((b, idx) => rawZip[i + 46 + idx] === b)) {
                            view.setUint32(i + 24, 0x20000001, true);
                        }
                    }
                }
                let bin = '';
                for (let i = 0; i < rawZip.length; i++) bin += String.fromCharCode(rawZip[i]);
                return btoa(bin);
            });
            fs.writeFileSync(tmpFile, Buffer.from(b64, 'base64'));

            await page.locator('#btn-open-apkg-paths').click();
            await page.locator('#apkg-paths-file-input').setInputFiles(tmpFile);
            await expect(page.locator('#apkg-paths-feedback')).toBeVisible();
            await expect(page.locator('#apkg-paths-feedback')).toContainText(/too large|512|limit|trop volumineux/i);
        } finally {
            try { fs.unlinkSync(tmpFile); } catch {}
        }

        const unexpected = errors.filter((e) => !/too large|limit|trop volumineux/i.test(e));
        expect(unexpected).toEqual([]);
    });

    test('#4: Guided Tour Step 1 pauses for #pdf-password-dialog without pointer/click deadlock', async ({ page }) => {
        const errors = await openApp(page, { skipTour: true, lang: 'en' });

        await page.locator('#btn-help').click();
        await page.locator('#btn-replay-tour').click();
        await expect(page.locator('#tour-tooltip')).toBeVisible();
        await expect(page.locator('#tour-step-counter')).toHaveText('1 / 5');

        // Simulate #pdf-password-dialog opening while Tour Step 1 is active
        await page.evaluate(() => {
            const dlg = document.getElementById('pdf-password-dialog');
            const fn = document.getElementById('pdf-password-filename');
            if (fn) fn.textContent = 'protected.pdf';
            dlg.showModal();
        });

        // Tour overlay pauses & hides so clicks inside dialog are never intercepted
        await expect(page.locator('#tour-overlay')).toBeHidden();
        await expect(page.locator('#pdf-password-input')).toBeVisible();
        await page.locator('#pdf-password-input').click();
        await page.locator('#pdf-password-input').fill('secret123');
        await expect(page.locator('#pdf-password-input')).toHaveValue('secret123');

        // Close dialog (mimics Cancel button cleanup) and verify tour resumes on Step 1
        await page.evaluate(() => {
            document.getElementById('pdf-password-dialog').close();
        });
        await expect(page.locator('#tour-overlay')).toBeVisible();
        await expect(page.locator('#tour-tooltip')).toBeVisible();
        await expect(page.locator('#tour-step-counter')).toHaveText('1 / 5');

        await page.locator('#btn-tour-skip').click();
        await expect(page.locator('#tour-overlay')).toBeHidden();
        expect(errors).toEqual([]);
    });

    test('#5 & #6: Focus stays on #card-front on Edit, stays in iOS download sheet on export, and Space activates buttons in #annotate-modal', async ({ page }) => {
        const errors = await openApp(page, { lang: 'en' });

        // 1. Add card, paste 1x1 PNG, verify Spacebar activates [data-ann-tool="mask"] in #annotate-modal (#6a)
        await page.locator('#card-front').fill('Focus Q');
        await page.locator('#card-back').fill('Focus A');
        await page.evaluate(() => {
            const b64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
            const bin = atob(b64);
            const bytes = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
            const file = new File([bytes], 'tiny.png', { type: 'image/png' });
            const dt = new DataTransfer();
            dt.items.add(file);
            document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
        });
        await expect(page.locator('#verso-container img')).toHaveCount(1);

        await page.locator('#verso-container .capture-preview-wrap').first().click();
        await expect(page.locator('#annotate-modal')).toBeVisible();

        const maskBtn = page.locator('#annotate-modal [data-ann-tool="mask"]');
        await maskBtn.focus();
        await page.keyboard.press('Space');
        await expect(maskBtn).toHaveClass(/active/);

        await page.locator('#btn-ann-close').click();
        await expect(page.locator('#annotate-modal')).toBeHidden();

        // 2. Queue card, open export modal, click Edit -> focus must stay on #card-front after 2 rAFs (#5)
        await page.locator('#btn-submit').click();
        await expect(page.locator('#apkg-queue-count')).toContainText('1 card');

        await page.locator('#btn-open-export-modal').click();
        await expect(page.locator('#export-apkg-modal')).toBeVisible();
        await page.locator('#apkg-modal-card-list button[title*="Edit"], #apkg-modal-card-list button[title*="Modify"]').first().click();
        await expect(page.locator('#editing-card-banner')).toBeVisible();
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        await expect(page.locator('#card-front')).toBeFocused();

        // Cancel edit & verify iOS download sheet retains focus inside overlay and closes on Escape (#5b & #6b)
        await page.locator('#btn-cancel-edit-card').click();
        await page.evaluate(() => {
            Object.defineProperty(navigator, 'userAgent', { value: 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)', configurable: true });
        });
        await page.locator('#btn-open-export-modal').click();
        await page.locator('#btn-download-apkg').click();
        const sheet = page.locator('#anki-ios-download-sheet');
        await expect(sheet).toBeVisible();
        await expect(page.locator('#export-apkg-modal')).toBeHidden();
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        const focusInsideSheet = await page.evaluate(() => {
            const s = document.getElementById('anki-ios-download-sheet');
            return Boolean(s && s.contains(document.activeElement));
        });
        expect(focusInsideSheet).toBe(true);

        await page.keyboard.press('Escape');
        await expect(sheet).toBeHidden();
        expect(errors).toEqual([]);
    });

    test('#8 & #15a: MathJax ignores $$ and bare \\begin while rendering \\(...\\)/\\[...\\]; i18n.t ignores prototype keys', async ({ page }) => {
        const errors = await openApp(page, { lang: 'en' });

        // $$ ... $$ must NOT activate inside-LaTeX indicator or preview
        await page.locator('#btn-toggle-math').click();
        await page.locator('#card-front').click();
        await page.locator('#card-front').fill('$$ a^2 + b^2 $$');
        await page.locator('#card-front').evaluate((el) => el.setSelectionRange(5, 5));
        await page.locator('#card-front').dispatchEvent('keyup');
        await expect(page.locator('#math-env-status')).toHaveClass(/is-outside/);
        await page.waitForTimeout(350);
        await expect(page.locator('#math-preview-recto-wrapper')).toBeHidden();

        // Bare \begin{matrix} must NOT activate preview
        await page.locator('#card-front').fill('\\begin{pmatrix} 1 \\\\ 2 \\end{pmatrix}');
        await page.waitForTimeout(350);
        await expect(page.locator('#math-preview-recto-wrapper')).toBeHidden();

        // \( ... \) DOES activate both indicator and preview
        await page.locator('#card-front').fill('\\( a^2 + b^2 \\)');
        await page.locator('#card-front').evaluate((el) => el.setSelectionRange(5, 5));
        await page.locator('#card-front').dispatchEvent('keyup');
        await expect(page.locator('#math-env-status')).toHaveClass(/is-inside/);
        await expect(page.locator('#math-preview-recto-wrapper')).toBeVisible();

        // i18n.t must never return inherited Object.prototype properties
        const protoCheck = await page.evaluate(() => ({
            toString: window.AnkiApp.i18n.t('toString'),
            constructor: window.AnkiApp.i18n.t('constructor')
        }));
        expect(protoCheck).toEqual({ toString: 'toString', constructor: 'constructor' });

        expect(errors).toEqual([]);
    });

    test('H1: v18 Field.Config.id decodes signed int64 and omits unsafe >MAX_SAFE_INTEGER IDs', async ({ page }) => {
        const errors = await openApp(page, { lang: 'en' });
        const tmpFile = path.join(os.tmpdir(), `anki_v18_i64_${Date.now()}.apkg`);

        try {
            const b64 = await page.evaluate(async () => {
                const SQL = await window.AnkiApp.exporter.getSqlJs();
                const db = new SQL.Database();
                db.run(`
                    CREATE TABLE col (id integer primary key, crt integer, mod integer, scm integer, ver integer, dty integer, usn integer, ls integer, conf text, models text, decks text, dconf text, tags text);
                    CREATE TABLE notetypes (id integer primary key, name text, mtime_secs integer, usn integer, config blob);
                    CREATE TABLE fields (ntid integer, ord integer, name text, config blob);
                    CREATE TABLE templates (ntid integer, ord integer, name text, config blob);
                    CREATE TABLE decks (id integer primary key, name text, mtime_secs integer, usn integer, common blob, kind blob);
                    CREATE TABLE notes (id integer primary key, guid text, mid integer, mod integer, usn integer, tags text, flds text, sfld text, csum integer, flags integer, data text);
                    CREATE TABLE cards (id integer primary key, nid integer, did integer, ord integer, mod integer, usn integer, type integer, queue integer, due integer, ivl integer, factor integer, reps integer, lapses integer, left integer, odue integer, odid integer, flags integer, data text);
                `);
                db.run(`INSERT INTO col VALUES (1, 1700000000, 1700000000000, 1700000000000, 18, 0, 0, 0, '{}', '{}', '{}', '{}', '{}')`);
                db.run(`INSERT INTO decks VALUES (100, 'Math\x1fAlgebra', 1700000000, 0, X'', X'')`);
                db.run(`INSERT INTO notetypes VALUES (200, 'Basic', 1700000000, 0, ?)`, [new Uint8Array([0x48, 0x01])]);
                // Field 0: id = -1 (signed int64) + prevent_deletion = true
                const fldCfgNeg = new Uint8Array([0x48, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0x01, 0x58, 0x01]);
                // Field 1: id = 7123456789012345678 (> Number.MAX_SAFE_INTEGER)
                const encVarint = (v) => { const o = []; let x = BigInt.asUintN(64, v); while (x >= 0x80n) { o.push(Number((x & 0x7Fn) | 0x80n)); x >>= 7n; } o.push(Number(x)); return o; };
                const fldCfgBig = new Uint8Array([0x48, ...encVarint(7123456789012345678n)]);
                db.run(`INSERT INTO fields VALUES (200, 0, 'Front', ?)`, [fldCfgNeg]);
                db.run(`INSERT INTO fields VALUES (200, 1, 'Back', ?)`, [fldCfgBig]);
                db.run(`INSERT INTO templates VALUES (200, 0, 'Card 1', X'')`);
                db.run(`INSERT INTO notes VALUES (1001, 'abc1234567', 200, 1700000000, 0, '', 'Q\x1fA', 'Q', 123, 0, '')`);
                db.run(`INSERT INTO cards VALUES (2001, 1001, 100, 0, 1700000000, 0, 2, 1, 1700000500, 5, 2500, 3, 0, 1001, 42, 100, 0, '')`);

                const sqliteBytes = db.export();
                db.close();
                const zip = new window.JSZip();
                zip.file('collection.anki21b', sqliteBytes);
                zip.file('media', '{}');
                return await zip.generateAsync({ type: 'base64' });
            });
            fs.writeFileSync(tmpFile, Buffer.from(b64, 'base64'));

            await page.evaluate(() => {
                window.__rebuiltApkg = null;
                window.__origTrigger = window.AnkiApp.exporter.triggerBlobDownload;
                window.AnkiApp.exporter.triggerBlobDownload = (blob) => { window.__rebuiltApkg = blob; };
            });

            await page.locator('#btn-open-apkg-paths').click();
            await page.locator('#apkg-paths-file-input').setInputFiles(tmpFile);
            await expect(page.locator('#btn-apkg-paths-download-all')).toBeEnabled();
            await page.locator('#btn-apkg-paths-download-all').click();
            await page.waitForFunction(() => Boolean(window.__rebuiltApkg));

            const result = await page.evaluate(async () => {
                window.AnkiApp.exporter.triggerBlobDownload = window.__origTrigger;
                const SQL = await window.AnkiApp.exporter.getSqlJs();
                const outZip = await window.JSZip.loadAsync(await window.__rebuiltApkg.arrayBuffer());
                const outDb = new SQL.Database(await outZip.file('collection.anki2').async('uint8array'));
                const modelsJson = outDb.exec('SELECT models FROM col LIMIT 1')[0].values[0][0];
                outDb.close();
                const m = Object.values(JSON.parse(modelsJson))[0];
                return {
                    f0Id: m.flds[0].id,
                    f0PreventDeletion: m.flds[0].preventDeletion,
                    f1HasId: Object.prototype.hasOwnProperty.call(m.flds[1], 'id'),
                    f1Id: m.flds[1].id,
                    originalStockKind: m.originalStockKind
                };
            });

            expect(result.f0Id).toBe(-1);
            expect(result.f0PreventDeletion).toBe(true);
            expect(result.f1HasId).toBe(false);
            expect(result.originalStockKind).toBe(1);
        } finally {
            try { fs.unlinkSync(tmpFile); } catch {}
        }

        expect(errors).toEqual([]);
    });

    test('H2: Multi-frame Zstd 512MB window bomb is rejected cleanly before fzstd allocation', async ({ page }) => {
        const errors = await openApp(page, { lang: 'en' });
        const tmpFile = path.join(os.tmpdir(), `anki_zstd_win_bomb_${Date.now()}.apkg`);

        try {
            const b64 = await page.evaluate(async () => {
                await window.__ANKI_ENSURE_APKG_LIBS__();
                // 6 concatenated 10-byte frames, each declaring a 512 MB window (wd = 0x98)
                const oneFrame = new Uint8Array([0x28, 0xB5, 0x2F, 0xFD, 0x00, 0x98, 0x09, 0x00, 0x00, 0x41]);
                const combined = new Uint8Array(oneFrame.length * 6);
                for (let i = 0; i < 6; i++) combined.set(oneFrame, i * oneFrame.length);
                const zip = new window.JSZip();
                zip.file('collection.anki21b', combined, { compression: 'STORE' });
                zip.file('media', '{}');
                return await zip.generateAsync({ type: 'base64' });
            });
            fs.writeFileSync(tmpFile, Buffer.from(b64, 'base64'));

            await page.locator('#btn-open-apkg-paths').click();
            await page.locator('#apkg-paths-file-input').setInputFiles(tmpFile);
            await expect(page.locator('#apkg-paths-feedback')).toBeVisible();
            await expect(page.locator('#apkg-paths-feedback')).toContainText(/too large|512|limit|trop volumineux/i);
        } finally {
            try { fs.unlinkSync(tmpFile); } catch {}
        }

        const unexpected = errors.filter((e) => !/too large|limit|trop volumineux/i.test(e));
        expect(unexpected).toEqual([]);
    });

    test('H3: Stale PDF switchToTab finishing late does not destroy the active tab pdfDoc', async ({ page }) => {
        const errors = await openApp(page, { lang: 'en' });

        const res = await page.evaluate(async () => {
            function makeValidPdf(label) {
                const stream = `BT /F1 12 Tf 50 700 Td (${label}) Tj ET`;
                const objs = [
                    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
                    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
                    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R >>\nendobj\n',
                    `4 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj\n`
                ];
                let pdf = '%PDF-1.4\n';
                const offs = [0];
                for (const o of objs) { offs.push(pdf.length); pdf += o; }
                const xref = pdf.length;
                pdf += `xref\n0 5\n0000000000 65535 f \n`;
                for (let i = 1; i < offs.length; i++) pdf += `${String(offs[i]).padStart(10, '0')} 00000 n \n`;
                pdf += `trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
                return new File([new TextEncoder().encode(pdf)], `${label}.pdf`, { type: 'application/pdf' });
            }

            await window.AnkiApp.pdf.openPdfFiles([makeValidPdf('TabA'), makeValidPdf('TabB'), makeValidPdf('TabC')]);
            const [tA, tB, tC] = window.AnkiApp.state.pdfTabs;
            tA.fileSize = 25 * 1024 * 1024;
            tB.fileSize = 25 * 1024 * 1024;
            tC.fileSize = 25 * 1024 * 1024;

            await window.AnkiApp.pdf.switchToTab(tB.id);
            await new Promise((r) => setTimeout(r, 50));
            const realPage1 = await tB.pdfDoc.getPage(1);
            tB.pageMetrics = null;
            tB.pdfDoc.getPage = async () => {
                await new Promise((r) => setTimeout(r, 150));
                return realPage1;
            };

            const pB = window.AnkiApp.pdf.switchToTab(tB.id);
            await new Promise((r) => setTimeout(r, 20));
            const pC = window.AnkiApp.pdf.switchToTab(tC.id);
            await pC;
            const cDocBefore = Boolean(tC.pdfDoc);
            await pB;
            await new Promise((r) => setTimeout(r, 40));
            return {
                activeMatchesC: window.AnkiApp.state.activePdfTabId === tC.id,
                cDocBefore,
                cDocAfter: Boolean(tC.pdfDoc)
            };
        });

        expect(res).toEqual({ activeMatchesC: true, cDocBefore: true, cDocAfter: true });
        expect(errors).toEqual([]);
    });

    test('H4: Opening #tutorial-modal during the 450ms tour startup window keeps #tour-overlay hidden until closed', async ({ page }) => {
        const errors = await openApp(page, { skipTour: true, lang: 'en' });
        await page.evaluate(() => {
            try { localStorage.removeItem('anki_creator_tour_seen_v1'); } catch {}
        });
        await page.goto('/?tour=1&lang=en', { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => Boolean(window.AnkiApp?.tour && window.AnkiApp?.ui));
        await page.locator('#btn-help').click();
        await expect(page.locator('#tutorial-modal')).toBeVisible();

        // Wait past the 450ms startup timer
        await page.waitForTimeout(700);
        await expect(page.locator('#tour-overlay')).toBeHidden();
        const tourActive = await page.evaluate(() => Boolean(window.AnkiApp.tour?.isActive?.()));
        expect(tourActive).toBe(true);

        // Close #tutorial-modal -> tour should resume cleanly
        await page.locator('#btn-close-modal').click();
        await expect(page.locator('#tutorial-modal')).toBeHidden();
        await expect(page.locator('#tour-overlay')).toBeVisible();
        await expect(page.locator('#tour-tooltip')).toBeVisible();
        await page.locator('#btn-tour-skip').click();
        expect(errors).toEqual([]);
    });

    test('M1 & M2: Replacing #anki-ios-download-sheet keeps Escape working; closing over open modal restores focus into modal', async ({ page }) => {
        const errors = await openApp(page, { lang: 'en' });

        // M1: Replace sheet within 1500ms after clicking download link on Sheet 1
        const m1 = await page.evaluate(async () => {
            Object.defineProperty(navigator, 'userAgent', { value: 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)', configurable: true });
            window.AnkiApp.exporter.triggerBlobDownload(new Blob(['one'], { type: 'application/octet-stream' }), 'sheet1.apkg');
            await new Promise((r) => setTimeout(r, 30));
            const link1 = document.querySelector('#anki-ios-download-sheet a[download]');
            link1.addEventListener('click', (e) => e.preventDefault());
            link1.click();

            await new Promise((r) => setTimeout(r, 150));
            window.AnkiApp.exporter.triggerBlobDownload(new Blob(['two'], { type: 'application/octet-stream' }), 'sheet2.apkg');
            await new Promise((r) => setTimeout(r, 1550));
            const sheet2AliveAfterTimer = Boolean(document.getElementById('anki-ios-download-sheet'));
            document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
            await new Promise((r) => setTimeout(r, 50));
            const sheet2ClosedByEsc = !document.getElementById('anki-ios-download-sheet');
            return { sheet2AliveAfterTimer, sheet2ClosedByEsc };
        });
        expect(m1).toEqual({ sheet2AliveAfterTimer: true, sheet2ClosedByEsc: true });

        // M2: Single-deck download sheet over open #export-apkg-modal restores focus inside #export-apkg-modal on Escape
        await page.locator('#card-front').fill('Deck 1 Q');
        await page.locator('#card-back').fill('Deck 1 A');
        await page.locator('#btn-submit').click();
        await page.evaluate(() => window.AnkiApp.exporter.setPathSegments(['Course', 'Physics']));
        await page.locator('#card-front').fill('Deck 2 Q');
        await page.locator('#card-back').fill('Deck 2 A');
        await page.locator('#btn-submit').click();

        await page.locator('#btn-open-export-modal').click();
        await expect(page.locator('#export-apkg-modal')).toBeVisible();
        await page.locator('#apkg-modal-card-list button:has-text(".apkg")').first().click();
        await expect(page.locator('#anki-ios-download-sheet')).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(page.locator('#anki-ios-download-sheet')).toBeHidden();
        await expect(page.locator('#export-apkg-modal')).toBeVisible();
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        const focusInsideExport = await page.evaluate(() => {
            const m = document.getElementById('export-apkg-modal');
            return Boolean(m && m.contains(document.activeElement));
        });
        expect(focusInsideExport).toBe(true);
        await page.locator('#btn-close-export-modal').click();
        expect(errors).toEqual([]);
    });

    test('M3: config.applyConfig updates #deck-name (deckHiddenInput) and round-trips decks.lastDeck', async ({ page }) => {
        const errors = await openApp(page, { lang: 'en' });

        const res = await page.evaluate(() => {
            window.AnkiApp.dom.deckHiddenInput.value = 'Old::Deck';
            window.AnkiApp.dom.deckSearchInput.value = 'Deck';
            window.AnkiApp.config.applyConfig({
                format: 'ankicreator-config',
                schemaVersion: 1,
                settings: { language: 'en', appMode: 'direct' },
                decks: { lastDeck: 'Imported::Physics' }
            });
            return {
                hiddenVal: window.AnkiApp.dom.deckHiddenInput.value,
                searchVal: window.AnkiApp.dom.deckSearchInput.value,
                searchTitle: window.AnkiApp.dom.deckSearchInput.title,
                exportedLastDeck: window.AnkiApp.config.buildConfig().decks.lastDeck
            };
        });

        expect(res).toEqual({
            hiddenVal: 'Imported::Physics',
            searchVal: 'Physics',
            searchTitle: 'Imported::Physics',
            exportedLastDeck: 'Imported::Physics'
        });
        expect(errors).toEqual([]);
    });

    test('M4: LaTeX neutralization strips %\\n split dangerous macros while keeping literal prose % intact', async ({ page }) => {
        const errors = await openApp(page, { lang: 'en' });

        const res = await page.evaluate(() => ({
            splitHref: window.AnkiApp.utils.formatTextHtml('\\( \\hre%\nf{javascript:alert(1)}{x} \\)'),
            csname: window.AnkiApp.utils.formatTextHtml('\\( \\csname href\\endcsname{javascript:alert(1)}{x} \\)'),
            prosePercent: window.AnkiApp.utils.formatTextHtml('50% off\nnext line'),
            evenSlash: window.AnkiApp.utils.formatTextHtml('\\\\ class'),
            datasetWord: window.AnkiApp.utils.formatTextHtml('\\dataset')
        }));

        expect(res.splitHref).not.toContain('\\hre');
        expect(res.csname).not.toContain('\\csname');
        expect(res.prosePercent).toBe('50% off<br>next line');
        expect(res.evenSlash).toBe('\\\\ class');
        expect(res.datasetWord).toBe('\\dataset');
        expect(errors).toEqual([]);
    });

    test('M5, M7 & L2: Config aria-expanded/flex sync, held Space repeat prevention, and ghost mask rejection', async ({ page }) => {
        const errors = await openApp(page, { lang: 'en' });

        // M5: Tour Step 2 collapsing #config-content syncs aria-expanded & flex
        await page.evaluate(async () => {
            const btn = document.getElementById('btn-toggle-config');
            const content = document.getElementById('config-content');
            if (content.classList.contains('hidden')) btn.click();
            await window.AnkiApp.tour.start(1);
        });
        await expect(page.locator('#config-content')).toBeHidden();
        await expect(page.locator('#btn-toggle-config')).toHaveAttribute('aria-expanded', 'false');
        const hasFlexWhileHidden = await page.evaluate(() => document.getElementById('config-content').classList.contains('flex'));
        expect(hasFlexWhileHidden).toBe(false);
        await page.evaluate(() => window.AnkiApp.tour.stop());

        // Collapse via button, then startNewDeck() must sync aria-expanded="true"
        await page.evaluate(() => {
            const btn = document.getElementById('btn-toggle-config');
            const content = document.getElementById('config-content');
            if (!content.classList.contains('hidden')) btn.click();
            window.AnkiApp.exporter.startNewDeck();
        });
        await expect(page.locator('#config-content')).toBeVisible();
        await expect(page.locator('#btn-toggle-config')).toHaveAttribute('aria-expanded', 'true');

        // M7 & L2: Held Space repeat on #ann-canvas is prevented; 50x0.5px mask drag is discarded
        const annRes = await page.evaluate(async () => {
            const c = document.createElement('canvas');
            c.width = 400;
            c.height = 300;
            c.getContext('2d').fillStyle = '#fff';
            c.getContext('2d').fillRect(0, 0, 400, 300);
            window.AnkiApp.editor.addCaptureDataUrl(c.toDataURL('image/png'), { width: 400, height: 300 });
            const cap = window.AnkiApp.state.captures.verso[0];
            window.AnkiApp.annotator.open(cap.id, 'verso');
            await new Promise((r) => setTimeout(r, 150));

            const canvas = document.getElementById('ann-canvas');
            const sp1 = new KeyboardEvent('keydown', { key: ' ', code: 'Space', repeat: false, bubbles: true, cancelable: true });
            canvas.dispatchEvent(sp1);
            const spRepeat = new KeyboardEvent('keydown', { key: ' ', code: 'Space', repeat: true, bubbles: true, cancelable: true });
            canvas.dispatchEvent(spRepeat);
            document.dispatchEvent(new KeyboardEvent('keyup', { key: ' ', code: 'Space', bubbles: true }));

            document.querySelector('[data-ann-tool="mask"]').click();
            const r = canvas.getBoundingClientRect();
            canvas.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, isPrimary: true, button: 0, pointerType: 'mouse', clientX: r.left + 40, clientY: r.top + 40, bubbles: true }));
            canvas.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, isPrimary: true, button: 0, pointerType: 'mouse', clientX: r.left + 90, clientY: r.top + 40.5, bubbles: true }));
            canvas.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, isPrimary: true, button: 0, pointerType: 'mouse', clientX: r.left + 90, clientY: r.top + 40.5, bubbles: true }));
            const splitVisible = !document.getElementById('btn-ann-save-split').classList.contains('hidden');
            const clearDisabled = document.getElementById('btn-ann-clear').disabled;
            document.getElementById('btn-ann-close').click();
            return { sp1Prevented: sp1.defaultPrevented, spRepeatPrevented: spRepeat.defaultPrevented, splitVisible, clearDisabled };
        });

        expect(annRes).toEqual({ sp1Prevented: true, spRepeatPrevented: true, splitVisible: false, clearDisabled: true });
        expect(errors).toEqual([]);
    });
});
