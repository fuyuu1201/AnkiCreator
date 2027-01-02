const { test, expect } = require('@playwright/test');
const { openApp, readDownloadBuffer } = require('./helpers');

test.describe('Card editor, LaTeX, deck paths & .apkg export', () => {
    test('Front quick-insert chips insert text & custom shortcut editor persists across reload', async ({ page }) => {
        const errors = await openApp(page);

        // Default chip inserts into Front
        const thmBtn = page.locator('#recto-prefixes-bar button.prefix-btn', { hasText: 'Thm' }).first();
        await thmBtn.click();
        await expect(page.locator('#card-front')).toHaveValue(/Theorem/i);

        // Open custom shortcut editor, add a chip, save, reload
        await page.locator('#recto-prefixes-bar .prefix-customize-btn').click();
        await expect(page.locator('#recto-shortcuts-dialog')).toHaveAttribute('open', '');

        await page.locator('#btn-shortcuts-add').click();
        const lastRow = page.locator('#recto-shortcuts-list .shortcut-editor-row').last();
        await lastRow.locator('.shortcut-label-input').fill('Cor');
        await lastRow.locator('.shortcut-text-input').fill('Corollary:\n');
        await page.locator('#btn-shortcuts-save').click();

        await expect(page.locator('#recto-shortcuts-dialog')).not.toHaveAttribute('open', '');
        const moreBtn = page.locator('#btn-prefixes-more');
        if (await moreBtn.isVisible() && await moreBtn.getAttribute('aria-expanded') === 'false') {
            await moreBtn.click();
        }
        await expect(page.locator('#recto-prefixes-bar button.prefix-btn', { hasText: 'Cor' })).toBeVisible();

        await page.reload();
        await page.locator('#btn-submit').waitFor({ state: 'visible' });
        if (await moreBtn.isVisible() && await moreBtn.getAttribute('aria-expanded') === 'false') {
            await moreBtn.click();
        }
        await expect(page.locator('#recto-prefixes-bar button.prefix-btn', { hasText: 'Cor' })).toBeVisible();

        // Clicking the persisted custom chip works
        await page.locator('#card-front').fill('');
        await page.locator('#recto-prefixes-bar button.prefix-btn', { hasText: 'Cor' }).click();
        await expect(page.locator('#card-front')).toHaveValue(/Corollary:/);

        expect(errors).toEqual([]);
    });

    test('LaTeX Math Keyboard detects cursor inside vs outside delimiters', async ({ page }) => {
        const errors = await openApp(page);

        await page.locator('#btn-toggle-math').click();
        await expect(page.locator('#math-content')).toBeVisible();
        await expect(page.locator('#math-env-status')).toHaveClass(/is-outside/);

        // Open inline LaTeX block — status switches to inside
        await page.locator('#card-front').click();
        await page.locator('#math-env-bar button.math-delim-btn').first().click();
        await expect(page.locator('#card-front')).toHaveValue(/\\\(  \\\)/);
        await expect(page.locator('#math-env-status')).toHaveClass(/is-inside/);

        // Insert a symbol from the main grid inside \( ... \)
        const symBtn = page.locator('#math-main-grid button.math-btn').first();
        await symBtn.click();
        await expect(page.locator('#card-front')).toHaveValue(/\\\( .+ \\\)/);

        // Moving cursor to start (outside) switches back to is-outside
        await page.locator('#card-front').evaluate((el) => {
            el.focus();
            el.setSelectionRange(0, 0);
        });
        await page.locator('#card-front').dispatchEvent('keyup');
        await expect(page.locator('#math-env-status')).toHaveClass(/is-outside/);

        expect(errors).toEqual([]);
    });

    test('LaTeX-only preview hides on plain text and renders MathJax on LaTeX (Front & Back)', async ({ page }) => {
        const errors = await openApp(page);

        // Front plain text -> hidden
        await page.locator('#card-front').fill('Theorem: Cauchy-Schwarz Inequality');
        await page.waitForTimeout(350);
        await expect(page.locator('#math-preview-recto-wrapper')).toBeHidden();

        // Front LaTeX -> visible with rendered MathJax
        await page.locator('#card-front').fill('Formula: \\( a^2 + b^2 = c^2 \\)');
        await expect(page.locator('#math-preview-recto-wrapper')).toBeVisible();
        await expect(page.locator('#math-preview-recto mjx-container').first()).toBeVisible();

        // Back to plain text -> hidden again
        await page.locator('#card-front').fill('Plain note only');
        await page.waitForTimeout(350);
        await expect(page.locator('#math-preview-recto-wrapper')).toBeHidden();

        // Back LaTeX -> visible with rendered MathJax
        await page.locator('#card-back').fill('\\[ \\int_0^1 x^2\\,dx = \\frac{1}{3} \\]');
        await expect(page.locator('#math-preview-verso-wrapper')).toBeVisible();
        await expect(page.locator('#math-preview-verso mjx-container').first()).toBeVisible();

        // Back plain text -> hidden again
        await page.locator('#card-back').fill('Plain explanation');
        await page.waitForTimeout(350);
        await expect(page.locator('#math-preview-verso-wrapper')).toBeHidden();

        expect(errors).toEqual([]);
    });

    test('Nested deck path builder adds levels and favorites save/restore paths', async ({ page }) => {
        const errors = await openApp(page);

        // Add a sub-deck level in config
        await page.locator('#apkg-path-builder-config .apkg-add-level-btn').click();
        const inputs = page.locator('#apkg-path-builder-config input');
        const levelInput = inputs.last();
        await levelInput.fill('Analysis');
        await levelInput.press('Enter');
        await expect(page.locator('#config-active-deck-badge')).toContainText('Analysis');

        // Save as favorite
        await page.locator('#btn-save-fav-config').click();
        const favChip = page.locator('#apkg-favorites-config button', { hasText: 'Analysis' }).first();
        await expect(favChip).toBeVisible();

        // Switch to another default favorite and restore
        await page.locator('#apkg-favorites-config button', { hasText: 'Sciences' }).first().click();
        await expect(page.locator('#config-active-deck-badge')).toContainText('Sciences');
        await favChip.click();
        await expect(page.locator('#config-active-deck-badge')).toContainText('Analysis');

        expect(errors).toEqual([]);
    });

    test('Queue cards, edit queued card, Undo removes last card, and download valid Super .apkg', async ({ page }) => {
        const errors = await openApp(page);

        // Card 1 in default Maths deck
        await page.locator('#card-front').fill('What is 2 + 2?');
        await page.locator('#card-back').fill('4');
        await page.locator('#btn-submit').click();
        await expect(page.locator('#btn-open-export-modal')).toBeEnabled();
        await expect(page.locator('#apkg-queue-count')).toContainText('1');

        // Card 2 in Sciences sub-deck
        await page.locator('#apkg-favorites-config button', { hasText: 'Sciences' }).first().click();
        await page.locator('#card-front').fill('Unit of force?');
        await page.locator('#card-back').fill('Newton (N)');
        await page.locator('#btn-submit').click();
        await expect(page.locator('#apkg-queue-count')).toContainText('2');

        // Card 3 -> Undo removes it from the queue
        await page.locator('#card-front').fill('Accidental card');
        await page.locator('#card-back').fill('Oops');
        await page.locator('#btn-submit').click();
        await expect(page.locator('#apkg-queue-count')).toContainText('3');
        await expect(page.locator('#btn-undo')).toBeEnabled();
        await page.locator('#btn-undo').click();
        await expect(page.locator('#apkg-queue-count')).toContainText('2');

        // Open export modal and verify queued cards
        await page.locator('#btn-open-export-modal').click();
        await expect(page.locator('#export-apkg-modal')).toBeVisible();
        await expect(page.locator('#apkg-modal-card-list > div')).toHaveCount(2);

        // Download Super .apkg and verify it is a real non-empty ZIP archive
        const downloadPromise = page.waitForEvent('download');
        await page.locator('#btn-download-apkg').click();
        const download = await downloadPromise;
        expect(download.suggestedFilename()).toMatch(/\.apkg$/i);
        const buf = await readDownloadBuffer(download);
        expect(buf.length).toBeGreaterThan(1024);
        // ZIP magic bytes: PK\x03\x04
        expect(buf[0]).toBe(0x50);
        expect(buf[1]).toBe(0x4b);
        expect(buf[2]).toBe(0x03);
        expect(buf[3]).toBe(0x04);

        expect(errors).toEqual([]);
    });

    test('Math keyboard extra panel, env tip, target Back switching & custom math shortcuts reset/persist', async ({ page }) => {
        const errors = await openApp(page);

        await page.locator('#btn-toggle-math').click();
        await expect(page.locator('#math-content')).toBeVisible();
        await page.waitForTimeout(260);

        // Toggle extra symbols panel
        await page.locator('#math-main-grid button[aria-expanded]').click();
        await expect(page.locator('#math-extra-panel')).toBeVisible();

        // Toggle environment explanation tip
        await page.locator('#math-env-status').click();
        await expect(page.locator('#math-env-tip')).toBeVisible();
        await page.locator('#math-env-status').click();
        await expect(page.locator('#math-env-tip')).toBeHidden();

        // Math target badge removed; focusing Back input still routes symbols to Back
        await expect(page.locator('#math-target-badge')).toHaveCount(0);
        await page.locator('#card-back').click();
        await page.locator('#math-env-bar button.math-delim-btn').first().click();
        await expect(page.locator('#card-back')).toHaveValue(/\\\(  \\\)/);

        // Customize Math shortcuts: add a custom symbol, persist across reload, then reset
        await page.locator('#btn-customize-math-shortcuts').click();
        await expect(page.locator('#math-shortcuts-dialog')).toHaveAttribute('open', '');
        await page.locator('#btn-math-shortcuts-add').click();
        const lastRow = page.locator('#math-shortcuts-list .shortcut-editor-row').last();
        await lastRow.locator('.shortcut-label-input').fill('ZZ');
        await lastRow.locator('.shortcut-text-input').fill('\\mathbb{Z}');
        await page.locator('#btn-math-shortcuts-save').click();
        await expect(page.locator('#math-shortcuts-dialog')).not.toHaveAttribute('open', '');
        await expect(page.locator('#math-content button.math-btn', { hasText: 'ZZ' }).first()).toBeVisible();

        await page.reload();
        await page.locator('#btn-submit').waitFor({ state: 'visible' });
        await page.waitForFunction(() => Boolean(window.AnkiApp?.editor), { timeout: 15000 });
        if (!(await page.locator('#math-content').isVisible())) {
            await page.locator('#btn-toggle-math').click();
            await expect(page.locator('#math-content')).toBeVisible();
            await page.waitForTimeout(260);
        }
        await page.locator('#btn-toggle-extra-math').click();
        await expect(page.locator('#math-content button.math-btn', { hasText: 'ZZ' }).first()).toBeVisible();

        // Reset restores defaults
        await page.locator('#btn-customize-math-shortcuts').click();
        page.once('dialog', (d) => d.accept());
        await page.locator('#btn-math-shortcuts-reset').click();
        await page.locator('#btn-math-shortcuts-save').click();
        await expect(page.locator('#math-content button.math-btn', { hasText: 'ZZ' })).toHaveCount(0);

        expect(errors).toEqual([]);
    });

    test('LaTeX Tab navigation jumps through {} and # stops, exits math block, and resumes normal Tab outside', async ({ page }) => {
        const errors = await openApp(page, { lang: 'en' });

        await page.locator('#btn-toggle-math').click();
        await page.locator('#card-front').click();
        await page.locator('#math-env-bar button.math-delim-btn').first().click();
        await page.locator('#math-main-grid button.math-btn', { hasText: 'Frac' }).click();

        await page.keyboard.type('a');
        await page.keyboard.press('Tab');
        await page.keyboard.type('b');
        await expect(page.locator('#card-front')).toHaveValue('\\( \\frac{a}{b} \\)');

        // Next Tab moves after }, next Tab exits \), next Tab leaves #card-front normally
        await page.keyboard.press('Tab');
        const posAfterBrace = await page.locator('#card-front').evaluate((el) => el.selectionStart);
        await page.keyboard.press('Tab');
        const posAfterDelim = await page.locator('#card-front').evaluate((el) => el.selectionStart);
        const fullVal = await page.locator('#card-front').inputValue();
        expect(posAfterBrace).toBe(fullVal.lastIndexOf('}') + 1);
        expect(posAfterDelim).toBe(fullVal.length);

        await page.keyboard.press('Tab');
        const stillOnFront = await page.evaluate(() => document.activeElement?.id === 'card-front');
        expect(stillOnFront).toBe(false);

        // Editor # button inserts a custom Tab stop into snippet
        await page.locator('#btn-customize-math-shortcuts').click();
        await page.locator('#btn-math-shortcuts-add').click();
        const lastRow = page.locator('#math-shortcuts-list .shortcut-editor-row').last();
        await lastRow.locator('.shortcut-label-input').fill('Fn');
        const snipInput = lastRow.locator('.shortcut-text-input');
        await snipInput.fill('f(, )');
        await snipInput.evaluate((el) => el.setSelectionRange(2, 2));
        await lastRow.locator('.math-insert-stop-btn').click();
        await snipInput.evaluate((el) => el.setSelectionRange(5, 5));
        await lastRow.locator('.math-insert-stop-btn').click();
        await expect(snipInput).toHaveValue('f(#, #)');
        await page.locator('#btn-math-shortcuts-save').click();

        // Test custom # Tab stops inside LaTeX
        await page.locator('#card-front').fill('');
        await page.locator('#card-front').click();
        await page.locator('#math-env-bar button.math-delim-btn').first().click();
        await page.locator('#math-content button.math-btn', { hasText: 'Fn' }).first().click();
        await page.keyboard.type('x');
        await page.keyboard.press('Tab');
        await page.keyboard.type('y');
        await expect(page.locator('#card-front')).toHaveValue('\\( f(x, y) \\)');

        expect(errors).toEqual([]);
    });

    test('Front shortcut reorder & reset defaults work cleanly', async ({ page }) => {
        const errors = await openApp(page);

        const initialFirst = (await page.locator('#recto-prefixes-bar button.prefix-btn').first().textContent()).trim();
        await page.locator('#recto-prefixes-bar .prefix-customize-btn').click();
        const rows = page.locator('#recto-shortcuts-list .shortcut-editor-row');
        const secondLabel = await rows.nth(1).locator('.shortcut-label-input').inputValue();

        // Move second item up to position 0
        await rows.nth(1).locator('.shortcut-move-btn').first().click();
        await page.locator('#btn-shortcuts-save').click();
        await expect(page.locator('#recto-prefixes-bar button.prefix-btn').first()).toHaveText(secondLabel);

        // Reset restores original first chip
        await page.locator('#recto-prefixes-bar .prefix-customize-btn').click();
        page.once('dialog', (d) => d.accept());
        await page.locator('#btn-shortcuts-reset').click();
        await page.locator('#btn-shortcuts-save').click();
        await expect(page.locator('#recto-prefixes-bar button.prefix-btn').first()).toHaveText(initialFirst);

        expect(errors).toEqual([]);
    });

    test('Draft auto-save persists across reload, Ctrl/Meta+Enter submits & Undo removes card from queue', async ({ page }) => {
        const errors = await openApp(page);

        await page.locator('#card-front').fill('Saved draft question');
        await page.locator('#card-back').fill('Saved draft answer');
        await page.waitForTimeout(350);

        await page.reload();
        await page.locator('#btn-submit').waitFor({ state: 'visible' });
        await expect(page.locator('#card-front')).toHaveValue('Saved draft question');
        await expect(page.locator('#card-back')).toHaveValue('Saved draft answer');

        // Submit using keyboard shortcut (Ctrl+Enter)
        await page.locator('#card-back').press('Control+Enter');
        await expect(page.locator('#apkg-queue-count')).toContainText('1');

        // Undo removes the card from the queue
        await page.locator('#btn-undo').click();
        await expect(page.locator('#apkg-queue-count')).toContainText('No cards yet');

        expect(errors).toEqual([]);
    });

    test('Clipboard image paste adds capture to active target and delete removes it', async ({ page }) => {
        const errors = await openApp(page);

        // Paste a tiny valid 1x1 PNG into the document
        await page.evaluate(() => {
            const b64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
            const bin = atob(b64);
            const bytes = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
            const file = new File([bytes], 'paste.png', { type: 'image/png' });
            const dt = new DataTransfer();
            dt.items.add(file);
            document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
        });

        await expect(page.locator('#verso-container img')).toHaveCount(1);

        // Hover and click delete button on the capture wrapper
        const delBtn = page.locator('#verso-container button').last();
        await page.locator('#verso-container img').first().hover();
        await delBtn.click({ force: true });
        await expect(page.locator('#verso-container img')).toHaveCount(0);

        expect(errors).toEqual([]);
    });

    test('Export modal: search filter (6+ cards), edit queued card, +Deck memory, ZIP export & clear queue', async ({ page }) => {
        const errors = await openApp(page);

        // Add 6 cards across 2 decks so search bar AND Super .apkg vs Separate .zip options show
        for (let i = 1; i <= 6; i++) {
            if (i === 6) {
                await page.locator('#apkg-favorites-config button', { hasText: 'Sciences' }).first().click();
            }
            await page.locator('#card-front').fill(i === 3 ? 'Special Keyword Alpha' : `Card Question ${i}`);
            await page.locator('#card-back').fill(`Answer ${i}`);
            await page.locator('#btn-submit').click();
            await expect(page.locator('#apkg-queue-count')).toContainText(String(i));
        }

        // +Deck saves current deck to memory list
        await page.locator('#btn-new-deck-bar').click();
        await expect(page.locator('#apkg-decks-memory-list')).toBeVisible();

        // Open export modal and search
        await page.locator('#btn-open-export-modal').click();
        await expect(page.locator('#apkg-modal-search-wrap')).toBeVisible();
        await page.locator('#apkg-modal-search').fill('Alpha');
        await expect(page.locator('#apkg-modal-card-list')).toContainText('Special Keyword Alpha');
        await expect(page.locator('#apkg-modal-card-list')).not.toContainText('Card Question 1');

        // Edit the matched card
        await page.locator('#apkg-modal-card-list button[title*="Edit"], #apkg-modal-card-list button:has-text("Edit")').first().click();
        await expect(page.locator('#card-front')).toHaveValue('Special Keyword Alpha');
        await page.locator('#card-front').fill('Updated Alpha Card');
        await page.locator('#btn-submit').click();

        // Re-open export modal and verify updated text
        await page.locator('#btn-open-export-modal').click();
        await page.locator('#apkg-modal-search').fill('Updated Alpha');
        await expect(page.locator('#apkg-modal-card-list')).toContainText('Updated Alpha Card');

        // Clear search, switch to Separate .zip and verify valid ZIP download
        await page.locator('#apkg-modal-search').fill('');
        await page.locator('#btn-export-style-zip').click();
        const dlPromise = page.waitForEvent('download');
        await page.locator('#btn-download-apkg').click();
        const dl = await dlPromise;
        expect(dl.suggestedFilename()).toMatch(/\.zip$/i);
        const buf = await readDownloadBuffer(dl);
        expect(buf[0]).toBe(0x50);
        expect(buf[1]).toBe(0x4b);

        // Re-open if still queued and clear queue (accept confirm dialog)
        if (await page.locator('#btn-open-export-modal').isEnabled()) {
            await page.locator('#btn-open-export-modal').click();
            page.once('dialog', (d) => d.accept());
            await page.locator('#btn-clear-apkg-queue').click();
            await expect(page.locator('#apkg-queue-count')).toContainText('No cards yet');
        }

        expect(errors).toEqual([]);
    });
});
