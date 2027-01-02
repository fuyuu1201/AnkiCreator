const { test, expect } = require('@playwright/test');
const { FIXTURES, openApp, dragBox } = require('./helpers');

test.describe('PDF viewer, cropping, occlusion & Text mode', () => {
    test('Multi-PDF tabs, page navigation, zoom controls & clean close', async ({ page }) => {
        const errors = await openApp(page);

        await page.locator('#file-input').setInputFiles([FIXTURES.handout, FIXTURES.notes]);
        await expect(page.locator('#pdf-tabs-bar .pdf-tab')).toHaveCount(2);
        await expect(page.locator('.pdf-page-wrapper').first()).toBeVisible();

        // Ensure handout.pdf (2 pages) is active and test page navigation
        const handoutTab = page.locator('#pdf-tabs-bar .pdf-tab', { hasText: 'handout' });
        await handoutTab.click();
        await expect(page.locator('#pdf-page-total')).toHaveText('2');
        await page.locator('#btn-next-page').click();
        await expect(page.locator('#pdf-page-input')).toHaveValue('2');
        await page.locator('#btn-prev-page').click();
        await expect(page.locator('#pdf-page-input')).toHaveValue('1');

        // Test zoom controls
        const zoomLabel = page.locator('#btn-zoom-reset');
        const beforeZoom = parseInt((await zoomLabel.textContent()) || '0', 10);
        await page.locator('#btn-zoom-in').click();
        const afterIn = parseInt((await zoomLabel.textContent()) || '0', 10);
        expect(afterIn).toBeGreaterThan(beforeZoom);
        await page.locator('#btn-zoom-out').click();
        const afterOut = parseInt((await zoomLabel.textContent()) || '0', 10);
        expect(afterOut).toBeLessThan(afterIn);

        // Close both tabs and confirm nav + mobile badge hide cleanly
        await page.locator('#pdf-tabs-bar .pdf-tab-close').first().click();
        await expect(page.locator('#pdf-tabs-bar .pdf-tab')).toHaveCount(1);
        await page.locator('#pdf-tabs-bar .pdf-tab-close').first().click();
        await expect(page.locator('#pdf-tabs-bar .pdf-tab')).toHaveCount(0);
        await expect(page.locator('#pdf-page-nav')).toBeHidden();
        await expect(page.locator('#mobile-pdf-badge')).toBeHidden();

        expect(errors).toEqual([]);
    });

    test('Drag-to-crop sends image captures to active target (Back & Front)', async ({ page }) => {
        const errors = await openApp(page);

        await page.locator('#file-input').setInputFiles(FIXTURES.handout);
        const overlay = page.locator('.pdf-page-wrapper canvas.overlay-canvas').first();
        await overlay.waitFor({ state: 'visible' });

        // Default target is Back
        await dragBox(page, overlay, 0.12, 0.08, 0.72, 0.22);
        await expect(page.locator('#verso-container img')).toHaveCount(1);

        // Switch target to Front and crop again
        await page.locator('#btn-target-recto').click();
        await dragBox(page, overlay, 0.12, 0.08, 0.65, 0.18);
        await expect(page.locator('#recto-container img')).toHaveCount(1);

        expect(errors).toEqual([]);
    });

    test('Quick edit auto-opens annotator, red ? occlusion splits Masked Front + Revealed Back', async ({ page }) => {
        const errors = await openApp(page);

        await page.locator('#btn-quick-edit').click();
        await expect(page.locator('#btn-quick-edit')).toHaveClass(/active/);

        await page.locator('#file-input').setInputFiles(FIXTURES.handout);
        const overlay = page.locator('.pdf-page-wrapper canvas.overlay-canvas').first();
        await overlay.waitFor({ state: 'visible' });

        // Drag-crop triggers annotator modal automatically
        await dragBox(page, overlay, 0.1, 0.06, 0.85, 0.28);
        await expect(page.locator('#annotate-modal')).toBeVisible();

        // Select Occlude tool and draw a mask box
        await page.locator('[data-ann-tool="mask"]').click();
        const annCanvas = page.locator('#ann-canvas');
        await annCanvas.waitFor({ state: 'visible' });
        await dragBox(page, annCanvas, 0.15, 0.35, 0.85, 0.72);

        // Split button becomes visible once a mask exists
        const splitBtn = page.locator('#btn-ann-save-split');
        await expect(splitBtn).toBeVisible();
        await splitBtn.click();

        await expect(page.locator('#annotate-modal')).toBeHidden();
        await expect(page.locator('#recto-container img')).toHaveCount(1);
        await expect(page.locator('#verso-container img')).toHaveCount(1);

        // Re-open annotator non-destructively by clicking the masked Front capture
        await page.locator('#recto-container img').first().click();
        await expect(page.locator('#annotate-modal')).toBeVisible();
        await expect(page.locator('#btn-ann-clear')).toBeEnabled();
        await page.locator('#btn-ann-cancel').click();
        await expect(page.locator('#annotate-modal')).toBeHidden();

        expect(errors).toEqual([]);
    });

    test('PDF Text mode + Auto-exit toggle hides when off, auto-exits when on, and persists off across reload', async ({ page }) => {
        const errors = await openApp(page);

        await page.locator('#file-input').setInputFiles(FIXTURES.handout);
        await page.locator('.pdf-page-wrapper').first().waitFor({ state: 'visible' });

        const textBtn = page.locator('#btn-text-select-mode');
        const autoExitBtn = page.locator('#btn-text-auto-exit');

        // Hidden while Text mode is OFF
        await expect(autoExitBtn).toBeHidden();
        await expect(page.locator('#pdf-toolbar')).not.toHaveClass(/has-text-mode/);

        // Turn Text mode ON -> Auto-exit appears & defaults ON
        await textBtn.click();
        await expect(textBtn).toHaveAttribute('aria-pressed', 'true');
        await expect(autoExitBtn).toBeVisible();
        await expect(autoExitBtn).toHaveAttribute('aria-pressed', 'true');
        await expect(page.locator('#pdf-toolbar')).toHaveClass(/has-text-mode/);

        // Wait for PDF.js text layer spans to render
        const firstSpan = page.locator('.pdf-text-layer span').first();
        await firstSpan.waitFor({ state: 'attached' });

        // Select text via Range & trigger selectionchange/mouseup to reveal popover
        const selectTextSpan = async () => {
            await page.evaluate(() => {
                const span = document.querySelector('.pdf-text-layer span');
                if (!span) return;
                const range = document.createRange();
                range.selectNodeContents(span);
                const sel = window.getSelection();
                sel.removeAllRanges();
                sel.addRange(range);
                document.dispatchEvent(new Event('selectionchange'));
            });
            await expect(page.locator('#pdf-text-popover')).toBeVisible();
        };

        await selectTextSpan();
        await page.locator('#btn-pdf-text-front').click();

        // With Auto-exit ON, text lands in Front AND Text mode exits back to Crop
        await expect(page.locator('#card-front')).not.toHaveValue('');
        await expect(textBtn).toHaveAttribute('aria-pressed', 'false');
        await expect(autoExitBtn).toBeHidden();

        // Re-enable Text, turn Auto-exit OFF, verify persistence across toggle & reload
        await textBtn.click();
        await autoExitBtn.click();
        await expect(autoExitBtn).toHaveAttribute('aria-pressed', 'false');
        expect(await page.evaluate(() => localStorage.getItem('anki_creator_text_auto_exit'))).toBe('0');

        await textBtn.click();
        await textBtn.click();
        await expect(autoExitBtn).toHaveAttribute('aria-pressed', 'false');

        // Reload and confirm Auto-exit stayed OFF in localStorage
        await page.reload();
        await page.locator('#btn-submit').waitFor({ state: 'visible' });
        await page.waitForFunction(() => Boolean(window.AnkiApp?.pdf), { timeout: 15000 });
        await page.locator('#file-input').setInputFiles(FIXTURES.handout);
        await page.locator('.pdf-page-wrapper').first().waitFor({ state: 'visible' });
        await page.locator('#btn-text-select-mode').click();
        await expect(page.locator('#btn-text-auto-exit')).toHaveAttribute('aria-pressed', 'false');

        // With Auto-exit OFF, sending text keeps Text mode ON
        await page.locator('.pdf-text-layer span').first().waitFor({ state: 'attached' });
        await selectTextSpan();
        await page.locator('#btn-pdf-text-front').click();
        await expect(page.locator('#btn-text-select-mode')).toHaveAttribute('aria-pressed', 'true');
        await expect(page.locator('#btn-text-auto-exit')).toBeVisible();

        expect(errors).toEqual([]);
    });

    test('Annotator full toolset: pen, arrow, rect, text, color, width, zoom, undo, clear & save', async ({ page }) => {
        const errors = await openApp(page);

        await page.locator('#btn-quick-edit').click();
        await page.locator('#file-input').setInputFiles(FIXTURES.handout);
        const overlay = page.locator('.pdf-page-wrapper canvas.overlay-canvas').first();
        await overlay.waitFor({ state: 'visible' });

        await dragBox(page, overlay, 0.1, 0.06, 0.85, 0.28);
        await expect(page.locator('#annotate-modal')).toBeVisible();
        const annCanvas = page.locator('#ann-canvas');
        await annCanvas.waitFor({ state: 'visible' });

        // Switch color & stroke width
        await page.locator('[data-ann-color="#2563eb"]').click();
        await page.locator('[data-ann-width="6"]').click();

        // Pen, Arrow, Box
        await page.locator('[data-ann-tool="pen"]').click();
        await dragBox(page, annCanvas, 0.1, 0.2, 0.3, 0.35);
        await page.locator('[data-ann-tool="arrow"]').click();
        await dragBox(page, annCanvas, 0.35, 0.2, 0.55, 0.4);
        await page.locator('[data-ann-tool="rect"]').click();
        await dragBox(page, annCanvas, 0.6, 0.2, 0.85, 0.45);

        // Text label
        await page.locator('[data-ann-tool="text"]').click();
        const box = await annCanvas.boundingBox();
        await page.mouse.click(box.x + box.width * 0.25, box.y + box.height * 0.7);
        await expect(page.locator('#ann-text-popover')).toBeVisible();
        await page.locator('#ann-text-input').fill('Note!');
        await page.locator('#btn-ann-text-ok').click();

        // Zoom controls
        await page.locator('#btn-ann-zoom-in').click();
        await page.locator('#btn-ann-zoom-out').click();
        await page.locator('#btn-ann-zoom-reset').click();

        // Undo & Clear
        await expect(page.locator('#btn-ann-undo')).toBeEnabled();
        await page.locator('#btn-ann-undo').click();
        await expect(page.locator('#btn-ann-clear')).toBeEnabled();
        await page.locator('#btn-ann-clear').click();
        await expect(page.locator('#btn-ann-clear')).toBeDisabled();

        // Draw a quick arrow and save in-place (not split)
        await page.locator('[data-ann-tool="arrow"]').click();
        await dragBox(page, annCanvas, 0.2, 0.3, 0.7, 0.6);
        await page.locator('#btn-ann-save').click();
        await expect(page.locator('#annotate-modal')).toBeHidden();
        await expect(page.locator('#verso-container img')).toHaveCount(1);

        expect(errors).toEqual([]);
    });

    test('PDF Text mode sends to Back and copies to clipboard', async ({ page }) => {
        const errors = await openApp(page);
        await page.context().grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});

        await page.locator('#file-input').setInputFiles(FIXTURES.handout);
        await page.locator('.pdf-page-wrapper').first().waitFor({ state: 'visible' });

        const selectFirst = async () => {
            await page.locator('.pdf-text-layer span').first().waitFor({ state: 'attached' });
            await page.evaluate(() => {
                const span = document.querySelector('.pdf-text-layer span');
                const range = document.createRange();
                range.selectNodeContents(span);
                const sel = window.getSelection();
                sel.removeAllRanges();
                sel.addRange(range);
                document.dispatchEvent(new Event('selectionchange'));
            });
            await expect(page.locator('#pdf-text-popover')).toBeVisible();
        };

        // Send to Back (Auto-exit ON restores Crop mode)
        await page.locator('#btn-text-select-mode').click();
        await selectFirst();
        await page.locator('#btn-pdf-text-back').click();
        await expect(page.locator('#card-back')).not.toHaveValue('');
        await expect(page.locator('#btn-text-select-mode')).toHaveAttribute('aria-pressed', 'false');

        // Copy action
        await page.locator('#btn-text-select-mode').click();
        await selectFirst();
        await page.locator('#btn-pdf-text-copy').click();
        await expect(page.locator('#pdf-text-popover')).toBeHidden();

        expect(errors).toEqual([]);
    });

    test('Direct page input, compact PDF switcher popover & touch mode toggle', async ({ page }) => {
        // Narrow desktop/tablet width triggers compact PDF switcher (<= 620px toolbar)
        await page.setViewportSize({ width: 860, height: 800 });
        const errors = await openApp(page);

        await page.locator('#file-input').setInputFiles([FIXTURES.handout, FIXTURES.notes]);
        await expect(page.locator('.pdf-page-wrapper').first()).toBeVisible();

        // Direct page input jump to page 2 on handout.pdf
        await page.locator('#btn-pdf-switcher').click();
        await expect(page.locator('#pdf-tabs-popover')).toBeVisible();
        await page.locator('#pdf-tabs-popover-list .pdf-popover-item', { hasText: 'handout' }).click();
        await expect(page.locator('#pdf-page-total')).toHaveText('2');
        await page.locator('#pdf-page-input').fill('2');
        await page.locator('#pdf-page-input').press('Enter');
        await expect(page.locator('#pdf-page-input')).toHaveValue('2');

        // Touch mode Capture turns Text mode OFF automatically
        await page.locator('#btn-text-select-mode').click();
        await expect(page.locator('#btn-text-select-mode')).toHaveAttribute('aria-pressed', 'true');
        await page.locator('#btn-touch-mode').click();
        await expect(page.locator('#btn-touch-mode')).toHaveClass(/active/);
        await expect(page.locator('#btn-text-select-mode')).toHaveAttribute('aria-pressed', 'false');

        // Switch back to Scroll mode
        await page.locator('#btn-touch-mode').click();
        await expect(page.locator('#btn-touch-mode')).not.toHaveClass(/active/);

        // Close a tab via the switcher popover
        await page.locator('#btn-pdf-switcher').click();
        await expect(page.locator('#pdf-tabs-popover-list .pdf-popover-item')).toHaveCount(2);
        await page.locator('#pdf-tabs-popover-list .pdf-popover-item button').first().click();
        await expect(page.locator('#pdf-switcher-count')).toHaveText('1');

        expect(errors).toEqual([]);
    });
});
