// Main game controller & UI wiring (ES Module, zero external dependencies)

import {
  BOARD_W,
  BOARD_H,
  THEMES,
  PALETTES,
  CHAPTERS,
  MECHANIC_INFO,
} from './constants.js';
import { formatLocalDateKey } from './rng.js';
import { findCrossings } from './geometry.js';
import {
  cloneRopes,
  dragRopeNode,
  settleRope,
  hitTestRopes,
  isNodeGrabbable,
} from './physics.js';
import {
  TOTAL_LEVELS,
  LEVEL_SPECS,
  generateLevel,
  generateDailyLevel,
} from './levels.js';
import {
  loadSave,
  getTotalStars,
  getClearedCount,
  isPaletteUnlocked,
  recordLevelClear,
  recordDailyClear,
  recordLevelRetryOrFail,
  updatePreferences,
} from './storage.js';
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
  statCrossingsPill: $('stat-crossings-pill'),
  crossingCount: $('crossing-count'),
  statMovesPill: $('stat-moves-pill'),
  movesLabel: $('moves-label'),
  movesCount: $('moves-count'),
  streakPill: $('streak-pill'),
  streakCount: $('streak-count'),
  nearWinBanner: $('near-win-banner'),
  mechanicTip: $('mechanic-tip'),
  mechanicTipTag: $('mechanic-tip-tag'),
  mechanicTipText: $('mechanic-tip-text'),
  boardToast: $('board-toast'),
  winOverlay: $('win-overlay'),
  winEyebrow: $('win-eyebrow'),
  winTitle: $('win-title'),
  winStars: $('win-stars'),
  winMoves: $('win-moves'),
  winTime: $('win-time'),
  winStreak: $('win-streak'),
  winUnlockBanner: $('win-unlock-banner'),
  btnWinRetry: $('btn-win-retry'),
  btnWinNext: $('btn-win-next'),
  failOverlay: $('fail-overlay'),
  failDesc: $('fail-desc'),
  btnFailRetry: $('btn-fail-retry'),
  btnRestart: $('btn-restart'),
  btnHint: $('btn-hint'),
  btnDaily: $('btn-daily'),
  dailyBtnLabel: $('daily-btn-label'),
  btnNextQuick: $('btn-next-quick'),
  levelsModal: $('levels-modal'),
  btnCloseLevels: $('btn-close-levels'),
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
};

let save = loadSave();
const sound = new SoundEngine(save.soundEnabled);
const renderer = new BoardRenderer(dom.canvas);

const state = {
  level: null,
  ropes: [],
  crossings: [],
  moves: 0,
  status: 'playing', // 'playing' | 'won' | 'failed'
  startTimeMs: 0,
  activeDrag: null,
  hasInteracted: false,
  hintMove: null,
  hintUntilMs: 0,
  toastTimer: null,
  lastFrameMs: performance.now(),
};

function getCurrentPalette() {
  return PALETTES.find((p) => p.id === save.palette) || PALETTES[0];
}

function applyThemeAndPaletteUI() {
  const palette = getCurrentPalette();
  const theme = THEMES[save.theme] || THEMES.earbud;
  document.body.classList.toggle('theme-dark', Boolean(palette.isDark));
  dom.themeIcon.textContent = theme.icon;
  dom.themeLabel.textContent = theme.name;
  dom.btnSound.textContent = save.soundEnabled ? '🔊' : '🔇';
  dom.pickEarbud.classList.toggle('active', save.theme === 'earbud');
  dom.pickYarn.classList.toggle('active', save.theme === 'yarn');
}

function showBoardToast(message, durationMs = 1700) {
  dom.boardToast.textContent = message;
  dom.boardToast.classList.remove('hidden');
  if (state.toastTimer) clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => {
    dom.boardToast.classList.add('hidden');
  }, durationMs);
}

function updateNearWinBanner() {
  const c = state.crossings.length;
  const initC = state.level ? state.level.initialCrossings : 0;
  if (state.status !== 'playing' || c === 0) {
    dom.nearWinBanner.classList.add('hidden');
    return;
  }
  if (c === 1) {
    dom.nearWinBanner.textContent = '🔥 只差最后 1 处交叉！';
    dom.nearWinBanner.classList.remove('hidden');
  } else if (c === 2 && state.hasInteracted) {
    dom.nearWinBanner.textContent = '✨ 还差 2 处交叉！';
    dom.nearWinBanner.classList.remove('hidden');
  } else if (c === 3 && initC >= 10 && state.hasInteracted) {
    dom.nearWinBanner.textContent = '快解开了！还差 3 处交叉';
    dom.nearWinBanner.classList.remove('hidden');
  } else {
    dom.nearWinBanner.classList.add('hidden');
  }
}

function updateMechanicTip() {
  const lv = state.level;
  if (!lv || !lv.newMechanic || state.hasInteracted) {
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

function updateStatusHUD() {
  const lv = state.level;
  if (!lv) return;

  dom.app.dataset.state = state.status;
  dom.app.dataset.level = lv.isDaily ? 'daily' : String(lv.id);
  dom.app.dataset.crossings = String(state.crossings.length);

  dom.levelBadge.textContent = lv.isDaily ? '每日一关' : `第 ${lv.id} 关`;
  dom.levelName.textContent = lv.isDaily ? lv.dailyDate : lv.name;

  dom.crossingCount.textContent = String(state.crossings.length);
  dom.statCrossingsPill.classList.toggle('clear', state.crossings.length === 0);

  if (lv.moveLimit !== null) {
    const left = Math.max(0, lv.moveLimit - state.moves);
    dom.movesLabel.textContent = '剩余';
    dom.movesCount.textContent = String(left);
    dom.statMovesPill.classList.toggle('warn', left <= 3 && left > 1);
    dom.statMovesPill.classList.toggle('danger', left <= 1);
  } else {
    dom.movesLabel.textContent = '步数';
    dom.movesCount.textContent = String(state.moves);
    dom.statMovesPill.classList.remove('warn', 'danger');
  }

  if ((save.currentStreak || 0) >= 2) {
    dom.streakCount.textContent = `${save.currentStreak}连胜`;
    dom.streakPill.classList.remove('hidden');
  } else {
    dom.streakPill.classList.add('hidden');
  }

  const today = formatLocalDateKey();
  const dailyDone = Boolean(save.dailyCompleted && save.dailyCompleted[today]);
  dom.dailyBtnLabel.textContent = dailyDone ? '今日已通' : '每日一关';

  const canGoNext = !lv.isDaily && lv.id < TOTAL_LEVELS && (state.status === 'won' || lv.id < save.unlockedLevel);
  dom.btnNextQuick.disabled = !canGoNext;
  dom.btnNextQuick.classList.toggle('ready', state.status === 'won' && canGoNext);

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
  if (state.status !== 'playing') return null;
  if (state.hintMove && nowMs < state.hintUntilMs) {
    return state.hintMove;
  }
  // Level 1 automatic tutorial guide until first successful drag
  if (state.level && state.level.id === 1 && !state.hasInteracted && state.level.solutionMoves.length > 0) {
    const first = state.level.solutionMoves[0];
    const rope = state.ropes.find((r) => r.id === first.ropeId);
    if (rope) {
      return {
        ropeId: first.ropeId,
        nodeIdx: first.nodeIdx,
        from: { ...rope.nodes[first.nodeIdx] },
        waypoints: first.waypoints,
      };
    }
  }
  return null;
}

function renderNow(nowMs = performance.now()) {
  if (!state.level) return;
  const palette = getCurrentPalette();
  const lv = state.level;
  renderer.render({
    ropes: state.ropes,
    pegs: lv.pegs,
    crossings: state.crossings,
    theme: save.theme,
    palette,
    activeDrag: state.activeDrag,
    guideMove: getActiveGuideMove(nowMs),
    highlightPegs: lv.newMechanic === 'peg' && !state.hasInteracted,
    highlightLocked: lv.newMechanic === 'locked_rope' && !state.hasInteracted,
    nowMs,
  });
}

function loadLevelObject(levelObj, { syncUrl = false } = {}) {
  state.level = levelObj;
  state.ropes = cloneRopes(levelObj.initialRopes);
  state.crossings = findCrossings(state.ropes);
  state.moves = 0;
  state.status = 'playing';
  state.startTimeMs = performance.now();
  state.activeDrag = null;
  state.hasInteracted = false;
  state.hintMove = null;
  state.hintUntilMs = 0;

  renderer.clearEffects();
  dom.winOverlay.classList.add('hidden');
  dom.failOverlay.classList.add('hidden');
  dom.boardToast.classList.add('hidden');

  if (syncUrl && !levelObj.isDaily && typeof window !== 'undefined' && window.history) {
    const url = new URL(window.location.href);
    if (url.searchParams.has('level')) {
      url.searchParams.set('level', String(levelObj.id));
      window.history.replaceState(null, '', url.toString());
    }
  }

  updateStatusHUD();
  renderNow();
}

function startCampaignLevel(levelId, options = {}) {
  const clamped = Math.max(1, Math.min(TOTAL_LEVELS, Math.floor(Number(levelId) || 1)));
  const lv = generateLevel(clamped);
  loadLevelObject(lv, options);
}

function startDailyChallenge() {
  const today = formatLocalDateKey();
  const lv = generateDailyLevel(today);
  loadLevelObject(lv);
}

function restartCurrentLevel({ countAsPenalty = true } = {}) {
  if (!state.level) return;
  if (countAsPenalty && state.status !== 'won' && state.hasInteracted && !state.level.isDaily) {
    save = recordLevelRetryOrFail(save, state.level.id);
  }
  // Instant zero-alloc-wait reset (< 10ms)
  loadLevelObject(state.level);
}

function handleWin() {
  state.status = 'won';
  const elapsedMs = Math.max(100, Math.round(performance.now() - state.startTimeMs));
  const palette = getCurrentPalette();
  renderer.spawnWinConfetti(palette.colors);
  sound.playWin();

  let earnedStars = 3;
  let newlyUnlocked = [];

  if (state.level.isDaily) {
    const res = recordDailyClear(save, state.level.dailyDate, {
      moves: Math.max(1, state.moves),
      elapsedMs,
      level: state.level,
    });
    save = res.save;
    earnedStars = res.earnedStars;
    dom.winEyebrow.textContent = `每日挑战达成 · 连胜 ${res.dailyStreak} 天`;
    dom.winTitle.textContent = '今日解线成功！';
    dom.btnWinNext.textContent = '回到主线 →';
  } else {
    const res = recordLevelClear(save, state.level, {
      moves: Math.max(1, state.moves),
      elapsedMs,
    });
    save = res.save;
    earnedStars = res.earnedStars;
    newlyUnlocked = res.newlyUnlockedPalettes;
    dom.winEyebrow.textContent = earnedStars === 3 ? '完美三星' : '解开成功';
    dom.winTitle.textContent = state.level.id === TOTAL_LEVELS ? '全部 32 关通关！' : `第 ${state.level.id} 关通过！`;
    dom.btnWinNext.textContent = state.level.id < TOTAL_LEVELS ? '下一关 →' : '查看进度';
  }

  const starEls = dom.winStars.querySelectorAll('.star');
  starEls.forEach((el, idx) => {
    el.classList.toggle('earned', idx < earnedStars);
  });

  dom.winMoves.textContent = String(Math.max(1, state.moves));
  dom.winTime.textContent = `${(elapsedMs / 1000).toFixed(1)}s`;
  dom.winStreak.textContent = `${save.currentStreak}`;

  if (newlyUnlocked.length > 0) {
    const names = newlyUnlocked.map((p) => `「${p.name}」`).join('、');
    dom.winUnlockBanner.textContent = `🎨 解锁新配色：${names}`;
    dom.winUnlockBanner.classList.remove('hidden');
  } else {
    dom.winUnlockBanner.classList.add('hidden');
  }

  updateStatusHUD();
  dom.winOverlay.classList.remove('hidden');

  // Pre-warm next level off the critical win frame so Next Level tap is < 5ms!
  if (!state.level.isDaily && state.level.id < TOTAL_LEVELS) {
    const nextId = state.level.id + 1;
    setTimeout(() => {
      try {
        generateLevel(nextId);
      } catch {
        // Ignore
      }
    }, 30);
  }
}

function handleOutOfMoves() {
  state.status = 'failed';
  if (!state.level.isDaily) {
    save = recordLevelRetryOrFail(save, state.level.id);
  }
  sound.playBlocked();
  dom.failDesc.textContent = `还剩 ${state.crossings.length} 处交叉，立刻重开一把过！`;
  updateStatusHUD();
  dom.failOverlay.classList.remove('hidden');
}

function triggerHint() {
  if (!state.level || state.status !== 'playing') return;
  const lv = state.level;

  // Prefer a currently crossing draggable rope and guide it toward its home pocket
  let targetRopeId = -1;
  if (state.crossings.length > 0) {
    for (let i = 0; i < state.crossings.length; i++) {
      const c = state.crossings[i];
      const rA = state.ropes.find((r) => r.id === c.ropeA);
      const rB = state.ropes.find((r) => r.id === c.ropeB);
      if (rA && !rA.locked) {
        targetRopeId = rA.id;
        break;
      }
      if (rB && !rB.locked) {
        targetRopeId = rB.id;
        break;
      }
    }
  }

  if (targetRopeId === -1 && lv.solutionMoves.length > 0) {
    targetRopeId = lv.solutionMoves[0].ropeId;
  }

  const rope = state.ropes.find((r) => r.id === targetRopeId);
  if (!rope) return;

  const nodeIdx = 10;
  const dest = lv.homeTargets[rope.id] || lv.solvedRopes[rope.id].nodes[nodeIdx];
  state.hintMove = {
    ropeId: rope.id,
    nodeIdx,
    from: { ...rope.nodes[nodeIdx] },
    waypoints: [{ x: dest.x, y: dest.y }],
  };
  state.hintUntilMs = performance.now() + 3400;
  showBoardToast('按虚线方向拖动高亮绳身试试！', 2000);
}

// Pointer / Touch Drag Handling
function onPointerDown(e) {
  if (state.status !== 'playing' || !state.level) return;
  if (e.button !== undefined && e.button !== 0) return;

  const pt = renderer.screenToBoard(e.clientX, e.clientY);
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
      // Ignore synthetic events without active pointerId
    }
  }

  state.activeDrag = {
    pointerId: e.pointerId,
    ropeIndex: hit.ropeIndex,
    nodeIndex: hit.nodeIndex,
    startX: pt.x,
    startY: pt.y,
    moved: false,
  };
  dom.canvas.classList.add('dragging');
  sound.playGrab();
}

function onPointerMove(e) {
  const drag = state.activeDrag;
  if (!drag || state.status !== 'playing') return;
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
  dragRopeNode(rope, drag.nodeIndex, pt.x, pt.y, state.level.pegs);
  const nextCrossings = findCrossings(state.ropes);

  if (nextCrossings.length < prevCrossings.length) {
    // Spawn sparkles at resolved crossings
    const palette = getCurrentPalette();
    const ropeColor = palette.colors[rope.colorIndex % palette.colors.length];
    const diffCount = Math.min(3, prevCrossings.length - nextCrossings.length);
    for (let i = 0; i < diffCount; i++) {
      const lost = prevCrossings[i];
      if (lost) renderer.spawnUncrossSparkles(lost.x, lost.y, ropeColor);
    }
    sound.playUncross(nextCrossings.length);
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
  state.activeDrag = null;
  dom.canvas.classList.remove('dragging');

  if (dom.canvas.releasePointerCapture) {
    try {
      dom.canvas.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events
    }
  }

  if (state.status !== 'playing') return;

  // Settle gently with zero spring-back before evaluating win
  settleRope(rope, state.level.pegs, 4);
  state.crossings = findCrossings(state.ropes);

  if (drag.moved) {
    state.moves += 1;
    sound.playDrop();
  }

  updateStatusHUD();
  renderNow();

  if (state.crossings.length === 0) {
    handleWin();
  } else if (state.level.moveLimit !== null && state.moves >= state.level.moveLimit) {
    handleOutOfMoves();
  }
}

// Level Select Sheet Rendering
function renderLevelsModal() {
  const totalStars = getTotalStars(save);
  const clearedCount = getClearedCount(save);
  dom.progressSummary.textContent = `已通关 ${clearedCount}/${TOTAL_LEVELS} · 总星数 ★ ${totalStars}/${TOTAL_LEVELS * 3} · 最高连胜 🔥 ${save.bestStreak}`;

  const today = formatLocalDateKey();
  const dailyRecord = save.dailyCompleted && save.dailyCompleted[today];
  dom.dailyCardTitle.textContent = dailyRecord
    ? `今日挑战已完成 (${'★'.repeat(dailyRecord.stars)})`
    : `今日挑战 · ${today}`;
  dom.dailyCardMeta.textContent = `同日同种子离线生成 · 连续打卡 ${save.dailyStreak || 0} 天`;
  dom.btnPlayDaily.textContent = dailyRecord ? '重玩' : '开玩';

  dom.chaptersList.innerHTML = '';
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
      const isCurrent = state.level && !state.level.isDaily && state.level.id === id;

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
  dom.paletteStarsInfo.textContent = `当前总星数 ★ ${totalStars} · 收集星星解锁更多配色`;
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
      .slice(0, 5)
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

// Responsive Board Resize
function resizeBoard() {
  const rect = dom.boardStage.getBoundingClientRect();
  const availW = Math.max(240, rect.width - 4);
  const availH = Math.max(300, rect.height - 4);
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

  if (state.level && !state.activeDrag) {
    for (let i = 0; i < state.ropes.length; i++) {
      if (state.ropes[i].settleRemaining > 0) {
        settleRope(state.ropes[i], state.level.pegs, 1);
      }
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

dom.btnRestart.addEventListener('click', () => restartCurrentLevel({ countAsPenalty: true }));
dom.btnWinRetry.addEventListener('click', () => restartCurrentLevel({ countAsPenalty: false }));
dom.btnFailRetry.addEventListener('click', () => restartCurrentLevel({ countAsPenalty: false }));

dom.btnWinNext.addEventListener('click', () => {
  if (state.level.isDaily) {
    startCampaignLevel(save.currentLevel);
  } else if (state.level.id < TOTAL_LEVELS) {
    startCampaignLevel(state.level.id + 1, { syncUrl: true });
  } else {
    dom.winOverlay.classList.add('hidden');
    renderLevelsModal();
    dom.levelsModal.classList.remove('hidden');
  }
});

dom.btnNextQuick.addEventListener('click', () => {
  if (!state.level || state.level.isDaily) return;
  if (state.level.id < TOTAL_LEVELS) {
    startCampaignLevel(state.level.id + 1, { syncUrl: true });
  }
});

dom.btnHint.addEventListener('click', triggerHint);

dom.btnDaily.addEventListener('click', () => {
  startDailyChallenge();
});

dom.btnPlayDaily.addEventListener('click', () => {
  dom.levelsModal.classList.add('hidden');
  startDailyChallenge();
});

dom.btnLevels.addEventListener('click', () => {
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
    levelId: state.level ? (state.level.isDaily ? 'daily' : state.level.id) : null,
    status: state.status,
    crossings: state.crossings.length,
    moves: state.moves,
    theme: save.theme,
    palette: save.palette,
    boardWidth: BOARD_W,
    boardHeight: BOARD_H,
    solutionMoves: state.level ? state.level.solutionMoves : [],
  }),
  boardToClient: (bx, by) => {
    const rect = dom.canvas.getBoundingClientRect();
    return {
      x: rect.left + (bx / BOARD_W) * rect.width,
      y: rect.top + (by / BOARD_H) * rect.height,
    };
  },
};

// Boot!
applyThemeAndPaletteUI();

const params = new URLSearchParams(window.location.search);
const urlLevel = params.get('level');
if (urlLevel && /^\d+$/.test(urlLevel)) {
  const n = Math.max(1, Math.min(TOTAL_LEVELS, parseInt(urlLevel, 10)));
  startCampaignLevel(n);
} else {
  startCampaignLevel(save.currentLevel || 1);
}

resizeBoard();
requestAnimationFrame(tick);
