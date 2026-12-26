const { test, expect } = require('@playwright/test');
const { openApp } = require('./helpers');

test.describe('AnkiConnect Direct Sync (mocked RPC)', () => {
    test('Connects, syncs deck tree, filters & selects deck, creates note & undoes via deleteNotes', async ({ page, browserName }) => {
        test.skip(browserName === 'webkit', 'Playwright WebKit does not intercept cross-port 127.0.0.1:8765 routes');
        const rpcCalls = [];
        let nextNoteId = 9001;

        await page.route('http://127.0.0.1:8765/**', async (route) => {
            const body = JSON.parse(route.request().postData() || '{}');
            rpcCalls.push(body);
            let result = null;
            switch (body.action) {
                case 'version':
                    result = 6;
                    break;
                case 'deckNames':
                    result = ['Default', 'Course::Maths', 'Course::Physics'];
                    break;
                case 'modelNames':
                    result = ['Basic', 'Cloze'];
                    break;
                case 'modelFieldNames':
                    result = ['Front', 'Back'];
                    break;
                case 'addNote':
                    result = nextNoteId++;
                    break;
                case 'deleteNotes':
                    result = null;
                    break;
                case 'storeMediaFile':
                    result = body.params?.filename || 'img.png';
                    break;
                default:
                    result = null;
            }
            await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({ result, error: null })
            });
        });

        const errors = await openApp(page);

        // Switch to Anki Direct mode via Settings
        await page.locator('#btn-settings').click();
        await page.locator('#btn-mode-direct').click();
        await page.locator('#btn-close-settings-modal').click();
        await expect(page.locator('#deck-picker-wrapper')).toBeVisible();

        // Sync decks & verify connected green indicator
        await page.locator('#btn-sync-decks').click();
        await expect(page.locator('#status-dot')).toHaveClass(/bg-green-500/);

        // Open deck dropdown, filter to Physics, and select it
        await page.locator('#deck-search').click();
        await expect(page.locator('#deck-dropdown')).toBeVisible();
        await page.locator('#deck-search').fill('Physics');
        await page.locator('#deck-list').getByText('Physics', { exact: false }).first().click();
        await expect(page.locator('#deck-name')).toHaveValue('Course::Physics');

        // Send a card to mocked AnkiConnect
        await page.locator('#card-front').fill('Gauss Law');
        await page.locator('#card-back').fill('div E = rho / eps0');
        await page.locator('#btn-submit').click();

        await expect.poll(() => rpcCalls.some((c) => c.action === 'addNote')).toBe(true);
        const addCall = rpcCalls.find((c) => c.action === 'addNote');
        expect(addCall.params.note.deckName).toBe('Course::Physics');

        // Undo sends deleteNotes RPC for the created note ID
        await page.locator('#btn-undo').click();
        await expect.poll(() => rpcCalls.some((c) => c.action === 'deleteNotes')).toBe(true);
        const delCall = rpcCalls.find((c) => c.action === 'deleteNotes');
        expect(delCall.params.notes).toContain(9001);

        expect(errors).toEqual([]);
    });
});
