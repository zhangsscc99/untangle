import test from 'node:test';
import assert from 'node:assert/strict';
import {
  segmentsIntersect,
  findCrossings,
  countCrossings,
} from '../src/geometry.js';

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
      { x: 0, y: 10 },
      { x: 10, y: 10 },
      { x: 20, y: 10 },
    ],
  };
  const ropeB = {
    id: 1,
    nodes: [
      { x: 10, y: 0 },
      { x: 10, y: 20 },
    ],
  };
  const crossings = findCrossings([ropeA, ropeB]);
  assert.equal(crossings.length, 1);
  assert.ok(Math.abs(crossings[0].x - 10) < 1e-5);
  assert.ok(Math.abs(crossings[0].y - 10) < 1e-5);
});

test('findCrossings: same-rope self-intersection is NOT counted (DESIGN.md §1.3)', () => {
  // Figure-8 self-intersecting single rope
  const selfLoopRope = {
    id: 0,
    nodes: [
      { x: 10, y: 10 },
      { x: 90, y: 90 },
      { x: 90, y: 10 },
      { x: 10, y: 90 },
    ],
  };
  assert.equal(countCrossings([selfLoopRope]), 0);
});
