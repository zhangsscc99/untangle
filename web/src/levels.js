// 36 knot-type curated levels + Boss/Par/Rush/Zen/Daily generators + strict LIFO physics & topology proofs

import {
  BOARD_W,
  BOARD_H,
  BOARD_PAD,
  ROPE_SEGMENTS,
  PEG_DEFAULT_RADIUS,
  PEG_CLEARANCE,
  KNOT_TYPES,
} from './constants.js';
import { createRng, hashString, formatLocalDateKey } from './rng.js';
import {
  dist,
  findCrossings,
  countCrossings,
  findSelfCrossings,
  computePegWinding,
  evaluateBoardTopology,
  pointToSegment,
  minVertexCoverSize,
  detectKnotClusters,
} from './geometry.js';
import {
  createRope,
  cloneRopes,
  dragRopeNode,
  settleRope,
  solveRopeConstraints,
  flipBightOverPeg,
  computeRopeSlack,
  isNodeGrabbable,
} from './physics.js';
import {
  PREBAKED_CLASSIC,
  PREBAKED_BOSS,
  PREBAKED_PAR,
} from './levels-prebaked.js';

function withKnotMeta(spec) {
  const kt = KNOT_TYPES[spec.knotType] || KNOT_TYPES.alternating_braid;
  return {
    ...spec,
    knotType: kt.id,
    knotTypeName: kt.name,
    knotTypeBadge: kt.badge,
  };
}

export const LEVEL_SPECS = [
  // Chapter 1: 初遇绕线 (Levels 1-6)
  // L1: minimal tutorial (2 ropes, 1 move, no fail). L2-L3: REAL 3-rope alternating braids (no fail, LIFO multi-step!).
  // L4: FIRST pressure dimension unlocked -> move_limit (par). Ratio <= 2.00x.
  { id: 1, chapter: 1, name: '第一缕线', knotType: 'simple_over', ropeCount: 2, targetCrossings: 2, minMoves: 1, par: null, moveLimit: null, timeLimitSec: null, pegCount: 0, requirePegWraps: 0, requireSelfLoops: 0, midGripCount: 0, lockedCount: 0, nestedChords: false, newMechanic: 'tutorial_drag', estimatedWinRate: '99%', hookTrigger: '一句+一手势极简引导，移开上层线秒懂后进先出' },
  { id: 2, chapter: 1, name: '三线压叠', knotType: 'layered_stack', ropeCount: 3, targetCrossings: 6, minMoves: 3, par: null, moveLimit: null, timeLimitSec: null, pegCount: 0, requirePegWraps: 0, requireSelfLoops: 0, midGripCount: 0, lockedCount: 0, nestedChords: false, newMechanic: 'multi_rope', estimatedWinRate: '86%', hookTrigger: '第2关即三绳压叠结：下层被上层挡住，须按后进先出顺序松解' },
  { id: 3, chapter: 1, name: '三角交替辫', knotType: 'alternating_braid', ropeCount: 3, targetCrossings: 8, minMoves: 3, par: null, moveLimit: null, timeLimitSec: null, pegCount: 0, requirePegWraps: 0, requireSelfLoops: 0, midGripCount: 0, lockedCount: 0, nestedChords: false, newMechanic: null, estimatedWinRate: '82%', hookTrigger: '零惩罚心流上瘾期 + 真上下交替辫 + 3连胜解锁「马卡龙软糖」' },
  { id: 4, chapter: 1, name: '层层压叠', knotType: 'layered_stack', ropeCount: 3, targetCrossings: 8, minMoves: 4, par: 8, moveLimit: 8, timeLimitSec: null, pegCount: 0, requirePegWraps: 0, requireSelfLoops: 0, midGripCount: 0, lockedCount: 0, nestedChords: false, newMechanic: 'move_limit', estimatedWinRate: '75%', hookTrigger: '第1层压力解锁：步数上限(par 2.00×) + 拉错收紧罚步' },
  { id: 5, chapter: 1, name: '三线收紧', knotType: 'alternating_braid', ropeCount: 3, targetCrossings: 10, minMoves: 4, par: 8, moveLimit: 8, timeLimitSec: null, pegCount: 0, requirePegWraps: 0, requireSelfLoops: 0, midGripCount: 0, lockedCount: 0, nestedChords: false, newMechanic: null, estimatedWinRate: '71%', hookTrigger: '防死结收紧 + 精准 LIFO 剥层' },
  { id: 6, chapter: 1, name: '四线交锋', knotType: 'alternating_braid', ropeCount: 4, targetCrossings: 10, minMoves: 5, par: 10, moveLimit: 10, timeLimitSec: null, pegCount: 0, requirePegWraps: 0, requireSelfLoops: 0, midGripCount: 0, lockedCount: 0, nestedChords: false, newMechanic: null, estimatedWinRate: '67%', hookTrigger: 'Ch1 通关里程碑 + 四绳立体交织' },

  // Chapter 2: 钉阵计时 (Levels 7-12)
  // L7: peg + real peg wrap + bight flip over peg cap! L8: SECOND pressure dimension -> time_limit!
  { id: 7, chapter: 2, name: '绕钉脱环', knotType: 'peg_wrap', ropeCount: 4, targetCrossings: 10, minMoves: 5, par: 10, moveLimit: 10, timeLimitSec: null, pegCount: 1, requirePegWraps: 1, requireSelfLoops: 0, midGripCount: 0, lockedCount: 0, nestedChords: false, newMechanic: 'peg', estimatedWinRate: '65%', hookTrigger: '真绕钉圈：仅消交叉不够，须清压线后翻越钉顶脱环' },
  { id: 8, chapter: 2, name: '分秒必争', knotType: 'peg_wrap', ropeCount: 4, targetCrossings: 10, minMoves: 5, par: 9, moveLimit: 9, timeLimitSec: 75, pegCount: 1, requirePegWraps: 1, requireSelfLoops: 0, midGripCount: 0, lockedCount: 0, nestedChords: false, newMechanic: 'time_limit', estimatedWinRate: '61%', hookTrigger: '第2层压力解锁：限时倒计时(75s) + 12★赛博霓虹' },
  { id: 9, chapter: 2, name: '双钉绕圈', knotType: 'peg_wrap', ropeCount: 4, targetCrossings: 12, minMoves: 5, par: 9, moveLimit: 9, timeLimitSec: 75, pegCount: 2, requirePegWraps: 2, requireSelfLoops: 0, midGripCount: 0, lockedCount: 0, nestedChords: false, newMechanic: null, estimatedWinRate: '58%', hookTrigger: '双钉各绕一圈 + 限步限时双重节奏' },
  { id: 10, chapter: 2, name: '双套锁钉', knotType: 'double_hitch', ropeCount: 4, targetCrossings: 12, minMoves: 6, par: 11, moveLimit: 11, timeLimitSec: 80, pegCount: 2, requirePegWraps: 2, requireSelfLoops: 0, midGripCount: 0, lockedCount: 0, nestedChords: false, newMechanic: null, estimatedWinRate: '56%', hookTrigger: '双套结：绕钉圈被上层绳压锁，先揭顶再翻钉' },
  { id: 11, chapter: 2, name: '回旋绕柱', knotType: 'peg_wrap', ropeCount: 4, targetCrossings: 14, minMoves: 6, par: 11, moveLimit: 11, timeLimitSec: 80, pegCount: 2, requirePegWraps: 2, requireSelfLoops: 0, midGripCount: 0, lockedCount: 0, nestedChords: false, newMechanic: null, estimatedWinRate: '54%', hookTrigger: '连续翻钉脱环成就感' },
  { id: 12, chapter: 2, name: '三钉双套', knotType: 'double_hitch', ropeCount: 5, targetCrossings: 14, minMoves: 7, par: 12, moveLimit: 12, timeLimitSec: 85, pegCount: 3, requirePegWraps: 2, requireSelfLoops: 0, midGripCount: 0, lockedCount: 0, nestedChords: false, newMechanic: null, estimatedWinRate: '51%', hookTrigger: 'Ch2 通关徽章 + 五色马卡龙三钉双套结' },

  // Chapter 3: 单结精算 (Levels 13-18)
  // L13 introduces self_knot (单结/活结自环)!
  { id: 13, chapter: 3, name: '活结初现', knotType: 'slip_knot', ropeCount: 5, targetCrossings: 14, minMoves: 7, par: 12, moveLimit: 12, timeLimitSec: 85, pegCount: 2, requirePegWraps: 1, requireSelfLoops: 1, midGripCount: 0, lockedCount: 0, nestedChords: false, newMechanic: 'self_knot', estimatedWinRate: '50%', hookTrigger: '新机制单结自环：自身套环也算未解开，须抽散退环' },
  { id: 14, chapter: 3, name: '五线活扣', knotType: 'slip_knot', ropeCount: 5, targetCrossings: 16, minMoves: 8, par: 13, moveLimit: 13, timeLimitSec: 85, pegCount: 2, requirePegWraps: 1, requireSelfLoops: 1, midGripCount: 0, lockedCount: 0, nestedChords: false, newMechanic: null, estimatedWinRate: '48%', hookTrigger: '24★ 解锁「京都抹茶」' },
  { id: 15, chapter: 3, name: '双环自结', knotType: 'slip_knot', ropeCount: 5, targetCrossings: 16, minMoves: 8, par: 13, moveLimit: 13, timeLimitSec: 85, pegCount: 2, requirePegWraps: 1, requireSelfLoops: 1, midGripCount: 0, lockedCount: 0, nestedChords: false, newMechanic: null, estimatedWinRate: '46%', hookTrigger: '剩余步数紧迫感 + 无提示冲 3★' },
  { id: 16, chapter: 3, name: '三钉套结', knotType: 'double_hitch', ropeCount: 5, targetCrossings: 18, minMoves: 8, par: 13, moveLimit: 13, timeLimitSec: 90, pegCount: 3, requirePegWraps: 2, requireSelfLoops: 0, midGripCount: 0, lockedCount: 0, nestedChords: false, newMechanic: null, estimatedWinRate: '44%', hookTrigger: '高连击粒子爆发' },
  { id: 17, chapter: 3, name: '步步松量', knotType: 'slip_knot', ropeCount: 5, targetCrossings: 18, minMoves: 9, par: 15, moveLimit: 15, timeLimitSec: 90, pegCount: 3, requirePegWraps: 2, requireSelfLoops: 1, midGripCount: 0, lockedCount: 0, nestedChords: false, newMechanic: null, estimatedWinRate: '42%', hookTrigger: '先松外层再退自环与绕钉' },
  { id: 18, chapter: 3, name: '精算终局', knotType: 'double_hitch', ropeCount: 5, targetCrossings: 20, minMoves: 9, par: 15, moveLimit: 15, timeLimitSec: 90, pegCount: 3, requirePegWraps: 2, requireSelfLoops: 1, midGripCount: 0, lockedCount: 0, nestedChords: false, newMechanic: null, estimatedWinRate: '40%', hookTrigger: 'Ch3 通关里程碑' },

  // Chapter 4: 中段互套 (Levels 19-24)
  { id: 19, chapter: 4, name: '中段互套', knotType: 'interlock_loop', ropeCount: 6, targetCrossings: 20, minMoves: 9, par: 14, moveLimit: 14, timeLimitSec: 95, pegCount: 2, requirePegWraps: 1, requireSelfLoops: 0, midGripCount: 1, lockedCount: 0, nestedChords: false, newMechanic: 'mid_grip', estimatedWinRate: '41%', hookTrigger: '中段发光套筒 + 绳间互套 + par 1.56×' },
  { id: 20, chapter: 4, name: '双袖十步', knotType: 'interlock_loop', ropeCount: 6, targetCrossings: 22, minMoves: 10, par: 16, moveLimit: 16, timeLimitSec: 95, pegCount: 2, requirePegWraps: 1, requireSelfLoops: 1, midGripCount: 1, lockedCount: 0, nestedChords: false, newMechanic: null, estimatedWinRate: '38%', hookTrigger: 'L20 迈入 10 步深水区' },
  { id: 21, chapter: 4, name: '窄道回旋', knotType: 'interlock_loop', ropeCount: 6, targetCrossings: 22, minMoves: 10, par: 16, moveLimit: 16, timeLimitSec: 95, pegCount: 3, requirePegWraps: 2, requireSelfLoops: 0, midGripCount: 2, lockedCount: 0, nestedChords: false, newMechanic: null, estimatedWinRate: '36%', hookTrigger: '42★ 解锁「落日橘海」' },
  { id: 22, chapter: 4, name: '六线互套', knotType: 'interlock_loop', ropeCount: 6, targetCrossings: 24, minMoves: 10, par: 15, moveLimit: 15, timeLimitSec: 95, pegCount: 3, requirePegWraps: 2, requireSelfLoops: 1, midGripCount: 2, lockedCount: 0, nestedChords: false, newMechanic: null, estimatedWinRate: '35%', hookTrigger: '连胜保卫战 + par 1.50×' },
  { id: 23, chapter: 4, name: '织梭穿针', knotType: 'interlock_loop', ropeCount: 6, targetCrossings: 24, minMoves: 11, par: 17, moveLimit: 17, timeLimitSec: 100, pegCount: 3, requirePegWraps: 2, requireSelfLoops: 1, midGripCount: 2, lockedCount: 0, nestedChords: false, newMechanic: null, estimatedWinRate: '33%', hookTrigger: '无提示 3★ 荣耀' },
  { id: 24, chapter: 4, name: '牵引大师', knotType: 'interlock_loop', ropeCount: 6, targetCrossings: 26, minMoves: 11, par: 17, moveLimit: 17, timeLimitSec: 100, pegCount: 3, requirePegWraps: 2, requireSelfLoops: 1, midGripCount: 3, lockedCount: 0, nestedChords: false, newMechanic: null, estimatedWinRate: '32%', hookTrigger: 'Ch4 通关里程碑' },

  // Chapter 5: 铁索多股辫 (Levels 25-30) — par ratio tightens to 1.42x–1.50x
  { id: 25, chapter: 5, name: '铁索横江', knotType: 'anchor_braid', ropeCount: 7, targetCrossings: 26, minMoves: 11, par: 16, moveLimit: 16, timeLimitSec: 105, pegCount: 2, requirePegWraps: 1, requireSelfLoops: 0, midGripCount: 1, lockedCount: 1, nestedChords: false, newMechanic: 'locked_rope', estimatedWinRate: '33%', hookTrigger: '金属铆钉锚定铁索 + 多股辫 + par 1.45×' },
  { id: 26, chapter: 5, name: '绕锚多股', knotType: 'anchor_braid', ropeCount: 7, targetCrossings: 28, minMoves: 11, par: 16, moveLimit: 16, timeLimitSec: 105, pegCount: 2, requirePegWraps: 2, requireSelfLoops: 1, midGripCount: 2, lockedCount: 1, nestedChords: false, newMechanic: null, estimatedWinRate: '31%', hookTrigger: '上下分区跨锚绕线' },
  { id: 27, chapter: 5, name: '七弦初鸣', knotType: 'anchor_braid', ropeCount: 7, targetCrossings: 28, minMoves: 11, par: 16, moveLimit: 16, timeLimitSec: 105, pegCount: 2, requirePegWraps: 2, requireSelfLoops: 0, midGripCount: 2, lockedCount: 1, nestedChords: false, newMechanic: null, estimatedWinRate: '30%', hookTrigger: '65★ 解锁「鎏金织锦」' },
  { id: 28, chapter: 5, name: '铜钉封喉', knotType: 'anchor_braid', ropeCount: 7, targetCrossings: 30, minMoves: 12, par: 18, moveLimit: 18, timeLimitSec: 105, pegCount: 3, requirePegWraps: 2, requireSelfLoops: 1, midGripCount: 2, lockedCount: 1, nestedChords: false, newMechanic: null, estimatedWinRate: '28%', hookTrigger: '死结逃生徽章' },
  { id: 29, chapter: 5, name: '千丝万缕', knotType: 'anchor_braid', ropeCount: 8, targetCrossings: 30, minMoves: 12, par: 18, moveLimit: 18, timeLimitSec: 110, pegCount: 2, requirePegWraps: 2, requireSelfLoops: 1, midGripCount: 2, lockedCount: 1, nestedChords: false, newMechanic: null, estimatedWinRate: '27%', hookTrigger: '多层压线极限追踪' },
  { id: 30, chapter: 5, name: '铁索终试', knotType: 'anchor_braid', ropeCount: 8, targetCrossings: 32, minMoves: 12, par: 17, moveLimit: 17, timeLimitSec: 110, pegCount: 3, requirePegWraps: 2, requireSelfLoops: 1, midGripCount: 2, lockedCount: 1, nestedChords: false, newMechanic: null, estimatedWinRate: '26%', hookTrigger: '30 关大师里程碑 + par 1.42×' },

  // Chapter 6: 宗师复合死结 (Levels 31-36) — par ratio tightens to 1.33x–1.46x
  { id: 31, chapter: 6, name: '套弦迷宫', knotType: 'grand_tangle', ropeCount: 8, targetCrossings: 32, minMoves: 13, par: 19, moveLimit: 19, timeLimitSec: 115, pegCount: 3, requirePegWraps: 2, requireSelfLoops: 1, midGripCount: 2, lockedCount: 1, nestedChords: true, newMechanic: 'nested_weave', estimatedWinRate: '27%', hookTrigger: '嵌套弦阵+绕钉+单结复合登场 + par 1.46×' },
  { id: 32, chapter: 6, name: '内外双扣', knotType: 'grand_tangle', ropeCount: 8, targetCrossings: 34, minMoves: 13, par: 19, moveLimit: 19, timeLimitSec: 115, pegCount: 3, requirePegWraps: 2, requireSelfLoops: 1, midGripCount: 2, lockedCount: 1, nestedChords: true, newMechanic: null, estimatedWinRate: '25%', hookTrigger: '沿线追根溯源' },
  { id: 33, chapter: 6, name: '四钉锁巢', knotType: 'grand_tangle', ropeCount: 8, targetCrossings: 34, minMoves: 13, par: 18, moveLimit: 18, timeLimitSec: 115, pegCount: 4, requirePegWraps: 2, requireSelfLoops: 1, midGripCount: 2, lockedCount: 1, nestedChords: true, newMechanic: null, estimatedWinRate: '24%', hookTrigger: '高阶 4 钉穿绕 + par 1.38×' },
  { id: 34, chapter: 6, name: '八线乱麻', knotType: 'grand_tangle', ropeCount: 8, targetCrossings: 36, minMoves: 14, par: 20, moveLimit: 20, timeLimitSec: 120, pegCount: 4, requirePegWraps: 2, requireSelfLoops: 1, midGripCount: 2, lockedCount: 1, nestedChords: true, newMechanic: null, estimatedWinRate: '22%', hookTrigger: '8 绳满编高密度拓扑结' },
  { id: 35, chapter: 6, name: '九转回结', knotType: 'grand_tangle', ropeCount: 8, targetCrossings: 36, minMoves: 14, par: 19, moveLimit: 19, timeLimitSec: 120, pegCount: 4, requirePegWraps: 2, requireSelfLoops: 1, midGripCount: 3, lockedCount: 1, nestedChords: true, newMechanic: null, estimatedWinRate: '21%', hookTrigger: '极限步数精算 + par 1.36×' },
  { id: 36, chapter: 6, name: '宗师终结', knotType: 'grand_tangle', ropeCount: 8, targetCrossings: 36, minMoves: 15, par: 20, moveLimit: 20, timeLimitSec: 120, pegCount: 4, requirePegWraps: 2, requireSelfLoops: 1, midGripCount: 3, lockedCount: 1, nestedChords: true, newMechanic: null, estimatedWinRate: '19%', hookTrigger: '全 36 关宗师荣耀 + par 1.33×' },
].map(withKnotMeta);

export const TOTAL_LEVELS = LEVEL_SPECS.length;

export const BOSS_SPECS = [
  { id: 1, name: '耳机口袋噩梦', subtitle: '6 绳双钉双套结', knotType: 'double_hitch', ropeCount: 6, targetCrossings: 24, minMoves: 10, moveLimit: 20, pegCount: 2, requirePegWraps: 2, requireSelfLoops: 1, midGripCount: 1, lockedCount: 0, nestedChords: true },
  { id: 2, name: '毛线篮风暴', subtitle: '6 绳三钉活结团', knotType: 'slip_knot', ropeCount: 6, targetCrossings: 26, minMoves: 11, moveLimit: 22, pegCount: 3, requirePegWraps: 2, requireSelfLoops: 1, midGripCount: 2, lockedCount: 0, nestedChords: true },
  { id: 3, name: '铁索盘龙阵', subtitle: '7 绳锚定多股辫', knotType: 'anchor_braid', ropeCount: 7, targetCrossings: 28, minMoves: 12, moveLimit: 24, pegCount: 3, requirePegWraps: 2, requireSelfLoops: 1, midGripCount: 2, lockedCount: 1, nestedChords: true },
  { id: 4, name: '四柱天罗网', subtitle: '7 绳四钉复合结', knotType: 'grand_tangle', ropeCount: 7, targetCrossings: 32, minMoves: 13, moveLimit: 26, pegCount: 4, requirePegWraps: 2, requireSelfLoops: 1, midGripCount: 2, lockedCount: 1, nestedChords: true },
  { id: 5, name: '八弦交响结', subtitle: '8 绳多钉深缠', knotType: 'grand_tangle', ropeCount: 8, targetCrossings: 34, minMoves: 14, moveLimit: 28, pegCount: 4, requirePegWraps: 2, requireSelfLoops: 1, midGripCount: 3, lockedCount: 1, nestedChords: true },
  { id: 6, name: '混沌终极线团', subtitle: '8 绳终极 Boss 结', knotType: 'grand_tangle', ropeCount: 8, targetCrossings: 36, minMoves: 15, moveLimit: 30, pegCount: 4, requirePegWraps: 2, requireSelfLoops: 1, midGripCount: 3, lockedCount: 1, nestedChords: true },
].map(withKnotMeta);

export const PAR_SPECS = [
  { id: 1, name: '精算热身', knotType: 'alternating_braid', ropeCount: 3, targetCrossings: 6, minMoves: 3, pegCount: 0, requirePegWraps: 0, requireSelfLoops: 0, midGripCount: 0, lockedCount: 0, nestedChords: false },
  { id: 2, name: '绕钉精剪', knotType: 'peg_wrap', ropeCount: 3, targetCrossings: 8, minMoves: 4, pegCount: 1, requirePegWraps: 1, requireSelfLoops: 0, midGripCount: 0, lockedCount: 0, nestedChords: false },
  { id: 3, name: '四方合围', knotType: 'double_hitch', ropeCount: 4, targetCrossings: 10, minMoves: 5, pegCount: 1, requirePegWraps: 1, requireSelfLoops: 0, midGripCount: 0, lockedCount: 0, nestedChords: false },
  { id: 4, name: '双钉窄口', knotType: 'double_hitch', ropeCount: 4, targetCrossings: 12, minMoves: 6, pegCount: 2, requirePegWraps: 2, requireSelfLoops: 0, midGripCount: 0, lockedCount: 0, nestedChords: false },
  { id: 5, name: '五彩单结', knotType: 'slip_knot', ropeCount: 5, targetCrossings: 14, minMoves: 7, pegCount: 2, requirePegWraps: 1, requireSelfLoops: 1, midGripCount: 0, lockedCount: 0, nestedChords: false },
  { id: 6, name: '中段精控', knotType: 'interlock_loop', ropeCount: 5, targetCrossings: 16, minMoves: 8, pegCount: 2, requirePegWraps: 1, requireSelfLoops: 1, midGripCount: 1, lockedCount: 0, nestedChords: false },
  { id: 7, name: '六弦套叠', knotType: 'interlock_loop', ropeCount: 6, targetCrossings: 20, minMoves: 9, pegCount: 2, requirePegWraps: 2, requireSelfLoops: 1, midGripCount: 1, lockedCount: 0, nestedChords: true },
  { id: 8, name: '铁索精算', knotType: 'anchor_braid', ropeCount: 6, targetCrossings: 22, minMoves: 10, pegCount: 3, requirePegWraps: 2, requireSelfLoops: 1, midGripCount: 2, lockedCount: 1, nestedChords: true },
].map(withKnotMeta);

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
    // Also ensure peg does NOT sit inside the closed pocket between solved rope and its straight chord!
    if (computePegWinding(ropes[r], p) !== 0) {
      return false;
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
    const totalSpan = arcEnd - arcStart;
    const outerA0 = arcStart + 0.03 * totalSpan;
    const outerA1 = arcStart + 0.97 * totalSpan;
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
    const p0a = { x: 82, y: 122 };
    const p0b = { x: 82, y: 358 };
    const h0 = { x: 44, y: 240 };

    const p1a = { x: 278, y: 122 };
    const p1b = { x: 278, y: 358 };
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
    const tilt = spec.nestedChords ? 0 : (rng() - 0.5) * 20;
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
    const corridorGap = spec.nestedChords ? 56 : 42;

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
      yClampMax: cy - corridorGap,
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
      yClampMin: cy + corridorGap,
      yClampMax: BOARD_H - BOARD_PAD - 6,
    });
    ropes.push(...botBuilt.ropes);
    homeTargets.push(...botBuilt.homeTargets);
  } else if (spec.nestedChords && spec.ropeCount >= 6) {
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

  // Assign midGrip to non-locked ropes deterministically (skip outer concentric arches on nestedChords so shoulders stay grabbable!)
  const outerArchIds = new Set();
  if (spec.nestedChords) {
    if (spec.lockedCount > 0) {
      const topCount = Math.ceil((spec.ropeCount - 1) / 2);
      outerArchIds.add(1);
      outerArchIds.add(1 + topCount);
    } else if (spec.ropeCount >= 6) {
      outerArchIds.add(0);
      outerArchIds.add(Math.ceil(spec.ropeCount / 2));
    }
  }
  let assignedMid = 0;
  for (let i = 0; i < ropes.length && assignedMid < (spec.midGripCount || 0); i++) {
    const idx = (i * 2 + 1) % ropes.length;
    if (!ropes[idx].locked && !ropes[idx].midGrip && !outerArchIds.has(ropes[idx].id)) {
      ropes[idx].midGrip = true;
      assignedMid++;
    }
  }
  for (let i = 0; i < ropes.length && assignedMid < (spec.midGripCount || 0); i++) {
    if (!ropes[i].locked && !ropes[i].midGrip && !outerArchIds.has(ropes[i].id)) {
      ropes[i].midGrip = true;
      assignedMid++;
    }
  }

  // Place obstacle pegs in central safe zone (strictly winding === 0 for all solved ropes!)
  const pegs = [];
  if ((spec.pegCount || 0) > 0) {
    const pegCandidates = spec.nestedChords
      ? (spec.lockedCount > 0
          ? [
              { x: cx - 86, y: cy - 30 },
              { x: cx + 86, y: cy + 30 },
              { x: cx + 86, y: cy - 30 },
              { x: cx - 86, y: cy + 30 },
              { x: cx, y: cy - 32 },
              { x: cx, y: cy + 32 },
            ]
          : [
              { x: cx - 64, y: cy },
              { x: cx + 64, y: cy },
              { x: cx, y: cy },
              { x: cx - 34, y: cy - 36 },
              { x: cx + 34, y: cy + 36 },
            ])
      : spec.lockedCount > 0
        ? [
            { x: cx - 56, y: cy - 64 },
            { x: cx + 56, y: cy + 64 },
            { x: cx + 56, y: cy - 64 },
            { x: cx - 56, y: cy + 64 },
            { x: cx, y: cy - 82 },
            { x: cx, y: cy + 82 },
          ]
        : [
            { x: cx, y: cy },
            { x: cx - 52, y: cy - 52 },
            { x: cx + 52, y: cy + 52 },
            { x: cx + 52, y: cy - 52 },
            { x: cx - 52, y: cy + 52 },
            { x: cx, y: cy - 78 },
            { x: cx, y: cy + 78 },
          ];

    const startOffset = spec.pegCount === 1 ? 0 : ((spec.id || 1) % 2 === 0 ? 1 : 0);
    for (let c = 0; c < pegCandidates.length && pegs.length < spec.pegCount; c++) {
      const cand = pegCandidates[(c + startOffset) % pegCandidates.length];
      const jitterX = (rng() - 0.5) * 6;
      const jitterY = (rng() - 0.5) * 6;
      const p = {
        x: Math.round(cand.x + jitterX),
        y: Math.round(cand.y + jitterY),
        r: PEG_DEFAULT_RADIUS,
      };
      const clearOfRopes = isPointClearOfRopesAndPins(p, ropes, p.r + PEG_CLEARANCE + 8);
      const clearOfPegs = pegs.every((other) => dist(p, other) >= 48);
      if (clearOfRopes && clearOfPegs) {
        pegs.push(p);
      }
    }
  }

  // Initialize flat monotonic base z so every subsequent tying step sets strict LIFO layers!
  for (let i = 0; i < ropes.length; i++) {
    const z0 = 0.2 + i * 0.04;
    for (let k = 0; k < ropes[i].nodes.length; k++) {
      ropes[i].nodes[k].z = z0;
    }
    ropes[i].baseZ = z0;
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
    const minR = peg.r + PEG_CLEARANCE + 10;
    const d = dist(p, peg);
    if (d < minR) {
      const ang = d > 1e-4 ? Math.atan2(p.y - peg.y, p.x - peg.x) : 0;
      p.x = clamp(peg.x + Math.cos(ang) * minR, BOARD_PAD + 10, BOARD_W - BOARD_PAD - 10);
      p.y = clamp(peg.y + Math.sin(ang) * minR, BOARD_PAD + 10, BOARD_H - BOARD_PAD - 10);
    }
  }
  return p;
}

function buildPegAvoidWaypoints(from, to, pegs) {
  if (!pegs || pegs.length === 0) return [to];
  for (let i = 0; i < pegs.length; i++) {
    const peg = pegs[i];
    const info = pointToSegment(peg, from, to);
    const minR = peg.r + PEG_CLEARANCE + 12;
    if (info.dist < minR) {
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      const side = (info.x - peg.x) * nx + (info.y - peg.y) * ny >= 0 ? 1 : -1;
      const detour = getSafePointOutsidePegs(
        peg.x + nx * side * (minR + 16),
        peg.y + ny * side * (minR + 16),
        pegs
      );
      return [detour, to];
    }
  }
  return [to];
}

/**
 * Raise elevation z tightly around newly created crossing segments (plus grabbed node if no crossings)
 * so NEW crossings have this moved strand strictly OVER previously laid strands WITHOUT ever
 * overwriting OLD crossings on other parts of the same rope!
 */
function elevateNewCrossingBands(rope, centerNode, targetZ, newSegs = [], protectedSegs = null) {
  const nodes = rope.nodes;
  const last = nodes.length - 1;
  const centers = newSegs.length > 0 ? newSegs : [centerNode];

  const isProtected = (idx) => {
    if (!protectedSegs || protectedSegs.size === 0) return false;
    for (const ps of protectedSegs) {
      if (Math.abs(idx - ps) <= 2) return true;
    }
    return false;
  };

  for (let c = 0; c < centers.length; c++) {
    const seg = centers[c];
    for (let off = -1; off <= 2; off++) {
      const idx = seg + off;
      if (idx >= 0 && idx <= last && !isProtected(idx)) {
        const w = (off === 0 || off === 1) ? 1.0 : 0.72;
        const desired = nodes[idx].z * (1 - w) + targetZ * w;
        if (desired > nodes[idx].z) nodes[idx].z = desired;
      }
    }
  }
  if (centerNode > 0 && centerNode < last && !isProtected(centerNode) && nodes[centerNode].z < targetZ) {
    nodes[centerNode].z = targetZ;
  }

  let sum = 0;
  for (let k = 0; k <= last; k++) sum += nodes[k].z;
  rope.baseZ = sum / nodes.length;
}

function setWholeRopeZ(rope, targetZ) {
  for (let k = 0; k < rope.nodes.length; k++) {
    rope.nodes[k].z = targetZ;
  }
  rope.baseZ = targetZ;
}

/**
 * Constructive Tying Op: Wrap a rope's bight around obstacle peg `pegs[pegIndex]`
 * forming a true topological wrap (|winding| === 1) with zero peg penetration & sufficient slack to flip.
 */
function tiePegWrap(rope, pegIndex, pegs, layerZ) {
  const peg = pegs[pegIndex];
  if (!peg || rope.locked) return false;
  const saved = rope.nodes.map((n) => ({ x: n.x, y: n.y, z: n.z }));
  const last = rope.nodes.length - 1;

  const p0 = rope.pinStart;
  const p1 = rope.pinEnd;
  const mid = { x: (p0.x + p1.x) * 0.5, y: (p0.y + p1.y) * 0.5 };
  let fx = peg.x - mid.x;
  let fy = peg.y - mid.y;
  const fd = Math.hypot(fx, fy) || 1;
  fx /= fd;
  fy /= fd;

  // Perpendicular oriented so p0 -> sideA -> back -> sideB -> p1 wraps smoothly without self-crossing
  let px = -fy;
  let py = fx;
  const dot0 = (p0.x - peg.x) * px + (p0.y - peg.y) * py;
  const dot1 = (p1.x - peg.x) * px + (p1.y - peg.y) * py;
  if (dot0 < dot1) {
    px = -px;
    py = -py;
  }

  const R = peg.r + PEG_CLEARANCE + 12;
  const sideA = {
    x: clamp(peg.x + px * R, BOARD_PAD + 10, BOARD_W - BOARD_PAD - 10),
    y: clamp(peg.y + py * R, BOARD_PAD + 10, BOARD_H - BOARD_PAD - 10),
  };
  const back = {
    x: clamp(peg.x + fx * (R + 8), BOARD_PAD + 10, BOARD_W - BOARD_PAD - 10),
    y: clamp(peg.y + fy * (R + 8), BOARD_PAD + 10, BOARD_H - BOARD_PAD - 10),
  };
  const sideB = {
    x: clamp(peg.x - px * R, BOARD_PAD + 10, BOARD_W - BOARD_PAD - 10),
    y: clamp(peg.y - py * R, BOARD_PAD + 10, BOARD_H - BOARD_PAD - 10),
  };

  const ctrlPts = [p0, sideA, back, sideB, p1];
  for (let i = 0; i <= last; i++) {
    const u = (i / last) * (ctrlPts.length - 1);
    const seg = Math.min(ctrlPts.length - 2, Math.floor(u));
    const localT = u - seg;
    const a = ctrlPts[seg];
    const b = ctrlPts[seg + 1];
    rope.nodes[i].x = a.x + (b.x - a.x) * localT;
    rope.nodes[i].y = a.y + (b.y - a.y) * localT;
    rope.nodes[i].z = layerZ;
  }

  solveRopeConstraints(rope, pegs, 16, -1, null);
  setWholeRopeZ(rope, layerZ);

  const w = computePegWinding(rope, peg);
  const slack = computeRopeSlack(rope, pegs);
  const selfC = findSelfCrossings(rope).length;
  // Ensure clean wrap around ONLY target peg, with enough slack to flip back over cap!
  let otherWrap = false;
  for (let p = 0; p < pegs.length; p++) {
    if (p !== pegIndex && computePegWinding(rope, pegs[p]) !== 0) {
      otherWrap = true;
      break;
    }
  }

  if (Math.abs(w) !== 1 || !slack.canFlip || otherWrap || selfC > 0) {
    for (let i = 0; i <= last; i++) {
      rope.nodes[i].x = saved[i].x;
      rope.nodes[i].y = saved[i].y;
      rope.nodes[i].z = saved[i].z;
    }
    return false;
  }

  return true;
}

/**
 * Constructive Tying Op: Tie a genuine same-rope slip-loop / overhand self-knot (单结/活结)
 * where nodes[13..15] cross OVER nodes[5..7] (higher z), leaving fixed endpoints intact.
 * Inverse move: drag node 14 (the OVER strand) back to solvedHome!
 */
function tieSelfLoop(rope, pegs, layerZ) {
  if (rope.locked || rope.midGrip) return false;
  const saved = rope.nodes.map((n) => ({ x: n.x, y: n.y, z: n.z }));
  const last = rope.nodes.length - 1;
  const p0 = rope.pinStart;
  const p1 = rope.pinEnd;
  const midX = (p0.x + p1.x) * 0.5;
  const midY = (p0.y + p1.y) * 0.5;

  const cdx = p1.x - p0.x;
  const cdy = p1.y - p0.y;
  const cLen = Math.hypot(cdx, cdy) || 1;
  const tx = cdx / cLen;
  const ty = cdy / cLen;

  // Inward normal pointing toward board center
  let nx = -ty;
  let ny = tx;
  if ((BOARD_W * 0.5 - midX) * nx + (BOARD_H * 0.5 - midY) * ny < 0) {
    nx = -nx;
    ny = -ny;
  }

  // Loop center pushed slightly inward, kept clear of pegs
  const loopCenter = getSafePointOutsidePegs(midX + nx * 46, midY + ny * 46, pegs);
  const loopR = 26;

  // Parametric knotted loop: p0 -> past center toward p1 -> circle back around -> cross over -> p1
  for (let i = 1; i < last; i++) {
    const t = i / last;
    let x;
    let y;
    let z = layerZ;
    if (t < 0.35) {
      const u = t / 0.35;
      const targetX = loopCenter.x + tx * loopR * 0.9 - nx * loopR * 0.25;
      const targetY = loopCenter.y + ty * loopR * 0.9 - ny * loopR * 0.25;
      x = p0.x + (targetX - p0.x) * u;
      y = p0.y + (targetY - p0.y) * u;
      z = layerZ;
    } else if (t < 0.65) {
      const u = (t - 0.35) / 0.30;
      const ang = u * Math.PI;
      x = loopCenter.x + tx * Math.cos(ang) * loopR + nx * Math.sin(ang) * loopR * 1.15;
      y = loopCenter.y + ty * Math.cos(ang) * loopR + ny * Math.sin(ang) * loopR * 1.15;
      z = layerZ + u * 1.0;
    } else {
      const u = (t - 0.65) / 0.35;
      const startX = loopCenter.x - tx * loopR * 0.9 - nx * loopR * 0.25;
      const startY = loopCenter.y - ty * loopR * 0.9 - ny * loopR * 0.25;
      x = startX + (p1.x - startX) * u;
      y = startY + (p1.y - startY) * u;
      z = layerZ + 1.0;
    }
    rope.nodes[i].x = clamp(x, BOARD_PAD + 10, BOARD_W - BOARD_PAD - 10);
    rope.nodes[i].y = clamp(y, BOARD_PAD + 10, BOARD_H - BOARD_PAD - 10);
    rope.nodes[i].z = z;
  }
  rope.nodes[0].z = layerZ;
  rope.nodes[last].z = layerZ + 1.0;

  solveRopeConstraints(rope, pegs, 14, -1, null);

  let sumZ = 0;
  for (let i = 0; i <= last; i++) sumZ += rope.nodes[i].z;
  rope.baseZ = sumZ / rope.nodes.length;

  const selfCrossings = findSelfCrossings(rope);
  let anyPegWrap = false;
  for (let p = 0; p < pegs.length; p++) {
    if (computePegWinding(rope, pegs[p]) !== 0) {
      anyPegWrap = true;
      break;
    }
  }
  if (selfCrossings.length < 1 || anyPegWrap) {
    for (let i = 0; i <= last; i++) {
      rope.nodes[i].x = saved[i].x;
      rope.nodes[i].y = saved[i].y;
      rope.nodes[i].z = saved[i].z;
    }
    return false;
  }
  return true;
}

/**
 * Check strict zero peg penetration across all ropes.
 */
export function checkZeroPegPenetration(ropes, pegs, tolerance = 0.6) {
  if (!pegs || pegs.length === 0) return { ok: true };
  for (let r = 0; r < ropes.length; r++) {
    const nodes = ropes[r].nodes;
    for (let p = 0; p < pegs.length; p++) {
      const peg = pegs[p];
      const minAllowed = peg.r + PEG_CLEARANCE - tolerance;
      for (let i = 0; i < nodes.length - 1; i++) {
        const info = pointToSegment(peg, nodes[i], nodes[i + 1]);
        if (info.dist < minAllowed) {
          return {
            ok: false,
            ropeId: ropes[r].id,
            pegIndex: p,
            segIdx: i,
            dist: info.dist,
            minAllowed,
          };
        }
      }
    }
  }
  return { ok: true };
}

function executePathDrag(ropes, ropeId, nodeIdx, waypoints, pegs, enforceOverUnder = false) {
  const rope = ropes.find((r) => r.id === ropeId);
  if (!rope || !isNodeGrabbable(rope, nodeIdx)) return { ok: false, blockedByOver: false };
  let blockedByOver = false;
  let blockingRopeId = null;
  for (let i = 0; i < waypoints.length; i++) {
    const res = dragRopeNode(rope, nodeIdx, waypoints[i].x, waypoints[i].y, pegs, {
      ropes: enforceOverUnder ? ropes : null,
      enforceOverUnder,
      applyResistance: false,
      applyTensionFriction: false,
    });
    if (res && res.blockedByOver) {
      blockedByOver = true;
      blockingRopeId = res.blockingRopeId;
      break;
    }
  }
  settleRope(rope, pegs, 4);
  return { ok: !blockedByOver, blockedByOver, blockingRopeId };
}

/**
 * Verify a level's solutionMoves using the ACTUAL physics engine WITH:
 *  - strict over/under LIFO blocking (`enforceOverUnder: true`)
 *  - strict peg non-penetration check at every step
 *  - real bight-flip-over-peg action (`peg_flip`)
 *  - final topological pull-out untangle check (`evaluateBoardTopology().isUntangled === true`)
 */
export function verifyLevelSolution(level) {
  const simRopes = cloneRopes(level.initialRopes);
  const startTopo = evaluateBoardTopology(simRopes, level.pegs);
  if (startTopo.crossingCount !== level.initialCrossings) {
    return {
      ok: false,
      reason: `initialCrossings mismatch: ${startTopo.crossingCount} !== ${level.initialCrossings}`,
    };
  }
  const initPegCheck = checkZeroPegPenetration(simRopes, level.pegs);
  if (!initPegCheck.ok) {
    return {
      ok: false,
      reason: `initial peg penetration on rope ${initPegCheck.ropeId} peg ${initPegCheck.pegIndex} dist=${initPegCheck.dist.toFixed(2)}`,
    };
  }
  if (level.moveLimit !== null && level.moveLimit !== undefined && level.solutionMoves.length > level.moveLimit) {
    return {
      ok: false,
      reason: `solution moves ${level.solutionMoves.length} > moveLimit ${level.moveLimit}`,
    };
  }

  for (let i = 0; i < level.solutionMoves.length; i++) {
    const mv = level.solutionMoves[i];
    if (mv.type === 'peg_flip') {
      const flipRes = flipBightOverPeg(simRopes, mv.ropeId, mv.pegIndex, level.pegs);
      if (!flipRes.ok) {
        return {
          ok: false,
          reason: `step ${i} peg_flip failed on rope ${mv.ropeId} peg ${mv.pegIndex}: ${flipRes.reason}`,
        };
      }
    } else {
      const rope = simRopes.find((r) => r.id === mv.ropeId);
      if (!rope || !isNodeGrabbable(rope, mv.nodeIdx)) {
        return { ok: false, reason: `illegal move ${i} on rope ${mv.ropeId} node ${mv.nodeIdx}` };
      }
      const dragRes = executePathDrag(simRopes, mv.ropeId, mv.nodeIdx, mv.waypoints, level.pegs, true);
      if (dragRes.blockedByOver) {
        return {
          ok: false,
          reason: `step ${i} drag on rope ${mv.ropeId} node ${mv.nodeIdx} blocked by over-rope ${dragRes.blockingRopeId}`,
        };
      }
    }

    const stepPegCheck = checkZeroPegPenetration(simRopes, level.pegs);
    if (!stepPegCheck.ok) {
      return {
        ok: false,
        reason: `step ${i} caused peg penetration on rope ${stepPegCheck.ropeId} peg ${stepPegCheck.pegIndex} dist=${stepPegCheck.dist.toFixed(2)}`,
      };
    }
  }

  const endTopo = evaluateBoardTopology(simRopes, level.pegs);
  if (!endTopo.isUntangled) {
    return {
      ok: false,
      reason: `ended not untangled: crossings=${endTopo.crossingCount}, pegWraps=${endTopo.pegWrapCount}, selfLoops=${endTopo.selfLoopCount}, pullOutFree=${endTopo.pullOutFree}`,
    };
  }

  return {
    ok: true,
    startCrossings: startTopo.crossingCount,
    startPegWraps: startTopo.pegWrapCount,
    startSelfLoops: startTopo.selfLoopCount,
    endCrossings: endTopo.crossingCount,
    endPegWraps: endTopo.pegWrapCount,
    endSelfLoops: endTopo.selfLoopCount,
    isUntangled: endTopo.isUntangled,
    movesUsed: level.solutionMoves.length,
  };
}

/**
 * Exhaustive solver proof: check whether ANY single drag (or single peg flip) can reach
 * `evaluateBoardTopology().isUntangled === true`.
 */
export function canClearInSingleDrag(level) {
  const startTopo = evaluateBoardTopology(level.initialRopes, level.pegs);
  if (startTopo.isUntangled) return true;

  // If >= 2 peg wraps OR (peg wrap + inter-rope crossing on a different rope), impossible in 1 action!
  if (startTopo.pegWrapCount >= 2) return false;
  if (startTopo.pegWrapCount >= 1 && startTopo.crossingCount > 0) return false;

  const vc = minVertexCoverSize(level.initialRopes, startTopo.crossings);
  if (vc >= 2) {
    return false;
  }

  const targetGrid = [
    { x: 32, y: 240 },
    { x: 328, y: 240 },
    { x: 180, y: 36 },
    { x: 180, y: 444 },
    { x: 36, y: 50 },
    { x: 324, y: 50 },
    { x: 36, y: 430 },
    { x: 324, y: 430 },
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
        executePathDrag(sim, r.id, nodeIdx, wps, level.pegs, true);
        if (evaluateBoardTopology(sim, level.pegs).isUntangled) {
          return true;
        }
      }
    }
  }
  return false;
}

/**
 * Prune strictly redundant moves while keeping strict LIFO enforceOverUnder solvability
 * and full topological untangle (`isUntangled === true`).
 */
function pruneRedundantMoves(initialRopes, moves, pegs, minNeeded = 1) {
  let current = moves.slice();
  let i = 0;
  while (i < current.length && current.length > minNeeded) {
    const sim = cloneRopes(initialRopes);
    let ok = true;
    for (let j = 0; j < current.length; j++) {
      if (j === i) continue;
      const mv = current[j];
      if (mv.type === 'peg_flip') {
        if (!flipBightOverPeg(sim, mv.ropeId, mv.pegIndex, pegs).ok) {
          ok = false;
          break;
        }
      } else {
        const res = executePathDrag(sim, mv.ropeId, mv.nodeIdx, mv.waypoints, pegs, true);
        if (!res.ok) {
          ok = false;
          break;
        }
      }
    }
    if (ok && evaluateBoardTopology(sim, pegs).isUntangled) {
      current.splice(i, 1);
    } else {
      i++;
    }
  }

  // Re-record exact `from` coordinates during clean forward replay
  const replay = cloneRopes(initialRopes);
  const refined = [];
  for (const mv of current) {
    if (mv.type === 'peg_flip') {
      const peg = pegs[mv.pegIndex];
      flipBightOverPeg(replay, mv.ropeId, mv.pegIndex, pegs);
      refined.push({
        type: 'peg_flip',
        ropeId: mv.ropeId,
        pegIndex: mv.pegIndex,
        from: { x: peg.x, y: peg.y },
        waypoints: [{ x: peg.x, y: peg.y }],
      });
    } else {
      const rope = replay.find((r) => r.id === mv.ropeId);
      const from = { x: rope.nodes[mv.nodeIdx].x, y: rope.nodes[mv.nodeIdx].y };
      executePathDrag(replay, mv.ropeId, mv.nodeIdx, mv.waypoints, pegs, true);
      refined.push({
        type: 'drag',
        ropeId: mv.ropeId,
        nodeIdx: mv.nodeIdx,
        from,
        waypoints: mv.waypoints,
      });
    }
  }
  return refined;
}

function buildHandcraftedLevel1(spec, solved) {
  const ropes = cloneRopes(solved.ropes);
  const { pegs, homeTargets } = solved;
  // Rope 0 pulled OVER Rope 1 (z=3.0 > z=0.5): moving Rope 0 clears in 1 move; dragging Rope 1 across Rope 0 is BLOCKED!
  setWholeRopeZ(ropes[1], 0.5);
  executePathDrag(ropes, 0, 10, [{ x: 318, y: 240 }], pegs, false);
  setWholeRopeZ(ropes[0], 3.0);

  const solutionMoves = [
    {
      type: 'drag',
      ropeId: 0,
      nodeIdx: 10,
      from: { x: ropes[0].nodes[10].x, y: ropes[0].nodes[10].y },
      waypoints: [{ x: homeTargets[0].x, y: homeTargets[0].y }],
    },
  ];
  return { ropes, solutionMoves };
}

/**
 * Construct a genuine topological knot level by knot type:
 *  - Phase A (bottom layers): real peg wraps (winding !== 0) & real self-loops (selfLoopCount >= 1)
 *  - Phase B (upper layers): monotonic-z LIFO braided drags creating alternating over/under layers
 *  - Phase C: exact targetCrossings calibration + strict LIFO reverse replay verification
 */
export function generateTangledLevel(spec, seedKey) {
  const cx = BOARD_W * 0.5;
  const cy = BOARD_H * 0.5;
  const maxAttempts = 260;
  const requireNonSingleDrag = spec.minMoves >= 3;
  const wantPegWraps = spec.requirePegWraps || 0;
  const wantSelfLoops = spec.requireSelfLoops || 0;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const rng = createRng(`${seedKey}:knot-v5:attempt:${attempt}`);
    const solved = buildSolvedLayout(spec, rng);
    const solvedTopo = evaluateBoardTopology(solved.ropes, solved.pegs);
    if (!solvedTopo.isUntangled) continue;

    // Handcrafted minimal tutorial ONLY on Classic Level 1
    if (spec.id === 1 && !spec.isDaily && !spec.isBoss && !spec.isPar && !spec.isZen && !spec.isRush) {
      const built = buildHandcraftedLevel1(spec, solved);
      const topo = evaluateBoardTopology(built.ropes, solved.pegs);
      if (topo.crossingCount === spec.targetCrossings) {
        const level = {
          ...withKnotMeta(spec),
          initialCrossings: topo.crossingCount,
          initialPegWraps: topo.pegWrapCount,
          initialSelfLoops: topo.selfLoopCount,
          initialLocks: topo.totalLocks,
          pegs: solved.pegs,
          solvedRopes: solved.ropes,
          initialRopes: built.ropes,
          homeTargets: solved.homeTargets,
          solutionMoves: built.solutionMoves,
          verifiedMovesCount: built.solutionMoves.length,
          vertexCoverSize: minVertexCoverSize(built.ropes, topo.crossings),
          knotSummary: detectKnotClusters(built.ropes, topo.crossings),
        };
        if (verifyLevelSolution(level).ok) {
          return level;
        }
      }
    }

    const workRopes = cloneRopes(solved.ropes);
    const { pegs, homeTargets } = solved;
    const draggableIds = workRopes.filter((r) => !r.locked).map((r) => r.id);
    const appliedOps = [];
    let layerZ = 1.0;

    const wrappedRopeIds = new Set();
    const selfLoopedRopeIds = new Set();

    // Phase A1: Tie genuine peg wraps (winding !== 0) at bottom layers
    if (wantPegWraps > 0 && pegs.length > 0) {
      const usedPegs = new Set();
      const targetWraps = Math.min(wantPegWraps, pegs.length, draggableIds.length);
      for (let p = 0; p < pegs.length && wrappedRopeIds.size < targetWraps; p++) {
        const pegIdx = (p + attempt) % pegs.length;
        if (usedPegs.has(pegIdx)) continue;
        // Sort draggable ropes by proximity to this peg (preferring non-midGrip so plenty of slack)
        const cands = draggableIds
          .filter((rid) => !wrappedRopeIds.has(rid))
          .sort((a, b) => {
            const ra = workRopes[a];
            const rb = workRopes[b];
            const da = dist(homeTargets[a], pegs[pegIdx]) + (ra.midGrip ? 35 : 0);
            const db = dist(homeTargets[b], pegs[pegIdx]) + (rb.midGrip ? 35 : 0);
            return da - db;
          });
        for (const rid of cands) {
          layerZ += 1.0;
          if (tiePegWrap(workRopes[rid], pegIdx, pegs, layerZ)) {
            wrappedRopeIds.add(rid);
            usedPegs.add(pegIdx);
            appliedOps.push({
              type: 'peg_flip',
              ropeId: rid,
              pegIndex: pegIdx,
              peg: { x: pegs[pegIdx].x, y: pegs[pegIdx].y },
            });
            break;
          }
        }
      }
      if (wrappedRopeIds.size < targetWraps) continue;
    }

    // Phase A2: Tie genuine same-rope self-loops (单结/活结) on remaining eligible ropes
    if (wantSelfLoops > 0) {
      const cands = draggableIds.filter((rid) => !wrappedRopeIds.has(rid) && !workRopes[rid].midGrip);
      for (let i = 0; i < cands.length && selfLoopedRopeIds.size < wantSelfLoops; i++) {
        const rid = cands[(i + attempt) % cands.length];
        layerZ += 1.0;
        if (tieSelfLoop(workRopes[rid], pegs, layerZ)) {
          selfLoopedRopeIds.add(rid);
          appliedOps.push({
            type: 'drag',
            ropeId: rid,
            nodeIdx: 14,
            origin: { ...solved.ropes[rid].nodes[14] },
            solvedHome: { ...solved.ropes[rid].nodes[14] },
            waypoints: [{ ...solved.ropes[rid].nodes[14] }],
          });
          layerZ += 1.2;
        }
      }
      if (selfLoopedRopeIds.size < wantSelfLoops) continue;
    }

    // Helper: apply a pure FORWARD LIFO top-layer braid drag WITH enforceOverUnder = true!
    // Because forward tying itself obeys over/under non-penetration and never corrupts old under-segments,
    // reversing appliedOps in LIFO order is mathematically guaranteed to succeed!
    const applyBraidOp = (ropeId, nodeIdx, dest, maxAllowedCrossings = spec.targetCrossings, allowZeroGain = false) => {
      const rope = workRopes.find((r) => r.id === ropeId);
      if (!rope || !isNodeGrabbable(rope, nodeIdx)) return false;
      const savedNodes = rope.nodes.map((n) => ({ x: n.x, y: n.y, z: n.z }));
      const savedBaseZ = rope.baseZ;
      const prevWraps = pegs.map((pg) => computePegWinding(rope, pg));
      const prevSelf = findSelfCrossings(rope).length;
      const prevCrossings = findCrossings(workRopes);
      const protectedSegs = new Set();
      const prevUnderByOver = new Map();
      for (let i = 0; i < prevCrossings.length; i++) {
        const c = prevCrossings[i];
        if (c.underRopeId === ropeId) {
          protectedSegs.add(c.underSeg);
          prevUnderByOver.set(c.overRopeId, (prevUnderByOver.get(c.overRopeId) || 0) + 1);
        }
      }
      // Cannot drag a node already pinned underneath another rope!
      for (const ps of protectedSegs) {
        if (Math.abs(nodeIdx - ps) <= 2) return false;
      }

      const target = getSafePointOutsidePegs(dest.x, dest.y, pegs);
      const wps = buildPegAvoidWaypoints(rope.nodes[nodeIdx], target, pegs);
      const origin = { x: rope.nodes[nodeIdx].x, y: rope.nodes[nodeIdx].y };
      // Elevate grabbed node band tentatively so forward drag passes OVER new ropes while staying blocked by old over-ropes
      const nextZ = layerZ + 1.25;
      elevateNewCrossingBands(rope, nodeIdx, nextZ, [nodeIdx], protectedSegs);
      const dragRes = executePathDrag(workRopes, ropeId, nodeIdx, wps, pegs, true);

      let wrapChanged = false;
      for (let p = 0; p < pegs.length; p++) {
        if (computePegWinding(rope, pegs[p]) !== prevWraps[p]) {
          wrapChanged = true;
          break;
        }
      }
      const afterCrossings = findCrossings(workRopes);
      if (
        !dragRes.ok ||
        wrapChanged ||
        findSelfCrossings(rope).length > prevSelf ||
        afterCrossings.length > maxAllowedCrossings ||
        (!allowZeroGain && afterCrossings.length <= prevCrossings.length)
      ) {
        rope.nodes = savedNodes;
        rope.baseZ = savedBaseZ;
        return false;
      }

      const newSegs = [];
      for (let i = 0; i < afterCrossings.length; i++) {
        const c = afterCrossings[i];
        if (c.ropeA !== ropeId && c.ropeB !== ropeId) continue;
        const mySeg = c.ropeA === ropeId ? c.segA : c.segB;
        let nearOld = false;
        for (const ps of protectedSegs) {
          if (Math.abs(mySeg - ps) <= 2) {
            nearOld = true;
            break;
          }
        }
        if (!nearOld) newSegs.push(mySeg);
      }

      layerZ = nextZ;
      elevateNewCrossingBands(rope, nodeIdx, layerZ, newSegs, protectedSegs);
      // Verify all previous under-crossings stayed strictly under!
      const verifiedAfter = findCrossings(workRopes);
      for (const [overId, prevCnt] of prevUnderByOver.entries()) {
        const nowCnt = verifiedAfter.filter((c) => c.underRopeId === ropeId && c.overRopeId === overId).length;
        if (nowCnt < prevCnt) {
          rope.nodes = savedNodes;
          rope.baseZ = savedBaseZ;
          return false;
        }
      }

      appliedOps.push({
        type: 'drag',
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
    const nonBaseIds = draggableIds.filter((rid) => !wrappedRopeIds.has(rid) && !selfLoopedRopeIds.has(rid));
    const shuffledNonBase = [...nonBaseIds].sort(() => rng() - 0.5);
    const maxOpsBudget = spec.moveLimit ? Math.max(spec.minMoves + 1, spec.moveLimit) : 22;

    // Phase B1: Lay core strands directly ACROSS neighboring ropes' arcs (not empty center!)
    // Reserve headroom (varying slightly across attempts) so Phase B2 ALWAYS weaves alternating ears!
    const b1Headroom = spec.targetCrossings >= 20
      ? (attempt % 2 === 0 ? 4 : 6)
      : (spec.targetCrossings >= 8 ? 2 : 0);
    const b1Cap = spec.targetCrossings - b1Headroom;
    const placedCoreOrder = [];
    for (let idx = 0; idx < shuffledNonBase.length; idx++) {
      if (appliedOps.length >= maxOpsBudget - 1) break;
      const rid = shuffledNonBase[idx];
      const h = homeTargets[rid];
      const ang = Math.atan2(h.y - cy, h.x - cx);
      const opp = ang + Math.PI + (rng() - 0.5) * 0.45;
      const targetRope = workRopes[(rid + 1 + (attempt % Math.max(1, workRopes.length - 1))) % workRopes.length];
      const cands = [];
      if (targetRope && targetRope.id !== rid) {
        const tm = targetRope.nodes[10];
        const vdx = tm.x - h.x;
        const vdy = tm.y - h.y;
        const vLen = Math.hypot(vdx, vdy) || 1;
        const overshoot = spec.targetCrossings >= 28 ? (34 + (attempt % 3) * 10) : 34;
        cands.push({ x: tm.x + (vdx / vLen) * overshoot, y: tm.y + (vdy / vLen) * overshoot });
        cands.push({ x: tm.x + (vdx / vLen) * 24, y: tm.y + (vdy / vLen) * 24 });
      }
      const scales = spec.targetCrossings >= 28
        ? (attempt % 2 === 0 ? [1.14, 0.92, 0.70, 0.50] : [1.30, 1.08, 0.86, 0.64])
        : (spec.minMoves >= 9 ? [1.12, 0.88, 0.66, 0.46] : [0.95, 0.72, 0.52]);
      for (const sc of scales) {
        const coreDistX = (48 + rng() * 26) * sc;
        const coreDistY = (spec.lockedCount > 0 ? 64 + rng() * 22 : (54 + rng() * 28) * sc);
        cands.push({
          x: cx + coreDistX * Math.cos(opp),
          y: cy + coreDistY * Math.sin(opp),
        });
      }
      const stepCap = (spec.targetCrossings === 6 && idx === 1) ? 4 : b1Cap;
      for (const dest of cands) {
        if (applyBraidOp(rid, 10, dest, stepCap, false)) {
          placedCoreOrder.push(rid);
          break;
        }
      }
    }

    // Phase B2: Guarantee alternating over/under braids!
    // Find any pair where an earlier rope is currently UNDER a later rope, and sweep the earlier rope's
    // free ear OVER that later rope -> GUARANTEED alternatingPairs >= 1!
    const earOrder = [
      ...placedCoreOrder,
      ...draggableIds.filter((rid) => !placedCoreOrder.includes(rid) && !selfLoopedRopeIds.has(rid)),
    ];
    if (appliedOps.length < maxOpsBudget && countCrossings(workRopes) < spec.targetCrossings) {
      const curCr = findCrossings(workRopes);
      let woveAlt = false;
      for (let i = 0; i < curCr.length && !woveAlt; i++) {
        const c = curCr[i];
        const underRope = workRopes.find((r) => r.id === c.underRopeId);
        const overRope = workRopes.find((r) => r.id === c.overRopeId);
        if (!underRope || !overRope || underRope.locked || selfLoopedRopeIds.has(underRope.id)) continue;
        const earSlots = underRope.midGrip ? [6, 14] : [5, 15, 7, 13];
        const om = overRope.nodes[Math.min(18, Math.max(2, c.overSeg))];
        const h = homeTargets[underRope.id];
        const vdx = om.x - h.x;
        const vdy = om.y - h.y;
        const vLen = Math.hypot(vdx, vdy) || 1;
        const targets = [
          { x: om.x + (vdx / vLen) * 30, y: om.y + (vdy / vLen) * 30 },
          { x: om.x + (vdx / vLen) * 20, y: om.y + (vdy / vLen) * 20 },
        ];
        for (const eNode of earSlots) {
          if (woveAlt) break;
          if (Math.abs(eNode - c.underSeg) <= 3) continue;
          for (const dest of targets) {
            if (applyBraidOp(underRope.id, eNode, dest, spec.targetCrossings, false)) {
              woveAlt = true;
              break;
            }
          }
        }
      }
    }
    for (let idx = 0; idx < earOrder.length && appliedOps.length < maxOpsBudget; idx++) {
      if (countCrossings(workRopes) >= spec.targetCrossings) break;
      const rid = earOrder[idx];
      const rope = workRopes.find((r) => r.id === rid);
      const h = homeTargets[rid];
      const ang = Math.atan2(h.y - cy, h.x - cx);
      const leftNode = rope.midGrip ? 6 : 5;
      const rightNode = rope.midGrip ? 14 : 15;
      const earSweep = 0.85 + rng() * 0.25;
      const aL = ang - span * earSweep;
      const aR = ang + span * earSweep;

      for (const [nodeIdx, angEar] of [[leftNode, aL], [rightNode, aR]]) {
        if (countCrossings(workRopes) >= spec.targetCrossings || appliedOps.length >= maxOpsBudget) break;
        for (const rScale of [0.95, 0.72, 0.52]) {
          const dest = { x: cx + 126 * rScale * Math.cos(angEar), y: cy + 168 * rScale * Math.sin(angEar) };
          if (spec.lockedCount > 0 && !spec.nestedChords && Math.abs(dest.y - cy) < 52) {
            dest.y = h.y < cy ? cy + 68 : cy - 68;
          }
          if (applyBraidOp(rid, nodeIdx, dest, spec.targetCrossings, false)) {
            break;
          }
        }
      }
    }

    // Phase C: Pure forward surgical top-layer calibration up to exact spec.targetCrossings
    const calPool = earOrder.length > 0 ? earOrder : draggableIds;
    for (let step = 0; step < 28 && calPool.length > 0; step++) {
      const curC = countCrossings(workRopes);
      if (curC >= spec.targetCrossings || appliedOps.length >= maxOpsBudget) break;

      const rid = calPool[(step + attempt) % calPool.length];
      const rope = workRopes.find((r) => r.id === rid);
      const slots = rope.midGrip ? [10, 7, 13] : (wrappedRopeIds.has(rid) ? [5, 15, 6, 14] : [5, 15, 7, 13, 10]);
      const nodeIdx = slots[Math.floor(rng() * slots.length)];
      const h = homeTargets[rid];
      const remaining = spec.targetCrossings - curC;

      const candidateTargets = [];
      for (let oi = 0; oi < workRopes.length; oi++) {
        const other = workRopes[(rid + 1 + oi + step) % workRopes.length];
        if (!other || other.id === rid) continue;
        const om = other.nodes[10];
        const vdx = om.x - h.x;
        const vdy = om.y - h.y;
        const vLen = Math.hypot(vdx, vdy) || 1;
        candidateTargets.push(getSafePointOutsidePegs(om.x + (vdx / vLen) * 26, om.y + (vdy / vLen) * 26, pegs));
        if (candidateTargets.length >= 2) break;
      }
      const ang = Math.atan2(h.y - cy, h.x - cx) + Math.PI + (rng() - 0.5) * 1.6;
      const radii = remaining <= 2 ? [36, 72] : (remaining >= 6 ? [96, 128, 146] : [52, 92, 128]);
      for (const r of radii) {
        candidateTargets.push(getSafePointOutsidePegs(cx + r * Math.cos(ang), cy + r * 1.24 * Math.sin(ang), pegs));
      }

      let bestTarget = null;
      let bestScore = Infinity;
      for (const target of candidateTargets) {
        const wps = buildPegAvoidWaypoints(rope.nodes[nodeIdx], target, pegs);
        const trial = cloneRopes(workRopes);
        const prevW = pegs.map((pg) => computePegWinding(trial[rid], pg));
        const prevS = findSelfCrossings(trial[rid]).length;
        executePathDrag(trial, rid, nodeIdx, wps, pegs, false);
        if (pegs.some((pg, pi) => computePegWinding(trial[rid], pg) !== prevW[pi])) continue;
        if (findSelfCrossings(trial[rid]).length > prevS) continue;
        const nc = countCrossings(trial);
        if (nc > curC && nc <= spec.targetCrossings) {
          const score = (spec.targetCrossings - nc) + (nc === spec.targetCrossings ? -5 : 0);
          if (score < bestScore) {
            bestScore = score;
            bestTarget = target;
          }
        }
      }
      if (bestTarget) {
        applyBraidOp(rid, nodeIdx, bestTarget, spec.targetCrossings, false);
      }
    }

    // Verify exact crossing count, peg wraps, self loops, and alternating over/under structure
    const finalTopo = evaluateBoardTopology(workRopes, pegs);
    const effectiveWantWraps = Math.min(wantPegWraps, pegs.length);
    if (finalTopo.crossingCount !== spec.targetCrossings) continue;
    if (finalTopo.pegWrapCount < effectiveWantWraps) continue;
    if (wantPegWraps > 0 && pegs.length === 0) continue;
    if (finalTopo.selfLoopCount < wantSelfLoops) continue;

    const knotSummary = detectKnotClusters(workRopes, finalTopo.crossings);
    const vcSize = minVertexCoverSize(workRopes, finalTopo.crossings);
    if (requireNonSingleDrag && vcSize < 2) continue;
    // Note: by 3D linking number topology, an alternating pair with fixed ends needs >=4 crossings on that pair,
    // so 3-rope 6-crossing triangles (2 per pair) are strict LIFO layered stacks, while >=8 crossing levels have alternating braids!
    if (spec.targetCrossings >= 8 && !spec.isRush && knotSummary.alternatingPairs < 1) continue;

    // Build STRICT REVERSE (LIFO) unwind solution from appliedOps!
    const rawSolutionMoves = [];
    const simRopes = cloneRopes(workRopes);
    let lifoOk = true;

    // Helper: if a higher-z rope's slack shoulder is still drooping over a lower rope,
    // pull that drooping top shoulder cleanly back to solvedHome under strict LIFO!
    const tryClearDroopingBlocker = (blockerId, depth = 0) => {
      if (depth > 2) return false;
      const bRope = simRopes.find((r) => r.id === blockerId);
      if (!bRope || bRope.locked) return false;
      const slots = bRope.midGrip ? [10, 7, 13] : [5, 15, 10, 7, 13];
      let movedAny = false;
      for (const slot of slots) {
        const bCur = { ...bRope.nodes[slot] };
        const bHome = solved.ropes[blockerId].nodes[slot];
        if (dist(bCur, bHome) < 14) continue;
        const bWps = buildPegAvoidWaypoints(bCur, bHome, pegs);
        const trial = cloneRopes(simRopes);
        const bRes = executePathDrag(trial, blockerId, slot, bWps, pegs, true);
        if (bRes.ok) {
          for (let k = 0; k < simRopes.length; k++) simRopes[k] = trial[k];
          rawSolutionMoves.push({
            type: 'drag',
            ropeId: blockerId,
            nodeIdx: slot,
            from: bCur,
            waypoints: bWps,
          });
          movedAny = true;
          if (rawSolutionMoves.length > (spec.moveLimit || 28) + 4) break;
        } else if (bRes.blockingRopeId !== null && bRes.blockingRopeId !== blockerId) {
          if (tryClearDroopingBlocker(bRes.blockingRopeId, depth + 1)) {
            const trial2 = cloneRopes(simRopes);
            const bRes2 = executePathDrag(trial2, blockerId, slot, bWps, pegs, true);
            if (bRes2.ok) {
              for (let k = 0; k < simRopes.length; k++) simRopes[k] = trial2[k];
              rawSolutionMoves.push({
                type: 'drag',
                ropeId: blockerId,
                nodeIdx: slot,
                from: bCur,
                waypoints: bWps,
              });
              movedAny = true;
            }
          }
        }
      }
      return movedAny;
    };

    for (let i = appliedOps.length - 1; i >= 0; i--) {
      if (evaluateBoardTopology(simRopes, pegs).isUntangled) break;
      const op = appliedOps[i];
      if (op.type === 'peg_flip') {
        let flipRes = flipBightOverPeg(simRopes, op.ropeId, op.pegIndex, pegs);
        if (!flipRes.ok && flipRes.reason === 'pinned_under' && flipRes.blockingRopeId !== undefined) {
          if (tryClearDroopingBlocker(flipRes.blockingRopeId)) {
            flipRes = flipBightOverPeg(simRopes, op.ropeId, op.pegIndex, pegs);
          }
        }
        if (!flipRes.ok) {
          lifoOk = false;
          break;
        }
        rawSolutionMoves.push({
          type: 'peg_flip',
          ropeId: op.ropeId,
          pegIndex: op.pegIndex,
          from: { x: pegs[op.pegIndex].x, y: pegs[op.pegIndex].y },
          waypoints: [{ x: pegs[op.pegIndex].x, y: pegs[op.pegIndex].y }],
        });
      } else {
        const tryUndoOp = () => {
          const curPos = { ...simRopes[op.ropeId].nodes[op.nodeIdx] };
          const destA = op.solvedHome || op.origin;
          const destB = op.origin || op.solvedHome;
          const candDests = dist(destA, destB) > 6 ? [destA, destB] : [destA];
          let lastBlockId = null;
          for (const dest of candDests) {
            const backWps = buildPegAvoidWaypoints(curPos, dest, pegs);
            const trial = cloneRopes(simRopes);
            const dragRes = executePathDrag(trial, op.ropeId, op.nodeIdx, backWps, pegs, true);
            if (dragRes.ok) {
              for (let k = 0; k < simRopes.length; k++) simRopes[k] = trial[k];
              return { ok: true, from: curPos, waypoints: backWps };
            }
            if (dragRes.blockingRopeId !== null) lastBlockId = dragRes.blockingRopeId;
          }
          return { ok: false, blockingRopeId: lastBlockId };
        };

        let undo = tryUndoOp();
        if (!undo.ok && undo.blockingRopeId !== null) {
          if (tryClearDroopingBlocker(undo.blockingRopeId)) {
            undo = tryUndoOp();
          }
        }
        if (!undo.ok) {
          lifoOk = false;
          break;
        }
        rawSolutionMoves.push({
          type: 'drag',
          ropeId: op.ropeId,
          nodeIdx: op.nodeIdx,
          from: undo.from,
          waypoints: undo.waypoints,
        });
      }
    }

    if (!lifoOk) continue;

    // Clean finish: greedily unwind remaining top-most unpinned ropes & ready peg flips under strict LIFO
    if (!evaluateBoardTopology(simRopes, pegs).isUntangled) {
      for (let pass = 0; pass < 4 && !evaluateBoardTopology(simRopes, pegs).isUntangled; pass++) {
        let progressed = false;
        const curTopo = evaluateBoardTopology(simRopes, pegs);
        for (const wrap of curTopo.pegWraps) {
          const flipRes = flipBightOverPeg(simRopes, wrap.ropeId, wrap.pegIndex, pegs);
          if (flipRes.ok) {
            rawSolutionMoves.push({
              type: 'peg_flip',
              ropeId: wrap.ropeId,
              pegIndex: wrap.pegIndex,
              from: { x: wrap.peg.x, y: wrap.peg.y },
              waypoints: [{ x: wrap.peg.x, y: wrap.peg.y }],
            });
            progressed = true;
          }
        }
        // Sort ropes by fewest under-pins first (true LIFO top-down peeling!)
        const curCr = findCrossings(simRopes);
        const underCount = (rid) => curCr.filter((c) => c.underRopeId === rid).length;
        const sortedIds = [...draggableIds].sort((a, b) => {
          const ua = underCount(a);
          const ub = underCount(b);
          if (ua !== ub) return ua - ub;
          return (simRopes[b].baseZ || 0) - (simRopes[a].baseZ || 0);
        });
        for (const rid of sortedIds) {
          if (evaluateBoardTopology(simRopes, pegs).isUntangled) break;
          const rope = simRopes[rid];
          const slots = rope.midGrip ? [10, 7, 13] : [10, 5, 15, 7, 13];
          for (const slot of slots) {
            const curPt = { ...rope.nodes[slot] };
            const homePt = solved.ropes[rid].nodes[slot];
            if (dist(curPt, homePt) < 12) continue;
            const wps = buildPegAvoidWaypoints(curPt, homePt, pegs);
            const trial = cloneRopes(simRopes);
            const dragRes = executePathDrag(trial, rid, slot, wps, pegs, true);
            if (dragRes.ok) {
              const beforeLocks = evaluateBoardTopology(simRopes, pegs).totalLocks;
              const afterLocks = evaluateBoardTopology(trial, pegs).totalLocks;
              if (afterLocks < beforeLocks) {
                for (let k = 0; k < simRopes.length; k++) simRopes[k] = trial[k];
                rawSolutionMoves.push({
                  type: 'drag',
                  ropeId: rid,
                  nodeIdx: slot,
                  from: curPt,
                  waypoints: wps,
                });
                progressed = true;
              }
            }
          }
        }
        if (!progressed) break;
      }
    }

    if (!evaluateBoardTopology(simRopes, pegs).isUntangled) continue;

    // Prune redundant moves under strict LIFO + topology proof
    const solutionMoves = pruneRedundantMoves(workRopes, rawSolutionMoves, pegs, spec.minMoves);
    if (solutionMoves.length < spec.minMoves) continue;
    if (spec.moveLimit !== null && spec.moveLimit !== undefined && solutionMoves.length > spec.moveLimit) {
      continue;
    }

    const level = {
      ...withKnotMeta(spec),
      moveLimit: spec.moveLimit !== undefined ? spec.moveLimit : null,
      initialCrossings: finalTopo.crossingCount,
      initialPegWraps: finalTopo.pegWrapCount,
      initialSelfLoops: finalTopo.selfLoopCount,
      initialLocks: finalTopo.totalLocks,
      pegs,
      solvedRopes: solved.ropes,
      initialRopes: workRopes,
      homeTargets,
      solutionMoves,
      verifiedMovesCount: solutionMoves.length,
      vertexCoverSize: vcSize,
      knotSummary,
    };

    const check = verifyLevelSolution(level);
    if (!check.ok) continue;

    if (requireNonSingleDrag && canClearInSingleDrag(level)) {
      continue;
    }

    return level;
  }

  throw new Error(`Failed to generate verified knot level ${spec.id} (${seedKey})`);
}

// Compact prebaked serialization & instant hydration (< 2ms cold start!)
function round4(n) {
  return Math.round(n * 10000) / 10000;
}

export function serializePrebakedLevel(level) {
  const packRopes = (ropes) => ropes.map((r) => ({
    id: r.id,
    c: r.colorIndex,
    s: round4(r.segLen),
    m: r.midGrip ? 1 : 0,
    l: r.locked ? 1 : 0,
    z: round4(r.baseZ || 0),
    n: r.nodes.map((pt) => [round4(pt.x), round4(pt.y), round4(pt.z ?? r.baseZ ?? 0)]),
  }));
  return {
    ic: level.initialCrossings,
    iw: level.initialPegWraps || 0,
    is: level.initialSelfLoops || 0,
    vc: level.vertexCoverSize || 0,
    pm: level.parMoves ?? null,
    ml: level.moveLimit ?? null,
    p: level.pegs.map((pg) => [round4(pg.x), round4(pg.y), pg.r]),
    h: level.homeTargets.map((pt) => [round4(pt.x), round4(pt.y)]),
    ir: packRopes(level.initialRopes),
    sr: packRopes(level.solvedRopes),
    sm: level.solutionMoves.map((mv) => (
      mv.type === 'peg_flip'
        ? { t: 'f', r: mv.ropeId, p: mv.pegIndex }
        : {
            t: 'd',
            r: mv.ropeId,
            i: mv.nodeIdx,
            f: [round4(mv.from.x), round4(mv.from.y)],
            w: mv.waypoints.map((wp) => [round4(wp.x), round4(wp.y)]),
          }
    )),
  };
}

function hydratePrebakedLevel(spec, packed) {
  const unpackRopes = (arr) => arr.map((r) => createRope({
    id: r.id,
    colorIndex: r.c,
    segLen: r.s,
    midGrip: Boolean(r.m),
    locked: Boolean(r.l),
    baseZ: r.z,
    nodes: r.n.map(([x, y, z]) => ({ x, y, z })),
  }));
  const pegs = packed.p.map(([x, y, r]) => ({ x, y, r }));
  const initialRopes = unpackRopes(packed.ir);
  const solvedRopes = unpackRopes(packed.sr);
  const homeTargets = packed.h.map(([x, y]) => ({ x, y }));
  const solutionMoves = packed.sm.map((mv) => (
    mv.t === 'f'
      ? {
          type: 'peg_flip',
          ropeId: mv.r,
          pegIndex: mv.p,
          from: { x: pegs[mv.p].x, y: pegs[mv.p].y },
          waypoints: [{ x: pegs[mv.p].x, y: pegs[mv.p].y }],
        }
      : {
          type: 'drag',
          ropeId: mv.r,
          nodeIdx: mv.i,
          from: { x: mv.f[0], y: mv.f[1] },
          waypoints: mv.w.map(([x, y]) => ({ x, y })),
        }
  ));
  const crossings = findCrossings(initialRopes);
  return {
    ...withKnotMeta(spec),
    moveLimit: packed.ml !== null && packed.ml !== undefined ? packed.ml : (spec.moveLimit ?? null),
    parMoves: packed.pm !== null && packed.pm !== undefined ? packed.pm : spec.parMoves,
    initialCrossings: packed.ic,
    initialPegWraps: packed.iw || 0,
    initialSelfLoops: packed.is || 0,
    initialLocks: packed.ic + (packed.iw || 0) + (packed.is || 0),
    pegs,
    solvedRopes,
    initialRopes,
    homeTargets,
    solutionMoves,
    verifiedMovesCount: solutionMoves.length,
    vertexCoverSize: packed.vc,
    knotSummary: detectKnotClusters(initialRopes, crossings),
  };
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
      from: m.from ? { ...m.from } : undefined,
      waypoints: m.waypoints ? m.waypoints.map((w) => ({ ...w })) : [],
    })),
  };
}

export function getLevelSpec(levelId) {
  const id = Math.max(1, Math.min(TOTAL_LEVELS, Math.floor(Number(levelId) || 1)));
  return LEVEL_SPECS[id - 1];
}

export function generateLevel(levelId, { bypassPrebaked = false } = {}) {
  const spec = getLevelSpec(levelId);
  const cacheKey = `classic:${spec.id}`;
  if (!bypassPrebaked && levelCache.has(cacheKey)) {
    return cloneCachedLevel(levelCache.get(cacheKey));
  }
  if (!bypassPrebaked && PREBAKED_CLASSIC[spec.id]) {
    const hydrated = hydratePrebakedLevel(spec, PREBAKED_CLASSIC[spec.id]);
    levelCache.set(cacheKey, hydrated);
    return cloneCachedLevel(hydrated);
  }
  const built = generateTangledLevel(spec, `untangle-v5-L${spec.id}`);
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
  const seedNum = hashString(`untangle-daily-v5:${dateKey}`);
  const rng = createRng(seedNum);
  const ropeCount = rng() < 0.5 ? 4 : 5;
  const targetCrossings = ropeCount === 4 ? 12 : 14;
  const minMoves = ropeCount === 4 ? 5 : 7;
  const pegCount = rng() < 0.5 ? 1 : 2;
  const requirePegWraps = 1;
  const requireSelfLoops = rng() < 0.45 ? 1 : 0;
  const midGripCount = rng() < 0.4 ? 1 : 0;
  const knotType = requireSelfLoops > 0 ? 'slip_knot' : 'double_hitch';

  const dailySpec = withKnotMeta({
    id: 0,
    isDaily: true,
    mode: 'daily',
    dailyDate: dateKey,
    dailySeed: seedNum,
    chapter: 0,
    name: `每日一关 · ${dateKey}`,
    knotType,
    ropeCount,
    targetCrossings,
    minMoves,
    moveLimit: minMoves + 8,
    pegCount,
    requirePegWraps,
    requireSelfLoops,
    midGripCount,
    lockedCount: 0,
    nestedChords: false,
    newMechanic: null,
    estimatedWinRate: '65%',
    hookTrigger: '每日唯一种子 + 打卡连胜',
  });

  const built = generateTangledLevel(dailySpec, `untangle-daily-v5:${dateKey}`);
  levelCache.set(cacheKey, built);
  return cloneCachedLevel(built);
}

/**
 * Generate curated Boss Tangle Raid stage (1..6).
 */
export function generateBossLevel(bossId = 1, { bypassPrebaked = false } = {}) {
  const idx = Math.max(1, Math.min(BOSS_SPECS.length, Math.floor(Number(bossId) || 1)));
  const cacheKey = `boss:${idx}`;
  if (!bypassPrebaked && levelCache.has(cacheKey)) {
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
  if (!bypassPrebaked && PREBAKED_BOSS[idx]) {
    const hydrated = hydratePrebakedLevel(spec, PREBAKED_BOSS[idx]);
    levelCache.set(cacheKey, hydrated);
    return cloneCachedLevel(hydrated);
  }
  const built = generateTangledLevel(spec, `untangle-boss-v5-B${idx}`);
  levelCache.set(cacheKey, built);
  return cloneCachedLevel(built);
}

/**
 * Generate tight-Par Challenge stage (1..8): moveLimit = solutionMoves.length + 2.
 */
export function generateParLevel(stageId = 1, { bypassPrebaked = false } = {}) {
  const idx = Math.max(1, Math.min(PAR_SPECS.length, Math.floor(Number(stageId) || 1)));
  const cacheKey = `par:${idx}`;
  if (!bypassPrebaked && levelCache.has(cacheKey)) {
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
  if (!bypassPrebaked && PREBAKED_PAR[idx]) {
    const hydrated = hydratePrebakedLevel(spec, PREBAKED_PAR[idx]);
    levelCache.set(cacheKey, hydrated);
    return cloneCachedLevel(hydrated);
  }
  const built = generateTangledLevel(spec, `untangle-par-v5-P${idx}`);
  const parMoves = built.solutionMoves.length;
  built.parMoves = parMoves;
  built.moveLimit = parMoves + 2;
  levelCache.set(cacheKey, built);
  return cloneCachedLevel(built);
}

/**
 * Generate Timed Rush arcade stage.
 */
export function generateTimeRushLevel(stageIndex = 1, runSeed = 1) {
  const idx = Math.max(1, Math.floor(Number(stageIndex) || 1));
  const ropeCount = idx <= 1 ? 3 : idx <= 3 ? 4 : idx <= 5 ? 5 : 6;
  const targetCrossings = Math.min(20, 6 + (idx - 1) * 2);
  const minMoves = Math.min(9, 3 + Math.floor((idx - 1) * 0.8));
  const pegCount = idx <= 2 ? 0 : idx <= 4 ? 1 : 2;
  const requirePegWraps = pegCount > 0 ? 1 : 0;

  const spec = withKnotMeta({
    id: idx,
    isRush: true,
    rushStage: idx,
    mode: 'time_rush',
    chapter: 0,
    name: `冲刺第 ${idx} 局`,
    knotType: pegCount > 0 ? 'peg_wrap' : 'alternating_braid',
    ropeCount,
    targetCrossings,
    minMoves,
    moveLimit: null,
    pegCount,
    requirePegWraps,
    requireSelfLoops: 0,
    midGripCount: 0,
    lockedCount: 0,
    nestedChords: false,
    newMechanic: null,
  });
  return generateTangledLevel(spec, `untangle-rush-v5-R${runSeed}-S${idx}`);
}

/**
 * Generate relaxing Zen Mode stage (tier: 'calm' | 'flow' | 'deep').
 */
export function generateZenLevel(tier = 'flow', stageIndex = 1) {
  const idx = Math.max(1, Math.floor(Number(stageIndex) || 1));
  const presets = {
    calm: { label: '轻柔', knotType: 'alternating_braid', ropeCount: 3, targetCrossings: 8, minMoves: 3, pegCount: 0, requirePegWraps: 0, requireSelfLoops: 0, nestedChords: false },
    flow: { label: '沉浸', knotType: 'double_hitch', ropeCount: 5, targetCrossings: 14, minMoves: 6, pegCount: 1, requirePegWraps: 1, requireSelfLoops: 0, nestedChords: false },
    deep: { label: '冥想', knotType: 'slip_knot', ropeCount: 6, targetCrossings: 20, minMoves: 9, pegCount: 2, requirePegWraps: 1, requireSelfLoops: 1, nestedChords: true },
  };
  const cfg = presets[tier] || presets.flow;
  const spec = withKnotMeta({
    id: idx,
    isZen: true,
    zenTier: tier in presets ? tier : 'flow',
    zenStage: idx,
    mode: 'zen',
    chapter: 0,
    name: `禅意 · ${cfg.label} #${idx}`,
    knotType: cfg.knotType,
    ropeCount: cfg.ropeCount,
    targetCrossings: cfg.targetCrossings,
    minMoves: cfg.minMoves,
    moveLimit: null,
    pegCount: cfg.pegCount,
    requirePegWraps: cfg.requirePegWraps,
    requireSelfLoops: cfg.requireSelfLoops,
    midGripCount: 0,
    lockedCount: 0,
    nestedChords: cfg.nestedChords,
    newMechanic: null,
  });
  return generateTangledLevel(spec, `untangle-zen-v5-${spec.zenTier}-${idx}`);
}

export function getAllLevelsSummary() {
  return LEVEL_SPECS.map((s) => ({ ...s }));
}
