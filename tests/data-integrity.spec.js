const { test, expect } = require('@playwright/test');
const { openApp, readDownloadBuffer } = require('./helpers');

test.describe('Phase 2 Data Integrity Regressions (AUD-08, AUD-09, AUD-15)', () => {
    test('AUD-08: Separate .zip export assigns disjoint notes.id and cards.id even with identical Date.now()', async ({ page }) => {
        const errors = await openApp(page, { lang: 'en' });

        await page.evaluate(async () => {
            AnkiApp.exporter.setMode('apkg');
            AnkiApp.exporter.setPathSegments(['DeckA']);
            document.getElementById('card-front').value = 'Card A';
            document.getElementById('card-back').value = 'Ans A';
            await AnkiApp.exporter.addCurrentCard();

            AnkiApp.exporter.setPathSegments(['DeckB']);
            document.getElementById('card-front').value = 'Card B';
            document.getElementById('card-back').value = 'Ans B';
            await AnkiApp.exporter.addCurrentCard();
        });

        await page.locator('#btn-open-export-modal').click();
        await page.locator('#btn-export-style-zip').click();
        await page.evaluate(() => {
            window.__ORIG_DATE_NOW__ = Date.now;
            Date.now = () => 1735260000000;
        });

        const [zipDl] = await Promise.all([
            page.waitForEvent('download'),
            page.locator('#btn-download-apkg').click()
        ]);
        const zipBuf = await readDownloadBuffer(zipDl);

        const res = await page.evaluate(async (zipB64) => {
            Date.now = window.__ORIG_DATE_NOW__;
            await window.__ANKI_ENSURE_APKG_LIBS__();
            const SQL = await window.initSqlJs({ locateFile: (f) => `lib/${f}` });
            const bin = atob(zipB64);
            const u8 = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
            const outer = await window.JSZip.loadAsync(u8);
            const names = Object.keys(outer.files).filter((k) => k.endsWith('.apkg')).sort();
            const nids = [];
            const cids = [];
            for (const name of names) {
                const inner = await window.JSZip.loadAsync(await outer.file(name).async('uint8array'));
                const db = new SQL.Database(await inner.file('collection.anki2').async('uint8array'));
                nids.push(...(db.exec('SELECT id FROM notes')[0]?.values || []).map((r) => r[0]));
                cids.push(...(db.exec('SELECT id FROM cards')[0]?.values || []).map((r) => r[0]));
                db.close();
            }
            return {
                names,
                nidCount: nids.length,
                uniqueNids: new Set(nids).size,
                cidCount: cids.length,
                uniqueCids: new Set(cids).size
            };
        }, zipBuf.toString('base64'));

        expect(res.names).toHaveLength(2);
        expect(res.uniqueNids).toBe(res.nidCount);
        expect(res.uniqueCids).toBe(res.cidCount);
        expect(errors).toEqual([]);
    });

    test('AUD-09: Multi-tab favorites sync silently without clobbering, and Tab B clearDraft preserves Tab A draft', async ({ browser }) => {
        const context = await browser.newContext();
        const tabA = await context.newPage();
        const tabB = await context.newPage();
        try {
            const errorsA = await openApp(tabA, { lang: 'en' });
            const errorsB = await openApp(tabB, { lang: 'en' });

            // Favorites: Tab A adds A, Tab B (stale memory) adds B -> both must survive & sync to Tab A
            await tabA.evaluate(() => AnkiApp.favorites.add('TabA::Fav'));
            await tabB.evaluate(() => AnkiApp.favorites.add('TabB::Fav'));

            const favsStored = await tabA.evaluate(() => JSON.parse(localStorage.getItem('anki_path_favorites_v1') || '[]'));
            expect(favsStored).toContain('TabA::Fav');
            expect(favsStored).toContain('TabB::Fav');
            await expect.poll(() => tabA.evaluate(() => AnkiApp.favorites.has('TabB::Fav'))).toBe(true);

            // Draft isolation: Tab A types & saves draft (wait past 250ms debounce), Tab B calls clearDraft()
            await tabA.evaluate(() => {
                document.getElementById('card-front').value = 'TAB_A_IMPORTANT_DRAFT';
                AnkiApp.editor.saveDraft();
            });
            await tabA.waitForTimeout(350);

            await tabB.evaluate(() => AnkiApp.editor.clearDraft());
            const afterTabB = await tabA.evaluate(() => JSON.parse(localStorage.getItem('anki_creator_draft_v1') || 'null'));
            expect(afterTabB).not.toBeNull();
            expect(afterTabB.front).toBe('TAB_A_IMPORTANT_DRAFT');

            // Tab A clearing its own draft still works cleanly
            await tabA.evaluate(() => AnkiApp.editor.clearDraft());
            const afterTabA = await tabA.evaluate(() => localStorage.getItem('anki_creator_draft_v1'));
            expect(afterTabA).toBeNull();

            expect(errorsA).toEqual([]);
            expect(errorsB).toEqual([]);
        } finally {
            await context.close();
        }
    });

    test('AUD-15: Concurrent edit in two tabs saves second edit as a separate card without blocking dialogs', async ({ browser }) => {
        const context = await browser.newContext();
        const tabA = await context.newPage();
        const tabB = await context.newPage();
        const dialogs = [];
        tabA.on('dialog', (d) => { dialogs.push(d.message()); d.dismiss(); });
        tabB.on('dialog', (d) => { dialogs.push(d.message()); d.dismiss(); });

        try {
            const errorsA = await openApp(tabA, { lang: 'en' });
            const errorsB = await openApp(tabB, { lang: 'en' });

            // Queue 1 card in Tab A
            await tabA.locator('#card-front').fill('Original Q');
            await tabA.locator('#card-back').fill('Original A');
            await tabA.locator('#btn-submit').click();
            await expect(tabA.locator('#apkg-queue-count')).toContainText('1 card');

            // Reload Tab B so both tabs see the same card
            await tabB.reload();
            await tabB.locator('#btn-submit').waitFor({ state: 'visible' });
            await expect(tabB.locator('#apkg-queue-count')).toContainText('1 card');

            // Both tabs open Card 1 for editing
            await tabA.locator('#btn-open-export-modal').click();
            await tabA.locator('#apkg-modal-card-list button[title*="Edit"], #apkg-modal-card-list button[title*="Modify"]').first().click();
            await expect(tabA.locator('#editing-card-banner')).toBeVisible();

            await tabB.locator('#btn-open-export-modal').click();
            await tabB.locator('#apkg-modal-card-list button[title*="Edit"], #apkg-modal-card-list button[title*="Modify"]').first().click();
            await expect(tabB.locator('#editing-card-banner')).toBeVisible();

            // Tab B saves first
            await tabB.locator('#card-front').fill('Tab B Edit');
            await tabB.locator('#card-back').fill('Ans B');
            await tabB.locator('#btn-submit').click();
            await expect(tabB.locator('#editing-card-banner')).toBeHidden();

            // Wait for BroadcastChannel to update Tab A's queue
            await expect(tabA.locator('#msg-box')).toContainText(/modified|deleted/i);

            // Tab A saves stale edit -> must NOT overwrite Tab B; saves as a separate card silently
            await tabA.locator('#card-front').fill('Tab A Edit');
            await tabA.locator('#card-back').fill('Ans A');
            await tabA.locator('#btn-submit').click();
            await expect(tabA.locator('#editing-card-banner')).toBeHidden();
            await expect(tabA.locator('#msg-box')).toContainText(/separate card|carte séparée/i);

            // No blocking confirm/alert dialogs
            expect(dialogs).toEqual([]);
            await expect(tabA.locator('#apkg-queue-count')).toContainText('2 cards');

            // Reload Tab A and confirm BOTH versions persisted cleanly in IndexedDB
            await tabA.reload();
            await tabA.locator('#btn-submit').waitFor({ state: 'visible' });
            await expect(tabA.locator('#apkg-queue-count')).toContainText('2 cards');
            await tabA.locator('#btn-open-export-modal').click();
            const listText = await tabA.locator('#apkg-modal-card-list').innerText();
            expect(listText).toContain('Tab B Edit');
            expect(listText).toContain('Tab A Edit');

            expect(errorsA).toEqual([]);
            expect(errorsB).toEqual([]);
        } finally {
            await context.close();
        }
    });
});
