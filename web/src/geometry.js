// Exact 2D segment geometry, crossing detection, over/under weave layers & knot analysis (zero DOM deps)

import { KNOT_CONFIG } from './constants.js';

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
 * Returns null if disjoint, or { x, y, t, u, type: 'proper' | 'touch' | 'collinear' }.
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
      return { x: (a1.x + b1.x) * 0.5, y: (a1.y + b1.y) * 0.5, t: 0.5, u: 0.5, type: 'touch' };
    }
    return null;
  }
  if (rLenSq <= eps * eps) {
    const info = pointToSegment(a1, b1, b2);
    return info.dist <= eps ? { x: a1.x, y: a1.y, t: 0.5, u: info.t, type: 'touch' } : null;
  }
  if (sLenSq <= eps * eps) {
    const info = pointToSegment(b1, a1, a2);
    return info.dist <= eps ? { x: b1.x, y: b1.y, t: info.t, u: 0.5, type: 'touch' } : null;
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
    const midX = a1.x + tMid * rx;
    const midY = a1.y + tMid * ry;
    const uMid = Math.max(0, Math.min(1, ((midX - b1.x) * sx + (midY - b1.y) * sy) / sLenSq));
    const isSinglePoint = Math.abs(overlapEnd - overlapStart) <= tEps * 2;
    return {
      x: midX,
      y: midY,
      t: tMid,
      u: uMid,
      type: isSinglePoint ? 'touch' : 'collinear',
    };
  }

  const t = (qpx * sy - qpy * sx) / rxs;
  const u = qpxr / rxs;

  if (t >= -eps && t <= 1 + eps && u >= -eps && u <= 1 + eps) {
    const tc = Math.max(0, Math.min(1, t));
    const uc = Math.max(0, Math.min(1, u));
    const isTouch = t <= eps || t >= 1 - eps || u <= eps || u >= 1 - eps;
    return {
      x: a1.x + tc * rx,
      y: a1.y + tc * ry,
      t: tc,
      u: uc,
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
 * Sample elevation z along a rope segment [segIdx, segIdx+1] at parameter t in [0, 1].
 * Supports per-node z (for true alternating over/under braids) with fallback to rope.baseZ / rope.id.
 */
export function sampleSegmentZ(rope, segIdx, t = 0.5) {
  const nodes = rope.nodes;
  const fallback = typeof rope.baseZ === 'number' ? rope.baseZ : (rope.id || 0);
  const a = nodes[segIdx];
  const b = nodes[Math.min(nodes.length - 1, segIdx + 1)];
  const za = a && typeof a.z === 'number' ? a.z : fallback;
  const zb = b && typeof b.z === 'number' ? b.z : fallback;
  return za + (zb - za) * t;
}

/**
 * Resolve explicit over/under hierarchy for a crossing between two ropes.
 */
function resolveCrossingLayer(ropeA, segA, tA, ropeB, segB, tB) {
  const zA = sampleSegmentZ(ropeA, segA, tA);
  const zB = sampleSegmentZ(ropeB, segB, tB);
  let aIsOver;
  if (Math.abs(zA - zB) > 1e-4) {
    aIsOver = zA > zB;
  } else {
    // Deterministic alternating fallback so even equal-z ropes have crisp over/under
    aIsOver = ropeA.id > ropeB.id;
  }

  const a1 = ropeA.nodes[segA];
  const a2 = ropeA.nodes[segA + 1];
  const b1 = ropeB.nodes[segB];
  const b2 = ropeB.nodes[segB + 1];
  const angA = Math.atan2(a2.y - a1.y, a2.x - a1.x);
  const angB = Math.atan2(b2.y - b1.y, b2.x - b1.x);

  return {
    tA,
    tB,
    zA,
    zB,
    overRopeId: aIsOver ? ropeA.id : ropeB.id,
    underRopeId: aIsOver ? ropeB.id : ropeA.id,
    overSeg: aIsOver ? segA : segB,
    underSeg: aIsOver ? segB : segA,
    overT: aIsOver ? tA : tB,
    underT: aIsOver ? tB : tA,
    overZ: aIsOver ? zA : zB,
    underZ: aIsOver ? zB : zA,
    overAngle: aIsOver ? angA : angB,
    underAngle: aIsOver ? angB : angA,
  };
}

/**
 * Find all inter-rope crossings with explicit over/under weave layer metadata.
 * Rule (DESIGN-web.md §1.3):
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
            const layer = resolveCrossingLayer(ropeA, sa, hit.t, ropeB, sb, hit.u);
            const item = {
              x: hit.x,
              y: hit.y,
              ropeA: ropeA.id,
              ropeB: ropeB.id,
              segA: sa,
              segB: sb,
              type: hit.type,
              ...layer,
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

/**
 * Mean elevation z of a rope, used for base-pass draw ordering.
 */
export function computeRopeMeanZ(rope) {
  const nodes = rope.nodes;
  if (!nodes || nodes.length === 0) return rope.baseZ || 0;
  let sum = 0;
  let count = 0;
  for (let i = 0; i < nodes.length; i++) {
    if (typeof nodes[i].z === 'number') {
      sum += nodes[i].z;
      count++;
    }
  }
  return count > 0 ? sum / count : (typeof rope.baseZ === 'number' ? rope.baseZ : rope.id);
}

/**
 * Build deterministic base-pass draw order (lowest mean z first, active dragged rope last).
 */
export function computeRopeBaseDrawOrder(ropes, activeDragRopeIndex = -1) {
  const indexed = ropes.map((rope, index) => ({
    rope,
    index,
    meanZ: computeRopeMeanZ(rope),
  }));
  indexed.sort((a, b) => {
    if (a.index === activeDragRopeIndex) return 1;
    if (b.index === activeDragRopeIndex) return -1;
    if (Math.abs(a.meanZ - b.meanZ) > 1e-4) return a.meanZ - b.meanZ;
    return a.rope.id - b.rope.id;
  });
  return indexed;
}

/**
 * Build the over-bridge occlusion pass plan for rendering true over/under weaves.
 * Every crossing produces an over-bridge patch that draws:
 *  1) Contact shadow of overRope onto underRope (underneath the over-bridge)
 *  2) Local arch of overRope cleanly on top of underRope
 * Sorted ascending by overZ so upper layers always occlude lower layers cleanly.
 */
export function buildOverPassPlan(ropes, crossings, activeDragRopeIndex = -1) {
  if (!crossings || crossings.length === 0) return [];
  const ropeIndexById = new Map();
  for (let i = 0; i < ropes.length; i++) {
    ropeIndexById.set(ropes[i].id, i);
  }
  const activeRopeId = activeDragRopeIndex >= 0 && ropes[activeDragRopeIndex]
    ? ropes[activeDragRopeIndex].id
    : null;

  const plan = [];
  for (let i = 0; i < crossings.length; i++) {
    const c = crossings[i];
    const overIdx = ropeIndexById.get(c.overRopeId);
    const underIdx = ropeIndexById.get(c.underRopeId);
    if (overIdx === undefined || underIdx === undefined) continue;

    const overRope = ropes[overIdx];
    const last = overRope.nodes.length - 1;
    const startNode = Math.max(0, c.overSeg - 2);
    const endNode = Math.min(last, c.overSeg + 3);
    const isDraggedOver = activeRopeId !== null && c.overRopeId === activeRopeId;
    const effectiveOverZ = isDraggedOver ? c.overZ + 100 : c.overZ;

    plan.push({
      crossing: c,
      x: c.x,
      y: c.y,
      overRopeId: c.overRopeId,
      underRopeId: c.underRopeId,
      overRopeIndex: overIdx,
      underRopeIndex: underIdx,
      overSeg: c.overSeg,
      underSeg: c.underSeg,
      startNode,
      endNode,
      overZ: effectiveOverZ,
      underZ: c.underZ,
      contactShadowOpacity: isDraggedOver ? 0.42 : 0.34,
      drawOrderRank: effectiveOverZ,
    });
  }

  plan.sort((a, b) => {
    if (Math.abs(a.drawOrderRank - b.drawOrderRank) > 1e-4) {
      return a.drawOrderRank - b.drawOrderRank;
    }
    if (a.overRopeId !== b.overRopeId) return a.overRopeId - b.overRopeId;
    return a.overSeg - b.overSeg;
  });

  return plan;
}

/**
 * Count how many crossings pin `ropeId` underneath another rope.
 * If `nearNodeIdx` is provided, weights/filters crossings within `windowSegs` of that node.
 */
export function countRopeUnderPins(crossings, ropeId, nearNodeIdx = null, windowSegs = 5) {
  let count = 0;
  for (let i = 0; i < crossings.length; i++) {
    const c = crossings[i];
    if (c.underRopeId !== ropeId) continue;
    if (nearNodeIdx !== null) {
      if (Math.abs(c.underSeg - nearNodeIdx) > windowSegs) continue;
    }
    count++;
  }
  return count;
}

/**
 * Compute crossing graph edges (unique unordered pairs of ropes that cross)
 * and exact Minimum Vertex Cover size.
 * Theorem: Moving a single rope can only eliminate edges incident to that vertex.
 * Therefore, if minVertexCoverSize >= 2, NO single-rope drag can EVER reach 0 crossings.
 */
export function computeCrossingGraph(ropes, crossings) {
  const pairSet = new Set();
  const edges = [];
  const degree = new Map();
  for (const r of ropes) degree.set(r.id, 0);

  for (let i = 0; i < crossings.length; i++) {
    const c = crossings[i];
    const u = Math.min(c.ropeA, c.ropeB);
    const v = Math.max(c.ropeA, c.ropeB);
    const key = `${u}:${v}`;
    if (!pairSet.has(key)) {
      pairSet.add(key);
      edges.push([u, v]);
      degree.set(u, (degree.get(u) || 0) + 1);
      degree.set(v, (degree.get(v) || 0) + 1);
    }
  }
  return { edges, degree };
}

export function minVertexCoverSize(ropes, crossings) {
  const { edges } = computeCrossingGraph(ropes, crossings);
  if (edges.length === 0) return 0;

  let best = edges.length;

  function search(edgeList, coveredCount) {
    if (coveredCount >= best) return;
    if (edgeList.length === 0) {
      best = coveredCount;
      return;
    }
    const [u, v] = edgeList[0];
    // Branch 1: pick u
    const remU = edgeList.filter(([a, b]) => a !== u && b !== u);
    search(remU, coveredCount + 1);
    // Branch 2: pick v
    const remV = edgeList.filter(([a, b]) => a !== v && b !== v);
    search(remV, coveredCount + 1);
  }

  search(edges, 0);
  return best;
}

/**
 * Detect knot clusters (dense overlapping crossing cores) and compute overall tension 0..1.
 */
export function detectKnotClusters(ropes, crossings, radius = KNOT_CONFIG.clusterRadius) {
  if (!crossings || crossings.length === 0) {
    return { clusters: [], tension: 0, deadKnotCount: 0, alternatingPairs: 0 };
  }

  const visited = new Uint8Array(crossings.length);
  const clusters = [];
  const rSq = radius * radius;

  for (let i = 0; i < crossings.length; i++) {
    if (visited[i]) continue;
    visited[i] = 1;
    const queue = [i];
    const members = [crossings[i]];

    while (queue.length > 0) {
      const currIdx = queue.shift();
      const curr = crossings[currIdx];
      for (let j = 0; j < crossings.length; j++) {
        if (visited[j]) continue;
        const dx = crossings[j].x - curr.x;
        const dy = crossings[j].y - curr.y;
        if (dx * dx + dy * dy <= rSq) {
          visited[j] = 1;
          queue.push(j);
          members.push(crossings[j]);
        }
      }
    }

    let cx = 0;
    let cy = 0;
    const ropeSet = new Set();
    for (const m of members) {
      cx += m.x;
      cy += m.y;
      ropeSet.add(m.ropeA);
      ropeSet.add(m.ropeB);
    }
    cx /= members.length;
    cy /= members.length;

    const isDeadKnot = members.length >= KNOT_CONFIG.deadKnotClusterCount && ropeSet.size >= 2;
    clusters.push({
      x: cx,
      y: cy,
      count: members.length,
      ropeIds: [...ropeSet],
      isDeadKnot,
    });
  }

  // Count rope pairs that genuinely alternate over & under (true braided weaves!)
  const pairOverSet = new Map();
  for (const c of crossings) {
    const key = `${Math.min(c.ropeA, c.ropeB)}:${Math.max(c.ropeA, c.ropeB)}`;
    if (!pairOverSet.has(key)) pairOverSet.set(key, new Set());
    pairOverSet.get(key).add(c.overRopeId);
  }
  let alternatingPairs = 0;
  for (const overIds of pairOverSet.values()) {
    if (overIds.size >= 2) alternatingPairs++;
  }

  const deadKnotCount = clusters.filter((cl) => cl.isDeadKnot).length;
  const maxCluster = clusters.reduce((m, cl) => Math.max(m, cl.count), 0);
  const tension = Math.min(
    1,
    (crossings.length * 0.035) + (maxCluster * 0.1) + (alternatingPairs * 0.08)
  );

  return { clusters, tension, deadKnotCount, alternatingPairs };
}
