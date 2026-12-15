import test from 'node:test';
import assert from 'node:assert/strict';
import {
  segmentsIntersect,
  findCrossings,
  countCrossings,
  findSelfCrossings,
  computePegWinding,
  runRopePullOutTest,
  buildInterlockGraph,
  evaluateBoardTopology,
  computeRopeBaseDrawOrder,
  buildOverPassPlan,
  minVertexCoverSize,
  detectKnotClusters,
} from '../src/geometry.js';
import { createRope, assignBraidedWeaveZ } from '../src/physics.js';

test('segmentsIntersect: proper X crossing', () => {
  const hit = segmentsIntersect({ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }, { x: 10, y: 0 });
  assert.ok(hit);
  assert.equal(hit.type, 'proper');
  assert.ok(Math.abs(hit.x - 5) < 1e-6);
  assert.ok(Math.abs(hit.y - 5) < 1e-6);
});

test('segmentsIntersect: parallel disjoint segments return null', () => {
  const hit = segmentsIntersect({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 2 }, { x: 10, y: 2 });
  assert.equal(hit, null);
});

test('segmentsIntersect: collinear overlapping segments return collinear hit', () => {
  const hit = segmentsIntersect({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 4, y: 0 }, { x: 14, y: 0 });
  assert.ok(hit);
  assert.equal(hit.type, 'collinear');
  assert.ok(Math.abs(hit.x - 7) < 1e-6);
  assert.ok(Math.abs(hit.y - 0) < 1e-6);
});

test('segmentsIntersect: collinear disjoint segments return null', () => {
  const hit = segmentsIntersect({ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 6, y: 0 }, { x: 10, y: 0 });
  assert.equal(hit, null);
});

test('segmentsIntersect: collinear touching at single shared endpoint', () => {
  const hit = segmentsIntersect({ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 0 }, { x: 10, y: 0 });
  assert.ok(hit);
  assert.equal(hit.type, 'touch');
  assert.ok(Math.abs(hit.x - 5) < 1e-6);
});

test('segmentsIntersect: T-junction (endpoint touching interior of other segment)', () => {
  const hit = segmentsIntersect({ x: 0, y: 5 }, { x: 10, y: 5 }, { x: 5, y: 0 }, { x: 5, y: 5 });
  assert.ok(hit);
  assert.equal(hit.type, 'touch');
  assert.ok(Math.abs(hit.x - 5) < 1e-6);
  assert.ok(Math.abs(hit.y - 5) < 1e-6);
});

test('segmentsIntersect: shared corner vertex (L-shape)', () => {
  const hit = segmentsIntersect({ x: 0, y: 0 }, { x: 5, y: 5 }, { x: 5, y: 5 }, { x: 10, y: 0 });
  assert.ok(hit);
  assert.equal(hit.type, 'touch');
  assert.ok(Math.abs(hit.x - 5) < 1e-6);
  assert.ok(Math.abs(hit.y - 5) < 1e-6);
});

test('segmentsIntersect: zero-length degenerate segment on interior vs outside', () => {
  const on = segmentsIntersect({ x: 5, y: 5 }, { x: 5, y: 5 }, { x: 0, y: 5 }, { x: 10, y: 5 });
  assert.ok(on);
  assert.equal(on.type, 'touch');

  const off = segmentsIntersect({ x: 5, y: 7 }, { x: 5, y: 7 }, { x: 0, y: 5 }, { x: 10, y: 5 });
  assert.equal(off, null);
});

test('findCrossings: passing exactly through an interior vertex of another rope counts as 1 crossing, not 2', () => {
  const ropeA = {
    id: 0,
    nodes: [
      { x: 0, y: 10, z: 0 },
      { x: 10, y: 10, z: 0 },
      { x: 20, y: 10, z: 0 },
    ],
  };
  const ropeB = {
    id: 1,
    nodes: [
      { x: 10, y: 0, z: 2 },
      { x: 10, y: 20, z: 2 },
    ],
  };
  const crossings = findCrossings([ropeA, ropeB]);
  assert.equal(crossings.length, 1);
  assert.ok(Math.abs(crossings[0].x - 10) < 1e-5);
  assert.ok(Math.abs(crossings[0].y - 10) < 1e-5);
  assert.equal(crossings[0].overRopeId, 1);
  assert.equal(crossings[0].underRopeId, 0);
  assert.ok(crossings[0].overZ > crossings[0].underZ);
});

test('findCrossings: same-rope self-intersection is NOT counted (DESIGN-web.md §1.3)', () => {
  const selfLoopRope = {
    id: 0,
    nodes: [
      { x: 10, y: 10, z: 0 },
      { x: 90, y: 90, z: 0 },
      { x: 90, y: 10, z: 0 },
      { x: 10, y: 90, z: 0 },
    ],
  };
  assert.equal(countCrossings([selfLoopRope]), 0);
});

test('over/under weave data structure supports alternating over/under on the same rope pair', () => {
  // Two wavy ropes crossing each other 3 times
  const nodesA = [];
  const nodesB = [];
  for (let i = 0; i <= 20; i++) {
    const x = 40 + i * 14;
    nodesA.push({ x, y: 200 + Math.sin((i / 20) * Math.PI * 3) * 45 });
    nodesB.push({ x, y: 200 - Math.sin((i / 20) * Math.PI * 3) * 45 });
  }
  const rA = createRope({ id: 0, colorIndex: 0, nodes: nodesA });
  const rB = createRope({ id: 1, colorIndex: 1, nodes: nodesB });
  const ropes = [rA, rB];

  assignBraidedWeaveZ(ropes);
  const crossings = findCrossings(ropes);
  assert.ok(crossings.length >= 2, `expected >= 2 crossings, got ${crossings.length}`);

  const overIds = new Set(crossings.map((c) => c.overRopeId));
  assert.equal(overIds.size, 2, 'same rope pair must genuinely alternate over/under');
  for (const c of crossings) {
    assert.notEqual(c.overRopeId, c.underRopeId);
    assert.ok(c.overZ >= c.underZ, 'overZ must be >= underZ');
  }

  const knotInfo = detectKnotClusters(ropes, crossings);
  assert.ok(knotInfo.alternatingPairs >= 1, 'knot detector must detect alternating weave pair');
});

test('buildOverPassPlan & computeRopeBaseDrawOrder enforce deterministic occlusion draw order', () => {
  const r0 = createRope({
    id: 0,
    colorIndex: 0,
    nodes: Array.from({ length: 21 }, (_, i) => ({ x: 40 + i * 14, y: 180, z: 0.5 })),
    baseZ: 0.5,
  });
  const r1 = createRope({
    id: 1,
    colorIndex: 1,
    nodes: Array.from({ length: 21 }, (_, i) => ({ x: 160, y: 80 + i * 14, z: 2.0 })),
    baseZ: 2.0,
  });
  const r2 = createRope({
    id: 2,
    colorIndex: 2,
    nodes: Array.from({ length: 21 }, (_, i) => ({ x: 40 + i * 14, y: 140 + i * 4, z: 4.0 })),
    baseZ: 4.0,
  });
  const ropes = [r2, r0, r1]; // Deliberately unsorted array order!

  // Base order sorts ascending by meanZ (lowest drawn first, highest on top)
  const baseOrder = computeRopeBaseDrawOrder(ropes, -1);
  assert.deepEqual(baseOrder.map((x) => x.rope.id), [0, 1, 2]);

  // Active dragged rope lifts to top of base draw order
  const draggedOrder = computeRopeBaseDrawOrder(ropes, 1); // index 1 is rope id 0
  assert.equal(draggedOrder[draggedOrder.length - 1].rope.id, 0);

  // Over-bridge occlusion plan covers every crossing and is strictly sorted ascending by drawOrderRank
  const crossings = findCrossings(ropes);
  assert.ok(crossings.length >= 2);
  const plan = buildOverPassPlan(ropes, crossings, -1);
  assert.equal(plan.length, crossings.length);
  for (let i = 0; i < plan.length; i++) {
    assert.ok(plan[i].overZ >= plan[i].underZ);
    assert.ok(plan[i].contactShadowOpacity > 0);
    if (i > 0) {
      assert.ok(plan[i].drawOrderRank >= plan[i - 1].drawOrderRank, 'over-pass patches must draw lower-z before higher-z');
    }
  }
});

test('minVertexCoverSize identifies single-drag impossible triangle tangles (VC >= 2)', () => {
  const ropes = [{ id: 0 }, { id: 1 }, { id: 2 }];
  // Star: 0-1 and 0-2 -> moving rope 0 alone can clear all (VC = 1)
  assert.equal(minVertexCoverSize(ropes, [
    { ropeA: 0, ropeB: 1 },
    { ropeA: 0, ropeB: 2 },
  ]), 1);
  // Triangle: 0-1, 1-2, 2-0 -> NO single rope can clear all (VC = 2)
  assert.equal(minVertexCoverSize(ropes, [
    { ropeA: 0, ropeB: 1 },
    { ropeA: 1, ropeB: 2 },
    { ropeA: 2, ropeB: 0 },
  ]), 2);
});

test('computePegWinding & runRopePullOutTest: distinguishes free arc (W=0) vs wrapped peg (|W|>=1)', () => {
  const peg = { x: 180, y: 240, r: 13 };

  // Straight cord left of peg -> winding === 0, pull-out free!
  const freeNodes = Array.from({ length: 21 }, (_, i) => ({ x: 80, y: 100 + i * 14, z: 1 }));
  const freeRope = createRope({ id: 0, colorIndex: 0, nodes: freeNodes, segLen: 36 });
  assert.equal(computePegWinding(freeRope, peg), 0);
  const freePull = runRopePullOutTest(freeRope, [peg]);
  assert.equal(freePull.free, true);
  assert.equal(freePull.snagged, false);

  // Hooked around right side of peg (U-turn enclosing peg) -> |winding| === 1, pull-out snagged!
  const ctrl = [
    { x: 80, y: 100 },
    { x: 180, y: 195 },
    { x: 245, y: 240 },
    { x: 180, y: 285 },
    { x: 80, y: 380 },
  ];
  const wrappedNodes = [];
  for (let i = 0; i <= 20; i++) {
    const u = (i / 20) * (ctrl.length - 1);
    const seg = Math.min(ctrl.length - 2, Math.floor(u));
    const t = u - seg;
    wrappedNodes.push({
      x: ctrl[seg].x + (ctrl[seg + 1].x - ctrl[seg].x) * t,
      y: ctrl[seg].y + (ctrl[seg + 1].y - ctrl[seg].y) * t,
      z: 1,
    });
  }
  const wrappedRope = createRope({ id: 1, colorIndex: 1, nodes: wrappedNodes, segLen: 36 });
  assert.equal(Math.abs(computePegWinding(wrappedRope, peg)), 1);
  const snaggedPull = runRopePullOutTest(wrappedRope, [peg]);
  assert.equal(snaggedPull.free, false);
  assert.equal(snaggedPull.snagged, true);
  assert.ok(snaggedPull.snaggedPegs.includes(0));
});

test('evaluateBoardTopology NEGATIVE & POSITIVE cases: 0 crossings dragged to empty space but still wrapped around peg -> NOT cleared!', () => {
  const peg = { x: 180, y: 240, r: 13 };
  // Rope 0 is pulled far out into empty space to the RIGHT of the peg (ZERO crossings with Rope 1!),
  // yet its endpoints are on the left so it still wraps around the peg (|W| === 1)!
  const ctrl = [
    { x: 76, y: 110 },
    { x: 180, y: 190 },
    { x: 260, y: 240 },
    { x: 180, y: 290 },
    { x: 76, y: 370 },
  ];
  const wrappedNodes = [];
  for (let i = 0; i <= 20; i++) {
    const u = (i / 20) * (ctrl.length - 1);
    const seg = Math.min(ctrl.length - 2, Math.floor(u));
    const t = u - seg;
    wrappedNodes.push({
      x: ctrl[seg].x + (ctrl[seg + 1].x - ctrl[seg].x) * t,
      y: ctrl[seg].y + (ctrl[seg + 1].y - ctrl[seg].y) * t,
      z: 1,
    });
  }
  const rope0Wrapped = createRope({ id: 0, colorIndex: 0, nodes: wrappedNodes, segLen: 38 });
  // Rope 1 sits cleanly far on the right edge (0 inter-rope crossings!)
  const rope1Free = createRope({
    id: 1,
    colorIndex: 1,
    nodes: Array.from({ length: 21 }, (_, i) => ({ x: 324, y: 110 + i * 13, z: 2 })),
    segLen: 36,
  });

  // Negative case 1: 0 inter-rope crossings, yet wrapped around peg -> MUST BE NOT UNTANGLED!
  const negPeg = evaluateBoardTopology([rope0Wrapped, rope1Free], [peg]);
  assert.equal(negPeg.crossingCount, 0, 'inter-rope crossings must be 0');
  assert.equal(negPeg.pegWrapCount, 1, 'pegWrapCount must detect 1 wrap around peg');
  assert.equal(negPeg.pullOutFree, false, 'pull-out test must snag on peg');
  assert.equal(negPeg.isUntangled, false, '0 crossings but still wrapped around peg MUST NOT clear!');

  // Negative case 2: 0 inter-rope crossings, 0 peg wraps, yet same-rope self-loop -> MUST BE NOT UNTANGLED!
  const loopNodes = [
    { x: 60, y: 120, z: 1 },
    { x: 140, y: 280, z: 1 },
    { x: 180, y: 200, z: 1.5 },
    { x: 100, y: 200, z: 2 },
    { x: 60, y: 360, z: 2 },
  ];
  const selfRope = createRope({ id: 2, colorIndex: 2, nodes: loopNodes, segLen: 120 });
  assert.ok(findSelfCrossings(selfRope).length >= 1, 'must detect same-rope self-loop');
  const negSelf = evaluateBoardTopology([selfRope, rope1Free], []);
  assert.equal(negSelf.crossingCount, 0);
  assert.equal(negSelf.selfLoopCount, 1);
  assert.equal(negSelf.isUntangled, false, '0 inter-rope crossings with self-loop MUST NOT clear!');

  // Positive case: both ropes cleanly on their home sides, 0 crossings, 0 peg wraps, 0 self-loops -> UNTANGLED!
  const rope0Clean = createRope({
    id: 0,
    colorIndex: 0,
    nodes: Array.from({ length: 21 }, (_, i) => ({ x: 76, y: 110 + i * 13, z: 1 })),
    segLen: 36,
  });
  const pos = evaluateBoardTopology([rope0Clean, rope1Free], [peg]);
  assert.equal(pos.crossingCount, 0);
  assert.equal(pos.pegWrapCount, 0);
  assert.equal(pos.selfLoopCount, 0);
  assert.equal(pos.pullOutFree, true);
  assert.equal(pos.isUntangled, true, 'clean board must pass topological untangle test');

  // Interlock graph test
  const rOver = createRope({ id: 0, colorIndex: 0, nodes: [{ x: 40, y: 180, z: 3 }, { x: 240, y: 180, z: 3 }], segLen: 200 });
  const rUnder = createRope({ id: 1, colorIndex: 1, nodes: [{ x: 140, y: 80, z: 1 }, { x: 140, y: 280, z: 1 }], segLen: 200 });
  const ig = buildInterlockGraph([rOver, rUnder], findCrossings([rOver, rUnder]));
  assert.equal(ig.hasInterlock, true);
  assert.ok(ig.overToUnder.get(0).has(1));
});
