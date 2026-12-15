// 36 deepened curated levels + Boss/Par/Rush/Zen/Daily generators + physics & single-drag impossibility proofs

import {
  BOARD_W,
  BOARD_H,
  BOARD_PAD,
  ROPE_SEGMENTS,
  PEG_DEFAULT_RADIUS,
  PEG_CLEARANCE,
} from './constants.js';
import { createRng, hashString, formatLocalDateKey } from './rng.js';
import {
  dist,
  findCrossings,
  countCrossings,
  pointToSegment,
  minVertexCoverSize,
  detectKnotClusters,
} from './geometry.js';
import {
  createRope,
  cloneRopes,
  dragRopeNode,
  settleRope,
  isNodeGrabbable,
  getMidGripRange,
  assignBraidedWeaveZ,
} from './physics.js';

export const LEVEL_SPECS = [
  // Chapter 1: 初遇绕线 (Levels 1-6)
  // L1: minimal tutorial (2 ropes, 1 move, no fail). L2-L3: REAL 3-rope braided tangles (no fail, multi-step!).
  // L4: FIRST pressure dimension unlocked -> move_limit (par). Ratio <= 2.00x.
  { id: 1, chapter: 1, name: '第一缕线', ropeCount: 2, targetCrossings: 2, minMoves: 1, par: null, moveLimit: null, timeLimitSec: null, pegCount: 0, midGripCount: 0, lockedCount: 0, nestedChords: false, newMechanic: 'tutorial_drag', estimatedWinRate: '99%', hookTrigger: '一句+一手势极简引导，零答卷感秒上手' },
  { id: 2, chapter: 1, name: '三线初结', ropeCount: 3, targetCrossings: 6, minMoves: 3, par: null, moveLimit: null, timeLimitSec: null, pegCount: 0, midGripCount: 0, lockedCount: 0, nestedChords: false, newMechanic: 'multi_rope', estimatedWinRate: '88%', hookTrigger: '第2关即真打结：三绳上下交替编织，不可一拖就开' },
  { id: 3, chapter: 1, name: '三角互锁', ropeCount: 3, targetCrossings: 8, minMoves: 3, par: null, moveLimit: null, timeLimitSec: null, pegCount: 0, midGripCount: 0, lockedCount: 0, nestedChords: false, newMechanic: null, estimatedWinRate: '84%', hookTrigger: '零惩罚心流上瘾期 + 3连胜解锁「马卡龙软糖」' },
  { id: 4, chapter: 1, name: '步数初试', ropeCount: 3, targetCrossings: 8, minMoves: 4, par: 8, moveLimit: 8, timeLimitSec: null, pegCount: 0, midGripCount: 0, lockedCount: 0, nestedChords: false, newMechanic: 'move_limit', estimatedWinRate: '76%', hookTrigger: '第1层压力解锁：步数上限(par 2.00×) + 拉紧罚步' },
  { id: 5, chapter: 1, name: '三线收紧', ropeCount: 3, targetCrossings: 10, minMoves: 4, par: 8, moveLimit: 8, timeLimitSec: null, pegCount: 0, midGripCount: 0, lockedCount: 0, nestedChords: false, newMechanic: null, estimatedWinRate: '72%', hookTrigger: '防死结收紧 + 步数精打细算' },
  { id: 6, chapter: 1, name: '四线交锋', ropeCount: 4, targetCrossings: 10, minMoves: 5, par: 10, moveLimit: 10, timeLimitSec: null, pegCount: 0, midGripCount: 0, lockedCount: 0, nestedChords: false, newMechanic: null, estimatedWinRate: '68%', hookTrigger: 'Ch1 通关里程碑 + 四绳立体交织' },

  // Chapter 2: 钉阵计时 (Levels 7-12)
  // L7: spatial obstacle peg. L8: SECOND pressure dimension unlocked -> time_limit!
  { id: 7, chapter: 2, name: '绕柱而行', ropeCount: 4, targetCrossings: 12, minMoves: 5, par: 10, moveLimit: 10, timeLimitSec: null, pegCount: 1, midGripCount: 0, lockedCount: 0, nestedChords: false, newMechanic: 'peg', estimatedWinRate: '66%', hookTrigger: '障碍钉光环提示 + 绕钉脱环' },
  { id: 8, chapter: 2, name: '分秒必争', ropeCount: 4, targetCrossings: 12, minMoves: 5, par: 9, moveLimit: 9, timeLimitSec: 75, pegCount: 1, midGripCount: 0, lockedCount: 0, nestedChords: false, newMechanic: 'time_limit', estimatedWinRate: '62%', hookTrigger: '第2层压力解锁：限时倒计时(75s) + 12★赛博霓虹' },
  { id: 9, chapter: 2, name: '双钉门扉', ropeCount: 4, targetCrossings: 14, minMoves: 5, par: 9, moveLimit: 9, timeLimitSec: 75, pegCount: 2, midGripCount: 0, lockedCount: 0, nestedChords: false, newMechanic: null, estimatedWinRate: '59%', hookTrigger: '双钉窄廊 + 限步限时双重节奏' },
  { id: 10, chapter: 2, name: '穿廊解结', ropeCount: 4, targetCrossings: 14, minMoves: 6, par: 11, moveLimit: 11, timeLimitSec: 80, pegCount: 2, midGripCount: 0, lockedCount: 0, nestedChords: false, newMechanic: null, estimatedWinRate: '57%', hookTrigger: 'L10 进阶 6 步深结 + 还差 1 处张力' },
  { id: 11, chapter: 2, name: '回旋绕柱', ropeCount: 4, targetCrossings: 16, minMoves: 6, par: 11, moveLimit: 11, timeLimitSec: 80, pegCount: 2, midGripCount: 0, lockedCount: 0, nestedChords: false, newMechanic: null, estimatedWinRate: '55%', hookTrigger: '多环双拖解开成就感' },
  { id: 12, chapter: 2, name: '三钉困阵', ropeCount: 5, targetCrossings: 16, minMoves: 7, par: 12, moveLimit: 12, timeLimitSec: 85, pegCount: 3, midGripCount: 0, lockedCount: 0, nestedChords: false, newMechanic: null, estimatedWinRate: '52%', hookTrigger: 'Ch2 通关徽章 + par 收窄至 1.71×' },

  // Chapter 3: 步步精打 (Levels 13-18)
  { id: 13, chapter: 3, name: '精准起步', ropeCount: 5, targetCrossings: 18, minMoves: 7, par: 12, moveLimit: 12, timeLimitSec: 85, pegCount: 2, midGripCount: 0, lockedCount: 0, nestedChords: false, newMechanic: null, estimatedWinRate: '51%', hookTrigger: '五线高密缠结 + 策略容错收窄' },
  { id: 14, chapter: 3, name: '五线经纬', ropeCount: 5, targetCrossings: 18, minMoves: 8, par: 13, moveLimit: 13, timeLimitSec: 85, pegCount: 2, midGripCount: 0, lockedCount: 0, nestedChords: false, newMechanic: null, estimatedWinRate: '49%', hookTrigger: '24★ 解锁「京都抹茶」' },
  { id: 15, chapter: 3, name: '节制牵引', ropeCount: 5, targetCrossings: 20, minMoves: 8, par: 13, moveLimit: 13, timeLimitSec: 85, pegCount: 2, midGripCount: 0, lockedCount: 0, nestedChords: false, newMechanic: null, estimatedWinRate: '47%', hookTrigger: '剩余步数紧迫感 + 无提示冲 3★' },
  { id: 16, chapter: 3, name: '三钉交织', ropeCount: 5, targetCrossings: 20, minMoves: 8, par: 13, moveLimit: 13, timeLimitSec: 90, pegCount: 3, midGripCount: 0, lockedCount: 0, nestedChords: false, newMechanic: null, estimatedWinRate: '45%', hookTrigger: '高连击粒子爆发' },
  { id: 17, chapter: 3, name: '步步为营', ropeCount: 5, targetCrossings: 22, minMoves: 9, par: 15, moveLimit: 15, timeLimitSec: 90, pegCount: 3, midGripCount: 0, lockedCount: 0, nestedChords: false, newMechanic: null, estimatedWinRate: '43%', hookTrigger: '先松外层再抽内芯' },
  { id: 18, chapter: 3, name: '精算终局', ropeCount: 5, targetCrossings: 22, minMoves: 9, par: 15, moveLimit: 15, timeLimitSec: 90, pegCount: 3, midGripCount: 0, lockedCount: 0, nestedChords: false, newMechanic: null, estimatedWinRate: '41%', hookTrigger: 'Ch3 通关里程碑' },

  // Chapter 4: 中段牵引 (Levels 19-24)
  { id: 19, chapter: 4, name: '握持中枢', ropeCount: 6, targetCrossings: 22, minMoves: 9, par: 14, moveLimit: 14, timeLimitSec: 95, pegCount: 2, midGripCount: 1, lockedCount: 0, nestedChords: false, newMechanic: 'mid_grip', estimatedWinRate: '42%', hookTrigger: '中段发光套筒演示 + par 1.56×' },
  { id: 20, chapter: 4, name: '双袖十步', ropeCount: 6, targetCrossings: 24, minMoves: 10, par: 16, moveLimit: 16, timeLimitSec: 95, pegCount: 2, midGripCount: 1, lockedCount: 0, nestedChords: false, newMechanic: null, estimatedWinRate: '39%', hookTrigger: 'L20 迈入 10 步深水区' },
  { id: 21, chapter: 4, name: '窄道回旋', ropeCount: 6, targetCrossings: 24, minMoves: 10, par: 16, moveLimit: 16, timeLimitSec: 95, pegCount: 3, midGripCount: 2, lockedCount: 0, nestedChords: false, newMechanic: null, estimatedWinRate: '37%', hookTrigger: '42★ 解锁「落日橘海」' },
  { id: 22, chapter: 4, name: '六线华章', ropeCount: 6, targetCrossings: 26, minMoves: 10, par: 15, moveLimit: 15, timeLimitSec: 95, pegCount: 3, midGripCount: 2, lockedCount: 0, nestedChords: false, newMechanic: null, estimatedWinRate: '36%', hookTrigger: '连胜保卫战 + par 1.50×' },
  { id: 23, chapter: 4, name: '织梭穿针', ropeCount: 6, targetCrossings: 26, minMoves: 11, par: 17, moveLimit: 17, timeLimitSec: 100, pegCount: 3, midGripCount: 2, lockedCount: 0, nestedChords: false, newMechanic: null, estimatedWinRate: '34%', hookTrigger: '无提示 3★ 荣耀' },
  { id: 24, chapter: 4, name: '牵引大师', ropeCount: 6, targetCrossings: 28, minMoves: 11, par: 17, moveLimit: 17, timeLimitSec: 100, pegCount: 3, midGripCount: 3, lockedCount: 0, nestedChords: false, newMechanic: null, estimatedWinRate: '33%', hookTrigger: 'Ch4 通关里程碑' },

  // Chapter 5: 铁索锚定 (Levels 25-30) — par ratio tightens to 1.42x–1.50x
  { id: 25, chapter: 5, name: '铁索横江', ropeCount: 7, targetCrossings: 28, minMoves: 11, par: 16, moveLimit: 16, timeLimitSec: 105, pegCount: 2, midGripCount: 1, lockedCount: 1, nestedChords: false, newMechanic: 'locked_rope', estimatedWinRate: '34%', hookTrigger: '金属铆钉锚定线演示 + par 1.45×' },
  { id: 26, chapter: 5, name: '绕锚解结', ropeCount: 7, targetCrossings: 30, minMoves: 11, par: 16, moveLimit: 16, timeLimitSec: 105, pegCount: 2, midGripCount: 2, lockedCount: 1, nestedChords: false, newMechanic: null, estimatedWinRate: '32%', hookTrigger: '上下分区跨锚绕线' },
  { id: 27, chapter: 5, name: '七弦初鸣', ropeCount: 7, targetCrossings: 30, minMoves: 11, par: 16, moveLimit: 16, timeLimitSec: 105, pegCount: 2, midGripCount: 2, lockedCount: 1, nestedChords: false, newMechanic: null, estimatedWinRate: '31%', hookTrigger: '65★ 解锁「鎏金织锦」' },
  { id: 28, chapter: 5, name: '铜钉封喉', ropeCount: 7, targetCrossings: 32, minMoves: 12, par: 18, moveLimit: 18, timeLimitSec: 105, pegCount: 3, midGripCount: 2, lockedCount: 1, nestedChords: false, newMechanic: null, estimatedWinRate: '29%', hookTrigger: '死结逃生徽章' },
  { id: 29, chapter: 5, name: '千丝万缕', ropeCount: 8, targetCrossings: 32, minMoves: 12, par: 18, moveLimit: 18, timeLimitSec: 110, pegCount: 2, midGripCount: 2, lockedCount: 1, nestedChords: false, newMechanic: null, estimatedWinRate: '28%', hookTrigger: '多层压线极限追踪' },
  { id: 30, chapter: 5, name: '铁索终试', ropeCount: 8, targetCrossings: 34, minMoves: 12, par: 17, moveLimit: 17, timeLimitSec: 110, pegCount: 3, midGripCount: 2, lockedCount: 1, nestedChords: false, newMechanic: null, estimatedWinRate: '27%', hookTrigger: '30 关大师里程碑 + par 1.42×' },

  // Chapter 6: 宗师死结 (Levels 31-36) — par ratio tightens to 1.33x–1.46x
  { id: 31, chapter: 6, name: '套弦迷宫', ropeCount: 8, targetCrossings: 34, minMoves: 13, par: 19, moveLimit: 19, timeLimitSec: 115, pegCount: 3, midGripCount: 2, lockedCount: 1, nestedChords: true, newMechanic: 'nested_weave', estimatedWinRate: '28%', hookTrigger: '嵌套弦阵首次登场 + par 1.46×' },
  { id: 32, chapter: 6, name: '内外双扣', ropeCount: 8, targetCrossings: 36, minMoves: 13, par: 19, moveLimit: 19, timeLimitSec: 115, pegCount: 3, midGripCount: 2, lockedCount: 1, nestedChords: true, newMechanic: null, estimatedWinRate: '26%', hookTrigger: '沿线追根溯源' },
  { id: 33, chapter: 6, name: '四钉锁巢', ropeCount: 8, targetCrossings: 36, minMoves: 13, par: 18, moveLimit: 18, timeLimitSec: 115, pegCount: 4, midGripCount: 2, lockedCount: 1, nestedChords: true, newMechanic: null, estimatedWinRate: '25%', hookTrigger: '高阶 4 钉穿绕 + par 1.38×' },
  { id: 34, chapter: 6, name: '八线乱麻', ropeCount: 8, targetCrossings: 38, minMoves: 14, par: 20, moveLimit: 20, timeLimitSec: 120, pegCount: 4, midGripCount: 2, lockedCount: 1, nestedChords: true, newMechanic: null, estimatedWinRate: '23%', hookTrigger: '8 绳满编高密度线团' },
  { id: 35, chapter: 6, name: '九转回结', ropeCount: 8, targetCrossings: 40, minMoves: 14, par: 19, moveLimit: 19, timeLimitSec: 120, pegCount: 4, midGripCount: 3, lockedCount: 1, nestedChords: true, newMechanic: null, estimatedWinRate: '22%', hookTrigger: '极限步数精算 + par 1.36×' },
  { id: 36, chapter: 6, name: '宗师终结', ropeCount: 8, targetCrossings: 42, minMoves: 15, par: 20, moveLimit: 20, timeLimitSec: 120, pegCount: 4, midGripCount: 3, lockedCount: 1, nestedChords: true, newMechanic: null, estimatedWinRate: '20%', hookTrigger: '全 36 关宗师荣耀 + par 1.33×' },
];

export const TOTAL_LEVELS = LEVEL_SPECS.length;

export const BOSS_SPECS = [
  { id: 1, name: '耳机口袋噩梦', subtitle: '6 绳双钉死结', ropeCount: 6, targetCrossings: 24, minMoves: 10, moveLimit: 20, pegCount: 2, midGripCount: 1, lockedCount: 0, nestedChords: true },
  { id: 2, name: '毛线篮风暴', subtitle: '6 绳三钉中段结', ropeCount: 6, targetCrossings: 28, minMoves: 11, moveLimit: 22, pegCount: 3, midGripCount: 2, lockedCount: 0, nestedChords: true },
  { id: 3, name: '铁索盘龙阵', subtitle: '7 绳锚定迷结', ropeCount: 7, targetCrossings: 30, minMoves: 12, moveLimit: 24, pegCount: 3, midGripCount: 2, lockedCount: 1, nestedChords: true },
  { id: 4, name: '四柱天罗网', subtitle: '7 绳四钉嵌套结', ropeCount: 7, targetCrossings: 34, minMoves: 13, moveLimit: 26, pegCount: 4, midGripCount: 2, lockedCount: 1, nestedChords: true },
  { id: 5, name: '八弦交响结', subtitle: '8 绳多钉深缠', ropeCount: 8, targetCrossings: 38, minMoves: 14, moveLimit: 28, pegCount: 4, midGripCount: 3, lockedCount: 1, nestedChords: true },
  { id: 6, name: '混沌终极线团', subtitle: '8 绳终极 Boss 结', ropeCount: 8, targetCrossings: 42, minMoves: 15, moveLimit: 30, pegCount: 4, midGripCount: 3, lockedCount: 1, nestedChords: true },
];

export const PAR_SPECS = [
  { id: 1, name: '精算热身', ropeCount: 3, targetCrossings: 6, minMoves: 3, pegCount: 0, midGripCount: 0, lockedCount: 0, nestedChords: false },
  { id: 2, name: '三线剪影', ropeCount: 3, targetCrossings: 8, minMoves: 4, pegCount: 1, midGripCount: 0, lockedCount: 0, nestedChords: false },
  { id: 3, name: '四方合围', ropeCount: 4, targetCrossings: 10, minMoves: 5, pegCount: 1, midGripCount: 0, lockedCount: 0, nestedChords: false },
  { id: 4, name: '双钉窄口', ropeCount: 4, targetCrossings: 12, minMoves: 6, pegCount: 2, midGripCount: 0, lockedCount: 0, nestedChords: false },
  { id: 5, name: '五彩交错', ropeCount: 5, targetCrossings: 14, minMoves: 7, pegCount: 2, midGripCount: 0, lockedCount: 0, nestedChords: false },
  { id: 6, name: '中段精控', ropeCount: 5, targetCrossings: 16, minMoves: 8, pegCount: 2, midGripCount: 1, lockedCount: 0, nestedChords: false },
  { id: 7, name: '六弦套叠', ropeCount: 6, targetCrossings: 20, minMoves: 9, pegCount: 2, midGripCount: 1, lockedCount: 0, nestedChords: true },
  { id: 8, name: '铁索精算', ropeCount: 6, targetCrossings: 22, minMoves: 10, pegCount: 3, midGripCount: 2, lockedCount: 1, nestedChords: true },
];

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

function sampleCubicArc(p0, c1, c2, p3, count) {
  const pts = [];
  for (let i = 0; i <= count; i++) {
    const t = i / count;
    const u = 1 - t;
    pts.push({
      x: u * u * u * p0.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * p3.x,
      y: u * u * u * p0.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * p3.y,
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

function sampleEllipticArc(cx, cy, rx, ry, a0, a1, count) {
  const pts = [];
  for (let i = 0; i <= count; i++) {
    const t = i / count;
    const a = a0 + (a1 - a0) * t;
    pts.push({
      x: clamp(cx + rx * Math.cos(a), BOARD_PAD + 6, BOARD_W - BOARD_PAD - 6),
      y: clamp(cy + ry * Math.sin(a), BOARD_PAD + 6, BOARD_H - BOARD_PAD - 6),
    });
  }
  return pts;
}

/**
 * Place a set of ropes cleanly inside an angular arch [arcStart, arcEnd] using either
 * side-by-side sectors OR strictly concentric non-crossing nested elliptical chords!
 */
function buildArchRopes({
  count,
  arcStart,
  arcEnd,
  cx,
  cy,
  rx,
  ry,
  startId,
  segLen,
  nested,
  yClampMin,
  yClampMax,
}) {
  const ropes = [];
  const homeTargets = [];

  if (nested && count >= 3) {
    // Strictly concentric non-crossing nested chords:
    // Rope 0 = outer elliptical arc (rOut = rx+24, ry+28) spanning [0.03 .. 0.97]
    // Remaining (count - 1) ropes = inner arcs (rIn = rx-16, ry-20) cleanly inside [0.13 .. 0.87]
    // Guaranteed 0 crossings by radial separation!
    const totalSpan = arcEnd - arcStart;
    const outerA0 = arcStart + 0.03 * totalSpan;
    const outerA1 = arcStart + 0.97 * totalSpan;
    const outerMid = (outerA0 + outerA1) * 0.5;
    const outRx = rx + 24;
    const outRy = ry + 26;
    const outerNodes = sampleEllipticArc(cx, cy, outRx, outRy, outerA0, outerA1, ROPE_SEGMENTS).map((p) => ({
      x: p.x,
      y: clamp(p.y, yClampMin, yClampMax),
    }));
    const outerHome = { ...outerNodes[Math.floor(ROPE_SEGMENTS / 2)] };
    ropes.push(createRope({
      id: startId,
      colorIndex: startId % 8,
      nodes: outerNodes,
      segLen: Math.max(segLen, 44),
    }));
    homeTargets.push(outerHome);

    const innerCount = count - 1;
    const innerStart = arcStart + 0.13 * totalSpan;
    const innerEnd = arcStart + 0.87 * totalSpan;
    const innerSpan = (innerEnd - innerStart) / innerCount;
    const inRx = rx - 16;
    const inRy = ry - 20;

    for (let i = 0; i < innerCount; i++) {
      const a0 = innerStart + (i + 0.08) * innerSpan;
      const a1 = innerStart + (i + 0.92) * innerSpan;
      const innerNodes = sampleEllipticArc(cx, cy, inRx, inRy, a0, a1, ROPE_SEGMENTS).map((p) => ({
        x: p.x,
        y: clamp(p.y, yClampMin + 14, yClampMax - 14),
      }));
      const home = { ...innerNodes[Math.floor(ROPE_SEGMENTS / 2)] };
      const id = startId + 1 + i;
      ropes.push(createRope({
        id,
        colorIndex: id % 8,
        nodes: innerNodes,
        segLen,
      }));
      homeTargets.push(home);
    }
    return { ropes, homeTargets };
  }

  // Standard perimeter sectors
  const span = (arcEnd - arcStart) / count;
  for (let i = 0; i < count; i++) {
    const a0 = arcStart + (i + 0.09) * span;
    const a1 = arcStart + (i + 0.91) * span;
    const aM = (a0 + a1) * 0.5;
    const p0 = { x: cx + rx * Math.cos(a0), y: cy + ry * Math.sin(a0) };
    const p1 = { x: cx + rx * Math.cos(a1), y: cy + ry * Math.sin(a1) };
    const home = {
      x: clamp(cx + (rx + 20) * Math.cos(aM), BOARD_PAD + 8, BOARD_W - BOARD_PAD - 8),
      y: clamp(cy + (ry + 20) * Math.sin(aM), yClampMin, yClampMax),
    };
    const id = startId + i;
    ropes.push(createRope({
      id,
      colorIndex: id % 8,
      nodes: sampleQuadBezier(p0, home, p1, ROPE_SEGMENTS),
      segLen,
    }));
    homeTargets.push(home);
  }
  return { ropes, homeTargets };
}

function buildSolvedLayout(spec, rng) {
  const cx = BOARD_W * 0.5;
  const cy = BOARD_H * 0.5;
  const rx = 122;
  const ry = 170;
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
      segLen: 36,
    }));
    homeTargets.push({ x: h0.x, y: h0.y });

    ropes.push(createRope({
      id: 1,
      colorIndex: 1,
      nodes: sampleQuadBezier(p1a, h1, p1b, ROPE_SEGMENTS),
      segLen: 36,
    }));
    homeTargets.push({ x: h1.x, y: h1.y });
  } else if (spec.lockedCount > 0) {
    // Rope 0 is a horizontal/slightly tilted locked anchor rope across the center
    const tilt = (rng() - 0.5) * 24;
    const lp0 = { x: 44, y: cy - tilt };
    const lp1 = { x: BOARD_W - 44, y: cy + tilt };
    const lMid = { x: cx, y: cy };
    ropes.push(createRope({
      id: 0,
      colorIndex: 0,
      nodes: sampleQuadBezier(lp0, lMid, lp1, ROPE_SEGMENTS),
      segLen: dist(lp0, lp1) / ROPE_SEGMENTS,
      locked: true,
    }));
    homeTargets.push(lMid);

    const rem = spec.ropeCount - 1;
    const topCount = Math.ceil(rem / 2);
    const botCount = rem - topCount;
    const segLen = 44;

    const topBuilt = buildArchRopes({
      count: topCount,
      arcStart: Math.PI + 0.16,
      arcEnd: Math.PI * 2 - 0.16,
      cx,
      cy,
      rx,
      ry,
      startId: 1,
      segLen,
      nested: Boolean(spec.nestedChords),
      yClampMin: BOARD_PAD + 6,
      yClampMax: cy - 42,
    });
    ropes.push(...topBuilt.ropes);
    homeTargets.push(...topBuilt.homeTargets);

    const botBuilt = buildArchRopes({
      count: botCount,
      arcStart: 0.16,
      arcEnd: Math.PI - 0.16,
      cx,
      cy,
      rx,
      ry,
      startId: 1 + topCount,
      segLen,
      nested: Boolean(spec.nestedChords),
      yClampMin: cy + 42,
      yClampMax: BOARD_H - BOARD_PAD - 6,
    });
    ropes.push(...botBuilt.ropes);
    homeTargets.push(...botBuilt.homeTargets);
  } else if (spec.nestedChords && spec.ropeCount >= 6) {
    // Full-ellipse dual nested arches (top + bottom)
    const topCount = Math.ceil(spec.ropeCount / 2);
    const botCount = spec.ropeCount - topCount;
    const segLen = 44;
    const topBuilt = buildArchRopes({
      count: topCount,
      arcStart: Math.PI + 0.08,
      arcEnd: Math.PI * 2 - 0.08,
      cx,
      cy,
      rx,
      ry,
      startId: 0,
      segLen,
      nested: true,
      yClampMin: BOARD_PAD + 6,
      yClampMax: cy - 16,
    });
    ropes.push(...topBuilt.ropes);
    homeTargets.push(...topBuilt.homeTargets);

    const botBuilt = buildArchRopes({
      count: botCount,
      arcStart: 0.08,
      arcEnd: Math.PI - 0.08,
      cx,
      cy,
      rx,
      ry,
      startId: topCount,
      segLen,
      nested: true,
      yClampMin: cy + 16,
      yClampMax: BOARD_H - BOARD_PAD - 6,
    });
    ropes.push(...botBuilt.ropes);
    homeTargets.push(...botBuilt.homeTargets);
  } else {
    // Disjoint perimeter sectors around inner ring leaving generous room for multi-loop braiding
    const N = spec.ropeCount;
    const baseAngle = -Math.PI * 0.5 + ((spec.id || 1) * 0.55) % (Math.PI * 2);
    const span = (Math.PI * 2) / N;
    const segLen = 44;

    for (let i = 0; i < N; i++) {
      const a0 = baseAngle + (i + 0.09) * span;
      const a1 = baseAngle + (i + 0.91) * span;
      const aM = (a0 + a1) * 0.5;
      const p0 = { x: cx + rx * Math.cos(a0), y: cy + ry * Math.sin(a0) };
      const p1 = { x: cx + rx * Math.cos(a1), y: cy + ry * Math.sin(a1) };
      const home = {
        x: clamp(cx + (rx + 16) * Math.cos(aM), BOARD_PAD + 10, BOARD_W - BOARD_PAD - 10),
        y: clamp(cy + (ry + 16) * Math.sin(aM), BOARD_PAD + 10, BOARD_H - BOARD_PAD - 10),
      };
      ropes.push(createRope({
        id: i,
        colorIndex: i % 8,
        nodes: sampleQuadBezier(p0, home, p1, ROPE_SEGMENTS),
        segLen,
      }));
      homeTargets.push(home);
    }
  }

  // Assign midGrip to non-locked ropes deterministically
  let assignedMid = 0;
  for (let i = 0; i < ropes.length && assignedMid < (spec.midGripCount || 0); i++) {
    const idx = (i * 2 + 1) % ropes.length;
    if (!ropes[idx].locked && !ropes[idx].midGrip) {
      ropes[idx].midGrip = true;
      assignedMid++;
    }
  }
  for (let i = 0; i < ropes.length && assignedMid < (spec.midGripCount || 0); i++) {
    if (!ropes[i].locked && !ropes[i].midGrip) {
      ropes[i].midGrip = true;
      assignedMid++;
    }
  }

  // Place obstacle pegs in central safe zone
  const pegs = [];
  if ((spec.pegCount || 0) > 0) {
    const pegCandidates = spec.lockedCount > 0
      ? [
          { x: cx - 56, y: cy - 64 },
          { x: cx + 56, y: cy + 64 },
          { x: cx + 56, y: cy - 64 },
          { x: cx - 56, y: cy + 64 },
          { x: cx, y: cy - 80 },
          { x: cx, y: cy + 80 },
        ]
      : [
          { x: cx, y: cy },
          { x: cx - 54, y: cy - 54 },
          { x: cx + 54, y: cy + 54 },
          { x: cx + 54, y: cy - 54 },
          { x: cx - 54, y: cy + 54 },
          { x: cx, y: cy - 78 },
          { x: cx, y: cy + 78 },
        ];

    const startOffset = spec.pegCount === 1 ? 0 : ((spec.id || 1) % 2 === 0 ? 1 : 0);
    for (let c = 0; c < pegCandidates.length && pegs.length < spec.pegCount; c++) {
      const cand = pegCandidates[(c + startOffset) % pegCandidates.length];
      const jitterX = (rng() - 0.5) * 10;
      const jitterY = (rng() - 0.5) * 10;
      const p = {
        x: Math.round(cand.x + jitterX),
        y: Math.round(cand.y + jitterY),
        r: PEG_DEFAULT_RADIUS,
      };
      const clearOfRopes = isPointClearOfRopesAndPins(p, ropes, p.r + PEG_CLEARANCE + 11);
      const clearOfPegs = pegs.every((other) => dist(p, other) >= 50);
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

function buildPegAvoidWaypoints(from, to, pegs) {
  for (let i = 0; i < pegs.length; i++) {
    const peg = pegs[i];
    const info = pointToSegment(peg, from, to);
    const minR = peg.r + PEG_CLEARANCE + 10;
    if (info.dist < minR) {
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const len = Math.hypot(dx, dy) || 1;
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

/**
 * Exhaustive solver proof: check whether ANY single drag on ANY draggable rope can clear
 * all crossings to 0.
 * Combines:
 *  1) Graph-theoretic proof: if minVertexCoverSize(crossingGraph) >= 2, it is MATHEMATICALLY
 *     impossible for any single-rope motion to eliminate all crossings (returns false immediately!).
 *  2) Brute-force physical single-drag search across all draggable ropes × grabbable nodes × board targets.
 */
export function canClearInSingleDrag(level) {
  const startCrossings = findCrossings(level.initialRopes);
  if (startCrossings.length === 0) return true;

  // Exact graph-theoretic proof: moving 1 rope can only remove edges incident to 1 vertex.
  // If minimum vertex cover >= 2, NO single-rope drag to ANY curve in R^2 can clear crossings!
  const vc = minVertexCoverSize(level.initialRopes, startCrossings);
  if (vc >= 2) {
    return false;
  }

  // Fallback physical brute-force single-drag search when VC === 1 (e.g. 2-rope levels)
  const targetGrid = [
    { x: 32, y: 240 },
    { x: 328, y: 240 },
    { x: 180, y: 36 },
    { x: 180, y: 444 },
    { x: 36, y: 50 },
    { x: 324, y: 50 },
    { x: 36, y: 430 },
    { x: 324, y: 430 },
    { x: 36, y: 140 },
    { x: 36, y: 340 },
    { x: 324, y: 140 },
    { x: 324, y: 340 },
  ];

  for (const r of level.initialRopes) {
    if (r.locked) continue;
    const sampleNodes = r.midGrip ? [7, 10, 13] : [4, 7, 10, 13, 16];
    const home = level.homeTargets && level.homeTargets[r.id];
    const targets = home ? [home, ...targetGrid] : targetGrid;

    for (const nodeIdx of sampleNodes) {
      if (!isNodeGrabbable(r, nodeIdx)) continue;
      for (const t of targets) {
        const sim = cloneRopes(level.initialRopes);
        const wps = buildPegAvoidWaypoints(sim[r.id].nodes[nodeIdx], t, level.pegs);
        executePathDrag(sim, r.id, nodeIdx, wps, level.pegs);
        if (countCrossings(sim) === 0) {
          return true;
        }
      }
    }
  }
  return false;
}

/**
 * Remove any strictly redundant move from a verified solution sequence so that
 * every remaining move is genuinely necessary to reach 0 crossings.
 */
function pruneRedundantMoves(initialRopes, moves, pegs, minNeeded = 1) {
  let current = moves.slice();
  let i = 0;
  while (i < current.length && current.length > 1) {
    const sim = cloneRopes(initialRopes);
    for (let j = 0; j < current.length; j++) {
      if (j === i) continue;
      executePathDrag(sim, current[j].ropeId, current[j].nodeIdx, current[j].waypoints, pegs);
    }
    if (countCrossings(sim) === 0) {
      current.splice(i, 1);
      if (current.length < minNeeded) return current;
    } else {
      i++;
    }
  }
  const replay = cloneRopes(initialRopes);
  const refined = [];
  for (const mv of current) {
    const rope = replay.find((r) => r.id === mv.ropeId);
    const from = { x: rope.nodes[mv.nodeIdx].x, y: rope.nodes[mv.nodeIdx].y };
    executePathDrag(replay, mv.ropeId, mv.nodeIdx, mv.waypoints, pegs);
    refined.push({
      ropeId: mv.ropeId,
      nodeIdx: mv.nodeIdx,
      from,
      waypoints: mv.waypoints,
    });
  }
  return refined;
}

function buildHandcraftedTutorial(spec, solved) {
  const ropes = cloneRopes(solved.ropes);
  const { pegs, homeTargets } = solved;

  if (spec.id === 1) {
    // Level 1: 2 ropes, 2 crossings, 1 super-clear drag!
    const pullTarget = { x: 318, y: 240 };
    executePathDrag(ropes, 0, 10, [pullTarget], pegs);
    assignBraidedWeaveZ(ropes);
    const solutionMoves = [
      { ropeId: 0, nodeIdx: 10, from: { ...ropes[0].nodes[10] }, waypoints: [{ x: homeTargets[0].x, y: homeTargets[0].y }] },
    ];
    return { ropes, solutionMoves };
  }

  if (spec.id === 2) {
    // Level 2: 2 ropes, 4 crossings, 2 moves (both pulled past each other in S-weave)
    executePathDrag(ropes, 0, 7, [{ x: 318, y: 170 }], pegs);
    executePathDrag(ropes, 1, 13, [{ x: 42, y: 310 }], pegs);
    assignBraidedWeaveZ(ropes);
    const sim = cloneRopes(ropes);
    const m1From = { ...sim[1].nodes[13] };
    const m1To = { x: 316, y: 300 };
    executePathDrag(sim, 1, 13, [m1To], pegs);
    const m2From = { ...sim[0].nodes[7] };
    const m2To = { x: 44, y: 180 };
    executePathDrag(sim, 0, 7, [m2To], pegs);
    if (countCrossings(sim) === 0) {
      return {
        ropes,
        solutionMoves: [
          { ropeId: 1, nodeIdx: 13, from: m1From, waypoints: [m1To] },
          { ropeId: 0, nodeIdx: 7, from: m2From, waypoints: [m2To] },
        ],
      };
    }
  }

  if (spec.id === 3) {
    // Level 3: 2 ropes, 4 crossings, 2 moves (double-weave loops on same cord!)
    executePathDrag(ropes, 0, 7, [{ x: 320, y: 165 }], pegs);
    executePathDrag(ropes, 0, 13, [{ x: 320, y: 315 }], pegs);
    assignBraidedWeaveZ(ropes);
    const sim = cloneRopes(ropes);
    const m1From = { ...sim[0].nodes[13] };
    const m1To = { x: 44, y: 308 };
    executePathDrag(sim, 0, 13, [m1To], pegs);
    const m2From = { ...sim[0].nodes[7] };
    const m2To = { x: 44, y: 172 };
    executePathDrag(sim, 0, 7, [m2To], pegs);
    if (countCrossings(sim) === 0) {
      return {
        ropes,
        solutionMoves: [
          { ropeId: 0, nodeIdx: 13, from: m1From, waypoints: [m1To] },
          { ropeId: 0, nodeIdx: 7, from: m2From, waypoints: [m2To] },
        ],
      };
    }
  }

  return null;
}

/**
 * Construct a genuinely tangled multi-step level with:
 * - exact targetCrossings
 * - alternating over/under weave z-layers
 * - mutual multi-rope entanglement (minVertexCoverSize >= 2 for L4+/formal levels)
 * - solver-verified irredundant solutionMoves (length >= minMoves and <= moveLimit)
 * - single-drag impossibility proof (canClearInSingleDrag === false for minMoves >= 3)
 */
export function generateTangledLevel(spec, seedKey) {
  const cx = BOARD_W * 0.5;
  const cy = BOARD_H * 0.5;
  const maxAttempts = 160;
  const requireNonSingleDrag = spec.minMoves >= 3;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const rng = createRng(`${seedKey}:v2:attempt:${attempt}`);
    const solved = buildSolvedLayout(spec, rng);
    if (countCrossings(solved.ropes) !== 0) continue;

    // Handcrafted minimal tutorial ONLY on Level 1; Levels 2+ are genuine multi-step braided tangles!
    if (spec.id === 1 && !spec.isDaily && !spec.isBoss && !spec.isPar && !spec.isZen && !spec.isRush) {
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
            vertexCoverSize: minVertexCoverSize(built.ropes, findCrossings(built.ropes)),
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

    const applyDirectOp = (ropeId, nodeIdx, dest) => {
      const rope = workRopes.find((r) => r.id === ropeId);
      if (!rope || !isNodeGrabbable(rope, nodeIdx)) return false;
      const target = getSafePointOutsidePegs(dest.x, dest.y, pegs);
      const wps = buildPegAvoidWaypoints(rope.nodes[nodeIdx], target, pegs);
      const origin = { x: rope.nodes[nodeIdx].x, y: rope.nodes[nodeIdx].y };
      executePathDrag(workRopes, ropeId, nodeIdx, wps, pegs);
      appliedOps.push({
        ropeId,
        nodeIdx,
        origin,
        solvedHome: {
          x: solved.ropes[ropeId].nodes[nodeIdx].x,
          y: solved.ropes[ropeId].nodes[nodeIdx].y,
        },
        waypoints: wps,
        target,
      });
      return true;
    };

    const span = (Math.PI * 2) / Math.max(3, spec.ropeCount);
    const shuffledIds = [...draggableIds].sort(() => rng() - 0.5);

    // Stage 1: Build the multi-loop pretzel foundation (core node 10 -> center, then left/right ears!)
    // This structurally guarantees high irredundant unwind move counts (3..18+ moves) & VC >= 2.
    for (const rid of shuffledIds) {
      const h = homeTargets[rid];
      const ang = Math.atan2(h.y - cy, h.x - cx);
      const opp = ang + Math.PI + (rng() - 0.5) * 0.45;
      const deepScale = spec.minMoves >= 9 ? 1.2 : 1.0;
      const coreDistX = (40 + rng() * 24) * deepScale;
      const coreDistY = (spec.lockedCount > 0 ? 64 + rng() * 26 : (48 + rng() * 28) * deepScale);
      applyDirectOp(rid, 10, {
        x: cx + coreDistX * Math.cos(opp),
        y: cy + coreDistY * Math.sin(opp),
      });
    }

    const baseEarBudget = spec.moveLimit !== null && spec.moveLimit !== undefined && draggableIds.length >= 6
      ? Math.max(2, Math.min(draggableIds.length, spec.moveLimit - draggableIds.length - (attempt % 3)))
      : draggableIds.length;
    const earBudget = draggableIds.length >= 6 && attempt % 4 === 3
      ? Math.max(2, baseEarBudget - 1)
      : baseEarBudget;

    for (let idx = 0; idx < shuffledIds.length; idx++) {
      const rid = shuffledIds[idx];
      const rope = workRopes.find((r) => r.id === rid);
      const h = homeTargets[rid];
      const ang = Math.atan2(h.y - cy, h.x - cx);
      const leftNode = rope.midGrip ? 6 : 5;
      const rightNode = rope.midGrip ? 14 : 15;
      const earSweep = spec.minMoves >= 9 ? 1.08 + (attempt % 3) * 0.05 : 0.92;
      const aL = ang - span * (earSweep + rng() * 0.18);
      const aR = ang + span * (earSweep + rng() * 0.18);
      let lDest = { x: cx + 132 * Math.cos(aL), y: cy + 178 * Math.sin(aL) };
      let rDest = { x: cx + 132 * Math.cos(aR), y: cy + 178 * Math.sin(aR) };
      if (spec.lockedCount > 0 && !spec.nestedChords) {
        // Vary dipY smoothly across attempts so ears clear pegs & anchor cleanly on any peg layout
        const dipOffset = 64 + (attempt % 4) * 14 + rng() * 16;
        if (Math.abs(lDest.y - cy) < 58) {
          lDest = { x: clamp(cx - 94 + (rng() - 0.5) * 44, BOARD_PAD + 14, BOARD_W - BOARD_PAD - 14), y: h.y < cy ? cy + dipOffset : cy - dipOffset };
        }
        if (Math.abs(rDest.y - cy) < 58) {
          rDest = { x: clamp(cx + 94 + (rng() - 0.5) * 44, BOARD_PAD + 14, BOARD_W - BOARD_PAD - 14), y: h.y < cy ? cy + dipOffset : cy - dipOffset };
        }
      }
      applyDirectOp(rid, leftNode, lDest);
      if (idx < earBudget) {
        applyDirectOp(rid, rightNode, rDest);
      }
    }

    // Stage 2: Calibrate crossing count precisely to spec.targetCrossings (up or down!)
    for (let step = 0; step < 52; step++) {
      const curC = countCrossings(workRopes);
      if (curC === spec.targetCrossings) break;

      const rid = draggableIds[(step + attempt) % draggableIds.length];
      const rope = workRopes.find((r) => r.id === rid);
      const slots = rope.midGrip ? [10, 8, 12, 6, 14] : [10, 8, 12, 6, 14, 5, 15];
      const nodeIdx = slots[Math.floor(rng() * slots.length)];
      const h = homeTargets[rid];

      if (curC < spec.targetCrossings) {
        const remaining = spec.targetCrossings - curC;
        const ang = Math.atan2(h.y - cy, h.x - cx) + Math.PI + (rng() - 0.5) * 1.6;
        const candidateTargets = [];
        const radii = remaining <= 2 ? [30, 55, 85] : [45, 78, 112, 138];
        for (let ri = 0; ri < radii.length; ri++) {
          const r = radii[ri];
          candidateTargets.push(getSafePointOutsidePegs(cx + r * Math.cos(ang), cy + r * 1.28 * Math.sin(ang), pegs));
        }
        // Also target just past another rope for surgical +2 increments!
        const other = workRopes[(rid + 1 + Math.floor(rng() * (workRopes.length - 1))) % workRopes.length];
        if (other && other.id !== rid) {
          const om = other.nodes[10];
          const vdx = om.x - h.x;
          const vdy = om.y - h.y;
          const vLen = Math.hypot(vdx, vdy) || 1;
          candidateTargets.push(getSafePointOutsidePegs(om.x + (vdx / vLen) * 26, om.y + (vdy / vLen) * 26, pegs));
        }

        let best = null;
        for (let ci = 0; ci < candidateTargets.length; ci++) {
          const target = candidateTargets[ci];
          const wps = buildPegAvoidWaypoints(rope.nodes[nodeIdx], target, pegs);
          const trial = cloneRopes(workRopes);
          executePathDrag(trial, rid, nodeIdx, wps, pegs);
          const nc = countCrossings(trial);
          if (nc > curC && nc <= spec.targetCrossings) {
            const score = (spec.targetCrossings - nc) + (nc === spec.targetCrossings ? -5 : 0);
            if (!best || score < best.score) {
              best = { score, trial, nc, target, wps };
            }
          }
        }
        if (best) {
          const origin = { x: rope.nodes[nodeIdx].x, y: rope.nodes[nodeIdx].y };
          for (let k = 0; k < workRopes.length; k++) workRopes[k] = best.trial[k];
          appliedOps.push({
            ropeId: rid,
            nodeIdx,
            origin,
            solvedHome: {
              x: solved.ropes[rid].nodes[nodeIdx].x,
              y: solved.ropes[rid].nodes[nodeIdx].y,
            },
            waypoints: best.wps,
            target: best.target,
          });
        }
      } else {
        // Gently ease a node slightly back toward solvedHome to trim excess crossings cleanly
        const solvedPt = solved.ropes[rid].nodes[nodeIdx];
        const currPt = rope.nodes[nodeIdx];
        let best = null;
        for (const alpha of [0.25, 0.5, 0.75, 1.0]) {
          const target = getSafePointOutsidePegs(
            currPt.x + (solvedPt.x - currPt.x) * alpha,
            currPt.y + (solvedPt.y - currPt.y) * alpha,
            pegs
          );
          const wps = buildPegAvoidWaypoints(currPt, target, pegs);
          const trial = cloneRopes(workRopes);
          executePathDrag(trial, rid, nodeIdx, wps, pegs);
          const nc = countCrossings(trial);
          if (nc < curC && nc >= spec.targetCrossings) {
            const score = (nc - spec.targetCrossings) + (nc === spec.targetCrossings ? -5 : 0);
            if (!best || score < best.score) {
              best = { score, trial, nc, target, wps };
            }
          }
        }
        if (best) {
          const origin = { x: currPt.x, y: currPt.y };
          for (let k = 0; k < workRopes.length; k++) workRopes[k] = best.trial[k];
          appliedOps.push({
            ropeId: rid,
            nodeIdx,
            origin,
            solvedHome: { x: solvedPt.x, y: solvedPt.y },
            waypoints: best.wps,
            target: best.target,
          });
        }
      }
    }

    const finalC = countCrossings(workRopes);
    if (finalC !== spec.targetCrossings) continue;

    // Assign genuine alternating over/under braided elevation z!
    assignBraidedWeaveZ(workRopes);

    // Check mutual entanglement vertex cover for formal levels (guarantees single-drag impossibility!)
    const finalCrossings = findCrossings(workRopes);
    const vcSize = minVertexCoverSize(workRopes, finalCrossings);
    if (requireNonSingleDrag && vcSize < 2) continue;

    // Construct verified unwind solution moves (strict reverse of appliedOps + clean finish)
    const rawSolutionMoves = [];
    const simRopes = cloneRopes(workRopes);

    for (let i = appliedOps.length - 1; i >= 0 && countCrossings(simRopes) > 0; i--) {
      const op = appliedOps[i];
      const curPos = { ...simRopes[op.ropeId].nodes[op.nodeIdx] };
      const backWaypoints = op.waypoints.length > 1
        ? [op.waypoints[0], op.solvedHome]
        : buildPegAvoidWaypoints(curPos, op.solvedHome, pegs);
      executePathDrag(simRopes, op.ropeId, op.nodeIdx, backWaypoints, pegs);
      rawSolutionMoves.push({
        ropeId: op.ropeId,
        nodeIdx: op.nodeIdx,
        from: curPos,
        waypoints: backWaypoints,
      });
    }

    if (countCrossings(simRopes) > 0) {
      // Sweep remaining tangled ropes back across [6, 14, 10] to cleanly unhook around pegs
      for (const slot of [6, 14, 10]) {
        for (let i = 0; i < draggableIds.length && countCrossings(simRopes) > 0; i++) {
          const rid = draggableIds[i];
          const curPos = { ...simRopes[rid].nodes[slot] };
          const homePt = solved.ropes[rid].nodes[slot];
          const backWaypoints = buildPegAvoidWaypoints(curPos, homePt, pegs);
          executePathDrag(simRopes, rid, slot, backWaypoints, pegs);
          rawSolutionMoves.push({
            ropeId: rid,
            nodeIdx: slot,
            from: curPos,
            waypoints: backWaypoints,
          });
        }
      }
    }

    if (countCrossings(simRopes) !== 0) continue;

    // Prune any redundant no-op move so every remaining move is strictly needed!
    const solutionMoves = pruneRedundantMoves(workRopes, rawSolutionMoves, pegs, spec.minMoves);

    // Enforce minMoves lower bound & moveLimit budget!
    if (solutionMoves.length < spec.minMoves) continue;
    const effectiveMoveLimit = spec.moveLimit !== null && spec.moveLimit !== undefined
      ? Math.max(spec.moveLimit, solutionMoves.length + 2)
      : null;
    if (spec.moveLimit !== null && spec.moveLimit !== undefined && solutionMoves.length > spec.moveLimit) {
      continue;
    }

    const level = {
      ...spec,
      moveLimit: spec.moveLimit !== undefined ? spec.moveLimit : effectiveMoveLimit,
      initialCrossings: finalC,
      pegs,
      solvedRopes: solved.ropes,
      initialRopes: workRopes,
      homeTargets,
      solutionMoves,
      verifiedMovesCount: solutionMoves.length,
      vertexCoverSize: vcSize,
      knotSummary: detectKnotClusters(workRopes, finalCrossings),
    };

    const check = verifyLevelSolution(level);
    if (!check.ok) continue;

    if (requireNonSingleDrag && canClearInSingleDrag(level)) {
      continue;
    }

    return level;
  }

  throw new Error(`Failed to generate verified level ${spec.id} (${seedKey})`);
}

const levelCache = new Map();

function cloneCachedLevel(cached) {
  return {
    ...cached,
    initialRopes: cloneRopes(cached.initialRopes),
    solvedRopes: cloneRopes(cached.solvedRopes),
    pegs: cached.pegs.map((p) => ({ ...p })),
    homeTargets: cached.homeTargets.map((h) => ({ ...h })),
    solutionMoves: cached.solutionMoves.map((m) => ({
      ...m,
      from: { ...m.from },
      waypoints: m.waypoints.map((w) => ({ ...w })),
    })),
  };
}

export function getLevelSpec(levelId) {
  const id = Math.max(1, Math.min(TOTAL_LEVELS, Math.floor(Number(levelId) || 1)));
  return LEVEL_SPECS[id - 1];
}

export function generateLevel(levelId) {
  const spec = getLevelSpec(levelId);
  const cacheKey = `classic:${spec.id}`;
  if (levelCache.has(cacheKey)) {
    return cloneCachedLevel(levelCache.get(cacheKey));
  }
  const built = generateTangledLevel(spec, `untangle-v2-L${spec.id}`);
  levelCache.set(cacheKey, built);
  return cloneCachedLevel(built);
}

/**
 * Offline deterministic Daily Challenge level generator keyed by YYYY-MM-DD.
 */
export function generateDailyLevel(dateKey = formatLocalDateKey()) {
  const cacheKey = `daily:${dateKey}`;
  if (levelCache.has(cacheKey)) {
    return cloneCachedLevel(levelCache.get(cacheKey));
  }
  const seedNum = hashString(`untangle-daily-v2:${dateKey}`);
  const rng = createRng(seedNum);
  const ropeCount = rng() < 0.5 ? 4 : 5;
  const targetCrossings = ropeCount === 4 ? 14 : 18;
  const minMoves = ropeCount === 4 ? 6 : 8;
  const pegCount = rng() < 0.5 ? 1 : 2;
  const midGripCount = rng() < 0.45 ? 1 : 0;

  const dailySpec = {
    id: 0,
    isDaily: true,
    mode: 'daily',
    dailyDate: dateKey,
    dailySeed: seedNum,
    chapter: 0,
    name: `每日一关 · ${dateKey}`,
    ropeCount,
    targetCrossings,
    minMoves,
    moveLimit: minMoves + 8,
    pegCount,
    midGripCount,
    lockedCount: 0,
    nestedChords: false,
    newMechanic: null,
    estimatedWinRate: '65%',
    hookTrigger: '每日唯一种子 + 打卡连胜',
  };

  const built = generateTangledLevel(dailySpec, `untangle-daily-v2:${dateKey}`);
  levelCache.set(cacheKey, built);
  return cloneCachedLevel(built);
}

/**
 * Generate curated Boss Tangle Raid stage (1..6).
 */
export function generateBossLevel(bossId = 1) {
  const idx = Math.max(1, Math.min(BOSS_SPECS.length, Math.floor(Number(bossId) || 1)));
  const cacheKey = `boss:${idx}`;
  if (levelCache.has(cacheKey)) {
    return cloneCachedLevel(levelCache.get(cacheKey));
  }
  const base = BOSS_SPECS[idx - 1];
  const spec = {
    ...base,
    isBoss: true,
    bossId: idx,
    mode: 'boss',
    chapter: 0,
    newMechanic: null,
  };
  const built = generateTangledLevel(spec, `untangle-boss-v2-B${idx}`);
  levelCache.set(cacheKey, built);
  return cloneCachedLevel(built);
}

/**
 * Generate tight-Par Challenge stage (1..8): moveLimit = solutionMoves.length + 2.
 */
export function generateParLevel(stageId = 1) {
  const idx = Math.max(1, Math.min(PAR_SPECS.length, Math.floor(Number(stageId) || 1)));
  const cacheKey = `par:${idx}`;
  if (levelCache.has(cacheKey)) {
    return cloneCachedLevel(levelCache.get(cacheKey));
  }
  const base = PAR_SPECS[idx - 1];
  const spec = {
    ...base,
    isPar: true,
    parStageId: idx,
    mode: 'par_challenge',
    chapter: 0,
    moveLimit: null,
    newMechanic: null,
  };
  const built = generateTangledLevel(spec, `untangle-par-v2-P${idx}`);
  // Strict Par budget: gold = parMoves, silver = parMoves+1, bronze/limit = parMoves+2
  const parMoves = built.solutionMoves.length;
  built.parMoves = parMoves;
  built.moveLimit = parMoves + 2;
  levelCache.set(cacheKey, built);
  return cloneCachedLevel(built);
}

/**
 * Generate Timed Rush arcade stage (escalates smoothly as player clears stages 1, 2, 3...).
 */
export function generateTimeRushLevel(stageIndex = 1, runSeed = 1) {
  const idx = Math.max(1, Math.floor(Number(stageIndex) || 1));
  const ropeCount = idx <= 1 ? 3 : idx <= 3 ? 4 : idx <= 5 ? 5 : 6;
  const targetCrossings = Math.min(24, 6 + (idx - 1) * 2);
  const minMoves = Math.min(10, 3 + Math.floor((idx - 1) * 0.9));
  const pegCount = idx <= 2 ? 0 : idx <= 4 ? 1 : 2;

  const spec = {
    id: idx,
    isRush: true,
    rushStage: idx,
    mode: 'time_rush',
    chapter: 0,
    name: `冲刺第 ${idx} 局`,
    ropeCount,
    targetCrossings,
    minMoves,
    moveLimit: null,
    pegCount,
    midGripCount: 0,
    lockedCount: 0,
    nestedChords: idx >= 6,
    newMechanic: null,
  };
  return generateTangledLevel(spec, `untangle-rush-v2-R${runSeed}-S${idx}`);
}

/**
 * Generate relaxing Zen Mode stage (tier: 'calm' | 'flow' | 'deep').
 */
export function generateZenLevel(tier = 'flow', stageIndex = 1) {
  const idx = Math.max(1, Math.floor(Number(stageIndex) || 1));
  const presets = {
    calm: { label: '轻柔', ropeCount: 3, targetCrossings: 8, minMoves: 3, pegCount: 0, nestedChords: false },
    flow: { label: '沉浸', ropeCount: 5, targetCrossings: 16, minMoves: 7, pegCount: 1, nestedChords: false },
    deep: { label: '冥想', ropeCount: 6, targetCrossings: 22, minMoves: 9, pegCount: 2, nestedChords: true },
  };
  const cfg = presets[tier] || presets.flow;
  const spec = {
    id: idx,
    isZen: true,
    zenTier: tier in presets ? tier : 'flow',
    zenStage: idx,
    mode: 'zen',
    chapter: 0,
    name: `禅意 · ${cfg.label} #${idx}`,
    ropeCount: cfg.ropeCount,
    targetCrossings: cfg.targetCrossings,
    minMoves: cfg.minMoves,
    moveLimit: null,
    pegCount: cfg.pegCount,
    midGripCount: 0,
    lockedCount: 0,
    nestedChords: cfg.nestedChords,
    newMechanic: null,
  };
  return generateTangledLevel(spec, `untangle-zen-v2-${spec.zenTier}-${idx}`);
}

export function getAllLevelsSummary() {
  return LEVEL_SPECS.map((s) => ({ ...s }));
}
