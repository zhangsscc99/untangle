import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LEVEL_SPECS,
  TOTAL_LEVELS,
  generateLevel,
  generateDailyLevel,
  verifyLevelSolution,
} from '../src/levels.js';
import { countCrossings } from '../src/geometry.js';
import { cloneRopes, dragRopeNode } from '../src/physics.js';

test('total levels >= 30 and chapters cover all levels cleanly', () => {
  assert.ok(TOTAL_LEVELS >= 30, `expected >= 30 levels, got ${TOTAL_LEVELS}`);
  assert.equal(LEVEL_SPECS.length, TOTAL_LEVELS);
});

test('Level 1 tutorial hard constraints & Levels 1-3 penalty-free rule (SPEC §2)', () => {
  const l1 = generateLevel(1);
  assert.equal(l1.ropeCount, 2, 'Level 1 must have exactly 2 ropes');
  assert.equal(l1.pegs.length, 0, 'Level 1 must have no obstacle pegs');
  assert.ok(l1.minMoves <= 2, `Level 1 must be solvable in <= 2 moves, got ${l1.minMoves}`);
  assert.ok(l1.solutionMoves.length <= 2);
  assert.equal(l1.newMechanic, 'tutorial_drag');

  // First 3 levels have no failure penalty (no moveLimit, no locked/midGrip traps)
  for (let id = 1; id <= 3; id++) {
    const spec = LEVEL_SPECS[id - 1];
    assert.equal(spec.moveLimit, null, `Level ${id} must have no moveLimit`);
    assert.equal(spec.lockedCount, 0, `Level ${id} must have no locked ropes`);
    assert.equal(spec.midGripCount, 0, `Level ${id} must have no midGrip ropes`);
  }
});

test('difficulty metrics are monotonically non-decreasing across all 32 levels', () => {
  for (let i = 1; i < LEVEL_SPECS.length; i++) {
    const prev = LEVEL_SPECS[i - 1];
    const curr = LEVEL_SPECS[i];
    assert.ok(
      curr.ropeCount >= prev.ropeCount,
      `ropeCount decreased at L${curr.id}: ${curr.ropeCount} < ${prev.ropeCount}`
    );
    assert.ok(
      curr.targetCrossings >= prev.targetCrossings,
      `targetCrossings decreased at L${curr.id}: ${curr.targetCrossings} < ${prev.targetCrossings}`
    );
    assert.ok(
      curr.minMoves >= prev.minMoves,
      `minMoves decreased at L${curr.id}: ${curr.minMoves} < ${prev.minMoves}`
    );
  }
});

test('each level introduces at most 1 new mechanic relative to previous level', () => {
  const seen = new Set();
  for (const spec of LEVEL_SPECS) {
    const introduced = [];
    if (spec.newMechanic) {
      assert.ok(!seen.has(spec.newMechanic), `duplicate newMechanic ${spec.newMechanic} at L${spec.id}`);
      seen.add(spec.newMechanic);
      introduced.push(spec.newMechanic);
    }
    assert.ok(introduced.length <= 1, `L${spec.id} introduced ${introduced.length} mechanics`);

    // Verify new structural elements only appear when or after their mechanic is introduced
    if (spec.ropeCount >= 3) assert.ok(seen.has('multi_rope'), `L${spec.id} uses 3+ ropes before multi_rope`);
    if (spec.pegCount > 0) assert.ok(seen.has('peg'), `L${spec.id} uses pegs before peg mechanic`);
    if (spec.moveLimit !== null) assert.ok(seen.has('move_limit'), `L${spec.id} uses moveLimit before move_limit`);
    if (spec.midGripCount > 0) assert.ok(seen.has('mid_grip'), `L${spec.id} uses midGrip before mid_grip`);
    if (spec.lockedCount > 0) assert.ok(seen.has('locked_rope'), `L${spec.id} uses locked rope before locked_rope`);
  }
});

test('all 32 levels generate exact initial crossings and are physically proven solvable to 0 crossings', () => {
  for (let id = 1; id <= TOTAL_LEVELS; id++) {
    const lv = generateLevel(id);
    assert.equal(lv.initialCrossings, lv.targetCrossings, `L${id} crossing mismatch`);
    const result = verifyLevelSolution(lv);
    assert.ok(result.ok, `L${id} failed physics solvability proof: ${result.reason}`);
    assert.equal(result.endCrossings, 0);
  }
});

test('Daily Challenge seed determinism (same date = identical level, different date = different seed) and solvability', () => {
  const a1 = generateDailyLevel('2026-12-15');
  const a2 = generateDailyLevel('2026-12-15');
  const b1 = generateDailyLevel('2026-12-16');

  assert.equal(a1.dailySeed, a2.dailySeed);
  assert.notEqual(a1.dailySeed, b1.dailySeed);
  assert.deepEqual(a1.initialRopes, a2.initialRopes);
  assert.deepEqual(a1.pegs, a2.pegs);

  for (const dateKey of ['2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18']) {
    const dl = generateDailyLevel(dateKey);
    const check = verifyLevelSolution(dl);
    assert.ok(check.ok, `Daily ${dateKey} not solvable: ${check.reason}`);
  }
});

test('performance budget: heaviest level (L32) drag + crossing check stays well within 16.67ms 60fps budget', () => {
  const lv32 = generateLevel(TOTAL_LEVELS);
  const ropes = cloneRopes(lv32.initialRopes);
  const draggable = ropes.find((r) => !r.locked);
  assert.ok(draggable);

  const frames = 30;
  const t0 = performance.now();
  for (let f = 0; f < frames; f++) {
    dragRopeNode(draggable, 10, 120 + f * 3, 180 + Math.sin(f) * 20, lv32.pegs);
    countCrossings(ropes);
  }
  const avgMs = (performance.now() - t0) / frames;
  assert.ok(avgMs < 8, `L32 average physics+crossing frame time too slow: ${avgMs.toFixed(2)}ms`);
});
