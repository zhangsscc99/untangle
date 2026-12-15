import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOARD_W,
  BOARD_H,
  BOARD_PAD,
  HIT_RADIUS,
  HIT_RADIUS_RATIO,
  PEG_CLEARANCE,
} from '../src/constants.js';
import { dist, pointToSegment } from '../src/geometry.js';
import {
  createRope,
  dragRopeNode,
  settleRope,
  hitTestRopes,
  maxSegmentStretchRatio,
  getMidGripRange,
} from '../src/physics.js';

function makeStraightRope(id = 0, opts = {}) {
  const nodes = [];
  for (let i = 0; i <= 20; i++) {
    nodes.push({ x: 80, y: 80 + i * 16 });
  }
  return createRope({ id, colorIndex: 0, nodes, segLen: 26, ...opts });
}

test('hit radius satisfies >= 5% viewport width constraint', () => {
  assert.ok(HIT_RADIUS_RATIO >= 0.05, `expected >= 0.05, got ${HIT_RADIUS_RATIO}`);
  assert.ok(HIT_RADIUS >= BOARD_W * 0.05);
});

test('drag stability: extreme drag does not tear, teleport, or move pinned endpoints', () => {
  const rope = makeStraightRope(0);
  const startPin = { ...rope.pinStart };
  const endPin = { ...rope.pinEnd };

  // Violently drag middle node across the entire board and beyond edges
  const targets = [
    { x: 600, y: 240 },
    { x: -200, y: 500 },
    { x: 350, y: -100 },
    { x: 260, y: 240 },
  ];

  for (const t of targets) {
    const prevNodes = rope.nodes.map((n) => ({ ...n }));
    dragRopeNode(rope, 10, t.x, t.y, []);

    // Pinned endpoints NEVER move
    assert.ok(dist(rope.nodes[0], startPin) < 1e-9);
    assert.ok(dist(rope.nodes[20], endPin) < 1e-9);

    // No NaN / Infinity and stays inside board bounds
    for (let i = 1; i < rope.nodes.length - 1; i++) {
      const n = rope.nodes[i];
      assert.ok(Number.isFinite(n.x) && Number.isFinite(n.y));
      assert.ok(n.x >= BOARD_PAD - 1e-5 && n.x <= BOARD_W - BOARD_PAD + 1e-5);
      assert.ok(n.y >= BOARD_PAD - 1e-5 && n.y <= BOARD_H - BOARD_PAD + 1e-5);
    }

    // No segment tears beyond small tolerance
    const maxRatio = maxSegmentStretchRatio(rope);
    assert.ok(maxRatio <= 1.12, `segment stretched too much: ${maxRatio}`);

    // Verify endpoints did not teleport (sanity on prevNodes length)
    assert.equal(prevNodes.length, rope.nodes.length);
  }
});

test('release behavior: rope stays in place after release with gentle settle (no spring-back)', () => {
  const rope = makeStraightRope(0);
  const initialMid = { ...rope.nodes[10] };

  // Drag middle node far to the right
  dragRopeNode(rope, 10, 260, 240, []);
  const droppedMid = { ...rope.nodes[10] };
  assert.ok(droppedMid.x > initialMid.x + 120, 'rope should have moved rightward');

  // Settle for 12 frames after release
  settleRope(rope, [], 12);
  const settledMid = { ...rope.nodes[10] };

  // Must remain near dropped position (NOT spring back to initialMid!)
  const driftAfterRelease = dist(droppedMid, settledMid);
  assert.ok(driftAfterRelease < 18, `rope drifted too far after release: ${driftAfterRelease}`);
  assert.ok(settledMid.x > initialMid.x + 110, 'rope must not spring back to initial pose');
});

test('obstacle pegs: dragged rope cannot penetrate peg center', () => {
  const rope = makeStraightRope(0);
  const pegs = [{ x: 180, y: 240, r: 14 }];

  // Drag straight across the peg from left (80, 240) to right (280, 240)
  dragRopeNode(rope, 10, 280, 240, pegs);
  settleRope(rope, pegs, 4);

  const minAllowed = pegs[0].r + PEG_CLEARANCE - 2.5;
  for (let i = 0; i < rope.nodes.length - 1; i++) {
    const info = pointToSegment(pegs[0], rope.nodes[i], rope.nodes[i + 1]);
    assert.ok(info.dist >= minAllowed, `segment ${i} penetrated peg: dist=${info.dist} < ${minAllowed}`);
  }
});

test('hitTestRopes respects locked ropes and midGrip constraints', () => {
  const lockedRope = makeStraightRope(0, { locked: true });
  const midGripRope = makeStraightRope(1, { midGrip: true });
  // Shift midGripRope to x = 220
  midGripRope.nodes.forEach((n) => { n.x = 220; });
  midGripRope.pinStart.x = 220;
  midGripRope.pinEnd.x = 220;

  const hitLocked = hitTestRopes([lockedRope], 80, 240);
  assert.ok(hitLocked);
  assert.equal(hitLocked.blockedReason, 'locked');

  const { minIdx, maxIdx } = getMidGripRange(midGripRope.nodes.length);
  const midPt = midGripRope.nodes[Math.floor((minIdx + maxIdx) / 2)];
  const hitMidAllowed = hitTestRopes([midGripRope], midPt.x, midPt.y);
  assert.ok(hitMidAllowed);
  assert.equal(hitMidAllowed.blockedReason, null);

  // Near top end (node 1) should be blocked by mid_grip
  const endPt = midGripRope.nodes[1];
  const hitEndBlocked = hitTestRopes([midGripRope], endPt.x, endPt.y);
  assert.ok(hitEndBlocked);
  assert.equal(hitEndBlocked.blockedReason, 'mid_grip');
});
