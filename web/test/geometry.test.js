import test from 'node:test';
import assert from 'node:assert/strict';
import {
  segmentsIntersect,
  computePolylineLength,
  slicePolylineByFraction,
  countGeometricCrossings,
} from '../src/geometry.js';

test('segmentsIntersect: proper X crossing', () => {
  const hit = segmentsIntersect({ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }, { x: 10, y: 0 });
  assert.ok(hit);
  assert.equal(hit.type, 'proper');
  assert.ok(Math.abs(hit.x - 5) < 1e-6);
  assert.ok(Math.abs(hit.y - 5) < 1e-6);
});

test('segmentsIntersect: parallel disjoint segments return null', () => {
  assert.equal(segmentsIntersect({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 5 }, { x: 10, y: 5 }), null);
});

test('segmentsIntersect: collinear overlapping vs disjoint segments', () => {
  const hit = segmentsIntersect({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 4, y: 0 }, { x: 14, y: 0 });
  assert.ok(hit);
  assert.equal(hit.type, 'collinear');
  assert.equal(segmentsIntersect({ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 6, y: 0 }, { x: 10, y: 0 }), null);
});

test('segmentsIntersect: T-junction, shared corner, and zero-length degenerate segment', () => {
  const tj = segmentsIntersect({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 8 });
  assert.ok(tj);
  const corner = segmentsIntersect({ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 5 });
  assert.ok(corner);
  const degHit = segmentsIntersect({ x: 5, y: 0 }, { x: 5, y: 0 }, { x: 0, y: 0 }, { x: 10, y: 0 });
  assert.ok(degHit);
  assert.equal(degHit.type, 'degenerate');
  const degMiss = segmentsIntersect({ x: 5, y: 2 }, { x: 5, y: 2 }, { x: 0, y: 0 }, { x: 10, y: 0 });
  assert.equal(degMiss, null);
});

test('slicePolylineByFraction preserves proportional arc length during unwinding', () => {
  const line = [
    { x: 0, y: 0 },
    { x: 50, y: 0 },
    { x: 100, y: 0 },
  ];
  assert.ok(Math.abs(computePolylineLength(line) - 100) < 1e-6);
  const half = slicePolylineByFraction(line, 0, 0.5);
  assert.ok(Math.abs(computePolylineLength(half) - 50) < 1e-5);
  const quarter = slicePolylineByFraction(line, 0, 0.25);
  assert.ok(Math.abs(computePolylineLength(quarter) - 25) < 1e-5);
});

test('countGeometricCrossings distinguishes crossing vs disjoint polylines', () => {
  const a = [{ x: 0, y: 0 }, { x: 20, y: 20 }];
  const b = [{ x: 0, y: 20 }, { x: 20, y: 0 }];
  const c = [{ x: 40, y: 0 }, { x: 40, y: 20 }];
  assert.equal(countGeometricCrossings([a, b]), 1);
  assert.equal(countGeometricCrossings([a, c]), 0);
});
