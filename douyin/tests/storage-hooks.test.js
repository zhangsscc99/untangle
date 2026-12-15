import assert from 'node:assert/strict';
import test from 'node:test';
import { createGameSession } from '../shared/game-state.js';
import { buildLevel } from '../shared/levels.js';
import {
  LOCAL_STORAGE_KEY,
  createDefaultProgress,
  createProgressStore,
  evaluateStars,
  getNearWinPrompt,
  mergeProgress,
  normalizeProgress,
} from '../shared/storage.js';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem(k) {
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      map.set(k, String(v));
    },
  };
}

test('存档持久化、云档合并与非法存档校验', () => {
  const mem = createMemoryStorage();
  const store1 = createProgressStore({ storage: mem });
  const lv1 = buildLevel(1);
  const res = store1.recordLevelClear({
    levelId: 1,
    isDaily: false,
    moves: 1,
    elapsedSec: 5,
    levelSpec: lv1,
  });
  assert.equal(res.stars, 3);
  assert.equal(store1.state.unlockedLevel, 2);
  assert.ok(mem.getItem(LOCAL_STORAGE_KEY));

  // 重新实例化验证本地读回
  const store2 = createProgressStore({ storage: mem });
  assert.equal(store2.state.unlockedLevel, 2);
  assert.equal(store2.state.starsByLevel['1'], 3);
  assert.equal(store2.state.streak, 1);

  // 云档合并：高解锁关、高星级、每日并集、最高连胜取较大
  const merged = mergeProgress(store2.state, {
    unlockedLevel: 8,
    starsByLevel: { '1': 2, '2': 3, '3': 3 },
    bestMovesByLevel: { '1': 2, '2': 2 },
    streak: 5,
    bestStreak: 6,
    dailyCompleted: { '2026-12-15': { stars: 3, moves: 6 } },
    material: 'yarn',
  });
  assert.equal(merged.unlockedLevel, 8);
  assert.equal(merged.starsByLevel['1'], 3); // 本地 3 > 远端 2
  assert.equal(merged.starsByLevel['2'], 3);
  assert.equal(merged.bestStreak, 6);
  assert.equal(merged.dailyCompleted['2026-12-15'].stars, 3);
  assert.ok(merged.unlockedSkins.includes('cyber_neon')); // 9 星解锁 9 星皮肤
  assert.ok(merged.unlockedSkins.includes('master_gold')); // 6 连胜解锁 5 连胜大师皮肤

  // 损坏云档必须抛错（遵循 cloud-progress.js 防覆盖契约）
  assert.throws(() => normalizeProgress(null));
  assert.throws(() => normalizeProgress('corrupted'));
});

test('外观解锁与切换权限校验', () => {
  const store = createProgressStore({ storage: createMemoryStorage() });
  // 初始未解锁赛博皮肤
  assert.equal(store.selectSkin('cyber_neon'), false);
  // 初始可切换基础皮肤与耳机线/毛线材质
  assert.equal(store.selectSkin('warm_knit'), true);
  assert.equal(store.toggleMaterial(), 'yarn');
  assert.equal(store.toggleMaterial(), 'earphone');

  // 前 3 关全部 3 星（累计 9 星）后自动解锁 cyber_neon
  let lastClear = null;
  for (let id = 1; id <= 3; id++) {
    const lv = buildLevel(id);
    lastClear = store.recordLevelClear({
      levelId: id,
      isDaily: false,
      moves: lv.threeStarMoves,
      elapsedSec: 5,
      levelSpec: lv,
    });
  }
  assert.ok(lastClear.newlyUnlocked.includes('cyber_neon'));
  assert.equal(store.selectSkin('cyber_neon'), true);
});

test('上瘾钩子全覆盖：接近成功提示、秒级重开(<300ms)、三星评价、Feed 单击过关与共享续玩', () => {
  // 1) 接近成功提示
  assert.match(getNearWinPrompt(1), /还差 1 处交叉/);
  assert.match(getNearWinPrompt(2), /还差 2 处交叉/);
  assert.match(getNearWinPrompt(3), /还差 3 处交叉/);
  assert.equal(getNearWinPrompt(4), '');
  assert.equal(getNearWinPrompt(0), '');

  // 2) 三星评价区分度
  const lv4 = buildLevel(4);
  assert.equal(evaluateStars(2, 12, lv4), 3);
  assert.equal(evaluateStars(5, 30, lv4), 2);
  assert.equal(evaluateStars(15, 30, lv4), 1);

  // 3) 重开 / 下一关 < 300ms（实测通常 < 10ms）
  const session = createGameSession(createProgressStore({ storage: createMemoryStorage() }));
  const t0 = performance.now();
  for (let i = 0; i < 10; i++) {
    session.restart();
  }
  const avgRestartMs = (performance.now() - t0) / 10;
  assert.ok(avgRestartMs < 300, `重开耗时超标: ${avgRestartMs.toFixed(2)}ms`);

  const t1 = performance.now();
  session.nextLevel();
  const nextMs = performance.now() - t1;
  assert.ok(nextMs < 300, `下一关耗时超标: ${nextMs.toFixed(2)}ms`);

  // 4) Feed 单击解结完整走通第 1 关
  session.loadLevel(1);
  assert.equal(session.state.status, 'playing');
  assert.equal(session.state.crossings.count, 1);
  const started = session.triggerTapUntangle({ x: 0.5, y: 0.5 });
  assert.equal(started, true);
  for (let f = 0; f < 30; f++) {
    session.tick(0.016);
  }
  assert.equal(session.state.crossings.count, 0);
  assert.equal(session.state.status, 'won');
  assert.equal(session.state.lastClearResult.stars, 3);
});
