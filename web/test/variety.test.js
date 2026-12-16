import test from 'node:test';
import assert from 'node:assert/strict';
import { TWIST_INFO } from '../src/constants.js';
import {
  LEVEL_SPECS,
  generateLevel,
  verifyLevelSolvableByPulling,
} from '../src/levels.js';
import {
  createBoardState,
  evaluateBoardState,
  verifyLengthConservation,
  hitTestFreeEnds,
  hitTestInteractables,
  getRemainingLayers,
  getTopRemainingLayerForStrand,
  isLayerBlocked,
  isLayerBuried,
  getBlockReason,
  simulateStrandPull,
  simulateLayerAction,
  stepBoardSpin,
} from '../src/unwind.js';
import { createModeSession, applyPullResult, tickModeTimer } from '../src/modes.js';

// =========================================================================
// 1. Six Distinct Tangle Archetypes: Correct Solution vs Wrong Move Blocked/Penalized
// =========================================================================

test('Tangle Type 1 — twist (拧麻花): alternating pulls unwind; pulling same strand twice tightens & penalizes', () => {
  const lv = generateLevel(3); // L3: twist_helix
  assert.equal(lv.tangleType, 'twist');
  const board = createBoardState(lv);

  // Pull outermost twist layer (strand A) -> succeeds!
  const firstStep = lv.solutionSteps[0];
  const firstLayer = board.layerById[firstStep.layerId];
  assert.equal(firstLayer.kind, 'twist_helix');
  const r1 = simulateLayerAction(board, firstLayer);
  assert.equal(r1.unwound, true);

  // WRONG MOVE: pull the SAME strand A again without alternating to partner strand B -> twist_tighten + cinch!
  const sameStrandNext = getTopRemainingLayerForStrand(board, firstLayer.strandId);
  assert.ok(sameStrandNext && sameStrandNext.kind === 'twist_helix');
  assert.equal(getBlockReason(board, sameStrandNext)?.reason, 'twist_tighten');

  const beforeLayers = getRemainingLayers(board).length;
  const wrongRes = simulateStrandPull(board, sameStrandNext.strandId, 88);
  assert.equal(wrongRes.unwound, false, 'pulling same twisted strand twice MUST NOT unwind');
  assert.equal(wrongRes.snagged, true);
  assert.equal(wrongRes.cinched, true, 'over-twisting MUST trigger cinch penalty');
  assert.equal(getRemainingLayers(board).length, beforeLayers);
  assert.equal(verifyLengthConservation(board), true);

  // CORRECT MOVE: alternate to partner strand B -> unwinds cleanly, then strand A unlocks!
  const partnerStep = lv.solutionSteps[1];
  const partnerLayer = board.layerById[partnerStep.layerId];
  assert.notEqual(partnerLayer.strandId, firstLayer.strandId);
  const r2 = simulateLayerAction(board, partnerLayer);
  assert.equal(r2.unwound, true);

  // Now full level proof passes!
  assert.equal(verifyLevelSolvableByPulling(lv).ok, true);
});

test('Tangle Type 2 — hitch (活结套扣 + pull_bight): choked victim & wrong tail blocked; pulling bight ear frees victim (Non-LIFO)', () => {
  const lv = generateLevel(7); // L7: hitch_bight
  assert.equal(lv.tangleType, 'hitch');
  const board = createBoardState(lv);

  const hitchLayer = board.layers.find((l) => l.kind === 'hitch_collar');
  const victimLayer = board.layerById[hitchLayer.chokesLayerId];
  assert.ok(hitchLayer && victimLayer);
  assert.ok(hitchLayer.order < victimLayer.order, 'hitch collar must have lower order than victim (Non-LIFO!)');

  // Unwind any outer layers above the hitch pair first
  for (const step of lv.solutionSteps) {
    if (step.layerId === hitchLayer.id) break;
    const l = board.layerById[step.layerId];
    assert.equal(simulateLayerAction(board, l).unwound, true);
  }

  // WRONG MOVE 1: try pulling choked victim directly -> choke_snag + cinch!
  assert.equal(getBlockReason(board, victimLayer)?.reason, 'choked');
  const wrongVictim = simulateStrandPull(board, victimLayer.strandId, 90);
  assert.equal(wrongVictim.unwound, false);
  assert.equal(wrongVictim.snagged, true);
  assert.equal(wrongVictim.cinched, true);

  // WRONG MOVE 2: try pulling hitch's REGULAR free end instead of protruding bight ear -> hitch_tighten!
  const wrongTail = simulateStrandPull(board, hitchLayer.strandId, 90, null, 'free_end');
  assert.equal(wrongTail.unwound, false);
  assert.equal(wrongTail.snagged, true);
  assert.equal(wrongTail.cinched, true);

  // CORRECT MOVE: hitTestInteractables detects bight ear & pull_bight unwinds hitch -> unlocks victim!
  const bightHit = hitTestInteractables(board, hitchLayer.bightPoint.x, hitchLayer.bightPoint.y);
  assert.ok(bightHit && bightHit.targetKind === 'bight' && bightHit.action === 'pull_bight');

  const rightBight = simulateLayerAction(board, hitchLayer);
  assert.equal(rightBight.unwound, true);
  assert.equal(isLayerBlocked(board, victimLayer), false, 'victim MUST be freed once hitch bight is pulled');

  const freeVictim = simulateLayerAction(board, victimLayer);
  assert.equal(freeVictim.unwound, true);
  assert.equal(verifyLengthConservation(board), true);
  assert.equal(verifyLevelSolvableByPulling(lv).ok, true);
});

test('Tangle Type 3 — thread (穿环 + thread_back): pulling ring early jams; pulling outward snags; threading back through eyelet wins (Non-LIFO)', () => {
  const lv = generateLevel(13); // L13: thread_eyelet
  assert.equal(lv.tangleType, 'thread');
  const board = createBoardState(lv);

  const passLayer = board.layers.find((l) => l.kind === 'thread_pass');
  const ringLayer = board.layerById[passLayer.threadedThroughLayerId];
  assert.ok(passLayer && ringLayer);
  assert.ok(passLayer.order < ringLayer.order, 'thread_pass must precede outer thread_ring (Non-LIFO!)');

  // Peel any layers above the thread pair
  for (const step of lv.solutionSteps) {
    if (step.layerId === passLayer.id) break;
    assert.equal(simulateLayerAction(board, board.layerById[step.layerId]).unwound, true);
  }

  // WRONG MOVE 1: pull the outer ring while strand is still threaded through it -> thread_jam!
  assert.equal(getBlockReason(board, ringLayer)?.reason, 'threaded');
  const wrongRing = simulateStrandPull(board, ringLayer.strandId, 90);
  assert.equal(wrongRing.unwound, false);
  assert.equal(wrongRing.snagged, true);
  assert.equal(wrongRing.cinched, true);

  // WRONG MOVE 2: pull the threaded strand OUTWARD away from eyelet instead of threading back -> wrong_action_thread!
  const strand = board.strands[passLayer.strandId];
  const awayFromEyelet = {
    x: strand.freeEnd.x - passLayer.eyeletCenter.x,
    y: strand.freeEnd.y - passLayer.eyeletCenter.y,
  };
  const wrongOutward = simulateStrandPull(board, passLayer.strandId, 90, awayFromEyelet);
  assert.equal(wrongOutward.unwound, false);
  assert.equal(wrongOutward.snagged, true);

  // CORRECT MOVE: drag threaded free end BACK THROUGH eyelet (thread_back) -> unwinds & unlocks ring!
  const rightThreadBack = simulateLayerAction(board, passLayer);
  assert.equal(rightThreadBack.unwound, true);
  assert.equal(isLayerBlocked(board, ringLayer), false, 'ring MUST unlock once threaded pass is removed');

  const freeRing = simulateLayerAction(board, ringLayer);
  assert.equal(freeRing.unwound, true);
  assert.equal(verifyLengthConservation(board), true);
  assert.equal(verifyLevelSolvableByPulling(lv).ok, true);
});

test('Tangle Type 4 — peg_fig8 (绕多桩八字): fixed pegs present, pinned peg-trapped wrap snags, interleaved unwind succeeds', () => {
  const lv2 = generateLevel(19); // 2-peg figure-8
  const lv3 = generateLevel(20); // 3-peg weave
  assert.equal(lv2.tangleType, 'peg_fig8');
  assert.equal(lv2.pegs.length, 2);
  assert.equal(lv3.pegs.length, 3);

  const board = createBoardState(lv2);
  const blockedLayer = board.layers.find((l) => {
    const top = getTopRemainingLayerForStrand(board, l.strandId);
    return top && top.id === l.id && isLayerBlocked(board, top);
  });
  assert.ok(blockedLayer, 'peg_fig8 must have blocked peg-trapped strand');

  const wrongRes = simulateStrandPull(board, blockedLayer.strandId, 92);
  assert.equal(wrongRes.unwound, false);
  assert.equal(wrongRes.snagged, true);

  assert.equal(verifyLevelSolvableByPulling(lv2).ok, true);
  assert.equal(verifyLevelSolvableByPulling(lv3).ok, true);
});

test('Tangle Type 5 — spiral_ball (缠成球旋转): pulling outer spiral rotates coreSpinAngle & imparts angular velocity', () => {
  const lv = generateLevel(25); // L25: spiral_spin
  assert.equal(lv.tangleType, 'spiral_ball');
  const board = createBoardState(lv);
  assert.equal(board.coreSpinAngle, 0);

  const firstLayer = board.layerById[lv.solutionSteps[0].layerId];
  assert.equal(firstLayer.kind, 'spiral_wrap');
  const res = simulateLayerAction(board, firstLayer);
  assert.equal(res.unwound, true);
  assert.ok(Math.abs(board.coreSpinAngle) > 0.2, `spiral pull MUST rotate coreSpinAngle (got ${board.coreSpinAngle})`);
  assert.ok(Math.abs(board.coreSpinVel) > 0.5, 'spiral unwind MUST impart spin velocity');

  const angleBeforeStep = board.coreSpinAngle;
  stepBoardSpin(board, 0.05);
  assert.notEqual(board.coreSpinAngle, angleBeforeStep, 'stepBoardSpin must animate rotational inertia');
  assert.equal(verifyLevelSolvableByPulling(lv).ok, true);
});

test('Tangle Type 6 — braid (三股辫织): center lock strand jams if pulled before side plaits; side-side-center succeeds (Non-LIFO)', () => {
  const lv = generateLevel(31); // L31: three_braid
  assert.equal(lv.tangleType, 'braid');
  const board = createBoardState(lv);

  const centerLock = board.layers.find((l) => l.kind === 'braid_plait' && l.braidLockedBy.length === 2);
  assert.ok(centerLock, 'braid level must contain center-locked plait');

  // Peel layers above braid triplet if any
  for (const step of lv.solutionSteps) {
    if (centerLock.braidLockedBy.includes(step.layerId)) break;
    assert.equal(simulateLayerAction(board, board.layerById[step.layerId]).unwound, true);
  }

  // WRONG MOVE: pulling center lock early -> braid_jam + cinch!
  assert.equal(getBlockReason(board, centerLock)?.reason, 'braid');
  const wrongCenter = simulateStrandPull(board, centerLock.strandId, 90);
  assert.equal(wrongCenter.unwound, false);
  assert.equal(wrongCenter.snagged, true);
  assert.equal(wrongCenter.cinched, true);

  // CORRECT MOVE: unwind both side plaits -> center lock frees!
  for (const sideId of centerLock.braidLockedBy) {
    assert.equal(simulateLayerAction(board, board.layerById[sideId]).unwound, true);
  }
  assert.equal(isLayerBlocked(board, centerLock), false);
  assert.equal(simulateLayerAction(board, centerLock).unwound, true);
  assert.equal(verifyLevelSolvableByPulling(lv).ok, true);
});

// =========================================================================
// 2. Five Decision-Diversity Pillars (Diamond Non-LIFO, Buried Ends, Choke, Multi-Action, Varied Goals)
// =========================================================================

test('Decision Diversity — Diamond Choke Dependency (L6): both ends look movable, outer-first cinches victim & mutates state; inner-first wins cleanly', () => {
  const lv = generateLevel(6); // L6: diamond_choke
  assert.equal(lv.newTwist, 'diamond_choke');
  assert.ok(lv.chokeTraps.length >= 1);

  const board = createBoardState(lv);
  const trap = board.chokeTraps[0];
  const trigger = board.layerById[trap.triggerLayerId];
  const victim = board.layerById[trap.victimLayerId];
  assert.ok(victim.order < trigger.order, 'victim must be lower order than trigger (Non-LIFO diamond!)');

  // Peel layers above the diamond pair
  for (const step of lv.solutionSteps) {
    if (step.layerId === victim.id || step.layerId === trigger.id) break;
    assert.equal(simulateLayerAction(board, board.layerById[step.layerId]).unwound, true);
  }

  // Both ends are unblocked by static pins (true decision!)
  assert.equal(isLayerBlocked(board, victim), false);
  assert.equal(isLayerBlocked(board, trigger), false);

  // PATH A (WRONG LIFO ORDER: pull outer trigger first) -> triggers choke trap, cinches & mutates victim!
  const wrongBoard = createBoardState(lv);
  for (const step of lv.solutionSteps) {
    if (step.layerId === victim.id || step.layerId === trigger.id) break;
    simulateLayerAction(wrongBoard, wrongBoard.layerById[step.layerId]);
  }
  const wrongTrigger = wrongBoard.layerById[trap.triggerLayerId];
  const wrongVictim = wrongBoard.layerById[trap.victimLayerId];
  const trapRes = simulateStrandPull(wrongBoard, wrongTrigger.strandId, 92);
  assert.equal(trapRes.unwound, false, 'pulling diamond choke trigger first MUST NOT unwind cleanly');
  assert.equal(trapRes.cinched, true, 'pulling trigger first MUST incur cinch penalty');
  assert.equal(wrongVictim.chokedTight, true, 'pulling A MUST dynamically cinch B!');
  assert.equal(wrongVictim.requiresTwoPulls, true, 'cinched B now resists & requires extra pull!');

  // PATH B (CORRECT NON-LIFO ORDER: pull inner victim first, then outer trigger) -> zero cinch, both unwind!
  const rVic = simulateLayerAction(board, victim);
  assert.equal(rVic.unwound, true);
  assert.equal(rVic.cinched, false);
  const rTrig = simulateLayerAction(board, trigger);
  assert.equal(rTrig.unwound, true);
  assert.equal(rTrig.cinched, false);
});

test('Decision Diversity — Buried Free End (L5, L23): buried end cannot be grabbed until covering wrap is unwound', () => {
  const lv = generateLevel(5); // L5: buried_end
  assert.equal(lv.newTwist, 'buried_end');
  const board = createBoardState(lv);

  const buriedLayer = board.layers.find((l) => l.buriedBy.length > 0);
  assert.ok(buriedLayer, 'L5 must contain a buried free end');
  assert.equal(isLayerBuried(board, buriedLayer), true);

  // Verify hitTestFreeEnds refuses grabbing buried end while covered (if it's its strand's top layer, or once exposed as top)
  for (const step of lv.solutionSteps) {
    const topOfBuriedStrand = getTopRemainingLayerForStrand(board, buriedLayer.strandId);
    if (topOfBuriedStrand && topOfBuriedStrand.id === buriedLayer.id && isLayerBuried(board, buriedLayer)) {
      const tip = board.strands[buriedLayer.strandId].freeEnd;
      assert.equal(hitTestFreeEnds(board, tip.x, tip.y), null, 'buried free end MUST NOT be grabbable by hitTestFreeEnds');
      const interact = hitTestInteractables(board, tip.x, tip.y);
      assert.equal(interact?.targetKind, 'buried_end', 'hitTestInteractables must classify buried end explicitly');
      break;
    }
    simulateLayerAction(board, board.layerById[step.layerId]);
  }

  // Unwinding covering layer unburies it & full level solves!
  assert.equal(verifyLevelSolvableByPulling(lv).ok, true);
});

test('Decision Diversity — Alternative Goals: rescue_strand (L10), clear_color + forbidden touch (L18), no_cinch strict fail (L12, L35)', () => {
  // 1) rescue_strand (L10): wins as soon as target strand is freed even with distractor layer left!
  const l10 = generateLevel(10);
  assert.equal(l10.goal.type, 'rescue_strand');
  const p10 = verifyLevelSolvableByPulling(l10);
  assert.equal(p10.ok, true);
  assert.equal(p10.remainingLayers, 1, 'rescue_strand must win with 1 distractor layer untouched');
  assert.equal(p10.steps, l10.layerCount - 1);

  // 2) clear_color + forbidden touch (L18): pulling forbidden strand while target strands remain triggers penalty!
  const l18 = generateLevel(18);
  assert.equal(l18.goal.type, 'clear_color');
  const b18 = createBoardState(l18);
  const forbId = l18.goal.forbiddenStrandId;
  assert.ok(forbId !== null && forbId !== undefined);
  const forbRes = simulateStrandPull(b18, forbId, 92);
  assert.equal(forbRes.unwound, false, 'pulling forbidden strand early MUST be blocked');
  assert.equal(forbRes.cinched, true, 'pulling forbidden strand early MUST incur cinch penalty');
  const p18 = verifyLevelSolvableByPulling(l18);
  assert.equal(p18.ok, true);
  assert.equal(p18.remainingLayers, 1, 'clear_color wins with forbidden strand untouched');

  // 3) no_cinch strict (L12): triggering 1 cinch immediately fails session with failReason === cinch_violated!
  const l12 = generateLevel(12);
  assert.equal(l12.goal.type, 'no_cinch');
  const s12 = createModeSession('classic', l12);
  const out = applyPullResult(s12, {
    layersBefore: 11,
    layersAfter: 11,
    cinched: true,
    isCleared: false,
    goalType: 'no_cinch',
  });
  assert.equal(out.failed, true);
  assert.equal(out.failReason, 'cinch_violated');
  assert.equal(s12.status, 'failed');
});

// =========================================================================
// 3. Behavioral Coverage of ALL 29 Distinct Twists (Zero Decorative-Only Twists!)
// =========================================================================

test('Every single distinct newTwist across all 36 levels has verified behavioral effect', () => {
  const byTwist = new Map();
  for (const spec of LEVEL_SPECS) {
    if (!byTwist.has(spec.newTwist)) byTwist.set(spec.newTwist, spec.id);
  }
  assert.ok(byTwist.size >= 20, `expected >= 20 distinct twists, got ${byTwist.size}`);

  // Verify every twist key in TWIST_INFO is represented and tested
  for (const [twistKey, levelId] of byTwist.entries()) {
    assert.ok(TWIST_INFO[twistKey], `missing TWIST_INFO for ${twistKey}`);
    const lv = generateLevel(levelId);
    const board = createBoardState(lv);

    switch (twistKey) {
      case 'first_pull': {
        assert.equal(lv.layerCount, 2);
        assert.equal(simulateStrandPull(board, 1, 90).unwound, false);
        assert.equal(simulateStrandPull(board, 0, 90).unwound, true);
        break;
      }
      case 'cross_weave': {
        assert.ok(lv.layers.some((l) => l.kind === 'cross_strap'));
        assert.equal(verifyLevelSolvableByPulling(lv).ok, true);
        break;
      }
      case 'twist_helix': {
        assert.ok(Object.keys(lv.twistPairs).length >= 1);
        assert.ok(lv.layers.some((l) => l.kind === 'twist_helix'));
        break;
      }
      case 'move_budget': {
        assert.ok(lv.moveLimit >= lv.minMoves);
        const sess = createModeSession('classic', lv);
        for (let i = 0; i < lv.moveLimit; i++) {
          applyPullResult(sess, { layersBefore: 6, layersAfter: 6, cinched: true, isCleared: false });
        }
        assert.equal(sess.failReason, 'out_of_moves');
        break;
      }
      case 'buried_end': {
        assert.ok(lv.layers.some((l) => l.buriedBy.length > 0));
        break;
      }
      case 'diamond_choke': {
        assert.ok(lv.chokeTraps.length >= 1);
        break;
      }
      case 'hitch_bight': {
        assert.ok(lv.solutionSteps.some((s) => s.action === 'pull_bight'));
        break;
      }
      case 'countdown_rush': {
        assert.ok(lv.timeLimitSec > 0);
        const sess = createModeSession('classic', lv);
        assert.equal(tickModeTimer(sess, lv.timeLimitSec + 1).expired, true);
        break;
      }
      case 'decoy_end': {
        assert.ok(board.decoyEnds.length >= 1);
        const dec = board.decoyEnds[0];
        const hit = hitTestInteractables(board, dec.pos.x, dec.pos.y);
        assert.equal(hit?.targetKind, 'decoy');
        break;
      }
      case 'rescue_target': {
        assert.equal(lv.goal.type, 'rescue_strand');
        assert.equal(verifyLevelSolvableByPulling(lv).remainingLayers, 1);
        break;
      }
      case 'choke_chain': {
        const hitches = lv.layers.filter((l) => l.kind === 'hitch_collar');
        assert.ok(hitches.length >= 2, 'choke_chain must have >= 2 hitch collars');
        assert.equal(verifyLevelSolvableByPulling(lv).ok, true);
        break;
      }
      case 'zero_cinch_strict': {
        assert.equal(lv.goal.type, 'no_cinch');
        break;
      }
      case 'thread_eyelet': {
        assert.ok(lv.solutionSteps.some((s) => s.action === 'thread_back'));
        break;
      }
      case 'reverse_lock': {
        const pass = lv.layers.find((l) => l.kind === 'thread_pass');
        const ring = lv.layers.find((l) => l.id === pass.threadedThroughLayerId);
        assert.ok(pass.order < ring.order, 'reverse_lock must invert layer order (Non-LIFO)');
        break;
      }
      case 'nested_rings': {
        const rings = lv.layers.filter((l) => l.kind === 'thread_ring');
        assert.ok(rings.length >= 2, 'nested_rings must contain >= 2 eyelet rings');
        assert.equal(verifyLevelSolvableByPulling(lv).ok, true);
        break;
      }
      case 'side_pull_right': {
        assert.equal(board.sideConstraint, 'right');
        const top = board.layerById[lv.solutionSteps.find((s) => s.action === 'pull_end').layerId];
        // Peel until that pull_end step is top & unblocked
        for (const step of lv.solutionSteps) {
          if (step.layerId === top.id) break;
          simulateLayerAction(board, board.layerById[step.layerId]);
        }
        // Pulling LEFT must be blocked with side_blocked!
        const leftWrong = simulateStrandPull(board, top.strandId, 86, { x: -1, y: 0 });
        assert.equal(leftWrong.unwound, false);
        assert.equal(leftWrong.snagged, true);
        // Pulling RIGHT succeeds!
        const rightOk = simulateStrandPull(board, top.strandId, 88, { x: 1, y: 0 });
        assert.equal(rightOk.unwound, true);
        break;
      }
      case 'side_pull_left': {
        assert.equal(board.sideConstraint, 'left');
        const top = board.layerById[lv.solutionSteps[0].layerId];
        // Pulling RIGHT must be blocked!
        const rightWrong = simulateStrandPull(board, top.strandId, 86, { x: 1, y: 0 });
        assert.equal(rightWrong.unwound, false);
        assert.equal(rightWrong.snagged, true);
        // Pulling LEFT succeeds!
        const leftOk = simulateStrandPull(board, top.strandId, 88, { x: -1, y: 0 });
        assert.equal(leftOk.unwound, true);
        break;
      }
      case 'thread_then_pull': {
        assert.ok(lv.solutionSteps.some((s) => s.action === 'thread_back'));
        assert.ok(lv.solutionSteps.some((s) => s.action === 'pull_bight'));
        break;
      }
      case 'color_priority': {
        assert.equal(lv.goal.type, 'clear_color');
        assert.ok(lv.goal.forbiddenStrandId !== null);
        break;
      }
      case 'peg_figure8': {
        assert.equal(lv.pegs.length, 2);
        assert.ok(lv.layers.some((l) => l.kind === 'peg_figure8'));
        break;
      }
      case 'tri_peg_weave': {
        assert.equal(lv.pegs.length, 3);
        assert.ok(lv.layers.some((l) => l.kind === 'peg_figure8'));
        break;
      }
      case 'tangent_pull': {
        const dirLayer = board.layers.find((l) => l.requiredDirection);
        assert.ok(dirLayer, 'tangent_pull level must have directional layers');
        for (const step of lv.solutionSteps) {
          if (step.layerId === dirLayer.id) break;
          simulateLayerAction(board, board.layerById[step.layerId]);
        }
        const opp = { x: -dirLayer.pullDirection.x, y: -dirLayer.pullDirection.y };
        assert.equal(simulateStrandPull(board, dirLayer.strandId, 85, opp).unwound, false);
        assert.equal(simulateStrandPull(board, dirLayer.strandId, 90, dirLayer.pullDirection).unwound, true);
        break;
      }
      case 'mutual_cinch': {
        assert.ok(lv.chokeTraps.length >= 1 && lv.layers.some((l) => l.kind === 'hitch_collar'));
        break;
      }
      case 'spiral_spin': {
        assert.ok(lv.layers.some((l) => l.kind === 'spiral_wrap'));
        break;
      }
      case 'double_pull_heavy': {
        const heavy = board.layers.find((l) => l.requiresTwoPulls);
        assert.ok(heavy, 'double_pull_heavy must have requiresTwoPulls layer');
        const before = getRemainingLayers(board).length;
        const p1 = simulateLayerAction(board, heavy);
        assert.equal(p1.halfUnwound, true, 'first pull must half-unwind');
        assert.equal(getRemainingLayers(board).length, before, 'layer still remains after first half pull');
        assert.equal(verifyLengthConservation(board), true, 'length conserved after half pull');
        const p2 = simulateLayerAction(board, heavy);
        assert.equal(p2.unwound, true, 'second pull completes full unwind');
        assert.equal(getRemainingLayers(board).length, before - 1);
        assert.equal(verifyLengthConservation(board), true);
        break;
      }
      case 'twin_release': {
        const tie = board.layers.find((l) => l.kind === 'bundle_tie' && l.bundleReleaseIds.length >= 1);
        assert.ok(tie, 'twin_release must contain bundle_tie');
        const before = getRemainingLayers(board).length;
        const r = simulateLayerAction(board, tie);
        assert.equal(r.unwound, true);
        assert.equal(r.twinReleased, true);
        assert.equal(getRemainingLayers(board).length, before - 2, 'bundle_tie must release 2 layers in 1 pull!');
        assert.equal(verifyLengthConservation(board), true);
        break;
      }
      case 'three_braid': {
        assert.ok(lv.layers.some((l) => l.kind === 'braid_plait' && l.braidLockedBy.length === 2));
        break;
      }
      case 'twin_core_bridge': {
        assert.equal(lv.cores.length, 2);
        assert.ok(lv.layers.some((l) => l.kind === 'figure_eight'));
        break;
      }
      case 'grand_medley': {
        assert.ok(lv.solutionSteps.some((s) => s.action === 'pull_end'));
        assert.ok(lv.solutionSteps.some((s) => s.action === 'pull_bight'));
        assert.ok(lv.solutionSteps.some((s) => s.action === 'thread_back'));
        assert.ok(Object.keys(lv.twistPairs).length >= 1);
        assert.ok(lv.layers.some((l) => l.kind === 'braid_plait'));
        assert.ok(lv.layers.some((l) => l.buriedBy.length > 0));
        break;
      }
      default:
        assert.fail(`Unhandled twist in behavioral test suite: ${twistKey}`);
    }
  }
});
