// Pure 2D geometry helpers for wrap curves, snag intersections & non-overlap verification (zero deps)

const EPS = 1e-9;

export function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function cross2D(ax, ay, bx, by) {
  return ax * by - ay * bx;
}

export function normalize(dx, dy) {
  const len = Math.hypot(dx, dy);
  if (len < EPS) return { x: 1, y: 0 };
  return { x: dx / len, y: dy / len };
}

export function computePolylineLength(points) {
  if (!points || points.length < 2) return 0;
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  }
  return total;
}

export function computePolylineAABB(points) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY };
}

export function pointToSegmentDistSq(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < EPS) {
    const ex = px - ax;
    const ey = py - ay;
    return { distSq: ex * ex + ey * ey, t: 0, projX: ax, projY: ay };
  }
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / lenSq, 0, 1);
  const projX = ax + t * dx;
  const projY = ay + t * dy;
  const ex = px - projX;
  const ey = py - projY;
  return { distSq: ex * ex + ey * ey, t, projX, projY };
}

function pointOnSegmentParam(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < EPS) {
    return Math.hypot(px - ax, py - ay) <= 1e-6 ? 0 : null;
  }
  const cr = Math.abs(cross2D(px - ax, py - ay, dx, dy));
  if (cr > 1e-6 * Math.sqrt(lenSq)) return null;
  const dot = (px - ax) * dx + (py - ay) * dy;
  if (dot < -1e-6 || dot > lenSq + 1e-6) return null;
  return clamp(dot / lenSq, 0, 1);
}

/**
 * Exact 2D segment-segment intersection (proper, T-junction, collinear overlap & degenerate cases).
 */
export function segmentsIntersect(a1, a2, b1, b2) {
  if (
    Math.max(a1.x, a2.x) < Math.min(b1.x, b2.x) - 1e-6 ||
    Math.max(b1.x, b2.x) < Math.min(a1.x, a2.x) - 1e-6 ||
    Math.max(a1.y, a2.y) < Math.min(b1.y, b2.y) - 1e-6 ||
    Math.max(b1.y, b2.y) < Math.min(a1.y, a2.y) - 1e-6
  ) {
    return null;
  }

  const rX = a2.x - a1.x;
  const rY = a2.y - a1.y;
  const sX = b2.x - b1.x;
  const sY = b2.y - b1.y;
  const rLenSq = rX * rX + rY * rY;
  const sLenSq = sX * sX + sY * sY;

  if (rLenSq < EPS && sLenSq < EPS) {
    return Math.hypot(a1.x - b1.x, a1.y - b1.y) <= 1e-6
      ? { x: a1.x, y: a1.y, t: 0, u: 0, type: 'degenerate' }
      : null;
  }
  if (rLenSq < EPS) {
    const u = pointOnSegmentParam(a1.x, a1.y, b1.x, b1.y, b2.x, b2.y);
    return u !== null ? { x: a1.x, y: a1.y, t: 0, u, type: 'degenerate' } : null;
  }
  if (sLenSq < EPS) {
    const t = pointOnSegmentParam(b1.x, b1.y, a1.x, a1.y, a2.x, a2.y);
    return t !== null ? { x: b1.x, y: b1.y, t, u: 0, type: 'degenerate' } : null;
  }

  const denom = cross2D(rX, rY, sX, sY);
  const qmpX = b1.x - a1.x;
  const qmpY = b1.y - a1.y;
  const qmpCrossR = cross2D(qmpX, qmpY, rX, rY);

  if (Math.abs(denom) < EPS) {
    if (Math.abs(qmpCrossR) > 1e-6 * Math.sqrt(rLenSq)) return null;
    const t0 = ((b1.x - a1.x) * rX + (b1.y - a1.y) * rY) / rLenSq;
    const t1 = ((b2.x - a1.x) * rX + (b2.y - a1.y) * rY) / rLenSq;
    const lo = Math.max(0, Math.min(t0, t1));
    const hi = Math.min(1, Math.max(t0, t1));
    if (hi < lo - 1e-6) return null;
    const tMid = clamp((lo + hi) * 0.5, 0, 1);
    const x = a1.x + tMid * rX;
    const y = a1.y + tMid * rY;
    const uMid = clamp(((x - b1.x) * sX + (y - b1.y) * sY) / sLenSq, 0, 1);
    return { x, y, t: tMid, u: uMid, type: 'collinear' };
  }

  const t = cross2D(qmpX, qmpY, sX, sY) / denom;
  const u = qmpCrossR / denom;
  if (t >= -1e-6 && t <= 1 + 1e-6 && u >= -1e-6 && u <= 1 + 1e-6) {
    const ct = clamp(t, 0, 1);
    const cu = clamp(u, 0, 1);
    return {
      x: a1.x + ct * rX,
      y: a1.y + ct * rY,
      t: ct,
      u: cu,
      type: 'proper',
    };
  }
  return null;
}

/**
 * Find first intersection (or closest midpoint) between two polylines.
 */
export function findPolylineIntersection(polyA, polyB) {
  if (!polyA || !polyB || polyA.length < 2 || polyB.length < 2) return null;
  for (let i = 0; i < polyA.length - 1; i++) {
    for (let j = 0; j < polyB.length - 1; j++) {
      const hit = segmentsIntersect(polyA[i], polyA[i + 1], polyB[j], polyB[j + 1]);
      if (hit) {
        return { x: hit.x, y: hit.y, segA: i, segB: j };
      }
    }
  }
  return null;
}

/**
 * Count total 2D geometric intersections among a list of strand polylines.
 * Used to prove that geometric non-overlap alone NEVER clears remaining wrap layers!
 */
export function countGeometricCrossings(polylines) {
  let count = 0;
  for (let a = 0; a < polylines.length; a++) {
    const pA = polylines[a];
    if (!pA || pA.length < 2) continue;
    for (let b = a + 1; b < polylines.length; b++) {
      const pB = polylines[b];
      if (!pB || pB.length < 2) continue;
      for (let i = 0; i < pA.length - 1; i++) {
        for (let j = 0; j < pB.length - 1; j++) {
          if (segmentsIntersect(pA[i], pA[i + 1], pB[j], pB[j + 1])) {
            count++;
          }
        }
      }
    }
  }
  return count;
}

/**
 * Sample a sub-portion of a polyline from fraction `fromFrac` (0..1) to `toFrac` (0..1) by arc length.
 */
export function slicePolylineByFraction(points, fromFrac, toFrac) {
  if (!points || points.length < 2) return points ? points.slice() : [];
  const f0 = clamp(fromFrac, 0, 1);
  const f1 = clamp(toFrac, 0, 1);
  if (f1 <= f0 + 1e-5) {
    const pt = samplePolylineAt(points, f1);
    return [pt, { x: pt.x + 0.01, y: pt.y }];
  }
  const cum = [0];
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
    cum.push(total);
  }
  if (total < 1e-5) return [points[0], points[points.length - 1]];

  const d0 = f0 * total;
  const d1 = f1 * total;
  const result = [];
  result.push(samplePolylineAtDist(points, cum, d0));
  for (let i = 1; i < points.length - 1; i++) {
    if (cum[i] > d0 + 1e-4 && cum[i] < d1 - 1e-4) {
      result.push({ x: points[i].x, y: points[i].y });
    }
  }
  result.push(samplePolylineAtDist(points, cum, d1));
  return result;
}

function samplePolylineAtDist(points, cum, targetDist) {
  if (targetDist <= 0) return { x: points[0].x, y: points[0].y };
  const total = cum[cum.length - 1];
  if (targetDist >= total) {
    const last = points[points.length - 1];
    return { x: last.x, y: last.y };
  }
  for (let i = 1; i < cum.length; i++) {
    if (cum[i] >= targetDist) {
      const span = cum[i] - cum[i - 1];
      const t = span > 1e-6 ? (targetDist - cum[i - 1]) / span : 0;
      return {
        x: lerp(points[i - 1].x, points[i].x, t),
        y: lerp(points[i - 1].y, points[i].y, t),
      };
    }
  }
  const last = points[points.length - 1];
  return { x: last.x, y: last.y };
}

export function samplePolylineAt(points, frac) {
  if (!points || points.length === 0) return { x: 0, y: 0 };
  if (points.length === 1) return { x: points[0].x, y: points[0].y };
  const cum = [0];
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
    cum.push(total);
  }
  return samplePolylineAtDist(points, cum, clamp(frac, 0, 1) * total);
}
