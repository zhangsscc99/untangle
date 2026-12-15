// Procedural high-DPI Canvas 2D renderer with true over/under weave occlusion, contact shadows & tactile juice (zero external assets)

import {
  BOARD_W,
  BOARD_H,
  ROPE_VISUAL_RADIUS,
} from './constants.js';
import {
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

function traceSmoothSubpath(ctx, nodes, startIdx = 0, endIdx = nodes.length - 1, offsetX = 0, offsetY = 0) {
  if (endIdx <= startIdx) return;
  ctx.beginPath();
  ctx.moveTo(nodes[startIdx].x + offsetX, nodes[startIdx].y + offsetY);
  if (endIdx - startIdx === 1) {
    ctx.lineTo(nodes[endIdx].x + offsetX, nodes[endIdx].y + offsetY);
    return;
  }
  for (let i = startIdx + 1; i < endIdx; i++) {
    const curr = nodes[i];
    const next = nodes[i + 1];
    const mx = (curr.x + next.x) * 0.5 + offsetX;
    const my = (curr.y + next.y) * 0.5 + offsetY;
    ctx.quadraticCurveTo(curr.x + offsetX, curr.y + offsetY, mx, my);
  }
  const prev = nodes[endIdx - 1];
  const last = nodes[endIdx];
  ctx.quadraticCurveTo(
    (prev.x + last.x) * 0.5 + offsetX,
    (prev.y + last.y) * 0.5 + offsetY,
    last.x + offsetX,
    last.y + offsetY
  );
}

export class BoardRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.dpr = 1;
    this.scaleX = 1;
    this.scaleY = 1;
    this.bgCache = null;
    this.bgCacheKey = '';
    this.particles = [];
    this.confetti = [];
    this.floatingTexts = [];
    this.cinchPulses = [];
    this.shakeTimeMs = 0;
    this.shakeIntensity = 0;
    this.winAnimTime = 0;
    this.lastOverPassCount = 0;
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

    // Subtle craft linen weave for Yarn theme
    if (theme === 'yarn') {
      octx.save();
      octx.strokeStyle = palette.isDark
        ? 'rgba(255, 240, 210, 0.035)'
        : 'rgba(138, 106, 68, 0.045)';
      octx.lineWidth = 1;
      for (let x = 8; x < BOARD_W; x += 12) {
        octx.beginPath();
        octx.moveTo(x, 0);
        octx.lineTo(x, BOARD_H);
        octx.stroke();
      }
      for (let y = 8; y < BOARD_H; y += 12) {
        octx.beginPath();
        octx.moveTo(0, y);
        octx.lineTo(BOARD_W, y);
        octx.stroke();
      }
      octx.restore();
    } else {
      // Subtle studio desk grid markings for Earbud theme
      octx.save();
      octx.strokeStyle = palette.isDark
        ? 'rgba(160, 190, 240, 0.04)'
        : 'rgba(80, 74, 66, 0.035)';
      octx.lineWidth = 1;
      for (let x = 30; x < BOARD_W; x += 30) {
        octx.beginPath();
        octx.moveTo(x, 14);
        octx.lineTo(x, BOARD_H - 14);
        octx.stroke();
      }
      for (let y = 30; y < BOARD_H; y += 30) {
        octx.beginPath();
        octx.moveTo(14, y);
        octx.lineTo(BOARD_W - 14, y);
        octx.stroke();
      }
      octx.restore();
    }

    // Pegboard dot matrix for spatial orientation
    octx.fillStyle = palette.dotColor;
    for (let y = 32; y <= BOARD_H - 32; y += 26) {
      for (let x = 28; x <= BOARD_W - 28; x += 26) {
        octx.beginPath();
        octx.arc(x, y, 1.4, 0, Math.PI * 2);
        octx.fill();
      }
    }

    // Subtle recessed inner vignette frame
    octx.strokeStyle = palette.isDark
      ? 'rgba(255, 255, 255, 0.07)'
      : 'rgba(120, 102, 82, 0.14)';
    octx.lineWidth = 2;
    octx.strokeRect(7, 7, BOARD_W - 14, BOARD_H - 14);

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

  clearEffects() {
    this.particles = [];
    this.confetti = [];
    this.floatingTexts = [];
    this.cinchPulses = [];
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

  drawPeg(ctx, peg, theme, palette, highlightPulse = 0) {
    ctx.save();

    if (highlightPulse > 0) {
      ctx.beginPath();
      ctx.arc(peg.x, peg.y, peg.r + 7 + highlightPulse * 6, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(232, 155, 45, ${0.65 - highlightPulse * 0.45})`;
      ctx.lineWidth = 2.6;
      ctx.stroke();
    }

    // Soft cast shadow
    ctx.beginPath();
    ctx.arc(peg.x + 2, peg.y + 3.5, peg.r + 1.2, 0, Math.PI * 2);
    ctx.fillStyle = palette.isDark ? 'rgba(0,0,0,0.52)' : 'rgba(42,32,20,0.22)';
    ctx.fill();

    if (theme === 'yarn') {
      const grad = ctx.createRadialGradient(
        peg.x - peg.r * 0.35, peg.y - peg.r * 0.35, 1,
        peg.x, peg.y, peg.r
      );
      grad.addColorStop(0, '#E8C594');
      grad.addColorStop(0.65, '#C4945B');
      grad.addColorStop(1, '#8D6235');
      ctx.beginPath();
      ctx.arc(peg.x, peg.y, peg.r, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(peg.x, peg.y, peg.r * 0.56, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(110, 72, 32, 0.32)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(peg.x, peg.y, 2.4, 0, Math.PI * 2);
      ctx.fillStyle = '#F6DE9B';
      ctx.fill();
    } else {
      const grad = ctx.createRadialGradient(
        peg.x - peg.r * 0.3, peg.y - peg.r * 0.3, 1.5,
        peg.x, peg.y, peg.r
      );
      grad.addColorStop(0, '#F5E2B8');
      grad.addColorStop(0.55, '#C99E4E');
      grad.addColorStop(1, '#7D5E26');
      ctx.beginPath();
      ctx.arc(peg.x, peg.y, peg.r, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(peg.x, peg.y, peg.r - 1.5, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255, 250, 232, 0.45)';
      ctx.lineWidth = 1.3;
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(peg.x - 4.5, peg.y - 2.5);
      ctx.lineTo(peg.x + 4.5, peg.y + 2.5);
      ctx.strokeStyle = 'rgba(62, 42, 12, 0.55)';
      ctx.lineWidth = 1.8;
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    ctx.restore();
  }

  drawEndpoint(ctx, pin, nextNode, color, theme, palette, isLocked = false) {
    const ang = Math.atan2(nextNode.y - pin.y, nextNode.x - pin.x);
    ctx.save();
    ctx.translate(pin.x, pin.y);

    ctx.beginPath();
    ctx.arc(1.2, 2.2, 9.2, 0, Math.PI * 2);
    ctx.fillStyle = palette.isDark ? 'rgba(0,0,0,0.48)' : 'rgba(30,24,18,0.18)';
    ctx.fill();

    if (theme === 'earbud') {
      ctx.beginPath();
      ctx.arc(0, 0, 8.6, 0, Math.PI * 2);
      ctx.fillStyle = palette.isDark ? '#2C3346' : '#E3DDD2';
      ctx.fill();
      ctx.strokeStyle = palette.isDark ? '#49536E' : '#B9B0A0';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.save();
      ctx.rotate(ang);
      ctx.fillStyle = isLocked ? '#6E7585' : shadeHex(color, -24);
      ctx.beginPath();
      ctx.roundRect(0, -4.4, 11.5, 8.8, 3.5);
      ctx.fill();
      ctx.fillStyle = '#D8DDE6';
      ctx.fillRect(1.5, -3.2, 3.2, 6.4);
      ctx.restore();

      const capGrad = ctx.createRadialGradient(-2, -2, 0.5, 0, 0, 6);
      capGrad.addColorStop(0, '#FFFFFF');
      capGrad.addColorStop(0.55, isLocked ? '#A0A7B5' : '#D5DAE3');
      capGrad.addColorStop(1, '#7D8494');
      ctx.beginPath();
      ctx.arc(0, 0, 5.8, 0, Math.PI * 2);
      ctx.fillStyle = capGrad;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(0, 0, 2.6, 0, Math.PI * 2);
      ctx.fillStyle = isLocked ? '#E5B95C' : color;
      ctx.fill();
    } else {
      const woodGrad = ctx.createRadialGradient(-2.5, -2.5, 1, 0, 0, 8.8);
      woodGrad.addColorStop(0, '#F5DEC0');
      woodGrad.addColorStop(0.65, '#CFA06A');
      woodGrad.addColorStop(1, '#946537');
      ctx.beginPath();
      ctx.arc(0, 0, 8.5, 0, Math.PI * 2);
      ctx.fillStyle = woodGrad;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(0, 0, 5.2, 0, Math.PI * 2);
      ctx.strokeStyle = isLocked ? '#D4A843' : color;
      ctx.lineWidth = 2.4;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(0, 0, 2.1, 0, Math.PI * 2);
      ctx.fillStyle = '#FFF0BE';
      ctx.fill();
    }

    ctx.restore();
  }

  /**
   * Draw rope body stroke (shared between full-rope base pass and local over-crossing bridge pass!).
   */
  strokeRopeMaterial(ctx, rope, startIdx, endIdx, color, theme, palette, baseWidth, nowSec, isOverBridge = false) {
    const nodes = rope.nodes;
    const activeColor = rope.locked ? (palette.isDark ? '#8B95A8' : '#646D7E') : color;

    if (theme === 'earbud') {
      traceSmoothSubpath(ctx, nodes, startIdx, endIdx);
      ctx.strokeStyle = shadeHex(activeColor, palette.isDark ? -52 : -48);
      ctx.lineWidth = baseWidth + 2.4;
      ctx.stroke();

      traceSmoothSubpath(ctx, nodes, startIdx, endIdx);
      ctx.strokeStyle = activeColor;
      ctx.lineWidth = baseWidth - 0.3;
      ctx.stroke();

      traceSmoothSubpath(ctx, nodes, startIdx, endIdx, -1.5, -1.5);
      ctx.strokeStyle = rope.locked
        ? 'rgba(255, 240, 196, 0.48)'
        : (isOverBridge ? 'rgba(255, 255, 255, 0.56)' : 'rgba(255, 255, 255, 0.40)');
      ctx.lineWidth = Math.max(2.2, baseWidth * (isOverBridge ? 0.28 : 0.24));
      ctx.stroke();
    } else {
      traceSmoothSubpath(ctx, nodes, startIdx, endIdx);
      ctx.strokeStyle = rgbaHex(activeColor, 0.22);
      ctx.lineWidth = baseWidth + 4.0;
      ctx.stroke();

      traceSmoothSubpath(ctx, nodes, startIdx, endIdx);
      ctx.strokeStyle = shadeHex(activeColor, -36);
      ctx.lineWidth = baseWidth + 1.4;
      ctx.stroke();

      traceSmoothSubpath(ctx, nodes, startIdx, endIdx);
      ctx.strokeStyle = activeColor;
      ctx.lineWidth = baseWidth - 0.5;
      ctx.stroke();

      ctx.save();
      const darkPly = shadeHex(activeColor, -44);
      const lightPly = shadeHex(activeColor, isOverBridge ? 58 : 44);
      const halfW = baseWidth * 0.36;
      for (let i = startIdx; i < endIdx; i++) {
        const a = nodes[i];
        const b = nodes[i + 1];
        const segD = Math.hypot(b.x - a.x, b.y - a.y);
        if (segD < 1) continue;
        const steps = Math.max(1, Math.round(segD / 6.5));
        const ang = Math.atan2(b.y - a.y, b.x - a.x);
        const slant = ang + 0.92;
        const cosS = Math.cos(slant) * halfW;
        const sinS = Math.sin(slant) * halfW;
        for (let s = 0; s < steps; s++) {
          const t = (s + 0.5) / steps;
          const px = a.x + (b.x - a.x) * t;
          const py = a.y + (b.y - a.y) * t;

          ctx.beginPath();
          ctx.moveTo(px - cosS, py - sinS);
          ctx.lineTo(px + cosS, py + sinS);
          ctx.strokeStyle = darkPly;
          ctx.lineWidth = 1.35;
          ctx.stroke();

          ctx.beginPath();
          ctx.moveTo(px - cosS * 0.7 - 0.8, py - sinS * 0.7 - 0.8);
          ctx.lineTo(px + cosS * 0.4 - 0.8, py + sinS * 0.4 - 0.8);
          ctx.strokeStyle = lightPly;
          ctx.lineWidth = 1.05;
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // Re-apply midGrip sleeves & locked rivets cleanly when inside sub-range
    if (rope.midGrip) {
      const { minIdx, maxIdx } = getMidGripRange(nodes.length);
      const sleeveColor = palette.isDark ? 'rgba(18, 22, 34, 0.72)' : 'rgba(54, 58, 68, 0.56)';
      ctx.save();
      if (startIdx < minIdx) {
        traceSmoothSubpath(ctx, nodes, startIdx, Math.min(endIdx, minIdx));
        ctx.strokeStyle = sleeveColor;
        ctx.lineWidth = baseWidth + 1.4;
        ctx.stroke();
      }
      if (endIdx > maxIdx) {
        traceSmoothSubpath(ctx, nodes, Math.max(startIdx, maxIdx), endIdx);
        ctx.strokeStyle = sleeveColor;
        ctx.lineWidth = baseWidth + 1.4;
        ctx.stroke();
      }
      const midStart = Math.max(startIdx, minIdx);
      const midEnd = Math.min(endIdx, maxIdx);
      if (midEnd > midStart) {
        const glowAlpha = 0.40 + 0.24 * Math.sin(nowSec * 4.5);
        traceSmoothSubpath(ctx, nodes, midStart, midEnd);
        ctx.strokeStyle = `rgba(255, 255, 255, ${glowAlpha})`;
        ctx.lineWidth = baseWidth + 4.2;
        ctx.stroke();

        traceSmoothSubpath(ctx, nodes, midStart, midEnd);
        ctx.strokeStyle = activeColor;
        ctx.lineWidth = baseWidth - 0.5;
        ctx.stroke();
      }
      for (const idx of [minIdx, maxIdx]) {
        if (idx >= startIdx && idx <= endIdx) {
          const pt = nodes[idx];
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, baseWidth * 0.55, 0, Math.PI * 2);
          ctx.fillStyle = '#FFFFFF';
          ctx.fill();
          ctx.strokeStyle = shadeHex(activeColor, -35);
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    if (rope.locked) {
      ctx.save();
      for (const idx of [5, 10, 15]) {
        if (idx >= startIdx && idx <= endIdx) {
          const pt = nodes[idx];
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 5.2, 0, Math.PI * 2);
          ctx.fillStyle = '#E8C068';
          ctx.fill();
          ctx.strokeStyle = '#58441E';
          ctx.lineWidth = 1.6;
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(pt.x - 1.2, pt.y - 1.2, 1.5, 0, Math.PI * 2);
          ctx.fillStyle = '#FFF6D6';
          ctx.fill();
        }
      }
      ctx.restore();
    }
  }

  drawRope(ctx, rope, color, theme, palette, options = {}) {
    const {
      isDragging = false,
      isDimmed = false,
      isHighlighted = false,
      nowSec = 0,
      winGlow = 0,
    } = options;
    const nodes = rope.nodes;
    const last = nodes.length - 1;
    const baseWidth = ROPE_VISUAL_RADIUS * 2 * (isDragging ? 1.07 : 1.0);
    const activeColor = rope.locked ? (palette.isDark ? '#8B95A8' : '#646D7E') : color;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (isDimmed) ctx.globalAlpha = 0.84;

    // 1. Soft board drop shadow (elevated when lifted/dragged!)
    ctx.save();
    traceSmoothSubpath(
      ctx,
      nodes,
      0,
      last,
      isDragging ? 2.5 : 1.4,
      isDragging ? 7.8 : 3.2
    );
    ctx.strokeStyle = palette.isDark
      ? `rgba(0, 0, 0, ${isDragging ? 0.58 : 0.42})`
      : `rgba(38, 28, 18, ${isDragging ? 0.30 : 0.17})`;
    ctx.lineWidth = baseWidth + (isDragging ? 3.8 : 1.6);
    ctx.stroke();
    ctx.restore();

    // Optional highlight aura (tutorial / win celebration)
    if (isHighlighted || winGlow > 0) {
      const pulse = 0.35 + 0.25 * Math.sin(nowSec * 5.2);
      traceSmoothSubpath(ctx, nodes, 0, last);
      ctx.strokeStyle = winGlow > 0
        ? `rgba(255, 218, 92, ${Math.min(0.65, winGlow * 0.6)})`
        : rgbaHex(activeColor, pulse);
      ctx.lineWidth = baseWidth + 9;
      ctx.stroke();
    }

    this.strokeRopeMaterial(ctx, rope, 0, last, color, theme, palette, baseWidth, nowSec, false);

    ctx.restore();
  }

  /**
   * True Over/Under Weave Occlusion Bridge:
   * Clips tightly around each crossing point, casts a crisp contact shadow from the over-rope
   * onto the under-rope, and re-strokes the over-rope arch cleanly on top so players can visually
   * trace which cord passes OVER vs UNDER!
   */
  drawCrossingOverBridge(ctx, patch, ropes, theme, palette, activeDrag, nowSec) {
    const overRope = ropes[patch.overRopeIndex];
    if (!overRope) return;
    const isDragging = Boolean(activeDrag && activeDrag.ropeIndex === patch.overRopeIndex);
    const isDimmed = Boolean(activeDrag && activeDrag.ropeIndex >= 0 && !isDragging);
    const baseWidth = ROPE_VISUAL_RADIUS * 2 * (isDragging ? 1.07 : 1.0);
    const color = palette.colors[overRope.colorIndex % palette.colors.length];

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (isDimmed) ctx.globalAlpha = 0.88;

    // Circular bridge clip centered at the crossing point
    ctx.beginPath();
    ctx.arc(patch.x, patch.y, ROPE_VISUAL_RADIUS * 3.15, 0, Math.PI * 2);
    ctx.clip();

    // 1. Wide soft contact shadow cast by over-rope onto under-rope (ambient occlusion!)
    traceSmoothSubpath(ctx, overRope.nodes, patch.startNode, patch.endNode, 1.4, 2.4);
    ctx.strokeStyle = palette.isDark
      ? `rgba(0, 0, 0, ${Math.min(0.85, patch.contactShadowOpacity + 0.34)})`
      : `rgba(26, 18, 12, ${patch.contactShadowOpacity + 0.08})`;
    ctx.lineWidth = baseWidth + 7.4;
    ctx.stroke();

    // 2. Tight dark contact crease right along the over-rope edge for razor-sharp depth separation
    traceSmoothSubpath(ctx, overRope.nodes, patch.startNode, patch.endNode, 0, 0.8);
    ctx.strokeStyle = palette.isDark
      ? 'rgba(0, 0, 0, 0.72)'
      : 'rgba(24, 16, 10, 0.36)';
    ctx.lineWidth = baseWidth + 4.4;
    ctx.stroke();

    // 3. Re-render the over-rope arch crisply ON TOP of the under-rope
    this.strokeRopeMaterial(
      ctx,
      overRope,
      patch.startNode,
      patch.endNode,
      color,
      theme,
      palette,
      baseWidth,
      nowSec,
      true
    );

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
      ctx.fillStyle = `rgba(232, 93, 90, ${0.12 + pulse * 0.08})`;
      ctx.fill();
      ctx.strokeStyle = `rgba(232, 93, 90, ${0.46 + pulse * 0.22})`;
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
      ctx.strokeStyle = `rgba(232, 93, 90, ${0.55 * (1 - cycle / 0.35)})`;
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Gentle touch-finger halo sliding outward
    ctx.beginPath();
    ctx.arc(hx, hy, 14, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.36)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(232, 93, 90, 0.78)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(hx, hy, 7.5, 0, Math.PI * 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = '#E85D5A';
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
    ctx.strokeStyle = `rgba(44, 165, 141, ${0.8 * (1 - pulse)})`;
    ctx.lineWidth = 2.6;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 8, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(44, 165, 141, 0.25)';
    ctx.fill();
    ctx.strokeStyle = '#2CA58D';
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.restore();
  }

  render(state) {
    const {
      ropes,
      pegs,
      crossings,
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

    // 1. Draw obstacle pegs
    const pegPulse = highlightPegs ? (nowSec * 1.3) % 1 : 0;
    for (let i = 0; i < pegs.length; i++) {
      this.drawPeg(ctx, pegs[i], theme, palette, pegPulse);
    }

    // 2. Base pass: draw full ropes ordered by mean elevation z
    const activeIdx = activeDrag ? activeDrag.ropeIndex : -1;
    const drawOrder = computeRopeBaseDrawOrder(ropes, activeIdx);
    const winGlow = this.winAnimTime > 0 ? Math.max(0, 1.1 - this.winAnimTime * 0.7) : 0;

    for (let i = 0; i < drawOrder.length; i++) {
      const { rope: r, index: idx } = drawOrder[i];
      const color = palette.colors[r.colorIndex % palette.colors.length];
      const isDragging = idx === activeIdx;
      const isDimmed = activeIdx >= 0 && !isDragging;
      const isHighlighted =
        (guideMove && guideMove.ropeId === r.id) ||
        (highlightLocked && r.locked);

      this.drawRope(ctx, r, color, theme, palette, {
        isDragging,
        isDimmed,
        isHighlighted,
        nowSec,
        winGlow,
      });
    }

    // 3. True Over/Under Weave Occlusion & Contact Shadow Pass!
    const overPassPlan = buildOverPassPlan(ropes, crossings, activeIdx);
    this.lastOverPassCount = overPassPlan.length;
    for (let i = 0; i < overPassPlan.length; i++) {
      this.drawCrossingOverBridge(ctx, overPassPlan[i], ropes, theme, palette, activeDrag, nowSec);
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

    // 6. Cinch / Dead-Knot stress pulse rings
    for (let i = 0; i < this.cinchPulses.length; i++) {
      const cp = this.cinchPulses[i];
      const rad = 14 + (1 - cp.life) * (cp.severe ? 34 : 22);
      ctx.save();
      ctx.beginPath();
      ctx.arc(cp.x, cp.y, rad, 0, Math.PI * 2);
      ctx.strokeStyle = cp.severe
        ? `rgba(232, 65, 65, ${cp.life * 0.85})`
        : `rgba(232, 155, 45, ${cp.life * 0.72})`;
      ctx.lineWidth = cp.severe ? 3.2 : 2.2;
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
