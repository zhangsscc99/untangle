import fs from 'node:fs';
import { defineConfig } from '@playwright/test';

const CHROME_CANDIDATES = [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  `${process.env.HOME}/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell`,
  `${process.env.HOME}/.cache/ms-playwright/chromium-1255/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
];

const executablePath = CHROME_CANDIDATES.find((p) => fs.existsSync(p));

export default defineConfig({
  testDir: './e2e',
  testMatch: '*.spec.mjs',
  timeout: 30_000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    hasTouch: true,
    headless: true,
    launchOptions: executablePath ? { executablePath } : {},
  },
});
