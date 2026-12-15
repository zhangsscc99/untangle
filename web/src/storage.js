// Cross-mode persistent progress, star pooling, streaks, achievements & palette unlocks (zero DOM deps)

import { PALETTES, ACHIEVEMENTS, REWARD_GATE_MODES, REVIVE_CONFIG } from './constants.js';
import { TOTAL_LEVELS, BOSS_SPECS } from './levels.js';
import { computeStarRating } from './modes.js';

export const SAVE_KEY = 'untangle_web_save_v1';

export function createMemoryStorage() {
  const map = new Map();
  return {
    getItem(k) {
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      map.set(k, String(v));
    },
    removeItem(k) {
      map.delete(k);
    },
  };
}

export function getDefaultStorage() {
  try {
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    // Fallback below
  }
  return createMemoryStorage();
}

export function createDefaultSave() {
  return {
    version: 2,
    unlockedLevel: 1,
    currentLevel: 1,
    stars: {},
    bestMoves: {},
    bestTimeMs: {},
    currentStreak: 0,
    bestStreak: 0,
    dailyCompleted: {},
    dailyStreak: 0,
    lastDailyDate: null,
    // Cross-mode progression (all contribute to total stars & palette unlocks!)
    parCleared: {}, // { [stageId]: { medal, stars, moves } }
    timeRushBest: { highScore: 0, maxStages: 0, bestCombo: 0, runs: 0 },
    bossDefeated: {}, // { [bossId]: { stars, moves, timeMs } }
    zenCleared: 0,
    achievements: {}, // { [achId]: unlockedAtMs }
    stats: {
      totalCleared: 0,
      maxCombo: 0,
      noHintThreeStars: 0,
      knotRecoveries: 0,
    },
    theme: 'earbud',
    palette: PALETTES[0].id,
    soundEnabled: true,
    rewardGateMode: REVIVE_CONFIG.rewardGateDefaultMode,
    dailyRevive: {
      dateKey: null,
      usedFree: 0,
      usedReward: 0,
    },
  };
}

export function loadSave(storage = getDefaultStorage()) {
  const base = createDefaultSave();
  try {
    const raw = storage.getItem(SAVE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return base;
    return {
      ...base,
      ...parsed,
      version: 2,
      stars: { ...(parsed.stars || {}) },
      bestMoves: { ...(parsed.bestMoves || {}) },
      bestTimeMs: { ...(parsed.bestTimeMs || {}) },
      dailyCompleted: { ...(parsed.dailyCompleted || {}) },
      parCleared: { ...(parsed.parCleared || {}) },
      bossDefeated: { ...(parsed.bossDefeated || {}) },
      timeRushBest: { ...base.timeRushBest, ...(parsed.timeRushBest || {}) },
      zenCleared: Number(parsed.zenCleared) || 0,
      achievements: { ...(parsed.achievements || {}) },
      stats: { ...base.stats, ...(parsed.stats || {}) },
      rewardGateMode: parsed.rewardGateMode === REWARD_GATE_MODES.OFF
        ? REWARD_GATE_MODES.OFF
        : REWARD_GATE_MODES.PLACEHOLDER,
      dailyRevive: {
        ...base.dailyRevive,
        ...(parsed.dailyRevive && typeof parsed.dailyRevive === 'object' ? parsed.dailyRevive : {}),
      },
      unlockedLevel: Math.max(1, Math.min(TOTAL_LEVELS, Number(parsed.unlockedLevel) || 1)),
      currentLevel: Math.max(1, Math.min(TOTAL_LEVELS, Number(parsed.currentLevel) || 1)),
    };
  } catch {
    return base;
  }
}

export function persistSave(save, storage = getDefaultStorage()) {
  try {
    storage.setItem(SAVE_KEY, JSON.stringify(save));
    return true;
  } catch {
    return false;
  }
}

export function calculateStars(level, moves, elapsedMs, hintsUsed = 0, starCap = 3) {
  return computeStarRating(level, moves, elapsedMs, hintsUsed, starCap);
}

/**
 * Total cross-mode star pool used to unlock palettes & showcase mastery.
 */
export function getTotalStars(save) {
  let sum = 0;
  for (const val of Object.values(save.stars || {})) {
    sum += Number(val) || 0;
  }
  for (const rec of Object.values(save.parCleared || {})) {
    sum += Number(rec && rec.stars) || 0;
  }
  for (const rec of Object.values(save.bossDefeated || {})) {
    sum += Number(rec && rec.stars) || 0;
  }
  const zenBonus = Math.min(10, Math.floor((Number(save.zenCleared) || 0) / 2));
  sum += zenBonus;
  return sum;
}

export function getUnlockedPalettes(save) {
  const total = getTotalStars(save);
  return PALETTES.filter((p) => total >= p.unlockStars).map((p) => p.id);
}

export function isPaletteUnlocked(save, paletteId) {
  const p = PALETTES.find((x) => x.id === paletteId);
  if (!p) return false;
  return getTotalStars(save) >= p.unlockStars;
}

export function getClearedCount(save) {
  return Object.keys(save.stars || {}).length;
}

export function getBossDefeatedCount(save) {
  return Object.keys(save.bossDefeated || {}).length;
}

export function getUnlockedAchievements(save) {
  return Object.keys(save.achievements || {});
}

function isNextCalendarDay(prevDateKey, currDateKey) {
  if (!prevDateKey || !currDateKey) return false;
  const a = new Date(`${prevDateKey}T00:00:00Z`);
  const b = new Date(`${currDateKey}T00:00:00Z`);
  const diffDays = Math.round((b.getTime() - a.getTime()) / 86400000);
  return diffDays === 1;
}

function evaluateAndGrantAchievements(nextSave, context = {}) {
  const unlocked = { ...(nextSave.achievements || {}) };
  const newlyUnlocked = [];
  const grant = (id) => {
    if (!unlocked[id]) {
      unlocked[id] = Date.now();
      const meta = ACHIEVEMENTS.find((a) => a.id === id);
      if (meta) newlyUnlocked.push(meta);
    }
  };

  if (nextSave.stars && Number(nextSave.stars['1']) > 0) grant('first_clear');
  if (context.noHintThreeStar) grant('no_hint_master');
  if ((nextSave.stats.maxCombo || 0) >= 4 || (context.maxCombo || 0) >= 4) grant('combo_4');
  if ((nextSave.bestStreak || 0) >= 5) grant('streak_5');
  if (Object.values(nextSave.parCleared || {}).some((r) => r && r.medal === 'S')) grant('par_gold');
  if ((nextSave.timeRushBest && nextSave.timeRushBest.highScore) >= 500) grant('rush_500');
  const bossCount = Object.keys(nextSave.bossDefeated || {}).length;
  if (bossCount >= 1) grant('boss_first');
  if (bossCount >= BOSS_SPECS.length) grant('boss_all');
  if ((nextSave.zenCleared || 0) >= 3) grant('zen_3');
  if (context.survivedDeadKnot || (nextSave.stats.knotRecoveries || 0) >= 1) grant('knot_survivor');

  return {
    save: { ...nextSave, achievements: unlocked },
    newlyUnlockedAchievements: newlyUnlocked,
  };
}

export function recordLevelClear(
  save,
  level,
  { moves, elapsedMs, hintsUsed = 0, starCap = 3, maxCombo = 0, survivedDeadKnot = false },
  storage = getDefaultStorage()
) {
  const prevUnlocked = new Set(getUnlockedPalettes(save));
  const earnedStars = calculateStars(level, moves, elapsedMs, hintsUsed, starCap);
  const idKey = String(level.id);
  const prevStars = Number(save.stars[idKey]) || 0;
  const prevMoves = save.bestMoves[idKey];
  const prevTime = save.bestTimeMs[idKey];

  const isNoHintThreeStar = level.id >= 4 && earnedStars === 3 && hintsUsed === 0;

  let nextSave = {
    ...save,
    stars: { ...save.stars, [idKey]: Math.max(prevStars, earnedStars) },
    bestMoves: {
      ...save.bestMoves,
      [idKey]: prevMoves == null ? moves : Math.min(prevMoves, moves),
    },
    bestTimeMs: {
      ...save.bestTimeMs,
      [idKey]: prevTime == null ? elapsedMs : Math.min(prevTime, elapsedMs),
    },
    unlockedLevel: Math.min(TOTAL_LEVELS, Math.max(save.unlockedLevel, level.id + 1)),
    currentLevel: Math.min(TOTAL_LEVELS, level.id < TOTAL_LEVELS ? level.id + 1 : level.id),
    currentStreak: (save.currentStreak || 0) + 1,
    bestStreak: Math.max(save.bestStreak || 0, (save.currentStreak || 0) + 1),
    stats: {
      ...save.stats,
      totalCleared: (save.stats.totalCleared || 0) + 1,
      maxCombo: Math.max(save.stats.maxCombo || 0, maxCombo),
      noHintThreeStars: (save.stats.noHintThreeStars || 0) + (isNoHintThreeStar ? 1 : 0),
      knotRecoveries: (save.stats.knotRecoveries || 0) + (survivedDeadKnot ? 1 : 0),
    },
  };

  const ach = evaluateAndGrantAchievements(nextSave, {
    noHintThreeStar: isNoHintThreeStar,
    maxCombo,
    survivedDeadKnot,
  });
  nextSave = ach.save;

  const nowUnlocked = getUnlockedPalettes(nextSave);
  const newlyUnlockedPalettes = nowUnlocked
    .filter((id) => !prevUnlocked.has(id))
    .map((id) => PALETTES.find((p) => p.id === id));

  persistSave(nextSave, storage);

  return {
    save: nextSave,
    earnedStars,
    isNewBest: earnedStars > prevStars,
    newlyUnlockedPalettes,
    newlyUnlockedAchievements: ach.newlyUnlockedAchievements,
  };
}

export function recordParClear(
  save,
  stageId,
  { medal, earnedStars, moves, maxCombo = 0, survivedDeadKnot = false },
  storage = getDefaultStorage()
) {
  const prevUnlocked = new Set(getUnlockedPalettes(save));
  const key = String(stageId);
  const prev = save.parCleared[key];
  const medalRank = { S: 3, A: 2, B: 1 };
  const bestMedal = prev && (medalRank[prev.medal] || 0) > (medalRank[medal] || 0) ? prev.medal : medal;

  let nextSave = {
    ...save,
    parCleared: {
      ...save.parCleared,
      [key]: {
        medal: bestMedal,
        stars: Math.max(prev ? prev.stars : 0, earnedStars),
        moves: prev ? Math.min(prev.moves, moves) : moves,
      },
    },
    currentStreak: (save.currentStreak || 0) + 1,
    bestStreak: Math.max(save.bestStreak || 0, (save.currentStreak || 0) + 1),
    stats: {
      ...save.stats,
      totalCleared: (save.stats.totalCleared || 0) + 1,
      maxCombo: Math.max(save.stats.maxCombo || 0, maxCombo),
      knotRecoveries: (save.stats.knotRecoveries || 0) + (survivedDeadKnot ? 1 : 0),
    },
  };

  const ach = evaluateAndGrantAchievements(nextSave, { maxCombo, survivedDeadKnot });
  nextSave = ach.save;

  const newlyUnlockedPalettes = getUnlockedPalettes(nextSave)
    .filter((id) => !prevUnlocked.has(id))
    .map((id) => PALETTES.find((p) => p.id === id));

  persistSave(nextSave, storage);
  return {
    save: nextSave,
    earnedStars,
    medal: bestMedal,
    newlyUnlockedPalettes,
    newlyUnlockedAchievements: ach.newlyUnlockedAchievements,
  };
}

export function recordTimeRushEnd(
  save,
  { totalScore, stagesCleared, maxCombo = 0 },
  storage = getDefaultStorage()
) {
  const prev = save.timeRushBest || { highScore: 0, maxStages: 0, bestCombo: 0, runs: 0 };
  const isNewHigh = totalScore > prev.highScore;

  let nextSave = {
    ...save,
    timeRushBest: {
      highScore: Math.max(prev.highScore, totalScore),
      maxStages: Math.max(prev.maxStages, stagesCleared),
      bestCombo: Math.max(prev.bestCombo, maxCombo),
      runs: (prev.runs || 0) + 1,
    },
    stats: {
      ...save.stats,
      totalCleared: (save.stats.totalCleared || 0) + stagesCleared,
      maxCombo: Math.max(save.stats.maxCombo || 0, maxCombo),
    },
  };

  const ach = evaluateAndGrantAchievements(nextSave, { maxCombo });
  nextSave = ach.save;

  persistSave(nextSave, storage);
  return {
    save: nextSave,
    isNewHigh,
    newlyUnlockedAchievements: ach.newlyUnlockedAchievements,
  };
}

export function recordBossDefeat(
  save,
  bossId,
  { earnedStars, moves, elapsedMs, maxCombo = 0, survivedDeadKnot = false },
  storage = getDefaultStorage()
) {
  const prevUnlocked = new Set(getUnlockedPalettes(save));
  const key = String(bossId);
  const prev = save.bossDefeated[key];

  let nextSave = {
    ...save,
    bossDefeated: {
      ...save.bossDefeated,
      [key]: {
        stars: Math.max(prev ? prev.stars : 0, earnedStars),
        moves: prev ? Math.min(prev.moves, moves) : moves,
        timeMs: prev ? Math.min(prev.timeMs, elapsedMs) : elapsedMs,
      },
    },
    currentStreak: (save.currentStreak || 0) + 1,
    bestStreak: Math.max(save.bestStreak || 0, (save.currentStreak || 0) + 1),
    stats: {
      ...save.stats,
      totalCleared: (save.stats.totalCleared || 0) + 1,
      maxCombo: Math.max(save.stats.maxCombo || 0, maxCombo),
      knotRecoveries: (save.stats.knotRecoveries || 0) + (survivedDeadKnot ? 1 : 0),
    },
  };

  const ach = evaluateAndGrantAchievements(nextSave, { maxCombo, survivedDeadKnot });
  nextSave = ach.save;

  const newlyUnlockedPalettes = getUnlockedPalettes(nextSave)
    .filter((id) => !prevUnlocked.has(id))
    .map((id) => PALETTES.find((p) => p.id === id));

  persistSave(nextSave, storage);
  return {
    save: nextSave,
    earnedStars,
    newlyUnlockedPalettes,
    newlyUnlockedAchievements: ach.newlyUnlockedAchievements,
  };
}

export function recordZenClear(save, { maxCombo = 0 } = {}, storage = getDefaultStorage()) {
  const prevUnlocked = new Set(getUnlockedPalettes(save));
  let nextSave = {
    ...save,
    zenCleared: (save.zenCleared || 0) + 1,
    stats: {
      ...save.stats,
      totalCleared: (save.stats.totalCleared || 0) + 1,
      maxCombo: Math.max(save.stats.maxCombo || 0, maxCombo),
    },
  };

  const ach = evaluateAndGrantAchievements(nextSave, { maxCombo });
  nextSave = ach.save;

  const newlyUnlockedPalettes = getUnlockedPalettes(nextSave)
    .filter((id) => !prevUnlocked.has(id))
    .map((id) => PALETTES.find((p) => p.id === id));

  persistSave(nextSave, storage);
  return {
    save: nextSave,
    zenCleared: nextSave.zenCleared,
    newlyUnlockedPalettes,
    newlyUnlockedAchievements: ach.newlyUnlockedAchievements,
  };
}

export function recordDailyClear(
  save,
  dateKey,
  { moves, elapsedMs, level, hintsUsed = 0, starCap = 3, maxCombo = 0, survivedDeadKnot = false },
  storage = getDefaultStorage()
) {
  const earnedStars = calculateStars(level, moves, elapsedMs, hintsUsed, starCap);
  const alreadyDone = Boolean(save.dailyCompleted && save.dailyCompleted[dateKey]);

  let dailyStreak = save.dailyStreak || 0;
  if (!alreadyDone) {
    if (isNextCalendarDay(save.lastDailyDate, dateKey)) {
      dailyStreak += 1;
    } else if (save.lastDailyDate !== dateKey) {
      dailyStreak = 1;
    }
  }

  const prev = save.dailyCompleted[dateKey];
  let nextSave = {
    ...save,
    dailyCompleted: {
      ...save.dailyCompleted,
      [dateKey]: {
        stars: Math.max(prev ? prev.stars : 0, earnedStars),
        moves: prev ? Math.min(prev.moves, moves) : moves,
        timeMs: prev ? Math.min(prev.timeMs, elapsedMs) : elapsedMs,
      },
    },
    dailyStreak,
    lastDailyDate: dateKey,
    currentStreak: (save.currentStreak || 0) + 1,
    bestStreak: Math.max(save.bestStreak || 0, (save.currentStreak || 0) + 1),
    stats: {
      ...save.stats,
      totalCleared: (save.stats.totalCleared || 0) + 1,
      maxCombo: Math.max(save.stats.maxCombo || 0, maxCombo),
      knotRecoveries: (save.stats.knotRecoveries || 0) + (survivedDeadKnot ? 1 : 0),
    },
  };

  const ach = evaluateAndGrantAchievements(nextSave, { maxCombo, survivedDeadKnot });
  nextSave = ach.save;

  persistSave(nextSave, storage);
  return {
    save: nextSave,
    earnedStars,
    dailyStreak,
    newlyUnlockedAchievements: ach.newlyUnlockedAchievements,
  };
}

export function recordLevelRetryOrFail(save, levelId, storage = getDefaultStorage()) {
  // Levels 1-3 have no failure/retry penalty (SPEC §2)
  if (levelId >= 1 && levelId <= 3) {
    return save;
  }
  if ((save.currentStreak || 0) === 0) return save;
  const nextSave = { ...save, currentStreak: 0 };
  persistSave(nextSave, storage);
  return nextSave;
}

export function updatePreferences(save, patch, storage = getDefaultStorage()) {
  const nextSave = { ...save };
  if (patch.theme === 'earbud' || patch.theme === 'yarn') {
    nextSave.theme = patch.theme;
  }
  if (patch.palette && isPaletteUnlocked(save, patch.palette)) {
    nextSave.palette = patch.palette;
  }
  if (typeof patch.soundEnabled === 'boolean') {
    nextSave.soundEnabled = patch.soundEnabled;
  }
  if (patch.rewardGateMode === REWARD_GATE_MODES.OFF || patch.rewardGateMode === REWARD_GATE_MODES.PLACEHOLDER) {
    nextSave.rewardGateMode = patch.rewardGateMode;
  }
  persistSave(nextSave, storage);
  return nextSave;
}
