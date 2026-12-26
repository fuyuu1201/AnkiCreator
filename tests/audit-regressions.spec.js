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

        await page.goto('/?lang=en');
        await page.locator('#btn-submit').waitFor({ state: 'visible' });

        // exporter.init() and apkgPaths.init() must both have executed
        await expect(page.locator('#btn-open-apkg-paths')).toBeEnabled();
        await page.locator('#btn-open-apkg-paths').click();
        await expect(page.locator('#apkg-paths-modal')).toBeVisible();
        await page.locator('#btn-close-apkg-paths').click();
        await expect(page.locator('#apkg-paths-modal')).toBeHidden();

        await page.locator('#btn-mode-direct').click();
        await expect(page.locator('#deck-picker-wrapper')).toBeVisible();
        await page.locator('#btn-mode-apkg').click();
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
            await expect(pageB.locator('#apkg-queue-count')).toContainText('0 card');

            // Wait for BroadcastChannel update in Tab A
            await expect(pageA.locator('#apkg-queue-count')).toContainText('0 card');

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
        await expect(page.locator('#tour-step-counter')).toHaveText('1 / 8');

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
        await expect(page.locator('#tour-step-counter')).toHaveText('1 / 8');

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
});
