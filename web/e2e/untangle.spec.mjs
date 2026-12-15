import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect } from '@playwright/test';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_ROOT = path.resolve(__dirname, '..');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
};

let server;
let baseUrl;

test.beforeAll(async () => {
  server = http.createServer((req, res) => {
    const cleanPath = (req.url || '/').split('?')[0];
    const relPath = cleanPath === '/' ? 'index.html' : cleanPath.replace(/^\/+/, '');
    const fullPath = path.resolve(WEB_ROOT, relPath);
    if (!fullPath.startsWith(WEB_ROOT) || !fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
      res.writeHead(404);
      res.end('Not Found');
      return;
    }
    const ext = path.extname(fullPath);
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    fs.createReadStream(fullPath).pipe(res);
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  baseUrl = ['http', `//127.0.0.1:${addr.port}`].join(':');
});

test.afterAll(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('Level 1 real drag untangles to 0 crossings, enters win state, and advances to Level 2', async ({ page }) => {
  const consoleErrors = [];
  const pageErrors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' });

  const canvas = page.getByTestId('game-canvas');
  await expect(canvas).toBeVisible();

  // Verify canvas renders non-blank rich vector content
  const nonBgRatio = await page.evaluate(() => {
    const c = document.getElementById('game-canvas');
    const ctx = c.getContext('2d');
    const { data } = ctx.getImageData(0, 0, c.width, c.height);
    const bgR = data[0], bgG = data[1], bgB = data[2];
    let diff = 0;
    const total = data.length / 4;
    for (let i = 0; i < data.length; i += 16) {
      if (Math.abs(data[i] - bgR) + Math.abs(data[i + 1] - bgG) + Math.abs(data[i + 2] - bgB) > 25) {
        diff++;
      }
    }
    return diff / (total / 4);
  });
  expect(nonBgRatio).toBeGreaterThan(0.03);

  // Confirm Level 1 initial state
  await expect(page.getByTestId('level-badge')).toHaveText('第 1 关');
  await expect(page.getByTestId('crossing-count')).toHaveText('2');
  await expect(page.getByTestId('win-overlay')).toBeHidden();

  // Compute exact client coordinates from the live board's Level 1 solution drag
  const dragCoords = await page.evaluate(() => {
    const st = window.__UNTANGLE__.getState();
    const mv = st.solutionMoves[0];
    const start = window.__UNTANGLE__.boardToClient(mv.from.x, mv.from.y);
    const destPt = mv.waypoints[mv.waypoints.length - 1];
    const end = window.__UNTANGLE__.boardToClient(destPt.x, destPt.y);
    return { start, end };
  });

  // Perform real browser drag on canvas
  await page.mouse.move(dragCoords.start.x, dragCoords.start.y);
  await page.mouse.down();
  await page.mouse.move(dragCoords.end.x, dragCoords.end.y, { steps: 18 });
  await page.mouse.up();

  // Verify 0 crossings and visible Win celebration state
  await expect(page.getByTestId('crossing-count')).toHaveText('0');
  await expect(page.getByTestId('win-overlay')).toBeVisible();
  await expect(page.locator('#app')).toHaveAttribute('data-state', 'won');
  await expect(page.locator('#win-stars .star.earned')).toHaveCount(3);

  // Wait briefly for the 220ms victory popUp entrance animation to settle before measuring tap-to-next latency
  await page.waitForTimeout(240);

  // Instant Next Level (< 300ms)
  const nextStart = Date.now();
  await page.getByTestId('btn-win-next').click();
  await expect(page.getByTestId('level-badge')).toHaveText('第 2 关');
  const nextElapsed = Date.now() - nextStart;
  expect(nextElapsed).toBeLessThan(300);

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test('?level=N URL parameter jumps directly to target level', async ({ page }) => {
  await page.goto(`${baseUrl}/?level=7`, { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('level-badge')).toHaveText('第 7 关');
  await expect(page.locator('#app')).toHaveAttribute('data-level', '7');
  await expect(page.getByTestId('crossing-count')).toHaveText('6');
  await expect(page.getByTestId('mechanic-tip')).toContainText('固定障碍钉');

  await page.goto(`${baseUrl}/?level=26`, { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('level-badge')).toHaveText('第 26 关');
  await expect(page.locator('#app')).toHaveAttribute('data-level', '26');
  await expect(page.getByTestId('crossing-count')).toHaveText('22');
  await expect(page.getByTestId('mechanic-tip')).toContainText('固定锚定线');
});

test('Restart completes in < 300ms with zero confirmation dialogs', async ({ page }) => {
  let dialogFired = false;
  page.on('dialog', async (d) => {
    dialogFired = true;
    await d.dismiss();
  });

  await page.goto(`${baseUrl}/?level=4`, { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('level-badge')).toHaveText('第 4 关');

  // Perform a real drag so moves count increments to 1
  const dragCoords = await page.evaluate(() => {
    const st = window.__UNTANGLE__.getState();
    const mv = st.solutionMoves[0];
    return {
      start: window.__UNTANGLE__.boardToClient(mv.from.x, mv.from.y),
      end: window.__UNTANGLE__.boardToClient(180, 240),
    };
  });

  await page.mouse.move(dragCoords.start.x, dragCoords.start.y);
  await page.mouse.down();
  await page.mouse.move(dragCoords.end.x, dragCoords.end.y, { steps: 10 });
  await page.mouse.up();

  await expect(page.getByTestId('moves-count')).toHaveText('1');

  // Measure instant restart latency
  const t0 = Date.now();
  await page.getByTestId('btn-restart').click();
  await expect(page.getByTestId('moves-count')).toHaveText('0');
  await expect(page.getByTestId('crossing-count')).toHaveText('4');
  const elapsedMs = Date.now() - t0;

  expect(dialogFired).toBe(false);
  expect(elapsedMs).toBeLessThan(300);
});

test('Earbud/Yarn theme toggle, Level Select modal, and Daily Challenge work smoothly', async ({ page }) => {
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });

  // Switch Earbud -> Yarn
  await expect(page.getByTestId('btn-theme')).toContainText('耳机线');
  await page.getByTestId('btn-theme').click();
  await expect(page.getByTestId('btn-theme')).toContainText('毛线');

  // Open Level Select / Progress sheet
  await page.getByTestId('btn-levels').click();
  await expect(page.getByTestId('levels-modal')).toBeVisible();
  await expect(page.locator('#chapters-list .level-tile')).toHaveCount(32);

  // Launch Daily Challenge from sheet
  await page.locator('#btn-play-daily').click();
  await expect(page.getByTestId('levels-modal')).toBeHidden();
  await expect(page.getByTestId('level-badge')).toHaveText('每日一关');
  await expect(page.locator('#app')).toHaveAttribute('data-level', 'daily');
});
