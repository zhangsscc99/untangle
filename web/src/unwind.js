// Core Pull-to-Unwind Layer Model engine (zero DOM deps, 60fps deterministic)

import {
  BOARD_W,
  BOARD_H,
  BOARD_PAD,
  TANGLE_CENTER,
  TWIN_CORE_CENTERS,
  HIT_RADIUS,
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
  const samples = layerSpec.twoStage ? 38 : UNWIND_CONFIG.curveSamples;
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
  // Blend outward radial direction and exit tangent so pulling outward always feels natural
  const pullDirection = normalize(radial.x * 0.72 + tangent.x * 0.28, radial.y * 0.72 + tangent.y * 0.28);
  const unwrapLength = Math.max(58, computePolylineLength(points));

  return {
    points,
    exitPoint,
    pullDirection,
    unwrapLength,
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
  // Shrink from the exit mouth backward toward the core as yarn slides out!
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

export function isLayerBlocked(board, layer) {
  return getActivePinners(board, layer).length > 0;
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

export function getRecommendedNextPull(board) {
  const unblocked = getUnblockedOuterLayers(board);
  if (unblocked.length === 0) return null;
  const top = unblocked[0];
  const strand = board.strands[top.strandId];
  return {
    layerId: top.id,
    strandId: top.strandId,
    from: { ...strand.freeEnd },
    exitPoint: { ...top.exitPoint },
    pullDirection: { ...top.pullDirection },
    target: clampToBoard(
      strand.freeEnd.x + top.pullDirection.x * (top.twoStage ? 98 : 74),
      strand.freeEnd.y + top.pullDirection.y * (top.twoStage ? 98 : 74),
      16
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
 * Evaluate win state strictly by remaining tangle layers (NOT geometric non-overlap!).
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

  // HARD REQUIREMENT: Clear ONLY when ALL tangle layers are completely unwound!
  const allCoilsEmpty = board.strands.every((s) => s.coiledLength <= 1e-4);
  const isCleared = remainingLayers === 0 && allCoilsEmpty;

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
    isCleared,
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
    points: l.points.map((p) => ({ x: p.x, y: p.y })),
    pinnedBy: [...l.pinnedBy],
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
    const strand = {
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
    return strand;
  });

  const board = {
    levelId: level.id,
    cores: (level.cores || [TANGLE_CENTER]).map((c) => ({ ...c })),
    layers,
    layerById,
    strands,
  };

  // Position every strand's initial visible free end & separate any closely overlapping free ends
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
    points: l.points.map((p) => ({ x: p.x, y: p.y })),
    pinnedBy: [...l.pinnedBy],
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
  return {
    levelId: board.levelId,
    cores: board.cores.map((c) => ({ ...c })),
    layers,
    layerById,
    strands,
  };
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
  const restEnd = computeRestFreeEnd(top, strand.initialFreeLength, strand.restOffsetAngle);
  strand.freeEnd = restEnd;
  const mouth = getLayerLiveMouth(top);
  strand.tailNodes = buildTailNodes(mouth, restEnd, top.pullDirection, 0.15, (strand.id % 2 === 0 ? 1 : -1));
  strand.snagStrain = 0;
}

/**
 * Gently nudge resting free ends apart so every single yarn tip is clearly visible & clickable.
 */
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
 * Hit-test ONLY visible free ends (线头)!
 * Grabbing the middle of the tangled ball does NOT drag whole ropes anymore.
 */
export function hitTestFreeEnds(board, x, y, radius = HIT_RADIUS) {
  let best = null;
  for (let i = 0; i < board.strands.length; i++) {
    const strand = board.strands[i];
    if (strand.isCompletelyFree) continue;
    const top = getTopRemainingLayerForStrand(board, strand.id);
    if (!top) continue;
    const d = Math.hypot(x - strand.freeEnd.x, y - strand.freeEnd.y);
    if (d <= radius) {
      const blocked = isLayerBlocked(board, top);
      const score = d - (blocked ? 0 : 3.5) - top.order * 0.15;
      if (!best || score < best.score) {
        best = {
          strandId: strand.id,
          layerId: top.id,
          dist: d,
          blocked,
          score,
          freeEnd: { ...strand.freeEnd },
        };
      }
    }
  }
  return best;
}

/**
 * Start a pull interaction on a strand's free end.
 */
export function beginPull(board, strandId, pointerX, pointerY) {
  const strand = board.strands[strandId];
  if (!strand || strand.isCompletelyFree) return null;
  const top = getTopRemainingLayerForStrand(board, strandId);
  if (!top) return null;

  const pinners = getActivePinners(board, top);
  return {
    strandId,
    layerId: top.id,
    startX: pointerX,
    startY: pointerY,
    startFreeEnd: { ...strand.freeEnd },
    wasBlocked: pinners.length > 0,
    activePinnerIds: pinners.map((p) => p.id),
    snagged: false,
    cinchTriggered: false,
    wrongDirection: false,
    unwound: false,
    maxEffort: 0,
  };
}

function findSnagContactPoint(layer, blocker) {
  if (blocker) {
    const hit = findPolylineIntersection(layer.points, blocker.points);
    if (hit) return { x: hit.x, y: hit.y };
  }
  return layer.snagPoint ? { ...layer.snagPoint } : { ...layer.exitPoint };
}

function getPullThreshold(layer) {
  return layer.twoStage ? 78 : 56;
}

function completeLayerUnwind(board, strand, layer) {
  const fromCurve = getActiveLayerCurve(layer);
  const exitPoint = { ...layer.exitPoint };
  const pullEnd = { ...strand.freeEnd };

  layer.pullProgress = 1;
  layer.unwound = true;
  strand.pulledTrayLength += layer.unwrapLength;
  strand.snagStrain = 0;
  strand.lastBlockedByLayerId = null;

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

  // Expose next inner layer of this strand (or mark strand completely free!)
  refreshStrandRestPose(board, strand);
  separateFreeEnds(board);

  return slipAnim;
}

/**
 * Update an active pull as the player drags a strand's free end.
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

  const pinners = getActivePinners(board, layer);
  const rawPtr = { x: pointerX, y: pointerY };
  const clampedPtr = clampToBoard(pointerX, pointerY, 12);

  // CASE A: Layer is PINNED / BLOCKED by one or more outer layers!
  if (pinners.length > 0) {
    const blocker = pinners[0];
    const snagPoint = findSnagContactPoint(layer, blocker);
    const dragDx = rawPtr.x - dragSession.startFreeEnd.x;
    const dragDy = rawPtr.y - dragSession.startFreeEnd.y;
    const dragDist = Math.hypot(dragDx, dragDy);
    dragSession.maxEffort = Math.max(dragSession.maxEffort, dragDist);

    // Pull direction from exit mouth toward pointer
    const pullVec = normalize(rawPtr.x - layer.exitPoint.x, rawPtr.y - layer.exitPoint.y);
    const restDist = dist(layer.exitPoint, dragSession.startFreeEnd);
    const ptrDistFromMouth = dist(layer.exitPoint, rawPtr);
    const extraEffort = Math.max(0, ptrDistFromMouth - restDist, dragDist * 0.85);

    // Clamp tip: tiny taut elastic stretch (<= blockedMaxSlack), NEVER unwinds!
    const clampedGive = Math.min(UNWIND_CONFIG.blockedMaxSlack, dragDist * 0.28);
    const tipX = dragSession.startFreeEnd.x + (dragDist > 1e-3 ? (dragDx / dragDist) * clampedGive : 0);
    const tipY = dragSession.startFreeEnd.y + (dragDist > 1e-3 ? (dragDy / dragDist) * clampedGive : 0);
    strand.freeEnd = clampToBoard(tipX, tipY, 16);

    // STRICT: blocked layer CANNOT unwind; length conservation stays exact!
    layer.pullProgress = 0;
    recomputeStrandLengths(board, strand);

    const isSnagging = dragDist >= 6;
    if (isSnagging) {
      dragSession.snagged = true;
    }
    strand.snagStrain = isSnagging ? clamp(extraEffort / UNWIND_CONFIG.snagCinchPullDist, 0.3, 1.0) : 0;
    strand.lastBlockedByLayerId = blocker.id;

    // Pull taut straight from exit mouth to clamped free end
    strand.tailNodes = buildTailNodes(layer.exitPoint, strand.freeEnd, pullVec, 0.96, 1);

    // Hard pull past snag -> cinch / tighten penalty!
    if (extraEffort >= UNWIND_CONFIG.snagCinchPullDist && !dragSession.cinchTriggered) {
      dragSession.cinchTriggered = true;
      layer.cinchLevel = Math.min(1, (layer.cinchLevel || 0) + UNWIND_CONFIG.cinchStepIncrement);
      return {
        event: 'snag_cinch',
        unwound: false,
        snagged: true,
        cinched: true,
        blockerLayerId: blocker.id,
        blockerStrandId: blocker.strandId,
        snagPoint,
        strain: strand.snagStrain,
      };
    }

    return {
      event: isSnagging ? 'snagged' : 'touch',
      unwound: false,
      snagged: isSnagging,
      cinched: false,
      blockerLayerId: blocker.id,
      blockerStrandId: blocker.strandId,
      snagPoint,
      strain: strand.snagStrain,
    };
  }

  // CASE B: Layer is UNBLOCKED (outermost exposed layer -> can unwind!)
  const startVecX = rawPtr.x - dragSession.startFreeEnd.x;
  const startVecY = rawPtr.y - dragSession.startFreeEnd.y;
  const dragDist = Math.hypot(startVecX, startVecY);

  const mouthToPtrX = rawPtr.x - layer.exitPoint.x;
  const mouthToPtrY = rawPtr.y - layer.exitPoint.y;
  const mouthToPtrDist = Math.hypot(mouthToPtrX, mouthToPtrY);
  const mouthToPtrDir = normalize(mouthToPtrX, mouthToPtrY);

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
      layer.pullProgress = 0;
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
  strand.snagStrain = 0;

  // Compute outward unwinding effort:
  // Pulling outward away from the tangle core advances pullProgress;
  // dragging sideways/inward moves the loose tail without unwinding the wrap!
  const core = layer.coreCenter;
  const startDistCore = dist(dragSession.startFreeEnd, core);
  const ptrDistCore = dist(rawPtr, core);
  const radialGain = Math.max(0, ptrDistCore - startDistCore);
  const dirProj = startVecX * layer.pullDirection.x + startVecY * layer.pullDirection.y;
  const mouthExtension = Math.max(0, mouthToPtrDist - strand.initialFreeLength);

  // Only count positive outward pulling (not inward pushing toward center)
  const outwardEffort = layer.requiredDirection
    ? Math.max(0, dirProj)
    : Math.max(radialGain, dirProj * 0.95, mouthExtension * 0.88);

  const threshold = getPullThreshold(layer);
  const progress = clamp(outwardEffort / threshold, 0, 1);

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

  // Mid-drag snap pop once pulled past completion ratio!
  if (progress >= UNWIND_CONFIG.minPullRatioToComplete) {
    const slipAnim = completeLayerUnwind(board, strand, layer);
    dragSession.unwound = true;
    return {
      event: 'unwound',
      unwound: true,
      snagged: false,
      cinched: false,
      layerId: layer.id,
      strandId: strand.id,
      slipAnim,
      remainingLayers: getRemainingLayers(board).length,
    };
  }

  return {
    event: 'pulling',
    unwound: false,
    snagged: false,
    cinched: false,
    progress,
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
    return { event: 'already_unwound', unwound: true, snagged: false, cinched: false };
  }

  const strand = board.strands[dragSession.strandId];
  const layer = board.layerById[dragSession.layerId];
  if (!strand || !layer || layer.unwound) {
    return { event: 'noop', unwound: false, snagged: false, cinched: false };
  }

  // If unblocked and pulled past release threshold -> smooth completion!
  if (!dragSession.wasBlocked && !dragSession.wrongDirection && layer.pullProgress >= UNWIND_CONFIG.releaseCompleteRatio) {
    const slipAnim = completeLayerUnwind(board, strand, layer);
    dragSession.unwound = true;
    return {
      event: 'unwound',
      unwound: true,
      snagged: false,
      cinched: false,
      layerId: layer.id,
      strandId: strand.id,
      slipAnim,
      remainingLayers: getRemainingLayers(board).length,
    };
  }

  // Otherwise retract back cleanly (length strictly conserved!)
  layer.pullProgress = 0;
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
 * Simulate one complete real pull on a strand's free end in a given direction.
 * Used for deterministic solver verification and automated unit testing.
 */
export function simulateStrandPull(board, strandId, pullDist = 96, directionOverride = null) {
  const strand = board.strands[strandId];
  if (!strand || strand.isCompletelyFree) return { ok: false, event: 'already_free' };
  const top = getTopRemainingLayerForStrand(board, strandId);
  if (!top) return { ok: false, event: 'no_layer' };

  const dir = directionOverride ? normalize(directionOverride.x, directionOverride.y) : top.pullDirection;
  const start = { ...strand.freeEnd };
  const drag = beginPull(board, strandId, start.x, start.y);
  if (!drag) return { ok: false, event: 'begin_failed' };

  const steps = 12;
  let lastRes = null;
  for (let s = 1; s <= steps; s++) {
    const frac = s / steps;
    const px = start.x + dir.x * pullDist * frac;
    const py = start.y + dir.y * pullDist * frac;
    lastRes = updatePull(board, drag, px, py);
    if (lastRes.unwound) {
      return { ok: true, ...lastRes, drag };
    }
  }
  const endRes = endPull(board, drag);
  return {
    ok: endRes.unwound,
    ...lastRes,
    ...endRes,
    snagged: Boolean(lastRes?.snagged || endRes.snagged),
    cinched: Boolean(lastRes?.cinched || endRes.cinched),
    drag,
  };
}

/**
 * Replay the level's exact reverse-generated solutionOrder via real free-end pulls
 * and assert every single layer unwinds with total length conservation until cleared!
 */
export function verifyLevelSolvableByPulling(level) {
  const board = createBoardState(level);
  const initialLayers = getRemainingLayers(board).length;
  let steps = 0;

  for (const targetLayerId of level.solutionOrder) {
    const layer = board.layerById[targetLayerId];
    if (!layer || layer.unwound) {
      return { ok: false, reason: `layer_${targetLayerId}_missing_or_already_unwound`, steps };
    }
    const top = getTopRemainingLayerForStrand(board, layer.strandId);
    if (!top || top.id !== targetLayerId) {
      return { ok: false, reason: `layer_${targetLayerId}_not_top_of_strand_${layer.strandId}`, steps };
    }
    if (isLayerBlocked(board, top)) {
      return { ok: false, reason: `layer_${targetLayerId}_still_blocked`, steps };
    }

    const beforeCount = getRemainingLayers(board).length;
    const pullDist = top.twoStage ? 115 : 88;
    const res = simulateStrandPull(board, top.strandId, pullDist);
    const afterCount = getRemainingLayers(board).length;

    if (!res.unwound || afterCount !== beforeCount - 1) {
      return { ok: false, reason: `pull_failed_layer_${targetLayerId}`, beforeCount, afterCount, steps };
    }
    if (!verifyLengthConservation(board)) {
      return { ok: false, reason: `length_conservation_violated_at_step_${steps}`, steps };
    }
    steps++;
  }

  const evalEnd = evaluateBoardState(board);
  return {
    ok: evalEnd.isCleared && steps === initialLayers,
    steps,
    initialLayers,
    remainingLayers: evalEnd.remainingLayers,
    lengthConserved: evalEnd.lengthConserved,
  };
}
