// Level 1 Hand-Holding Onboarding Auto-Demo & Idle Replay Engine (zero DOM deps)

import { clamp } from './geometry.js';
import {
  beginPull,
  updatePull,
  endPull,
  retractActivePull,
  getRecommendedNextPull,
  getRemainingLayers,
} from './unwind.js';

export const ONBOARD_CONFIG = {
  demoDurationMs: 2000,
  grabPhaseMs: 320,
  pullEndMs: 1650,
  extractPullDist: 38,
  previewPullDist: 54,
  idleReplayMs: 8000,
};

function easeInOutQuad(t) {
  const c = clamp(t, 0, 1);
  return c < 0.5 ? 2 * c * c : 1 - Math.pow(-2 * c + 2, 2) / 2;
}

export function isLevel1Onboarding(modeId, level) {
  return modeId === 'classic' && Boolean(level) && level.id === 1;
}

export function isLevel2Tip(modeId, level) {
  return modeId === 'classic' && Boolean(level) && level.id === 2;
}

export function createOnboardDemoState() {
  return {
    active: false,
    mode: 'extract', // 'extract' | 'preview'
    elapsedMs: 0,
    durationMs: ONBOARD_CONFIG.demoDurationMs,
    phase: 'idle', // 'idle' | 'approach' | 'pull' | 'complete'
    strandId: null,
    layerId: null,
    grabKind: 'free_end',
    from: null,
    dir: null,
    pullDist: ONBOARD_CONFIG.extractPullDist,
    fingerPos: null,
    fingerPressed: false,
    fingerAlpha: 0,
    visualProgress: 0,
    dragSession: null,
    didUnwind: false,
    idleMs: 0,
    replayCount: 0,
    openingDemoStarted: false,
    openingDemoCompleted: false,
  };
}

export function shouldBlockPlayerInput(demo) {
  return Boolean(demo && demo.active);
}

export function resetOnboardIdle(demo) {
  if (!demo) return;
  demo.idleMs = 0;
}

/**
 * Start a 2-second ghost-finger demo on the current recommended outermost layer.
 * - mode === 'extract': physically pulls & unwinds the layer via real unwind physics!
 * - mode === 'preview': visually demonstrates the exact drag motion without unwinding.
 */
export function startOnboardDemo(demo, board, options = {}) {
  if (!demo || !board) return { started: false, reason: 'missing_args' };
  const rec = getRecommendedNextPull(board);
  if (!rec) return { started: false, reason: 'no_pullable_layer' };

  const remainingCount = getRemainingLayers(board).length;
  const mode = options.mode || (remainingCount > 1 ? 'extract' : 'preview');
  const durationMs = options.durationMs || ONBOARD_CONFIG.demoDurationMs;

  if (demo.dragSession && !demo.didUnwind) {
    retractActivePull(board, demo.dragSession);
  }

  demo.active = true;
  demo.mode = mode;
  demo.elapsedMs = 0;
  demo.durationMs = durationMs;
  demo.phase = 'approach';
  demo.strandId = rec.strandId;
  demo.layerId = rec.layerId;
  demo.grabKind = rec.action === 'pull_bight' ? 'bight' : 'free_end';
  demo.from = { x: rec.from.x, y: rec.from.y };
  demo.dir = { x: rec.pullDirection.x, y: rec.pullDirection.y };
  demo.pullDist = mode === 'extract'
    ? ONBOARD_CONFIG.extractPullDist
    : ONBOARD_CONFIG.previewPullDist;
  demo.fingerPos = { x: rec.from.x, y: rec.from.y };
  demo.fingerPressed = false;
  demo.fingerAlpha = 0;
  demo.visualProgress = 0;
  demo.dragSession = null;
  demo.didUnwind = false;
  demo.idleMs = 0;

  if (options.isOpening) {
    demo.openingDemoStarted = true;
  }
  if (options.isReplay) {
    demo.replayCount += 1;
  }

  return {
    started: true,
    mode,
    strandId: rec.strandId,
    layerId: rec.layerId,
  };
}

/**
 * Cancel / skip an active demo cleanly, retracting any unfinished pull so length stays conserved.
 */
export function cancelOnboardDemo(demo, board) {
  if (!demo || !demo.active) return { cancelled: false };
  if (demo.dragSession && !demo.didUnwind && board) {
    retractActivePull(board, demo.dragSession);
  }
  demo.active = false;
  demo.phase = 'idle';
  demo.dragSession = null;
  demo.fingerPressed = false;
  demo.fingerAlpha = 0;
  demo.visualProgress = 0;
  demo.idleMs = 0;
  return { cancelled: true };
}

/**
 * Advance the ghost-finger demo by `dtMs` milliseconds.
 * Returns `{ active, finished, unwoundResult }` so the caller can settle animations/HUD.
 */
export function stepOnboardDemo(demo, board, dtMs) {
  if (!demo || !demo.active || !board) {
    return { active: false, finished: false, unwoundResult: null };
  }

  const safeDt = Math.max(0, dtMs);
  demo.elapsedMs += safeDt;

  const total = Math.max(400, demo.durationMs);
  const grabMs = Math.min(ONBOARD_CONFIG.grabPhaseMs, total * 0.2);
  const pullEndMs = Math.min(ONBOARD_CONFIG.pullEndMs, total * 0.84);
  let unwoundResult = null;

  if (demo.elapsedMs < grabMs) {
    // Phase 1: Approach & pinch down on the glowing free end
    demo.phase = 'approach';
    const t = clamp(demo.elapsedMs / Math.max(1, grabMs), 0, 1);
    demo.fingerAlpha = clamp(t / 0.55, 0, 1);
    demo.fingerPressed = t >= 0.55;
    demo.fingerPos = { x: demo.from.x, y: demo.from.y };
    demo.visualProgress = 0;
  } else if (demo.elapsedMs < pullEndMs) {
    // Phase 2: Smooth pull along outward arrow direction
    demo.phase = 'pull';
    demo.fingerAlpha = 1;
    demo.fingerPressed = !demo.didUnwind;
    const t = clamp((demo.elapsedMs - grabMs) / Math.max(1, pullEndMs - grabMs), 0, 1);
    const eased = easeInOutQuad(t);
    const travel = demo.pullDist * eased;
    const px = demo.from.x + demo.dir.x * travel;
    const py = demo.from.y + demo.dir.y * travel;
    demo.fingerPos = { x: px, y: py };

    if (demo.mode === 'extract') {
      if (!demo.dragSession && !demo.didUnwind) {
        demo.dragSession = beginPull(board, demo.strandId, demo.from.x, demo.from.y, demo.grabKind);
      }
      if (demo.dragSession && !demo.didUnwind) {
        const res = updatePull(board, demo.dragSession, px, py);
        demo.visualProgress = demo.dragSession.completeRatio || res.progress || eased;
        if (res.event === 'unwound' || res.event === 'half_unwound') {
          demo.didUnwind = true;
          demo.fingerPressed = false;
          demo.visualProgress = 1;
          unwoundResult = res;
        }
      }
    } else {
      demo.visualProgress = clamp(eased, 0, 1);
    }
  } else {
    // Phase 3: Finalize extract (if not already auto-completed) & fade out ghost finger
    demo.phase = 'complete';
    if (demo.mode === 'extract' && demo.dragSession && !demo.didUnwind) {
      const endX = demo.from.x + demo.dir.x * demo.pullDist;
      const endY = demo.from.y + demo.dir.y * demo.pullDist;
      const pushRes = updatePull(board, demo.dragSession, endX, endY);
      if (pushRes.event === 'unwound' || pushRes.event === 'half_unwound') {
        demo.didUnwind = true;
        unwoundResult = pushRes;
      } else {
        const endRes = endPull(board, demo.dragSession);
        if (endRes.event === 'unwound' || endRes.event === 'half_unwound') {
          demo.didUnwind = true;
          unwoundResult = endRes;
        }
      }
      demo.visualProgress = 1;
    }
    demo.fingerPressed = false;
    const fadeT = clamp((demo.elapsedMs - pullEndMs) / Math.max(1, total - pullEndMs), 0, 1);
    demo.fingerAlpha = clamp(1 - fadeT, 0, 1);
    demo.fingerPos = {
      x: demo.from.x + demo.dir.x * demo.pullDist,
      y: demo.from.y + demo.dir.y * demo.pullDist,
    };
  }

  if (demo.elapsedMs >= total) {
    demo.active = false;
    demo.phase = 'idle';
    demo.dragSession = null;
    demo.fingerPressed = false;
    demo.fingerAlpha = 0;
    if (demo.openingDemoStarted && !demo.openingDemoCompleted) {
      demo.openingDemoCompleted = true;
    }
    return { active: false, finished: true, unwoundResult };
  }

  return { active: true, finished: false, unwoundResult };
}

/**
 * Track idle time on Level 1; after 8s of no effective player action, auto-replays a demo!
 */
export function tickOnboardIdle(demo, board, dtMs, { enabled = false, isDragging = false } = {}) {
  if (!demo || !enabled || !board || demo.active || isDragging) {
    return { triggered: false };
  }
  const remaining = getRemainingLayers(board).length;
  if (remaining <= 0) return { triggered: false };

  demo.idleMs += Math.max(0, dtMs);
  if (demo.idleMs >= ONBOARD_CONFIG.idleReplayMs) {
    demo.idleMs = 0;
    const mode = remaining > 1 ? 'extract' : 'preview';
    const res = startOnboardDemo(demo, board, { mode, isReplay: true });
    return { triggered: res.started, mode };
  }
  return { triggered: false };
}
