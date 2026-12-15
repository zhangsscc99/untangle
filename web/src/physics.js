// Position-Based Dynamics (PBD) soft rope physics engine (zero DOM dependencies)

import {
  BOARD_W,
  BOARD_H,
  BOARD_PAD,
  ROPE_SEGMENTS,
  HIT_RADIUS,
  PEG_CLEARANCE,
  PHYSICS,
} from './constants.js';
import { dist, pointToSegment } from './geometry.js';

export function getMidGripRange(numNodes) {
  const minIdx = Math.max(1, Math.round((numNodes - 1) * PHYSICS.midGripMinRatio));
  const maxIdx = Math.min(numNodes - 2, Math.round((numNodes - 1) * PHYSICS.midGripMaxRatio));
  return { minIdx, maxIdx };
}

export function isNodeGrabbable(rope, nodeIdx) {
  const last = rope.nodes.length - 1;
  if (rope.locked) return false;
  if (nodeIdx <= 0 || nodeIdx >= last) return false;
  if (rope.midGrip) {
    const { minIdx, maxIdx } = getMidGripRange(rope.nodes.length);
    return nodeIdx >= minIdx && nodeIdx <= maxIdx;
  }
  return true;
}

export function createRope({
  id,
  colorIndex,
  nodes,
  segLen,
  midGrip = false,
  locked = false,
}) {
  const cloned = nodes.map((p) => ({ x: p.x, y: p.y }));
  const pinStart = { x: cloned[0].x, y: cloned[0].y };
  const pinEnd = { x: cloned[cloned.length - 1].x, y: cloned[cloned.length - 1].y };
  let computedSegLen = segLen;
  if (!computedSegLen) {
    let total = 0;
    for (let i = 0; i < cloned.length - 1; i++) {
      total += dist(cloned[i], cloned[i + 1]);
    }
    computedSegLen = total / (cloned.length - 1);
  }
  return {
    id,
    colorIndex,
    nodes: cloned,
    pinStart,
    pinEnd,
    segLen: computedSegLen,
    midGrip: Boolean(midGrip),
    locked: Boolean(locked),
    settleRemaining: 0,
  };
}

export function cloneRopes(ropes) {
  return ropes.map((r) => ({
    ...r,
    pinStart: { x: r.pinStart.x, y: r.pinStart.y },
    pinEnd: { x: r.pinEnd.x, y: r.pinEnd.y },
    nodes: r.nodes.map((n) => ({ x: n.x, y: n.y })),
  }));
}

function clampToBoard(p) {
  if (p.x < BOARD_PAD) p.x = BOARD_PAD;
  else if (p.x > BOARD_W - BOARD_PAD) p.x = BOARD_W - BOARD_PAD;
  if (p.y < BOARD_PAD) p.y = BOARD_PAD;
  else if (p.y > BOARD_H - BOARD_PAD) p.y = BOARD_H - BOARD_PAD;
}

function pushPointOutOfPegs(p, pegs) {
  if (!pegs || pegs.length === 0) return;
  for (let i = 0; i < pegs.length; i++) {
    const peg = pegs[i];
    const minR = peg.r + PEG_CLEARANCE;
    const dx = p.x - peg.x;
    const dy = p.y - peg.y;
    const dSq = dx * dx + dy * dy;
    if (dSq < minR * minR) {
      const d = Math.sqrt(dSq);
      if (d < 1e-5) {
        p.x = peg.x + minR;
      } else {
        const s = minR / d;
        p.x = peg.x + dx * s;
        p.y = peg.y + dy * s;
      }
    }
  }
}

function clampTargetReachable(rope, grabIdx, target) {
  const M = rope.nodes.length - 1;
  const maxD0 = grabIdx * rope.segLen * PHYSICS.maxStretchRatio;
  const maxD1 = (M - grabIdx) * rope.segLen * PHYSICS.maxStretchRatio;
  const p = { x: target.x, y: target.y };

  // Alternating projections onto B(pinStart, maxD0) ∩ B(pinEnd, maxD1)
  for (let iter = 0; iter < 5; iter++) {
    let dx = p.x - rope.pinStart.x;
    let dy = p.y - rope.pinStart.y;
    let d = Math.hypot(dx, dy);
    if (d > maxD0 && d > 1e-6) {
      p.x = rope.pinStart.x + (dx / d) * maxD0;
      p.y = rope.pinStart.y + (dy / d) * maxD0;
    }

    dx = p.x - rope.pinEnd.x;
    dy = p.y - rope.pinEnd.y;
    d = Math.hypot(dx, dy);
    if (d > maxD1 && d > 1e-6) {
      p.x = rope.pinEnd.x + (dx / d) * maxD1;
      p.y = rope.pinEnd.y + (dy / d) * maxD1;
    }
  }

  clampToBoard(p);
  return p;
}

export function solveRopeConstraints(rope, pegs, iterations, grabIdx = -1, grabPos = null) {
  const nodes = rope.nodes;
  const last = nodes.length - 1;
  const segLen = rope.segLen;
  const hasPegs = pegs && pegs.length > 0;

  for (let iter = 0; iter < iterations; iter++) {
    // Pin endpoints strictly
    nodes[0].x = rope.pinStart.x;
    nodes[0].y = rope.pinStart.y;
    nodes[last].x = rope.pinEnd.x;
    nodes[last].y = rope.pinEnd.y;

    if (grabIdx > 0 && grabIdx < last && grabPos) {
      nodes[grabIdx].x = grabPos.x;
      nodes[grabIdx].y = grabPos.y;
    }

    // Alternating sweep direction eliminates bias
    const forward = (iter & 1) === 0;
    const start = forward ? 0 : last - 1;
    const end = forward ? last - 1 : 0;
    const step = forward ? 1 : -1;

    const minSegLen = Math.min(segLen * 0.25, 5.5);
    for (let i = start; forward ? i <= end : i >= end; i += step) {
      const a = nodes[i];
      const b = nodes[i + 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      if (d < 1e-6) continue;

      let diff = 0;
      if (d > segLen) {
        // Stiff inextensible upper bound (prevents tearing)
        diff = (d - segLen) / d;
      } else if (d < minSegLen) {
        // Soft lower bound keeps segments evenly distributed without explosive buckling
        diff = ((d - minSegLen) / d) * 0.65;
      } else {
        continue;
      }

      const wa = i === 0 ? 0 : i === grabIdx ? 0.08 : 1;
      const wb = i + 1 === last ? 0 : i + 1 === grabIdx ? 0.08 : 1;
      const wSum = wa + wb;
      if (wSum === 0) continue;

      const corrX = dx * diff;
      const corrY = dy * diff;
      if (wa > 0) {
        a.x += corrX * (wa / wSum);
        a.y += corrY * (wa / wSum);
      }
      if (wb > 0) {
        b.x -= corrX * (wb / wSum);
        b.y -= corrY * (wb / wSum);
      }
    }

    // Gentle curvature smoothing ONLY during active drag (zero spring-back after release!)
    if (grabIdx >= 0) {
      const smooth = PHYSICS.smoothingFactor * 0.45;
      for (let i = 1; i < last; i++) {
        if (i === grabIdx) continue;
        const prev = nodes[i - 1];
        const curr = nodes[i];
        const next = nodes[i + 1];
        const mx = (prev.x + next.x) * 0.5;
        const my = (prev.y + next.y) * 0.5;
        curr.x += (mx - curr.x) * smooth;
        curr.y += (my - curr.y) * smooth;
      }
    }

    // Obstacle peg collision: node-circle & segment-circle projection
    if (hasPegs) {
      for (let i = 1; i < last; i++) {
        pushPointOutOfPegs(nodes[i], pegs);
      }
      for (let pIdx = 0; pIdx < pegs.length; pIdx++) {
        const peg = pegs[pIdx];
        const minR = peg.r + PEG_CLEARANCE;
        for (let i = 0; i < last; i++) {
          const a = nodes[i];
          const b = nodes[i + 1];
          const proj = pointToSegment(peg, a, b);
          if (proj.dist < minR) {
            const nx = proj.dist > 1e-5 ? (proj.x - peg.x) / proj.dist : 1;
            const ny = proj.dist > 1e-5 ? (proj.y - peg.y) / proj.dist : 0;
            const push = minR - proj.dist;
            const wa = i === 0 ? 0 : 1 - proj.t;
            const wb = i + 1 === last ? 0 : proj.t;
            const wSum = wa + wb;
            if (wSum > 1e-5) {
              if (i > 0) {
                a.x += nx * push * (wa / wSum);
                a.y += ny * push * (wa / wSum);
              }
              if (i + 1 < last) {
                b.x += nx * push * (wb / wSum);
                b.y += ny * push * (wb / wSum);
              }
            }
          }
        }
      }
    }

    // Board bounds clamp
    for (let i = 1; i < last; i++) {
      clampToBoard(nodes[i]);
    }
  }

  // Final anti-tear pass + strict pin guarantee
  for (let pass = 0; pass < 3; pass++) {
    nodes[0].x = rope.pinStart.x;
    nodes[0].y = rope.pinStart.y;
    nodes[last].x = rope.pinEnd.x;
    nodes[last].y = rope.pinEnd.y;
    for (let i = 0; i < last; i++) {
      const a = nodes[i];
      const b = nodes[i + 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      if (d > segLen && d > 1e-6) {
        const diff = (d - segLen) / d;
        const wa = i === 0 ? 0 : 1;
        const wb = i + 1 === last ? 0 : 1;
        const wSum = wa + wb;
        if (wSum > 0) {
          if (wa > 0) {
            a.x += dx * diff * (wa / wSum);
            a.y += dy * diff * (wa / wSum);
          }
          if (wb > 0) {
            b.x -= dx * diff * (wb / wSum);
            b.y -= dy * diff * (wb / wSum);
          }
        }
      }
    }
  }
  nodes[0].x = rope.pinStart.x;
  nodes[0].y = rope.pinStart.y;
  nodes[last].x = rope.pinEnd.x;
  nodes[last].y = rope.pinEnd.y;
}

/**
 * Drag a grabbed node of a rope smoothly toward (targetX, targetY) using substeps.
 * Guarantees no teleportation, no tearing, fixed endpoints, and peg avoidance.
 */
export function dragRopeNode(rope, grabIdx, targetX, targetY, pegs = []) {
  if (rope.locked) return false;
  const last = rope.nodes.length - 1;
  if (grabIdx <= 0 || grabIdx >= last) return false;

  const rawTarget = { x: targetX, y: targetY };
  clampToBoard(rawTarget);
  pushPointOutOfPegs(rawTarget, pegs);
  const clamped = clampTargetReachable(rope, grabIdx, rawTarget);
  pushPointOutOfPegs(clamped, pegs);

  const curr = rope.nodes[grabIdx];
  const totalDist = dist(curr, clamped);
  const steps = Math.max(1, Math.ceil(totalDist / PHYSICS.maxSubstepDist));

  const startX = curr.x;
  const startY = curr.y;

  for (let s = 1; s <= steps; s++) {
    const ratio = s / steps;
    const stepPos = {
      x: startX + (clamped.x - startX) * ratio,
      y: startY + (clamped.y - startY) * ratio,
    };
    pushPointOutOfPegs(stepPos, pegs);

    const dx = stepPos.x - rope.nodes[grabIdx].x;
    const dy = stepPos.y - rope.nodes[grabIdx].y;

    // Natural finger-lift influence on immediate neighbors
    const weights = [
      [0, 1.0],
      [-1, 0.42],
      [1, 0.42],
      [-2, 0.16],
      [2, 0.16],
    ];
    for (let w = 0; w < weights.length; w++) {
      const idx = grabIdx + weights[w][0];
      const weight = weights[w][1];
      if (idx > 0 && idx < last) {
        rope.nodes[idx].x += dx * weight;
        rope.nodes[idx].y += dy * weight;
        clampToBoard(rope.nodes[idx]);
        pushPointOutOfPegs(rope.nodes[idx], pegs);
      }
    }

    solveRopeConstraints(rope, pegs, PHYSICS.dragIterations, grabIdx, stepPos);
  }

  rope.settleRemaining = PHYSICS.settleFrames;
  return true;
}

/**
 * Gentle post-release convergence (zero spring-back to original shape).
 */
export function settleRope(rope, pegs = [], frames = 1) {
  if (rope.locked) return;
  for (let f = 0; f < frames; f++) {
    if (rope.settleRemaining <= 0 && frames === 1) break;
    solveRopeConstraints(rope, pegs, PHYSICS.settleIterations, -1, null);
    if (rope.settleRemaining > 0) rope.settleRemaining--;
  }
}

/**
 * Hit-test pointer (x, y) against all ropes.
 * Prefers draggable ropes over blocked (locked / non-mid-grip) ropes within hitRadius.
 */
export function hitTestRopes(ropes, x, y, hitRadius = HIT_RADIUS) {
  const p = { x, y };
  let bestDraggable = null;
  let bestBlocked = null;

  for (let rIdx = ropes.length - 1; rIdx >= 0; rIdx--) {
    const rope = ropes[rIdx];
    const nodes = rope.nodes;
    const last = nodes.length - 1;

    let minDist = Infinity;
    let bestNodeIdx = -1;
    let bestPoint = null;

    for (let s = 0; s < last; s++) {
      const info = pointToSegment(p, nodes[s], nodes[s + 1]);
      if (info.dist < minDist) {
        minDist = info.dist;
        // Pick nearest interior node along segment
        let candidate = info.t < 0.5 ? s : s + 1;
        if (candidate <= 0) candidate = 1;
        if (candidate >= last) candidate = last - 1;
        bestNodeIdx = candidate;
        bestPoint = { x: info.x, y: info.y };
      }
    }

    if (minDist > hitRadius || bestNodeIdx < 1) continue;

    if (rope.locked) {
      if (!bestBlocked || minDist < bestBlocked.dist) {
        bestBlocked = {
          ropeIndex: rIdx,
          ropeId: rope.id,
          nodeIndex: bestNodeIdx,
          dist: minDist,
          point: bestPoint,
          blockedReason: 'locked',
        };
      }
      continue;
    }

    if (rope.midGrip) {
      const { minIdx, maxIdx } = getMidGripRange(nodes.length);
      if (bestNodeIdx < minIdx || bestNodeIdx > maxIdx) {
        // Also check if an allowed mid-grip segment is still within hitRadius
        let midMinDist = Infinity;
        let midBestNode = -1;
        let midBestPt = null;
        for (let s = minIdx; s < maxIdx; s++) {
          const info = pointToSegment(p, nodes[s], nodes[s + 1]);
          if (info.dist < midMinDist) {
            midMinDist = info.dist;
            midBestNode = Math.max(minIdx, Math.min(maxIdx, info.t < 0.5 ? s : s + 1));
            midBestPt = { x: info.x, y: info.y };
          }
        }
        if (midMinDist <= hitRadius) {
          if (!bestDraggable || midMinDist < bestDraggable.dist) {
            bestDraggable = {
              ropeIndex: rIdx,
              ropeId: rope.id,
              nodeIndex: midBestNode,
              dist: midMinDist,
              point: midBestPt,
              blockedReason: null,
            };
          }
        } else if (!bestBlocked || minDist < bestBlocked.dist) {
          bestBlocked = {
            ropeIndex: rIdx,
            ropeId: rope.id,
            nodeIndex: bestNodeIdx,
            dist: minDist,
            point: bestPoint,
            blockedReason: 'mid_grip',
          };
        }
        continue;
      }
    }

    if (!bestDraggable || minDist < bestDraggable.dist) {
      bestDraggable = {
        ropeIndex: rIdx,
        ropeId: rope.id,
        nodeIndex: bestNodeIdx,
        dist: minDist,
        point: bestPoint,
        blockedReason: null,
      };
    }
  }

  return bestDraggable || bestBlocked || null;
}

/**
 * Measure maximum segment stretch ratio of a rope relative to its rest segLen.
 */
export function maxSegmentStretchRatio(rope) {
  let maxRatio = 0;
  for (let i = 0; i < rope.nodes.length - 1; i++) {
    const ratio = dist(rope.nodes[i], rope.nodes[i + 1]) / rope.segLen;
    if (ratio > maxRatio) maxRatio = ratio;
  }
  return maxRatio;
}

export { ROPE_SEGMENTS };
