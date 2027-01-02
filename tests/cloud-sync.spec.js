const path = require('path');
const { test, expect } = require('@playwright/test');
const { openApp } = require('./helpers');

const APP_ROOT = path.resolve(__dirname, '..', 'app');
const FILE_URL = `file://${path.join(APP_ROOT, 'index.html')}`;

const FIREBASE_HOST_RE = /(?:^|\.)(?:gstatic\.com|apis\.google\.com|firebaseapp\.com|googleapis\.com|firebaseio\.com)$/i;

const isFirebaseOrGoogleUrl = (rawUrl) => {
    try {
        return FIREBASE_HOST_RE.test(new URL(rawUrl).hostname);
    } catch {
        return false;
    }
};

async function setupVaultIfNeeded(page, passphrase = 'AnkiCreator-Vault-2026!') {
    await expect(page.locator('#cloud-e2ee-setup-form')).toBeVisible();
    await page.locator('#cloud-e2ee-setup-pass').fill(passphrase);
    await page.locator('#btn-cloud-e2ee-setup-submit').click();
    await expect(page.locator('#cloud-sync-status-text')).toContainText(/Synced|Synchronisé/i);
}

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
        expect(cspCheck.csp).not.toContain('https://www.gstatic.com');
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
        await page.waitForFunction(() => Boolean(window.AnkiApp?.cloudSync), { timeout: 15000 });

        await page.locator('#btn-settings').click();
        await page.locator('#settings-tab-sync').click();
        await expect(page.locator('#cloud-sync-file-notice')).toBeVisible();
        await expect(page.locator('#cloud-sync-signed-out')).toBeHidden();
        await expect(page.locator('#btn-cloud-signin-google')).toBeDisabled();
        await expect(page.locator('#btn-cloud-signin-github')).toBeDisabled();

        // Check both EN and FR copy on file://
        await page.locator('#settings-tab-general').click();
        await page.locator('#btn-lang-en').click();
        await page.locator('#settings-tab-sync').click();
        await expect(page.locator('#cloud-sync-file-notice')).toContainText(/Web version only/i);
        await page.locator('#settings-tab-general').click();
        await page.locator('#btn-lang-fr').click();
        await page.locator('#settings-tab-sync').click();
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
        await expect(page.locator('#cloud-sync-bar')).toBeHidden();
        await expect(page.locator('#settings-panel-general')).toBeVisible();
        await page.locator('#settings-tab-sync').click();
        await expect(page.locator('#settings-panel-sync')).toBeVisible();
        await expect(page.locator('#cloud-sync-bar')).toBeVisible();
        await expect(page.locator('#cloud-sync-bar')).toContainText(/Cloud Sync/i);
        await expect(page.locator('#cloud-sync-bar')).toContainText(/PDFs, images & \.apkg stay local/i);
        await expect(page.locator('#btn-cloud-signin-google')).toContainText(/Google/i);
        await expect(page.locator('#btn-cloud-signin-github')).toContainText(/GitHub/i);
        await expect(page.locator('#settings-tab-sync-dot')).toBeHidden();

        await page.locator('#settings-tab-general').click();
        await expect(page.locator('#settings-panel-general')).toBeVisible();
        await expect(page.locator('#settings-panel-sync')).toBeHidden();
        await page.locator('#btn-lang-fr').click();
        await page.locator('#settings-tab-sync').click();
        await expect(page.locator('#cloud-sync-bar')).toContainText(/Synchronisation Cloud/i);
        await expect(page.locator('#cloud-sync-bar')).toContainText(/PDF, images et \.apkg restent locaux/i);
        await expect(page.locator('#btn-cloud-signin-google')).toContainText(/Google/i);
        await expect(page.locator('#btn-cloud-signin-github')).toContainText(/GitHub/i);
        await page.locator('#btn-close-settings-modal').click();

        // Tutorial Hub tip in FR and EN + clicking tip opens Settings directly on Sync & Backup tab
        await page.locator('#btn-help').click();
        await page.locator('#btn-replay-topics').click();
        await expect(page.locator('#tour-hub')).toBeVisible();
        await expect(page.locator('#tour-cloud-sync-tip')).toBeVisible();
        await expect(page.locator('#tour-cloud-sync-tip')).toContainText(/synchronisation Cloud/i);

        await page.locator('#btn-tour-hub-lang-en').click();
        await expect(page.locator('#tour-cloud-sync-tip')).toContainText(/optional Cloud Sync/i);
        await page.locator('#tour-cloud-sync-tip').click();
        await expect(page.locator('#settings-modal')).toBeVisible();
        await expect(page.locator('#settings-tab-sync')).toHaveAttribute('aria-selected', 'true');
        await expect(page.locator('#settings-panel-sync')).toBeVisible();
        await expect(page.locator('#settings-panel-general')).toBeHidden();
        await page.locator('#btn-close-settings-modal').click();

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

        // Merged assertions (remote-first convergence on ties)
        expect(results.merged.preferences.theme).toBe('space');
        expect(results.merged.preferences.language).toBe('fr');
        expect(results.merged.favorites).toEqual(['Course::Physics', 'Course::Maths']);
        expect(results.merged.savedDeckPaths).toEqual(['Course::Physics', 'Course::Maths']);
        expect(results.merged.savedTags).toEqual(['algebra', 'Physics']);
        expect(results.merged.shortcuts.recto.map((s) => s.label)).toEqual(['Def', 'Thm']);
        expect(results.merged.shortcuts.math.map((s) => s.label)).toEqual(['b', 'a']);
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
        await page.locator('#settings-tab-sync').click();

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

        // 5. Successful Google sign-in encrypts & pushes to users/uid-test-123/apps/ankicreator, then pulls remote encrypted v3 merge
        await page.evaluate(() => {
            window.__MOCK_SYNC__.remoteDoc = null;
        });
        await page.locator('#btn-cloud-signin-google').click();
        await expect(page.locator('#cloud-sync-signed-in')).toBeVisible();
        await expect(page.locator('#cloud-sync-user-email')).toHaveText('student@example.com');
        await expect(page.locator('#cloud-sync-provider-badge')).toHaveText('Google');
        await setupVaultIfNeeded(page);

        // Encrypt a remote v3 update containing CloudFav + CloudTag and pull it cleanly
        await page.evaluate(async () => {
            const vault = await window.AnkiApp.cloudCrypto.loadLocalVault('uid-test-123');
            const remotePlain = {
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
            window.__MOCK_SYNC__.remoteDoc = await window.AnkiApp.cloudCrypto.encryptPayload('uid-test-123', vault, remotePlain);
            await window.AnkiApp.cloudSync.pullAndMerge({ pushIfChanged: true });
        });

        const afterSignIn = await page.evaluate(() => ({
            syncEnabled: localStorage.getItem('anki_cloud_sync_enabled_v1'),
            favorites: window.AnkiApp.favorites.getAll(),
            savedTags: window.AnkiApp.editor.getSavedTags(),
            lastWritePath: window.__MOCK_SYNC__.setDocCalls.at(-1)?.path,
            lastWriteJson: JSON.stringify(window.__MOCK_SYNC__.setDocCalls.at(-1)?.data || {}),
            lastWriteEncrypted: window.__MOCK_SYNC__.setDocCalls.at(-1)?.data?.encrypted,
            lastWriteSchemaVersion: window.__MOCK_SYNC__.setDocCalls.at(-1)?.data?.schemaVersion,
            fetchSignInMethodsCalled: window.__MOCK_SYNC__.fetchSignInMethodsCalled
        }));
        expect(afterSignIn.syncEnabled).toBe('1');
        expect(afterSignIn.favorites).toContain('Course::LocalFav');
        expect(afterSignIn.favorites).toContain('Course::CloudFav');
        expect(afterSignIn.savedTags).toContain('LocalTag');
        expect(afterSignIn.savedTags).toContain('CloudTag');
        expect(afterSignIn.lastWritePath).toBe('users/uid-test-123/apps/ankicreator');
        expect(afterSignIn.lastWriteEncrypted).toBe(true);
        expect(afterSignIn.lastWriteSchemaVersion).toBe(3);
        expect(afterSignIn.lastWriteJson).not.toContain('Course::LocalFav');
        expect(afterSignIn.lastWriteJson).not.toContain('CloudTag');
        expect(afterSignIn.fetchSignInMethodsCalled).toBe(false);

        // 6. Oversized (> 800 KB encrypted envelope) push warns without crashing or calling setDoc
        const writeCountBefore = await page.evaluate(() => window.__MOCK_SYNC__.setDocCalls.length);
        const bigOk = await page.evaluate(() => {
            const makeNoise = (seed, len) => {
                let s = seed >>> 0;
                let out = '';
                for (let i = 0; i < len; i++) {
                    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
                    out += String.fromCharCode(33 + (s % 90));
                }
                return out;
            };
            return window.AnkiApp.cloudSync.pushToCloud({
                schemaVersion: 1,
                updatedAt: Date.now(),
                preferences: {},
                favorites: Array.from({ length: 500 }, (_, i) => `Course::${makeNoise(i + 1, 280)}_${i}`),
                savedDeckPaths: Array.from({ length: 500 }, (_, i) => `Deck::${makeNoise(i + 501, 280)}_${i}`),
                savedTags: Array.from({ length: 1000 }, (_, i) => `${makeNoise(i + 1001, 90)}_${i}`),
                shortcuts: { recto: [], math: [] },
                dailyStats: {},
                drafts: Object.fromEntries(
                    Array.from({ length: 20 }, (_, i) => [
                        `d${i}`,
                        { id: `d${i}`, front: makeNoise(i + 2001, 19500), back: makeNoise(i + 3001, 19500), tags: [], updatedAt: Date.now() }
                    ])
                ),
                tombstones: {}
            });
        });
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

    test('Audit regressions: SDK 13.5.1, real API key exclusion, media URI stripping, delete→re-add, deduped pull & no echo write, fresh device prefs, multi-tab sign-out & visibility flush', async ({ page }) => {
        const errors = await openApp(page, { lang: 'en' });

        // 1. SDK version alignment (13.5.1) & real anki_connect_api_key_v1 never enters cloud payload
        const payloadCheck = await page.evaluate(() => {
            window.AnkiApp.anki.setApiKey('super-secret-anki-key-xyz');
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
                storedRealKey: localStorage.getItem('anki_connect_api_key_v1'),
                containsApiKey: serialized.includes('super-secret-anki-key-xyz'),
                draftFront: built.drafts.active?.front || ''
            };
        });
        expect(payloadCheck.sdkVersion).toBe('13.5.1');
        expect(payloadCheck.storedRealKey).toBe('super-secret-anki-key-xyz');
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
        await page.locator('#settings-tab-sync').click();
        await page.locator('#btn-cloud-signin-google').click();
        await expect(page.locator('#cloud-sync-signed-in')).toBeVisible();
        await setupVaultIfNeeded(page);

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
        await page.locator('#settings-tab-sync').click();
        await page.locator('#btn-cloud-signin-google').click();
        await expect(page.locator('#cloud-sync-signed-in')).toBeVisible();
        await setupVaultIfNeeded(page);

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

    test('Real defaultSdkLoader() local ESM import from lib/firebase/ passes strict CSP and syncs cleanly', async ({ browser }) => {
        const ctx = await browser.newContext({ serviceWorkers: 'block' });
        const page = await ctx.newPage();
        try {
            await page.addInitScript(() => {
                window.__CSP_V__ = [];
                document.addEventListener('securitypolicyviolation', (e) => {
                    window.__CSP_V__.push(`${e.violatedDirective}: ${e.blockedURI}`);
                });
                window.__GSTATIC_MOCK__ = { config: null, reads: 0, writes: 0, remoteDoc: null, user: null, listeners: [] };
            });

            await page.route('**/lib/firebase/firebase-*.js', async (route) => {
                const url = route.request().url();
                let body = '';
                if (url.endsWith('/firebase-app.js')) {
                    body = `
                        const apps = [];
                        export function getApps() { return apps; }
                        export function getApp() { return apps[0]; }
                        export function initializeApp(cfg) {
                            window.__GSTATIC_MOCK__.config = cfg;
                            const app = { name: '[DEFAULT]', options: cfg };
                            apps.length = 0;
                            apps.push(app);
                            return app;
                        }
                    `;
                } else if (url.endsWith('/firebase-auth.js')) {
                    body = `
                        export class GoogleAuthProvider { constructor() { this.providerId = 'google.com'; } }
                        export class GithubAuthProvider { constructor() { this.providerId = 'github.com'; } }
                        export function getAuth(app) { return { app, currentUser: window.__GSTATIC_MOCK__.user }; }
                        export function onAuthStateChanged(auth, cb) {
                            window.__GSTATIC_MOCK__.listeners.push(cb);
                            Promise.resolve().then(() => cb(window.__GSTATIC_MOCK__.user));
                            return () => {};
                        }
                        export function signInWithPopup(auth) {
                            const user = { uid: 'uid-real-esm', email: 'esm@example.com', providerData: [{ providerId: 'google.com' }] };
                            window.__GSTATIC_MOCK__.user = user;
                            auth.currentUser = user;
                            return Promise.resolve({ user });
                        }
                        export function signOut(auth) {
                            window.__GSTATIC_MOCK__.user = null;
                            auth.currentUser = null;
                            window.__GSTATIC_MOCK__.listeners.forEach((cb) => cb(null));
                            return Promise.resolve();
                        }
                        export function reauthenticateWithPopup(user) { return Promise.resolve({ user }); }
                        export function deleteUser() { return Promise.resolve(); }
                    `;
                } else if (url.endsWith('/firebase-firestore.js')) {
                    body = `
                        export function getFirestore(app) { return { app }; }
                        export function doc(_db, ...segs) { return { path: segs.join('/') }; }
                        export function getDoc() {
                            window.__GSTATIC_MOCK__.reads += 1;
                            const d = window.__GSTATIC_MOCK__.remoteDoc;
                            return Promise.resolve({ exists: () => Boolean(d), data: () => d });
                        }
                        export function setDoc(_ref, data) {
                            window.__GSTATIC_MOCK__.writes += 1;
                            window.__GSTATIC_MOCK__.remoteDoc = JSON.parse(JSON.stringify(data));
                            return Promise.resolve();
                        }
                        export function deleteDoc() {
                            window.__GSTATIC_MOCK__.remoteDoc = null;
                            return Promise.resolve();
                        }
                    `;
                } else {
                    return route.abort();
                }
                return route.fulfill({
                    status: 200,
                    contentType: 'application/javascript; charset=utf-8',
                    headers: { 'access-control-allow-origin': '*' },
                    body
                });
            });

            const errors = await openApp(page, { lang: 'en' });
            await page.locator('#btn-settings').click();
            await page.locator('#settings-tab-sync').click();
            await expect.poll(() => page.evaluate(() => window.__GSTATIC_MOCK__.config?.projectId)).toBe('fuyuu-study-sync');
            await page.locator('#btn-cloud-signin-google').click();
            await expect(page.locator('#cloud-sync-signed-in')).toBeVisible();
            await expect(page.locator('#cloud-sync-user-email')).toHaveText('esm@example.com');
            await setupVaultIfNeeded(page);

            const state = await page.evaluate(() => ({
                reads: window.__GSTATIC_MOCK__.reads,
                writes: window.__GSTATIC_MOCK__.writes,
                violations: window.__CSP_V__
            }));
            expect(state.reads).toBe(1);
            expect(state.writes).toBe(1);
            expect(state.violations).toEqual([]);
            expect(errors).toEqual([]);
        } finally {
            await ctx.close();
        }
    });

    test('C1, H4, H2, H3: opt-in gate, cross-app sign-out, mid-pull sign-out race, and focused draft/localStorage protection', async ({ page }) => {
        const errors = await openApp(page, { lang: 'en' });

        await page.evaluate(() => {
            window.__RACE__ = {
                reads: 0,
                writes: 0,
                holdGetDoc: false,
                releaseGetDoc: null,
                onAuthCb: null,
                remoteDoc: null
            };
            const authObj = {
                currentUser: { uid: 'uid-shared', email: 'shared@example.com', providerData: [{ providerId: 'google.com' }] }
            };
            window.AnkiApp.cloudSync._setSdkLoaderForTest(async () => ({
                auth: authObj,
                db: {},
                googleProvider: { id: 'google.com' },
                githubProvider: { id: 'github.com' },
                onAuthStateChanged: (_auth, cb) => {
                    window.__RACE__.onAuthCb = cb;
                    Promise.resolve().then(() => cb(authObj.currentUser));
                    return () => {};
                },
                signInWithPopup: async () => {
                    const user = { uid: 'uid-shared', email: 'shared@example.com', providerData: [{ providerId: 'google.com' }] };
                    authObj.currentUser = user;
                    return { user };
                },
                signOut: async () => {
                    authObj.currentUser = null;
                    window.__RACE__.onAuthCb?.(null);
                },
                doc: (_db, ...p) => ({ path: p.join('/') }),
                getDoc: async () => {
                    window.__RACE__.reads += 1;
                    if (window.__RACE__.holdGetDoc) {
                        return new Promise((resolve) => {
                            window.__RACE__.releaseGetDoc = () => resolve({
                                exists: () => true,
                                data: () => ({
                                    ...window.__RACE__.remoteDoc,
                                    favorites: ['Course::GhostAfterSignOut']
                                })
                            });
                        });
                    }
                    return { exists: () => Boolean(window.__RACE__.remoteDoc), data: () => window.__RACE__.remoteDoc };
                },
                setDoc: async (_ref, data) => {
                    window.__RACE__.writes += 1;
                    window.__RACE__.remoteDoc = data;
                }
            }));
        });

        // C1: Opening Settings with shared session MUST NOT auto-sync when anki_cloud_sync_enabled_v1 is unset
        await page.locator('#btn-settings').click();
        await page.locator('#settings-tab-sync').click();
        await expect.poll(() => page.evaluate(() => Boolean(window.__RACE__.onAuthCb))).toBe(true);
        await page.waitForTimeout(300);
        const beforeOptIn = await page.evaluate(() => ({
            reads: window.__RACE__.reads,
            writes: window.__RACE__.writes,
            flag: localStorage.getItem('anki_cloud_sync_enabled_v1')
        }));
        expect(beforeOptIn.reads).toBe(0);
        expect(beforeOptIn.writes).toBe(0);
        expect(beforeOptIn.flag).toBeNull();
        await expect(page.locator('#cloud-sync-signed-out')).toBeVisible();

        // Explicit click opts in & pulls even when same UID didn't re-fire onAuthStateChanged
        await page.locator('#btn-cloud-signin-google').click();
        await expect(page.locator('#cloud-sync-signed-in')).toBeVisible();
        await expect.poll(() => page.evaluate(() => window.__RACE__.reads)).toBe(1);
        await setupVaultIfNeeded(page);

        // H3: Focused #card-front protects DOM value, caret, AND localStorage draft from background pull overwrite
        await page.locator('#btn-close-settings-modal').click();
        await expect(page.locator('#settings-modal')).toBeHidden();
        await page.evaluate(async () => {
            const front = document.getElementById('card-front');
            front.value = 'Local typing text';
            localStorage.setItem('anki_creator_draft_v1', JSON.stringify({
                front: 'Local typing text',
                back: 'Local back',
                tags: ['localtag'],
                targetCapture: 'verso',
                updatedAt: Date.now() - 1000
            }));
            const vault = await window.AnkiApp.cloudCrypto.loadLocalVault('uid-shared');
            const plain = {
                ...window.AnkiApp.cloudSync.buildLocalCloudPayload(Date.now()),
                drafts: { active: { id: 'active', front: 'REMOTE OVERWRITE', back: 'REMOTE BACK 2', tags: ['rt'], updatedAt: Date.now() + 5000 } }
            };
            window.__RACE__.remoteDoc = await window.AnkiApp.cloudCrypto.encryptPayload('uid-shared', vault, plain);
            front.focus();
            front.setSelectionRange(6, 6);
        });
        await page.evaluate(() => window.AnkiApp.cloudSync.pullAndMerge({ pushIfChanged: false }));
        const draftCheck = await page.evaluate(() => {
            const front = document.getElementById('card-front');
            const stored = JSON.parse(localStorage.getItem('anki_creator_draft_v1') || '{}');
            return {
                isFocused: document.activeElement === front,
                frontVal: front.value,
                caret: front.selectionStart,
                storedFront: stored.front
            };
        });
        expect(draftCheck.isFocused).toBe(true);
        expect(draftCheck.frontVal).toBe('Local typing text');
        expect(draftCheck.caret).toBe(6);
        expect(draftCheck.storedFront).toBe('Local typing text');

        // H2: Sign-out mid-getDoc() race -> no TypeError, no ghost overwrite, stays signed out
        await page.locator('#btn-settings').click();
        await page.locator('#settings-tab-sync').click();
        await page.evaluate(() => {
            window.__RACE__.holdGetDoc = true;
            window.AnkiApp.cloudSync.pullAndMerge({ pushIfChanged: true });
        });
        await page.waitForTimeout(80);
        await page.locator('#btn-cloud-signout').click();
        await expect(page.locator('#cloud-sync-signed-out')).toBeVisible();
        await page.evaluate(() => {
            window.__RACE__.holdGetDoc = false;
            window.__RACE__.releaseGetDoc?.();
        });
        await page.waitForTimeout(150);
        const afterRace = await page.evaluate(() => ({
            favs: window.AnkiApp.favorites.getAll(),
            isSignedIn: window.AnkiApp.cloudSync._getInternalStateForTest().isSignedIn,
            statusText: document.getElementById('cloud-sync-status-text')?.textContent || ''
        }));
        expect(afterRace.favs).not.toContain('Course::GhostAfterSignOut');
        expect(afterRace.isSignedIn).toBe(false);

        // H4: Cross-app sign-out (onAuthStateChanged(null)) cancels pending push, clears flag, resets status to idle, keeps local data
        await page.evaluate(() => {
            window.AnkiApp.favorites.add('Course::KeepAcrossSignOut');
        });
        await page.locator('#btn-cloud-signin-google').click();
        await expect(page.locator('#cloud-sync-signed-in')).toBeVisible();
        await expect(page.locator('#cloud-e2ee-unlock-form')).toBeVisible();
        await page.locator('#cloud-e2ee-unlock-pass').fill('AnkiCreator-Vault-2026!');
        await page.locator('#btn-cloud-e2ee-unlock-submit').click();
        await expect(page.locator('#cloud-sync-status-text')).toContainText(/Synced|Synchronisé/i);
        const writesBefore = await page.evaluate(() => window.__RACE__.writes);
        await page.evaluate(() => {
            window.AnkiApp.cloudSync.schedulePush();
            window.__RACE__.onAuthCb?.(null);
        });
        await expect(page.locator('#cloud-sync-signed-out')).toBeVisible();
        await page.waitForTimeout(2800);
        const afterCrossOut = await page.evaluate(() => ({
            flag: localStorage.getItem('anki_cloud_sync_enabled_v1'),
            writes: window.__RACE__.writes,
            favs: window.AnkiApp.favorites.getAll(),
            internal: window.AnkiApp.cloudSync._getInternalStateForTest()
        }));
        expect(afterCrossOut.flag).toBeNull();
        expect(afterCrossOut.writes).toBe(writesBefore);
        expect(afterCrossOut.favs).toContain('Course::KeepAcrossSignOut');
        expect(afterCrossOut.internal.hasPendingPush).toBe(false);

        expect(errors).toEqual([]);
    });

    test('H6, H7, M1, M2, M4, L2, L4: stripMediaUris completeness, savedDeckPaths tombstones, Firestore error codes, online flush, restricted localStorage, key-order diff', async ({ page }) => {
        const errors = await openApp(page, { lang: 'en' });

        // H6 + L2 + L4 unit checks
        const checks = await page.evaluate(() => {
            const cs = window.AnkiApp.cloudSync;
            const cleanedProse = cs.stripMediaUris('Before data:image/png;base64,AAAA hello world');
            const strippedHtml = cs.stripMediaUris('x data:text/html;base64,PHNjcmlwdD4= y');
            const strippedPdf = cs.stripMediaUris('x data:application/pdf;base64,JVBERi0= y');
            const strippedSvg = cs.stripMediaUris('x data:image/svg+xml,<svg> y');
            const strippedParam = cs.stripMediaUris('x data:image/png;charset=utf-8;base64,AAAA y');
            const strippedBlob = cs.stripMediaUris('x blob:https://fuyuu1201.github.io/abc-123 y');

            const sanitized = cs.sanitizeCloudPayload({
                shortcuts: {
                    recto: [{ label: 'Bad data:text/html;base64,AAAA', text: 'Prefix data:application/pdf;base64,JVBERi0= ok' }],
                    math: [{ label: 'M', snippet: '\\frac{1}{2} blob:https://example.com/1', font: 'comic', glyph: 'evil', titleKey: 'helpSec1Items' }]
                }
            }, Date.now());

            const sameDiff = !cs.hasMeaningfulDiff(
                { updatedAt: 1, preferences: { theme: 'forest', language: 'en' }, dailyStats: { '2026-12-01': 2, '2026-12-02': 5 } },
                { updatedAt: 99999, dailyStats: { '2026-12-02': 5, '2026-12-01': 2 }, preferences: { language: 'en', theme: 'forest' } }
            );

            // H7 savedDeckPaths tombstone merge
            const now = Date.now();
            const mergedDeckPaths = cs.mergeCloudState(
                { savedDeckPaths: [], tombstones: { savedDeckPaths: { 'Course::OldDeck': now - 500 } } },
                { savedDeckPaths: ['Course::OldDeck', 'Course::KeepDeck'], tombstones: {} },
                now
            );

            return {
                cleanedProse, strippedHtml, strippedPdf, strippedSvg, strippedParam, strippedBlob,
                rectoLabel: sanitized.shortcuts.recto[0]?.label,
                rectoText: sanitized.shortcuts.recto[0]?.text,
                mathSnippet: sanitized.shortcuts.math[0]?.snippet,
                mathFont: sanitized.shortcuts.math[0]?.font,
                mathGlyph: sanitized.shortcuts.math[0]?.glyph,
                mathTitleKey: sanitized.shortcuts.math[0]?.titleKey,
                sameDiff,
                mergedDeckPaths: mergedDeckPaths.savedDeckPaths
            };
        });

        expect(checks.cleanedProse).toBe('Before  hello world');
        expect(checks.strippedHtml).not.toContain('data:');
        expect(checks.strippedPdf).not.toContain('data:');
        expect(checks.strippedSvg).not.toContain('data:');
        expect(checks.strippedParam).not.toContain('data:');
        expect(checks.strippedBlob).not.toContain('blob:');
        expect(checks.rectoLabel).not.toContain('data:');
        expect(checks.rectoText).not.toContain('data:');
        expect(checks.mathSnippet).not.toContain('blob:');
        expect(checks.mathFont).toBe('');
        expect(checks.mathGlyph).toBe('');
        expect(checks.mathTitleKey).toBe('');
        expect(checks.sameDiff).toBe(true);
        expect(checks.mergedDeckPaths).toEqual(['Course::KeepDeck']);

        // M1 Firestore error codes + M2 online reconnect flush + M4 in-session sync when localStorage.setItem throws
        await page.evaluate(() => {
            window.__ERR__ = { nextError: null, writes: 0 };
            const authObj = { currentUser: null };
            window.AnkiApp.cloudSync._setSdkLoaderForTest(async () => ({
                auth: authObj,
                db: {},
                googleProvider: { id: 'google.com' },
                githubProvider: { id: 'github.com' },
                onAuthStateChanged: () => () => {},
                signInWithPopup: async () => {
                    const user = { uid: 'u-err', email: 'err@example.com', providerData: [{ providerId: 'google.com' }] };
                    authObj.currentUser = user;
                    return { user };
                },
                signOut: async () => { authObj.currentUser = null; },
                doc: (_db, ...p) => ({ path: p.join('/') }),
                getDoc: async () => {
                    if (window.__ERR__.nextError) {
                        const err = new Error('FS err');
                        err.code = window.__ERR__.nextError;
                        window.__ERR__.nextError = null;
                        throw err;
                    }
                    return { exists: () => false, data: () => null };
                },
                setDoc: async () => {
                    if (window.__ERR__.nextError) {
                        const err = new Error('FS write err');
                        err.code = window.__ERR__.nextError;
                        window.__ERR__.nextError = null;
                        throw err;
                    }
                    window.__ERR__.writes += 1;
                }
            }));
        });

        await page.locator('#btn-settings').click();
        await page.locator('#settings-tab-sync').click();
        await page.locator('#btn-cloud-signin-google').click();
        await expect(page.locator('#cloud-sync-signed-in')).toBeVisible();
        await setupVaultIfNeeded(page);

        // M1: permission-denied
        await page.evaluate(() => { window.__ERR__.nextError = 'permission-denied'; });
        await page.locator('#btn-cloud-sync-now').click();
        await expect(page.locator('#cloud-sync-feedback')).toContainText(/Firestore denied/i);

        // M1: resource-exhausted
        await page.evaluate(() => {
            window.AnkiApp.cloudSync._resetManualSyncLimiterForTest();
            window.__ERR__.nextError = 'resource-exhausted';
        });
        await page.locator('#btn-cloud-sync-now').click();
        await expect(page.locator('#cloud-sync-feedback')).toContainText(/quota/i);

        // M2: online event flushes pending offline write
        const writesBeforeOffline = await page.evaluate(() => window.__ERR__.writes);
        await page.evaluate(async () => {
            window.__ERR__.nextError = 'unavailable';
            window.AnkiApp.cloudSync.schedulePush();
            await window.AnkiApp.cloudSync.pushToCloud();
        });
        await expect(page.locator('#cloud-sync-status-text')).toContainText(/Offline/i);
        await page.evaluate(() => window.dispatchEvent(new Event('online')));
        await expect.poll(() => page.evaluate(() => window.__ERR__.writes)).toBe(writesBeforeOffline + 1);

        // M4: restricted localStorage.setItem still allows in-session sign-in & push
        await page.evaluate(async () => {
            const origSet = Storage.prototype.setItem;
            Storage.prototype.setItem = function () { throw new DOMException('Quota/blocked', 'SecurityError'); };
            try {
                await window.AnkiApp.cloudSync.signOut();
                await window.AnkiApp.cloudSync.signIn('google');
            } finally {
                Storage.prototype.setItem = origSet;
            }
        });
        await expect.poll(() => page.evaluate(() => window.AnkiApp.cloudSync._getInternalStateForTest().syncEnabledSession)).toBe(true);

        expect(errors).toEqual([]);
    });

    test('S1 & S2: two-device array-order convergence (0 ping-pong writes), shortcut reorder sync, and stale debounce timer cancellation', async ({ page }) => {
        const errors = await openApp(page, { lang: 'en' });

        // S1: pure merge convergence + shortcutsUpdatedAt precedence
        const s1 = await page.evaluate(() => {
            const cs = window.AnkiApp.cloudSync;
            const now = Date.now();
            const devA = {
                schemaVersion: 1,
                updatedAt: now - 1000,
                shortcutsUpdatedAt: 100,
                preferences: { updatedAt: 100 },
                favorites: ['Fav::A', 'Fav::B'],
                savedDeckPaths: ['Deck::A', 'Deck::B'],
                savedTags: ['TagA', 'TagB'],
                shortcuts: {
                    recto: [{ label: 'L1', text: 'T1' }, { label: 'L2', text: 'T2' }],
                    math: [{ label: 'm1', snippet: '\\alpha' }, { label: 'm2', snippet: '\\beta' }]
                },
                dailyStats: {},
                drafts: {},
                tombstones: {},
                itemAddedAt: {}
            };
            const devB = {
                ...devA,
                favorites: ['Fav::B', 'Fav::A'],
                savedDeckPaths: ['Deck::B', 'Deck::A'],
                savedTags: ['TagB', 'TagA'],
                shortcuts: {
                    recto: [{ label: 'L2', text: 'T2' }, { label: 'L1', text: 'T1' }],
                    math: [{ label: 'm2', snippet: '\\beta' }, { label: 'm1', snippet: '\\alpha' }]
                }
            };

            // Pulling remote with same sets in different order MUST equal remote (0 writes)
            const devASan = cs.sanitizeCloudPayload(devA, now);
            const devBSan = cs.sanitizeCloudPayload(devB, now);
            const aMerged = cs.mergeCloudState(devASan, devBSan, now);
            const bMerged = cs.mergeCloudState(devBSan, devASan, now);
            const aWrites = cs.hasMeaningfulDiff(devBSan, aMerged);
            const bWrites = cs.hasMeaningfulDiff(devASan, bMerged);

            // Newer local shortcut reorder MUST beat older remote order
            const devAReordered = { ...devA, shortcutsUpdatedAt: 500 };
            const reorderMerged = cs.mergeCloudState(devAReordered, devB, now);

            return {
                aWrites,
                bWrites,
                aFavs: aMerged.favorites,
                bFavs: bMerged.favorites,
                reorderRecto: reorderMerged.shortcuts.recto.map((s) => s.label),
                reorderMath: reorderMerged.shortcuts.math.map((s) => s.label),
                reorderTs: reorderMerged.shortcutsUpdatedAt
            };
        });

        expect(s1.aWrites).toBe(false);
        expect(s1.bWrites).toBe(false);
        expect(s1.aFavs).toEqual(['Fav::B', 'Fav::A']);
        expect(s1.bFavs).toEqual(['Fav::A', 'Fav::B']);
        expect(s1.reorderRecto).toEqual(['L1', 'L2']);
        expect(s1.reorderMath).toEqual(['m1', 'm2']);
        expect(s1.reorderTs).toBe(500);

        // S2: armed 2.5s debounce timer MUST be cancelled after immediate pullAndMerge/syncNow
        await page.evaluate(() => {
            window.__S2__ = { remote: null, writes: 0 };
            const authObj = { currentUser: null };
            window.AnkiApp.cloudSync._setSdkLoaderForTest(async () => ({
                auth: authObj,
                db: {},
                googleProvider: { id: 'google.com' },
                githubProvider: { id: 'github.com' },
                onAuthStateChanged: () => () => {},
                signInWithPopup: async () => {
                    const user = { uid: 'u-s2', email: 's2@example.com', providerData: [{ providerId: 'google.com' }] };
                    authObj.currentUser = user;
                    return { user };
                },
                signOut: async () => { authObj.currentUser = null; },
                doc: (_db, ...p) => ({ path: p.join('/') }),
                getDoc: async () => ({
                    exists: () => Boolean(window.__S2__.remote),
                    data: () => window.__S2__.remote
                }),
                setDoc: async (_ref, data) => {
                    window.__S2__.remote = JSON.parse(JSON.stringify(data));
                    window.__S2__.writes += 1;
                }
            }));
        });

        await page.locator('#btn-settings').click();
        await page.locator('#settings-tab-sync').click();
        await page.locator('#btn-cloud-signin-google').click();
        await expect(page.locator('#cloud-sync-signed-in')).toBeVisible();
        await setupVaultIfNeeded(page);

        const writesAfterSync = await page.evaluate(async () => {
            window.AnkiApp.cloudSync.markShortcutsDirty();
            await window.AnkiApp.cloudSync.syncNow();
            return window.__S2__.writes;
        });

        await page.waitForTimeout(3200);
        const writesAfterWait = await page.evaluate(() => window.__S2__.writes);
        expect(writesAfterWait).toBe(writesAfterSync);

        // Also test 0 ping-pong writes on alternating real pullAndMerge calls with opposite favorite order (encrypted v2)
        await page.evaluate(async () => {
            const vault = await window.AnkiApp.cloudCrypto.loadLocalVault('u-s2');
            const plain = {
                ...window.AnkiApp.cloudSync.buildLocalCloudPayload(Date.now()),
                favorites: ['Fav::Z', 'Fav::A'],
                savedDeckPaths: ['Deck::Z', 'Deck::A'],
                savedTags: ['TagZ', 'TagA']
            };
            window.__S2__.remote = await window.AnkiApp.cloudCrypto.encryptPayload('u-s2', vault, plain);
            window.AnkiApp.state.pathFavorites = ['Fav::A', 'Fav::Z'];
            window.AnkiApp.state.savedDeckPaths = ['Deck::A', 'Deck::Z'];
            window.AnkiApp.state.savedTags = ['TagA', 'TagZ'];
        });
        const beforePingPong = await page.evaluate(() => window.__S2__.writes);
        await page.evaluate(async () => {
            for (let i = 0; i < 6; i++) {
                await window.AnkiApp.cloudSync.pullAndMerge({ pushIfChanged: true });
            }
        });
        const afterPingPong = await page.evaluate(() => window.__S2__.writes);
        expect(afterPingPong).toBe(beforePingPong);

        expect(errors).toEqual([]);
    });

    test('E2EE full lifecycle: autofill semantics, recovery key, and GDPR delete (per-app + account with re-auth)', async ({ page }) => {
        test.setTimeout(60000);
        const errors = await openApp(page, { lang: 'en' });
        await page.evaluate(() => {
            window.AnkiApp.favorites.add('Course::SecretDeck');
            window.__E2EE__ = { remote: null, writes: 0, deletedPaths: [], deletedUsers: 0, reauthCalls: 0, nextDeleteErr: null };
            const authObj = { currentUser: null };
            window.AnkiApp.cloudSync._setSdkLoaderForTest(async () => ({
                auth: authObj,
                db: {},
                googleProvider: { id: 'google.com' },
                githubProvider: { id: 'github.com' },
                onAuthStateChanged: () => () => {},
                signInWithPopup: async () => {
                    const user = { uid: 'u-e2ee', email: 'e2ee@example.com', providerData: [{ providerId: 'google.com' }] };
                    authObj.currentUser = user;
                    return { user };
                },
                reauthenticateWithPopup: async (user) => {
                    window.__E2EE__.reauthCalls += 1;
                    return { user };
                },
                deleteUser: async () => {
                    if (window.__E2EE__.nextDeleteErr) {
                        const err = new Error('Recent login');
                        err.code = window.__E2EE__.nextDeleteErr;
                        window.__E2EE__.nextDeleteErr = null;
                        throw err;
                    }
                    window.__E2EE__.deletedUsers += 1;
                    authObj.currentUser = null;
                },
                signOut: async () => { authObj.currentUser = null; },
                doc: (_db, ...p) => ({ path: p.join('/') }),
                getDoc: async () => ({
                    exists: () => Boolean(window.__E2EE__.remote),
                    data: () => window.__E2EE__.remote
                }),
                setDoc: async (_ref, data) => {
                    window.__E2EE__.remote = JSON.parse(JSON.stringify(data));
                    window.__E2EE__.writes += 1;
                },
                deleteDoc: async (ref) => {
                    window.__E2EE__.deletedPaths.push(ref.path);
                    if (ref.path.endsWith('/ankicreator')) window.__E2EE__.remote = null;
                }
            }));
        });

        await page.locator('#btn-settings').click();
        await page.locator('#settings-tab-sync').click();
        await page.locator('#btn-cloud-signin-google').click();
        await expect(page.locator('#cloud-e2ee-setup-form')).toBeVisible();
        await expect(page.locator('#settings-tab-sync-dot')).toBeVisible();
        await expect(page.locator('#settings-tab-sync-dot')).toHaveClass(/is-setup/);
        // Only setup panel visible; status says Setup required; Sync now hidden
        await expect(page.locator('#cloud-sync-status-text')).toContainText(/Setup required|Configuration requise/i);
        await expect(page.locator('#btn-cloud-sync-now')).toBeHidden();
        await expect(page.locator('#cloud-e2ee-unlock-form')).toBeHidden();
        await expect(page.locator('#cloud-e2ee-recovery-form')).toBeHidden();
        await expect(page.locator('#cloud-e2ee-reset-form')).toBeHidden();
        await expect(page.locator('#cloud-e2ee-recovery-card')).toBeHidden();
        await expect(page.locator('#cloud-delete-data-confirm')).toBeHidden();
        await expect(page.locator('#cloud-delete-account-confirm')).toBeHidden();

        // Autofill attributes + Show/Hide toggle
        const meta = await page.evaluate(() => ({
            method: document.getElementById('cloud-e2ee-setup-form')?.getAttribute('method'),
            userAuto: document.getElementById('cloud-e2ee-setup-username')?.getAttribute('autocomplete'),
            userVal: document.getElementById('cloud-e2ee-setup-username')?.value,
            passAuto: document.getElementById('cloud-e2ee-setup-pass')?.getAttribute('autocomplete'),
            unlockPassAuto: document.getElementById('cloud-e2ee-unlock-pass')?.getAttribute('autocomplete')
        }));
        expect(meta.method).toBe('post');
        expect(meta.userAuto).toBe('username');
        expect(meta.userVal).toBe('AnkiCreator — e2ee@example.com');
        expect(meta.passAuto).toBe('new-password');
        expect(meta.unlockPassAuto).toBe('current-password');

        // Setup vault & verify ciphertext has zero plaintext
        await page.locator('#cloud-e2ee-setup-pass').fill('AnkiPass!2026');
        await page.locator('#btn-cloud-e2ee-setup-submit').click();
        await expect(page.locator('#cloud-e2ee-recovery-card')).toBeVisible();
        await expect(page.locator('#cloud-e2ee-setup-form')).toBeHidden();
        await expect(page.locator('#cloud-e2ee-unlock-form')).toBeHidden();
        await expect(page.locator('#cloud-e2ee-recovery-form')).toBeHidden();
        await expect(page.locator('#cloud-e2ee-reset-form')).toBeHidden();
        await expect(page.locator('#btn-cloud-sync-now')).toBeVisible();
        await expect(page.locator('#cloud-sync-status-text')).toContainText(/Synced|Synchronisé/i);
        await expect(page.locator('#settings-tab-sync-dot')).toHaveClass(/is-synced/);
        await expect(page.locator('#cloud-sync-feedback')).toBeHidden();
        const recoveryKey = (await page.locator('#cloud-e2ee-rk-value').textContent()).trim();
        expect(recoveryKey).toMatch(/^[A-Z0-9]{4}(-[A-Z0-9]{4}){5}$/);
        const cipherStr = await page.evaluate(() => JSON.stringify(window.__E2EE__.remote));
        expect(cipherStr).not.toContain('SecretDeck');
        expect(cipherStr).toContain('"encrypted":true');
        await page.locator('#btn-cloud-e2ee-rk-done').click();

        // Sign out -> sign in -> wrong pass fails -> recover with Recovery Key
        await page.locator('#btn-cloud-signout').click();
        await page.locator('#btn-cloud-signin-google').click();
        await expect(page.locator('#cloud-e2ee-unlock-form')).toBeVisible();
        await expect(page.locator('#cloud-sync-status-text')).toContainText(/Vault locked|Coffre verrouillé/i);
        await expect(page.locator('#btn-cloud-sync-now')).toBeHidden();
        await expect(page.locator('#cloud-e2ee-setup-form')).toBeHidden();
        await expect(page.locator('#cloud-e2ee-recovery-form')).toBeHidden();
        await expect(page.locator('#cloud-e2ee-reset-form')).toBeHidden();
        await expect(page.locator('#cloud-e2ee-recovery-card')).toBeHidden();
        await page.locator('#cloud-e2ee-unlock-pass').fill('WrongPass-9999');
        await page.locator('#btn-cloud-e2ee-unlock-submit').click();
        await expect(page.locator('#cloud-e2ee-unlock-pass')).toHaveAttribute('aria-invalid', 'true');
        await expect(page.locator('#cloud-sync-feedback')).toBeVisible();
        const fbBox = await page.locator('#cloud-sync-feedback').boundingBox();
        const unlockBox = await page.locator('#cloud-e2ee-unlock-form').boundingBox();
        const gdprBox = await page.locator('#cloud-danger-zone').boundingBox();
        expect(fbBox.y).toBeLessThan(unlockBox.y);
        expect(fbBox.y).toBeLessThan(gdprBox.y);

        await page.locator('#btn-cloud-e2ee-use-recovery').click();
        await expect(page.locator('#cloud-e2ee-recovery-form')).toBeVisible();
        await expect(page.locator('#cloud-e2ee-setup-form')).toBeHidden();
        await expect(page.locator('#cloud-e2ee-unlock-form')).toBeHidden();
        await expect(page.locator('#cloud-e2ee-reset-form')).toBeHidden();
        await expect(page.locator('#cloud-e2ee-recovery-card')).toBeHidden();
        await page.locator('#cloud-e2ee-recovery-key-input').fill(recoveryKey);
        await page.locator('#cloud-e2ee-recovery-new-pass').fill('AnkiNew!2026');
        const keyIdBeforeRecover = await page.evaluate(() => window.__E2EE__.remote?.keyId);
        await page.locator('#btn-cloud-e2ee-recovery-submit').click();
        await expect(page.locator('#cloud-sync-status-text')).toContainText(/Synced|Synchronisé/i);
        // S-04: Recovery rotates DEK, keyId, and Recovery Key (displays new recovery key card)
        await expect(page.locator('#cloud-e2ee-recovery-card')).toBeVisible();
        const rotatedRecoveryKey = (await page.locator('#cloud-e2ee-rk-value').textContent()).trim();
        expect(rotatedRecoveryKey).toMatch(/^[A-Z0-9]{4}(-[A-Z0-9]{4}){5}$/);
        expect(rotatedRecoveryKey).not.toBe(recoveryKey);
        const keyIdAfterRecover = await page.evaluate(() => window.__E2EE__.remote?.keyId);
        expect(keyIdAfterRecover).not.toBe(keyIdBeforeRecover);
        await page.locator('#btn-cloud-e2ee-rk-done').click();

        // GDPR per-app delete
        await page.locator('#cloud-danger-zone summary').click();
        await page.locator('#btn-cloud-delete-data').click();
        await page.locator('#btn-cloud-delete-data-yes').click();
        await expect(page.locator('#cloud-sync-signed-out')).toBeVisible();
        const afterDataDel = await page.evaluate(() => ({
            deletedPaths: window.__E2EE__.deletedPaths,
            favs: window.AnkiApp.favorites.getAll()
        }));
        expect(afterDataDel.deletedPaths).toContain('users/u-e2ee/apps/ankicreator');
        expect(afterDataDel.favs).toContain('Course::SecretDeck');

        // GDPR full account delete MUST require re-auth BEFORE deleting any cross-app Firestore doc (S-05)
        await page.locator('#btn-cloud-signin-google').click();
        await setupVaultIfNeeded(page, 'AnkiFinal!2026');
        await page.locator('#btn-cloud-e2ee-rk-done').click();
        await page.evaluate(() => {
            window.__E2EE__.deletedPaths = [];
            window.__E2EE__.nextDeleteErr = null;
        });
        await page.locator('#cloud-danger-zone summary').click();
        await page.locator('#btn-cloud-delete-account').click();
        await page.locator('#btn-cloud-delete-account-yes').click();
        await expect(page.locator('#btn-cloud-delete-reauth')).toBeVisible();
        const beforeReauthDel = await page.evaluate(() => ({
            deletedPaths: window.__E2EE__.deletedPaths,
            deletedUsers: window.__E2EE__.deletedUsers,
            reauthCalls: window.__E2EE__.reauthCalls
        }));
        expect(beforeReauthDel.deletedPaths).toEqual([]);
        expect(beforeReauthDel.deletedUsers).toBe(0);
        expect(beforeReauthDel.reauthCalls).toBe(0);

        await page.locator('#btn-cloud-delete-reauth').click();
        await expect(page.locator('#cloud-sync-signed-out')).toBeVisible();

        const afterAcctDel = await page.evaluate(() => ({
            deletedPaths: window.__E2EE__.deletedPaths,
            deletedUsers: window.__E2EE__.deletedUsers,
            reauthCalls: window.__E2EE__.reauthCalls,
            favs: window.AnkiApp.favorites.getAll()
        }));
        expect(afterAcctDel.deletedPaths).toContain('users/u-e2ee/apps/ankicreator');
        expect(afterAcctDel.deletedPaths).toContain('users/u-e2ee/apps/focusboard');
        expect(afterAcctDel.deletedUsers).toBe(1);
        expect(afterAcctDel.reauthCalls).toBe(1);
        expect(afterAcctDel.favs).toContain('Course::SecretDeck');

        expect(errors).toEqual([]);
    });

    test('manual Sync now enforces 5s cooldown and cached lockout after >5 syncs', async ({ page }) => {
        const errors = await openApp(page, { lang: 'en' });
        await page.evaluate(() => {
            window.__LIMIT__ = { reads: 0, remoteDoc: null };
            window.AnkiApp.cloudSync._setSdkLoaderForTest(async () => ({
                auth: { currentUser: null },
                db: {},
                googleProvider: { id: 'google' },
                githubProvider: { id: 'github' },
                onAuthStateChanged: () => () => {},
                signInWithPopup: async () => ({
                    user: { uid: 'u-limit', email: 'limit@example.com', providerData: [{ providerId: 'google.com' }] }
                }),
                signOut: async () => {},
                doc: (_db, ...segs) => ({ path: segs.join('/') }),
                getDoc: async () => {
                    window.__LIMIT__.reads += 1;
                    return { exists: () => Boolean(window.__LIMIT__.remoteDoc), data: () => window.__LIMIT__.remoteDoc };
                },
                setDoc: async (_ref, data) => { window.__LIMIT__.remoteDoc = JSON.parse(JSON.stringify(data)); },
                deleteDoc: async () => {}
            }));
        });

        await page.locator('#btn-settings').click();
        await page.locator('#settings-tab-sync').click();
        await page.locator('#btn-cloud-signin-google').click();
        await expect(page.locator('#cloud-sync-signed-in')).toBeVisible();
        await setupVaultIfNeeded(page, 'LimitPass!2026');

        const readsBefore = await page.evaluate(() => window.__LIMIT__.reads);
        await page.locator('#btn-cloud-sync-now').click();
        await expect.poll(() => page.evaluate(() => window.__LIMIT__.reads)).toBe(readsBefore + 1);
        await expect(page.locator('#btn-cloud-sync-now')).toBeDisabled();
        await expect(page.locator('#btn-cloud-sync-now')).toContainText(/\(\d+s\)/);

        // Immediate programmatic call during 5s cooldown must NOT touch Firestore
        await page.evaluate(() => window.AnkiApp.cloudSync.syncNow());
        expect(await page.evaluate(() => window.__LIMIT__.reads)).toBe(readsBefore + 1);

        // Simulate 5 recent manual syncs in localStorage (cooldown expired) -> 6th attempt triggers cached lockout
        await page.evaluate(() => {
            const now = Date.now();
            localStorage.setItem('anki_cloud_manual_sync_limit_v1', JSON.stringify({
                timestamps: [now - 25000, now - 20000, now - 15000, now - 10000, now - 6000],
                cooldownUntil: 0,
                lockoutUntil: 0
            }));
            window.AnkiApp.cloudSync.syncNow();
        });
        expect(await page.evaluate(() => window.__LIMIT__.reads)).toBe(readsBefore + 1);
        await expect(page.locator('#btn-cloud-sync-now')).toBeDisabled();
        await expect(page.locator('#cloud-sync-feedback')).toContainText(/Too many manual syncs|Trop de synchronisations manuelles/i);

        const persisted = await page.evaluate(() => JSON.parse(localStorage.getItem('anki_cloud_manual_sync_limit_v1') || '{}'));
        expect(persisted.lockoutUntil).toBeGreaterThan(Date.now() + 30000);
        expect(errors).toEqual([]);
    });

    test('Pass 1 security: hard-blocks v1 downgrade, auto-upgrades v2->v3, authenticates v3 metadata AAD, preserves vault on tamper, enforces strict validation & purges IDB on external sign-out', async ({ page }) => {
        test.setTimeout(60000);
        const errors = await openApp(page, { lang: 'en' });

        await page.evaluate(() => {
            window.__SEC_P1__ = { remote: null, writes: 0, onAuthCb: null };
            const authObj = { currentUser: null };
            window.AnkiApp.cloudSync._setSdkLoaderForTest(async () => ({
                auth: authObj,
                db: {},
                googleProvider: { id: 'google.com' },
                githubProvider: { id: 'github.com' },
                onAuthStateChanged: (_auth, cb) => {
                    window.__SEC_P1__.onAuthCb = cb;
                    return () => {};
                },
                signInWithPopup: async () => {
                    const user = { uid: 'u-sec-p1', email: 'sec@example.com', providerData: [{ providerId: 'google.com' }] };
                    authObj.currentUser = user;
                    return { user };
                },
                signOut: async () => { authObj.currentUser = null; },
                doc: (_db, ...segs) => ({ path: segs.join('/') }),
                getDoc: async () => ({
                    exists: () => Boolean(window.__SEC_P1__.remote),
                    data: () => window.__SEC_P1__.remote
                }),
                setDoc: async (_ref, data) => {
                    window.__SEC_P1__.remote = JSON.parse(JSON.stringify(data));
                    window.__SEC_P1__.writes += 1;
                }
            }));
        });

        await page.locator('#btn-settings').click();
        await page.locator('#settings-tab-sync').click();
        await page.locator('#btn-cloud-signin-google').click();
        await setupVaultIfNeeded(page, 'SecPass!2026');
        await page.locator('#btn-cloud-e2ee-rk-done').click();

        // 1. S-01: Legacy v1 plaintext downgrade MUST be hard-blocked (never merged, never overwrites remote)
        const v1Result = await page.evaluate(async () => {
            const writesBefore = window.__SEC_P1__.writes;
            window.__SEC_P1__.remote = {
                schemaVersion: 1,
                updatedAt: Date.now(),
                favorites: ['Course::InjectedEvilDeck'],
                preferences: { updatedAt: Date.now() + 60000, theme: 'space', language: 'fr' }
            };
            const merged = await window.AnkiApp.cloudSync.pullAndMerge({ pushIfChanged: true });
            const vaultStillPresent = Boolean(await window.AnkiApp.cloudCrypto.loadLocalVault('u-sec-p1'));
            return {
                merged,
                writesDelta: window.__SEC_P1__.writes - writesBefore,
                favs: window.AnkiApp.favorites.getAll(),
                vaultStillPresent
            };
        });
        expect(v1Result.merged).toBeNull();
        expect(v1Result.writesDelta).toBe(0);
        expect(v1Result.favs).not.toContain('Course::InjectedEvilDeck');
        expect(v1Result.vaultStillPresent).toBe(true);

        // 2. S-02: Tampering with v3 envelope metadata (kdf/wrappedDekPass/encoding) fails GCM AAD & preserves local vault
        const tamperResult = await page.evaluate(async () => {
            const vault = await window.AnkiApp.cloudCrypto.loadLocalVault('u-sec-p1');
            const cleanEnv = await window.AnkiApp.cloudCrypto.encryptPayload('u-sec-p1', vault, window.AnkiApp.cloudSync.buildLocalCloudPayload());
            const tamperedEnv = JSON.parse(JSON.stringify(cleanEnv));
            tamperedEnv.kdf.iterations = 600001;
            tamperedEnv.kdf.injectedJunk = 'evil';

            let decryptErrCode = null;
            try {
                await window.AnkiApp.cloudCrypto.decryptEnvelope('u-sec-p1', vault, tamperedEnv);
            } catch (err) {
                decryptErrCode = err?.code || 'unknown';
            }

            window.__SEC_P1__.remote = tamperedEnv;
            const pulled = await window.AnkiApp.cloudSync.pullAndMerge({ pushIfChanged: true });
            const localAfter = await window.AnkiApp.cloudCrypto.loadLocalVault('u-sec-p1');
            return {
                schemaVersion: cleanEnv.schemaVersion,
                topKeys: Object.keys(cleanEnv).sort(),
                decryptErrCode,
                pulled,
                vaultIntact: Boolean(localAfter),
                metaUnchanged: localAfter?.meta?.kdf?.iterations === 600000 && !('injectedJunk' in (localAfter?.meta?.kdf || {}))
            };
        });
        expect(tamperResult.schemaVersion).toBe(3);
        expect(tamperResult.topKeys).toEqual(['app', 'encrypted', 'kdf', 'keyId', 'payload', 'recoveryKdf', 'schemaVersion', 'updatedAt', 'wrappedDekPass', 'wrappedDekRecovery']);
        expect(tamperResult.decryptErrCode).toBe('e2ee/decrypt-failed');
        expect(tamperResult.pulled).toBeNull();
        expect(tamperResult.vaultIntact).toBe(true);
        expect(tamperResult.metaUnchanged).toBe(true);

        // 3. S-01/S-02: Seamless one-time auto-upgrade from genuine legacy v2 envelope -> v3
        const v2UpgradeResult = await page.evaluate(async () => {
            const uid = 'u-sec-p1';
            const enc = new TextEncoder();
            const toB64 = (u8) => btoa(String.fromCharCode(...u8));
            const rand = (n) => crypto.getRandomValues(new Uint8Array(n));
            const rawDek = rand(32);
            const keyId = Array.from(rand(16), (b) => b.toString(16).padStart(2, '0')).join('');
            const passSalt = rand(16);
            const recSalt = rand(16);
            const derive = async (s, salt, it) => {
                const bk = await crypto.subtle.importKey('raw', enc.encode(s), 'PBKDF2', false, ['deriveKey']);
                return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: it, hash: 'SHA-256' }, bk, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
            };
            const v2DekAad = enc.encode(`${uid}:ankicreator:dek:${keyId}`);
            const passKek = await derive('LegacyV2Pass!2026', passSalt, 100000);
            const recKek = await derive('ABCD1234EFGH5678JKMN9012', recSalt, 100000);
            const wrap = async (kek) => {
                const iv = rand(12);
                const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: v2DekAad }, kek, rawDek));
                return { iv: toB64(iv), ct: toB64(ct) };
            };
            const dekKey = await crypto.subtle.importKey('raw', rawDek, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
            const pIv = rand(12);
            const plain = {
                schemaVersion: 1,
                updatedAt: Date.now() - 1000,
                preferences: { updatedAt: 1, theme: 'forest', language: 'en' },
                favorites: ['Course::MigratedFromV2'],
                savedDeckPaths: [],
                savedTags: [],
                shortcuts: { recto: [], math: [] },
                dailyStats: {},
                drafts: {},
                tombstones: {}
            };
            const pCt = new Uint8Array(await crypto.subtle.encrypt(
                { name: 'AES-GCM', iv: pIv, additionalData: enc.encode(`${uid}:ankicreator:payload:${keyId}:v2`) },
                dekKey,
                enc.encode(JSON.stringify(plain))
            ));
            const v2Env = {
                schemaVersion: 2,
                encrypted: true,
                app: 'ankicreator',
                keyId,
                updatedAt: Date.now(),
                kdf: { alg: 'PBKDF2-SHA256', iterations: 100000, salt: toB64(passSalt) },
                recoveryKdf: { alg: 'PBKDF2-SHA256', iterations: 100000, salt: toB64(recSalt) },
                wrappedDekPass: await wrap(passKek),
                wrappedDekRecovery: await wrap(recKek),
                payload: { alg: 'AES-256-GCM', encoding: 'json', iv: toB64(pIv), ct: toB64(pCt) }
            };
            window.__SEC_P1__.remote = v2Env;
            await window.AnkiApp.cloudSync.pullAndMerge({ pushIfChanged: true });
            const unlockedOk = await window.AnkiApp.cloudSync.unlockVault('LegacyV2Pass!2026');
            return {
                unlockedOk,
                upgradedSchema: window.__SEC_P1__.remote?.schemaVersion,
                favs: window.AnkiApp.favorites.getAll()
            };
        });
        expect(v2UpgradeResult.unlockedOk).toBe(true);
        expect(v2UpgradeResult.upgradedSchema).toBe(3);
        expect(v2UpgradeResult.favs).toContain('Course::MigratedFromV2');

        // 4. S-07: Strict parameter validation rejects malformed IV/salt/iterations/alg/encoding & whitespace passphrase
        const strictCheck = await page.evaluate(async () => {
            const cc = window.AnkiApp.cloudCrypto;
            const vault = await cc.loadLocalVault('u-sec-p1');
            const validEnv = await cc.encryptPayload('u-sec-p1', vault, { ok: true });
            const cases = [
                () => cc.validatePassphrase('        '),
                () => cc.validateEnvelopeMeta({ ...validEnv, kdf: { ...validEnv.kdf, iterations: 'bad' } }),
                () => cc.validateEnvelopeMeta({ ...validEnv, kdf: { ...validEnv.kdf, salt: btoa('short') } }),
                () => cc.validateEnvelopeMeta({ ...validEnv, payload: { ...validEnv.payload, iv: btoa('short') } }),
                () => cc.validateEnvelopeMeta({ ...validEnv, payload: { ...validEnv.payload, alg: 'AES-128-GCM' } }),
                () => cc.validateEnvelopeMeta({ ...validEnv, payload: { ...validEnv.payload, encoding: 'brotli' } })
            ];
            return cases.map((fn) => {
                try { fn(); return 'accepted'; } catch (e) { return e?.code || 'err'; }
            });
        });
        expect(strictCheck[0]).toBe('e2ee/invalid-passphrase');
        expect(strictCheck.slice(1)).toEqual(Array(5).fill('e2ee/invalid-envelope'));

        // 5. F-04 parity: External sign-out via onAuthStateChanged(null) purges IndexedDB vault
        await page.evaluate(() => window.__SEC_P1__.onAuthCb?.(null));
        await expect.poll(() => page.evaluate(async () => (await window.AnkiApp.cloudCrypto.loadLocalVault('u-sec-p1')) === null)).toBe(true);

        expect(errors).toEqual([]);
    });
});
