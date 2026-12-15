// Procedural high-DPI Canvas 2D renderer with true over/under weave occlusion, contact shadows & tactile juice (zero external assets)

import {
  BOARD_W,
  BOARD_H,
  ROPE_VISUAL_RADIUS,
} from './constants.js';
import {
  computeRopeAABB,
  computeRopeBaseDrawOrder,
  buildOverPassPlan,
} from './geometry.js';
import { getMidGripRange } from './physics.js';

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  const num = parseInt(clean, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

function shadeHex(hex, amount) {
  const { r, g, b } = hexToRgb(hex);
  const clampByte = (v) => Math.max(0, Math.min(255, Math.round(v)));
  const nr = clampByte(r + amount);
  const ng = clampByte(g + amount);
  const nb = clampByte(b + amount);
  return `rgb(${nr}, ${ng}, ${nb})`;
}

function rgbaHex(hex, alpha) {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function disc(ctx, x, y, radius, fill) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
}

function dome(ctx, radius, light, body, rim) {
  const g = ctx.createRadialGradient(-radius * 0.36, -radius * 0.48, 0, 0, 0, radius);
  g.addColorStop(0, light);
  g.addColorStop(0.68, body);
  g.addColorStop(1, rim);
  disc(ctx, 0, 0, radius, g);
}

function stroke(ctx, path, width, color, dx = 0, dy = 0) {
  ctx.translate(dx, dy);
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.stroke(path);
  ctx.translate(-dx, -dy);
}

function midpoint(a, b) {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

// The same quadratic centerline drives the jacket, sleeve and twist. Carry the
// distance to the next stitch across nodes, including very short folded spans.
function ropePaths(rope, width, yarn) {
  const { nodes, midGrip } = rope;
  const { minIdx, maxIdx } = getMidGripRange(nodes.length);
  const body = new Path2D();
  const ply = new Path2D();
  const sleeve = new Path2D();
  const grip = midGrip ? new Path2D() : null;
  const cuffs = [];
  const pitch = yarn ? 5.5 : 7;
  let remaining = pitch / 2;
  let a = nodes[0];
  body.moveTo(a.x, a.y);
  if (midGrip) sleeve.moveTo(a.x, a.y);
  for (let i = 1; i < nodes.length - 1; i++) {
    const b = nodes[i];
    const c = nodes[i + 1];
    const end = i === nodes.length - 2 ? c : midpoint(b, c);
    body.quadraticCurveTo(b.x, b.y, end.x, end.y);
    if (midGrip) {
      // Split at the control node's smoothed position. The two sleeves,
      // illuminated grip and end rings follow exactly the same curve.
      const section = i <= minIdx || i > maxIdx ? sleeve : grip;
      if (i === minIdx || i === maxIdx) {
        const left = midpoint(a, b), right = midpoint(b, end);
        const cuff = midpoint(left, right);
        cuffs.push(cuff);
        section.quadraticCurveTo(left.x, left.y, cuff.x, cuff.y);
        const next = i === minIdx ? grip : sleeve;
        next.moveTo(cuff.x, cuff.y);
        next.quadraticCurveTo(right.x, right.y, end.x, end.y);
      } else {
        section.quadraticCurveTo(b.x, b.y, end.x, end.y);
      }
    }

    let x = a.x, y = a.y;
    // Flatten for arc-length sampling only. The actual stroke remains a Bézier.
    for (let step = 1; step <= 10; step++) {
      const t = step / 10, u = 1 - t;
      const nx = u * u * a.x + 2 * u * t * b.x + t * t * end.x;
      const ny = u * u * a.y + 2 * u * t * b.y + t * t * end.y;
      const length = Math.hypot(nx - x, ny - y);
      if (length > 0) {
        const tx = (nx - x) / length, ty = (ny - y) / length;
        const r = width * 0.46;
        while (remaining <= length) {
          const px = x + tx * remaining, py = y + ty * remaining;
          const dx = (0.54 * tx - ty) * r, dy = (0.54 * ty + tx) * r;
          ply.moveTo(px - dx, py - dy);
          ply.quadraticCurveTo(px + 3 * tx, py + 3 * ty, px + dx, py + dy);
          remaining += pitch;
        }
        remaining -= length;
      }
      x = nx;
      y = ny;
    }
    a = end;
  }
  return { body, ply, sleeve, grip, cuffs };
}

export class BoardRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.dpr = 1;
    this.scaleX = 1;
    this.scaleY = 1;
    this.ropeCache = new WeakMap();
    this.bgCache = null;
    this.bgCacheKey = '';
    this.particles = [];
    this.confetti = [];
    this.floatingTexts = [];
    this.cinchPulses = [];
    this.blockSparks = [];
    this.shakeTimeMs = 0;
    this.shakeIntensity = 0;
    this.winAnimTime = 0;
    this.lastOverPassCount = 0;
    this.lastSelfOverPassCount = 0;
  }

  resize(cssWidth, cssHeight, dpr = window.devicePixelRatio || 1) {
    this.dpr = Math.min(3, Math.max(1, dpr));
    const width = Math.max(200, Math.round(cssWidth));
    const height = Math.max(260, Math.round(cssHeight));
    this.canvas.width = Math.round(width * this.dpr);
    this.canvas.height = Math.round(height * this.dpr);
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;
    this.scaleX = width / BOARD_W;
    this.scaleY = height / BOARD_H;
    this.bgCacheKey = ''; // Rebuild crisp background
  }

  screenToBoard(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * BOARD_W;
    const y = ((clientY - rect.top) / rect.height) * BOARD_H;
    return { x, y };
  }

  ensureBoardCache(theme, palette) {
    const key = `${theme}:${palette.id}:${this.canvas.width}x${this.canvas.height}`;
    if (this.bgCache && this.bgCacheKey === key) return;

    const off = document.createElement('canvas');
    off.width = this.canvas.width;
    off.height = this.canvas.height;
    const octx = off.getContext('2d');
    octx.scale(this.scaleX * this.dpr, this.scaleY * this.dpr);

    const bgColor = theme === 'yarn' ? palette.boardBgYarn : palette.boardBgEarbud;

    // Soft ambient radial gradient across board
    const grad = octx.createRadialGradient(
      BOARD_W * 0.35, BOARD_H * 0.25, 20,
      BOARD_W * 0.5, BOARD_H * 0.5, BOARD_H * 0.72
    );
    grad.addColorStop(0, shadeHex(bgColor, palette.isDark ? 12 : 7));
    grad.addColorStop(1, shadeHex(bgColor, palette.isDark ? -8 : -10));
    octx.fillStyle = grad;
    octx.fillRect(0, 0, BOARD_W, BOARD_H);

    // Sparse recessed dots on porcelain, soft linen threads on the yarn board.
    if (theme === 'yarn') {
      octx.strokeStyle = palette.isDark ? '#FFF1CA09' : '#A8775810';
      octx.lineWidth = 0.65;
      octx.beginPath();
      for (let x = 0; x < BOARD_W; x += 6) {
        octx.moveTo(x, 0);
        octx.lineTo(x, BOARD_H);
      }
      for (let y = 0; y < BOARD_H; y += 6) {
        octx.moveTo(0, y);
        octx.lineTo(BOARD_W, y);
      }
      octx.stroke();
    }
    for (let y = 30; y < BOARD_H - 16; y += 28) {
      for (let x = 26; x < BOARD_W; x += 28) {
        disc(octx, x, y + 0.9, 1.25, palette.isDark ? '#FFFFFF09' : '#FFFFFFCE');
        disc(octx, x, y, 1.25, palette.dotColor);
      }
    }
    octx.strokeStyle = palette.isDark ? '#FFFFFF20' : '#B681662B';
    octx.lineWidth = 1.1;
    octx.beginPath();
    octx.roundRect(8, 8, BOARD_W - 16, BOARD_H - 16, 18);
    octx.setLineDash([3, 4]);
    octx.lineCap = 'round';
    octx.stroke();

    this.ropeCache = new WeakMap();
    // One reusable surface for feathering overlapping bridge windows.
    const bridge = document.createElement('canvas');
    const diameter = ROPE_VISUAL_RADIUS * 10;
    bridge.width = Math.ceil(diameter * this.scaleX * this.dpr);
    bridge.height = Math.ceil(diameter * this.scaleY * this.dpr);
    this.bridgeCtx = bridge.getContext('2d');
    this.bgCache = off;
    this.bgCacheKey = key;
  }

  spawnUncrossSparkles(x, y, color = '#FFCA3A', count = 10) {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const spd = 1.3 + Math.random() * 2.8;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: 2.2 + Math.random() * 2.5,
        life: 1.0,
        decay: 0.032 + Math.random() * 0.022,
        color,
      });
    }
  }

  triggerCinchPulse(x, y, isSevere = false) {
    this.shakeTimeMs = isSevere ? 260 : 150;
    this.shakeIntensity = isSevere ? 4.2 : 2.2;
    if (typeof x === 'number' && typeof y === 'number') {
      this.cinchPulses.push({
        x,
        y,
        life: 1.0,
        severe: isSevere,
      });
      this.spawnUncrossSparkles(x, y, isSevere ? '#FF4D4F' : '#F59E0B', isSevere ? 12 : 7);
    }
  }

  spawnFloatingText(x, y, text, color = '#2CA58D') {
    const safeX = Math.max(58, Math.min(BOARD_W - 58, x));
    const safeY = Math.max(40, Math.min(BOARD_H - 36, y));
    this.floatingTexts.push({
      x: safeX,
      y: safeY,
      vy: -0.95,
      text,
      color,
      life: 1.0,
    });
  }

  spawnWinConfetti(colors, isBoss = false) {
    this.confetti = [];
    this.winAnimTime = 0.001;
    const total = isBoss ? 84 : 48;
    for (let i = 0; i < total; i++) {
      const ang = -Math.PI * 0.5 + (Math.random() - 0.5) * 1.5;
      const spd = (isBoss ? 3.8 : 3.2) + Math.random() * 5.4;
      this.confetti.push({
        x: BOARD_W * (0.15 + Math.random() * 0.7),
        y: BOARD_H * (0.35 + Math.random() * 0.28),
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 1.6,
        w: 5 + Math.random() * 5.5,
        h: 3 + Math.random() * 3.5,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 0.26,
        color: colors[i % colors.length],
        life: 1.0,
      });
    }
  }

  triggerBlockSpark(x, y) {
    if (typeof x !== 'number' || typeof y !== 'number') return;
    // Throttle overlapping sparks at same contact point
    if (this.blockSparks.length > 0) {
      const last = this.blockSparks[this.blockSparks.length - 1];
      if (last.life > 0.72 && Math.hypot(last.x - x, last.y - y) < 16) return;
    }
    this.blockSparks.push({ x, y, life: 1.0 });
    this.shakeTimeMs = Math.max(this.shakeTimeMs, 90);
    this.shakeIntensity = Math.max(this.shakeIntensity, 1.5);
  }

  triggerPegFlipEffect(x, y, color = '#2CA58D') {
    this.cinchPulses.push({ x, y, life: 1.0, severe: false, isFlip: true, color });
    this.spawnUncrossSparkles(x, y, color, 12);
  }

  clearEffects() {
    this.particles = [];
    this.confetti = [];
    this.floatingTexts = [];
    this.cinchPulses = [];
    this.blockSparks = [];
    this.shakeTimeMs = 0;
    this.winAnimTime = 0;
  }

  updateEffects(dt) {
    const factor = Math.min(2, dt / 16.67);
    if (this.winAnimTime > 0) {
      this.winAnimTime += dt * 0.001;
    }
    if (this.shakeTimeMs > 0) {
      this.shakeTimeMs = Math.max(0, this.shakeTimeMs - dt);
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx * factor;
      p.y += p.vy * factor;
      p.vx *= 0.94;
      p.vy *= 0.94;
      p.life -= p.decay * factor;
      if (p.life <= 0) this.particles.splice(i, 1);
    }

    for (let i = this.cinchPulses.length - 1; i >= 0; i--) {
      const cp = this.cinchPulses[i];
      cp.life -= 0.028 * factor;
      if (cp.life <= 0) this.cinchPulses.splice(i, 1);
    }

    for (let i = this.blockSparks.length - 1; i >= 0; i--) {
      const bs = this.blockSparks[i];
      bs.life -= 0.055 * factor;
      if (bs.life <= 0) this.blockSparks.splice(i, 1);
    }

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.y += ft.vy * factor;
      ft.life -= 0.018 * factor;
      if (ft.life <= 0) this.floatingTexts.splice(i, 1);
    }

    for (let i = this.confetti.length - 1; i >= 0; i--) {
      const c = this.confetti[i];
      c.x += c.vx * factor;
      c.y += c.vy * factor;
      c.vy += 0.14 * factor;
      c.vx *= 0.985;
      c.rot += c.vrot * factor;
      c.life -= 0.011 * factor;
      if (c.life <= 0 || c.y > BOARD_H + 20) {
        this.confetti.splice(i, 1);
      }
    }
  }

  drawPeg(ctx, peg, theme, palette, highlightPulse = 0, wrapInfo = null, nowSec = 0) {
    const { x, y, r } = peg;
    ctx.save();
    ctx.translate(x, y);
    if (highlightPulse > 0) {
      ctx.beginPath();
      ctx.arc(0, 0, r + 7 + highlightPulse * 6, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(232, 155, 45, ${0.65 - highlightPulse * 0.45})`;
      ctx.lineWidth = 2.6;
      ctx.stroke();
    }
    if (wrapInfo && wrapInfo.hasWrap) {
      const pulse = 0.5 + 0.5 * Math.sin(nowSec * 4.8);
      if (wrapInfo.canFlip) {
        // Ready-to-flip glowing mint lift ring on the peg cap!
        ctx.beginPath();
        ctx.arc(0, 0, r + 6 + pulse * 4.5, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(44, 165, 141, ${0.78 - pulse * 0.32})`;
        ctx.lineWidth = 2.6;
        ctx.stroke();
      } else {
        // Wrapped but currently locked under another rope or taut
        ctx.beginPath();
        ctx.arc(0, 0, r + 5.5, 0, Math.PI * 2);
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = wrapInfo.ropeColor ? rgbaHex(wrapInfo.ropeColor, 0.78) : 'rgba(232, 155, 45, 0.75)';
        ctx.lineWidth = 2.1;
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
    this.drawPinShadow(ctx, r, palette.isDark);
    disc(ctx, 0, 1.8, r, '#A16B48');
    dome(ctx, r, '#FFFADE', '#F6CC93', '#BA8053');
    if (theme === 'yarn') {
      this.drawWoodGrain(ctx, r);
    } else {
      disc(ctx, 0, 0, r - 2, '#FFEDC4');
      dome(ctx, r - 3, '#FFF6DE', '#F2C78B', '#D69759');
      ctx.rotate(0.65);
      ctx.lineCap = 'round';
      for (const [dy, color] of [[1.1, '#FFEDC4'], [0, '#9D6B48']]) {
        ctx.beginPath();
        ctx.moveTo(-r * 0.46, dy);
        ctx.lineTo(r * 0.46, dy);
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.2;
        ctx.stroke();
      }
      ctx.rotate(-0.65);
    }
    // Crisp upward flip chevron on peg top cap when a wrapped bight is ready to flip over!
    if (wrapInfo && wrapInfo.hasWrap && wrapInfo.canFlip) {
      disc(ctx, 0, -1, r * 0.56, 'rgba(44, 165, 141, 0.92)');
      ctx.beginPath();
      ctx.moveTo(-3.4, 0.8);
      ctx.lineTo(0, -3.2);
      ctx.lineTo(3.4, 0.8);
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2.0;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
    }
    ctx.restore();
  }

  drawPinShadow(ctx, r, dark) {
    const g = ctx.createRadialGradient(1, 3, r * 0.6, 1, 3, r * 1.56);
    g.addColorStop(0, dark ? '#000B' : '#613D396B');
    g.addColorStop(1, dark ? '#0000' : '#613D3900');
    disc(ctx, 1, 3, r * 1.56, g);
  }

  drawWoodGrain(ctx, r) {
    ctx.lineWidth = 0.85;
    ctx.strokeStyle = '#A4673A70';
    for (const k of [0.28, 0.48, 0.71]) {
      ctx.beginPath();
      ctx.ellipse(-0.5, 0, r * k, r * k * 0.84, -0.6, k, 5.9);
      ctx.stroke();
    }
  }

  drawEndpoint(ctx, pin, nextNode, color, theme, palette, isLocked = false) {
    const tint = isLocked ? '#E8BF70' : color;
    ctx.save();
    ctx.translate(pin.x, pin.y);
    this.drawPinShadow(ctx, 11, palette.isDark);
    if (theme === 'earbud') {
      // Strain relief with metal collar, aligned to the cable.
      ctx.save();
      ctx.rotate(Math.atan2(nextNode.y - pin.y, nextNode.x - pin.x));
      const collar = ctx.createLinearGradient(0, -8, 0, 8);
      collar.addColorStop(0, '#938795');
      collar.addColorStop(0.27, '#FFFEF7');
      collar.addColorStop(0.57, '#DCD9DE');
      collar.addColorStop(1, '#817781');
      ctx.fillStyle = collar;
      ctx.beginPath();
      ctx.roundRect(3, -7.7, 12, 15.4, 2.4);
      ctx.fill();
      ctx.fillStyle = '#624C642F';
      ctx.fillRect(12, -7.7, 1, 15.4);
      ctx.restore();
      disc(ctx, 0, 1.2, 11, '#968995');
      dome(ctx, 11, '#FFFFFF', '#FFFDF9', '#B4ABB4');
      disc(ctx, 0, 0, 7.9, '#938895');
      dome(ctx, 7, '#FFFDFD', tint, shadeHex(tint, -34));
      disc(ctx, -2.1, -2.7, 1.55, '#FFFFFFBB');
    } else {
      disc(ctx, 0, 1.7, 11, '#986545');
      dome(ctx, 11, '#FFF3DB', '#EFC28D', '#B97B51');
      this.drawWoodGrain(ctx, 11);
      ctx.beginPath();
      ctx.arc(0, 0, 7.2, 0, 2 * Math.PI);
      ctx.strokeStyle = shadeHex(tint, -40);
      ctx.lineWidth = 3.9;
      ctx.stroke();
      ctx.strokeStyle = tint;
      ctx.lineWidth = 2.8;
      ctx.stroke();
    }
    ctx.restore();
  }

  strokeRopeMaterial(ctx, paths, rope, color, w, yarn, dark) {
    const { body, ply, sleeve } = paths;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Nested contours approximate a cylindrical gradient even at hairpins.
    // Shrinking and shifting the contours moves the key light to the top left.
    stroke(ctx, body, w + 1.8, shadeHex(color, -53));
    stroke(ctx, body, w + 1.0, shadeHex(color, -31), -0.08, -0.18);
    stroke(ctx, body, w, shadeHex(color, -13), -0.23, -0.46);
    stroke(ctx, body, w * 0.88, color, -0.4, -0.75);
    stroke(ctx, body, w * 0.73, '#FFFFFF21', -0.62, -1.08);
    stroke(ctx, body, w * 0.56, '#FFFFFF21', -0.85, -1.45);
    stroke(ctx, ply, yarn ? 2.25 : 1.1, yarn ? '#48253F54' : '#48253F28');
    stroke(ctx, ply, yarn ? 1.65 : 0.95, yarn ? '#FFFFFF8C' : '#FFFFFF54', -0.85, -0.8);
    stroke(ctx, body, w * 0.35, '#FFFFFF26', -1.1, -1.9);
    stroke(ctx, body, w * 0.14, yarn ? '#FFFFFF18' : '#FFFFFF52', -1.45, -2.35);

    if (rope.midGrip) {
      stroke(ctx, sleeve, w + 1.6, dark ? '#121622B8' : '#37364E85');
      for (const pt of paths.cuffs) {
        disc(ctx, pt.x, pt.y, w * 0.57, shadeHex(color, -40));
        disc(ctx, pt.x, pt.y, w * 0.46, '#FFFDF9');
        disc(ctx, pt.x, pt.y, w * 0.28, color);
      }
    }
    if (rope.locked) {
      for (const idx of [5, 10, 15]) {
        const pt = rope.nodes[idx];
        disc(ctx, pt.x, pt.y, 5.8, '#735440');
        disc(ctx, pt.x, pt.y, 4.6, '#E8C068');
        disc(ctx, pt.x - 1.2, pt.y - 1.2, 1.6, '#FFF6D6');
      }
    }
  }

  // Cache only the bounds of each rope, snapped to device pixels. The bridge
  // samples the very same pixels as the base pass, including braided details.
  ropeLayer(rope, theme, palette, dragging, dimmed) {
    const sx = this.scaleX * this.dpr, sy = this.scaleY * this.dpr;
    const width = ROPE_VISUAL_RADIUS * 2 * (dragging ? 1.07 : 1);
    const { nodes } = rope;
    const old = this.ropeCache.get(rope);
    if (old && old.width === width && old.dimmed === dimmed &&
        nodes.every((p, i) => old.xy[2 * i] === p.x && old.xy[2 * i + 1] === p.y)) {
      return old;
    }

    const { minX, minY, maxX, maxY } = computeRopeAABB(nodes);
    const left = Math.floor((minX - 12) * sx), top = Math.floor((minY - 12) * sy);
    const w = Math.ceil((maxX + 12) * sx) - left, h = Math.ceil((maxY + 12) * sy) - top;
    const canvas = old?.canvas || document.createElement('canvas');
    // Leave spare room during drags to avoid reallocating on every move.
    if (!old || w > canvas.width || h > canvas.height) {
      canvas.width = Math.max(old?.canvas.width || 0, w + Math.ceil(32 * sx));
      canvas.height = Math.max(old?.canvas.height || 0, h + Math.ceil(32 * sy));
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(sx, 0, 0, sy, -left, -top);
    ctx.clearRect(left / sx, top / sy, canvas.width / sx, canvas.height / sy);
    const color = rope.locked ? (palette.isDark ? '#8B95A8' : '#74798A')
      : palette.colors[rope.colorIndex % palette.colors.length];
    const yarn = theme === 'yarn';
    const paths = ropePaths(rope, width, yarn);
    this.strokeRopeMaterial(ctx, paths, rope, color, width, yarn, palette.isDark);
    // Keep the silhouette opaque so the under-strand never bleeds through.
    if (dimmed) {
      ctx.globalCompositeOperation = 'source-atop';
      ctx.fillStyle = palette.isDark ? '#16182936' : '#FFFAF32B';
      ctx.fillRect(left / sx, top / sy, w / sx, h / sy);
      ctx.globalCompositeOperation = 'source-over';
    }
    const layer = {
      canvas, paths, width, color, dimmed, left, top, w, h,
      xy: nodes.flatMap(({ x, y }) => [x, y]),
    };
    this.ropeCache.set(rope, layer);
    return layer;
  }

  drawRope(ctx, layer, palette, dragging, highlighted, nowSec, winGlow) {
    const { canvas, paths, width, color, left, top, w, h } = layer;
    const sx = this.scaleX * this.dpr, sy = this.scaleY * this.dpr;
    const shadow = palette.isDark ? '#000000' : '#623D47';
    const opacity = palette.isDark ? 2.1 : 1;
    const drop = dragging ? 7 : 3;
    stroke(ctx, paths.body, width + 11, rgbaHex(shadow, 0.022 * opacity), 1.6, drop + 1);
    stroke(ctx, paths.body, width + 8, rgbaHex(shadow, 0.034 * opacity), 1.4, drop + 0.5);
    stroke(ctx, paths.body, width + 5, rgbaHex(shadow, 0.05 * opacity), 1.2, drop);
    stroke(ctx, paths.body, width + 3, rgbaHex(shadow, 0.06 * opacity), 1, drop - 0.4);
    stroke(ctx, paths.body, width + 1, rgbaHex(shadow, 0.08 * opacity), 0.7, drop - 0.8);
    if (highlighted || winGlow > 0) {
      const glow = winGlow > 0
        ? rgbaHex('#FFDA5C', Math.min(0.65, winGlow * 0.6))
        : rgbaHex(color, 0.26 + 0.15 * Math.sin(nowSec * 5.2));
      stroke(ctx, paths.body, width + 10, glow);
    }
    if (paths.grip) {
      stroke(ctx, paths.grip, width + 7, rgbaHex('#FFFFFF', 0.58 + 0.29 * Math.sin(nowSec * 4.5)));
    }
    ctx.drawImage(canvas, 0, 0, w, h, left / sx, top / sy, w / sx, h / sy);
  }

  drawCrossingOverBridge(ctx, patch, layer, dark) {
    const { x, y, crossing } = patch;
    const { canvas, left, top } = layer;
    const sx = this.scaleX * this.dpr, sy = this.scaleY * this.dpr;
    // Shallow intersections need a longer overlap. Fade the contact shadow
    // before the clip boundary so it never leaves a hard disk on the board.
    const angle = Math.abs(Math.sin(crossing.overAngle - crossing.underAngle));
    const r = ROPE_VISUAL_RADIUS * (3 + 1.8 * (1 - angle));
    const shadow = ctx.createRadialGradient(x + 0.6, y + 1.6, 4, x, y, r * 0.88);
    const ink = dark ? '#000000' : '#442336';
    const alpha = patch.contactShadowOpacity * (dark ? 1.55 : 0.92);
    shadow.addColorStop(0, rgbaHex(ink, alpha));
    shadow.addColorStop(0.44, rgbaHex(ink, alpha * 0.56));
    shadow.addColorStop(1, rgbaHex(ink, 0));
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 2 * Math.PI);
    ctx.clip();
    ctx.globalAlpha = 0.38;
    stroke(ctx, layer.paths.body, layer.width + 12, shadow, 0.5, 1);
    ctx.globalAlpha = 0.7;
    stroke(ctx, layer.paths.body, layer.width + 7, shadow, 0.3, 0.6);
    ctx.globalAlpha = 1;
    const dx = Math.floor((x - r) * sx), dy = Math.floor((y - r) * sy);
    const w = Math.ceil(r * 2 * sx) + 1, h = Math.ceil(r * 2 * sy) + 1;
    // Preserve full opacity at the crossing, fading only the outer band.
    // Otherwise a neighboring bridge in a dense knot can end in a hard cut.
    const bridge = this.bridgeCtx;
    bridge.clearRect(0, 0, w, h);
    bridge.drawImage(canvas, dx - left, dy - top, w, h, 0, 0, w, h);
    const cx = x * sx - dx, cy = y * sy - dy;
    const mask = bridge.createRadialGradient(cx, cy, r * sx * 0.55, cx, cy, r * sx);
    mask.addColorStop(0, '#000');
    mask.addColorStop(1, '#0000');
    bridge.globalCompositeOperation = 'destination-in';
    bridge.fillStyle = mask;
    bridge.fillRect(0, 0, w, h);
    bridge.globalCompositeOperation = 'source-over';
    ctx.drawImage(bridge.canvas, 0, 0, w, h, dx / sx, dy / sy, w / sx, h / sy);
    ctx.restore();
  }

  /**
   * Subtle crossing markers — ONLY rendered on tutorial levels (1-3)!
   * Formal levels (4+) keep the board spoiler-free so players read the over/under knot structure!
   */
  drawTutorialCrossingMarkers(ctx, crossings, nowSec) {
    if (!crossings || crossings.length === 0) return;
    const pulse = 0.5 + 0.5 * Math.sin(nowSec * 4.5);

    ctx.save();
    for (let i = 0; i < crossings.length; i++) {
      const c = crossings[i];
      const radius = 9 + pulse * 2.5;
      ctx.beginPath();
      ctx.arc(c.x, c.y, radius, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(190, 87, 120, ${0.05 + pulse * 0.03})`;
      ctx.fill();
      ctx.strokeStyle = `rgba(190, 87, 120, ${0.4 + pulse * 0.2})`;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    ctx.restore();
  }

  /**
   * Minimalist single-finger gesture for Level 1 tutorial ONLY:
   * Shows ONLY a gentle pulsing touch circle nudging along the cord (NO dashed arrow, NO target answer ring!).
   */
  drawMinimalSwipeGesture(ctx, guideMove, nowSec) {
    if (!guideMove || !guideMove.from || !guideMove.waypoints || guideMove.waypoints.length === 0) return;
    const start = guideMove.from;
    const end = guideMove.waypoints[guideMove.waypoints.length - 1];
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const distLen = Math.hypot(dx, dy) || 1;
    // Short subtle nudge (~54px) showing "drag the cord", NEVER pointing out the exact destination!
    const nudgeLen = Math.min(54, distLen * 0.34);
    const nx = dx / distLen;
    const ny = dy / distLen;

    const cycle = (nowSec * 0.62) % 1;
    const tRaw = Math.max(0, Math.min(1, (cycle - 0.14) / 0.64));
    const ease = tRaw < 0.5
      ? 2 * tRaw * tRaw
      : 1 - Math.pow(-2 * tRaw + 2, 2) / 2;

    const hx = start.x + nx * nudgeLen * ease;
    const hy = start.y + ny * nudgeLen * ease;
    const fadeIn = Math.min(1, cycle / 0.14);
    const fadeOut = cycle > 0.8 ? Math.max(0, (1 - cycle) / 0.2) : 1;
    const alpha = fadeIn * fadeOut;

    ctx.save();
    ctx.globalAlpha = alpha;

    // Soft press ripple at grab point
    if (cycle < 0.35) {
      const r = 10 + (cycle / 0.35) * 16;
      ctx.beginPath();
      ctx.arc(start.x, start.y, r, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(214, 99, 136, ${0.55 * (1 - cycle / 0.35)})`;
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Gentle touch-finger halo sliding outward
    ctx.beginPath();
    ctx.arc(hx, hy, 14, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(219, 115, 145, 0.8)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(hx, hy, 7.5, 0, Math.PI * 2);
    ctx.fillStyle = '#FFFEFB';
    ctx.fill();
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = '#D66388';
    ctx.stroke();

    ctx.restore();
  }

  /**
   * Paid hint subtle grab-node highlight: highlights ONLY which upper rope segment to loosen
   * (no full-board dashed arrow or answer-marking ring).
   */
  drawHintNodePulse(ctx, guideMove, nowSec) {
    if (!guideMove || !guideMove.from) return;
    const pt = guideMove.from;
    const pulse = (nowSec * 1.5) % 1;

    ctx.save();
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 12 + pulse * 14, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(98, 182, 159, ${0.8 * (1 - pulse)})`;
    ctx.lineWidth = 2.6;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 8, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(131, 214, 188, 0.28)';
    ctx.fill();
    ctx.strokeStyle = '#347C70';
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.restore();
  }

  drawGuideOverlay(ctx, guideMove, nowSec) {
    if (!guideMove || !guideMove.from || !guideMove.waypoints || guideMove.waypoints.length === 0) return;
    const start = guideMove.from;
    const end = guideMove.waypoints[guideMove.waypoints.length - 1];
    const mid = guideMove.waypoints.length > 1
      ? guideMove.waypoints[0]
      : {
          x: (start.x + end.x) * 0.5,
          y: (start.y + end.y) * 0.5 - 26,
        };

    const cycle = (nowSec * 0.52) % 1;
    const tRaw = Math.max(0, Math.min(1, (cycle - 0.12) / 0.68));
    const ease = tRaw < 0.5
      ? 2 * tRaw * tRaw
      : 1 - Math.pow(-2 * tRaw + 2, 2) / 2;

    const u = 1 - ease;
    const hx = u * u * start.x + 2 * u * ease * mid.x + ease * ease * end.x;
    const hy = u * u * start.y + 2 * u * ease * mid.y + ease * ease * end.y;
    const alpha = cycle > 0.85 ? (1 - cycle) / 0.15 : 1;

    ctx.save();

    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.quadraticCurveTo(mid.x, mid.y, end.x, end.y);
    ctx.setLineDash([7, 6]);
    ctx.lineDashOffset = -nowSec * 24;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.88)';
    ctx.lineWidth = 4.6;
    ctx.lineCap = 'round';
    ctx.stroke();

    ctx.strokeStyle = '#D66388';
    ctx.lineWidth = 2.6;
    ctx.stroke();
    ctx.setLineDash([]);

    const ringPulse = (nowSec * 1.4) % 1;
    ctx.beginPath();
    ctx.arc(end.x, end.y, 12 + ringPulse * 10, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(98, 182, 159, ${0.75 * (1 - ringPulse)})`;
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // Indicate the direction even when the animated hand is between cycles.
    ctx.save();
    ctx.translate(end.x, end.y);
    ctx.rotate(Math.atan2(end.y - mid.y, end.x - mid.x));
    disc(ctx, 0, 0, 11, '#FFFFFF');
    disc(ctx, 0, 0, 9.6, '#62B69F');
    ctx.beginPath();
    ctx.moveTo(-1.8, -4);
    ctx.lineTo(2.4, 0);
    ctx.lineTo(-1.8, 4);
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();
    ctx.restore();

    ctx.globalAlpha = alpha;
    ctx.translate(hx, hy);
    const radius = 12 + Math.min(1, cycle * 6) * 4;
    disc(ctx, 0, 0, radius, '#FFFFFF72');
    ctx.strokeStyle = '#DB7391';
    ctx.lineWidth = 1.7;
    ctx.stroke();
    disc(ctx, 0, 0, 6, '#DE7797');
    ctx.rotate(-0.38);
    ctx.shadowColor = 'rgba(84, 45, 63, 0.21)';
    ctx.shadowBlur = 5;
    ctx.shadowOffsetY = 3;
    const hand = new Path2D(
      'M-3.7 15V3a3.7 3.7 0 0 1 7.4 0v8q3.2-3 6.4 1q4-1.7 6 2' +
      'q6.4-1 5.1 8l-1.6 8q-1 4-5 4H4q-3 0-5.5-3L-12 19q-3-5 2-6q2-0.5 6.3 4Z'
    );
    ctx.fillStyle = '#FFFEFB';
    ctx.fill(hand);
    ctx.shadowColor = 'transparent';
    stroke(ctx, hand, 1.9, '#715268');
    ctx.beginPath();
    ctx.roundRect(-0.5, 31, 20, 6, 3);
    ctx.fillStyle = '#FFBDCF';
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  render(state) {
    const {
      ropes,
      pegs,
      crossings,
      selfCrossings = [],
      pegWrapStatus = null,
      theme,
      palette,
      activeDrag,
      guideMove,
      showCrossingMarkers = false,
      isBoss = false,
      highlightPegs = false,
      highlightLocked = false,
      nowMs = performance.now(),
    } = state;

    const nowSec = nowMs * 0.001;
    this.ensureBoardCache(theme, palette);

    const ctx = this.ctx;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.bgCache, 0, 0);

    // Transform into logical 360x480 board space + subtle cinch micro-shake
    ctx.scale(this.scaleX * this.dpr, this.scaleY * this.dpr);
    if (this.shakeTimeMs > 0) {
      const mag = (this.shakeTimeMs / 260) * this.shakeIntensity;
      ctx.translate(Math.sin(nowMs * 0.09) * mag, Math.cos(nowMs * 0.11) * mag);
    }

    // Subtle crimson/gold Boss framing aura
    if (isBoss) {
      ctx.save();
      ctx.strokeStyle = 'rgba(217, 72, 69, 0.34)';
      ctx.lineWidth = 4;
      ctx.strokeRect(4, 4, BOARD_W - 8, BOARD_H - 8);
      ctx.restore();
    }

    // 1. Draw obstacle pegs (with 3D top cap & flip-ready wrap halo)
    const pegPulse = highlightPegs ? (nowSec * 1.3) % 1 : 0;
    for (let i = 0; i < pegs.length; i++) {
      const wrapInfo = pegWrapStatus && pegWrapStatus[i] ? pegWrapStatus[i] : null;
      this.drawPeg(ctx, pegs[i], theme, palette, pegPulse, wrapInfo, nowSec);
    }

    // 2. Base pass: draw full ropes ordered by mean elevation z
    const activeIdx = activeDrag ? activeDrag.ropeIndex : -1;
    const drawOrder = computeRopeBaseDrawOrder(ropes, activeIdx);
    const winGlow = this.winAnimTime > 0 ? Math.max(0, 1.1 - this.winAnimTime * 0.7) : 0;

    const layers = [];
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const { rope, index } of drawOrder) {
      const dragging = index === activeIdx;
      const highlighted = guideMove?.ropeId === rope.id || (highlightLocked && rope.locked);
      const layer = this.ropeLayer(rope, theme, palette, dragging, activeIdx >= 0 && !dragging);
      layers[index] = layer;
      this.drawRope(ctx, layer, palette, dragging, highlighted, nowSec, winGlow);
    }

    // 3. Paint the local bridges in elevation order (inter-rope crossings + same-rope self-loops).
    const overPassPlan = buildOverPassPlan(ropes, crossings, activeIdx);
    this.lastOverPassCount = overPassPlan.length;
    const selfOverPlan = selfCrossings.length > 0 ? buildOverPassPlan(ropes, selfCrossings, activeIdx) : [];
    this.lastSelfOverPassCount = selfOverPlan.length;
    const combinedPlan = selfOverPlan.length > 0
      ? [...overPassPlan, ...selfOverPlan].sort((a, b) => a.drawOrderRank - b.drawOrderRank)
      : overPassPlan;
    for (const patch of combinedPlan) {
      this.drawCrossingOverBridge(ctx, patch, layers[patch.overRopeIndex], palette.isDark);
    }

    // 4. Draw endpoints (3.5mm jacks or wooden pins) cleanly on top
    for (let i = 0; i < ropes.length; i++) {
      const r = ropes[i];
      const color = palette.colors[r.colorIndex % palette.colors.length];
      this.drawEndpoint(ctx, r.nodes[0], r.nodes[1], color, theme, palette, r.locked);
      this.drawEndpoint(
        ctx,
        r.nodes[r.nodes.length - 1],
        r.nodes[r.nodes.length - 2],
        color,
        theme,
        palette,
        r.locked
      );
    }

    // 5. Crossing marker rings are intentionally disabled on ALL levels (no answer-spoiling circles!)

    // 6. Cinch / Dead-Knot stress pulse rings + peg flip rings
    for (let i = 0; i < this.cinchPulses.length; i++) {
      const cp = this.cinchPulses[i];
      const rad = 14 + (1 - cp.life) * (cp.severe ? 34 : 24);
      ctx.save();
      ctx.beginPath();
      ctx.arc(cp.x, cp.y, rad, 0, Math.PI * 2);
      ctx.strokeStyle = cp.isFlip
        ? `rgba(44, 165, 141, ${cp.life * 0.88})`
        : cp.severe
          ? `rgba(232, 65, 65, ${cp.life * 0.85})`
          : `rgba(232, 155, 45, ${cp.life * 0.72})`;
      ctx.lineWidth = cp.severe ? 3.2 : 2.4;
      ctx.stroke();
      ctx.restore();
    }

    // 6b. Over/under blocked contact sparks
    for (let i = 0; i < this.blockSparks.length; i++) {
      const bs = this.blockSparks[i];
      const rad = 7 + (1 - bs.life) * 16;
      ctx.save();
      ctx.beginPath();
      ctx.arc(bs.x, bs.y, rad, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(232, 93, 90, ${bs.life * 0.9})`;
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.restore();
    }

    // 7. Active finger grab halo
    if (activeDrag && activeDrag.ropeIndex >= 0) {
      const r = ropes[activeDrag.ropeIndex];
      const pt = r.nodes[activeDrag.nodeIndex];
      if (pt) {
        const color = palette.colors[r.colorIndex % palette.colors.length];
        ctx.save();
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 17, 0, Math.PI * 2);
        ctx.fillStyle = rgbaHex(color, 0.18);
        ctx.fill();
        ctx.strokeStyle = rgbaHex(color, 0.75);
        ctx.lineWidth = 2.2;
        ctx.stroke();
        ctx.restore();
      }
    }

    // 8. Minimalist Level-1 gesture OR paid-hint upper-rope pulse (no arrows / no answer rings)
    if (guideMove) {
      if (guideMove.kind === 'tutorial_gesture') {
        this.drawMinimalSwipeGesture(ctx, guideMove, nowSec);
      } else {
        this.drawHintNodePulse(ctx, guideMove, nowSec);
      }
    }

    // 9. Sparkle particles
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * p.life, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 10. Floating score / combo / cinch callouts
    for (let i = 0; i < this.floatingTexts.length; i++) {
      const ft = this.floatingTexts[i];
      ctx.save();
      ctx.globalAlpha = Math.min(1, ft.life * 1.4);
      ctx.font = '800 13px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = palette.isDark ? 'rgba(15, 18, 28, 0.9)' : 'rgba(255, 255, 255, 0.92)';
      ctx.strokeText(ft.text, ft.x, ft.y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }

    // 11. Victory confetti
    for (let i = 0; i < this.confetti.length; i++) {
      const c = this.confetti[i];
      ctx.save();
      ctx.globalAlpha = Math.max(0, c.life);
      ctx.translate(c.x, c.y);
      ctx.rotate(c.rot);
      ctx.fillStyle = c.color;
      ctx.fillRect(-c.w * 0.5, -c.h * 0.5, c.w, c.h);
      ctx.restore();
    }

    ctx.restore();
  }
}
