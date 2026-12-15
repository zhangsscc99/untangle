import test from 'node:test';
import assert from 'node:assert/strict';
import {
  segmentsIntersect,
  findCrossings,
  countCrossings,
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
