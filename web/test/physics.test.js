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
import {
  dist,
  pointToSegment,
  findCrossings,
  computePegWinding,
  evaluateBoardTopology,
  ropeLength,
} from '../src/geometry.js';
import {
  createRope,
  dragRopeNode,
  settleRope,
  solveRopeConstraints,
  computeRopeSlack,
  canFlipBightOverPeg,
  flipBightOverPeg,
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

test('peg penetration regression: straight-through, grazing slide, double-peg pinch, and post-settle NEVER penetrate pegs', () => {
  const assertNoPenetration = (rope, pegs, label) => {
    for (let p = 0; p < pegs.length; p++) {
      const peg = pegs[p];
      const minAllowed = peg.r + PEG_CLEARANCE - 0.6;
      for (let i = 0; i < rope.nodes.length; i++) {
        const nd = dist(rope.nodes[i], peg);
        assert.ok(nd >= minAllowed, `[${label}] node ${i} penetrated peg ${p}: dist=${nd.toFixed(2)} < ${minAllowed}`);
      }
      for (let i = 0; i < rope.nodes.length - 1; i++) {
        const info = pointToSegment(peg, rope.nodes[i], rope.nodes[i + 1]);
        assert.ok(info.dist >= minAllowed, `[${label}] seg ${i} penetrated peg ${p}: dist=${info.dist.toFixed(2)} < ${minAllowed}`);
      }
    }
  };

  // Case 1: Straight-through peg center (直穿钉)
  const rStraight = makeStraightRope(0, { x: 90, segLen: 36 });
  const pegCenter = [{ x: 180, y: 240, r: 13 }];
  dragRopeNode(rStraight, 10, 290, 240, pegCenter);
  assertNoPenetration(rStraight, pegCenter, 'straight-through');

  // Case 2: Grazing slide along peg rim (贴边滑)
  const rGraze = makeStraightRope(1, { x: 90, segLen: 36 });
  dragRopeNode(rGraze, 10, 180, 240 - 16, pegCenter);
  dragRopeNode(rGraze, 10, 250, 240 - 15, pegCenter);
  assertNoPenetration(rGraze, pegCenter, 'grazing-slide');

  // Case 3: Double-peg pinch (双钉夹)
  const rPinch = makeStraightRope(2, { x: 80, segLen: 38 });
  const twinPegs = [
    { x: 170, y: 215, r: 13 },
    { x: 170, y: 265, r: 13 },
  ];
  dragRopeNode(rPinch, 10, 260, 240, twinPegs);
  dragRopeNode(rPinch, 10, 210, 240, twinPegs);
  assertNoPenetration(rPinch, twinPegs, 'double-peg-pinch');

  // Case 4: Post-settle convergence (settle 后)
  settleRope(rStraight, pegCenter, 12);
  assertNoPenetration(rStraight, pegCenter, 'post-settle-straight');
  settleRope(rPinch, twinPegs, 12);
  assertNoPenetration(rPinch, twinPegs, 'post-settle-pinch');
});

test('over/under blocking & LIFO order: dragging under-rope across over-rope is BLOCKED; moving over-rope first unlocks it', () => {
  const rUnder = makeStraightRope(0, { x: 260, z: 0.5, baseZ: 0.5, segLen: 36 });
  const rOver = makeStraightRope(1, { x: 90, z: 3.5, baseZ: 3.5, segLen: 36 });
  // Pull rOver (top) across rUnder (bottom) -> 2 crossings with rOver OVER rUnder
  dragRopeNode(rOver, 10, 310, 240, []);
  const ropes = [rUnder, rOver];
  const initCr = findCrossings(ropes);
  assert.equal(initCr.length, 2);
  assert.ok(initCr.every((c) => c.overRopeId === 1 && c.underRopeId === 0));

  // Attempt 1 (WRONG order): try dragging rUnder (bottom) leftwards across rOver (top) -> MUST BE BLOCKED!
  const resBlocked = dragRopeNode(rUnder, 10, 50, 240, [], {
    ropes,
    enforceOverUnder: true,
    applyResistance: true,
  });
  assert.equal(resBlocked.blockedByOver, true, 'dragging pinned under-rope across over-rope must be blocked');
  assert.equal(resBlocked.blockingRopeId, 1, 'blockingRopeId must identify the over-rope');
  assert.ok(findCrossings(ropes).length >= 2, 'under-rope must NOT pass through over-rope to clear crossings');

  // Attempt 2 (RIGHT LIFO order): drag rOver (top) back left -> UNBLOCKED, clears crossings to 0!
  const resOver = dragRopeNode(rOver, 10, 50, 240, [], {
    ropes,
    enforceOverUnder: true,
    applyResistance: true,
  });
  assert.equal(resOver.blockedByOver, false, 'top over-rope must move freely');
  assert.equal(findCrossings(ropes).length, 0, 'moving over-rope clears crossings cleanly');

  // Now rUnder is no longer pinned and moves freely!
  const resFree = dragRopeNode(rUnder, 10, 120, 240, [], {
    ropes,
    enforceOverUnder: true,
    applyResistance: true,
  });
  assert.equal(resFree.blockedByOver, false);
  assert.ok(rUnder.nodes[10].x < 160, 'formerly-under rope moves freely once over-rope clears');
});

test('fixed-length slack budget & real action flipBightOverPeg (弯环翻越钉顶): respects over-rope lock, slack, and unwraps winding to 0', () => {
  const peg = { x: 180, y: 240, r: 13 };
  const pegs = [peg];
  // Construct rope 0 wrapped around peg (winding !== 0) with ample slack
  const ctrl = [
    { x: 76, y: 120 },
    { x: 180, y: 196 },
    { x: 235, y: 240 },
    { x: 180, y: 284 },
    { x: 76, y: 360 },
  ];
  const nodes0 = [];
  for (let i = 0; i <= 20; i++) {
    const u = (i / 20) * (ctrl.length - 1);
    const seg = Math.min(ctrl.length - 2, Math.floor(u));
    const t = u - seg;
    nodes0.push({
      x: ctrl[seg].x + (ctrl[seg + 1].x - ctrl[seg].x) * t,
      y: ctrl[seg].y + (ctrl[seg + 1].y - ctrl[seg].y) * t,
      z: 1.0,
    });
  }
  const rWrapped = createRope({ id: 0, colorIndex: 0, nodes: nodes0, segLen: 36, baseZ: 1.0 });
  solveRopeConstraints(rWrapped, pegs, 12, -1, null);
  assert.equal(Math.abs(computePegWinding(rWrapped, peg)), 1);
  assert.ok(ropeLength(rWrapped.nodes) <= rWrapped.restLength * 1.02, 'rope respects fixed restLength');

  // Place Rope 1 OVER Rope 0 right near the peg wrap
  const rOver = makeStraightRope(1, { x: 280, z: 4.0, baseZ: 4.0, segLen: 38 });
  dragRopeNode(rOver, 10, 140, 240, pegs);
  const ropes = [rWrapped, rOver];

  // Step 1: Trying to flip rWrapped while pinned UNDER rOver -> BLOCKED (pinned_under)!
  const blockedCheck = canFlipBightOverPeg(ropes, 0, 0, pegs);
  assert.equal(blockedCheck.ok, false);
  assert.equal(blockedCheck.reason, 'pinned_under');
  assert.equal(blockedCheck.blockingRopeId, 1);

  // Step 2: Move rOver away (LIFO!) -> now rWrapped is unpinned!
  dragRopeNode(rOver, 10, 310, 240, pegs, { ropes, enforceOverUnder: true });
  assert.equal(findCrossings(ropes).length, 0);

  // Verify board is STILL NOT untangled (0 crossings, yet peg wrap remains!)
  const midTopo = evaluateBoardTopology(ropes, pegs);
  assert.equal(midTopo.crossingCount, 0);
  assert.equal(midTopo.pegWrapCount, 1);
  assert.equal(midTopo.isUntangled, false);

  // Step 3: If rope is artificially friction-locked with zero slack, flip is blocked (insufficient_slack)
  const savedRest = rWrapped.restLength;
  rWrapped.restLength = ropeLength(rWrapped.nodes) + 1;
  rWrapped.cinchTension = 0.9;
  const tautCheck = canFlipBightOverPeg(ropes, 0, 0, pegs);
  assert.equal(tautCheck.ok, false);
  assert.equal(tautCheck.reason, 'insufficient_slack');
  rWrapped.restLength = savedRest;
  rWrapped.cinchTension = 0;

  // Step 4: Flip slack bight over peg top cap -> unwraps winding to 0, keeps endpoints fixed, board untangled!
  const startPin = { ...rWrapped.pinStart };
  const endPin = { ...rWrapped.pinEnd };
  const flipRes = flipBightOverPeg(ropes, 0, 0, pegs);
  assert.equal(flipRes.ok, true);
  assert.equal(flipRes.newWinding, 0);
  assert.ok(dist(rWrapped.nodes[0], startPin) < 1e-9);
  assert.ok(dist(rWrapped.nodes[20], endPin) < 1e-9);

  const endTopo = evaluateBoardTopology(ropes, pegs);
  assert.equal(endTopo.pegWrapCount, 0);
  assert.equal(endTopo.isUntangled, true);
});
