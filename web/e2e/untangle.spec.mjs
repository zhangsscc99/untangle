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

async function pullFreeEndWithRealMouse(page, strandId, pullDist = 86) {
  const coords = await page.evaluate(({ sid, dist }) => {
    const st = window.__UNTANGLE__.getState();
    const strand = st.strands.find((s) => s.id === sid);
    if (!strand || !strand.pullDirection) return null;
    const from = strand.freeEnd;
    const to = {
      x: from.x + strand.pullDirection.x * dist,
      y: from.y + strand.pullDirection.y * dist,
    };
    return {
      start: window.__UNTANGLE__.boardToClient(from.x, from.y),
      end: window.__UNTANGLE__.boardToClient(to.x, to.y),
    };
  }, { sid: strandId, dist: pullDist });

  if (!coords) throw new Error(`Strand ${strandId} not pullable`);
  await page.mouse.move(coords.start.x, coords.start.y);
  await page.mouse.down();
  await page.mouse.move(coords.end.x, coords.end.y, { steps: 14 });
  await page.mouse.up();
}

async function sampleCanvasBytes(page) {
  return page.evaluate(() => {
    const c = document.getElementById('game-canvas');
    const ctx = c.getContext('2d');
    const { data } = ctx.getImageData(0, 0, c.width, c.height);
    // Downsample every 16th pixel for fast pixel-diff verification
    const out = [];
    for (let i = 0; i < data.length; i += 64) {
      out.push(data[i], data[i + 1], data[i + 2]);
    }
    return out;
  });
}

function computePixelDiffRatio(before, after) {
  let diff = 0;
  const pixels = Math.min(before.length, after.length) / 3;
  for (let i = 0; i < pixels * 3; i += 3) {
    const d = Math.abs(before[i] - after[i]) + Math.abs(before[i + 1] - after[i + 1]) + Math.abs(before[i + 2] - after[i + 2]);
    if (d > 24) diff++;
  }
  return diff / Math.max(1, pixels);
}

async function dragBoardCoordsWithRealMouse(page, from, to, steps = 14) {
  const coords = await page.evaluate(({ a, b }) => ({
    start: window.__UNTANGLE__.boardToClient(a.x, a.y),
    end: window.__UNTANGLE__.boardToClient(b.x, b.y),
  }), { a: from, b: to });
  await page.mouse.move(coords.start.x, coords.start.y);
  await page.mouse.down();
  await page.mouse.move(coords.end.x, coords.end.y, { steps });
  await page.mouse.up();
}

async function performRecommendedActionWithRealMouse(page) {
  const rec = await page.evaluate(() => window.__UNTANGLE__.getState().recommendedPull);
  if (!rec) throw new Error('No recommended action found on active board!');
  const dist = rec.action === 'pull_bight' ? 76 : rec.action === 'thread_back' ? 88 : 96;
  const to = {
    x: rec.from.x + rec.pullDirection.x * dist,
    y: rec.from.y + rec.pullDirection.y * dist,
  };
  await dragBoardCoordsWithRealMouse(page, rec.from, to, 14);
  return rec;
}

async function solveCurrentBoardByPullingEnds(page) {
  for (let guard = 0; guard < 36; guard++) {
    const st = await page.evaluate(() => window.__UNTANGLE__.getState());
    if (st.isCleared || st.status !== 'playing') return;
    await performRecommendedActionWithRealMouse(page);
  }
}

async function burnMovesWithPinnedPullsToFail(page) {
  const init = await page.evaluate(() => window.__UNTANGLE__.getState());
  const limit = init.moveLimit || 12;
  for (let i = 0; i < limit + 2; i++) {
    const cur = await page.evaluate(() => window.__UNTANGLE__.getState());
    if (cur.status !== 'playing') break;
    const pinned = cur.strands.find((s) => !s.isCompletelyFree && s.blocked);
    if (!pinned) break;
    // Hard pull pinned strand -> triggers snag cinch penalty (+1 move)!
    await pullFreeEndWithRealMouse(page, pinned.id, 95);
  }
}

// Average a small patch in board coordinates to tolerate DPR and antialiasing.
async function sampleCrossing(page, points) {
  return page.getByTestId('game-canvas').evaluate((canvas, points) => {
    const sx = canvas.width / 360;
    const sy = canvas.height / 480;
    const ctx = canvas.getContext('2d');
    return points.map(([x, y]) => {
      const { data } = ctx.getImageData(Math.round((x - 1.5) * sx), Math.round((y - 1) * sy),
        Math.round(3 * sx), Math.round(2 * sy));
      let r = 0, g = 0, b = 0;
      for (let i = 0; i < data.length; i += 4) {
        r += data[i];
        g += data[i + 1];
        b += data[i + 2];
      }
      const n = data.length / 4;
      return { redMinusBlue: Math.round((r - b) / n), luma: Math.round((0.21 * r + 0.72 * g + 0.07 * b) / n) };
    });
  }, points);
}

test('Yarn depth: continuous overpass, two contact edges, cast shadow and buried tail', async ({ page }) => {
  await page.goto(`${baseUrl}/?level=1`);
  // Skip L1 opening auto-demo so static crossing pixels are sampled cleanly
  await page.getByTestId('btn-demo-skip').click();
  const state = await page.evaluate(() => window.__UNTANGLE__.getState());
  const { x, y } = state.layers[0].snagPoint;
  const center = [Math.round(x), Math.round(y)];
  // Follow the pink strap, then scan the blue coil from above to below the crossing.
  const [left, middle, right, above, upper, lower, shadow, below] = await sampleCrossing(page, [
    [141, 205], center, [154, 195], [149, 185], [148, 190], [149, 208], [150, 212], [154, 218],
  ]);
  for (const pixel of [left, middle, right]) expect(pixel.redMinusBlue).toBeGreaterThan(15);
  for (const pixel of [above, shadow, below]) expect(pixel.redMinusBlue).toBeLessThan(-15);
  expect(above.luma - upper.luma).toBeGreaterThan(30);
  expect(below.luma - lower.luma).toBeGreaterThan(50);
  expect(below.luma - shadow.luma).toBeGreaterThan(10);

  await pullFreeEndWithRealMouse(page, state.recommendedPull.strandId);
  await expect(page.getByTestId('layers-count')).toHaveText('1');
  const [revealed] = await sampleCrossing(page, [center]);
  expect(revealed.redMinusBlue).toBeLessThan(-15);

  // L12: the lavender coil crosses the pink free tail at (131.64, 168.75).
  await page.goto(`${baseUrl}/?level=12`);
  const [tail] = await sampleCrossing(page, [[132, 169]]);
  expect(tail.redMinusBlue).toBeLessThan(-15);
});

test('Level 1 tutorial: pulling pinned end snags; pulling outer free end unwinds layer (-1 + pixel diff + length conserved) and clears to WIN', async ({ page }) => {
  const consoleErrors = [];
  const pageErrors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' });

  await expect(page.getByTestId('game-canvas')).toBeVisible();
  await expect(page.getByTestId('level-badge')).toHaveText('第 1 关');
  await expect(page.getByTestId('mechanic-tip')).toContainText('按住发光的线头，往箭头方向拖出去');
  await expect(page.getByTestId('win-overlay')).toBeHidden();

  // Skip L1 auto-demo here to verify full manual 2-layer snag + unwind + pixel diff flow
  await page.getByTestId('btn-demo-skip').click();
  await expect(page.getByTestId('layers-count')).toHaveText('2');

  const init = await page.evaluate(() => window.__UNTANGLE__.getState());
  expect(init.bootLoadMs).toBeLessThan(300);
  expect(init.remainingLayers).toBe(2);
  expect(init.lengthConserved).toBe(true);

  const pinnedStrand = init.strands.find((s) => s.blocked);
  const outerStrand = init.strands.find((s) => !s.blocked);
  expect(pinnedStrand).toBeTruthy();
  expect(outerStrand).toBeTruthy();

  // 1. Pull PINNED inner free end -> MUST SNAG and NOT reduce layer count!
  await pullFreeEndWithRealMouse(page, pinnedStrand.id, 90);
  const afterSnag = await page.evaluate(() => window.__UNTANGLE__.getState());
  expect(afterSnag.lastSnagged).toBe(true);
  expect(afterSnag.remainingLayers).toBe(2);
  expect(afterSnag.status).toBe('playing');
  await expect(page.getByTestId('layers-count')).toHaveText('2');
  await expect(page.getByTestId('win-overlay')).toBeHidden();

  // 2. Capture canvas pixels BEFORE unwinding outermost layer
  const pixelsBefore = await sampleCanvasBytes(page);
  const outerBeforeCoiled = afterSnag.strands.find((s) => s.id === outerStrand.id).coiledLength;
  const outerBeforeFree = afterSnag.strands.find((s) => s.id === outerStrand.id).freeLength;

  // Real mouse drag on OUTERMOST free end -> unwinds layer 1!
  await pullFreeEndWithRealMouse(page, outerStrand.id, 88);
  await page.waitForTimeout(120);

  const afterFirstPull = await page.evaluate(() => window.__UNTANGLE__.getState());
  const pixelsAfter = await sampleCanvasBytes(page);
  const diffRatio = computePixelDiffRatio(pixelsBefore, pixelsAfter);

  expect(afterFirstPull.remainingLayers).toBe(1);
  expect(afterFirstPull.isCleared).toBe(false); // 1 lone coil left (0 geometric crossings, STILL NOT CLEARED!)
  expect(afterFirstPull.tailGeometricCrossings).toBe(0);
  expect(afterFirstPull.lengthConserved).toBe(true);
  const outerAfter = afterFirstPull.strands.find((s) => s.id === outerStrand.id);
  expect(outerAfter.coiledLength).toBeLessThan(outerBeforeCoiled);
  expect(outerAfter.freeLength).toBeGreaterThan(outerBeforeFree);
  expect(diffRatio).toBeGreaterThan(0.008);
  await expect(page.getByTestId('layers-count')).toHaveText('1');
  await expect(page.getByTestId('win-overlay')).toBeHidden();

  // 3. Previously pinned inner strand is now EXPOSED & unblocked -> pull it to WIN!
  const nowExposed = afterFirstPull.strands.find((s) => s.id === pinnedStrand.id);
  expect(nowExposed.blocked).toBe(false);
  await pullFreeEndWithRealMouse(page, pinnedStrand.id, 88);

  await expect(page.getByTestId('layers-count')).toHaveText('0');
  await expect(page.getByTestId('win-overlay')).toBeVisible();
  await expect(page.locator('#app')).toHaveAttribute('data-state', 'won');
  await expect(page.locator('#win-stars .star.earned')).toHaveCount(3);

  // Advance to Level 2 in < 300ms
  const tNext = Date.now();
  await page.getByTestId('btn-win-next').click();
  await expect(page.getByTestId('level-badge')).toHaveText('第 2 关');
  expect(Date.now() - tNext).toBeLessThan(300);
  await expect(page.getByTestId('layers-count')).toHaveText('4');

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test('Levels 1-3 never fail even after repeated blocked hard-pulls (penalty-free learning)', async ({ page }) => {
  await page.goto(`${baseUrl}/?level=2`, { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('level-badge')).toHaveText('第 2 关');

  const init = await page.evaluate(() => window.__UNTANGLE__.getState());
  expect(init.moveLimit).toBeNull();
  expect(init.timeLimitSec).toBeNull();
  expect(init.remainingLayers).toBe(4);

  const pinned = init.strands.find((s) => s.blocked);
  for (let i = 0; i < 5; i++) {
    await pullFreeEndWithRealMouse(page, pinned.id, 95);
  }

  const after = await page.evaluate(() => window.__UNTANGLE__.getState());
  expect(after.status).toBe('playing');
  expect(after.boardLocked).toBe(false);
  expect(after.remainingLayers).toBe(4);
  await expect(page.getByTestId('fail-overlay')).toBeHidden();
});

test('Level 4 hard-pulling pinned strand incurs snag cinch penalty -> out-of-moves fail locks board -> free revive continues & clears to WIN', async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.goto(`${baseUrl}/?level=4`, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' });

  await expect(page.getByTestId('level-badge')).toHaveText('第 4 关');
  const before = await page.evaluate(() => window.__UNTANGLE__.getState());
  expect(before.remainingLayers).toBe(6);
  expect(before.moveLimit).toBe(10);
  expect(before.dailyRevive.remainingFree).toBe(3);

  // Exhaust moves via hard-pulling pinned strands -> triggers fail panel & locks board!
  await burnMovesWithPinnedPullsToFail(page);

  await expect(page.getByTestId('fail-overlay')).toBeVisible();
  await expect(page.locator('#app')).toHaveAttribute('data-state', 'failed');
  await expect(page.locator('#app')).toHaveAttribute('data-board-locked', 'true');
  await expect(page.getByTestId('fail-eyebrow')).toContainText('步数用完');
  await expect(page.getByTestId('btn-fail-revive')).toContainText('免费复活 (3/3)');

  // Click free revive -> refills moves, unlocks board, keeps remaining layers intact!
  await page.getByTestId('btn-fail-revive').click();
  await expect(page.getByTestId('fail-overlay')).toBeHidden();
  await expect(page.locator('#app')).toHaveAttribute('data-state', 'playing');
  await expect(page.locator('#app')).toHaveAttribute('data-board-locked', 'false');

  const revived = await page.evaluate(() => window.__UNTANGLE__.getState());
  expect(revived.moves).toBe(0);
  expect(revived.revivesUsed).toBe(1);
  expect(revived.dailyRevive.remainingFree).toBe(2);

  // Now unwind all remaining layers cleanly via real free-end pulls -> WIN!
  await solveCurrentBoardByPullingEnds(page);
  await expect(page.getByTestId('layers-count')).toHaveText('0');
  await expect(page.getByTestId('win-overlay')).toBeVisible();
  await expect(page.locator('#app')).toHaveAttribute('data-state', 'won');
  expect(pageErrors).toEqual([]);
});

test('Exhausted daily free revives route to in-board rewardGate placeholder (cancel blocks, completion revives)', async ({ page }) => {
  await page.goto(`${baseUrl}/?level=4&gateSec=1`, { waitUntil: 'domcontentloaded' });

  await page.evaluate(() => {
    const now = new Date();
    const dateKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const raw = localStorage.getItem('untangle_web_save_v1');
    const save = raw ? JSON.parse(raw) : {};
    save.dailyRevive = { dateKey, usedFree: 3, usedReward: 0 };
    save.rewardGateMode = 'placeholder';
    localStorage.setItem('untangle_web_save_v1', JSON.stringify(save));
  });
  await page.reload({ waitUntil: 'domcontentloaded' });

  await burnMovesWithPinnedPullsToFail(page);
  await expect(page.getByTestId('fail-overlay')).toBeVisible();
  await expect(page.getByTestId('btn-fail-revive')).toContainText('占位');

  // Open placeholder gate -> cancel does NOT grant revive
  await page.getByTestId('btn-fail-revive').click();
  await expect(page.getByTestId('reward-gate-overlay')).toBeVisible();
  await expect(page.getByTestId('btn-gate-claim')).toBeDisabled();
  await page.getByTestId('btn-gate-cancel').click();
  await expect(page.getByTestId('reward-gate-overlay')).toBeHidden();
  expect((await page.evaluate(() => window.__UNTANGLE__.getState())).status).toBe('failed');

  // Re-open & wait 1s countdown -> claim revives!
  await page.getByTestId('btn-fail-revive').click();
  await expect(page.getByTestId('btn-gate-claim')).toBeEnabled({ timeout: 3500 });
  await page.getByTestId('btn-gate-claim').click();
  await expect(page.getByTestId('fail-overlay')).toBeHidden();
  await expect(page.locator('#app')).toHaveAttribute('data-state', 'playing');
  const after = await page.evaluate(() => window.__UNTANGLE__.getState());
  expect(after.revivesUsed).toBe(1);
  expect(after.dailyRevive.usedReward).toBe(1);
});

test('?level=N jumps directly, Level 8 timed fail works, and Restart completes in < 300ms with zero dialogs', async ({ page }) => {
  let dialogFired = false;
  page.on('dialog', async (d) => {
    dialogFired = true;
    await d.dismiss();
  });

  await page.goto(`${baseUrl}/?level=7`, { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('level-badge')).toHaveText('第 7 关');
  await expect(page.locator('#app')).toHaveAttribute('data-level', '7');
  await expect(page.getByTestId('mechanic-tip')).toContainText('套环');

  // Level 8 timed fail
  await page.goto(`${baseUrl}/?level=8&time=2`, { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('level-badge')).toHaveText('第 8 关');
  await expect(page.getByTestId('timer-pill')).toBeVisible();
  await expect(page.getByTestId('fail-overlay')).toBeVisible({ timeout: 5000 });
  await expect(page.getByTestId('fail-eyebrow')).toContainText('超时');

  // Restart < 300ms with zero dialogs
  await page.goto(`${baseUrl}/?level=4`, { waitUntil: 'domcontentloaded' });
  const init = await page.evaluate(() => window.__UNTANGLE__.getState());
  const topStrand = init.recommendedPull.strandId;
  await pullFreeEndWithRealMouse(page, topStrand, 88);
  await expect(page.getByTestId('layers-count')).toHaveText('5');

  const t0 = Date.now();
  await page.getByTestId('btn-restart').click();
  await expect(page.getByTestId('layers-count')).toHaveText('6');
  expect(Date.now() - t0).toBeLessThan(300);
  expect(dialogFired).toBe(false);
});

test('Multi-mode ribbon (Boss, Zen, Daily, Theme toggle) and costed Hint work cleanly', async ({ page }) => {
  await page.goto(`${baseUrl}/?level=4`, { waitUntil: 'domcontentloaded' });

  // Costed hint consumes 1 charge & caps stars at 2
  await page.getByTestId('btn-hint').click();
  const afterHint = await page.evaluate(() => window.__UNTANGLE__.getState());
  expect(afterHint.hintsRemaining).toBe(1);
  expect(afterHint.starCap).toBe(2);
  await expect(page.getByTestId('btn-hint')).toBeDisabled();

  // Switch Yarn -> Earbud theme
  await expect(page.getByTestId('btn-theme')).toContainText('毛线');
  await page.getByTestId('btn-theme').click();
  await expect(page.getByTestId('btn-theme')).toContainText('耳机线');

  // Boss mode
  await page.getByTestId('mode-tab-boss').click();
  await expect(page.locator('#app')).toHaveAttribute('data-mode', 'boss');
  await expect(page.getByTestId('boss-bar')).toBeVisible();
  await expect(page.getByTestId('level-badge')).toContainText('Boss 1');

  // Zen mode
  await page.getByTestId('mode-tab-zen').click();
  await expect(page.locator('#app')).toHaveAttribute('data-mode', 'zen');
  await expect(page.getByTestId('zen-bar')).toBeVisible();
  await expect(page.getByTestId('hint-btn-label')).toHaveText('提示(免费)');

  // Daily mode
  await page.getByTestId('mode-tab-daily').click();
  await expect(page.locator('#app')).toHaveAttribute('data-mode', 'daily');
  await expect(page.getByTestId('level-badge')).toHaveText('每日一团');
});

test('Default Level 12 loads first frame in < 300ms and preserves bright macaron yarn palette', async ({ page }) => {
  const navStart = Date.now();
  await page.goto(`${baseUrl}/?level=12`, { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('level-badge')).toHaveText('第 12 关');
  const firstFrameWallMs = Date.now() - navStart;

  const l12 = await page.evaluate(() => window.__UNTANGLE__.getState());
  expect(l12.bootLoadMs).toBeLessThan(300);
  expect(firstFrameWallMs).toBeLessThan(1500);
  expect(l12.remainingLayers).toBe(11);
  expect(l12.strands.length).toBe(5);

  const colors = await page.getByTestId('game-canvas').evaluate((canvas) => {
    const { width, height } = canvas;
    const { data } = canvas.getContext('2d').getImageData(0, 0, width, height);
    const hues = [345, 204, 161, 43, 260]; // strawberry, sky, mint, butter, lavender
    const bins = hues.map(() => 0);
    let chromatic = 0;
    let pastel = 0;
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i], g = data[i + 1], b = data[i + 2];
      const max = Math.max(r, g, b);
      const chroma = max - Math.min(r, g, b);
      if (chroma < 32) continue;
      chromatic++;
      const saturation = chroma / max;
      const value = max / 255;
      if (saturation > 0.55 || value < 0.72) continue;
      pastel++;
      const hue = 60 * (max === r ? (g - b) / chroma : max === g ? (b - r) / chroma + 2 : (r - g) / chroma + 4);
      for (let j = 0; j < hues.length; j++) {
        const d = Math.abs((hue - hues[j] + 540) % 360 - 180);
        if (d < 18) bins[j]++;
      }
    }
    return {
      coverage: chromatic / (width * height),
      pastelShare: pastel / Math.max(1, chromatic),
      hueShares: bins.map((c) => c / Math.max(1, chromatic)),
    };
  });

  expect(colors.coverage).toBeGreaterThan(0.06);
  expect(colors.pastelShare).toBeGreaterThan(0.65);
  for (const share of colors.hueShares) {
    expect(share).toBeGreaterThan(0.03);
  }
});

test('Par Challenge & Time Rush modes enforce move limits and countdown cleanly', async ({ page }) => {
  await page.goto(`${baseUrl}/?mode=par_challenge&stage=1`, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#app')).toHaveAttribute('data-mode', 'par_challenge');
  await expect(page.getByTestId('level-badge')).toHaveText('限步 #1');
  await burnMovesWithPinnedPullsToFail(page);
  await expect(page.getByTestId('fail-overlay')).toBeVisible();
  await expect(page.locator('#app')).toHaveAttribute('data-state', 'failed');
  await page.getByTestId('btn-fail-retry').click();
  await expect(page.getByTestId('fail-overlay')).toBeHidden();

  await page.goto(`${baseUrl}/?mode=time_rush&time=2`, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#app')).toHaveAttribute('data-mode', 'time_rush');
  await expect(page.getByTestId('timer-pill')).toBeVisible();
  await expect(page.getByTestId('fail-overlay')).toBeVisible({ timeout: 5000 });
  await expect(page.getByTestId('fail-eyebrow')).toContainText('冲刺结束');
});

test('Variety E2E 1 — Twist (拧麻花 L3): pulling same strand twice is blocked (twist_tighten); alternating mouse drags clear to WIN', async ({ page }) => {
  await page.goto(`${baseUrl}/?level=3`, { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('level-badge')).toHaveText('第 3 关');
  const init = await page.evaluate(() => window.__UNTANGLE__.getState());
  expect(init.tangleType).toBe('twist');
  expect(init.newTwist).toBe('twist_helix');

  // 1. Pull first outermost twist strand -> unwinds (-1 layer)
  const firstRec = await performRecommendedActionWithRealMouse(page);
  const after1 = await page.evaluate(() => window.__UNTANGLE__.getState());
  expect(after1.remainingLayers).toBe(init.remainingLayers - 1);

  // 2. WRONG OPERATION: pull the SAME twisted strand again without alternating -> blocked with twist_tighten!
  await pullFreeEndWithRealMouse(page, firstRec.strandId, 88);
  const afterWrong = await page.evaluate(() => window.__UNTANGLE__.getState());
  expect(afterWrong.remainingLayers).toBe(after1.remainingLayers);
  expect(afterWrong.lastSnagged).toBe(true);
  expect(afterWrong.lastEvent).toBe('twist_tighten');

  // 3. Alternate & solve remaining layers by real mouse drags -> WIN!
  await solveCurrentBoardByPullingEnds(page);
  await expect(page.getByTestId('win-overlay')).toBeVisible();
  await expect(page.locator('#app')).toHaveAttribute('data-state', 'won');
});

test('Variety E2E 2 — Hitch & Bight (活结弯环 L7): choked victim & wrong tail blocked; real mouse drag on bight ear frees victim & clears to WIN', async ({ page }) => {
  await page.goto(`${baseUrl}/?level=7`, { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('level-badge')).toHaveText('第 7 关');

  // Advance until the hitch_collar bight action is next
  for (let i = 0; i < 10; i++) {
    const st = await page.evaluate(() => window.__UNTANGLE__.getState());
    if (st.recommendedPull?.action === 'pull_bight') break;
    await performRecommendedActionWithRealMouse(page);
  }

  const atHitch = await page.evaluate(() => window.__UNTANGLE__.getState());
  expect(atHitch.tangleType).toBe('hitch');
  expect(atHitch.recommendedPull?.action).toBe('pull_bight');

  const chokedVictim = atHitch.strands.find((s) => s.blockReason === 'choked');
  expect(chokedVictim).toBeTruthy();

  // 1. WRONG OPERATION A: pull choked victim strand -> blocked (choke_snag) & layers unchanged!
  await pullFreeEndWithRealMouse(page, chokedVictim.id, 88);
  const afterChoked = await page.evaluate(() => window.__UNTANGLE__.getState());
  expect(afterChoked.remainingLayers).toBe(atHitch.remainingLayers);
  expect(afterChoked.lastSnagged).toBe(true);

  // 2. WRONG OPERATION B: pull hitch's regular free end instead of its protruding bight ear -> blocked (hitch_tighten)!
  const hitchStrand = atHitch.strands.find((s) => s.id === atHitch.recommendedPull.strandId);
  await pullFreeEndWithRealMouse(page, hitchStrand.id, 88);
  const afterWrongTail = await page.evaluate(() => window.__UNTANGLE__.getState());
  expect(afterWrongTail.remainingLayers).toBe(atHitch.remainingLayers);
  expect(afterWrongTail.lastSnagged).toBe(true);

  // 3. CORRECT ACTION: real mouse drag on the protruding bight ear -> unwinds hitch & frees choked victim!
  await performRecommendedActionWithRealMouse(page);
  const afterBight = await page.evaluate(() => window.__UNTANGLE__.getState());
  expect(afterBight.remainingLayers).toBe(atHitch.remainingLayers - 1);
  const victimNow = afterBight.strands.find((s) => s.id === chokedVictim.id);
  expect(victimNow.blocked).toBe(false);

  // Finish level to WIN!
  await solveCurrentBoardByPullingEnds(page);
  await expect(page.getByTestId('win-overlay')).toBeVisible();
  await expect(page.locator('#app')).toHaveAttribute('data-state', 'won');
});

test('Variety E2E 3 — Thread Back (穿环回穿 L13): pulling outer ring jams; dragging threaded end back through eyelet unlocks & clears to WIN', async ({ page }) => {
  await page.goto(`${baseUrl}/?level=13`, { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('level-badge')).toHaveText('第 13 关');

  // Advance until the thread_back action is next
  for (let i = 0; i < 14; i++) {
    const st = await page.evaluate(() => window.__UNTANGLE__.getState());
    if (st.recommendedPull?.action === 'thread_back') break;
    await performRecommendedActionWithRealMouse(page);
  }

  const atThread = await page.evaluate(() => window.__UNTANGLE__.getState());
  expect(atThread.tangleType).toBe('thread');
  expect(atThread.recommendedPull?.action).toBe('thread_back');

  const jammedRing = atThread.strands.find((s) => s.blockReason === 'threaded');
  expect(jammedRing).toBeTruthy();

  // 1. WRONG OPERATION A: pull outer ring before unthreading -> blocked (thread_jam)!
  await pullFreeEndWithRealMouse(page, jammedRing.id, 88);
  const afterJam = await page.evaluate(() => window.__UNTANGLE__.getState());
  expect(afterJam.remainingLayers).toBe(atThread.remainingLayers);
  expect(afterJam.lastSnagged).toBe(true);

  // 2. WRONG OPERATION B: drag threaded strand OUTWARD away from eyelet -> blocked!
  const passStrand = atThread.strands.find((s) => s.id === atThread.recommendedPull.strandId);
  const dx = passStrand.freeEnd.x - passStrand.eyeletCenter.x;
  const dy = passStrand.freeEnd.y - passStrand.eyeletCenter.y;
  const len = Math.hypot(dx, dy) || 1;
  await dragBoardCoordsWithRealMouse(page, passStrand.freeEnd, {
    x: passStrand.freeEnd.x + (dx / len) * 84,
    y: passStrand.freeEnd.y + (dy / len) * 84,
  });
  const afterOutward = await page.evaluate(() => window.__UNTANGLE__.getState());
  expect(afterOutward.remainingLayers).toBe(atThread.remainingLayers);
  expect(afterOutward.lastSnagged).toBe(true);

  // 3. CORRECT ACTION: drag free end BACK THROUGH eyelet -> unwinds pass & unlocks outer ring!
  await performRecommendedActionWithRealMouse(page);
  const afterThreadBack = await page.evaluate(() => window.__UNTANGLE__.getState());
  expect(afterThreadBack.remainingLayers).toBe(atThread.remainingLayers - 1);
  expect(afterThreadBack.strands.find((s) => s.id === jammedRing.id).blocked).toBe(false);

  // Solve remaining layers to WIN!
  await solveCurrentBoardByPullingEnds(page);
  await expect(page.getByTestId('win-overlay')).toBeVisible();
  await expect(page.locator('#app')).toHaveAttribute('data-state', 'won');
});

test('Variety E2E 4 — Diamond Non-LIFO Trap (L6) & Spinning Spiral Ball (L25) verified with real mouse drags', async ({ page }) => {
  // Part A: L6 Diamond Choke Trap
  await page.goto(`${baseUrl}/?level=6`, { waitUntil: 'domcontentloaded' });
  const init6 = await page.evaluate(() => window.__UNTANGLE__.getState());
  expect(init6.newTwist).toBe('diamond_choke');
  expect(init6.chokeTraps.length).toBeGreaterThanOrEqual(1);

  // Advance until both trigger & victim of choke trap are exposed
  const trap = init6.chokeTraps[0];
  for (let i = 0; i < 8; i++) {
    const st = await page.evaluate(() => window.__UNTANGLE__.getState());
    if (st.recommendedPull?.layerId === trap.victimLayerId) break;
    await performRecommendedActionWithRealMouse(page);
  }
  const atDiamond = await page.evaluate(() => window.__UNTANGLE__.getState());
  const triggerLayer = atDiamond.layers.find((l) => l.id === trap.triggerLayerId);

  // Pull outer trigger FIRST (naive LIFO) -> triggers choke_trap_triggered & does NOT unwind!
  await pullFreeEndWithRealMouse(page, triggerLayer.strandId, 88);
  const afterTrap = await page.evaluate(() => window.__UNTANGLE__.getState());
  expect(afterTrap.remainingLayers).toBe(atDiamond.remainingLayers);
  expect(afterTrap.lastSnagged).toBe(true);

  // Restart L6 and solve cleanly via Non-LIFO order (inner victim first -> outer trigger)!
  await page.getByTestId('btn-restart').click();
  await solveCurrentBoardByPullingEnds(page);
  await expect(page.getByTestId('win-overlay')).toBeVisible();

  // Part B: L25 Spinning Spiral Ball
  await page.goto(`${baseUrl}/?level=25`, { waitUntil: 'domcontentloaded' });
  const init25 = await page.evaluate(() => window.__UNTANGLE__.getState());
  expect(init25.tangleType).toBe('spiral_ball');
  expect(init25.coreSpinAngle).toBe(0);

  await performRecommendedActionWithRealMouse(page);
  const afterSpin = await page.evaluate(() => window.__UNTANGLE__.getState());
  expect(afterSpin.remainingLayers).toBe(init25.remainingLayers - 1);
  expect(Math.abs(afterSpin.coreSpinAngle)).toBeGreaterThan(0.2);
});

test('Level 1 onboarding: 2s auto-demo extracts layer 2->1 (blocking input), 40px pull clears 1->0 to WIN, locked end tap is inert & error-free', async ({ page }) => {
  const consoleErrors = [];
  const pageErrors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' });

  await expect(page.getByTestId('level-badge')).toHaveText('第 1 关');
  await expect(page.getByTestId('mechanic-tip')).toHaveText(/按住发光的线头，往箭头方向拖出去/);
  await expect(page.getByTestId('demo-status-pill')).toBeVisible();

  // 1. Immediately after load: demo is active and starts at 2 layers
  const duringDemo = await page.evaluate(() => window.__UNTANGLE__.getState());
  expect(duringDemo.demoActive).toBe(true);
  expect(duringDemo.remainingLayers).toBe(2);

  // Clicking on the canvas while demo is active must be intercepted (no errors, no crash)
  const lockedDuringDemo = duringDemo.strands.find((s) => s.blocked);
  const lockedClient0 = await page.evaluate((pt) => window.__UNTANGLE__.boardToClient(pt.x, pt.y), lockedDuringDemo.freeEnd);
  await page.mouse.click(lockedClient0.x, lockedClient0.y);

  // 2. Wait for the 2s auto-demo to complete -> remainingLayers drops 2 -> 1!
  await expect(page.getByTestId('layers-count')).toHaveText('1', { timeout: 5000 });
  await expect(page.locator('#app')).toHaveAttribute('data-demo-active', 'false', { timeout: 5000 });

  const afterDemo = await page.evaluate(() => window.__UNTANGLE__.getState());
  expect(afterDemo.demoActive).toBe(false);
  expect(afterDemo.openingDemoCompleted).toBe(true);
  expect(afterDemo.remainingLayers).toBe(1);
  expect(afterDemo.status).toBe('playing');

  // 3. Player drags the remaining glowing free end ONLY 40px along its arrow direction and releases -> WIN (1 -> 0)!
  const glowingStrand = afterDemo.strands.find((s) => !s.isCompletelyFree && !s.blocked);
  expect(glowingStrand).toBeTruthy();
  await pullFreeEndWithRealMouse(page, glowingStrand.id, 40);

  await expect(page.getByTestId('layers-count')).toHaveText('0');
  await expect(page.getByTestId('win-overlay')).toBeVisible();
  await expect(page.locator('#app')).toHaveAttribute('data-state', 'won');
  await expect(page.locator('#win-stars .star.earned')).toHaveCount(3);

  // 4. Verify clicking a blocked (locked) free end on L1 (2-layer state after skip) does nothing and throws zero errors
  await page.getByTestId('btn-win-retry').click();
  await page.getByTestId('btn-demo-skip').click();
  await expect(page.getByTestId('layers-count')).toHaveText('2');
  const twoLayer = await page.evaluate(() => window.__UNTANGLE__.getState());
  const pinnedEnd = twoLayer.strands.find((s) => s.blocked);
  expect(pinnedEnd).toBeTruthy();
  const pinnedClient = await page.evaluate((pt) => window.__UNTANGLE__.boardToClient(pt.x, pt.y), pinnedEnd.freeEnd);
  await page.mouse.click(pinnedClient.x, pinnedClient.y);

  const afterClickPinned = await page.evaluate(() => window.__UNTANGLE__.getState());
  expect(afterClickPinned.remainingLayers).toBe(2);
  expect(afterClickPinned.status).toBe('playing');
  await expect(page.getByTestId('win-overlay')).toBeHidden();

  // 5. Verify Level 2 shows the lightweight opening tip
  await page.goto(`${baseUrl}/?level=2`, { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('level-badge')).toHaveText('第 2 关');
  await expect(page.getByTestId('mechanic-tip')).toContainText('先抽发光的那根，被压住的抽不动');

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});
