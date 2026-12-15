// Main game controller, multi-mode orchestrator & tactile UI wiring (zero external deps)

import {
  BOARD_W,
  BOARD_H,
  THEMES,
  PALETTES,
  CHAPTERS,
  MECHANIC_INFO,
  GAME_MODES,
  ACHIEVEMENTS,
  HINT_CONFIG,
  REVIVE_CONFIG,
  REWARD_GATE_MODES,
} from './constants.js';
import { formatLocalDateKey } from './rng.js';
import { findCrossings, evaluateBoardTopology } from './geometry.js';
import {
  cloneRopes,
  dragRopeNode,
  settleRope,
  hitTestRopes,
  hitTestPegCaps,
  canFlipBightOverPeg,
  flipBightOverPeg,
  isNodeGrabbable,
  evaluateMoveTightening,
} from './physics.js';
import {
  TOTAL_LEVELS,
  LEVEL_SPECS,
  BOSS_SPECS,
  PAR_SPECS,
  generateLevel,
  generateDailyLevel,
  generateBossLevel,
  generateParLevel,
  generateTimeRushLevel,
  generateZenLevel,
} from './levels.js';
import {
  createModeSession,
  canUseHint,
  consumeHint,
  tickModeTimer,
  applyMoveResult,
  evaluateModeClear,
} from './modes.js';
import {
  loadSave,
  getTotalStars,
  getClearedCount,
  getBossDefeatedCount,
  getUnlockedAchievements,
  isPaletteUnlocked,
  recordLevelClear,
  recordParClear,
  recordTimeRushEnd,
  recordBossDefeat,
  recordZenClear,
  recordDailyClear,
  recordLevelRetryOrFail,
  updatePreferences,
} from './storage.js';
import {
  createRewardGate,
  getDailyReviveStatus,
  beginRevive,
  finalizeRewardGateRevive,
} from './revive.js';
import { SoundEngine } from './audio.js';
import { BoardRenderer } from './renderer.js';

const $ = (id) => document.getElementById(id);

const dom = {
  app: $('app'),
  boardStage: document.querySelector('.board-stage'),
  boardFrame: $('board-frame'),
  canvas: $('game-canvas'),
  levelBadge: $('level-badge'),
  levelName: $('level-name'),
  btnLevels: $('btn-levels'),
  btnTheme: $('btn-theme'),
  themeIcon: $('theme-icon'),
  themeLabel: $('theme-label'),
  btnPalette: $('btn-palette'),
  btnSound: $('btn-sound'),
  modeRibbon: $('mode-ribbon'),
  statCrossingsPill: $('stat-crossings-pill'),
  crossingCount: $('crossing-count'),
  statWrapsPill: $('stat-wraps-pill'),
  wrapsCount: $('wraps-count'),
  statSelfPill: $('stat-self-pill'),
  selfCount: $('self-count'),
  statMovesPill: $('stat-moves-pill'),
  movesLabel: $('moves-label'),
  movesCount: $('moves-count'),
  timerPill: $('timer-pill'),
  timerCount: $('timer-count'),
  scorePill: $('score-pill'),
  scoreCount: $('score-count'),
  knotPill: $('knot-pill'),
  knotLabel: $('knot-label'),
  comboPill: $('combo-pill'),
  comboCount: $('combo-count'),
  streakPill: $('streak-pill'),
  streakCount: $('streak-count'),
  nearWinBanner: $('near-win-banner'),
  bossBar: $('boss-bar'),
  bossBarTitle: $('boss-bar-title'),
  bossPhaseTag: $('boss-phase-tag'),
  bossHpFill: $('boss-hp-fill'),
  zenBar: $('zen-bar'),
  mechanicTip: $('mechanic-tip'),
  mechanicTipTag: $('mechanic-tip-tag'),
  mechanicTipText: $('mechanic-tip-text'),
  boardToast: $('board-toast'),
  winOverlay: $('win-overlay'),
  winEyebrow: $('win-eyebrow'),
  winTitle: $('win-title'),
  winStars: $('win-stars'),
  winM1Label: $('win-m1-label'),
  winM2Label: $('win-m2-label'),
  winM3Label: $('win-m3-label'),
  winMoves: $('win-moves'),
  winTime: $('win-time'),
  winStreak: $('win-streak'),
  winUnlockBanner: $('win-unlock-banner'),
  btnWinRetry: $('btn-win-retry'),
  btnWinNext: $('btn-win-next'),
  failOverlay: $('fail-overlay'),
  failEyebrow: $('fail-eyebrow'),
  failTitle: $('fail-title'),
  failDesc: $('fail-desc'),
  failRushMetrics: $('fail-rush-metrics'),
  failRushScore: $('fail-rush-score'),
  failRushStages: $('fail-rush-stages'),
  failRushBest: $('fail-rush-best'),
  failReviveMeta: $('fail-revive-meta'),
  btnFailRetry: $('btn-fail-retry'),
  btnFailRevive: $('btn-fail-revive'),
  rewardGateOverlay: $('reward-gate-overlay'),
  gateTitle: $('gate-title'),
  gateCountdown: $('gate-countdown'),
  gateProgressFill: $('gate-progress-fill'),
  gateNote: $('gate-note'),
  btnGateCancel: $('btn-gate-cancel'),
  btnGateClaim: $('btn-gate-claim'),
  gateModePlaceholder: $('gate-mode-placeholder'),
  gateModeOff: $('gate-mode-off'),
  btnRestart: $('btn-restart'),
  btnHint: $('btn-hint'),
  hintBtnLabel: $('hint-btn-label'),
  btnAchievements: $('btn-achievements'),
  achBtnLabel: $('ach-btn-label'),
  btnNextQuick: $('btn-next-quick'),
  nextBtnLabel: $('next-btn-label'),
  levelsModal: $('levels-modal'),
  btnCloseLevels: $('btn-close-levels'),
  hubTabs: $('hub-tabs'),
  progressSummary: $('progress-summary'),
  dailyCardTitle: $('daily-card-title'),
  dailyCardMeta: $('daily-card-meta'),
  btnPlayDaily: $('btn-play-daily'),
  chaptersList: $('chapters-list'),
  paletteModal: $('palette-modal'),
  btnClosePalette: $('btn-close-palette'),
  paletteStarsInfo: $('palette-stars-info'),
  pickEarbud: $('pick-earbud'),
  pickYarn: $('pick-yarn'),
  paletteGrid: $('palette-grid'),
  achievementsModal: $('achievements-modal'),
  btnCloseAch: $('btn-close-ach'),
  achSummary: $('ach-summary'),
  achievementsGrid: $('achievements-grid'),
};

let save = loadSave();
const sound = new SoundEngine(save.soundEnabled);
const renderer = new BoardRenderer(dom.canvas);
let rewardGate = createRewardGate({
  mode: save.rewardGateMode || REVIVE_CONFIG.rewardGateDefaultMode,
  countdownSec: REVIVE_CONFIG.rewardGateCountdownSec,
  timeoutSec: REVIVE_CONFIG.rewardGateTimeoutSec,
});

const state = {
  modeId: 'classic',
  session: null,
  level: null,
  ropes: [],
  crossings: [],
  topology: null,
  lastBlockedByOver: false,
  lastBlockToastMs: 0,
  bootLoadMs: 0,
  startTimeMs: 0,
  activeDrag: null,
  hasInteracted: false,
  hintMove: null,
  hintUntilMs: 0,
  toastTimer: null,
  lastFrameMs: performance.now(),
  lastUrgentSec: -1,
  hubTab: 'classic',
  zenTier: 'flow',
  zenStage: 1,
  parStageId: 1,
  bossId: 1,
  rushTimeOverride: null,
  classicTimeOverride: null,
  dateOverride: null,
  rushRunCounter: 1,
};

function getCurrentDateKey() {
  return state.dateOverride || formatLocalDateKey();
}

function isBoardLocked() {
  if (!state.session) return false;
  if (state.session.status === 'failed') return true;
  const gs = rewardGate.getState();
  return gs.status === 'active' || gs.status === 'completed';
}

function getCurrentPalette() {
  return PALETTES.find((p) => p.id === save.palette) || PALETTES[0];
}

function applyThemeAndPaletteUI() {
  const palette = getCurrentPalette();
  const theme = THEMES[save.theme] || THEMES.earbud;
  document.body.classList.toggle('theme-dark', Boolean(palette.isDark));
  dom.themeIcon.dataset.theme = theme.id;
  dom.themeLabel.textContent = theme.name;
  dom.btnSound.setAttribute('aria-pressed', String(save.soundEnabled));
  dom.pickEarbud.classList.toggle('active', save.theme === 'earbud');
  dom.pickYarn.classList.toggle('active', save.theme === 'yarn');
  const gMode = rewardGate.getMode();
  if (dom.gateModePlaceholder && dom.gateModeOff) {
    dom.gateModePlaceholder.classList.toggle('active', gMode === REWARD_GATE_MODES.PLACEHOLDER);
    dom.gateModeOff.classList.toggle('active', gMode === REWARD_GATE_MODES.OFF);
  }
}

function showBoardToast(message, durationMs = 1850) {
  dom.boardToast.textContent = message;
  dom.boardToast.classList.remove('hidden');
  if (state.toastTimer) clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => {
    dom.boardToast.classList.add('hidden');
  }, durationMs);
}

function updateModeRibbonUI() {
  dom.app.dataset.mode = state.modeId;
  const tabs = dom.modeRibbon.querySelectorAll('.mode-tab');
  tabs.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.mode === state.modeId);
  });

  // Toggle mode-specific header strips
  dom.bossBar.classList.toggle('hidden', state.modeId !== 'boss');
  dom.zenBar.classList.toggle('hidden', state.modeId !== 'zen');
  if (state.modeId === 'zen') {
    dom.zenBar.querySelectorAll('.zen-chip').forEach((c) => {
      c.classList.toggle('active', c.dataset.zenTier === state.zenTier);
    });
  }
}

function updateNearWinBanner() {
  const topo = state.topology;
  const c = state.crossings.length;
  const wraps = topo ? topo.pegWrapCount : 0;
  const selfs = topo ? topo.selfLoopCount : 0;
  const initC = state.level ? state.level.initialCrossings : 0;
  const status = state.session ? state.session.status : 'playing';
  if (status !== 'playing' || (topo ? topo.isUntangled : c === 0)) {
    dom.nearWinBanner.classList.add('hidden');
    return;
  }
  if (c === 0 && wraps > 0) {
    dom.nearWinBanner.textContent = `🔩 交叉已清！点击发光钉顶翻出 ${wraps} 处绕钉`;
    dom.nearWinBanner.classList.remove('hidden');
  } else if (c === 0 && selfs > 0) {
    dom.nearWinBanner.textContent = `🪢 交叉已清！抽散 ${selfs} 处自环即可过关`;
    dom.nearWinBanner.classList.remove('hidden');
  } else if (c === 1) {
    dom.nearWinBanner.textContent = wraps > 0 ? '🔥 还差 1 处交叉与绕钉！' : '🔥 只差最后 1 处交叉！';
    dom.nearWinBanner.classList.remove('hidden');
  } else if (c === 2 && state.hasInteracted) {
    dom.nearWinBanner.textContent = '✨ 还差 2 处交叉！';
    dom.nearWinBanner.classList.remove('hidden');
  } else if (c === 3 && initC >= 12 && state.hasInteracted) {
    dom.nearWinBanner.textContent = '快解开了！还差 3 处交叉';
    dom.nearWinBanner.classList.remove('hidden');
  } else {
    dom.nearWinBanner.classList.add('hidden');
  }
}

function updateMechanicTip() {
  const lv = state.level;
  if (state.modeId !== 'classic' || !lv || !lv.newMechanic || state.hasInteracted) {
    dom.mechanicTip.classList.add('hidden');
    return;
  }
  const info = MECHANIC_INFO[lv.newMechanic];
  if (!info) {
    dom.mechanicTip.classList.add('hidden');
    return;
  }
  dom.mechanicTipTag.textContent = lv.id === 1 ? '教学' : `新机制 · ${info.label}`;
  dom.mechanicTipText.textContent = info.tip;
  dom.mechanicTip.classList.remove('hidden');
}

function updateHintButtonUI(nowMs = performance.now()) {
  const sess = state.session;
  if (!sess) return;
  const check = canUseHint(sess, nowMs);
  if (sess.modeId === 'zen' || sess.isTutorial) {
    dom.hintBtnLabel.textContent = '提示(免费)';
    dom.btnHint.disabled = sess.status !== 'playing';
    dom.btnHint.classList.remove('cooldown');
  } else if (sess.hintsRemaining <= 0) {
    dom.hintBtnLabel.textContent = '提示(0)';
    dom.btnHint.disabled = true;
    dom.btnHint.classList.add('cooldown');
  } else if (check.reason === 'cooldown') {
    dom.hintBtnLabel.textContent = `冷却 ${check.cooldownSec}s`;
    dom.btnHint.disabled = true;
    dom.btnHint.classList.add('cooldown');
  } else {
    dom.hintBtnLabel.textContent = `提示(${sess.hintsRemaining})`;
    dom.btnHint.disabled = sess.status !== 'playing';
    dom.btnHint.classList.remove('cooldown');
  }
}

function updateBossBarUI() {
  if (state.modeId !== 'boss' || !state.session || !state.level) return;
  const sess = state.session;
  const remainingLocks = state.topology ? state.topology.totalLocks : state.crossings.length;
  const pct = Math.max(0, Math.min(100, (remainingLocks / Math.max(1, sess.bossMaxHp)) * 100));
  dom.bossBarTitle.textContent = `👑 Boss ${state.bossId} · ${state.level.name}`;
  const phaseNames = { 1: '阶段 I · 盘结', 2: '阶段 II · 松动', 3: '阶段 III · 破核' };
  dom.bossPhaseTag.textContent = phaseNames[sess.bossPhase] || '阶段 I';
  dom.bossHpFill.style.width = `${pct.toFixed(1)}%`;
}

function updateStatusHUD(nowMs = performance.now()) {
  const lv = state.level;
  const sess = state.session;
  if (!lv || !sess) return;
  const topo = state.topology;
  const wraps = topo ? topo.pegWrapCount : 0;
  const selfs = topo ? topo.selfLoopCount : 0;

  dom.app.dataset.state = sess.status;
  dom.app.dataset.mode = state.modeId;
  dom.app.dataset.level = state.modeId === 'classic'
    ? String(lv.id)
    : `${state.modeId}:${lv.bossId || lv.parStageId || lv.rushStage || lv.zenStage || lv.dailyDate || 1}`;
  dom.app.dataset.crossings = String(state.crossings.length);
  dom.app.dataset.pegWraps = String(wraps);
  dom.app.dataset.selfLoops = String(selfs);
  dom.app.dataset.knotType = lv.knotType || 'alternating_braid';
  dom.app.dataset.knotState = sess.knotState;
  const locked = isBoardLocked();
  dom.app.dataset.boardLocked = String(locked);
  dom.boardFrame.classList.toggle('board-locked', locked);

  if (state.modeId === 'classic') {
    dom.levelBadge.textContent = `第 ${lv.id} 关`;
    dom.levelName.textContent = lv.knotTypeBadge ? `${lv.name} · ${lv.knotTypeBadge}` : lv.name;
  } else if (state.modeId === 'par_challenge') {
    dom.levelBadge.textContent = `限步 #${lv.parStageId}`;
    dom.levelName.textContent = `${lv.name} (Par ${lv.parMoves})`;
  } else if (state.modeId === 'time_rush') {
    dom.levelBadge.textContent = `冲刺 #${lv.rushStage}`;
    dom.levelName.textContent = `已破 ${sess.rushStagesCleared} 局`;
  } else if (state.modeId === 'boss') {
    dom.levelBadge.textContent = `Boss ${lv.bossId}`;
    dom.levelName.textContent = lv.name;
  } else if (state.modeId === 'zen') {
    dom.levelBadge.textContent = '禅意慢解';
    dom.levelName.textContent = lv.name.replace('禅意 · ', '');
  } else if (state.modeId === 'daily') {
    dom.levelBadge.textContent = '每日一关';
    dom.levelName.textContent = lv.dailyDate;
  }

  dom.crossingCount.textContent = String(state.crossings.length);
  dom.statCrossingsPill.classList.toggle('clear', state.crossings.length === 0);

  if (dom.statWrapsPill && dom.wrapsCount) {
    dom.wrapsCount.textContent = String(wraps);
    dom.statWrapsPill.classList.toggle('hidden', wraps === 0);
  }
  if (dom.statSelfPill && dom.selfCount) {
    dom.selfCount.textContent = String(selfs);
    dom.statSelfPill.classList.toggle('hidden', selfs === 0);
  }

  if (sess.moveLimit !== null) {
    const left = Math.max(0, sess.moveLimit - sess.moves);
    dom.movesLabel.textContent = '剩余';
    dom.movesCount.textContent = String(left);
    dom.statMovesPill.classList.toggle('warn', left <= 3 && left > 1);
    dom.statMovesPill.classList.toggle('danger', left <= 1);
  } else {
    dom.movesLabel.textContent = '步数';
    dom.movesCount.textContent = String(sess.moves);
    dom.statMovesPill.classList.remove('warn', 'danger');
  }

  // Timer pill (Timed Classic L8+ AND Timed Rush) & Score pill (Timed Rush only)
  if (sess.timeLimitSec !== null && sess.timeRemainingSec !== null) {
    dom.timerPill.classList.remove('hidden');
    const sec = Math.max(0, sess.timeRemainingSec || 0);
    dom.timerCount.textContent = `${sec.toFixed(1)}s`;
    dom.timerPill.classList.toggle('urgent', sec <= 10 && sec > 0);
  } else {
    dom.timerPill.classList.add('hidden');
  }
  if (state.modeId === 'time_rush') {
    dom.scorePill.classList.remove('hidden');
    dom.scoreCount.textContent = String(sess.score || 0);
  } else {
    dom.scorePill.classList.add('hidden');
  }

  // Knot tension / dead-knot indicator (shown on formal levels L4+ and challenge modes)
  const showKnotPill = !sess.isTutorial && state.crossings.length > 0 && state.modeId !== 'time_rush' && sess.timeLimitSec === null;
  dom.knotPill.classList.toggle('hidden', !showKnotPill);
  if (showKnotPill) {
    dom.knotPill.classList.remove('tangled', 'dead_knot');
    if (sess.knotState === 'dead_knot') {
      dom.knotPill.classList.add('dead_knot');
      dom.knotLabel.textContent = '死结收紧!';
    } else if (sess.knotState === 'tightened' || sess.knotState === 'tangled') {
      dom.knotPill.classList.add('tangled');
      dom.knotLabel.textContent = '缠结紧绷';
    } else {
      dom.knotLabel.textContent = '线团松动';
    }
  }

  // Combo pill
  if (sess.combo >= 2) {
    dom.comboCount.textContent = `⚡x${sess.combo}`;
    dom.comboPill.classList.remove('hidden');
  } else {
    dom.comboPill.classList.add('hidden');
  }

  // Streak pill (hide when timer & score are both shown to keep bar tidy)
  if ((save.currentStreak || 0) >= 2 && state.modeId !== 'time_rush') {
    dom.streakCount.textContent = `${save.currentStreak}连`;
    dom.streakPill.classList.remove('hidden');
  } else {
    dom.streakPill.classList.add('hidden');
  }

  // Achievements badge count
  const achCount = getUnlockedAchievements(save).length;
  dom.achBtnLabel.textContent = `徽章 ${achCount}/${ACHIEVEMENTS.length}`;

  // Next quick button logic per mode
  let canGoNext = false;
  if (state.modeId === 'classic') {
    canGoNext = lv.id < TOTAL_LEVELS && (sess.status === 'won' || lv.id < save.unlockedLevel);
    dom.nextBtnLabel.textContent = '下一关';
  } else if (state.modeId === 'par_challenge') {
    canGoNext = state.parStageId < PAR_SPECS.length;
    dom.nextBtnLabel.textContent = '下一题';
  } else if (state.modeId === 'boss') {
    canGoNext = state.bossId < BOSS_SPECS.length;
    dom.nextBtnLabel.textContent = '下个Boss';
  } else if (state.modeId === 'zen') {
    canGoNext = true;
    dom.nextBtnLabel.textContent = '换一结';
  } else {
    canGoNext = false;
    dom.nextBtnLabel.textContent = '下一关';
  }
  dom.btnNextQuick.disabled = !canGoNext;
  dom.btnNextQuick.classList.toggle('ready', sess.status === 'won' && canGoNext);

  updateBossBarUI();
  updateHintButtonUI(nowMs);
  updateNearWinBanner();
  updateMechanicTip();
}

function pulseCrossingStat() {
  dom.statCrossingsPill.classList.remove('bump');
  void dom.statCrossingsPill.offsetWidth;
  dom.statCrossingsPill.classList.add('bump');
  setTimeout(() => dom.statCrossingsPill.classList.remove('bump'), 190);
}

function getActiveGuideMove(nowMs) {
  if (!state.session || state.session.status !== 'playing') return null;
  if (state.hintMove && nowMs < state.hintUntilMs) {
    return state.hintMove;
  }
  // ONLY Level 1 tutorial shows minimalist single-finger gesture until first drag (no arrows/rings)!
  if (
    state.modeId === 'classic' &&
    state.level &&
    state.level.id === 1 &&
    !state.hasInteracted &&
    state.level.solutionMoves.length > 0
  ) {
    const first = state.level.solutionMoves[0];
    const rope = state.ropes.find((r) => r.id === first.ropeId);
    if (rope) {
      return {
        kind: 'tutorial_gesture',
        ropeId: first.ropeId,
        nodeIdx: first.nodeIdx,
        from: { ...rope.nodes[first.nodeIdx] },
        waypoints: first.waypoints,
      };
    }
  }
  return null;
}

function buildPegWrapRenderStatus(palette) {
  const lv = state.level;
  const topo = state.topology;
  if (!lv || !lv.pegs || lv.pegs.length === 0 || !topo || topo.pegWraps.length === 0) return null;
  const status = new Array(lv.pegs.length).fill(null);
  for (let i = 0; i < topo.pegWraps.length; i++) {
    const w = topo.pegWraps[i];
    const check = canFlipBightOverPeg(state.ropes, w.ropeId, w.pegIndex, lv.pegs);
    const rope = state.ropes.find((r) => r.id === w.ropeId);
    const ropeColor = rope ? palette.colors[rope.colorIndex % palette.colors.length] : '#E89B2D';
    const prev = status[w.pegIndex];
    if (!prev || (!prev.canFlip && check.ok)) {
      status[w.pegIndex] = {
        hasWrap: true,
        canFlip: check.ok,
        reason: check.ok ? null : check.reason,
        ropeId: w.ropeId,
        ropeColor,
      };
    }
  }
  return status;
}

function renderNow(nowMs = performance.now()) {
  if (!state.level || !state.session) return;
  const palette = getCurrentPalette();
  const lv = state.level;

  renderer.render({
    ropes: state.ropes,
    pegs: lv.pegs,
    crossings: state.crossings,
    selfCrossings: state.topology ? state.topology.selfCrossings : [],
    pegWrapStatus: buildPegWrapRenderStatus(palette),
    theme: save.theme,
    palette,
    activeDrag: state.activeDrag,
    guideMove: getActiveGuideMove(nowMs),
    showCrossingMarkers: false,
    isBoss: state.modeId === 'boss',
    highlightPegs: state.modeId === 'classic' && lv.newMechanic === 'peg' && !state.hasInteracted,
    highlightLocked: state.modeId === 'classic' && lv.newMechanic === 'locked_rope' && !state.hasInteracted,
    nowMs,
  });
}

function loadLevelInMode(modeId, levelObj, sessionOptions = {}, { syncUrl = false } = {}) {
  state.modeId = modeId;
  state.level = levelObj;
  state.ropes = cloneRopes(levelObj.initialRopes);
  state.topology = evaluateBoardTopology(state.ropes, levelObj.pegs);
  state.crossings = state.topology.crossings;
  state.lastBlockedByOver = false;
  state.session = createModeSession(modeId, levelObj, sessionOptions);
  state.startTimeMs = performance.now();
  state.activeDrag = null;
  state.hasInteracted = false;
  state.hintMove = null;
  state.hintUntilMs = 0;
  state.lastUrgentSec = -1;

  renderer.clearEffects();
  rewardGate.reset();
  dom.winOverlay.classList.add('hidden');
  dom.failOverlay.classList.add('hidden');
  dom.rewardGateOverlay.classList.add('hidden');
  dom.boardToast.classList.add('hidden');

  if (syncUrl && modeId === 'classic' && typeof window !== 'undefined' && window.history) {
    const url = new URL(window.location.href);
    if (url.searchParams.has('level')) {
      url.searchParams.set('level', String(levelObj.id));
      window.history.replaceState(null, '', url.toString());
    }
  }

  updateModeRibbonUI();
  updateStatusHUD();
  resizeBoard();
  renderNow();
}

function startCampaignLevel(levelId, options = {}) {
  const clamped = Math.max(1, Math.min(TOTAL_LEVELS, Math.floor(Number(levelId) || 1)));
  const lv = generateLevel(clamped);
  const sessOpts = {};
  if (lv.timeLimitSec !== null && state.classicTimeOverride !== null) {
    sessOpts.timeLimitSec = state.classicTimeOverride;
  }
  loadLevelInMode('classic', lv, sessOpts, options);
}

function startParChallenge(stageId = state.parStageId) {
  const clamped = Math.max(1, Math.min(PAR_SPECS.length, Math.floor(Number(stageId) || 1)));
  state.parStageId = clamped;
  const lv = generateParLevel(clamped);
  loadLevelInMode('par_challenge', lv);
}

function startTimeRush({ timeLimitSec = state.rushTimeOverride, carrySession = null } = {}) {
  if (carrySession) {
    const nextStage = carrySession.rushStagesCleared + 1;
    const lv = generateTimeRushLevel(nextStage, carrySession.rushRunSeed);
    loadLevelInMode('time_rush', lv, {
      timeLimitSec: carrySession.timeLimitSec,
      carryTimeSec: carrySession.timeRemainingSec,
      carryScore: carrySession.score,
      rushStagesCleared: carrySession.rushStagesCleared,
      runSeed: carrySession.rushRunSeed,
    });
  } else {
    state.rushRunCounter += 1;
    const runSeed = state.rushRunCounter;
    const lv = generateTimeRushLevel(1, runSeed);
    loadLevelInMode('time_rush', lv, {
      timeLimitSec: timeLimitSec || GAME_MODES.time_rush.defaultTimeSec,
      runSeed,
    });
  }
}

function startBossStage(bossId = state.bossId) {
  const clamped = Math.max(1, Math.min(BOSS_SPECS.length, Math.floor(Number(bossId) || 1)));
  state.bossId = clamped;
  const lv = generateBossLevel(clamped);
  loadLevelInMode('boss', lv);
  showBoardToast(`👑 Boss ${clamped}：${lv.name}（${lv.initialCrossings} 处立体交织）`, 2200);
}

function startZenMode(tier = state.zenTier, stageIndex = state.zenStage) {
  state.zenTier = tier;
  state.zenStage = stageIndex;
  const lv = generateZenLevel(tier, stageIndex);
  loadLevelInMode('zen', lv);
}

function startDailyChallenge() {
  const today = formatLocalDateKey();
  const lv = generateDailyLevel(today);
  loadLevelInMode('daily', lv);
}

function switchMode(modeId) {
  if (modeId === 'classic') {
    startCampaignLevel(save.currentLevel);
  } else if (modeId === 'par_challenge') {
    startParChallenge(state.parStageId);
  } else if (modeId === 'time_rush') {
    startTimeRush();
  } else if (modeId === 'boss') {
    startBossStage(state.bossId);
  } else if (modeId === 'zen') {
    startZenMode(state.zenTier, state.zenStage);
  } else if (modeId === 'daily') {
    startDailyChallenge();
  }
}

function restartCurrentLevel({ countAsPenalty = true } = {}) {
  if (!state.level || !state.session) return;
  if (countAsPenalty && state.session.status !== 'won' && state.hasInteracted && state.modeId === 'classic') {
    save = recordLevelRetryOrFail(save, state.level.id);
  }
  if (state.modeId === 'time_rush') {
    startTimeRush();
    return;
  }
  // Instant zero-alloc-wait reset (< 10ms)
  loadLevelInMode(state.modeId, state.level);
}

function updateFailReviveUI() {
  const sess = state.session;
  if (!sess) return;
  const quota = getDailyReviveStatus(save, getCurrentDateKey());
  const gateMode = rewardGate.getMode();
  const benefitLabel = sess.timeLimitSec !== null && sess.moveLimit !== null
    ? '回满步数并加时，保留当前盘面'
    : sess.timeLimitSec !== null
      ? `加时 +${sess.modeId === 'time_rush' ? REVIVE_CONFIG.rushTimeReviveBonusSec : REVIVE_CONFIG.classicTimeReviveBonusSec}s 并保留盘面`
      : '回满步数并保留当前盘面';

  if (quota.remainingFree > 0) {
    dom.failReviveMeta.textContent = `今日免费复活：剩余 ${quota.remainingFree}/${quota.dailyQuota} 次 · ${benefitLabel}`;
    dom.btnFailRevive.textContent = `免费复活 (${quota.remainingFree}/${quota.dailyQuota})`;
    dom.btnFailRevive.disabled = false;
  } else if (gateMode === REWARD_GATE_MODES.PLACEHOLDER) {
    dom.failReviveMeta.textContent = `今日免费复活已用完 (${quota.usedFree}/${quota.dailyQuota}) · 可经占位激励复活`;
    dom.btnFailRevive.textContent = '复活（激励占位）';
    dom.btnFailRevive.disabled = false;
  } else {
    dom.failReviveMeta.textContent = `今日免费复活已用完 (${quota.usedFree}/${quota.dailyQuota}) · 激励接口已关闭`;
    dom.btnFailRevive.textContent = '今日复活已用完';
    dom.btnFailRevive.disabled = true;
  }
}

function updateRewardGateUI() {
  const gs = rewardGate.getState();
  const pct = Math.round(gs.progress * 100);
  dom.gateProgressFill.style.width = `${pct}%`;

  if (gs.status === 'completed') {
    dom.gateTitle.textContent = '复活机会已就绪！';
    dom.gateCountdown.textContent = '完成 ✓';
    dom.btnGateClaim.textContent = '领取复活并继续';
    dom.btnGateClaim.disabled = false;
  } else {
    const secCeil = Math.max(1, Math.ceil(gs.remainingSec));
    dom.gateTitle.textContent = '正在准备复活机会';
    dom.gateCountdown.textContent = `${secCeil}s`;
    dom.btnGateClaim.textContent = `等待 ${secCeil}s…`;
    dom.btnGateClaim.disabled = true;
  }
}

function handleModeFailure(failReason) {
  const sess = state.session;
  if (!sess) return;
  sess.status = 'failed';
  sess.failReason = failReason;

  // Immediately drop any active pointer drag and lock board!
  state.activeDrag = null;
  dom.canvas.classList.remove('dragging');
  rewardGate.reset();
  dom.rewardGateOverlay.classList.add('hidden');

  if (state.modeId === 'classic') {
    save = recordLevelRetryOrFail(save, state.level.id);
  }
  sound.playBlocked();

  const remainingCrossings = state.crossings.length;

  if (failReason === 'timeout' && state.modeId === 'time_rush') {
    const res = recordTimeRushEnd(save, {
      totalScore: sess.score,
      stagesCleared: sess.rushStagesCleared,
      maxCombo: sess.maxCombo,
    });
    save = res.save;
    dom.failEyebrow.textContent = res.isNewHigh ? '🏆 新纪录 · 超时' : '⏱️ 超时 · 冲刺结束';
    dom.failTitle.textContent = `连破 ${sess.rushStagesCleared} 局线团！`;
    dom.failDesc.textContent = `还差 ${remainingCrossings} 处交叉 · 总得分 ${sess.score} · 最高连击 x${Math.max(1, sess.maxCombo)}`;
    dom.failRushScore.textContent = String(sess.score);
    dom.failRushStages.textContent = String(sess.rushStagesCleared);
    dom.failRushBest.textContent = String(save.timeRushBest.highScore);
    dom.failRushMetrics.classList.remove('hidden');
    dom.btnFailRetry.textContent = '再试一次（免费）';
  } else if (failReason === 'timeout') {
    dom.failEyebrow.textContent = '⏱️ 超时';
    dom.failTitle.textContent = '过关失败';
    dom.failDesc.textContent = `还差 ${remainingCrossings} 处交叉，倒计时已归零，盘面已锁定。`;
    dom.failRushMetrics.classList.add('hidden');
    dom.btnFailRetry.textContent = '再试一次（免费）';
  } else {
    dom.failEyebrow.textContent = state.modeId === 'par_challenge' ? '🎯 步数用完 · 超出 Par' : '步数用完';
    dom.failTitle.textContent = '过关失败';
    const penaltyNote = sess.penaltyMovesTotal > 0 ? `（含死结罚步 ${sess.penaltyMovesTotal} 次）` : '';
    dom.failDesc.textContent = `还差 ${remainingCrossings} 处交叉${penaltyNote}，盘面已锁定。`;
    dom.failRushMetrics.classList.add('hidden');
    dom.btnFailRetry.textContent = '再试一次（免费）';
  }

  updateFailReviveUI();
  updateStatusHUD();
  dom.failOverlay.classList.remove('hidden');
}

function handleReviveClick() {
  const sess = state.session;
  if (!sess || sess.status !== 'failed') return;

  const res = beginRevive({
    session: sess,
    save,
    dateKey: getCurrentDateKey(),
    rewardGate,
  });
  save = res.save;

  if (res.action === 'revived_free') {
    dom.failOverlay.classList.add('hidden');
    dom.rewardGateOverlay.classList.add('hidden');
    sound.playAchievement();
    const effect = res.reviveEffect;
    const msg = effect.movesRefilledTo && effect.timeAddedSec > 0
      ? `✨ 免费复活！步数回满 +${effect.timeAddedSec}s（保留盘面）`
      : effect.movesRefilledTo
        ? `✨ 免费复活！步数已回满（剩余免费 ${res.quotaStatus.remainingFree}/${res.quotaStatus.dailyQuota}）`
        : `✨ 免费复活！加时 +${effect.timeAddedSec}s（保留盘面）`;
    renderer.spawnFloatingText(BOARD_W * 0.5, BOARD_H * 0.42, '✨ 复活继续！', '#2CA58D');
    showBoardToast(msg, 2200);
    updateStatusHUD();
    renderNow();
  } else if (res.action === 'open_reward_gate') {
    dom.failOverlay.classList.add('hidden');
    updateRewardGateUI();
    dom.rewardGateOverlay.classList.remove('hidden');
    updateStatusHUD();
  } else if (res.action === 'blocked_gate_off') {
    sound.playBlocked();
    showBoardToast('今日免费复活已用完，激励占位已关闭');
    updateFailReviveUI();
  }
}

function handleGateCancel() {
  rewardGate.cancel('user_cancelled');
  dom.rewardGateOverlay.classList.add('hidden');
  updateFailReviveUI();
  dom.failOverlay.classList.remove('hidden');
  updateStatusHUD();
  showBoardToast('已取消，未发放复活机会');
}

function handleGateClaim() {
  const sess = state.session;
  if (!sess || sess.status !== 'failed') return;
  const res = finalizeRewardGateRevive({
    session: sess,
    save,
    dateKey: getCurrentDateKey(),
    rewardGate,
  });
  if (!res.granted) {
    sound.playBlocked();
    return;
  }
  save = res.save;
  dom.rewardGateOverlay.classList.add('hidden');
  dom.failOverlay.classList.add('hidden');
  sound.playAchievement();
  renderer.spawnFloatingText(BOARD_W * 0.5, BOARD_H * 0.42, '✨ 激励复活成功！', '#2CA58D');
  showBoardToast('✨ 复活成功！步数/时间已补充并保留盘面', 2200);
  updateStatusHUD();
  renderNow();
}

function handleWin() {
  const sess = state.session;
  const lv = state.level;
  if (!sess || !lv) return;
  sess.status = 'won';

  const elapsedMs = Math.max(100, Math.round(performance.now() - state.startTimeMs));
  const palette = getCurrentPalette();
  renderer.spawnWinConfetti(palette.colors, state.modeId === 'boss');
  sound.playWin(state.modeId === 'boss');

  const clear = evaluateModeClear(sess, elapsedMs);
  let newlyUnlockedPalettes = [];
  let newlyUnlockedAchievements = [];
  let earnedStars = clear.earnedStars || 3;

  // Timed Rush: celebrate briefly and flow directly into next stage with +12s time bonus!
  if (state.modeId === 'time_rush') {
    renderer.spawnFloatingText(BOARD_W * 0.5, BOARD_H * 0.42, `+${clear.stageScore}分  +${clear.timeBonusSec}s!`, '#2CA58D');
    showBoardToast(`⚡ 破局 +${clear.stageScore} 分！奖励 +${clear.timeBonusSec} 秒`, 1400);
    updateStatusHUD();
    setTimeout(() => {
      if (state.modeId === 'time_rush' && state.session === sess) {
        startTimeRush({ carrySession: sess });
      }
    }, 520);
    return;
  }

  dom.winM1Label.textContent = '步数';
  dom.winM2Label.textContent = '用时';
  dom.winM3Label.textContent = '连胜';

  if (state.modeId === 'classic') {
    const res = recordLevelClear(save, lv, {
      moves: Math.max(1, sess.moves),
      elapsedMs,
      hintsUsed: sess.hintsUsed,
      starCap: sess.starCap,
      maxCombo: sess.maxCombo,
      survivedDeadKnot: sess.hadDeadKnot,
    });
    save = res.save;
    earnedStars = res.earnedStars;
    newlyUnlockedPalettes = res.newlyUnlockedPalettes;
    newlyUnlockedAchievements = res.newlyUnlockedAchievements;

    dom.winEyebrow.textContent = earnedStars === 3 ? '✨ 完美三星 · 无提示解结' : (sess.hintsUsed > 0 ? '解开成功（使用提示上限 2★）' : '解开成功');
    dom.winTitle.textContent = lv.id === TOTAL_LEVELS ? `全部 ${TOTAL_LEVELS} 关宗师通关！` : `第 ${lv.id} 关通过！`;
    dom.btnWinNext.textContent = lv.id < TOTAL_LEVELS ? '下一关 →' : '查看进度';
    dom.winStreak.textContent = String(save.currentStreak);
  } else if (state.modeId === 'par_challenge') {
    const res = recordParClear(save, lv.parStageId, {
      medal: clear.medal,
      earnedStars: clear.earnedStars,
      moves: Math.max(1, sess.moves),
      maxCombo: sess.maxCombo,
      survivedDeadKnot: sess.hadDeadKnot,
    });
    save = res.save;
    earnedStars = res.earnedStars;
    newlyUnlockedPalettes = res.newlyUnlockedPalettes;
    newlyUnlockedAchievements = res.newlyUnlockedAchievements;

    dom.winEyebrow.textContent = `🎯 ${clear.medalLabel}`;
    dom.winTitle.textContent = `限步 #${lv.parStageId} 达成 ${clear.medal} 级！`;
    dom.winM3Label.textContent = 'Par 基准';
    dom.winStreak.textContent = `${clear.parMoves} 步`;
    dom.btnWinNext.textContent = lv.parStageId < PAR_SPECS.length ? '下一题 →' : '重挑本关';
  } else if (state.modeId === 'boss') {
    const res = recordBossDefeat(save, lv.bossId, {
      earnedStars: clear.earnedStars,
      moves: Math.max(1, sess.moves),
      elapsedMs,
      maxCombo: sess.maxCombo,
      survivedDeadKnot: sess.hadDeadKnot,
    });
    save = res.save;
    earnedStars = res.earnedStars;
    newlyUnlockedPalettes = res.newlyUnlockedPalettes;
    newlyUnlockedAchievements = res.newlyUnlockedAchievements;

    dom.winEyebrow.textContent = `👑 Boss 击破 · 奖杯 ${getBossDefeatedCount(save)}/${BOSS_SPECS.length}`;
    dom.winTitle.textContent = `「${lv.name}」彻底瓦解！`;
    dom.winM3Label.textContent = '最大连击';
    dom.winStreak.textContent = `x${Math.max(1, sess.maxCombo)}`;
    dom.btnWinNext.textContent = lv.bossId < BOSS_SPECS.length ? '挑战下个 Boss →' : '查看奖杯';
  } else if (state.modeId === 'zen') {
    const res = recordZenClear(save, { maxCombo: sess.maxCombo });
    save = res.save;
    earnedStars = 3;
    newlyUnlockedPalettes = res.newlyUnlockedPalettes;
    newlyUnlockedAchievements = res.newlyUnlockedAchievements;

    dom.winEyebrow.textContent = `🌿 禅意慢解 · 累计完成 ${res.zenCleared} 局`;
    dom.winTitle.textContent = '心随线解，悠然自得';
    dom.winM3Label.textContent = '累计禅局';
    dom.winStreak.textContent = String(res.zenCleared);
    dom.btnWinNext.textContent = '再来一结 →';
  } else if (state.modeId === 'daily') {
    const res = recordDailyClear(save, lv.dailyDate, {
      moves: Math.max(1, sess.moves),
      elapsedMs,
      level: lv,
      hintsUsed: sess.hintsUsed,
      starCap: sess.starCap,
      maxCombo: sess.maxCombo,
      survivedDeadKnot: sess.hadDeadKnot,
    });
    save = res.save;
    earnedStars = res.earnedStars;
    newlyUnlockedAchievements = res.newlyUnlockedAchievements;

    dom.winEyebrow.textContent = `📅 每日挑战达成 · 连续 ${res.dailyStreak} 天`;
    dom.winTitle.textContent = '今日解线成功！';
    dom.winStreak.textContent = `${res.dailyStreak}天`;
    dom.btnWinNext.textContent = '回到主线 →';
  }

  const starEls = dom.winStars.querySelectorAll('.star');
  starEls.forEach((el, idx) => {
    el.classList.toggle('earned', idx < earnedStars);
  });

  dom.winMoves.textContent = String(Math.max(1, sess.moves));
  dom.winTime.textContent = `${(elapsedMs / 1000).toFixed(1)}s`;

  const banners = [];
  if (newlyUnlockedPalettes.length > 0) {
    banners.push(`🎨 解锁新配色：${newlyUnlockedPalettes.map((p) => `「${p.name}」`).join('、')}`);
  }
  if (newlyUnlockedAchievements.length > 0) {
    sound.playAchievement();
    banners.push(`🏆 解锁徽章：${newlyUnlockedAchievements.map((a) => `${a.icon}${a.name}`).join('、')}`);
  }
  if (banners.length > 0) {
    dom.winUnlockBanner.textContent = banners.join(' · ');
    dom.winUnlockBanner.classList.remove('hidden');
  } else {
    dom.winUnlockBanner.classList.add('hidden');
  }

  updateStatusHUD();
  dom.winOverlay.classList.remove('hidden');

  // Pre-warm next classic level off the critical win frame so Next Level tap is < 5ms!
  if (state.modeId === 'classic' && lv.id < TOTAL_LEVELS) {
    const nextId = lv.id + 1;
    setTimeout(() => {
      try {
        generateLevel(nextId);
      } catch {
        // Ignore
      }
    }, 30);
  }
}

function triggerHint() {
  const sess = state.session;
  const lv = state.level;
  if (!sess || !lv || sess.status !== 'playing') return;

  const nowMs = performance.now();
  const check = canUseHint(sess, nowMs);
  if (!check.allowed) {
    sound.playBlocked();
    if (check.reason === 'no_charges') {
      showBoardToast('本关提示次数已用完，观察阴影先解上层线！');
    } else if (check.reason === 'cooldown') {
      showBoardToast(`提示冷却中，还需等待 ${check.cooldownSec} 秒`);
    }
    return;
  }

  // If crossings are cleared but peg wraps remain, pulse the ready-to-flip peg cap!
  if (state.crossings.length === 0 && state.topology && state.topology.pegWraps.length > 0) {
    const readyWrap = state.topology.pegWraps.find(
      (w) => canFlipBightOverPeg(state.ropes, w.ropeId, w.pegIndex, lv.pegs).ok
    ) || state.topology.pegWraps[0];
    const spent = consumeHint(sess, nowMs);
    if (!spent.ok) return;
    state.hintMove = {
      kind: 'hint_pulse',
      ropeId: readyWrap.ropeId,
      nodeIdx: 10,
      from: { x: readyWrap.peg.x, y: readyWrap.peg.y },
      waypoints: [{ x: readyWrap.peg.x, y: readyWrap.peg.y }],
    };
    state.hintUntilMs = nowMs + HINT_CONFIG.durationMs;
    showBoardToast('💡 点击发光钉顶，把松弛弯环翻出脱环！', 2400);
    updateStatusHUD(nowMs);
    return;
  }

  // Pick a top-layer (over) crossing draggable rope to guide loosening first!
  let targetRopeId = -1;
  let targetNodeIdx = 10;
  let targetDest = null;

  if (state.crossings.length > 0) {
    // Prefer a crossing's overRopeId if draggable (teaches top-down untangling!)
    for (let i = 0; i < state.crossings.length; i++) {
      const c = state.crossings[i];
      const overRope = state.ropes.find((r) => r.id === c.overRopeId);
      if (overRope && !overRope.locked) {
        targetRopeId = overRope.id;
        targetNodeIdx = overRope.midGrip ? 10 : Math.max(5, Math.min(15, c.overSeg));
        targetDest = lv.solvedRopes[overRope.id].nodes[targetNodeIdx];
        break;
      }
    }
  } else if (state.topology && state.topology.selfCrossings.length > 0) {
    const sc = state.topology.selfCrossings[0];
    targetRopeId = sc.ropeId;
    targetNodeIdx = Math.max(2, Math.min(18, sc.overSeg));
    targetDest = lv.solvedRopes[sc.ropeId].nodes[targetNodeIdx];
  }

  if (targetRopeId === -1 && lv.solutionMoves.length > 0) {
    const mv = lv.solutionMoves[0];
    targetRopeId = mv.ropeId;
    targetNodeIdx = typeof mv.nodeIdx === 'number' ? mv.nodeIdx : 10;
    targetDest = mv.waypoints && mv.waypoints.length > 0 ? mv.waypoints[mv.waypoints.length - 1] : null;
  }

  const rope = state.ropes.find((r) => r.id === targetRopeId);
  if (!rope) return;

  const spent = consumeHint(sess, nowMs);
  if (!spent.ok) return;

  const dest = targetDest || lv.homeTargets[rope.id] || lv.solvedRopes[rope.id].nodes[targetNodeIdx];
  state.hintMove = {
    kind: 'hint_pulse',
    ropeId: rope.id,
    nodeIdx: targetNodeIdx,
    from: { ...rope.nodes[targetNodeIdx] },
    waypoints: [{ x: dest.x, y: dest.y }],
  };
  state.hintUntilMs = nowMs + HINT_CONFIG.durationMs;

  if (spent.isFree) {
    showBoardToast('💡 优先松开高亮标记的上层绳身！', 2200);
  } else {
    showBoardToast(`💡 已消耗 1 次提示（剩余 ${spent.hintsRemaining} 次 · 本关最高 ${spent.starCap}★）`, 2400);
  }
  updateStatusHUD(nowMs);
}

// Pointer / Touch Drag & Peg-Cap Flip Handling
function onPointerDown(e) {
  if (!state.session || state.session.status !== 'playing' || !state.level || isBoardLocked()) return;
  if (e.button !== undefined && e.button !== 0) return;

  const pt = renderer.screenToBoard(e.clientX, e.clientY);

  // 1) Check if player tapped/clicked a peg top cap that has a wrapped rope (Real Action: Bight Flip Over Peg Cap!)
  const capHit = hitTestPegCaps(state.ropes, state.level.pegs, pt.x, pt.y);
  if (capHit) {
    e.preventDefault();
    state.hasInteracted = true;
    state.hintMove = null;
    updateMechanicTip();

    if (!capHit.canFlip) {
      sound.playBlocked();
      renderer.triggerBlockSpark(capHit.peg.x, capHit.peg.y);
      const msg = capHit.reason === 'pinned_under'
        ? '被上层线压住！先移开上层线，再点钉顶翻环'
        : '绳子拉得太紧！先送一点松量再翻过钉顶';
      showBoardToast(msg, 2000);
      return;
    }

    const beforeCrossings = state.crossings.length;
    const beforeLocks = state.topology ? state.topology.totalLocks : beforeCrossings;
    const flipRes = flipBightOverPeg(state.ropes, capHit.ropeId, capHit.pegIndex, state.level.pegs);
    if (flipRes.ok) {
      state.topology = evaluateBoardTopology(state.ropes, state.level.pegs);
      state.crossings = state.topology.crossings;
      const palette = getCurrentPalette();
      const rope = state.ropes.find((r) => r.id === capHit.ropeId);
      const color = rope ? palette.colors[rope.colorIndex % palette.colors.length] : '#2CA58D';
      renderer.triggerPegFlipEffect(capHit.peg.x, capHit.peg.y, color);
      renderer.spawnFloatingText(capHit.peg.x, capHit.peg.y - 16, '↑ 翻钉脱环!', '#2CA58D');
      sound.playUncross(state.topology.totalLocks, Math.max(1, state.session.combo + 1));

      const outcome = applyMoveResult(state.session, {
        crossingsBefore: beforeCrossings,
        crossingsAfter: state.crossings.length,
        locksBefore: beforeLocks,
        locksAfter: state.topology.totalLocks,
        isUntangled: state.topology.isUntangled,
        tightening: {
          tightened: false,
          deadKnot: false,
          penaltyMoves: 0,
          timePenaltySec: 0,
          tension: state.session.tension,
          knotState: state.topology.isUntangled ? 'clear' : 'loose',
        },
      });
      updateStatusHUD();
      renderNow();
      if (outcome.cleared) {
        handleWin();
      } else if (outcome.failed) {
        handleModeFailure(outcome.failReason);
      }
      return;
    }
  }

  const hit = hitTestRopes(state.ropes, pt.x, pt.y);
  if (!hit) return;

  if (hit.blockedReason === 'locked') {
    sound.playBlocked();
    showBoardToast('金属锚定线不可拖动，请移动其他绳子绕开它');
    return;
  }
  if (hit.blockedReason === 'mid_grip') {
    sound.playBlocked();
    showBoardToast('请按住中段发光套筒区域拖动！');
    return;
  }

  const rope = state.ropes[hit.ropeIndex];
  if (!isNodeGrabbable(rope, hit.nodeIndex)) return;

  e.preventDefault();
  if (dom.canvas.setPointerCapture) {
    try {
      dom.canvas.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events
    }
  }

  state.lastBlockedByOver = false;
  state.activeDrag = {
    pointerId: e.pointerId,
    ropeIndex: hit.ropeIndex,
    nodeIndex: hit.nodeIndex,
    startX: pt.x,
    startY: pt.y,
    startCrossings: state.crossings.slice(),
    startLocks: state.topology ? state.topology.totalLocks : state.crossings.length,
    moved: false,
  };
  dom.canvas.classList.add('dragging');
  sound.playGrab(save.theme);
}

function onPointerMove(e) {
  const drag = state.activeDrag;
  if (!drag || !state.session || state.session.status !== 'playing') return;
  if (e.pointerId !== undefined && drag.pointerId !== undefined && e.pointerId !== drag.pointerId) return;

  e.preventDefault();
  const pt = renderer.screenToBoard(e.clientX, e.clientY);
  if (!drag.moved && Math.hypot(pt.x - drag.startX, pt.y - drag.startY) > 6) {
    drag.moved = true;
    state.hasInteracted = true;
    state.hintMove = null;
    updateMechanicTip();
  }

  const rope = state.ropes[drag.ropeIndex];
  const prevCrossings = state.crossings;
  const dragRes = dragRopeNode(rope, drag.nodeIndex, pt.x, pt.y, state.level.pegs, {
    ropes: state.ropes,
    crossings: drag.startCrossings,
    applyResistance: !state.session.isTutorial,
    enforceOverUnder: true,
    applyTensionFriction: true,
  });

  if (dragRes && dragRes.blockedByOver) {
    state.lastBlockedByOver = true;
    if (dragRes.blockPoint) {
      renderer.triggerBlockSpark(dragRes.blockPoint.x, dragRes.blockPoint.y);
    }
    const nowMs = performance.now();
    if (nowMs - state.lastBlockToastMs > 950) {
      state.lastBlockToastMs = nowMs;
      sound.playBlocked();
      showBoardToast('被上层线压住！先移开压在上面的线', 1600);
    }
  }

  const nextCrossings = findCrossings(state.ropes);

  if (nextCrossings.length < prevCrossings.length) {
    const palette = getCurrentPalette();
    const ropeColor = palette.colors[rope.colorIndex % palette.colors.length];
    const diffCount = Math.min(3, prevCrossings.length - nextCrossings.length);
    for (let i = 0; i < diffCount; i++) {
      const lost = prevCrossings[i];
      if (lost) renderer.spawnUncrossSparkles(lost.x, lost.y, ropeColor);
    }
    sound.playUncross(nextCrossings.length, Math.max(1, state.session.combo + 1));
    pulseCrossingStat();
  }

  state.crossings = nextCrossings;
  updateStatusHUD();
}

function onPointerUp(e) {
  const drag = state.activeDrag;
  if (!drag) return;
  if (e.pointerId !== undefined && drag.pointerId !== undefined && e.pointerId !== drag.pointerId) return;

  const rope = state.ropes[drag.ropeIndex];
  const sess = state.session;
  state.activeDrag = null;
  dom.canvas.classList.remove('dragging');

  if (dom.canvas.releasePointerCapture) {
    try {
      dom.canvas.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events
    }
  }

  if (!sess || sess.status !== 'playing') return;

  // Gentle post-release convergence (zero spring-back, zero peg penetration!)
  settleRope(rope, state.level.pegs, 4);
  const rawAfter = findCrossings(state.ropes);

  if (drag.moved) {
    const tightening = evaluateMoveTightening({
      ropes: state.ropes,
      beforeCrossings: drag.startCrossings,
      afterCrossings: rawAfter,
      draggedRopeId: rope.id,
      pegs: state.level.pegs,
      penaltyEnabled: sess.penaltyEnabled,
      wasDeadKnot: sess.wasDeadKnot,
    });

    state.topology = evaluateBoardTopology(state.ropes, state.level.pegs);
    state.crossings = state.topology.crossings;
    const outcome = applyMoveResult(sess, {
      crossingsBefore: drag.startCrossings.length,
      crossingsAfter: state.crossings.length,
      locksBefore: drag.startLocks,
      locksAfter: state.topology.totalLocks,
      isUntangled: state.topology.isUntangled,
      tightening,
    });

    const nodePt = rope.nodes[drag.nodeIndex] || { x: BOARD_W * 0.5, y: BOARD_H * 0.5 };

    if (tightening.tightened) {
      sound.playTighten(tightening.severe);
      const pulsePt = tightening.cinchCenter || nodePt;
      renderer.triggerCinchPulse(pulsePt.x, pulsePt.y, tightening.severe);
      if (outcome.penaltyMoves > 0) {
        renderer.spawnFloatingText(pulsePt.x, pulsePt.y - 12, `拉紧! +${outcome.penaltyMoves}罚步`, '#E84141');
      } else if (outcome.timePenaltySec > 0) {
        renderer.spawnFloatingText(pulsePt.x, pulsePt.y - 12, `收紧 -${outcome.timePenaltySec}s!`, '#E84141');
      } else {
        renderer.spawnFloatingText(pulsePt.x, pulsePt.y - 12, '线团收紧!', '#E89B2D');
      }
      if (tightening.message) {
        showBoardToast(tightening.message, 2200);
      }
    } else {
      sound.playDrop();
      if (outcome.uncrossed >= 2) {
        renderer.spawnFloatingText(nodePt.x, nodePt.y - 10, `-${outcome.uncrossed} 交叉!`, '#2CA58D');
      }
      if (outcome.comboChanged >= 3) {
        sound.playComboChime(outcome.comboChanged);
        renderer.spawnFloatingText(nodePt.x, nodePt.y - 26, `⚡ 连击 x${outcome.comboChanged}!`, '#8B5CF6');
      }
    }

    if (outcome.bossPhaseChanged) {
      sound.playBossPhase(outcome.bossPhase);
      renderer.spawnFloatingText(BOARD_W * 0.5, BOARD_H * 0.25, `👑 Boss 阶段 ${outcome.bossPhase} 破防！`, '#E85D5A');
      showBoardToast(`👑 Boss 缠绕度跌破阈值，进入阶段 ${outcome.bossPhase}！`, 2000);
    }

    updateStatusHUD();
    renderNow();

    if (outcome.cleared) {
      handleWin();
    } else if (outcome.failed) {
      handleModeFailure(outcome.failReason);
    }
  } else {
    state.topology = evaluateBoardTopology(state.ropes, state.level.pegs);
    state.crossings = state.topology.crossings;
    updateStatusHUD();
    renderNow();
  }
}

// Level & Mode Hub Sheet Rendering
function renderLevelsModal() {
  const totalStars = getTotalStars(save);
  const clearedCount = getClearedCount(save);
  const bossesDone = getBossDefeatedCount(save);
  dom.progressSummary.textContent = `主线 ${clearedCount}/${TOTAL_LEVELS} · Boss ${bossesDone}/${BOSS_SPECS.length} · 跨模式总星 ★ ${totalStars}`;

  dom.hubTabs.querySelectorAll('.sheet-tab').forEach((t) => {
    t.classList.toggle('active', t.dataset.hub === state.hubTab);
  });

  const today = formatLocalDateKey();
  const dailyRecord = save.dailyCompleted && save.dailyCompleted[today];
  dom.dailyCardTitle.textContent = dailyRecord
    ? `今日挑战已完成 (${'★'.repeat(dailyRecord.stars)})`
    : `今日挑战 · ${today}`;
  dom.dailyCardMeta.textContent = `同日同种子离线生成 · 连续打卡 ${save.dailyStreak || 0} 天`;
  dom.btnPlayDaily.textContent = dailyRecord ? '重玩' : '开玩';

  dom.chaptersList.innerHTML = '';

  if (state.hubTab === 'par') {
    const list = document.createElement('div');
    list.className = 'mode-stage-list';
    for (const ps of PAR_SPECS) {
      const rec = save.parCleared && save.parCleared[String(ps.id)];
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `mode-stage-card ${rec ? 'cleared' : ''}`;
      card.innerHTML = `
        <div class="mode-stage-info">
          <strong>🎯 限步 #${ps.id} · ${ps.name}</strong>
          <small>${ps.ropeCount} 绳 · ${ps.targetCrossings} 交叉 · 基准 ≥${ps.minMoves} 步</small>
        </div>
        <span class="mode-stage-badge">${rec ? `${rec.medal}级 ${'★'.repeat(rec.stars)}` : '挑战 →'}</span>
      `;
      card.addEventListener('click', () => {
        dom.levelsModal.classList.add('hidden');
        startParChallenge(ps.id);
      });
      list.appendChild(card);
    }
    dom.chaptersList.appendChild(list);
    return;
  }

  if (state.hubTab === 'boss') {
    const list = document.createElement('div');
    list.className = 'mode-stage-list';
    for (const bs of BOSS_SPECS) {
      const rec = save.bossDefeated && save.bossDefeated[String(bs.id)];
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `mode-stage-card ${rec ? 'cleared' : ''}`;
      card.innerHTML = `
        <div class="mode-stage-info">
          <strong>👑 Boss ${bs.id} · ${bs.name}</strong>
          <small>${bs.subtitle} · ${bs.targetCrossings} 交叉 · 限 ${bs.moveLimit} 步</small>
        </div>
        <span class="mode-stage-badge">${rec ? `🏆 ${'★'.repeat(rec.stars)}` : '讨伐 →'}</span>
      `;
      card.addEventListener('click', () => {
        dom.levelsModal.classList.add('hidden');
        startBossStage(bs.id);
      });
      list.appendChild(card);
    }
    dom.chaptersList.appendChild(list);
    return;
  }

  // Classic 36 Levels across 6 chapters
  for (const ch of CHAPTERS) {
    const block = document.createElement('div');
    block.className = 'chapter-block';

    const head = document.createElement('div');
    head.className = 'chapter-head';
    head.innerHTML = `
      <span class="chapter-name"><span class="chapter-dot" style="background:${ch.color}"></span>第 ${ch.id} 章 · ${ch.name}</span>
      <span class="chapter-sub">${ch.subtitle}</span>
    `;
    block.appendChild(head);

    const grid = document.createElement('div');
    grid.className = 'level-grid';

    for (let id = ch.start; id <= ch.end; id++) {
      const spec = LEVEL_SPECS[id - 1];
      const earned = Number(save.stars[String(id)]) || 0;
      const isUnlocked = id <= save.unlockedLevel || earned > 0;
      const isCurrent = state.modeId === 'classic' && state.level && state.level.id === id;

      const tile = document.createElement('button');
      tile.type = 'button';
      tile.className = 'level-tile';
      if (isCurrent) tile.classList.add('current');
      if (earned > 0) tile.classList.add('cleared');
      if (!isUnlocked) tile.classList.add('locked');
      tile.dataset.levelId = String(id);
      tile.title = `第 ${id} 关：${spec.name}`;

      const starsText = earned > 0 ? '★'.repeat(earned) + '☆'.repeat(3 - earned) : (isUnlocked ? '☆☆☆' : '🔒');
      tile.innerHTML = `
        <span class="tile-num">${id}</span>
        <span class="tile-stars ${earned === 0 ? 'empty' : ''}">${starsText}</span>
      `;

      tile.addEventListener('click', () => {
        if (!isUnlocked) {
          showBoardToast('先通过前面关卡即可解锁！');
          return;
        }
        dom.levelsModal.classList.add('hidden');
        startCampaignLevel(id, { syncUrl: true });
      });

      grid.appendChild(tile);
    }

    block.appendChild(grid);
    dom.chaptersList.appendChild(block);
  }
}

// Appearance / Palette Sheet Rendering
function renderPaletteModal() {
  const totalStars = getTotalStars(save);
  dom.paletteStarsInfo.textContent = `跨模式累计星数 ★ ${totalStars} · 经典/限步/Boss/禅均可累积解锁`;
  dom.pickEarbud.classList.toggle('active', save.theme === 'earbud');
  dom.pickYarn.classList.toggle('active', save.theme === 'yarn');

  dom.paletteGrid.innerHTML = '';
  for (const p of PALETTES) {
    const unlocked = isPaletteUnlocked(save, p.id);
    const active = save.palette === p.id;
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'palette-card';
    if (active) card.classList.add('active');
    if (!unlocked) card.classList.add('locked');

    const dots = p.colors
      .slice(0, 6)
      .map((c) => `<span class="swatch-dot" style="background:${c}"></span>`)
      .join('');

    card.innerHTML = `
      <div class="palette-head">
        <span>${p.name}</span>
        <span class="palette-lock">${unlocked ? (active ? '使用中' : '已解锁') : `★ ${p.unlockStars}`}</span>
      </div>
      <div class="swatch-row">${dots}</div>
    `;

    card.addEventListener('click', () => {
      if (!unlocked) return;
      save = updatePreferences(save, { palette: p.id });
      applyThemeAndPaletteUI();
      renderPaletteModal();
      renderNow();
    });

    dom.paletteGrid.appendChild(card);
  }
}

function renderAchievementsModal() {
  const unlockedIds = new Set(getUnlockedAchievements(save));
  dom.achSummary.textContent = `已解锁 ${unlockedIds.size}/${ACHIEVEMENTS.length} · 最高连击 x${save.stats.maxCombo || 0} · 限时最高 ${save.timeRushBest.highScore || 0} 分`;
  dom.achievementsGrid.innerHTML = '';

  for (const a of ACHIEVEMENTS) {
    const isUnlocked = unlockedIds.has(a.id);
    const card = document.createElement('div');
    card.className = `ach-card ${isUnlocked ? 'unlocked' : ''}`;
    card.innerHTML = `
      <div class="ach-head">
        <span>${isUnlocked ? a.icon : '🔒'}</span>
        <span>${a.name}</span>
      </div>
      <div class="ach-desc">${a.desc}</div>
    `;
    dom.achievementsGrid.appendChild(card);
  }
}

// Responsive Board Resize
function resizeBoard() {
  const rect = dom.boardStage.getBoundingClientRect();
  const availW = Math.max(240, rect.width - 4);
  const availH = Math.max(280, rect.height - 4);
  const ratio = BOARD_W / BOARD_H;

  let canvasW = availW;
  let canvasH = canvasW / ratio;
  if (canvasH > availH) {
    canvasH = availH;
    canvasW = canvasH * ratio;
  }

  renderer.resize(canvasW, canvasH, window.devicePixelRatio || 1);
  renderNow();
}

// Main 60fps Animation Loop
function tick(nowMs) {
  const dt = Math.min(50, Math.max(1, nowMs - state.lastFrameMs));
  state.lastFrameMs = nowMs;

  if (state.level && state.session) {
    if (!state.activeDrag) {
      for (let i = 0; i < state.ropes.length; i++) {
        if (state.ropes[i].settleRemaining > 0) {
          settleRope(state.ropes[i], state.level.pegs, 1);
        }
      }
    }

    // Live countdown for ALL timed sessions (Classic L8+ AND Timed Rush)
    if (state.session.timeLimitSec !== null && state.session.status === 'playing') {
      const res = tickModeTimer(state.session, dt * 0.001);
      dom.timerCount.textContent = `${Math.max(0, res.remainingSec).toFixed(1)}s`;
      dom.timerPill.classList.toggle('urgent', res.remainingSec <= 10 && res.remainingSec > 0);
      const secCeil = Math.ceil(res.remainingSec);
      if (secCeil <= 10 && secCeil > 0 && secCeil !== state.lastUrgentSec) {
        state.lastUrgentSec = secCeil;
        sound.playTickUrgent();
      }
      if (res.expired) {
        handleModeFailure('timeout');
      }
    }

    // Live countdown for inline pluggable rewardGate placeholder
    const gateSt = rewardGate.getState();
    if (gateSt.status === 'active') {
      rewardGate.tick(dt * 0.001);
      updateRewardGateUI();
    }

    // Update hint cooldown countdown text smoothly
    if (state.session.hintCooldownUntilMs > nowMs) {
      updateHintButtonUI(nowMs);
    } else if (dom.btnHint.classList.contains('cooldown') && state.session.hintsRemaining > 0) {
      updateHintButtonUI(nowMs);
    }
  }

  renderer.updateEffects(dt);
  renderNow(nowMs);
  requestAnimationFrame(tick);
}

// Wire Events
dom.canvas.addEventListener('pointerdown', onPointerDown);
window.addEventListener('pointermove', onPointerMove, { passive: false });
window.addEventListener('pointerup', onPointerUp);
window.addEventListener('pointercancel', onPointerUp);

dom.modeRibbon.addEventListener('click', (e) => {
  const btn = e.target.closest('.mode-tab');
  if (!btn) return;
  const targetMode = btn.dataset.mode;
  if (targetMode) switchMode(targetMode);
});

dom.zenBar.addEventListener('click', (e) => {
  const chip = e.target.closest('.zen-chip');
  if (!chip) return;
  const tier = chip.dataset.zenTier;
  if (tier) startZenMode(tier, 1);
});

dom.hubTabs.addEventListener('click', (e) => {
  const tab = e.target.closest('.sheet-tab');
  if (!tab) return;
  state.hubTab = tab.dataset.hub;
  renderLevelsModal();
});

dom.btnRestart.addEventListener('click', () => restartCurrentLevel({ countAsPenalty: true }));
dom.btnWinRetry.addEventListener('click', () => restartCurrentLevel({ countAsPenalty: false }));
dom.btnFailRetry.addEventListener('click', () => restartCurrentLevel({ countAsPenalty: false }));
dom.btnFailRevive.addEventListener('click', handleReviveClick);
dom.btnGateCancel.addEventListener('click', handleGateCancel);
dom.btnGateClaim.addEventListener('click', handleGateClaim);

function setRewardGateModeUI(nextMode) {
  const applied = rewardGate.setMode(nextMode);
  save = updatePreferences(save, { rewardGateMode: applied });
  applyThemeAndPaletteUI();
  if (state.session && state.session.status === 'failed') {
    updateFailReviveUI();
  }
}

dom.gateModePlaceholder.addEventListener('click', () => setRewardGateModeUI(REWARD_GATE_MODES.PLACEHOLDER));
dom.gateModeOff.addEventListener('click', () => setRewardGateModeUI(REWARD_GATE_MODES.OFF));

function goNextInCurrentMode() {
  if (!state.level) return;
  if (state.modeId === 'classic') {
    if (state.level.id < TOTAL_LEVELS) {
      startCampaignLevel(state.level.id + 1, { syncUrl: true });
    } else {
      dom.winOverlay.classList.add('hidden');
      state.hubTab = 'classic';
      renderLevelsModal();
      dom.levelsModal.classList.remove('hidden');
    }
  } else if (state.modeId === 'par_challenge') {
    if (state.parStageId < PAR_SPECS.length) startParChallenge(state.parStageId + 1);
    else startParChallenge(state.parStageId);
  } else if (state.modeId === 'boss') {
    if (state.bossId < BOSS_SPECS.length) startBossStage(state.bossId + 1);
    else {
      dom.winOverlay.classList.add('hidden');
      state.hubTab = 'boss';
      renderLevelsModal();
      dom.levelsModal.classList.remove('hidden');
    }
  } else if (state.modeId === 'zen') {
    startZenMode(state.zenTier, state.zenStage + 1);
  } else if (state.modeId === 'daily') {
    startCampaignLevel(save.currentLevel);
  }
}

dom.btnWinNext.addEventListener('click', goNextInCurrentMode);
dom.btnNextQuick.addEventListener('click', goNextInCurrentMode);
dom.btnHint.addEventListener('click', triggerHint);

dom.btnPlayDaily.addEventListener('click', () => {
  dom.levelsModal.classList.add('hidden');
  startDailyChallenge();
});

dom.btnLevels.addEventListener('click', () => {
  state.hubTab = state.modeId === 'boss' ? 'boss' : state.modeId === 'par_challenge' ? 'par' : 'classic';
  renderLevelsModal();
  dom.levelsModal.classList.remove('hidden');
});

dom.btnCloseLevels.addEventListener('click', () => dom.levelsModal.classList.add('hidden'));
dom.levelsModal.addEventListener('click', (e) => {
  if (e.target === dom.levelsModal) dom.levelsModal.classList.add('hidden');
});

dom.btnTheme.addEventListener('click', () => {
  const nextTheme = save.theme === 'earbud' ? 'yarn' : 'earbud';
  save = updatePreferences(save, { theme: nextTheme });
  applyThemeAndPaletteUI();
  renderNow();
});

dom.btnPalette.addEventListener('click', () => {
  renderPaletteModal();
  dom.paletteModal.classList.remove('hidden');
});
dom.btnClosePalette.addEventListener('click', () => dom.paletteModal.classList.add('hidden'));
dom.paletteModal.addEventListener('click', (e) => {
  if (e.target === dom.paletteModal) dom.paletteModal.classList.add('hidden');
});

dom.btnAchievements.addEventListener('click', () => {
  renderAchievementsModal();
  dom.achievementsModal.classList.remove('hidden');
});
dom.btnCloseAch.addEventListener('click', () => dom.achievementsModal.classList.add('hidden'));
dom.achievementsModal.addEventListener('click', (e) => {
  if (e.target === dom.achievementsModal) dom.achievementsModal.classList.add('hidden');
});

dom.pickEarbud.addEventListener('click', () => {
  save = updatePreferences(save, { theme: 'earbud' });
  applyThemeAndPaletteUI();
  renderPaletteModal();
  renderNow();
});

dom.pickYarn.addEventListener('click', () => {
  save = updatePreferences(save, { theme: 'yarn' });
  applyThemeAndPaletteUI();
  renderPaletteModal();
  renderNow();
});

dom.btnSound.addEventListener('click', () => {
  save = updatePreferences(save, { soundEnabled: !save.soundEnabled });
  sound.setEnabled(save.soundEnabled);
  applyThemeAndPaletteUI();
});

window.addEventListener('resize', resizeBoard);

// Expose read-only inspection helper for E2E verification
window.__UNTANGLE__ = {
  getState: () => ({
    modeId: state.modeId,
    levelId: state.level ? (state.modeId === 'daily' ? 'daily' : state.level.id) : null,
    status: state.session ? state.session.status : 'playing',
    failReason: state.session ? state.session.failReason : null,
    crossings: state.crossings.length,
    pegWraps: state.topology ? state.topology.pegWrapCount : 0,
    selfLoops: state.topology ? state.topology.selfLoopCount : 0,
    totalLocks: state.topology ? state.topology.totalLocks : state.crossings.length,
    isUntangled: state.topology ? state.topology.isUntangled : state.crossings.length === 0,
    knotType: state.level ? state.level.knotType : null,
    knotTypeName: state.level ? state.level.knotTypeName : null,
    lastBlockedByOver: state.lastBlockedByOver,
    bootLoadMs: state.bootLoadMs,
    pegs: state.level ? state.level.pegs.map((p) => ({ x: p.x, y: p.y, r: p.r })) : [],
    moves: state.session ? state.session.moves : 0,
    moveLimit: state.session ? state.session.moveLimit : null,
    par: state.level ? (state.level.par ?? state.level.moveLimit ?? null) : null,
    timeLimitSec: state.session ? state.session.timeLimitSec : null,
    revivesUsed: state.session ? state.session.revivesUsed : 0,
    boardLocked: isBoardLocked(),
    dailyRevive: getDailyReviveStatus(save, getCurrentDateKey()),
    rewardGate: rewardGate.getState(),
    penaltyMovesTotal: state.session ? state.session.penaltyMovesTotal : 0,
    hintsRemaining: state.session ? state.session.hintsRemaining : 0,
    hintsUsed: state.session ? state.session.hintsUsed : 0,
    starCap: state.session ? state.session.starCap : 3,
    timeRemainingSec: state.session ? state.session.timeRemainingSec : null,
    knotState: state.session ? state.session.knotState : 'loose',
    overPassCount: renderer.lastOverPassCount,
    theme: save.theme,
    palette: save.palette,
    totalStars: getTotalStars(save),
    ropes: state.ropes.map((r) => ({
      id: r.id,
      locked: r.locked,
      midGrip: r.midGrip,
      nodes: r.nodes.map((n) => ({ x: n.x, y: n.y, z: n.z })),
    })),
    solutionMoves: state.level ? state.level.solutionMoves : [],
    solvedRopes: state.level
      ? state.level.solvedRopes.map((r) => ({
          id: r.id,
          locked: r.locked,
          midGrip: r.midGrip,
          nodes: r.nodes.map((n) => ({ x: n.x, y: n.y })),
        }))
      : [],
  }),
  boardToClient: (bx, by) => {
    const rect = dom.canvas.getBoundingClientRect();
    return {
      x: rect.left + (bx / BOARD_W) * rect.width,
      y: rect.top + (by / BOARD_H) * rect.height,
    };
  },
  setRewardGateMode: (mode) => {
    setRewardGateModeUI(mode);
    return rewardGate.getMode();
  },
  setDateOverride: (dateKey) => {
    state.dateOverride = dateKey || null;
    if (state.session && state.session.status === 'failed') {
      updateFailReviveUI();
    }
    return getDailyReviveStatus(save, getCurrentDateKey());
  },
};

// Boot Sequence (supports ?level=N, ?mode=..., ?stage=N, ?time=N, ?rewardGate=off|placeholder, ?gateSec=N)
function init() {
  const bootStart = performance.now();
  const params = new URLSearchParams(window.location.search);
  const modeParam = params.get('mode');
  const levelParam = params.get('level');
  const stageParam = params.get('stage');
  const timeParam = params.get('time');
  const gateParam = params.get('rewardGate');
  const gateSecParam = params.get('gateSec');

  const initGateMode = gateParam === REWARD_GATE_MODES.OFF || gateParam === REWARD_GATE_MODES.PLACEHOLDER
    ? gateParam
    : (save.rewardGateMode || REVIVE_CONFIG.rewardGateDefaultMode);
  const initGateSec = gateSecParam && !Number.isNaN(Number(gateSecParam))
    ? Math.max(0.5, Number(gateSecParam))
    : REVIVE_CONFIG.rewardGateCountdownSec;

  rewardGate = createRewardGate({
    mode: initGateMode,
    countdownSec: initGateSec,
    timeoutSec: REVIVE_CONFIG.rewardGateTimeoutSec,
  });

  applyThemeAndPaletteUI();
  resizeBoard();

  if (timeParam && !Number.isNaN(Number(timeParam))) {
    const parsedTime = Math.max(2, Number(timeParam));
    state.rushTimeOverride = parsedTime;
    state.classicTimeOverride = parsedTime;
  }

  if (modeParam && GAME_MODES[modeParam]) {
    if (modeParam === 'par_challenge') {
      startParChallenge(stageParam ? Number(stageParam) : 1);
    } else if (modeParam === 'time_rush') {
      startTimeRush({ timeLimitSec: state.rushTimeOverride });
    } else if (modeParam === 'boss') {
      startBossStage(stageParam ? Number(stageParam) : 1);
    } else if (modeParam === 'zen') {
      startZenMode(params.get('tier') || 'flow', stageParam ? Number(stageParam) : 1);
    } else if (modeParam === 'daily') {
      startDailyChallenge();
    } else {
      startCampaignLevel(levelParam ? Number(levelParam) : save.currentLevel);
    }
  } else if (levelParam === 'daily') {
    startDailyChallenge();
  } else if (levelParam !== null && !Number.isNaN(Number(levelParam))) {
    startCampaignLevel(Number(levelParam));
  } else {
    startCampaignLevel(save.currentLevel);
  }

  state.bootLoadMs = Number((performance.now() - bootStart).toFixed(2));
  state.bootLoadMs = Number((performance.now() - bootStart).toFixed(2));
  requestAnimationFrame(tick);
}

init();
