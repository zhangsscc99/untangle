// Core Pull-to-Unwind & Multi-Tangle Variety Engine (zero DOM deps, 60fps deterministic)

import {
  BOARD_W,
  BOARD_H,
  BOARD_PAD,
  TANGLE_CENTER,
  TWIN_CORE_CENTERS,
  HIT_RADIUS,
  BIGHT_HIT_RADIUS,
  UNWIND_CONFIG,
} from './constants.js';
import {
  dist,
  clamp,
  lerp,
  normalize,
  computePolylineLength,
  findPolylineIntersection,
  countGeometricCrossings,
  slicePolylineByFraction,
} from './geometry.js';

/**
 * Generate the organic 2D curve polyline for a single wrap layer inside the tangle.
 * Index 0 is the buried inner tail; the last index is the exit mouth (环口).
 */
export function buildWrapCurve(layerSpec) {
  const samples = layerSpec.twoStage || layerSpec.kind === 'twist_helix' || layerSpec.kind === 'braid_plait'
    ? 38
    : UNWIND_CONFIG.curveSamples;
  const cx = layerSpec.coreCenter.x;
  const cy = layerSpec.coreCenter.y;
  const rx = layerSpec.baseRadiusX;
  const ry = layerSpec.baseRadiusY;
  const tilt = layerSpec.tiltAngle || 0;
  const cosT = Math.cos(tilt);
  const sinT = Math.sin(tilt);
  const wobbleAmp = layerSpec.wobbleAmp || 2.6;
  const wobblePhase = layerSpec.wobblePhase || 0;
  const dirSign = layerSpec.ccw ? -1 : 1;

  const points = [];
  let extra = {};

  if (layerSpec.kind === 'cross_strap') {
    // Bold diagonal strap arching across the yarn ball, visibly pressing over inner coils
    const halfSpan = Math.max(rx, ry) * 1.12;
    const archHeight = (layerSpec.archSign || 1) * Math.min(rx, ry) * 0.42;
    for (let i = 0; i <= samples; i++) {
      const t = i / samples;
      const u = (t - 0.5) * 2; // -1..1
      const lx = u * halfSpan;
      const ly = archHeight * (1 - u * u) + Math.sin(t * Math.PI * 2 + wobblePhase) * wobbleAmp * 0.5;
      const x = cx + lx * cosT - ly * sinT;
      const y = cy + lx * sinT + ly * cosT;
      points.push({ x, y });
    }
  } else if (layerSpec.kind === 'slip_loop') {
    // Distinctive U-shaped bight / slip-ring tucking around a sector & emerging from collar
    const loopLen = Math.max(rx, ry) * 1.18;
    const loopW = Math.min(rx, ry) * 0.62;
    for (let i = 0; i <= samples; i++) {
      const t = i / samples;
      const theta = -Math.PI * 0.72 + t * Math.PI * 1.62;
      const rScale = 0.78 + 0.24 * Math.sin(t * Math.PI);
      const lx = Math.cos(theta) * loopLen * rScale + 0.14 * loopLen;
      const ly = Math.sin(theta) * loopW * rScale + Math.sin(t * Math.PI * 3 + wobblePhase) * wobbleAmp * 0.45;
      const x = cx + lx * cosT - ly * sinT;
      const y = cy + lx * sinT + ly * cosT;
      points.push({ x, y });
    }
  } else if (layerSpec.kind === 'twist_helix') {
    // Double-helix intertwined strand (拧麻花): two strands wave in anti-phase & exit opposite sides!
    const halfSpan = layerSpec.helixSpan || Math.max(rx, ry) * 1.48;
    const amp = layerSpec.helixAmp || 16.5;
    const cycles = layerSpec.helixCycles || 2.5;
    const side = layerSpec.twistSide || 0;
    const phaseShift = side === 0 ? 0 : Math.PI;
    for (let i = 0; i <= samples; i++) {
      const rawT = i / samples;
      // Side 0 exits at u = +1; Side 1 exits at u = -1 (opposite outward pulls!)
      const u = side === 0 ? (rawT * 2 - 1) : (1 - rawT * 2);
      const env = 0.42 + 0.58 * Math.sin(rawT * Math.PI);
      const lx = u * halfSpan;
      const ly = Math.sin(u * Math.PI * cycles + phaseShift) * amp * env;
      const x = cx + lx * cosT - ly * sinT;
      const y = cy + lx * sinT + ly * cosT;
      points.push({ x, y });
    }
  } else if (layerSpec.kind === 'thread_ring') {
    // Prominent circular eyelet loop with open hole (穿环洞口)
    const ec = layerSpec.eyeletCenter || { x: cx, y: cy };
    const er = layerSpec.eyeletRadius || 23;
    const startA = layerSpec.startAngle || -0.3;
    const sweep = Math.PI * 1.88;
    for (let i = 0; i <= samples; i++) {
      const t = i / samples;
      const a = startA + dirSign * t * sweep;
      const rad = er * (0.94 + 0.12 * t);
      const x = ec.x + Math.cos(a) * rad;
      const y = ec.y + Math.sin(a) * rad;
      points.push({ x, y });
    }
    extra.eyeletCenter = { x: ec.x, y: ec.y };
    extra.eyeletRadius = er;
  } else if (layerSpec.kind === 'thread_pass') {
    // Strand threading visibly straight through another layer's eyelet hole!
    const ec = layerSpec.eyeletCenter || { x: cx, y: cy };
    const er = layerSpec.eyeletRadius || 23;
    const passAngle = layerSpec.tiltAngle || 0.35;
    const dx = Math.cos(passAngle);
    const dy = Math.sin(passAngle);
    const px = -dy;
    const py = dx;
    const entryDist = Math.max(54, er * 2.55);
    const exitDist = Math.max(56, er * 2.65);
    for (let i = 0; i <= samples; i++) {
      const t = i / samples;
      const s = lerp(-entryDist, exitDist, t);
      const bow = Math.sin(t * Math.PI * 2) * 5.5;
      const x = ec.x + dx * s + px * bow;
      const y = ec.y + dy * s + py * bow;
      points.push({ x, y });
    }
    extra.eyeletCenter = { x: ec.x, y: ec.y };
    extra.eyeletRadius = er;
  } else if (layerSpec.kind === 'hitch_collar') {
    // Tight slip-hitch collar wrapped around a choked victim + protruding bight ear (活结弯环)!
    const cc = layerSpec.collarCenter || { x: cx, y: cy };
    const bightAngle = layerSpec.bightAngle ?? tilt;
    const bDir = { x: Math.cos(bightAngle), y: Math.sin(bightAngle) };
    const pDir = { x: -bDir.y, y: bDir.x };
    const earLen = layerSpec.bightLen || 44;
    const earW = 14;
    // Curve enters on opposite side, wraps tightly around collarCenter, loops out into bight ear, exits to tail
    for (let i = 0; i <= samples; i++) {
      const t = i / samples;
      let lx;
      let ly;
      if (t < 0.35) {
        // Approach & first cinch wrap around collar
        const u = t / 0.35;
        const a = Math.PI + u * Math.PI * 1.15;
        lx = Math.cos(a) * 16 - 4;
        ly = Math.sin(a) * 14;
      } else if (t < 0.78) {
        // Protruding U-shaped bight ear!
        const u = (t - 0.35) / 0.43;
        const theta = -Math.PI * 0.5 + u * Math.PI;
        lx = 6 + Math.cos(theta) * earLen;
        ly = Math.sin(theta) * earW;
      } else {
        // Return collar & short standing tail
        const u = (t - 0.78) / 0.22;
        lx = lerp(6, -34, u);
        ly = lerp(-earW, -28, u);
      }
      const x = cc.x + lx * bDir.x + ly * pDir.x;
      const y = cc.y + lx * bDir.y + ly * pDir.y;
      points.push({ x, y });
    }
    const bightPoint = clampToBoard(cc.x + bDir.x * (earLen + 6), cc.y + bDir.y * (earLen + 6), 24);
    extra.collarCenter = { x: cc.x, y: cc.y };
    extra.bightPoint = bightPoint;
    extra.bightPullDir = bDir;
  } else if (layerSpec.kind === 'peg_figure8') {
    // Figure-8 or 3-peg serpentine wrap hugging fixed craft pegs!
    const pegs = layerSpec.wrapPegs && layerSpec.wrapPegs.length >= 2
      ? layerSpec.wrapPegs
      : [TWIN_CORE_CENTERS[0], TWIN_CORE_CENTERS[1]];
    const p0 = pegs[0];
    const p1 = pegs[1];
    const midX = (p0.x + p1.x) * 0.5;
    const midY = (p0.y + p1.y) * 0.5;
    const axisAng = Math.atan2(p1.y - p0.y, p1.x - p0.x);
    const cosA = Math.cos(axisAng);
    const sinA = Math.sin(axisAng);
    const halfPegDist = Math.hypot(p1.x - p0.x, p1.y - p0.y) * 0.5;
    const padR = (layerSpec.pegOffset || 22);
    const spanX = halfPegDist + padR;
    const spanY = Math.max(24, padR * 1.18);
    const startA = layerSpec.startAngle || 0.2;
    const sweep = layerSpec.sweepAngle || Math.PI * 1.72;
    for (let i = 0; i <= samples; i++) {
      const t = i / samples;
      const a = startA + dirSign * t * sweep;
      // Lemniscate figure-8 looping cleanly outside p0 and p1 and crossing between them
      const lx = Math.sin(a) * spanX;
      const ly = Math.sin(a) * Math.cos(a) * spanY * 1.85;
      const x = midX + lx * cosA - ly * sinA;
      const y = midY + lx * sinA + ly * cosA;
      points.push({ x, y });
    }
  } else if (layerSpec.kind === 'spiral_wrap') {
    // Multi-turn concentric spiral around rotatable ball core
    const startA = layerSpec.startAngle || 0;
    const sweep = layerSpec.sweepAngle || Math.PI * 2.15;
    const rStart = Math.max(18, Math.min(rx, ry) * 0.72);
    const rEnd = Math.max(rStart + 10, Math.max(rx, ry) * 1.12);
    for (let i = 0; i <= samples; i++) {
      const t = i / samples;
      const a = startA + dirSign * t * sweep;
      const r = lerp(rStart, rEnd, t);
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      points.push({ x, y });
    }
  } else if (layerSpec.kind === 'braid_plait') {
    // Iconic 3-strand vertical/diagonal plait braid (三股麻花辫)
    const slot = layerSpec.braidSlot ?? 0; // 0 = left, 1 = right, 2 = center
    const phase = slot * ((Math.PI * 2) / 3);
    const topY = (layerSpec.braidTopY ?? (cy - 86));
    const botY = (layerSpec.braidBotY ?? (cy + 74));
    const braidAmp = layerSpec.braidAmp || 25;
    const cycles = layerSpec.braidCycles || 2.1;
    for (let i = 0; i <= samples; i++) {
      const t = i / samples;
      const y = lerp(topY, botY, t);
      const taper = 0.35 + 0.65 * Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.72);
      const lx = Math.sin(t * Math.PI * 2 * cycles + phase) * braidAmp * taper;
      const ly = y - cy;
      const x = cx + lx * cosT - ly * sinT;
      const ryPt = cy + lx * sinT + ly * cosT;
      points.push({ x, y: ryPt });
    }
  } else if (layerSpec.kind === 'bundle_tie') {
    // Vertical/diagonal cinch belt tying multiple wraps together (束环联解)
    const halfSpan = Math.max(rx, ry) * 1.16;
    const bowAmp = 14;
    for (let i = 0; i <= samples; i++) {
      const t = i / samples;
      const u = (t - 0.5) * 2;
      const lx = u * halfSpan;
      const ly = Math.sin(u * Math.PI) * bowAmp;
      const x = cx + lx * cosT - ly * sinT;
      const y = cy + lx * sinT + ly * cosT;
      points.push({ x, y });
    }
  } else if (layerSpec.kind === 'figure_eight') {
    // Figure-8 lemniscate wrapping around both twin cores
    const c0 = TWIN_CORE_CENTERS[0];
    const c1 = TWIN_CORE_CENTERS[1];
    const midX = (c0.x + c1.x) * 0.5;
    const midY = (c0.y + c1.y) * 0.5;
    const spanX = Math.abs(c1.x - c0.x) * 0.5 + rx * 0.72;
    const spanY = ry * 0.96;
    const startA = layerSpec.startAngle || 0;
    const sweep = layerSpec.sweepAngle || Math.PI * 1.65;
    for (let i = 0; i <= samples; i++) {
      const t = i / samples;
      const a = startA + dirSign * t * sweep;
      const lx = Math.sin(a) * spanX;
      const ly = Math.sin(a) * Math.cos(a) * spanY * 1.65;
      const x = midX + lx * Math.cos(tilt * 0.25) - ly * Math.sin(tilt * 0.25);
      const y = midY + lx * Math.sin(tilt * 0.25) + ly * Math.cos(tilt * 0.25);
      points.push({ x, y });
    }
  } else {
    // 'coil', 'interweave', 'double_turn' — organic layered helical wrap around the core
    const startA = layerSpec.startAngle || 0;
    const sweep = layerSpec.sweepAngle || (layerSpec.twoStage ? Math.PI * 3.15 : Math.PI * 1.55);
    const spiralGrow = layerSpec.twoStage ? 0.16 : 0.12;
    for (let i = 0; i <= samples; i++) {
      const t = i / samples;
      const a = startA + dirSign * t * sweep;
      const rFactor = (1 - spiralGrow * 0.5) + spiralGrow * t;
      const wobble = Math.sin(a * 2.5 + wobblePhase) * wobbleAmp;
      const lx = Math.cos(a) * (rx * rFactor + wobble);
      const ly = Math.sin(a) * (ry * rFactor + wobble);
      const x = cx + lx * cosT - ly * sinT;
      const y = cy + lx * sinT + ly * cosT;
      points.push({ x, y });
    }
  }

  const exitPoint = { ...points[points.length - 1] };
  const prevPt = points[Math.max(0, points.length - 2)];
  const tangent = normalize(exitPoint.x - prevPt.x, exitPoint.y - prevPt.y);
  const radial = normalize(exitPoint.x - cx, exitPoint.y - cy);
  let pullDirection;
  if (layerSpec.kind === 'spiral_wrap') {
    // Purely tangential blend so spiral pulls naturally spin the ball!
    pullDirection = normalize(tangent.x * 0.82 + radial.x * 0.18, tangent.y * 0.82 + radial.y * 0.18);
  } else if (layerSpec.kind === 'twist_helix' || layerSpec.kind === 'thread_pass' || layerSpec.kind === 'braid_plait') {
    pullDirection = normalize(tangent.x * 0.76 + radial.x * 0.24, tangent.y * 0.76 + radial.y * 0.24);
  } else {
    pullDirection = normalize(radial.x * 0.72 + tangent.x * 0.28, radial.y * 0.72 + tangent.y * 0.28);
  }
  const unwrapLength = Math.max(58, computePolylineLength(points));

  return {
    points,
    exitPoint,
    pullDirection,
    unwrapLength,
    ...extra,
  };
}

/**
 * Clamp a board coordinate safely inside playable margins so free ends never go off-screen.
 */
export function clampToBoard(x, y, margin = BOARD_PAD + 6) {
  return {
    x: clamp(x, margin, BOARD_W - margin),
    y: clamp(y, margin + 8, BOARD_H - margin - 6),
  };
}

/**
 * Compute resting position for a strand's visible free end protruding from its active top layer.
 */
export function computeRestFreeEnd(layer, restTailLen = UNWIND_CONFIG.tailInitialLength, offsetAngle = 0) {
  const cosO = Math.cos(offsetAngle);
  const sinO = Math.sin(offsetAngle);
  const dx = layer.pullDirection.x * cosO - layer.pullDirection.y * sinO;
  const dy = layer.pullDirection.x * sinO + layer.pullDirection.y * cosO;
  return clampToBoard(
    layer.exitPoint.x + dx * restTailLen,
    layer.exitPoint.y + dy * restTailLen,
    24
  );
}

/**
 * Build smooth curved tail nodes from exitMouth to freeEnd (slack drape or taut line).
 */
export function buildTailNodes(mouth, freeEnd, pullDir, tautness = 0, sagSign = 1) {
  const count = UNWIND_CONFIG.tailNodesCount;
  const nodes = [];
  const dx = freeEnd.x - mouth.x;
  const dy = freeEnd.y - mouth.y;
  const chord = Math.hypot(dx, dy);
  const perpX = chord > 1e-4 ? -dy / chord : -pullDir.y;
  const perpY = chord > 1e-4 ? dx / chord : pullDir.x;
  const sag = (1 - clamp(tautness, 0, 1)) * Math.min(14, chord * 0.22) * sagSign;
  const ctrlX = (mouth.x + freeEnd.x) * 0.5 + perpX * sag + pullDir.x * (1 - tautness) * 5;
  const ctrlY = (mouth.y + freeEnd.y) * 0.5 + perpY * sag + pullDir.y * (1 - tautness) * 5;

  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const u = 1 - t;
    nodes.push({
      x: u * u * mouth.x + 2 * u * t * ctrlX + t * t * freeEnd.x,
      y: u * u * mouth.y + 2 * u * t * ctrlY + t * t * freeEnd.y,
    });
  }
  return nodes;
}

/**
 * Get the live visible wrap polyline of a layer, shrinking smoothly as `pullProgress` grows 0 -> 1.
 */
export function getActiveLayerCurve(layer) {
  if (layer.unwound || layer.pullProgress >= 0.999) {
    return [];
  }
  if (layer.pullProgress <= 1e-4) {
    return layer.points;
  }
  const remainingFrac = clamp(1 - layer.pullProgress, 0.04, 1);
  return slicePolylineByFraction(layer.points, 0, remainingFrac);
}

export function getLayerLiveMouth(layer) {
  const curve = getActiveLayerCurve(layer);
  if (!curve || curve.length === 0) return { ...layer.exitPoint };
  return { ...curve[curve.length - 1] };
}

/**
 * Recompute strict length conservation for a strand:
 *   coiledLength + freeLength === totalLength
 */
export function recomputeStrandLengths(board, strand) {
  let coiled = 0;
  for (let i = 0; i < strand.layerIds.length; i++) {
    const layer = board.layerById[strand.layerIds[i]];
    if (layer && !layer.unwound) {
      coiled += layer.unwrapLength * (1 - clamp(layer.pullProgress, 0, 1));
    }
  }
  strand.coiledLength = Math.max(0, coiled);
  strand.freeLength = Math.max(0, strand.totalLength - strand.coiledLength);
  return strand;
}

/**
 * Verify length conservation across all strands in the board.
 */
export function verifyLengthConservation(board, eps = 1e-4) {
  for (let i = 0; i < board.strands.length; i++) {
    const s = board.strands[i];
    if (s.coiledLength < -eps || s.freeLength < -eps) return false;
    if (Math.abs((s.coiledLength + s.freeLength) - s.totalLength) > eps) return false;
  }
  return true;
}

export function getRemainingLayers(board) {
  return board.layers
    .filter((l) => !l.unwound)
    .sort((a, b) => a.order - b.order);
}

export function getTopRemainingLayerForStrand(board, strandId) {
  const strand = board.strands[strandId];
  if (!strand) return null;
  let best = null;
  for (let i = 0; i < strand.layerIds.length; i++) {
    const layer = board.layerById[strand.layerIds[i]];
    if (layer && !layer.unwound) {
      if (!best || layer.order > best.order) {
        best = layer;
      }
    }
  }
  return best;
}

// =========================================================================
// Rich Dependency & Blocking Checks (Pins, Buried Ends, Chokes, Threading, Twist, Braid, Forbidden)
// =========================================================================

export function getActivePinners(board, layer) {
  if (!layer || layer.unwound) return [];
  const pinners = [];
  for (let i = 0; i < layer.pinnedBy.length; i++) {
    const p = board.layerById[layer.pinnedBy[i]];
    if (p && !p.unwound) {
      pinners.push(p);
    }
  }
  pinners.sort((a, b) => b.order - a.order);
  return pinners;
}

export function getActiveBuriers(board, layer) {
  if (!layer || layer.unwound || !layer.buriedBy || layer.buriedBy.length === 0) return [];
  const res = [];
  for (let i = 0; i < layer.buriedBy.length; i++) {
    const b = board.layerById[layer.buriedBy[i]];
    if (b && !b.unwound) res.push(b);
  }
  res.sort((a, b) => b.order - a.order);
  return res;
}

export function isLayerBuried(board, layer) {
  return getActiveBuriers(board, layer).length > 0;
}

export function getActiveChokers(board, layer) {
  if (!layer || layer.unwound || !layer.chokedBy || layer.chokedBy.length === 0) return [];
  const res = [];
  for (let i = 0; i < layer.chokedBy.length; i++) {
    const c = board.layerById[layer.chokedBy[i]];
    if (c && !c.unwound) res.push(c);
  }
  return res;
}

export function getActiveThreadedPassers(board, layer) {
  if (!layer || layer.unwound || !layer.threadedBy || layer.threadedBy.length === 0) return [];
  const res = [];
  for (let i = 0; i < layer.threadedBy.length; i++) {
    const p = board.layerById[layer.threadedBy[i]];
    if (p && !p.unwound) res.push(p);
  }
  return res;
}

export function getActiveBraidLocks(board, layer) {
  if (!layer || layer.unwound || !layer.braidLockedBy || layer.braidLockedBy.length === 0) return [];
  const res = [];
  for (let i = 0; i < layer.braidLockedBy.length; i++) {
    const b = board.layerById[layer.braidLockedBy[i]];
    if (b && !b.unwound) res.push(b);
  }
  return res;
}

export function wouldTightenTwist(board, layer) {
  if (!layer || layer.unwound || !layer.twistPairId || !board.twistPairs) return null;
  const pair = board.twistPairs[layer.twistPairId];
  if (!pair) return null;
  if (pair.lastPulledStrandId === null || pair.lastPulledStrandId === undefined) return null;
  if (pair.lastPulledStrandId !== layer.strandId) return null;
  // Same strand pulled twice in a row while partner still has an active twist layer -> OVER-TWIST!
  const partnerActive = pair.layerIds
    .map((id) => board.layerById[id])
    .find((l) => l && !l.unwound && l.strandId !== layer.strandId);
  if (partnerActive) {
    return { pair, partnerLayer: partnerActive };
  }
  return null;
}

export function getActiveChokeTrapForTrigger(board, layer) {
  if (!layer || layer.unwound || !board.chokeTraps || board.chokeTraps.length === 0) return null;
  for (const trap of board.chokeTraps) {
    if (trap.triggerLayerId === layer.id) {
      const victim = board.layerById[trap.victimLayerId];
      if (victim && !victim.unwound) {
        return { trap, victim };
      }
    }
  }
  return null;
}

export function isForbiddenNow(board, layer) {
  if (!layer || layer.unwound || !board.goal || board.goal.forbiddenStrandId === undefined || board.goal.forbiddenStrandId === null) {
    return false;
  }
  if (layer.strandId !== board.goal.forbiddenStrandId) return false;
  const targets = board.goal.targetStrandIds || [];
  const targetsStillActive = targets.some((sid) => board.strands[sid] && !board.strands[sid].isCompletelyFree);
  return targetsStillActive;
}

/**
 * Determine if a layer is currently blocked and WHY (priority order).
 * Note: `chokeTrap` is intentionally NOT included in hard `isLayerBlocked` for visual glow
 * so BOTH strands in a diamond dependency appear movable — the player must observe the
 * choke-link collar to deduce the right order!
 */
export function getBlockReason(board, layer) {
  if (!layer || layer.unwound) return null;
  const buriers = getActiveBuriers(board, layer);
  if (buriers.length > 0) {
    return { reason: 'buried', blocker: buriers[0] };
  }
  const chokers = getActiveChokers(board, layer);
  if (chokers.length > 0) {
    return { reason: 'choked', blocker: chokers[0] };
  }
  const passers = getActiveThreadedPassers(board, layer);
  if (passers.length > 0) {
    return { reason: 'threaded', blocker: passers[0] };
  }
  const braidLocks = getActiveBraidLocks(board, layer);
  if (braidLocks.length > 0) {
    return { reason: 'braid', blocker: braidLocks[0] };
  }
  const pinners = getActivePinners(board, layer);
  if (pinners.length > 0) {
    return { reason: 'pinned', blocker: pinners[0] };
  }
  const twistInfo = wouldTightenTwist(board, layer);
  if (twistInfo) {
    return { reason: 'twist_tighten', blocker: twistInfo.partnerLayer };
  }
  if (isForbiddenNow(board, layer)) {
    return { reason: 'forbidden_color', blocker: null };
  }
  return null;
}

export function isLayerBlocked(board, layer) {
  return getBlockReason(board, layer) !== null;
}

export function getUnblockedOuterLayers(board) {
  const res = [];
  for (let i = 0; i < board.strands.length; i++) {
    const top = getTopRemainingLayerForStrand(board, i);
    if (top && !isLayerBlocked(board, top)) {
      res.push(top);
    }
  }
  res.sort((a, b) => b.order - a.order);
  return res;
}

/**
 * Compute pull vector for a layer given its required action & board constraints.
 */
export function computeActionVector(board, layer, strand) {
  const action = layer.requiredAction || 'pull_end';
  if (action === 'pull_bight' && layer.bightPoint && layer.bightPullDir) {
    return {
      action: 'pull_bight',
      from: { ...layer.bightPoint },
      dir: { ...layer.bightPullDir },
      dist: 76,
    };
  }
  if (action === 'thread_back' && layer.eyeletCenter) {
    const dir = normalize(layer.eyeletCenter.x - strand.freeEnd.x, layer.eyeletCenter.y - strand.freeEnd.y);
    const toEyeletDist = dist(strand.freeEnd, layer.eyeletCenter);
    return {
      action: 'thread_back',
      from: { ...strand.freeEnd },
      dir,
      dist: Math.max(66, toEyeletDist + 24),
    };
  }
  // Standard pull_end (respecting board sideConstraint if active!)
  let dir = { ...layer.pullDirection };
  if (board.sideConstraint === 'right' && dir.x < 0.25) {
    dir = normalize(Math.max(0.65, Math.abs(dir.x) + 0.55), dir.y * 0.65);
  } else if (board.sideConstraint === 'left' && dir.x > -0.25) {
    dir = normalize(-Math.max(0.65, Math.abs(dir.x) + 0.55), dir.y * 0.65);
  }
  return {
    action: 'pull_end',
    from: { ...strand.freeEnd },
    dir,
    dist: layer.twoStage ? 104 : 84,
  };
}

/**
 * Collect the set of layer IDs required to free a target set of strands (for rescue_strand / clear_color).
 */
function collectDependencyClosure(board, targetStrandIds) {
  const needed = new Set();
  const queue = [];
  for (const sid of targetStrandIds) {
    const s = board.strands[sid];
    if (!s) continue;
    for (const lid of s.layerIds) {
      const l = board.layerById[lid];
      if (l && !l.unwound && !needed.has(lid)) {
        needed.add(lid);
        queue.push(l);
      }
    }
  }
  while (queue.length > 0) {
    const cur = queue.shift();
    const deps = [
      ...(cur.pinnedBy || []),
      ...(cur.buriedBy || []),
      ...(cur.chokedBy || []),
      ...(cur.threadedBy || []),
      ...(cur.braidLockedBy || []),
    ];
    // Also any higher layer on the SAME strand must be cleared first!
    const strand = board.strands[cur.strandId];
    if (strand) {
      for (const lid of strand.layerIds) {
        const l = board.layerById[lid];
        if (l && !l.unwound && l.order > cur.order) deps.push(lid);
      }
    }
    // Also if cur is a chokeTrap trigger, its victim should be freed first
    if (board.chokeTraps) {
      for (const trap of board.chokeTraps) {
        if (trap.triggerLayerId === cur.id) deps.push(trap.victimLayerId);
      }
    }
    for (const did of deps) {
      const dl = board.layerById[did];
      if (dl && !dl.unwound && !needed.has(did)) {
        needed.add(did);
        queue.push(dl);
      }
    }
  }
  return needed;
}

/**
 * Smart Hint / Next-Move Recommender: respects non-LIFO dependencies, diamond choke traps,
 * twist alternation, bight actions, thread_back actions, and rescue/color goals!
 */
export function getRecommendedNextPull(board) {
  const unblocked = getUnblockedOuterLayers(board);
  if (unblocked.length === 0) return null;

  // Filter out diamond choke triggers whose victims are still active
  const safe = unblocked.filter((l) => !getActiveChokeTrapForTrigger(board, l));
  const pool = safe.length > 0 ? safe : unblocked;

  // Goal-aware filtering (for rescue_strand / clear_color)
  let goalSet = null;
  if (board.goal && board.goal.type === 'rescue_strand' && board.goal.targetStrandId !== undefined) {
    goalSet = collectDependencyClosure(board, [board.goal.targetStrandId]);
  } else if (board.goal && board.goal.type === 'clear_color' && Array.isArray(board.goal.targetStrandIds)) {
    goalSet = collectDependencyClosure(board, board.goal.targetStrandIds);
  }

  const scored = pool.map((layer) => {
    let prio = 0;
    if (goalSet && goalSet.has(layer.id)) prio += 1000;
    // Prioritize victims of active choke traps so they slip out BEFORE their trigger!
    if (board.chokeTraps && board.chokeTraps.some((t) => t.victimLayerId === layer.id && !board.layerById[t.triggerLayerId]?.unwound)) {
      prio += 500;
    }
    // Prioritize non-LIFO unlockers (thread_pass, hitch_collar)
    if (layer.requiredAction === 'thread_back' || layer.requiredAction === 'pull_bight') {
      prio += 250;
    }
    // Prioritize bundle ties
    if (layer.bundleReleaseIds && layer.bundleReleaseIds.length > 0) {
      prio += 150;
    }
    // Prioritize twist layers whose partner was just pulled
    if (layer.twistPairId && board.twistPairs?.[layer.twistPairId]) {
      const pair = board.twistPairs[layer.twistPairId];
      if (pair.lastPulledStrandId !== null && pair.lastPulledStrandId !== layer.strandId) {
        prio += 120;
      }
    }
    prio += layer.order;
    return { layer, prio };
  });

  scored.sort((a, b) => b.prio - a.prio);
  const top = scored[0].layer;
  const strand = board.strands[top.strandId];
  const vec = computeActionVector(board, top, strand);

  return {
    layerId: top.id,
    strandId: top.strandId,
    action: vec.action,
    from: vec.from,
    exitPoint: { ...top.exitPoint },
    pullDirection: vec.dir,
    eyeletCenter: top.eyeletCenter ? { ...top.eyeletCenter } : null,
    bightPoint: top.bightPoint ? { ...top.bightPoint } : null,
    target: clampToBoard(
      vec.from.x + vec.dir.x * vec.dist,
      vec.from.y + vec.dir.y * vec.dist,
      14
    ),
  };
}

/**
 * Compute 2D geometric crossings among currently rendered strand tail polylines.
 * Note: This is strictly diagnostic and NEVER determines win state!
 */
export function computeTailGeometricCrossings(board) {
  const polys = [];
  for (let i = 0; i < board.strands.length; i++) {
    const s = board.strands[i];
    if (!s.isCompletelyFree && s.tailNodes && s.tailNodes.length >= 2) {
      polys.push(s.tailNodes);
    }
  }
  return countGeometricCrossings(polys);
}

/**
 * Compute 2D geometric crossings among remaining wrap curves of different strands.
 */
export function computeWrapGeometricCrossings(board) {
  const byStrand = [];
  for (let i = 0; i < board.strands.length; i++) {
    const top = getTopRemainingLayerForStrand(board, i);
    if (top) {
      const curve = getActiveLayerCurve(top);
      if (curve.length >= 2) byStrand.push(curve);
    }
  }
  return countGeometricCrossings(byStrand);
}

/**
 * Evaluate win state strictly by remaining tangle layers & level goal rules (NOT geometric non-overlap!).
 */
export function evaluateBoardState(board) {
  const remaining = getRemainingLayers(board);
  const remainingLayers = remaining.length;
  const totalLayers = board.layers.length;
  const unwoundLayers = totalLayers - remainingLayers;
  const freedStrands = board.strands.filter((s) => s.isCompletelyFree).length;
  const unblockedLayers = getUnblockedOuterLayers(board);
  const tailGeometricCrossings = computeTailGeometricCrossings(board);
  const wrapGeometricCrossings = computeWrapGeometricCrossings(board);
  const lengthConserved = verifyLengthConservation(board);

  const allCoilsEmpty = board.strands.every((s) => s.coiledLength <= 1e-4);
  const goal = board.goal || { type: 'clear_all' };

  let goalMet = false;
  if (goal.type === 'rescue_strand') {
    const target = board.strands[goal.targetStrandId];
    goalMet = Boolean(target && target.isCompletelyFree && target.coiledLength <= 1e-4);
  } else if (goal.type === 'clear_color') {
    const ids = goal.targetStrandIds || [];
    goalMet = ids.length > 0 && ids.every((sid) => {
      const s = board.strands[sid];
      return Boolean(s && s.isCompletelyFree && s.coiledLength <= 1e-4);
    });
  } else if (goal.type === 'no_cinch') {
    goalMet = remainingLayers === 0 && allCoilsEmpty && !board.cinchViolated;
  } else {
    // HARD REQUIREMENT for clear_all: Clear ONLY when ALL tangle layers are completely unwound!
    goalMet = remainingLayers === 0 && allCoilsEmpty;
  }

  return {
    remainingLayers,
    totalLayers,
    unwoundLayers,
    freedStrands,
    totalStrands: board.strands.length,
    unblockedCount: unblockedLayers.length,
    tailGeometricCrossings,
    wrapGeometricCrossings,
    lengthConserved,
    goalType: goal.type,
    goalMet,
    cinchViolated: Boolean(board.cinchViolated),
    isCleared: goalMet,
  };
}

/**
 * Create a live mutable board state from a generated level definition.
 */
export function createBoardState(level) {
  const layers = level.layers.map((l) => ({
    ...l,
    coreCenter: { ...l.coreCenter },
    exitPoint: { ...l.exitPoint },
    pullDirection: { ...l.pullDirection },
    snagPoint: l.snagPoint ? { ...l.snagPoint } : { ...l.exitPoint },
    eyeletCenter: l.eyeletCenter ? { ...l.eyeletCenter } : null,
    collarCenter: l.collarCenter ? { ...l.collarCenter } : null,
    bightPoint: l.bightPoint ? { ...l.bightPoint } : null,
    bightPullDir: l.bightPullDir ? { ...l.bightPullDir } : null,
    wrapPegs: l.wrapPegs ? l.wrapPegs.map((p) => ({ ...p })) : null,
    points: l.points.map((p) => ({ x: p.x, y: p.y })),
    pinnedBy: [...(l.pinnedBy || [])],
    buriedBy: [...(l.buriedBy || [])],
    chokedBy: [...(l.chokedBy || [])],
    threadedBy: [...(l.threadedBy || [])],
    braidLockedBy: [...(l.braidLockedBy || [])],
    bundleReleaseIds: [...(l.bundleReleaseIds || [])],
    requiredAction: l.requiredAction || 'pull_end',
    requiresTwoPulls: Boolean(l.requiresTwoPulls),
    doublePullStage: 0,
    basePullProgress: 0,
    chokedTight: false,
    unwound: false,
    pullProgress: 0,
    cinchLevel: 0,
  }));

  const layerById = {};
  for (const l of layers) {
    layerById[l.id] = l;
  }

  const strands = level.strands.map((s) => {
    const layerIds = [...s.layerIds];
    const initialFreeLength = s.initialFreeLength || UNWIND_CONFIG.tailInitialLength;
    const coiledTotal = layerIds.reduce((sum, id) => sum + (layerById[id]?.unwrapLength || 0), 0);
    const totalLength = coiledTotal + initialFreeLength;
    return {
      id: s.id,
      colorIndex: s.colorIndex,
      layerIds,
      initialFreeLength,
      totalLength,
      coiledLength: coiledTotal,
      freeLength: initialFreeLength,
      trayAnchor: { ...s.trayAnchor },
      restOffsetAngle: s.restOffsetAngle || 0,
      freeEnd: { x: TANGLE_CENTER.x, y: TANGLE_CENTER.y },
      tailNodes: [],
      pulledTrayLength: 0,
      isCompletelyFree: layerIds.length === 0,
      snagStrain: 0,
      lastBlockedByLayerId: null,
    };
  });

  const twistPairs = {};
  if (level.twistPairs) {
    for (const [k, v] of Object.entries(level.twistPairs)) {
      twistPairs[k] = {
        ...v,
        layerIds: [...v.layerIds],
        strandIds: [...v.strandIds],
        lastPulledStrandId: null,
        tightenCount: 0,
      };
    }
  }

  const chokeTraps = (level.chokeTraps || []).map((t) => ({
    ...t,
    triggered: false,
  }));

  const decoyEnds = (level.decoyEnds || []).map((d) => ({
    ...d,
    pos: { ...d.pos },
    active: true,
    wobbleMs: 0,
  }));

  const board = {
    levelId: level.id,
    modeId: level.modeId || 'classic',
    tangleType: level.tangleType || level.wrapKind || 'coil',
    newTwist: level.newTwist || null,
    goal: level.goal ? { ...level.goal, targetStrandIds: level.goal.targetStrandIds ? [...level.goal.targetStrandIds] : undefined } : { type: 'clear_all', desc: '抽清全部缠层' },
    sideConstraint: level.sideConstraint || null,
    cores: (level.cores || [TANGLE_CENTER]).map((c) => ({ ...c })),
    pegs: (level.pegs || []).map((p) => ({ ...p })),
    coreSpinAngle: 0,
    coreSpinVel: 0,
    cinchViolated: false,
    twistPairs,
    chokeTraps,
    decoyEnds,
    layers,
    layerById,
    strands,
  };

  for (const strand of board.strands) {
    refreshStrandRestPose(board, strand);
  }
  separateFreeEnds(board);

  return board;
}

export function cloneBoardState(board) {
  const layers = board.layers.map((l) => ({
    ...l,
    coreCenter: { ...l.coreCenter },
    exitPoint: { ...l.exitPoint },
    pullDirection: { ...l.pullDirection },
    snagPoint: { ...l.snagPoint },
    eyeletCenter: l.eyeletCenter ? { ...l.eyeletCenter } : null,
    collarCenter: l.collarCenter ? { ...l.collarCenter } : null,
    bightPoint: l.bightPoint ? { ...l.bightPoint } : null,
    bightPullDir: l.bightPullDir ? { ...l.bightPullDir } : null,
    wrapPegs: l.wrapPegs ? l.wrapPegs.map((p) => ({ ...p })) : null,
    points: l.points.map((p) => ({ x: p.x, y: p.y })),
    pinnedBy: [...l.pinnedBy],
    buriedBy: [...(l.buriedBy || [])],
    chokedBy: [...(l.chokedBy || [])],
    threadedBy: [...(l.threadedBy || [])],
    braidLockedBy: [...(l.braidLockedBy || [])],
    bundleReleaseIds: [...(l.bundleReleaseIds || [])],
  }));
  const layerById = {};
  for (const l of layers) layerById[l.id] = l;
  const strands = board.strands.map((s) => ({
    ...s,
    layerIds: [...s.layerIds],
    trayAnchor: { ...s.trayAnchor },
    freeEnd: { ...s.freeEnd },
    tailNodes: s.tailNodes.map((p) => ({ x: p.x, y: p.y })),
  }));
  const twistPairs = {};
  for (const [k, v] of Object.entries(board.twistPairs || {})) {
    twistPairs[k] = { ...v, layerIds: [...v.layerIds], strandIds: [...v.strandIds] };
  }
  return {
    ...board,
    goal: board.goal ? { ...board.goal, targetStrandIds: board.goal.targetStrandIds ? [...board.goal.targetStrandIds] : undefined } : { type: 'clear_all' },
    cores: board.cores.map((c) => ({ ...c })),
    pegs: (board.pegs || []).map((p) => ({ ...p })),
    twistPairs,
    chokeTraps: (board.chokeTraps || []).map((t) => ({ ...t })),
    decoyEnds: (board.decoyEnds || []).map((d) => ({ ...d, pos: { ...d.pos } })),
    layers,
    layerById,
    strands,
  };
}

/**
 * Step spiral ball spin inertia smoothly at 60fps.
 */
export function stepBoardSpin(board, dtSec) {
  if (!board) return;
  if (Math.abs(board.coreSpinVel) > 1e-4) {
    board.coreSpinAngle += board.coreSpinVel * dtSec;
    board.coreSpinVel *= Math.pow(0.06, dtSec);
    if (Math.abs(board.coreSpinVel) < 0.01) board.coreSpinVel = 0;
  }
  if (board.decoyEnds) {
    for (const d of board.decoyEnds) {
      if (d.wobbleMs > 0) d.wobbleMs = Math.max(0, d.wobbleMs - dtSec * 1000);
    }
  }
}

function refreshStrandRestPose(board, strand) {
  const top = getTopRemainingLayerForStrand(board, strand.id);
  recomputeStrandLengths(board, strand);
  if (!top) {
    strand.isCompletelyFree = true;
    strand.freeEnd = { ...strand.trayAnchor };
    strand.tailNodes = [
      { x: strand.trayAnchor.x - 10, y: strand.trayAnchor.y },
      { ...strand.trayAnchor },
    ];
    strand.snagStrain = 0;
    strand.lastBlockedByLayerId = null;
    return;
  }
  strand.isCompletelyFree = false;
  const tailLen = isLayerBuried(board, top) ? Math.max(16, strand.initialFreeLength * 0.45) : strand.initialFreeLength;
  const restEnd = computeRestFreeEnd(top, tailLen, strand.restOffsetAngle);
  strand.freeEnd = restEnd;
  const mouth = getLayerLiveMouth(top);
  strand.tailNodes = buildTailNodes(mouth, restEnd, top.pullDirection, 0.15, (strand.id % 2 === 0 ? 1 : -1));
  strand.snagStrain = 0;
}

function separateFreeEnds(board) {
  const minSep = 30;
  for (let iter = 0; iter < 12; iter++) {
    let moved = false;
    for (let i = 0; i < board.strands.length; i++) {
      const a = board.strands[i];
      if (a.isCompletelyFree) continue;
      for (let j = i + 1; j < board.strands.length; j++) {
        const b = board.strands[j];
        if (b.isCompletelyFree) continue;
        const dx = b.freeEnd.x - a.freeEnd.x;
        const dy = b.freeEnd.y - a.freeEnd.y;
        const d = Math.hypot(dx, dy);
        if (d < minSep) {
          const nx = d > 1e-3 ? dx / d : Math.cos(i * 1.7 + j);
          const ny = d > 1e-3 ? dy / d : Math.sin(i * 1.7 + j);
          const push = (minSep - d) * 0.52;
          a.freeEnd = clampToBoard(a.freeEnd.x - nx * push, a.freeEnd.y - ny * push, 24);
          b.freeEnd = clampToBoard(b.freeEnd.x + nx * push, b.freeEnd.y + ny * push, 24);
          moved = true;
        }
      }
    }
    if (!moved) break;
  }
  for (const strand of board.strands) {
    if (strand.isCompletelyFree) continue;
    const top = getTopRemainingLayerForStrand(board, strand.id);
    if (top) {
      strand.tailNodes = buildTailNodes(
        getLayerLiveMouth(top),
        strand.freeEnd,
        top.pullDirection,
        0.15,
        strand.id % 2 === 0 ? 1 : -1
      );
    }
  }
}

/**
 * Hit-test ONLY visible free ends (线头) — backcompat helper!
 * Buried ends are skipped as non-grabbable when `includeBuried` is false.
 */
export function hitTestFreeEnds(board, x, y, radius = HIT_RADIUS) {
  let best = null;
  for (let i = 0; i < board.strands.length; i++) {
    const strand = board.strands[i];
    if (strand.isCompletelyFree) continue;
    const top = getTopRemainingLayerForStrand(board, strand.id);
    if (!top) continue;
    if (isLayerBuried(board, top)) continue;
    const d = Math.hypot(x - strand.freeEnd.x, y - strand.freeEnd.y);
    if (d <= radius) {
      const blocked = isLayerBlocked(board, top);
      const score = d - (blocked ? 0 : 3.5) - top.order * 0.15;
      if (!best || score < best.score) {
        best = {
          targetKind: 'free_end',
          action: top.requiredAction === 'thread_back' ? 'thread_back' : 'pull_end',
          strandId: strand.id,
          layerId: top.id,
          dist: d,
          blocked,
          buried: false,
          score,
          freeEnd: { ...strand.freeEnd },
        };
      }
    }
  }
  return best;
}

/**
 * Unified hit-test for ALL valid tactile handles:
 *  1) Protruding hitch bight ears (活结弯环 -> action: 'pull_bight')
 *  2) Visible exposed free ends (线头 -> action: 'pull_end' or 'thread_back')
 *  3) Buried ends (reports buried feedback without dragging!)
 *  4) Decoy folded ends (reports decoy slip feedback!)
 */
export function hitTestInteractables(board, x, y, radius = HIT_RADIUS) {
  let best = null;

  // 1. Protruding bight ears on top remaining hitch layers
  for (let i = 0; i < board.strands.length; i++) {
    const strand = board.strands[i];
    if (strand.isCompletelyFree) continue;
    const top = getTopRemainingLayerForStrand(board, strand.id);
    if (!top || !top.bightPoint) continue;
    if (isLayerBuried(board, top)) continue;
    const d = Math.hypot(x - top.bightPoint.x, y - top.bightPoint.y);
    if (d <= BIGHT_HIT_RADIUS) {
      const blocked = isLayerBlocked(board, top);
      // Slightly prefer bight ear when it's the required action
      const score = d - (blocked ? 1 : 6.5);
      if (!best || score < best.score) {
        best = {
          targetKind: 'bight',
          action: 'pull_bight',
          strandId: strand.id,
          layerId: top.id,
          dist: d,
          blocked,
          buried: false,
          score,
          pos: { ...top.bightPoint },
        };
      }
    }
  }

  // 2. Regular visible free ends
  const endHit = hitTestFreeEnds(board, x, y, radius);
  if (endHit && (!best || endHit.score < best.score)) {
    best = endHit;
  }
  if (best) return best;

  // 3. Decoy folded ends (假线头)
  if (board.decoyEnds) {
    for (const dec of board.decoyEnds) {
      if (!dec.active) continue;
      const parent = board.layerById[dec.parentLayerId];
      if (!parent || parent.unwound) continue;
      const d = Math.hypot(x - dec.pos.x, y - dec.pos.y);
      if (d <= radius * 0.85) {
        return {
          targetKind: 'decoy',
          decoyId: dec.id,
          strandId: dec.strandId,
          layerId: dec.parentLayerId,
          dist: d,
          pos: { ...dec.pos },
        };
      }
    }
  }

  // 4. Buried ends (gives clear tactile feedback why you can't grab it!)
  for (let i = 0; i < board.strands.length; i++) {
    const strand = board.strands[i];
    if (strand.isCompletelyFree) continue;
    const top = getTopRemainingLayerForStrand(board, strand.id);
    if (!top || !isLayerBuried(board, top)) continue;
    const d = Math.hypot(x - strand.freeEnd.x, y - strand.freeEnd.y);
    if (d <= radius * 0.9) {
      const buriers = getActiveBuriers(board, top);
      return {
        targetKind: 'buried_end',
        strandId: strand.id,
        layerId: top.id,
        blockerLayerId: buriers[0] ? buriers[0].id : null,
        dist: d,
        buried: true,
        pos: { ...strand.freeEnd },
      };
    }
  }

  return null;
}

/**
 * Whether this board belongs to the relaxed early onboarding levels (Classic L1-3).
 */
export function isEarlyOnboardingBoard(board) {
  return Boolean(
    board &&
    (board.modeId || 'classic') === 'classic' &&
    board.levelId >= 1 &&
    board.levelId <= UNWIND_CONFIG.earlyLevelsMaxId
  );
}

/**
 * Effective pull completion thresholds & direction tolerance for a board.
 * Classic L1-3 use relaxed thresholds (release <= 0.35, auto <= 0.55, ±60° cone);
 * L4+ and other modes preserve original thresholds.
 */
export function getBoardPullThresholds(board) {
  if (isEarlyOnboardingBoard(board)) {
    return {
      minPullRatioToComplete: UNWIND_CONFIG.earlyMinPullRatioToComplete,
      releaseCompleteRatio: UNWIND_CONFIG.earlyReleaseCompleteRatio,
      directionMinCos: UNWIND_CONFIG.earlyDirectionMinCos,
      isEarly: true,
    };
  }
  return {
    minPullRatioToComplete: UNWIND_CONFIG.minPullRatioToComplete,
    releaseCompleteRatio: UNWIND_CONFIG.releaseCompleteRatio,
    directionMinCos: UNWIND_CONFIG.directionalMaxCos,
    isEarly: false,
  };
}

/**
 * Start a pull interaction on a strand's free end or bight ear.
 */
export function beginPull(board, strandId, pointerX, pointerY, grabKind = 'free_end') {
  const strand = board.strands[strandId];
  if (!strand || strand.isCompletelyFree) return null;
  const top = getTopRemainingLayerForStrand(board, strandId);
  if (!top) return null;

  const blockInfo = getBlockReason(board, top);
  const startHandle = grabKind === 'bight' && top.bightPoint
    ? { ...top.bightPoint }
    : { ...strand.freeEnd };

  return {
    strandId,
    layerId: top.id,
    grabKind, // 'free_end' | 'bight'
    startX: pointerX,
    startY: pointerY,
    pointerPos: { x: pointerX, y: pointerY },
    startFreeEnd: startHandle,
    wasBlocked: blockInfo !== null,
    blockReason: blockInfo ? blockInfo.reason : null,
    blockerLayerId: blockInfo?.blocker ? blockInfo.blocker.id : null,
    snagged: false,
    cinchTriggered: false,
    wrongDirection: false,
    wrongDirectionSoft: false,
    unwound: false,
    halfUnwound: false,
    maxEffort: 0,
    lastProgress: top.basePullProgress || 0,
    stageProgress: 0,
    completeRatio: 0,
    releaseReady: false,
  };
}

/**
 * Cleanly cancel an active pull and retract the strand back to its resting pose without completing.
 */
export function retractActivePull(board, dragSession) {
  if (!dragSession || dragSession.unwound) return;
  const strand = board.strands[dragSession.strandId];
  const layer = board.layerById[dragSession.layerId];
  if (!strand || !layer || layer.unwound) return;
  layer.pullProgress = layer.basePullProgress || 0;
  strand.snagStrain = 0;
  refreshStrandRestPose(board, strand);
  separateFreeEnds(board);
}

function findSnagContactPoint(layer, blocker) {
  if (layer.collarCenter && layer.chokedBy?.length) {
    return { ...layer.collarCenter };
  }
  if (blocker?.collarCenter && layer.chokedBy?.includes(blocker.id)) {
    return { ...blocker.collarCenter };
  }
  if (layer.eyeletCenter && layer.threadedBy?.length) {
    return { ...layer.eyeletCenter };
  }
  if (blocker) {
    const hit = findPolylineIntersection(layer.points, blocker.points);
    if (hit) return { x: hit.x, y: hit.y };
  }
  return layer.snagPoint ? { ...layer.snagPoint } : { ...layer.exitPoint };
}

function getPullThreshold(layer, grabKind = 'free_end') {
  if (grabKind === 'bight') return UNWIND_CONFIG.bightPullThreshold;
  if (layer.requiredAction === 'thread_back') return UNWIND_CONFIG.threadBackThreshold;
  if (layer.requiresTwoPulls) return 52;
  return layer.twoStage ? 78 : 56;
}

function completeLayerUnwind(board, strand, layer) {
  const fromCurve = getActiveLayerCurve(layer);
  const exitPoint = { ...layer.exitPoint };
  const pullEnd = { ...strand.freeEnd };

  layer.pullProgress = 1;
  layer.basePullProgress = 1;
  layer.unwound = true;
  strand.pulledTrayLength += layer.unwrapLength;
  strand.snagStrain = 0;
  strand.lastBlockedByLayerId = null;

  // Update twist pair alternating tracker
  if (layer.twistPairId && board.twistPairs?.[layer.twistPairId]) {
    board.twistPairs[layer.twistPairId].lastPulledStrandId = strand.id;
  }

  // Impart spin impulse on spiral_ball layers!
  if (layer.kind === 'spiral_wrap') {
    const spinSign = layer.ccw ? -1 : 1;
    board.coreSpinVel += spinSign * UNWIND_CONFIG.spiralSpinImpulse;
  }

  // Deactivate any decoy attached to this layer
  if (board.decoyEnds) {
    for (const d of board.decoyEnds) {
      if (d.parentLayerId === layer.id) d.active = false;
    }
  }

  recomputeStrandLengths(board, strand);

  const slipAnim = {
    layerId: layer.id,
    strandId: strand.id,
    colorIndex: strand.colorIndex,
    kind: layer.kind,
    fromCurve: fromCurve.map((p) => ({ x: p.x, y: p.y })),
    exitPoint,
    pullEnd,
    trayAnchor: { ...strand.trayAnchor },
    elapsedMs: 0,
    durationMs: UNWIND_CONFIG.slipAnimDurationMs,
  };

  // Twin-release bundle tie: also unwind bound sibling wraps simultaneously!
  const extraSlipAnims = [];
  if (layer.bundleReleaseIds && layer.bundleReleaseIds.length > 0) {
    for (const relId of layer.bundleReleaseIds) {
      const sibling = board.layerById[relId];
      if (!sibling || sibling.unwound) continue;
      const sibStrand = board.strands[sibling.strandId];
      if (!sibStrand) continue;
      const sibCurve = getActiveLayerCurve(sibling);
      sibling.pullProgress = 1;
      sibling.basePullProgress = 1;
      sibling.unwound = true;
      sibStrand.pulledTrayLength += sibling.unwrapLength;
      sibStrand.snagStrain = 0;
      recomputeStrandLengths(board, sibStrand);
      extraSlipAnims.push({
        layerId: sibling.id,
        strandId: sibStrand.id,
        colorIndex: sibStrand.colorIndex,
        kind: sibling.kind,
        fromCurve: sibCurve.map((p) => ({ x: p.x, y: p.y })),
        exitPoint: { ...sibling.exitPoint },
        pullEnd: { ...sibStrand.freeEnd },
        trayAnchor: { ...sibStrand.trayAnchor },
        elapsedMs: 0,
        durationMs: UNWIND_CONFIG.slipAnimDurationMs,
      });
    }
  }

  // Refresh ALL strands so newly unburied ends pop out cleanly!
  for (const s of board.strands) {
    refreshStrandRestPose(board, s);
  }
  separateFreeEnds(board);

  return { slipAnim, extraSlipAnims };
}

function handleBlockedPull(board, dragSession, strand, layer, rawPtr, {
  eventOnSnag = 'snagged',
  eventOnCinch = 'snag_cinch',
  blocker = null,
  snagPoint = null,
  immediateCinch = false,
}) {
  const sp = snagPoint || findSnagContactPoint(layer, blocker);
  const dragDx = rawPtr.x - dragSession.startFreeEnd.x;
  const dragDy = rawPtr.y - dragSession.startFreeEnd.y;
  const dragDist = Math.hypot(dragDx, dragDy);
  dragSession.maxEffort = Math.max(dragSession.maxEffort, dragDist);

  const pullVec = normalize(rawPtr.x - layer.exitPoint.x, rawPtr.y - layer.exitPoint.y);
  const restDist = dist(layer.exitPoint, dragSession.startFreeEnd);
  const ptrDistFromMouth = dist(layer.exitPoint, rawPtr);
  const extraEffort = Math.max(0, ptrDistFromMouth - restDist, dragDist * 0.85);

  // Clamp tip: tiny taut elastic stretch (<= blockedMaxSlack), NEVER unwinds!
  const clampedGive = Math.min(UNWIND_CONFIG.blockedMaxSlack, dragDist * 0.28);
  const tipX = dragSession.startFreeEnd.x + (dragDist > 1e-3 ? (dragDx / dragDist) * clampedGive : 0);
  const tipY = dragSession.startFreeEnd.y + (dragDist > 1e-3 ? (dragDy / dragDist) * clampedGive : 0);
  if (dragSession.grabKind !== 'bight') {
    strand.freeEnd = clampToBoard(tipX, tipY, 16);
    strand.tailNodes = buildTailNodes(layer.exitPoint, strand.freeEnd, pullVec, 0.96, 1);
  }

  // STRICT: blocked layer CANNOT unwind; length conservation stays exact!
  layer.pullProgress = layer.basePullProgress || 0;
  recomputeStrandLengths(board, strand);

  const isSnagging = dragDist >= 6;
  if (isSnagging) {
    dragSession.snagged = true;
  }
  strand.snagStrain = isSnagging ? clamp(extraEffort / UNWIND_CONFIG.snagCinchPullDist, 0.3, 1.0) : 0;
  strand.lastBlockedByLayerId = blocker ? blocker.id : null;

  const hitCinch = (immediateCinch && dragDist >= 18) || extraEffort >= UNWIND_CONFIG.snagCinchPullDist;
  if (hitCinch && !dragSession.cinchTriggered) {
    dragSession.cinchTriggered = true;
    layer.cinchLevel = Math.min(1, (layer.cinchLevel || 0) + UNWIND_CONFIG.cinchStepIncrement);
    if (board.goal && board.goal.type === 'no_cinch') {
      board.cinchViolated = true;
    }
    return {
      event: eventOnCinch,
      blockEvent: eventOnSnag,
      unwound: false,
      snagged: true,
      cinched: true,
      blockerLayerId: blocker ? blocker.id : null,
      blockerStrandId: blocker ? blocker.strandId : null,
      snagPoint: sp,
      strain: strand.snagStrain,
    };
  }

  return {
    event: isSnagging ? eventOnSnag : 'touch',
    unwound: false,
    snagged: isSnagging,
    cinched: false,
    blockerLayerId: blocker ? blocker.id : null,
    blockerStrandId: blocker ? blocker.strandId : null,
    snagPoint: sp,
    strain: strand.snagStrain,
  };
}

/**
 * Update an active pull as the player drags a strand's free end or bight ear.
 */
export function updatePull(board, dragSession, pointerX, pointerY) {
  if (!dragSession || dragSession.unwound) {
    return { event: 'noop', unwound: Boolean(dragSession?.unwound), snagged: false, cinched: false };
  }

  const strand = board.strands[dragSession.strandId];
  const layer = board.layerById[dragSession.layerId];
  if (!strand || !layer || layer.unwound) {
    return { event: 'noop', unwound: true, snagged: false, cinched: false };
  }

  const rawPtr = { x: pointerX, y: pointerY };
  const clampedPtr = clampToBoard(pointerX, pointerY, 12);
  dragSession.pointerPos = { x: clampedPtr.x, y: clampedPtr.y };
  const thresholds = getBoardPullThresholds(board);

  // CASE A: Hard blocking conditions (buried / choked / threaded / braid / pinned / twist over-tighten / forbidden color)
  const blockInfo = getBlockReason(board, layer);
  if (blockInfo) {
    const eventMap = {
      buried: 'buried_snag',
      choked: 'choke_snag',
      threaded: 'thread_jam',
      braid: 'braid_jam',
      pinned: 'snagged',
      twist_tighten: 'twist_tighten',
      forbidden_color: 'forbidden_color',
    };
    const snagEv = eventMap[blockInfo.reason] || 'snagged';
    const immediateCinch = blockInfo.reason === 'twist_tighten' || blockInfo.reason === 'forbidden_color';
    if (blockInfo.reason === 'twist_tighten' && layer.twistPairId && board.twistPairs?.[layer.twistPairId]) {
      board.twistPairs[layer.twistPairId].tightenCount += 1;
    }
    return handleBlockedPull(board, dragSession, strand, layer, rawPtr, {
      eventOnSnag: snagEv,
      eventOnCinch: 'snag_cinch',
      blocker: blockInfo.blocker,
      immediateCinch,
    });
  }

  // CASE B: Wrong handle grabbed on a hitch_collar (grabbed free_end instead of protruding bight ear -> tightens hitch!)
  if (layer.requiredAction === 'pull_bight' && dragSession.grabKind !== 'bight') {
    return handleBlockedPull(board, dragSession, strand, layer, rawPtr, {
      eventOnSnag: 'hitch_tighten',
      eventOnCinch: 'snag_cinch',
      blocker: layer,
      snagPoint: layer.collarCenter || layer.exitPoint,
      immediateCinch: false,
    });
  }

  // CASE C: Diamond Choke Trap! Pulling outer trigger while inner victim is still inside cinches the victim!
  const trapHit = getActiveChokeTrapForTrigger(board, layer);
  if (trapHit) {
    const dragDist = Math.hypot(rawPtr.x - dragSession.startFreeEnd.x, rawPtr.y - dragSession.startFreeEnd.y);
    if (dragDist >= 16 && !trapHit.trap.triggered) {
      trapHit.trap.triggered = true;
      // Dynamically mutate victim's state: cinch it tighter & increase pull resistance!
      trapHit.victim.chokedTight = true;
      trapHit.victim.cinchLevel = Math.min(1, (trapHit.victim.cinchLevel || 0) + 0.5);
      trapHit.victim.requiresTwoPulls = true;
    }
    const trapPoint = findPolylineIntersection(layer.points, trapHit.victim.points) || trapHit.victim.exitPoint;
    return handleBlockedPull(board, dragSession, strand, layer, rawPtr, {
      eventOnSnag: 'choke_trap_triggered',
      eventOnCinch: 'snag_cinch',
      blocker: trapHit.victim,
      snagPoint: trapPoint,
      immediateCinch: true,
    });
  }

  const startVecX = rawPtr.x - dragSession.startFreeEnd.x;
  const startVecY = rawPtr.y - dragSession.startFreeEnd.y;
  const dragDist = Math.hypot(startVecX, startVecY);

  // CASE D: Action 2 — `thread_back` (dragging free end BACK INTO/THROUGH the eyelet hole!)
  if (layer.requiredAction === 'thread_back' && layer.eyeletCenter) {
    const toEyelet = normalize(
      layer.eyeletCenter.x - dragSession.startFreeEnd.x,
      layer.eyeletCenter.y - dragSession.startFreeEnd.y
    );
    const backProj = startVecX * toEyelet.x + startVecY * toEyelet.y;

    // Pulling OUTWARD away from the eyelet snags on the eyelet rim!
    if (dragDist > 16 && backProj < -6) {
      return handleBlockedPull(board, dragSession, strand, layer, rawPtr, {
        eventOnSnag: 'wrong_action_thread',
        eventOnCinch: 'snag_cinch',
        blocker: board.layerById[layer.threadedThroughLayerId] || null,
        snagPoint: { ...layer.eyeletCenter },
        immediateCinch: false,
      });
    }

    const threshold = getPullThreshold(layer, 'free_end');
    const progress = clamp(Math.max(0, backProj) / threshold, 0, 1);
    layer.pullProgress = progress;
    recomputeStrandLengths(board, strand);

    strand.freeEnd = clampedPtr;
    const liveMouth = getLayerLiveMouth(layer);
    strand.tailNodes = buildTailNodes(liveMouth, strand.freeEnd, toEyelet, clamp(0.4 + progress * 0.5, 0, 0.95), 1);

    dragSession.stageProgress = progress;
    dragSession.completeRatio = clamp(progress / thresholds.minPullRatioToComplete, 0, 1);
    dragSession.releaseReady = progress >= thresholds.releaseCompleteRatio;

    if (progress >= thresholds.minPullRatioToComplete) {
      const { slipAnim, extraSlipAnims } = completeLayerUnwind(board, strand, layer);
      dragSession.unwound = true;
      return {
        event: 'unwound',
        action: 'thread_back',
        unwound: true,
        snagged: false,
        cinched: false,
        layerId: layer.id,
        strandId: strand.id,
        slipAnim,
        extraSlipAnims,
        remainingLayers: getRemainingLayers(board).length,
      };
    }

    return {
      event: 'pulling',
      action: 'thread_back',
      unwound: false,
      snagged: false,
      cinched: false,
      progress,
      coiledLength: strand.coiledLength,
      freeLength: strand.freeLength,
    };
  }

  // CASE E: Action 3 — `pull_bight` (pinching & pulling the protruding bight ear outward!)
  if (dragSession.grabKind === 'bight' && layer.bightPoint && layer.bightPullDir) {
    const bightProj = startVecX * layer.bightPullDir.x + startVecY * layer.bightPullDir.y;
    const effort = Math.max(0, bightProj, dragDist * 0.85 * (bightProj >= -4 ? 1 : 0));
    const threshold = getPullThreshold(layer, 'bight');
    const progress = clamp(effort / threshold, 0, 1);
    layer.pullProgress = progress;
    recomputeStrandLengths(board, strand);

    dragSession.stageProgress = progress;
    dragSession.completeRatio = clamp(progress / thresholds.minPullRatioToComplete, 0, 1);
    dragSession.releaseReady = progress >= thresholds.releaseCompleteRatio;

    if (progress >= thresholds.minPullRatioToComplete) {
      const { slipAnim, extraSlipAnims } = completeLayerUnwind(board, strand, layer);
      dragSession.unwound = true;
      return {
        event: 'unwound',
        action: 'pull_bight',
        unwound: true,
        snagged: false,
        cinched: false,
        layerId: layer.id,
        strandId: strand.id,
        slipAnim,
        extraSlipAnims,
        remainingLayers: getRemainingLayers(board).length,
      };
    }

    return {
      event: 'pulling',
      action: 'pull_bight',
      unwound: false,
      snagged: false,
      cinched: false,
      progress,
      coiledLength: strand.coiledLength,
      freeLength: strand.freeLength,
    };
  }

  // CASE F: Standard `pull_end` (outward unwinding!)
  const mouthToPtrX = rawPtr.x - layer.exitPoint.x;
  const mouthToPtrY = rawPtr.y - layer.exitPoint.y;
  const mouthToPtrDist = Math.hypot(mouthToPtrX, mouthToPtrY);
  const mouthToPtrDir = normalize(mouthToPtrX, mouthToPtrY);

  // Check board-level sideConstraint ('right' | 'left')
  if (board.sideConstraint && dragDist > 16) {
    const dragDir = normalize(startVecX, startVecY);
    const blockedSide = (board.sideConstraint === 'right' && dragDir.x < -0.25)
      || (board.sideConstraint === 'left' && dragDir.x > 0.25);
    if (blockedSide) {
      dragSession.wrongDirection = true;
      strand.snagStrain = 0.72;
      const smallGive = Math.min(12, dragDist * 0.25);
      strand.freeEnd = clampToBoard(
        dragSession.startFreeEnd.x + dragDir.x * smallGive,
        dragSession.startFreeEnd.y + dragDir.y * smallGive,
        16
      );
      layer.pullProgress = layer.basePullProgress || 0;
      recomputeStrandLengths(board, strand);
      strand.tailNodes = buildTailNodes(layer.exitPoint, strand.freeEnd, dragDir, 0.9, 1);
      return {
        event: 'side_blocked',
        sideConstraint: board.sideConstraint,
        unwound: false,
        snagged: true,
        cinched: false,
        snagPoint: { ...strand.freeEnd },
        strain: strand.snagStrain,
      };
    }
  }

  // Check directional_pull mechanic constraint (pull along exit mouth tangent)
  if (layer.requiredDirection && dragDist > 16) {
    const dragDir = normalize(startVecX, startVecY);
    const align = dragDir.x * layer.pullDirection.x + dragDir.y * layer.pullDirection.y;
    if (align < UNWIND_CONFIG.directionalMaxCos) {
      dragSession.wrongDirection = true;
      strand.snagStrain = 0.72;
      const smallGive = Math.min(12, dragDist * 0.25);
      strand.freeEnd = clampToBoard(
        dragSession.startFreeEnd.x + dragDir.x * smallGive,
        dragSession.startFreeEnd.y + dragDir.y * smallGive,
        16
      );
      layer.pullProgress = layer.basePullProgress || 0;
      recomputeStrandLengths(board, strand);
      strand.tailNodes = buildTailNodes(layer.exitPoint, strand.freeEnd, dragDir, 0.9, 1);
      return {
        event: 'wrong_direction',
        unwound: false,
        snagged: true,
        cinched: false,
        snagPoint: { ...layer.exitPoint },
        pullDirection: { ...layer.pullDirection },
        strain: strand.snagStrain,
      };
    }
  }

  dragSession.wrongDirection = false;
  dragSession.wrongDirectionSoft = false;
  strand.snagStrain = 0;

  // Early onboarding levels (L1-3): ±60° direction tolerance; wrong direction rebounds elastically without failure or snag!
  const pullAlign = dragDist > 1e-3
    ? (startVecX * layer.pullDirection.x + startVecY * layer.pullDirection.y) / dragDist
    : 1;
  if (thresholds.isEarly && !layer.requiredDirection && !board.sideConstraint && dragDist > 10 && pullAlign < thresholds.directionMinCos) {
    dragSession.wrongDirectionSoft = true;
    dragSession.stageProgress = 0;
    dragSession.completeRatio = 0;
    dragSession.releaseReady = false;
    const dragDir = normalize(startVecX, startVecY);
    const softGive = Math.min(14, dragDist * 0.28);
    strand.freeEnd = clampToBoard(
      dragSession.startFreeEnd.x + dragDir.x * softGive,
      dragSession.startFreeEnd.y + dragDir.y * softGive,
      16
    );
    layer.pullProgress = layer.basePullProgress || 0;
    recomputeStrandLengths(board, strand);
    strand.tailNodes = buildTailNodes(layer.exitPoint, strand.freeEnd, dragDir, 0.55, strand.id % 2 === 0 ? 1 : -1);
    return {
      event: 'elastic_rebound',
      unwound: false,
      snagged: false,
      cinched: false,
      wrongDirectionSoft: true,
      progress: layer.pullProgress,
      completeRatio: 0,
      releaseReady: false,
      coiledLength: strand.coiledLength,
      freeLength: strand.freeLength,
    };
  }

  const core = layer.coreCenter;
  const startDistCore = dist(dragSession.startFreeEnd, core);
  const ptrDistCore = dist(rawPtr, core);
  const radialGain = Math.max(0, ptrDistCore - startDistCore);
  const dirProj = startVecX * layer.pullDirection.x + startVecY * layer.pullDirection.y;
  const mouthExtension = Math.max(0, mouthToPtrDist - strand.initialFreeLength);

  // Side-constrained levels also accept strong horizontal pull toward the allowed side
  const sideGain = board.sideConstraint === 'right'
    ? Math.max(0, startVecX)
    : board.sideConstraint === 'left'
      ? Math.max(0, -startVecX)
      : 0;

  const outwardEffort = layer.requiredDirection
    ? Math.max(0, dirProj)
    : thresholds.isEarly && pullAlign >= thresholds.directionMinCos
      ? Math.max(radialGain, dirProj, dragDist * 0.85, mouthExtension * 0.88, sideGain * 0.92)
      : Math.max(radialGain, dirProj * 0.95, mouthExtension * 0.88, sideGain * 0.92);

  const threshold = getPullThreshold(layer, 'free_end');
  const rawStageProgress = clamp(outwardEffort / threshold, 0, 1);
  dragSession.stageProgress = rawStageProgress;
  dragSession.completeRatio = clamp(rawStageProgress / thresholds.minPullRatioToComplete, 0, 1);
  dragSession.releaseReady = rawStageProgress >= thresholds.releaseCompleteRatio;

  // Handle two-pull heavy layer (`double_pull_heavy`) with strict length conservation!
  const isFirstHalf = Boolean(layer.requiresTwoPulls && layer.doublePullStage === 0);
  const baseProg = layer.basePullProgress || 0;
  const progress = isFirstHalf
    ? clamp(rawStageProgress * 0.45, 0, 0.45)
    : clamp(baseProg + rawStageProgress * (1 - baseProg), baseProg, 1);

  // Spin spiral ball proportionally to live pull delta!
  if (layer.kind === 'spiral_wrap') {
    const delta = progress - (dragSession.lastProgress || 0);
    if (delta > 0) {
      board.coreSpinAngle += delta * (layer.ccw ? -1 : 1) * 1.45;
    }
  }
  dragSession.lastProgress = progress;

  layer.pullProgress = progress;
  recomputeStrandLengths(board, strand);

  // Position free end smoothly following pointer, constrained by conserved freeLength!
  const liveMouth = getLayerLiveMouth(layer);
  const maxReach = Math.max(strand.freeLength, strand.initialFreeLength + outwardEffort);
  const liveDx = clampedPtr.x - liveMouth.x;
  const liveDy = clampedPtr.y - liveMouth.y;
  const liveDist = Math.hypot(liveDx, liveDy);
  if (liveDist > maxReach && liveDist > 1e-4) {
    strand.freeEnd = clampToBoard(
      liveMouth.x + (liveDx / liveDist) * maxReach,
      liveMouth.y + (liveDy / liveDist) * maxReach,
      12
    );
  } else {
    strand.freeEnd = clampedPtr;
  }

  const tautness = clamp(0.35 + progress * 0.55, 0, 0.95);
  strand.tailNodes = buildTailNodes(liveMouth, strand.freeEnd, mouthToPtrDir, tautness, strand.id % 2 === 0 ? 1 : -1);

  // Stage 1 completion for two-pull heavy layer!
  if (isFirstHalf && rawStageProgress >= thresholds.minPullRatioToComplete) {
    layer.doublePullStage = 1;
    layer.basePullProgress = 0.45;
    layer.pullProgress = 0.45;
    recomputeStrandLengths(board, strand);
    refreshStrandRestPose(board, strand);
    separateFreeEnds(board);
    dragSession.unwound = true;
    dragSession.halfUnwound = true;
    return {
      event: 'half_unwound',
      unwound: false,
      halfUnwound: true,
      snagged: false,
      cinched: false,
      layerId: layer.id,
      strandId: strand.id,
      exitPoint: { ...layer.exitPoint },
      remainingLayers: getRemainingLayers(board).length,
    };
  }

  // Full completion!
  if (!isFirstHalf && rawStageProgress >= thresholds.minPullRatioToComplete) {
    const { slipAnim, extraSlipAnims } = completeLayerUnwind(board, strand, layer);
    dragSession.unwound = true;
    return {
      event: 'unwound',
      action: 'pull_end',
      unwound: true,
      snagged: false,
      cinched: false,
      layerId: layer.id,
      strandId: strand.id,
      slipAnim,
      extraSlipAnims,
      twinReleased: extraSlipAnims.length > 0,
      remainingLayers: getRemainingLayers(board).length,
    };
  }

  return {
    event: 'pulling',
    unwound: false,
    snagged: false,
    cinched: false,
    progress,
    completeRatio: dragSession.completeRatio,
    releaseReady: dragSession.releaseReady,
    coiledLength: strand.coiledLength,
    freeLength: strand.freeLength,
  };
}

/**
 * Finish pull on pointer release.
 */
export function endPull(board, dragSession) {
  if (!dragSession) {
    return { event: 'noop', unwound: false, snagged: false, cinched: false };
  }
  if (dragSession.unwound) {
    return {
      event: dragSession.halfUnwound ? 'already_half_unwound' : 'already_unwound',
      unwound: !dragSession.halfUnwound,
      halfUnwound: Boolean(dragSession.halfUnwound),
      snagged: false,
      cinched: false,
    };
  }

  const strand = board.strands[dragSession.strandId];
  const layer = board.layerById[dragSession.layerId];
  if (!strand || !layer || layer.unwound) {
    return { event: 'noop', unwound: false, snagged: false, cinched: false };
  }

  const isFirstHalf = Boolean(layer.requiresTwoPulls && layer.doublePullStage === 0);
  const baseProg = layer.basePullProgress || 0;
  const stageProg = isFirstHalf
    ? layer.pullProgress / 0.45
    : (layer.pullProgress - baseProg) / Math.max(0.05, 1 - baseProg);

  const thresholds = getBoardPullThresholds(board);
  if (!dragSession.wasBlocked && !dragSession.wrongDirection && !dragSession.wrongDirectionSoft && !dragSession.snagged && stageProg >= thresholds.releaseCompleteRatio) {
    if (isFirstHalf) {
      layer.doublePullStage = 1;
      layer.basePullProgress = 0.45;
      layer.pullProgress = 0.45;
      recomputeStrandLengths(board, strand);
      refreshStrandRestPose(board, strand);
      separateFreeEnds(board);
      dragSession.unwound = true;
      dragSession.halfUnwound = true;
      return {
        event: 'half_unwound',
        unwound: false,
        halfUnwound: true,
        snagged: false,
        cinched: false,
        layerId: layer.id,
        strandId: strand.id,
        exitPoint: { ...layer.exitPoint },
        remainingLayers: getRemainingLayers(board).length,
      };
    }

    const { slipAnim, extraSlipAnims } = completeLayerUnwind(board, strand, layer);
    dragSession.unwound = true;
    return {
      event: 'unwound',
      unwound: true,
      snagged: false,
      cinched: false,
      layerId: layer.id,
      strandId: strand.id,
      slipAnim,
      extraSlipAnims,
      twinReleased: extraSlipAnims.length > 0,
      remainingLayers: getRemainingLayers(board).length,
    };
  }

  // Otherwise retract back cleanly to basePullProgress (length strictly conserved!)
  layer.pullProgress = layer.basePullProgress || 0;
  strand.snagStrain = 0;
  refreshStrandRestPose(board, strand);
  separateFreeEnds(board);

  if (dragSession.snagged) {
    return {
      event: dragSession.cinchTriggered ? 'snag_cinch_release' : 'snag_release',
      unwound: false,
      snagged: true,
      cinched: Boolean(dragSession.cinchTriggered),
    };
  }

  return {
    event: 'retract',
    unwound: false,
    snagged: false,
    cinched: false,
  };
}

/**
 * Simulate one complete real pull on a strand's free end (or bight) in a given direction.
 */
export function simulateStrandPull(board, strandId, pullDist = 96, directionOverride = null, grabKind = 'free_end') {
  const strand = board.strands[strandId];
  if (!strand || strand.isCompletelyFree) return { ok: false, event: 'already_free' };
  const top = getTopRemainingLayerForStrand(board, strandId);
  if (!top) return { ok: false, event: 'no_layer' };

  const start = grabKind === 'bight' && top.bightPoint
    ? { ...top.bightPoint }
    : { ...strand.freeEnd };

  let dir;
  if (directionOverride) {
    dir = normalize(directionOverride.x, directionOverride.y);
  } else if (grabKind === 'bight' && top.bightPullDir) {
    dir = { ...top.bightPullDir };
  } else {
    dir = computeActionVector(board, top, strand).dir;
  }

  const drag = beginPull(board, strandId, start.x, start.y, grabKind);
  if (!drag) return { ok: false, event: 'begin_failed' };

  const steps = 12;
  let lastRes = null;
  let sawSnagEvent = null;
  for (let s = 1; s <= steps; s++) {
    const frac = s / steps;
    const px = start.x + dir.x * pullDist * frac;
    const py = start.y + dir.y * pullDist * frac;
    lastRes = updatePull(board, drag, px, py);
    if (lastRes.snagged && !sawSnagEvent) sawSnagEvent = lastRes.event;
    if (lastRes.unwound || lastRes.halfUnwound) {
      return { ok: true, ...lastRes, drag };
    }
  }
  const endRes = endPull(board, drag);
  return {
    ok: Boolean(endRes.unwound || endRes.halfUnwound),
    ...lastRes,
    ...endRes,
    snagEvent: sawSnagEvent || lastRes?.blockEvent || lastRes?.event,
    snagged: Boolean(lastRes?.snagged || endRes.snagged),
    cinched: Boolean(lastRes?.cinched || endRes.cinched),
    drag,
  };
}

/**
 * Simulate executing the proper action (`pull_end`, `thread_back`, or `pull_bight`) for a top layer.
 */
export function simulateLayerAction(board, layer, customDist = null) {
  const strand = board.strands[layer.strandId];
  const vec = computeActionVector(board, layer, strand);
  const grabKind = vec.action === 'pull_bight' ? 'bight' : 'free_end';
  const distToUse = customDist ?? Math.max(vec.dist, 92);
  return simulateStrandPull(board, layer.strandId, distToUse, vec.dir, grabKind);
}

/**
 * Solve a freshly constructed level using real physical interactions to derive & prove
 * its exact `solutionSteps` and `solutionOrder` (supporting Non-LIFO, bight, thread_back,
 * double-pull, twin-release, rescue_strand, and clear_color!).
 */
export function computeExactSolutionSteps(level) {
  const board = createBoardState(level);
  const steps = [];
  const order = [];
  const maxGuard = level.layers.length * 3 + 6;

  for (let guard = 0; guard < maxGuard; guard++) {
    const ev = evaluateBoardState(board);
    if (ev.isCleared) {
      return { ok: true, steps, order, remainingLayers: ev.remainingLayers };
    }
    const rec = getRecommendedNextPull(board);
    if (!rec) {
      return { ok: false, reason: 'no_recommended_move', steps, order, remainingLayers: ev.remainingLayers };
    }
    const layer = board.layerById[rec.layerId];
    const res = simulateLayerAction(board, layer);
    if (!res.unwound && !res.halfUnwound) {
      return { ok: false, reason: `action_failed_${rec.layerId}_${res.event}`, steps, order };
    }
    if (!verifyLengthConservation(board)) {
      return { ok: false, reason: `length_conservation_violated_${guard}`, steps, order };
    }
    steps.push({
      layerId: rec.layerId,
      strandId: rec.strandId,
      action: rec.action,
      halfPull: Boolean(res.halfUnwound),
    });
    if (res.unwound) {
      order.push(rec.layerId);
    }
  }

  return { ok: false, reason: 'max_steps_exceeded', steps, order };
}

/**
 * Replay the level's exact solutionSteps (or solutionOrder) via real interactions
 * and assert every step succeeds with strict total length conservation until cleared!
 */
export function verifyLevelSolvableByPulling(level) {
  const board = createBoardState(level);
  const initialLayers = getRemainingLayers(board).length;
  let steps = 0;

  const plan = Array.isArray(level.solutionSteps) && level.solutionSteps.length > 0
    ? level.solutionSteps
    : (level.solutionOrder || []).map((layerId) => {
        const l = board.layerById[layerId];
        return { layerId, strandId: l ? l.strandId : 0, action: l?.requiredAction || 'pull_end' };
      });

  for (const step of plan) {
    const layer = board.layerById[step.layerId];
    if (!layer || layer.unwound) {
      return { ok: false, reason: `layer_${step.layerId}_missing_or_already_unwound`, steps };
    }
    const top = getTopRemainingLayerForStrand(board, layer.strandId);
    if (!top || top.id !== step.layerId) {
      return { ok: false, reason: `layer_${step.layerId}_not_top_of_strand_${layer.strandId}`, steps };
    }
    if (isLayerBlocked(board, top)) {
      return { ok: false, reason: `layer_${step.layerId}_still_blocked_${getBlockReason(board, top)?.reason}`, steps };
    }
    if (getActiveChokeTrapForTrigger(board, top)) {
      return { ok: false, reason: `layer_${step.layerId}_triggers_choke_trap`, steps };
    }

    const beforeCount = getRemainingLayers(board).length;
    const res = simulateLayerAction(board, top);
    const afterCount = getRemainingLayers(board).length;

    if (step.halfPull) {
      if (!res.halfUnwound || afterCount !== beforeCount) {
        return { ok: false, reason: `half_pull_failed_layer_${step.layerId}`, beforeCount, afterCount, steps };
      }
    } else {
      const expectedDrop = 1 + (top.bundleReleaseIds ? top.bundleReleaseIds.length : 0);
      if (!res.unwound || beforeCount - afterCount < 1 || beforeCount - afterCount > expectedDrop) {
        return { ok: false, reason: `pull_failed_layer_${step.layerId}_${res.event}`, beforeCount, afterCount, steps };
      }
    }
    if (!verifyLengthConservation(board)) {
      return { ok: false, reason: `length_conservation_violated_at_step_${steps}`, steps };
    }
    steps++;
  }

  const evalEnd = evaluateBoardState(board);
  return {
    ok: evalEnd.isCleared,
    steps,
    initialLayers,
    remainingLayers: evalEnd.remainingLayers,
    goalType: evalEnd.goalType,
    lengthConserved: evalEnd.lengthConserved,
  };
}
