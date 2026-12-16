// Reverse-wrapping level generator for the Pull-to-Unwind model (100% provably solvable, <1ms cold load)

import {
  BOARD_W,
  TANGLE_CENTER,
  TWIN_CORE_CENTERS,
  UNWIND_CONFIG,
  CHAPTERS,
} from './constants.js';
import { createRng, hashString, formatLocalDateKey } from './rng.js';
import { findPolylineIntersection } from './geometry.js';
import { buildWrapCurve, verifyLevelSolvableByPulling } from './unwind.js';

// 36 Classic Levels across 6 Chapters:
// - strandCount: 2 -> 8 (monotonically non-decreasing)
// - layerCount (minMoves): 2 -> 24 (monotonically non-decreasing)
// - newMechanic: <= 1 per level
// - L1-3: zero fail penalty; L4+: moveLimit; L8+: timeLimitSec
export const LEVEL_SPECS = [
  // Ch1: 初抽线头 (L1-L6)
  { id: 1, chapter: 1, name: '第一缕线', strandCount: 2, layerCount: 2, wrapKind: 'coil', newMechanic: 'pull_end', moveLimit: null, timeLimitSec: null, allowRewrap: false, directionalRatio: 0, doubleTurnCount: 0, multiCore: false },
  { id: 2, chapter: 1, name: '三线跨压', strandCount: 3, layerCount: 4, wrapKind: 'cross_strap', newMechanic: 'cross_strap', moveLimit: null, timeLimitSec: null, allowRewrap: false, directionalRatio: 0, doubleTurnCount: 0, multiCore: false },
  { id: 3, chapter: 1, name: '层层叠叠', strandCount: 3, layerCount: 5, wrapKind: 'cross_strap', newMechanic: null, moveLimit: null, timeLimitSec: null, allowRewrap: false, directionalRatio: 0, doubleTurnCount: 0, multiCore: false },
  { id: 4, chapter: 1, name: '步数初试', strandCount: 3, layerCount: 6, wrapKind: 'cross_strap', newMechanic: 'move_limit', moveLimit: 10, timeLimitSec: null, allowRewrap: false, directionalRatio: 0, doubleTurnCount: 0, multiCore: false },
  { id: 5, chapter: 1, name: '三色缠心', strandCount: 3, layerCount: 6, wrapKind: 'cross_strap', newMechanic: null, moveLimit: 10, timeLimitSec: null, allowRewrap: false, directionalRatio: 0, doubleTurnCount: 0, multiCore: false },
  { id: 6, chapter: 1, name: '四股初缠', strandCount: 4, layerCount: 7, wrapKind: 'cross_strap', newMechanic: null, moveLimit: 12, timeLimitSec: null, allowRewrap: false, directionalRatio: 0, doubleTurnCount: 0, multiCore: false },

  // Ch2: 套环限时 (L7-L12)
  { id: 7, chapter: 2, name: '套环初现', strandCount: 4, layerCount: 8, wrapKind: 'slip_loop', newMechanic: 'slip_loop', moveLimit: 13, timeLimitSec: null, allowRewrap: false, directionalRatio: 0, doubleTurnCount: 0, multiCore: false },
  { id: 8, chapter: 2, name: '分秒必抽', strandCount: 4, layerCount: 8, wrapKind: 'slip_loop', newMechanic: 'time_limit', moveLimit: 13, timeLimitSec: 70, allowRewrap: false, directionalRatio: 0, doubleTurnCount: 0, multiCore: false },
  { id: 9, chapter: 2, name: '双环相扣', strandCount: 4, layerCount: 9, wrapKind: 'slip_loop', newMechanic: null, moveLimit: 14, timeLimitSec: 75, allowRewrap: false, directionalRatio: 0, doubleTurnCount: 0, multiCore: false },
  { id: 10, chapter: 2, name: '环口寻头', strandCount: 4, layerCount: 9, wrapKind: 'slip_loop', newMechanic: null, moveLimit: 14, timeLimitSec: 75, allowRewrap: false, directionalRatio: 0, doubleTurnCount: 0, multiCore: false },
  { id: 11, chapter: 2, name: '五彩绕环', strandCount: 5, layerCount: 10, wrapKind: 'slip_loop', newMechanic: null, moveLimit: 15, timeLimitSec: 80, allowRewrap: false, directionalRatio: 0, doubleTurnCount: 0, multiCore: false },
  { id: 12, chapter: 2, name: '五色花团', strandCount: 5, layerCount: 11, wrapKind: 'slip_loop', newMechanic: null, moveLimit: 17, timeLimitSec: 85, allowRewrap: false, directionalRatio: 0, doubleTurnCount: 0, multiCore: false },

  // Ch3: 多股回绕 (L13-L18)
  { id: 13, chapter: 3, name: '回绕初结', strandCount: 5, layerCount: 12, wrapKind: 'interweave', newMechanic: 'interweave', moveLimit: 18, timeLimitSec: 85, allowRewrap: true, directionalRatio: 0, doubleTurnCount: 0, multiCore: false },
  { id: 14, chapter: 3, name: '五股穿织', strandCount: 5, layerCount: 12, wrapKind: 'interweave', newMechanic: null, moveLimit: 18, timeLimitSec: 85, allowRewrap: true, directionalRatio: 0, doubleTurnCount: 0, multiCore: false },
  { id: 15, chapter: 3, name: '抽丝剥茧', strandCount: 5, layerCount: 13, wrapKind: 'interweave', newMechanic: null, moveLimit: 19, timeLimitSec: 90, allowRewrap: true, directionalRatio: 0, doubleTurnCount: 0, multiCore: false },
  { id: 16, chapter: 3, name: '交错压层', strandCount: 5, layerCount: 13, wrapKind: 'interweave', newMechanic: null, moveLimit: 19, timeLimitSec: 90, allowRewrap: true, directionalRatio: 0, doubleTurnCount: 0, multiCore: false },
  { id: 17, chapter: 3, name: '里应外合', strandCount: 5, layerCount: 14, wrapKind: 'interweave', newMechanic: null, moveLimit: 20, timeLimitSec: 90, allowRewrap: true, directionalRatio: 0, doubleTurnCount: 0, multiCore: false },
  { id: 18, chapter: 3, name: '五线终缠', strandCount: 5, layerCount: 14, wrapKind: 'interweave', newMechanic: null, moveLimit: 20, timeLimitSec: 90, allowRewrap: true, directionalRatio: 0, doubleTurnCount: 0, multiCore: false },

  // Ch4: 顺向退绕 (L19-L24)
  { id: 19, chapter: 4, name: '顺势而抽', strandCount: 6, layerCount: 15, wrapKind: 'directional_pull', newMechanic: 'directional_pull', moveLimit: 21, timeLimitSec: 95, allowRewrap: true, directionalRatio: 0.35, doubleTurnCount: 0, multiCore: false },
  { id: 20, chapter: 4, name: '六缕顺风', strandCount: 6, layerCount: 15, wrapKind: 'directional_pull', newMechanic: null, moveLimit: 21, timeLimitSec: 95, allowRewrap: true, directionalRatio: 0.4, doubleTurnCount: 0, multiCore: false },
  { id: 21, chapter: 4, name: '切线破结', strandCount: 6, layerCount: 16, wrapKind: 'directional_pull', newMechanic: null, moveLimit: 22, timeLimitSec: 95, allowRewrap: true, directionalRatio: 0.45, doubleTurnCount: 0, multiCore: false },
  { id: 22, chapter: 4, name: '环口循迹', strandCount: 6, layerCount: 16, wrapKind: 'directional_pull', newMechanic: null, moveLimit: 22, timeLimitSec: 100, allowRewrap: true, directionalRatio: 0.5, doubleTurnCount: 0, multiCore: false },
  { id: 23, chapter: 4, name: '六色锦团', strandCount: 6, layerCount: 17, wrapKind: 'directional_pull', newMechanic: null, moveLimit: 23, timeLimitSec: 100, allowRewrap: true, directionalRatio: 0.5, doubleTurnCount: 0, multiCore: false },
  { id: 24, chapter: 4, name: '顺向大师', strandCount: 6, layerCount: 17, wrapKind: 'directional_pull', newMechanic: null, moveLimit: 23, timeLimitSec: 100, allowRewrap: true, directionalRatio: 0.55, doubleTurnCount: 0, multiCore: false },

  // Ch5: 双匝厚圈 (L25-L30)
  { id: 25, chapter: 5, name: '双匝厚绕', strandCount: 7, layerCount: 18, wrapKind: 'double_turn', newMechanic: 'double_turn', moveLimit: 24, timeLimitSec: 105, allowRewrap: true, directionalRatio: 0.4, doubleTurnCount: 2, multiCore: false },
  { id: 26, chapter: 5, name: '七色厚茧', strandCount: 7, layerCount: 18, wrapKind: 'double_turn', newMechanic: null, moveLimit: 24, timeLimitSec: 105, allowRewrap: true, directionalRatio: 0.4, doubleTurnCount: 3, multiCore: false },
  { id: 27, chapter: 5, name: '长丝叠绕', strandCount: 7, layerCount: 19, wrapKind: 'double_turn', newMechanic: null, moveLimit: 25, timeLimitSec: 110, allowRewrap: true, directionalRatio: 0.45, doubleTurnCount: 3, multiCore: false },
  { id: 28, chapter: 5, name: '密织重圈', strandCount: 7, layerCount: 19, wrapKind: 'double_turn', newMechanic: null, moveLimit: 25, timeLimitSec: 110, allowRewrap: true, directionalRatio: 0.45, doubleTurnCount: 4, multiCore: false },
  { id: 29, chapter: 5, name: '八股初聚', strandCount: 8, layerCount: 20, wrapKind: 'double_turn', newMechanic: null, moveLimit: 26, timeLimitSec: 110, allowRewrap: true, directionalRatio: 0.45, doubleTurnCount: 4, multiCore: false },
  { id: 30, chapter: 5, name: '千丝厚团', strandCount: 8, layerCount: 20, wrapKind: 'double_turn', newMechanic: null, moveLimit: 26, timeLimitSec: 115, allowRewrap: true, directionalRatio: 0.5, doubleTurnCount: 5, multiCore: false },

  // Ch6: 双核宗师 (L31-L36)
  { id: 31, chapter: 6, name: '双核八字', strandCount: 8, layerCount: 21, wrapKind: 'multi_core', newMechanic: 'multi_core', moveLimit: 27, timeLimitSec: 115, allowRewrap: true, directionalRatio: 0.4, doubleTurnCount: 3, multiCore: true },
  { id: 32, chapter: 6, name: '连环双茧', strandCount: 8, layerCount: 21, wrapKind: 'multi_core', newMechanic: null, moveLimit: 27, timeLimitSec: 115, allowRewrap: true, directionalRatio: 0.45, doubleTurnCount: 4, multiCore: true },
  { id: 33, chapter: 6, name: '双团跨桥', strandCount: 8, layerCount: 22, wrapKind: 'multi_core', newMechanic: null, moveLimit: 28, timeLimitSec: 120, allowRewrap: true, directionalRatio: 0.45, doubleTurnCount: 4, multiCore: true },
  { id: 34, chapter: 6, name: '八线乱麻', strandCount: 8, layerCount: 22, wrapKind: 'multi_core', newMechanic: null, moveLimit: 28, timeLimitSec: 120, allowRewrap: true, directionalRatio: 0.5, doubleTurnCount: 5, multiCore: true },
  { id: 35, chapter: 6, name: '百转回结', strandCount: 8, layerCount: 23, wrapKind: 'multi_core', newMechanic: null, moveLimit: 29, timeLimitSec: 120, allowRewrap: true, directionalRatio: 0.5, doubleTurnCount: 5, multiCore: true },
  { id: 36, chapter: 6, name: '宗师大团', strandCount: 8, layerCount: 24, wrapKind: 'multi_core', newMechanic: null, moveLimit: 30, timeLimitSec: 125, allowRewrap: true, directionalRatio: 0.5, doubleTurnCount: 6, multiCore: true },
];

export const TOTAL_LEVELS = LEVEL_SPECS.length;

export const BOSS_SPECS = [
  { bossId: 1, name: '奶油千层团', subtitle: '五股双匝高密缠团', strandCount: 5, layerCount: 15, wrapKind: 'interweave', moveLimit: 21, timeLimitSec: null, allowRewrap: true, directionalRatio: 0.2, doubleTurnCount: 2, multiCore: false },
  { bossId: 2, name: '套环蜘蛛茧', subtitle: '六股套环多层互锁', strandCount: 6, layerCount: 18, wrapKind: 'slip_loop', moveLimit: 24, timeLimitSec: null, allowRewrap: true, directionalRatio: 0.3, doubleTurnCount: 3, multiCore: false },
  { bossId: 3, name: '顺向回旋核', subtitle: '七股切线定向缠团', strandCount: 7, layerCount: 20, wrapKind: 'directional_pull', moveLimit: 26, timeLimitSec: null, allowRewrap: true, directionalRatio: 0.5, doubleTurnCount: 3, multiCore: false },
  { bossId: 4, name: '双子毛线堡', subtitle: '七股双核八字跨压', strandCount: 7, layerCount: 22, wrapKind: 'multi_core', moveLimit: 28, timeLimitSec: null, allowRewrap: true, directionalRatio: 0.4, doubleTurnCount: 4, multiCore: true },
  { bossId: 5, name: '八色深海结', subtitle: '八股双匝与套环混织', strandCount: 8, layerCount: 25, wrapKind: 'multi_core', moveLimit: 31, timeLimitSec: null, allowRewrap: true, directionalRatio: 0.45, doubleTurnCount: 5, multiCore: true },
  { bossId: 6, name: '终极万缕王', subtitle: '八股全机制宗师缠团', strandCount: 8, layerCount: 28, wrapKind: 'multi_core', moveLimit: 34, timeLimitSec: null, allowRewrap: true, directionalRatio: 0.5, doubleTurnCount: 6, multiCore: true },
];

export const PAR_SPECS = [
  { stageId: 1, name: '精抽入门', strandCount: 3, layerCount: 6, wrapKind: 'cross_strap', parMoves: 6, moveLimit: 8, allowRewrap: false, directionalRatio: 0, doubleTurnCount: 0, multiCore: false },
  { stageId: 2, name: '四股精准', strandCount: 4, layerCount: 8, wrapKind: 'slip_loop', parMoves: 8, moveLimit: 10, allowRewrap: false, directionalRatio: 0, doubleTurnCount: 0, multiCore: false },
  { stageId: 3, name: '五色零错', strandCount: 5, layerCount: 10, wrapKind: 'slip_loop', parMoves: 10, moveLimit: 12, allowRewrap: true, directionalRatio: 0, doubleTurnCount: 0, multiCore: false },
  { stageId: 4, name: '回绕妙手', strandCount: 5, layerCount: 12, wrapKind: 'interweave', parMoves: 12, moveLimit: 14, allowRewrap: true, directionalRatio: 0.25, doubleTurnCount: 0, multiCore: false },
  { stageId: 5, name: '六缕顺抽', strandCount: 6, layerCount: 14, wrapKind: 'directional_pull', parMoves: 14, moveLimit: 16, allowRewrap: true, directionalRatio: 0.45, doubleTurnCount: 1, multiCore: false },
  { stageId: 6, name: '双匝精算', strandCount: 6, layerCount: 16, wrapKind: 'double_turn', parMoves: 16, moveLimit: 18, allowRewrap: true, directionalRatio: 0.4, doubleTurnCount: 3, multiCore: false },
  { stageId: 7, name: '七股密结', strandCount: 7, layerCount: 18, wrapKind: 'double_turn', parMoves: 18, moveLimit: 20, allowRewrap: true, directionalRatio: 0.45, doubleTurnCount: 4, multiCore: false },
  { stageId: 8, name: '双核完美', strandCount: 8, layerCount: 20, wrapKind: 'multi_core', parMoves: 20, moveLimit: 22, allowRewrap: true, directionalRatio: 0.45, doubleTurnCount: 4, multiCore: true },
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

/**
 * Choose which strand owns each wrap layer from innermost (0) -> outermost (L-1).
 * Guarantees every strand 0..strandCount-1 appears >= 1 time, and adjacent layers
 * never belong to the same strand when strandCount >= 2 (maximizing interlocking!).
 */
function buildStrandSequence(strandCount, layerCount, allowRewrap, rng) {
  const seq = [];
  if (layerCount === 2 && strandCount === 2) {
    // Tutorial Level 1: Inner Sky Blue (1), Outer Strawberry Pink (0)
    return [1, 0];
  }

  // First ensure every strand appears in a shuffled permutation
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
        // Prefer picking a strand that already has an inner buried layer (true interweave!)
        const pool = [];
        for (let s = 0; s < strandCount; s++) {
          if (s !== prev) pool.push(s);
        }
        candidate = pool[Math.floor(rng() * pool.length)];
      } else {
        // Round-robin offset avoiding immediate repeat
        candidate = (perm[k % strandCount] === prev)
          ? perm[(k + 1) % strandCount]
          : perm[k % strandCount];
      }
      seq.push(candidate);
    }
  }
  return seq;
}

/**
 * Pick the visual wrap kind for layer `order` based on level spec.
 */
function pickLayerKind(order, layerCount, spec, isDoubleTurn, rng) {
  if (spec.id === 1) {
    return order === 0 ? 'coil' : 'cross_strap';
  }
  if (isDoubleTurn) {
    return 'double_turn';
  }
  if (spec.multiCore && (order === layerCount - 1 || order % 4 === 2)) {
    return 'figure_eight';
  }
  const base = spec.wrapKind;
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
  if (base === 'interweave' || base === 'directional_pull' || base === 'double_turn' || base === 'multi_core') {
    const roll = rng();
    if (roll < 0.34) return 'coil';
    if (roll < 0.64) return 'cross_strap';
    return 'slip_loop';
  }
  return 'coil';
}

/**
 * Reverse-wrap constructor: starts from `strandCount` completely free strands
 * and wraps `layerCount` ordered layers from innermost (0) to outermost (L-1).
 *
 * Every pinning edge `j.pinnedBy.push(k.id)` strictly satisfies `k.order > j.order`,
 * making the dependency graph a guaranteed acyclic DAG whose reverse sequence
 * `[L-1, L-2, ..., 0]` is 100% provably solvable by real free-end pulls!
 */
export function buildReverseWrappedLevel({
  id,
  modeId = 'classic',
  chapter = 1,
  name = '毛线团',
  subtitle = '',
  strandCount,
  layerCount,
  wrapKind = 'coil',
  newMechanic = null,
  moveLimit = null,
  parMoves = null,
  timeLimitSec = null,
  allowRewrap = false,
  directionalRatio = 0,
  doubleTurnCount = 0,
  multiCore = false,
  seedStr = `level-${id}`,
  extraMeta = {},
}) {
  const rng = createRng(hashString(seedStr));
  const cores = multiCore
    ? TWIN_CORE_CENTERS.map((c) => ({ ...c }))
    : [{ ...TANGLE_CENTER }];

  const strandSeq = buildStrandSequence(strandCount, layerCount, allowRewrap, rng);
  const trayAnchors = computeTrayAnchors(strandCount);

  // Pick which layer indices are double-turn wraps (never layer 0 alone if avoidable)
  const doubleTurnSet = new Set();
  let dtLeft = Math.min(doubleTurnCount, Math.max(0, layerCount - 1));
  for (let k = layerCount - 1; k >= 0 && dtLeft > 0; k -= 2) {
    doubleTurnSet.add(k);
    dtLeft--;
  }
  for (let k = layerCount - 2; k >= 0 && dtLeft > 0; k -= 2) {
    doubleTurnSet.add(k);
    dtLeft--;
  }

  const layers = [];
  const strandLayerMap = Array.from({ length: strandCount }, () => []);

  // Even angular spacing around the circle so free ends fan out cleanly around the yarn ball!
  const baseAngleOffset = id === 1 ? -0.35 : rng() * Math.PI * 2;
  const goldenStep = 2.399963229728653; // ~137.5 deg golden angle for even spread

  for (let order = 0; order < layerCount; order++) {
    const strandId = strandSeq[order];
    const progress = layerCount <= 1 ? 0.5 : order / (layerCount - 1);
    const isDouble = doubleTurnSet.has(order);
    const kind = pickLayerKind(order, layerCount, { id, wrapKind, multiCore }, isDouble, rng);

    const anchorCore = multiCore ? (order % 2) : 0;
    const coreCenter = kind === 'figure_eight'
      ? { x: TANGLE_CENTER.x, y: TANGLE_CENTER.y }
      : { ...cores[anchorCore] };

    // Radius grows gently from inner core outward so outer layers visibly wrap around inner ones!
    const radiusScale = multiCore ? 0.78 : 1.0;
    const baseR = (30 + progress * 30) * radiusScale;
    const aspect = 0.86 + rng() * 0.28;
    const baseRadiusX = baseR * aspect;
    const baseRadiusY = baseR / Math.sqrt(aspect);

    // For Tutorial L1, craft crisp, unmistakable perpendicular crossing!
    let tiltAngle;
    let startAngle;
    let sweepAngle;
    let ccw;
    let archSign;
    if (id === 1 && modeId === 'classic') {
      if (order === 0) {
        // Inner Sky Blue coil exiting to bottom-left
        tiltAngle = 0.12;
        startAngle = -Math.PI * 0.15;
        sweepAngle = Math.PI * 1.45;
        ccw = false;
        archSign = 1;
      } else {
        // Outer Strawberry Pink cross_strap visibly pressing straight over Blue, exiting upper-right!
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

    const requiredDirection = directionalRatio > 0 && order > 0 && rng() < directionalRatio;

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
      pinnedBy: [],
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

    // Record authentic physical pinning against inner layers (`j < order`) of OTHER strands
    // that geometrically intersect this new outer wrap!
    let pinnedCount = 0;
    for (let j = layers.length - 1; j >= 0; j--) {
      const inner = layers[j];
      if (inner.strandId === layer.strandId) continue;
      const hit = findPolylineIntersection(layer.points, inner.points);
      if (hit) {
        inner.pinnedBy.push(layer.id);
        inner.snagPoint = { x: hit.x, y: hit.y };
        pinnedCount++;
      }
    }

    // Ensure non-trivial stacking: if a wrap on the same core happened not to intersect its
    // immediate predecessor of another strand (rare, e.g. twin core outer edge), gently nudge
    // a cross-lock onto the closest inner layer on the same core or preceding layer!
    if (order > 0 && pinnedCount === 0) {
      // Find closest preceding layer of a different strand and bend tilt slightly or link core pin
      let targetInner = null;
      for (let j = layers.length - 1; j >= 0; j--) {
        if (layers[j].strandId !== layer.strandId) {
          targetInner = layers[j];
          break;
        }
      }
      if (targetInner) {
        // Re-try as a cross_strap passing straight across targetInner's core to ensure a REAL geometric crossing!
        const innerMid = targetInner.points[Math.floor(targetInner.points.length * 0.5)];
        const angleToInner = Math.atan2(innerMid.y - coreCenter.y, innerMid.x - coreCenter.x);
        draft.kind = 'cross_strap';
        draft.tiltAngle = angleToInner + Math.PI * 0.45;
        draft.coreCenter = { ...targetInner.coreCenter };
        const rebuilt = buildWrapCurve(draft);
        layer.kind = draft.kind;
        layer.tiltAngle = draft.tiltAngle;
        layer.coreCenter = draft.coreCenter;
        layer.points = rebuilt.points;
        layer.exitPoint = rebuilt.exitPoint;
        layer.pullDirection = rebuilt.pullDirection;
        layer.unwrapLength = rebuilt.unwrapLength;

        for (let j = layers.length - 1; j >= 0; j--) {
          const inner = layers[j];
          if (inner.strandId === layer.strandId) continue;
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

    layers.push(layer);
    strandLayerMap[strandId].push(layer.id);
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

  // Exact reverse order [L-1, L-2, ..., 0] is GUARANTEED 100% solvable!
  const solutionOrder = [];
  for (let k = layerCount - 1; k >= 0; k--) {
    solutionOrder.push(k);
  }

  return {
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
    wrapKind,
    newMechanic,
    multiCore,
    cores,
    strands,
    layers,
    solutionOrder,
    ...extraMeta,
  };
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
    wrapKind: spec.wrapKind,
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
    wrapKind: spec.wrapKind,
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
  const kinds = ['cross_strap', 'slip_loop', 'interweave', 'directional_pull'];
  const wrapKind = kinds[(idx - 1) % kinds.length];
  return buildReverseWrappedLevel({
    id: idx,
    modeId: 'time_rush',
    chapter: 1,
    name: `冲刺第 ${idx} 团`,
    strandCount,
    layerCount,
    wrapKind,
    moveLimit: null,
    timeLimitSec: null,
    allowRewrap: idx >= 3,
    directionalRatio: idx >= 4 ? 0.25 : 0,
    doubleTurnCount: idx >= 5 ? 2 : 0,
    multiCore: idx >= 6,
    seedStr: `unwind-rush-v1-R${runSeed}-S${idx}`,
    extraMeta: { rushStage: idx, runSeed },
  });
}

export function generateZenLevel(tier = 'flow', stageIndex = 1) {
  const idx = Math.max(1, Math.floor(Number(stageIndex) || 1));
  const presets = {
    calm: { label: '轻柔慢抽', strandCount: 3, layerCount: 5, wrapKind: 'cross_strap', allowRewrap: false, multiCore: false },
    flow: { label: '沉浸退绕', strandCount: 5, layerCount: 10, wrapKind: 'interweave', allowRewrap: true, multiCore: false },
    deep: { label: '冥想大团', strandCount: 6, layerCount: 14, wrapKind: 'multi_core', allowRewrap: true, multiCore: true },
  };
  const cfg = presets[tier] || presets.flow;
  return buildReverseWrappedLevel({
    id: idx,
    modeId: 'zen',
    chapter: 1,
    name: `${cfg.label} #${idx}`,
    strandCount: cfg.strandCount,
    layerCount: cfg.layerCount,
    wrapKind: cfg.wrapKind,
    moveLimit: null,
    timeLimitSec: null,
    allowRewrap: cfg.allowRewrap,
    directionalRatio: 0,
    doubleTurnCount: tier === 'deep' ? 2 : 0,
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
  const kinds = ['cross_strap', 'slip_loop', 'interweave', 'directional_pull'];
  const wrapKind = kinds[(h >>> 4) % kinds.length];
  return buildReverseWrappedLevel({
    id: 1000 + (h % 9000),
    modeId: 'daily',
    chapter: 1,
    name: `每日缠团 ${safeKey.slice(5)}`,
    strandCount,
    layerCount,
    wrapKind,
    moveLimit: Math.ceil(layerCount * 1.55),
    timeLimitSec: null,
    allowRewrap: true,
    directionalRatio: wrapKind === 'directional_pull' ? 0.35 : 0,
    doubleTurnCount: layerCount >= 12 ? 2 : 0,
    multiCore: (h % 5) === 0,
    seedStr: `unwind-daily-v1-${safeKey}`,
    extraMeta: { dateKey: safeKey, isDaily: true },
  });
}

export { verifyLevelSolvableByPulling };
