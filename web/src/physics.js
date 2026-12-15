// Position-Based Dynamics (PBD) soft rope physics + over/under weave & knot tightening (zero DOM deps)

import {
  BOARD_W,
  BOARD_H,
  BOARD_PAD,
  ROPE_SEGMENTS,
  HIT_RADIUS,
  PEG_CLEARANCE,
  PHYSICS,
  KNOT_CONFIG,
} from './constants.js';
import {
  dist,
  pointToSegment,
  segmentsIntersect,
  sampleSegmentZ,
  ropeLength,
  findCrossings,
  findSelfCrossings,
  computePegWinding,
  countRopeUnderPins,
  detectKnotClusters,
} from './geometry.js';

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
  baseZ = null,
}) {
  const resolvedBaseZ = typeof baseZ === 'number' ? baseZ : id;
  const cloned = nodes.map((p, idx) => ({
    x: p.x,
    y: p.y,
    z: typeof p.z === 'number' ? p.z : resolvedBaseZ + Math.sin((idx / Math.max(1, nodes.length - 1)) * Math.PI * 2 + id * 1.1) * 0.45,
  }));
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
    restLength: computedSegLen * (cloned.length - 1),
    cinchTension: 0,
    midGrip: Boolean(midGrip),
    locked: Boolean(locked),
    baseZ: resolvedBaseZ,
    settleRemaining: 0,
    lastDragResult: null,
  };
}

export function cloneRopes(ropes) {
  return ropes.map((r) => ({
    ...r,
    restLength: typeof r.restLength === 'number' ? r.restLength : r.segLen * (r.nodes.length - 1),
    cinchTension: typeof r.cinchTension === 'number' ? r.cinchTension : 0,
    pinStart: { x: r.pinStart.x, y: r.pinStart.y },
    pinEnd: { x: r.pinEnd.x, y: r.pinEnd.y },
    nodes: r.nodes.map((n) => ({
      x: n.x,
      y: n.y,
      z: typeof n.z === 'number' ? n.z : (typeof r.baseZ === 'number' ? r.baseZ : r.id),
    })),
  }));
}

/**
 * Assign smooth braided per-node z elevations so intersecting ropes genuinely weave
 * OVER and UNDER each other (pairs with >=2 crossings alternate over/under!).
 */
export function assignBraidedWeaveZ(ropes) {
  const n = ropes.length;
  for (let i = 0; i < n; i++) {
    const r = ropes[i];
    const last = r.nodes.length - 1;
    // Start all ropes around a shared central elevation band with smooth phase-shifted waves
    for (let k = 0; k <= last; k++) {
      const t = k / Math.max(1, last);
      const wave = Math.sin(t * Math.PI * 3 + i * 1.37) * 0.75 + Math.cos(t * Math.PI * 2 - i * 0.85) * 0.35;
      r.nodes[k].z = 1.0 + wave + (i * 0.08);
    }
    r.baseZ = 1.0 + i * 0.08;
  }

  // Enforce crisp alternating over/under at multi-crossing pairs!
  const crossings = findCrossings(ropes);
  const byPair = new Map();
  for (const c of crossings) {
    const key = `${Math.min(c.ropeA, c.ropeB)}:${Math.max(c.ropeA, c.ropeB)}`;
    if (!byPair.has(key)) byPair.set(key, []);
    byPair.get(key).push(c);
  }

  const ropeById = new Map(ropes.map((r) => [r.id, r]));

  function bumpNodeZ(rope, centerSeg, deltaZ) {
    const last = rope.nodes.length - 1;
    const center = Math.max(0, Math.min(last, centerSeg));
    const weights = [
      [-2, 0.35],
      [-1, 0.75],
      [0, 1.0],
      [1, 1.0],
      [2, 0.75],
      [3, 0.35],
    ];
    for (const [off, w] of weights) {
      const idx = center + off;
      if (idx >= 0 && idx <= last) {
        rope.nodes[idx].z += deltaZ * w;
      }
    }
  }

  for (const [, list] of byPair.entries()) {
    list.sort((a, b) => a.segA - b.segA || a.segB - b.segB);
    for (let idx = 0; idx < list.length; idx++) {
      const c = list[idx];
      const rA = ropeById.get(c.ropeA);
      const rB = ropeById.get(c.ropeB);
      if (!rA || !rB) continue;

      // Alternate polarity across crossings of the same pair
      const wantAOver = ((c.ropeA + c.ropeB + idx) & 1) === 0;
      const zA = (rA.nodes[c.segA].z + rA.nodes[c.segA + 1].z) * 0.5;
      const zB = (rB.nodes[c.segB].z + rB.nodes[c.segB + 1].z) * 0.5;
      const diff = zA - zB;
      const targetMargin = 0.9;

      if (wantAOver && diff < targetMargin) {
        const push = (targetMargin - diff) * 0.55;
        bumpNodeZ(rA, c.segA, push);
        bumpNodeZ(rB, c.segB, -push);
      } else if (!wantAOver && diff > -targetMargin) {
        const push = (targetMargin + diff) * 0.55;
        bumpNodeZ(rA, c.segA, -push);
        bumpNodeZ(rB, c.segB, push);
      }
    }
  }

  // Clamp z to a clean range [-4, 6]
  for (const r of ropes) {
    let sum = 0;
    for (const node of r.nodes) {
      if (node.z < -4) node.z = -4;
      else if (node.z > 6) node.z = 6;
      sum += node.z;
    }
    r.baseZ = sum / r.nodes.length;
  }

  return ropes;
}

function clampToBoard(p) {
  if (p.x < BOARD_PAD) p.x = BOARD_PAD;
  else if (p.x > BOARD_W - BOARD_PAD) p.x = BOARD_W - BOARD_PAD;
  if (p.y < BOARD_PAD) p.y = BOARD_PAD;
  else if (p.y > BOARD_H - BOARD_PAD) p.y = BOARD_H - BOARD_PAD;
}

function pushPointOutOfPegs(p, pegs, refPt = null) {
  if (!pegs || pegs.length === 0) return false;
  let pushed = false;
  for (let pass = 0; pass < 3; pass++) {
    let any = false;
    for (let i = 0; i < pegs.length; i++) {
      const peg = pegs[i];
      const minR = peg.r + PEG_CLEARANCE;
      const dx = p.x - peg.x;
      const dy = p.y - peg.y;
      const dSq = dx * dx + dy * dy;
      if (dSq < minR * minR) {
        const d = Math.sqrt(dSq);
        let nx;
        let ny;
        if (d < 1.5 && refPt) {
          const rx = refPt.x - peg.x;
          const ry = refPt.y - peg.y;
          const rd = Math.hypot(rx, ry);
          if (rd > 1e-4) {
            nx = rx / rd;
            ny = ry / rd;
          } else {
            nx = 1;
            ny = 0;
          }
        } else if (d < 1e-5) {
          nx = 1;
          ny = 0;
        } else {
          nx = dx / d;
          ny = dy / d;
        }
        p.x = peg.x + nx * minR;
        p.y = peg.y + ny * minR;
        any = true;
        pushed = true;
      }
    }
    if (!any) break;
  }
  return pushed;
}

/**
 * Prevent a moving point from tunneling straight across a solid peg cylinder.
 * If the segment [prevPt -> nextPt] enters a peg's clearance circle, slides smoothly
 * along the exterior rim on the entry side instead of jumping across the peg center.
 */
function preventPointTunnelingAcrossPegs(prevPt, nextPt, pegs) {
  if (!pegs || pegs.length === 0) return { x: nextPt.x, y: nextPt.y, hitPeg: false };
  const cur = { x: nextPt.x, y: nextPt.y };
  let hitPeg = false;

  for (let pass = 0; pass < 3; pass++) {
    let any = false;
    for (let i = 0; i < pegs.length; i++) {
      const peg = pegs[i];
      const minR = peg.r + PEG_CLEARANCE;
      const swept = pointToSegment(peg, prevPt, cur);
      if (swept.dist < minR - 1e-4) {
        hitPeg = true;
        any = true;
        const rvx = prevPt.x - peg.x;
        const rvy = prevPt.y - peg.y;
        const rvd = Math.hypot(rvx, rvy);
        const a0 = rvd > 1e-4 ? Math.atan2(rvy, rvx) : Math.atan2(cur.y - peg.y, cur.x - peg.x);
        const tx = -Math.sin(a0);
        const ty = Math.cos(a0);
        const mvx = cur.x - prevPt.x;
        const mvy = cur.y - prevPt.y;
        const tangSlide = mvx * tx + mvy * ty;
        const maxAngleStep = 0.28;
        const deltaA = Math.max(-maxAngleStep, Math.min(maxAngleStep, tangSlide / Math.max(8, minR)));
        const outAngle = a0 + deltaA;
        cur.x = peg.x + Math.cos(outAngle) * (minR + 0.15);
        cur.y = peg.y + Math.sin(outAngle) * (minR + 0.15);
      }
    }
    if (!any) break;
  }

  pushPointOutOfPegs(cur, pegs, prevPt);
  return { x: cur.x, y: cur.y, hitPeg };
}

/**
 * Multi-pass side-preserving node-vs-peg AND segment-vs-peg projection.
 * Handles straight-into-peg, grazing slide, double-peg pinch, and post-settle convergence
 * without EVER allowing a node or segment to penetrate any peg cylinder.
 */
function enforcePegClearance(nodes, prevNodes, pegs) {
  if (!pegs || pegs.length === 0) return;
  const last = nodes.length - 1;

  for (let pass = 0; pass < 4; pass++) {
    let violated = false;

    for (let i = 1; i < last; i++) {
      if (pushPointOutOfPegs(nodes[i], pegs, prevNodes ? prevNodes[i] : null)) {
        violated = true;
      }
    }

    for (let pIdx = 0; pIdx < pegs.length; pIdx++) {
      const peg = pegs[pIdx];
      const minR = peg.r + PEG_CLEARANCE;
      for (let i = 0; i < last; i++) {
        const a = nodes[i];
        const b = nodes[i + 1];
        const proj = pointToSegment(peg, a, b);

        // Also detect if segment swept/flipped across the peg center compared to prevNodes
        let flippedAcross = false;
        if (prevNodes) {
          const pa = prevNodes[i];
          const pb = prevNodes[i + 1];
          const prevProj = pointToSegment(peg, pa, pb);
          const prevCross = (pb.x - pa.x) * (peg.y - pa.y) - (pb.y - pa.y) * (peg.x - pa.x);
          const currCross = (b.x - a.x) * (peg.y - a.y) - (b.y - a.y) * (peg.x - a.x);
          if (prevCross * currCross < 0 && prevProj.dist < minR * 2.2 && proj.dist < minR * 2.2) {
            flippedAcross = true;
          }
        }

        if (proj.dist < minR || flippedAcross) {
          violated = true;
          let nx;
          let ny;
          if ((proj.dist < minR * 0.45 || flippedAcross) && prevNodes) {
            const pProj = pointToSegment(peg, prevNodes[i], prevNodes[i + 1]);
            const pd = Math.hypot(pProj.x - peg.x, pProj.y - peg.y);
            if (pd > 1e-4) {
              nx = (pProj.x - peg.x) / pd;
              ny = (pProj.y - peg.y) / pd;
            } else {
              nx = 1;
              ny = 0;
            }
          } else if (proj.dist > 1e-5) {
            nx = (proj.x - peg.x) / proj.dist;
            ny = (proj.y - peg.y) / proj.dist;
          } else {
            nx = 1;
            ny = 0;
          }

          // Signed projection along the safe outward normal
          const currSigned = (proj.x - peg.x) * nx + (proj.y - peg.y) * ny;
          const push = Math.max(0.2, (minR + 0.1) - currSigned);
          const wa = i === 0 ? 0 : Math.max(0.15, 1 - proj.t);
          const wb = i + 1 === last ? 0 : Math.max(0.15, proj.t);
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

    if (!violated) break;
  }

  for (let i = 1; i < last; i++) {
    clampToBoard(nodes[i]);
    pushPointOutOfPegs(nodes[i], pegs, prevNodes ? prevNodes[i] : null);
  }
}

/**
 * Compute real fixed-length slack budget, tautness, and friction-lock state for a rope.
 */
export function computeRopeSlack(rope, pegs = [], crossings = []) {
  const restLength = typeof rope.restLength === 'number'
    ? rope.restLength
    : rope.segLen * (rope.nodes.length - 1);
  const currentLength = ropeLength(rope.nodes);
  const chordLength = dist(rope.pinStart, rope.pinEnd);
  const availableSlack = Math.max(0, restLength - currentLength);
  const tautness = Math.min(1.05, currentLength / Math.max(1, restLength));
  const cinchTension = Math.max(0, Math.min(1, rope.cinchTension || 0));
  const isTaut = tautness >= PHYSICS.tautThreshold;
  const isFrictionLocked = cinchTension >= PHYSICS.cinchLockThreshold && availableSlack < PHYSICS.flipSlackMin;
  const canFlip = !isFrictionLocked && availableSlack >= PHYSICS.flipSlackMin;

  return {
    restLength,
    currentLength,
    chordLength,
    availableSlack,
    tautness,
    cinchTension,
    isTaut,
    isFrictionLocked,
    canFlip,
  };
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

export function solveRopeConstraints(rope, pegs, iterations, grabIdx = -1, grabPos = null, pinnedCrossings = null) {
  const nodes = rope.nodes;
  const last = nodes.length - 1;
  const segLen = rope.segLen;
  const hasPegs = pegs && pegs.length > 0;
  const prevNodes = hasPegs ? nodes.map((n) => ({ x: n.x, y: n.y })) : null;

  // Build quick pin map for nodes held down underneath an over-rope (LIFO physical hold-down)
  const pinMap = pinnedCrossings && pinnedCrossings.length > 0 ? new Map() : null;
  if (pinMap) {
    for (let i = 0; i < pinnedCrossings.length; i++) {
      const pc = pinnedCrossings[i];
      if (pc.segIdx > 0 && pc.segIdx < last) {
        pinMap.set(pc.segIdx, pc);
      }
      if (pc.segIdx + 1 > 0 && pc.segIdx + 1 < last) {
        pinMap.set(pc.segIdx + 1, pc);
      }
    }
  }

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

    // Hold pinned under-segments anchored beneath their pressing over-rope
    if (pinMap) {
      for (const [idx, pc] of pinMap.entries()) {
        if (idx === grabIdx) continue;
        const dx = nodes[idx].x - pc.x;
        const dy = nodes[idx].y - pc.y;
        const d = Math.hypot(dx, dy);
        const maxSlip = 6.5;
        if (d > maxSlip) {
          nodes[idx].x = pc.x + (dx / d) * maxSlip;
          nodes[idx].y = pc.y + (dy / d) * maxSlip;
        }
      }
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
        // Stiff inextensible upper bound (fixed total cord length!)
        diff = (d - segLen) / d;
      } else if (d < minSegLen) {
        diff = ((d - minSegLen) / d) * 0.65;
      } else {
        continue;
      }

      const wa = i === 0 ? 0 : i === grabIdx ? 0.08 : (pinMap && pinMap.has(i) ? 0.12 : 1);
      const wb = i + 1 === last ? 0 : i + 1 === grabIdx ? 0.08 : (pinMap && pinMap.has(i + 1) ? 0.12 : 1);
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
        if (i === grabIdx || (pinMap && pinMap.has(i))) continue;
        const prev = nodes[i - 1];
        const curr = nodes[i];
        const next = nodes[i + 1];
        const mx = (prev.x + next.x) * 0.5;
        const my = (prev.y + next.y) * 0.5;
        curr.x += (mx - curr.x) * smooth;
        curr.y += (my - curr.y) * smooth;
      }
    }

    // Board bounds clamp
    for (let i = 1; i < last; i++) {
      clampToBoard(nodes[i]);
    }

    // Obstacle peg collision AFTER distance + bounds so peg clearance is NEVER violated
    if (hasPegs) {
      enforcePegClearance(nodes, prevNodes, pegs);
    }
  }

  // Final anti-tear + fixed-length pass WITH strict peg clearance after every pass!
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
    if (hasPegs) {
      enforcePegClearance(nodes, prevNodes, pegs);
    }
  }

  nodes[0].x = rope.pinStart.x;
  nodes[0].y = rope.pinStart.y;
  nodes[last].x = rope.pinEnd.x;
  nodes[last].y = rope.pinEnd.y;
  if (hasPegs) {
    enforcePegClearance(nodes, prevNodes, pegs);
  }
}

/**
 * Compute tactile mobility factor [minPinMobility..1.0] when dragging a rope pinned under others.
 */
export function computePinMobility(rope, grabIdx, crossings) {
  if (!crossings || crossings.length === 0) return 1.0;
  const underPins = countRopeUnderPins(crossings, rope.id, grabIdx, 3);
  if (underPins <= 0) return 1.0;
  return Math.max(PHYSICS.minPinMobility, 1.0 - underPins * PHYSICS.pinResistancePerLayer);
}

/**
 * Check if moving a point from prevPt to nextPt crosses any segment of an over-rope
 * whose z is HIGHER than the dragged rope's z at grabIdx.
 */
function clipStepAgainstOverRopes(rope, grabIdx, prevPt, nextPt, allRopes, overRopeIds) {
  if (!allRopes || overRopeIds.size === 0) {
    return { x: nextPt.x, y: nextPt.y, blocked: false, blockingRopeId: null, blockPoint: null };
  }
  const grabZ = typeof rope.nodes[grabIdx].z === 'number' ? rope.nodes[grabIdx].z : rope.baseZ;
  let bestT = 1.0;
  let blockingRopeId = null;
  let blockPoint = null;

  for (let r = 0; r < allRopes.length; r++) {
    const other = allRopes[r];
    if (other.id === rope.id || !overRopeIds.has(other.id)) continue;
    const oNodes = other.nodes;
    for (let s = 0; s < oNodes.length - 1; s++) {
      const segZ = sampleSegmentZ(other, s, 0.5);
      // Only block when dragged strand is strictly UNDER this over-rope segment!
      if (grabZ >= segZ - 1e-4) continue;

      const hit = segmentsIntersect(prevPt, nextPt, oNodes[s], oNodes[s + 1]);
      if (hit && hit.t < bestT) {
        bestT = Math.max(0, hit.t - 0.08);
        blockingRopeId = other.id;
        blockPoint = { x: hit.x, y: hit.y };
      } else {
        // Clearance check when moving closer to an over-rope segment
        const endProj = pointToSegment(nextPt, oNodes[s], oNodes[s + 1]);
        const startProj = pointToSegment(prevPt, oNodes[s], oNodes[s + 1]);
        if (endProj.dist < PHYSICS.ropeBarrierClearance && endProj.dist < startProj.dist) {
          const safeT = Math.max(0, (startProj.dist - PHYSICS.ropeBarrierClearance) / Math.max(1e-4, startProj.dist - endProj.dist));
          if (safeT < bestT) {
            bestT = safeT;
            blockingRopeId = other.id;
            blockPoint = { x: endProj.x, y: endProj.y };
          }
        }
      }
    }
  }

  if (blockingRopeId !== null) {
    return {
      x: prevPt.x + (nextPt.x - prevPt.x) * bestT,
      y: prevPt.y + (nextPt.y - prevPt.y) * bestT,
      blocked: true,
      blockingRopeId,
      blockPoint,
    };
  }
  return { x: nextPt.x, y: nextPt.y, blocked: false, blockingRopeId: null, blockPoint: null };
}

/**
 * Fast O(S^2) pair-only crossing count where `rope` is strictly UNDER `overRope`.
 * Checks ONLY the two ropes [rope, overRope] instead of all O(N^2) pairs in the board!
 */
function countUnderCrossingsWith(ropes, ropeId, overRopeId, nearSeg = null) {
  const rope = ropes.find((r) => r.id === ropeId);
  const overRope = ropes.find((r) => r.id === overRopeId);
  if (!rope || !overRope) return 0;
  const crossings = findCrossings([rope, overRope]);
  let count = 0;
  for (let i = 0; i < crossings.length; i++) {
    const c = crossings[i];
    if (c.underRopeId === ropeId && c.overRopeId === overRopeId) {
      if (nearSeg === null || Math.abs(c.underSeg - nearSeg) <= 4) {
        count++;
      }
    }
  }
  return count;
}

/**
 * Drag a grabbed node of a rope smoothly toward (targetX, targetY) using substeps.
 * Enforces:
 *  1) Zero peg penetration (continuous anti-tunneling + multi-pass segment/node clearance)
 *  2) Over/under LIFO blocking (pinned under-segments CANNOT cut across over-ropes)
 *  3) Fixed total cord length, slack budget & tension friction
 *  4) Fixed endpoints & zero tearing
 *
 * Optional `options`: {
 *   ropes, crossings, applyResistance, enforceOverUnder, applyTensionFriction
 * }
 */
export function dragRopeNode(rope, grabIdx, targetX, targetY, pegs = [], options = null) {
  if (rope.locked) return false;
  const last = rope.nodes.length - 1;
  if (grabIdx <= 0 || grabIdx >= last) return false;

  const curr = rope.nodes[grabIdx];
  const allRopes = options && options.ropes ? options.ropes : null;
  const enforceOverUnder = Boolean(allRopes && (!options || options.enforceOverUnder !== false));
  const initialCrossings = options && options.crossings
    ? options.crossings
    : (allRopes ? findCrossings(allRopes) : null);

  let blockedByOver = false;
  let blockingRopeId = null;
  let blockPoint = null;
  let blockedByTension = false;
  let blockedByPeg = false;

  // Gather active inter-rope crossings where THIS rope is pinned UNDER another rope
  const underPins = [];
  const overRopeIds = new Set();
  const initialUnderCountByOver = new Map();
  if (enforceOverUnder && initialCrossings) {
    for (let i = 0; i < initialCrossings.length; i++) {
      const c = initialCrossings[i];
      if (c.underRopeId === rope.id) {
        underPins.push({
          overRopeId: c.overRopeId,
          overSeg: c.overSeg,
          segIdx: c.underSeg,
          x: c.x,
          y: c.y,
        });
        overRopeIds.add(c.overRopeId);
        initialUnderCountByOver.set(
          c.overRopeId,
          (initialUnderCountByOver.get(c.overRopeId) || 0) + 1
        );
      }
    }
  }

  let effTargetX = targetX;
  let effTargetY = targetY;

  // 1) Over/Under direct pinned-zone clamp: grabbing directly inside an under-pin cannot yank free!
  let directGrabPin = null;
  if (enforceOverUnder && underPins.length > 0) {
    for (let i = 0; i < underPins.length; i++) {
      const pin = underPins[i];
      if (Math.abs(grabIdx - pin.segIdx) <= PHYSICS.underPinWindowSegs) {
        directGrabPin = pin;
        break;
      }
    }
  }

  if (directGrabPin) {
    const dx = effTargetX - directGrabPin.x;
    const dy = effTargetY - directGrabPin.y;
    const d = Math.hypot(dx, dy);
    const maxWiggle = 7.5;
    if (d > maxWiggle) {
      effTargetX = directGrabPin.x + (dx / d) * maxWiggle;
      effTargetY = directGrabPin.y + (dy / d) * maxWiggle;
      blockedByOver = true;
      blockingRopeId = directGrabPin.overRopeId;
      blockPoint = { x: directGrabPin.x, y: directGrabPin.y };
    }
  } else if (options && options.applyResistance && initialCrossings) {
    const mobility = computePinMobility(rope, grabIdx, initialCrossings);
    if (mobility < 0.999) {
      effTargetX = curr.x + (targetX - curr.x) * mobility;
      effTargetY = curr.y + (targetY - curr.y) * mobility;
    }
  }

  // 2) Fixed-length slack & tension friction:
  // Pulling a cinched/taut rope FURTHER outward hits friction lock; pushing inward feeds slack & relaxes tension!
  if (!options || options.applyTensionFriction !== false) {
    const slackInfo = computeRopeSlack(rope, pegs, initialCrossings || []);
    const chordMidX = (rope.pinStart.x + rope.pinEnd.x) * 0.5;
    const chordMidY = (rope.pinStart.y + rope.pinEnd.y) * 0.5;
    const prevDistMid = Math.hypot(curr.x - chordMidX, curr.y - chordMidY);
    const nextDistMid = Math.hypot(effTargetX - chordMidX, effTargetY - chordMidY);
    const pullingOutward = nextDistMid > prevDistMid + 2;

    if (pullingOutward && (slackInfo.isFrictionLocked || (slackInfo.cinchTension > 0.4 && slackInfo.isTaut))) {
      const damp = slackInfo.isFrictionLocked ? 0.18 : Math.max(0.35, 1 - slackInfo.cinchTension * 0.55);
      effTargetX = curr.x + (effTargetX - curr.x) * damp;
      effTargetY = curr.y + (effTargetY - curr.y) * damp;
      blockedByTension = true;
    } else if (!pullingOutward && (rope.cinchTension || 0) > 0) {
      // Feeding slack back toward the chord relaxes knot friction!
      rope.cinchTension = Math.max(0, (rope.cinchTension || 0) - 0.12);
    }
  }

  const rawTarget = { x: effTargetX, y: effTargetY };
  clampToBoard(rawTarget);
  const clamped = clampTargetReachable(rope, grabIdx, rawTarget);

  const totalDist = dist(curr, clamped);
  const substepSize = pegs && pegs.length > 0 ? PHYSICS.pegSubstepDist : PHYSICS.maxSubstepDist;
  const steps = Math.max(1, Math.ceil(totalDist / substepSize));

  const startX = curr.x;
  const startY = curr.y;

  // Also check same-rope self-loop over/under blocking
  const initialSelfCrossings = enforceOverUnder ? findSelfCrossings(rope) : [];

  for (let s = 1; s <= steps; s++) {
    const ratio = s / steps;
    const prevGrab = { x: rope.nodes[grabIdx].x, y: rope.nodes[grabIdx].y };
    let desired = {
      x: startX + (clamped.x - startX) * ratio,
      y: startY + (clamped.y - startY) * ratio,
    };

    // Anti-tunneling across solid pegs
    if (pegs && pegs.length > 0) {
      const pegSlide = preventPointTunnelingAcrossPegs(prevGrab, desired, pegs);
      desired = { x: pegSlide.x, y: pegSlide.y };
      if (pegSlide.hitPeg) blockedByPeg = true;
    }

    // Hard barrier against over-ropes (under-strand CANNOT pass through over-rope!)
    if (enforceOverUnder && overRopeIds.size > 0) {
      const clipped = clipStepAgainstOverRopes(rope, grabIdx, prevGrab, desired, allRopes, overRopeIds);
      desired = { x: clipped.x, y: clipped.y };
      if (clipped.blocked) {
        blockedByOver = true;
        blockingRopeId = clipped.blockingRopeId;
        blockPoint = clipped.blockPoint;
      }
    }

    // Same-rope self-loop under-strand guard: cannot drag underSeg across overSeg of same rope
    if (enforceOverUnder && initialSelfCrossings.length > 0) {
      let selfBlocked = false;
      for (let scIdx = 0; scIdx < initialSelfCrossings.length; scIdx++) {
        const sc = initialSelfCrossings[scIdx];
        if (Math.abs(grabIdx - sc.underSeg) <= 3 && Math.abs(grabIdx - sc.overSeg) > 3) {
          const hit = segmentsIntersect(prevGrab, desired, rope.nodes[sc.overSeg], rope.nodes[sc.overSeg + 1]);
          if (hit) {
            desired = {
              x: prevGrab.x + (desired.x - prevGrab.x) * Math.max(0, hit.t - 0.1),
              y: prevGrab.y + (desired.y - prevGrab.y) * Math.max(0, hit.t - 0.1),
            };
            blockedByOver = true;
            blockingRopeId = rope.id;
            blockPoint = { x: hit.x, y: hit.y };
            selfBlocked = true;
            break;
          }
        }
      }
      if (selfBlocked) {
        // Keep moving only up to the barrier
      }
    }

    const prevStepNodes = enforceOverUnder && underPins.length > 0
      ? rope.nodes.map((n) => ({ x: n.x, y: n.y, z: n.z }))
      : null;

    const dx = desired.x - prevGrab.x;
    const dy = desired.y - prevGrab.y;

    // Natural finger-lift influence on immediate neighbors (respecting peg non-tunneling)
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
        const nPrev = { x: rope.nodes[idx].x, y: rope.nodes[idx].y };
        const nNext = { x: nPrev.x + dx * weight, y: nPrev.y + dy * weight };
        clampToBoard(nNext);
        if (pegs && pegs.length > 0) {
          const slid = preventPointTunnelingAcrossPegs(nPrev, nNext, pegs);
          rope.nodes[idx].x = slid.x;
          rope.nodes[idx].y = slid.y;
        } else {
          rope.nodes[idx].x = nNext.x;
          rope.nodes[idx].y = nNext.y;
        }
      }
    }

    solveRopeConstraints(rope, pegs, PHYSICS.dragIterations, grabIdx, desired, underPins);

    // Strict post-substep LIFO topology guard:
    // Dragging an UNDER rope must NOT illegally eliminate an active crossing with its OVER rope!
    if (enforceOverUnder && underPins.length > 0 && prevStepNodes) {
      let illegallyClearedOverId = null;
      let violatedPin = null;
      for (const [overId, prevCount] of initialUnderCountByOver.entries()) {
        const nowCount = countUnderCrossingsWith(allRopes, rope.id, overId);
        if (nowCount < prevCount) {
          illegallyClearedOverId = overId;
          violatedPin = underPins.find((p) => p.overRopeId === overId) || underPins[0];
          break;
        }
      }
      if (illegallyClearedOverId !== null) {
        for (let i = 0; i < rope.nodes.length; i++) {
          rope.nodes[i].x = prevStepNodes[i].x;
          rope.nodes[i].y = prevStepNodes[i].y;
        }
        blockedByOver = true;
        blockingRopeId = illegallyClearedOverId;
        blockPoint = violatedPin ? { x: violatedPin.x, y: violatedPin.y } : prevGrab;
        break;
      }
    }

    if (blockedByOver) break;
  }

  rope.settleRemaining = PHYSICS.settleFrames;
  const result = {
    moved: dist({ x: startX, y: startY }, rope.nodes[grabIdx]) > 0.25,
    blockedByOver,
    blockingRopeId,
    blockPoint,
    blockedByTension,
    blockedByPeg,
  };
  rope.lastDragResult = result;
  return result;
}

/**
 * Check whether a wrapped rope's bight can legally be flipped over the top cap of `pegs[pegIndex]`.
 * Requirements (real-world topology):
 *  1) Rope is actually wrapped around the peg (|winding| >= 1) and not locked.
 *  2) Rope is NOT pinned underneath another rope near the peg wrap (LIFO: clear over-ropes first!).
 *  3) Rope has sufficient slack (not friction-locked dead-tight!).
 */
export function canFlipBightOverPeg(ropes, ropeId, pegIndex, pegs = []) {
  const peg = pegs && pegs[pegIndex];
  if (!peg) return { ok: false, reason: 'no_peg' };
  const rope = ropes.find((r) => r.id === ropeId);
  if (!rope) return { ok: false, reason: 'no_rope' };
  if (rope.locked) return { ok: false, reason: 'locked' };

  const winding = computePegWinding(rope, peg);
  if (winding === 0) return { ok: false, reason: 'not_wrapped', winding: 0 };

  // Check if any OTHER rope lies OVER this rope near the peg wrap
  const crossings = findCrossings(ropes);
  for (let i = 0; i < crossings.length; i++) {
    const c = crossings[i];
    if (c.underRopeId === rope.id) {
      const distToPeg = Math.hypot(c.x - peg.x, c.y - peg.y);
      if (distToPeg <= 115) {
        return {
          ok: false,
          reason: 'pinned_under',
          blockingRopeId: c.overRopeId,
          blockPoint: { x: c.x, y: c.y },
          winding,
        };
      }
    }
  }

  const slack = computeRopeSlack(rope, pegs, crossings);
  if (!slack.canFlip) {
    return {
      ok: false,
      reason: 'insufficient_slack',
      slack,
      winding,
    };
  }

  return { ok: true, winding, slack, peg, ropeId };
}

/**
 * Real-world untangling action: Flip a slack bight ("弯环") up and over a peg's top cap ("翻钉脱环").
 * Unwraps 1 full winding turn around `pegs[pegIndex]` while keeping endpoints strictly fixed
 * and guaranteeing zero peg penetration after landing.
 */
export function flipBightOverPeg(ropes, ropeId, pegIndex, pegs = []) {
  const check = canFlipBightOverPeg(ropes, ropeId, pegIndex, pegs);
  if (!check.ok) return check;

  const rope = ropes.find((r) => r.id === ropeId);
  const peg = pegs[pegIndex];
  const prevWinding = check.winding;
  const nodes = rope.nodes;
  const last = nodes.length - 1;

  // Determine the unwrapped "home" direction from the peg toward the straight chord midpoint
  const midX = (rope.pinStart.x + rope.pinEnd.x) * 0.5;
  const midY = (rope.pinStart.y + rope.pinEnd.y) * 0.5;
  let hx = midX - peg.x;
  let hy = midY - peg.y;
  let hd = Math.hypot(hx, hy);
  if (hd < 4) {
    // Fallback perpendicular to chord
    const cdx = rope.pinEnd.x - rope.pinStart.x;
    const cdy = rope.pinEnd.y - rope.pinStart.y;
    const cd = Math.hypot(cdx, cdy) || 1;
    hx = -cdy / cd;
    hy = cdx / cd;
    hd = 1;
  }
  const homeDirX = hx / hd;
  const homeDirY = hy / hd;
  const minR = peg.r + PEG_CLEARANCE + 8;

  // Smoothly lift the wrapped bight over the peg cap onto the unwrapped side of peg
  const saved = nodes.map((n) => ({ x: n.x, y: n.y, z: n.z }));
  const safeSidePt = {
    x: Math.max(BOARD_PAD + 8, Math.min(BOARD_W - BOARD_PAD - 8, peg.x + homeDirX * (minR + 6))),
    y: Math.max(BOARD_PAD + 8, Math.min(BOARD_H - BOARD_PAD - 8, peg.y + homeDirY * (minR + 6))),
  };

  // Blend interior nodes smoothly across the peg cap onto the home side
  for (let i = 1; i < last; i++) {
    const t = i / last;
    const chordX = rope.pinStart.x + (rope.pinEnd.x - rope.pinStart.x) * t;
    const chordY = rope.pinStart.y + (rope.pinEnd.y - rope.pinStart.y) * t;
    const dPeg = Math.hypot(nodes[i].x - peg.x, nodes[i].y - peg.y);
    const dotHome = (nodes[i].x - peg.x) * homeDirX + (nodes[i].y - peg.y) * homeDirY;
    if (dotHome < minR || dPeg < minR * 3.2) {
      const bell = Math.sin(t * Math.PI);
      const targetX = chordX * (1 - 0.35 * bell) + safeSidePt.x * (0.35 * bell);
      const targetY = chordY * (1 - 0.35 * bell) + safeSidePt.y * (0.35 * bell);
      nodes[i].x = targetX;
      nodes[i].y = targetY;
      clampToBoard(nodes[i]);
    }
  }

  solveRopeConstraints(rope, pegs, 14, -1, null);
  let newWinding = computePegWinding(rope, peg);

  // Fallback direct unwrapped Bezier arc on home side if winding didn't drop
  if (Math.abs(newWinding) >= Math.abs(prevWinding)) {
    const ctrlX = Math.max(BOARD_PAD + 10, Math.min(BOARD_W - BOARD_PAD - 10, midX + homeDirX * 26));
    const ctrlY = Math.max(BOARD_PAD + 10, Math.min(BOARD_H - BOARD_PAD - 10, midY + homeDirY * 26));
    for (let i = 1; i < last; i++) {
      const t = i / last;
      const u = 1 - t;
      nodes[i].x = u * u * rope.pinStart.x + 2 * u * t * ctrlX + t * t * rope.pinEnd.x;
      nodes[i].y = u * u * rope.pinStart.y + 2 * u * t * ctrlY + t * t * rope.pinEnd.y;
      clampToBoard(nodes[i]);
    }
    solveRopeConstraints(rope, pegs, 14, -1, null);
    newWinding = computePegWinding(rope, peg);
  }

  if (Math.abs(newWinding) >= Math.abs(prevWinding)) {
    // Restore if unwrap could not reduce winding
    for (let i = 0; i <= last; i++) {
      nodes[i].x = saved[i].x;
      nodes[i].y = saved[i].y;
    }
    return { ok: false, reason: 'unwrap_failed', winding: prevWinding };
  }

  rope.cinchTension = Math.max(0, (rope.cinchTension || 0) - 0.35);
  rope.settleRemaining = PHYSICS.settleFrames;
  return {
    ok: true,
    ropeId,
    pegIndex,
    prevWinding,
    newWinding,
    peg,
    liftCenter: { x: peg.x, y: peg.y },
  };
}

/**
 * Hit-test pointer (x, y) against obstacle peg caps that currently have wrapped ropes.
 * Returns the highest-z wrapped rope on the hit peg (along with readiness status) or null.
 */
export function hitTestPegCaps(ropes, pegs, x, y, hitRadius = PHYSICS.pegCapHitRadius) {
  if (!pegs || pegs.length === 0) return null;
  for (let p = 0; p < pegs.length; p++) {
    const peg = pegs[p];
    const d = Math.hypot(x - peg.x, y - peg.y);
    if (d > Math.max(hitRadius, peg.r + 9)) continue;

    // Collect ropes wrapped around this peg, prioritizing ready-to-flip and highest z
    const wrapped = [];
    for (let r = 0; r < ropes.length; r++) {
      const rope = ropes[r];
      const w = computePegWinding(rope, peg);
      if (w !== 0) {
        const check = canFlipBightOverPeg(ropes, rope.id, p, pegs);
        wrapped.push({
          pegIndex: p,
          peg,
          ropeId: rope.id,
          ropeIndex: r,
          winding: w,
          canFlip: check.ok,
          reason: check.ok ? null : check.reason,
          blockingRopeId: check.blockingRopeId ?? null,
          baseZ: rope.baseZ || 0,
        });
      }
    }
    if (wrapped.length === 0) continue;
    wrapped.sort((a, b) => {
      if (a.canFlip !== b.canFlip) return a.canFlip ? -1 : 1;
      return b.baseZ - a.baseZ;
    });
    return wrapped[0];
  }
  return null;
}

/**
 * Gentle post-release convergence (zero spring-back to original shape, strict zero peg penetration).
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
 * Physically cinch nearby crossed ropes slightly inward when a player drags in the wrong direction,
 * making the knot feel tangibly tighter while strictly preserving pinned endpoints & no tearing.
 */
export function applyKnotCinch(ropes, crossings, draggedRopeId, pegs = [], strengthScale = 1.0) {
  const relevant = crossings.filter((c) => c.ropeA === draggedRopeId || c.ropeB === draggedRopeId);
  if (relevant.length === 0) return { cinchedNodes: 0, center: null };

  let cx = 0;
  let cy = 0;
  for (const c of relevant) {
    cx += c.x;
    cy += c.y;
  }
  cx /= relevant.length;
  cy /= relevant.length;
  const center = { x: cx, y: cy };

  const pullStrength = KNOT_CONFIG.cinchPullStrength * Math.min(2.0, Math.max(0.5, strengthScale));
  const affectR = KNOT_CONFIG.cinchAffectRadius;
  let cinchedNodes = 0;

  for (let r = 0; r < ropes.length; r++) {
    const rope = ropes[r];
    if (rope.locked) continue;
    let touched = false;
    const last = rope.nodes.length - 1;
    for (let i = 1; i < last; i++) {
      const n = rope.nodes[i];
      const d = Math.hypot(cx - n.x, cy - n.y);
      if (d > 4 && d < affectR) {
        const falloff = 1 - d / affectR;
        const step = Math.min(d * 0.25, pullStrength * falloff);
        n.x += ((cx - n.x) / d) * step;
        n.y += ((cy - n.y) / d) * step;
        clampToBoard(n);
        pushPointOutOfPegs(n, pegs);
        touched = true;
        cinchedNodes++;
      }
    }
    if (touched) {
      rope.cinchTension = Math.min(1.0, (rope.cinchTension || 0) + 0.28 * Math.min(1.6, strengthScale));
      solveRopeConstraints(rope, pegs, 8, -1, null);
    }
  }

  return { cinchedNodes, center };
}

/**
 * Evaluate knot tightening / dead-knot penalty after a completed player drag.
 * Machine-verifiable rule (DESIGN-web.md §2.3):
 *  - Pulling in the wrong direction (crossings increase: delta > 0) physically cinches the knot cluster.
 *  - On formal/challenge levels (penaltyEnabled = true):
 *      * Severe cinch (delta >= 2) or tightening while already in dead_knot state
 *        => enters 'dead_knot', applies +1 penalty move (and -3s in Time Rush).
 *      * Mild cinch (delta === 1 from loose/tangled)
 *        => enters 'tightened', breaks combo, warns player, -1s in Time Rush.
 *  - On tutorial (L1-3) and Zen mode (penaltyEnabled = false):
 *      * Zero step penalty, still returns visual tightening info.
 */
export function evaluateMoveTightening({
  ropes,
  beforeCrossings,
  afterCrossings,
  draggedRopeId,
  pegs = [],
  penaltyEnabled = true,
  wasDeadKnot = false,
}) {
  const beforeCount = beforeCrossings.length;
  const rawAfterCount = afterCrossings.length;
  const rawDelta = rawAfterCount - beforeCount;

  let cinched = false;
  let cinchCenter = null;
  let finalCrossings = afterCrossings;

  if (rawDelta > 0) {
    const cinchRes = applyKnotCinch(ropes, afterCrossings, draggedRopeId, pegs, rawDelta >= 2 ? 1.45 : 0.9);
    cinched = cinchRes.cinchedNodes > 0;
    cinchCenter = cinchRes.center;
    finalCrossings = findCrossings(ropes);
  }

  const finalCount = finalCrossings.length;
  const delta = finalCount - beforeCount;
  const clusterInfo = detectKnotClusters(ropes, finalCrossings);

  const tightened = delta > 0;
  const severe = tightened && (delta >= KNOT_CONFIG.severeDeltaThreshold || wasDeadKnot);
  const deadKnot = finalCount > 0 && (severe || (tightened && clusterInfo.deadKnotCount > 0));

  let penaltyMoves = 0;
  let timePenaltySec = 0;
  let severity = 'none';
  let knotState = finalCount === 0 ? 'clear' : (clusterInfo.deadKnotCount > 0 ? 'tangled' : 'loose');
  let message = '';

  if (tightened) {
    if (severe) {
      severity = 'severe';
      knotState = 'dead_knot';
      if (penaltyEnabled) {
        penaltyMoves = 1;
        timePenaltySec = KNOT_CONFIG.timeRushPenaltySec;
        message = `🪢 拉错方向！线团收紧成死结 (+${penaltyMoves} 罚步)`;
      } else {
        message = '🪢 线团被拉紧了，反方向试试先松开上层线';
      }
    } else {
      severity = 'mild';
      knotState = deadKnot ? 'dead_knot' : 'tightened';
      if (penaltyEnabled) {
        timePenaltySec = 1;
        message = '🪢 交叉增加了！拉紧会打死结，先松开上层线';
      } else {
        message = '🪢 交叉变多了，换个方向拖拖看';
      }
    }
  } else if (delta < 0 && finalCount > 0) {
    knotState = clusterInfo.deadKnotCount > 0 ? 'tangled' : 'loose';
    const draggedRope = ropes.find((r) => r.id === draggedRopeId);
    if (draggedRope) {
      draggedRope.cinchTension = Math.max(0, (draggedRope.cinchTension || 0) - 0.25);
    }
  } else if (finalCount === 0) {
    for (let i = 0; i < ropes.length; i++) {
      ropes[i].cinchTension = 0;
    }
  }

  return {
    beforeCount,
    afterCount: finalCount,
    delta,
    tightened,
    severe,
    deadKnot,
    cinched,
    cinchCenter,
    penaltyMoves,
    timePenaltySec,
    severity,
    knotState,
    tension: clusterInfo.tension,
    clusters: clusterInfo.clusters,
    finalCrossings,
    message,
  };
}

/**
 * Hit-test pointer (x, y) against all ropes.
 * Prefers top-layer (higher z) draggable ropes when overlapping, then falls back to blocked ropes.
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
    let bestZ = typeof rope.baseZ === 'number' ? rope.baseZ : rIdx;

    for (let s = 0; s < last; s++) {
      const info = pointToSegment(p, nodes[s], nodes[s + 1]);
      if (info.dist < minDist) {
        minDist = info.dist;
        let candidate = info.t < 0.5 ? s : s + 1;
        if (candidate <= 0) candidate = 1;
        if (candidate >= last) candidate = last - 1;
        bestNodeIdx = candidate;
        bestPoint = { x: info.x, y: info.y };
        const za = typeof nodes[s].z === 'number' ? nodes[s].z : bestZ;
        const zb = typeof nodes[s + 1].z === 'number' ? nodes[s + 1].z : bestZ;
        bestZ = za + (zb - za) * info.t;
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
          z: bestZ,
          point: bestPoint,
          blockedReason: 'locked',
        };
      }
      continue;
    }

    if (rope.midGrip) {
      const { minIdx, maxIdx } = getMidGripRange(nodes.length);
      if (bestNodeIdx < minIdx || bestNodeIdx > maxIdx) {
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
              z: bestZ,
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
            z: bestZ,
            point: bestPoint,
            blockedReason: 'mid_grip',
          };
        }
        continue;
      }
    }

    // Prefer visually higher-z rope when two ropes are nearly equidistant under finger!
    const better = !bestDraggable
      || (Math.abs(minDist - bestDraggable.dist) <= 6 ? bestZ > bestDraggable.z : minDist < bestDraggable.dist);

    if (better) {
      bestDraggable = {
        ropeIndex: rIdx,
        ropeId: rope.id,
        nodeIndex: bestNodeIdx,
        dist: minDist,
        z: bestZ,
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
