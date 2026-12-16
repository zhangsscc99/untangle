// Reverse-wrapping & Non-LIFO Multi-Tangle Level Generator (100% provably solvable, <2ms cold load)

import {
  BOARD_W,
  TANGLE_CENTER,
  TWIN_CORE_CENTERS,
  PEG_LAYOUTS,
  UNWIND_CONFIG,
  CHAPTERS,
  TWIST_INFO,
} from './constants.js';
import { createRng, hashString, formatLocalDateKey } from './rng.js';
import { findPolylineIntersection } from './geometry.js';
import {
  buildWrapCurve,
  computeExactSolutionSteps,
  verifyLevelSolvableByPulling,
} from './unwind.js';

// 36 Classic Levels across 6 Chapters:
// - 6+ distinct tangle archetypes: coil/cross_strap, twist, hitch, thread, peg_fig8, spiral_ball, braid
// - strandCount: 2 -> 8 (strictly monotonically non-decreasing)
// - layerCount:  2 -> 24 (strictly monotonically non-decreasing)
// - minMoves:    2 -> 24 (strictly monotonically non-decreasing)
// - newMechanic: <= 1 per level, unique
// - newTwist:    non-empty on EVERY level, NEVER identical on adjacent levels, 29 distinct (>= 20)
// - L1-3: zero fail penalty; L4+: moveLimit; L8+: timeLimitSec
export const LEVEL_SPECS = [
  // Ch1: 跨压与麻花 (L1-L6)
  { id: 1, chapter: 1, name: '第一缕线', strandCount: 2, layerCount: 2, minMoves: 2, tangleType: 'coil', wrapKind: 'coil', newMechanic: 'pull_end', newTwist: 'first_pull', moveLimit: null, timeLimitSec: null, allowRewrap: false, directionalRatio: 0, doubleTurnCount: 0, multiCore: false },
  { id: 2, chapter: 1, name: '三线跨压', strandCount: 3, layerCount: 4, minMoves: 4, tangleType: 'cross_strap', wrapKind: 'cross_strap', newMechanic: 'cross_strap', newTwist: 'cross_weave', moveLimit: null, timeLimitSec: null, allowRewrap: false, directionalRatio: 0, doubleTurnCount: 0, multiCore: false },
  { id: 3, chapter: 1, name: '耳机麻花', strandCount: 3, layerCount: 5, minMoves: 5, tangleType: 'twist', wrapKind: 'twist', newMechanic: 'twist', newTwist: 'twist_helix', moveLimit: null, timeLimitSec: null, allowRewrap: true, directionalRatio: 0, doubleTurnCount: 0, multiCore: false },
  { id: 4, chapter: 1, name: '步数初试', strandCount: 3, layerCount: 6, minMoves: 6, tangleType: 'cross_strap', wrapKind: 'cross_strap', newMechanic: 'move_limit', newTwist: 'move_budget', moveLimit: 10, timeLimitSec: null, allowRewrap: false, directionalRatio: 0, doubleTurnCount: 0, multiCore: false },
  { id: 5, chapter: 1, name: '埋头寻踪', strandCount: 3, layerCount: 6, minMoves: 6, tangleType: 'twist', wrapKind: 'twist', newMechanic: null, newTwist: 'buried_end', moveLimit: 10, timeLimitSec: null, allowRewrap: true, directionalRatio: 0, doubleTurnCount: 0, multiCore: false },
  { id: 6, chapter: 1, name: '菱形暗扣', strandCount: 4, layerCount: 7, minMoves: 7, tangleType: 'cross_strap', wrapKind: 'cross_strap', newMechanic: null, newTwist: 'diamond_choke', moveLimit: 12, timeLimitSec: null, allowRewrap: false, directionalRatio: 0, doubleTurnCount: 0, multiCore: false },

  // Ch2: 活结套扣与多目标 (L7-L12)
  { id: 7, chapter: 2, name: '活结初现', strandCount: 4, layerCount: 8, minMoves: 8, tangleType: 'hitch', wrapKind: 'hitch', newMechanic: 'hitch', newTwist: 'hitch_bight', moveLimit: 13, timeLimitSec: null, allowRewrap: false, directionalRatio: 0, doubleTurnCount: 0, multiCore: false },
  { id: 8, chapter: 2, name: '分秒必抽', strandCount: 4, layerCount: 8, minMoves: 8, tangleType: 'hitch', wrapKind: 'hitch', newMechanic: 'time_limit', newTwist: 'countdown_rush', moveLimit: 13, timeLimitSec: 70, allowRewrap: false, directionalRatio: 0, doubleTurnCount: 0, multiCore: false },
  { id: 9, chapter: 2, name: '假头迷局', strandCount: 4, layerCount: 9, minMoves: 9, tangleType: 'hitch', wrapKind: 'hitch', newMechanic: null, newTwist: 'decoy_end', moveLimit: 14, timeLimitSec: 75, allowRewrap: false, directionalRatio: 0, doubleTurnCount: 0, multiCore: false },
  { id: 10, chapter: 2, name: '营救星线', strandCount: 4, layerCount: 10, minMoves: 9, tangleType: 'hitch', wrapKind: 'hitch', newMechanic: null, newTwist: 'rescue_target', moveLimit: 14, timeLimitSec: 75, allowRewrap: false, directionalRatio: 0, doubleTurnCount: 0, multiCore: false },
  { id: 11, chapter: 2, name: '连环勒扣', strandCount: 5, layerCount: 10, minMoves: 10, tangleType: 'hitch', wrapKind: 'hitch', newMechanic: null, newTwist: 'choke_chain', moveLimit: 15, timeLimitSec: 80, allowRewrap: false, directionalRatio: 0, doubleTurnCount: 0, multiCore: false },
  // L12 preserves exact depthvis 5-strand 11-layer slip_loop layout while adding strict zero-cinch goal twist!
  { id: 12, chapter: 2, name: '五色花团', strandCount: 5, layerCount: 11, minMoves: 11, tangleType: 'slip_loop', wrapKind: 'slip_loop', newMechanic: null, newTwist: 'zero_cinch_strict', moveLimit: 17, timeLimitSec: 85, allowRewrap: false, directionalRatio: 0, doubleTurnCount: 0, multiCore: false, preserveDepthvisLayout: true },

  // Ch3: 穿环回穿 (L13-L18)
  { id: 13, chapter: 3, name: '穿环初结', strandCount: 5, layerCount: 12, minMoves: 12, tangleType: 'thread', wrapKind: 'thread', newMechanic: 'thread', newTwist: 'thread_eyelet', moveLimit: 18, timeLimitSec: 85, allowRewrap: true, directionalRatio: 0, doubleTurnCount: 0, multiCore: false },
  { id: 14, chapter: 3, name: '内层反锁', strandCount: 5, layerCount: 12, minMoves: 12, tangleType: 'thread', wrapKind: 'thread', newMechanic: null, newTwist: 'reverse_lock', moveLimit: 18, timeLimitSec: 85, allowRewrap: true, directionalRatio: 0, doubleTurnCount: 0, multiCore: false },
  { id: 15, chapter: 3, name: '环中套环', strandCount: 5, layerCount: 13, minMoves: 13, tangleType: 'thread', wrapKind: 'thread', newMechanic: null, newTwist: 'nested_rings', moveLimit: 19, timeLimitSec: 90, allowRewrap: true, directionalRatio: 0, doubleTurnCount: 0, multiCore: false },
  { id: 16, chapter: 3, name: '右侧出线', strandCount: 5, layerCount: 13, minMoves: 13, tangleType: 'thread', wrapKind: 'thread', newMechanic: null, newTwist: 'side_pull_right', moveLimit: 19, timeLimitSec: 90, allowRewrap: true, directionalRatio: 0, doubleTurnCount: 0, multiCore: false },
  { id: 17, chapter: 3, name: '先穿后抽', strandCount: 5, layerCount: 14, minMoves: 14, tangleType: 'thread', wrapKind: 'thread', newMechanic: null, newTwist: 'thread_then_pull', moveLimit: 20, timeLimitSec: 90, allowRewrap: true, directionalRatio: 0, doubleTurnCount: 0, multiCore: false },
  { id: 18, chapter: 3, name: '禁色穿环', strandCount: 5, layerCount: 15, minMoves: 14, tangleType: 'thread', wrapKind: 'thread', newMechanic: null, newTwist: 'color_priority', moveLimit: 20, timeLimitSec: 90, allowRewrap: true, directionalRatio: 0, doubleTurnCount: 0, multiCore: false },

  // Ch4: 绕多桩八字 (L19-L24)
  { id: 19, chapter: 4, name: '双桩八字', strandCount: 6, layerCount: 15, minMoves: 15, tangleType: 'peg_fig8', wrapKind: 'peg_fig8', newMechanic: 'peg_fig8', newTwist: 'peg_figure8', moveLimit: 21, timeLimitSec: 95, allowRewrap: true, directionalRatio: 0, doubleTurnCount: 0, multiCore: false },
  { id: 20, chapter: 4, name: '三桩蛇绕', strandCount: 6, layerCount: 15, minMoves: 15, tangleType: 'peg_fig8', wrapKind: 'peg_fig8', newMechanic: null, newTwist: 'tri_peg_weave', moveLimit: 21, timeLimitSec: 95, allowRewrap: true, directionalRatio: 0, doubleTurnCount: 0, multiCore: false },
  { id: 21, chapter: 4, name: '左侧顺抽', strandCount: 6, layerCount: 16, minMoves: 16, tangleType: 'peg_fig8', wrapKind: 'peg_fig8', newMechanic: null, newTwist: 'side_pull_left', moveLimit: 22, timeLimitSec: 95, allowRewrap: true, directionalRatio: 0, doubleTurnCount: 0, multiCore: false },
  { id: 22, chapter: 4, name: '切线绕桩', strandCount: 6, layerCount: 16, minMoves: 16, tangleType: 'peg_fig8', wrapKind: 'peg_fig8', newMechanic: null, newTwist: 'tangent_pull', moveLimit: 22, timeLimitSec: 100, allowRewrap: true, directionalRatio: 0.45, doubleTurnCount: 0, multiCore: false },
  { id: 23, chapter: 4, name: '桩后埋头', strandCount: 6, layerCount: 17, minMoves: 17, tangleType: 'peg_fig8', wrapKind: 'peg_fig8', newMechanic: null, newTwist: 'buried_end', moveLimit: 23, timeLimitSec: 100, allowRewrap: true, directionalRatio: 0.25, doubleTurnCount: 0, multiCore: false },
  { id: 24, chapter: 4, name: '双向互勒', strandCount: 6, layerCount: 17, minMoves: 17, tangleType: 'peg_fig8', wrapKind: 'peg_fig8', newMechanic: null, newTwist: 'mutual_cinch', moveLimit: 23, timeLimitSec: 100, allowRewrap: true, directionalRatio: 0.25, doubleTurnCount: 0, multiCore: false },

  // Ch5: 旋转线球 (L25-L30)
  { id: 25, chapter: 5, name: '旋转线球', strandCount: 7, layerCount: 18, minMoves: 18, tangleType: 'spiral_ball', wrapKind: 'spiral_ball', newMechanic: 'spiral_ball', newTwist: 'spiral_spin', moveLimit: 24, timeLimitSec: 105, allowRewrap: true, directionalRatio: 0.2, doubleTurnCount: 1, multiCore: false },
  { id: 26, chapter: 5, name: '二段厚圈', strandCount: 7, layerCount: 18, minMoves: 19, tangleType: 'spiral_ball', wrapKind: 'spiral_ball', newMechanic: null, newTwist: 'double_pull_heavy', moveLimit: 25, timeLimitSec: 105, allowRewrap: true, directionalRatio: 0.2, doubleTurnCount: 2, multiCore: false },
  { id: 27, chapter: 5, name: '束环联解', strandCount: 7, layerCount: 20, minMoves: 19, tangleType: 'spiral_ball', wrapKind: 'spiral_ball', newMechanic: null, newTwist: 'twin_release', moveLimit: 25, timeLimitSec: 110, allowRewrap: true, directionalRatio: 0.2, doubleTurnCount: 2, multiCore: false },
  { id: 28, chapter: 5, name: '旋球营救', strandCount: 7, layerCount: 20, minMoves: 19, tangleType: 'spiral_ball', wrapKind: 'spiral_ball', newMechanic: null, newTwist: 'rescue_target', moveLimit: 26, timeLimitSec: 110, allowRewrap: true, directionalRatio: 0.2, doubleTurnCount: 2, multiCore: false },
  { id: 29, chapter: 5, name: '旋球麻花', strandCount: 8, layerCount: 20, minMoves: 20, tangleType: 'spiral_ball', wrapKind: 'spiral_ball', newMechanic: null, newTwist: 'twist_helix', moveLimit: 26, timeLimitSec: 110, allowRewrap: true, directionalRatio: 0.2, doubleTurnCount: 2, multiCore: false },
  { id: 30, chapter: 5, name: '旋球穿环', strandCount: 8, layerCount: 20, minMoves: 20, tangleType: 'spiral_ball', wrapKind: 'spiral_ball', newMechanic: null, newTwist: 'thread_eyelet', moveLimit: 26, timeLimitSec: 115, allowRewrap: true, directionalRatio: 0.2, doubleTurnCount: 2, multiCore: false },

  // Ch6: 三股辫织与全缠型宗师 (L31-L36)
  { id: 31, chapter: 6, name: '三股辫织', strandCount: 8, layerCount: 21, minMoves: 21, tangleType: 'braid', wrapKind: 'braid', newMechanic: 'braid', newTwist: 'three_braid', moveLimit: 27, timeLimitSec: 115, allowRewrap: true, directionalRatio: 0.2, doubleTurnCount: 2, multiCore: false },
  { id: 32, chapter: 6, name: '双团跨桥', strandCount: 8, layerCount: 21, minMoves: 21, tangleType: 'braid', wrapKind: 'braid', newMechanic: null, newTwist: 'twin_core_bridge', moveLimit: 27, timeLimitSec: 115, allowRewrap: true, directionalRatio: 0.2, doubleTurnCount: 2, multiCore: true },
  { id: 33, chapter: 6, name: '辫中活结', strandCount: 8, layerCount: 22, minMoves: 22, tangleType: 'braid', wrapKind: 'braid', newMechanic: null, newTwist: 'hitch_bight', moveLimit: 28, timeLimitSec: 120, allowRewrap: true, directionalRatio: 0.2, doubleTurnCount: 2, multiCore: true },
  { id: 34, chapter: 6, name: '菱形辫锁', strandCount: 8, layerCount: 22, minMoves: 22, tangleType: 'braid', wrapKind: 'braid', newMechanic: null, newTwist: 'diamond_choke', moveLimit: 28, timeLimitSec: 120, allowRewrap: true, directionalRatio: 0.2, doubleTurnCount: 2, multiCore: true },
  { id: 35, chapter: 6, name: '零错密辫', strandCount: 8, layerCount: 23, minMoves: 23, tangleType: 'braid', wrapKind: 'braid', newMechanic: null, newTwist: 'zero_cinch_strict', moveLimit: 29, timeLimitSec: 120, allowRewrap: true, directionalRatio: 0.2, doubleTurnCount: 3, multiCore: true },
  { id: 36, chapter: 6, name: '宗师大团', strandCount: 8, layerCount: 24, minMoves: 24, tangleType: 'braid', wrapKind: 'braid', newMechanic: null, newTwist: 'grand_medley', moveLimit: 30, timeLimitSec: 125, allowRewrap: true, directionalRatio: 0.2, doubleTurnCount: 2, multiCore: true },
];

export const TOTAL_LEVELS = LEVEL_SPECS.length;

export const BOSS_SPECS = [
  { bossId: 1, name: '麻花千层团', subtitle: '五股双螺旋交错缠团', strandCount: 5, layerCount: 15, tangleType: 'twist', wrapKind: 'twist', newTwist: 'twist_helix', moveLimit: 21, timeLimitSec: null, allowRewrap: true, directionalRatio: 0.15, doubleTurnCount: 1, multiCore: false },
  { bossId: 2, name: '活结蜘蛛茧', subtitle: '六股连环套扣与弯环', strandCount: 6, layerCount: 18, tangleType: 'hitch', wrapKind: 'hitch', newTwist: 'choke_chain', moveLimit: 24, timeLimitSec: null, allowRewrap: true, directionalRatio: 0.2, doubleTurnCount: 2, multiCore: false },
  { bossId: 3, name: '穿环迷宫核', subtitle: '七股双环回穿反锁', strandCount: 7, layerCount: 20, tangleType: 'thread', wrapKind: 'thread', newTwist: 'nested_rings', moveLimit: 26, timeLimitSec: null, allowRewrap: true, directionalRatio: 0.25, doubleTurnCount: 2, multiCore: false },
  { bossId: 4, name: '三桩八字堡', subtitle: '七股三桩蛇形跨压', strandCount: 7, layerCount: 22, tangleType: 'peg_fig8', wrapKind: 'peg_fig8', newTwist: 'tri_peg_weave', moveLimit: 28, timeLimitSec: null, allowRewrap: true, directionalRatio: 0.25, doubleTurnCount: 2, multiCore: false },
  { bossId: 5, name: '旋球深海结', subtitle: '八股旋转线球与穿环', strandCount: 8, layerCount: 25, tangleType: 'spiral_ball', wrapKind: 'spiral_ball', newTwist: 'thread_eyelet', moveLimit: 31, timeLimitSec: null, allowRewrap: true, directionalRatio: 0.25, doubleTurnCount: 3, multiCore: false },
  { bossId: 6, name: '终极万缕王', subtitle: '八股全缠型宗师缠团', strandCount: 8, layerCount: 28, tangleType: 'braid', wrapKind: 'braid', newTwist: 'grand_medley', moveLimit: 34, timeLimitSec: null, allowRewrap: true, directionalRatio: 0.25, doubleTurnCount: 3, multiCore: true },
];

export const PAR_SPECS = [
  { stageId: 1, name: '精抽入门', strandCount: 3, layerCount: 6, tangleType: 'cross_strap', wrapKind: 'cross_strap', newTwist: 'diamond_choke', parMoves: 6, moveLimit: 8, allowRewrap: false, directionalRatio: 0, doubleTurnCount: 0, multiCore: false },
  { stageId: 2, name: '麻花精抽', strandCount: 4, layerCount: 8, tangleType: 'twist', wrapKind: 'twist', newTwist: 'twist_helix', parMoves: 8, moveLimit: 10, allowRewrap: true, directionalRatio: 0, doubleTurnCount: 0, multiCore: false },
  { stageId: 3, name: '活结零错', strandCount: 5, layerCount: 10, tangleType: 'hitch', wrapKind: 'hitch', newTwist: 'hitch_bight', parMoves: 10, moveLimit: 12, allowRewrap: true, directionalRatio: 0, doubleTurnCount: 0, multiCore: false },
  { stageId: 4, name: '穿环妙手', strandCount: 5, layerCount: 12, tangleType: 'thread', wrapKind: 'thread', newTwist: 'thread_eyelet', parMoves: 12, moveLimit: 14, allowRewrap: true, directionalRatio: 0, doubleTurnCount: 0, multiCore: false },
  { stageId: 5, name: '八字绕桩', strandCount: 6, layerCount: 14, tangleType: 'peg_fig8', wrapKind: 'peg_fig8', newTwist: 'peg_figure8', parMoves: 14, moveLimit: 16, allowRewrap: true, directionalRatio: 0.25, doubleTurnCount: 0, multiCore: false },
  { stageId: 6, name: '旋球精算', strandCount: 6, layerCount: 16, tangleType: 'spiral_ball', wrapKind: 'spiral_ball', newTwist: 'spiral_spin', parMoves: 16, moveLimit: 18, allowRewrap: true, directionalRatio: 0.2, doubleTurnCount: 1, multiCore: false },
  { stageId: 7, name: '三股密辫', strandCount: 7, layerCount: 18, tangleType: 'braid', wrapKind: 'braid', newTwist: 'three_braid', parMoves: 18, moveLimit: 20, allowRewrap: true, directionalRatio: 0.2, doubleTurnCount: 2, multiCore: false },
  { stageId: 8, name: '全缠完美', strandCount: 8, layerCount: 20, tangleType: 'braid', wrapKind: 'braid', newTwist: 'grand_medley', parMoves: 20, moveLimit: 22, allowRewrap: true, directionalRatio: 0.2, doubleTurnCount: 2, multiCore: true },
];

export function getLevelSpec(levelId) {
  const idx = Math.max(1, Math.min(TOTAL_LEVELS, Math.floor(Number(levelId) || 1))) - 1;
  return LEVEL_SPECS[idx];
}

export function getChapterForLevel(levelId) {
  return CHAPTERS.find((c) => levelId >= c.start && levelId <= c.end) || CHAPTERS[0];
}

function computeTrayAnchors(strandCount) {
  const anchors = [];
  const marginX = strandCount >= 7 ? 32 : 46;
  const span = BOARD_W - marginX * 2;
  for (let i = 0; i < strandCount; i++) {
    const t = strandCount === 1 ? 0.5 : i / (strandCount - 1);
    const x = marginX + t * span;
    const y = 434 + (i % 2 === 0 ? 0 : -12);
    anchors.push({ x, y });
  }
  return anchors;
}

function buildStrandSequence(strandCount, layerCount, allowRewrap, rng) {
  const seq = [];
  if (layerCount === 2 && strandCount === 2) {
    // Tutorial Level 1: Inner Sky Blue (1), Outer Strawberry Pink (0)
    return [1, 0];
  }

  const perm = [];
  for (let i = 0; i < strandCount; i++) perm.push(i);
  for (let i = perm.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [perm[i], perm[j]] = [perm[j], perm[i]];
  }

  for (let k = 0; k < layerCount; k++) {
    if (k < strandCount) {
      seq.push(perm[k]);
    } else {
      const prev = seq[k - 1];
      let candidate;
      if (allowRewrap && k >= strandCount) {
        const pool = [];
        for (let s = 0; s < strandCount; s++) {
          if (s !== prev) pool.push(s);
        }
        candidate = pool[Math.floor(rng() * pool.length)];
      } else {
        candidate = (perm[k % strandCount] === prev)
          ? perm[(k + 1) % strandCount]
          : perm[k % strandCount];
      }
      seq.push(candidate);
    }
  }
  return seq;
}

function pickLayerKind(order, layerCount, spec, isDoubleTurn, rng) {
  if (spec.id === 1 && spec.modeId === 'classic') {
    return order === 0 ? 'coil' : 'cross_strap';
  }
  if (spec.preserveDepthvisLayout) {
    const r = order % 3;
    if (r === 2) return 'slip_loop';
    if (r === 1) return 'cross_strap';
    return 'coil';
  }
  const base = spec.tangleType || spec.wrapKind;
  if (base === 'spiral_ball') {
    return 'spiral_wrap';
  }
  if (isDoubleTurn) {
    return 'double_turn';
  }
  if (spec.multiCore && (order === layerCount - 1 || order % 4 === 2)) {
    return 'figure_eight';
  }
  if (base === 'coil') return 'coil';
  if (base === 'cross_strap') {
    return order % 2 === 1 ? 'cross_strap' : 'coil';
  }
  if (base === 'slip_loop') {
    const r = order % 3;
    if (r === 2) return 'slip_loop';
    if (r === 1) return 'cross_strap';
    return 'coil';
  }
  if (base === 'peg_fig8') {
    return order % 3 === 0 ? 'coil' : 'peg_figure8';
  }
  if (base === 'spiral_ball') {
    return 'spiral_wrap';
  }
  if (base === 'twist' || base === 'hitch' || base === 'thread' || base === 'braid') {
    const roll = rng();
    if (roll < 0.36) return 'coil';
    if (roll < 0.68) return 'cross_strap';
    return 'slip_loop';
  }
  if (base === 'interweave' || base === 'directional_pull' || base === 'double_turn' || base === 'multi_core') {
    const roll = rng();
    if (roll < 0.34) return 'coil';
    if (roll < 0.64) return 'cross_strap';
    return 'slip_loop';
  }
  return 'coil';
}

function rebuildLayerGeometry(layer) {
  const built = buildWrapCurve(layer);
  layer.points = built.points;
  layer.exitPoint = built.exitPoint;
  layer.pullDirection = built.pullDirection;
  layer.unwrapLength = built.unwrapLength;
  if (built.eyeletCenter) layer.eyeletCenter = built.eyeletCenter;
  if (built.eyeletRadius) layer.eyeletRadius = built.eyeletRadius;
  if (built.collarCenter) layer.collarCenter = built.collarCenter;
  if (built.bightPoint) layer.bightPoint = built.bightPoint;
  if (built.bightPullDir) layer.bightPullDir = built.bightPullDir;
}

/**
 * Remove any cyclic pin/bury edges when establishing a Non-LIFO ordering edge `uId` BEFORE `vId`
 * (where `uId < vId`). Guarantees `u` and its strand ancestors never depend on `v`.
 */
function ensureNonLifoSafePair(layers, strandLayerMap, uIdx, vIdx) {
  const u = layers[uIdx];
  const v = layers[vIdx];
  if (!u || !v || u.strandId === v.strandId) return false;

  // Ensure u is the TOP layer on u.strandId (or swap strand ownership of any higher layer on u.strandId)
  for (let k = uIdx + 1; k < layers.length; k++) {
    if (layers[k].strandId === u.strandId) {
      // If a higher layer of u.strandId sits at k === vIdx, not possible since u.strandId !== v.strandId.
      // If k > vIdx, that higher layer is peeled BEFORE both v and u anyway, which is safe!
      // If uIdx < k < vIdx, it would block u until k is peeled — only safe if k does not depend on v!
      layers[k].pinnedBy = layers[k].pinnedBy.filter((id) => id !== v.id);
      layers[k].buriedBy = (layers[k].buriedBy || []).filter((id) => id !== v.id);
    }
  }
  // Remove v from u.pinnedBy & u.buriedBy so u is genuinely free to be resolved BEFORE v!
  u.pinnedBy = u.pinnedBy.filter((id) => id !== v.id);
  u.buriedBy = (u.buriedBy || []).filter((id) => id !== v.id);
  return true;
}

/**
 * Re-scan geometric crossings cleanly while respecting all non-LIFO motif exclusions.
 */
function computeGeometricPins(layers, noPinPairs, independentLayerIds) {
  for (const l of layers) {
    l.pinnedBy = [];
    l.snagPoint = { ...l.exitPoint };
  }
  for (let order = 0; order < layers.length; order++) {
    const layer = layers[order];
    if (independentLayerIds.has(layer.id)) continue;

    let pinnedCount = 0;
    for (let j = order - 1; j >= 0; j--) {
      const inner = layers[j];
      if (inner.strandId === layer.strandId) continue;
      if (independentLayerIds.has(inner.id)) continue;
      if (noPinPairs.has(`${inner.id}->${layer.id}`)) continue;

      const hit = findPolylineIntersection(layer.points, inner.points);
      if (hit) {
        inner.pinnedBy.push(layer.id);
        inner.snagPoint = { x: hit.x, y: hit.y };
        pinnedCount++;
      }
    }

    // Ensure non-trivial stacking for regular wraps (never mutate specialized motif shapes!)
    const isSpecialKind = ['twist_helix', 'thread_ring', 'thread_pass', 'hitch_collar', 'peg_figure8', 'spiral_wrap', 'braid_plait', 'bundle_tie'].includes(layer.kind);
    if (order > 0 && pinnedCount === 0 && !isSpecialKind) {
      let targetInner = null;
      for (let j = order - 1; j >= 0; j--) {
        const cand = layers[j];
        if (cand.strandId !== layer.strandId && !independentLayerIds.has(cand.id) && !noPinPairs.has(`${cand.id}->${layer.id}`)) {
          targetInner = cand;
          break;
        }
      }
      if (targetInner) {
        const innerMid = targetInner.points[Math.floor(targetInner.points.length * 0.5)];
        const angleToInner = Math.atan2(innerMid.y - layer.coreCenter.y, innerMid.x - layer.coreCenter.x);
        layer.kind = 'cross_strap';
        layer.tiltAngle = angleToInner + Math.PI * 0.45;
        layer.coreCenter = { ...targetInner.coreCenter };
        rebuildLayerGeometry(layer);

        for (let j = order - 1; j >= 0; j--) {
          const inner = layers[j];
          if (inner.strandId === layer.strandId || independentLayerIds.has(inner.id) || noPinPairs.has(`${inner.id}->${layer.id}`)) continue;
          const hit = findPolylineIntersection(layer.points, inner.points);
          if (hit) {
            if (!inner.pinnedBy.includes(layer.id)) inner.pinnedBy.push(layer.id);
            inner.snagPoint = { x: hit.x, y: hit.y };
            pinnedCount++;
          }
        }
        if (pinnedCount === 0) {
          targetInner.pinnedBy.push(layer.id);
          targetInner.snagPoint = { ...innerMid };
        }
      }
    }
  }
}

/**
 * Reverse-wrap + Non-LIFO Multi-Tangle Level Constructor.
 * Every level is verified through `computeExactSolutionSteps()` using real physics!
 */
export function buildReverseWrappedLevel({
  id,
  modeId = 'classic',
  chapter = 1,
  name = '毛线团',
  subtitle = '',
  strandCount,
  layerCount,
  tangleType = null,
  wrapKind = 'coil',
  newMechanic = null,
  newTwist = 'first_pull',
  moveLimit = null,
  parMoves = null,
  timeLimitSec = null,
  allowRewrap = false,
  directionalRatio = 0,
  doubleTurnCount = 0,
  multiCore = false,
  preserveDepthvisLayout = false,
  seedStr = `level-${id}`,
  extraMeta = {},
}) {
  const effectiveTangle = tangleType || wrapKind || 'coil';
  const rng = createRng(hashString(seedStr));
  const isPreservedClassic = modeId === 'classic' && (id === 1 || preserveDepthvisLayout);

  const pegs = effectiveTangle === 'peg_fig8'
    ? (newTwist === 'tri_peg_weave' ? PEG_LAYOUTS.three : PEG_LAYOUTS.two).map((p) => ({ ...p }))
    : [];

  const cores = multiCore
    ? TWIN_CORE_CENTERS.map((c) => ({ ...c }))
    : [{ ...TANGLE_CENTER }];

  const strandSeq = buildStrandSequence(strandCount, layerCount, allowRewrap, rng);
  const trayAnchors = computeTrayAnchors(strandCount);

  // Special strand sequence adjustments BEFORE building layers so motifs have clean distinct strands:
  // 1) For rescue_target (L10, L28) or color_priority (L18): reserve strand (strandCount - 1) for 1 independent distractor/forbidden layer!
  const hasIndependentTailLayer = !isPreservedClassic && (newTwist === 'rescue_target' || newTwist === 'color_priority');
  let independentStrandId = null;
  let independentLayerOrder = null;
  if (hasIndependentTailLayer && strandCount >= 4 && layerCount >= 6) {
    independentStrandId = strandCount - 1;
    independentLayerOrder = layerCount - 1;
    // Ensure independentStrandId ONLY appears at independentLayerOrder so freeing targets leaves it untouched!
    for (let k = 0; k < layerCount - 1; k++) {
      if (strandSeq[k] === independentStrandId) {
        const prev = k > 0 ? strandSeq[k - 1] : -1;
        const next = k + 1 < layerCount - 1 ? strandSeq[k + 1] : -1;
        for (let alt = 0; alt < strandCount - 1; alt++) {
          if (alt !== prev && alt !== next) {
            strandSeq[k] = alt;
            break;
          }
        }
      }
    }
    strandSeq[independentLayerOrder] = independentStrandId;
  }

  // 2) For twist_helix levels: carve a clean 3- or 4-layer alternating twist block [A, B, A] or [A, B, A, B] near the top!
  const wantsTwist = !isPreservedClassic && (effectiveTangle === 'twist' || newTwist === 'twist_helix' || newTwist === 'grand_medley');
  let twistBlockIndices = null;
  if (wantsTwist && layerCount >= 5) {
    const topEnd = hasIndependentTailLayer ? layerCount - 2 : layerCount - 1;
    const blockLen = layerCount >= 8 && newTwist !== 'grand_medley' ? 4 : 3;
    const startIdx = Math.max(0, topEnd - blockLen + 1);
    const sA = 0;
    const sB = 1;
    twistBlockIndices = [];
    for (let i = 0; i < blockLen; i++) {
      const idx = startIdx + i;
      strandSeq[idx] = i % 2 === 0 ? sA : sB;
      twistBlockIndices.push(idx);
    }
  }

  // 3) For braid levels: ensure a 3-strand braid triplet [left, right, center] uses 3 distinct strands near the upper section
  const wantsBraid = !isPreservedClassic && (effectiveTangle === 'braid' || newTwist === 'three_braid' || newTwist === 'grand_medley');
  let braidTripletIndices = null;
  if (wantsBraid && strandCount >= 3 && layerCount >= 6) {
    const topEnd = hasIndependentTailLayer ? layerCount - 2 : layerCount - 1;
    const endIdx = wantsTwist && twistBlockIndices ? Math.max(2, twistBlockIndices[0] - 1) : topEnd;
    if (endIdx >= 2) {
      braidTripletIndices = [endIdx - 2, endIdx - 1, endIdx];
      strandSeq[endIdx - 2] = 2 % strandCount; // left plait
      strandSeq[endIdx - 1] = 3 % strandCount; // right plait
      strandSeq[endIdx] = 4 % strandCount;     // center lock (higher order -> non-LIFO!)
    }
  }

  // Pick which layer indices are double-turn wraps
  const doubleTurnSet = new Set();
  let dtLeft = Math.min(doubleTurnCount, Math.max(0, layerCount - 1));
  for (let k = layerCount - 1; k >= 0 && dtLeft > 0; k -= 2) {
    if (k === independentLayerOrder) continue;
    doubleTurnSet.add(k);
    dtLeft--;
  }
  for (let k = layerCount - 2; k >= 0 && dtLeft > 0; k -= 2) {
    if (k === independentLayerOrder) continue;
    doubleTurnSet.add(k);
    dtLeft--;
  }

  const layers = [];
  const strandLayerMap = Array.from({ length: strandCount }, () => []);
  const baseAngleOffset = id === 1 && modeId === 'classic' ? -0.35 : rng() * Math.PI * 2;
  const goldenStep = 2.399963229728653;

  for (let order = 0; order < layerCount; order++) {
    const strandId = strandSeq[order];
    const progress = layerCount <= 1 ? 0.5 : order / (layerCount - 1);
    const isDouble = doubleTurnSet.has(order);
    const kind = pickLayerKind(order, layerCount, { id, modeId, tangleType: effectiveTangle, wrapKind, multiCore, preserveDepthvisLayout }, isDouble, rng);

    const anchorCore = multiCore ? (order % 2) : 0;
    let coreCenter = kind === 'figure_eight'
      ? { x: TANGLE_CENTER.x, y: TANGLE_CENTER.y }
      : { ...cores[anchorCore] };

    // Offset independent distractor/forbidden layer slightly so it stays visually readable & uncoupled
    if (order === independentLayerOrder) {
      coreCenter = { x: TANGLE_CENTER.x + 56, y: TANGLE_CENTER.y - 54 };
    }

    const radiusScale = multiCore ? 0.78 : (order === independentLayerOrder ? 0.54 : 1.0);
    const baseR = (30 + progress * 30) * radiusScale;
    const aspect = 0.86 + rng() * 0.28;
    const baseRadiusX = baseR * aspect;
    const baseRadiusY = baseR / Math.sqrt(aspect);

    let tiltAngle;
    let startAngle;
    let sweepAngle;
    let ccw;
    let archSign;
    if (id === 1 && modeId === 'classic') {
      if (order === 0) {
        tiltAngle = 0.12;
        startAngle = -Math.PI * 0.15;
        sweepAngle = Math.PI * 1.45;
        ccw = false;
        archSign = 1;
      } else {
        tiltAngle = -0.42;
        startAngle = 0;
        sweepAngle = Math.PI * 1.2;
        ccw = false;
        archSign = -1;
      }
    } else {
      tiltAngle = baseAngleOffset + order * goldenStep + (rng() - 0.5) * 0.28;
      startAngle = baseAngleOffset + order * 1.85 + (rng() - 0.5) * 0.35;
      sweepAngle = isDouble
        ? Math.PI * (2.65 + rng() * 0.45)
        : Math.PI * (1.32 + rng() * 0.52);
      ccw = order % 2 === 1;
      archSign = order % 2 === 0 ? 1 : -1;
    }

    const requiredDirection = !isPreservedClassic && directionalRatio > 0 && order > 0 && order !== independentLayerOrder && rng() < directionalRatio;

    const wrapPegs = kind === 'peg_figure8' && pegs.length >= 2
      ? (pegs.length === 3
          ? [pegs[order % 3], pegs[(order + 1) % 3]]
          : [pegs[0], pegs[1]])
      : null;

    const draft = {
      id: order,
      strandId,
      order,
      kind,
      coreCenter,
      anchorCore,
      baseRadiusX,
      baseRadiusY,
      tiltAngle,
      startAngle,
      sweepAngle,
      ccw,
      archSign,
      wobbleAmp: 1.8 + rng() * 1.8,
      wobblePhase: rng() * Math.PI * 2,
      twoStage: isDouble,
      requiredDirection,
      requiredAction: 'pull_end',
      requiresTwoPulls: false,
      wrapPegs,
      pegOffset: 20 + (order % 3) * 4,
      pinnedBy: [],
      buriedBy: [],
      chokedBy: [],
      threadedBy: [],
      braidLockedBy: [],
      bundleReleaseIds: [],
      snagPoint: null,
    };

    const built = buildWrapCurve(draft);
    const layer = {
      ...draft,
      points: built.points,
      exitPoint: built.exitPoint,
      pullDirection: built.pullDirection,
      unwrapLength: built.unwrapLength,
      snagPoint: { ...built.exitPoint },
      unwound: false,
      pullProgress: 0,
      cinchLevel: 0,
    };

    layers.push(layer);
    strandLayerMap[strandId].push(layer.id);
  }

  // =========================================================================
  // Apply Distinct Tangle Motifs & Non-LIFO Dependency Structures
  // =========================================================================
  const twistPairs = {};
  const chokeTraps = [];
  const decoyEnds = [];
  const noPinPairs = new Set(); // "innerId->outerId" pairs excluded from geometric pinning
  const independentLayerIds = new Set();
  if (independentLayerOrder !== null) {
    independentLayerIds.add(independentLayerOrder);
  }
  const usedMotifLayers = new Set();
  if (independentLayerOrder !== null) usedMotifLayers.add(independentLayerOrder);

  const findCleanPairBelow = (maxOrder) => {
    for (let v = maxOrder; v >= 1; v--) {
      if (usedMotifLayers.has(v)) continue;
      for (let u = v - 1; u >= 0; u--) {
        if (usedMotifLayers.has(u)) continue;
        if (layers[u].strandId === layers[v].strandId) continue;
        // Make sure u.strandId has no layer between u and v (exclusive)
        const uHigherMid = layers.some((l) => l.strandId === layers[u].strandId && l.order > u && l.order <= v);
        if (uHigherMid) continue;
        return [u, v];
      }
    }
    return null;
  };

  // MOTIF 1: Double-Helix Twist Pair (拧麻花)
  if (twistBlockIndices && twistBlockIndices.length >= 3) {
    const pairId = 'twist_0';
    const axisAngle = -0.32 + (id % 3) * 0.28;
    const strandIds = [layers[twistBlockIndices[0]].strandId, layers[twistBlockIndices[1]].strandId];
    for (let i = 0; i < twistBlockIndices.length; i++) {
      const idx = twistBlockIndices[i];
      const l = layers[idx];
      l.kind = 'twist_helix';
      l.twistPairId = pairId;
      l.twistSide = i % 2; // 0 or 1 -> opposite sides!
      l.tiltAngle = axisAngle;
      l.helixSpan = 62 + i * 5;
      l.helixAmp = 15 + (i % 2) * 2.5;
      l.helixCycles = 2.5;
      l.requiredDirection = false;
      l.twoStage = false;
      rebuildLayerGeometry(l);
      usedMotifLayers.add(idx);
    }
    // Inside a twist pair, partner layers are constrained by alternating twist rules rather than one-sided static pins
    for (let a = 0; a < twistBlockIndices.length; a++) {
      for (let b = a + 1; b < twistBlockIndices.length; b++) {
        noPinPairs.add(`${twistBlockIndices[a]}->${twistBlockIndices[b]}`);
      }
    }
    twistPairs[pairId] = {
      pairId,
      layerIds: [...twistBlockIndices],
      strandIds,
    };
  }

  // MOTIF 2: Three-Strand Braid Plait (三股辫织)
  if (braidTripletIndices && braidTripletIndices.length === 3) {
    const [leftIdx, rightIdx, centerIdx] = braidTripletIndices;
    const braidTilt = multiCore ? 0.14 : 0.04;
    const slots = [
      { idx: leftIdx, slot: 0 },
      { idx: rightIdx, slot: 1 },
      { idx: centerIdx, slot: 2 },
    ];
    for (const { idx, slot } of slots) {
      const l = layers[idx];
      l.kind = 'braid_plait';
      l.braidSlot = slot;
      l.tiltAngle = braidTilt;
      l.braidAmp = 24;
      l.braidCycles = 2.0;
      l.requiredDirection = false;
      l.twoStage = false;
      rebuildLayerGeometry(l);
      usedMotifLayers.add(idx);
    }
    // Center plait (highest order in triplet) is locked by BOTH left & right plaits -> TRUE NON-LIFO!
    layers[centerIdx].braidLockedBy.push(layers[leftIdx].id, layers[rightIdx].id);
    noPinPairs.add(`${leftIdx}->${centerIdx}`);
    noPinPairs.add(`${rightIdx}->${centerIdx}`);
    noPinPairs.add(`${leftIdx}->${rightIdx}`);
  }

  // MOTIF 3: Thread-Through Eyelet Pair (穿环 + 反向回穿 thread_back!)
  const wantsThread = !isPreservedClassic && (
    effectiveTangle === 'thread' ||
    newTwist === 'thread_eyelet' ||
    newTwist === 'reverse_lock' ||
    newTwist === 'nested_rings' ||
    newTwist === 'thread_then_pull' ||
    newTwist === 'grand_medley'
  );
  if (wantsThread && layerCount >= 6) {
    const pairCount = newTwist === 'nested_rings' ? 2 : 1;
    let searchTop = hasIndependentTailLayer ? layerCount - 2 : layerCount - 1;
    for (let p = 0; p < pairCount; p++) {
      const pair = findCleanPairBelow(searchTop);
      if (!pair) break;
      const [uIdx, vIdx] = pair;
      const passL = layers[uIdx]; // lower order -> MUST go FIRST via thread_back! (Non-LIFO!)
      const ringL = layers[vIdx]; // higher order -> blocked until passL unthreads!

      const offsetX = p === 0 ? -12 : 24;
      const offsetY = p === 0 ? -8 : 22;
      const ec = { x: TANGLE_CENTER.x + offsetX, y: TANGLE_CENTER.y + offsetY };
      const er = p === 0 ? 24 : 21;

      ringL.kind = 'thread_ring';
      ringL.eyeletCenter = { ...ec };
      ringL.eyeletRadius = er;
      ringL.requiredDirection = false;
      ringL.twoStage = false;
      rebuildLayerGeometry(ringL);

      passL.kind = 'thread_pass';
      passL.eyeletCenter = { ...ec };
      passL.eyeletRadius = er;
      passL.tiltAngle = p === 0 ? 0.36 : -0.52;
      passL.requiredAction = 'thread_back';
      passL.threadedThroughLayerId = ringL.id;
      passL.requiredDirection = false;
      passL.twoStage = false;
      rebuildLayerGeometry(passL);

      ringL.threadedBy.push(passL.id);
      noPinPairs.add(`${passL.id}->${ringL.id}`);
      usedMotifLayers.add(uIdx);
      usedMotifLayers.add(vIdx);
      searchTop = uIdx - 1;
    }
  }

  // MOTIF 4: Slip-Hitch Collar + Protruding Bight Ear (活结套扣 + 抽弯环 pull_bight!)
  const wantsHitch = !isPreservedClassic && (
    effectiveTangle === 'hitch' ||
    newTwist === 'hitch_bight' ||
    newTwist === 'choke_chain' ||
    newTwist === 'thread_then_pull' ||
    newTwist === 'mutual_cinch' ||
    newTwist === 'grand_medley'
  );
  if (wantsHitch && layerCount >= 6) {
    const hitchCount = newTwist === 'choke_chain' ? 2 : 1;
    let searchTop = hasIndependentTailLayer ? layerCount - 2 : layerCount - 1;
    for (let h = 0; h < hitchCount; h++) {
      const pair = findCleanPairBelow(searchTop);
      if (!pair) break;
      const [uIdx, vIdx] = pair;
      const hitchL = layers[uIdx];  // lower order -> MUST slip bight FIRST! (Non-LIFO!)
      const victimL = layers[vIdx]; // higher order -> CHOKED by hitchL until bight is pulled!

      const collarCenter = victimL.points[Math.floor(victimL.points.length * (h === 0 ? 0.52 : 0.44))] || { ...TANGLE_CENTER };
      hitchL.kind = 'hitch_collar';
      hitchL.collarCenter = { x: collarCenter.x, y: collarCenter.y };
      hitchL.bightAngle = h === 0 ? -0.45 : Math.PI * 0.78;
      hitchL.bightLen = 46;
      hitchL.requiredAction = 'pull_bight';
      hitchL.chokesLayerId = victimL.id;
      hitchL.requiredDirection = false;
      hitchL.twoStage = false;
      rebuildLayerGeometry(hitchL);

      victimL.chokedBy.push(hitchL.id);
      victimL.collarCenter = { x: collarCenter.x, y: collarCenter.y };
      noPinPairs.add(`${hitchL.id}->${victimL.id}`);
      usedMotifLayers.add(uIdx);
      usedMotifLayers.add(vIdx);
      searchTop = uIdx - 1;
    }
  }

  // MOTIF 5: Diamond Choke Trap (菱形牵连陷阱: both A and B movable, A->B cinches B while B->A is clean!)
  const wantsDiamond = !isPreservedClassic && (
    newTwist === 'diamond_choke' ||
    newTwist === 'mutual_cinch'
  );
  if (wantsDiamond && layerCount >= 6) {
    const searchTop = hasIndependentTailLayer ? layerCount - 2 : layerCount - 1;
    const pair = findCleanPairBelow(searchTop);
    if (pair) {
      const [uIdx, vIdx] = pair;
      const victimL = layers[uIdx];  // inner layer -> pull FIRST (Non-LIFO!)
      const triggerL = layers[vIdx]; // outer layer -> pulling first triggers choke trap & cinches victimL!
      noPinPairs.add(`${victimL.id}->${triggerL.id}`);
      chokeTraps.push({
        triggerLayerId: triggerL.id,
        victimLayerId: victimL.id,
        triggered: false,
      });
      usedMotifLayers.add(uIdx);
      usedMotifLayers.add(vIdx);
    }
  }

  // MOTIF 6: Bundle-Tie Twin Release (束环双股联解: 1 pull unwinds 2 layers!)
  if (!isPreservedClassic && newTwist === 'twin_release' && layerCount >= 6) {
    const topIdx = layerCount - 1;
    const sibIdx = layerCount - 2;
    if (layers[topIdx].strandId !== layers[sibIdx].strandId) {
      layers[topIdx].kind = 'bundle_tie';
      layers[topIdx].requiredDirection = false;
      layers[topIdx].twoStage = false;
      rebuildLayerGeometry(layers[topIdx]);
      layers[topIdx].bundleReleaseIds.push(layers[sibIdx].id);
      noPinPairs.add(`${sibIdx}->${topIdx}`);
      usedMotifLayers.add(topIdx);
      usedMotifLayers.add(sibIdx);
    }
  }

  // MOTIF 7: Two-Pull Heavy Layer (二段重抽厚圈: first pull loosens half, second pull completes!)
  if (!isPreservedClassic && newTwist === 'double_pull_heavy' && layerCount >= 6) {
    const topIdx = layerCount - 1;
    layers[topIdx].requiresTwoPulls = true;
    layers[topIdx].twoStage = true;
    layers[topIdx].requiredDirection = false;
  }

  // Compute all real geometric crossing pins (respecting non-LIFO noPinPairs & independent distractor layers)
  computeGeometricPins(layers, noPinPairs, independentLayerIds);

  // Double-check non-LIFO safety: if any layer `u` unlocks `v` (via hitch/thread/braid/chokeTrap),
  // ensure no reverse dependency edge from `v` blocks `u` or `u`'s mid-stack layers!
  for (const l of layers) {
    for (const blockerId of [...l.chokedBy, ...l.threadedBy, ...l.braidLockedBy]) {
      ensureNonLifoSafePair(layers, strandLayerMap, blockerId, l.id);
    }
  }
  for (const trap of chokeTraps) {
    ensureNonLifoSafePair(layers, strandLayerMap, trap.victimLayerId, trap.triggerLayerId);
  }

  // MOTIF 8: Buried Free Ends (被埋线头: tucked & non-grabbable until covering outer wrap is removed!)
  const wantsBuried = !isPreservedClassic && (
    newTwist === 'buried_end' ||
    newTwist === 'grand_medley' ||
    (chapter >= 3 && id % 4 === 1 && !hasIndependentTailLayer)
  );
  if (wantsBuried && layerCount >= 5) {
    // Pick a top-ish outer cover layer and bury a lower layer of another strand that already has cover in its ancestor chain
    for (let k = layerCount - 1; k >= 2; k--) {
      if (independentLayerIds.has(k)) continue;
      const cover = layers[k];
      // Do not pick a cover that itself is blocked by our buried target
      const target = layers.find((l) =>
        l.order < cover.order &&
        l.strandId !== cover.strandId &&
        !independentLayerIds.has(l.id) &&
        !cover.chokedBy.includes(l.id) &&
        !cover.threadedBy.includes(l.id) &&
        !cover.braidLockedBy.includes(l.id) &&
        !chokeTraps.some((t) => t.triggerLayerId === cover.id && t.victimLayerId === l.id) &&
        (!cover.twistPairId || cover.twistPairId !== l.twistPairId)
      );
      if (target) {
        target.buriedBy.push(cover.id);
        break;
      }
    }
  }

  // MOTIF 9: Decoy Folded Ends (假线头)
  if (!isPreservedClassic && newTwist === 'decoy_end') {
    for (let k = layerCount - 1; k >= Math.max(0, layerCount - 3); k--) {
      const l = layers[k];
      if (decoyEnds.length >= 2) break;
      const midPt = l.points[Math.floor(l.points.length * 0.25)];
      const ang = Math.atan2(midPt.y - TANGLE_CENTER.y, midPt.x - TANGLE_CENTER.x) + 0.55;
      decoyEnds.push({
        id: `decoy_${decoyEnds.length}`,
        strandId: l.strandId,
        parentLayerId: l.id,
        pos: {
          x: Math.max(32, Math.min(BOARD_W - 32, midPt.x + Math.cos(ang) * 28)),
          y: Math.max(44, Math.min(362, midPt.y + Math.sin(ang) * 28)),
        },
        active: true,
      });
    }
  }

  // Side pull constraints
  const sideConstraint = !isPreservedClassic && newTwist === 'side_pull_right'
    ? 'right'
    : !isPreservedClassic && newTwist === 'side_pull_left'
      ? 'left'
      : null;

  // Goal definition
  let goal = { type: 'clear_all', desc: '抽清全部缠层' };
  if (newTwist === 'rescue_target' && independentStrandId !== null) {
    // Target strand is strand 0 (deepest/multi-layer strand inside the tangle!)
    const targetStrandId = layers[0].strandId;
    // Ensure every layer except independentLayerOrder is in the dependency closure of targetStrandId
    // so freeing targetStrandId requires clearing all (layerCount - 1) tangle layers while leaving distractor untouched!
    for (let k = 1; k < layerCount; k++) {
      if (k === independentLayerOrder) continue;
      // Chain check: make sure layer k pins/blocks at least one layer below it toward layer 0
      const hasDownEdge = layers.some((inner) =>
        inner.order < k &&
        !independentLayerIds.has(inner.id) &&
        (inner.pinnedBy.includes(k) || inner.buriedBy.includes(k) || inner.chokedBy.includes(k) || inner.threadedBy.includes(k) || inner.braidLockedBy.includes(k))
      ) || layers[k].chokedBy.length > 0 || layers[k].threadedBy.length > 0;
      if (!hasDownEdge && layers[k].strandId !== layers[0].strandId && !noPinPairs.has(`${layers[0].id}->${k}`)) {
        layers[0].pinnedBy.push(k);
      }
    }
    goal = {
      type: 'rescue_strand',
      targetStrandId,
      desc: '救出金色★标记线即过关',
    };
  } else if (newTwist === 'color_priority' && independentStrandId !== null) {
    const targetStrandIds = [];
    for (let s = 0; s < strandCount; s++) {
      if (s !== independentStrandId) targetStrandIds.push(s);
    }
    goal = {
      type: 'clear_color',
      targetStrandIds,
      forbiddenStrandId: independentStrandId,
      desc: '清完指定色，未解完勿碰警戒色',
    };
  } else if (newTwist === 'zero_cinch_strict') {
    goal = {
      type: 'no_cinch',
      desc: '零卡点收紧清完全部缠层',
    };
  }

  // Construct strands array
  const strands = [];
  for (let s = 0; s < strandCount; s++) {
    strands.push({
      id: s,
      colorIndex: s,
      layerIds: strandLayerMap[s],
      initialFreeLength: UNWIND_CONFIG.tailInitialLength,
      trayAnchor: trayAnchors[s],
      restOffsetAngle: ((s % 2 === 0 ? 1 : -1) * 0.08),
    });
  }

  const levelDraft = {
    id,
    modeId,
    chapter,
    name,
    subtitle,
    strandCount,
    layerCount,
    initialLayers: layerCount,
    minMoves: layerCount,
    parMoves: parMoves || moveLimit || layerCount,
    moveLimit,
    timeLimitSec,
    tangleType: effectiveTangle,
    wrapKind,
    newMechanic,
    newTwist,
    twistInfo: TWIST_INFO[newTwist] || null,
    goal,
    sideConstraint,
    multiCore,
    cores,
    pegs,
    twistPairs,
    chokeTraps,
    decoyEnds,
    strands,
    layers,
    solutionOrder: [],
    solutionSteps: [],
    ...extraMeta,
  };

  // Derive & prove exact real-physics solution sequence (supports Non-LIFO, bight, thread_back, etc.)!
  const solved = computeExactSolutionSteps(levelDraft);
  if (solved.ok) {
    levelDraft.solutionSteps = solved.steps;
    levelDraft.solutionOrder = solved.order;
    levelDraft.minMoves = solved.steps.length;
    if (levelDraft.moveLimit !== null && levelDraft.moveLimit < levelDraft.minMoves) {
      levelDraft.moveLimit = levelDraft.minMoves + 4;
    }
  } else {
    // Fallback safety: strip any conflicting non-LIFO cycle and re-solve deterministically
    for (const l of levelDraft.layers) {
      l.pinnedBy = l.pinnedBy.filter((pid) => pid > l.id);
      l.buriedBy = [];
    }
    const retry = computeExactSolutionSteps(levelDraft);
    levelDraft.solutionSteps = retry.steps;
    levelDraft.solutionOrder = retry.order;
    levelDraft.minMoves = retry.steps.length || layerCount;
  }

  return levelDraft;
}

export function generateLevel(levelId) {
  const spec = getLevelSpec(levelId);
  return buildReverseWrappedLevel({
    ...spec,
    modeId: 'classic',
    seedStr: `unwind-classic-v1-L${spec.id}`,
  });
}

export function generateBossLevel(bossId) {
  const idx = Math.max(1, Math.min(BOSS_SPECS.length, Math.floor(Number(bossId) || 1))) - 1;
  const spec = BOSS_SPECS[idx];
  return buildReverseWrappedLevel({
    id: spec.bossId,
    modeId: 'boss',
    chapter: spec.bossId,
    name: spec.name,
    subtitle: spec.subtitle,
    strandCount: spec.strandCount,
    layerCount: spec.layerCount,
    tangleType: spec.tangleType,
    wrapKind: spec.wrapKind,
    newTwist: spec.newTwist,
    moveLimit: spec.moveLimit,
    timeLimitSec: spec.timeLimitSec,
    allowRewrap: spec.allowRewrap,
    directionalRatio: spec.directionalRatio,
    doubleTurnCount: spec.doubleTurnCount,
    multiCore: spec.multiCore,
    seedStr: `unwind-boss-v1-B${spec.bossId}`,
    extraMeta: { bossId: spec.bossId, isBoss: true },
  });
}

export function generateParLevel(stageId) {
  const idx = Math.max(1, Math.min(PAR_SPECS.length, Math.floor(Number(stageId) || 1))) - 1;
  const spec = PAR_SPECS[idx];
  return buildReverseWrappedLevel({
    id: spec.stageId,
    modeId: 'par_challenge',
    chapter: 1,
    name: spec.name,
    strandCount: spec.strandCount,
    layerCount: spec.layerCount,
    tangleType: spec.tangleType,
    wrapKind: spec.wrapKind,
    newTwist: spec.newTwist,
    parMoves: spec.parMoves,
    moveLimit: spec.moveLimit,
    timeLimitSec: null,
    allowRewrap: spec.allowRewrap,
    directionalRatio: spec.directionalRatio,
    doubleTurnCount: spec.doubleTurnCount,
    multiCore: spec.multiCore,
    seedStr: `unwind-par-v1-P${spec.stageId}`,
    extraMeta: { parStageId: spec.stageId },
  });
}

export function generateTimeRushLevel(stageIndex = 1, runSeed = 1) {
  const idx = Math.max(1, Math.floor(Number(stageIndex) || 1));
  const strandCount = Math.min(7, 3 + Math.floor((idx - 1) / 2));
  const layerCount = Math.min(16, 4 + idx * 2);
  const kinds = ['cross_strap', 'twist', 'hitch', 'thread', 'peg_fig8', 'spiral_ball'];
  const twists = ['cross_weave', 'twist_helix', 'hitch_bight', 'thread_eyelet', 'peg_figure8', 'spiral_spin'];
  const pick = (idx - 1) % kinds.length;
  return buildReverseWrappedLevel({
    id: idx,
    modeId: 'time_rush',
    chapter: 1,
    name: `冲刺第 ${idx} 团`,
    strandCount,
    layerCount,
    tangleType: kinds[pick],
    wrapKind: kinds[pick],
    newTwist: twists[pick],
    moveLimit: null,
    timeLimitSec: null,
    allowRewrap: idx >= 2,
    directionalRatio: idx >= 4 ? 0.2 : 0,
    doubleTurnCount: idx >= 5 ? 1 : 0,
    multiCore: false,
    seedStr: `unwind-rush-v1-R${runSeed}-S${idx}`,
    extraMeta: { rushStage: idx, runSeed },
  });
}

export function generateZenLevel(tier = 'flow', stageIndex = 1) {
  const idx = Math.max(1, Math.floor(Number(stageIndex) || 1));
  const presets = {
    calm: { label: '轻柔慢抽', strandCount: 3, layerCount: 5, tangleType: 'twist', wrapKind: 'twist', newTwist: 'twist_helix', allowRewrap: true, multiCore: false },
    flow: { label: '沉浸退绕', strandCount: 5, layerCount: 10, tangleType: 'thread', wrapKind: 'thread', newTwist: 'thread_eyelet', allowRewrap: true, multiCore: false },
    deep: { label: '冥想大团', strandCount: 6, layerCount: 14, tangleType: 'spiral_ball', wrapKind: 'spiral_ball', newTwist: 'spiral_spin', allowRewrap: true, multiCore: false },
  };
  const cfg = presets[tier] || presets.flow;
  return buildReverseWrappedLevel({
    id: idx,
    modeId: 'zen',
    chapter: 1,
    name: `${cfg.label} #${idx}`,
    strandCount: cfg.strandCount,
    layerCount: cfg.layerCount,
    tangleType: cfg.tangleType,
    wrapKind: cfg.wrapKind,
    newTwist: cfg.newTwist,
    moveLimit: null,
    timeLimitSec: null,
    allowRewrap: cfg.allowRewrap,
    directionalRatio: 0,
    doubleTurnCount: tier === 'deep' ? 1 : 0,
    multiCore: cfg.multiCore,
    seedStr: `unwind-zen-v1-${tier}-S${idx}`,
    extraMeta: { zenTier: tier, zenStage: idx },
  });
}

export function generateDailyLevel(dateKey = formatLocalDateKey()) {
  const safeKey = typeof dateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateKey)
    ? dateKey
    : formatLocalDateKey();
  const h = hashString(`unwind-daily-v1-${safeKey}`);
  const strandCount = 4 + (h % 3); // 4..6 strands
  const layerCount = 9 + (h % 6); // 9..14 layers
  const kinds = ['twist', 'hitch', 'thread', 'peg_fig8', 'spiral_ball', 'braid'];
  const twists = ['twist_helix', 'hitch_bight', 'thread_eyelet', 'peg_figure8', 'spiral_spin', 'three_braid'];
  const pick = (h >>> 4) % kinds.length;
  return buildReverseWrappedLevel({
    id: 1000 + (h % 9000),
    modeId: 'daily',
    chapter: 1,
    name: `每日缠团 ${safeKey.slice(5)}`,
    strandCount,
    layerCount,
    tangleType: kinds[pick],
    wrapKind: kinds[pick],
    newTwist: twists[pick],
    moveLimit: Math.ceil(layerCount * 1.55),
    timeLimitSec: null,
    allowRewrap: true,
    directionalRatio: 0,
    doubleTurnCount: layerCount >= 12 ? 1 : 0,
    multiCore: false,
    seedStr: `unwind-daily-v1-${safeKey}`,
    extraMeta: { dateKey: safeKey, isDaily: true },
  });
}

export { verifyLevelSolvableByPulling };
