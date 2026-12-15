// Exact 2D segment geometry & crossing detection (zero DOM dependencies)

const DEFAULT_EPS = 1e-7;

export function dist(a, b) {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function distSq(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return dx * dx + dy * dy;
}

export function pointToSegment(p, a, b) {
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const lenSq = vx * vx + vy * vy;
  let t = 0;
  if (lenSq > 1e-12) {
    t = ((p.x - a.x) * vx + (p.y - a.y) * vy) / lenSq;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
  }
  const closestX = a.x + t * vx;
  const closestY = a.y + t * vy;
  const dx = p.x - closestX;
  const dy = p.y - closestY;
  return {
    dist: Math.hypot(dx, dy),
    distSq: dx * dx + dy * dy,
    t,
    x: closestX,
    y: closestY,
  };
}

/**
 * Compute intersection of closed 2D segments [a1, a2] and [b1, b2].
 * Handles proper crossings, endpoint-on-segment touches, shared vertices,
 * collinear overlapping segments, parallel disjoint, and zero-length segments.
 * Returns null if disjoint, or { x, y, type: 'proper' | 'touch' | 'collinear' }.
 */
export function segmentsIntersect(a1, a2, b1, b2, eps = DEFAULT_EPS) {
  // Fast AABB reject
  if (
    Math.max(a1.x, a2.x) < Math.min(b1.x, b2.x) - eps ||
    Math.max(b1.x, b2.x) < Math.min(a1.x, a2.x) - eps ||
    Math.max(a1.y, a2.y) < Math.min(b1.y, b2.y) - eps ||
    Math.max(b1.y, b2.y) < Math.min(a1.y, a2.y) - eps
  ) {
    return null;
  }

  const rx = a2.x - a1.x;
  const ry = a2.y - a1.y;
  const sx = b2.x - b1.x;
  const sy = b2.y - b1.y;

  const rLenSq = rx * rx + ry * ry;
  const sLenSq = sx * sx + sy * sy;

  // Handle degenerate point-segments
  if (rLenSq <= eps * eps && sLenSq <= eps * eps) {
    if (dist(a1, b1) <= eps) {
      return { x: (a1.x + b1.x) * 0.5, y: (a1.y + b1.y) * 0.5, type: 'touch' };
    }
    return null;
  }
  if (rLenSq <= eps * eps) {
    const info = pointToSegment(a1, b1, b2);
    return info.dist <= eps ? { x: a1.x, y: a1.y, type: 'touch' } : null;
  }
  if (sLenSq <= eps * eps) {
    const info = pointToSegment(b1, a1, a2);
    return info.dist <= eps ? { x: b1.x, y: b1.y, type: 'touch' } : null;
  }

  const qpx = b1.x - a1.x;
  const qpy = b1.y - a1.y;

  const rxs = rx * sy - ry * sx;
  const qpxr = qpx * ry - qpy * rx;

  const scale = Math.sqrt(rLenSq * sLenSq);

  if (Math.abs(rxs) <= eps * scale) {
    // Parallel or collinear
    const perpDist = Math.abs(qpxr) / Math.sqrt(rLenSq);
    if (perpDist > eps * 10) {
      return null; // Parallel non-collinear
    }

    // Collinear: project onto r direction
    const t0 = (qpx * rx + qpy * ry) / rLenSq;
    const t1 = ((b2.x - a1.x) * rx + (b2.y - a1.y) * ry) / rLenSq;
    const tMin = Math.min(t0, t1);
    const tMax = Math.max(t0, t1);

    const overlapStart = Math.max(0, tMin);
    const overlapEnd = Math.min(1, tMax);
    const tEps = eps / Math.sqrt(rLenSq);

    if (overlapEnd < overlapStart - tEps) {
      return null; // Collinear disjoint
    }

    const tMid = Math.max(0, Math.min(1, (overlapStart + overlapEnd) * 0.5));
    const isSinglePoint = Math.abs(overlapEnd - overlapStart) <= tEps * 2;
    return {
      x: a1.x + tMid * rx,
      y: a1.y + tMid * ry,
      type: isSinglePoint ? 'touch' : 'collinear',
    };
  }

  const t = (qpx * sy - qpy * sx) / rxs;
  const u = qpxr / rxs;

  if (t >= -eps && t <= 1 + eps && u >= -eps && u <= 1 + eps) {
    const tc = Math.max(0, Math.min(1, t));
    const isTouch = t <= eps || t >= 1 - eps || u <= eps || u >= 1 - eps;
    return {
      x: a1.x + tc * rx,
      y: a1.y + tc * ry,
      type: isTouch ? 'touch' : 'proper',
    };
  }

  return null;
}

export function computeRopeAABB(nodes) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    if (n.x < minX) minX = n.x;
    if (n.y < minY) minY = n.y;
    if (n.x > maxX) maxX = n.x;
    if (n.y > maxY) maxY = n.y;
  }
  return { minX, minY, maxX, maxY };
}

/**
 * Find all inter-rope crossings.
 * Rule (DESIGN.md §1.3):
 *  - Only intersections between two DIFFERENT ropes count.
 *  - Same-rope self-intersections are NOT counted.
 *  - Passing directly through an interior vertex of another rope is deduplicated
 *    per rope pair (within 0.5 logical px) so it counts as 1 crossing, not 2.
 */
export function findCrossings(ropes) {
  const crossings = [];
  const n = ropes.length;
  if (n < 2) return crossings;

  const boxes = new Array(n);
  for (let i = 0; i < n; i++) {
    boxes[i] = computeRopeAABB(ropes[i].nodes);
  }

  const DEDUP_DIST_SQ = 0.5 * 0.5;

  for (let i = 0; i < n; i++) {
    const ropeA = ropes[i];
    const boxA = boxes[i];
    const nodesA = ropeA.nodes;

    for (let j = i + 1; j < n; j++) {
      const ropeB = ropes[j];
      if (ropeA.id === ropeB.id) continue;

      const boxB = boxes[j];
      if (
        boxA.maxX < boxB.minX - 1e-4 ||
        boxB.maxX < boxA.minX - 1e-4 ||
        boxA.maxY < boxB.minY - 1e-4 ||
        boxB.maxY < boxA.minY - 1e-4
      ) {
        continue;
      }

      const nodesB = ropeB.nodes;
      const pairCrossings = [];

      for (let sa = 0; sa < nodesA.length - 1; sa++) {
        const a1 = nodesA[sa];
        const a2 = nodesA[sa + 1];
        const aMinX = a1.x < a2.x ? a1.x : a2.x;
        const aMaxX = a1.x > a2.x ? a1.x : a2.x;
        const aMinY = a1.y < a2.y ? a1.y : a2.y;
        const aMaxY = a1.y > a2.y ? a1.y : a2.y;

        if (
          aMaxX < boxB.minX - 1e-4 ||
          aMinX > boxB.maxX + 1e-4 ||
          aMaxY < boxB.minY - 1e-4 ||
          aMinY > boxB.maxY + 1e-4
        ) {
          continue;
        }

        for (let sb = 0; sb < nodesB.length - 1; sb++) {
          const b1 = nodesB[sb];
          const b2 = nodesB[sb + 1];
          const hit = segmentsIntersect(a1, a2, b1, b2);
          if (!hit) continue;

          // Deduplicate vertex hits for the same rope pair
          let duplicate = false;
          for (let k = 0; k < pairCrossings.length; k++) {
            const pc = pairCrossings[k];
            const dx = pc.x - hit.x;
            const dy = pc.y - hit.y;
            if (dx * dx + dy * dy <= DEDUP_DIST_SQ) {
              duplicate = true;
              break;
            }
          }
          if (!duplicate) {
            const item = {
              x: hit.x,
              y: hit.y,
              ropeA: ropeA.id,
              ropeB: ropeB.id,
              segA: sa,
              segB: sb,
              type: hit.type,
            };
            pairCrossings.push(item);
            crossings.push(item);
          }
        }
      }
    }
  }

  return crossings;
}

export function countCrossings(ropes) {
  return findCrossings(ropes).length;
}

export function ropeLength(nodes) {
  let sum = 0;
  for (let i = 0; i < nodes.length - 1; i++) {
    sum += dist(nodes[i], nodes[i + 1]);
  }
  return sum;
}
