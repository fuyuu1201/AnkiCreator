const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
    testDir: './tests',
    fullyParallel: true,
    forbidOnly: !!process.env.CI,
    retries: process.env.CI ? 1 : 0,
    workers: process.env.CI ? 2 : undefined,
    timeout: 30_000,
    expect: {
        timeout: 6_000
    },
    reporter: [['list']],
    projects: [
        { name: 'chromium', use: { browserName: 'chromium' } },
        { name: 'webkit', use: { browserName: 'webkit' } }
    ],
    use: {
        baseURL: 'http://127.0.0.1:4173',
        viewport: { width: 1280, height: 800 },
        locale: 'en-US',
        acceptDownloads: true,
        trace: 'retain-on-failure',
        screenshot: 'only-on-failure'
    },
    webServer: {
        command: 'python3 -m http.server 4173 --bind 127.0.0.1 --directory app',
        url: 'http://127.0.0.1:4173',
        reuseExistingServer: false,
        timeout: 15_000
    }
});
