import test from 'node:test';
import assert from 'node:assert/strict';
import { HINT_CONFIG } from '../src/constants.js';
import {
  generateLevel,
  generateParLevel,
  generateTimeRushLevel,
  generateBossLevel,
  generateZenLevel,
} from '../src/levels.js';
import {
  createModeSession,
  canUseHint,
  consumeHint,
  tickModeTimer,
  reviveSession,
  applyMoveResult,
  evaluateModeClear,
} from '../src/modes.js';

test('Hint economy: formal levels enforce charge limit, cooldown, and 2-star cap; tutorial & Zen are free', () => {
  const l4 = generateLevel(4);
  const sess = createModeSession('classic', l4);
  assert.equal(sess.hintsRemaining, HINT_CONFIG.classicCharges);
  assert.equal(sess.starCap, 3);

  // Use 1st hint at t=1000ms
  const r1 = consumeHint(sess, 1000);
  assert.equal(r1.ok, true);
  assert.equal(r1.isFree, false);
  assert.equal(sess.hintsRemaining, HINT_CONFIG.classicCharges - 1);
  assert.equal(sess.starCap, HINT_CONFIG.starCapOnUse);

  // Immediately blocked by cooldown at t=2000ms
  const checkCool = canUseHint(sess, 2000);
  assert.equal(checkCool.allowed, false);
  assert.equal(checkCool.reason, 'cooldown');
  assert.ok(checkCool.cooldownSec > 0);

  // Allowed again after duration + cooldown
  const afterCool = 1000 + HINT_CONFIG.durationMs + HINT_CONFIG.cooldownMs + 10;
  const r2 = consumeHint(sess, afterCool);
  assert.equal(r2.ok, true);
  assert.equal(sess.hintsRemaining, 0);

  // 3rd hint rejected (no charges left)
  const checkEmpty = canUseHint(sess, afterCool + 30000);
  assert.equal(checkEmpty.allowed, false);
  assert.equal(checkEmpty.reason, 'no_charges');

  // Even with optimal moves, star rating is capped at 2★ after using hints
  const clear = evaluateModeClear(sess, 4000);
  assert.ok(clear.earnedStars <= 2, `expected <= 2 stars after hint, got ${clear.earnedStars}`);

  // Zen mode has unlimited free hints with no cooldown or star cap
  const zenLv = generateZenLevel('calm', 1);
  const zenSess = createModeSession('zen', zenLv);
  const z1 = consumeHint(zenSess, 1000);
  const z2 = consumeHint(zenSess, 1100);
  assert.equal(z1.ok, true);
  assert.equal(z1.isFree, true);
  assert.equal(z2.ok, true);
  assert.equal(zenSess.starCap, 3);
});

test('Par Challenge rules: S/A/B medal scoring, tightening move penalty, and out-of-moves failure', () => {
  const parLv = generateParLevel(1);
  const par = parLv.parMoves;

  // S medal: clear within parMoves & 0 hints
  const sSess = createModeSession('par_challenge', parLv);
  sSess.moves = par;
  const sClear = evaluateModeClear(sSess, 6000);
  assert.equal(sClear.medal, 'S');
  assert.equal(sClear.earnedStars, 3);

  // A medal: par + 1
  const aSess = createModeSession('par_challenge', parLv);
  aSess.moves = par + 1;
  const aClear = evaluateModeClear(aSess, 6000);
  assert.equal(aClear.medal, 'A');
  assert.equal(aClear.earnedStars, 2);

  // B medal: par + 2 (moveLimit)
  const bSess = createModeSession('par_challenge', parLv);
  bSess.moves = par + 2;
  const bClear = evaluateModeClear(bSess, 6000);
  assert.equal(bClear.medal, 'B');
  assert.equal(bClear.earnedStars, 1);

  // Out-of-moves failure including tightening +1 penalty move
  const fSess = createModeSession('par_challenge', parLv);
  fSess.moves = fSess.moveLimit - 2;
  const out = applyMoveResult(fSess, {
    crossingsBefore: 4,
    crossingsAfter: 6,
    tightening: { tightened: true, deadKnot: true, penaltyMoves: 1, timePenaltySec: 3, tension: 0.7, knotState: 'dead_knot' },
  });
  assert.equal(out.moveCost, 2, '1 drag + 1 penalty = 2 moves');
  assert.equal(out.failed, true);
  assert.equal(out.failReason, 'out_of_moves');
  assert.equal(fSess.status, 'failed');
});

test('Timed Rush rules: combo score multiplier, clear +12s time bonus, tightening -3s penalty & timeout fail', () => {
  const rushLv = generateTimeRushLevel(1, 1);
  const sess = createModeSession('time_rush', rushLv, { timeLimitSec: 30 });
  assert.equal(sess.timeRemainingSec, 30);

  // 2 consecutive uncross moves build combo & score
  const m1 = applyMoveResult(sess, {
    crossingsBefore: 6,
    crossingsAfter: 4,
    tightening: { tightened: false, deadKnot: false, penaltyMoves: 0, timePenaltySec: 0, tension: 0.3, knotState: 'loose' },
  });
  assert.equal(m1.combo, 1);
  assert.equal(m1.pointsGained, 30);

  const m2 = applyMoveResult(sess, {
    crossingsBefore: 4,
    crossingsAfter: 2,
    tightening: { tightened: false, deadKnot: false, penaltyMoves: 0, timePenaltySec: 0, tension: 0.2, knotState: 'loose' },
  });
  assert.equal(m2.combo, 2);
  assert.equal(m2.pointsGained, 60, '2x combo multiplier doubles uncross score');

  // Wrong-direction tightening resets combo & deducts 3s
  const m3 = applyMoveResult(sess, {
    crossingsBefore: 2,
    crossingsAfter: 4,
    tightening: { tightened: true, deadKnot: true, penaltyMoves: 1, timePenaltySec: 3, tension: 0.6, knotState: 'dead_knot' },
  });
  assert.equal(m3.combo, 0);
  assert.equal(sess.timeRemainingSec, 27);

  // Clearing stage awards stageScore & +12s time bonus
  const clear = evaluateModeClear(sess, 8000);
  assert.ok(clear.stageScore > 100);
  assert.equal(clear.timeBonusSec, 12);
  assert.equal(sess.timeRemainingSec, 39);
  assert.equal(sess.rushStagesCleared, 1);

  // Ticking timer down to 0 triggers timeout failure
  sess.status = 'playing';
  const tick1 = tickModeTimer(sess, 20);
  assert.equal(tick1.expired, false);
  assert.equal(tick1.remainingSec, 19);
  const tick2 = tickModeTimer(sess, 25);
  assert.equal(tick2.expired, true);
  assert.equal(sess.status, 'failed');
  assert.equal(sess.failReason, 'timeout');
});

test('Boss mode rules: multi-phase HP transitions (50% -> Phase 2, 20% -> Phase 3) & victory scoring', () => {
  const bossLv = generateBossLevel(1);
  const sess = createModeSession('boss', bossLv);
  assert.equal(sess.bossPhase, 1);
  assert.equal(sess.bossMaxHp, bossLv.initialLocks || bossLv.initialCrossings);

  // Drop remaining locks below 50% -> Phase 2
  const half = Math.floor(sess.bossMaxHp * 0.45);
  const o1 = applyMoveResult(sess, {
    crossingsBefore: sess.bossMaxHp,
    crossingsAfter: half,
    locksBefore: sess.bossMaxHp,
    locksAfter: half,
    isUntangled: false,
    tightening: { tightened: false, deadKnot: false, penaltyMoves: 0, timePenaltySec: 0, tension: 0.5, knotState: 'tangled' },
  });
  assert.equal(o1.bossPhaseChanged, true);
  assert.equal(sess.bossPhase, 2);

  // Drop remaining locks below 20% -> Phase 3
  const low = Math.max(1, Math.floor(sess.bossMaxHp * 0.15));
  const o2 = applyMoveResult(sess, {
    crossingsBefore: half,
    crossingsAfter: low,
    locksBefore: half,
    locksAfter: low,
    isUntangled: false,
    tightening: { tightened: false, deadKnot: false, penaltyMoves: 0, timePenaltySec: 0, tension: 0.2, knotState: 'loose' },
  });
  assert.equal(o2.bossPhaseChanged, true);
  assert.equal(sess.bossPhase, 3);

  // Clear Boss -> victory with 3 stars
  const clear = evaluateModeClear(sess, 25000);
  assert.equal(clear.bossId, 1);
  assert.equal(clear.earnedStars, 3);
});

test('Topological win guard: 0 crossings with active peg wrap (isUntangled=false) does NOT clear level', () => {
  const l7 = generateLevel(7);
  const sess = createModeSession('classic', l7);
  const out = applyMoveResult(sess, {
    crossingsBefore: 2,
    crossingsAfter: 0,
    locksBefore: 3,
    locksAfter: 1,
    isUntangled: false,
    tightening: { tightened: false, deadKnot: false, penaltyMoves: 0, timePenaltySec: 0, tension: 0.1, knotState: 'loose' },
  });
  assert.equal(out.cleared, false, '0 crossings with remaining peg wrap MUST NOT clear level');
  assert.equal(sess.status, 'playing');
});

test('Zen mode rules: strictly zero step penalty and zero failure even on many moves/tightenings', () => {
  const zenLv = generateZenLevel('flow', 1);
  const sess = createModeSession('zen', zenLv);
  assert.equal(sess.penaltyEnabled, false);
  assert.equal(sess.moveLimit, null);

  for (let i = 0; i < 20; i++) {
    const out = applyMoveResult(sess, {
      crossingsBefore: 10,
      crossingsAfter: 12,
      tightening: { tightened: true, deadKnot: true, penaltyMoves: 1, timePenaltySec: 3, tension: 0.8, knotState: 'dead_knot' },
    });
    assert.equal(out.penaltyMoves, 0, 'Zen mode never applies step penalty');
    assert.equal(out.failed, false, 'Zen mode never fails');
  }
  assert.equal(sess.status, 'playing');
});

test('Classic failure rules: L1-3 never fail; L4 fails on par moves exhausted; L8 fails on timeout or moves exhausted', () => {
  // Levels 1-3: strictly zero failure regardless of move count
  for (const id of [1, 2, 3]) {
    const lv = generateLevel(id);
    const sess = createModeSession('classic', lv);
    assert.equal(sess.moveLimit, null);
    assert.equal(sess.timeLimitSec, null);
    for (let i = 0; i < 25; i++) {
      const out = applyMoveResult(sess, {
        crossingsBefore: 6,
        crossingsAfter: 6,
        tightening: { tightened: false, deadKnot: false, penaltyMoves: 0, timePenaltySec: 0, tension: 0.4, knotState: 'tangled' },
      });
      assert.equal(out.failed, false, `L${id} must never fail`);
    }
    assert.equal(sess.status, 'playing');
  }

  // Level 4: step limit (par) enforced -> out_of_moves fail
  const l4 = generateLevel(4);
  const s4 = createModeSession('classic', l4);
  assert.equal(s4.moveLimit, l4.par);
  assert.equal(s4.timeLimitSec, null);
  for (let i = 0; i < s4.moveLimit - 1; i++) {
    const out = applyMoveResult(s4, {
      crossingsBefore: 8,
      crossingsAfter: 6,
      tightening: { tightened: false, deadKnot: false, penaltyMoves: 0, timePenaltySec: 0, tension: 0.3, knotState: 'loose' },
    });
    assert.equal(out.failed, false);
  }
  const failMove = applyMoveResult(s4, {
    crossingsBefore: 6,
    crossingsAfter: 4,
    tightening: { tightened: false, deadKnot: false, penaltyMoves: 0, timePenaltySec: 0, tension: 0.2, knotState: 'loose' },
  });
  assert.equal(failMove.failed, true);
  assert.equal(failMove.failReason, 'out_of_moves');
  assert.equal(s4.status, 'failed');

  // Revive on L4 refills moves to 0 (full par available again) and restores playing state
  const rev4 = reviveSession(s4);
  assert.equal(rev4.ok, true);
  assert.equal(s4.status, 'playing');
  assert.equal(s4.failReason, null);
  assert.equal(s4.moves, 0);
  assert.equal(rev4.movesRefilledTo, l4.par);

  // Level 8: timed + step limit -> timeout triggers failed state, revive adds time & restores playing
  const l8 = generateLevel(8);
  const s8 = createModeSession('classic', l8);
  assert.ok(s8.timeLimitSec > 0, 'L8 must have positive timeLimitSec');
  const tickHalf = tickModeTimer(s8, s8.timeLimitSec - 5);
  assert.equal(tickHalf.expired, false);
  assert.equal(s8.status, 'playing');

  const tickEnd = tickModeTimer(s8, 6);
  assert.equal(tickEnd.expired, true);
  assert.equal(s8.status, 'failed');
  assert.equal(s8.failReason, 'timeout');

  const rev8 = reviveSession(s8);
  assert.equal(rev8.ok, true);
  assert.equal(s8.status, 'playing');
  assert.ok(s8.timeRemainingSec >= 20, `expected revive time refill, got ${s8.timeRemainingSec}`);
  assert.equal(s8.moves, 0);
});
