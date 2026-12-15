// 32 curated levels + offline deterministic Daily Challenge + physics-verified solvability

import {
  BOARD_W,
  BOARD_H,
  BOARD_PAD,
  ROPE_SEGMENTS,
  PEG_DEFAULT_RADIUS,
  PEG_CLEARANCE,
} from './constants.js';
import { createRng, hashString, formatLocalDateKey } from './rng.js';
import { dist, countCrossings, pointToSegment } from './geometry.js';
import {
  createRope,
  cloneRopes,
  dragRopeNode,
  settleRope,
  isNodeGrabbable,
  getMidGripRange,
} from './physics.js';

export const LEVEL_SPECS = [
  // Chapter 1: 初遇绕线 (Levels 1-6)
  { id: 1, chapter: 1, name: '第一缕线', ropeCount: 2, targetCrossings: 2, minMoves: 1, moveLimit: null, pegCount: 0, midGripCount: 0, lockedCount: 0, newMechanic: 'tutorial_drag', estimatedWinRate: '99%', hookTrigger: '手势引导 + 秒解首胜 + 彩纸动效' },
  { id: 2, chapter: 1, name: '双向解扣', ropeCount: 2, targetCrossings: 2, minMoves: 2, moveLimit: null, pegCount: 0, midGripCount: 0, lockedCount: 0, newMechanic: null, estimatedWinRate: '97%', hookTrigger: '还差 1 处提示 + 三星首评' },
  { id: 3, chapter: 1, name: '双环相扣', ropeCount: 2, targetCrossings: 4, minMoves: 2, moveLimit: null, pegCount: 0, midGripCount: 0, lockedCount: 0, newMechanic: null, estimatedWinRate: '94%', hookTrigger: '3 连胜火苗 + 解锁「马卡龙软糖」配色' },
  { id: 4, chapter: 1, name: '三线初遇', ropeCount: 3, targetCrossings: 4, minMoves: 3, moveLimit: null, pegCount: 0, midGripCount: 0, lockedCount: 0, newMechanic: 'multi_rope', estimatedWinRate: '92%', hookTrigger: '新机制高亮 + 还差 1 处提示' },
  { id: 5, chapter: 1, name: '彩绳三角', ropeCount: 3, targetCrossings: 6, minMoves: 3, moveLimit: null, pegCount: 0, midGripCount: 0, lockedCount: 0, newMechanic: null, estimatedWinRate: '89%', hookTrigger: '连胜积累 + 三星冲榜' },
  { id: 6, chapter: 1, name: '章节小结', ropeCount: 3, targetCrossings: 6, minMoves: 4, moveLimit: null, pegCount: 0, midGripCount: 0, lockedCount: 0, newMechanic: null, estimatedWinRate: '86%', hookTrigger: 'Ch1 通关成就 + 每日一关推荐' },

  // Chapter 2: 木钉迷阵 (Levels 7-13)
  { id: 7, chapter: 2, name: '绕柱而行', ropeCount: 3, targetCrossings: 6, minMoves: 4, moveLimit: null, pegCount: 1, midGripCount: 0, lockedCount: 0, newMechanic: 'peg', estimatedWinRate: '85%', hookTrigger: '障碍钉光环演示' },
  { id: 8, chapter: 2, name: '独木难支', ropeCount: 3, targetCrossings: 8, minMoves: 4, moveLimit: null, pegCount: 1, midGripCount: 0, lockedCount: 0, newMechanic: null, estimatedWinRate: '82%', hookTrigger: '还差 2/1 处紧张提醒' },
  { id: 9, chapter: 2, name: '四线入局', ropeCount: 4, targetCrossings: 8, minMoves: 5, moveLimit: null, pegCount: 1, midGripCount: 0, lockedCount: 0, newMechanic: null, estimatedWinRate: '80%', hookTrigger: '累计 12★ 解锁「赛博霓虹」配色' },
  { id: 10, chapter: 2, name: '双钉门扉', ropeCount: 4, targetCrossings: 8, minMoves: 5, moveLimit: null, pegCount: 2, midGripCount: 0, lockedCount: 0, newMechanic: null, estimatedWinRate: '78%', hookTrigger: '极速重开冲三星' },
  { id: 11, chapter: 2, name: '交叉穿行', ropeCount: 4, targetCrossings: 10, minMoves: 5, moveLimit: null, pegCount: 2, midGripCount: 0, lockedCount: 0, newMechanic: null, estimatedWinRate: '76%', hookTrigger: '还差 3/2/1 处递进提示' },
  { id: 12, chapter: 2, name: '回廊织影', ropeCount: 4, targetCrossings: 10, minMoves: 6, moveLimit: null, pegCount: 2, midGripCount: 0, lockedCount: 0, newMechanic: null, estimatedWinRate: '74%', hookTrigger: '连胜里程碑' },
  { id: 13, chapter: 2, name: '钉阵终试', ropeCount: 4, targetCrossings: 12, minMoves: 6, moveLimit: null, pegCount: 3, midGripCount: 0, lockedCount: 0, newMechanic: null, estimatedWinRate: '71%', hookTrigger: 'Ch2 通关里程碑' },

  // Chapter 3: 步步精打 (Levels 14-19)
  { id: 14, chapter: 3, name: '精准起步', ropeCount: 4, targetCrossings: 12, minMoves: 6, moveLimit: 13, pegCount: 2, midGripCount: 0, lockedCount: 0, newMechanic: 'move_limit', estimatedWinRate: '75%', hookTrigger: '限步槽高亮演示 + <300ms 一键重开' },
  { id: 15, chapter: 3, name: '节制牵引', ropeCount: 4, targetCrossings: 12, minMoves: 6, moveLimit: 12, pegCount: 2, midGripCount: 0, lockedCount: 0, newMechanic: null, estimatedWinRate: '72%', hookTrigger: '累计 24★ 解锁「京都抹茶」配色' },
  { id: 16, chapter: 3, name: '五彩经纬', ropeCount: 5, targetCrossings: 14, minMoves: 7, moveLimit: 14, pegCount: 2, midGripCount: 0, lockedCount: 0, newMechanic: null, estimatedWinRate: '70%', hookTrigger: '剩余步数 + 还差 1 处双重张力' },
  { id: 17, chapter: 3, name: '错落双钉', ropeCount: 5, targetCrossings: 14, minMoves: 7, moveLimit: 13, pegCount: 2, midGripCount: 0, lockedCount: 0, newMechanic: null, estimatedWinRate: '68%', hookTrigger: '三星重玩动机' },
  { id: 18, chapter: 3, name: '步步为营', ropeCount: 5, targetCrossings: 16, minMoves: 8, moveLimit: 14, pegCount: 2, midGripCount: 0, lockedCount: 0, newMechanic: null, estimatedWinRate: '65%', hookTrigger: '极速重开无弹窗' },
  { id: 19, chapter: 3, name: '精算终局', ropeCount: 5, targetCrossings: 16, minMoves: 8, moveLimit: 14, pegCount: 3, midGripCount: 0, lockedCount: 0, newMechanic: null, estimatedWinRate: '63%', hookTrigger: 'Ch3 通关里程碑' },

  // Chapter 4: 中段牵引 (Levels 20-25)
  { id: 20, chapter: 4, name: '握持中枢', ropeCount: 5, targetCrossings: 16, minMoves: 8, moveLimit: 15, pegCount: 2, midGripCount: 1, lockedCount: 0, newMechanic: 'mid_grip', estimatedWinRate: '66%', hookTrigger: '中段发光套筒演示' },
  { id: 21, chapter: 4, name: '双袖交锋', ropeCount: 5, targetCrossings: 18, minMoves: 9, moveLimit: 16, pegCount: 2, midGripCount: 2, lockedCount: 0, newMechanic: null, estimatedWinRate: '63%', hookTrigger: '还差 2/1 处强反馈' },
  { id: 22, chapter: 4, name: '窄道回旋', ropeCount: 5, targetCrossings: 18, minMoves: 9, moveLimit: 16, pegCount: 3, midGripCount: 2, lockedCount: 0, newMechanic: null, estimatedWinRate: '60%', hookTrigger: '累计 42★ 解锁「落日橘海」配色' },
  { id: 23, chapter: 4, name: '六线华章', ropeCount: 6, targetCrossings: 20, minMoves: 10, moveLimit: 18, pegCount: 2, midGripCount: 2, lockedCount: 0, newMechanic: null, estimatedWinRate: '58%', hookTrigger: '连胜保卫战' },
  { id: 24, chapter: 4, name: '织梭穿针', ropeCount: 6, targetCrossings: 20, minMoves: 10, moveLimit: 17, pegCount: 3, midGripCount: 2, lockedCount: 0, newMechanic: null, estimatedWinRate: '55%', hookTrigger: '三星冲刺' },
  { id: 25, chapter: 4, name: '牵引大师', ropeCount: 6, targetCrossings: 22, minMoves: 11, moveLimit: 18, pegCount: 3, midGripCount: 3, lockedCount: 0, newMechanic: null, estimatedWinRate: '52%', hookTrigger: 'Ch4 通关里程碑' },

  // Chapter 5: 极境解结 (Levels 26-32)
  { id: 26, chapter: 5, name: '铁索横江', ropeCount: 6, targetCrossings: 22, minMoves: 11, moveLimit: 19, pegCount: 2, midGripCount: 1, lockedCount: 1, newMechanic: 'locked_rope', estimatedWinRate: '55%', hookTrigger: '金属铆钉锚定线高亮演示' },
  { id: 27, chapter: 5, name: '绕锚解结', ropeCount: 6, targetCrossings: 24, minMoves: 12, moveLimit: 20, pegCount: 2, midGripCount: 1, lockedCount: 1, newMechanic: null, estimatedWinRate: '51%', hookTrigger: '还差 3/2/1 处递进高亮' },
  { id: 28, chapter: 5, name: '铜钉封喉', ropeCount: 6, targetCrossings: 24, minMoves: 12, moveLimit: 19, pegCount: 3, midGripCount: 2, lockedCount: 1, newMechanic: null, estimatedWinRate: '48%', hookTrigger: '累计 65★ 解锁「鎏金织锦」配色' },
  { id: 29, chapter: 5, name: '七弦合鸣', ropeCount: 7, targetCrossings: 26, minMoves: 13, moveLimit: 22, pegCount: 2, midGripCount: 2, lockedCount: 1, newMechanic: null, estimatedWinRate: '46%', hookTrigger: '高阶 7 绳交织成就感' },
  { id: 30, chapter: 5, name: '千丝万缕', ropeCount: 7, targetCrossings: 26, minMoves: 13, moveLimit: 21, pegCount: 3, midGripCount: 2, lockedCount: 1, newMechanic: null, estimatedWinRate: '44%', hookTrigger: '30 关大关里程碑' },
  { id: 31, chapter: 5, name: '幽径绝艺', ropeCount: 7, targetCrossings: 28, minMoves: 14, moveLimit: 22, pegCount: 3, midGripCount: 2, lockedCount: 1, newMechanic: null, estimatedWinRate: '41%', hookTrigger: '极限步数 + 极速重开' },
  { id: 32, chapter: 5, name: '终极解线', ropeCount: 7, targetCrossings: 30, minMoves: 15, moveLimit: 24, pegCount: 4, midGripCount: 2, lockedCount: 1, newMechanic: null, estimatedWinRate: '38%', hookTrigger: '全通关荣耀 + 满星收集目标' },
];

export const TOTAL_LEVELS = LEVEL_SPECS.length;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function sampleQuadBezier(p0, ctrl, p2, count) {
  const pts = [];
  for (let i = 0; i <= count; i++) {
    const t = i / count;
    const u = 1 - t;
    pts.push({
      x: u * u * p0.x + 2 * u * t * ctrl.x + t * t * p2.x,
      y: u * u * p0.y + 2 * u * t * ctrl.y + t * t * p2.y,
    });
  }
  return pts;
}

function isPointClearOfRopesAndPins(p, ropes, minDist) {
  for (let r = 0; r < ropes.length; r++) {
    const nodes = ropes[r].nodes;
    for (let s = 0; s < nodes.length - 1; s++) {
      if (pointToSegment(p, nodes[s], nodes[s + 1]).dist < minDist) {
        return false;
      }
    }
  }
  return true;
}

function buildSolvedLayout(spec, rng) {
  const cx = BOARD_W * 0.5;
  const cy = BOARD_H * 0.5;
  const rx = 136;
  const ry = 186;
  const ropes = [];
  const homeTargets = [];

  if (spec.ropeCount === 2 && spec.lockedCount === 0) {
    // Iconic vertical two-cord layout for Levels 1-3
    const tilt = spec.id === 1 ? 0 : (spec.id === 2 ? 12 : -14);
    const p0a = { x: 82, y: 122 + tilt };
    const p0b = { x: 82, y: 358 - tilt };
    const h0 = { x: 44, y: 240 };

    const p1a = { x: 278, y: 122 - tilt };
    const p1b = { x: 278, y: 358 + tilt };
    const h1 = { x: 316, y: 240 };

    ropes.push(createRope({
      id: 0,
      colorIndex: 0,
      nodes: sampleQuadBezier(p0a, h0, p0b, ROPE_SEGMENTS),
      segLen: 29,
    }));
    homeTargets.push({ x: h0.x, y: h0.y });

    ropes.push(createRope({
      id: 1,
      colorIndex: 1,
      nodes: sampleQuadBezier(p1a, h1, p1b, ROPE_SEGMENTS),
      segLen: 29,
    }));
    homeTargets.push({ x: h1.x, y: h1.y });
  } else if (spec.lockedCount > 0) {
    // Rope 0 is a horizontal/slightly tilted locked anchor rope across the center
    const tilt = (rng() - 0.5) * 28;
    const lp0 = { x: 46, y: cy - tilt };
    const lp1 = { x: BOARD_W - 46, y: cy + tilt };
    const lMid = { x: cx, y: cy };
    ropes.push(createRope({
      id: 0,
      colorIndex: 0,
      nodes: sampleQuadBezier(lp0, lMid, lp1, ROPE_SEGMENTS),
      segLen: dist(lp0, lp1) / ROPE_SEGMENTS,
      locked: true,
    }));
    homeTargets.push(lMid);

    // Remaining ropes split cleanly into top arch and bottom arch
    const rem = spec.ropeCount - 1;
    const topCount = Math.ceil(rem / 2);
    const botCount = rem - topCount;
    const segLen = 30;

    let idCounter = 1;
    // Top arch: angles from PI + 0.16 to 2*PI - 0.16
    const topStart = Math.PI + 0.18;
    const topEnd = Math.PI * 2 - 0.18;
    const topSpan = (topEnd - topStart) / topCount;
    for (let i = 0; i < topCount; i++) {
      const a0 = topStart + (i + 0.10) * topSpan;
      const a1 = topStart + (i + 0.90) * topSpan;
      const aM = (a0 + a1) * 0.5;
      const p0 = { x: cx + rx * Math.cos(a0), y: cy + ry * Math.sin(a0) };
      const p1 = { x: cx + rx * Math.cos(a1), y: cy + ry * Math.sin(a1) };
      const home = {
        x: clamp(cx + (rx + 26) * Math.cos(aM), BOARD_PAD + 8, BOARD_W - BOARD_PAD - 8),
        y: clamp(cy + (ry + 24) * Math.sin(aM), BOARD_PAD + 8, cy - 48),
      };
      ropes.push(createRope({
        id: idCounter,
        colorIndex: idCounter % 7,
        nodes: sampleQuadBezier(p0, home, p1, ROPE_SEGMENTS),
        segLen,
        midGrip: false,
      }));
      homeTargets.push(home);
      idCounter++;
    }

    // Bottom arch: angles from 0.18 to PI - 0.18
    const botStart = 0.18;
    const botEnd = Math.PI - 0.18;
    const botSpan = (botEnd - botStart) / botCount;
    for (let i = 0; i < botCount; i++) {
      const a0 = botStart + (i + 0.10) * botSpan;
      const a1 = botStart + (i + 0.90) * botSpan;
      const aM = (a0 + a1) * 0.5;
      const p0 = { x: cx + rx * Math.cos(a0), y: cy + ry * Math.sin(a0) };
      const p1 = { x: cx + rx * Math.cos(a1), y: cy + ry * Math.sin(a1) };
      const home = {
        x: clamp(cx + (rx + 26) * Math.cos(aM), BOARD_PAD + 8, BOARD_W - BOARD_PAD - 8),
        y: clamp(cy + (ry + 24) * Math.sin(aM), cy + 48, BOARD_H - BOARD_PAD - 8),
      };
      ropes.push(createRope({
        id: idCounter,
        colorIndex: idCounter % 7,
        nodes: sampleQuadBezier(p0, home, p1, ROPE_SEGMENTS),
        segLen,
        midGrip: false,
      }));
      homeTargets.push(home);
      idCounter++;
    }
  } else {
    // Disjoint perimeter sectors around ellipse
    const N = spec.ropeCount;
    const baseAngle = -Math.PI * 0.5 + (spec.id * 0.55) % (Math.PI * 2);
    const span = (Math.PI * 2) / N;
    const segLen = 30;

    for (let i = 0; i < N; i++) {
      const a0 = baseAngle + (i + 0.11) * span;
      const a1 = baseAngle + (i + 0.89) * span;
      const aM = (a0 + a1) * 0.5;
      const p0 = { x: cx + rx * Math.cos(a0), y: cy + ry * Math.sin(a0) };
      const p1 = { x: cx + rx * Math.cos(a1), y: cy + ry * Math.sin(a1) };
      const home = {
        x: clamp(cx + (rx + 26) * Math.cos(aM), BOARD_PAD + 8, BOARD_W - BOARD_PAD - 8),
        y: clamp(cy + (ry + 26) * Math.sin(aM), BOARD_PAD + 8, BOARD_H - BOARD_PAD - 8),
      };
      ropes.push(createRope({
        id: i,
        colorIndex: i % 7,
        nodes: sampleQuadBezier(p0, home, p1, ROPE_SEGMENTS),
        segLen,
        midGrip: false,
      }));
      homeTargets.push(home);
    }
  }

  // Assign midGrip to non-locked ropes deterministically
  let assignedMid = 0;
  for (let i = 0; i < ropes.length && assignedMid < spec.midGripCount; i++) {
    const idx = (i * 2 + 1) % ropes.length;
    if (!ropes[idx].locked && !ropes[idx].midGrip) {
      ropes[idx].midGrip = true;
      assignedMid++;
    }
  }
  for (let i = 0; i < ropes.length && assignedMid < spec.midGripCount; i++) {
    if (!ropes[i].locked && !ropes[i].midGrip) {
      ropes[i].midGrip = true;
      assignedMid++;
    }
  }

  // Place obstacle pegs in central safe zone
  const pegs = [];
  if (spec.pegCount > 0) {
    const pegCandidates = spec.lockedCount > 0
      ? [
          { x: cx - 58, y: cy - 66 },
          { x: cx + 58, y: cy + 66 },
          { x: cx + 58, y: cy - 66 },
          { x: cx - 58, y: cy + 66 },
          { x: cx, y: cy - 82 },
          { x: cx, y: cy + 82 },
        ]
      : [
          { x: cx, y: cy },
          { x: cx - 54, y: cy - 52 },
          { x: cx + 54, y: cy + 52 },
          { x: cx + 54, y: cy - 52 },
          { x: cx - 54, y: cy + 52 },
          { x: cx, y: cy - 78 },
          { x: cx, y: cy + 78 },
        ];

    const startOffset = spec.pegCount === 1 ? 0 : (spec.id % 2 === 0 ? 1 : 0);
    for (let c = 0; c < pegCandidates.length && pegs.length < spec.pegCount; c++) {
      const cand = pegCandidates[(c + startOffset) % pegCandidates.length];
      const jitterX = (rng() - 0.5) * 10;
      const jitterY = (rng() - 0.5) * 10;
      const p = {
        x: Math.round(cand.x + jitterX),
        y: Math.round(cand.y + jitterY),
        r: PEG_DEFAULT_RADIUS,
      };
      const clearOfRopes = isPointClearOfRopesAndPins(p, ropes, p.r + PEG_CLEARANCE + 12);
      const clearOfPegs = pegs.every((other) => dist(p, other) >= 52);
      if (clearOfRopes && clearOfPegs) {
        pegs.push(p);
      }
    }
  }

  return { ropes, pegs, homeTargets };
}

function getSafePointOutsidePegs(x, y, pegs) {
  const p = {
    x: clamp(x, BOARD_PAD + 10, BOARD_W - BOARD_PAD - 10),
    y: clamp(y, BOARD_PAD + 10, BOARD_H - BOARD_PAD - 10),
  };
  for (let i = 0; i < pegs.length; i++) {
    const peg = pegs[i];
    const minR = peg.r + PEG_CLEARANCE + 8;
    const d = dist(p, peg);
    if (d < minR) {
      const ang = d > 1e-4 ? Math.atan2(p.y - peg.y, p.x - peg.x) : 0;
      p.x = clamp(peg.x + Math.cos(ang) * minR, BOARD_PAD + 10, BOARD_W - BOARD_PAD - 10);
      p.y = clamp(peg.y + Math.sin(ang) * minR, BOARD_PAD + 10, BOARD_H - BOARD_PAD - 10);
    }
  }
  return p;
}

function executePathDrag(ropes, ropeId, nodeIdx, waypoints, pegs) {
  const rope = ropes.find((r) => r.id === ropeId);
  if (!rope || !isNodeGrabbable(rope, nodeIdx)) return false;
  for (let i = 0; i < waypoints.length; i++) {
    dragRopeNode(rope, nodeIdx, waypoints[i].x, waypoints[i].y, pegs);
  }
  settleRope(rope, pegs, 4);
  return true;
}

/**
 * Verify a level's solutionMoves using the actual physics engine.
 */
export function verifyLevelSolution(level) {
  const simRopes = cloneRopes(level.initialRopes);
  const startCrossings = countCrossings(simRopes);
  if (startCrossings !== level.initialCrossings) {
    return { ok: false, reason: `initialCrossings mismatch: ${startCrossings} !== ${level.initialCrossings}` };
  }
  if (level.moveLimit !== null && level.solutionMoves.length > level.moveLimit) {
    return { ok: false, reason: `solution moves ${level.solutionMoves.length} > moveLimit ${level.moveLimit}` };
  }
  for (let i = 0; i < level.solutionMoves.length; i++) {
    const mv = level.solutionMoves[i];
    const rope = simRopes.find((r) => r.id === mv.ropeId);
    if (!rope || !isNodeGrabbable(rope, mv.nodeIdx)) {
      return { ok: false, reason: `illegal move ${i} on rope ${mv.ropeId} node ${mv.nodeIdx}` };
    }
    executePathDrag(simRopes, mv.ropeId, mv.nodeIdx, mv.waypoints, level.pegs);
  }
  const endCrossings = countCrossings(simRopes);
  if (endCrossings !== 0) {
    return { ok: false, reason: `ended with ${endCrossings} crossings` };
  }
  return { ok: true, startCrossings, endCrossings, movesUsed: level.solutionMoves.length };
}

function buildHandcraftedTutorial(spec, solved) {
  const ropes = cloneRopes(solved.ropes);
  const { pegs, homeTargets } = solved;

  if (spec.id === 1) {
    // Level 1: 2 ropes, 2 crossings, 1 super-clear drag!
    const pullTarget = { x: 318, y: 240 };
    executePathDrag(ropes, 0, 10, [pullTarget], pegs);
    const solutionMoves = [
      { ropeId: 0, nodeIdx: 10, from: { ...ropes[0].nodes[10] }, waypoints: [{ x: homeTargets[0].x, y: homeTargets[0].y }] },
    ];
    return { ropes, solutionMoves };
  }

  if (spec.id === 2) {
    // Level 2: 2 ropes, 2 crossings, 2 moves (both pulled past center in opposite directions)
    executePathDrag(ropes, 0, 10, [{ x: 256, y: 204 }], pegs);
    executePathDrag(ropes, 1, 10, [{ x: 104, y: 276 }], pegs);
    const solutionMoves = [
      { ropeId: 1, nodeIdx: 10, from: { ...ropes[1].nodes[10] }, waypoints: [{ x: homeTargets[1].x, y: homeTargets[1].y }] },
      { ropeId: 0, nodeIdx: 10, from: { ...ropes[0].nodes[10] }, waypoints: [{ x: homeTargets[0].x, y: homeTargets[0].y }] },
    ];
    return { ropes, solutionMoves };
  }

  if (spec.id === 3) {
    // Level 3: 2 ropes, 4 crossings, 2 moves (double-weave loops!)
    executePathDrag(ropes, 0, 6, [{ x: 318, y: 170 }], pegs);
    executePathDrag(ropes, 0, 14, [{ x: 318, y: 310 }], pegs);
    const solutionMoves = [
      { ropeId: 0, nodeIdx: 14, from: { ...ropes[0].nodes[14] }, waypoints: [{ x: 46, y: 300 }] },
      { ropeId: 0, nodeIdx: 6, from: { ...ropes[0].nodes[6] }, waypoints: [{ x: 46, y: 180 }] },
    ];
    return { ropes, solutionMoves };
  }

  return null;
}

function buildPegAvoidWaypoints(from, to, pegs) {
  // If straight segment from -> to intersects a peg, insert a clean detour waypoint around it
  for (let i = 0; i < pegs.length; i++) {
    const peg = pegs[i];
    const info = pointToSegment(peg, from, to);
    const minR = peg.r + PEG_CLEARANCE + 10;
    if (info.dist < minR) {
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const len = Math.hypot(dx, dy) || 1;
      // Pick side away from peg center
      const nx = -dy / len;
      const ny = dx / len;
      const side = (info.x - peg.x) * nx + (info.y - peg.y) * ny >= 0 ? 1 : -1;
      const detour = getSafePointOutsidePegs(
        peg.x + nx * side * (minR + 14),
        peg.y + ny * side * (minR + 14),
        pegs
      );
      return [detour, to];
    }
  }
  return [to];
}

function generateTangledLevel(spec, seedKey) {
  const cx = BOARD_W * 0.5;
  const cy = BOARD_H * 0.5;
  const maxAttempts = 40;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const rng = createRng(`${seedKey}:attempt:${attempt}`);
    const solved = buildSolvedLayout(spec, rng);
    if (countCrossings(solved.ropes) !== 0) continue;

    // Handcrafted opening trilogy (Levels 1-3)
    if (spec.id >= 1 && spec.id <= 3 && !spec.isDaily) {
      const built = buildHandcraftedTutorial(spec, solved);
      if (built) {
        const curC = countCrossings(built.ropes);
        if (curC === spec.targetCrossings) {
          const level = {
            ...spec,
            initialCrossings: curC,
            pegs: solved.pegs,
            solvedRopes: solved.ropes,
            initialRopes: built.ropes,
            homeTargets: solved.homeTargets,
            solutionMoves: built.solutionMoves,
          };
          if (verifyLevelSolution(level).ok) {
            return level;
          }
        }
      }
    }

    const workRopes = cloneRopes(solved.ropes);
    const { pegs, homeTargets } = solved;
    const draggableIds = workRopes.filter((r) => !r.locked).map((r) => r.id);
    const appliedOps = [];
    const ropePullCount = new Map(draggableIds.map((id) => [id, 0]));

    const maxSteps = Math.max(spec.minMoves * 2, 16);

    for (let step = 0; step < maxSteps; step++) {
      const curCrossings = countCrossings(workRopes);
      if (curCrossings === spec.targetCrossings) break;
      if (curCrossings > spec.targetCrossings) break;

      const remaining = spec.targetCrossings - curCrossings;

      // Prefer ropes with fewer pulls so tangles distribute evenly across all ropes
      const sortedIds = [...draggableIds].sort((a, b) => {
        const diff = ropePullCount.get(a) - ropePullCount.get(b);
        return diff !== 0 ? diff : (rng() - 0.5);
      });
      const ropeId = sortedIds[step % Math.min(2, sortedIds.length)];
      const rope = workRopes.find((r) => r.id === ropeId);
      const { minIdx, maxIdx } = rope.midGrip
        ? getMidGripRange(rope.nodes.length)
        : { minIdx: 5, maxIdx: 15 };

      const pullCount = ropePullCount.get(ropeId);
      const nodePalette = rope.midGrip
        ? [10, 8, 12]
        : pullCount === 0
          ? [10, 8, 12]
          : [6, 14, 7, 13, 10];
      const nodeIdx = clamp(
        nodePalette[Math.floor(rng() * nodePalette.length)],
        minIdx,
        maxIdx
      );

      const home = homeTargets[ropeId];
      const dirX = cx - home.x;
      const dirY = cy - home.y;
      const dirLen = Math.hypot(dirX, dirY) || 1;
      const ux = dirX / dirLen;
      const uy = dirY / dirLen;
      const px = -uy;
      const py = ux;

      // Build targeted candidates: shallow neighbor-crosses + mid-board + deep crosses
      const candidates = [];

      // 1) Precision targets just past another rope's midpoint (great for exact +2/+4 steps!)
      for (let oi = 0; oi < workRopes.length; oi++) {
        const other = workRopes[oi];
        if (other.id === ropeId) continue;
        const om = other.nodes[10];
        const vdx = om.x - home.x;
        const vdy = om.y - home.y;
        const vLen = Math.hypot(vdx, vdy) || 1;
        const overshoot = remaining <= 2 ? 26 : 48 + rng() * 45;
        candidates.push(
          getSafePointOutsidePegs(
            om.x + (vdx / vLen) * overshoot + (rng() - 0.5) * 32,
            om.y + (vdy / vLen) * overshoot + (rng() - 0.5) * 32,
            pegs
          )
        );
      }

      // 2) Radial sweeps across the board
      const sweepDepths = remaining <= 2 ? [90, 140, 195] : [140, 210, 275, 315];
      for (let d = 0; d < sweepDepths.length; d++) {
        const depth = sweepDepths[d] + (rng() - 0.5) * 35;
        const lateral = (rng() - 0.5) * 210;
        candidates.push(
          getSafePointOutsidePegs(
            home.x + ux * depth + px * lateral,
            home.y + uy * depth + py * lateral,
            pegs
          )
        );
      }

      let bestCand = null;
      const movesLeft = Math.max(1, spec.minMoves - appliedOps.length);
      const idealDelta = remaining / movesLeft;

      for (let c = 0; c < candidates.length; c++) {
        const target = candidates[c];
        const waypoints = buildPegAvoidWaypoints(rope.nodes[nodeIdx], target, pegs);

        const trial = cloneRopes(workRopes);
        executePathDrag(trial, ropeId, nodeIdx, waypoints, pegs);
        const newC = countCrossings(trial);
        const delta = newC - curCrossings;

        if (delta <= 0 || newC > spec.targetCrossings) continue;

        const score = Math.abs(delta - idealDelta) + (newC === spec.targetCrossings ? -2.0 : 0);
        if (!bestCand || score < bestCand.score) {
          bestCand = {
            score,
            trial,
            newC,
            op: {
              ropeId,
              nodeIdx,
              origin: { x: rope.nodes[nodeIdx].x, y: rope.nodes[nodeIdx].y },
              solvedHome: {
                x: solved.ropes[ropeId].nodes[nodeIdx].x,
                y: solved.ropes[ropeId].nodes[nodeIdx].y,
              },
              waypoints,
              target,
            },
          };
          // Short-circuit immediately if we hit exact target!
          if (newC === spec.targetCrossings) break;
        }
      }

      if (bestCand) {
        for (let r = 0; r < workRopes.length; r++) {
          workRopes[r] = bestCand.trial[r];
        }
        appliedOps.push(bestCand.op);
        ropePullCount.set(ropeId, ropePullCount.get(ropeId) + 1);
      }
    }

    const finalC = countCrossings(workRopes);
    if (finalC !== spec.targetCrossings) continue;

    // Construct verified solution moves (unwind in reverse order, respecting move budget)
    let solutionMoves = [];
    const simRopes = cloneRopes(workRopes);

    for (let i = appliedOps.length - 1; i >= 0 && countCrossings(simRopes) > 0; i--) {
      const op = appliedOps[i];
      const curPos = { ...simRopes[op.ropeId].nodes[op.nodeIdx] };
      const backWaypoints = buildPegAvoidWaypoints(curPos, op.solvedHome, pegs);
      executePathDrag(simRopes, op.ropeId, op.nodeIdx, backWaypoints, pegs);
      solutionMoves.push({
        ropeId: op.ropeId,
        nodeIdx: op.nodeIdx,
        from: curPos,
        waypoints: backWaypoints,
      });
    }

    // If any residual crossings remain, pull remaining tangled ropes straight to home
    if (countCrossings(simRopes) > 0) {
      for (let i = 0; i < draggableIds.length && countCrossings(simRopes) > 0; i++) {
        const rid = draggableIds[i];
        const curPos = { ...simRopes[rid].nodes[10] };
        const backWaypoints = buildPegAvoidWaypoints(curPos, homeTargets[rid], pegs);
        executePathDrag(simRopes, rid, 10, backWaypoints, pegs);
        solutionMoves.push({
          ropeId: rid,
          nodeIdx: 10,
          from: curPos,
          waypoints: backWaypoints,
        });
      }
    }

    if (countCrossings(simRopes) !== 0) continue;

    // Compact if solutionMoves exceeded spec.minMoves
    if (solutionMoves.length > spec.minMoves) {
      const uniqueRopes = [];
      for (let i = appliedOps.length - 1; i >= 0; i--) {
        if (!uniqueRopes.includes(appliedOps[i].ropeId)) {
          uniqueRopes.push(appliedOps[i].ropeId);
        }
      }
      const compactSim = cloneRopes(workRopes);
      const compactMoves = [];
      for (let i = 0; i < uniqueRopes.length && countCrossings(compactSim) > 0; i++) {
        const rid = uniqueRopes[i];
        const curPos = { ...compactSim[rid].nodes[10] };
        const backWaypoints = buildPegAvoidWaypoints(curPos, homeTargets[rid], pegs);
        executePathDrag(compactSim, rid, 10, backWaypoints, pegs);
        compactMoves.push({
          ropeId: rid,
          nodeIdx: 10,
          from: curPos,
          waypoints: backWaypoints,
        });
      }
      if (countCrossings(compactSim) === 0 && compactMoves.length <= spec.minMoves) {
        solutionMoves = compactMoves;
      } else {
        continue;
      }
    }

    const level = {
      ...spec,
      initialCrossings: finalC,
      pegs,
      solvedRopes: solved.ropes,
      initialRopes: workRopes,
      homeTargets,
      solutionMoves,
    };

    const check = verifyLevelSolution(level);
    if (check.ok) {
      return level;
    }
  }

  throw new Error(`Failed to generate verified level ${spec.id} (${seedKey})`);
}

const levelCache = new Map();

export function getLevelSpec(levelId) {
  const id = Math.max(1, Math.min(TOTAL_LEVELS, Math.floor(Number(levelId) || 1)));
  return LEVEL_SPECS[id - 1];
}

export function generateLevel(levelId) {
  const spec = getLevelSpec(levelId);
  const cacheKey = `level:${spec.id}`;
  if (levelCache.has(cacheKey)) {
    const cached = levelCache.get(cacheKey);
    return {
      ...cached,
      initialRopes: cloneRopes(cached.initialRopes),
      solvedRopes: cloneRopes(cached.solvedRopes),
      pegs: cached.pegs.map((p) => ({ ...p })),
      solutionMoves: cached.solutionMoves.map((m) => ({
        ...m,
        from: { ...m.from },
        waypoints: m.waypoints.map((w) => ({ ...w })),
      })),
    };
  }
  const built = generateTangledLevel(spec, `untangle-v1-L${spec.id}`);
  levelCache.set(cacheKey, built);
  return generateLevel(spec.id);
}

/**
 * Offline deterministic Daily Challenge level generator keyed by YYYY-MM-DD.
 */
export function generateDailyLevel(dateKey = formatLocalDateKey()) {
  const seedNum = hashString(`untangle-daily-v1:${dateKey}`);
  const rng = createRng(seedNum);
  const ropeCount = rng() < 0.5 ? 4 : 5;
  const targetCrossings = ropeCount === 4 ? 10 : 14;
  const minMoves = ropeCount === 4 ? 6 : 8;
  const pegCount = rng() < 0.5 ? 1 : 2;
  const midGripCount = rng() < 0.45 ? 1 : 0;

  const dailySpec = {
    id: 0,
    isDaily: true,
    dailyDate: dateKey,
    dailySeed: seedNum,
    chapter: 0,
    name: `每日一关 · ${dateKey}`,
    ropeCount,
    targetCrossings,
    minMoves,
    moveLimit: minMoves + 6,
    pegCount,
    midGripCount,
    lockedCount: 0,
    newMechanic: null,
    estimatedWinRate: '70%',
    hookTrigger: '每日唯一种子 + 打卡连胜',
  };

  return generateTangledLevel(dailySpec, `untangle-daily-v1:${dateKey}`);
}

export function getAllLevelsSummary() {
  return LEVEL_SPECS.map((s) => ({ ...s }));
}
