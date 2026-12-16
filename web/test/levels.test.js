import test from 'node:test';
import assert from 'node:assert/strict';
import { CHAPTERS, MECHANIC_INFO, TWIST_INFO, TANGLE_TYPES } from '../src/constants.js';
import {
  TOTAL_LEVELS,
  LEVEL_SPECS,
  BOSS_SPECS,
  PAR_SPECS,
  generateLevel,
  generateBossLevel,
  generateParLevel,
  generateTimeRushLevel,
  generateZenLevel,
  generateDailyLevel,
  verifyLevelSolvableByPulling,
} from '../src/levels.js';
import { createBoardState, getRemainingLayers, isLayerBlocked } from '../src/unwind.js';

test('total levels >= 30 and chapters cleanly partition all 36 levels', () => {
  assert.ok(TOTAL_LEVELS >= 30, 'must have >= 30 levels');
  assert.equal(TOTAL_LEVELS, 36);
  const covered = new Set();
  for (const ch of CHAPTERS) {
    for (let id = ch.start; id <= ch.end; id++) {
      assert.equal(covered.has(id), false);
      covered.add(id);
    }
  }
  assert.equal(covered.size, TOTAL_LEVELS);
});

test('Level 1 tutorial constraints & Levels 1-3 zero failure penalty', () => {
  const l1 = generateLevel(1);
  assert.equal(l1.strandCount, 2);
  assert.equal(l1.layerCount, 2);
  assert.equal(l1.minMoves, 2);
  assert.equal(l1.newMechanic, 'pull_end');
  assert.ok(MECHANIC_INFO.pull_end.tip.length > 0 && MECHANIC_INFO.pull_end.tip.length <= 36);

  for (const id of [1, 2, 3]) {
    const lv = generateLevel(id);
    assert.equal(lv.moveLimit, null, `L${id} must have no moveLimit`);
    assert.equal(lv.timeLimitSec, null, `L${id} must have no timeLimitSec`);
  }

  // L4 adds moveLimit only; L8 adds timeLimitSec
  const l4 = generateLevel(4);
  assert.ok(l4.moveLimit >= l4.layerCount);
  assert.equal(l4.timeLimitSec, null);
  assert.equal(l4.newMechanic, 'move_limit');

  const l8 = generateLevel(8);
  assert.ok(l8.timeLimitSec > 0);
  assert.equal(l8.newMechanic, 'time_limit');
});

test('difficulty metrics (strandCount, layerCount, minMoves) are strictly monotonically non-decreasing across all 36 levels', () => {
  let prevMinMoves = 0;
  for (let i = 0; i < LEVEL_SPECS.length; i++) {
    const curr = LEVEL_SPECS[i];
    const lv = generateLevel(curr.id);
    if (i > 0) {
      const prev = LEVEL_SPECS[i - 1];
      assert.ok(
        curr.strandCount >= prev.strandCount,
        `L${curr.id} strandCount (${curr.strandCount}) dropped below L${prev.id} (${prev.strandCount})`
      );
      assert.ok(
        curr.layerCount >= prev.layerCount,
        `L${curr.id} layerCount (${curr.layerCount}) dropped below L${prev.id} (${prev.layerCount})`
      );
      assert.ok(
        lv.minMoves >= prevMinMoves,
        `L${curr.id} minMoves (${lv.minMoves}) dropped below L${prev.id} (${prevMinMoves})`
      );
    }
    prevMinMoves = lv.minMoves;
  }
});

test('every level has a non-empty newTwist, no two adjacent levels share the same twist, and >= 20 distinct twists exist', () => {
  const distinct = new Set();
  for (let i = 0; i < LEVEL_SPECS.length; i++) {
    const spec = LEVEL_SPECS[i];
    assert.equal(typeof spec.newTwist, 'string', `L${spec.id} newTwist must be a string`);
    assert.ok(spec.newTwist.length > 0, `L${spec.id} newTwist must be non-empty`);
    assert.ok(TWIST_INFO[spec.newTwist], `L${spec.id} unknown newTwist: ${spec.newTwist}`);
    if (i > 0) {
      assert.notEqual(
        spec.newTwist,
        LEVEL_SPECS[i - 1].newTwist,
        `Adjacent levels L${LEVEL_SPECS[i - 1].id} and L${spec.id} share the same newTwist: ${spec.newTwist}`
      );
    }
    distinct.add(spec.newTwist);
  }
  assert.ok(distinct.size >= 20, `Expected >= 20 distinct twists across 36 levels, got ${distinct.size}`);
});

test('at least 5 distinct tangle archetypes exist and >= 3 levels have genuinely Non-LIFO solutionOrder', () => {
  const tangleTypes = new Set();
  let nonLifoCount = 0;
  for (const spec of LEVEL_SPECS) {
    const lv = generateLevel(spec.id);
    assert.ok(TANGLE_TYPES[lv.tangleType], `L${spec.id} unknown tangleType: ${lv.tangleType}`);
    tangleTypes.add(lv.tangleType);
    const lifoOrder = Array.from({ length: lv.layerCount }, (_, idx) => lv.layerCount - 1 - idx);
    const isLifo = lv.solutionOrder.length === lifoOrder.length
      && lv.solutionOrder.every((id, idx) => id === lifoOrder[idx]);
    if (!isLifo) nonLifoCount++;
  }
  for (const requiredType of ['twist', 'thread', 'hitch', 'peg_fig8', 'spiral_ball']) {
    assert.ok(tangleTypes.has(requiredType), `Missing required tangle archetype: ${requiredType}`);
  }
  assert.ok(tangleTypes.size >= 5, `Expected >= 5 tangle types, got ${tangleTypes.size}`);
  assert.ok(nonLifoCount >= 3, `Expected >= 3 Non-LIFO levels, got ${nonLifoCount}`);
});

test('each level introduces at most 1 new mechanic relative to previous level', () => {
  const seen = new Set();
  for (const spec of LEVEL_SPECS) {
    let added = 0;
    if (spec.newMechanic) {
      assert.equal(typeof spec.newMechanic, 'string');
      assert.ok(MECHANIC_INFO[spec.newMechanic], `unknown mechanic ${spec.newMechanic}`);
      assert.equal(seen.has(spec.newMechanic), false, `duplicate newMechanic ${spec.newMechanic} at L${spec.id}`);
      seen.add(spec.newMechanic);
      added++;
    }
    assert.ok(added <= 1, `L${spec.id} introduced ${added} new mechanics (must be <= 1)`);
  }
});

test('all 36 classic levels: 100% solvable by real free-end pulling, length-conserved, genuine pinned layers & <300ms cold load', () => {
  for (const spec of LEVEL_SPECS) {
    const t0 = performance.now();
    const lv = generateLevel(spec.id);
    const loadMs = performance.now() - t0;
    assert.ok(loadMs < 50, `L${spec.id} cold generation took ${loadMs.toFixed(2)}ms (must be << 300ms)`);

    // Must have genuine pinned inner layers (not trivially unblocked flat pile)
    const board = createBoardState(lv);
    const blockedCount = getRemainingLayers(board).filter((l) => isLayerBlocked(board, l)).length;
    assert.ok(blockedCount >= 1, `L${spec.id} must have >= 1 pinned inner layer`);

    // Prove 100% solvability via real multi-action pulls along solutionSteps
    const proof = verifyLevelSolvableByPulling(lv);
    assert.equal(proof.ok, true, `L${spec.id} solvability proof failed: ${JSON.stringify(proof)}`);
    assert.equal(proof.steps, lv.minMoves, `L${spec.id} steps (${proof.steps}) must equal minMoves (${lv.minMoves})`);
    if (lv.goal.type === 'clear_all' || lv.goal.type === 'no_cinch') {
      assert.equal(proof.remainingLayers, 0);
    } else {
      assert.ok(proof.remainingLayers >= 1, `L${spec.id} (${lv.goal.type}) should win with distractor layer(s) remaining`);
    }
    assert.equal(proof.lengthConserved, true);

    if (lv.moveLimit !== null) {
      assert.ok(lv.moveLimit >= lv.minMoves, `L${spec.id} moveLimit must be >= minMoves`);
    }
  }
});

test('all Boss stages, Par Challenge stages, Time Rush stages & Zen tiers are 100% solvable by pulling', () => {
  for (const b of BOSS_SPECS) {
    const lv = generateBossLevel(b.bossId);
    const proof = verifyLevelSolvableByPulling(lv);
    assert.equal(proof.ok, true, `Boss ${b.bossId} failed solvability proof`);
  }
  for (const p of PAR_SPECS) {
    const lv = generateParLevel(p.stageId);
    const proof = verifyLevelSolvableByPulling(lv);
    assert.equal(proof.ok, true, `Par #${p.stageId} failed solvability proof`);
  }
  for (let i = 1; i <= 5; i++) {
    const lv = generateTimeRushLevel(i, 1);
    assert.equal(verifyLevelSolvableByPulling(lv).ok, true, `Rush #${i} failed`);
  }
  for (const tier of ['calm', 'flow', 'deep']) {
    const lv = generateZenLevel(tier, 1);
    assert.equal(verifyLevelSolvableByPulling(lv).ok, true, `Zen ${tier} failed`);
  }
});

test('Daily Challenge seed determinism (same YYYY-MM-DD = identical tangle, different day = different) and solvability', () => {
  const a1 = generateDailyLevel('2026-12-17');
  const a2 = generateDailyLevel('2026-12-17');
  const b = generateDailyLevel('2026-12-18');

  assert.equal(a1.id, a2.id);
  assert.equal(a1.layerCount, a2.layerCount);
  assert.deepEqual(a1.solutionOrder, a2.solutionOrder);
  assert.notEqual(a1.id, b.id);

  assert.equal(verifyLevelSolvableByPulling(a1).ok, true);
  assert.equal(verifyLevelSolvableByPulling(b).ok, true);
});
