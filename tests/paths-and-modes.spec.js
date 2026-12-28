const path = require('path');
const fs = require('fs');
const os = require('os');
const { test, expect } = require('@playwright/test');
const { openApp, readDownloadBuffer } = require('./helpers');

test.describe('Paths merger, Anki/apkg modes & config export', () => {
    test('.apkg Paths editor imports two real .apkg files, applies batch prefix, and merges into 1 Super .apkg', async ({ page }) => {
        const errors = await openApp(page);

        const tmp1 = path.join(os.tmpdir(), `anki_test_a_${Date.now()}.apkg`);
        const tmp2 = path.join(os.tmpdir(), `anki_test_b_${Date.now()}.apkg`);

        const exportOneCard = async (front, back, outPath) => {
            await page.locator('#card-front').fill(front);
            await page.locator('#card-back').fill(back);
            await page.locator('#btn-submit').click();
            await page.locator('#btn-open-export-modal').click();
            const dlPromise = page.waitForEvent('download');
            await page.locator('#btn-download-apkg').click();
            const dl = await dlPromise;
            await dl.saveAs(outPath);
            if (await page.locator('#export-apkg-modal').isVisible()) {
                await page.locator('#btn-close-export-modal').click();
            }
        };

        try {
            // Generate two real .apkg files in different decks
            await exportOneCard('Eigenvalue definition', 'Av = lambda v', tmp1);
            await page.locator('#apkg-favorites-config button', { hasText: 'Sciences' }).first().click();
            await exportOneCard('Ohm law', 'U = R I', tmp2);

            // Open Paths editor and import both .apkg files
            await page.locator('#btn-open-apkg-paths').click();
            await expect(page.locator('#apkg-paths-modal')).toBeVisible();

            await page.locator('#apkg-paths-file-input').setInputFiles([tmp1, tmp2]);
            await expect(page.locator('#apkg-paths-workspace')).toBeVisible();
            await expect(page.locator('#apkg-paths-list')).not.toBeEmpty();

            // Apply a batch parent prefix
            await page.locator('#btn-apkg-tab-prefix').click();
            await page.locator('#apkg-batch-prefix').fill('University');
            await page.locator('#btn-apkg-batch-prefix').click();
            await expect(page.locator('#apkg-paths-list')).toContainText('University');

            // Merge both into 1 Super .apkg and verify valid ZIP download
            const mergeBtn = page.locator('#btn-apkg-paths-merge');
            await expect(mergeBtn).toBeVisible();
            await expect(mergeBtn).toBeEnabled();
            const mergeDownloadPromise = page.waitForEvent('download');
            await mergeBtn.click();
            const merged = await mergeDownloadPromise;
            expect(merged.suggestedFilename()).toMatch(/\.apkg$/i);
            const buf = await readDownloadBuffer(merged);
            expect(buf.length).toBeGreaterThan(1024);
            expect(buf[0]).toBe(0x50);
            expect(buf[1]).toBe(0x4b);
        } finally {
            for (const f of [tmp1, tmp2]) {
                try { fs.unlinkSync(f); } catch {}
            }
        }

        expect(errors).toEqual([]);
    });

    test('Mode switcher in Settings toggles between .apkg and Anki Direct Sync with clean header & status popover', async ({ page }) => {
        const errors = await openApp(page, { allowNetworkErrors: true });

        // Mode switcher lives in Settings, not in #app-header
        await expect(page.locator('#app-header #mode-switcher')).toHaveCount(0);
        await expect(page.locator('#btn-open-apkg-paths')).toBeVisible();
        await expect(page.locator('#status-pill')).toBeHidden();
        await expect(page.locator('#btn-sync-decks')).toBeHidden();

        // Switch to Anki Direct mode via Settings
        await page.locator('#btn-settings').click();
        await expect(page.locator('#settings-modal #mode-switcher')).toBeVisible();
        await page.locator('#btn-mode-direct').click();
        await page.locator('#btn-close-settings-modal').click();

        await expect(page.locator('#deck-picker-wrapper')).toBeVisible();
        await expect(page.locator('#apkg-path-config-wrapper')).toBeHidden();
        await expect(page.locator('#btn-open-apkg-paths')).toBeHidden();
        await expect(page.locator('#status-pill')).toBeVisible();
        await expect(page.locator('#btn-sync-decks')).toBeVisible();

        // Open AnkiConnect status popover
        await page.locator('#status-pill').click();
        await expect(page.locator('#status-popover')).toBeVisible();
        await page.locator('#btn-close-status-popover').click();
        await expect(page.locator('#status-popover')).toBeHidden();

        // Switch back to .apkg mode via Settings
        await page.locator('#btn-settings').click();
        await page.locator('#btn-mode-apkg').click();
        await page.locator('#btn-close-settings-modal').click();
        await expect(page.locator('#apkg-path-config-wrapper')).toBeVisible();
        await expect(page.locator('#btn-open-apkg-paths')).toBeVisible();

        expect(errors).toEqual([]);
    });

    test('Config export downloads a valid JSON backup from the Settings modal', async ({ page }) => {
        const errors = await openApp(page);

        await page.locator('#btn-settings').click();
        await expect(page.locator('#settings-modal')).toBeVisible();
        await page.locator('#settings-tab-sync').click();

        const downloadPromise = page.waitForEvent('download');
        await page.locator('#btn-export-config').click();
        const download = await downloadPromise;
        expect(download.suggestedFilename()).toMatch(/\.json$/i);

        const buf = await readDownloadBuffer(download);
        const parsed = JSON.parse(buf.toString('utf8'));
        expect(parsed).toBeTruthy();
        expect(typeof parsed).toBe('object');
        expect(parsed.settings.tagsOpen).toBe(false);

        await page.locator('#btn-close-settings-modal').click();
        expect(errors).toEqual([]);
    });

    test('.apkg Paths find & replace, single download & clear workspace', async ({ page }) => {
        const errors = await openApp(page);
        const tmpFile = path.join(os.tmpdir(), `anki_fr_${Date.now()}.apkg`);

        try {
            await page.locator('#card-front').fill('Matrix rank');
            await page.locator('#card-back').fill('Dimension of column space');
            await page.locator('#btn-submit').click();
            await page.locator('#btn-open-export-modal').click();
            const dlPromise = page.waitForEvent('download');
            await page.locator('#btn-download-apkg').click();
            await (await dlPromise).saveAs(tmpFile);
            if (await page.locator('#export-apkg-modal').isVisible()) {
                await page.locator('#btn-close-export-modal').click();
            }

            await page.locator('#btn-open-apkg-paths').click();
            await page.locator('#apkg-paths-file-input').setInputFiles(tmpFile);
            await expect(page.locator('#apkg-paths-workspace')).toBeVisible();

            // Batch find & replace deck segment
            await page.locator('#btn-apkg-tab-replace').click();
            await page.locator('#apkg-batch-find').fill('Course');
            await page.locator('#apkg-batch-replace').fill('Prepa');
            await page.locator('#btn-apkg-batch-replace').click();
            await expect(page.locator('#apkg-paths-list')).toContainText('Prepa');

            // Download edited file
            const dl2Promise = page.waitForEvent('download');
            await page.locator('#btn-apkg-paths-download-all').click();
            const dl2 = await dl2Promise;
            expect(dl2.suggestedFilename()).toMatch(/\.(apkg|zip)$/i);

            // Clear workspace
            await page.locator('#btn-apkg-paths-clear').click();
            await expect(page.locator('#apkg-paths-workspace')).toBeHidden();
        } finally {
            try { fs.unlinkSync(tmpFile); } catch {}
        }

        expect(errors).toEqual([]);
    });

    test('Config JSON round-trip: export, reset & import restores theme and custom shortcut', async ({ page }) => {
        const errors = await openApp(page, { theme: 'forest' });
        const tmpCfg = path.join(os.tmpdir(), `anki_cfg_${Date.now()}.json`);

        try {
            // Switch to scrapbook & add custom chip
            await page.evaluate(() => window.AnkiApp.themes.applyTheme('scrapbook'));
            await page.locator('#recto-prefixes-bar .prefix-customize-btn').click();
            await page.locator('#btn-shortcuts-add').click();
            const lastRow = page.locator('#recto-shortcuts-list .shortcut-editor-row').last();
            await lastRow.locator('.shortcut-label-input').fill('Lem');
            await lastRow.locator('.shortcut-text-input').fill('Lemma:\n');
            await page.locator('#btn-shortcuts-save').click();

            // Export config JSON
            await page.locator('#btn-settings').click();
            await page.locator('#settings-tab-sync').click();
            const dlPromise = page.waitForEvent('download');
            await page.locator('#btn-export-config').click();
            const dl = await dlPromise;
            await dl.saveAs(tmpCfg);

            // Reset theme & shortcuts
            await page.evaluate(() => window.AnkiApp.themes.applyTheme('forest'));
            await expect(page.locator('html')).toHaveAttribute('data-theme', 'forest');
            await page.locator('#btn-close-settings-modal').click();
            await page.locator('#recto-prefixes-bar .prefix-customize-btn').click();
            page.once('dialog', (d) => d.accept());
            await page.locator('#btn-shortcuts-reset').click();
            await page.locator('#btn-shortcuts-save').click();
            const moreBtn = page.locator('#btn-prefixes-more');
            if (await moreBtn.isVisible() && await moreBtn.getAttribute('aria-expanded') === 'false') {
                await moreBtn.click();
            }
            await expect(page.locator('#recto-prefixes-bar button.prefix-btn', { hasText: 'Lem' })).toHaveCount(0);

            // Import exported JSON config via hidden #config-import-input
            await page.locator('#btn-settings').click();
            await page.locator('#settings-tab-sync').click();
            await page.locator('#config-import-input').setInputFiles(tmpCfg);
            await expect(page.locator('html')).toHaveAttribute('data-theme', 'scrapbook');
            await page.locator('#btn-close-settings-modal').click();
            if (await moreBtn.isVisible() && await moreBtn.getAttribute('aria-expanded') === 'false') {
                await moreBtn.click();
            }
            await expect(page.locator('#recto-prefixes-bar button.prefix-btn', { hasText: 'Lem' })).toBeVisible();
        } finally {
            try { fs.unlinkSync(tmpCfg); } catch {}
        }

        expect(errors).toEqual([]);
    });

    test('Export bar: Manage / Export label & clickable card count opens the same modal', async ({ page }) => {
        const errors = await openApp(page, { lang: 'en' });

        await expect(page.locator('#btn-open-export-modal')).toHaveText(/Manage \/ Export/);
        await expect(page.locator('#apkg-queue-count')).toBeDisabled();

        // Add one card
        await page.locator('#card-front').fill('Front Q');
        await page.locator('#card-back').fill('Back A');
        await page.locator('#btn-submit').click();

        await expect(page.locator('#apkg-queue-count')).toBeEnabled();
        await page.locator('#apkg-queue-count').click();
        await expect(page.locator('#export-apkg-modal')).toBeVisible();
        await page.locator('#btn-close-export-modal').click();

        // Check French label too
        await page.locator('#btn-settings').click();
        await page.locator('#btn-lang-fr').click();
        await page.locator('#btn-close-settings-modal').click();
        await expect(page.locator('#btn-open-export-modal')).toHaveText(/Gérer \/ Exporter/);

        expect(errors).toEqual([]);
    });

    test('LaTeX indicator can be hidden (keeping dimming), restored via ? menu, and synced/defaulted in config', async ({ page }) => {
        const errors = await openApp(page, { lang: 'en' });

        // Open math keyboard
        await page.locator('#math-kb-header-right').click();
        await expect(page.locator('#math-content')).toBeVisible();
        await expect(page.locator('#math-env-status')).toBeVisible();
        await expect(page.locator('#math-symbols-section')).toHaveClass(/is-outside-math/);

        // Click indicator to show explanation and hide it
        await page.locator('#math-env-status').click();
        await expect(page.locator('#math-env-tip')).toBeVisible();
        await page.locator('#btn-hide-math-env-hint').click();

        await expect(page.locator('#math-env-status')).toBeHidden();
        await expect(page.locator('#math-env-tip')).toBeHidden();
        // Symbol dimming stays active when outside LaTeX
        await expect(page.locator('#math-symbols-section')).toHaveClass(/is-outside-math/);

        // Persists in config JSON
        const cfgWithHidden = await page.evaluate(() => window.AnkiApp.config.buildConfig());
        expect(cfgWithHidden.settings.hideMathEnvHint).toBe(true);

        // Persists across reload (math keyboard stays open from localStorage)
        await page.reload();
        await expect(page.locator('#math-content')).toBeVisible();
        await expect(page.locator('#math-env-status')).toBeHidden();
        await expect(page.locator('#math-env-status')).toHaveClass(/hidden/);
        await expect(page.locator('#math-symbols-section')).toHaveClass(/is-outside-math/);

        // Toggle back on via Settings menu
        await page.locator('#btn-settings').click();
        const toggle = page.locator('#btn-toggle-math-env-hint');
        await expect(toggle).toHaveAttribute('aria-checked', 'false');
        await expect(toggle).toContainText('Hidden');
        await toggle.click();
        await expect(toggle).toHaveAttribute('aria-checked', 'true');
        await expect(toggle).toContainText('Shown');
        await page.locator('#btn-close-settings-modal').click();
        await expect(page.locator('#math-env-status')).toBeVisible();

        // Applying config with hideMathEnvHint: true hides it again
        await page.evaluate((c) => window.AnkiApp.config.applyConfig(c), cfgWithHidden);
        await expect(page.locator('#math-env-status')).toBeHidden();

        // Importing an older/minimal config missing newer fields accepts it & resets missing fields to base defaults
        await page.evaluate(() => {
            window.AnkiApp.editor.setKeepTags(false);
            window.AnkiApp.editor.setSavedTags(['physics']);
            window.AnkiApp.utils.setCaptureQuality('high');
            window.AnkiApp.themes.applyTheme('space');
        });
        await page.evaluate(() => {
            window.AnkiApp.config.applyConfig({
                format: 'ankicreator-config',
                schemaVersion: 1,
                settings: {
                    language: 'en'
                }
            });
        });

        // Re-open math keyboard because missing mathKeyboardOpen defaults to false
        await expect(page.locator('#math-content')).toBeHidden();
        await page.locator('#math-kb-header-right').click();
        await expect(page.locator('#math-content')).toBeVisible();
        await expect(page.locator('#math-env-status')).toBeVisible();
        await expect(page.locator('html')).toHaveAttribute('data-theme', 'forest');
        const afterOldImport = await page.evaluate(() => ({
            hideMathEnvHint: window.AnkiApp.state.hideMathEnvHint,
            keepTags: window.AnkiApp.state.keepTags,
            captureQuality: window.AnkiApp.state.captureQuality,
            savedTags: window.AnkiApp.editor.getSavedTags()
        }));
        expect(afterOldImport).toEqual({
            hideMathEnvHint: false,
            keepTags: true,
            captureQuality: 'standard',
            savedTags: []
        });

        expect(errors).toEqual([]);
    });

    test('Security: MathJax preview neutralizes \\href{javascript:...} links', async ({ page }) => {
        const errors = await openApp(page, { lang: 'en' });

        await page.locator('#card-front').fill('\\(\\href{javascript:alert(1)}{click}\\)');
        await page.waitForTimeout(600);
        await expect(page.locator('#math-preview-recto-wrapper')).toBeVisible();

        const unsafeCount = await page.locator('#math-preview-recto a, #math-preview-recto [href], #math-preview-recto [xlink\\:href]').count();
        expect(unsafeCount).toBe(0);

        expect(errors).toEqual([]);
    });

    test('Security: Clipboard paste rejects image/svg+xml and adds no capture', async ({ page }) => {
        const errors = await openApp(page, { lang: 'en' });

        await page.evaluate(() => {
            const svg = '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>';
            const file = new File([svg], 'bad.svg', { type: 'image/svg+xml' });
            const dt = new DataTransfer();
            dt.items.add(file);
            const ev = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
            document.dispatchEvent(ev);
        });

        await expect(page.locator('#msg-box')).toBeVisible();
        await expect(page.locator('#msg-box')).toContainText(/Unsupported image format/i);
        const capCounts = await page.evaluate(() => ({
            recto: window.AnkiApp.state.captures.recto.length,
            verso: window.AnkiApp.state.captures.verso.length
        }));
        expect(capCounts).toEqual({ recto: 0, verso: 0 });

        expect(errors).toEqual([]);
    });

    test('Security: Merging .apkg files with colliding media name does not corrupt plain card text', async ({ page }) => {
        const errors = await openApp(page, { lang: 'en' });
        const tmp1 = path.join(os.tmpdir(), `anki_col1_${Date.now()}.apkg`);
        const tmp2 = path.join(os.tmpdir(), `anki_col2_${Date.now()}.apkg`);
        const tmpMerged = path.join(os.tmpdir(), `anki_col_merged_${Date.now()}.apkg`);

        try {
            // Create two valid v11 .apkg files in-browser sharing filename "img.png" with distinct bytes
            const makeApkgBase64 = async (deckName, noteHtml, imgByte) => page.evaluate(async ({ deckName, noteHtml, imgByte }) => {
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
                const did = 1400000000000 + imgByte;
                const mid = 1500000000000 + imgByte;
                const decks = { '1': { id: 1, name: 'Default' }, [String(did)]: { id: did, name: deckName } };
                const models = { [String(mid)]: { id: mid, name: 'Basic', type: 0, flds: [{ name: 'Front', ord: 0 }, { name: 'Back', ord: 1 }], tmpls: [{ name: 'Card 1', ord: 0, qfmt: '{{Front}}', afmt: '{{Back}}' }], css: '' } };
                db.run('INSERT INTO col VALUES (1, ?, ?, ?, 11, 0, 0, 0, ?, ?, ?, ?, ?)', [nowSec, nowSec * 1000, nowSec * 1000, '{}', JSON.stringify(models), JSON.stringify(decks), '{}', '{}']);
                db.run('INSERT INTO notes VALUES (?, ?, ?, ?, 0, "", ?, "sfld", 0, 0, "")', [nowSec * 1000 + imgByte, 'guid' + imgByte, mid, nowSec, `${noteHtml}\x1fBack`]);
                db.run('INSERT INTO cards VALUES (?, ?, ?, 0, ?, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, "")', [nowSec * 1000 + imgByte + 1, nowSec * 1000 + imgByte, did, nowSec]);
                const zip = new window.JSZip();
                zip.file('collection.anki2', db.export());
                db.close();
                const fakePng = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, imgByte, imgByte + 1]);
                zip.file('0', fakePng);
                zip.file('media', JSON.stringify({ '0': 'img.png' }));
                return await zip.generateAsync({ type: 'base64' });
            }, { deckName, noteHtml, imgByte });

            fs.writeFileSync(tmp1, Buffer.from(await makeApkgBase64('DeckOne', 'First <img src="img.png">', 1), 'base64'));
            fs.writeFileSync(tmp2, Buffer.from(await makeApkgBase64('DeckTwo', 'Mention img.png literally <img src="img.png">', 2), 'base64'));

            await page.locator('#btn-open-apkg-paths').click();
            await page.locator('#apkg-paths-file-input').setInputFiles([tmp1, tmp2]);
            await expect(page.locator('#btn-apkg-paths-merge')).toBeVisible();

            const dlPromise = page.waitForEvent('download');
            await page.locator('#btn-apkg-paths-merge').click();
            await (await dlPromise).saveAs(tmpMerged);

            const mergedB64 = fs.readFileSync(tmpMerged).toString('base64');
            const deckTwoFlds = await page.evaluate(async (b64) => {
                const zip = await window.JSZip.loadAsync(b64, { base64: true });
                const dbBytes = await zip.file('collection.anki2').async('uint8array');
                const SQL = await window.AnkiApp.exporter.getSqlJs();
                const db = new SQL.Database(dbBytes);
                const res = db.exec('SELECT flds FROM notes');
                db.close();
                return res[0].values.map((r) => String(r[0]));
            }, mergedB64);

            const second = deckTwoFlds.find((f) => f.includes('Mention'));
            expect(second).toBeTruthy();
            expect(second).toContain('Mention img.png literally');
            expect(second).toContain('<img src="m2_img.png">');
        } finally {
            for (const p of [tmp1, tmp2, tmpMerged]) {
                try { fs.unlinkSync(p); } catch {}
            }
        }

        expect(errors).toEqual([]);
    });

    test('Security: JSON config import enforces array length caps', async ({ page }) => {
        const errors = await openApp(page, { lang: 'en' });

        const counts = await page.evaluate(() => {
            const hugeShortcuts = Array.from({ length: 250 }, (_, i) => ({ label: `S${i}`, text: `T${i}` }));
            const hugeMathShortcuts = Array.from({ length: 250 }, (_, i) => ({ label: `M${i}`, snippet: `\\alpha_{${i}}` }));
            const hugeFavorites = Array.from({ length: 600 }, (_, i) => `Course::Deck${i}`);
            const hugeTags = Array.from({ length: 1100 }, (_, i) => `tag${i}`);
            window.AnkiApp.config.applyConfig({
                format: 'ankicreator-config',
                schemaVersion: 1,
                settings: { language: 'en' },
                shortcuts: { recto: hugeShortcuts, math: hugeMathShortcuts },
                decks: { favorites: hugeFavorites },
                tags: { saved: hugeTags }
            });
            return {
                recto: window.AnkiApp.editor.getRectoShortcuts().length,
                math: window.AnkiApp.editor.getMathShortcuts().length,
                favorites: window.AnkiApp.favorites.getAll().length,
                tags: window.AnkiApp.editor.getSavedTags().length
            };
        });

        expect(counts).toEqual({ recto: 200, math: 200, favorites: 500, tags: 1000 });
        expect(errors).toEqual([]);
    });

    test('Security: formatTextHtml strips \\x1f control chars so exported notes keep 2 fields', async ({ page }) => {
        const errors = await openApp(page, { lang: 'en' });

        const formatted = await page.evaluate(() => window.AnkiApp.utils.formatTextHtml('A\x1fB\x00C\nD\tE'));
        expect(formatted).toBe('ABC<br>D\tE');

        await page.locator('#card-front').fill('Front\x1fInjected');
        await page.locator('#card-back').fill('Back\x1fMore');
        await page.locator('#btn-submit').click();

        await page.locator('#btn-open-export-modal').click();
        const dlPromise = page.waitForEvent('download');
        await page.locator('#btn-download-apkg').click();
        const buf = await readDownloadBuffer(await dlPromise);
        const flds = await page.evaluate(async (b64) => {
            const zip = await window.JSZip.loadAsync(b64, { base64: true });
            const dbBytes = await zip.file('collection.anki2').async('uint8array');
            const SQL = await window.AnkiApp.exporter.getSqlJs();
            const db = new SQL.Database(dbBytes);
            const res = db.exec('SELECT flds FROM notes');
            db.close();
            return String(res[0].values[0][0]);
        }, buf.toString('base64'));

        expect(flds.split('\x1f')).toEqual(['FrontInjected', 'BackMore']);
        expect(errors).toEqual([]);
    });

    test('Security: Crafted .apkg with dangerous JSON keys & malformed metadata is handled safely', async ({ page }) => {
        const errors = await openApp(page, { lang: 'en' });
        const tmpBad = path.join(os.tmpdir(), `anki_bad_meta_${Date.now()}.apkg`);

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
                const modelsJson = '{"__proto__":{"polluted":true},"constructor":null,"1500000000001":{"id":1500000000001,"name":"Basic","type":0,"flds":[{"name":"Front","ord":0},{"name":"Back","ord":1}],"tmpls":[{"name":"Card 1","ord":0,"qfmt":"{{Front}}","afmt":"{{Back}}"}],"css":""}}';
                const decksJson = '{"1":{"id":1,"name":"Default"},"1400000000001":{"id":1400000000001,"name":"SafeDeck"},"__proto__":{"polluted":true},"bad":null}';
                db.run('INSERT INTO col VALUES (1, ?, ?, ?, 11, 0, 0, 0, ?, ?, ?, ?, ?)', [nowSec, nowSec * 1000, nowSec * 1000, '{}', modelsJson, decksJson, '[]', '{}']);
                db.run('INSERT INTO notes VALUES (?, "guidbad", 1500000000001, ?, 0, "", "Q\x1fA", "Q", 0, 0, "")', [nowSec * 1000, nowSec]);
                db.run('INSERT INTO cards VALUES (?, ?, 1400000000001, 0, ?, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, "")', [nowSec * 1000 + 1, nowSec * 1000, nowSec]);
                const zip = new window.JSZip();
                zip.file('collection.anki2', db.export());
                db.close();
                zip.file('media', '{"__proto__":"evil.png","constructor":"bad.png"}');
                return await zip.generateAsync({ type: 'base64' });
            });
            fs.writeFileSync(tmpBad, Buffer.from(b64, 'base64'));

            await page.locator('#btn-open-apkg-paths').click();
            await page.locator('#apkg-paths-file-input').setInputFiles(tmpBad);
            await expect(page.locator('#apkg-paths-list')).toContainText('SafeDeck');

            const dlPromise = page.waitForEvent('download');
            await page.locator('#btn-apkg-paths-download-all').click();
            const dlBuf = await readDownloadBuffer(await dlPromise);
            expect(dlBuf.slice(0, 4).toString('binary')).toBe('PK\x03\x04');

            const polluted = await page.evaluate(() => ({}.polluted === true));
            expect(polluted).toBe(false);
        } finally {
            try { fs.unlinkSync(tmpBad); } catch {}
        }

        expect(errors).toEqual([]);
    });

    test('Integrity: Paths rebuild preserves original note.mod and model.mod timestamps', async ({ page }) => {
        const errors = await openApp(page, { lang: 'en' });
        const tmpIn = path.join(os.tmpdir(), `anki_ts_in_${Date.now()}.apkg`);
        const tmpOut = path.join(os.tmpdir(), `anki_ts_out_${Date.now()}.apkg`);
        const origNoteMod = 1600000123;
        const origModelMod = 1599999456;

        try {
            const b64 = await page.evaluate(async ({ origNoteMod, origModelMod }) => {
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
                const models = { '1500000000001': { id: 1500000000001, name: 'Basic', type: 0, mod: origModelMod, flds: [{ name: 'Front', ord: 0 }, { name: 'Back', ord: 1 }], tmpls: [{ name: 'Card 1', ord: 0, qfmt: '{{Front}}', afmt: '{{Back}}' }], css: '' } };
                const decks = { '1': { id: 1, name: 'Default' }, '1400000000001': { id: 1400000000001, name: 'TsDeck' } };
                db.run('INSERT INTO col VALUES (1, ?, ?, ?, 11, 0, 0, 0, ?, ?, ?, ?, ?)', [nowSec, nowSec * 1000, nowSec * 1000, '{}', JSON.stringify(models), JSON.stringify(decks), '{}', '{}']);
                db.run('INSERT INTO notes VALUES (1700000001000, "guidts", 1500000000001, ?, 0, "", "Q\x1fA", "Q", 0, 0, "")', [origNoteMod]);
                db.run('INSERT INTO cards VALUES (1700000001001, 1700000001000, 1400000000001, 0, ?, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, "")', [origNoteMod]);
                const zip = new window.JSZip();
                zip.file('collection.anki2', db.export());
                db.close();
                zip.file('media', '{}');
                return await zip.generateAsync({ type: 'base64' });
            }, { origNoteMod, origModelMod });
            fs.writeFileSync(tmpIn, Buffer.from(b64, 'base64'));

            await page.locator('#btn-open-apkg-paths').click();
            await page.locator('#apkg-paths-file-input').setInputFiles(tmpIn);
            await expect(page.locator('#apkg-paths-list')).toContainText('TsDeck');

            const dlPromise = page.waitForEvent('download');
            await page.locator('#btn-apkg-paths-download-all').click();
            await (await dlPromise).saveAs(tmpOut);

            const mods = await page.evaluate(async (b64) => {
                const zip = await window.JSZip.loadAsync(b64, { base64: true });
                const SQL = await window.AnkiApp.exporter.getSqlJs();
                const db = new SQL.Database(await zip.file('collection.anki2').async('uint8array'));
                const noteMod = db.exec('SELECT mod FROM notes')[0].values[0][0];
                const modelsObj = JSON.parse(String(db.exec('SELECT models FROM col')[0].values[0][0]));
                db.close();
                const firstModel = Object.values(modelsObj)[0];
                return { noteMod, modelMod: firstModel.mod };
            }, fs.readFileSync(tmpOut).toString('base64'));

            expect(mods).toEqual({ noteMod: origNoteMod, modelMod: origModelMod });
        } finally {
            for (const p of [tmpIn, tmpOut]) { try { fs.unlinkSync(p); } catch {} }
        }

        expect(errors).toEqual([]);
    });

    test('Integrity: Single-pass chained (a.png + m2_a.png) and entity-encoded (a&amp;b.png) media renames', async ({ page }) => {
        const errors = await openApp(page, { lang: 'en' });
        const tmp1 = path.join(os.tmpdir(), `anki_ch1_${Date.now()}.apkg`);
        const tmp2 = path.join(os.tmpdir(), `anki_ch2_${Date.now()}.apkg`);
        const tmpOut = path.join(os.tmpdir(), `anki_ch_out_${Date.now()}.apkg`);

        try {
            const makeDeck = async (deckName, flds, mediaEntries) => page.evaluate(async ({ deckName, flds, mediaEntries }) => {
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
                const idOff = deckName.length * 10;
                const did = 1400000000000 + idOff;
                const mid = 1500000000000 + idOff;
                const models = { [String(mid)]: { id: mid, name: 'Basic', type: 0, mod: 1650000000, flds: [{ name: 'Front', ord: 0 }, { name: 'Back', ord: 1 }], tmpls: [{ name: 'Card 1', ord: 0, qfmt: '{{Front}}', afmt: '{{Back}}' }], css: '' } };
                const decks = { '1': { id: 1, name: 'Default' }, [String(did)]: { id: did, name: deckName } };
                db.run('INSERT INTO col VALUES (1, ?, ?, ?, 11, 0, 0, 0, ?, ?, ?, ?, ?)', [nowSec, nowSec * 1000, nowSec * 1000, '{}', JSON.stringify(models), JSON.stringify(decks), '{}', '{}']);
                db.run('INSERT INTO notes VALUES (?, ?, ?, 1650000000, 0, "", ?, "sfld", 0, 0, "")', [nowSec * 1000 + idOff, 'g' + idOff, mid, flds]);
                db.run('INSERT INTO cards VALUES (?, ?, ?, 0, 1650000000, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, "")', [nowSec * 1000 + idOff + 1, nowSec * 1000 + idOff, did]);
                const zip = new window.JSZip();
                zip.file('collection.anki2', db.export());
                db.close();
                const mediaMap = {};
                mediaEntries.forEach((e, idx) => {
                    mediaMap[String(idx)] = e.name;
                    zip.file(String(idx), new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, e.byte]));
                });
                zip.file('media', JSON.stringify(mediaMap));
                return await zip.generateAsync({ type: 'base64' });
            }, { deckName, flds, mediaEntries });

            // Deck 1 owns a.png (byte 1), m2_a.png (byte 2), and a&b.png (byte 3)
            fs.writeFileSync(tmp1, Buffer.from(await makeDeck('D1', 'ONE <img src="a.png"> <img src="m2_a.png"> <img src="a&amp;b.png">\x1fB', [
                { name: 'a.png', byte: 1 },
                { name: 'm2_a.png', byte: 2 },
                { name: 'a&b.png', byte: 3 }
            ]), 'base64'));
            // Deck 2 collides on a.png (byte 11), m2_a.png (byte 12), and a&b.png (byte 13)
            // Single-pass must rename a.png -> m2_2_a.png (NOT chain m2_a.png!), and rewrite entity-encoded a&amp;b.png!
            fs.writeFileSync(tmp2, Buffer.from(await makeDeck('D22', 'TWO <img src="a.png"> <img src=\'m2_a.png\'> <img src="a&amp;b.png">\x1fB', [
                { name: 'a.png', byte: 11 },
                { name: 'm2_a.png', byte: 12 },
                { name: 'a&b.png', byte: 13 }
            ]), 'base64'));

            await page.locator('#btn-open-apkg-paths').click();
            await page.locator('#apkg-paths-file-input').setInputFiles([tmp1, tmp2]);
            const dlPromise = page.waitForEvent('download');
            await page.locator('#btn-apkg-paths-merge').click();
            await (await dlPromise).saveAs(tmpOut);

            const res = await page.evaluate(async (b64) => {
                const zip = await window.JSZip.loadAsync(b64, { base64: true });
                const mediaMap = JSON.parse(await zip.file('media').async('string'));
                const SQL = await window.AnkiApp.exporter.getSqlJs();
                const db = new SQL.Database(await zip.file('collection.anki2').async('uint8array'));
                const flds = db.exec('SELECT flds FROM notes')[0].values.map((r) => String(r[0]));
                db.close();
                return { flds, mediaNames: Object.values(mediaMap) };
            }, fs.readFileSync(tmpOut).toString('base64'));

            const second = res.flds.find((f) => f.startsWith('TWO '));
            expect(second).toContain('<img src="m2_2_a.png">');
            expect(second).toContain("<img src='m2_m2_a.png'>");
            expect(second).toContain('<img src="m2_a&amp;b.png">');
            expect(res.mediaNames).toContain('m2_2_a.png');
            expect(res.mediaNames).toContain('m2_m2_a.png');
            expect(res.mediaNames).toContain('m2_a&b.png');
        } finally {
            for (const p of [tmp1, tmp2, tmpOut]) { try { fs.unlinkSync(p); } catch {} }
        }

        expect(errors).toEqual([]);
    });

    test('Integrity: Truncated JSON media map fails closed while empty text-only deck succeeds', async ({ page }) => {
        const errors = await openApp(page, { lang: 'en' });
        const tmpBad = path.join(os.tmpdir(), `anki_trunc_media_${Date.now()}.apkg`);
        const tmpEmpty = path.join(os.tmpdir(), `anki_empty_media_${Date.now()}.apkg`);

        try {
            const makeWithMedia = async (mediaStr) => page.evaluate(async (mediaStr) => {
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
                const models = { '1500000000001': { id: 1500000000001, name: 'Basic', type: 0, mod: 1650000000, flds: [{ name: 'Front', ord: 0 }, { name: 'Back', ord: 1 }], tmpls: [{ name: 'Card 1', ord: 0, qfmt: '{{Front}}', afmt: '{{Back}}' }], css: '' } };
                const decks = { '1': { id: 1, name: 'Default' }, '1400000000001': { id: 1400000000001, name: 'TextOnlyDeck' } };
                db.run('INSERT INTO col VALUES (1, ?, ?, ?, 11, 0, 0, 0, ?, ?, ?, ?, ?)', [nowSec, nowSec * 1000, nowSec * 1000, '{}', JSON.stringify(models), JSON.stringify(decks), '{}', '{}']);
                db.run('INSERT INTO notes VALUES (1700000001000, "gt1", 1500000000001, 1650000000, 0, "", "Q\x1fA", "Q", 0, 0, "")');
                db.run('INSERT INTO cards VALUES (1700000001001, 1700000001000, 1400000000001, 0, 1650000000, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, "")');
                const zip = new window.JSZip();
                zip.file('collection.anki2', db.export());
                db.close();
                zip.file('media', mediaStr);
                return await zip.generateAsync({ type: 'base64' });
            }, mediaStr);

            fs.writeFileSync(tmpBad, Buffer.from(await makeWithMedia('{"0":"broken.png"'), 'base64'));
            fs.writeFileSync(tmpEmpty, Buffer.from(await makeWithMedia(''), 'base64'));

            await page.locator('#btn-open-apkg-paths').click();
            await page.locator('#apkg-paths-file-input').setInputFiles(tmpBad);
            await expect(page.locator('#apkg-paths-feedback')).toBeVisible();
            await expect(page.locator('#apkg-paths-feedback')).toContainText(/Damaged or invalid media map/i);

            // Empty 0-byte media on text-only deck succeeds
            await page.locator('#apkg-paths-file-input').setInputFiles(tmpEmpty);
            await expect(page.locator('#apkg-paths-list')).toContainText('TextOnlyDeck');
        } finally {
            for (const p of [tmpBad, tmpEmpty]) { try { fs.unlinkSync(p); } catch {} }
        }

        // Only allow the expected console.error from the intentionally corrupt test archive
        const unexpectedErrors = errors.filter((e) => !/Damaged or invalid media map/i.test(e));
        expect(unexpectedErrors).toEqual([]);
    });

    test('Security: MathJax macro neutralization preserves \\\\ class & \\dataset while blocking \\href/\\style/\\require', async ({ page }) => {
        const errors = await openApp(page, { lang: 'en' });

        const out = await page.evaluate(() => window.AnkiApp.utils.formatTextHtml(
            '\\(\\href{javascript:alert(1)}{x} \\style{background:url(x)}{y} \\require{html} \\\\ class \\dataset \\required\\)'
        ));
        expect(out).not.toContain('\\href');
        expect(out).not.toContain('\\style');
        expect(out).not.toMatch(/\\require(?![a-zA-Z])/);
        expect(out).toContain('href{javascript:alert(1)}');
        expect(out).toContain('style{background:url(x)}');
        expect(out).toContain('require{html}');
        expect(out).toContain('\\\\ class');
        expect(out).toContain('\\dataset');
        expect(out).toContain('\\required');

        // Confirm \require{html} triggers no 404 or unsafe links in live preview
        await page.locator('#card-front').fill('\\(\\require{html}\\href{javascript:alert(1)}{x}\\)');
        await page.waitForTimeout(550);
        const unsafeCount = await page.locator('#math-preview-recto a, #math-preview-recto [href]').count();
        expect(unsafeCount).toBe(0);

        expect(errors).toEqual([]);
    });

    test('Undo isolation while editing a queued card + stable exported GUID & fixed model mod', async ({ page }) => {
        const errors = await openApp(page, { lang: 'en' });

        // Queue card 1 (adds an export_add undo entry in new-card scope)
        await page.locator('#card-front').fill('First Q');
        await page.locator('#card-back').fill('First A');
        await page.locator('#btn-submit').click();
        await expect(page.locator('#btn-undo')).toBeEnabled();

        // Open card 1 for editing — Undo must be disabled in edit scope initially!
        await page.locator('#btn-open-export-modal').click();
        await page.locator('#apkg-modal-card-list button[title*="Edit"], #apkg-modal-card-list button[title*="Modify"]').first().click();
        await expect(page.locator('#editing-card-banner')).toBeVisible();
        await expect(page.locator('#btn-undo')).toBeDisabled();

        // Save edit (unchanged) — cancels/completes edit and returns to new-card scope where export_add Undo is still intact
        await page.locator('#btn-submit').click();
        await expect(page.locator('#editing-card-banner')).toBeHidden();
        await expect(page.locator('#btn-undo')).toBeEnabled();

        // Export twice and verify GUID & model.mod are identical & fixed at 1700000000
        const exportOnce = async () => {
            await page.locator('#btn-open-export-modal').click();
            const dlPromise = page.waitForEvent('download');
            await page.locator('#btn-download-apkg').click();
            const buf = await readDownloadBuffer(await dlPromise);
            return page.evaluate(async (b64) => {
                const zip = await window.JSZip.loadAsync(b64, { base64: true });
                const SQL = await window.AnkiApp.exporter.getSqlJs();
                const db = new SQL.Database(await zip.file('collection.anki2').async('uint8array'));
                const guid = String(db.exec('SELECT guid FROM notes')[0].values[0][0]);
                const modelsObj = JSON.parse(String(db.exec('SELECT models FROM col')[0].values[0][0]));
                db.close();
                return { guid, modelMod: Object.values(modelsObj)[0].mod };
            }, buf.toString('base64'));
        };

        const exp1 = await exportOnce();
        const exp2 = await exportOnce();
        expect(exp1.guid).toBe(exp2.guid);
        expect(exp1.modelMod).toBe(1700000000);
        expect(exp2.modelMod).toBe(1700000000);

        expect(errors).toEqual([]);
    });
});
