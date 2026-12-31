const path = require('path');
const fs = require('fs');
const os = require('os');
const { test, expect } = require('@playwright/test');
const { openApp, readDownloadBuffer, dragBox } = require('./helpers');

test.describe('Export bar stacking & WebP Capture / Crop tool', () => {
    test('#apkg-export-bar stacks card count and deck count vertically on a single row at 370px width', async ({ page }) => {
        const errors = await openApp(page, { lang: 'fr' });

        await page.evaluate(() => {
            document.getElementById('left-panel').style.width = '370px';
            window.AnkiApp.exporter.setMode('apkg');
            window.AnkiApp.exporter.setPathSegments(['PCSI2']);
            window.AnkiApp.exporter.addSyntheticDemoCard('Q1', 'A1');
            window.AnkiApp.exporter.addSyntheticDemoCard('Q2', 'A2');
            window.AnkiApp.exporter.setPathSegments(['PCSI2', 'Physique']);
            window.AnkiApp.exporter.addSyntheticDemoCard('Q3', 'A3');
        });

        const countBtn = page.locator('#apkg-queue-count');
        await expect(countBtn.locator('.apkg-queue-main')).toHaveText('3 cartes prêtes');
        await expect(countBtn.locator('.apkg-queue-sub')).toHaveText('2 paquets');

        const layout = await page.evaluate(() => {
            const bar = document.getElementById('apkg-export-bar');
            const main = document.querySelector('#apkg-queue-count .apkg-queue-main').getBoundingClientRect();
            const sub = document.querySelector('#apkg-queue-count .apkg-queue-sub').getBoundingClientRect();
            const newDeck = document.getElementById('btn-new-deck-bar').getBoundingClientRect();
            const exportBtn = document.getElementById('btn-open-export-modal').getBoundingClientRect();
            const barRect = bar.getBoundingClientRect();
            return {
                stacked: sub.top >= main.bottom - 1,
                sameRow: Math.abs(newDeck.top - exportBtn.top) <= 2 && Math.abs(newDeck.top - (barRect.top + (barRect.height - newDeck.height) / 2)) <= 6,
                barHeight: Math.round(barRect.height),
                overflow: bar.scrollWidth > bar.clientWidth
            };
        });

        expect(layout.stacked).toBe(true);
        expect(layout.sameRow).toBe(true);
        expect(layout.barHeight).toBeLessThanOrEqual(60);
        expect(layout.overflow).toBe(false);
        expect(errors).toEqual([]);
    });

    test('WebP Capture mode imports PNG, auto-opens crop stage, extracts, crops, rotates, resets, downloads .webp & .zip', async ({ page }) => {
        const errors = await openApp(page, { lang: 'en' });

        // Open Paths modal and launch WebP Capture mode
        await page.locator('#btn-open-apkg-paths').click();
        await expect(page.locator('#apkg-paths-webp-launcher')).toBeVisible();
        await page.locator('#btn-open-webp-mode').click();
        await expect(page.locator('#webp-tool-panel')).toBeVisible();
        await expect(page.locator('#left-panel-scroll')).toBeHidden();
        await expect(page.locator('#left-panel-footer')).toBeHidden();

        // Generate a realistic 800x500 PNG screenshot on disk
        const pngBytes = await page.evaluate(() => {
            const c = document.createElement('canvas');
            c.width = 2000;
            c.height = 1200;
            const ctx = c.getContext('2d');
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, c.width, c.height);
            const grad = ctx.createLinearGradient(0, 0, c.width, c.height);
            grad.addColorStop(0, '#1e293b');
            grad.addColorStop(1, '#64748b');
            ctx.fillStyle = grad;
            ctx.fillRect(80, 80, 1840, 1040);
            ctx.fillStyle = '#ffffff';
            ctx.font = 'bold 48px sans-serif';
            ctx.fillText('WebP Test Chart', 140, 220);
            for (let i = 0; i < 1600; i++) {
                ctx.fillStyle = `rgba(${i % 255}, ${(i * 5) % 255}, ${(i * 11) % 255}, 0.25)`;
                ctx.fillRect((i * 73) % 1700 + 120, (i * 41) % 750 + 260, 6, 6);
            }
            const b64 = c.toDataURL('image/png').split(',')[1];
            const bin = atob(b64);
            return Array.from(bin, (ch) => ch.charCodeAt(0));
        });
        const tmpPng = path.join(os.tmpdir(), `anki_webp_test_${Date.now()}.png`);
        fs.writeFileSync(tmpPng, Buffer.from(pngBytes));

        try {
            // Import PNG -> converts to WebP & auto-opens crop stage at full native resolution
            await page.locator('#webp-file-input').setInputFiles(tmpPng);
            await expect(page.locator('.webp-item-card')).toHaveCount(1);
            await expect(page.locator('#webp-image-stage')).toBeVisible();

            const firstSrc = await page.locator('.webp-item-card img').first().getAttribute('src');
            expect(firstSrc).toMatch(/^data:image\/webp;/i);

            const stageCanvas = page.locator('#webp-stage-canvas');
            const initialDims = await stageCanvas.evaluate((c) => ({ w: c.width, h: c.height }));
            expect(initialDims).toEqual({ w: 2000, h: 1200 });

            // Zoom controls increase, decrease, and fit canvas display size
            const baseDispW = await stageCanvas.evaluate((c) => c.getBoundingClientRect().width);
            await page.locator('#btn-webp-zoom-in').click();
            const zoomedInW = await stageCanvas.evaluate((c) => c.getBoundingClientRect().width);
            expect(zoomedInW).toBeGreaterThan(baseDispW * 1.15);
            await page.locator('#btn-webp-zoom-out').click();
            const zoomedOutW = await stageCanvas.evaluate((c) => c.getBoundingClientRect().width);
            expect(zoomedOutW).toBeLessThan(zoomedInW * 0.9);
            await page.locator('#btn-webp-zoom-fit').click();
            await expect.poll(() => stageCanvas.evaluate((c, target) => Math.abs(c.getBoundingClientRect().width - target), baseDispW)).toBeLessThan(2);

            // Crop buttons stay disabled before selection
            await expect(page.locator('#btn-webp-crop-replace')).toBeDisabled();
            await expect(page.locator('#btn-webp-crop-extract')).toBeDisabled();

            // Drag a 50% x 50% box on the canvas
            await dragBox(page, stageCanvas, 0.2, 0.2, 0.7, 0.7, 8);
            await expect(page.locator('#webp-crop-box')).toBeVisible();
            await expect(page.locator('#btn-webp-crop-replace')).toBeEnabled();
            await expect(page.locator('#btn-webp-crop-extract')).toBeEnabled();

            // Extract region -> creates 2nd WebP item while keeping original open
            await page.locator('#btn-webp-crop-extract').click();
            await expect(page.locator('.webp-item-card')).toHaveCount(2);
            const secondSrc = await page.locator('.webp-item-card img').nth(1).getAttribute('src');
            expect(secondSrc).toMatch(/^data:image\/webp;/i);

            // Rotate right -> swaps width/height (2000x1200 -> 1200x2000)
            await page.locator('#btn-webp-rotate-right').click();
            await expect.poll(() => stageCanvas.evaluate((c) => `${c.width}x${c.height}`)).toBe('1200x2000');

            // Flip horizontal keeps dimensions
            await page.locator('#btn-webp-flip-h').click();
            await expect.poll(() => stageCanvas.evaluate((c) => `${c.width}x${c.height}`)).toBe('1200x2000');

            // Drag and crop-replace on rotated image
            await dragBox(page, stageCanvas, 0.1, 0.1, 0.6, 0.6, 8);
            await page.locator('#btn-webp-crop-replace').click();
            await expect.poll(() => stageCanvas.evaluate((c) => c.width)).toBeLessThan(900);

            // Reset restores original 2000x1200 dimensions
            await page.locator('#btn-webp-reset').click();
            await expect.poll(() => stageCanvas.evaluate((c) => `${c.width}x${c.height}`)).toBe('2000x1200');

            // Escape closes stage (stays in WebP mode)
            await page.keyboard.press('Escape');
            await expect(page.locator('#webp-image-stage')).toBeHidden();
            await expect(page.locator('#webp-tool-panel')).toBeVisible();

            // Re-open via Edit button
            await page.locator('.webp-item-card [data-webp-action="edit"]').first().click();
            await expect(page.locator('#webp-image-stage')).toBeVisible();

            // Single .webp download
            const singleDlPromise = page.waitForEvent('download');
            await page.locator('.webp-item-card [data-webp-action="download"]').first().click();
            const singleDl = await singleDlPromise;
            expect(singleDl.suggestedFilename()).toMatch(/\.webp$/i);
            const singleBuf = await readDownloadBuffer(singleDl);
            expect(singleBuf.subarray(0, 4).toString('ascii')).toBe('RIFF');
            expect(singleBuf.subarray(8, 12).toString('ascii')).toBe('WEBP');

            // Batch .zip download verified with JSZip
            const zipDlPromise = page.waitForEvent('download');
            await page.locator('#btn-webp-download-zip').click();
            const zipDl = await zipDlPromise;
            expect(zipDl.suggestedFilename()).toMatch(/\.zip$/i);
            const zipBuf = await readDownloadBuffer(zipDl);
            expect(zipBuf.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]))).toBe(true);

            const zipEntries = await page.evaluate(async (arr) => {
                const z = await window.JSZip.loadAsync(new Uint8Array(arr));
                return Object.keys(z.files);
            }, Array.from(zipBuf));
            expect(zipEntries).toHaveLength(2);
            expect(zipEntries.every((n) => n.endsWith('.webp'))).toBe(true);

            // Exit WebP mode cleanly restores card editor
            await page.locator('#btn-exit-webp-mode').click();
            await expect(page.locator('#webp-tool-panel')).toBeHidden();
            await expect(page.locator('#webp-image-stage')).toBeHidden();
            await expect(page.locator('#left-panel-scroll')).toBeVisible();
            await expect(page.locator('#left-panel-footer')).toBeVisible();

            expect(errors).toEqual([]);
        } finally {
            try { fs.unlinkSync(tmpPng); } catch {}
        }
    });
});
