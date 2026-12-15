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

async function burnMovesToFail(page) {
  const init = await page.evaluate(() => window.__UNTANGLE__.getState());
  const limit = init.moveLimit || 10;
  for (let step = 0; step < limit + 2; step++) {
    const cur = await page.evaluate(() => window.__UNTANGLE__.getState());
    if (cur.status !== 'playing') break;

    const coords = await page.evaluate((s) => {
      const st = window.__UNTANGLE__.getState();
      const rope = st.ropes.find((r) => !r.locked);
      const pt = rope.nodes[10];
      const dx = s % 2 === 0 ? 18 : -18;
      const dy = s % 2 === 0 ? 14 : -14;
      return {
        start: window.__UNTANGLE__.boardToClient(pt.x, pt.y),
        end: window.__UNTANGLE__.boardToClient(
          Math.max(44, Math.min(316, pt.x + dx)),
          Math.max(64, Math.min(416, pt.y + dy))
        ),
      };
    }, step);

    await page.mouse.move(coords.start.x, coords.start.y);
    await page.mouse.down();
    await page.mouse.move(coords.end.x, coords.end.y, { steps: 6 });
    await page.mouse.up();
  }
}

async function solveCurrentBoardWithRealDrags(page) {
  // Replay solutionMoves cleanly in LIFO order (supporting both 'drag' and 'peg_flip'!)
  const initial = await page.evaluate(() => window.__UNTANGLE__.getState());
  for (const mv of initial.solutionMoves || []) {
    const cur = await page.evaluate(() => window.__UNTANGLE__.getState());
    if (cur.isUntangled || cur.status !== 'playing') return;

    if (mv.type === 'peg_flip') {
      const peg = cur.pegs && cur.pegs[mv.pegIndex];
      if (!peg) continue;
      const pt = await page.evaluate(({ x, y }) => window.__UNTANGLE__.boardToClient(x, y), peg);
      await page.mouse.click(pt.x, pt.y);
      continue;
    }

    const rope = cur.ropes.find((r) => r.id === mv.ropeId);
    if (!rope || rope.locked) continue;
    const idx = typeof mv.nodeIdx === 'number' ? mv.nodeIdx : 10;
    const from = rope.nodes[idx] || mv.from;
    const waypoints = mv.waypoints || [];
    if (waypoints.length === 0) continue;
    const lastWp = waypoints[waypoints.length - 1];
    if (Math.hypot(lastWp.x - from.x, lastWp.y - from.y) < 6) continue;

    const coords = await page.evaluate(({ fx, fy, wps }) => ({
      start: window.__UNTANGLE__.boardToClient(fx, fy),
      points: wps.map((p) => window.__UNTANGLE__.boardToClient(p.x, p.y)),
    }), { fx: from.x, fy: from.y, wps: waypoints });

    await page.mouse.move(coords.start.x, coords.start.y);
    await page.mouse.down();
    for (const pt of coords.points) {
      await page.mouse.move(pt.x, pt.y, { steps: 18 });
    }
    await page.mouse.up();
  }

  // Sweep any residual slight drag lag on non-wrapped ropes to 0 crossings while keeping peg wrap intact
  for (let pass = 0; pass < 2; pass++) {
    const st = await page.evaluate(() => window.__UNTANGLE__.getState());
    if (st.crossings === 0 || st.status !== 'playing') break;
    const wrappedId = init.solutionMoves.find((m) => m.type === 'peg_flip')?.ropeId;
    for (const r of st.ropes) {
      if (r.id === wrappedId || r.locked) continue;
      const from = r.nodes[10];
      const dest = st.solvedRopes[r.id].nodes[10];
      if (Math.hypot(dest.x - from.x, dest.y - from.y) < 12) continue;
      const coords = await page.evaluate(({ fx, fy, tx, ty }) => ({
        start: window.__UNTANGLE__.boardToClient(fx, fy),
        end: window.__UNTANGLE__.boardToClient(tx, ty),
      }), { fx: from.x, fy: from.y, tx: dest.x, ty: dest.y });
      await page.mouse.move(coords.start.x, coords.start.y);
      await page.mouse.down();
      await page.mouse.move(coords.end.x, coords.end.y, { steps: 14 });
      await page.mouse.up();
    }
  }

  for (let pass = 0; pass < 2; pass++) {
    const st = await page.evaluate(() => window.__UNTANGLE__.getState());
    if (st.isUntangled || st.status !== 'playing') return;

    // Click any ready peg wraps first
    if (st.pegWraps > 0 && st.pegs) {
      for (const peg of st.pegs) {
        const pt = await page.evaluate(({ x, y }) => window.__UNTANGLE__.boardToClient(x, y), peg);
        await page.mouse.click(pt.x, pt.y);
      }
    }

    const slots = pass === 0 ? [5, 15, 10] : [10, 6, 14];
    for (const slot of slots) {
      for (let rIdx = 0; rIdx < st.ropes.length; rIdx++) {
        const cur = await page.evaluate(() => window.__UNTANGLE__.getState());
        if (cur.isUntangled || cur.status !== 'playing') return;
        const rope = cur.ropes[rIdx];
        if (!rope || rope.locked) continue;
        const useSlot = rope.midGrip ? 10 : slot;
        const from = rope.nodes[useSlot];
        const dest = cur.solvedRopes[rIdx].nodes[useSlot];
        if (Math.hypot(dest.x - from.x, dest.y - from.y) < 10) continue;

        const coords = await page.evaluate(({ fx, fy, tx, ty }) => ({
          start: window.__UNTANGLE__.boardToClient(fx, fy),
          end: window.__UNTANGLE__.boardToClient(tx, ty),
        }), { fx: from.x, fy: from.y, tx: dest.x, ty: dest.y });

        await page.mouse.move(coords.start.x, coords.start.y);
        await page.mouse.down();
        await page.mouse.move(coords.end.x, coords.end.y, { steps: 12 });
        await page.mouse.up();
      }
    }
  }
}

test('Level 1 tutorial real drag untangles to 0 crossings, enters win state, and advances to real-knot Level 2', async ({ page }) => {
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
  await expect(page.getByTestId('mechanic-tip')).toContainText('按住绳身拖动');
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

  await page.waitForTimeout(220);

  const nextStart = Date.now();
  await page.getByTestId('btn-win-next').click();
  await expect(page.getByTestId('level-badge')).toHaveText('第 2 关');
  const nextElapsed = Date.now() - nextStart;
  expect(nextElapsed).toBeLessThan(300);

  // Level 2 is immediately a real 3-rope knot (6 crossings), NOT a 1-drag toy!
  await expect(page.getByTestId('crossing-count')).toHaveText('6');

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test('Levels 1-3 never fail even after many drags (real multi-step knots on L2-L3, no failure penalty)', async ({ page }) => {
  await page.goto(`${baseUrl}/?level=2`, { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('level-badge')).toHaveText('第 2 关');

  const l2Init = await page.evaluate(() => window.__UNTANGLE__.getState());
  expect(l2Init.moveLimit).toBeNull();
  expect(l2Init.timeLimitSec).toBeNull();
  expect(l2Init.crossings).toBe(6);
  expect(l2Init.overPassCount).toBe(6);

  // Perform 10 real drags on Level 2 (more than L4's par of 8) -> NEVER fails!
  for (let s = 0; s < 10; s++) {
    const coords = await page.evaluate((step) => {
      const st = window.__UNTANGLE__.getState();
      const pt = st.ropes[0].nodes[10];
      const dx = step % 2 === 0 ? 16 : -16;
      const dy = step % 2 === 0 ? 14 : -14;
      return {
        start: window.__UNTANGLE__.boardToClient(pt.x, pt.y),
        end: window.__UNTANGLE__.boardToClient(
          Math.max(44, Math.min(316, pt.x + dx)),
          Math.max(64, Math.min(416, pt.y + dy))
        ),
      };
    }, s);

    await page.mouse.move(coords.start.x, coords.start.y);
    await page.mouse.down();
    await page.mouse.move(coords.end.x, coords.end.y, { steps: 5 });
    await page.mouse.up();
  }

  const l2After = await page.evaluate(() => window.__UNTANGLE__.getState());
  expect(l2After.moves).toBeGreaterThanOrEqual(8);
  expect(l2After.status).toBe('playing');
  expect(l2After.boardLocked).toBe(false);
  await expect(page.getByTestId('fail-overlay')).toBeHidden();

  // Level 3 also has no failure limit and real 8-crossing 3-rope tangle
  await page.goto(`${baseUrl}/?level=3`, { waitUntil: 'domcontentloaded' });
  const l3Init = await page.evaluate(() => window.__UNTANGLE__.getState());
  expect(l3Init.moveLimit).toBeNull();
  expect(l3Init.timeLimitSec).toBeNull();
  expect(l3Init.crossings).toBe(8);
});

test('Level 4 out of moves -> fail panel locks board -> free revive continues & clears level to win', async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.goto(`${baseUrl}/?level=4`, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' });

  await expect(page.getByTestId('level-badge')).toHaveText('第 4 关');
  const before = await page.evaluate(() => window.__UNTANGLE__.getState());
  expect(before.crossings).toBe(8);
  expect(before.overPassCount).toBe(8);
  expect(before.moveLimit).toBe(8);
  expect(before.timeLimitSec).toBeNull();
  expect(before.dailyRevive.remainingFree).toBe(3);

  // Exhaust moves -> triggers fail panel & locks board!
  await burnMovesToFail(page);

  await expect(page.getByTestId('fail-overlay')).toBeVisible();
  await expect(page.locator('#app')).toHaveAttribute('data-state', 'failed');
  await expect(page.locator('#app')).toHaveAttribute('data-board-locked', 'true');
  await expect(page.getByTestId('fail-eyebrow')).toContainText('步数用完');
  await expect(page.getByTestId('fail-desc')).toContainText('还差');
  await expect(page.getByTestId('btn-fail-retry')).toContainText('再试一次');
  await expect(page.getByTestId('btn-fail-revive')).toContainText('免费复活 (3/3)');

  const failedSnap = await page.evaluate(() => window.__UNTANGLE__.getState());
  expect(failedSnap.failReason).toBe('out_of_moves');
  expect(failedSnap.boardLocked).toBe(true);
  const crossingsAtFail = failedSnap.crossings;
  expect(crossingsAtFail).toBeGreaterThan(0);

  // Verify board is truly locked (cannot drag while failed)
  const lockCoords = await page.evaluate(() => {
    const st = window.__UNTANGLE__.getState();
    const pt = st.ropes[0].nodes[10];
    return {
      start: window.__UNTANGLE__.boardToClient(pt.x, pt.y),
      end: window.__UNTANGLE__.boardToClient(40, 240),
    };
  });
  await page.mouse.move(lockCoords.start.x, lockCoords.start.y);
  await page.mouse.down();
  await page.mouse.move(lockCoords.end.x, lockCoords.end.y, { steps: 6 });
  await page.mouse.up();
  const stillLocked = await page.evaluate(() => window.__UNTANGLE__.getState());
  expect(stillLocked.status).toBe('failed');
  expect(stillLocked.moves).toBe(failedSnap.moves);

  // Click free revive -> refills moves, unlocks board, preserves current board crossings!
  await page.getByTestId('btn-fail-revive').click();
  await expect(page.getByTestId('fail-overlay')).toBeHidden();
  await expect(page.locator('#app')).toHaveAttribute('data-state', 'playing');
  await expect(page.locator('#app')).toHaveAttribute('data-board-locked', 'false');

  const revivedSnap = await page.evaluate(() => window.__UNTANGLE__.getState());
  expect(revivedSnap.moves).toBe(0);
  expect(revivedSnap.revivesUsed).toBe(1);
  expect(revivedSnap.dailyRevive.remainingFree).toBe(2);
  expect(revivedSnap.crossings).toBe(crossingsAtFail);

  // Continue playing after revive and genuinely clear the level to 0 crossings -> WIN!
  await solveCurrentBoardWithRealDrags(page);
  await expect(page.getByTestId('crossing-count')).toHaveText('0');
  await expect(page.getByTestId('win-overlay')).toBeVisible();
  await expect(page.locator('#app')).toHaveAttribute('data-state', 'won');

  expect(pageErrors).toEqual([]);
});

test('Exhausted daily free revives route to in-board rewardGate placeholder (cancel blocks, completion revives)', async ({ page }) => {
  await page.goto(`${baseUrl}/?level=4&gateSec=1`, { waitUntil: 'domcontentloaded' });

  // Seed today's local date with all 3 free revives exhausted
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

  const init = await page.evaluate(() => window.__UNTANGLE__.getState());
  expect(init.dailyRevive.remainingFree).toBe(0);

  // Burn moves to trigger fail overlay
  await burnMovesToFail(page);
  await expect(page.getByTestId('fail-overlay')).toBeVisible();
  await expect(page.getByTestId('fail-revive-meta')).toContainText('已用完');
  await expect(page.getByTestId('btn-fail-revive')).toContainText('占位');

  // Click revive -> opens in-board rewardGate placeholder countdown!
  await page.getByTestId('btn-fail-revive').click();
  await expect(page.getByTestId('reward-gate-overlay')).toBeVisible();
  await expect(page.getByTestId('gate-eyebrow')).toContainText('未接入广告');
  await expect(page.getByTestId('btn-gate-claim')).toBeDisabled();

  // Cancelling mid-countdown does NOT grant revive and returns to fail overlay
  await page.getByTestId('btn-gate-cancel').click();
  await expect(page.getByTestId('reward-gate-overlay')).toBeHidden();
  await expect(page.getByTestId('fail-overlay')).toBeVisible();
  const afterCancel = await page.evaluate(() => window.__UNTANGLE__.getState());
  expect(afterCancel.status).toBe('failed');
  expect(afterCancel.revivesUsed).toBe(0);

  // Open placeholder again and let 1s countdown finish -> claim button enables -> grants revive!
  await page.getByTestId('btn-fail-revive').click();
  await expect(page.getByTestId('reward-gate-overlay')).toBeVisible();
  await expect(page.getByTestId('btn-gate-claim')).toBeEnabled({ timeout: 3500 });
  await page.getByTestId('btn-gate-claim').click();

  await expect(page.getByTestId('reward-gate-overlay')).toBeHidden();
  await expect(page.getByTestId('fail-overlay')).toBeHidden();
  await expect(page.locator('#app')).toHaveAttribute('data-state', 'playing');
  const afterClaim = await page.evaluate(() => window.__UNTANGLE__.getState());
  expect(afterClaim.moves).toBe(0);
  expect(afterClaim.revivesUsed).toBe(1);
  expect(afterClaim.dailyRevive.usedReward).toBe(1);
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
  await expect(page.getByTestId('mechanic-tip')).toContainText('绕钉');
  await expect(page.getByTestId('timer-pill')).toBeHidden();

  // Level 8 introduces countdown timer -> timeout triggers fail overlay with 超时
  await page.goto(`${baseUrl}/?level=8&time=2`, { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('level-badge')).toHaveText('第 8 关');
  await expect(page.getByTestId('timer-pill')).toBeVisible();
  await expect(page.getByTestId('fail-overlay')).toBeVisible({ timeout: 5000 });
  await expect(page.getByTestId('fail-eyebrow')).toContainText('超时');
  await expect(page.getByTestId('fail-desc')).toContainText('还差');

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
  await expect(page.getByTestId('moves-count')).toHaveText('8');
  await expect(page.getByTestId('crossing-count')).toHaveText('8');
  const elapsedMs = Date.now() - t0;

  expect(dialogFired).toBe(false);
  expect(elapsedMs).toBeLessThan(300);
});

test('Multi-mode ribbon entries (Boss, Zen, Daily, Theme toggle) and costed hint work cleanly', async ({ page }) => {
  await page.goto(`${baseUrl}/?level=4`, { waitUntil: 'domcontentloaded' });

  // Verify costed Hint consumes a charge, caps stars at 2, and enters cooldown
  await page.getByTestId('btn-hint').click();
  const afterHint = await page.evaluate(() => window.__UNTANGLE__.getState());
  expect(afterHint.hintsRemaining).toBe(1);
  expect(afterHint.hintsUsed).toBe(1);
  expect(afterHint.starCap).toBe(2);
  await expect(page.getByTestId('btn-hint')).toBeDisabled();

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
  expect(bossState.theme).toBe('yarn');

  // Enter Zen Mode via ribbon -> zero fail pressure & free hints
  await page.getByTestId('mode-tab-zen').click();
  await expect(page.locator('#app')).toHaveAttribute('data-mode', 'zen');
  await expect(page.getByTestId('zen-bar')).toBeVisible();
  await expect(page.getByTestId('hint-btn-label')).toHaveText('提示(免费)');
  const zenState = await page.evaluate(() => window.__UNTANGLE__.getState());
  expect(zenState.moveLimit).toBeNull();
  expect(zenState.timeLimitSec).toBeNull();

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

test('Default Level 12 loads in < 300ms and shows five bright, low-saturation macaron hues', async ({ page }) => {
  await page.goto(`${baseUrl}/?level=12`, { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('level-badge')).toHaveText('第 12 关');

  const l12State = await page.evaluate(() => window.__UNTANGLE__.getState());
  expect(l12State.bootLoadMs).toBeLessThan(300);
  expect(l12State.pegWraps).toBeGreaterThanOrEqual(1);
  expect(l12State.knotType).toBe('double_hitch');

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

test('Real drag of under-rope across over-rope is BLOCKED; dragging in correct LIFO order clears', async ({ page }) => {
  await page.goto(`${baseUrl}/?level=1`, { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('level-badge')).toHaveText('第 1 关');
  await expect(page.getByTestId('crossing-count')).toHaveText('2');

  // In Level 1, Rope 0 is OVER Rope 1. Grab Rope 1 (UNDER rope) at an exposed segment (node 5)
  // and try dragging it straight across Rope 0 -> MUST BE PHYSICALLY BLOCKED!
  const underDrag = await page.evaluate(() => {
    const st = window.__UNTANGLE__.getState();
    const underRope = st.ropes[1];
    const grabPt = underRope.nodes[5];
    return {
      start: window.__UNTANGLE__.boardToClient(grabPt.x, grabPt.y),
      end: window.__UNTANGLE__.boardToClient(40, 240),
    };
  });

  await page.mouse.move(underDrag.start.x, underDrag.start.y);
  await page.mouse.down();
  await page.mouse.move(underDrag.end.x, underDrag.end.y, { steps: 14 });
  await page.mouse.up();

  const afterWrongDrag = await page.evaluate(() => window.__UNTANGLE__.getState());
  expect(afterWrongDrag.lastBlockedByOver).toBe(true);
  expect(afterWrongDrag.crossings).toBeGreaterThanOrEqual(2);
  expect(afterWrongDrag.status).toBe('playing');
  await expect(page.getByTestId('win-overlay')).toBeHidden();

  // Now drag Rope 0 (OVER rope) in proper LIFO order -> clears cleanly to win!
  const overDrag = await page.evaluate(() => {
    const st = window.__UNTANGLE__.getState();
    const mv = st.solutionMoves[0];
    const liveFrom = st.ropes[mv.ropeId].nodes[mv.nodeIdx];
    const dest = mv.waypoints[mv.waypoints.length - 1];
    return {
      start: window.__UNTANGLE__.boardToClient(liveFrom.x, liveFrom.y),
      end: window.__UNTANGLE__.boardToClient(dest.x, dest.y),
    };
  });
  await page.mouse.move(overDrag.start.x, overDrag.start.y);
  await page.mouse.down();
  await page.mouse.move(overDrag.end.x, overDrag.end.y, { steps: 16 });
  await page.mouse.up();

  await expect(page.getByTestId('crossing-count')).toHaveText('0');
  await expect(page.getByTestId('win-overlay')).toBeVisible();
  await expect(page.locator('#app')).toHaveAttribute('data-state', 'won');
});

test('Topology win rule on Level 7 (绕钉圈): 0 crossings with active peg wrap does NOT win; flipping peg cap DOES win', async ({ page }) => {
  await page.goto(`${baseUrl}/?level=7`, { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('level-badge')).toHaveText('第 7 关');

  const init = await page.evaluate(() => window.__UNTANGLE__.getState());
  expect(init.knotType).toBe('peg_wrap');
  expect(init.pegWraps).toBeGreaterThanOrEqual(1);
  await expect(page.getByTestId('wraps-count')).toHaveText(String(init.pegWraps));

  // Execute ONLY the drag moves (skipping peg_flip) so inter-rope crossings reach 0 while peg wrap remains!
  for (const mv of init.solutionMoves) {
    if (mv.type === 'peg_flip') continue;
    const cur = await page.evaluate(() => window.__UNTANGLE__.getState());
    if (cur.status !== 'playing') break;
    const rope = cur.ropes.find((r) => r.id === mv.ropeId);
    const from = rope.nodes[mv.nodeIdx];
    const coords = await page.evaluate(({ fx, fy, wps }) => ({
      start: window.__UNTANGLE__.boardToClient(fx, fy),
      points: wps.map((p) => window.__UNTANGLE__.boardToClient(p.x, p.y)),
    }), { fx: from.x, fy: from.y, wps: mv.waypoints });
    await page.mouse.move(coords.start.x, coords.start.y);
    await page.mouse.down();
    for (const pt of coords.points) {
      await page.mouse.move(pt.x, pt.y, { steps: 18 });
    }
    await page.mouse.up();
  }

  // Sweep any residual slight drag lag on non-wrapped ropes to 0 crossings while keeping peg wrap intact
  for (let pass = 0; pass < 2; pass++) {
    const st = await page.evaluate(() => window.__UNTANGLE__.getState());
    if (st.crossings === 0 || st.status !== 'playing') break;
    const wrappedId = init.solutionMoves.find((m) => m.type === 'peg_flip')?.ropeId;
    for (const r of st.ropes) {
      if (r.id === wrappedId || r.locked) continue;
      const from = r.nodes[10];
      const dest = st.solvedRopes[r.id].nodes[10];
      if (Math.hypot(dest.x - from.x, dest.y - from.y) < 12) continue;
      const coords = await page.evaluate(({ fx, fy, tx, ty }) => ({
        start: window.__UNTANGLE__.boardToClient(fx, fy),
        end: window.__UNTANGLE__.boardToClient(tx, ty),
      }), { fx: from.x, fy: from.y, tx: dest.x, ty: dest.y });
      await page.mouse.move(coords.start.x, coords.start.y);
      await page.mouse.down();
      await page.mouse.move(coords.end.x, coords.end.y, { steps: 14 });
      await page.mouse.up();
    }
  }

  // Inter-rope crossings === 0, YET peg wrap still active -> MUST NOT WIN!
  const mid = await page.evaluate(() => window.__UNTANGLE__.getState());
  expect(mid.crossings).toBe(0);
  expect(mid.pegWraps).toBeGreaterThanOrEqual(1);
  expect(mid.isUntangled).toBe(false);
  expect(mid.status).toBe('playing');
  await expect(page.getByTestId('win-overlay')).toBeHidden();
  await expect(page.getByTestId('near-win-banner')).toContainText('翻出');

  // Now perform real untangling action: click the glowing peg top cap to flip the slack bight over the peg!
  const flipMoves = init.solutionMoves.filter((m) => m.type === 'peg_flip');
  expect(flipMoves.length).toBeGreaterThanOrEqual(1);
  for (const fm of flipMoves) {
    const peg = mid.pegs[fm.pegIndex];
    const pt = await page.evaluate(({ x, y }) => window.__UNTANGLE__.boardToClient(x, y), peg);
    await page.mouse.click(pt.x, pt.y);
  }

  const end = await page.evaluate(() => window.__UNTANGLE__.getState());
  expect(end.crossings).toBe(0);
  expect(end.pegWraps).toBe(0);
  expect(end.isUntangled).toBe(true);
  expect(end.status).toBe('won');
  await expect(page.getByTestId('win-overlay')).toBeVisible();
});
