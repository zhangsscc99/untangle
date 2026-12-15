import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOARD_W,
  BOARD_H,
  BOARD_PAD,
  HIT_RADIUS,
  HIT_RADIUS_RATIO,
  PEG_CLEARANCE,
  KNOT_CONFIG,
} from '../src/constants.js';
import { dist, pointToSegment, findCrossings } from '../src/geometry.js';
import {
  createRope,
  dragRopeNode,
  settleRope,
  hitTestRopes,
  maxSegmentStretchRatio,
  getMidGripRange,
  computePinMobility,
  evaluateMoveTightening,
} from '../src/physics.js';

function makeStraightRope(id = 0, opts = {}) {
  const nodes = [];
  for (let i = 0; i <= 20; i++) {
    nodes.push({ x: opts.x ?? 80, y: 80 + i * 16, z: opts.z ?? id });
  }
  return createRope({ id, colorIndex: id, nodes, segLen: 28, ...opts });
}

test('hit radius satisfies >= 5% viewport width constraint', () => {
  assert.ok(HIT_RADIUS_RATIO >= 0.05, `expected >= 0.05, got ${HIT_RADIUS_RATIO}`);
  assert.ok(HIT_RADIUS >= BOARD_W * 0.05);
});

test('drag stability: extreme drag does not tear, teleport, or move pinned endpoints', () => {
  const rope = makeStraightRope(0);
  const startPin = { ...rope.pinStart };
  const endPin = { ...rope.pinEnd };

  const targets = [
    { x: 600, y: 240 },
    { x: -200, y: 500 },
    { x: 350, y: -100 },
    { x: 260, y: 240 },
  ];

  for (const t of targets) {
    const prevNodes = rope.nodes.map((n) => ({ ...n }));
    dragRopeNode(rope, 10, t.x, t.y, []);

    assert.ok(dist(rope.nodes[0], startPin) < 1e-9);
    assert.ok(dist(rope.nodes[20], endPin) < 1e-9);

    for (let i = 1; i < rope.nodes.length - 1; i++) {
      const n = rope.nodes[i];
      assert.ok(Number.isFinite(n.x) && Number.isFinite(n.y));
      assert.ok(n.x >= BOARD_PAD - 1e-5 && n.x <= BOARD_W - BOARD_PAD + 1e-5);
      assert.ok(n.y >= BOARD_PAD - 1e-5 && n.y <= BOARD_H - BOARD_PAD + 1e-5);
    }

    const maxRatio = maxSegmentStretchRatio(rope);
    assert.ok(maxRatio <= 1.12, `segment stretched too much: ${maxRatio}`);
    assert.equal(prevNodes.length, rope.nodes.length);
  }
});

test('release behavior: rope stays in place after release with gentle settle (no spring-back)', () => {
  const rope = makeStraightRope(0);
  const initialMid = { ...rope.nodes[10] };

  dragRopeNode(rope, 10, 260, 240, []);
  const droppedMid = { ...rope.nodes[10] };
  assert.ok(droppedMid.x > initialMid.x + 120, 'rope should have moved rightward');

  settleRope(rope, [], 12);
  const settledMid = { ...rope.nodes[10] };

  const driftAfterRelease = dist(droppedMid, settledMid);
  assert.ok(driftAfterRelease < 18, `rope drifted too far after release: ${driftAfterRelease}`);
  assert.ok(settledMid.x > initialMid.x + 110, 'rope must not spring back to initial pose');
});

test('obstacle pegs: dragged rope cannot penetrate peg center', () => {
  const rope = makeStraightRope(0);
  const pegs = [{ x: 180, y: 240, r: 14 }];

  dragRopeNode(rope, 10, 280, 240, pegs);
  settleRope(rope, pegs, 4);

  const minAllowed = pegs[0].r + PEG_CLEARANCE - 2.5;
  for (let i = 0; i < rope.nodes.length - 1; i++) {
    const info = pointToSegment(pegs[0], rope.nodes[i], rope.nodes[i + 1]);
    assert.ok(info.dist >= minAllowed, `segment ${i} penetrated peg: dist=${info.dist} < ${minAllowed}`);
  }
});

test('hitTestRopes respects locked ropes, midGrip constraints, and prefers higher-z top rope', () => {
  const lockedRope = makeStraightRope(0, { locked: true, x: 80 });
  const midGripRope = makeStraightRope(1, { midGrip: true, x: 220 });

  const hitLocked = hitTestRopes([lockedRope], 80, 240);
  assert.ok(hitLocked);
  assert.equal(hitLocked.blockedReason, 'locked');

  const { minIdx, maxIdx } = getMidGripRange(midGripRope.nodes.length);
  const midPt = midGripRope.nodes[Math.floor((minIdx + maxIdx) / 2)];
  const hitMidAllowed = hitTestRopes([midGripRope], midPt.x, midPt.y);
  assert.ok(hitMidAllowed);
  assert.equal(hitMidAllowed.blockedReason, null);

  const endPt = midGripRope.nodes[1];
  const hitEndBlocked = hitTestRopes([midGripRope], endPt.x, endPt.y);
  assert.ok(hitEndBlocked);
  assert.equal(hitEndBlocked.blockedReason, 'mid_grip');

  // Overlapping ropes: higher-z rope is picked over lower-z rope
  const underRope = makeStraightRope(2, { x: 160, z: 0.5, baseZ: 0.5 });
  const overRope = makeStraightRope(3, { x: 162, z: 4.5, baseZ: 4.5 });
  const hitTop = hitTestRopes([overRope, underRope], 161, 240);
  assert.equal(hitTop.ropeId, 3, 'hitTestRopes should prefer higher-z over-rope when overlapping');
});

test('over/under pinning resistance slows buried cords while free top cords move at full mobility', () => {
  const rUnder = makeStraightRope(0, { x: 120, z: 0.5, baseZ: 0.5 });
  const rOver = makeStraightRope(1, { x: 240, z: 4.0, baseZ: 4.0 });
  // Pull rUnder across rOver so rUnder is pinned underneath twice near node 10
  dragRopeNode(rUnder, 10, 300, 240, []);
  const crossings = findCrossings([rUnder, rOver]);
  assert.ok(crossings.length >= 2);

  const mobUnder = computePinMobility(rUnder, 10, crossings);
  const mobOver = computePinMobility(rOver, 10, crossings);
  assert.ok(mobUnder < 1.0, `expected buried rope mobility < 1.0, got ${mobUnder}`);
  assert.equal(mobOver, 1.0, 'top unpinned rope should have full 1.0 mobility');
});

test('knot tightening & dead-knot penalty: pulling wrong direction cinches ropes, adds +1 move penalty & UI feedback', () => {
  const r0 = makeStraightRope(0, { x: 90, z: 1.0, baseZ: 1.0 });
  const r1 = makeStraightRope(1, { x: 250, z: 2.5, baseZ: 2.5 });
  const ropes = [r0, r1];
  const startPin0 = { ...r0.pinStart };
  const endPin0 = { ...r0.pinEnd };

  const beforeCrossings = findCrossings(ropes);
  assert.equal(beforeCrossings.length, 0);

  // Player drags r0 in the WRONG direction straight across r1 (+2 crossings!)
  dragRopeNode(r0, 10, 310, 240, []);
  settleRope(r0, [], 4);
  const afterCrossings = findCrossings(ropes);
  assert.ok(afterCrossings.length >= 2, `expected >= 2 crossings after wrong pull, got ${afterCrossings.length}`);

  // Formal level (penaltyEnabled: true) => cinches knot, enters dead_knot, +1 penalty move, -3s rush penalty!
  const formalResult = evaluateMoveTightening({
    ropes,
    beforeCrossings,
    afterCrossings,
    draggedRopeId: 0,
    pegs: [],
    penaltyEnabled: true,
    wasDeadKnot: false,
  });

  assert.equal(formalResult.tightened, true);
  assert.equal(formalResult.severe, true);
  assert.equal(formalResult.deadKnot, true);
  assert.equal(formalResult.knotState, 'dead_knot');
  assert.equal(formalResult.cinched, true, 'wrong-direction pull must physically cinch neighboring ropes');
  assert.equal(formalResult.penaltyMoves, 1, 'severe tightening must apply +1 step penalty');
  assert.equal(formalResult.timePenaltySec, KNOT_CONFIG.timeRushPenaltySec);
  assert.ok(formalResult.message.includes('罚步'), 'UI message must inform player of step penalty');

  // Cinching must NEVER move pinned endpoints or tear segments!
  assert.ok(dist(r0.nodes[0], startPin0) < 1e-9);
  assert.ok(dist(r0.nodes[20], endPin0) < 1e-9);
  assert.ok(maxSegmentStretchRatio(r0) <= 1.15);
  assert.ok(maxSegmentStretchRatio(r1) <= 1.15);

  // Tutorial / Zen (penaltyEnabled: false) => zero step penalty!
  const zenResult = evaluateMoveTightening({
    ropes,
    beforeCrossings,
    afterCrossings,
    draggedRopeId: 0,
    pegs: [],
    penaltyEnabled: false,
    wasDeadKnot: false,
  });
  assert.equal(zenResult.tightened, true);
  assert.equal(zenResult.penaltyMoves, 0, 'tutorial/Zen must NOT apply step penalty');
  assert.equal(zenResult.timePenaltySec, 0);
});
