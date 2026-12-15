// Feed 场景（独立文件，按 container.md Feed 规范实现）：
// - 严格仅响应独立单击（禁止双击、连击、拖动、滑动、长按）
// - 与详情页共享同一套 sharedSession 进度，Feed 解一半进详情无缝续玩
// - 使用平台侧主按钮进详情，不自绘竞争主入口，无弹窗/Toast/二级面板
// - 所有可点击热区 >= 88x88，全部位于 app.box 安全区内

import { sharedSession } from '../shared/game-state.js';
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

const TAP_SLOP = 22;
const TAP_TIME = 750;
const MIN_HIT = 88;

export function createScene() {
  let app = null;
  let bgCache = null;
  let cachedSkin = '';
  let cachedMaterial = '';
  let press = null; // { id, x, y, time, moved, target, point }
  let layoutCache = null;
  let layoutBoxRef = null;

  function computeLayout() {
    const box = app.box;
    if (layoutBoxRef === box && layoutCache) return layoutCache;
    const w = box.right - box.left;
    const h = box.bottom - box.top;
    const cx = (box.left + box.right) * 0.5;

    const headerH = Math.min(138, Math.max(96, h * 0.16));
    const btnH = Math.max(MIN_HIT, Math.min(96, h * 0.12));
    const footerGap = 16;
    const arenaTop = box.top + headerH;
    const arenaMaxH = Math.max(220, h - headerH - btnH - footerGap * 2);
    const arenaW = Math.min(w - 8, arenaMaxH * 1.04);
    const arenaH = Math.min(arenaMaxH, arenaW * 1.08);
    const arena = {
      x: cx - arenaW * 0.5,
      y: arenaTop + (arenaMaxH - arenaH) * 0.5,
      w: arenaW,
      h: arenaH,
    };

    const btnY = arena.y + arena.h + footerGap;
    const gap = 16;
    const halfW = Math.max(MIN_HIT, (w - gap) * 0.5);
    const leftBtn = { x: cx - halfW - gap * 0.5, y: btnY, w: halfW, h: btnH };
    const rightBtn = { x: cx + gap * 0.5, y: btnY, w: halfW, h: btnH };

    layoutBoxRef = box;
    layoutCache = { box, w, h, cx, headerH, arena, leftBtn, rightBtn };
    return layoutCache;
  }

  function refreshCacheIfNeeded() {
    if (!bgCache) return;
    const skinId = sharedSession.store.state.activeSkin;
    const mat = sharedSession.store.state.material;
    if (skinId !== cachedSkin || mat !== cachedMaterial) {
      cachedSkin = skinId;
      cachedMaterial = mat;
      bgCache.invalidate();
    }
  }

  return {
    mount(hostApp) {
      app = hostApp;
      bgCache = app.createLayerCache({ scope: 'scene' });
      cachedSkin = '';
      cachedMaterial = '';
      press = null;
      layoutBoxRef = null;
      layoutCache = null;
    },

    unmount() {
      press = null;
      layoutBoxRef = null;
      layoutCache = null;
      bgCache?.dispose();
      bgCache = null;
      app = null;
    },

    onLayout(sizeChanged) {
      if (sizeChanged) press = null;
      layoutBoxRef = null;
      layoutCache = null;
      bgCache?.invalidate();
    },

    cancelPress() {
      press = null;
    },

    update(dt) {
      return sharedSession.tick(dt);
    },

    // Feed 严格只认独立单击：按下记录起点，抬手前移动超 TAP_SLOP 或超时即放弃（留给宿主上下滑翻页）
    onPointer(type, p, e) {
      if (!app || !app.box) return;
      const lay = computeLayout();

      if (type === 'pointerdown') {
        if (!press || e.timeStamp - press.time > TAP_TIME) {
          let target = null;
          if (hitRect(p, lay.leftBtn)) target = 'leftBtn';
          else if (hitRect(p, lay.rightBtn)) target = 'rightBtn';
          else if (hitRect(p, lay.arena)) target = 'arena';

          if (target) {
            press = {
              id: e.pointerId,
              x: e.clientX,
              y: e.clientY,
              time: e.timeStamp,
              moved: false,
              target,
              point: { x: p.x, y: p.y },
            };
            app.invalidate();
          }
        }
        return;
      }

      if (!press || e.pointerId !== press.id) return;
      if (!press.moved && Math.hypot(e.clientX - press.x, e.clientY - press.y) > TAP_SLOP) {
        press.moved = true;
        app.invalidate();
      }

      if (type === 'pointerup' && !press.moved && e.timeStamp - press.time <= TAP_TIME) {
        const st = sharedSession.state;
        if (press.target === 'arena' && hitRect(p, lay.arena)) {
          if (st.status === 'playing') {
            const norm = arenaToNorm(p, lay.arena);
            if (sharedSession.triggerTapUntangle(norm)) {
              app.vibrate();
            }
          } else if (st.status === 'won') {
            sharedSession.nextLevel();
            app.vibrate();
          } else if (st.status === 'failed') {
            sharedSession.restart();
            app.vibrate();
          }
        } else if (press.target === 'leftBtn' && hitRect(p, lay.leftBtn)) {
          if (st.status === 'won') {
            sharedSession.nextLevel();
          } else {
            sharedSession.restart();
          }
          app.vibrate();
        } else if (press.target === 'rightBtn' && hitRect(p, lay.rightBtn)) {
          if (st.status === 'won') {
            sharedSession.restart();
          } else {
            sharedSession.store.toggleMaterial();
          }
          app.vibrate();
        }
      }

      if (type === 'pointerup' || type === 'pointercancel') {
        press = null;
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

      refreshCacheIfNeeded();

      if (bgCache) {
        bgCache.resize(logicalW, logicalH, app.dpr);
        if (bgCache.dirty) {
          bgCache.render(
            ctx,
            function (bctx) {
              drawBackdropBands(bctx, bgCache.canvas.width, bgCache.canvas.height, skinId);
              if (app.box) {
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

      if (!bgCache) {
        drawBoardSurface(ctx, lay.arena, skinId, material);
      }

      // 顶部标题与即时状态区（全部严格在 app.box 内）
      const titleY = lay.box.top + lay.headerH * 0.28;
      const subY = lay.box.top + lay.headerH * 0.72;
      const lvTitle = st.level ? st.level.title : '解线';
      drawText(ctx, font, lvTitle, lay.cx, titleY, Math.min(40, lay.w * 0.072), '#ffffff', 'center', lay.w);

      // 状态条：接近过关时强化「还差 N 处交叉！」上瘾钩子
      if (st.status === 'won' && st.lastClearResult) {
        drawText(ctx, font, '已解开！连胜 ' + st.lastClearResult.streak, lay.cx, subY, 28, '#2ee6c5', 'center', lay.w);
      } else if (st.status === 'failed') {
        drawText(ctx, font, '步数耗尽，点下方一键重开', lay.cx, subY, 28, '#ff6b6b', 'center', lay.w);
      } else if (st.nearWinPrompt) {
        const pulse = 0.85 + 0.15 * Math.sin(st.animTime * 8);
        ctx.fillStyle = 'rgba(255, 209, 102, 0.18)';
        roundRectPath(ctx, lay.cx - 176, subY - 22, 352, 44, 22);
        ctx.fill();
        ctx.globalAlpha = pulse;
        drawText(ctx, font, st.nearWinPrompt, lay.cx, subY, 28, '#ffd166', 'center', 330);
        ctx.globalAlpha = 1;
      } else {
        const info = '交叉 ' + st.crossings.count + ' 处 · 点发光结解线';
        drawText(ctx, font, info, lay.cx, subY, 28, 'rgba(255,255,255,0.78)', 'center', lay.w);
      }

      // 棋盘内软绳、障碍与交叉点
      drawPuzzleDynamic(ctx, st, lay.arena, { font, isFeedMode: true });

      // 过关画内即时反馈条（绝不使用全屏遮罩弹窗）
      if (st.status === 'won' && st.lastClearResult) {
        const cardW = Math.min(360, lay.arena.w - 32);
        const cardH = 122;
        const cardX = lay.cx - cardW * 0.5;
        const cardY = lay.arena.y + lay.arena.h * 0.5 - cardH * 0.5;
        ctx.fillStyle = 'rgba(18, 24, 38, 0.90)';
        roundRectPath(ctx, cardX, cardY, cardW, cardH, 24);
        ctx.fill();
        ctx.strokeStyle = '#2ee6c5';
        ctx.lineWidth = 3;
        roundRectPath(ctx, cardX, cardY, cardW, cardH, 24);
        ctx.stroke();
        drawStarsRow(ctx, lay.cx, cardY + 42, st.lastClearResult.stars, 3, 18, 46);
        drawText(ctx, font, '完美解开！点下一关继续', lay.cx, cardY + 90, 28, '#ffffff', 'center', cardW - 24);
      }

      // 底部次级操作按钮（明确弱于平台侧主按钮，热区 >= 88x88）
      const pressedTarget = press && !press.moved ? press.target : null;
      if (st.status === 'won') {
        drawPillButton(ctx, font, lay.leftBtn, '下一关', {
          pressed: pressedTarget === 'leftBtn',
          bg: '#1c7c72',
          border: '#2ee6c5',
          fontSize: 30,
        });
        drawPillButton(ctx, font, lay.rightBtn, '重玩本关', {
          pressed: pressedTarget === 'rightBtn',
          bg: 'rgba(255,255,255,0.10)',
          border: 'rgba(255,255,255,0.22)',
          fontSize: 28,
        });
      } else {
        const matLabel = material === 'earphone' ? '换毛线' : '换耳机线';
        drawPillButton(ctx, font, lay.leftBtn, '重开', {
          pressed: pressedTarget === 'leftBtn',
          bg: 'rgba(255,255,255,0.10)',
          border: 'rgba(255,255,255,0.22)',
          fontSize: 28,
        });
        drawPillButton(ctx, font, lay.rightBtn, matLabel, {
          pressed: pressedTarget === 'rightBtn',
          bg: 'rgba(255,255,255,0.10)',
          border: 'rgba(255,255,255,0.22)',
          fontSize: 28,
        });
      }
    },
  };
}
