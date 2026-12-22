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

    test('Mode switcher toggles between .apkg and Anki Direct Sync with status popover', async ({ page }) => {
        const errors = await openApp(page, { allowNetworkErrors: true });

        // Switch to Anki Direct mode
        await page.locator('#btn-mode-direct').click();
        await expect(page.locator('#deck-picker-wrapper')).toBeVisible();
        await expect(page.locator('#apkg-path-config-wrapper')).toBeHidden();

        // Open AnkiConnect status popover
        await page.locator('#status-pill').click();
        await expect(page.locator('#status-popover')).toBeVisible();
        await page.locator('#btn-close-status-popover').click();
        await expect(page.locator('#status-popover')).toBeHidden();

        // Switch back to .apkg mode
        await page.locator('#btn-mode-apkg').click();
        await expect(page.locator('#apkg-path-config-wrapper')).toBeVisible();

        expect(errors).toEqual([]);
    });

    test('Config export downloads a valid JSON backup from the Help modal', async ({ page }) => {
        const errors = await openApp(page);

        await page.locator('#btn-help').click();
        await expect(page.locator('#tutorial-modal')).toBeVisible();

        const downloadPromise = page.waitForEvent('download');
        await page.locator('#btn-export-config').click();
        const download = await downloadPromise;
        expect(download.suggestedFilename()).toMatch(/\.json$/i);

        const buf = await readDownloadBuffer(download);
        const parsed = JSON.parse(buf.toString('utf8'));
        expect(parsed).toBeTruthy();
        expect(typeof parsed).toBe('object');

        await page.locator('#btn-close-modal').click();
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
            await page.locator('#btn-help').click();
            const dlPromise = page.waitForEvent('download');
            await page.locator('#btn-export-config').click();
            const dl = await dlPromise;
            await dl.saveAs(tmpCfg);

            // Reset theme & shortcuts
            await page.evaluate(() => window.AnkiApp.themes.applyTheme('forest'));
            await expect(page.locator('html')).toHaveAttribute('data-theme', 'forest');
            await page.locator('#btn-close-modal').click();
            await page.locator('#recto-prefixes-bar .prefix-customize-btn').click();
            page.once('dialog', (d) => d.accept());
            await page.locator('#btn-shortcuts-reset').click();
            await page.locator('#btn-shortcuts-save').click();
            await expect(page.locator('#recto-prefixes-bar button.prefix-btn', { hasText: 'Lem' })).toHaveCount(0);

            // Import exported JSON config via hidden #config-import-input
            await page.locator('#btn-help').click();
            await page.locator('#config-import-input').setInputFiles(tmpCfg);
            await expect(page.locator('html')).toHaveAttribute('data-theme', 'scrapbook');
            await page.locator('#btn-close-modal').click();
            await expect(page.locator('#recto-prefixes-bar button.prefix-btn', { hasText: 'Lem' })).toBeVisible();
        } finally {
            try { fs.unlinkSync(tmpCfg); } catch {}
        }

        expect(errors).toEqual([]);
    });
});
