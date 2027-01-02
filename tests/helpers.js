const path = require('path');

const FIXTURES = {
    handout: path.join(__dirname, 'fixtures', 'handout.pdf'),
    notes: path.join(__dirname, 'fixtures', 'notes.pdf')
};

/**
 * Seeds localStorage before app boot and traps uncaught errors / console.error.
 * @param {import('@playwright/test').Page} page
 * @param {{ skipTour?: boolean, lang?: 'en' | 'fr', theme?: string, allowNetworkErrors?: boolean }} options
 */
async function openApp(page, { skipTour = true, lang = 'en', theme = null, allowNetworkErrors = false } = {}) {
    const errors = [];
    page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
    page.on('console', (msg) => {
        if (msg.type() === 'error') {
            const text = msg.text();
            if (allowNetworkErrors && /127\.0\.0\.1:8765|Failed to fetch|ERR_CONNECTION_REFUSED|network/i.test(text)) {
                return;
            }
            errors.push(`console.error: ${text}`);
        }
    });

    await page.addInitScript(({ skipTourVal, langVal, themeVal }) => {
        try {
            // Seed only once per test session so page.reload() tests real persistence
            if (sessionStorage.getItem('__pw_seeded') === '1') return;
            sessionStorage.setItem('__pw_seeded', '1');
            localStorage.setItem('anki_creator_lang', langVal);
            if (skipTourVal) {
                localStorage.setItem('anki_creator_tour_seen_v1', '1');
            } else {
                localStorage.removeItem('anki_creator_tour_seen_v1');
            }
            if (themeVal) {
                localStorage.setItem('anki_creator_theme', themeVal);
            }
        } catch {}
    }, { skipTourVal: skipTour, langVal: lang, themeVal: theme });

    await page.goto('/');
    await page.locator('#btn-submit').waitFor({ state: 'visible' });
    await page.waitForFunction(() => Boolean(window.AnkiApp?.cloudSync), { timeout: 15000 });
    return errors;
}

/**
 * Reads the first 4 bytes of a downloaded file to verify ZIP / .apkg magic bytes (PK\x03\x04).
 * @param {import('@playwright/test').Download} download
 */
async function readDownloadBuffer(download) {
    const stream = await download.createReadStream();
    const chunks = [];
    for await (const chunk of stream) {
        chunks.push(chunk);
    }
    return Buffer.concat(chunks);
}

/**
 * Drags a rectangle on an element's bounding box using fractional coordinates.
 */
async function dragBox(page, locator, fx0, fy0, fx1, fy1, steps = 8) {
    const box = await locator.boundingBox();
    if (!box) throw new Error('Target element has no boundingBox for dragBox');
    const x0 = box.x + box.width * fx0;
    const y0 = box.y + box.height * fy0;
    const x1 = box.x + box.width * fx1;
    const y1 = box.y + box.height * fy1;
    await page.mouse.move(x0, y0);
    await page.mouse.down();
    await page.mouse.move(x1, y1, { steps });
    await page.mouse.up();
}

module.exports = { FIXTURES, openApp, readDownloadBuffer, dragBox };
