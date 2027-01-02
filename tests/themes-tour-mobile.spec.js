const { test, expect } = require('@playwright/test');
const { FIXTURES, openApp } = require('./helpers');

test.describe('Themes, language, guided tour & mobile layout', () => {
    test('Top-left logo cycles all 5 themes & Settings modal offers 5 1-click theme swatches', async ({ page }) => {
        const errors = await openApp(page, { theme: 'forest' });

        // No theme button inside PDF toolbar or header-actions
        await expect(page.locator('#pdf-toolbar #btn-theme-toggle')).toHaveCount(0);
        await expect(page.locator('#header-actions #btn-theme-toggle-mobile')).toHaveCount(0);
        await expect(page.locator('#btn-minimal-mode-toggle')).toHaveCount(0);

        const themeBtn = page.locator('#header-brand #btn-theme-toggle');
        await expect(themeBtn).toBeVisible();

        const expectedCycle = [
            { theme: 'space' },
            { theme: 'minimal', minimalMode: 'dark' },
            { theme: 'scrapbook' },
            { theme: 'pastel' },
            { theme: 'forest' }
        ];
        for (const step of expectedCycle) {
            await themeBtn.click();
            await expect(page.locator('html')).toHaveAttribute('data-theme', step.theme);
            if (step.minimalMode) {
                await expect(page.locator('html')).toHaveAttribute('data-minimal-mode', step.minimalMode);
            }
            await expect(page.locator(`#btn-theme-toggle #logo-${step.theme}`)).toBeVisible();
        }

        // After 5 rapid clicks, confirm perf-monitor overlay is completely removed
        await expect(page.locator('#anki-perf-monitor')).toHaveCount(0);

        // .is-switching animation clears cleanly
        await page.waitForTimeout(500);
        await expect(themeBtn).not.toHaveClass(/is-switching/);

        // Open Settings & Themes modal and pick Minimal directly
        await page.locator('#btn-settings').click();
        await expect(page.locator('#settings-modal')).toBeVisible();
        await expect(page.locator('#offline-status-banner')).toHaveCount(0);
        await expect(page.locator('#settings-offline-note')).toBeVisible();
        await expect(page.locator('#theme-picker-grid [data-theme-choice]')).toHaveCount(5);

        await page.locator('[data-theme-choice="minimal-dark"]').click();
        await expect(page.locator('html')).toHaveAttribute('data-theme', 'minimal');
        await expect(page.locator('html')).toHaveAttribute('data-minimal-mode', 'dark');
        await expect(page.locator('[data-theme-choice="minimal-dark"]')).toHaveAttribute('aria-pressed', 'true');

        await page.reload();
        await page.locator('#btn-submit').waitFor({ state: 'visible' });
        await expect(page.locator('html')).toHaveAttribute('data-theme', 'minimal');
        await expect(page.locator('html')).toHaveAttribute('data-minimal-mode', 'dark');

        await page.locator('#btn-settings').click();
        await page.locator('[data-theme-choice="minimal-dark"]').click();
        await expect(page.locator('html')).toHaveAttribute('data-minimal-mode', 'dark');
        await expect(page.locator('[data-theme-choice="minimal-dark"]')).toHaveAttribute('aria-pressed', 'true');
        await page.locator('#btn-close-settings-modal').click();

        expect(errors).toEqual([]);
    });

    test('EN / FR language toggle in Settings updates UI and persists across reload', async ({ page }) => {
        const errors = await openApp(page, { lang: 'en' });
        await expect(page.locator('#btn-lang-quick')).toHaveCount(0);
        await page.locator('#btn-settings').click();
        await expect(page.locator('#settings-modal')).toBeVisible();
        await expect(page.locator('#btn-lang-en')).toHaveAttribute('aria-pressed', 'true');

        await page.locator('#btn-lang-fr').click();
        await expect(page.locator('#btn-lang-fr')).toHaveAttribute('aria-pressed', 'true');
        await expect(page.locator('#btn-text-select-mode')).toContainText('Texte');

        await page.reload();
        await page.locator('#btn-submit').waitFor({ state: 'visible' });
        await page.waitForFunction(() => Boolean(window.AnkiApp?.i18n), { timeout: 15000 });
        await expect(page.locator('#btn-text-select-mode')).toContainText('Texte');

        await page.locator('#btn-settings').click();
        await expect(page.locator('#btn-lang-fr')).toHaveAttribute('aria-pressed', 'true');
        await page.locator('#btn-lang-en').click();
        await expect(page.locator('#btn-lang-en')).toHaveAttribute('aria-pressed', 'true');
        await page.locator('#btn-close-settings-modal').click();

        expect(errors).toEqual([]);
    });

    test('Guided tour has no Part badges, leaves Text OFF by default, keeps step on lang switch & cleans up', async ({ page }) => {
        const errors = await openApp(page, { skipTour: true, lang: 'en' });

        await page.locator('#btn-help').click();
        await page.locator('#btn-replay-topics').click();
        await expect(page.locator('#tour-hub')).toBeVisible();

        // No PART 2 badge inside hub
        await expect(page.locator('#tour-hub')).not.toContainText(/PART 2|PARTIE 2/i);

        // Enter Text Selection Mode topic
        await page.locator('#tour-hub-list [data-topic="text"]').click();
        await expect(page.locator('#tour-tooltip')).toBeVisible();
        await expect(page.locator('#tour-badge')).toHaveCount(0);
        await expect(page.locator('#tour-tooltip')).not.toContainText(/PART 2|GUIDE \.APKG/i);

        // Text mode must stay OFF by default
        await expect(page.locator('#btn-text-select-mode')).toHaveAttribute('aria-pressed', 'false');
        await expect(page.locator('#btn-text-auto-exit')).toBeHidden();

        // Switching language via segmented FR | EN inside Text Step 1 stays on Text Step 1
        await expect(page.locator('#tour-lang-switcher')).toBeVisible();
        await page.locator('#btn-tour-lang-fr').click();
        await expect(page.locator('#tour-tooltip')).toBeVisible();
        await expect(page.locator('#tour-step-counter')).toHaveText('1 / 2');
        await expect(page.locator('#tour-title')).toContainText('Texte');
        await page.locator('#btn-tour-lang-en').click();
        await expect(page.locator('#tour-step-counter')).toHaveText('1 / 2');
        await expect(page.locator('#tour-title')).toContainText('Text');

        // Turn Text ON during the demo step, then exit via Back to topics -> Close
        await page.locator('#btn-text-select-mode').click();
        await expect(page.locator('#btn-text-select-mode')).toHaveAttribute('aria-pressed', 'true');
        await expect(page.locator('#btn-text-auto-exit')).toBeVisible();

        await page.locator('#btn-tour-skip').click();
        await expect(page.locator('#tour-hub')).toBeVisible();
        await page.locator('#btn-tour-hub-close').click();
        await expect(page.locator('#tour-hub')).toBeHidden();

        // Exiting restores Text mode OFF and hides mobile badge
        await expect(page.locator('#btn-text-select-mode')).toHaveAttribute('aria-pressed', 'false');
        await expect(page.locator('#btn-text-auto-exit')).toBeHidden();
        await expect(page.locator('#mobile-pdf-badge')).toBeHidden();

        expect(errors).toEqual([]);
    });

    test('Mobile (375x812): header fits all themes, PDF toolbar collapses cleanly, toast & tour wrap inside screen', async ({ page }) => {
        await page.setViewportSize({ width: 375, height: 812 });
        const errors = await openApp(page, { theme: 'forest', lang: 'en' });

        // Check #app-header overflow & title truncation across all themes
        const themes = ['forest', 'space', 'minimal', 'scrapbook', 'pastel'];
        for (const theme of themes) {
            await page.evaluate((t) => window.AnkiApp.themes.applyTheme(t), theme);
            const metrics = await page.evaluate(() => {
                const header = document.getElementById('app-header');
                const title = document.getElementById('app-title');
                const help = document.getElementById('btn-help');
                return {
                    scrollW: header.scrollWidth,
                    clientW: header.clientWidth,
                    titleTruncated: title.scrollWidth > title.clientWidth + 1,
                    helpRight: help.getBoundingClientRect().right
                };
            });
            expect(metrics.scrollW, `header overflow on ${theme}`).toBeLessThanOrEqual(metrics.clientW + 1);
            expect(metrics.helpRight, `help button clipped on ${theme}`).toBeLessThanOrEqual(375);
            expect(metrics.titleTruncated, `title truncated on ${theme}`).toBe(false);
        }

        // Switch to PDF pane on mobile, load handout, enable Text mode
        await page.locator('#btn-mobile-tab-pdf').click();
        await page.locator('#file-input').setInputFiles(FIXTURES.handout);
        await page.locator('.pdf-page-wrapper').first().waitFor({ state: 'visible' });
        await page.locator('#btn-text-select-mode').click();
        await expect(page.locator('#btn-text-auto-exit')).toBeVisible();

        // Check #pdf-toolbar fits cleanly & labels collapse
        const tbMetrics = await page.evaluate(() => {
            const tb = document.getElementById('pdf-toolbar');
            const labelsVisible = [...tb.querySelectorAll('.pdf-tool-label')].some((el) => el.offsetParent !== null);
            return { scrollW: tb.scrollWidth, clientW: tb.clientWidth, labelsVisible };
        });
        expect(tbMetrics.scrollW).toBeLessThanOrEqual(tbMetrics.clientW + 1);
        expect(tbMetrics.labelsVisible).toBe(false);

        // Mobile toast sits above bottom bar and wraps within viewport width
        const toast = page.locator('#mobile-toast');
        await expect(toast).toBeVisible();
        const toastBox = await toast.boundingBox();
        expect(toastBox.x).toBeGreaterThanOrEqual(8);
        expect(toastBox.x + toastBox.width).toBeLessThanOrEqual(367);
        expect(toastBox.y).toBeGreaterThan(100);

        // Turn Text OFF, verify tour tooltip stays inside 375px width
        await page.locator('#btn-text-select-mode').click();
        await page.locator('#btn-mobile-tab-card').click();
        await page.locator('#btn-help').click();
        await page.locator('#btn-replay-topics').click();
        await page.locator('#tour-hub-list [data-topic="text"]').click();
        await expect(page.locator('#tour-tooltip')).toBeVisible();

        const tipMetrics = await page.evaluate(() => {
            const tip = document.getElementById('tour-tooltip');
            const r = tip.getBoundingClientRect();
            return { left: r.left, right: r.right, scrollW: tip.scrollWidth, clientW: tip.clientWidth };
        });
        expect(tipMetrics.left).toBeGreaterThanOrEqual(0);
        expect(tipMetrics.right).toBeLessThanOrEqual(375);
        expect(tipMetrics.scrollW).toBeLessThanOrEqual(tipMetrics.clientW + 1);

        expect(errors).toEqual([]);
    });

    test('Full Part 1 onboarding tour walkthrough (5 steps) reaches Part 2 Hub with zero errors & no duplicate sample PDF', async ({ page }) => {
        const errors = await openApp(page, { skipTour: true, lang: 'en' });

        // Pre-open Sample_Lesson.pdf to verify Step 1->2 reuses it instead of duplicating
        await page.locator('#btn-help').click();
        await page.locator('#btn-replay-tour').click();
        await expect(page.locator('#tour-tooltip')).toBeVisible();
        await expect(page.locator('#tour-badge')).toHaveCount(0);
        await expect(page.locator('#tour-step-counter')).toHaveText('1 / 5');

        // Advance to Step 2 (Capture) — loads sample PDF once
        await page.locator('#btn-tour-next').click();
        await expect(page.locator('#tour-step-counter')).toHaveText('2 / 5');
        await expect.poll(() => page.evaluate(() => window.AnkiApp.state.pdfTabs.length)).toBe(1);

        // Go back to Step 1 and forward again -> still only 1 sample PDF tab
        await page.locator('#btn-tour-prev').click();
        await page.locator('#btn-tour-next').click();
        await expect.poll(() => page.evaluate(() => window.AnkiApp.state.pdfTabs.length)).toBe(1);

        // Desktop step 2 copy should not mention Apple Pencil / 0.3s long-press
        await expect(page.locator('#tour-body')).not.toContainText(/0\.3s|0,3 s|Apple Pencil/i);

        // Step through Part 1 until Part 2 Hub opens (cap at 8 clicks)
        for (let i = 0; i < 8; i++) {
            if (await page.locator('#tour-hub').isVisible()) break;
            await page.locator('#btn-tour-next').click();
            await page.waitForTimeout(120);
        }

        await expect(page.locator('#tour-hub')).toBeVisible();
        await expect(page.locator('#tour-hub-list .tour-topic-card[data-topic="quick-edit"]')).toBeVisible();
        await expect(page.locator('#tour-hub-list .tour-topic-card[data-topic="decks"]')).toBeVisible();
        await page.locator('#btn-tour-hub-close').click();
        await expect(page.locator('#tour-hub')).toBeHidden();

        expect(errors).toEqual([]);
    });

    test('Every Part 2 feature guide topic opens cleanly and returns to the hub', async ({ page }) => {
        const errors = await openApp(page, { skipTour: true, lang: 'en' });

        await page.locator('#btn-help').click();
        await page.locator('#btn-replay-topics').click();
        await expect(page.locator('#tour-hub')).toBeVisible();

        const topicIds = await page.locator('#tour-hub-list .tour-topic-card').evaluateAll((els) =>
            els.map((el) => el.dataset.topic).filter(Boolean)
        );
        expect(topicIds.length).toBeGreaterThanOrEqual(7);

        for (const id of topicIds) {
            await page.locator(`#tour-hub-list .tour-topic-card[data-topic="${id}"]`).click();
            await expect(page.locator('#tour-tooltip')).toBeVisible();
            await expect(page.locator('#tour-title')).not.toBeEmpty();
            // Return to hub via Back to topics / skip button
            await page.locator('#btn-tour-skip').click();
            await expect(page.locator('#tour-hub')).toBeVisible();
        }

        await page.locator('#btn-tour-hub-close').click();
        await expect(page.locator('#tour-hub')).toBeHidden();

        expect(errors).toEqual([]);
    });

    test('Tour preserves existing Front draft across full Part 1 walkthrough and reload', async ({ page }) => {
        const errors = await openApp(page, { lang: 'en' });

        await page.locator('#card-front').fill('My precious unsaved draft');
        await expect(page.locator('#apkg-queue-count')).toContainText('No cards yet');

        // Launch tour from help button
        await page.locator('#btn-help').click();
        await page.locator('#btn-replay-tour').click();
        await expect(page.locator('#tour-overlay')).toBeVisible();

        // Step through all Part 1 steps (including Export step)
        for (let i = 0; i < 12; i++) {
            if (await page.locator('#tour-hub').isVisible()) break;
            await page.locator('#btn-tour-next').click();
            await page.waitForTimeout(120);
        }
        await expect(page.locator('#tour-hub')).toBeVisible();
        await page.locator('#btn-tour-hub-close').click();
        await expect(page.locator('#tour-hub')).toBeHidden();

        // Draft must survive intact & synthetic demo card must be removed
        await expect(page.locator('#card-front')).toHaveValue('My precious unsaved draft');
        await expect(page.locator('#apkg-queue-count')).toContainText('No cards yet');

        // Survives reload too
        await page.reload();
        await expect(page.locator('#card-front')).toHaveValue('My precious unsaved draft');

        expect(errors).toEqual([]);
    });

    test('Shortcuts ignore key repeat, respect other editable fields, pause during tour, and tour restores Anki mode', async ({ page }) => {
        const errors = await openApp(page, { lang: 'en' });

        // Queue one card, then test repeated Ctrl+Enter doesn't duplicate
        await page.locator('#card-front').fill('Q1');
        await page.locator('#card-back').fill('A1');
        await page.evaluate(() => {
            const ev1 = new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, repeat: true, bubbles: true, cancelable: true });
            document.dispatchEvent(ev1);
        });
        await expect(page.locator('#apkg-queue-count')).toContainText('No cards yet');

        await page.locator('#btn-submit').click();
        await expect(page.locator('#apkg-queue-count')).toContainText('1 card');

        // Queue a second card so we have 2 cards to verify repeated Ctrl+Z
        await page.locator('#card-front').fill('Q2');
        await page.locator('#card-back').fill('A2');
        await page.locator('#btn-submit').click();
        await expect(page.locator('#apkg-queue-count')).toContainText('2 cards');

        // Ctrl+Z inside tag input must NOT undo a queued card
        await page.locator('#btn-toggle-tags').click();
        await page.locator('#card-tags-input').focus();
        await page.locator('#card-tags-input').fill('math');
        await page.evaluate(() => {
            const input = document.getElementById('card-tags-input');
            const ev = new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true });
            input.dispatchEvent(ev);
        });
        await expect(page.locator('#apkg-queue-count')).toContainText('2 cards');

        // Repeated Ctrl+Z (repeat: true) must NOT undo a queued card
        await page.locator('#card-front').focus();
        await page.evaluate(() => {
            const ev = new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, repeat: true, bubbles: true, cancelable: true });
            document.dispatchEvent(ev);
        });
        await expect(page.locator('#apkg-queue-count')).toContainText('2 cards');

        // Switch to Anki (direct) mode via Settings, start tour, verify mode switches to apkg and shortcuts are ignored
        await page.locator('#btn-settings').click();
        await page.locator('#btn-mode-direct').click();
        await page.locator('#btn-close-settings-modal').click();
        expect(await page.evaluate(() => window.AnkiApp.state.appMode)).toBe('direct');

        await page.locator('#btn-help').click();
        await page.locator('#btn-replay-tour').click();
        await expect(page.locator('#tour-overlay')).toBeVisible();
        expect(await page.evaluate(() => window.AnkiApp.state.appMode)).toBe('apkg');

        await page.evaluate(() => {
            document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true, cancelable: true }));
            document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true }));
        });
        await expect(page.locator('#apkg-queue-count')).toContainText('2 cards');

        // Closing the tour restores previous Anki (direct) mode
        await page.locator('#btn-tour-skip').click();
        await expect(page.locator('#tour-overlay')).toBeHidden();
        expect(await page.evaluate(() => window.AnkiApp.state.appMode)).toBe('direct');

        expect(errors).toEqual([]);
    });
});
