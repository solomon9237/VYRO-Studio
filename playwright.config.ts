import { defineConfig, devices } from 'playwright/test';

/** Tests the built app, exactly as visitors get it. Set E2E_URL to test another copy. */
const url = process.env.E2E_URL;

export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  // Export tests need the processor to themselves to give steady results.
  workers: 1,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: { /* Its requests cannot be answered by the pretend servers. files.test.ts turns it on. */ serviceWorkers: 'block', baseURL: url ?? 'http://localhost:4173', trace: 'retain-on-failure' },
  ...(url ? {} : { webServer: { command: 'npm run preview -- --port 4173 --strictPort', url: 'http://localhost:4173', reuseExistingServer: true } }),
  projects: [
    // Real Chrome, because Playwright's own Chromium cannot play MP4.
    { name: 'chrome', testIgnore: /phone/, use: { ...devices['Desktop Chrome'], channel: 'chrome', viewport: { width: 1440, height: 860 }, permissions: ['microphone'], launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] } } },
    { name: 'android', testMatch: /phone/, use: { ...devices['Pixel 7'], channel: 'chrome' } },
    // The engines behind Firefox and Safari, for everything that needs no MP4.
    { name: 'firefox', testMatch: /basics|account|files/, use: { ...devices['Desktop Firefox'], viewport: { width: 1440, height: 860 } } },
    { name: 'webkit', testMatch: /basics|account|files/, use: { ...devices['Desktop Safari'], viewport: { width: 1440, height: 860 } } },
    { name: 'webkit-speech', testMatch: /captions/, grep: /real speech/, use: { ...devices['Desktop Safari'] } },
  ],
});
