const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { FIXTURES, openApp, dragBox } = require('./helpers');

async function inspectApkgBlob(page, download) {
    const filePath = await download.path();
    const b64 = fs.readFileSync(filePath).toString('base64');
    return page.evaluate(async (zipB64) => {
        if (typeof window.__ANKI_ENSURE_APKG_LIBS__ === 'function') {
            await window.__ANKI_ENSURE_APKG_LIBS__();
        }
        const raw = atob(zipB64);
        const bytes = new Uint8Array(raw.length);
        for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
        const zip = await window.JSZip.loadAsync(bytes);
        const mediaJson = await zip.file('media').async('string');
        const mediaMap = JSON.parse(mediaJson);
        const mediaKeys = Object.keys(mediaMap);
        const dbBytes = await zip.file('collection.anki2').async('uint8array');

        const opts = {};
        if (window.__SQL_WASM_B64__) {
            const wRaw = atob(window.__SQL_WASM_B64__);
            const wBytes = new Uint8Array(wRaw.length);
            for (let i = 0; i < wRaw.length; i++) wBytes[i] = wRaw.charCodeAt(i);
            opts.wasmBinary = wBytes.buffer;
        } else {
            opts.locateFile = (f) => `lib/${f}`;
        }
        const SQL = await window.initSqlJs(opts);
        const db = new SQL.Database(dbBytes);
        const res = db.exec('SELECT id, tags, flds FROM notes ORDER BY id ASC');
        const notes = res[0]
            ? res[0].values.map(([id, tags, flds]) => ({
                id,
                tags,
                fields: String(flds).split('\x1f')
            }))
            : [];
        db.close();
        return {
            zipFiles: Object.keys(zip.files).sort(),
            mediaMap,
            mediaCount: mediaKeys.length,
            notes
        };
    }, b64);
}

test.describe('SVG Overlays, Occlusions, WebP WASM, Resolution Presets & Tags', () => {
    test('Split occlusion with 2 masks + annotations exports 1 shared media file, opaque masks, escaped XML & exact SVG/img alignment', async ({ page }) => {
        const errors = await openApp(page);

        await page.locator('#btn-quick-edit').click();
        await page.locator('#file-input').setInputFiles(FIXTURES.handout);
        const overlay = page.locator('.pdf-page-wrapper canvas.overlay-canvas').first();
        await overlay.waitFor({ state: 'visible' });

        await dragBox(page, overlay, 0.1, 0.06, 0.85, 0.28);
        await expect(page.locator('#annotate-modal')).toBeVisible();
        const annCanvas = page.locator('#ann-canvas');
        await annCanvas.waitFor({ state: 'visible' });

        // Draw 2 occlusion masks
        await page.locator('[data-ann-tool="mask"]').click();
        await dragBox(page, annCanvas, 0.12, 0.25, 0.45, 0.65);
        await dragBox(page, annCanvas, 0.55, 0.2, 0.88, 0.6);

        // Draw arrow, rect, pen, and text with XML/HTML special chars
        await page.locator('[data-ann-tool="arrow"]').click();
        await dragBox(page, annCanvas, 0.1, 0.1, 0.35, 0.22);
        await page.locator('[data-ann-tool="rect"]').click();
        await dragBox(page, annCanvas, 0.6, 0.65, 0.9, 0.88);
        await page.locator('[data-ann-tool="pen"]').click();
        await dragBox(page, annCanvas, 0.15, 0.75, 0.4, 0.85);
        await page.locator('[data-ann-tool="text"]').click();
        const cBox = await annCanvas.boundingBox();
        await page.mouse.click(cBox.x + cBox.width * 0.2, cBox.y + cBox.height * 0.82);
        await expect(page.locator('#ann-text-popover')).toBeVisible();
        await page.locator('#ann-text-input').fill('<a & "b" \'c\'>');
        await page.locator('#btn-ann-text-ok').click();

        // Split to Masked Front + Revealed Back
        await page.locator('#btn-ann-save-split').click();
        await expect(page.locator('#annotate-modal')).toBeHidden();

        // Verify live preview uses SVG overlays over 1 shared base image
        const liveCheck = await page.evaluate(() => {
            const r = window.AnkiApp.state.captures.recto[0];
            const v = window.AnkiApp.state.captures.verso[0];
            return {
                sameBaseDataUrl: r.dataUrl === v.dataUrl,
                rOrigNull: r.originalDataUrl === null,
                vOrigNull: v.originalDataUrl === null,
                rMaskCount: r.annotations.filter((o) => o.type === 'mask').length,
                vMaskCount: v.annotations.filter((o) => o.type === 'mask').length,
                vNonMaskCount: v.annotations.filter((o) => o.type !== 'mask').length,
                rSvgCount: document.querySelectorAll('#recto-container svg[data-ann-overlay="1"]').length,
                vSvgCount: document.querySelectorAll('#verso-container svg[data-ann-overlay="1"]').length
            };
        });
        expect(liveCheck.sameBaseDataUrl).toBe(true);
        expect(liveCheck.rOrigNull).toBe(true);
        expect(liveCheck.vOrigNull).toBe(true);
        expect(liveCheck.rMaskCount).toBe(2);
        expect(liveCheck.vMaskCount).toBe(0);
        expect(liveCheck.vNonMaskCount).toBeGreaterThanOrEqual(4);
        expect(liveCheck.rSvgCount).toBe(1);
        expect(liveCheck.vSvgCount).toBe(1);

        // Verify alignment of live preview SVG & img
        const previewDrift = await page.evaluate(() => {
            const wrap = document.querySelector('#recto-container .capture-preview-wrap');
            const imgRect = wrap.querySelector('img').getBoundingClientRect();
            const svgRect = wrap.querySelector('svg').getBoundingClientRect();
            return {
                left: Math.abs(imgRect.left - svgRect.left),
                top: Math.abs(imgRect.top - svgRect.top),
                right: Math.abs(imgRect.right - svgRect.right),
                bottom: Math.abs(imgRect.bottom - svgRect.bottom)
            };
        });
        expect(previewDrift.left).toBeLessThan(1);
        expect(previewDrift.top).toBeLessThan(1);
        expect(previewDrift.right).toBeLessThan(1);
        expect(previewDrift.bottom).toBeLessThan(1);

        // Add card to APKG queue
        await page.locator('#btn-submit').click();
        await expect(page.locator('#apkg-queue-count')).toContainText('1');

        // Re-edit the queued card and verify annotations & SVG overlay survived round-trip
        await page.locator('#btn-open-export-modal').click();
        await expect(page.locator('#export-apkg-modal')).toBeVisible();
        await page.locator('#apkg-modal-card-list button[title*="Edit"], #apkg-modal-card-list button[title*="Modifier"]').first().click();
        await expect(page.locator('#recto-container svg[data-ann-overlay="1"]')).toHaveCount(1);
        await expect(page.locator('#verso-container svg[data-ann-overlay="1"]')).toHaveCount(1);
        await page.locator('#btn-cancel-edit-card').click();

        // Export .apkg and inspect zip + SQLite
        await page.locator('#btn-open-export-modal').click();
        const dlPromise = page.waitForEvent('download');
        await page.locator('#btn-download-apkg').click();
        const apkg = await inspectApkgBlob(page, await dlPromise);

        expect(apkg.mediaCount).toBe(1);
        expect(apkg.notes).toHaveLength(1);
        const [frontHtml, backHtml] = apkg.notes[0].fields;

        const frontSrc = /<img[^>]+src="([^"]+)"/.exec(frontHtml)?.[1];
        const backSrc = /<img[^>]+src="([^"]+)"/.exec(backHtml)?.[1];
        expect(frontSrc).toBeTruthy();
        expect(backSrc).toBe(frontSrc);

        // Front has 2 opaque masks + escaped XML text + margin:0!important
        expect((frontHtml.match(/fill-opacity="1"/g) || []).length).toBe(2);
        expect(frontHtml).toContain('&lt;a &amp; &quot;b&quot; &#39;c&#39;&gt;');
        expect(frontHtml).toContain('margin:0!important');
        expect(frontHtml).toContain('<svg');

        // Back has 0 masks while preserving non-mask annotations
        expect((backHtml.match(/fill-opacity="1"/g) || []).length).toBe(0);
        expect(backHtml).toContain('<svg');
        expect(backHtml).toContain('&lt;a &amp; &quot;b&quot; &#39;c&#39;&gt;');

        // Real DOM alignment check under Anki's DEFAULT_MODEL_CSS at 900px and 320px widths
        for (const containerW of [900, 320]) {
            const drift = await page.evaluate(async (width) => {
                const host = document.createElement('div');
                host.style.cssText = `position:fixed;left:-9999px;top:0;width:${width}px;font-size:20px;text-align:center;line-height:1.5;`;
                const style = document.createElement('style');
                style.textContent = `.anki-test-card img { max-width: 100%; height: auto; margin: 8px auto; display: block; }`;
                const card = document.createElement('div');
                card.className = 'anki-test-card';
                const c = document.createElement('canvas');
                c.width = 640;
                c.height = 360;
                const ctx = c.getContext('2d');
                ctx.fillStyle = '#eee';
                ctx.fillRect(0, 0, 640, 360);
                const dataUrl = c.toDataURL('image/png');
                const ops = [
                    { type: 'mask', x1: 0.1, y1: 0.2, x2: 0.5, y2: 0.7, color: '#dc2626' },
                    { type: 'text', x: 0.2, y: 0.85, text: 'Hello <world>', color: '#2563eb', sizeRatio: 0.04 }
                ];
                card.innerHTML = window.AnkiApp.utils.buildAnnotatedImageHtml(dataUrl, ops, 640, 360);
                host.appendChild(style);
                host.appendChild(card);
                document.body.appendChild(host);
                const img = card.querySelector('img');
                if (!img.complete) await new Promise((res) => { img.onload = res; img.onerror = res; });
                const svg = card.querySelector('svg');
                const ir = img.getBoundingClientRect();
                const sr = svg.getBoundingClientRect();
                host.remove();
                return {
                    left: Math.abs(ir.left - sr.left),
                    top: Math.abs(ir.top - sr.top),
                    right: Math.abs(ir.right - sr.right),
                    bottom: Math.abs(ir.bottom - sr.bottom),
                    w: ir.width,
                    h: ir.height
                };
            }, containerW);
            expect(drift.w).toBeGreaterThan(0);
            expect(drift.h).toBeGreaterThan(0);
            expect(drift.left).toBeLessThan(1);
            expect(drift.top).toBeLessThan(1);
            expect(drift.right).toBeLessThan(1);
            expect(drift.bottom).toBeLessThan(1);
        }

        expect(errors).toEqual([]);
    });

    test('Pure occlusion (masks only) exports plain <img> with no <svg> on Back and 1 media file', async ({ page }) => {
        const errors = await openApp(page);

        await page.locator('#btn-quick-edit').click();
        await page.locator('#file-input').setInputFiles(FIXTURES.handout);
        const overlay = page.locator('.pdf-page-wrapper canvas.overlay-canvas').first();
        await overlay.waitFor({ state: 'visible' });

        await dragBox(page, overlay, 0.1, 0.06, 0.85, 0.28);
        await expect(page.locator('#annotate-modal')).toBeVisible();
        await page.locator('[data-ann-tool="mask"]').click();
        await dragBox(page, page.locator('#ann-canvas'), 0.2, 0.2, 0.8, 0.8);
        await page.locator('#btn-ann-save-split').click();
        await expect(page.locator('#annotate-modal')).toBeHidden();

        await page.locator('#btn-submit').click();
        await page.locator('#btn-open-export-modal').click();
        const dlPromise = page.waitForEvent('download');
        await page.locator('#btn-download-apkg').click();
        const apkg = await inspectApkgBlob(page, await dlPromise);

        expect(apkg.mediaCount).toBe(1);
        const [frontHtml, backHtml] = apkg.notes[0].fields;
        expect(frontHtml).toContain('<svg');
        expect(backHtml).not.toContain('<svg');
        expect(backHtml).toMatch(/^<img src="[^"]+">$/);

        expect(errors).toEqual([]);
    });

    test('Degenerate/extreme annotation ops never throw or produce NaN/malformed SVG or unsafe colors', async ({ page }) => {
        const errors = await openApp(page);

        const result = await page.evaluate(() => {
            const { buildAnnotationSvg, buildAnnotatedImageHtml, sanitizeSvgColor } = window.AnkiApp.utils;
            const badColor = sanitizeSvgColor('red" onclick="alert(1)', '#dc2626');
            const emptyOut = buildAnnotationSvg([], 400, 300);
            const nullOut = buildAnnotationSvg(null, 400, 300);
            const degenerate = buildAnnotationSvg([
                { type: 'mask', x1: 0.9, y1: 0.8, x2: 0.1, y2: 0.2, color: 'javascript:alert(1)' },
                { type: 'mask', x1: -0.5, y1: -0.5, x2: 1.5, y2: 1.5, color: '#000' },
                { type: 'arrow', x1: 0.5, y1: 0.5, x2: 0.5, y2: 0.5, color: '#ff0000' },
                { type: 'arrow', x1: NaN, y1: 0.1, x2: Infinity, y2: 0.9, color: '#ff0000' },
                { type: 'pen', points: [{ x: 0.3, y: 0.4 }], color: '#00ff00', widthRatio: 0.01 },
                { type: 'pen', points: [{ x: NaN, y: 0.2 }, null, { x: 0.1, y: 0.1 }, { x: 0.2, y: 0.2 }], color: '#123456' },
                { type: 'rect', x1: 0.5, y1: 0.5, x2: 0.5001, y2: 0.5001, color: '#000' },
                { type: 'text', x: 0.5, y: 0.5, text: '   ', color: '#000' },
                { type: 'text', x: 0.5, y: 0.5, text: '<script>alert("x")</script>', color: '#dc2626' },
                { type: 'unknown', x: 0, y: 0 },
                null
            ], 0, 0);
            const allDegenerate = buildAnnotationSvg([
                { type: 'arrow', x1: 0.5, y1: 0.5, x2: 0.5, y2: 0.5 },
                { type: 'text', x: 0.5, y: 0.5, text: '' }
            ], 300, 200);
            const wrapped = buildAnnotatedImageHtml('x.webp', [{ type: 'mask', x1: 0.1, y1: 0.1, x2: 0.5, y2: 0.5 }], 300, 200);

            const parser = new DOMParser();
            const parsedDoc = parser.parseFromString(degenerate, 'image/svg+xml');
            const parseError = parsedDoc.querySelector('parsererror');
            return {
                badColor,
                emptyOut,
                nullOut,
                allDegenerate,
                hasNaN: /\b(NaN|Infinity|undefined)\b/.test(degenerate),
                hasScript: /<script/i.test(degenerate),
                hasOnclick: /onclick=/i.test(degenerate),
                hasJavascript: /javascript:/i.test(degenerate),
                xmlValid: !parseError,
                hasWrapper: wrapped.includes('class="anki-ann-wrap')
            };
        });

        expect(result.badColor).toBe('#dc2626');
        expect(result.emptyOut).toBe('');
        expect(result.nullOut).toBe('');
        expect(result.allDegenerate).toBe('');
        expect(result.hasNaN).toBe(false);
        expect(result.hasScript).toBe(false);
        expect(result.hasOnclick).toBe(false);
        expect(result.hasJavascript).toBe(false);
        expect(result.xmlValid).toBe(true);
        expect(result.hasWrapper).toBe(true);
        expect(errors).toEqual([]);
    });

    test('WebP WASM encoder works on 1x1 and 1400x900 canvases with valid RIFF/WEBP header', async ({ page }) => {
        const errors = await openApp(page);

        const res = await page.evaluate(async () => {
            const checkWebp = (dataUrl) => {
                if (!dataUrl.startsWith('data:image/webp;base64,')) return { ok: false, reason: 'bad prefix' };
                const b64 = dataUrl.slice('data:image/webp;base64,'.length);
                const bin = atob(b64);
                const riff = bin.slice(0, 4);
                const webp = bin.slice(8, 12);
                return { ok: riff === 'RIFF' && webp === 'WEBP', bytes: bin.length, riff, webp };
            };

            const c1 = document.createElement('canvas');
            c1.width = 1;
            c1.height = 1;
            c1.getContext('2d').fillStyle = '#ff0000';
            c1.getContext('2d').fillRect(0, 0, 1, 1);

            const c2 = document.createElement('canvas');
            c2.width = 1400;
            c2.height = 900;
            const ctx2 = c2.getContext('2d');
            const grad = ctx2.createLinearGradient(0, 0, 1400, 900);
            grad.addColorStop(0, '#0f172a');
            grad.addColorStop(1, '#22c55e');
            ctx2.fillStyle = grad;
            ctx2.fillRect(0, 0, 1400, 900);
            ctx2.fillStyle = '#ffffff';
            ctx2.font = 'bold 48px sans-serif';
            ctx2.fillText('E = mc^2', 200, 400);

            const smallDirect = await window.AnkiApp.utils.encodeCanvasToWebpWasm(c1, 0.8);
            const largeAsync = await window.AnkiApp.utils.compressCanvasToDataUrlAsync(c2, { forceWasm: true, webpQuality: 0.78 });

            return {
                small: checkWebp(smallDirect),
                large: checkWebp(largeAsync)
            };
        });

        expect(res.small.ok).toBe(true);
        expect(res.small.bytes).toBeGreaterThan(12);
        expect(res.large.ok).toBe(true);
        expect(res.large.bytes).toBeGreaterThan(100);
        expect(errors).toEqual([]);
    });

    test('Capture resolution presets change output dimensions, persist across reload & round-trip in JSON config', async ({ page }) => {
        const errors = await openApp(page);

        const sizes = await page.evaluate(async () => {
            const c = document.createElement('canvas');
            c.width = 2400;
            c.height = 1600;
            const ctx = c.getContext('2d');
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, 2400, 1600);
            ctx.fillStyle = '#111827';
            for (let i = 0; i < 60; i++) ctx.fillRect(i * 38, (i * 23) % 1500, 20, 40);

            const measure = async (url) => new Promise((resolve) => {
                const img = new Image();
                img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight, len: url.length });
                img.src = url;
            });

            window.AnkiApp.utils.setCaptureQuality('compact');
            const compactUrl = await window.AnkiApp.utils.compressCanvasToDataUrlAsync(c);
            const compact = await measure(compactUrl);

            window.AnkiApp.utils.setCaptureQuality('high');
            const highUrl = await window.AnkiApp.utils.compressCanvasToDataUrlAsync(c);
            const high = await measure(highUrl);

            return { compact, high };
        });

        expect(sizes.compact.w).toBeLessThanOrEqual(1000);
        expect(sizes.high.w).toBeGreaterThan(sizes.compact.w);
        expect(sizes.high.len).toBeGreaterThan(sizes.compact.len);

        // UI button click inside collapsed advanced drawer & persistence across reload
        await page.evaluate(() => window.AnkiApp.utils.setCaptureQuality('standard'));
        await page.locator('#config-advanced-details summary').click();
        await expect(page.locator('#capture-quality-hint')).toContainText(/Recommended|Recommandé/i);
        await page.locator('[data-capture-quality="compact"]').click();
        await expect(page.locator('[data-capture-quality="compact"]')).toHaveAttribute('aria-pressed', 'true');
        await expect(page.locator('#quality-summary-label')).toHaveText(/Compact/i);
        await expect(page.locator('#capture-quality-hint')).toContainText(/Smallest|légers/i);
        await page.reload();
        await page.locator('#btn-submit').waitFor({ state: 'visible' });
        await expect(page.locator('#quality-summary-label')).toHaveText(/Compact/i);
        await page.locator('#config-advanced-details summary').click();
        await expect(page.locator('[data-capture-quality="compact"]')).toHaveAttribute('aria-pressed', 'true');

        // JSON config round-trip
        const cfg = await page.evaluate(() => window.AnkiApp.config.buildConfig());
        expect(cfg.settings.captureQuality).toBe('compact');
        await page.locator('[data-capture-quality="high"]').click();
        await expect(page.locator('[data-capture-quality="high"]')).toHaveAttribute('aria-pressed', 'true');
        await expect(page.locator('#quality-summary-label')).toHaveText(/High|Haute/i);
        await expect(page.locator('#capture-quality-hint')).toContainText(/Maximum|maximale/i);
        await page.evaluate((c) => window.AnkiApp.config.applyConfig(c), cfg);
        await expect(page.locator('[data-capture-quality="compact"]')).toHaveAttribute('aria-pressed', 'true');

        expect(errors).toEqual([]);
    });

    test('Tags: collapsed by default, summary badge, Enter/Space/comma/dedup/uncommitted submit, saved tags, sticky toggle, undo, .apkg SQLite & search, config sync', async ({ page }) => {
        const errors = await openApp(page);

        // Tags sits as its own subtle bar outside Settings (still reachable when Settings is collapsed)
        const tagsPlacement = await page.evaluate(() => {
            const cfg = document.getElementById('config-content');
            const tags = document.getElementById('tags-section');
            return Boolean(cfg && tags && !cfg.contains(tags));
        });
        expect(tagsPlacement).toBe(true);
        await expect(page.locator('#btn-toggle-tags')).toHaveAttribute('aria-expanded', 'false');
        await expect(page.locator('#tags-content')).toBeHidden();
        // Collapse Settings -> Tags remains accessible and clickable
        await page.locator('#btn-toggle-config').click();
        await expect(page.locator('#config-content')).toBeHidden();
        await page.locator('#btn-toggle-tags').click();
        await expect(page.locator('#btn-toggle-tags')).toHaveAttribute('aria-expanded', 'true');
        await expect(page.locator('#tags-content')).toBeVisible();
        await page.locator('#btn-toggle-config').click();

        const tagsInput = page.locator('#card-tags-input');

        // Enter, comma, space & case-insensitive dedup
        await tagsInput.fill('ch1');
        await tagsInput.press('Enter');
        await tagsInput.fill('CH1,');
        await tagsInput.press('Enter');
        await tagsInput.fill('exam');
        await tagsInput.press('Space');
        await expect(page.locator('#active-tags-list .tag-chip')).toHaveCount(2);

        // Save active tags as quick-access
        await page.locator('#btn-save-tag').click();
        await expect(page.locator('#saved-tags-list .saved-tag-pill')).toHaveCount(2);

        // Undo removes last tag addition
        await page.locator('#btn-undo').click();
        await expect(page.locator('#active-tags-list .tag-chip')).toHaveCount(1);

        // Toggle saved tag back ON via quick-access chip
        await page.locator('#saved-tags-list .saved-tag-toggle', { hasText: 'exam' }).click();
        await expect(page.locator('#active-tags-list .tag-chip')).toHaveCount(2);

        // Leave an uncommitted tag in input; submitting should commit it too
        await tagsInput.fill('  draft_tag  ');
        await page.locator('#card-front').fill('Card with tags');
        await page.locator('#card-back').fill('Answer 1');
        await page.locator('#btn-submit').click();

        // Sticky Keep is ON by default -> tags remain active
        await expect(page.locator('#active-tags-list .tag-chip')).toHaveCount(3);

        // Collapse Tags accordion -> compact kept summary & bookmark icon show in header
        await page.locator('#btn-toggle-tags').click();
        await expect(page.locator('#tags-content')).toBeHidden();
        await expect(page.locator('#tags-header-summary')).toContainText(/3 (kept|gardés)/i);
        await expect(page.locator('#tags-collapsed-keep-icon')).toBeVisible();
        await page.locator('#btn-toggle-tags').click();
        await expect(page.locator('#tags-content')).toBeVisible();

        // Turn sticky Keep OFF -> submit clears tags
        await page.locator('#btn-tags-sticky').click();
        await expect(page.locator('#btn-tags-sticky')).toHaveAttribute('aria-pressed', 'false');
        await page.locator('#card-front').fill('Card 2');
        await page.locator('#card-back').fill('Answer 2');
        await page.locator('#btn-submit').click();
        await expect(page.locator('#active-tags-list .tag-chip')).toHaveCount(0);

        // Add card 3 with no tags
        await page.locator('#card-front').fill('Untagged card');
        await page.locator('#card-back').fill('Answer 3');
        await page.locator('#btn-submit').click();
        await expect(page.locator('#apkg-queue-count')).toContainText('3');

        // Reload & verify saved tags and expanded state persisted
        await page.reload();
        await page.locator('#btn-submit').waitFor({ state: 'visible' });
        await expect(page.locator('#btn-toggle-tags')).toHaveAttribute('aria-expanded', 'true');
        await expect(page.locator('#saved-tags-list .saved-tag-pill')).toHaveCount(2);
        await expect(page.locator('#btn-tags-sticky')).toHaveAttribute('aria-pressed', 'false');

        // Export modal: search by tag & inspect .apkg SQLite notes.tags
        await page.locator('#btn-open-export-modal').click();
        await expect(page.locator('#export-apkg-modal')).toBeVisible();
        const searchInput = page.locator('#apkg-modal-search');
        if (!(await searchInput.isVisible())) {
            await searchInput.evaluate((el) => {
                el.closest('#apkg-modal-search-wrap')?.classList.remove('hidden');
            });
        }
        await searchInput.fill('draft_tag');
        await expect(page.locator('#apkg-modal-card-list')).toContainText('Card with tags');
        await expect(page.locator('#apkg-modal-card-list')).not.toContainText('Untagged card');
        if (!(await searchInput.isVisible())) {
            await searchInput.evaluate((el) => {
                el.closest('#apkg-modal-search-wrap')?.classList.remove('hidden');
            });
        }
        await searchInput.fill('');

        const dlPromise = page.waitForEvent('download');
        await page.locator('#btn-download-apkg').click();
        const apkg = await inspectApkgBlob(page, await dlPromise);

        expect(apkg.notes).toHaveLength(3);
        expect(apkg.notes[0].tags).toBe(' ch1 exam draft_tag ');
        expect(apkg.notes[1].tags).toBe(' ch1 exam draft_tag ');
        expect(apkg.notes[2].tags).toBe('');

        // Config export/import restores saved tags & keepTags
        const cfg = await page.evaluate(() => window.AnkiApp.config.buildConfig());
        expect(cfg.tags.saved).toEqual(['ch1', 'exam']);
        expect(cfg.settings.keepTags).toBe(false);
        await page.evaluate(() => {
            window.AnkiApp.editor.setSavedTags([]);
            window.AnkiApp.editor.setKeepTags(true);
        });
        await expect(page.locator('#saved-tags-list .saved-tag-pill')).toHaveCount(0);
        await page.evaluate((c) => window.AnkiApp.config.applyConfig(c), cfg);
        await expect(page.locator('#saved-tags-list .saved-tag-pill')).toHaveCount(2);
        await expect(page.locator('#btn-tags-sticky')).toHaveAttribute('aria-pressed', 'false');

        // Unsave a tag
        await page.locator('#saved-tags-list .saved-tag-delete').first().click();
        await expect(page.locator('#saved-tags-list .saved-tag-pill')).toHaveCount(1);

        expect(errors).toEqual([]);
    });

    test('AnkiConnect: deduplicates occlusion image in picture[] and sends note.tags + getTags datalist', async ({ page, browserName }) => {
        const rpcCalls = [];
        const corsHeaders = {
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Methods': 'POST, OPTIONS',
            'Access-Control-Allow-Headers': '*'
        };
        await page.route('http://127.0.0.1:8765/**', async (route) => {
            if (route.request().method() === 'OPTIONS') {
                await route.fulfill({ status: 204, headers: corsHeaders });
                return;
            }
            const body = JSON.parse(route.request().postData() || '{}');
            rpcCalls.push(body);
            let result = null;
            switch (body.action) {
                case 'version': result = 6; break;
                case 'deckNames': result = ['Default', 'Maths']; break;
                case 'modelNames': result = ['Basic', 'Cloze']; break;
                case 'getTags': result = ['chapter1', 'pcsi::optics']; break;
                case 'modelFieldNames': result = ['Front', 'Back']; break;
                case 'addNote': result = 4242; break;
                default: result = null;
            }
            await route.fulfill({
                status: 200,
                contentType: 'application/json',
                headers: corsHeaders,
                body: JSON.stringify({ result, error: null })
            });
        });
        test.skip(browserName === 'webkit', 'Playwright WebKit does not intercept cross-port 127.0.0.1:8765 routes');

        const errors = await openApp(page);
        await page.locator('#btn-settings').click();
        await page.locator('#btn-mode-direct').click();
        await page.locator('#btn-close-settings-modal').click();
        await page.locator('#btn-sync-decks').click();
        await expect.poll(() => rpcCalls.some((c) => c.action === 'getTags')).toBe(true);
        await expect(page.locator('#anki-tags-datalist option')).toHaveCount(2);
        await expect(page.locator('#anki-models-datalist option')).toHaveCount(2);

        // Add capture with occlusion split
        await page.locator('#btn-quick-edit').click();
        await page.locator('#file-input').setInputFiles(FIXTURES.handout);
        const overlay = page.locator('.pdf-page-wrapper canvas.overlay-canvas').first();
        await overlay.waitFor({ state: 'visible' });
        await dragBox(page, overlay, 0.1, 0.06, 0.85, 0.28);
        await expect(page.locator('#annotate-modal')).toBeVisible();
        await page.locator('[data-ann-tool="mask"]').click();
        await dragBox(page, page.locator('#ann-canvas'), 0.2, 0.25, 0.75, 0.7);
        await page.locator('#btn-ann-save-split').click();
        await expect(page.locator('#annotate-modal')).toBeHidden();

        // Add tags and submit
        await page.locator('#btn-toggle-tags').click();
        await page.locator('#card-tags-input').fill('optics, chapter1');
        await page.locator('#card-tags-input').press('Enter');
        await page.locator('#btn-submit').click();

        await expect.poll(() => rpcCalls.some((c) => c.action === 'addNote')).toBe(true);
        const addNote = rpcCalls.find((c) => c.action === 'addNote');
        expect(addNote.params.note.picture).toHaveLength(1);
        expect(addNote.params.note.tags).toEqual(['optics', 'chapter1']);

        const front = addNote.params.note.fields.Front;
        const back = addNote.params.note.fields.Back;
        const frontSrc = /<img[^>]+src="([^"]+)"/.exec(front)?.[1];
        const backSrc = /<img[^>]+src="([^"]+)"/.exec(back)?.[1];
        expect(frontSrc).toBeTruthy();
        expect(backSrc).toBe(frontSrc);
        expect(front).toContain('<svg');
        expect(back).not.toContain('<svg');

        expect(errors).toEqual([]);
    });

    test('Offline file:// protocol encodes real WebP (RIFF/WEBP) via classic WASM bundle', async ({ page, browserName }) => {
        const pageErrors = [];
        page.on('pageerror', (e) => pageErrors.push(e.message));
        const fileUrl = `file://${path.resolve(__dirname, '..', 'index.html')}`;
        await page.goto(fileUrl);
        await page.locator('#btn-submit').waitFor({ state: 'visible' });

        const res = await page.evaluate(async (forceWasm) => {
            const protocol = window.location.protocol;
            const c = document.createElement('canvas');
            c.width = 480;
            c.height = 240;
            const ctx = c.getContext('2d');
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, 480, 240);
            ctx.fillStyle = '#2563eb';
            ctx.fillRect(30, 30, 180, 90);
            ctx.fillStyle = '#111827';
            ctx.font = 'bold 30px sans-serif';
            ctx.fillText('file:// WebP', 40, 180);

            const dataUrl = await window.AnkiApp.utils.compressCanvasToDataUrlAsync(c, { forceWasm });
            const ext = window.AnkiApp.utils.getImageExtension(dataUrl);
            const b64 = dataUrl.split(',')[1] || '';
            const bin = atob(b64);
            return {
                protocol,
                ext,
                riff: bin.slice(0, 4),
                webp: bin.slice(8, 12),
                bytes: bin.length,
                usedClassic: typeof window.__WebpEncModule__ === 'function',
                usedB64Data: typeof window.__WEBP_ENC_WASM_B64__ === 'string'
            };
        }, browserName !== 'webkit');

        expect(res.protocol).toBe('file:');
        expect(res.ext).toBe('webp');
        expect(res.riff).toBe('RIFF');
        expect(res.webp).toBe('WEBP');
        expect(res.bytes).toBeGreaterThan(100);
        expect(res.usedClassic).toBe(true);
        expect(res.usedB64Data).toBe(true);
        expect(pageErrors).toEqual([]);
    });
});
