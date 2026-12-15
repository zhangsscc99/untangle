// Persistent progress, 3-star scoring, streak tracking, daily challenge, and palette unlocks (zero DOM deps)

import { PALETTES } from './constants.js';
import { TOTAL_LEVELS } from './levels.js';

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
    version: 1,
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
    theme: 'earbud',
    palette: 'classic',
    soundEnabled: true,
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
      stars: { ...(parsed.stars || {}) },
      bestMoves: { ...(parsed.bestMoves || {}) },
      bestTimeMs: { ...(parsed.bestTimeMs || {}) },
      dailyCompleted: { ...(parsed.dailyCompleted || {}) },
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

export function calculateStars(level, moves, elapsedMs) {
  const safeMoves = Math.max(1, moves);
  const elapsedSec = Math.max(0, elapsedMs / 1000);
  const minMoves = Math.max(1, level.minMoves || 1);

  const par3Moves = level.id === 1 ? 2 : minMoves + 1;
  const par3Sec = Math.max(22, minMoves * 9 + 12);
  const par2Moves = Math.ceil(minMoves * 1.55) + 1;

  if (safeMoves <= par3Moves && elapsedSec <= par3Sec) {
    return 3;
  }
  if (safeMoves <= par2Moves) {
    return 2;
  }
  return 1;
}

export function getTotalStars(save) {
  let sum = 0;
  for (const val of Object.values(save.stars || {})) {
    sum += Number(val) || 0;
  }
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

function isNextCalendarDay(prevDateKey, currDateKey) {
  if (!prevDateKey || !currDateKey) return false;
  const a = new Date(`${prevDateKey}T00:00:00Z`);
  const b = new Date(`${currDateKey}T00:00:00Z`);
  const diffDays = Math.round((b.getTime() - a.getTime()) / 86400000);
  return diffDays === 1;
}

export function recordLevelClear(save, level, { moves, elapsedMs }, storage = getDefaultStorage()) {
  const prevUnlocked = new Set(getUnlockedPalettes(save));
  const earnedStars = calculateStars(level, moves, elapsedMs);
  const idKey = String(level.id);
  const prevStars = Number(save.stars[idKey]) || 0;
  const prevMoves = save.bestMoves[idKey];
  const prevTime = save.bestTimeMs[idKey];

  const nextSave = {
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
  };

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
  };
}

export function recordDailyClear(save, dateKey, { moves, elapsedMs, level }, storage = getDefaultStorage()) {
  const earnedStars = calculateStars(level, moves, elapsedMs);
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
  const nextSave = {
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
  };

  persistSave(nextSave, storage);
  return { save: nextSave, earnedStars, dailyStreak };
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
  persistSave(nextSave, storage);
  return nextSave;
}
