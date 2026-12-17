import test from 'node:test';
import assert from 'node:assert/strict';
import {
  UNWIND_CONFIG,
  MECHANIC_INFO,
  TWIST_INFO,
} from '../src/constants.js';
import { generateLevel } from '../src/levels.js';
import {
  createBoardState,
  evaluateBoardState,
  verifyLengthConservation,
  getRemainingLayers,
  getTopRemainingLayerForStrand,
  isLayerBlocked,
  getBoardPullThresholds,
  beginPull,
  updatePull,
  endPull,
} from '../src/unwind.js';
import {
  ONBOARD_CONFIG,
  createOnboardDemoState,
  shouldBlockPlayerInput,
  startOnboardDemo,
  cancelOnboardDemo,
  stepOnboardDemo,
  tickOnboardIdle,
  resetOnboardIdle,
} from '../src/onboard.js';

function rotateVec(vec, deg) {
  const rad = (deg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return { x: vec.x * c - vec.y * s, y: vec.x * s + vec.y * c };
}

test('L1 auto-demo really unwinds outer layer (2 -> 1), conserves length, and unlocks remaining layer', () => {
  const lv1 = generateLevel(1);
  const board = createBoardState(lv1);
  const demo = createOnboardDemoState();

  assert.equal(getRemainingLayers(board).length, 2);
  assert.equal(shouldBlockPlayerInput(demo), false);

  const started = startOnboardDemo(demo, board, { mode: 'extract', isOpening: true });
  assert.equal(started.started, true);
  assert.equal(started.mode, 'extract');
  assert.equal(shouldBlockPlayerInput(demo), true, 'input MUST be blocked while demo is active');

  let unwoundEvents = 0;
  let sawSlipAnim = false;
  let finished = false;
  for (let t = 0; t < ONBOARD_CONFIG.demoDurationMs + 100; t += 16) {
    const res = stepOnboardDemo(demo, board, 16);
    if (res.unwoundResult && res.unwoundResult.unwound) {
      unwoundEvents += 1;
      if (res.unwoundResult.slipAnim) sawSlipAnim = true;
    }
    if (res.finished) {
      finished = true;
      break;
    }
    assert.equal(shouldBlockPlayerInput(demo), true, 'input remains blocked until demo completes');
  }

  assert.equal(finished, true, '2s demo must finish cleanly');
  assert.equal(unwoundEvents, 1, 'demo must physically unwind exactly 1 outer layer');
  assert.equal(sawSlipAnim, true, 'demo unwind must emit slip animation');
  assert.equal(shouldBlockPlayerInput(demo), false, 'input unlocked immediately after demo completes');
  assert.equal(getRemainingLayers(board).length, 1, 'remaining layers must drop 2 -> 1');
  assert.equal(evaluateBoardState(board).isCleared, false, 'player still plays remaining layer');
  assert.equal(verifyLengthConservation(board), true, 'length conservation preserved after demo');

  // Remaining strand 1 is now unblocked and ready for the player!
  const remainingTop = getTopRemainingLayerForStrand(board, 1);
  assert.ok(remainingTop);
  assert.equal(isLayerBlocked(board, remainingTop), false);
});

test('L1 demo blocks input while running and cancel/skip retracts mid-pull cleanly', () => {
  const lv1 = generateLevel(1);
  const board = createBoardState(lv1);
  const demo = createOnboardDemoState();

  startOnboardDemo(demo, board, { mode: 'extract', isOpening: true });
  assert.equal(shouldBlockPlayerInput(demo), true);

  // Advance partway through the pull (before completion)
  for (let i = 0; i < 40; i++) {
    stepOnboardDemo(demo, board, 16); // 640ms
  }
  assert.equal(demo.active, true);
  assert.equal(shouldBlockPlayerInput(demo), true);
  assert.equal(getRemainingLayers(board).length, 2);

  // Skip/cancel demo mid-pull -> unlocks input & retracts cleanly without unwinding
  const cancelRes = cancelOnboardDemo(demo, board);
  assert.equal(cancelRes.cancelled, true);
  assert.equal(shouldBlockPlayerInput(demo), false);
  assert.equal(getRemainingLayers(board).length, 2);
  assert.equal(verifyLengthConservation(board), true);
});

test('Relaxed thresholds for L1-3: release <= 0.35, auto <= 0.55, small pull completes on release; L4+ unchanged', () => {
  for (const id of [1, 2, 3]) {
    const board = createBoardState(generateLevel(id));
    const th = getBoardPullThresholds(board);
    assert.equal(th.isEarly, true, `L${id} must use early relaxed thresholds`);
    assert.ok(th.releaseCompleteRatio <= 0.35, `L${id} releaseCompleteRatio must be <= 0.35`);
    assert.ok(th.minPullRatioToComplete <= 0.55, `L${id} minPullRatioToComplete must be <= 0.55`);
    assert.ok(Math.abs(th.directionMinCos - Math.cos((60 * Math.PI) / 180)) < 1e-6);
  }

  // L4+ keeps original strict thresholds
  const board4 = createBoardState(generateLevel(4));
  const th4 = getBoardPullThresholds(board4);
  assert.equal(th4.isEarly, false);
  assert.equal(th4.minPullRatioToComplete, UNWIND_CONFIG.minPullRatioToComplete);
  assert.equal(th4.releaseCompleteRatio, UNWIND_CONFIG.releaseCompleteRatio);

  // Small pull (22px -> ratio ~0.39 >= 0.35) on L1 completes cleanly on release!
  const b1 = createBoardState(generateLevel(1));
  const strand0 = b1.strands[0];
  const top0 = getTopRemainingLayerForStrand(b1, 0);
  const start = { ...strand0.freeEnd };
  const drag = beginPull(b1, 0, start.x, start.y);
  const mid = updatePull(b1, drag, start.x + top0.pullDirection.x * 22, start.y + top0.pullDirection.y * 22);
  assert.equal(mid.event, 'pulling', '22px is below auto-complete 0.55');
  assert.equal(mid.releaseReady, true, '22px is above release-complete 0.35');
  const endRes = endPull(b1, drag);
  assert.equal(endRes.unwound, true, 'releasing after 22px pull MUST complete on L1');
  assert.equal(getRemainingLayers(b1).length, 1);

  // Moderate pull (34px -> ratio ~0.61 >= 0.55) on remaining L1 layer auto-completes immediately!
  const strand1 = b1.strands[1];
  const top1 = getTopRemainingLayerForStrand(b1, 1);
  const start1 = { ...strand1.freeEnd };
  const drag1 = beginPull(b1, 1, start1.x, start1.y);
  const autoRes = updatePull(b1, drag1, start1.x + top1.pullDirection.x * 34, start1.y + top1.pullDirection.y * 34);
  assert.equal(autoRes.unwound, true, '34px pull MUST auto-complete on L1');
  assert.equal(getRemainingLayers(b1).length, 0);
  assert.equal(evaluateBoardState(b1).isCleared, true);
});

test('L1-3 ±60° direction tolerance: +55° completes cleanly; wrong direction (>60°) rebounds elastically without failure or snag', () => {
  // +55° off pullDirection -> within ±60° tolerance -> succeeds!
  const b1 = createBoardState(generateLevel(1));
  const s0 = b1.strands[0];
  const top0 = getTopRemainingLayerForStrand(b1, 0);
  const angledDir = rotateVec(top0.pullDirection, 55);
  const dragOk = beginPull(b1, 0, s0.freeEnd.x, s0.freeEnd.y);
  const updOk = updatePull(b1, dragOk, s0.freeEnd.x + angledDir.x * 40, s0.freeEnd.y + angledDir.y * 40);
  const finOk = updOk.unwound ? updOk : endPull(b1, dragOk);
  assert.equal(finOk.unwound, true, '40px pull at +55° (within ±60°) must complete');

  // +120° off pullDirection (wrong direction) -> elastic rebound, NO snag, NO fail!
  const b2 = createBoardState(generateLevel(1));
  const s0b = b2.strands[0];
  const top0b = getTopRemainingLayerForStrand(b2, 0);
  const wrongDir = rotateVec(top0b.pullDirection, 120);
  const dragBad = beginPull(b2, 0, s0b.freeEnd.x, s0b.freeEnd.y);
  const updBad = updatePull(b2, dragBad, s0b.freeEnd.x + wrongDir.x * 40, s0b.freeEnd.y + wrongDir.y * 40);
  assert.equal(updBad.event, 'elastic_rebound');
  assert.equal(updBad.unwound, false);
  assert.equal(updBad.snagged, false);
  assert.equal(updBad.cinched, false);
  const endBad = endPull(b2, dragBad);
  assert.equal(endBad.event, 'retract');
  assert.equal(endBad.unwound, false);
  assert.equal(getRemainingLayers(b2).length, 2);
  assert.equal(verifyLengthConservation(b2), true);
});

test('L1 idle auto-replay triggers after 8s of no effective action without auto-winning last layer', () => {
  const board = createBoardState(generateLevel(1));
  const demo = createOnboardDemoState();

  // Complete opening demo first so 1 layer remains
  startOnboardDemo(demo, board, { mode: 'extract', isOpening: true });
  for (let i = 0; i < 140 && demo.active; i++) {
    stepOnboardDemo(demo, board, 16);
  }
  assert.equal(getRemainingLayers(board).length, 1);

  // 7.5s idle -> not triggered yet
  const t1 = tickOnboardIdle(demo, board, 7500, { enabled: true, isDragging: false });
  assert.equal(t1.triggered, false);

  // Reset idle resets timer cleanly
  resetOnboardIdle(demo);
  const t2 = tickOnboardIdle(demo, board, 7500, { enabled: true, isDragging: false });
  assert.equal(t2.triggered, false);

  // Push past 8000ms -> triggers replay in 'preview' mode!
  const t3 = tickOnboardIdle(demo, board, 600, { enabled: true, isDragging: false });
  assert.equal(t3.triggered, true);
  assert.equal(t3.mode, 'preview');
  assert.equal(demo.active, true);
  assert.equal(demo.replayCount, 1);

  // Step preview demo to completion -> does NOT steal the win (1 layer still remains!)
  for (let i = 0; i < 140 && demo.active; i++) {
    stepOnboardDemo(demo, board, 16);
  }
  assert.equal(demo.active, false);
  assert.equal(getRemainingLayers(board).length, 1);
  assert.equal(evaluateBoardState(board).isCleared, false);
});

test('Level 1 & Level 2 onboarding copy is clear and jargon-free', () => {
  assert.equal(MECHANIC_INFO.pull_end.tip, '按住发光的线头，往箭头方向拖出去');
  assert.equal(TWIST_INFO.first_pull.tip, '按住发光的线头，往箭头方向拖出去');
  assert.equal(MECHANIC_INFO.pull_end.tip.includes('层序'), false);
  assert.equal(MECHANIC_INFO.pull_end.tip.includes('缠绕'), false);
  assert.equal(MECHANIC_INFO.cross_strap.tip, '先抽发光的那根，被压住的抽不动');
});
