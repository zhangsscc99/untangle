import test from 'node:test';
import assert from 'node:assert/strict';
import { CHAPTERS } from '../src/constants.js';
import {
  LEVEL_SPECS,
  BOSS_SPECS,
  PAR_SPECS,
  TOTAL_LEVELS,
  generateLevel,
  generateDailyLevel,
  generateBossLevel,
  generateParLevel,
  generateTimeRushLevel,
  generateZenLevel,
  verifyLevelSolution,
  canClearInSingleDrag,
} from '../src/levels.js';
import { findCrossings, buildOverPassPlan } from '../src/geometry.js';
import { cloneRopes, dragRopeNode } from '../src/physics.js';

test('total levels >= 30 and chapters cover all 36 levels cleanly', () => {
  assert.ok(TOTAL_LEVELS >= 30, `expected >= 30 levels, got ${TOTAL_LEVELS}`);
  assert.equal(LEVEL_SPECS.length, TOTAL_LEVELS);
  assert.equal(CHAPTERS[0].start, 1);
  assert.equal(CHAPTERS[CHAPTERS.length - 1].end, TOTAL_LEVELS);
  for (let i = 1; i < CHAPTERS.length; i++) {
    assert.equal(CHAPTERS[i].start, CHAPTERS[i - 1].end + 1);
  }
});

test('Level 1 tutorial hard constraints & Levels 1-3 penalty-free rule + real multi-step knots from L2 (SPEC §2)', () => {
  const l1 = generateLevel(1);
  assert.equal(l1.ropeCount, 2, 'Level 1 must have exactly 2 ropes');
  assert.equal(l1.pegs.length, 0, 'Level 1 must have no obstacle pegs');
  assert.ok(l1.minMoves <= 2, `Level 1 must be solvable in <= 2 moves, got ${l1.minMoves}`);
  assert.ok(l1.solutionMoves.length <= 2);
  assert.equal(l1.newMechanic, 'tutorial_drag');

  for (let id = 1; id <= 3; id++) {
    const spec = LEVEL_SPECS[id - 1];
    assert.equal(spec.moveLimit, null, `Level ${id} must have no moveLimit`);
    assert.equal(spec.par, null, `Level ${id} must have no par`);
    assert.equal(spec.timeLimitSec, null, `Level ${id} must have no timeLimitSec`);
    assert.equal(spec.lockedCount, 0, `Level ${id} must have no locked ropes`);
    assert.equal(spec.midGripCount, 0, `Level ${id} must have no midGrip ropes`);
    assert.equal(spec.pegCount, 0, `Level ${id} must have no pegs`);
  }

  // Levels 2-3 are fail-free hook levels, but MUST be genuine multi-step knots (not 1-drag toys!)
  for (let id = 2; id <= 3; id++) {
    const lv = generateLevel(id);
    assert.ok(lv.ropeCount >= 3, `L${id} should be a real 3+ rope knot`);
    assert.ok(lv.minMoves >= 3, `L${id} must require >= 3 moves`);
    assert.ok(lv.vertexCoverSize >= 2, `L${id} must have mutual entanglement VC >= 2`);
    assert.equal(canClearInSingleDrag(lv), false, `L${id} must NOT be clearable in 1 drag`);
  }
});

test('pressure mechanic unlock order: L1-3 no fail, L4 move_limit only, L8 adds time_limit (<= 1 per level)', () => {
  // L1-3: no failure pressure
  for (let id = 1; id <= 3; id++) {
    const spec = LEVEL_SPECS[id - 1];
    assert.equal(spec.moveLimit, null, `L${id} must have no step limit`);
    assert.equal(spec.timeLimitSec, null, `L${id} must have no time limit`);
  }

  // L4 introduces move_limit ONLY (no time_limit yet on L4-7)
  assert.equal(LEVEL_SPECS[3].newMechanic, 'move_limit', 'L4 must introduce move_limit');
  for (let id = 4; id <= 7; id++) {
    const spec = LEVEL_SPECS[id - 1];
    assert.ok(spec.moveLimit !== null && spec.moveLimit > 0, `L${id} must have moveLimit`);
    assert.equal(spec.timeLimitSec, null, `L${id} must NOT have timeLimitSec before L8`);
  }

  // L8 introduces time_limit (L8-36 have both moveLimit and timeLimitSec)
  assert.equal(LEVEL_SPECS[7].newMechanic, 'time_limit', 'L8 must introduce time_limit');
  for (let id = 8; id <= TOTAL_LEVELS; id++) {
    const spec = LEVEL_SPECS[id - 1];
    assert.ok(spec.moveLimit !== null && spec.moveLimit > 0, `L${id} must have moveLimit`);
    assert.ok(spec.timeLimitSec !== null && spec.timeLimitSec > 0, `L${id} must have timeLimitSec`);
  }
});

test('par/minMoves ratio bounds: par >= minMoves, early <= 2.0x, mid <= 1.75x, late 1.30x-1.50x', () => {
  for (const spec of LEVEL_SPECS) {
    if (spec.id <= 3) {
      assert.equal(spec.par, null);
      assert.equal(spec.moveLimit, null);
      continue;
    }
    assert.equal(spec.par, spec.moveLimit, `L${spec.id} par must equal moveLimit`);
    assert.ok(spec.par >= spec.minMoves, `L${spec.id} par (${spec.par}) must be >= minMoves (${spec.minMoves})`);
    const ratio = spec.par / spec.minMoves;
    if (spec.id <= 12) {
      assert.ok(ratio <= 2.0 + 1e-9, `L${spec.id} early par/minMoves (${ratio.toFixed(2)}x) exceeds 2.0x`);
    } else if (spec.id <= 24) {
      assert.ok(ratio <= 1.75 + 1e-9, `L${spec.id} mid par/minMoves (${ratio.toFixed(2)}x) exceeds 1.75x`);
    } else {
      assert.ok(
        ratio >= 1.30 - 1e-9 && ratio <= 1.50 + 1e-9,
        `L${spec.id} late par/minMoves (${ratio.toFixed(2)}x) outside [1.30x, 1.50x]`
      );
    }
  }
});

test('minMoves lower bounds: L4+ >= 3, L10+ >= 6, L20+ >= 10', () => {
  for (const spec of LEVEL_SPECS) {
    if (spec.id >= 4) {
      assert.ok(spec.minMoves >= 3, `L${spec.id} minMoves ${spec.minMoves} < 3`);
    }
    if (spec.id >= 10) {
      assert.ok(spec.minMoves >= 6, `L${spec.id} minMoves ${spec.minMoves} < 6`);
    }
    if (spec.id >= 20) {
      assert.ok(spec.minMoves >= 10, `L${spec.id} minMoves ${spec.minMoves} < 10`);
    }
  }
});

test('difficulty metrics are monotonically non-decreasing across all 36 levels', () => {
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

    if (spec.ropeCount >= 3) assert.ok(seen.has('multi_rope'), `L${spec.id} uses 3+ ropes before multi_rope`);
    if (spec.pegCount > 0) assert.ok(seen.has('peg'), `L${spec.id} uses pegs before peg mechanic`);
    if (spec.moveLimit !== null) assert.ok(seen.has('move_limit'), `L${spec.id} uses moveLimit before move_limit`);
    if (spec.timeLimitSec !== null) assert.ok(seen.has('time_limit'), `L${spec.id} uses timeLimitSec before time_limit`);
    if (spec.requireSelfLoops > 0) assert.ok(seen.has('self_knot'), `L${spec.id} uses self loops before self_knot`);
    if (spec.midGripCount > 0) assert.ok(seen.has('mid_grip'), `L${spec.id} uses midGrip before mid_grip`);
    if (spec.lockedCount > 0) assert.ok(seen.has('locked_rope'), `L${spec.id} uses locked rope before locked_rope`);
    if (spec.nestedChords) assert.ok(seen.has('nested_weave'), `L${spec.id} uses nestedChords before nested_weave`);
  }
});

test('all 36 levels: exact crossings, physics-proven solvable, minMoves verified, L4+ impossible in 1 drag, alternating over/under weave', () => {
  for (let id = 1; id <= TOTAL_LEVELS; id++) {
    const lv = generateLevel(id);
    assert.equal(lv.initialCrossings, lv.targetCrossings, `L${id} crossing mismatch`);
    assert.ok(
      lv.solutionMoves.length >= lv.minMoves,
      `L${id} verified solutionMoves (${lv.solutionMoves.length}) < minMoves (${lv.minMoves})`
    );

    const result = verifyLevelSolution(lv);
    assert.ok(result.ok, `L${id} failed physics solvability proof: ${result.reason}`);
    assert.equal(result.endCrossings, 0);

    const crossings = findCrossings(lv.initialRopes);
    for (const c of crossings) {
      assert.notEqual(c.overRopeId, c.underRopeId, `L${id} crossing missing over/under hierarchy`);
    }

    if (id >= 2) {
      assert.ok(lv.vertexCoverSize >= 2, `L${id} crossing graph VC (${lv.vertexCoverSize}) < 2`);
      assert.equal(canClearInSingleDrag(lv), false, `L${id} must NOT be clearable in a single drag!`);
    }
    if (id >= 3) {
      assert.ok(
        lv.knotSummary && lv.knotSummary.alternatingPairs >= 1,
        `L${id} should contain alternating over/under braided weave pairs`
      );
    }
    assert.ok(lv.knotType && lv.knotTypeName, `L${id} must declare knotType and knotTypeName`);
    if (lv.requirePegWraps > 0) {
      assert.ok(lv.initialPegWraps >= 1, `L${id} (${lv.knotTypeName}) must start with >=1 real peg wrap`);
    }
    if (lv.requireSelfLoops > 0) {
      assert.ok(lv.initialSelfLoops >= 1, `L${id} (${lv.knotTypeName}) must start with >=1 real self-loop`);
    }
    if (id >= 4) {
      assert.ok(lv.par >= lv.solutionMoves.length, `L${id} par (${lv.par}) < verified solutionMoves (${lv.solutionMoves.length})`);
    }
  }
});

test('first-frame load time budget: cold ?level=12 and all 36 prebaked levels load well under 300ms', () => {
  const t12 = performance.now();
  const l12 = generateLevel(12);
  const l12Ms = performance.now() - t12;
  assert.ok(l12.ropeCount === 5 && l12.initialPegWraps >= 1);
  assert.ok(l12Ms < 300, `L12 load time (${l12Ms.toFixed(1)}ms) exceeded 300ms budget`);

  const tAll = performance.now();
  for (let id = 1; id <= TOTAL_LEVELS; id++) {
    const lv = generateLevel(id);
    assert.ok(lv.solutionMoves.length >= lv.minMoves);
  }
  const allMs = performance.now() - tAll;
  assert.ok(allMs < 300, `Loading all 36 levels took ${allMs.toFixed(1)}ms (>300ms)`);
});

test('all Boss stages, Par Challenge stages, Time Rush stages & Zen tiers are solvable and non-single-drag', () => {
  for (let b = 1; b <= BOSS_SPECS.length; b++) {
    const lv = generateBossLevel(b);
    const check = verifyLevelSolution(lv);
    assert.ok(check.ok, `Boss ${b} failed solvability: ${check.reason}`);
    assert.equal(canClearInSingleDrag(lv), false, `Boss ${b} must not be clearable in 1 drag`);
    assert.ok(lv.solutionMoves.length >= lv.minMoves);
  }

  for (let p = 1; p <= PAR_SPECS.length; p++) {
    const lv = generateParLevel(p);
    const check = verifyLevelSolution(lv);
    assert.ok(check.ok, `Par ${p} failed solvability: ${check.reason}`);
    assert.equal(canClearInSingleDrag(lv), false, `Par ${p} must not be clearable in 1 drag`);
    assert.equal(lv.moveLimit, lv.parMoves + 2, `Par ${p} strict moveLimit must be parMoves + 2`);
  }

  for (let s = 1; s <= 4; s++) {
    const lv = generateTimeRushLevel(s, 1);
    const check = verifyLevelSolution(lv);
    assert.ok(check.ok, `Rush stage ${s} failed solvability: ${check.reason}`);
    assert.equal(canClearInSingleDrag(lv), false);
  }

  for (const tier of ['calm', 'flow', 'deep']) {
    const lv = generateZenLevel(tier, 1);
    const check = verifyLevelSolution(lv);
    assert.ok(check.ok, `Zen ${tier} failed solvability: ${check.reason}`);
    assert.equal(lv.moveLimit, null, 'Zen mode must have no moveLimit');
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

  for (const dateKey of ['2026-12-15', '2026-12-16', '2026-12-17']) {
    const dl = generateDailyLevel(dateKey);
    const check = verifyLevelSolution(dl);
    assert.ok(check.ok, `Daily ${dateKey} not solvable: ${check.reason}`);
    assert.equal(canClearInSingleDrag(dl), false);
  }
});

test('performance budget: heaviest level (L36, 8 ropes, 42 crossings) drag + crossing + over-pass plan stays well within 16.67ms 60fps budget', () => {
  const lvMax = generateLevel(TOTAL_LEVELS);
  const ropes = cloneRopes(lvMax.initialRopes);
  const draggable = ropes.find((r) => !r.locked);
  assert.ok(draggable);

  const frames = 30;
  const t0 = performance.now();
  for (let f = 0; f < frames; f++) {
    dragRopeNode(draggable, 10, 120 + f * 3, 180 + Math.sin(f) * 20, lvMax.pegs);
    const cr = findCrossings(ropes);
    buildOverPassPlan(ropes, cr, draggable.id);
  }
  const avgMs = (performance.now() - t0) / frames;
  assert.ok(avgMs < 8, `L36 average physics+crossing+overpass frame time too slow: ${avgMs.toFixed(2)}ms`);
});
