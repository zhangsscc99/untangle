// Multi-mode rules engine for Pull-to-Unwind (classic, par, rush, boss, zen, daily; zero DOM deps)

import { GAME_MODES, HINT_CONFIG, REVIVE_CONFIG, UNWIND_CONFIG } from './constants.js';
import {
  generateLevel,
  generateDailyLevel,
  generateBossLevel,
  generateParLevel,
  generateTimeRushLevel,
  generateZenLevel,
} from './levels.js';

export function computeStarRating(level, moves, elapsedMs, hintsUsed = 0, starCap = 3) {
  const safeMoves = Math.max(1, moves);
  const elapsedSec = Math.max(0, elapsedMs / 1000);
  const baseMin = Math.max(1, level.minMoves || level.layerCount || 1);

  const par3Moves = level.id === 1 ? baseMin + 1 : baseMin;
  const par3Sec = Math.max(28, baseMin * 6.5 + 16);
  const par2Moves = Math.ceil(baseMin * 1.35) + 1;

  let stars = 1;
  if (safeMoves <= par3Moves && elapsedSec <= par3Sec && hintsUsed === 0) {
    stars = 3;
  } else if (safeMoves <= par2Moves) {
    stars = 2;
  }

  return Math.max(1, Math.min(starCap, stars));
}

export function generateLevelForMode(modeId, options = {}) {
  switch (modeId) {
    case 'par_challenge':
      return generateParLevel(options.stageId || 1);
    case 'time_rush':
      return generateTimeRushLevel(options.stageIndex || 1, options.runSeed || 1);
    case 'boss':
      return generateBossLevel(options.bossId || 1);
    case 'zen':
      return generateZenLevel(options.zenTier || 'flow', options.stageIndex || 1);
    case 'daily':
      return generateDailyLevel(options.dateKey);
    case 'classic':
    default:
      return generateLevel(options.levelId || 1);
  }
}

export function getInitialHints(modeId, level) {
  if (modeId === 'zen') return Infinity;
  if (modeId === 'classic' && level && level.id >= 1 && level.id <= 3) return Infinity;
  if (modeId === 'par_challenge') return HINT_CONFIG.parCharges;
  if (modeId === 'time_rush') return HINT_CONFIG.rushCharges;
  if (modeId === 'boss') return HINT_CONFIG.bossCharges;
  if (modeId === 'daily') return HINT_CONFIG.dailyCharges;
  return HINT_CONFIG.classicCharges;
}

export function isPenaltyEnabledFor(modeId, level) {
  if (modeId === 'zen') return false;
  if (modeId === 'classic' && level && level.id >= 1 && level.id <= 3) return false;
  return true;
}

export function createModeSession(modeId, level, options = {}) {
  const modeCfg = GAME_MODES[modeId] || GAME_MODES.classic;
  const isTutorial = modeId === 'classic' && level && level.id >= 1 && level.id <= 3;

  let timeLimitSec = null;
  if (modeId === 'time_rush') {
    timeLimitSec = Math.max(2, Number(options.timeLimitSec) || modeCfg.defaultTimeSec || 90);
  } else if (modeId === 'classic' && level && level.timeLimitSec !== null && level.timeLimitSec !== undefined) {
    timeLimitSec = options.timeLimitSec !== undefined && options.timeLimitSec !== null
      ? Math.max(2, Number(options.timeLimitSec))
      : Number(level.timeLimitSec);
  }

  const totalLayers = level ? Math.max(1, level.layerCount || level.initialLayers || 1) : 1;

  return {
    modeId,
    level,
    isTutorial,
    penaltyEnabled: isPenaltyEnabledFor(modeId, level),
    moveLimit: level && level.moveLimit !== undefined ? level.moveLimit : null,
    moves: 0,
    totalMovesSpent: 0,
    revivesUsed: 0,
    penaltyMovesTotal: 0,
    snagCount: 0,
    combo: 0,
    maxCombo: 0,
    score: options.carryScore || 0,
    rushStagesCleared: options.rushStagesCleared || 0,
    rushRunSeed: options.runSeed || 1,
    timeLimitSec,
    timeRemainingSec: options.carryTimeSec !== undefined ? options.carryTimeSec : timeLimitSec,
    hintsRemaining: getInitialHints(modeId, level),
    hintsUsed: 0,
    hintCooldownUntilMs: 0,
    starCap: 3,
    wasSnagCinched: false,
    hadSnagCinch: false,
    knotState: 'ready', // 'ready' | 'snagged' | 'cinched'
    bossMaxHp: totalLayers,
    bossPhase: 1,
    status: 'playing', // 'playing' | 'won' | 'failed'
    failReason: null, // 'out_of_moves' | 'timeout'
  };
}

export function canUseHint(session, nowMs = 0) {
  if (!session || session.status !== 'playing') {
    return { allowed: false, reason: 'not_playing', cooldownSec: 0 };
  }
  if (session.hintsRemaining <= 0) {
    return { allowed: false, reason: 'no_charges', cooldownSec: 0 };
  }
  if (session.modeId !== 'zen' && !session.isTutorial && nowMs < session.hintCooldownUntilMs) {
    const cooldownSec = Math.ceil((session.hintCooldownUntilMs - nowMs) / 1000);
    return { allowed: false, reason: 'cooldown', cooldownSec };
  }
  return { allowed: true, reason: null, cooldownSec: 0 };
}

export function consumeHint(session, nowMs = 0) {
  const check = canUseHint(session, nowMs);
  if (!check.allowed) return { ok: false, ...check };

  const isFree = session.modeId === 'zen' || session.isTutorial;
  session.hintsUsed += 1;
  if (!isFree) {
    session.hintsRemaining = Math.max(0, session.hintsRemaining - 1);
    session.hintCooldownUntilMs = nowMs + HINT_CONFIG.durationMs + HINT_CONFIG.cooldownMs;
    session.starCap = Math.min(session.starCap, HINT_CONFIG.starCapOnUse);
  }
  return {
    ok: true,
    isFree,
    hintsRemaining: session.hintsRemaining,
    starCap: session.starCap,
    cooldownUntilMs: session.hintCooldownUntilMs,
  };
}

export function tickModeTimer(session, dtSec) {
  if (!session || session.timeLimitSec === null || session.timeRemainingSec === null || session.status !== 'playing') {
    return { expired: false, remainingSec: session ? session.timeRemainingSec : null };
  }
  const safeDt = Math.max(0, dtSec);
  session.timeRemainingSec = Math.max(0, session.timeRemainingSec - safeDt);
  if (session.timeRemainingSec <= 0) {
    session.status = 'failed';
    session.failReason = 'timeout';
    return { expired: true, remainingSec: 0 };
  }
  return { expired: false, remainingSec: session.timeRemainingSec };
}

/**
 * Revive a failed session in-place while preserving exact remaining tangle layers & unwound progress!
 */
export function reviveSession(session) {
  if (!session || session.status !== 'failed') {
    return { ok: false, reason: 'not_failed' };
  }

  const prevReason = session.failReason;
  let movesRefilledTo = null;
  let timeAddedSec = 0;

  if (session.moveLimit !== null) {
    session.moves = 0;
    movesRefilledTo = session.moveLimit;
  }

  if (session.timeLimitSec !== null && session.timeRemainingSec !== null) {
    if (session.modeId === 'time_rush') {
      timeAddedSec = REVIVE_CONFIG.rushTimeReviveBonusSec;
      session.timeRemainingSec += timeAddedSec;
    } else if (prevReason === 'timeout' || session.timeRemainingSec <= 0) {
      timeAddedSec = Math.min(session.timeLimitSec, REVIVE_CONFIG.classicTimeReviveBonusSec);
      session.timeRemainingSec = timeAddedSec;
    } else if (session.timeRemainingSec < REVIVE_CONFIG.minTimeAfterMoveReviveSec) {
      const target = Math.min(session.timeLimitSec, REVIVE_CONFIG.minTimeAfterMoveReviveSec);
      timeAddedSec = Math.max(0, target - session.timeRemainingSec);
      session.timeRemainingSec = target;
    }
  }

  session.revivesUsed = (session.revivesUsed || 0) + 1;
  session.wasSnagCinched = false;
  session.knotState = 'ready';
  session.status = 'playing';
  session.failReason = null;

  return {
    ok: true,
    prevReason,
    movesRefilledTo,
    timeAddedSec,
    timeRemainingSec: session.timeRemainingSec,
    revivesUsed: session.revivesUsed,
  };
}

/**
 * Apply the outcome of a pull interaction (layer unwound OR blocked snag/cinch).
 * Win is ONLY granted when `isCleared === true && layersAfter === 0`.
 */
export function applyPullResult(session, {
  layersBefore,
  layersAfter,
  unwound = false,
  halfUnwound = false,
  snagged = false,
  cinched = false,
  isCleared = false,
  goalType = null,
}) {
  const unwoundDelta = Math.max(0, layersBefore - layersAfter);
  const activeGoalType = goalType || session.level?.goal?.type || 'clear_all';
  let moveCost = 0;
  let penaltyMoves = 0;
  let timePenaltySec = 0;
  let pointsGained = 0;
  let comboChanged = 0;

  if ((unwound && unwoundDelta > 0) || halfUnwound) {
    moveCost = 1;
    session.moves += 1;
    session.totalMovesSpent = (session.totalMovesSpent || 0) + 1;
    session.combo += 1;
    if (session.combo > session.maxCombo) session.maxCombo = session.combo;
    comboChanged = session.combo;
    session.knotState = 'ready';
    session.wasSnagCinched = false;

    if (session.modeId === 'time_rush' && unwoundDelta > 0) {
      const mult = Math.min(5, Math.max(1, session.combo));
      pointsGained = unwoundDelta * 20 * mult;
      session.score += pointsGained;
    }
  } else if (cinched) {
    session.snagCount += 1;
    session.combo = 0;
    session.wasSnagCinched = true;
    session.hadSnagCinch = true;
    session.knotState = 'cinched';

    if (session.penaltyEnabled) {
      penaltyMoves = 1;
      moveCost = 1;
      session.moves += 1;
      session.totalMovesSpent = (session.totalMovesSpent || 0) + 1;
      session.penaltyMovesTotal += 1;

      if (session.modeId === 'time_rush') {
        timePenaltySec = UNWIND_CONFIG.timeRushPenaltySec;
        session.timeRemainingSec = Math.max(0, session.timeRemainingSec - timePenaltySec);
      }
    }
  } else if (snagged) {
    session.snagCount += 1;
    session.knotState = 'snagged';
  }

  // Boss phase transitions based on remaining layers (<=50% -> Phase 2, <=20% -> Phase 3)
  let bossPhaseChanged = false;
  if (session.modeId === 'boss' && layersAfter > 0) {
    const ratio = layersAfter / Math.max(1, session.bossMaxHp);
    const nextPhase = ratio <= 0.2 ? 3 : ratio <= 0.5 ? 2 : 1;
    if (nextPhase > session.bossPhase) {
      session.bossPhase = nextPhase;
      bossPhaseChanged = true;
    }
  }

  let cleared = false;
  let failed = false;
  let failReason = null;

  // STRICT LAYER-CLEAR GUARD:
  // - For `clear_all` / `no_cinch`: NEVER clear if `layersAfter > 0`!
  // - For `rescue_strand` / `clear_color`: clear when `isCleared === true` (goal met!).
  const allowsRemainingOnWin = activeGoalType === 'rescue_strand' || activeGoalType === 'clear_color';
  const boardCleared = Boolean(isCleared) && (allowsRemainingOnWin || layersAfter === 0);

  if (boardCleared) {
    cleared = true;
    session.status = 'won';
  } else if (cinched && session.penaltyEnabled && activeGoalType === 'no_cinch') {
    failed = true;
    failReason = 'cinch_violated';
    session.status = 'failed';
    session.failReason = failReason;
  } else if (session.timeLimitSec !== null && session.timeRemainingSec !== null && session.timeRemainingSec <= 0) {
    failed = true;
    failReason = 'timeout';
    session.status = 'failed';
    session.failReason = failReason;
  } else if (session.moveLimit !== null && session.moves >= session.moveLimit) {
    failed = true;
    failReason = 'out_of_moves';
    session.status = 'failed';
    session.failReason = failReason;
  }

  return {
    unwoundDelta,
    moveCost,
    penaltyMoves,
    timePenaltySec,
    pointsGained,
    combo: session.combo,
    comboChanged,
    bossPhaseChanged,
    bossPhase: session.bossPhase,
    cleared,
    failed,
    failReason,
  };
}

export function evaluateModeClear(session, elapsedMs) {
  const lv = session.level;
  const moves = Math.max(1, session.moves);

  if (session.modeId === 'par_challenge') {
    const par = lv.parMoves || lv.layerCount || 4;
    let medal = 'B';
    let medalLabel = '铜勋章 · 达标抽清';
    let earnedStars = 1;
    if (moves <= par && session.hintsUsed === 0) {
      medal = 'S';
      medalLabel = '金勋章 · 零错精抽';
      earnedStars = 3;
    } else if (moves <= par + 1) {
      medal = 'A';
      medalLabel = '银勋章 · 顺畅解团';
      earnedStars = Math.min(session.starCap, 2);
    }
    return {
      modeId: 'par_challenge',
      earnedStars,
      medal,
      medalLabel,
      parMoves: par,
      moves,
      elapsedMs,
      perfect: medal === 'S',
    };
  }

  if (session.modeId === 'time_rush') {
    const speedBonus = Math.max(0, Math.round(25 - elapsedMs / 1000)) * 6;
    const stageScore = 100 + (lv.layerCount || 4) * 18 + session.maxCombo * 25 + speedBonus;
    const timeBonusSec = GAME_MODES.time_rush.clearBonusSec || 12;
    session.score += stageScore;
    session.rushStagesCleared += 1;
    session.timeRemainingSec += timeBonusSec;
    return {
      modeId: 'time_rush',
      stageScore,
      totalScore: session.score,
      stagesCleared: session.rushStagesCleared,
      timeBonusSec,
      timeRemainingSec: session.timeRemainingSec,
      maxCombo: session.maxCombo,
      earnedStars: session.rushStagesCleared >= 3 ? 3 : session.rushStagesCleared >= 2 ? 2 : 1,
    };
  }

  if (session.modeId === 'boss') {
    const baseMin = lv.layerCount || lv.minMoves || 10;
    const earnedStars = session.hintsUsed > 0
      ? Math.min(session.starCap, 2)
      : (moves <= baseMin + 2 ? 3 : 2);
    return {
      modeId: 'boss',
      bossId: lv.bossId || lv.id,
      bossName: lv.name,
      earnedStars,
      moves,
      elapsedMs,
      perfect: earnedStars === 3 && session.hintsUsed === 0,
    };
  }

  if (session.modeId === 'zen') {
    return {
      modeId: 'zen',
      earnedStars: 1,
      moves,
      elapsedMs,
      zenTier: lv.zenTier || 'flow',
      zenStage: lv.zenStage || 1,
    };
  }

  const earnedStars = computeStarRating(lv, moves, elapsedMs, session.hintsUsed, session.starCap);
  return {
    modeId: session.modeId,
    earnedStars,
    moves,
    elapsedMs,
    perfect: earnedStars === 3 && session.hintsUsed === 0,
  };
}
