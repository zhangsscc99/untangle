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

test('Level 1 tutorial real drag untangles to 0 crossings, enters win state, and advances to Level 2', async ({ page }) => {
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

  // Verify canvas renders rich vector content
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

  await expect(page.getByTestId('level-badge')).toHaveText('第 1 关');
  await expect(page.getByTestId('crossing-count')).toHaveText('2');
  await expect(page.getByTestId('win-overlay')).toBeHidden();

  const dragCoords = await page.evaluate(() => {
    const st = window.__UNTANGLE__.getState();
    const mv = st.solutionMoves[0];
    const start = window.__UNTANGLE__.boardToClient(mv.from.x, mv.from.y);
    const destPt = mv.waypoints[mv.waypoints.length - 1];
    const end = window.__UNTANGLE__.boardToClient(destPt.x, destPt.y);
    return { start, end };
  });

  await page.mouse.move(dragCoords.start.x, dragCoords.start.y);
  await page.mouse.down();
  await page.mouse.move(dragCoords.end.x, dragCoords.end.y, { steps: 18 });
  await page.mouse.up();

  await expect(page.getByTestId('crossing-count')).toHaveText('0');
  await expect(page.getByTestId('win-overlay')).toBeVisible();
  await expect(page.locator('#app')).toHaveAttribute('data-state', 'won');
  await expect(page.locator('#win-stars .star.earned')).toHaveCount(3);

  await page.waitForTimeout(240);

  const nextStart = Date.now();
  await page.getByTestId('btn-win-next').click();
  await expect(page.getByTestId('level-badge')).toHaveText('第 2 关');
  const nextElapsed = Date.now() - nextStart;
  expect(nextElapsed).toBeLessThan(300);

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test('Formal Level 4 single drag does NOT clear level, renders over/under bridges, and enforces costed hint', async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.goto(`${baseUrl}/?level=4`, { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('level-badge')).toHaveText('第 4 关');
  await expect(page.getByTestId('crossing-count')).toHaveText('6');

  // Verify over/under occlusion bridges rendered for all 6 crossings
  const before = await page.evaluate(() => window.__UNTANGLE__.getState());
  expect(before.overPassCount).toBe(6);
  expect(before.hintsRemaining).toBe(2);
  expect(before.starCap).toBe(3);

  // Perform the optimal first solution drag in real browser
  const dragCoords = await page.evaluate(() => {
    const st = window.__UNTANGLE__.getState();
    const mv = st.solutionMoves[0];
    const destPt = mv.waypoints[mv.waypoints.length - 1];
    return {
      start: window.__UNTANGLE__.boardToClient(mv.from.x, mv.from.y),
      end: window.__UNTANGLE__.boardToClient(destPt.x, destPt.y),
    };
  });

  await page.mouse.move(dragCoords.start.x, dragCoords.start.y);
  await page.mouse.down();
  await page.mouse.move(dragCoords.end.x, dragCoords.end.y, { steps: 16 });
  await page.mouse.up();

  // Assertion: a single drag on formal Level 4 NEVER clears the level!
  const after = await page.evaluate(() => window.__UNTANGLE__.getState());
  expect(after.crossings).toBeGreaterThan(0);
  expect(after.status).toBe('playing');
  await expect(page.getByTestId('win-overlay')).toBeHidden();
  await expect(page.locator('#app')).toHaveAttribute('data-state', 'playing');

  // Verify costed Hint consumes a charge, caps stars at 2, and enters cooldown
  await page.getByTestId('btn-hint').click();
  const afterHint = await page.evaluate(() => window.__UNTANGLE__.getState());
  expect(afterHint.hintsRemaining).toBe(1);
  expect(afterHint.hintsUsed).toBe(1);
  expect(afterHint.starCap).toBe(2);
  await expect(page.getByTestId('btn-hint')).toBeDisabled();

  expect(pageErrors).toEqual([]);
});

test('?level=N jumps directly and Restart completes in < 300ms with zero confirmation dialogs', async ({ page }) => {
  let dialogFired = false;
  page.on('dialog', async (d) => {
    dialogFired = true;
    await d.dismiss();
  });

  await page.goto(`${baseUrl}/?level=7`, { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('level-badge')).toHaveText('第 7 关');
  await expect(page.locator('#app')).toHaveAttribute('data-level', '7');
  await expect(page.getByTestId('mechanic-tip')).toContainText('固定障碍钉');

  await page.goto(`${baseUrl}/?level=31`, { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('level-badge')).toHaveText('第 31 关');
  await expect(page.getByTestId('mechanic-tip')).toContainText('嵌套弦阵');

  await page.goto(`${baseUrl}/?level=4`, { waitUntil: 'domcontentloaded' });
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

  const movedCount = await page.evaluate(() => window.__UNTANGLE__.getState().moves);
  expect(movedCount).toBeGreaterThanOrEqual(1);

  const t0 = Date.now();
  await page.getByTestId('btn-restart').click();
  await expect(page.getByTestId('moves-count')).toHaveText('0');
  await expect(page.getByTestId('crossing-count')).toHaveText('6');
  const elapsedMs = Date.now() - t0;

  expect(dialogFired).toBe(false);
  expect(elapsedMs).toBeLessThan(300);
});

test('Multi-mode ribbon entries (Boss, Zen, Daily, Theme toggle) are visible and playable', async ({ page }) => {
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });

  // Switch Earbud -> Yarn theme
  await expect(page.getByTestId('btn-theme')).toContainText('耳机线');
  await page.getByTestId('btn-theme').click();
  await expect(page.getByTestId('btn-theme')).toContainText('毛线');

  // Enter Boss Tangle mode via prominent mode ribbon
  await page.getByTestId('mode-tab-boss').click();
  await expect(page.locator('#app')).toHaveAttribute('data-mode', 'boss');
  await expect(page.getByTestId('boss-bar')).toBeVisible();
  await expect(page.getByTestId('level-badge')).toContainText('Boss 1');
  const bossState = await page.evaluate(() => window.__UNTANGLE__.getState());
  expect(bossState.crossings).toBeGreaterThanOrEqual(24);
  expect(bossState.overPassCount).toBe(bossState.crossings);
  expect(bossState.theme).toBe('yarn'); // Theme persists across modes!

  // Perform a real drag in Boss mode to confirm interactivity
  const bossDrag = await page.evaluate(() => {
    const st = window.__UNTANGLE__.getState();
    const mv = st.solutionMoves[0];
    return {
      start: window.__UNTANGLE__.boardToClient(mv.from.x, mv.from.y),
      end: window.__UNTANGLE__.boardToClient(mv.waypoints[0].x, mv.waypoints[0].y),
    };
  });
  await page.mouse.move(bossDrag.start.x, bossDrag.start.y);
  await page.mouse.down();
  await page.mouse.move(bossDrag.end.x, bossDrag.end.y, { steps: 10 });
  await page.mouse.up();
  const bossAfter = await page.evaluate(() => window.__UNTANGLE__.getState());
  expect(bossAfter.moves).toBeGreaterThanOrEqual(1);

  // Enter Zen Mode via ribbon
  await page.getByTestId('mode-tab-zen').click();
  await expect(page.locator('#app')).toHaveAttribute('data-mode', 'zen');
  await expect(page.getByTestId('zen-bar')).toBeVisible();
  await expect(page.getByTestId('hint-btn-label')).toHaveText('提示(免费)');

  // Enter Daily Challenge via ribbon
  await page.getByTestId('mode-tab-daily').click();
  await expect(page.locator('#app')).toHaveAttribute('data-mode', 'daily');
  await expect(page.getByTestId('level-badge')).toHaveText('每日一关');
});

test('Par Challenge move-limit enforcement triggers fail overlay when moves run out', async ({ page }) => {
  await page.goto(`${baseUrl}/?mode=par_challenge&stage=1`, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#app')).toHaveAttribute('data-mode', 'par_challenge');
  await expect(page.getByTestId('level-badge')).toHaveText('限步 #1');

  const init = await page.evaluate(() => window.__UNTANGLE__.getState());
  expect(init.moveLimit).toBeGreaterThanOrEqual(5);

  // Perform deliberate small non-solving drags near center until moveLimit is reached
  for (let step = 0; step < init.moveLimit + 1; step++) {
    const cur = await page.evaluate(() => window.__UNTANGLE__.getState());
    if (cur.status !== 'playing') break;

    const coords = await page.evaluate((s) => {
      const st = window.__UNTANGLE__.getState();
      const rope = st.ropes.find((r) => !r.locked);
      const pt = rope.nodes[10];
      const dx = (s % 2 === 0 ? 22 : -22);
      const dy = (s % 2 === 0 ? 18 : -18);
      return {
        start: window.__UNTANGLE__.boardToClient(pt.x, pt.y),
        end: window.__UNTANGLE__.boardToClient(
          Math.max(40, Math.min(320, pt.x + dx)),
          Math.max(60, Math.min(420, pt.y + dy))
        ),
      };
    }, step);

    await page.mouse.move(coords.start.x, coords.start.y);
    await page.mouse.down();
    await page.mouse.move(coords.end.x, coords.end.y, { steps: 6 });
    await page.mouse.up();
  }

  await expect(page.getByTestId('fail-overlay')).toBeVisible();
  await expect(page.locator('#app')).toHaveAttribute('data-state', 'failed');
  const failedState = await page.evaluate(() => window.__UNTANGLE__.getState());
  expect(failedState.failReason).toBe('out_of_moves');

  // Instant retry resets cleanly
  await page.getByTestId('btn-fail-retry').click();
  await expect(page.getByTestId('fail-overlay')).toBeHidden();
  await expect(page.locator('#app')).toHaveAttribute('data-state', 'playing');
});

test('Timed Rush countdown enforcement triggers timeout fail overlay with score summary', async ({ page }) => {
  await page.goto(`${baseUrl}/?mode=time_rush&time=2`, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#app')).toHaveAttribute('data-mode', 'time_rush');
  await expect(page.getByTestId('timer-pill')).toBeVisible();
  await expect(page.getByTestId('fail-overlay')).toBeHidden();

  // Wait for 2-second countdown to expire naturally in requestAnimationFrame
  await expect(page.getByTestId('fail-overlay')).toBeVisible({ timeout: 5000 });
  await expect(page.locator('#app')).toHaveAttribute('data-state', 'failed');
  await expect(page.getByTestId('fail-eyebrow')).toContainText('冲刺结束');

  const endState = await page.evaluate(() => window.__UNTANGLE__.getState());
  expect(endState.failReason).toBe('timeout');
  expect(endState.timeRemainingSec).toBe(0);
});

test('Default Level 12 canvas shows five bright, low-saturation macaron hues', async ({ page }) => {
  await page.goto(`${baseUrl}/?level=12`);
  await expect(page.getByTestId('level-badge')).toHaveText('第 12 关');

  // Read the rendered board including highlights, edges, pegs and shadows.
  // Use absolute RGB chroma to exclude warm whites without biasing toward pastels.
  const colors = await page.getByTestId('game-canvas').evaluate((canvas) => {
    const { width, height } = canvas;
    const { data } = canvas.getContext('2d').getImageData(0, 0, width, height);
    const hues = [345, 204, 161, 43, 260]; // strawberry, sky, mint, butter, lavender
    const bins = hues.map(() => 0);
    let chromatic = 0, pastel = 0;
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i], g = data[i + 1], b = data[i + 2];
      const max = Math.max(r, g, b);
      const chroma = max - Math.min(r, g, b);
      if (chroma < 32) continue;
      chromatic++;
      const saturation = chroma / max, value = max / 255;
      if (saturation > 0.50 || value < 0.78) continue;
      pastel++;
      const hue = 60 * (max === r ? (g - b) / chroma
        : max === g ? (b - r) / chroma + 2 : (r - g) / chroma + 4);
      for (let j = 0; j < hues.length; j++) {
        const distance = Math.abs((hue - hues[j] + 540) % 360 - 180);
        if (distance < 16) bins[j]++;
      }
    }
    return {
      coverage: chromatic / (width * height),
      pastelShare: pastel / chromatic,
      hueShares: bins.map((count) => count / chromatic),
    };
  });
  expect(colors.coverage).toBeGreaterThan(0.09);
  expect(colors.pastelShare).toBeGreaterThan(0.72);
  for (const share of colors.hueShares) expect(share).toBeGreaterThan(0.06);
});
