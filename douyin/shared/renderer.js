// 纯程序化矢量渲染器（零外链、零 ctx.clip、零 ctx.shadowBlur、零每帧渐变）
import { isNodeGrabbable } from './physics.js';
import { getSkinById } from './skins.js';

export function roundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

export function drawText(ctx, font, str, x, y, size, color, align = 'center', maxWidth) {
  ctx.fillStyle = color || '#ffffff';
  ctx.font = Math.round(size) + 'px ' + font;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  if (maxWidth) {
    ctx.fillText(str, x, y, maxWidth);
  } else {
    ctx.fillText(str, x, y);
  }
}

export function drawPillButton(ctx, font, rect, label, opts = {}) {
  const pressed = Boolean(opts.pressed);
  const bg = opts.bg || '#2f3850';
  const border = opts.border || 'rgba(255,255,255,0.18)';
  const textColor = opts.color || '#ffffff';
  const fontSize = opts.fontSize || Math.min(30, rect.h * 0.34);
  const pad = pressed ? 3 : 0;
  const x = rect.x + pad;
  const y = rect.y + pad;
  const w = rect.w - pad * 2;
  const h = rect.h - pad * 2;
  const rad = opts.radius !== undefined ? opts.radius : Math.min(24, h * 0.48);

  // 底部立体投影（用实体色块替代 shadowBlur）
  if (!pressed) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    roundRectPath(ctx, x, y + 5, w, h, rad);
    ctx.fill();
  }

  ctx.fillStyle = bg;
  roundRectPath(ctx, x, y, w, h, rad);
  ctx.fill();

  // 顶部细高光条
  ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
  roundRectPath(ctx, x + 4, y + 3, w - 8, Math.max(8, h * 0.32), rad * 0.7);
  ctx.fill();

  if (border) {
    ctx.strokeStyle = border;
    ctx.lineWidth = opts.borderWidth || 2.5;
    roundRectPath(ctx, x, y, w, h, rad);
    ctx.stroke();
  }

  drawText(ctx, font, label, x + w * 0.5, y + h * 0.5 + 1, fontSize, textColor, 'center', w - 16);
}

/**
 * 绘制全屏四色带静态背景（可写入离屏层缓存，杜绝每帧渐变对象分配）
 */
export function drawBackdropBands(ctx, width, height, skinId) {
  const skin = getSkinById(skinId);
  const bands = skin.bgBands;
  const y1 = Math.floor(height * 0.25);
  const y2 = Math.floor(height * 0.5);
  const y3 = Math.floor(height * 0.75);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = bands[0];
  ctx.fillRect(0, 0, width, y1);
  ctx.fillStyle = bands[1];
  ctx.fillRect(0, y1, width, y2 - y1);
  ctx.fillStyle = bands[2];
  ctx.fillRect(0, y2, width, y3 - y2);
  ctx.fillStyle = bands[3];
  ctx.fillRect(0, y3, width, height - y3);
}

/**
 * 绘制手工桌面/毛毡工作板静态层（包含棋盘外框、缝线、点阵纹理）
 */
export function drawBoardSurface(ctx, arena, skinId, material) {
  const skin = getSkinById(skinId);

  // 棋盘落地软影
  ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
  roundRectPath(ctx, arena.x + 4, arena.y + 8, arena.w, arena.h, 30);
  ctx.fill();

  // 主工作板底色
  ctx.fillStyle = skin.boardFill;
  roundRectPath(ctx, arena.x, arena.y, arena.w, arena.h, 28);
  ctx.fill();

  // 内层细微质感框（毛线模式带针脚虚线，耳机模式带金属细槽）
  ctx.strokeStyle = skin.boardBorder;
  ctx.lineWidth = 3;
  roundRectPath(ctx, arena.x, arena.y, arena.w, arena.h, 28);
  ctx.stroke();

  if (material === 'yarn') {
    ctx.save();
    ctx.setLineDash([10, 8]);
    ctx.strokeStyle = 'rgba(255, 240, 220, 0.16)';
    ctx.lineWidth = 2;
    roundRectPath(ctx, arena.x + 12, arena.y + 12, arena.w - 24, arena.h - 24, 20);
    ctx.stroke();
    ctx.restore();
  } else {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 2;
    roundRectPath(ctx, arena.x + 10, arena.y + 10, arena.w - 20, arena.h - 20, 22);
    ctx.stroke();
  }

  // 轻量钉板圆点网格（美观且辅助玩家判断空间位置）
  ctx.fillStyle = skin.boardGrid;
  const cols = 6;
  const rows = 7;
  for (let r = 1; r < rows; r++) {
    const py = arena.y + (arena.h * r) / rows;
    for (let c = 1; c < cols; c++) {
      const px = arena.x + (arena.w * c) / cols;
      ctx.beginPath();
      ctx.arc(px, py, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

export function normToArena(p, arena) {
  return { x: arena.x + p.x * arena.w, y: arena.y + p.y * arena.h };
}

export function arenaToNorm(p, arena) {
  return {
    x: (p.x - arena.x) / Math.max(1, arena.w),
    y: (p.y - arena.y) / Math.max(1, arena.h),
  };
}

/**
 * 绘制平滑软绳路径（使用中点二次贝塞尔拟合，线条自然丝滑）
 */
function traceSmoothRope(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i].x + pts[i + 1].x) * 0.5;
    const my = (pts[i].y + pts[i + 1].y) * 0.5;
    ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
  }
  const last = pts[pts.length - 1];
  ctx.lineTo(last.x, last.y);
}

/**
 * 绘制单根绳（支持 耳机线 / 毛线 两种成熟手游级矢量质感）
 */
function drawSingleRope(ctx, rope, arena, colorSpec, material, opts) {
  const { isDragged, midOnly, animTime } = opts;
  const pts = rope.nodes.map((n) => normToArena(n, arena));
  const baseW = Math.max(11, Math.min(18, arena.w * 0.028));
  const ropeW = isDragged ? baseW * 1.12 : baseW;

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // 1. 绳体落地偏移投影
  ctx.save();
  ctx.translate(isDragged ? 5 : 3, isDragged ? 9 : 6);
  traceSmoothRope(ctx, pts);
  ctx.strokeStyle = isDragged ? 'rgba(0,0,0,0.42)' : 'rgba(0,0,0,0.28)';
  ctx.lineWidth = ropeW + 3;
  ctx.stroke();
  ctx.restore();

  if (material === 'yarn') {
    // -------- 毛线质感：深色包边 + 柔软哑光主芯 + 绞花斜纹 + 绒感高光点 --------
    traceSmoothRope(ctx, pts);
    ctx.strokeStyle = colorSpec.dark;
    ctx.lineWidth = ropeW + 3.5;
    ctx.stroke();

    traceSmoothRope(ctx, pts);
    ctx.strokeStyle = colorSpec.main;
    ctx.lineWidth = ropeW;
    ctx.stroke();

    // 绞花虚线纹理 + 程序化斜纹股节（不使用 lineDashOffset）
    ctx.save();
    traceSmoothRope(ctx, pts);
    ctx.setLineDash([7, 9]);
    ctx.strokeStyle = colorSpec.hi;
    ctx.lineWidth = ropeW * 0.42;
    ctx.stroke();
    ctx.restore();

    // 沿绳段绘制深色绞花暗纹节，增强毛线编织立体感
    ctx.strokeStyle = 'rgba(0,0,0,0.22)';
    ctx.lineWidth = Math.max(2, ropeW * 0.16);
    for (let i = 1; i < pts.length - 1; i++) {
      const prev = pts[i - 1];
      const cur = pts[i];
      const nxt = pts[i + 1];
      const tx = nxt.x - prev.x;
      const ty = nxt.y - prev.y;
      const tlen = Math.hypot(tx, ty) || 1;
      const nx = -ty / tlen;
      const ny = tx / tlen;
      const half = ropeW * 0.34;
      ctx.beginPath();
      ctx.moveTo(cur.x - nx * half - (tx / tlen) * 2.5, cur.y - ny * half - (ty / tlen) * 2.5);
      ctx.lineTo(cur.x + nx * half + (tx / tlen) * 2.5, cur.y + ny * half + (ty / tlen) * 2.5);
      ctx.stroke();
    }
  } else {
    // -------- 耳机线质感：深色轮廓 + 饱和胶皮主身 + 柔和塑料反光高光带 --------
    traceSmoothRope(ctx, pts);
    ctx.strokeStyle = colorSpec.dark;
    ctx.lineWidth = ropeW + 3;
    ctx.stroke();

    traceSmoothRope(ctx, pts);
    ctx.strokeStyle = colorSpec.main;
    ctx.lineWidth = ropeW;
    ctx.stroke();

    // 内侧光泽反光带
    ctx.save();
    ctx.translate(-1.5, -2.0);
    traceSmoothRope(ctx, pts);
    ctx.strokeStyle = colorSpec.hi;
    ctx.lineWidth = ropeW * 0.3;
    ctx.globalAlpha = 0.72;
    ctx.stroke();
    ctx.restore();
  }

  // 若启用 midOnly（仅可拖绳中段）：两端画深灰金属加固护套，中段画发光握持节点刻度
  if (midOnly) {
    const last = pts.length - 1;
    const lo = Math.floor(last * 0.25);
    const hi = Math.ceil(last * 0.75);

    // 不可拖的两端加固护套
    ctx.strokeStyle = 'rgba(20, 24, 34, 0.72)';
    ctx.lineWidth = ropeW + 4;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < lo; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(pts[hi + 1].x, pts[hi + 1].y);
    for (let i = hi + 2; i <= last; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();

    // 中段可握持标识环
    const midPt = pts[Math.floor(last * 0.5)];
    const glow = 0.45 + 0.35 * Math.sin(animTime * 4.5);
    ctx.strokeStyle = 'rgba(255, 255, 255, ' + glow.toFixed(2) + ')';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(midPt.x, midPt.y, ropeW * 0.85, 0, Math.PI * 2);
    ctx.stroke();
  }

  // 2. 固定端点装饰（耳机模式：音频插头 + 耳塞头；毛线模式：木质缝纫纽扣）
  drawEndpoint(ctx, pts[0], pts[1], colorSpec, material, 'start', ropeW);
  drawEndpoint(ctx, pts[pts.length - 1], pts[pts.length - 2], colorSpec, material, 'end', ropeW);
}

function drawEndpoint(ctx, pt, neighbor, colorSpec, material, kind, ropeW) {
  const angle = Math.atan2(neighbor.y - pt.y, neighbor.x - pt.x);
  const r = Math.max(12, ropeW * 0.92);

  // 底座槽位投影
  ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
  ctx.beginPath();
  ctx.arc(pt.x + 2, pt.y + 4, r + 3, 0, Math.PI * 2);
  ctx.fill();

  if (material === 'yarn') {
    // 温暖木质四孔纽扣
    ctx.fillStyle = '#d9b082';
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, r + 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = colorSpec.dark;
    ctx.lineWidth = 3;
    ctx.stroke();

    // 纽扣内圈色环
    ctx.fillStyle = colorSpec.main;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, r * 0.65, 0, Math.PI * 2);
    ctx.fill();

    // 两个线孔
    ctx.fillStyle = '#3b281c';
    ctx.beginPath();
    ctx.arc(pt.x - r * 0.25, pt.y, 2.2, 0, Math.PI * 2);
    ctx.arc(pt.x + r * 0.25, pt.y, 2.2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // 耳机线插孔座 + 金属环 + 方向接头壳
    ctx.save();
    ctx.translate(pt.x, pt.y);
    ctx.rotate(angle);

    // 固定插孔金属圈
    ctx.fillStyle = '#1e2433';
    ctx.beginPath();
    ctx.arc(0, 0, r + 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#9aa7c2';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    if (kind === 'start') {
      // 3.5mm 音频插头尾柄
      ctx.fillStyle = colorSpec.dark;
      roundRectPath(ctx, -r * 0.55, -r * 0.48, r * 1.45, r * 0.96, 5);
      ctx.fill();
      ctx.fillStyle = colorSpec.main;
      roundRectPath(ctx, -r * 0.45, -r * 0.36, r * 1.15, r * 0.72, 4);
      ctx.fill();
      // 镀金插针头
      ctx.fillStyle = '#f5c542';
      ctx.beginPath();
      ctx.arc(-r * 0.35, 0, r * 0.24, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // 经典入耳式耳塞头
      ctx.fillStyle = colorSpec.main;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.78, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.arc(-r * 0.12, -r * 0.14, r * 0.34, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

/**
 * 绘制障碍钉与同色门禁钉
 */
function drawObstacles(ctx, obstacles, arena, skin, animTime, highlightNew) {
  if (!obstacles || obstacles.length === 0) return;
  for (let i = 0; i < obstacles.length; i++) {
    const obs = obstacles[i];
    const p = normToArena(obs, arena);
    const r = obs.r * Math.min(arena.w, arena.h);
    const isGate = obs.colorId !== null && obs.colorId !== undefined;

    if (highlightNew) {
      const pulse = 1 + 0.28 * Math.sin(animTime * 5 + i);
      ctx.strokeStyle = isGate
        ? skin.ropeColors[obs.colorId % skin.ropeColors.length].hi
        : 'rgba(255, 209, 102, 0.65)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r * pulse + 8, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 阴影
    ctx.fillStyle = 'rgba(0,0,0,0.38)';
    ctx.beginPath();
    ctx.arc(p.x + 2, p.y + 5, r + 2, 0, Math.PI * 2);
    ctx.fill();

    if (isGate) {
      const cSpec = skin.ropeColors[obs.colorId % skin.ropeColors.length];
      // 彩色空心门禁环（一眼辨识：同色通行、异色禁入）
      ctx.fillStyle = '#181e2c';
      ctx.beginPath();
      ctx.arc(p.x, p.y, r + 1, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = cSpec.main;
      ctx.lineWidth = Math.max(5, r * 0.38);
      ctx.beginPath();
      ctx.arc(p.x, p.y, r * 0.78, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = cSpec.hi;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r * 0.28, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // 金属拉丝固定钉柱
      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.arc(p.x, p.y, r + 1, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#cbd5e1';
      ctx.beginPath();
      ctx.arc(p.x, p.y, r * 0.72, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#64748b';
      ctx.beginPath();
      ctx.arc(p.x + 1, p.y + 1, r * 0.34, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(p.x - r * 0.24, p.y - r * 0.24, r * 0.18, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/**
 * 绘制交叉点脉冲警告标识
 */
function drawCrossings(ctx, crossings, arena, animTime, isFeedTapMode) {
  const pts = crossings.points;
  if (!pts || pts.length === 0) return;
  const nearWin = pts.length <= 3;
  const pulse = 0.5 + 0.5 * Math.sin(animTime * (nearWin ? 7.5 : 4.5));

  for (let i = 0; i < pts.length; i++) {
    const p = normToArena(pts[i], arena);
    const outerR = (nearWin ? 19 : 14) + pulse * (nearWin ? 8 : 4);

    // 外圈发光环
    ctx.strokeStyle = nearWin
      ? 'rgba(255, 209, 102, ' + (0.45 + 0.4 * pulse).toFixed(2) + ')'
      : 'rgba(254, 44, 85, ' + (0.35 + 0.3 * pulse).toFixed(2) + ')';
    ctx.lineWidth = nearWin ? 3.5 : 2.5;
    ctx.beginPath();
    ctx.arc(p.x, p.y, outerR, 0, Math.PI * 2);
    ctx.stroke();

    // Feed 模式下第一个交叉点给更明确的点按圆环提示
    if (isFeedTapMode && i === 0) {
      ctx.strokeStyle = 'rgba(37, 244, 238, ' + (0.4 + 0.45 * pulse).toFixed(2) + ')';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(p.x, p.y, outerR + 10 + pulse * 6, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 中心交叉徽点
    ctx.fillStyle = nearWin ? '#ffd166' : '#fe2c55';
    ctx.beginPath();
    ctx.arc(p.x, p.y, 6.5, 0, Math.PI * 2);
    ctx.fill();

    // 微型白色 X
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(p.x - 3, p.y - 3);
    ctx.lineTo(p.x + 3, p.y + 3);
    ctx.moveTo(p.x + 3, p.y - 3);
    ctx.lineTo(p.x - 3, p.y + 3);
    ctx.stroke();
  }
}

/**
 * 绘制第 1 关教学拖拽引导（或 Feed 单击点按引导）
 */
function drawTutorialGuide(ctx, sessionState, arena, isFeedMode, font) {
  const lv = sessionState.level;
  if (!lv || !sessionState.tutorialVisible || sessionState.status !== 'playing') return;
  const mv = lv.witnessMoves && lv.witnessMoves[0];
  if (!mv) return;
  const rope = lv.ropes[mv.ropeIdx];
  if (!rope) return;

  const start = normToArena(rope.nodes[mv.nodeIdx], arena);
  const end = normToArena(mv.waypoints[mv.waypoints.length - 1], arena);
  const t = (sessionState.animTime * 0.72) % 1;

  if (isFeedMode) {
    // Feed 严格禁止暗示拖动轨迹：仅画温和的单点脉冲圆环 + "点这里" 提示
    const ringR = 26 + Math.sin(sessionState.animTime * 5) * 8;
    ctx.strokeStyle = '#25f4ee';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(start.x, start.y, ringR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = 'rgba(16, 20, 32, 0.85)';
    roundRectPath(ctx, start.x - 74, start.y + 34, 148, 40, 20);
    ctx.fill();
    drawText(ctx, font, '点一下解开', start.x, start.y + 54, 24, '#25f4ee');
    return;
  }

  // 详情页：拖拽虚线轨迹 + 目标落点圆环 + 滑动指示手指圆点
  ctx.save();
  ctx.setLineDash([8, 8]);
  ctx.strokeStyle = 'rgba(37, 244, 238, 0.78)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(start.x, start.y);
  ctx.lineTo(end.x, end.y);
  ctx.stroke();
  ctx.restore();

  // 目标落点虚线圆
  ctx.strokeStyle = '#25f4ee';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(end.x, end.y, 18, 0, Math.PI * 2);
  ctx.stroke();

  // 沿路径滑动的提示光点
  const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  const gx = start.x + (end.x - start.x) * ease;
  const gy = start.y + (end.y - start.y) * ease;

  ctx.fillStyle = 'rgba(37, 244, 238, 0.30)';
  ctx.beginPath();
  ctx.arc(gx, gy, 28, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(gx, gy, 13, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#25f4ee';
  ctx.lineWidth = 3.5;
  ctx.stroke();
}

/**
 * 绘制棋盘内全部动态内容（障碍钉、软绳、拖拽手环、交叉点、教学引导、过关粒子）
 */
export function drawPuzzleDynamic(ctx, sessionState, arena, opts = {}) {
  const { font, isFeedMode = false } = opts;
  const lv = sessionState.level;
  if (!lv) return;
  const skin = getSkinById(sessionState.store.state.activeSkin);
  const material = sessionState.store.state.material;
  const animTime = sessionState.animTime;

  // 1. 固定钉子障碍与彩色门禁
  const highlightObs = lv.id === 7 || lv.id === 25;
  drawObstacles(ctx, lv.obstacles, arena, skin, animTime, highlightObs && sessionState.moves === 0);

  // 2. 绘制软绳（当前正拖动的绳放在最上层，增强立体手感）
  const draggedIdx = sessionState.drag ? sessionState.drag.ropeIdx : -1;
  for (let i = 0; i < lv.ropes.length; i++) {
    if (i === draggedIdx) continue;
    const rope = lv.ropes[i];
    const colorSpec = skin.ropeColors[rope.colorId % skin.ropeColors.length];
    drawSingleRope(ctx, rope, arena, colorSpec, material, {
      isDragged: false,
      midOnly: Boolean(lv.midOnly),
      animTime,
    });
  }
  if (draggedIdx >= 0 && lv.ropes[draggedIdx]) {
    const rope = lv.ropes[draggedIdx];
    const colorSpec = skin.ropeColors[rope.colorId % skin.ropeColors.length];
    drawSingleRope(ctx, rope, arena, colorSpec, material, {
      isDragged: true,
      midOnly: Boolean(lv.midOnly),
      animTime,
    });
    // 拖拽抓点光环
    const grabPt = normToArena(rope.nodes[sessionState.drag.nodeIdx], arena);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(grabPt.x, grabPt.y, 26, 0, Math.PI * 2);
    ctx.stroke();
  }

  // 3. 交叉点高亮
  drawCrossings(ctx, sessionState.crossings, arena, animTime, isFeedMode);

  // 4. 教学引导（Lv 1 或首见新机制）
  if (lv.id === 1) {
    drawTutorialGuide(ctx, sessionState, arena, isFeedMode, font);
  }

  // 5. 庆祝粒子
  for (let i = 0; i < sessionState.particles.length; i++) {
    const pt = sessionState.particles[i];
    const pos = normToArena(pt, arena);
    const alpha = Math.max(0, 1 - pt.life / pt.maxLife);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, pt.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/**
 * 绘制三星图标行（纯矢量五角星，零字体依赖）
 */
export function drawStarsRow(ctx, cx, cy, earned, total = 3, r = 16, gap = 42) {
  const startX = cx - ((total - 1) * gap) * 0.5;
  for (let i = 0; i < total; i++) {
    const sx = startX + i * gap;
    const filled = i < earned;
    ctx.beginPath();
    for (let k = 0; k < 10; k++) {
      const rad = (k & 1) === 0 ? r : r * 0.45;
      const ang = -Math.PI * 0.5 + (k * Math.PI) / 5;
      const px = sx + Math.cos(ang) * rad;
      const py = cy + Math.sin(ang) * rad;
      if (k === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = filled ? '#ffd166' : 'rgba(255, 255, 255, 0.16)';
    ctx.fill();
    ctx.strokeStyle = filled ? '#b38219' : 'rgba(255, 255, 255, 0.25)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

export function hitRect(p, r) {
  return Boolean(r && p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h);
}
