// 详情页场景（独立文件，按 container.md 详情页规范实现）：
// - 承接 Feed 共享进度（sharedSession），冷启动同样可直接完整游玩
// - 安全区 arena 内开放流畅单指拖绳手势，严格避开左侧返回、右侧 44pt 个人页热区与右下角音频开关
// - 画内状态切换（play / levels / skins），零弹窗、零 Toast、零底部 Tabbar、零文字输入
// - 所有可点热区 >= 88x88，前 3 关界面极简无锁定项干扰

import { sharedSession } from '../shared/game-state.js';
import { CHAPTERS, LEVEL_SPECS } from '../shared/levels.js';
import {
  arenaToNorm,
  drawBackdropBands,
  drawBoardSurface,
  drawPillButton,
  drawPuzzleDynamic,
  drawStarsRow,
  drawText,
  hitRect,
  roundRectPath,
} from '../shared/renderer.js';
import { MATERIALS, SKINS, getSkinById } from '../shared/skins.js';

const MIN_HIT = 88;
const ROPE_HIT_RADIUS_NORM = 0.075; // 大于屏宽 5% 要求，手指拾取极舒适

let detailMeta = { chapters: 5, totalLevels: 30 };

export async function prepareScene() {
  try {
    const res = await fetch('detail/assets/arena.json');
    if (res.ok) {
      detailMeta = await res.json();
    }
  } catch {
    // 离线兜底使用内置常量
  }
}

export function createScene() {
  let app = null;
  let bgCache = null;
  let cacheKey = '';
  let mode = 'play'; // 'play' | 'levels' | 'skins'
  let selectedChapter = 1;
  let dragId = null;
  let pressedBtnId = null;
  let layoutBoxRef = null;
  let layoutCache = null;

  function computeLayout() {
    const box = app.box;
    if (layoutBoxRef === box && layoutCache) return layoutCache;
    const w = box.right - box.left;
    const h = box.bottom - box.top;
    const cx = (box.left + box.right) * 0.5;

    const headerH = Math.min(164, Math.max(120, h * 0.17));
    const actionH = Math.max(MIN_HIT, Math.min(96, h * 0.11));
    const gap = 14;
    const arenaTop = box.top + headerH;
    const arenaAvailH = Math.max(240, h - headerH - actionH - gap * 2);
    const arenaW = Math.min(w - 12, arenaAvailH * 1.02);
    const arenaH = Math.min(arenaAvailH, arenaW * 1.12);
    const arena = {
      x: cx - arenaW * 0.5,
      y: arenaTop + (arenaAvailH - arenaH) * 0.5,
      w: arenaW,
      h: arenaH,
    };

    const actionY = arena.y + arena.h + gap;
    const buttons2 = makeRowButtons(box.left, actionY, w, actionH, 2, 16);
    const buttons4 = makeRowButtons(box.left, actionY, w, actionH, 4, 10);

    // 选关视图布局（全安全区画内视图，无弹窗遮罩）
    const backBtn = { x: box.left, y: box.top + 8, w: Math.max(108, MIN_HIT), h: MIN_HIT };
    const chapY = box.top + 112;
    const chapBtns = makeRowButtons(box.left, chapY, w, MIN_HIT, 5, 8);
    const gridTop = chapY + MIN_HIT + 18;
    const gridH = Math.max(300, box.bottom - gridTop - 12);
    const levelCards = makeGridCards(box.left, gridTop, w, gridH, 2, 3, 14);

    // 外观视图布局
    const matY = box.top + 114;
    const matBtns = makeRowButtons(box.left, matY, w, MIN_HIT, 2, 16);
    const skinTop = matY + MIN_HIT + 20;
    const skinH = Math.max(300, box.bottom - skinTop - 12);
    const skinCards = makeGridCards(box.left, skinTop, w, skinH, 2, 3, 14);

    layoutBoxRef = box;
    layoutCache = {
      box,
      w,
      h,
      cx,
      headerH,
      arena,
      buttons2,
      buttons4,
      backBtn,
      chapBtns,
      levelCards,
      matBtns,
      skinCards,
    };
    return layoutCache;
  }

  function makeRowButtons(left, y, totalW, h, count, gap) {
    const bw = Math.max(MIN_HIT, (totalW - gap * (count - 1)) / count);
    const actualW = bw * count + gap * (count - 1);
    const startX = left + (totalW - actualW) * 0.5;
    const out = [];
    for (let i = 0; i < count; i++) {
      out.push({ x: startX + i * (bw + gap), y, w: bw, h });
    }
    return out;
  }

  function makeGridCards(left, top, totalW, totalH, cols, rows, gap) {
    const cw = Math.max(MIN_HIT, (totalW - gap * (cols - 1)) / cols);
    const ch = Math.max(MIN_HIT, (totalH - gap * (rows - 1)) / rows);
    const out = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        out.push({
          x: left + c * (cw + gap),
          y: top + r * (ch + gap),
          w: cw,
          h: ch,
        });
      }
    }
    return out;
  }

  function activeActionButtons(lay) {
    const st = sharedSession.state;
    const isEarlyClean = st.store.state.unlockedLevel <= 3 && !st.isDaily && st.levelId <= 3;

    if (st.status === 'won') {
      return [
        { id: 'next', label: st.isDaily ? '继续主线' : '下一关', rect: lay.buttons2[0], accent: true },
        { id: 'restart', label: '重玩刷星', rect: lay.buttons2[1], accent: false },
      ];
    }
    if (st.status === 'failed') {
      return [
        { id: 'restart', label: '一键重开', rect: lay.buttons2[0], accent: true },
        { id: 'levels', label: '换一关', rect: lay.buttons2[1], accent: false },
      ];
    }
    if (isEarlyClean) {
      const matLabel = st.store.state.material === 'earphone' ? '切换毛线' : '切换耳机线';
      return [
        { id: 'restart', label: '重开', rect: lay.buttons2[0], accent: false },
        { id: 'material', label: matLabel, rect: lay.buttons2[1], accent: false },
      ];
    }
    return [
      { id: 'restart', label: '重开', rect: lay.buttons4[0], accent: false },
      { id: 'levels', label: '选关', rect: lay.buttons4[1], accent: false },
      { id: 'skins', label: '外观', rect: lay.buttons4[2], accent: false },
      { id: 'daily', label: st.isDaily ? '主线' : '每日', rect: lay.buttons4[3], accent: false },
    ];
  }

  function handleActionButton(id) {
    const st = sharedSession.state;
    if (id === 'restart') {
      sharedSession.restart();
    } else if (id === 'next') {
      sharedSession.nextLevel();
    } else if (id === 'material') {
      st.store.toggleMaterial();
    } else if (id === 'levels') {
      selectedChapter = Math.max(1, Math.min(CHAPTERS.length, st.level?.chapter || 1));
      mode = 'levels';
      dragId = null;
    } else if (id === 'skins') {
      mode = 'skins';
      dragId = null;
    } else if (id === 'daily') {
      if (st.isDaily) {
        sharedSession.loadLevel(st.store.state.unlockedLevel || 1);
      } else {
        sharedSession.loadDaily();
      }
    }
    app.vibrate();
    app.invalidate();
  }

  function syncBgCacheKey() {
    const st = sharedSession.state;
    const nextKey = `${mode}|${st.store.state.activeSkin}|${st.store.state.material}`;
    if (nextKey !== cacheKey) {
      cacheKey = nextKey;
      bgCache?.invalidate();
    }
  }

  return {
    mount(hostApp) {
      app = hostApp;
      bgCache = app.createLayerCache({ scope: 'scene' });
      cacheKey = '';
      mode = 'play';
      dragId = null;
      pressedBtnId = null;
      layoutBoxRef = null;
      layoutCache = null;
      // 支持 dev 浏览器直达指定关卡：?level=N
      if (typeof location !== 'undefined' && location.search) {
        const m = /[?&]level=(\d+)/.exec(location.search);
        if (m) {
          const lv = Math.max(1, Math.min(LEVEL_SPECS.length, Number(m[1]) || 1));
          sharedSession.loadLevel(lv);
        }
      }
    },

    unmount() {
      dragId = null;
      pressedBtnId = null;
      sharedSession.cancelDrag();
      layoutBoxRef = null;
      layoutCache = null;
      bgCache?.dispose();
      bgCache = null;
      app = null;
    },

    onLayout() {
      dragId = null;
      pressedBtnId = null;
      sharedSession.cancelDrag();
      layoutBoxRef = null;
      layoutCache = null;
      bgCache?.invalidate();
    },

    cancelPress() {
      dragId = null;
      pressedBtnId = null;
      sharedSession.cancelDrag();
    },

    update(dt) {
      if (mode !== 'play') return false;
      return sharedSession.tick(dt);
    },

    onPointer(type, p, e) {
      if (!app || !app.box) return;
      const lay = computeLayout();

      // ---------------- 选关画内视图 ----------------
      if (mode === 'levels') {
        if (type !== 'pointerdown') return;
        if (hitRect(p, lay.backBtn)) {
          mode = 'play';
          app.vibrate();
          app.invalidate();
          return;
        }
        for (let i = 0; i < lay.chapBtns.length; i++) {
          if (hitRect(p, lay.chapBtns[i])) {
            selectedChapter = i + 1;
            app.vibrate();
            app.invalidate();
            return;
          }
        }
        const chap = CHAPTERS[selectedChapter - 1] || CHAPTERS[0];
        const unlocked = sharedSession.store.state.unlockedLevel;
        for (let i = 0; i < lay.levelCards.length; i++) {
          const lvId = chap.startLevel + i;
          if (lvId > chap.endLevel) continue;
          if (hitRect(p, lay.levelCards[i]) && lvId <= unlocked) {
            sharedSession.loadLevel(lvId);
            mode = 'play';
            app.vibrate();
            app.invalidate();
            return;
          }
        }
        return;
      }

      // ---------------- 外观画内视图 ----------------
      if (mode === 'skins') {
        if (type !== 'pointerdown') return;
        if (hitRect(p, lay.backBtn)) {
          mode = 'play';
          app.vibrate();
          app.invalidate();
          return;
        }
        for (let i = 0; i < lay.matBtns.length; i++) {
          if (hitRect(p, lay.matBtns[i])) {
            sharedSession.store.setMaterial(MATERIALS[i].id);
            app.vibrate();
            app.invalidate();
            return;
          }
        }
        for (let i = 0; i < lay.skinCards.length && i < SKINS.length; i++) {
          if (hitRect(p, lay.skinCards[i])) {
            const skin = SKINS[i];
            if (sharedSession.store.selectSkin(skin.id)) {
              app.vibrate();
              app.invalidate();
            }
            return;
          }
        }
        return;
      }

      // ---------------- 游玩主视图（安全区内自由拖动软绳） ----------------
      if (type === 'pointerdown') {
        // 先检查操作按钮
        const actions = activeActionButtons(lay);
        for (let i = 0; i < actions.length; i++) {
          if (hitRect(p, actions[i].rect)) {
            pressedBtnId = actions[i].id;
            handleActionButton(actions[i].id);
            return;
          }
        }
        // 再检查棋盘内拖动（绝不拦截 app.box 之外的边缘宿主手势）
        if (hitRect(p, lay.arena) && sharedSession.state.status === 'playing') {
          const norm = arenaToNorm(p, lay.arena);
          if (sharedSession.beginDrag(norm, ROPE_HIT_RADIUS_NORM)) {
            dragId = e.pointerId;
            app.vibrate();
            app.invalidate();
          }
        }
        return;
      }

      if (type === 'pointerup' || type === 'pointercancel') {
        pressedBtnId = null;
      }

      if (e.pointerId !== dragId) return;
      if (type === 'pointermove') {
        const norm = arenaToNorm(p, lay.arena);
        sharedSession.moveDrag(norm);
        app.invalidate();
      } else {
        dragId = null;
        if (sharedSession.endDrag()) {
          app.vibrate();
        }
        app.invalidate();
      }
    },

    render(ctx) {
      if (!app) return;
      const st = sharedSession.state;
      const skinId = st.store.state.activeSkin;
      const material = st.store.state.material;
      const cw = app.canvas.width;
      const ch = app.canvas.height;
      const logicalW = Math.max(1, window.innerWidth || Math.round(cw / app.dpr));
      const logicalH = Math.max(1, window.innerHeight || Math.round(ch / app.dpr));

      syncBgCacheKey();

      if (bgCache) {
        bgCache.resize(logicalW, logicalH, app.dpr);
        if (bgCache.dirty) {
          bgCache.render(
            ctx,
            function (bctx) {
              drawBackdropBands(bctx, bgCache.canvas.width, bgCache.canvas.height, skinId);
              if (app.box && mode === 'play') {
                const lay = computeLayout();
                app.applyDesignTransform(bctx);
                drawBoardSurface(bctx, lay.arena, skinId, material);
              }
            },
            null,
            null
          );
        } else {
          bgCache.restore(ctx, null);
        }
      } else {
        drawBackdropBands(ctx, cw, ch, skinId);
      }

      if (!app.box) return;
      const lay = computeLayout();
      const font = app.font;
      app.applyDesignTransform(ctx);

      if (mode === 'levels') {
        renderLevelsView(ctx, lay, font);
        return;
      }
      if (mode === 'skins') {
        renderSkinsView(ctx, lay, font);
        return;
      }

      if (!bgCache) {
        drawBoardSurface(ctx, lay.arena, skinId, material);
      }

      // ---------------- 顶部状态栏（严格位于 app.box 内） ----------------
      const lv = st.level;
      const topY1 = lay.box.top + 30;
      const topY2 = lay.box.top + 78;
      const topY3 = lay.box.top + 124;

      const titleText = lv ? lv.title : '解线';
      drawText(ctx, font, titleText, lay.cx, topY1, Math.min(38, lay.w * 0.068), '#ffffff', 'center', lay.w);

      // 关键指标行：交叉数 / 步数（或限步） / 连胜
      const limitStr = lv && lv.moveLimit !== null ? `${st.moves}/${lv.moveLimit}步` : `${st.moves}步`;
      const streakStr = st.store.state.streak > 0 ? ` · 连胜${st.store.state.streak}` : '';
      const metaLine = `交叉 ${st.crossings.count}  ·  ${limitStr}${streakStr}`;
      drawText(ctx, font, metaLine, lay.cx, topY2, 28, 'rgba(255,255,255,0.84)', 'center', lay.w);

      // 激励提示 / 接近过关提示 / 新机制引导提示
      if (st.status === 'won' && st.lastClearResult) {
        const unlockTip = st.lastClearResult.newlyUnlocked.length > 0
          ? '新外观已解锁！去「外观」换装'
          : `解开成功！当前连胜 ${st.lastClearResult.streak}`;
        drawText(ctx, font, unlockTip, lay.cx, topY3, 26, '#2ee6c5', 'center', lay.w);
      } else if (st.status === 'failed') {
        drawText(ctx, font, '步数耗尽，点下方一键重开', lay.cx, topY3, 26, '#ff6b6b', 'center', lay.w);
      } else if (st.nearWinPrompt) {
        const pulse = 0.85 + 0.15 * Math.sin(st.animTime * 8);
        ctx.fillStyle = 'rgba(255, 209, 102, 0.16)';
        roundRectPath(ctx, lay.cx - 186, topY3 - 20, 372, 40, 20);
        ctx.fill();
        ctx.globalAlpha = pulse;
        drawText(ctx, font, st.nearWinPrompt, lay.cx, topY3, 26, '#ffd166', 'center', 350);
        ctx.globalAlpha = 1;
      } else if (lv && lv.hint) {
        drawText(ctx, font, lv.hint, lay.cx, topY3, 24, 'rgba(255,255,255,0.72)', 'center', lay.w);
      }

      // ---------------- 棋盘与软绳 ----------------
      drawPuzzleDynamic(ctx, st, lay.arena, { font, isFeedMode: false });

      // 过关画内喜报卡（非模态、不遮挡安全区外框架）
      if (st.status === 'won' && st.lastClearResult) {
        const cardW = Math.min(390, lay.arena.w - 28);
        const cardH = 148;
        const cardX = lay.cx - cardW * 0.5;
        const cardY = lay.arena.y + lay.arena.h * 0.5 - cardH * 0.5;
        ctx.fillStyle = 'rgba(16, 22, 36, 0.92)';
        roundRectPath(ctx, cardX, cardY, cardW, cardH, 26);
        ctx.fill();
        ctx.strokeStyle = '#2ee6c5';
        ctx.lineWidth = 3;
        roundRectPath(ctx, cardX, cardY, cardW, cardH, 26);
        ctx.stroke();

        drawStarsRow(ctx, lay.cx, cardY + 46, st.lastClearResult.stars, 3, 20, 50);
        const summary = `用时 ${Math.max(1, Math.round(st.elapsed))} 秒 · ${st.moves} 步解开`;
        drawText(ctx, font, summary, lay.cx, cardY + 96, 28, '#ffffff', 'center', cardW - 24);
        if (st.lastClearResult.newlyUnlocked.length > 0) {
          const sk = getSkinById(st.lastClearResult.newlyUnlocked[0]);
          drawText(ctx, font, '解锁外观：' + sk.name, lay.cx, cardY + 128, 22, '#ffd166', 'center', cardW - 24);
        }
      }

      // ---------------- 上下文操作按钮行（>= 88x88） ----------------
      const actions = activeActionButtons(lay);
      for (let i = 0; i < actions.length; i++) {
        const act = actions[i];
        drawPillButton(ctx, font, act.rect, act.label, {
          pressed: pressedBtnId === act.id,
          bg: act.accent ? '#1c7c72' : 'rgba(255,255,255,0.12)',
          border: act.accent ? '#2ee6c5' : 'rgba(255,255,255,0.22)',
          fontSize: actions.length <= 2 ? 30 : 26,
        });
      }
    },
  };

  function renderLevelsView(ctx, lay, font) {
    const store = sharedSession.store;
    const totalStars = store.totalStars;
    const unlocked = store.state.unlockedLevel;

    drawPillButton(ctx, font, lay.backBtn, '返回', {
      bg: 'rgba(255,255,255,0.14)',
      border: 'rgba(255,255,255,0.28)',
      fontSize: 28,
    });
    drawText(ctx, font, `选关 (${detailMeta.totalLevels}关)`, lay.cx + 30, lay.backBtn.y + 28, 34, '#ffffff');
    drawText(ctx, font, `已获 ${totalStars}/${LEVEL_SPECS.length * 3} 星`, lay.cx + 30, lay.backBtn.y + 66, 24, '#ffd166');

    // 章节切换按钮（5 章，每个 >= 88x88）
    const cn = ['一', '二', '三', '四', '五'];
    for (let i = 0; i < lay.chapBtns.length; i++) {
      const active = selectedChapter === i + 1;
      drawPillButton(ctx, font, lay.chapBtns[i], '第' + cn[i] + '章', {
        bg: active ? '#1c7c72' : 'rgba(255,255,255,0.09)',
        border: active ? '#2ee6c5' : 'rgba(255,255,255,0.18)',
        fontSize: 24,
      });
    }

    const chap = CHAPTERS[selectedChapter - 1] || CHAPTERS[0];
    for (let i = 0; i < lay.levelCards.length; i++) {
      const lvId = chap.startLevel + i;
      const spec = LEVEL_SPECS[lvId - 1];
      const rect = lay.levelCards[i];
      if (!spec) continue;
      const isOpen = lvId <= unlocked;
      const isCurrent = lvId === sharedSession.state.levelId && !sharedSession.state.isDaily;
      const stars = store.state.starsByLevel[String(lvId)] || 0;

      ctx.fillStyle = isCurrent
        ? 'rgba(46, 230, 197, 0.20)'
        : isOpen
          ? 'rgba(255, 255, 255, 0.10)'
          : 'rgba(255, 255, 255, 0.04)';
      roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, 20);
      ctx.fill();
      ctx.strokeStyle = isCurrent ? '#2ee6c5' : isOpen ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.08)';
      ctx.lineWidth = isCurrent ? 3 : 2;
      roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, 20);
      ctx.stroke();

      const rx = rect.x + rect.w * 0.5;
      drawText(ctx, font, `第 ${lvId} 关`, rx, rect.y + rect.h * 0.28, 30, isOpen ? '#ffffff' : 'rgba(255,255,255,0.38)');
      if (isOpen) {
        drawStarsRow(ctx, rx, rect.y + rect.h * 0.62, stars, 3, 13, 32);
        drawText(ctx, font, `${spec.ropes}绳·${spec.targetCrossings}结`, rx, rect.y + rect.h * 0.86, 20, 'rgba(255,255,255,0.68)');
      } else {
        drawText(ctx, font, '未解锁', rx, rect.y + rect.h * 0.66, 24, 'rgba(255,255,255,0.34)');
      }
    }
  }

  function renderSkinsView(ctx, lay, font) {
    const store = sharedSession.store;
    const mat = store.state.material;
    const activeSkin = store.state.activeSkin;
    const unlockedSet = new Set(store.state.unlockedSkins);

    drawPillButton(ctx, font, lay.backBtn, '返回', {
      bg: 'rgba(255,255,255,0.14)',
      border: 'rgba(255,255,255,0.28)',
      fontSize: 28,
    });
    drawText(ctx, font, '材质与外观', lay.cx + 30, lay.backBtn.y + 28, 34, '#ffffff');
    drawText(ctx, font, `${store.totalStars}星 · 最高${store.state.bestStreak}连胜`, lay.cx + 30, lay.backBtn.y + 66, 24, '#ffd166');

    // 耳机线 / 毛线 材质切换
    for (let i = 0; i < MATERIALS.length; i++) {
      const active = mat === MATERIALS[i].id;
      drawPillButton(ctx, font, lay.matBtns[i], MATERIALS[i].name + (active ? '（当前）' : ''), {
        bg: active ? '#1c7c72' : 'rgba(255,255,255,0.10)',
        border: active ? '#2ee6c5' : 'rgba(255,255,255,0.22)',
        fontSize: 28,
      });
    }

    // 6 套解锁式配色卡片
    for (let i = 0; i < lay.skinCards.length && i < SKINS.length; i++) {
      const sk = SKINS[i];
      const rect = lay.skinCards[i];
      const isOpen = unlockedSet.has(sk.id);
      const isCurrent = sk.id === activeSkin;

      ctx.fillStyle = sk.boardFill;
      roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, 20);
      ctx.fill();
      ctx.strokeStyle = isCurrent ? '#2ee6c5' : isOpen ? sk.boardBorder : 'rgba(255,255,255,0.12)';
      ctx.lineWidth = isCurrent ? 3.5 : 2;
      roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, 20);
      ctx.stroke();

      const rx = rect.x + rect.w * 0.5;
      drawText(ctx, font, sk.name, rx, rect.y + rect.h * 0.24, 28, isOpen ? '#ffffff' : 'rgba(255,255,255,0.52)');

      // 4 枚色卡圆点预览
      for (let c = 0; c < 4; c++) {
        const sx = rx - 45 + c * 30;
        const sy = rect.y + rect.h * 0.54;
        ctx.fillStyle = sk.ropeColors[c].main;
        ctx.beginPath();
        ctx.arc(sx, sy, 10, 0, Math.PI * 2);
        ctx.fill();
      }

      const tag = isCurrent ? '使用中' : isOpen ? '点按切换' : sk.unlockText;
      drawText(ctx, font, tag, rx, rect.y + rect.h * 0.82, 22, isCurrent ? '#2ee6c5' : isOpen ? 'rgba(255,255,255,0.82)' : '#ffd166', 'center', rect.w - 16);
    }
  }
}
