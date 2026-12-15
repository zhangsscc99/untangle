import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createMemoryStorage,
  loadSave,
  calculateStars,
  getTotalStars,
  getUnlockedPalettes,
  getUnlockedAchievements,
  recordLevelClear,
  recordParClear,
  recordBossDefeat,
  recordTimeRushEnd,
  recordZenClear,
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
  assert.equal(save.palette, 'macaron');

  const l1 = generateLevel(1);
  const res = recordLevelClear(save, l1, { moves: 1, elapsedMs: 2200 }, mem);
  assert.equal(res.earnedStars, 3);
  assert.equal(res.save.unlockedLevel, 2);
  assert.equal(res.save.currentStreak, 1);
  assert.equal(res.newlyUnlockedPalettes.length, 1);
  assert.equal(res.newlyUnlockedPalettes[0].id, 'pastel');
  assert.ok(res.newlyUnlockedAchievements.some((a) => a.id === 'first_clear'));

  const reloaded = loadSave(mem);
  assert.equal(reloaded.unlockedLevel, 2);
  assert.equal(reloaded.stars['1'], 3);
  assert.equal(reloaded.bestMoves['1'], 1);
  assert.equal(getTotalStars(reloaded), 3);
  assert.ok(getUnlockedPalettes(reloaded).includes('pastel'));
});

test('3-star rating scales with moves, time, and hint penalty cap', () => {
  const l5 = generateLevel(5);
  const baseMin = l5.solutionMoves.length;
  assert.equal(calculateStars(l5, baseMin, 5000, 0, 3), 3);
  assert.equal(calculateStars(l5, baseMin, 5000, 1, 2), 2, 'using hint caps stars at 2');
  assert.equal(calculateStars(l5, baseMin + 3, 5000, 0, 3), 2);
  assert.equal(calculateStars(l5, baseMin + 15, 5000, 0, 3), 1);
});

test('cross-mode progress (Par, Boss, Zen, Time Rush) pools stars to unlock skins & grants achievements', () => {
  const mem = createMemoryStorage();
  let save = loadSave(mem);

  // Earn 3★ in Par Challenge -> immediately unlocks 'pastel' (3★) and 'par_gold' achievement!
  const parRes = recordParClear(save, 1, { medal: 'S', earnedStars: 3, moves: 4, maxCombo: 4 }, mem);
  save = parRes.save;
  assert.equal(getTotalStars(save), 3);
  assert.ok(getUnlockedPalettes(save).includes('pastel'));
  assert.ok(getUnlockedAchievements(save).includes('par_gold'));
  assert.ok(getUnlockedAchievements(save).includes('combo_4'));

  // Defeat 3 Bosses (+9★ -> 12★ total) -> unlocks 'neon' (12★) & 'boss_first' achievement!
  save = recordBossDefeat(save, 1, { earnedStars: 3, moves: 12, elapsedMs: 20000, survivedDeadKnot: true }, mem).save;
  save = recordBossDefeat(save, 2, { earnedStars: 3, moves: 13, elapsedMs: 22000 }, mem).save;
  const b3 = recordBossDefeat(save, 3, { earnedStars: 3, moves: 14, elapsedMs: 24000 }, mem);
  save = b3.save;
  assert.equal(getTotalStars(save), 12);
  assert.ok(getUnlockedPalettes(save).includes('neon'), 'cross-mode stars unlock neon palette');
  assert.ok(getUnlockedAchievements(save).includes('boss_first'));
  assert.ok(getUnlockedAchievements(save).includes('knot_survivor'));

  // Time Rush high score >= 500 -> unlocks 'rush_500'
  save = recordTimeRushEnd(save, { totalScore: 620, stagesCleared: 3, maxCombo: 3 }, mem).save;
  assert.equal(save.timeRushBest.highScore, 620);
  assert.ok(getUnlockedAchievements(save).includes('rush_500'));

  // Zen mode 3 clears -> +1 bonus star (floor(3/2)=1) & unlocks 'zen_3'
  save = recordZenClear(save, {}, mem).save;
  save = recordZenClear(save, {}, mem).save;
  save = recordZenClear(save, {}, mem).save;
  assert.equal(save.zenCleared, 3);
  assert.equal(getTotalStars(save), 13);
  assert.ok(getUnlockedAchievements(save).includes('zen_3'));

  // Reload from storage: all cross-mode progress & unlocked skins persist!
  const reloaded = loadSave(mem);
  assert.equal(getTotalStars(reloaded), 13);
  assert.ok(getUnlockedPalettes(reloaded).includes('neon'));
  assert.equal(reloaded.timeRushBest.highScore, 620);
});

test('retry/fail penalty does NOT reset streak on Levels 1-3, DOES reset on Level 4+', () => {
  const mem = createMemoryStorage();
  let save = loadSave(mem);
  const l1 = generateLevel(1);
  const l2 = generateLevel(2);
  save = recordLevelClear(save, l1, { moves: 1, elapsedMs: 2000 }, mem).save;
  save = recordLevelClear(save, l2, { moves: 2, elapsedMs: 3000 }, mem).save;
  assert.equal(save.currentStreak, 2);

  save = recordLevelRetryOrFail(save, 3, mem);
  assert.equal(save.currentStreak, 2);

  save = recordLevelRetryOrFail(save, 4, mem);
  assert.equal(save.currentStreak, 0);
  assert.equal(save.bestStreak, 2);
});

test('Daily Challenge completion tracks consecutive daily streak', () => {
  const mem = createMemoryStorage();
  let save = loadSave(mem);
  const d1 = generateDailyLevel('2026-12-15');
  const d2 = generateDailyLevel('2026-12-16');

  let r = recordDailyClear(save, '2026-12-15', { moves: 6, elapsedMs: 12000, level: d1 }, mem);
  assert.equal(r.dailyStreak, 1);

  r = recordDailyClear(r.save, '2026-12-16', { moves: 7, elapsedMs: 15000, level: d2 }, mem);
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
  assert.equal(save.palette, 'macaron');

  const reloaded = loadSave(mem);
  assert.equal(reloaded.theme, 'yarn');
  assert.equal(reloaded.palette, 'macaron');

  // The original free palette remains selectable and persists across upgrades.
  assert.deepEqual(getUnlockedPalettes(reloaded), ['macaron', 'classic']);
  updatePreferences(reloaded, { palette: 'classic' }, mem);
  assert.equal(loadSave(mem).palette, 'classic');
});
