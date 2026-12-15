import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createMemoryStorage,
  loadSave,
  calculateStars,
  getTotalStars,
  getUnlockedPalettes,
  recordLevelClear,
  recordDailyClear,
  recordLevelRetryOrFail,
  updatePreferences,
} from '../src/storage.js';
import { generateLevel, generateDailyLevel } from '../src/levels.js';

test('save persistence round-trip via storage adapter', () => {
  const mem = createMemoryStorage();
  let save = loadSave(mem);
  assert.equal(save.unlockedLevel, 1);
  assert.equal(save.theme, 'earbud');
  assert.equal(save.palette, 'classic');

  const l1 = generateLevel(1);
  const res = recordLevelClear(save, l1, { moves: 1, elapsedMs: 2200 }, mem);
  assert.equal(res.earnedStars, 3);
  assert.equal(res.save.unlockedLevel, 2);
  assert.equal(res.save.currentStreak, 1);
  assert.equal(res.newlyUnlockedPalettes.length, 1);
  assert.equal(res.newlyUnlockedPalettes[0].id, 'pastel');

  // Reload fresh from storage and verify persistence
  const reloaded = loadSave(mem);
  assert.equal(reloaded.unlockedLevel, 2);
  assert.equal(reloaded.stars['1'], 3);
  assert.equal(reloaded.bestMoves['1'], 1);
  assert.equal(getTotalStars(reloaded), 3);
  assert.ok(getUnlockedPalettes(reloaded).includes('pastel'));
});

test('3-star rating scales with moves and time', () => {
  const l5 = generateLevel(5); // minMoves = 3
  assert.equal(calculateStars(l5, 3, 5000), 3);
  assert.equal(calculateStars(l5, 5, 5000), 2);
  assert.equal(calculateStars(l5, 14, 5000), 1);
});

test('retry/fail penalty does NOT reset streak on Levels 1-3, DOES reset on Level 4+', () => {
  const mem = createMemoryStorage();
  let save = loadSave(mem);
  const l1 = generateLevel(1);
  const l2 = generateLevel(2);
  save = recordLevelClear(save, l1, { moves: 1, elapsedMs: 2000 }, mem).save;
  save = recordLevelClear(save, l2, { moves: 2, elapsedMs: 3000 }, mem).save;
  assert.equal(save.currentStreak, 2);

  // Retry on Level 3 -> streak preserved!
  save = recordLevelRetryOrFail(save, 3, mem);
  assert.equal(save.currentStreak, 2);

  // Retry on Level 4 -> streak resets to 0
  save = recordLevelRetryOrFail(save, 4, mem);
  assert.equal(save.currentStreak, 0);
  assert.equal(save.bestStreak, 2);
});

test('Daily Challenge completion tracks consecutive daily streak', () => {
  const mem = createMemoryStorage();
  let save = loadSave(mem);
  const d1 = generateDailyLevel('2026-12-15');
  const d2 = generateDailyLevel('2026-12-16');

  let r = recordDailyClear(save, '2026-12-15', { moves: 5, elapsedMs: 12000, level: d1 }, mem);
  assert.equal(r.dailyStreak, 1);

  r = recordDailyClear(r.save, '2026-12-16', { moves: 6, elapsedMs: 15000, level: d2 }, mem);
  assert.equal(r.dailyStreak, 2);

  const reloaded = loadSave(mem);
  assert.equal(reloaded.dailyStreak, 2);
  assert.ok(reloaded.dailyCompleted['2026-12-15']);
  assert.ok(reloaded.dailyCompleted['2026-12-16']);
});

test('theme & unlocked palette preferences persist, locked palettes rejected', () => {
  const mem = createMemoryStorage();
  let save = loadSave(mem);
  save = updatePreferences(save, { theme: 'yarn', palette: 'gold' }, mem);
  assert.equal(save.theme, 'yarn');
  // 'gold' requires 65 stars -> must remain 'classic'
  assert.equal(save.palette, 'classic');

  const reloaded = loadSave(mem);
  assert.equal(reloaded.theme, 'yarn');
  assert.equal(reloaded.palette, 'classic');
});
