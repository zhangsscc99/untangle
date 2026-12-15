// 几何与交叉判定模块（纯逻辑，零 DOM 依赖，可供 node --test 直接测试）

const EPS = 1e-9;

function cross2d(ax, ay, bx, by) {
  return ax * by - ay * bx;
}

function onSegment(px, py, ax, ay, bx, by) {
  const len = Math.hypot(bx - ax, by - ay);
  if (Math.abs(cross2d(px - ax, py - ay, bx - ax, by - ay)) > EPS * Math.max(1, len)) {
    return false;
  }
  return (
    px >= Math.min(ax, bx) - EPS &&
    px <= Math.max(ax, bx) + EPS &&
    py >= Math.min(ay, by) - EPS &&
    py <= Math.max(ay, by) + EPS
  );
}

/**
 * 严格二维线段相交检测（含规范相交、端点接触、T 形接触、共线重叠等退化情形）。
 * 返回 null（不相交）或交点坐标 { x, y, collinear }。
 */
export function segmentsIntersect(a1, a2, b1, b2) {
  // 快速 AABB 排斥
  if (
    Math.max(a1.x, a2.x) < Math.min(b1.x, b2.x) - EPS ||
    Math.max(b1.x, b2.x) < Math.min(a1.x, a2.x) - EPS ||
    Math.max(a1.y, a2.y) < Math.min(b1.y, b2.y) - EPS ||
    Math.max(b1.y, b2.y) < Math.min(a1.y, a2.y) - EPS
  ) {
    return null;
  }

  const rX = a2.x - a1.x;
  const rY = a2.y - a1.y;
  const sX = b2.x - b1.x;
  const sY = b2.y - b1.y;

  const rxs = cross2d(rX, rY, sX, sY);
  const qpX = b1.x - a1.x;
  const qpY = b1.y - a1.y;
  const qpxr = cross2d(qpX, qpY, rX, rY);

  // 平行或共线情形
  if (Math.abs(rxs) <= EPS) {
    if (Math.abs(qpxr) > EPS) return null; // 平行不共线

    // 退化点线段处理
    const rLen2 = rX * rX + rY * rY;
    const sLen2 = sX * sX + sY * sY;
    if (rLen2 <= EPS && sLen2 <= EPS) {
      if (Math.hypot(a1.x - b1.x, a1.y - b1.y) <= EPS) {
        return { x: a1.x, y: a1.y, collinear: true };
      }
      return null;
    }
    if (rLen2 <= EPS) {
      return onSegment(a1.x, a1.y, b1.x, b1.y, b2.x, b2.y)
        ? { x: a1.x, y: a1.y, collinear: true }
        : null;
    }
    if (sLen2 <= EPS) {
      return onSegment(b1.x, b1.y, a1.x, a1.y, a2.x, a2.y)
        ? { x: b1.x, y: b1.y, collinear: true }
        : null;
    }

    // 共线区间投影重叠判定
    const t0 = ((b1.x - a1.x) * rX + (b1.y - a1.y) * rY) / rLen2;
    const t1 = ((b2.x - a1.x) * rX + (b2.y - a1.y) * rY) / rLen2;
    const lo = Math.max(0, Math.min(t0, t1));
    const hi = Math.min(1, Math.max(t0, t1));
    if (lo <= hi + EPS) {
      const tm = Math.max(0, Math.min(1, (lo + hi) * 0.5));
      return { x: a1.x + tm * rX, y: a1.y + tm * rY, collinear: true };
    }
    return null;
  }

  const t = cross2d(qpX, qpY, sX, sY) / rxs;
  const u = qpxr / rxs;
  if (t >= -EPS && t <= 1 + EPS && u >= -EPS && u <= 1 + EPS) {
    const tc = Math.max(0, Math.min(1, t));
    return { x: a1.x + tc * rX, y: a1.y + tc * rY, collinear: false };
  }
  return null;
}

/**
 * 统计不同绳子之间的交叉数量及交点列表。
 * 显式规则（见 DESIGN.md 1.2）：仅统计不同绳之间的线段相交，同一根绳的自交不计入过关交叉数。
 */
export function countCrossings(ropes) {
  const points = [];
  const n = ropes.length;
  if (n < 2) return { count: 0, points };

  // 先为每根绳计算整体包围盒，做绳级粗筛
  const boxes = new Array(n);
  for (let i = 0; i < n; i++) {
    const pts = ropes[i].nodes;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let k = 0; k < pts.length; k++) {
      const p = pts[k];
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    boxes[i] = { minX, minY, maxX, maxY };
  }

  for (let i = 0; i < n; i++) {
    const ropeA = ropes[i].nodes;
    const boxA = boxes[i];
    for (let j = i + 1; j < n; j++) {
      const boxB = boxes[j];
      if (
        boxA.maxX < boxB.minX - EPS ||
        boxB.maxX < boxA.minX - EPS ||
        boxA.maxY < boxB.minY - EPS ||
        boxB.maxY < boxA.minY - EPS
      ) {
        continue;
      }
      const ropeB = ropes[j].nodes;
      const pairHits = [];
      for (let sa = 0; sa < ropeA.length - 1; sa++) {
        const a1 = ropeA[sa];
        const a2 = ropeA[sa + 1];
        for (let sb = 0; sb < ropeB.length - 1; sb++) {
          const b1 = ropeB[sb];
          const b2 = ropeB[sb + 1];
          const hit = segmentsIntersect(a1, a2, b1, b2);
          if (hit) {
            // 若两条相邻线段在共享顶点处与对方绳子相交于同一点，合并为 1 处交叉，避免顶点重复计数
            let dup = false;
            for (let p = 0; p < pairHits.length; p++) {
              if (Math.hypot(pairHits[p].x - hit.x, pairHits[p].y - hit.y) < 1e-4) {
                dup = true;
                break;
              }
            }
            if (!dup) {
              const entry = {
                x: hit.x,
                y: hit.y,
                ropeA: i,
                segA: sa,
                ropeB: j,
                segB: sb,
                collinear: hit.collinear,
              };
              pairHits.push(entry);
              points.push(entry);
            }
          }
        }
      }
    }
  }

  return { count: points.length, points };
}

/**
 * 点到线段的最短距离与投影参数
 */
export function pointToSegmentDist(p, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 <= EPS) {
    return { dist: Math.hypot(p.x - a.x, p.y - a.y), t: 0, x: a.x, y: a.y };
  }
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  const x = a.x + t * dx;
  const y = a.y + t * dy;
  return { dist: Math.hypot(p.x - x, p.y - y), t, x, y };
}

/**
 * 将点 p 投影到两个圆盘 Circle(c1, r1) ∩ Circle(c2, r2) 的交集内，
 * 保证被拖动的绳节点永远在两端固定点各自的绳长预算内，杜绝绳体撕裂。
 */
export function clampPointToTwoDisks(p, c1, r1, c2, r2) {
  let x = p.x;
  let y = p.y;
  // 交替投影 4 次即可在圆盘交集上收敛到极高精度
  for (let iter = 0; iter < 4; iter++) {
    const d1x = x - c1.x;
    const d1y = y - c1.y;
    const d1 = Math.hypot(d1x, d1y);
    if (d1 > r1 && d1 > EPS) {
      const s1 = r1 / d1;
      x = c1.x + d1x * s1;
      y = c1.y + d1y * s1;
    }
    const d2x = x - c2.x;
    const d2y = y - c2.y;
    const d2 = Math.hypot(d2x, d2y);
    if (d2 > r2 && d2 > EPS) {
      const s2 = r2 / d2;
      x = c2.x + d2x * s2;
      y = c2.y + d2y * s2;
    }
  }
  return { x, y };
}
