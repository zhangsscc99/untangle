// Main Pull-to-Unwind controller, multi-mode orchestrator & tactile UI wiring (zero external deps)

import {
  BOARD_W,
  BOARD_H,
  THEMES,
  PALETTES,
  CHAPTERS,
  MECHANIC_INFO,
  WRAP_KINDS,
  TANGLE_TYPES,
  TWIST_INFO,
  ACHIEVEMENTS,
  HINT_CONFIG,
  REVIVE_CONFIG,
  REWARD_GATE_MODES,
} from './constants.js';
import { formatLocalDateKey } from './rng.js';
import {
  createBoardState,
  evaluateBoardState,
  hitTestFreeEnds,
  hitTestInteractables,
  beginPull,
  updatePull,
  endPull,
  stepBoardSpin,
  getTopRemainingLayerForStrand,
  isLayerBlocked,
  isLayerBuried,
  getBlockReason,
  getRecommendedNextPull,
} from './unwind.js';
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
  applyPullResult,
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
import {
  createOnboardDemoState,
  isLevel1Onboarding,
  isLevel2Tip,
  shouldBlockPlayerInput,
  startOnboardDemo,
  cancelOnboardDemo,
  stepOnboardDemo,
  tickOnboardIdle,
  resetOnboardIdle,
} from './onboard.js';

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
  statLayersPill: $('stat-layers-pill'),
  layersCount: $('layers-count'),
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
  demoControls: $('demo-controls'),
  demoStatusPill: $('demo-status-pill'),
  btnDemoSkip: $('btn-demo-skip'),
  btnDemoReplay: $('btn-demo-replay'),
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
  board: null,
  evalInfo: null,
  activeDrag: null,
  pointerId: null,
  hasUnwoundOnce: false,
  lastSnagged: false,
  lastCinched: false,
  lastEvent: null,
  lastSnagAudioMs: 0,
  lastSnagToastMs: 0,
  lastElasticToastMs: 0,
  demo: createOnboardDemoState(),
  bootLoadMs: 0,
  startTimeMs: 0,
  hintPull: null,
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
  const theme = THEMES[save.theme] || THEMES.yarn;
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

function showBoardToast(message, durationMs = 1800) {
  dom.boardToast.textContent = message;
  dom.boardToast.classList.remove('hidden');
  if (state.toastTimer) clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => {
    dom.boardToast.classList.add('hidden');
  }, durationMs);
}

function bumpElement(el) {
  el.classList.remove('bump');
  void el.offsetWidth;
  el.classList.add('bump');
}

function syncBoardLockUI() {
  const locked = isBoardLocked();
  dom.app.dataset.boardLocked = String(locked);
  dom.boardFrame.classList.toggle('board-locked', locked);
  if (locked) {
    state.activeDrag = null;
    state.pointerId = null;
  }
}

function syncDemoControlsUI() {
  const showBar = isLevel1Onboarding(state.modeId, state.level) && state.session?.status === 'playing';
  const active = Boolean(state.demo?.active);
  dom.app.dataset.demoActive = String(active);
  if (!dom.demoControls) return;
  dom.demoControls.classList.toggle('hidden', !showBar);
  if (!showBar) return;
  dom.demoStatusPill.classList.toggle('hidden', !active);
  dom.btnDemoSkip.classList.toggle('hidden', !active);
  dom.btnDemoReplay.classList.toggle('hidden', active);
}

function resizeCanvas() {
  const stageRect = dom.boardStage.getBoundingClientRect();
  const maxW = Math.max(220, stageRect.width - 4);
  const maxH = Math.max(260, stageRect.height - 4);
  const aspect = BOARD_W / BOARD_H;

  let width = maxW;
  let height = width / aspect;
  if (height > maxH) {
    height = maxH;
    width = height * aspect;
  }
  width = Math.floor(width);
  height = Math.floor(height);

  dom.boardFrame.style.width = `${width}px`;
  dom.boardFrame.style.height = `${height}px`;
  renderer.resize(width, height, window.devicePixelRatio || 1);
}

function updateModeRibbonUI() {
  const tabs = dom.modeRibbon.querySelectorAll('.mode-tab');
  tabs.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.mode === state.modeId);
  });
  dom.app.dataset.mode = state.modeId;
  dom.bossBar.classList.toggle('hidden', state.modeId !== 'boss');
  dom.zenBar.classList.toggle('hidden', state.modeId !== 'zen');

  if (state.modeId === 'zen') {
    dom.zenBar.querySelectorAll('.zen-chip').forEach((chip) => {
      chip.classList.toggle('active', chip.dataset.zenTier === state.zenTier);
    });
  }
}

function updateHeaderAndTip() {
  const lv = state.level;
  if (state.modeId === 'classic') {
    dom.levelBadge.textContent = `第 ${lv.id} 关`;
    const kindMeta = WRAP_KINDS[lv.wrapKind];
    dom.levelName.textContent = kindMeta ? `${lv.name} · ${kindMeta.badge}` : lv.name;
    dom.nextBtnLabel.textContent = lv.id < TOTAL_LEVELS ? '下一关' : '重玩';
  } else if (state.modeId === 'par_challenge') {
    dom.levelBadge.textContent = `限步 #${lv.parStageId}`;
    dom.levelName.textContent = lv.name;
    dom.nextBtnLabel.textContent = lv.parStageId < PAR_SPECS.length ? '下一题' : '第1题';
  } else if (state.modeId === 'time_rush') {
    dom.levelBadge.textContent = `冲刺 #${lv.rushStage}`;
    dom.levelName.textContent = lv.name;
    dom.nextBtnLabel.textContent = '换一团';
  } else if (state.modeId === 'boss') {
    dom.levelBadge.textContent = `Boss ${lv.bossId}`;
    dom.levelName.textContent = lv.name;
    dom.nextBtnLabel.textContent = lv.bossId < BOSS_SPECS.length ? '下个Boss' : 'Boss 1';
  } else if (state.modeId === 'zen') {
    dom.levelBadge.textContent = '禅意慢抽';
    dom.levelName.textContent = lv.name;
    dom.nextBtnLabel.textContent = '新一团';
  } else if (state.modeId === 'daily') {
    dom.levelBadge.textContent = '每日一团';
    dom.levelName.textContent = lv.dateKey || getCurrentDateKey();
    dom.nextBtnLabel.textContent = '经典';
  }

  // Show concise 1-line tip: MECHANIC_INFO on tutorial / newMechanic intro, TWIST_INFO on every other level!
  if (state.modeId === 'classic' && lv.newMechanic && MECHANIC_INFO[lv.newMechanic]) {
    const info = MECHANIC_INFO[lv.newMechanic];
    dom.mechanicTipTag.textContent = lv.id === 1 ? '教学' : info.label;
    dom.mechanicTipText.textContent = info.tip;
    dom.mechanicTip.classList.remove('hidden');
  } else if (lv.newTwist && TWIST_INFO[lv.newTwist]) {
    const tw = TWIST_INFO[lv.newTwist];
    dom.mechanicTipTag.textContent = tw.badge;
    dom.mechanicTipText.textContent = tw.tip;
    dom.mechanicTip.classList.remove('hidden');
  } else {
    dom.mechanicTip.classList.add('hidden');
  }
}

function updateStatsUI() {
  const s = state.session;
  const ev = state.evalInfo || evaluateBoardState(state.board);
  const rem = ev.remainingLayers;

  dom.layersCount.textContent = String(rem);
  dom.statLayersPill.classList.toggle('clear', ev.isCleared);

  if (s.moveLimit !== null) {
    const left = Math.max(0, s.moveLimit - s.moves);
    dom.movesLabel.textContent = '余步';
    dom.movesCount.textContent = String(left);
    dom.statMovesPill.classList.toggle('warn', left <= 2 && !ev.isCleared);
  } else {
    dom.movesLabel.textContent = '抽次';
    dom.movesCount.textContent = String(s.moves);
    dom.statMovesPill.classList.remove('warn');
  }

  if (s.timeLimitSec !== null && s.timeRemainingSec !== null) {
    dom.timerPill.classList.remove('hidden');
    dom.timerCount.textContent = `${s.timeRemainingSec.toFixed(1)}s`;
    dom.timerPill.classList.toggle('urgent', s.timeRemainingSec <= 15);
  } else {
    dom.timerPill.classList.add('hidden');
  }

  if (state.modeId === 'time_rush') {
    dom.scorePill.classList.remove('hidden');
    dom.scoreCount.textContent = String(s.score);
  } else {
    dom.scorePill.classList.add('hidden');
  }

  // Snag/tightness status badge on formal levels
  if (s.penaltyEnabled && s.knotState === 'cinched') {
    dom.knotPill.classList.remove('hidden');
    dom.knotLabel.textContent = '卡点收紧';
    dom.knotPill.dataset.knot = 'dead_knot';
  } else if (s.knotState === 'snagged') {
    dom.knotPill.classList.remove('hidden');
    dom.knotLabel.textContent = '被压住';
    dom.knotPill.dataset.knot = 'tight';
  } else {
    dom.knotPill.classList.add('hidden');
  }

  // Combo & Streak badges
  if (s.combo >= 2 && s.status === 'playing') {
    dom.comboPill.classList.remove('hidden');
    dom.comboCount.textContent = `x${s.combo}`;
  } else {
    dom.comboPill.classList.add('hidden');
  }

  const streak = state.modeId === 'daily' ? save.dailyStreak : save.currentStreak;
  if (streak > 0) {
    dom.streakPill.classList.remove('hidden');
    dom.streakCount.textContent = String(streak);
  } else {
    dom.streakPill.classList.add('hidden');
  }

  // Boss HP bar tracks remaining wrap layers!
  if (state.modeId === 'boss') {
    const pct = Math.max(0, Math.min(100, (rem / Math.max(1, s.bossMaxHp)) * 100));
    dom.bossBarTitle.textContent = `👑 ${state.level.name} · 剩余 ${rem} 层`;
    const phaseRoman = s.bossPhase >= 3 ? '阶段 III · 破核' : s.bossPhase === 2 ? '阶段 II · 松动' : '阶段 I';
    dom.bossPhaseTag.textContent = phaseRoman;
    dom.bossHpFill.style.width = `${pct.toFixed(1)}%`;
  }

  // Near-win encouragement banner (only after real progress, not on L1 start with 2 layers)
  const nearThreshold = ev.totalLayers <= 2 ? 1 : 2;
  if (!ev.isCleared && rem > 0 && rem <= nearThreshold && s.status === 'playing') {
    dom.nearWinBanner.textContent = isLevel1Onboarding(state.modeId, state.level)
      ? '就差最后 1 根！拖出去就过关'
      : `快散开了！还差 ${rem} 层缠绕`;
    dom.nearWinBanner.classList.remove('hidden');
  } else {
    dom.nearWinBanner.classList.add('hidden');
  }

  // Hint button status
  const nowMs = performance.now();
  const hCheck = canUseHint(s, nowMs);
  if (state.modeId === 'zen' || s.isTutorial) {
    dom.hintBtnLabel.textContent = '提示(免费)';
    dom.btnHint.disabled = s.status !== 'playing' || shouldBlockPlayerInput(state.demo);
  } else if (!hCheck.allowed && hCheck.reason === 'cooldown') {
    dom.hintBtnLabel.textContent = `冷却 ${hCheck.cooldownSec}s`;
    dom.btnHint.disabled = true;
  } else {
    dom.hintBtnLabel.textContent = `提示(${s.hintsRemaining})`;
    dom.btnHint.disabled = !hCheck.allowed;
  }

  const achCount = getUnlockedAchievements(save).length;
  dom.achBtnLabel.textContent = `徽章 ${achCount}/${ACHIEVEMENTS.length}`;
}

function loadModeBoard(modeId, options = {}) {
  const t0 = performance.now();
  state.modeId = modeId;

  let lv;
  if (modeId === 'classic') {
    const id = Math.max(1, Math.min(TOTAL_LEVELS, Number(options.levelId) || save.currentLevel || 1));
    lv = generateLevel(id);
  } else if (modeId === 'par_challenge') {
    state.parStageId = Math.max(1, Math.min(PAR_SPECS.length, Number(options.stageId) || state.parStageId || 1));
    lv = generateParLevel(state.parStageId);
  } else if (modeId === 'time_rush') {
    const stageIndex = Number(options.stageIndex) || 1;
    const runSeed = Number(options.runSeed) || state.rushRunCounter;
    lv = generateTimeRushLevel(stageIndex, runSeed);
  } else if (modeId === 'boss') {
    state.bossId = Math.max(1, Math.min(BOSS_SPECS.length, Number(options.bossId) || state.bossId || 1));
    lv = generateBossLevel(state.bossId);
  } else if (modeId === 'zen') {
    if (options.zenTier) state.zenTier = options.zenTier;
    state.zenStage = Number(options.stageIndex) || state.zenStage || 1;
    lv = generateZenLevel(state.zenTier, state.zenStage);
  } else if (modeId === 'daily') {
    lv = generateDailyLevel(options.dateKey || getCurrentDateKey());
  } else {
    lv = generateLevel(1);
  }

  const sessionOpts = {};
  if (modeId === 'time_rush') {
    if (options.carryTimeSec !== undefined) {
      sessionOpts.carryTimeSec = options.carryTimeSec;
    } else if (state.rushTimeOverride !== null) {
      sessionOpts.timeLimitSec = state.rushTimeOverride;
    }
    if (options.carryScore !== undefined) sessionOpts.carryScore = options.carryScore;
    if (options.rushStagesCleared !== undefined) sessionOpts.rushStagesCleared = options.rushStagesCleared;
    if (options.runSeed !== undefined) sessionOpts.runSeed = options.runSeed;
  } else if (modeId === 'classic' && state.classicTimeOverride !== null && lv.timeLimitSec !== null) {
    sessionOpts.timeLimitSec = state.classicTimeOverride;
  }

  state.level = lv;
  state.board = createBoardState(lv);
  state.evalInfo = evaluateBoardState(state.board);
  state.session = createModeSession(modeId, lv, sessionOpts);
  state.activeDrag = null;
  state.pointerId = null;
  state.hasUnwoundOnce = false;
  state.lastSnagged = false;
  state.lastCinched = false;
  state.lastEvent = null;
  state.hintPull = null;
  state.hintUntilMs = 0;
  state.demo = createOnboardDemoState();
  state.startTimeMs = performance.now();
  state.lastUrgentSec = -1;
  rewardGate.reset();
  renderer.clearEffects();

  // Level 1 auto-demo: 2s ghost finger pulls out the outer glowing layer (2 -> 1), then player pulls the rest!
  if (isLevel1Onboarding(modeId, lv)) {
    startOnboardDemo(state.demo, state.board, { mode: 'extract', isOpening: true });
  } else if (isLevel2Tip(modeId, lv)) {
    // Lightweight, non-blocking Level 2 opening tip
    showBoardToast('先抽发光的那根，被压住的抽不动', 2600);
  }

  dom.winOverlay.classList.add('hidden');
  dom.failOverlay.classList.add('hidden');
  dom.rewardGateOverlay.classList.add('hidden');
  dom.app.dataset.state = 'playing';
  dom.app.dataset.level = String(lv.id);

  updateModeRibbonUI();
  updateHeaderAndTip();
  updateStatsUI();
  syncBoardLockUI();
  syncDemoControlsUI();

  // Render first frame synchronously so first paint is immediate (< 300ms budget!)
  renderer.render({
    board: state.board,
    theme: save.theme,
    palette: getCurrentPalette(),
    activeDrag: null,
    hintPull: null,
    tutorialGuide: getActiveTutorialGuide(),
    demoState: state.demo,
    nowSec: performance.now() * 0.001,
  });

  state.bootLoadMs = performance.now() - t0;
}

function getActiveTutorialGuide() {
  if (state.modeId !== 'classic' || !state.level || state.level.id !== 1) return null;
  if (state.hasUnwoundOnce || state.activeDrag) return null;
  if (!state.session || state.session.status !== 'playing') return null;
  return getRecommendedNextPull(state.board);
}

function handleWin() {
  const s = state.session;
  const elapsedMs = Math.max(100, performance.now() - state.startTimeMs);
  const res = evaluateModeClear(s, elapsedMs);
  const palette = getCurrentPalette();

  sound.playWin(state.modeId === 'boss');
  renderer.spawnWinConfetti(palette.colors, state.modeId === 'boss');
  dom.app.dataset.state = 'won';

  let newlyUnlockedPalettes = [];
  let newlyUnlockedAchievements = [];
  let streakDisplay = save.currentStreak;

  if (state.modeId === 'classic') {
    const rec = recordLevelClear(save, state.level, {
      moves: s.moves,
      elapsedMs,
      hintsUsed: s.hintsUsed,
      starCap: s.starCap,
      maxCombo: s.maxCombo,
      survivedDeadKnot: s.hadSnagCinch,
    });
    save = rec.save;
    newlyUnlockedPalettes = rec.newlyUnlockedPalettes;
    newlyUnlockedAchievements = rec.newlyUnlockedAchievements;
    streakDisplay = save.currentStreak;
    dom.winEyebrow.textContent = res.perfect ? '丝滑退绕 · 三星完美' : '毛线团已全解';
    dom.winTitle.textContent = `第 ${state.level.id} 关通关！`;
    dom.winM1Label.textContent = '抽次';
    dom.winM2Label.textContent = '用时';
    dom.winM3Label.textContent = '连胜';
    dom.winMoves.textContent = String(s.moves);
    dom.winTime.textContent = `${(elapsedMs / 1000).toFixed(1)}s`;
    dom.winStreak.textContent = String(streakDisplay);
    dom.btnWinNext.textContent = state.level.id < TOTAL_LEVELS ? '下一关 →' : '再玩第 1 关';
  } else if (state.modeId === 'par_challenge') {
    const rec = recordParClear(save, state.level.parStageId, {
      medal: res.medal,
      earnedStars: res.earnedStars,
      moves: s.moves,
      maxCombo: s.maxCombo,
      survivedDeadKnot: s.hadSnagCinch,
    });
    save = rec.save;
    newlyUnlockedPalettes = rec.newlyUnlockedPalettes;
    newlyUnlockedAchievements = rec.newlyUnlockedAchievements;
    dom.winEyebrow.textContent = res.medalLabel;
    dom.winTitle.textContent = `限步 #${state.level.parStageId} · ${res.medal} 级`;
    dom.winM1Label.textContent = '抽次/Par';
    dom.winM2Label.textContent = '用时';
    dom.winM3Label.textContent = '勋章';
    dom.winMoves.textContent = `${s.moves}/${res.parMoves}`;
    dom.winTime.textContent = `${(elapsedMs / 1000).toFixed(1)}s`;
    dom.winStreak.textContent = res.medal;
    dom.btnWinNext.textContent = state.level.parStageId < PAR_SPECS.length ? '下一题 →' : '重玩 #1';
  } else if (state.modeId === 'time_rush') {
    showBoardToast(`清团! +${res.stageScore}分 · +${res.timeBonusSec}s`, 1500);
    // Seamlessly advance immediately to next rush yarn ball!
    loadModeBoard('time_rush', {
      stageIndex: state.level.rushStage + 1,
      runSeed: s.rushRunSeed,
      carryScore: s.score,
      carryTimeSec: s.timeRemainingSec,
      rushStagesCleared: s.rushStagesCleared,
    });
    return;
  } else if (state.modeId === 'boss') {
    const rec = recordBossDefeat(save, state.level.bossId, {
      earnedStars: res.earnedStars,
      moves: s.moves,
      elapsedMs,
      maxCombo: s.maxCombo,
      survivedDeadKnot: s.hadSnagCinch,
    });
    save = rec.save;
    newlyUnlockedPalettes = rec.newlyUnlockedPalettes;
    newlyUnlockedAchievements = rec.newlyUnlockedAchievements;
    dom.winEyebrow.textContent = '👑 Boss 缠团彻底解散';
    dom.winTitle.textContent = `击败 ${state.level.name}！`;
    dom.winM1Label.textContent = '抽次';
    dom.winM2Label.textContent = '用时';
    dom.winM3Label.textContent = 'Boss进度';
    dom.winMoves.textContent = String(s.moves);
    dom.winTime.textContent = `${(elapsedMs / 1000).toFixed(1)}s`;
    dom.winStreak.textContent = `${getBossDefeatedCount(save)}/${BOSS_SPECS.length}`;
    dom.btnWinNext.textContent = state.level.bossId < BOSS_SPECS.length ? '下个 Boss →' : '回到 Boss 1';
  } else if (state.modeId === 'zen') {
    const rec = recordZenClear(save, { maxCombo: s.maxCombo });
    save = rec.save;
    newlyUnlockedPalettes = rec.newlyUnlockedPalettes;
    newlyUnlockedAchievements = rec.newlyUnlockedAchievements;
    dom.winEyebrow.textContent = '🌿 禅意舒心 · 全团散开';
    dom.winTitle.textContent = '清净解开！';
    dom.winM1Label.textContent = '抽次';
    dom.winM2Label.textContent = '用时';
    dom.winM3Label.textContent = '禅意累计';
    dom.winMoves.textContent = String(s.moves);
    dom.winTime.textContent = `${(elapsedMs / 1000).toFixed(1)}s`;
    dom.winStreak.textContent = String(save.zenCleared);
    dom.btnWinNext.textContent = '下一团 →';
  } else if (state.modeId === 'daily') {
    const rec = recordDailyClear(save, state.level.dateKey || getCurrentDateKey(), {
      moves: s.moves,
      elapsedMs,
      level: state.level,
      hintsUsed: s.hintsUsed,
      starCap: s.starCap,
      maxCombo: s.maxCombo,
      survivedDeadKnot: s.hadSnagCinch,
    });
    save = rec.save;
    newlyUnlockedAchievements = rec.newlyUnlockedAchievements;
    dom.winEyebrow.textContent = `📅 每日一团 · 连续打卡 ${rec.dailyStreak} 天`;
    dom.winTitle.textContent = '今日缠团已解开！';
    dom.winM1Label.textContent = '抽次';
    dom.winM2Label.textContent = '用时';
    dom.winM3Label.textContent = '打卡连胜';
    dom.winMoves.textContent = String(s.moves);
    dom.winTime.textContent = `${(elapsedMs / 1000).toFixed(1)}s`;
    dom.winStreak.textContent = `${rec.dailyStreak}天`;
    dom.btnWinNext.textContent = '去玩经典关 →';
  }

  // Stars display
  const starEls = dom.winStars.querySelectorAll('.star');
  starEls.forEach((el, idx) => {
    el.classList.toggle('earned', idx < res.earnedStars);
  });

  // Unlock banner
  const banners = [];
  if (newlyUnlockedPalettes.length > 0) {
    banners.push(`🎨 解锁新配色：${newlyUnlockedPalettes.map((p) => p.name).join('、')}`);
  }
  if (newlyUnlockedAchievements.length > 0) {
    sound.playAchievement();
    banners.push(`🏆 解锁成就：${newlyUnlockedAchievements.map((a) => a.name).join('、')}`);
  }
  if (banners.length > 0) {
    dom.winUnlockBanner.textContent = banners.join(' · ');
    dom.winUnlockBanner.classList.remove('hidden');
  } else {
    dom.winUnlockBanner.classList.add('hidden');
  }

  dom.winOverlay.classList.remove('hidden');
  updateStatsUI();
}

function handleFail(reason) {
  const s = state.session;
  const ev = state.evalInfo || evaluateBoardState(state.board);
  dom.app.dataset.state = 'failed';
  syncBoardLockUI();

  if (state.modeId === 'classic') {
    save = recordLevelRetryOrFail(save, state.level.id);
  } else if (state.modeId === 'time_rush') {
    const rec = recordTimeRushEnd(save, {
      totalScore: s.score,
      stagesCleared: s.rushStagesCleared,
      maxCombo: s.maxCombo,
    });
    save = rec.save;
  }

  const isTimeout = reason === 'timeout';
  const isCinchViolated = reason === 'cinch_violated';
  if (state.modeId === 'time_rush') {
    dom.failEyebrow.textContent = '⏱ 冲刺结束';
    dom.failTitle.textContent = `得分 ${s.score}`;
    dom.failDesc.textContent = `本团还差 ${ev.remainingLayers} 层缠绕，可复活加时继续冲刺。`;
    dom.failRushMetrics.classList.remove('hidden');
    dom.failRushScore.textContent = String(s.score);
    dom.failRushStages.textContent = String(s.rushStagesCleared);
    dom.failRushBest.textContent = String(save.timeRushBest.highScore);
  } else {
    dom.failRushMetrics.classList.add('hidden');
    dom.failEyebrow.textContent = isTimeout ? '⏱ 超时未解' : isCinchViolated ? '零收紧失误' : '步数用完';
    dom.failTitle.textContent = '过关失败';
    dom.failDesc.textContent = isCinchViolated
      ? `本关要求零卡点勒紧！还差 ${ev.remainingLayers} 层缠绕。`
      : `还差 ${ev.remainingLayers} 层缠绕，盘面已锁定。`;
  }

  refreshFailReviveUI();
  dom.failOverlay.classList.remove('hidden');
  updateStatsUI();
}

function refreshFailReviveUI() {
  const q = getDailyReviveStatus(save, getCurrentDateKey());
  const gMode = rewardGate.getMode();
  if (q.remainingFree > 0) {
    dom.failReviveMeta.textContent = `今日免费复活：剩余 ${q.remainingFree}/${q.dailyQuota} 次 · 保留当前已抽层数`;
    dom.btnFailRevive.textContent = `免费复活 (${q.remainingFree}/${q.dailyQuota})`;
    dom.btnFailRevive.disabled = false;
  } else if (gMode === REWARD_GATE_MODES.PLACEHOLDER) {
    dom.failReviveMeta.textContent = `今日免费复活已用完 (0/${q.dailyQuota}) · 可通过占位倒计时继续`;
    dom.btnFailRevive.textContent = '激励复活（占位）';
    dom.btnFailRevive.disabled = false;
  } else {
    dom.failReviveMeta.textContent = `今日免费复活已用完 (0/${q.dailyQuota}) · 激励占位已关闭`;
    dom.btnFailRevive.textContent = '复活已用完';
    dom.btnFailRevive.disabled = true;
  }
}

function updateRewardGateUI() {
  const gs = rewardGate.getState();
  if (gs.status === 'active' || gs.status === 'completed') {
    dom.rewardGateOverlay.classList.remove('hidden');
    const secText = gs.status === 'completed' ? '0s' : `${Math.ceil(gs.remainingSec)}s`;
    dom.gateCountdown.textContent = secText;
    dom.gateProgressFill.style.width = `${(gs.progress * 100).toFixed(1)}%`;
    if (gs.status === 'completed') {
      dom.gateTitle.textContent = '复活已就绪';
      dom.btnGateClaim.disabled = false;
      dom.btnGateClaim.textContent = '立即复活继续';
    } else {
      dom.gateTitle.textContent = '正在准备复活机会';
      dom.btnGateClaim.disabled = true;
      dom.btnGateClaim.textContent = `等待 ${Math.ceil(gs.remainingSec)}s…`;
    }
  } else {
    dom.rewardGateOverlay.classList.add('hidden');
  }
}

function settleUnwindMove(unwoundResult, { fromDemo = false } = {}) {
  const s = state.session;
  const layersBefore = state.evalInfo.remainingLayers;
  state.evalInfo = evaluateBoardState(state.board);
  const layersAfter = state.evalInfo.remainingLayers;
  const isHalf = Boolean(unwoundResult.halfUnwound);

  if (fromDemo) {
    state.lastSnagged = false;
    state.lastCinched = false;
    state.lastEvent = 'demo_unwound';
    state.hintPull = null;
    state.hintUntilMs = 0;

    if (unwoundResult.slipAnim) {
      renderer.addSlipAnimation(unwoundResult.slipAnim);
      if (Array.isArray(unwoundResult.extraSlipAnims)) {
        for (const extra of unwoundResult.extraSlipAnims) {
          renderer.addSlipAnimation(extra);
        }
      }
      const ep = unwoundResult.slipAnim.exitPoint;
      renderer.spawnFloatingText(ep.x, ep.y - 16, '演示完成！轮到你啦', '#2CA58D');
    }
    sound.playUnwindSlip(layersAfter, 1, save.theme);
    showBoardToast('轮到你啦！按住发光的线头，往箭头方向拖出去', 2600);
    bumpElement(dom.statLayersPill);
    updateStatsUI();
    syncDemoControlsUI();
    if (state.evalInfo.isCleared) {
      s.status = 'won';
      handleWin();
    }
    return;
  }

  const outcome = applyPullResult(s, {
    layersBefore,
    layersAfter,
    unwound: !isHalf,
    halfUnwound: isHalf,
    snagged: false,
    cinched: false,
    isCleared: state.evalInfo.isCleared,
    goalType: state.evalInfo.goalType,
  });

  state.hasUnwoundOnce = true;
  resetOnboardIdle(state.demo);
  state.lastSnagged = false;
  state.lastCinched = false;
  state.lastEvent = unwoundResult.event || (isHalf ? 'half_unwound' : 'unwound');
  state.hintPull = null;
  state.hintUntilMs = 0;

  if (isHalf) {
    const ep = unwoundResult.exitPoint || { x: BOARD_W * 0.5, y: BOARD_H * 0.44 };
    renderer.spawnFloatingText(ep.x, ep.y - 16, '松开一半！再抽一次', '#7C3AED');
    showBoardToast('厚圈已松动一半，再抽一次彻底滑出！', 1400);
  } else if (unwoundResult.slipAnim) {
    renderer.addSlipAnimation(unwoundResult.slipAnim);
    if (Array.isArray(unwoundResult.extraSlipAnims)) {
      for (const extra of unwoundResult.extraSlipAnims) {
        renderer.addSlipAnimation(extra);
      }
    }
    const ep = unwoundResult.slipAnim.exitPoint;
    const label = unwoundResult.twinReleased
      ? '双股联解!'
      : unwoundResult.action === 'thread_back'
        ? '回穿脱环!'
        : unwoundResult.action === 'pull_bight'
          ? '活结弹开!'
          : outcome.combo >= 3
            ? `连抽 x${outcome.combo}!`
            : state.evalInfo.isCleared
              ? '全解!'
              : '退绕!';
    renderer.spawnFloatingText(ep.x, ep.y - 16, label, '#2CA58D');
  }

  sound.playUnwindSlip(layersAfter, outcome.combo, save.theme);
  if (outcome.combo >= 3) sound.playComboChime(outcome.combo);
  if (outcome.bossPhaseChanged) {
    sound.playBossPhase(outcome.bossPhase);
    showBoardToast(`👑 Boss 进入阶段 ${outcome.bossPhase}！`, 1500);
  }

  bumpElement(dom.statLayersPill);
  updateStatsUI();
  syncDemoControlsUI();

  if (outcome.cleared) {
    handleWin();
  } else if (outcome.failed) {
    handleFail(outcome.failReason);
  }
}

const SNAG_MESSAGES = {
  twist_tighten: { float: '麻花越拧越紧!', toast: '拧麻花不能连抽同一股！请交替抽另一股线头！' },
  thread_jam: { float: '环内有穿线!', toast: '圆环里还穿着线！先把穿环线反向穿回洞口！' },
  wrong_action_thread: { float: '请反向回穿!', toast: '线穿在洞口里，往外拉会卡死！请拖回洞口反向穿出！' },
  choke_snag: { float: '被活结勒死!', toast: '这根线被活结套扣勒住了！先抽开打结那根的凸出弯环！' },
  hitch_tighten: { float: '拉错线尾了!', toast: '拉活结线尾会越拉越死！请捏住凸出的弯环耳往外抽！' },
  choke_trap_triggered: { float: '牵连勒紧!', toast: '先抽这根会勒紧内层邻线！请先抽出内层安全线！' },
  braid_jam: { float: '辫芯被锁!', toast: '三股辫须先解左右两侧编股，再抽中央锁芯！' },
  forbidden_color: { float: '禁碰警戒色!', toast: '请先解完目标指定色线，暂不可触碰警戒色线！' },
  side_blocked: { float: '该侧被挡!', toast: '受侧挡栏限制，请朝开放方向一侧顺势抽出！' },
};

function settleSnagCinch(snagResult) {
  const s = state.session;
  const layersBefore = state.evalInfo.remainingLayers;
  state.evalInfo = evaluateBoardState(state.board);
  const layersAfter = state.evalInfo.remainingLayers;

  const outcome = applyPullResult(s, {
    layersBefore,
    layersAfter,
    unwound: false,
    snagged: true,
    cinched: true,
    isCleared: false,
    goalType: state.evalInfo.goalType,
  });

  state.lastSnagged = true;
  state.lastCinched = true;
  state.lastEvent = snagResult.blockEvent || snagResult.event || 'snag_cinch';
  sound.playTighten(s.penaltyEnabled);

  const sp = snagResult.snagPoint || { x: BOARD_W * 0.5, y: BOARD_H * 0.44 };
  renderer.triggerSnagFeedback(sp.x, sp.y, snagResult.blockerLayerId, true);

  const customMsg = SNAG_MESSAGES[snagResult.blockEvent];
  if (s.penaltyEnabled) {
    const label = customMsg
      ? `${customMsg.float}${outcome.timePenaltySec > 0 ? ` -${outcome.timePenaltySec}s` : ' +1步'}`
      : outcome.timePenaltySec > 0
        ? `卡住收紧! -${outcome.timePenaltySec}s`
        : '卡住收紧! +1步';
    renderer.spawnFloatingText(sp.x, sp.y - 14, label, '#D9434F');
    showBoardToast(customMsg ? customMsg.toast : '被上层压住还硬拉，毛线在卡点勒紧受罚！', 1750);
  } else {
    renderer.spawnFloatingText(sp.x, sp.y - 14, customMsg ? customMsg.float : '被压住了!', '#D97706');
    showBoardToast(customMsg ? customMsg.toast : '这根线被上层压住了，先抽压在最上面的线头！', 1750);
  }

  updateStatsUI();

  if (outcome.failed) {
    handleFail(outcome.failReason);
  }
}

// =========================================================================
// Pointer Input: Pinch & Pull Visible Free Ends, Hitch Bights, & Thread-Back
// =========================================================================
function onPointerDown(ev) {
  if (!state.session || state.session.status !== 'playing' || isBoardLocked() || shouldBlockPlayerInput(state.demo)) return;
  if (state.pointerId !== null) return;

  const pt = renderer.screenToBoard(ev.clientX, ev.clientY);
  const hit = hitTestInteractables(state.board, pt.x, pt.y);

  if (!hit) {
    // Player touched the tangled core body instead of a visible free end or bight -> guide them!
    renderer.pulseAllFreeEnds();
    sound.playBlocked();
    showBoardToast(
      isLevel1Onboarding(state.modeId, state.level)
        ? '按住发光的线头，往箭头方向拖出去'
        : '请捏住外露的发光线头或活结弯环操作！',
      1400
    );
    return;
  }

  if (hit.targetKind === 'decoy') {
    const dec = state.board.decoyEnds?.find((d) => d.id === hit.decoyId);
    if (dec) dec.wobbleMs = 360;
    state.lastSnagged = true;
    state.lastEvent = 'decoy_slip';
    sound.playBlocked();
    renderer.spawnFloatingText(hit.pos.x, hit.pos.y - 14, '假线头!', '#D97706');
    showBoardToast('这是回折假线头！请认准发光真线头或活结弯环！', 1550);
    return;
  }

  if (hit.targetKind === 'buried_end') {
    state.lastSnagged = true;
    state.lastEvent = 'buried_end';
    sound.playBlocked();
    renderer.triggerSnagFeedback(hit.pos.x, hit.pos.y, hit.blockerLayerId, false);
    renderer.spawnFloatingText(hit.pos.x, hit.pos.y - 14, '线头被埋!', '#D97706');
    showBoardToast('线头被压埋在圈下捏不到！先抽开压住它的上层！', 1600);
    return;
  }

  const grabKind = hit.targetKind === 'bight' ? 'bight' : 'free_end';
  const drag = beginPull(state.board, hit.strandId, pt.x, pt.y, grabKind);
  if (!drag) return;

  state.activeDrag = drag;
  state.pointerId = ev.pointerId;
  try {
    dom.canvas.setPointerCapture(ev.pointerId);
  } catch {
    // synthetic mouse events in headless browsers may not support pointer capture
  }

  if (drag.wasBlocked && isLevel1Onboarding(state.modeId, state.level)) {
    // Immediate clear explanation when tapping a locked/pinned end on Level 1
    const tip = hit.freeEnd || hit.pos || pt;
    renderer.triggerSnagFeedback(tip.x, tip.y, drag.blockerLayerId, false);
    renderer.pulseAllFreeEnds();
    renderer.spawnFloatingText(tip.x, tip.y - 14, '被压住了!', '#D97706');
    showBoardToast('这根被压住了，先拖发光的那根！', 1700);
    sound.playBlocked();
  } else {
    if (!drag.wasBlocked) {
      resetOnboardIdle(state.demo);
    }
    sound.playGrab(save.theme);
  }
}

function onPointerMove(ev) {
  if (!state.activeDrag || ev.pointerId !== state.pointerId) return;
  if (!state.session || state.session.status !== 'playing' || isBoardLocked() || shouldBlockPlayerInput(state.demo)) return;

  const pt = renderer.screenToBoard(ev.clientX, ev.clientY);
  const res = updatePull(state.board, state.activeDrag, pt.x, pt.y);

  if (res.event === 'unwound' || res.event === 'half_unwound') {
    state.activeDrag = null;
    state.pointerId = null;
    settleUnwindMove(res);
    return;
  }

  if (res.event === 'snag_cinch') {
    settleSnagCinch(res);
    return;
  }

  if (res.event === 'elastic_rebound') {
    const now = performance.now();
    if (now - state.lastElasticToastMs > 1600) {
      showBoardToast('往箭头方向拖出去哦', 1400);
      state.lastElasticToastMs = now;
    }
    return;
  }

  if (res.event === 'pulling' && (res.progress || 0) > 0.05) {
    resetOnboardIdle(state.demo);
  }

  if (res.snagged) {
    state.lastSnagged = true;
    state.lastEvent = res.event;
    const now = performance.now();
    if (res.snagPoint) {
      renderer.triggerSnagFeedback(res.snagPoint.x, res.snagPoint.y, res.blockerLayerId || null, false);
    }
    if (now - state.lastSnagAudioMs > 260) {
      sound.playBlocked();
      state.lastSnagAudioMs = now;
    }
    if (now - state.lastSnagToastMs > 1600) {
      const msg = SNAG_MESSAGES[res.event];
      showBoardToast(
        msg
          ? msg.toast
          : res.event === 'wrong_direction'
            ? '环口带方向限制！请顺着箭头切线方向往外抽'
            : '被上层毛线压住卡住了！先抽压在上面的线头',
        1550
      );
      state.lastSnagToastMs = now;
    }
    state.session.knotState = 'snagged';
    updateStatsUI();
    return;
  }
}

function onPointerUp(ev) {
  if (!state.activeDrag || ev.pointerId !== state.pointerId) return;
  if (shouldBlockPlayerInput(state.demo)) {
    state.activeDrag = null;
    state.pointerId = null;
    return;
  }
  const drag = state.activeDrag;
  state.activeDrag = null;
  state.pointerId = null;

  const res = endPull(state.board, drag);
  if (res.event === 'unwound' || res.event === 'half_unwound') {
    settleUnwindMove(res);
  } else {
    sound.playDrop();
    if (!state.session || state.session.status === 'playing') {
      if (state.session && state.session.knotState === 'snagged') {
        state.session.knotState = 'ready';
      }
      updateStatsUI();
    }
  }
}

// =========================================================================
// Modals, Sheets & Controls
// =========================================================================
function openLevelsSheet() {
  renderLevelsSheet();
  dom.levelsModal.classList.remove('hidden');
}

function renderLevelsSheet() {
  const cleared = getClearedCount(save);
  const totalStars = getTotalStars(save);
  dom.progressSummary.textContent = `已通关 ${cleared}/${TOTAL_LEVELS} · 总星数 ★ ${totalStars}`;

  const today = getCurrentDateKey();
  const doneToday = Boolean(save.dailyCompleted && save.dailyCompleted[today]);
  dom.dailyCardTitle.textContent = doneToday ? `今日已解开 (${today})` : `今日缠团 (${today})`;
  dom.dailyCardMeta.textContent = `离线唯一种子 · 连续打卡 ${save.dailyStreak || 0} 天`;

  dom.hubTabs.querySelectorAll('.sheet-tab').forEach((t) => {
    t.classList.toggle('active', t.dataset.hub === state.hubTab);
  });

  dom.chaptersList.innerHTML = '';

  if (state.hubTab === 'classic') {
    for (const ch of CHAPTERS) {
      const box = document.createElement('div');
      box.className = 'chapter-card';
      const head = document.createElement('div');
      head.className = 'chapter-head';
      head.innerHTML = `<strong style="color:${ch.color}">第 ${ch.id} 章 · ${ch.name}</strong><span>${ch.subtitle}</span>`;
      box.appendChild(head);

      const grid = document.createElement('div');
      grid.className = 'levels-grid';
      for (let id = ch.start; id <= ch.end; id++) {
        const spec = LEVEL_SPECS[id - 1];
        const btn = document.createElement('button');
        btn.type = 'button';
        const st = Number(save.stars[String(id)]) || 0;
        const isCurrent = state.modeId === 'classic' && state.level && state.level.id === id;
        btn.className = `lv-cell${st > 0 ? ' cleared' : ''}${isCurrent ? ' current' : ''}`;
        btn.innerHTML = `<span class="lv-num">${id}</span><span class="lv-stars">${'★'.repeat(st)}${'☆'.repeat(3 - st)}</span>`;
        const twName = TWIST_INFO[spec.newTwist]?.name || '';
        btn.title = `${spec.name} (${spec.strandCount}股 ${spec.layerCount}层${twName ? ` · ${twName}` : ''})`;
        btn.addEventListener('click', () => {
          dom.levelsModal.classList.add('hidden');
          loadModeBoard('classic', { levelId: id });
        });
        grid.appendChild(btn);
      }
      box.appendChild(grid);
      dom.chaptersList.appendChild(box);
    }
  } else if (state.hubTab === 'par') {
    const grid = document.createElement('div');
    grid.className = 'mode-stage-list';
    for (const spec of PAR_SPECS) {
      const rec = save.parCleared[String(spec.stageId)];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `mode-stage-card${rec ? ' cleared' : ''}`;
      btn.innerHTML = `<strong>限步 #${spec.stageId} · ${spec.name}</strong><small>${spec.strandCount}股 · ${spec.layerCount}层 · Par ${spec.parMoves}${rec ? ` · 最佳 ${rec.medal}` : ''}</small>`;
      btn.addEventListener('click', () => {
        dom.levelsModal.classList.add('hidden');
        loadModeBoard('par_challenge', { stageId: spec.stageId });
      });
      grid.appendChild(btn);
    }
    dom.chaptersList.appendChild(grid);
  } else if (state.hubTab === 'boss') {
    const grid = document.createElement('div');
    grid.className = 'mode-stage-list';
    for (const spec of BOSS_SPECS) {
      const rec = save.bossDefeated[String(spec.bossId)];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `mode-stage-card${rec ? ' cleared' : ''}`;
      btn.innerHTML = `<strong>👑 Boss ${spec.bossId} · ${spec.name}</strong><small>${spec.subtitle} · ${spec.layerCount}层${rec ? ` · ★${rec.stars}` : ''}</small>`;
      btn.addEventListener('click', () => {
        dom.levelsModal.classList.add('hidden');
        loadModeBoard('boss', { bossId: spec.bossId });
      });
      grid.appendChild(btn);
    }
    dom.chaptersList.appendChild(grid);
  }
}

function renderPaletteSheet() {
  const totalStars = getTotalStars(save);
  dom.paletteStarsInfo.textContent = `当前累计星数 ★ ${totalStars}（跨模式累计解锁配色）`;
  dom.paletteGrid.innerHTML = '';

  for (const p of PALETTES) {
    const unlocked = isPaletteUnlocked(save, p.id);
    const active = save.palette === p.id;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `palette-card${active ? ' active' : ''}${unlocked ? '' : ' locked'}`;
    btn.disabled = !unlocked;
    const swatches = p.colors.slice(0, 5).map((c) => `<span class="swatch" style="background:${c}"></span>`).join('');
    btn.innerHTML = `<div class="swatches">${swatches}</div><strong>${p.name}</strong><small>${unlocked ? (active ? '使用中' : '已解锁') : `需 ★${p.unlockStars}`}</small>`;
    btn.addEventListener('click', () => {
      if (!unlocked) return;
      save = updatePreferences(save, { palette: p.id });
      applyThemeAndPaletteUI();
      renderPaletteSheet();
    });
    dom.paletteGrid.appendChild(btn);
  }
}

function renderAchievementsSheet() {
  const unlocked = new Set(getUnlockedAchievements(save));
  dom.achSummary.textContent = `已解锁 ${unlocked.size}/${ACHIEVEMENTS.length} 枚荣誉徽章`;
  dom.achievementsGrid.innerHTML = '';

  for (const a of ACHIEVEMENTS) {
    const got = unlocked.has(a.id);
    const card = document.createElement('div');
    card.className = `ach-card${got ? ' unlocked' : ''}`;
    card.innerHTML = `<span class="ach-icon">${a.icon}</span><div><strong>${a.name}</strong><small>${a.desc}</small></div>`;
    dom.achievementsGrid.appendChild(card);
  }
}

function handleRestart() {
  if (state.modeId === 'classic') {
    save = recordLevelRetryOrFail(save, state.level.id);
    loadModeBoard('classic', { levelId: state.level.id });
  } else if (state.modeId === 'par_challenge') {
    loadModeBoard('par_challenge', { stageId: state.level.parStageId });
  } else if (state.modeId === 'time_rush') {
    state.rushRunCounter += 1;
    loadModeBoard('time_rush', { stageIndex: 1, runSeed: state.rushRunCounter });
  } else if (state.modeId === 'boss') {
    loadModeBoard('boss', { bossId: state.level.bossId });
  } else if (state.modeId === 'zen') {
    loadModeBoard('zen', { zenTier: state.zenTier, stageIndex: state.zenStage });
  } else if (state.modeId === 'daily') {
    loadModeBoard('daily', { dateKey: state.level.dateKey || getCurrentDateKey() });
  }
}

function handleNext() {
  if (state.modeId === 'classic') {
    const nextId = state.level.id < TOTAL_LEVELS ? state.level.id + 1 : 1;
    loadModeBoard('classic', { levelId: nextId });
  } else if (state.modeId === 'par_challenge') {
    const nextId = state.level.parStageId < PAR_SPECS.length ? state.level.parStageId + 1 : 1;
    loadModeBoard('par_challenge', { stageId: nextId });
  } else if (state.modeId === 'time_rush') {
    loadModeBoard('time_rush', {
      stageIndex: state.level.rushStage + 1,
      runSeed: state.session.rushRunSeed,
      carryScore: state.session.score,
      carryTimeSec: state.session.timeRemainingSec,
      rushStagesCleared: state.session.rushStagesCleared,
    });
  } else if (state.modeId === 'boss') {
    const nextId = state.level.bossId < BOSS_SPECS.length ? state.level.bossId + 1 : 1;
    loadModeBoard('boss', { bossId: nextId });
  } else if (state.modeId === 'zen') {
    state.zenStage += 1;
    loadModeBoard('zen', { zenTier: state.zenTier, stageIndex: state.zenStage });
  } else if (state.modeId === 'daily') {
    loadModeBoard('classic', { levelId: save.currentLevel || 1 });
  }
}

function handleHintClick() {
  if (shouldBlockPlayerInput(state.demo)) return;
  const nowMs = performance.now();
  const res = consumeHint(state.session, nowMs);
  if (!res.ok) {
    if (res.reason === 'cooldown') showBoardToast(`提示冷却中 (${res.cooldownSec}s)`, 1100);
    else if (res.reason === 'no_charges') showBoardToast('本关提示次数已用完', 1200);
    return;
  }
  const rec = getRecommendedNextPull(state.board);
  if (rec) {
    state.hintPull = rec;
    state.hintUntilMs = nowMs + HINT_CONFIG.durationMs;

    // Level 1 free hint: directly demonstrate (or complete outer layer) with ghost finger!
    if (isLevel1Onboarding(state.modeId, state.level)) {
      const rem = state.evalInfo ? state.evalInfo.remainingLayers : 0;
      const mode = rem > 1 ? 'extract' : 'preview';
      startOnboardDemo(state.demo, state.board, { mode, isReplay: true });
      syncDemoControlsUI();
      showBoardToast(
        mode === 'extract'
          ? '免费提示：已为你演示并抽出最外层！'
          : '免费提示：按住发光的线头，跟着箭头拖出去！',
        2200
      );
      updateStatsUI();
      return;
    }

    const actionLabel = rec.action === 'pull_bight'
      ? '已高亮可抽的活结弯环耳！'
      : rec.action === 'thread_back'
        ? '已高亮穿环线头，请反向拖回洞口！'
        : '已高亮当前最佳可抽线头！';
    showBoardToast(
      res.isFree ? actionLabel : `${actionLabel}（本关星级封顶 2★）`,
      1800
    );
  }
  updateStatsUI();
}

function handleReviveClick() {
  const res = beginRevive({
    session: state.session,
    save,
    dateKey: getCurrentDateKey(),
    rewardGate,
  });
  save = res.save;
  if (res.action === 'revived_free') {
    if (state.board) state.board.cinchViolated = false;
    dom.failOverlay.classList.add('hidden');
    dom.app.dataset.state = 'playing';
    syncBoardLockUI();
    updateStatsUI();
    showBoardToast('免费复活成功！继续逐层抽解', 1600);
  } else if (res.action === 'open_reward_gate') {
    updateRewardGateUI();
    syncBoardLockUI();
  } else {
    showBoardToast('复活通道已关闭，可免费重开本关', 1500);
  }
}

function wireEvents() {
  dom.canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);

  dom.btnTheme.addEventListener('click', () => {
    const next = save.theme === 'yarn' ? 'earbud' : 'yarn';
    save = updatePreferences(save, { theme: next });
    applyThemeAndPaletteUI();
  });

  dom.pickYarn.addEventListener('click', () => {
    save = updatePreferences(save, { theme: 'yarn' });
    applyThemeAndPaletteUI();
  });

  dom.pickEarbud.addEventListener('click', () => {
    save = updatePreferences(save, { theme: 'earbud' });
    applyThemeAndPaletteUI();
  });

  dom.btnSound.addEventListener('click', () => {
    const next = !save.soundEnabled;
    save = updatePreferences(save, { soundEnabled: next });
    sound.setEnabled(next);
    applyThemeAndPaletteUI();
  });

  dom.btnLevels.addEventListener('click', openLevelsSheet);
  dom.btnCloseLevels.addEventListener('click', () => dom.levelsModal.classList.add('hidden'));
  dom.levelsModal.addEventListener('click', (e) => {
    if (e.target === dom.levelsModal) dom.levelsModal.classList.add('hidden');
  });

  dom.hubTabs.addEventListener('click', (e) => {
    const btn = e.target.closest('.sheet-tab');
    if (!btn) return;
    state.hubTab = btn.dataset.hub;
    renderLevelsSheet();
  });

  dom.btnPlayDaily.addEventListener('click', () => {
    dom.levelsModal.classList.add('hidden');
    loadModeBoard('daily', { dateKey: getCurrentDateKey() });
  });

  dom.btnPalette.addEventListener('click', () => {
    renderPaletteSheet();
    dom.paletteModal.classList.remove('hidden');
  });
  dom.btnClosePalette.addEventListener('click', () => dom.paletteModal.classList.add('hidden'));
  dom.paletteModal.addEventListener('click', (e) => {
    if (e.target === dom.paletteModal) dom.paletteModal.classList.add('hidden');
  });

  dom.gateModePlaceholder.addEventListener('click', () => {
    rewardGate.setMode(REWARD_GATE_MODES.PLACEHOLDER);
    save = updatePreferences(save, { rewardGateMode: REWARD_GATE_MODES.PLACEHOLDER });
    applyThemeAndPaletteUI();
  });
  dom.gateModeOff.addEventListener('click', () => {
    rewardGate.setMode(REWARD_GATE_MODES.OFF);
    save = updatePreferences(save, { rewardGateMode: REWARD_GATE_MODES.OFF });
    applyThemeAndPaletteUI();
  });

  dom.btnAchievements.addEventListener('click', () => {
    renderAchievementsSheet();
    dom.achievementsModal.classList.remove('hidden');
  });
  dom.btnCloseAch.addEventListener('click', () => dom.achievementsModal.classList.add('hidden'));
  dom.achievementsModal.addEventListener('click', (e) => {
    if (e.target === dom.achievementsModal) dom.achievementsModal.classList.add('hidden');
  });

  dom.modeRibbon.addEventListener('click', (e) => {
    const tab = e.target.closest('.mode-tab');
    if (!tab) return;
    const mode = tab.dataset.mode;
    if (mode === 'classic') loadModeBoard('classic', { levelId: save.currentLevel || 1 });
    else if (mode === 'par_challenge') loadModeBoard('par_challenge', { stageId: state.parStageId });
    else if (mode === 'time_rush') {
      state.rushRunCounter += 1;
      loadModeBoard('time_rush', { stageIndex: 1, runSeed: state.rushRunCounter });
    } else if (mode === 'boss') loadModeBoard('boss', { bossId: state.bossId });
    else if (mode === 'zen') loadModeBoard('zen', { zenTier: state.zenTier, stageIndex: state.zenStage });
    else if (mode === 'daily') loadModeBoard('daily', { dateKey: getCurrentDateKey() });
  });

  dom.zenBar.addEventListener('click', (e) => {
    const chip = e.target.closest('.zen-chip');
    if (!chip) return;
    state.zenTier = chip.dataset.zenTier;
    state.zenStage = 1;
    loadModeBoard('zen', { zenTier: state.zenTier, stageIndex: 1 });
  });

  dom.btnRestart.addEventListener('click', handleRestart);
  dom.btnHint.addEventListener('click', handleHintClick);
  if (dom.btnDemoSkip) {
    dom.btnDemoSkip.addEventListener('click', () => {
      cancelOnboardDemo(state.demo, state.board);
      state.evalInfo = evaluateBoardState(state.board);
      syncDemoControlsUI();
      updateStatsUI();
      if (state.board) {
        renderer.render({
          board: state.board,
          theme: save.theme,
          palette: getCurrentPalette(),
          activeDrag: null,
          hintPull: state.hintPull,
          tutorialGuide: getActiveTutorialGuide(),
          demoState: state.demo,
          nowSec: performance.now() * 0.001,
        });
      }
    });
  }
  if (dom.btnDemoReplay) {
    dom.btnDemoReplay.addEventListener('click', () => {
      if (!state.board || !state.session || state.session.status !== 'playing') return;
      const rem = state.evalInfo ? state.evalInfo.remainingLayers : 0;
      const mode = rem > 1 ? 'extract' : 'preview';
      startOnboardDemo(state.demo, state.board, { mode, isReplay: true });
      syncDemoControlsUI();
      updateStatsUI();
    });
  }
  dom.btnNextQuick.addEventListener('click', handleNext);
  dom.btnWinRetry.addEventListener('click', handleRestart);
  dom.btnWinNext.addEventListener('click', handleNext);
  dom.btnFailRetry.addEventListener('click', handleRestart);
  dom.btnFailRevive.addEventListener('click', handleReviveClick);

  dom.btnGateCancel.addEventListener('click', () => {
    rewardGate.cancel('user_cancelled');
    updateRewardGateUI();
    syncBoardLockUI();
  });

  dom.btnGateClaim.addEventListener('click', () => {
    const res = finalizeRewardGateRevive({
      session: state.session,
      save,
      dateKey: getCurrentDateKey(),
      rewardGate,
    });
    save = res.save;
    if (res.ok && res.granted) {
      if (state.board) state.board.cinchViolated = false;
      dom.rewardGateOverlay.classList.add('hidden');
      dom.failOverlay.classList.add('hidden');
      dom.app.dataset.state = 'playing';
      syncBoardLockUI();
      updateStatsUI();
      showBoardToast('复活成功！继续抽解毛线团', 1600);
    }
  });

  window.addEventListener('resize', resizeCanvas);
}

// =========================================================================
// Main 60fps Loop
// =========================================================================
function tick(nowMs) {
  const dt = Math.min(50, Math.max(0, nowMs - state.lastFrameMs));
  state.lastFrameMs = nowMs;
  const dtSec = dt / 1000;

  // Tick rewardGate countdown if open
  const gs = rewardGate.getState();
  if (gs.status === 'active') {
    rewardGate.tick(dtSec);
    updateRewardGateUI();
  }

  // Tick timed modes
  if (state.session && state.session.status === 'playing' && state.session.timeLimitSec !== null) {
    const tRes = tickModeTimer(state.session, dtSec);
    if (tRes.expired) {
      handleFail('timeout');
    } else {
      const whole = Math.ceil(tRes.remainingSec);
      if (whole <= 5 && whole > 0 && whole !== state.lastUrgentSec) {
        state.lastUrgentSec = whole;
        sound.playTickUrgent();
      }
      dom.timerCount.textContent = `${tRes.remainingSec.toFixed(1)}s`;
      dom.timerPill.classList.toggle('urgent', tRes.remainingSec <= 15);
    }
  }

  // Expire hint highlight cleanly & update hint button cooldown
  if (state.hintPull && nowMs >= state.hintUntilMs) {
    state.hintPull = null;
  }
  if (state.session && state.session.hintCooldownUntilMs > 0 && nowMs <= state.session.hintCooldownUntilMs + 150) {
    updateStatsUI();
  }

  renderer.updateEffects(dt);
  if (state.board) {
    stepBoardSpin(state.board, dtSec);
  }

  // Step Level 1 auto-demo OR 8-second idle replay
  if (state.board && state.demo.active) {
    const dRes = stepOnboardDemo(state.demo, state.board, dt);
    if (dRes.unwoundResult) {
      settleUnwindMove(dRes.unwoundResult, { fromDemo: true });
    }
    if (dRes.finished) {
      syncDemoControlsUI();
      updateStatsUI();
    }
  } else if (
    state.board &&
    state.session &&
    state.session.status === 'playing' &&
    isLevel1Onboarding(state.modeId, state.level)
  ) {
    const idleRes = tickOnboardIdle(state.demo, state.board, dt, {
      enabled: true,
      isDragging: Boolean(state.activeDrag),
    });
    if (idleRes.triggered) {
      showBoardToast('再看一次：按住发光的线头，往箭头方向拖出去', 2200);
      syncDemoControlsUI();
      updateStatsUI();
    }
  }

  if (state.board) {
    renderer.render({
      board: state.board,
      theme: save.theme,
      palette: getCurrentPalette(),
      activeDrag: state.activeDrag,
      hintPull: state.hintPull,
      tutorialGuide: getActiveTutorialGuide(),
      demoState: state.demo,
      nowSec: nowMs * 0.001,
    });
  }

  requestAnimationFrame(tick);
}

// =========================================================================
// E2E & Debug Inspection Bridge (Zero Gameplay Cheats)
// =========================================================================
function exposeBridge() {
  window.__UNTANGLE__ = {
    getState() {
      const ev = state.board ? evaluateBoardState(state.board) : null;
      const strands = state.board
        ? state.board.strands.map((s) => {
            const top = getTopRemainingLayerForStrand(state.board, s.id);
            const blockInfo = top ? getBlockReason(state.board, top) : null;
            return {
              id: s.id,
              colorIndex: s.colorIndex,
              freeEnd: { ...s.freeEnd },
              coiledLength: s.coiledLength,
              freeLength: s.freeLength,
              totalLength: s.totalLength,
              pulledTrayLength: s.pulledTrayLength,
              isCompletelyFree: s.isCompletelyFree,
              topLayerId: top ? top.id : null,
              blocked: top ? isLayerBlocked(state.board, top) : false,
              buried: top ? isLayerBuried(state.board, top) : false,
              blockReason: blockInfo ? blockInfo.reason : null,
              requiredAction: top ? top.requiredAction : null,
              bightPoint: top && top.bightPoint ? { ...top.bightPoint } : null,
              bightPullDir: top && top.bightPullDir ? { ...top.bightPullDir } : null,
              eyeletCenter: top && top.eyeletCenter ? { ...top.eyeletCenter } : null,
              pullDirection: top ? { ...top.pullDirection } : null,
              twoStage: top ? Boolean(top.twoStage) : false,
            };
          })
        : [];
      const layers = state.board
        ? state.board.layers.map((l) => ({
            id: l.id,
            strandId: l.strandId,
            order: l.order,
            kind: l.kind,
            requiredAction: l.requiredAction,
            unwound: l.unwound,
            pinnedBy: [...l.pinnedBy],
            buriedBy: [...(l.buriedBy || [])],
            chokedBy: [...(l.chokedBy || [])],
            threadedBy: [...(l.threadedBy || [])],
            braidLockedBy: [...(l.braidLockedBy || [])],
            pullProgress: l.pullProgress,
            exitPoint: { ...l.exitPoint },
            pullDirection: { ...l.pullDirection },
            snagPoint: { ...l.snagPoint },
            bightPoint: l.bightPoint ? { ...l.bightPoint } : null,
            eyeletCenter: l.eyeletCenter ? { ...l.eyeletCenter } : null,
          }))
        : [];

      return {
        modeId: state.modeId,
        levelId: state.level ? state.level.id : null,
        tangleType: state.level ? state.level.tangleType : null,
        wrapKind: state.level ? state.level.wrapKind : null,
        newTwist: state.level ? state.level.newTwist : null,
        goal: state.board ? state.board.goal : null,
        sideConstraint: state.board ? state.board.sideConstraint : null,
        coreSpinAngle: state.board ? state.board.coreSpinAngle : 0,
        pegs: state.board ? state.board.pegs.map((p) => ({ ...p })) : [],
        chokeTraps: state.board ? state.board.chokeTraps.map((t) => ({ ...t })) : [],
        decoyEnds: state.board ? state.board.decoyEnds.map((d) => ({ ...d, pos: { ...d.pos } })) : [],
        theme: save.theme,
        palette: save.palette,
        status: state.session ? state.session.status : null,
        failReason: state.session ? state.session.failReason : null,
        boardLocked: isBoardLocked(),
        demoActive: Boolean(state.demo?.active),
        demoMode: state.demo?.mode || null,
        demoPhase: state.demo?.phase || 'idle',
        demoReplayCount: state.demo?.replayCount || 0,
        openingDemoCompleted: Boolean(state.demo?.openingDemoCompleted),
        bootLoadMs: state.bootLoadMs,
        moves: state.session ? state.session.moves : 0,
        moveLimit: state.session ? state.session.moveLimit : null,
        timeLimitSec: state.session ? state.session.timeLimitSec : null,
        timeRemainingSec: state.session ? state.session.timeRemainingSec : null,
        hintsRemaining: state.session ? state.session.hintsRemaining : 0,
        hintsUsed: state.session ? state.session.hintsUsed : 0,
        starCap: state.session ? state.session.starCap : 3,
        revivesUsed: state.session ? state.session.revivesUsed : 0,
        lastSnagged: state.lastSnagged,
        lastCinched: state.lastCinched,
        lastEvent: state.lastEvent,
        remainingLayers: ev ? ev.remainingLayers : 0,
        totalLayers: ev ? ev.totalLayers : 0,
        unwoundLayers: ev ? ev.unwoundLayers : 0,
        isCleared: ev ? ev.isCleared : false,
        lengthConserved: ev ? ev.lengthConserved : true,
        tailGeometricCrossings: ev ? ev.tailGeometricCrossings : 0,
        solutionOrder: state.level ? [...state.level.solutionOrder] : [],
        solutionSteps: state.level ? state.level.solutionSteps.map((s) => ({ ...s })) : [],
        recommendedPull: state.board ? getRecommendedNextPull(state.board) : null,
        strands,
        layers,
        dailyRevive: getDailyReviveStatus(save, getCurrentDateKey()),
        rewardGate: rewardGate.getState(),
      };
    },
    boardToClient(bx, by) {
      const rect = dom.canvas.getBoundingClientRect();
      return {
        x: rect.left + (bx / BOARD_W) * rect.width,
        y: rect.top + (by / BOARD_H) * rect.height,
      };
    },
    setRewardGateMode(mode) {
      rewardGate.setMode(mode);
      save = updatePreferences(save, { rewardGateMode: rewardGate.getMode() });
      applyThemeAndPaletteUI();
      return rewardGate.getMode();
    },
  };
}

// =========================================================================
// Boot & URL Query Routing (?level=N, ?mode=..., ?stage=N, ?time=N, ?gateSec=N, ?rewardGate=...)
// =========================================================================
function init() {
  const params = new URLSearchParams(window.location.search);
  const gateSecParam = Number(params.get('gateSec'));
  const gateModeParam = params.get('rewardGate');

  if (gateModeParam === REWARD_GATE_MODES.OFF || gateModeParam === REWARD_GATE_MODES.PLACEHOLDER) {
    save = updatePreferences(save, { rewardGateMode: gateModeParam });
  }
  rewardGate = createRewardGate({
    mode: save.rewardGateMode || REVIVE_CONFIG.rewardGateDefaultMode,
    countdownSec: gateSecParam > 0 ? gateSecParam : REVIVE_CONFIG.rewardGateCountdownSec,
    timeoutSec: REVIVE_CONFIG.rewardGateTimeoutSec,
  });

  const timeParam = Number(params.get('time'));
  if (timeParam > 0) {
    state.rushTimeOverride = timeParam;
    state.classicTimeOverride = timeParam;
  }

  const dateParam = params.get('date');
  if (dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam)) {
    state.dateOverride = dateParam;
  }

  applyThemeAndPaletteUI();
  resizeCanvas();
  wireEvents();
  exposeBridge();

  const modeParam = params.get('mode');
  const levelParam = Number(params.get('level'));
  const stageParam = Number(params.get('stage'));

  if (modeParam === 'par_challenge') {
    loadModeBoard('par_challenge', { stageId: stageParam || 1 });
  } else if (modeParam === 'time_rush') {
    loadModeBoard('time_rush', { stageIndex: 1, runSeed: 1 });
  } else if (modeParam === 'boss') {
    loadModeBoard('boss', { bossId: stageParam || 1 });
  } else if (modeParam === 'zen') {
    loadModeBoard('zen', { zenTier: params.get('tier') || 'flow', stageIndex: 1 });
  } else if (modeParam === 'daily') {
    loadModeBoard('daily', { dateKey: getCurrentDateKey() });
  } else if (levelParam >= 1 && levelParam <= TOTAL_LEVELS) {
    loadModeBoard('classic', { levelId: levelParam });
  } else {
    loadModeBoard('classic', { levelId: save.currentLevel || 1 });
  }

  requestAnimationFrame(tick);
}

init();
