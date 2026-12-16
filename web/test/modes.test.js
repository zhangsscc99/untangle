import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateLevel,
  generateParLevel,
  generateBossLevel,
  generateTimeRushLevel,
  generateZenLevel,
} from '../src/levels.js';
import {
  createModeSession,
  canUseHint,
  consumeHint,
  tickModeTimer,
  applyPullResult,
  evaluateModeClear,
} from '../src/modes.js';

test('Classic failure rules: L1-3 never fail; L4 fails on par moves exhausted; L8 fails on timeout', () => {
  // L2 has zero penalty & never fails even on cinch pulls
  const l2 = generateLevel(2);
  const s2 = createModeSession('classic', l2);
  assert.equal(s2.penaltyEnabled, false);
  for (let i = 0; i < 15; i++) {
    const out = applyPullResult(s2, { layersBefore: 4, layersAfter: 4, cinched: true, isCleared: false });
    assert.equal(out.penaltyMoves, 0);
    assert.equal(out.failed, false);
  }
  assert.equal(s2.status, 'playing');

  // L4 has moveLimit and snag cinch penalty
  const l4 = generateLevel(4);
  const s4 = createModeSession('classic', l4);
  assert.equal(s4.penaltyEnabled, true);
  assert.ok(s4.moveLimit >= l4.layerCount);
  for (let i = 0; i < s4.moveLimit; i++) {
    applyPullResult(s4, { layersBefore: 6, layersAfter: 6, cinched: true, isCleared: false });
  }
  assert.equal(s4.status, 'failed');
  assert.equal(s4.failReason, 'out_of_moves');

  // L8 has countdown timer
  const l8 = generateLevel(8);
  const s8 = createModeSession('classic', l8);
  const t = tickModeTimer(s8, l8.timeLimitSec + 1);
  assert.equal(t.expired, true);
  assert.equal(s8.status, 'failed');
  assert.equal(s8.failReason, 'timeout');
});

test('Layer-clear win guard: remainingLayers > 0 NEVER clears even if caller passes isCleared=true', () => {
  const l1 = generateLevel(1);
  const s1 = createModeSession('classic', l1);
  const out = applyPullResult(s1, {
    layersBefore: 2,
    layersAfter: 1,
    unwound: true,
    isCleared: true, // even erroneous flag must be blocked when layersAfter > 0!
  });
  assert.equal(out.cleared, false);
  assert.equal(s1.status, 'playing');

  const out2 = applyPullResult(s1, {
    layersBefore: 1,
    layersAfter: 0,
    unwound: true,
    isCleared: true,
  });
  assert.equal(out2.cleared, true);
  assert.equal(s1.status, 'won');
});

test('Hint economy: formal levels enforce charge limit, cooldown, and 2-star cap; tutorial & Zen are free', () => {
  const l4 = generateLevel(4);
  const s4 = createModeSession('classic', l4);
  const h1 = consumeHint(s4, 1000);
  assert.equal(h1.ok, true);
  assert.equal(s4.hintsRemaining, 1);
  assert.equal(s4.starCap, 2);

  // Cooldown active immediately after use
  const blocked = canUseHint(s4, 2000);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.reason, 'cooldown');

  // Zen mode hints are free and never cap stars
  const zenLv = generateZenLevel('flow', 1);
  const sz = createModeSession('zen', zenLv);
  const hz = consumeHint(sz, 1000);
  assert.equal(hz.ok, true);
  assert.equal(hz.isFree, true);
  assert.equal(sz.starCap, 3);
});

test('Par Challenge rules: S/A/B medal scoring, snag cinch move penalty & out-of-moves fail', () => {
  const lv = generateParLevel(1);
  const s = createModeSession('par_challenge', lv);
  s.moves = lv.parMoves;
  const perfect = evaluateModeClear(s, 8000);
  assert.equal(perfect.medal, 'S');
  assert.equal(perfect.earnedStars, 3);

  const sFail = createModeSession('par_challenge', lv);
  for (let i = 0; i < lv.moveLimit; i++) {
    applyPullResult(sFail, { layersBefore: 6, layersAfter: 6, cinched: true, isCleared: false });
  }
  assert.equal(sFail.status, 'failed');
  assert.equal(sFail.failReason, 'out_of_moves');
});

test('Timed Rush rules: combo score multiplier, clear +12s bonus, cinch -3s penalty & timeout fail', () => {
  const lv = generateTimeRushLevel(1, 1);
  const s = createModeSession('time_rush', lv, { timeLimitSec: 30 });
  const r1 = applyPullResult(s, { layersBefore: 6, layersAfter: 5, unwound: true, isCleared: false });
  assert.ok(r1.pointsGained > 0);
  assert.equal(s.combo, 1);

  const beforeTime = s.timeRemainingSec;
  const rCinch = applyPullResult(s, { layersBefore: 5, layersAfter: 5, cinched: true, isCleared: false });
  assert.equal(rCinch.timePenaltySec, 3);
  assert.equal(s.timeRemainingSec, beforeTime - 3);
  assert.equal(s.combo, 0);

  const clearRes = evaluateModeClear(s, 6000);
  assert.equal(clearRes.timeBonusSec, 12);
  assert.equal(s.stagesCleared || s.rushStagesCleared, 1);

  const expired = tickModeTimer(s, 100);
  assert.equal(expired.expired, true);
  assert.equal(s.status, 'failed');
  assert.equal(s.failReason, 'timeout');
});

test('Boss mode rules: multi-phase HP transitions (50% -> Phase 2, 20% -> Phase 3)', () => {
  const lv = generateBossLevel(1); // 15 layers
  const s = createModeSession('boss', lv);
  assert.equal(s.bossPhase, 1);

  const p2 = applyPullResult(s, { layersBefore: 8, layersAfter: 7, unwound: true, isCleared: false });
  assert.equal(p2.bossPhaseChanged, true);
  assert.equal(s.bossPhase, 2);

  const p3 = applyPullResult(s, { layersBefore: 4, layersAfter: 3, unwound: true, isCleared: false });
  assert.equal(p3.bossPhaseChanged, true);
  assert.equal(s.bossPhase, 3);
});

test('Zen mode rules: strictly zero step penalty and zero failure even on many snags', () => {
  const lv = generateZenLevel('calm', 1);
  const s = createModeSession('zen', lv);
  for (let i = 0; i < 30; i++) {
    const out = applyPullResult(s, { layersBefore: 5, layersAfter: 5, cinched: true, isCleared: false });
    assert.equal(out.penaltyMoves, 0);
    assert.equal(out.failed, false);
  }
  assert.equal(s.status, 'playing');
  assert.equal(s.moves, 0);
});
