// Daily free revive quota (YYYY-MM-DD rollover) + pluggable rewardGate state machine (zero DOM deps)
// NOTE: Placeholder countdown gate only; NO real ad SDK is integrated in lane/web3.

import { REVIVE_CONFIG, REWARD_GATE_MODES } from './constants.js';
import { formatLocalDateKey } from './rng.js';
import { reviveSession } from './modes.js';
import { getDefaultStorage, persistSave } from './storage.js';

export { REWARD_GATE_MODES };

function normalizeDateKey(dateKey) {
  if (typeof dateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
    return dateKey;
  }
  return formatLocalDateKey();
}

function normalizeGateMode(mode) {
  return mode === REWARD_GATE_MODES.OFF
    ? REWARD_GATE_MODES.OFF
    : REWARD_GATE_MODES.PLACEHOLDER;
}

/**
 * Compute daily free revive quota status for a given YYYY-MM-DD calendar date.
 * Automatically detects natural-day rollover without mutating save.
 */
export function getDailyReviveStatus(
  save,
  dateKey = formatLocalDateKey(),
  dailyQuota = REVIVE_CONFIG.dailyFreeQuota
) {
  const today = normalizeDateKey(dateKey);
  const quota = Math.max(0, Math.floor(Number(dailyQuota) || 0));
  const rec = save && save.dailyRevive && typeof save.dailyRevive === 'object'
    ? save.dailyRevive
    : null;

  const rolledOver = !rec || rec.dateKey !== today;
  const usedFree = rolledOver ? 0 : Math.min(quota, Math.max(0, Math.floor(Number(rec.usedFree) || 0)));
  const usedReward = rolledOver ? 0 : Math.max(0, Math.floor(Number(rec.usedReward) || 0));

  return {
    dateKey: today,
    dailyQuota: quota,
    usedFree,
    remainingFree: Math.max(0, quota - usedFree),
    usedReward,
    rolledOver,
  };
}

/**
 * Consume 1 daily free revive if available; rolls over automatically on new YYYY-MM-DD date.
 */
export function consumeFreeRevive(
  save,
  dateKey = formatLocalDateKey(),
  storage = getDefaultStorage(),
  dailyQuota = REVIVE_CONFIG.dailyFreeQuota
) {
  const status = getDailyReviveStatus(save, dateKey, dailyQuota);
  if (status.remainingFree <= 0) {
    return {
      ok: false,
      reason: 'quota_exhausted',
      save,
      status,
    };
  }

  const nextUsedFree = status.usedFree + 1;
  const nextSave = {
    ...save,
    dailyRevive: {
      dateKey: status.dateKey,
      usedFree: nextUsedFree,
      usedReward: status.usedReward,
    },
  };
  persistSave(nextSave, storage);

  return {
    ok: true,
    source: 'free',
    save: nextSave,
    status: getDailyReviveStatus(nextSave, status.dateKey, dailyQuota),
  };
}

/**
 * Record a reward-gated revive completion for the current calendar day.
 */
export function recordRewardRevive(
  save,
  dateKey = formatLocalDateKey(),
  storage = getDefaultStorage(),
  dailyQuota = REVIVE_CONFIG.dailyFreeQuota
) {
  const status = getDailyReviveStatus(save, dateKey, dailyQuota);
  const nextSave = {
    ...save,
    dailyRevive: {
      dateKey: status.dateKey,
      usedFree: status.usedFree,
      usedReward: status.usedReward + 1,
    },
  };
  persistSave(nextSave, storage);

  return {
    ok: true,
    source: 'reward_gate',
    save: nextSave,
    status: getDailyReviveStatus(nextSave, status.dateKey, dailyQuota),
  };
}

/**
 * Pluggable rewardGate controller.
 *
 * Modes:
 * - 'off': disables post-quota revives (returns status='disabled', granted=false).
 * - 'placeholder': inline in-board countdown placeholder (NOT a real ad SDK).
 *
 * Future Ad SDK plug-in contract:
 * Pass `adapter: { requestReward(context) -> Promise<{ granted: boolean, status?: string, reason?: string }> }`
 * when ready to wire a real rewarded video provider.
 */
export function createRewardGate({
  mode = REVIVE_CONFIG.rewardGateDefaultMode,
  countdownSec = REVIVE_CONFIG.rewardGateCountdownSec,
  timeoutSec = REVIVE_CONFIG.rewardGateTimeoutSec,
  adapter = null,
} = {}) {
  let gateMode = normalizeGateMode(mode);
  const durationSec = Math.max(0.5, Number(countdownSec) || REVIVE_CONFIG.rewardGateCountdownSec);
  const maxTimeoutSec = Math.max(durationSec + 1, Number(timeoutSec) || REVIVE_CONFIG.rewardGateTimeoutSec);

  let status = 'idle'; // 'idle' | 'active' | 'completed' | 'cancelled' | 'timed_out' | 'disabled'
  let remainingSec = 0;
  let elapsedSec = 0;
  let reason = null;
  let activeContext = null;

  function getState() {
    return {
      mode: gateMode,
      status,
      durationSec,
      timeoutSec: maxTimeoutSec,
      remainingSec,
      elapsedSec,
      progress: status === 'completed'
        ? 1
        : status === 'active'
          ? Math.max(0, Math.min(1, 1 - remainingSec / durationSec))
          : 0,
      granted: status === 'completed',
      reason,
      activeContext,
      hasCustomAdapter: Boolean(adapter && typeof adapter.requestReward === 'function'),
    };
  }

  function setMode(nextMode) {
    gateMode = normalizeGateMode(nextMode);
    if (gateMode === REWARD_GATE_MODES.OFF && status === 'active') {
      status = 'cancelled';
      reason = 'mode_switched_off';
      remainingSec = 0;
    }
    return gateMode;
  }

  function getMode() {
    return gateMode;
  }

  function start(context = {}) {
    if (gateMode === REWARD_GATE_MODES.OFF) {
      status = 'disabled';
      remainingSec = 0;
      elapsedSec = 0;
      reason = 'gate_disabled';
      activeContext = null;
      return { ok: false, granted: false, status, reason };
    }
    if (status === 'active') {
      return { ok: false, granted: false, status, reason: 'already_active' };
    }
    status = 'active';
    remainingSec = durationSec;
    elapsedSec = 0;
    reason = null;
    activeContext = { ...context };
    return {
      ok: true,
      granted: false,
      status,
      remainingSec,
      durationSec,
    };
  }

  function tick(dtSec) {
    if (status !== 'active') {
      return {
        status,
        completed: status === 'completed',
        granted: status === 'completed',
        remainingSec,
      };
    }
    const safeDt = Math.max(0, Number(dtSec) || 0);
    elapsedSec += safeDt;
    remainingSec = Math.max(0, remainingSec - safeDt);

    if (remainingSec <= 0) {
      status = 'completed';
      reason = 'placeholder_completed';
      return {
        status,
        completed: true,
        granted: true,
        remainingSec: 0,
      };
    }

    if (elapsedSec >= maxTimeoutSec) {
      status = 'timed_out';
      remainingSec = 0;
      reason = 'gate_timeout';
      return {
        status,
        completed: false,
        granted: false,
        remainingSec: 0,
      };
    }

    return {
      status,
      completed: false,
      granted: false,
      remainingSec,
    };
  }

  function cancel(cancelReason = 'user_cancelled') {
    if (status === 'active' || status === 'completed') {
      status = 'cancelled';
      remainingSec = 0;
      reason = cancelReason;
    }
    return { ok: false, granted: false, status, reason };
  }

  function timeout(timeoutReason = 'gate_timeout') {
    if (status === 'active') {
      status = 'timed_out';
      remainingSec = 0;
      reason = timeoutReason;
    }
    return { ok: false, granted: false, status, reason };
  }

  function reset() {
    status = 'idle';
    remainingSec = 0;
    elapsedSec = 0;
    reason = null;
    activeContext = null;
  }

  /**
   * Async adapter entry point for pluggable external providers (future Ad SDKs).
   * In placeholder mode with no custom adapter, starts the inline countdown state machine.
   */
  async function requestReward(context = {}) {
    if (gateMode === REWARD_GATE_MODES.OFF) {
      status = 'disabled';
      reason = 'gate_disabled';
      return { granted: false, status: 'disabled', reason };
    }
    if (adapter && typeof adapter.requestReward === 'function') {
      status = 'active';
      activeContext = { ...context };
      try {
        const res = await adapter.requestReward(context);
        if (res && res.granted) {
          status = 'completed';
          reason = res.reason || 'adapter_completed';
          return { granted: true, status: 'completed', reason };
        }
        status = res && res.status === 'timed_out' ? 'timed_out' : 'cancelled';
        reason = (res && res.reason) || 'adapter_not_granted';
        return { granted: false, status, reason };
      } catch {
        status = 'timed_out';
        reason = 'adapter_error';
        return { granted: false, status, reason };
      }
    }
    const started = start(context);
    return { granted: false, status: started.status, reason: started.reason || 'pending_countdown' };
  }

  return {
    getMode,
    setMode,
    getState,
    start,
    tick,
    cancel,
    timeout,
    reset,
    requestReward,
  };
}

/**
 * Orchestrate a revive request from a failed session:
 * 1. If daily free quota > 0 -> consume 1 free revive and immediately revive session (rewardGate untouched).
 * 2. If daily free quota == 0 -> route into pluggable rewardGate ('off' blocks, 'placeholder' opens countdown).
 */
export function beginRevive({
  session,
  save,
  dateKey = formatLocalDateKey(),
  rewardGate = null,
  storage = getDefaultStorage(),
  dailyQuota = REVIVE_CONFIG.dailyFreeQuota,
}) {
  if (!session || session.status !== 'failed') {
    return {
      ok: false,
      action: 'none',
      granted: false,
      usedRewardGate: false,
      reason: 'not_failed',
      save,
      quotaStatus: getDailyReviveStatus(save, dateKey, dailyQuota),
    };
  }

  const quotaStatus = getDailyReviveStatus(save, dateKey, dailyQuota);
  if (quotaStatus.remainingFree > 0) {
    const spent = consumeFreeRevive(save, dateKey, storage, dailyQuota);
    if (spent.ok) {
      const revived = reviveSession(session);
      return {
        ok: true,
        action: 'revived_free',
        granted: true,
        usedRewardGate: false,
        reviveEffect: revived,
        save: spent.save,
        quotaStatus: spent.status,
      };
    }
  }

  // Free quota exhausted -> must pass through pluggable rewardGate
  if (!rewardGate || rewardGate.getMode() === REWARD_GATE_MODES.OFF) {
    return {
      ok: false,
      action: 'blocked_gate_off',
      granted: false,
      usedRewardGate: false,
      reason: 'gate_disabled',
      save,
      quotaStatus,
    };
  }

  const started = rewardGate.start({
    modeId: session.modeId,
    levelId: session.level ? session.level.id : null,
    failReason: session.failReason,
  });

  return {
    ok: started.ok,
    action: started.ok ? 'open_reward_gate' : 'gate_start_failed',
    granted: false,
    usedRewardGate: true,
    gateState: rewardGate.getState(),
    reason: started.reason || null,
    save,
    quotaStatus,
  };
}

/**
 * Grant revive ONLY when rewardGate reached 'completed'.
 * Cancelled, timed-out, active, idle, or disabled states NEVER grant revive.
 */
export function finalizeRewardGateRevive({
  session,
  save,
  dateKey = formatLocalDateKey(),
  rewardGate,
  storage = getDefaultStorage(),
  dailyQuota = REVIVE_CONFIG.dailyFreeQuota,
}) {
  if (!session || session.status !== 'failed') {
    return {
      ok: false,
      granted: false,
      reason: 'not_failed',
      save,
      quotaStatus: getDailyReviveStatus(save, dateKey, dailyQuota),
    };
  }

  const gateState = rewardGate ? rewardGate.getState() : null;
  if (!gateState || gateState.status !== 'completed') {
    return {
      ok: false,
      granted: false,
      reason: gateState ? gateState.status : 'no_gate',
      save,
      quotaStatus: getDailyReviveStatus(save, dateKey, dailyQuota),
    };
  }

  const recorded = recordRewardRevive(save, dateKey, storage, dailyQuota);
  const revived = reviveSession(session);
  rewardGate.reset();

  return {
    ok: true,
    action: 'revived_reward',
    granted: true,
    reviveEffect: revived,
    save: recorded.save,
    quotaStatus: recorded.status,
  };
}
