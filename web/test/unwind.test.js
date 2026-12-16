import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOARD_W,
  HIT_RADIUS,
  UNWIND_CONFIG,
} from '../src/constants.js';
import {
  createBoardState,
  evaluateBoardState,
  verifyLengthConservation,
  hitTestFreeEnds,
  beginPull,
  updatePull,
  endPull,
  simulateStrandPull,
  getRemainingLayers,
  getTopRemainingLayerForStrand,
  isLayerBlocked,
  getUnblockedOuterLayers,
} from '../src/unwind.js';
import { generateLevel, buildReverseWrappedLevel } from '../src/levels.js';
import { createModeSession, applyPullResult } from '../src/modes.js';

test('hit radius for free ends satisfies >= 5% viewport width and refuses mid-ball body grabs', () => {
  assert.ok(HIT_RADIUS >= BOARD_W * 0.05, 'free-end touch hit radius must be >= 5% board width');
  const lv = generateLevel(1);
  const board = createBoardState(lv);

  // Grabbing the exact free end succeeds
  const tip = board.strands[0].freeEnd;
  const hit = hitTestFreeEnds(board, tip.x, tip.y);
  assert.ok(hit, 'must hit visible free end');
  assert.equal(hit.strandId, 0);

  // Grabbing the center of the tangled yarn ball (far from any free end) MUST return null
  const coreHit = hitTestFreeEnds(board, 180, 204);
  assert.equal(coreHit, null, 'grabbing arbitrary middle of yarn ball must NOT drag ropes');
});

test('pulling a PINNED (blocked) layer: remaining layers do NOT decrease, triggers snag point & cinch on hard pull, length conserved', () => {
  const lv = generateLevel(1); // Inner Blue (strand 1) pinned by Outer Pink (strand 0)
  const board = createBoardState(lv);

  const innerTop = getTopRemainingLayerForStrand(board, 1);
  assert.ok(innerTop);
  assert.equal(isLayerBlocked(board, innerTop), true, 'strand 1 inner layer must be blocked by strand 0');

  const beforeLayers = getRemainingLayers(board).length;
  const beforeCoiled = board.strands[1].coiledLength;
  const beforeFree = board.strands[1].freeLength;
  const totalLen = board.strands[1].totalLength;

  // Pull the pinned strand hard outward (past snagCinchPullDist)
  const res = simulateStrandPull(board, 1, 95);
  assert.equal(res.unwound, false, 'pinned layer MUST NOT unwind');
  assert.equal(res.snagged, true, 'pulling pinned layer MUST trigger snag');
  assert.equal(res.cinched, true, 'hard pulling pinned layer past threshold MUST trigger cinch');
  assert.ok(res.snagPoint, 'snag event must report exact snag point');

  const afterLayers = getRemainingLayers(board).length;
  assert.equal(afterLayers, beforeLayers, 'remaining layer count MUST NOT decrease when pulling pinned layer');
  assert.equal(board.strands[1].coiledLength, beforeCoiled, 'coiled length unchanged when snagged');
  assert.equal(board.strands[1].freeLength, beforeFree, 'free length unchanged when snagged');
  assert.ok(Math.abs((board.strands[1].coiledLength + board.strands[1].freeLength) - totalLen) < 1e-5);
  assert.equal(verifyLengthConservation(board), true);
  assert.equal(evaluateBoardState(board).isCleared, false);
});

test('pulling the OUTERMOST (unblocked) layer: remaining layers -1, coiled shrinks, free grows, total length strictly conserved', () => {
  const lv = generateLevel(2); // 3 strands, 4 layers
  const board = createBoardState(lv);

  const unblocked = getUnblockedOuterLayers(board);
  assert.ok(unblocked.length >= 1);
  const top = unblocked[0];
  const strand = board.strands[top.strandId];

  const layersBefore = getRemainingLayers(board).length;
  const totalLen = strand.totalLength;
  const coiledBefore = strand.coiledLength;
  const freeBefore = strand.freeLength;

  // Step-by-step live drag: verify continuous conservation mid-pull!
  const start = { ...strand.freeEnd };
  const drag = beginPull(board, top.strandId, start.x, start.y);
  assert.ok(drag);

  // Mid-pull (~50%): coiledLength visibly shorter, freeLength visibly longer, sum === totalLength!
  const midRes = updatePull(
    board,
    drag,
    start.x + top.pullDirection.x * 30,
    start.y + top.pullDirection.y * 30
  );
  assert.equal(midRes.event, 'pulling');
  assert.ok(midRes.progress > 0.3 && midRes.progress < 0.85);
  assert.ok(strand.coiledLength < coiledBefore, 'coiledLength must shrink while pulling outward');
  assert.ok(strand.freeLength > freeBefore, 'freeLength must grow while pulling outward');
  assert.ok(
    Math.abs((strand.coiledLength + strand.freeLength) - totalLen) < 1e-5,
    'total length must be strictly conserved mid-pull'
  );

  // Complete pull -> layer pops out (-1) and conservation holds!
  const doneRes = updatePull(
    board,
    drag,
    start.x + top.pullDirection.x * 80,
    start.y + top.pullDirection.y * 80
  );
  assert.equal(doneRes.unwound, true);
  assert.equal(doneRes.event, 'unwound');
  assert.ok(doneRes.slipAnim, 'unwinding a layer must emit slip-out animation data');

  const layersAfter = getRemainingLayers(board).length;
  assert.equal(layersAfter, layersBefore - 1, 'unwinding outermost layer must reduce layer count by EXACTLY 1');
  assert.ok(strand.coiledLength < coiledBefore);
  assert.ok(strand.freeLength > freeBefore);
  assert.ok(Math.abs((strand.coiledLength + strand.freeLength) - totalLen) < 1e-5);
  assert.equal(verifyLengthConservation(board), true);
  assert.equal(evaluateBoardState(board).isCleared, false, 'must NOT clear while inner layers remain');
});

test('layer-by-layer peeling exposes inner layers and ONLY clears when ALL layers reach 0', () => {
  const lv = generateLevel(6); // 4 strands, 7 layers
  const board = createBoardState(lv);

  for (let step = 0; step < lv.solutionOrder.length; step++) {
    const layerId = lv.solutionOrder[step];
    const layer = board.layerById[layerId];
    assert.equal(isLayerBlocked(board, layer), false, `step ${step} layer ${layerId} must be exposed after outer layers removed`);

    const before = getRemainingLayers(board).length;
    assert.equal(evaluateBoardState(board).isCleared, false, 'must NOT be cleared before final layer is unwound');

    const res = simulateStrandPull(board, layer.strandId, 95);
    assert.equal(res.unwound, true);
    assert.equal(getRemainingLayers(board).length, before - 1);
    assert.equal(verifyLengthConservation(board), true);
  }

  const endEval = evaluateBoardState(board);
  assert.equal(endEval.remainingLayers, 0);
  assert.equal(endEval.isCleared, true, 'clearing ALL layers must win');
  assert.equal(endEval.lengthConserved, true);
});

test('NEGATIVE WIN GUARD: zero 2D geometric overlap while wrap layers remain MUST NOT win!', () => {
  // Construct a board with 2 non-overlapping wrap layers (1 strand on left core, 1 on right core)
  // AND also test Level 1 after unwinding outer layer so only 1 lone coil remains (0 geometric crossings!).
  const lv1 = generateLevel(1);
  const board = createBoardState(lv1);

  // Pull ONLY the outer layer (strand 0) -> 1 lone inner coil remains (strand 1).
  // With only 1 strand remaining, 2D geometric crossings among strands is STRICTLY 0!
  const res = simulateStrandPull(board, 0, 90);
  assert.equal(res.unwound, true);

  const ev = evaluateBoardState(board);
  assert.equal(ev.tailGeometricCrossings, 0, 'tails have 0 geometric overlap');
  assert.equal(ev.wrapGeometricCrossings, 0, 'remaining lone wrap has 0 geometric overlap with other strands');
  assert.equal(ev.remainingLayers, 1, '1 wrap layer still remains coiled!');
  assert.equal(ev.isCleared, false, '0 geometric crossings MUST NOT win while wrap layer remains!');

  // Verify modes engine also refuses to clear when remainingLayers > 0
  const sess = createModeSession('classic', lv1);
  const outcome = applyPullResult(sess, {
    layersBefore: 2,
    layersAfter: 1,
    unwound: true,
    isCleared: ev.isCleared,
  });
  assert.equal(outcome.cleared, false);
  assert.equal(sess.status, 'playing');

  // Even dragging the lone free end sideways/inward (without unwinding) keeps 0 crossings & NOT cleared!
  const s1 = board.strands[1];
  const drag = beginPull(board, 1, s1.freeEnd.x, s1.freeEnd.y);
  updatePull(board, drag, 180, 204); // push inward instead of pulling out
  const endRes = endPull(board, drag);
  assert.equal(endRes.unwound, false);
  assert.equal(evaluateBoardState(board).remainingLayers, 1);
  assert.equal(evaluateBoardState(board).isCleared, false);
});

test('directional_pull mechanic rejects wrong-angle pull and succeeds along exit tangent', () => {
  const lv = buildReverseWrappedLevel({
    id: 99,
    strandCount: 2,
    layerCount: 2,
    wrapKind: 'directional_pull',
    directionalRatio: 1.0,
    seedStr: 'dir-test-1',
  });
  const board = createBoardState(lv);
  const top = getUnblockedOuterLayers(board)[0];
  top.requiredDirection = true;

  // Pull OPPOSITE to pullDirection -> rejected with wrong_direction!
  const oppDir = { x: -top.pullDirection.x, y: -top.pullDirection.y };
  const wrongRes = simulateStrandPull(board, top.strandId, 80, oppDir);
  assert.equal(wrongRes.unwound, false);
  assert.equal(wrongRes.snagged, true);
  assert.equal(getRemainingLayers(board).length, 2);

  // Pull ALONG pullDirection -> cleanly unwinds!
  const rightRes = simulateStrandPull(board, top.strandId, 85, top.pullDirection);
  assert.equal(rightRes.unwound, true);
  assert.equal(getRemainingLayers(board).length, 1);
});

test('performance budget: heaviest level (L36, 8 strands, 24 layers) pull + evaluate stays far below 16.67ms', () => {
  const l36 = generateLevel(36);
  const board = createBoardState(l36);
  const top = getUnblockedOuterLayers(board)[0];
  const strand = board.strands[top.strandId];
  const start = { ...strand.freeEnd };

  const t0 = performance.now();
  const drag = beginPull(board, top.strandId, start.x, start.y);
  for (let i = 1; i <= 30; i++) {
    const t = (i / 30) * 50;
    updatePull(board, drag, start.x + top.pullDirection.x * t, start.y + top.pullDirection.y * t);
    evaluateBoardState(board);
  }
  endPull(board, drag);
  const totalMs = performance.now() - t0;
  const perFrameMs = totalMs / 30;
  assert.ok(perFrameMs < 8, `L36 per-frame pull+evaluate was ${perFrameMs.toFixed(2)}ms (must be < 8ms for 60fps)`);
});
