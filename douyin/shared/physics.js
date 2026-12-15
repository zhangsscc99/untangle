// 软绳物理模块：分段链 + 双向距离约束迭代 + 障碍排斥 + 松手无回弹收敛
import { clampPointToTwoDisks, pointToSegmentDist } from './geometry.js';

export const SEGMENTS = 16;
export const CONSTRAINT_ITERS = 12;
export const MAX_STEP_DIST = 0.085;
export const BOARD_BOUNDS = { minX: 0.05, maxX: 0.95, minY: 0.06, maxY: 0.94 };
export const ROPE_CLEARANCE = 0.016;

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

/**
 * 仅允许拖绳中段（midOnly）时的节点下标范围（中间 50% 区域：4..12）
 */
export function isNodeGrabbable(rope, nodeIdx, midOnly) {
  const last = rope.nodes.length - 1;
  if (nodeIdx <= 0 || nodeIdx >= last) return false;
  if (!midOnly) return true;
  const lo = Math.floor(last * 0.25);
  const hi = Math.ceil(last * 0.75);
  return nodeIdx >= lo && nodeIdx <= hi;
}

export function createRopeFromNodes(id, colorId, nodes, segLen) {
  const cloned = nodes.map((p) => ({ x: p.x, y: p.y }));
  return {
    id,
    colorId,
    anchorA: { x: cloned[0].x, y: cloned[0].y },
    anchorB: { x: cloned[cloned.length - 1].x, y: cloned[cloned.length - 1].y },
    nodes: cloned,
    segLen,
  };
}

/**
 * 判断某障碍物对某条绳是否起阻挡作用：
 * - 普通障碍钉（colorId === null/undefined）：阻挡所有绳
 * - 同色门禁钉（colorId !== null）：仅允许同色绳穿过，阻挡所有异色绳
 */
export function isObstacleBlockingRope(obstacle, rope) {
  if (obstacle.colorId === null || obstacle.colorId === undefined) return true;
  return obstacle.colorId !== rope.colorId;
}

function pushOutOfObstacles(node, rope, obstacles) {
  if (!obstacles || obstacles.length === 0) return;
  for (let k = 0; k < obstacles.length; k++) {
    const obs = obstacles[k];
    if (!isObstacleBlockingRope(obs, rope)) continue;
    const minDist = obs.r + ROPE_CLEARANCE;
    const dx = node.x - obs.x;
    const dy = node.y - obs.y;
    const dist = Math.hypot(dx, dy);
    if (dist < minDist) {
      if (dist > 1e-6) {
        const s = minDist / dist;
        node.x = obs.x + dx * s;
        node.y = obs.y + dy * s;
      } else {
        node.y = obs.y - minDist;
      }
    }
  }
}

function pushSegmentOutOfObstacles(a, b, aFixed, bFixed, rope, obstacles) {
  if (!obstacles || obstacles.length === 0) return;
  for (let k = 0; k < obstacles.length; k++) {
    const obs = obstacles[k];
    if (!isObstacleBlockingRope(obs, rope)) continue;
    const minDist = obs.r + ROPE_CLEARANCE;
    const res = pointToSegmentDist(obs, a, b);
    if (res.dist < minDist) {
      let nx = res.x - obs.x;
      let ny = res.y - obs.y;
      let len = Math.hypot(nx, ny);
      if (len < 1e-6) {
        // 退化情形：垂直于线段推开
        const sdx = b.x - a.x;
        const sdy = b.y - a.y;
        const slen = Math.hypot(sdx, sdy) || 1;
        nx = -sdy / slen;
        ny = sdx / slen;
        len = 1;
      }
      const push = minDist - res.dist;
      const px = (nx / len) * push;
      const py = (ny / len) * push;
      if (!aFixed && !bFixed) {
        const wA = 1 - res.t;
        const wB = res.t;
        const denom = wA * wA + wB * wB || 1;
        a.x += (px * wA) / denom;
        a.y += (py * wA) / denom;
        b.x += (px * wB) / denom;
        b.y += (py * wB) / denom;
      } else if (!aFixed) {
        a.x += px;
        a.y += py;
      } else if (!bFixed) {
        b.x += px;
        b.y += py;
      }
    }
  }
}

function fabrikSubChain(nodes, startIdx, endIdx, startPos, endPos, segLen) {
  const step = endIdx >= startIdx ? 1 : -1;
  // 从 endPos 回拉到 startIdx，再从 startPos 正推到 endIdx（经典 2-pass FABRIK，收敛极快零拉伸）
  nodes[endIdx].x = endPos.x;
  nodes[endIdx].y = endPos.y;
  for (let i = endIdx - step; step > 0 ? i >= startIdx : i <= startIdx; i -= step) {
    const nxt = nodes[i + step];
    const cur = nodes[i];
    const dx = cur.x - nxt.x;
    const dy = cur.y - nxt.y;
    const d = Math.hypot(dx, dy);
    if (d > segLen && d > 1e-7) {
      const s = segLen / d;
      cur.x = nxt.x + dx * s;
      cur.y = nxt.y + dy * s;
    }
  }
  nodes[startIdx].x = startPos.x;
  nodes[startIdx].y = startPos.y;
  for (let i = startIdx + step; step > 0 ? i <= endIdx : i >= endIdx; i += step) {
    const prv = nodes[i - step];
    const cur = nodes[i];
    const dx = cur.x - prv.x;
    const dy = cur.y - prv.y;
    const d = Math.hypot(dx, dy);
    if (d > segLen && d > 1e-7) {
      const s = segLen / d;
      cur.x = prv.x + dx * s;
      cur.y = prv.y + dy * s;
    }
  }
  nodes[endIdx].x = endPos.x;
  nodes[endIdx].y = endPos.y;
}

/**
 * 对单根绳执行距离约束与障碍投影迭代。
 * pinnedIdx >= 0 时表示该节点正被手指按住拖动。
 */
export function solveRopeConstraints(rope, pinnedIdx = -1, obstacles = [], bounds = BOARD_BOUNDS, iters = CONSTRAINT_ITERS) {
  const nodes = rope.nodes;
  const last = nodes.length - 1;
  const segLen = rope.segLen;
  const hasPin = pinnedIdx > 0 && pinnedIdx < last;
  const pinPos = hasPin ? { x: nodes[pinnedIdx].x, y: nodes[pinnedIdx].y } : null;

  for (let iter = 0; iter < iters; iter++) {
    if (hasPin) {
      fabrikSubChain(nodes, 0, pinnedIdx, rope.anchorA, pinPos, segLen);
      fabrikSubChain(nodes, last, pinnedIdx, rope.anchorB, pinPos, segLen);
    } else {
      // 固定两端
      nodes[0].x = rope.anchorA.x;
      nodes[0].y = rope.anchorA.y;
      nodes[last].x = rope.anchorB.x;
      nodes[last].y = rope.anchorB.y;

      const forward = (iter & 1) === 0;
      const start = forward ? 0 : last - 1;
      const end = forward ? last - 1 : 0;
      const step = forward ? 1 : -1;

      for (let i = start; forward ? i <= end : i >= end; i += step) {
        const a = nodes[i];
        const b = nodes[i + 1];
        const aFixed = i === 0;
        const bFixed = i + 1 === last;

        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 1e-7) {
          const minLen = Math.min(0.018, segLen * 0.25);
          const target = dist > segLen ? segLen : dist < minLen ? minLen : dist;
          if (target !== dist) {
            const diff = (dist - target) / dist;
            if (!aFixed && !bFixed) {
              const hx = dx * diff * 0.5;
              const hy = dy * diff * 0.5;
              a.x += hx;
              a.y += hy;
              b.x -= hx;
              b.y -= hy;
            } else if (!aFixed) {
              a.x += dx * diff;
              a.y += dy * diff;
            } else if (!bFixed) {
              b.x -= dx * diff;
              b.y -= dy * diff;
            }
          }
        }
      }
    }

    // 线段级障碍推离 + 节点边界约束
    if (obstacles && obstacles.length > 0) {
      for (let i = 0; i < last; i++) {
        const aFixed = i === 0 || i === pinnedIdx;
        const bFixed = i + 1 === last || i + 1 === pinnedIdx;
        pushSegmentOutOfObstacles(nodes[i], nodes[i + 1], aFixed, bFixed, rope, obstacles);
      }
    }

    for (let i = 1; i < last; i++) {
      if (i === pinnedIdx) continue;
      const p = nodes[i];
      p.x = clamp(p.x, bounds.minX, bounds.maxX);
      p.y = clamp(p.y, bounds.minY, bounds.maxY);
      pushOutOfObstacles(p, rope, obstacles);
      p.x = clamp(p.x, bounds.minX, bounds.maxX);
      p.y = clamp(p.y, bounds.minY, bounds.maxY);
    }
  }

  // 最终确保端点绝对精确
  nodes[0].x = rope.anchorA.x;
  nodes[0].y = rope.anchorA.y;
  nodes[last].x = rope.anchorB.x;
  nodes[last].y = rope.anchorB.y;
}

/**
 * 拖动指定绳上的节点到目标点（带单步限幅、双圆盘可达投影、障碍避让与软绳连带形变）。
 */
export function dragRopeNode(rope, nodeIdx, target, obstacles = [], bounds = BOARD_BOUNDS, iters = CONSTRAINT_ITERS) {
  const nodes = rope.nodes;
  const last = nodes.length - 1;
  if (nodeIdx <= 0 || nodeIdx >= last) return;

  const cur = nodes[nodeIdx];
  // 1. 棋盘边界限幅
  let tx = clamp(target.x, bounds.minX, bounds.maxX);
  let ty = clamp(target.y, bounds.minY, bounds.maxY);

  // 2. 双圆盘可达预算投影（杜绝绳体撕裂）
  const maxLeft = nodeIdx * rope.segLen * 0.96;
  const maxRight = (last - nodeIdx) * rope.segLen * 0.96;
  const reachable = clampPointToTwoDisks({ x: tx, y: ty }, rope.anchorA, maxLeft, rope.anchorB, maxRight);
  tx = reachable.x;
  ty = reachable.y;

  // 3. 单步位移限幅（杜绝瞬移穿障）
  const ddx = tx - cur.x;
  const ddy = ty - cur.y;
  const stepDist = Math.hypot(ddx, ddy);
  if (stepDist > MAX_STEP_DIST) {
    const s = MAX_STEP_DIST / stepDist;
    tx = cur.x + ddx * s;
    ty = cur.y + ddy * s;
  }

  // 4. 推离阻挡障碍
  const tmp = { x: tx, y: ty };
  pushOutOfObstacles(tmp, rope, obstacles);
  tmp.x = clamp(tmp.x, bounds.minX, bounds.maxX);
  tmp.y = clamp(tmp.y, bounds.minY, bounds.maxY);

  const moveX = tmp.x - cur.x;
  const moveY = tmp.y - cur.y;
  cur.x = tmp.x;
  cur.y = tmp.y;

  // 5. 邻近节点柔和跟随（模拟手感顺滑的软绳牵引）
  const influence = 3;
  for (let offset = 1; offset <= influence; offset++) {
    const falloff = (1 - offset / (influence + 1)) * 0.58;
    const li = nodeIdx - offset;
    if (li > 0) {
      nodes[li].x = clamp(nodes[li].x + moveX * falloff, bounds.minX, bounds.maxX);
      nodes[li].y = clamp(nodes[li].y + moveY * falloff, bounds.minY, bounds.maxY);
      pushOutOfObstacles(nodes[li], rope, obstacles);
    }
    const ri = nodeIdx + offset;
    if (ri < last) {
      nodes[ri].x = clamp(nodes[ri].x + moveX * falloff, bounds.minX, bounds.maxX);
      nodes[ri].y = clamp(nodes[ri].y + moveY * falloff, bounds.minY, bounds.maxY);
      pushOutOfObstacles(nodes[ri], rope, obstacles);
    }
  }

  solveRopeConstraints(rope, nodeIdx, obstacles, bounds, iters);
}

/**
 * 松手后仅做轻微收敛（无回弹），保持玩家摆放的最终形状。
 */
export function settleRopes(ropes, obstacles = [], bounds = BOARD_BOUNDS, iters = 4) {
  for (let i = 0; i < ropes.length; i++) {
    solveRopeConstraints(ropes[i], -1, obstacles, bounds, iters);
  }
}

/**
 * 触控命中：寻找距离触点 p 最近的可拖动绳节点。
 */
export function findNearestGrabbableNode(ropes, p, hitRadius, midOnly = false) {
  let best = null;
  let bestDist = hitRadius;

  for (let r = 0; r < ropes.length; r++) {
    const rope = ropes[r];
    const nodes = rope.nodes;
    for (let i = 0; i < nodes.length - 1; i++) {
      const segHit = pointToSegmentDist(p, nodes[i], nodes[i + 1]);
      if (segHit.dist > bestDist) continue;
      const candidateIdx = segHit.t < 0.5 ? i : i + 1;
      const last = nodes.length - 1;
      const clampedIdx = clamp(candidateIdx, 1, last - 1);
      if (!isNodeGrabbable(rope, clampedIdx, midOnly)) continue;
      bestDist = segHit.dist;
      best = { ropeIdx: r, nodeIdx: clampedIdx, dist: segHit.dist, x: segHit.x, y: segHit.y };
    }
  }

  return best;
}

/**
 * 诊断指标：返回整根绳的最大拉伸比（segDist / segLen），用于测试验证不撕裂。
 */
export function maxStretchRatio(rope) {
  let maxR = 0;
  const nodes = rope.nodes;
  for (let i = 0; i < nodes.length - 1; i++) {
    const d = Math.hypot(nodes[i + 1].x - nodes[i].x, nodes[i + 1].y - nodes[i].y);
    const ratio = d / rope.segLen;
    if (ratio > maxR) maxR = ratio;
  }
  return maxR;
}
