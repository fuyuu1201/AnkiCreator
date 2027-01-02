const fs = require('fs');
const os = require('os');
const path = require('path');
const { test, expect } = require('@playwright/test');
const { FIXTURES, openApp, readDownloadBuffer } = require('./helpers');

const APP_ROOT = path.resolve(__dirname, '..', 'app');
const FILE_URL = `file://${path.join(APP_ROOT, 'index.html')}`;

test.describe('Phase 1 Security & Hardening Regressions', () => {
    test('AUD-01 & AUD-13: Optional AnkiConnect apiKey, config exclusion, and apiCall error guards', async ({ page, browserName }) => {
        test.skip(browserName === 'webkit', 'Playwright WebKit does not intercept cross-port 127.0.0.1:8765 routes');
        const rpcBodies = [];
        let mode = 'normal';

        await page.route('http://127.0.0.1:8765/**', async (route) => {
            const body = JSON.parse(route.request().postData() || '{}');
            rpcBodies.push(body);
            if (mode === 'http500') {
                return route.fulfill({ status: 500, contentType: 'text/plain', body: 'Internal Server Error' });
            }
            if (mode === 'nullJson') {
                return route.fulfill({ status: 200, contentType: 'application/json', body: 'null' });
            }
            if (mode === 'nonArrayDecks') {
                return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ result: 'bad', error: null }) });
            }
            if (body.action === 'version') {
                return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ result: 6, error: null }) });
            }
            if (body.action === 'deckNames') {
                return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ result: ['Default'], error: null }) });
            }
            return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ result: null, error: null }) });
        });

        const errors = await openApp(page, { lang: 'en' });

        // Default: no key field sent
        await page.evaluate(() => AnkiApp.anki.apiCall('version'));
        expect('key' in rpcBodies[0]).toBe(false);

        // Set API key via Settings UI (hidden in .apkg mode, visible only in AnkiConnect mode)
        await page.locator('#btn-settings').click();
        await expect(page.locator('#settings-ankiconnect-key-row')).toBeHidden();
        await page.locator('#btn-mode-direct').click();
        await expect(page.locator('#settings-ankiconnect-key-row')).toBeVisible();
        await page.locator('#anki-api-key-input').fill('my-secret-key-123');
        await page.locator('#btn-close-settings-modal').click();

        await page.evaluate(() => AnkiApp.anki.apiCall('deckNames'));
        const withKey = [...rpcBodies].reverse().find((b) => b.action === 'deckNames');
        expect(withKey.key).toBe('my-secret-key-123');

        // Key must never leak into exported JSON config
        const cfgJson = await page.evaluate(() => JSON.stringify(AnkiApp.config.buildConfig()));
        expect(cfgJson).not.toContain('my-secret-key-123');

        // Clear key -> omitted from RPC payload
        await page.evaluate(() => AnkiApp.anki.setApiKey(''));
        await page.evaluate(() => AnkiApp.anki.apiCall('version'));
        expect('key' in rpcBodies[rpcBodies.length - 1]).toBe(false);

        // AUD-13 error handling
        mode = 'http500';
        const err500 = await page.evaluate(async () => {
            try { await AnkiApp.anki.apiCall('deckNames'); return 'ok'; } catch (e) { return e.message; }
        });
        expect(err500).toBe('AnkiConnect HTTP 500');

        mode = 'nullJson';
        const errNull = await page.evaluate(async () => {
            try { await AnkiApp.anki.apiCall('deckNames'); return 'ok'; } catch (e) { return e.message; }
        });
        expect(errNull).toBe('Invalid AnkiConnect response');

        mode = 'nonArrayDecks';
        await page.locator('#btn-settings').click();
        await page.locator('#btn-mode-direct').click();
        await page.locator('#btn-close-settings-modal').click();
        await page.locator('#btn-sync-decks').click();
        await expect(page.locator('#msg-box')).toContainText(/Invalid deckNames response/i);

        const unexpected = errors.filter((e) => !/500 \(Internal Server Error\)/i.test(e));
        expect(unexpected).toEqual([]);
    });

    test('AUD-02: Service Worker navigation to /robots.txt does not overwrite cached ./index.html', async ({ page, context, browserName }) => {
        test.skip(browserName === 'webkit', 'Service worker offline navigation test runs in Chromium');
        const errors = await openApp(page, { lang: 'en' });

        await page.waitForFunction(async () => {
            if (!('serviceWorker' in navigator)) return false;
            const reg = await navigator.serviceWorker.ready;
            return Boolean(reg.active);
        }, { timeout: 15000 });
        if (!(await page.evaluate(() => Boolean(navigator.serviceWorker.controller)))) {
            await page.reload();
            await page.locator('#btn-submit').waitFor({ state: 'visible' });
            await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), { timeout: 15000 });
        }

        await page.goto('/robots.txt');
        await page.waitForTimeout(300);

        const cachedHtml = await page.evaluate(async () => {
            const cache = await caches.open('ankicreator-v96-offline-1');
            const res = await cache.match('./index.html');
            return res ? (await res.text()).slice(0, 80) : null;
        });
        expect(cachedHtml).toContain('<!DOCTYPE html');

        await context.setOffline(true);
        await page.goto('/', { waitUntil: 'domcontentloaded' });
        await expect(page.locator('#btn-submit')).toBeVisible();
        await context.setOffline(false);

        const unexpected = errors.filter((e) => !/500 \(Internal Server Error\)/i.test(e));
        expect(unexpected).toEqual([]);
    });

    test('AUD-03 & AUD-14: MathJax \\mmlToken & bare CR neutralized while valid math renders cleanly', async ({ page }) => {
        const externalHits = [];
        await page.route('**/*', (route) => {
            const url = route.request().url();
            if (url.startsWith('http://127.0.0.1:4173') || url.startsWith('data:') || url.startsWith('blob:')) {
                return route.continue();
            }
            externalHits.push(url);
            return route.abort('blockedbyclient');
        });

        const errors = await openApp(page, { lang: 'en' });
        await page.waitForFunction(() => Boolean(window.MathJax?.typesetPromise), { timeout: 15000 });

        const fmtCheck = await page.evaluate(() => ({
            mmlStyle: AnkiApp.utils.formatTextHtml('\\( \\mmlToken{mi}[style="color:red"]{X} \\)'),
            mmlHref: AnkiApp.utils.formatTextHtml('\\( \\mmlToken{mi}[href="javascript:void(0)"]{X} \\)'),
            mmlGlyph: AnkiApp.utils.formatTextHtml('\\( \\mmlToken{mglyph}[src="https://example.invalid/px.png"]{X} \\)'),
            bareCr: AnkiApp.utils.formatTextHtml('\\h%comment\rref{javascript:void(0)}{X}')
        }));

        expect(fmtCheck.mmlStyle).not.toContain('\\mmlToken');
        expect(fmtCheck.mmlHref).not.toContain('\\mmlToken');
        expect(fmtCheck.mmlGlyph).not.toContain('\\mmlToken');
        expect(fmtCheck.bareCr).not.toContain('\\h%comment');

        // Live preview check: no injected color/border style, no mglyph fetch, valid math still renders
        await page.locator('#card-front').fill('\\( \\mmlToken{mi}[style="color:rgb(255,0,0);border:2px solid green"]{T} \\mmlToken{mglyph}[src="https://example.invalid/px.png"]{g} \\frac{1}{2} \\color{red}{x} \\)');
        await page.waitForTimeout(450);
        await page.evaluate(() => window.MathJax.typesetPromise());

        const previewState = await page.evaluate(() => {
            const box = document.getElementById('math-preview-recto');
            const hasSvg = Boolean(box?.querySelector('mjx-container svg'));
            const badStyle = Array.from(box?.querySelectorAll('mjx-container [style]') || [])
                .some((el) => /255,\s*0,\s*0|border/i.test(el.getAttribute('style') || ''));
            const badMediaOrLinks = box?.querySelectorAll('image, img, a').length || 0;
            const badRefs = Array.from(box?.querySelectorAll('[href], [xlink\\:href]') || [])
                .filter((el) => {
                    const h = (el.getAttribute('href') || el.getAttribute('xlink:href') || '').trim();
                    return h && !h.startsWith('#MJX-');
                }).length;
            const badIds = Array.from(box?.querySelectorAll('mjx-container [id]') || [])
                .filter((el) => !(el.getAttribute('id') || '').startsWith('MJX-')).length;
            return { hasSvg, badStyle, badMediaOrLinks, badRefs, badIds };
        });

        expect(previewState.hasSvg).toBe(true);
        expect(previewState.badStyle).toBe(false);
        expect(previewState.badMediaOrLinks).toBe(0);
        expect(previewState.badRefs).toBe(0);
        expect(previewState.badIds).toBe(0);
        expect(externalHits.filter((u) => u.includes('example.invalid'))).toEqual([]);
        const unexpected = errors.filter((e) => !/500 \(Internal Server Error\)/i.test(e));
        expect(unexpected).toEqual([]);
    });

    test('AUD-04, AUD-05 & AUD-14: Paths sanitizes filenames, preserves deck HTML, blocks non-table notes VIEW, allows unrelated VIEW, and rejects RLE bombs', async ({ page }) => {
        const errors = await openApp(page, { lang: 'en' });
        await page.evaluate(() => window.__ANKI_ENSURE_APKG_LIBS__());

        const buildBufs = await page.evaluate(async () => {
            const SQL = await window.initSqlJs({ locateFile: (f) => `lib/${f}` });
            const nowSec = Math.floor(Date.now() / 1000);
            const nowMs = Date.now();
            const toB64 = (u8) => {
                let b = '';
                for (let i = 0; i < u8.length; i++) b += String.fromCharCode(u8[i]);
                return btoa(b);
            };

            // 1. Legitimate HTML/JS deck + unrelated SQLite VIEW + risky media filenames (+ safe a&b.png)
            const db1 = new SQL.Database();
            const models1 = {
                '1001': {
                    id: 1001, name: 'CustomModel', type: 0, mod: nowSec, usn: 0, sortf: 0, did: 1,
                    tmpls: [{ name: 'Card 1', ord: 0, qfmt: '{{Front}}<script>window.__T=1</script>', afmt: '{{Back}}', bqfmt: '', bafmt: '', did: null, bfont: '', bsize: 0 }],
                    flds: [{ name: 'Front', ord: 0, sticky: false, rtl: false, font: 'Arial', size: 20, media: [] }, { name: 'Back', ord: 1, sticky: false, rtl: false, font: 'Arial', size: 20, media: [] }],
                    css: '.card { font-family: Arial; }',
                    latexPre: '', latexPost: '', latexsvg: false, req: [[0, 'any', [0]]], tags: [], vers: []
                }
            };
            const decks1 = {
                '1': { id: 1, name: 'Default', mod: nowSec, usn: 0, lrnToday: [0,0], revToday: [0,0], newToday: [0,0], timeToday: [0,0], collapsed: false, browserCollapsed: false, desc: '', dyn: 0, conf: 1, extendNew: 0, extendRev: 0 },
                '2002': { id: 2002, name: 'AuditDeck', mod: nowSec, usn: 0, lrnToday: [0,0], revToday: [0,0], newToday: [0,0], timeToday: [0,0], collapsed: false, browserCollapsed: false, desc: '', dyn: 0, conf: 1, extendNew: 0, extendRev: 0 }
            };
            db1.run(`
                CREATE TABLE col (id integer primary key, crt integer not null, mod integer not null, scm integer not null, ver integer not null, dty integer not null, usn integer not null, ls integer not null, conf text not null, models text not null, decks text not null, dconf text not null, tags text not null);
                CREATE TABLE notes (id integer primary key, guid text not null, mid integer not null, mod integer not null, usn integer not null, tags text not null, flds text not null, sfld integer not null, csum integer not null, flags integer not null, data text not null);
                CREATE TABLE cards (id integer primary key, nid integer not null, did integer not null, ord integer not null, mod integer not null, usn integer not null, type integer not null, queue integer not null, due integer not null, ivl integer not null, factor integer not null, reps integer not null, lapses integer not null, left integer not null, odue integer not null, odid integer not null, flags integer not null, data text not null);
                CREATE TABLE revlog (id integer primary key, cid integer not null, usn integer not null, ease integer not null, ivl integer not null, lastIvl integer not null, factor integer not null, time integer not null, type integer not null);
                CREATE TABLE graves (usn integer not null, oid integer not null, type integer not null);
                CREATE VIEW extra_view AS SELECT 1 AS ok;
            `);
            db1.run('INSERT INTO col VALUES (1,?,?,?,?,0,0,0,?,?,?,?,?)', [nowSec, nowMs, nowMs, 11, '{}', JSON.stringify(models1), JSON.stringify(decks1), '{}', '{}']);
            db1.run('INSERT INTO notes VALUES (100, "g1", 1001, ?, 0, "", ?, "sfld", 0, 0, "")', [nowSec, '<b>Hello</b>\x1fBack']);
            db1.run('INSERT INTO cards VALUES (101, 100, 2002, 0, ?, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, "")', [nowSec]);
            const z1 = new window.JSZip();
            z1.file('collection.anki2', db1.export());
            z1.file('media', JSON.stringify({ '0': '_helper.js', '1': 'C:evil.png', '2': 'pic"quote.png', '3': 'a&b.png', '4': '../../etc/passwd' }));
            z1.file('0', 'console.log(1)');
            z1.file('1', 'png1');
            z1.file('2', 'png2');
            z1.file('3', 'png3');
            z1.file('4', 'pw');
            db1.close();
            const malB64 = toB64(await z1.generateAsync({ type: 'uint8array' }));

            // 2. SQLite VIEW notes
            const db2 = new SQL.Database();
            db2.run(`
                CREATE TABLE col (id integer primary key, crt integer not null, mod integer not null, scm integer not null, ver integer not null, dty integer not null, usn integer not null, ls integer not null, conf text not null, models text not null, decks text not null, dconf text not null, tags text not null);
                CREATE TABLE cards (id integer primary key, nid integer not null, did integer not null, ord integer not null, mod integer not null, usn integer not null, type integer not null, queue integer not null, due integer not null, ivl integer not null, factor integer not null, reps integer not null, lapses integer not null, left integer not null, odue integer not null, odid integer not null, flags integer not null, data text not null);
                CREATE VIEW notes AS SELECT 1 AS id, 'g' AS guid, 1001 AS mid, ${nowSec} AS mod, 0 AS usn, '' AS tags, 'VIEW' AS flds, 'VIEW' AS sfld, 0 AS csum, 0 AS flags, '' AS data;
            `);
            db2.run('INSERT INTO col VALUES (1,?,?,?,?,0,0,0,?,?,?,?,?)', [nowSec, nowMs, nowMs, 11, '{}', JSON.stringify(models1), JSON.stringify(decks1), '{}', '{}']);
            const z2 = new window.JSZip();
            z2.file('collection.anki2', db2.export());
            z2.file('media', '{}');
            db2.close();
            const viewB64 = toB64(await z2.generateAsync({ type: 'uint8array' }));

            // 3. Cumulative Zstd RLE bomb (16 * 128 KiB? Use 5000 * 128 KiB = 640 MB? No, stay under MAX_ZSTD_FRAMES; 4500? Use 16 * 128KB is 2MB, make 16*128KB? Actually MAX_SINGLE_ENTRY_BYTES is 512MB, so 4097? Wait: 4096 * 128KB = 512MB, use 4097 blocks -> Wait max single entry is 512MB, 4096 blocks of 128KB = 512MB, 4097th exceeds 512MB -> ~16KB input!)
            const rleBlocks = [0x28, 0xB5, 0x2F, 0xFD, 0x00, 0x38];
            const totalBlocks = 4097;
            for (let i = 0; i < totalBlocks; i++) {
                const last = i === totalBlocks - 1 ? 1 : 0;
                const bh = last | (1 << 1) | (131072 << 3);
                rleBlocks.push(bh & 0xff, (bh >>> 8) & 0xff, (bh >>> 16) & 0xff, 0x41);
            }
            const z3 = new window.JSZip();
            z3.file('collection.anki21b', new Uint8Array(rleBlocks), { compression: 'STORE' });
            z3.file('media', '{}');
            const rleB64 = toB64(await z3.generateAsync({ type: 'uint8array' }));

            return { malB64, viewB64, rleB64 };
        });

        // 1. Rebuild deck with unrelated VIEW + risky filenames: succeeds, cleans filenames, preserves deck HTML/JS
        await page.locator('#btn-open-apkg-paths').click();
        await expect(page.locator('#apkg-paths-strip-scripts')).toHaveCount(0);
        await page.locator('#apkg-paths-file-input').setInputFiles({
            name: 'deck.apkg',
            mimeType: 'application/octet-stream',
            buffer: Buffer.from(buildBufs.malB64, 'base64')
        });
        await expect(page.locator('#apkg-paths-workspace')).toBeVisible();
        const perFileDl = page.locator('#apkg-paths-list button').filter({ hasText: /Download|Télécharger/i }).first();
        const [dl] = await Promise.all([page.waitForEvent('download'), perFileDl.click()]);
        const outBuf = await readDownloadBuffer(dl);

        const inspected = await page.evaluate(async (b64) => {
            const bin = atob(b64);
            const u8 = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
            const z = await window.JSZip.loadAsync(u8);
            const media = JSON.parse(await z.file('media').async('string'));
            const SQL = await window.initSqlJs({ locateFile: (f) => `lib/${f}` });
            const db = new SQL.Database(await z.file('collection.anki2').async('uint8array'));
            const flds = db.exec('SELECT flds FROM notes')[0].values[0][0];
            const models = JSON.parse(db.exec('SELECT models FROM col')[0].values[0][0]);
            const m = Object.values(models)[0];
            db.close();
            return { mediaVals: Object.values(media), flds, qfmt: m.tmpls[0].qfmt };
        }, outBuf.toString('base64'));

        expect(inspected.flds).toContain('<b>Hello</b>');
        expect(inspected.qfmt).toContain('<script>window.__T=1</script>');
        expect(inspected.mediaVals).toContain('_helper.js');
        expect(inspected.mediaVals).not.toContain('C:evil.png');
        expect(inspected.mediaVals).not.toContain('pic"quote.png');
        expect(inspected.mediaVals).not.toContain('../../etc/passwd');
        expect(inspected.mediaVals).toContain('evil.png');
        expect(inspected.mediaVals).toContain('pic_quote.png');
        expect(inspected.mediaVals).toContain('passwd');
        expect(inspected.mediaVals).toContain('a&b.png');

        // 2. SQLite VIEW impersonating `notes` rejected
        await page.locator('#btn-apkg-paths-clear').click();
        await page.locator('#apkg-paths-file-input').setInputFiles({
            name: 'view.apkg',
            mimeType: 'application/octet-stream',
            buffer: Buffer.from(buildBufs.viewB64, 'base64')
        });
        await expect(page.locator('#apkg-paths-feedback')).toBeVisible();
        await expect(page.locator('#apkg-paths-feedback')).toContainText(/missing or non-table|Invalid \.apkg|manquantes ou non conformes/i);

        // 3. Cumulative RLE Zstd bomb rejected before decompression
        const tmpRle = path.join(os.tmpdir(), `anki_rle_${Date.now()}.apkg`);
        fs.writeFileSync(tmpRle, Buffer.from(buildBufs.rleB64, 'base64'));
        try {
            await page.locator('#apkg-paths-file-input').setInputFiles(tmpRle);
            await expect(page.locator('#apkg-paths-feedback')).toBeVisible();
            await expect(page.locator('#apkg-paths-feedback')).toContainText(/too large|limit|trop volumineux/i);
        } finally {
            try { fs.unlinkSync(tmpRle); } catch {}
        }

        const unexpected = errors.filter((e) => !/Invalid \.apkg|missing or non-table|too large|limit|manquantes ou non conformes|trop volumineux/i.test(e));
        expect(unexpected).toEqual([]);
    });

    test('AUD-07, AUD-11 & AUD-12: CSP/Referrer meta, zero inline scripts/handlers, zero Google Fonts, SRI on CDN fallback, file:// clean', async ({ browser, context }) => {
        const page = await context.newPage();
        const violations = [];
        const externalHits = [];
        const failedLocal = [];

        await page.addInitScript(() => {
            window.__CSP_VIOLATIONS__ = [];
            document.addEventListener('securitypolicyviolation', (e) => {
                window.__CSP_VIOLATIONS__.push({ directive: e.violatedDirective, blocked: e.blockedURI });
            });
        });
        await page.route('**/*', (route) => {
            const url = route.request().url();
            if (url.startsWith('http://127.0.0.1:4173') || url.startsWith('data:') || url.startsWith('blob:')) {
                return route.continue();
            }
            externalHits.push(url);
            return route.abort('blockedbyclient');
        });
        page.on('requestfailed', (r) => {
            if (r.url().startsWith('http://127.0.0.1:4173')) failedLocal.push(r.url());
        });

        const errors = await openApp(page, { lang: 'en' });
        await page.waitForFunction(() => Boolean(window.MathJax?.typesetPromise), { timeout: 15000 });

        // \ce{H2O} must NOT trigger a 404 autoload for mhchem.js
        await page.evaluate(async () => {
            const d = document.createElement('div');
            d.textContent = '\\( \\frac{1}{2} \\; \\ce{H2O} \\)';
            document.body.appendChild(d);
            await window.MathJax.typesetPromise([d]);
            d.remove();
        });

        const domAudit = await page.evaluate(() => {
            const csp = document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.getAttribute('content') || '';
            const ref = document.querySelector('meta[name="referrer"]')?.getAttribute('content') || '';
            const inlineScripts = Array.from(document.querySelectorAll('script:not([src])')).filter((s) => s.type !== 'application/ld+json').length;
            let inlineHandlers = 0;
            document.querySelectorAll('*').forEach((el) => {
                for (const attr of el.attributes) {
                    if (/^on/i.test(attr.name)) inlineHandlers++;
                }
            });
            return { csp, ref, inlineScripts, inlineHandlers, violations: window.__CSP_VIOLATIONS__ };
        });

        const httpLoadedFonts = await page.evaluate(async () => {
            await Promise.all([
                document.fonts.load('400 12px "IBM Plex Sans"'),
                document.fonts.load('400 12px "IBM Plex Mono"'),
                document.fonts.load('400 14px "STIX Two Math"'),
                document.fonts.load('600 14px "Newsreader"'),
                document.fonts.load('400 12px "Silkscreen"')
            ]);
            await document.fonts.ready;
            return [...new Set([...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/['"]/g, '')))];
        });
        expect(httpLoadedFonts).toContain('Silkscreen');
        expect(httpLoadedFonts).toContain('IBM Plex Sans');
        expect(httpLoadedFonts).toContain('IBM Plex Mono');
        expect(httpLoadedFonts).toContain('STIX Two Math');
        expect(httpLoadedFonts).toContain('Newsreader');
        expect(domAudit.csp).toContain("default-src 'self'");
        expect(domAudit.ref).toBe('strict-origin-when-cross-origin');
        expect(domAudit.inlineScripts).toBe(0);
        expect(domAudit.inlineHandlers).toBe(0);
        expect(domAudit.violations).toEqual([]);
        expect(externalHits.filter((u) => u.includes('fonts.googleapis.com'))).toEqual([]);
        expect(failedLocal.filter((u) => u.includes('mhchem.js'))).toEqual([]);
        const unexpected = errors.filter((e) => !/500 \(Internal Server Error\)/i.test(e));
        expect(unexpected).toEqual([]);
        await page.close();

        // Check SRI on CDN fallback in a fresh context (no SW cache from previous test)
        const sriCtx = await browser.newContext({ serviceWorkers: 'block' });
        const sriPage = await sriCtx.newPage();
        let capturedScript = null;
        await sriPage.route('**/*', (route) => {
            const url = route.request().url();
            if (url.endsWith('/lib/jszip.min.js')) return route.abort('failed');
            if (url.includes('cdnjs.cloudflare.com/ajax/libs/jszip')) return route.abort('blockedbyclient');
            if (url.startsWith('http://127.0.0.1:4173') || url.startsWith('data:') || url.startsWith('blob:')) return route.continue();
            return route.abort('blockedbyclient');
        });
        await sriPage.addInitScript(() => {
            window.__CDN_SCRIPTS__ = [];
            const origAppend = Node.prototype.appendChild;
            Node.prototype.appendChild = function (node) {
                if (node && node.tagName === 'SCRIPT' && /^https:\/\//.test(node.src || '')) {
                    window.__CDN_SCRIPTS__.push({ src: node.src, integrity: node.integrity, crossOrigin: node.crossOrigin });
                }
                return origAppend.call(this, node);
            };
        });
        await sriPage.goto('/');
        await sriPage.locator('#btn-submit').waitFor({ state: 'visible' });
        await sriPage.evaluate(() => window.__ANKI_ENSURE_APKG_LIBS__().catch(() => {}));
        capturedScript = await sriPage.evaluate(() => window.__CDN_SCRIPTS__);
        await sriCtx.close();
        expect(capturedScript.length).toBeGreaterThanOrEqual(1);
        expect(capturedScript[0].integrity).toMatch(/^sha384-/);
        expect(capturedScript[0].crossOrigin).toBe('anonymous');

        // Verify file:// boots cleanly with zero CSP violations and zero Google Fonts hits
        const filePage = await context.newPage();
        const fileExternal = [];
        await filePage.route('**/*', (route) => {
            const url = route.request().url();
            if (url.startsWith('file:') || url.startsWith('data:') || url.startsWith('blob:')) return route.continue();
            fileExternal.push(url);
            return route.abort('blockedbyclient');
        });
        await filePage.addInitScript(() => {
            window.__CSP_VIOLATIONS__ = [];
            document.addEventListener('securitypolicyviolation', (e) => {
                window.__CSP_VIOLATIONS__.push(e.violatedDirective);
            });
        });
        await filePage.goto(FILE_URL);
        await filePage.locator('#btn-submit').waitFor({ state: 'visible' });
        const fileCheck = await filePage.evaluate(async () => {
            await Promise.all([
                document.fonts.load('400 12px "IBM Plex Sans"'),
                document.fonts.load('400 12px "Silkscreen"')
            ]);
            await document.fonts.ready;
            const loaded = [...new Set([...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/['"]/g, '')))];
            return {
                violations: window.__CSP_VIOLATIONS__,
                silkscreenLoaded: loaded.includes('Silkscreen'),
                sansLoaded: loaded.includes('IBM Plex Sans')
            };
        });
        await filePage.close();
        expect(fileCheck.violations).toEqual([]);
        expect(fileCheck.silkscreenLoaded).toBe(true);
        expect(fileCheck.sansLoaded).toBe(true);
        expect(fileExternal.filter((u) => u.includes('fonts.googleapis.com'))).toEqual([]);
    });

    test('AUD-10: Tampered IndexedDB rec.ext is clamped to allowlist on .apkg export', async ({ page }) => {
        const errors = await openApp(page, { lang: 'en' });
        await page.evaluate(async () => {
            await window.__ANKI_ENSURE_APKG_LIBS__();
            const db = await new Promise((resolve, reject) => {
                const req = indexedDB.open('AnkiPdfCreatorExportDB');
                req.onsuccess = () => resolve(req.result);
                req.onerror = () => reject(req.error);
            });
            const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
            await new Promise((resolve, reject) => {
                const tx = db.transaction('media', 'readwrite');
                tx.objectStore('media').put({ id: 'tampered_ext_1', hash: 'h_ext_1', data: pngBytes, mime: 'image/png', bytes: pngBytes.byteLength, ext: '../../evil.js' });
                tx.oncomplete = resolve;
                tx.onerror = () => reject(tx.error);
            });
            db.close();
            AnkiApp.state.exportQueue = [{
                id: 'card_ext_1',
                deckPath: 'ExtDeck',
                modelName: 'Basic',
                rectoText: 'Q',
                versoText: 'A',
                rectoMedia: [{ id: 'tampered_ext_1', ext: 'png', width: 1, height: 1, annotations: [] }],
                versoMedia: [],
                tags: []
            }];
            AnkiApp.exporter.setPathSegments(['ExtDeck']);
            document.getElementById('btn-open-export-modal').disabled = false;
        });

        await page.locator('#btn-open-export-modal').click();
        const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#btn-download-apkg').click()]);
        const buf = await readDownloadBuffer(dl);
        const mediaVals = await page.evaluate(async (b64) => {
            const bin = atob(b64);
            const u8 = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
            const z = await window.JSZip.loadAsync(u8);
            return Object.values(JSON.parse(await z.file('media').async('string')));
        }, buf.toString('base64'));

        expect(mediaVals).toHaveLength(1);
        expect(mediaVals[0]).toMatch(/^cap_r_\d+_0_0\.webp$/);
        const unexpected = errors.filter((e) => !/500 \(Internal Server Error\)/i.test(e));
        expect(unexpected).toEqual([]);
    });

    test('Pass 2 security: rejects >50k protobuf media map bomb, clamps preferences.updatedAt, escapes single quotes, and validates config math shortcuts', async ({ page }) => {
        const errors = await openApp(page, { lang: 'en' });
        await page.evaluate(() => window.__ANKI_ENSURE_APKG_LIBS__());

        // 1. A-01: Crafted .apkg with 50,100 empty protobuf MediaEntry records rejected immediately on inspect
        const bombB64 = await page.evaluate(async () => {
            const SQL = await window.initSqlJs({ locateFile: (f) => `lib/${f}` });
            const db = new SQL.Database();
            db.run(`
                CREATE TABLE col (id integer primary key, crt integer not null, mod integer not null, scm integer not null, ver integer not null, dty integer not null, usn integer not null, ls integer not null, conf text not null, models text not null, decks text not null, dconf text not null, tags text not null);
                CREATE TABLE notes (id integer primary key, guid text not null, mid integer not null, mod integer not null, usn integer not null, tags text not null, flds text not null, sfld integer not null, csum integer not null, flags integer not null, data text not null);
                CREATE TABLE cards (id integer primary key, nid integer not null, did integer not null, ord integer not null, mod integer not null, usn integer not null, type integer not null, queue integer not null, due integer not null, ivl integer not null, factor integer not null, reps integer not null, lapses integer not null, left integer not null, odue integer not null, odid integer not null, flags integer not null, data text not null);
                CREATE TABLE revlog (id integer primary key, cid integer not null, usn integer not null, ease integer not null, ivl integer not null, lastIvl integer not null, factor integer not null, time integer not null, type integer not null);
                CREATE TABLE graves (usn integer not null, oid integer not null, type integer not null);
            `);
            const nowSec = Math.floor(Date.now() / 1000);
            db.run('INSERT INTO col VALUES (1, ?, ?, ?, 11, 0, 0, 0, ?, ?, ?, ?, ?)', [nowSec, nowSec * 1000, nowSec * 1000, '{}', '{}', '{"1":{"id":1,"name":"Default"}}', '{}', '{}']);
            // 50,100 minimal 2-byte protobuf field 1 (wire type 2, length 0): [0x0A, 0x00]
            const pb = new Uint8Array(50100 * 2);
            for (let i = 0; i < 50100; i++) {
                pb[i * 2] = 0x0A;
                pb[i * 2 + 1] = 0x00;
            }
            const zip = new window.JSZip();
            zip.file('collection.anki2', db.export());
            zip.file('media', pb, { compression: 'DEFLATE' });
            db.close();
            return zip.generateAsync({ type: 'base64' });
        });

        await page.locator('#btn-open-apkg-paths').click();
        await page.locator('#apkg-paths-file-input').setInputFiles({
            name: 'pb-bomb.apkg',
            mimeType: 'application/octet-stream',
            buffer: Buffer.from(bombB64, 'base64')
        });
        await expect(page.locator('#apkg-paths-feedback')).toBeVisible();
        await expect(page.locator('#apkg-paths-feedback')).toContainText(/too many|trop d'entrées|limit/i);
        await page.locator('#btn-close-apkg-paths').click();

        // 2. A-04 & I-01: preferences.updatedAt clamped, escapeHtml escapes ', config math shortcuts allowlisted
        const checks = await page.evaluate(() => {
            const now = 1_800_000_000_000;
            const san = window.AnkiApp.cloudSync.sanitizeCloudPayload({
                updatedAt: now + 999999999,
                preferences: { updatedAt: now + 999999999, theme: 'forest', language: 'en' }
            }, now);
            const escaped = window.AnkiApp.utils.escapeHtml("a'b\"<>&");
            window.AnkiApp.editor.setMathShortcuts([
                { label: 'x', snippet: 'x', font: 'evil-font', glyph: 'evil-glyph', titleKey: 'notAllowedKey' }
            ]);
            const savedMath = window.AnkiApp.editor.getMathShortcuts();
            return {
                prefTs: san.preferences.updatedAt,
                topTs: san.updatedAt,
                maxAllowed: now + 5 * 60 * 1000,
                escaped,
                mathItem: savedMath[0]
            };
        });
        expect(checks.prefTs).toBeLessThanOrEqual(checks.maxAllowed);
        expect(checks.topTs).toBeLessThanOrEqual(checks.maxAllowed);
        expect(checks.escaped).toBe('a&#39;b&quot;&lt;&gt;&amp;');
        expect(checks.mathItem.font).toBe('');
        expect(checks.mathItem.glyph).toBe('');
        expect(checks.mathItem.titleKey).toBe('');

        const unexpected = errors.filter((e) => !/too many|trop d'entrées|limit/i.test(e));
        expect(unexpected).toEqual([]);
    });

    test('Pass 3 libraries: PDF.js 6.5.438 ESM worker, isEvalSupported=false, canvas caps, CDN SRI fallback, and sql.js 1.17.0 / SQLite 3.54.1', async ({ browser, page }) => {
        const legacyWrapperRequests = [];
        const cspViolations = [];
        await page.addInitScript(() => {
            window.__PASS3_CSP__ = [];
            document.addEventListener('securitypolicyviolation', (e) => {
                window.__PASS3_CSP__.push({ directive: e.violatedDirective, blocked: e.blockedURI });
            });
        });
        page.on('request', (req) => {
            if (/pdf\.min\.js$|pdf\.worker\.min\.js$|sql-wasm-data\.js|webp_enc_classic\.js|webp_enc_data\.js/.test(req.url())) {
                legacyWrapperRequests.push(req.url());
            }
        });

        const errors = await openApp(page, { lang: 'en' });
        await page.evaluate(() => window.__ANKI_PDF_READY__);

        // 1. Verify local PDF.js 6.5.438 ESM + module worker loaded cleanly
        const pdfInfo = await page.evaluate(() => ({
            version: window.pdfjsLib?.version || null,
            pdfSource: window.__ANKI_OFFLINE_STATUS__?.pdf || null,
            workerSrc: window.pdfjsLib?.GlobalWorkerOptions?.workerSrc || '',
            hasTextLayer: typeof window.pdfjsLib?.TextLayer === 'function',
            csp: document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.getAttribute('content') || ''
        }));
        expect(pdfInfo.version).toBe('6.5.438');
        expect(pdfInfo.pdfSource).toBe('local');
        expect(pdfInfo.workerSrc).toMatch(/\/lib\/pdf\.worker\.min\.mjs$/);
        expect(pdfInfo.hasTextLayer).toBe(true);
        expect(pdfInfo.csp).not.toContain("'unsafe-eval'");
        expect(pdfInfo.csp).toContain("worker-src 'self' blob:");

        // 2. Spy on getDocument() to assert isEvalSupported: false on every call + render/crop/TextLayer cleanly
        await page.evaluate(() => {
            window.__GET_DOC_CALLS__ = [];
            const origGetDocument = window.pdfjsLib.getDocument;
            const wrapped = {
                ...window.pdfjsLib,
                getDocument(params) {
                    window.__GET_DOC_CALLS__.push({ isEvalSupported: params?.isEvalSupported });
                    return origGetDocument.call(window.pdfjsLib, params);
                }
            };
            window.pdfjsLib = wrapped;
        });

        await page.locator('#file-input').setInputFiles(FIXTURES.handout);
        const overlay = page.locator('.pdf-page-wrapper canvas.overlay-canvas').first();
        await overlay.waitFor({ state: 'visible' });

        // Verify getDocument() passed isEvalSupported: false
        const getDocCalls = await page.evaluate(() => window.__GET_DOC_CALLS__);
        expect(getDocCalls.length).toBeGreaterThanOrEqual(1);
        for (const c of getDocCalls) {
            expect(c.isEvalSupported).toBe(false);
        }

        // Verify oversized MediaBox PDF (/MediaBox [0 0 8000 8000]) is clamped to <= 4096 px per side and <= 16.7 MP
        const giantPdfBuf = (() => {
            const objs = [
                '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
                '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
                '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 8000 8000] /Contents 4 0 R >>\nendobj\n',
                '4 0 obj\n<< /Length 0 >>\nstream\n\nendstream\nendobj\n'
            ];
            let body = '%PDF-1.4\n';
            const offsets = [0];
            for (const o of objs) {
                offsets.push(Buffer.byteLength(body, 'utf8'));
                body += o;
            }
            const xrefOffset = Buffer.byteLength(body, 'utf8');
            body += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
            for (let i = 1; i <= objs.length; i++) {
                body += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
            }
            body += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
            return Buffer.from(body, 'utf8');
        })();

        await page.locator('#file-input').setInputFiles({
            name: 'giant-mediabox.pdf',
            mimeType: 'application/pdf',
            buffer: giantPdfBuf
        });
        await expect(page.locator('#pdf-tabs-bar .pdf-tab.active')).toContainText('giant-mediabox');
        await page.waitForFunction(() => {
            const pdfC = document.querySelector('.pdf-page-wrapper canvas.pdf-canvas');
            const wrapper = document.querySelector('.pdf-page-wrapper');
            return Boolean(pdfC && pdfC.width > 0 && wrapper && parseInt(wrapper.style.width || '0', 10) > 4000);
        }, { timeout: 10000 });
        const canvasDims = await page.evaluate(() => {
            const pdfC = document.querySelector('.pdf-page-wrapper canvas.pdf-canvas');
            const ovC = document.querySelector('.pdf-page-wrapper canvas.overlay-canvas');
            return {
                pdfW: pdfC?.width || 0,
                pdfH: pdfC?.height || 0,
                ovW: ovC?.width || 0,
                ovH: ovC?.height || 0
            };
        });
        expect(canvasDims.pdfW).toBeGreaterThan(0);
        expect(canvasDims.pdfW).toBeLessThanOrEqual(4096);
        expect(canvasDims.pdfH).toBeLessThanOrEqual(4096);
        expect(canvasDims.pdfW * canvasDims.pdfH).toBeLessThanOrEqual(16_777_216);
        expect(canvasDims.ovW).toBeLessThanOrEqual(4096);
        expect(canvasDims.ovH).toBeLessThanOrEqual(4096);

        // 3. Verify sql.js 1.17.0 (SQLite 3.54.1) loads standard lib/sql-wasm.wasm cleanly
        const sqliteVersion = await page.evaluate(async () => {
            await window.__ANKI_ENSURE_APKG_LIBS__();
            const SQL = await window.AnkiApp.exporter.getSqlJs();
            const db = new SQL.Database();
            const ver = db.exec('SELECT sqlite_version()')[0].values[0][0];
            db.close();
            return ver;
        });
        expect(sqliteVersion).toBe('3.54.1');

        const violations = await page.evaluate(() => window.__PASS3_CSP__);
        expect(violations).toEqual(cspViolations);
        expect(legacyWrapperRequests).toEqual([]);
        expect(errors).toEqual([]);

        // 4. Verify PDF.js 6.5.438 ESM CDN fallback uses pinned URL + SHA-384 SRI on <script type="module">
        //    and ReadableStream.prototype[Symbol.asyncIterator] shim installs cleanly when absent
        const cdnCtx = await browser.newContext({ serviceWorkers: 'block' });
        const cdnPage = await cdnCtx.newPage();
        await cdnPage.route('**/*', (route) => {
            const url = route.request().url();
            if (url.endsWith('/lib/pdf.min.mjs')) return route.abort('failed');
            if (url.includes('cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438')) return route.abort('blockedbyclient');
            if (url.startsWith('http://127.0.0.1:4173') || url.startsWith('data:') || url.startsWith('blob:')) return route.continue();
            return route.abort('blockedbyclient');
        });
        await cdnPage.addInitScript(() => {
            try { delete ReadableStream.prototype[Symbol.asyncIterator]; } catch {}
            window.__CDN_MODULE_SCRIPTS__ = [];
            const origAppend = Node.prototype.appendChild;
            Node.prototype.appendChild = function (node) {
                if (node && node.tagName === 'SCRIPT' && node.type === 'module' && /^https:\/\//.test(node.src || '')) {
                    window.__CDN_MODULE_SCRIPTS__.push({ src: node.src, integrity: node.integrity, crossOrigin: node.crossOrigin });
                }
                return origAppend.call(this, node);
            };
        });
        await cdnPage.goto('/');
        await cdnPage.locator('#btn-submit').waitFor({ state: 'visible' });
        await cdnPage.waitForFunction(() => Boolean(window.__ANKI_PDF_READY__), { timeout: 10000 });
        await cdnPage.evaluate(() => window.__ANKI_PDF_READY__);
        const cdnCheck = await cdnPage.evaluate(async () => {
            const chunks = [];
            const rs = new ReadableStream({
                start(ctrl) {
                    ctrl.enqueue('ok-1');
                    ctrl.enqueue('ok-2');
                    ctrl.close();
                }
            });
            for await (const ch of rs) chunks.push(ch);
            return {
                scripts: window.__CDN_MODULE_SCRIPTS__,
                shimChunks: chunks
            };
        });
        await cdnCtx.close();
        expect(cdnCheck.scripts).toHaveLength(1);
        expect(cdnCheck.scripts[0].src).toBe('https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/build/pdf.min.mjs');
        expect(cdnCheck.scripts[0].integrity).toMatch(/^sha384-/);
        expect(cdnCheck.scripts[0].crossOrigin).toBe('anonymous');
        expect(cdnCheck.shimChunks).toEqual(['ok-1', 'ok-2']);
    });
});
