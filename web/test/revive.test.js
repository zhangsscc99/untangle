import test from 'node:test';
import assert from 'node:assert/strict';
import { REVIVE_CONFIG, REWARD_GATE_MODES } from '../src/constants.js';
import { generateLevel } from '../src/levels.js';
import { createModeSession, applyMoveResult, tickModeTimer } from '../src/modes.js';
import { createMemoryStorage, loadSave } from '../src/storage.js';
import {
  getDailyReviveStatus,
  consumeFreeRevive,
  createRewardGate,
  beginRevive,
  finalizeRewardGateRevive,
} from '../src/revive.js';

function makeFailedStepSession(levelId = 4) {
  const lv = generateLevel(levelId);
  const sess = createModeSession('classic', lv);
  sess.moves = sess.moveLimit - 1;
  applyMoveResult(sess, {
    crossingsBefore: 6,
    crossingsAfter: 4,
    tightening: { tightened: false, deadKnot: false, penaltyMoves: 0, timePenaltySec: 0, tension: 0.3, knotState: 'loose' },
  });
  assert.equal(sess.status, 'failed');
  assert.equal(sess.failReason, 'out_of_moves');
  return sess;
}

test('daily free revive quota: starts at N/day, decrements cleanly, persists across reload', () => {
  const mem = createMemoryStorage();
  let save = loadSave(mem);
  const day = '2026-12-15';

  let st = getDailyReviveStatus(save, day);
  assert.equal(st.dailyQuota, REVIVE_CONFIG.dailyFreeQuota);
  assert.equal(st.usedFree, 0);
  assert.equal(st.remainingFree, REVIVE_CONFIG.dailyFreeQuota);

  for (let i = 1; i <= REVIVE_CONFIG.dailyFreeQuota; i++) {
    const res = consumeFreeRevive(save, day, mem);
    assert.equal(res.ok, true);
    assert.equal(res.source, 'free');
    save = res.save;
    assert.equal(res.status.usedFree, i);
    assert.equal(res.status.remainingFree, REVIVE_CONFIG.dailyFreeQuota - i);
  }

  // Next free consume fails because quota is exhausted
  const exhausted = consumeFreeRevive(save, day, mem);
  assert.equal(exhausted.ok, false);
  assert.equal(exhausted.reason, 'quota_exhausted');

  // Persisted across storage reload on same calendar day
  const reloaded = loadSave(mem);
  const reloadedStatus = getDailyReviveStatus(reloaded, day);
  assert.equal(reloadedStatus.remainingFree, 0);
  assert.equal(reloadedStatus.usedFree, REVIVE_CONFIG.dailyFreeQuota);
});

test('daily revive quota resets automatically across YYYY-MM-DD calendar day rollover', () => {
  const mem = createMemoryStorage();
  let save = loadSave(mem);
  const day1 = '2026-12-15';
  const day2 = '2026-12-16';

  // Exhaust all free revives on day1
  for (let i = 0; i < REVIVE_CONFIG.dailyFreeQuota; i++) {
    save = consumeFreeRevive(save, day1, mem).save;
  }
  assert.equal(getDailyReviveStatus(save, day1).remainingFree, 0);

  // Next natural calendar day -> quota automatically resets!
  const rolled = getDailyReviveStatus(save, day2);
  assert.equal(rolled.rolledOver, true);
  assert.equal(rolled.usedFree, 0);
  assert.equal(rolled.remainingFree, REVIVE_CONFIG.dailyFreeQuota);

  // Consuming on day2 succeeds and updates stored dateKey to day2
  const spentDay2 = consumeFreeRevive(save, day2, mem);
  assert.equal(spentDay2.ok, true);
  assert.equal(spentDay2.save.dailyRevive.dateKey, day2);
  assert.equal(spentDay2.status.usedFree, 1);
  assert.equal(spentDay2.status.remainingFree, REVIVE_CONFIG.dailyFreeQuota - 1);
});

test('revive uses free quota first and ONLY routes to rewardGate after free quota is exhausted', () => {
  const mem = createMemoryStorage();
  let save = loadSave(mem);
  const day = '2026-12-15';
  const gate = createRewardGate({ mode: REWARD_GATE_MODES.PLACEHOLDER, countdownSec: 3 });

  // All N daily free revives bypass rewardGate completely
  for (let i = 0; i < REVIVE_CONFIG.dailyFreeQuota; i++) {
    const sess = makeFailedStepSession(4);
    const res = beginRevive({ session: sess, save, dateKey: day, rewardGate: gate, storage: mem });
    assert.equal(res.ok, true);
    assert.equal(res.action, 'revived_free');
    assert.equal(res.granted, true);
    assert.equal(res.usedRewardGate, false, 'free revive must NOT trigger rewardGate');
    assert.equal(gate.getState().status, 'idle', 'rewardGate must remain idle while free quota exists');
    assert.equal(sess.status, 'playing', 'session must immediately resume playing');
    assert.equal(sess.moves, 0, 'moves must refill to full par');
    save = res.save;
  }

  // (N + 1)th revive MUST open rewardGate and keep session failed until gate completes!
  const sessAfter = makeFailedStepSession(4);
  const gated = beginRevive({ session: sessAfter, save, dateKey: day, rewardGate: gate, storage: mem });
  assert.equal(gated.ok, true);
  assert.equal(gated.action, 'open_reward_gate');
  assert.equal(gated.granted, false, 'opening rewardGate must NOT immediately grant revive');
  assert.equal(gated.usedRewardGate, true);
  assert.equal(gate.getState().status, 'active');
  assert.equal(sessAfter.status, 'failed', 'session remains locked/failed until rewardGate completes');
});

test('rewardGate state machine: grants revive ONLY after countdown completes; mid-countdown does NOT grant', () => {
  const mem = createMemoryStorage();
  let save = loadSave(mem);
  const day = '2026-12-15';
  for (let i = 0; i < REVIVE_CONFIG.dailyFreeQuota; i++) {
    save = consumeFreeRevive(save, day, mem).save;
  }

  const gate = createRewardGate({ mode: REWARD_GATE_MODES.PLACEHOLDER, countdownSec: 3 });
  const l8 = generateLevel(8);
  const sess = createModeSession('classic', l8);
  tickModeTimer(sess, l8.timeLimitSec + 1);
  assert.equal(sess.status, 'failed');
  assert.equal(sess.failReason, 'timeout');

  // Open gate
  const open = beginRevive({ session: sess, save, dateKey: day, rewardGate: gate, storage: mem });
  assert.equal(open.action, 'open_reward_gate');
  assert.equal(gate.getState().status, 'active');

  // Tick 1.5s (not complete yet) -> finalize MUST refuse to grant!
  const mid = gate.tick(1.5);
  assert.equal(mid.completed, false);
  assert.equal(mid.granted, false);
  const premature = finalizeRewardGateRevive({ session: sess, save, dateKey: day, rewardGate: gate, storage: mem });
  assert.equal(premature.ok, false);
  assert.equal(premature.granted, false);
  assert.equal(sess.status, 'failed');

  // Tick remaining 1.6s -> completes -> finalize grants revive & restores timer/moves!
  const done = gate.tick(1.6);
  assert.equal(done.completed, true);
  assert.equal(done.granted, true);
  assert.equal(gate.getState().status, 'completed');

  const claimed = finalizeRewardGateRevive({ session: sess, save, dateKey: day, rewardGate: gate, storage: mem });
  assert.equal(claimed.ok, true);
  assert.equal(claimed.granted, true);
  assert.equal(claimed.action, 'revived_reward');
  assert.equal(sess.status, 'playing');
  assert.ok(sess.timeRemainingSec >= 20, 'timed revive must add time');
  assert.equal(claimed.quotaStatus.usedReward, 1);
  assert.equal(gate.getState().status, 'idle', 'gate resets to idle after claiming');
});

test('rewardGate state machine: cancel and timeout NEVER grant revive', () => {
  const mem = createMemoryStorage();
  let save = loadSave(mem);
  const day = '2026-12-15';
  for (let i = 0; i < REVIVE_CONFIG.dailyFreeQuota; i++) {
    save = consumeFreeRevive(save, day, mem).save;
  }

  // Case 1: User cancels mid-countdown -> NO revive granted
  const gate1 = createRewardGate({ mode: REWARD_GATE_MODES.PLACEHOLDER, countdownSec: 3 });
  const sess1 = makeFailedStepSession(4);
  beginRevive({ session: sess1, save, dateKey: day, rewardGate: gate1, storage: mem });
  gate1.tick(1.0);
  const cancelRes = gate1.cancel('user_cancelled');
  assert.equal(cancelRes.granted, false);
  assert.equal(cancelRes.status, 'cancelled');

  const claimAfterCancel = finalizeRewardGateRevive({ session: sess1, save, dateKey: day, rewardGate: gate1, storage: mem });
  assert.equal(claimAfterCancel.ok, false);
  assert.equal(claimAfterCancel.granted, false);
  assert.equal(sess1.status, 'failed', 'cancelled gate must leave session failed');

  // Case 2: Gate times out -> NO revive granted
  const gate2 = createRewardGate({ mode: REWARD_GATE_MODES.PLACEHOLDER, countdownSec: 3, timeoutSec: 10 });
  const sess2 = makeFailedStepSession(4);
  beginRevive({ session: sess2, save, dateKey: day, rewardGate: gate2, storage: mem });
  const timeoutRes = gate2.timeout('network_timeout');
  assert.equal(timeoutRes.granted, false);
  assert.equal(timeoutRes.status, 'timed_out');

  const claimAfterTimeout = finalizeRewardGateRevive({ session: sess2, save, dateKey: day, rewardGate: gate2, storage: mem });
  assert.equal(claimAfterTimeout.ok, false);
  assert.equal(claimAfterTimeout.granted, false);
  assert.equal(sess2.status, 'failed', 'timed-out gate must leave session failed');
});

test('rewardGate one-switch config (off / placeholder) and pluggable custom adapter interface', async () => {
  const mem = createMemoryStorage();
  let save = loadSave(mem);
  const day = '2026-12-15';
  for (let i = 0; i < REVIVE_CONFIG.dailyFreeQuota; i++) {
    save = consumeFreeRevive(save, day, mem).save;
  }

  // Mode = 'off' blocks post-quota revives cleanly
  const gate = createRewardGate({ mode: REWARD_GATE_MODES.OFF, countdownSec: 3 });
  const sess = makeFailedStepSession(4);
  const offRes = beginRevive({ session: sess, save, dateKey: day, rewardGate: gate, storage: mem });
  assert.equal(offRes.ok, false);
  assert.equal(offRes.action, 'blocked_gate_off');
  assert.equal(offRes.granted, false);
  assert.equal(sess.status, 'failed');

  // One-click switch to 'placeholder' enables placeholder gate immediately
  gate.setMode(REWARD_GATE_MODES.PLACEHOLDER);
  assert.equal(gate.getMode(), REWARD_GATE_MODES.PLACEHOLDER);
  const onRes = beginRevive({ session: sess, save, dateKey: day, rewardGate: gate, storage: mem });
  assert.equal(onRes.ok, true);
  assert.equal(onRes.action, 'open_reward_gate');

  // Pluggable async adapter contract (future Ad SDK hook)
  const mockAdGate = createRewardGate({
    mode: REWARD_GATE_MODES.PLACEHOLDER,
    adapter: {
      async requestReward(ctx) {
        return { granted: ctx.allow === true, status: ctx.allow ? 'completed' : 'cancelled' };
      },
    },
  });
  const adOk = await mockAdGate.requestReward({ allow: true });
  assert.equal(adOk.granted, true);
  assert.equal(mockAdGate.getState().status, 'completed');

  const adDeny = await mockAdGate.requestReward({ allow: false });
  assert.equal(adDeny.granted, false);
  assert.equal(mockAdGate.getState().status, 'cancelled');
});
