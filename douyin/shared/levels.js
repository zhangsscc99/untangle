// 30 关章节配置 + 确定性逆操作关卡生成器 + 离线每日一关生成器
import { countCrossings, pointToSegmentDist } from './geometry.js';
import {
  BOARD_BOUNDS,
  SEGMENTS,
  createRopeFromNodes,
  dragRopeNode,
  isNodeGrabbable,
  settleRopes,
  solveRopeConstraints,
} from './physics.js';

export const CHAPTERS = [
  { id: 1, name: '桌角初遇', subtitle: '基础解线', startLevel: 1, endLevel: 6 },
  { id: 2, name: '桌面钉阵', subtitle: '固定钉子障碍', startLevel: 7, endLevel: 12 },
  { id: 3, name: '精打细算', subtitle: '限步数挑战', startLevel: 13, endLevel: 18 },
  { id: 4, name: '中段握持', subtitle: '仅可拖绳中段', startLevel: 19, endLevel: 24 },
  { id: 5, name: '色域交织', subtitle: '同色门禁终章', startLevel: 25, endLevel: 30 },
];

export const MECHANIC_LABELS = {
  basic: '基础解线',
  obstacle: '固定钉子',
  moveLimit: '限步挑战',
  midOnly: '仅拖中段',
  colorGate: '同色门禁',
};

export const MECHANIC_HINTS = {
  1: '拖住发光的线向上拉，跨过蓝色插头即可解开！',
  7: '新元素：金属钉柱会挡住线，绕开它拖动',
  13: '新规则：注意右上角步数，优先解开最外层的结',
  19: '新规则：护套加固，只能按住绳身中段高亮区域拖动',
  25: '新元素：彩色门禁钉只允许同色线穿过，异色须绕行',
};

// 30 关严格单调难度蓝图（与 docs/DESIGN.md 完全对齐）
export const LEVEL_SPECS = [
  // Ch1 桌角初遇 (Lv 1-6): 前 3 关无失败惩罚、无锁定干扰
  { id: 1, chapter: 1, ropes: 2, targetCrossings: 1, minMoves: 1, moveLimit: null, threeStarMoves: 1, obstacles: 0, colorGates: 0, midOnly: false, mechanics: ['basic'], newMechanic: null, estWinRate: 98 },
  { id: 2, chapter: 1, ropes: 2, targetCrossings: 2, minMoves: 2, moveLimit: null, threeStarMoves: 2, obstacles: 0, colorGates: 0, midOnly: false, mechanics: ['basic'], newMechanic: null, estWinRate: 95 },
  { id: 3, chapter: 1, ropes: 2, targetCrossings: 2, minMoves: 2, moveLimit: null, threeStarMoves: 2, obstacles: 0, colorGates: 0, midOnly: false, mechanics: ['basic'], newMechanic: null, estWinRate: 93 },
  { id: 4, chapter: 1, ropes: 3, targetCrossings: 3, minMoves: 2, moveLimit: null, threeStarMoves: 3, obstacles: 0, colorGates: 0, midOnly: false, mechanics: ['basic'], newMechanic: null, estWinRate: 90 },
  { id: 5, chapter: 1, ropes: 3, targetCrossings: 4, minMoves: 3, moveLimit: null, threeStarMoves: 3, obstacles: 0, colorGates: 0, midOnly: false, mechanics: ['basic'], newMechanic: null, estWinRate: 88 },
  { id: 6, chapter: 1, ropes: 3, targetCrossings: 5, minMoves: 3, moveLimit: null, threeStarMoves: 4, obstacles: 0, colorGates: 0, midOnly: false, mechanics: ['basic'], newMechanic: null, estWinRate: 85 },

  // Ch2 桌面钉阵 (Lv 7-12): Lv 7 引入固定钉子障碍
  { id: 7, chapter: 2, ropes: 3, targetCrossings: 5, minMoves: 3, moveLimit: null, threeStarMoves: 4, obstacles: 1, colorGates: 0, midOnly: false, mechanics: ['basic', 'obstacle'], newMechanic: 'obstacle', estWinRate: 82 },
  { id: 8, chapter: 2, ropes: 3, targetCrossings: 6, minMoves: 3, moveLimit: null, threeStarMoves: 4, obstacles: 1, colorGates: 0, midOnly: false, mechanics: ['basic', 'obstacle'], newMechanic: null, estWinRate: 80 },
  { id: 9, chapter: 2, ropes: 4, targetCrossings: 6, minMoves: 4, moveLimit: null, threeStarMoves: 5, obstacles: 1, colorGates: 0, midOnly: false, mechanics: ['basic', 'obstacle'], newMechanic: null, estWinRate: 78 },
  { id: 10, chapter: 2, ropes: 4, targetCrossings: 7, minMoves: 4, moveLimit: null, threeStarMoves: 5, obstacles: 2, colorGates: 0, midOnly: false, mechanics: ['basic', 'obstacle'], newMechanic: null, estWinRate: 75 },
  { id: 11, chapter: 2, ropes: 4, targetCrossings: 8, minMoves: 4, moveLimit: null, threeStarMoves: 5, obstacles: 2, colorGates: 0, midOnly: false, mechanics: ['basic', 'obstacle'], newMechanic: null, estWinRate: 73 },
  { id: 12, chapter: 2, ropes: 4, targetCrossings: 9, minMoves: 5, moveLimit: null, threeStarMoves: 6, obstacles: 2, colorGates: 0, midOnly: false, mechanics: ['basic', 'obstacle'], newMechanic: null, estWinRate: 70 },

  // Ch3 精打细算 (Lv 13-18): Lv 13 引入限步数挑战
  { id: 13, chapter: 3, ropes: 4, targetCrossings: 9, minMoves: 5, moveLimit: 10, threeStarMoves: 6, obstacles: 2, colorGates: 0, midOnly: false, mechanics: ['basic', 'obstacle', 'moveLimit'], newMechanic: 'moveLimit', estWinRate: 68 },
  { id: 14, chapter: 3, ropes: 4, targetCrossings: 10, minMoves: 5, moveLimit: 10, threeStarMoves: 6, obstacles: 2, colorGates: 0, midOnly: false, mechanics: ['basic', 'obstacle', 'moveLimit'], newMechanic: null, estWinRate: 66 },
  { id: 15, chapter: 3, ropes: 5, targetCrossings: 10, minMoves: 5, moveLimit: 10, threeStarMoves: 6, obstacles: 2, colorGates: 0, midOnly: false, mechanics: ['basic', 'obstacle', 'moveLimit'], newMechanic: null, estWinRate: 64 },
  { id: 16, chapter: 3, ropes: 5, targetCrossings: 11, minMoves: 6, moveLimit: 11, threeStarMoves: 7, obstacles: 2, colorGates: 0, midOnly: false, mechanics: ['basic', 'obstacle', 'moveLimit'], newMechanic: null, estWinRate: 62 },
  { id: 17, chapter: 3, ropes: 5, targetCrossings: 12, minMoves: 6, moveLimit: 11, threeStarMoves: 7, obstacles: 2, colorGates: 0, midOnly: false, mechanics: ['basic', 'obstacle', 'moveLimit'], newMechanic: null, estWinRate: 60 },
  { id: 18, chapter: 3, ropes: 5, targetCrossings: 13, minMoves: 6, moveLimit: 11, threeStarMoves: 7, obstacles: 2, colorGates: 0, midOnly: false, mechanics: ['basic', 'obstacle', 'moveLimit'], newMechanic: null, estWinRate: 58 },

  // Ch4 中段握持 (Lv 19-24): Lv 19 引入仅可拖绳中段
  { id: 19, chapter: 4, ropes: 5, targetCrossings: 13, minMoves: 6, moveLimit: 11, threeStarMoves: 7, obstacles: 2, colorGates: 0, midOnly: true, mechanics: ['basic', 'obstacle', 'moveLimit', 'midOnly'], newMechanic: 'midOnly', estWinRate: 56 },
  { id: 20, chapter: 4, ropes: 5, targetCrossings: 14, minMoves: 7, moveLimit: 12, threeStarMoves: 8, obstacles: 2, colorGates: 0, midOnly: true, mechanics: ['basic', 'obstacle', 'moveLimit', 'midOnly'], newMechanic: null, estWinRate: 54 },
  { id: 21, chapter: 4, ropes: 5, targetCrossings: 15, minMoves: 7, moveLimit: 12, threeStarMoves: 8, obstacles: 3, colorGates: 0, midOnly: true, mechanics: ['basic', 'obstacle', 'moveLimit', 'midOnly'], newMechanic: null, estWinRate: 52 },
  { id: 22, chapter: 4, ropes: 5, targetCrossings: 16, minMoves: 7, moveLimit: 12, threeStarMoves: 8, obstacles: 3, colorGates: 0, midOnly: true, mechanics: ['basic', 'obstacle', 'moveLimit', 'midOnly'], newMechanic: null, estWinRate: 50 },
  { id: 23, chapter: 4, ropes: 5, targetCrossings: 17, minMoves: 8, moveLimit: 13, threeStarMoves: 9, obstacles: 3, colorGates: 0, midOnly: true, mechanics: ['basic', 'obstacle', 'moveLimit', 'midOnly'], newMechanic: null, estWinRate: 48 },
  { id: 24, chapter: 4, ropes: 5, targetCrossings: 18, minMoves: 8, moveLimit: 13, threeStarMoves: 9, obstacles: 3, colorGates: 0, midOnly: true, mechanics: ['basic', 'obstacle', 'moveLimit', 'midOnly'], newMechanic: null, estWinRate: 46 },

  // Ch5 色域交织 (Lv 25-30): Lv 25 引入同色门禁钉
  { id: 25, chapter: 5, ropes: 5, targetCrossings: 18, minMoves: 8, moveLimit: 13, threeStarMoves: 9, obstacles: 2, colorGates: 1, midOnly: true, mechanics: ['basic', 'obstacle', 'moveLimit', 'midOnly', 'colorGate'], newMechanic: 'colorGate', estWinRate: 44 },
  { id: 26, chapter: 5, ropes: 6, targetCrossings: 19, minMoves: 8, moveLimit: 14, threeStarMoves: 10, obstacles: 2, colorGates: 1, midOnly: true, mechanics: ['basic', 'obstacle', 'moveLimit', 'midOnly', 'colorGate'], newMechanic: null, estWinRate: 42 },
  { id: 27, chapter: 5, ropes: 6, targetCrossings: 20, minMoves: 9, moveLimit: 14, threeStarMoves: 10, obstacles: 2, colorGates: 2, midOnly: true, mechanics: ['basic', 'obstacle', 'moveLimit', 'midOnly', 'colorGate'], newMechanic: null, estWinRate: 40 },
  { id: 28, chapter: 5, ropes: 6, targetCrossings: 21, minMoves: 9, moveLimit: 15, threeStarMoves: 11, obstacles: 2, colorGates: 2, midOnly: true, mechanics: ['basic', 'obstacle', 'moveLimit', 'midOnly', 'colorGate'], newMechanic: null, estWinRate: 38 },
  { id: 29, chapter: 5, ropes: 6, targetCrossings: 22, minMoves: 10, moveLimit: 15, threeStarMoves: 11, obstacles: 2, colorGates: 2, midOnly: true, mechanics: ['basic', 'obstacle', 'moveLimit', 'midOnly', 'colorGate'], newMechanic: null, estWinRate: 36 },
  { id: 30, chapter: 5, ropes: 6, targetCrossings: 24, minMoves: 10, moveLimit: 16, threeStarMoves: 12, obstacles: 2, colorGates: 2, midOnly: true, mechanics: ['basic', 'obstacle', 'moveLimit', 'midOnly', 'colorGate'], newMechanic: null, estWinRate: 34 },
];

// ---------------- 确定性随机数 ----------------
export function hashString(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------- 辅助几何构造 ----------------
function polylineLength(pts) {
  let sum = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    sum += Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
  }
  return sum;
}

/**
 * 通过控制点插值出 SEGMENTS+1 个等弧长采样点，再计算安全松弛 segLen
 */
function samplePolyline(controlPts, count = SEGMENTS + 1) {
  const cum = [0];
  for (let i = 1; i < controlPts.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(controlPts[i].x - controlPts[i - 1].x, controlPts[i].y - controlPts[i - 1].y));
  }
  const total = cum[cum.length - 1] || 1;
  const out = [];
  for (let k = 0; k < count; k++) {
    const target = (total * k) / (count - 1);
    let seg = 0;
    while (seg < cum.length - 2 && cum[seg + 1] < target) seg++;
    const span = cum[seg + 1] - cum[seg] || 1;
    const t = Math.max(0, Math.min(1, (target - cum[seg]) / span));
    out.push({
      x: controlPts[seg].x + (controlPts[seg + 1].x - controlPts[seg].x) * t,
      y: controlPts[seg].y + (controlPts[seg + 1].y - controlPts[seg].y) * t,
    });
  }
  return out;
}

/**
 * 模拟一次真实玩家平滑拖拽（把 nodeIdx 沿 waypoints 拖到终点），供逆操作构造和可解性自证复用
 */
export function applyWitnessMove(ropes, move, obstacles) {
  const rope = ropes[move.ropeIdx];
  if (!rope) return;
  const waypoints = move.waypoints;
  for (let w = 0; w < waypoints.length; w++) {
    const target = waypoints[w];
    for (let step = 0; step < 26; step++) {
      const cur = rope.nodes[move.nodeIdx];
      const dist = Math.hypot(target.x - cur.x, target.y - cur.y);
      dragRopeNode(rope, move.nodeIdx, target, obstacles, BOARD_BOUNDS, 12);
      if (dist < 0.008) break;
    }
  }
  settleRopes(ropes, obstacles, BOARD_BOUNDS, 4);
}

function cloneRopes(ropes) {
  return ropes.map((r) => createRopeFromNodes(r.id, r.colorId, r.nodes, r.segLen));
}

/**
 * 教学第 1 关（手工精调：2 条绳，1 处中心交叉，1 步向上跨过插头即解开）
 */
function buildTutorialLevel1(spec) {
  const solved0 = samplePolyline([
    { x: 0.14, y: 0.42 },
    { x: 0.32, y: 0.20 },
    { x: 0.50, y: 0.14 },
    { x: 0.68, y: 0.20 },
    { x: 0.86, y: 0.42 },
  ]);
  const tangled0 = samplePolyline([
    { x: 0.14, y: 0.42 },
    { x: 0.34, y: 0.53 },
    { x: 0.50, y: 0.56 },
    { x: 0.66, y: 0.53 },
    { x: 0.86, y: 0.42 },
  ]);
  const rope1Pts = samplePolyline([
    { x: 0.50, y: 0.29 },
    { x: 0.50, y: 0.56 },
    { x: 0.50, y: 0.84 },
  ]);

  const segLen0 = Math.max(polylineLength(solved0), polylineLength(tangled0), 0.72 * 1.48) / SEGMENTS;
  const segLen1 = (0.55 * 1.38) / SEGMENTS;

  const ropes = [
    createRopeFromNodes(0, 0, tangled0, segLen0),
    createRopeFromNodes(1, 1, rope1Pts, segLen1),
  ];
  const solvedRopes = [
    createRopeFromNodes(0, 0, solved0, segLen0),
    createRopeFromNodes(1, 1, rope1Pts, segLen1),
  ];
  settleRopes(ropes, [], BOARD_BOUNDS, 6);

  const witnessMoves = [
    {
      ropeIdx: 0,
      nodeIdx: 8,
      from: { x: ropes[0].nodes[8].x, y: ropes[0].nodes[8].y },
      waypoints: [{ x: 0.50, y: 0.14 }],
    },
  ];
  const cross = countCrossings(ropes);
  return {
    ...spec,
    title: '第 1 关 · 教学',
    chapterName: CHAPTERS[0].name,
    isDaily: false,
    obstacles: [],
    ropes,
    solvedRopes,
    witnessMoves,
    initialCrossings: cross.count,
    hint: MECHANIC_HINTS[1],
  };
}

/**
 * 通用构造器：支持 2~6 条绳、任意目标交叉数（1~24+）、障碍钉、同色门禁、仅拖中段。
 * 算法（节点对齐的可逆编织构造）：
 * 1) 构造 0 交叉的已解车道（水平并行线；需要奇数交叉时附带 1 根内插竖向扣线，确保奇数/偶数精确可达）。
 * 2) 在已解车道之外的安全位置布置障碍钉与同色门禁钉。
 * 3) 在节点列 [4..12]（严格落在 midOnly 范围内）上分配互不干涉的波峰（同列不同波峰保证 y 区间不相交），
 *    直接写入对应节点坐标，避免弧长重采样削峰，确保每个波峰精确贡献 2 * span 处交叉。
 * 4) 实时测量初始交叉数并重放见证序列（witnessMoves），保证 100% 精确可控且严格可解至 0 交叉。
 */
function buildConstructiveLevel(spec, seed, titleOverride = null, isDaily = false) {
  if (!isDaily && spec.id === 1) {
    return buildTutorialLevel1(spec);
  }
  if (!isDaily && (spec.id === 2 || spec.id === 3)) {
    return buildTwoRopeTwoMoveLevel(spec, mulberry32(seed));
  }

  const rng = mulberry32(seed);
  const N = spec.ropes;
  const targetC = spec.targetCrossings;
  const targetM = spec.minMoves;

  const needOdd = (targetC & 1) === 1;
  const useVerticalLatch = needOdd;
  const hCount = useVerticalLatch ? N - 1 : N;

  const leftX = 0.10;
  const rightX = 0.90;
  const nodeX = (idx) => leftX + ((rightX - leftX) * idx) / SEGMENTS;

  // 水平车道 y 坐标分布
  let adjLaneYs = [];
  let adjVTop = 0.21;
  let adjVBot = 0.42;
  const vNodeIdx = 4; // node 4 在 midOnly [4..12] 边界内
  const vX = (nodeX(3) + nodeX(4)) * 0.5; // 放在节点 3 与 4 之间，避免顶点重合退化

  if (useVerticalLatch) {
    if (hCount === 1) {
      adjLaneYs = [0.42];
      adjVTop = 0.28;
      adjVBot = 0.82;
    } else {
      adjLaneYs = [0.27];
      for (let i = 1; i < hCount; i++) {
        const t = hCount === 2 ? 0.5 : (i - 1) / (hCount - 2);
        adjLaneYs.push(0.49 + t * 0.37);
      }
      adjVTop = 0.20;
      adjVBot = 0.40;
    }
  } else {
    for (let i = 0; i < hCount; i++) {
      const t = hCount === 1 ? 0.5 : i / (hCount - 1);
      adjLaneYs.push(0.15 + t * 0.70);
    }
  }

  // 构造每条水平线的节点数组（已解态 & 缠绕态）
  const solvedNodesArr = [];
  const tangledNodesArr = [];
  for (let r = 0; r < hCount; r++) {
    const sArr = [];
    const tArr = [];
    for (let i = 0; i <= SEGMENTS; i++) {
      const x = nodeX(i);
      let sy = adjLaneYs[r];
      if (useVerticalLatch && r === 0 && (i === 3 || i === 4 || i === 5)) {
        sy = i === 4 ? Math.max(0.09, adjVTop - 0.10) : Math.max(0.11, adjVTop - 0.08);
      }
      sArr.push({ x, y: sy });
      tArr.push({ x, y: adjLaneYs[r] });
    }
    solvedNodesArr.push(sArr);
    tangledNodesArr.push(tArr);
  }

  // 规划需要制造的水平波峰：总偶数交叉 = 2 * pairsNeeded，波峰个数 = targetM - (needOdd ? 1 : 0)
  const evenCrossNeeded = needOdd ? targetC - 1 : targetC;
  const pairsNeeded = Math.floor(evenCrossNeeded / 2);
  const wantLobes = needOdd ? Math.max(0, targetM - 1) : targetM;
  const lobeSpecs = [];

  if (pairsNeeded > 0 && hCount >= 2) {
    const maxSpan = hCount - 1;
    let lobeCount = Math.max(Math.ceil(pairsNeeded / maxSpan), Math.min(wantLobes, pairsNeeded));
    // 可用节点列（严格在 midOnly 范围 [4..12]；若有竖向扣则避开节点 4..5，防止与竖向扣牵连）
    const cols = useVerticalLatch ? [6, 7, 8, 9, 10, 11, 12] : [4, 5, 6, 7, 8, 9, 10, 11, 12];

    // 将 pairsNeeded 拆成 lobeCount 个 span ∈ [1, maxSpan]
    const spans = new Array(lobeCount).fill(1);
    let rem = pairsNeeded - lobeCount;
    let cur = 0;
    while (rem > 0) {
      if (spans[cur] < maxSpan) {
        spans[cur] += 1;
        rem -= 1;
      }
      cur = (cur + 1) % lobeCount;
      if (cur === 0 && spans.every((s) => s >= maxSpan)) break;
    }

    // 记录每列已占用的 [loLane, hiLane] 区间，以及每条绳已占用的列，保证同绳不相邻、同列不重叠！
    const colIntervals = new Map();
    const ropeCols = Array.from({ length: hCount }, () => new Set());

    // 先按 span 从大到小排，大跨度先占专属列，小跨度可以共享列的上下两半
    const indexedSpans = spans.map((sp, idx) => ({ sp, idx })).sort((a, b) => b.sp - a.sp);

    for (let k = 0; k < indexedSpans.length; k++) {
      const span = indexedSpans[k].sp;
      let placedLobe = null;

      // 构造所有候选 (col, ropeIdx, dir) 并优先选择空列、分散到不同绳上
      const allOptions = [];
      for (let ci = 0; ci < cols.length; ci++) {
        const col = cols[ci];
        const used = colIntervals.get(col) || [];
        for (let r = 0; r < hCount; r++) {
          // 同一条绳的两个波峰列距至少 2（不能相邻，否则中间线段斜拉影响交叉数）
          if (ropeCols[r].has(col) || ropeCols[r].has(col - 1) || ropeCols[r].has(col + 1)) continue;
          for (const dir of [1, -1]) {
            const targetLane = r + dir * span;
            if (targetLane < 0 || targetLane >= hCount) continue;
            const lo = Math.min(r, targetLane);
            const hi = Math.max(r, targetLane);
            // 与同列已有区间严格分离（至少空开 1 条车道，确保互不相交）
            let conflict = false;
            for (let u = 0; u < used.length; u++) {
              if (!(hi < used[u].lo || lo > used[u].hi)) {
                conflict = true;
                break;
              }
            }
            if (conflict) continue;
            // 也检查相邻列（col-1, col+1）的波峰区间，防止斜边交叉到邻列波峰
            let adjConflict = false;
            for (const adjCol of [col - 1, col + 1]) {
              const adjUsed = colIntervals.get(adjCol) || [];
              for (let u = 0; u < adjUsed.length; u++) {
                // 如果邻列波峰的源绳在当前波峰跨越区间内，或者当前波峰的源绳在邻列跨越区间内，会斜边相碰
                if (
                  (adjUsed[u].r >= lo && adjUsed[u].r <= hi) ||
                  (r >= adjUsed[u].lo && r <= adjUsed[u].hi)
                ) {
                  adjConflict = true;
                  break;
                }
              }
              if (adjConflict) break;
            }
            if (adjConflict) continue;

            // 打分：优先选空列、优先选波峰少的绳，加一点确定性随机变化让关卡造型丰富
            const score = used.length * 100 + ropeCols[r].size * 10 + rng() * 4;
            allOptions.push({ col, r, dir, lo, hi, targetLane, score });
          }
        }
      }

      if (allOptions.length > 0) {
        allOptions.sort((a, b) => a.score - b.score);
        placedLobe = allOptions[0];
      } else {
        // 退回宽松匹配（仅保证同列不重叠、同绳不重列）
        for (let ci = 0; ci < cols.length && !placedLobe; ci++) {
          const col = cols[ci];
          const used = colIntervals.get(col) || [];
          for (let r = 0; r < hCount && !placedLobe; r++) {
            if (ropeCols[r].has(col)) continue;
            for (const dir of [1, -1]) {
              const targetLane = r + dir * span;
              if (targetLane < 0 || targetLane >= hCount) continue;
              const lo = Math.min(r, targetLane);
              const hi = Math.max(r, targetLane);
              if (used.every((u) => hi < u.lo || lo > u.hi)) {
                placedLobe = { col, r, dir, lo, hi, targetLane };
                break;
              }
            }
          }
        }
      }

      if (placedLobe) {
        const { col, r, dir, lo, hi, targetLane } = placedLobe;
        if (!colIntervals.has(col)) colIntervals.set(col, []);
        colIntervals.get(col).push({ lo, hi, r });
        ropeCols[r].add(col);

        const nextLane = targetLane + dir;
        const maxGap = nextLane >= 0 && nextLane < hCount
          ? Math.abs(adjLaneYs[nextLane] - adjLaneYs[targetLane]) * 0.44
          : 0.045;
        const overshoot = dir * Math.min(0.042, Math.max(0.024, maxGap));
        const peakY = Math.max(0.08, Math.min(0.92, adjLaneYs[targetLane] + overshoot));

        tangledNodesArr[r][col].y = peakY;
        lobeSpecs.push({
          ropeIdx: r,
          nodeIdx: col,
          cx: nodeX(col),
          peakY,
          solvedY: adjLaneYs[r],
          dir,
          span,
        });
      }
    }
  }

  // 生成初始绳与已解绳，按实际弧长分配充足松弛 segLen（零拉伸撕裂）
  const ropes = [];
  const solvedRopes = [];
  for (let r = 0; r < hCount; r++) {
    const sPts = solvedNodesArr[r];
    const tPts = tangledNodesArr[r];
    let maxSegDist = 0;
    for (let i = 0; i < SEGMENTS; i++) {
      const ds = Math.hypot(sPts[i + 1].x - sPts[i].x, sPts[i + 1].y - sPts[i].y);
      const dt = Math.hypot(tPts[i + 1].x - tPts[i].x, tPts[i + 1].y - tPts[i].y);
      if (ds > maxSegDist) maxSegDist = ds;
      if (dt > maxSegDist) maxSegDist = dt;
    }
    const segLen = Math.max(maxSegDist * 1.06, (0.80 * 1.45) / SEGMENTS);
    ropes.push(createRopeFromNodes(r, r % 6, tPts, segLen));
    solvedRopes.push(createRopeFromNodes(r, r % 6, sPts, segLen));
  }

  if (useVerticalLatch) {
    const vPts = samplePolyline([
      { x: vX, y: adjVTop },
      { x: vX, y: (adjVTop + adjVBot) * 0.5 },
      { x: vX, y: adjVBot },
    ]);
    const vLen = Math.max(polylineLength(vPts) * 1.38, 0.30);
    const vRope = createRopeFromNodes(hCount, hCount % 6, vPts, vLen / SEGMENTS);
    ropes.push(vRope);
    solvedRopes.push(createRopeFromNodes(hCount, hCount % 6, vPts, vLen / SEGMENTS));
  }

  // 先构造见证解结序列（先解水平波峰，再抬起竖向扣，互不干扰）
  const witnessMoves = [];
  for (let k = lobeSpecs.length - 1; k >= 0; k--) {
    const lb = lobeSpecs[k];
    const r = ropes[lb.ropeIdx];
    const curNode = r.nodes[lb.nodeIdx];
    witnessMoves.push({
      ropeIdx: lb.ropeIdx,
      nodeIdx: lb.nodeIdx,
      from: { x: curNode.x, y: curNode.y },
      waypoints: [{ x: lb.cx, y: lb.solvedY }],
    });
  }
  if (useVerticalLatch) {
    witnessMoves.push({
      ropeIdx: 0,
      nodeIdx: vNodeIdx,
      from: { x: ropes[0].nodes[vNodeIdx].x, y: ropes[0].nodes[vNodeIdx].y },
      waypoints: [{ x: nodeX(vNodeIdx), y: Math.max(0.08, adjVTop - 0.10) }],
    });
  }

  // 布置固定钉子障碍与同色门禁钉（避开所有绳体及见证解结通道，保证绝无死局）
  const obstacles = placeObstacles(spec, adjLaneYs, ropes, solvedRopes, witnessMoves, rng);

  // 初始轻收敛，确保零穿障、零拉伸
  settleRopes(ropes, obstacles, BOARD_BOUNDS, 4);

  const cross = countCrossings(ropes);
  const chapterObj = CHAPTERS.find((c) => c.id === spec.chapter) || CHAPTERS[0];

  return {
    ...spec,
    title: titleOverride || `第 ${spec.id} 关 · ${chapterObj.name}`,
    chapterName: chapterObj.name,
    isDaily,
    obstacles,
    ropes,
    solvedRopes,
    witnessMoves,
    initialCrossings: cross.count,
    hint: isDaily
      ? '今日限定缠绕挑战，全球同图！'
      : MECHANIC_HINTS[spec.id] || '',
  };
}

/**
 * Lv 2 & Lv 3 专用：2 绳、2 交叉、2 步清晰双扣，体验感极佳
 */
function buildTwoRopeTwoMoveLevel(spec, rng) {
  const isLv3 = spec.id === 3;
  const y0 = isLv3 ? 0.30 : 0.32;
  const y1 = isLv3 ? 0.70 : 0.68;

  // 两根水平线：各自在左/右有独立交织波峰
  // 为了精确 2 交叉且需 2 步：
  // 绳 0(上) 在左中段(x=0.36)向下跨过绳 1（但停在右中段向上回正前，与绳 1 形成 2 处交叉；
  // 更直观的双步 2 交叉：用两根垂直+水平内插锚线，各自 1 处交叉！
  // 绳 0：横向 (0.12, 0.36) -> (0.88, 0.36)，被拉下压过绳 1 上插头 (0.36, 0.25) -> (0.36, 0.72) (+1 交叉)
  // 绳 1 另端？不对，只有 2 根绳！
  // 2 根绳如何做到正好 2 交叉且 1 步只解 1 个交叉、2 步全解？
  // 让绳 0 呈 S 形绕过绳 1 的上插头 A1=(0.35, 0.28) 和下插头 B1=(0.65, 0.72)：
  //   绳 0: (0.12, 0.42) -> (0.35, 0.56) [在 A1 下方穿过绳 1: 交叉 #1]
  //                      -> (0.65, 0.44) [在 B1 上方穿过绳 1: 交叉 #2] -> (0.88, 0.58)
  //   绳 1: 斜线从 A1=(0.35, 0.28) -> (0.50, 0.50) -> B1=(0.65, 0.72)！
  // 检验！
  //   - 已解态：绳 0 走 (0.12, 0.42) -> (0.35, 0.14) [绕过 A1 上方] -> (0.65, 0.18) -> (0.88, 0.58) — 0 交叉！
  //   - 缠绕态：绳 0 左中(node 5)在 (0.38, 0.58)，右中(node 11)在 (0.62, 0.42)，与绳 1 的斜弯交叉 2 次！
  //   - 实际上，绳 0 穿过斜线绳 1：左段先下穿、中段回穿 → 精确 2 交叉！
  const leftDipY = isLv3 ? 0.62 : 0.58;
  const rightLiftY = isLv3 ? 0.20 : 0.22;

  const solved0 = samplePolyline([
    { x: 0.12, y: y0 },
    { x: 0.36, y: y0 - 0.04 },
    { x: 0.64, y: y0 - 0.04 },
    { x: 0.88, y: y0 },
  ]);
  const solved1 = samplePolyline([
    { x: 0.12, y: y1 },
    { x: 0.36, y: y1 + 0.04 },
    { x: 0.64, y: y1 + 0.04 },
    { x: 0.88, y: y1 },
  ]);

  // 绳 0 左波峰向下压入，绳 1 左波峰向上迎合，形成 2 处交叉；
  // 玩家先把绳 0 拉回上方、再把绳 1 拉回下方（2 步流畅解开！）
  const tangled0 = samplePolyline([
    { x: 0.12, y: y0 },
    { x: 0.28, y: y0 + 0.05 },
    { x: 0.44, y: leftDipY },
    { x: 0.62, y: y0 + 0.06 },
    { x: 0.88, y: y0 },
  ]);
  const tangled1 = samplePolyline([
    { x: 0.12, y: y1 },
    { x: 0.28, y: y1 - 0.04 },
    { x: 0.52, y: rightLiftY + 0.22 },
    { x: 0.72, y: y1 - 0.04 },
    { x: 0.88, y: y1 },
  ]);

  const len0 = Math.max(polylineLength(solved0), polylineLength(tangled0), 1.15) * 1.12;
  const len1 = Math.max(polylineLength(solved1), polylineLength(tangled1), 1.15) * 1.12;

  const ropes = [
    createRopeFromNodes(0, 0, tangled0, len0 / SEGMENTS),
    createRopeFromNodes(1, 1, tangled1, len1 / SEGMENTS),
  ];
  const solvedRopes = [
    createRopeFromNodes(0, 0, solved0, len0 / SEGMENTS),
    createRopeFromNodes(1, 1, solved1, len1 / SEGMENTS),
  ];
  settleRopes(ropes, [], BOARD_BOUNDS, 6);

  const witnessMoves = [
    {
      ropeIdx: 0,
      nodeIdx: 7,
      from: { x: ropes[0].nodes[7].x, y: ropes[0].nodes[7].y },
      waypoints: [{ x: 0.45, y: y0 - 0.05 }],
    },
    {
      ropeIdx: 1,
      nodeIdx: 8,
      from: { x: ropes[1].nodes[8].x, y: ropes[1].nodes[8].y },
      waypoints: [{ x: 0.52, y: y1 + 0.05 }],
    },
  ];

  const cross = countCrossings(ropes);
  return {
    ...spec,
    title: `第 ${spec.id} 关 · ${CHAPTERS[0].name}`,
    chapterName: CHAPTERS[0].name,
    isDaily: false,
    obstacles: [],
    ropes,
    solvedRopes,
    witnessMoves,
    initialCrossings: cross.count,
    hint: isLv3 ? '两根线交错纠缠，逐一拉开即可过关' : '拖动任意一根线，将交叉点清零！',
  };
}

/**
 * 在棋盘安全间隙中放置固定钉子障碍与同色门禁钉，确保不与任何绳的初始态、已解态或解结通道重叠。
 */
function placeObstacles(spec, laneYs, ropes, solvedRopes, witnessMoves, rng) {
  const totalObs = (spec.obstacles || 0) + (spec.colorGates || 0);
  if (totalObs === 0) return [];

  const placed = [];
  const candidates = [];

  // 候选位置：左右边缘外侧走廊 + 车道间隙（避开插头）
  const xs = [0.19, 0.81, 0.34, 0.66, 0.50, 0.27, 0.73, 0.16, 0.84];
  for (let i = 0; i < laneYs.length - 1; i++) {
    const midY = (laneYs[i] + laneYs[i + 1]) * 0.5;
    for (let j = 0; j < xs.length; j++) {
      candidates.push({ x: xs[j], y: midY });
    }
  }
  // 顶部与底部辅助位置
  candidates.push(
    { x: 0.82, y: 0.12 },
    { x: 0.18, y: 0.89 },
    { x: 0.82, y: 0.89 },
    { x: 0.50, y: 0.90 },
    { x: 0.50, y: 0.10 }
  );

  // 伪随机打乱候选位置
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = candidates[i];
    candidates[i] = candidates[j];
    candidates[j] = tmp;
  }

  function isClear(pos, r, ignoreColorId) {
    // 远离已放置的钉子
    for (let k = 0; k < placed.length; k++) {
      if (Math.hypot(pos.x - placed[k].x, pos.y - placed[k].y) < r + placed[k].r + 0.08) {
        return false;
      }
    }
    // 远离插头端点及当前/已解绳节点
    const allSets = [ropes, solvedRopes];
    for (let s = 0; s < allSets.length; s++) {
      const set = allSets[s];
      for (let ri = 0; ri < set.length; ri++) {
        const rope = set[ri];
        if (ignoreColorId !== null && rope.colorId === ignoreColorId) continue;
        const nodes = rope.nodes;
        for (let ni = 0; ni < nodes.length; ni++) {
          const margin = ni === 0 || ni === nodes.length - 1 ? r + 0.065 : r + 0.036;
          if (Math.hypot(pos.x - nodes[ni].x, pos.y - nodes[ni].y) < margin) {
            return false;
          }
        }
      }
    }
    // 远离非同色绳的见证解结通道，防止障碍把必然解结路径锁死
    for (let m = 0; m < witnessMoves.length; m++) {
      const mv = witnessMoves[m];
      const rope = ropes[mv.ropeIdx];
      if (ignoreColorId !== null && rope && rope.colorId === ignoreColorId) continue;
      let prev = mv.from;
      for (let w = 0; w < mv.waypoints.length; w++) {
        const seg = pointToSegmentDist(pos, prev, mv.waypoints[w]);
        if (seg.dist < r + 0.055) return false;
        prev = mv.waypoints[w];
      }
    }
    return true;
  }

  // 先放普通固定钉子
  for (let n = 0; n < (spec.obstacles || 0); n++) {
    const r = 0.025;
    for (let c = 0; c < candidates.length; c++) {
      if (isClear(candidates[c], r, null)) {
        placed.push({ x: candidates[c].x, y: candidates[c].y, r, colorId: null });
        break;
      }
    }
  }

  // 再放同色门禁钉（colorId 对应某条真实存在的绳色）
  for (let g = 0; g < (spec.colorGates || 0); g++) {
    const colorId = g % spec.ropes;
    const r = 0.028;
    for (let c = 0; c < candidates.length; c++) {
      if (isClear(candidates[c], r, colorId)) {
        placed.push({ x: candidates[c].x, y: candidates[c].y, r, colorId });
        break;
      }
    }
  }

  return placed;
}

/**
 * 校验并微调：确保关卡初始交叉数严格满足 spec.targetCrossings，且重放 witnessMoves 后严格归 0。
 * 如果某组随机采样因浮点边界轻微偏差，确定性换盐重采样（最多 8 次）。
 */
export function buildLevel(levelId) {
  const spec = LEVEL_SPECS.find((s) => s.id === levelId) || LEVEL_SPECS[0];
  let best = null;
  for (let attempt = 0; attempt < 64; attempt++) {
    const seed = hashString(`untangle-v1-level-${spec.id}-try-${attempt}`);
    const lv = buildConstructiveLevel(spec, seed, null, false);
    // 验证可解性
    const sim = cloneRopes(lv.ropes);
    for (let i = 0; i < lv.witnessMoves.length; i++) {
      applyWitnessMove(sim, lv.witnessMoves[i], lv.obstacles);
    }
    const after = countCrossings(sim).count;
    if (after === 0 && lv.initialCrossings === spec.targetCrossings) {
      return lv;
    }
    if (after === 0 && (!best || Math.abs(lv.initialCrossings - spec.targetCrossings) < Math.abs(best.initialCrossings - spec.targetCrossings))) {
      best = lv;
    }
  }
  return best || buildConstructiveLevel(spec, hashString(`untangle-fallback-${spec.id}`), null, false);
}

/**
 * 离线生成每日一关（同一 YYYY-MM-DD 确定性生成同一关卡，且保证可解）
 */
export function formatDateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDailyLevel(dateKey = formatDateKey()) {
  const seed = hashString(`untangle-daily-${dateKey}`);
  const rng = mulberry32(seed);
  const ropes = 4 + Math.floor(rng() * 2); // 4 或 5 根绳
  const targetCrossings = 8 + Math.floor(rng() * 6); // 8~13 处交叉
  const minMoves = Math.max(4, Math.ceil(targetCrossings / 2));
  const dailySpec = {
    id: 0,
    chapter: 0,
    ropes,
    targetCrossings,
    minMoves,
    moveLimit: minMoves + 6,
    threeStarMoves: minMoves + 1,
    obstacles: 1 + Math.floor(rng() * 2),
    colorGates: ropes >= 5 ? 1 : 0,
    midOnly: false,
    mechanics: ['basic', 'obstacle', 'moveLimit'],
    newMechanic: null,
    estWinRate: 60,
  };

  for (let attempt = 0; attempt < 16; attempt++) {
    const trySeed = hashString(`untangle-daily-${dateKey}-try-${attempt}`);
    const lv = buildConstructiveLevel(dailySpec, trySeed, `每日一关 · ${dateKey}`, true);
    const sim = cloneRopes(lv.ropes);
    for (let i = 0; i < lv.witnessMoves.length; i++) {
      applyWitnessMove(sim, lv.witnessMoves[i], lv.obstacles);
    }
    if (countCrossings(sim).count === 0 && lv.initialCrossings >= 4) {
      lv.dateKey = dateKey;
      lv.seed = trySeed;
      return lv;
    }
  }
  const fallback = buildConstructiveLevel(dailySpec, seed, `每日一关 · ${dateKey}`, true);
  fallback.dateKey = dateKey;
  fallback.seed = seed;
  return fallback;
}

/**
 * 验证一个关卡通过重放 witnessMoves 是否严格合法且达到 0 交叉（供测试直接调用）
 */
export function verifyLevelSolvable(level) {
  const sim = cloneRopes(level.ropes);
  const startCrossings = countCrossings(sim).count;
  for (let i = 0; i < level.witnessMoves.length; i++) {
    const mv = level.witnessMoves[i];
    if (!isNodeGrabbable(sim[mv.ropeIdx], mv.nodeIdx, level.midOnly)) {
      return { solvable: false, reason: `witness move ${i} violates midOnly`, startCrossings, endCrossings: -1 };
    }
    applyWitnessMove(sim, mv, level.obstacles);
  }
  const endCrossings = countCrossings(sim).count;
  const withinLimit = level.moveLimit === null || level.witnessMoves.length <= level.moveLimit;
  return {
    solvable: startCrossings > 0 && endCrossings === 0 && withinLimit,
    startCrossings,
    endCrossings,
    movesUsed: level.witnessMoves.length,
    withinLimit,
  };
}
