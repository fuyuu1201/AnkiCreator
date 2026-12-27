const path = require('path');
const { test, expect } = require('@playwright/test');
const { openApp } = require('./helpers');

const APP_ROOT = path.resolve(__dirname, '..');
const FILE_URL = `file://${path.join(APP_ROOT, 'index.html')}`;

const FIREBASE_HOST_RE = /(?:^|\.)(?:gstatic\.com|apis\.google\.com|firebaseapp\.com|googleapis\.com|firebaseio\.com)$/i;

const isFirebaseOrGoogleUrl = (rawUrl) => {
    try {
        return FIREBASE_HOST_RE.test(new URL(rawUrl).hostname);
    } catch {
        return false;
    }
};

test.describe('Optional Cloud Sync (privacy, lazy load, security & merge)', () => {
    test('Anonymous boot makes ZERO Firebase/Google requests and has strict CSP with zero violations', async ({ page }) => {
        const cloudHits = [];
        await page.addInitScript(() => {
            window.__CSP_VIOLATIONS__ = [];
            document.addEventListener('securitypolicyviolation', (e) => {
                window.__CSP_VIOLATIONS__.push({ directive: e.violatedDirective, blocked: e.blockedURI });
            });
        });
        await page.route('**/*', (route) => {
            const url = route.request().url();
            if (isFirebaseOrGoogleUrl(url)) {
                cloudHits.push(url);
                return route.abort('blockedbyclient');
            }
            if (url.startsWith('http://127.0.0.1:4173') || url.startsWith('data:') || url.startsWith('blob:')) {
                return route.continue();
            }
            return route.abort('blockedbyclient');
        });

        const errors = await openApp(page, { lang: 'en' });
        await page.waitForTimeout(400);

        const cspCheck = await page.evaluate(() => {
            const csp = document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.getAttribute('content') || '';
            const moduleScripts = document.querySelectorAll('script[type="module"]').length;
            const inlineScripts = Array.from(document.querySelectorAll('script:not([src])')).filter((s) => s.type !== 'application/ld+json').length;
            return { csp, moduleScripts, inlineScripts, violations: window.__CSP_VIOLATIONS__ };
        });

        expect(cloudHits).toEqual([]);
        expect(cspCheck.moduleScripts).toBe(0);
        expect(cspCheck.inlineScripts).toBe(0);
        expect(cspCheck.violations).toEqual([]);
        expect(cspCheck.csp).toContain('https://www.gstatic.com');
        expect(cspCheck.csp).toContain('https://apis.google.com');
        expect(cspCheck.csp).toContain('https://fuyuu-study-sync.firebaseapp.com');
        expect(cspCheck.csp).toContain('https://firestore.googleapis.com');
        expect(cspCheck.csp).toContain('https://identitytoolkit.googleapis.com');
        expect(cspCheck.csp).toContain('https://securetoken.googleapis.com');
        expect(cspCheck.csp).not.toContain('*.googleapis.com');
        expect(errors).toEqual([]);
    });

    test('file:// offline ZIP boots with classic scripts, zero external hits, and disables Cloud Sync cleanly', async ({ page }) => {
        const externalHits = [];
        await page.addInitScript(() => {
            window.__CSP_VIOLATIONS__ = [];
            document.addEventListener('securitypolicyviolation', (e) => {
                window.__CSP_VIOLATIONS__.push(e.violatedDirective);
            });
        });
        await page.route('**/*', (route) => {
            const url = route.request().url();
            if (url.startsWith('file:') || url.startsWith('data:') || url.startsWith('blob:')) {
                return route.continue();
            }
            externalHits.push(url);
            return route.abort('blockedbyclient');
        });

        await page.goto(FILE_URL);
        await page.locator('#btn-submit').waitFor({ state: 'visible' });

        await page.locator('#btn-settings').click();
        await expect(page.locator('#cloud-sync-file-notice')).toBeVisible();
        await expect(page.locator('#cloud-sync-signed-out')).toBeHidden();
        await expect(page.locator('#btn-cloud-signin-google')).toBeDisabled();
        await expect(page.locator('#btn-cloud-signin-github')).toBeDisabled();

        // Check both EN and FR copy on file://
        await page.locator('#btn-lang-en').click();
        await expect(page.locator('#cloud-sync-file-notice')).toContainText(/Web version only/i);
        await page.locator('#btn-lang-fr').click();
        await expect(page.locator('#cloud-sync-file-notice')).toContainText(/Version web uniquement/i);

        const audit = await page.evaluate(() => ({
            isFile: window.AnkiApp.cloudSync.isFileProtocol(),
            moduleScripts: document.querySelectorAll('script[type="module"]').length,
            violations: window.__CSP_VIOLATIONS__
        }));
        expect(audit.isFile).toBe(true);
        expect(audit.moduleScripts).toBe(0);
        expect(audit.violations).toEqual([]);
        expect(externalHits).toEqual([]);
    });

    test('Settings Cloud Sync UI & tutorial tip render cleanly in EN and FR', async ({ page }) => {
        await page.route('**/*', (route) => {
            const url = route.request().url();
            if (isFirebaseOrGoogleUrl(url)) return route.abort('blockedbyclient');
            return route.continue();
        });

        const errors = await openApp(page, { lang: 'en' });

        await page.locator('#btn-settings').click();
        await expect(page.locator('#cloud-sync-bar')).toBeVisible();
        await expect(page.locator('#cloud-sync-bar')).toContainText(/Cloud Sync/i);
        await expect(page.locator('#cloud-sync-bar')).toContainText(/PDFs, images, and \.apkg files always stay 100% local/i);
        await expect(page.locator('#btn-cloud-signin-google')).toContainText(/Google/i);
        await expect(page.locator('#btn-cloud-signin-github')).toContainText(/GitHub/i);

        await page.locator('#btn-lang-fr').click();
        await expect(page.locator('#cloud-sync-bar')).toContainText(/Synchronisation Cloud/i);
        await expect(page.locator('#cloud-sync-bar')).toContainText(/100 % locaux/i);
        await expect(page.locator('#btn-cloud-signin-google')).toContainText(/Google/i);
        await expect(page.locator('#btn-cloud-signin-github')).toContainText(/GitHub/i);
        await page.locator('#btn-close-settings-modal').click();

        // Tutorial Hub tip in FR and EN
        await page.locator('#btn-help').click();
        await page.locator('#btn-replay-topics').click();
        await expect(page.locator('#tour-hub')).toBeVisible();
        await expect(page.locator('#tour-cloud-sync-tip')).toBeVisible();
        await expect(page.locator('#tour-cloud-sync-tip')).toContainText(/synchronisation Cloud/i);

        await page.locator('#btn-tour-hub-lang-en').click();
        await expect(page.locator('#tour-cloud-sync-tip')).toContainText(/optional Cloud Sync/i);
        await page.locator('#btn-tour-hub-close').click();

        expect(errors.filter((e) => !/ERR_FAILED|ERR_BLOCKED_BY_CLIENT|blockedbyclient/i.test(e))).toEqual([]);
    });

    test('Pure helpers: prototype pollution sanitization, merge, tombstones, 30-day pruning, and 800 KB guard', async ({ page }) => {
        const errors = await openApp(page, { lang: 'en' });

        const results = await page.evaluate(() => {
            const cs = window.AnkiApp.cloudSync;
            const now = 1_750_000_000_000;
            const ttl = cs.TOMBSTONE_TTL_MS;

            // 1. Prototype pollution & bounds sanitization
            const malicious = JSON.parse(`{
                "__proto__": { "polluted": true },
                "constructor": { "prototype": { "bad": true } },
                "schemaVersion": 1,
                "updatedAt": 100,
                "preferences": {
                    "updatedAt": 100,
                    "theme": "invalid-theme",
                    "language": "de",
                    "__proto__": { "evil": 1 },
                    "quickEditMode": true
                },
                "favorites": ["  Course::A  ", "Course::A", ""],
                "savedTags": ["Math", "math", "Bio Logy"],
                "shortcuts": {
                    "recto": [{ "label": "Def", "text": "Definition: " }, { "label": "", "text": "bad" }],
                    "math": [{ "label": "frac", "snippet": "\\\\frac{#}{}", "group": "main", "style": "op" }]
                },
                "dailyStats": {
                    "2026-12-27": 12,
                    "2026-12-26": -5,
                    "bad-date": 10,
                    "__proto__": 99
                },
                "drafts": {
                    "__proto__": { "id": "x", "front": "hack" },
                    "d1": { "id": "d1", "front": "Hello", "back": "World", "tags": ["t1"], "updatedAt": 200 }
                },
                "tombstones": {
                    "favorites": { "Course::Old": ${now - 1000}, "Course::Expired": ${now - ttl - 1000} },
                    "savedTags": { "__proto__": ${now} }
                }
            }`);
            const sanitized = cs.sanitizeCloudPayload(malicious, now);
            const polluted = ({}).polluted === true || ({}).evil === 1 || ({}).bad === true;

            // 2. Safe merge + tombstones + max daily counter + drafts/prefs by updatedAt
            const localState = {
                schemaVersion: 1,
                updatedAt: now - 5000,
                preferences: { updatedAt: 100, theme: 'forest', language: 'en' },
                favorites: ['Course::Maths', 'Course::DeletedDeck'],
                savedDeckPaths: ['Course::Maths'],
                savedTags: ['Algebra', 'DeletedTag'],
                shortcuts: {
                    recto: [{ label: 'Thm', text: 'Theorem: ' }, { label: 'Old', text: 'Old: ' }],
                    math: [{ label: 'a', snippet: '\\alpha', group: 'main', style: 'greek' }]
                },
                dailyStats: { '2026-12-27': 15, '2026-12-26': 3 },
                drafts: {
                    active: { id: 'active', front: 'Local older', back: 'B1', tags: ['a'], updatedAt: 100 },
                    keep: { id: 'keep', front: 'Deleted draft', back: 'B', tags: [], updatedAt: 500 }
                },
                tombstones: {
                    favorites: { 'Course::DeletedDeck': now - 2000, 'Course::VeryOld': now - ttl - 5000 },
                    savedTags: { deletedtag: now - 2000 },
                    rectoShortcuts: { 'Old\u0000Old: ': now - 2000 },
                    drafts: { keep: now - 1000 }
                }
            };

            const remoteState = {
                schemaVersion: 1,
                updatedAt: now - 1000,
                preferences: { updatedAt: 250, theme: 'space', language: 'fr' },
                favorites: ['Course::Physics', 'Course::DeletedDeck', 'Course::Maths'],
                savedDeckPaths: ['Course::Physics'],
                savedTags: ['algebra', 'Physics', 'DeletedTag'],
                shortcuts: {
                    recto: [{ label: 'Def', text: 'Definition: ' }, { label: 'Old', text: 'Old: ' }, { label: 'Thm', text: 'Theorem: ' }],
                    math: [{ label: 'b', snippet: '\\beta', group: 'main', style: 'greek' }]
                },
                dailyStats: { '2026-12-27': 9, '2026-12-26': 11, '2026-12-25': 4 },
                drafts: {
                    active: { id: 'active', front: 'Remote newer', back: 'B2', tags: ['b'], updatedAt: 300 },
                    keep: { id: 'keep', front: 'Deleted draft', back: 'B', tags: [], updatedAt: 500 }
                },
                tombstones: {
                    favorites: {},
                    savedTags: {},
                    rectoShortcuts: {},
                    drafts: {}
                }
            };

            const merged = cs.mergeCloudState(localState, remoteState, now);

            // 3. 800 KB payload guard
            const smallCheck = cs.checkPayloadSize(merged);
            const bigPayload = { ...merged, drafts: { huge: { id: 'huge', front: 'x'.repeat(850 * 1024) } } };
            const bigCheck = cs.checkPayloadSize(bigPayload);

            return { polluted, sanitized, merged, smallCheck, bigCheck };
        });

        expect(results.polluted).toBe(false);
        expect(results.sanitized.preferences.theme).toBeUndefined();
        expect(results.sanitized.preferences.language).toBeUndefined();
        expect(results.sanitized.preferences.quickEditMode).toBe(true);
        expect(results.sanitized.favorites).toEqual(['Course::A']);
        expect(results.sanitized.savedTags).toEqual(['Math', 'BioLogy']);
        expect(results.sanitized.shortcuts.recto).toHaveLength(1);
        expect(results.sanitized.dailyStats).toEqual({ '2026-12-27': 12 });
        expect(results.sanitized.tombstones.favorites['Course::Old']).toBeGreaterThan(0);
        expect(results.sanitized.tombstones.favorites['Course::Expired']).toBeUndefined();
        expect(Object.prototype.hasOwnProperty.call(results.sanitized.drafts, '__proto__')).toBe(false);
        expect(Object.prototype.hasOwnProperty.call(results.sanitized.tombstones.savedTags, '__proto__')).toBe(false);

        // Merged assertions
        expect(results.merged.preferences.theme).toBe('space');
        expect(results.merged.preferences.language).toBe('fr');
        expect(results.merged.favorites).toEqual(['Course::Maths', 'Course::Physics']);
        expect(results.merged.savedDeckPaths).toEqual(['Course::Maths', 'Course::Physics']);
        expect(results.merged.savedTags).toEqual(['Algebra', 'Physics']);
        expect(results.merged.shortcuts.recto.map((s) => s.label)).toEqual(['Thm', 'Def']);
        expect(results.merged.shortcuts.math.map((s) => s.label)).toEqual(['a', 'b']);
        expect(results.merged.dailyStats['2026-12-27']).toBe(15);
        expect(results.merged.dailyStats['2026-12-26']).toBe(11);
        expect(results.merged.dailyStats['2026-12-25']).toBe(4);
        expect(results.merged.drafts.active.front).toBe('Remote newer');
        expect(results.merged.drafts.keep).toBeUndefined();
        expect(results.merged.tombstones.favorites['Course::VeryOld']).toBeUndefined();

        // 800 KB guard assertions
        expect(results.smallCheck.ok).toBe(true);
        expect(results.bigCheck.ok).toBe(false);
        expect(results.bigCheck.bytes).toBeGreaterThan(results.bigCheck.maxBytes);

        expect(errors).toEqual([]);
    });

    test('Auth errors (account-exists without fetchSignInMethodsForEmail, popup-closed, popup-blocked), oversized push warning, and sign-out preserves local data', async ({ page }) => {
        const errors = await openApp(page, { lang: 'en' });

        // Seed local user data before signing in
        await page.evaluate(() => {
            window.AnkiApp.favorites.add('Course::LocalFav');
            window.AnkiApp.editor.setSavedTags(['LocalTag']);
            document.getElementById('card-front').value = 'Keep my draft';
            localStorage.setItem('anki_creator_draft_v1', JSON.stringify({
                front: 'Keep my draft',
                back: 'Local back',
                tags: ['LocalTag'],
                targetCapture: 'verso',
                updatedAt: Date.now()
            }));
        });

        // Inject mock Firebase SDK BEFORE opening Settings (tracks calls & verifies fetchSignInMethodsForEmail is never called)
        await page.evaluate(() => {
            window.__MOCK_SYNC__ = {
                nextError: null,
                remoteDoc: null,
                setDocCalls: [],
                signOutCalls: 0,
                fetchSignInMethodsCalled: false,
                onAuthCb: null
            };
            const authObj = {
                currentUser: null,
                fetchSignInMethodsForEmail: () => {
                    window.__MOCK_SYNC__.fetchSignInMethodsCalled = true;
                    throw new Error('fetchSignInMethodsForEmail must NOT be called');
                }
            };
            window.AnkiApp.cloudSync._setSdkLoaderForTest(async () => ({
                auth: authObj,
                db: {},
                googleProvider: { id: 'google.com' },
                githubProvider: { id: 'github.com' },
                onAuthStateChanged: (_auth, cb) => {
                    window.__MOCK_SYNC__.onAuthCb = cb;
                    return () => {};
                },
                signInWithPopup: async (_auth, provider) => {
                    if (window.__MOCK_SYNC__.nextError) {
                        const code = window.__MOCK_SYNC__.nextError;
                        window.__MOCK_SYNC__.nextError = null;
                        const err = new Error(code);
                        err.code = code;
                        throw err;
                    }
                    const user = {
                        uid: 'uid-test-123',
                        email: 'student@example.com',
                        providerData: [{ providerId: provider.id }]
                    };
                    authObj.currentUser = user;
                    return { user };
                },
                signOut: async () => {
                    window.__MOCK_SYNC__.signOutCalls++;
                    authObj.currentUser = null;
                },
                doc: (_db, ...parts) => ({ path: parts.join('/') }),
                getDoc: async (ref) => ({
                    exists: () => Boolean(window.__MOCK_SYNC__.remoteDoc),
                    data: () => window.__MOCK_SYNC__.remoteDoc,
                    path: ref.path
                }),
                setDoc: async (ref, data) => {
                    window.__MOCK_SYNC__.setDocCalls.push({ path: ref.path, data });
                    window.__MOCK_SYNC__.remoteDoc = data;
                }
            }));
        });

        await page.locator('#btn-settings').click();

        // 1. account-exists-with-different-credential when attempting Google -> tells user GitHub
        await page.evaluate(() => { window.__MOCK_SYNC__.nextError = 'auth/account-exists-with-different-credential'; });
        await page.locator('#btn-cloud-signin-google').click();
        await expect(page.locator('#cloud-sync-feedback')).toContainText(/GitHub/i);

        // 2. account-exists-with-different-credential when attempting GitHub -> tells user Google
        await page.evaluate(() => { window.__MOCK_SYNC__.nextError = 'auth/account-exists-with-different-credential'; });
        await page.locator('#btn-cloud-signin-github').click();
        await expect(page.locator('#cloud-sync-feedback')).toContainText(/Google/i);

        // 3. popup-closed-by-user
        await page.evaluate(() => { window.__MOCK_SYNC__.nextError = 'auth/popup-closed-by-user'; });
        await page.locator('#btn-cloud-signin-google').click();
        await expect(page.locator('#cloud-sync-feedback')).toContainText(/canceled/i);

        // 4. popup-blocked
        await page.evaluate(() => { window.__MOCK_SYNC__.nextError = 'auth/popup-blocked'; });
        await page.locator('#btn-cloud-signin-google').click();
        await expect(page.locator('#cloud-sync-feedback')).toContainText(/blocked/i);

        // 5. Successful Google sign-in merges remote favorite & pushes to users/uid-test-123/apps/ankicreator
        await page.evaluate(() => {
            window.__MOCK_SYNC__.remoteDoc = {
                schemaVersion: 1,
                updatedAt: Date.now() - 1000,
                preferences: { updatedAt: 1, theme: 'forest', language: 'en' },
                favorites: ['Course::CloudFav'],
                savedDeckPaths: [],
                savedTags: ['CloudTag'],
                shortcuts: { recto: [], math: [] },
                dailyStats: {},
                drafts: {},
                tombstones: {}
            };
        });
        await page.locator('#btn-cloud-signin-google').click();
        await expect(page.locator('#cloud-sync-signed-in')).toBeVisible();
        await expect(page.locator('#cloud-sync-user-email')).toHaveText('student@example.com');
        await expect(page.locator('#cloud-sync-provider-badge')).toHaveText('Google');

        const afterSignIn = await page.evaluate(() => ({
            syncEnabled: localStorage.getItem('anki_cloud_sync_enabled_v1'),
            favorites: window.AnkiApp.favorites.getAll(),
            savedTags: window.AnkiApp.editor.getSavedTags(),
            lastWritePath: window.__MOCK_SYNC__.setDocCalls.at(-1)?.path,
            fetchSignInMethodsCalled: window.__MOCK_SYNC__.fetchSignInMethodsCalled
        }));
        expect(afterSignIn.syncEnabled).toBe('1');
        expect(afterSignIn.favorites).toContain('Course::LocalFav');
        expect(afterSignIn.favorites).toContain('Course::CloudFav');
        expect(afterSignIn.savedTags).toContain('LocalTag');
        expect(afterSignIn.savedTags).toContain('CloudTag');
        expect(afterSignIn.lastWritePath).toBe('users/uid-test-123/apps/ankicreator');
        expect(afterSignIn.fetchSignInMethodsCalled).toBe(false);

        // 6. Oversized (> 800 KB) push warns without crashing or calling setDoc
        const writeCountBefore = await page.evaluate(() => window.__MOCK_SYNC__.setDocCalls.length);
        const bigOk = await page.evaluate(() => window.AnkiApp.cloudSync.pushToCloud({
            schemaVersion: 1,
            updatedAt: Date.now(),
            preferences: {},
            favorites: Array.from({ length: 500 }, (_, i) => `Course::${'A'.repeat(280)}_${i}`),
            savedDeckPaths: Array.from({ length: 500 }, (_, i) => `Deck::${'B'.repeat(280)}_${i}`),
            savedTags: Array.from({ length: 1000 }, (_, i) => `${'T'.repeat(90)}_${i}`),
            shortcuts: { recto: [], math: [] },
            dailyStats: {},
            drafts: {
                active: { id: 'active', front: 'x'.repeat(20000), back: 'y'.repeat(20000), tags: [], updatedAt: Date.now() },
                d1: { id: 'd1', front: 'x'.repeat(20000), back: 'y'.repeat(20000), tags: [], updatedAt: Date.now() },
                d2: { id: 'd2', front: 'x'.repeat(20000), back: 'y'.repeat(20000), tags: [], updatedAt: Date.now() },
                d3: { id: 'd3', front: 'x'.repeat(20000), back: 'y'.repeat(20000), tags: [], updatedAt: Date.now() },
                d4: { id: 'd4', front: 'x'.repeat(20000), back: 'y'.repeat(20000), tags: [], updatedAt: Date.now() },
                d5: { id: 'd5', front: 'x'.repeat(20000), back: 'y'.repeat(20000), tags: [], updatedAt: Date.now() },
                d6: { id: 'd6', front: 'x'.repeat(20000), back: 'y'.repeat(20000), tags: [], updatedAt: Date.now() },
                d7: { id: 'd7', front: 'x'.repeat(20000), back: 'y'.repeat(20000), tags: [], updatedAt: Date.now() },
                d8: { id: 'd8', front: 'x'.repeat(20000), back: 'y'.repeat(20000), tags: [], updatedAt: Date.now() },
                d9: { id: 'd9', front: 'x'.repeat(20000), back: 'y'.repeat(20000), tags: [], updatedAt: Date.now() },
                d10: { id: 'd10', front: 'x'.repeat(20000), back: 'y'.repeat(20000), tags: [], updatedAt: Date.now() },
                d11: { id: 'd11', front: 'x'.repeat(20000), back: 'y'.repeat(20000), tags: [], updatedAt: Date.now() },
                d12: { id: 'd12', front: 'x'.repeat(20000), back: 'y'.repeat(20000), tags: [], updatedAt: Date.now() }
            },
            tombstones: {}
        }));
        const writeCountAfter = await page.evaluate(() => window.__MOCK_SYNC__.setDocCalls.length);
        expect(bigOk).toBe(false);
        expect(writeCountAfter).toBe(writeCountBefore);
        await expect(page.locator('#cloud-sync-feedback')).toContainText(/800 KB/i);

        // 7. Sign out clears sync flag, cancels/flushes pending write, and PRESERVES ALL local data
        await page.evaluate(() => { window.AnkiApp.cloudSync.schedulePush(); });
        await page.locator('#btn-cloud-signout').click();
        await expect(page.locator('#cloud-sync-signed-out')).toBeVisible();
        await expect(page.locator('#cloud-sync-feedback')).toContainText(/local data was kept intact/i);

        const afterSignOut = await page.evaluate(() => ({
            syncEnabled: localStorage.getItem('anki_cloud_sync_enabled_v1'),
            internal: window.AnkiApp.cloudSync._getInternalStateForTest(),
            signOutCalls: window.__MOCK_SYNC__.signOutCalls,
            favorites: window.AnkiApp.favorites.getAll(),
            savedTags: window.AnkiApp.editor.getSavedTags(),
            draftFront: document.getElementById('card-front').value
        }));
        expect(afterSignOut.syncEnabled).toBeNull();
        expect(afterSignOut.internal.hasPendingPush).toBe(false);
        expect(afterSignOut.internal.isSignedIn).toBe(false);
        expect(afterSignOut.signOutCalls).toBe(1);
        expect(afterSignOut.favorites).toContain('Course::LocalFav');
        expect(afterSignOut.savedTags).toContain('LocalTag');
        expect(afterSignOut.draftFront).toBe('Keep my draft');

        expect(errors).toEqual([]);
    });

    test('Audit regressions: SDK 11.10.0, API key exclusion, media URI stripping, delete→re-add, deduped pull & no echo write, fresh device prefs, multi-tab sign-out & visibility flush', async ({ page }) => {
        const errors = await openApp(page, { lang: 'en' });

        // 1. SDK version alignment (11.10.0) & API key never enters cloud payload (H4 / L1 / Sec 1)
        const payloadCheck = await page.evaluate(() => {
            localStorage.setItem('anki_api_key_v1', 'super-secret-anki-key-xyz');
            document.getElementById('card-front').value = 'See data:image/png;base64,AAAA and blob:https://example.com/12345';
            localStorage.setItem('anki_creator_draft_v1', JSON.stringify({
                front: 'See data:image/png;base64,AAAA and blob:https://example.com/12345',
                back: 'Clean back',
                tags: ['t1'],
                targetCapture: 'verso',
                updatedAt: Date.now()
            }));
            const built = window.AnkiApp.cloudSync.buildLocalCloudPayload();
            const serialized = JSON.stringify(built);
            return {
                sdkVersion: window.AnkiApp.cloudSync.FIREBASE_SDK_VERSION,
                containsApiKey: serialized.includes('super-secret-anki-key-xyz'),
                draftFront: built.drafts.active?.front || ''
            };
        });
        expect(payloadCheck.sdkVersion).toBe('11.10.0');
        expect(payloadCheck.containsApiKey).toBe(false);
        expect(payloadCheck.draftFront).not.toContain('data:image/');
        expect(payloadCheck.draftFront).not.toContain('blob:');

        // 2. Delete → re-add favorite survives older remote tombstone, and future tombstone is clamped (H3 / M5)
        const mergeCheck = await page.evaluate(() => {
            const cs = window.AnkiApp.cloudSync;
            const now = 1_750_000_000_000;
            const remoteWithOldTombstone = {
                schemaVersion: 1,
                updatedAt: now - 5000,
                preferences: { updatedAt: 500, theme: 'space', language: 'fr' },
                favorites: [],
                savedDeckPaths: [],
                savedTags: [],
                shortcuts: { recto: [], math: [] },
                dailyStats: {},
                drafts: {},
                tombstones: {
                    favorites: { 'Course::Maths': now - 5000, 'Course::Future': now + 99 * 24 * 60 * 60 * 1000 }
                },
                itemAddedAt: {}
            };
            const localReadded = {
                schemaVersion: 1,
                updatedAt: now,
                preferences: { updatedAt: 0, theme: 'forest', language: 'en' }, // fresh device (updatedAt: 0)
                favorites: ['Course::Maths'],
                savedDeckPaths: [],
                savedTags: [],
                shortcuts: { recto: [], math: [] },
                dailyStats: {},
                drafts: {
                    k1: { id: 'wrong-inner-id', front: 'ok data:image/jpeg;base64,BBBB', back: '', tags: [], updatedAt: now }
                },
                tombstones: {},
                itemAddedAt: {
                    favorites: { 'Course::Maths': now - 1000 }
                }
            };
            const merged = cs.mergeCloudState(localReadded, remoteWithOldTombstone, now);
            return {
                favorites: merged.favorites,
                mathsTombstone: merged.tombstones.favorites['Course::Maths'],
                futureTombstone: merged.tombstones.favorites['Course::Future'],
                maxAllowedFuture: now + 5 * 60 * 1000,
                draftId: merged.drafts.k1?.id,
                draftFront: merged.drafts.k1?.front,
                prefsTheme: merged.preferences.theme,
                prefsLang: merged.preferences.language
            };
        });
        expect(mergeCheck.favorites).toContain('Course::Maths');
        expect(mergeCheck.mathsTombstone).toBeUndefined();
        expect(mergeCheck.futureTombstone).toBeLessThanOrEqual(mergeCheck.maxAllowedFuture);
        expect(mergeCheck.draftId).toBe('k1');
        expect(mergeCheck.draftFront).not.toContain('data:image/');
        expect(mergeCheck.prefsTheme).toBe('space');
        expect(mergeCheck.prefsLang).toBe('fr');

        // 3. Concurrent pull deduplication, no redundant write when unchanged, no echo write after pull with draft (H1 / H2)
        await page.evaluate(() => {
            window.__AUDIT_MOCK__ = { getDocCalls: 0, setDocCalls: 0, remoteDoc: null };
            const authObj = { currentUser: null };
            window.AnkiApp.cloudSync._setSdkLoaderForTest(async () => ({
                auth: authObj,
                db: {},
                googleProvider: { id: 'google.com' },
                githubProvider: { id: 'github.com' },
                onAuthStateChanged: () => () => {},
                signInWithPopup: async (_auth, provider) => {
                    const user = { uid: 'u-audit', email: 'audit@example.com', providerData: [{ providerId: provider.id }] };
                    authObj.currentUser = user;
                    return { user };
                },
                signOut: async () => { authObj.currentUser = null; },
                doc: (_db, ...parts) => ({ path: parts.join('/') }),
                getDoc: async () => {
                    window.__AUDIT_MOCK__.getDocCalls++;
                    await new Promise((r) => setTimeout(r, 80));
                    return {
                        exists: () => Boolean(window.__AUDIT_MOCK__.remoteDoc),
                        data: () => window.__AUDIT_MOCK__.remoteDoc
                    };
                },
                setDoc: async (_ref, data) => {
                    window.__AUDIT_MOCK__.setDocCalls++;
                    window.__AUDIT_MOCK__.remoteDoc = data;
                }
            }));
        });

        await page.locator('#btn-settings').click();
        await page.locator('#btn-cloud-signin-google').click();
        await expect(page.locator('#cloud-sync-signed-in')).toBeVisible();
        await expect(page.locator('#cloud-sync-status-text')).toContainText(/Synced/i);

        // Snapshot counts after initial sign-in push completes
        const countsAfterSignIn = await page.evaluate(() => ({
            getDocCalls: window.__AUDIT_MOCK__.getDocCalls,
            setDocCalls: window.__AUDIT_MOCK__.setDocCalls
        }));

        // Two concurrent pulls on unchanged remote doc -> only 1 getDoc, 0 setDoc
        await page.evaluate(async () => {
            await Promise.all([
                window.AnkiApp.cloudSync.pullAndMerge({ pushIfChanged: true }),
                window.AnkiApp.cloudSync.pullAndMerge({ pushIfChanged: true })
            ]);
        });
        // Wait past 250ms draftSaveTimer + 2500ms debounce to confirm NO echo setDoc (H1)
        await page.waitForTimeout(2900);

        const countsAfterUnchangedPull = await page.evaluate(() => ({
            getDocCalls: window.__AUDIT_MOCK__.getDocCalls,
            setDocCalls: window.__AUDIT_MOCK__.setDocCalls
        }));
        expect(countsAfterUnchangedPull.getDocCalls - countsAfterSignIn.getDocCalls).toBe(1);
        expect(countsAfterUnchangedPull.setDocCalls).toBe(countsAfterSignIn.setDocCalls);

        // 4. Multi-tab storage event sign-out clears signed-in UI (M3)
        await page.evaluate(() => {
            localStorage.removeItem('anki_cloud_sync_enabled_v1');
            window.dispatchEvent(new StorageEvent('storage', {
                key: 'anki_cloud_sync_enabled_v1',
                oldValue: '1',
                newValue: null
            }));
        });
        await expect(page.locator('#cloud-sync-signed-out')).toBeVisible();

        expect(errors).toEqual([]);
    });

    test('visibilitychange hidden flushes a pending debounced push immediately', async ({ page }) => {
        const errors = await openApp(page, { lang: 'en' });

        await page.evaluate(() => {
            window.__VIS_MOCK__ = { setDocCalls: 0 };
            const authObj = { currentUser: null };
            window.AnkiApp.cloudSync._setSdkLoaderForTest(async () => ({
                auth: authObj,
                db: {},
                googleProvider: { id: 'google.com' },
                githubProvider: { id: 'github.com' },
                onAuthStateChanged: () => () => {},
                signInWithPopup: async (_auth, provider) => {
                    const user = { uid: 'u-vis', email: 'vis@example.com', providerData: [{ providerId: provider.id }] };
                    authObj.currentUser = user;
                    return { user };
                },
                signOut: async () => { authObj.currentUser = null; },
                doc: (_db, ...parts) => ({ path: parts.join('/') }),
                getDoc: async () => ({ exists: () => false, data: () => null }),
                setDoc: async () => { window.__VIS_MOCK__.setDocCalls++; }
            }));
        });

        await page.locator('#btn-settings').click();
        await page.locator('#btn-cloud-signin-google').click();
        await expect(page.locator('#cloud-sync-signed-in')).toBeVisible();

        const before = await page.evaluate(() => window.__VIS_MOCK__.setDocCalls);
        await page.evaluate(() => {
            window.AnkiApp.favorites.add('Course::FlushTest');
            Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
            document.dispatchEvent(new Event('visibilitychange'));
            Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
        });
        await expect.poll(() => page.evaluate(() => window.__VIS_MOCK__.setDocCalls)).toBe(before + 1);

        expect(errors).toEqual([]);
    });
});
