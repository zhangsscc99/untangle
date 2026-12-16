// High-DPI Canvas 2D renderer for the Layered Pull-to-Unwind Yarn Ball (zero external assets)

import {
  BOARD_W,
  BOARD_H,
  ROPE_VISUAL_RADIUS,
} from './constants.js';
import {
  getRemainingLayers,
  getTopRemainingLayerForStrand,
  getActiveLayerCurve,
  isLayerBlocked,
} from './unwind.js';
import { lerp, clamp } from './geometry.js';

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
  return `rgb(${clampByte(r + amount)}, ${clampByte(g + amount)}, ${clampByte(b + amount)})`;
}

// Keep a hex base so the rim and tuft shades inherit the same depth adjustment.
function depthTint(hex, depth) {
  const { r, g, b } = hexToRgb(hex);
  const mean = (r + g + b) / 3;
  const shift = lerp(-11, 5, depth);
  const channel = (v) => {
    const tinted = lerp(v, mean, (1 - depth) * 0.08) + shift;
    return clamp(Math.round(tinted), 0, 255).toString(16).padStart(2, '0');
  };
  return `#${channel(r)}${channel(g)}${channel(b)}`;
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

function dome(ctx, x, y, radius, light, body, rim) {
  const g = ctx.createRadialGradient(x - radius * 0.34, y - radius * 0.44, 0, x, y, radius);
  g.addColorStop(0, light);
  g.addColorStop(0.68, body);
  g.addColorStop(1, rim);
  disc(ctx, x, y, radius, g);
}

function strokePath(ctx, path, width, color, dx = 0, dy = 0) {
  if (dx || dy) ctx.translate(dx, dy);
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.stroke(path);
  if (dx || dy) ctx.translate(-dx, -dy);
}

function midpoint(a, b) {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

/**
 * Build smooth quadratic Path2D + twisted ply stitch Path2D for any yarn/cord polyline.
 */
function buildCurvePaths(points, width, yarn, split = 0, phase = null) {
  const body = new Path2D();
  const ply = new Path2D();
  if (!points || points.length < 2) return { body, ply };

  const pitch = yarn ? 5.6 : 7.4;
  let remaining = phase ?? pitch * 0.5;
  let front = null;
  const capRadius = width * 0.5 + 10; // Include the furthest shadow offset.
  let a = points[0];
  body.moveTo(a.x, a.y);

  if (points.length === 2) {
    const b = points[1];
    body.lineTo(b.x, b.y);
    addPlyStitches(ply, a, b, width, pitch, remaining);
    return { body, ply };
  }

  for (let i = 1; i < points.length - 1; i++) {
    // Continue the outer pass with the very same quadratic and stitch phase.
    // Overlap just beyond its clipped start cap to avoid a seam at the join.
    if (i === split) {
      const paths = buildCurvePaths([a, ...points.slice(i)], width, yarn, 0, remaining);
      const clip = new Path2D();
      clip.rect(0, 0, BOARD_W, BOARD_H);
      clip.moveTo(a.x + capRadius, a.y);
      clip.arc(a.x, a.y, capRadius, 0, 2 * Math.PI);
      front = { ...paths, clip, start: a };
    }
    if (front && Math.hypot(a.x - front.start.x, a.y - front.start.y) > capRadius + 2) break;
    const b = points[i];
    const c = points[i + 1];
    const end = i === points.length - 2 ? c : midpoint(b, c);
    body.quadraticCurveTo(b.x, b.y, end.x, end.y);

    // Sample quadratic segment for tactile twisted yarn plies
    let x = a.x;
    let y = a.y;
    const steps = 6;
    for (let step = 1; step <= steps; step++) {
      const t = step / steps;
      const u = 1 - t;
      const nx = u * u * a.x + 2 * u * t * b.x + t * t * end.x;
      const ny = u * u * a.y + 2 * u * t * b.y + t * t * end.y;
      const len = Math.hypot(nx - x, ny - y);
      if (len > 0.01) {
        const tx = (nx - x) / len;
        const ty = (ny - y) / len;
        const r = width * 0.45;
        while (remaining <= len) {
          const px = x + tx * remaining;
          const py = y + ty * remaining;
          const dx = (0.52 * tx - ty) * r;
          const dy = (0.52 * ty + tx) * r;
          ply.moveTo(px - dx, py - dy);
          ply.quadraticCurveTo(px + 2.6 * tx, py + 2.6 * ty, px + dx, py + dy);
          remaining += pitch;
        }
        remaining -= len;
      }
      x = nx;
      y = ny;
    }
    a = end;
  }

  return { body, ply, front };
}

function addPlyStitches(ply, a, b, width, pitch, remaining) {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  if (len < 0.1) return;
  const tx = (b.x - a.x) / len;
  const ty = (b.y - a.y) / len;
  const r = width * 0.45;
  let d = remaining;
  while (d <= len) {
    const px = a.x + tx * d;
    const py = a.y + ty * d;
    const dx = (0.52 * tx - ty) * r;
    const dy = (0.52 * ty + tx) * r;
    ply.moveTo(px - dx, py - dy);
    ply.quadraticCurveTo(px + 2.6 * tx, py + 2.6 * ty, px + dx, py + dy);
    d += pitch;
  }
}

export class BoardRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.dpr = 1;
    this.scaleX = 1;
    this.scaleY = 1;
    this.bgCache = null;
    this.wrapPaths = new WeakMap();
    this.bgCacheKey = '';
    this.particles = [];
    this.confetti = [];
    this.floatingTexts = [];
    this.slipAnims = [];
    this.snagPulses = [];
    this.blockerFlash = null; // { layerId, life }
    this.freeEndPulseMs = 0;
    this.shakeTimeMs = 0;
    this.shakeIntensity = 0;
    this.winAnimTime = 0;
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
    this.bgCacheKey = '';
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

    const grad = octx.createRadialGradient(
      BOARD_W * 0.36, BOARD_H * 0.24, 20,
      BOARD_W * 0.5, BOARD_H * 0.48, BOARD_H * 0.74
    );
    grad.addColorStop(0, shadeHex(bgColor, palette.isDark ? 12 : 7));
    grad.addColorStop(1, shadeHex(bgColor, palette.isDark ? -8 : -10));
    octx.fillStyle = grad;
    octx.fillRect(0, 0, BOARD_W, BOARD_H);

    // Cozy woven linen grain in yarn mode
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

    // Subtle recessed craft pegboard dots
    for (let y = 28; y < BOARD_H - 18; y += 28) {
      for (let x = 26; x < BOARD_W; x += 28) {
        disc(octx, x, y + 0.9, 1.2, palette.isDark ? '#FFFFFF09' : '#FFFFFFCE');
        disc(octx, x, y, 1.2, palette.dotColor);
      }
    }

    // Handmade stitched board border
    octx.strokeStyle = palette.isDark ? '#FFFFFF20' : '#B681662B';
    octx.lineWidth = 1.1;
    octx.beginPath();
    octx.roundRect(8, 8, BOARD_W - 16, BOARD_H - 16, 18);
    octx.setLineDash([3, 4]);
    octx.lineCap = 'round';
    octx.stroke();
    octx.setLineDash([]);

    // Soft divider curve separating tangle zone from lower extracted-yarn resting shelf
    octx.strokeStyle = palette.isDark ? 'rgba(255,255,255,0.08)' : 'rgba(163, 121, 93, 0.14)';
    octx.lineWidth = 1;
    octx.beginPath();
    octx.moveTo(26, 386);
    octx.lineTo(BOARD_W - 26, 386);
    octx.setLineDash([4, 5]);
    octx.stroke();
    octx.setLineDash([]);

    this.bgCache = off;
    this.bgCacheKey = key;
  }

  spawnSparkles(x, y, color = '#FFCA3A', count = 11) {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const spd = 1.3 + Math.random() * 2.8;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: 2.2 + Math.random() * 2.4,
        life: 1.0,
        decay: 0.032 + Math.random() * 0.02,
        color,
      });
    }
  }

  addSlipAnimation(slipAnim) {
    if (!slipAnim) return;
    this.slipAnims.push({
      ...slipAnim,
      elapsedMs: 0,
    });
    if (slipAnim.exitPoint) {
      this.spawnSparkles(slipAnim.exitPoint.x, slipAnim.exitPoint.y, '#FFE082', 10);
    }
  }

  triggerSnagFeedback(x, y, blockerLayerId = null, isCinch = false) {
    if (typeof x === 'number' && typeof y === 'number') {
      const last = this.snagPulses[this.snagPulses.length - 1];
      if (!last || last.life < 0.72 || Math.hypot(last.x - x, last.y - y) > 14 || isCinch) {
        this.snagPulses.push({ x, y, life: 1.0, severe: isCinch });
      }
      if (isCinch) {
        this.spawnSparkles(x, y, '#FF4D4F', 12);
      }
    }
    if (blockerLayerId !== null && blockerLayerId !== undefined) {
      this.blockerFlash = { layerId: blockerLayerId, life: 1.0 };
    }
    this.shakeTimeMs = Math.max(this.shakeTimeMs, isCinch ? 250 : 100);
    this.shakeIntensity = Math.max(this.shakeIntensity, isCinch ? 4.0 : 1.7);
  }

  pulseAllFreeEnds() {
    this.freeEndPulseMs = 650;
  }

  spawnFloatingText(x, y, text, color = '#2CA58D') {
    const safeX = clamp(x, 60, BOARD_W - 60);
    const safeY = clamp(y, 40, BOARD_H - 40);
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
      const spd = (isBoss ? 3.8 : 3.2) + Math.random() * 5.2;
      this.confetti.push({
        x: BOARD_W * (0.15 + Math.random() * 0.7),
        y: BOARD_H * (0.34 + Math.random() * 0.28),
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 1.5,
        w: 5 + Math.random() * 5.5,
        h: 3 + Math.random() * 3.5,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 0.25,
        color: colors[i % colors.length],
        life: 1.0,
      });
    }
  }

  clearEffects() {
    this.particles = [];
    this.confetti = [];
    this.floatingTexts = [];
    this.slipAnims = [];
    this.snagPulses = [];
    this.blockerFlash = null;
    this.freeEndPulseMs = 0;
    this.shakeTimeMs = 0;
    this.winAnimTime = 0;
  }

  updateEffects(dt) {
    const factor = Math.min(2, dt / 16.67);
    if (this.winAnimTime > 0) this.winAnimTime += dt * 0.001;
    if (this.shakeTimeMs > 0) this.shakeTimeMs = Math.max(0, this.shakeTimeMs - dt);
    if (this.freeEndPulseMs > 0) this.freeEndPulseMs = Math.max(0, this.freeEndPulseMs - dt);
    if (this.blockerFlash) {
      this.blockerFlash.life -= 0.035 * factor;
      if (this.blockerFlash.life <= 0) this.blockerFlash = null;
    }

    for (let i = this.slipAnims.length - 1; i >= 0; i--) {
      const anim = this.slipAnims[i];
      anim.elapsedMs += dt;
      if (anim.elapsedMs >= anim.durationMs) {
        this.slipAnims.splice(i, 1);
      }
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

    for (let i = this.snagPulses.length - 1; i >= 0; i--) {
      const sp = this.snagPulses[i];
      sp.life -= 0.036 * factor;
      if (sp.life <= 0) this.snagPulses.splice(i, 1);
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
      if (c.life <= 0 || c.y > BOARD_H + 20) this.confetti.splice(i, 1);
    }
  }

  // Live curves and tails are replaced, never edited in place by the pull model.
  // Cache the joined path (including stitch phase) while the strand rests.
  getWrapPaths(layer, curve, tail, width, yarn) {
    const cached = this.wrapPaths.get(curve);
    if (cached && cached.tail === tail && cached.width === width && cached.yarn === yarn) {
      return cached.paths;
    }
    const points = tail ? curve.concat(tail.slice(1)) : curve;
    // A single Canvas stroke fuses self-overlaps. Split double turns opposite
    // the overlap, and eights on a lobe away from the central crossing.
    let split = 0;
    const count = layer.points.length;
    if (layer.kind === 'double_turn') split = Math.floor(count / 2);
    if (layer.kind === 'figure_eight') {
      const span = (i) => Math.abs(layer.points[i].x - layer.coreCenter.x);
      split = Math.floor(count * 0.35);
      for (let i = split + 1; i < count * 0.65; i++) {
        if (span(i) > span(split)) split = i;
      }
    }
    const paths = buildCurvePaths(points, width, yarn, curve.length > split + 3 ? split : 0);
    this.wrapPaths.set(curve, { tail, width, yarn, paths });
    return paths;
  }

  strokeYarnCurve(ctx, { body, ply, front }, color, width, yarn, dark, strength, glowColor, glint = 0) {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Penumbra falls down-right. A tighter ambient band also shades the uphill cut.
    const ink = dark ? '#090611' : '#412139';
    const op = (dark ? 1.25 : 1) * strength;
    strokePath(ctx, body, width + 12, rgbaHex(ink, 0.055 * op), 1.2, 3.5);
    strokePath(ctx, body, width + 8, rgbaHex(ink, 0.11 * op), 0.8, 2.6);
    strokePath(ctx, body, width + 6, rgbaHex(ink, 0.16 * op), 0.2, 0.6);
    if (glowColor) strokePath(ctx, body, width + 9, glowColor);

    // The opaque rim cuts through all earlier plies, even at shallow angles.
    strokePath(ctx, body, width + 2.4, shadeHex(color, -79));
    strokePath(ctx, body, width + 0.6, shadeHex(color, -30), -0.08, -0.25);
    strokePath(ctx, body, width, shadeHex(color, -14), -0.22, -0.44);
    strokePath(ctx, body, width * 0.87, color, -0.38, -0.72);
    strokePath(ctx, body, width * 0.68, '#FFFFFF25', -0.60, -1.04);
    strokePath(ctx, ply, yarn ? 2.0 : 1.05, yarn ? '#48253F3B' : '#48253F24');
    strokePath(ctx, ply, yarn ? 1.4 : 0.90, yarn ? '#FFFFFF72' : '#FFFFFF52', -0.8, -0.75);

    // Continuous tinted ridge above the twists, with a soft moving light level.
    strokePath(ctx, body, width * 0.38, '#FFFFFF32', -0.92, -1.6);
    strokePath(ctx, body, width * 0.18, rgbaHex('#FFFFFF', (yarn ? 0.14 : 0.32) + glint), -1.2, -2.0);

    if (front) {
      ctx.save();
      ctx.clip(front.clip, 'evenodd');
      this.strokeYarnCurve(ctx, front, color, width, yarn, dark, strength, glowColor, glint);
      ctx.restore();
    }
  }

  /**
   * Draw the shrinking soft yarn-ball core shadow under the remaining layers.
   */
  drawTangleCore(ctx, board, remainingCount, totalCount, palette) {
    if (remainingCount <= 0) return;
    const bulkRatio = clamp(remainingCount / Math.max(1, totalCount), 0.18, 1);
    const cores = board.cores || [{ x: 180, y: 204 }];
    const isMulti = cores.length > 1;
    const maxR = isMulti ? 46 : 64;
    const r = 18 + (maxR - 18) * Math.pow(bulkRatio, 0.72);

    ctx.save();
    for (const c of cores) {
      const shadow = ctx.createRadialGradient(c.x + 2, c.y + 6, r * 0.25, c.x + 2, c.y + 6, r * 1.48);
      shadow.addColorStop(0, palette.isDark ? 'rgba(0,0,0,0.48)' : 'rgba(105, 68, 72, 0.18)');
      shadow.addColorStop(0.65, palette.isDark ? 'rgba(0,0,0,0.18)' : 'rgba(105, 68, 72, 0.06)');
      shadow.addColorStop(1, 'rgba(0,0,0,0)');
      disc(ctx, c.x + 2, c.y + 6, r * 1.48, shadow);

      // Soft inner core wool cushion
      const coreGrad = ctx.createRadialGradient(c.x - r * 0.25, c.y - r * 0.25, 2, c.x, c.y, r * 0.86);
      coreGrad.addColorStop(0, palette.isDark ? '#2B2F42' : '#FFFDF9');
      coreGrad.addColorStop(1, palette.isDark ? '#1B1E2C' : '#F3E3D6');
      disc(ctx, c.x, c.y, r * 0.86, coreGrad);
    }
    ctx.restore();
  }

  /**
   * Draw the neat side resting yarn coils along the lower shelf as yarn is extracted!
   */
  drawExtractedTray(ctx, board, theme, palette) {
    const yarn = theme === 'yarn';
    ctx.save();

    // Subtle shelf caption
    ctx.font = '600 10px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = palette.isDark ? 'rgba(255,255,255,0.28)' : 'rgba(138, 102, 86, 0.45)';
    ctx.fillText('已抽出的毛线整理区', BOARD_W * 0.5, 400);

    for (const strand of board.strands) {
      const color = palette.colors[strand.colorIndex % palette.colors.length];
      const ax = strand.trayAnchor.x;
      const ay = strand.trayAnchor.y;

      if (strand.pulledTrayLength <= 1) {
        // Empty resting slot ring
        ctx.beginPath();
        ctx.arc(ax, ay, 11, 0, Math.PI * 2);
        ctx.setLineDash([2.5, 3]);
        ctx.strokeStyle = rgbaHex(color, 0.45);
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.setLineDash([]);
        continue;
      }

      // Draw a cozy spiral coil growing proportionally to extracted length!
      const ratio = clamp(strand.pulledTrayLength / Math.max(80, strand.totalLength - strand.initialFreeLength), 0.15, 1);
      const turns = 1.15 + ratio * 1.9;
      const maxR = 11 + ratio * 11;
      const pts = [];
      const steps = 22;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const a = t * turns * Math.PI * 2;
        const rad = 3.5 + t * (maxR - 3.5);
        pts.push({ x: ax + Math.cos(a) * rad, y: ay + Math.sin(a) * rad * 0.72 });
      }
      const width = yarn ? 6.8 : 5.8;
      this.strokeYarnCurve(ctx, buildCurvePaths(pts, width, yarn), color, width, yarn, palette.isDark, 0.45);

      // Mint checkmark badge when strand is 100% extracted!
      if (strand.isCompletelyFree) {
        disc(ctx, ax + maxR * 0.72, ay - maxR * 0.52, 6.2, '#2CA58D');
        ctx.beginPath();
        ctx.moveTo(ax + maxR * 0.72 - 2.6, ay - maxR * 0.52);
        ctx.lineTo(ax + maxR * 0.72 - 0.5, ay - maxR * 0.52 + 2.2);
        ctx.lineTo(ax + maxR * 0.72 + 2.8, ay - maxR * 0.52 - 2.0);
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.7;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  /**
   * Draw special wrap collar/direction indicators (slip-loop collar, directional tangent chevron, double-turn glint).
   */
  drawLayerDetailMarker(ctx, layer, color, palette) {
    const mp = layer.exitPoint;
    if (layer.kind === 'slip_loop') {
      ctx.save();
      ctx.beginPath();
      ctx.arc(mp.x, mp.y, 7.5, 0, Math.PI * 2);
      ctx.strokeStyle = palette.isDark ? 'rgba(255,255,255,0.65)' : '#FFFFFFCC';
      ctx.lineWidth = 2.2;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(mp.x, mp.y, 7.5, 0, Math.PI * 2);
      ctx.strokeStyle = shadeHex(color, -38);
      ctx.lineWidth = 1.1;
      ctx.stroke();
      ctx.restore();
    }

    if (layer.requiredDirection) {
      const ang = Math.atan2(layer.pullDirection.y, layer.pullDirection.x);
      ctx.save();
      ctx.translate(mp.x + layer.pullDirection.x * 11, mp.y + layer.pullDirection.y * 11);
      ctx.rotate(ang);
      ctx.beginPath();
      ctx.moveTo(-3.5, -4.5);
      ctx.lineTo(3.5, 0);
      ctx.lineTo(-3.5, 4.5);
      ctx.strokeStyle = palette.isDark ? '#FFF4D2' : '#524051CC';
      ctx.lineWidth = 2.1;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.restore();
    }
  }

  /**
   * Draw a strand's visible free end (线头): plush yarn tassel bead or sleek metallic earbud plug.
   */
  drawFreeEndTip(ctx, strand, topLayer, color, theme, palette, opts) {
    const { isDragging, isBlocked, isHinted, isTutorialTarget, nowSec, breath } = opts;
    const tip = strand.freeEnd;
    const nodes = strand.tailNodes;
    const prev = nodes.length >= 2 ? nodes[nodes.length - 2] : topLayer.exitPoint;
    const ang = Math.atan2(tip.y - prev.y, tip.x - prev.x);

    ctx.save();
    ctx.translate(tip.x, tip.y);

    // Gentle pulse when player tapped the middle of the ball (teaching: grab the free ends!)
    if (this.freeEndPulseMs > 0) {
      const k = this.freeEndPulseMs / 650;
      ctx.beginPath();
      ctx.arc(0, 0, 14 + (1 - k) * 14, 0, Math.PI * 2);
      ctx.strokeStyle = rgbaHex(color, k * 0.85);
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }

    // Breathing highlight ring on Tutorial L1 target or Hint target
    if (isTutorialTarget || isHinted) {
      const pulse = (nowSec * 1.45) % 1;
      ctx.beginPath();
      ctx.arc(0, 0, 11 + pulse * 14, 0, Math.PI * 2);
      ctx.strokeStyle = isHinted
        ? `rgba(44, 165, 141, ${0.85 * (1 - pulse)})`
        : rgbaHex(color, 0.85 * (1 - pulse));
      ctx.lineWidth = 2.6;
      ctx.stroke();
    }

    // Live radial unwind progress ring while pulling an unblocked free end!
    if (isDragging && !isBlocked && topLayer.pullProgress > 0.03) {
      ctx.beginPath();
      ctx.arc(0, 0, 15.5, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * topLayer.pullProgress);
      ctx.strokeStyle = '#2CA58D';
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    // Soft drop shadow
    const sh = ctx.createRadialGradient(1, 3, 2, 1, 3, 14);
    sh.addColorStop(0, palette.isDark ? 'rgba(0,0,0,0.65)' : 'rgba(84, 52, 62, 0.34)');
    sh.addColorStop(1, 'rgba(0,0,0,0)');
    disc(ctx, 1, 3, 14, sh);

    if (!isBlocked) {
      const halo = ctx.createRadialGradient(0, 0, 10, 0, 0, 18 + breath * 2);
      halo.addColorStop(0, rgbaHex(color, 0.42 + breath * 0.22));
      halo.addColorStop(1, rgbaHex(color, 0));
      disc(ctx, 0, 0, 20, halo);
      disc(ctx, 0, 0, 12.5 + breath * 0.9, rgbaHex('#FFFFFF', 0.58 + breath * 0.3));
    }

    if (theme === 'earbud') {
      // Metallic earbud plug oriented outward
      ctx.rotate(ang);
      // Rubber boot
      ctx.fillStyle = shadeHex(color, -26);
      ctx.beginPath();
      ctx.roundRect(-8, -5.2, 11, 10.4, 3);
      ctx.fill();
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.roundRect(-7, -4.0, 9.5, 6.2, 2.4);
      ctx.fill();
      // Metallic pin tip
      const metal = ctx.createLinearGradient(0, -3.5, 0, 3.5);
      metal.addColorStop(0, isBlocked ? '#CFD2DD' : '#FFFFFF');
      metal.addColorStop(0.5, isBlocked ? '#989DAE' : '#D2D6E0');
      metal.addColorStop(1, '#7D8291');
      ctx.fillStyle = metal;
      ctx.beginPath();
      ctx.roundRect(3, -2.5, 9.5, 5, 2.2);
      ctx.fill();
      ctx.fillStyle = '#4B4F5C';
      ctx.fillRect(7.5, -2.5, 1.2, 5);
    } else {
      // Plush macaron yarn tassel end (线头) with crisp white grip ring!
      const r = isDragging ? 10.6 : 9.2;
      // Reserve the white grip rim for exposed ends.
      disc(ctx, 0, 0, r + 2.2, isBlocked ? shadeHex(color, 16) : '#FFFDFB');
      ctx.beginPath();
      ctx.arc(0, 0, r + 2.2, 0, Math.PI * 2);
      ctx.strokeStyle = shadeHex(color, isBlocked ? -63 : -32);
      ctx.lineWidth = 1.4;
      ctx.stroke();
      // Soft yarn knot dome
      dome(ctx, 0, 0, r, isBlocked ? shadeHex(color, 32) : '#FFFDFD', color, shadeHex(color, -34));
      // Mini frayed wool tuft flick sticking out in tangent direction
      ctx.rotate(ang);
      ctx.strokeStyle = shadeHex(color, -20);
      ctx.lineWidth = 2.0;
      ctx.lineCap = 'round';
      for (const dy of [-2.4, 0, 2.4]) {
        ctx.beginPath();
        ctx.moveTo(r * 0.72, dy * 0.5);
        ctx.lineTo(r + 4.2, dy * 1.15);
        ctx.stroke();
      }
      // Subtle specular tuft dot
      disc(ctx, -2.4, -2.8, 1.9, rgbaHex('#FFFFFF', isBlocked ? 0.26 : 0.7 + 0.3 * breath));
    }

    ctx.restore();
  }

  /**
   * Draw active "line slipping out from ring mouth into side coil" animations!
   */
  drawSlipAnimations(ctx, theme, palette) {
    const yarn = theme === 'yarn';
    for (const anim of this.slipAnims) {
      const t = clamp(anim.elapsedMs / anim.durationMs, 0, 1);
      const ease = 1 - Math.pow(1 - t, 3);
      const color = palette.colors[anim.colorIndex % palette.colors.length];

      // Interpolate a curling ribbon flying cleanly out of exitPoint -> pullEnd -> trayAnchor
      const pts = [];
      const steps = 12;
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const headX = lerp(anim.exitPoint.x, anim.trayAnchor.x, ease);
        const headY = lerp(anim.exitPoint.y, anim.trayAnchor.y, ease);
        const midX = lerp(anim.pullEnd.x, anim.trayAnchor.x, ease * 0.75);
        const midY = lerp(anim.pullEnd.y, anim.trayAnchor.y, ease * 0.75) - Math.sin(ease * Math.PI) * 26;
        const tailX = lerp(anim.exitPoint.x, headX, clamp(ease * 1.25 - 0.15, 0, 1));
        const tailY = lerp(anim.exitPoint.y, headY, clamp(ease * 1.25 - 0.15, 0, 1));
        const iu = 1 - u;
        pts.push({
          x: iu * iu * tailX + 2 * iu * u * midX + u * u * headX,
          y: iu * iu * tailY + 2 * iu * u * midY + u * u * headY,
        });
      }

      ctx.save();
      ctx.globalAlpha = clamp(1 - Math.pow(t, 2.2), 0, 1);
      const width = ROPE_VISUAL_RADIUS * 1.9;
      this.strokeYarnCurve(ctx, buildCurvePaths(pts, width, yarn), color, width, yarn, palette.isDark, 0.65);
      ctx.restore();
    }
  }

  /**
   * Minimalist single-finger pull-out gesture for Tutorial Level 1 ONLY!
   */
  drawTutorialPullGesture(ctx, guide, nowSec) {
    if (!guide || !guide.from || !guide.pullDirection) return;
    const start = guide.from;
    const nx = guide.pullDirection.x;
    const ny = guide.pullDirection.y;
    const pullLen = 58;

    const cycle = (nowSec * 0.65) % 1;
    const tRaw = clamp((cycle - 0.12) / 0.66, 0, 1);
    const ease = tRaw < 0.5 ? 2 * tRaw * tRaw : 1 - Math.pow(-2 * tRaw + 2, 2) / 2;

    const hx = start.x + nx * pullLen * ease;
    const hy = start.y + ny * pullLen * ease;
    const fadeIn = Math.min(1, cycle / 0.14);
    const fadeOut = cycle > 0.8 ? Math.max(0, (1 - cycle) / 0.2) : 1;

    ctx.save();
    ctx.globalAlpha = fadeIn * fadeOut;

    if (cycle < 0.35) {
      const r = 10 + (cycle / 0.35) * 16;
      ctx.beginPath();
      ctx.arc(start.x, start.y, r, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(214, 99, 136, ${0.6 * (1 - cycle / 0.35)})`;
      ctx.lineWidth = 2.2;
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.arc(hx, hy, 14, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(219, 115, 145, 0.85)';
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
   * Main 60fps render frame.
   */
  render({
    board,
    theme = 'yarn',
    palette,
    activeDrag = null,
    hintPull = null,
    tutorialGuide = null,
    nowSec = 0,
  }) {
    this.ensureBoardCache(theme, palette);
    const ctx = this.ctx;
    const yarn = theme === 'yarn';

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.bgCache, 0, 0);

    // Board micro-shake on snag/cinch
    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeTimeMs > 0) {
      const amp = this.shakeIntensity * (this.shakeTimeMs / 250);
      shakeX = (Math.random() - 0.5) * 2 * amp;
      shakeY = (Math.random() - 0.5) * 2 * amp;
    }

    ctx.scale(this.scaleX * this.dpr, this.scaleY * this.dpr);
    ctx.translate(shakeX, shakeY);

    const remainingLayers = getRemainingLayers(board);
    const totalLayers = board.layers.length;

    // 1. Shrinking central yarn ball core cushion
    this.drawTangleCore(ctx, board, remainingLayers.length, totalLayers, palette);

    // 2. Extracted yarn coils neatly resting along the bottom shelf
    this.drawExtractedTray(ctx, board, theme, palette);

    // 3. Paint each tail WITH its wrap. A pinned tail must never bridge a higher wrap.
    const winGlow = this.winAnimTime > 0 ? Math.max(0, 1 - this.winAnimTime * 0.85) : 0;
    const breath = 0.5 - 0.5 * Math.cos(nowSec * Math.PI);
    const tops = board.strands.map((s) => getTopRemainingLayerForStrand(board, s.id));
    const tips = [];
    for (let i = 0; i < remainingLayers.length; i++) {
      const layer = remainingLayers[i];
      const strand = board.strands[layer.strandId];
      const curve = getActiveLayerCurve(layer);
      if (curve.length < 2) continue;

      const hasTail = tops[strand.id] === layer;
      const exposed = hasTail && !isLayerBlocked(board, layer);
      const isDragging = activeDrag?.layerId === layer.id;
      const depth = remainingLayers.length === 1 ? 1 : i / (remainingLayers.length - 1);
      const color = depthTint(palette.colors[strand.colorIndex % palette.colors.length], depth);
      const width = ROPE_VISUAL_RADIUS * 2 * (layer.twoStage ? 1.15 : 1) * (isDragging ? 1.06 : 1);
      let glow = null;
      if (this.blockerFlash?.layerId === layer.id) {
        glow = rgbaHex('#FF5656', 0.55 * this.blockerFlash.life);
      } else if (isDragging) {
        glow = strand.snagStrain > 0.1
          ? rgbaHex('#FF4D4F', 0.42 * strand.snagStrain)
          : rgbaHex(color, 0.34);
      } else if (winGlow > 0) {
        glow = rgbaHex('#FFDA5C', winGlow * 0.5);
      }

      let tail = hasTail ? strand.tailNodes : null;
      if (tail && strand.snagStrain > 0.05) {
        const vib = Math.sin(nowSec * 62) * strand.snagStrain * 2.4;
        tail = tail.map((p, idx) => {
          const offset = vib * Math.sin((idx / (tail.length - 1)) * Math.PI);
          return { x: p.x + offset, y: p.y + offset * 0.65 };
        });
      }

      // Leave the existing directional marker beneath its outgoing tail at rest.
      const markerUnderTail = hasTail && layer.requiredDirection && !isDragging;
      if (markerUnderTail) this.drawLayerDetailMarker(ctx, layer, color, palette);
      const paths = this.getWrapPaths(layer, curve, tail, width, yarn);
      this.strokeYarnCurve(ctx, paths, color, width, yarn, palette.isDark,
        0.8 + depth * 0.4, glow, exposed ? 0.08 + breath * 0.18 : 0);
      if (!markerUnderTail) this.drawLayerDetailMarker(ctx, layer, color, palette);
      if (hasTail) tips.push({ strand, layer, color, isDragging, isBlocked: !exposed });
    }

    // 4. Keep every grip visible at its actual hit position, even when its tail is buried.
    for (const { strand, layer, color, isDragging, isBlocked } of tips) {
      this.drawFreeEndTip(ctx, strand, layer, color, theme, palette, {
        isDragging, isBlocked, nowSec, breath,
        isHinted: hintPull?.strandId === strand.id,
        isTutorialTarget: tutorialGuide?.strandId === strand.id,
      });
    }

    // 5. Slip-out unwind animations (线从环口滑出 -> 落入整理区!)
    this.drawSlipAnimations(ctx, theme, palette);

    // 6. Snag point rings & sparks right at the blocking crossing!
    for (const sp of this.snagPulses) {
      ctx.save();
      const r = 9 + (1 - sp.life) * (sp.severe ? 26 : 16);
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, r, 0, Math.PI * 2);
      ctx.strokeStyle = sp.severe
        ? `rgba(255, 77, 79, ${sp.life * 0.92})`
        : `rgba(232, 125, 45, ${sp.life * 0.85})`;
      ctx.lineWidth = sp.severe ? 3.2 : 2.3;
      ctx.stroke();

      // Tiny crisp X mark at exact snag contact point
      ctx.strokeStyle = `rgba(255, 68, 74, ${sp.life})`;
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(sp.x - 4.5, sp.y - 4.5);
      ctx.lineTo(sp.x + 4.5, sp.y + 4.5);
      ctx.moveTo(sp.x + 4.5, sp.y - 4.5);
      ctx.lineTo(sp.x - 4.5, sp.y + 4.5);
      ctx.stroke();
      ctx.restore();
    }

    // 7. Tutorial Level 1 single minimalist pull gesture
    if (tutorialGuide) {
      this.drawTutorialPullGesture(ctx, tutorialGuide, nowSec);
    }

    // 8. Sparkles, floating texts & win confetti
    for (const p of this.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life);
      disc(ctx, p.x, p.y, p.size * p.life, p.color);
      ctx.restore();
    }

    for (const ft of this.floatingTexts) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, ft.life * 1.35);
      ctx.font = '800 13px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 3.6;
      ctx.strokeStyle = palette.isDark ? 'rgba(18, 22, 34, 0.9)' : 'rgba(255, 255, 255, 0.94)';
      ctx.strokeText(ft.text, ft.x, ft.y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }

    for (const c of this.confetti) {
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
