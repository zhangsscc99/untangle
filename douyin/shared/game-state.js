// 共享玩法会话状态机：Feed 与详情页共享同一实例，实现无缝续玩
import { countCrossings } from './geometry.js';
import { LEVEL_SPECS, buildLevel, formatDateKey, getDailyLevel } from './levels.js';
import {
  BOARD_BOUNDS,
  dragRopeNode,
  findNearestGrabbableNode,
  settleRopes,
} from './physics.js';
import { createProgressStore, getNearWinPrompt } from './storage.js';

const MAX_PARTICLES = 36;

export function createGameSession(store = createProgressStore()) {
  const state = {
    store,
    level: null,
    levelId: 1,
    isDaily: false,
    dateKey: null,
    status: 'playing', // 'playing' | 'won' | 'failed'
    moves: 0,
    elapsed: 0,
    crossings: { count: 0, points: [] },
    nearWinPrompt: '',
    lastClearResult: null, // { stars, streak, bestStreak, newlyUnlocked }
    // 拖拽态（详情页）
    drag: null, // { ropeIdx, nodeIdx, startPos, moved }
    // 收敛计时（松手后做轻微收敛，无回弹）
    settleTimer: 0,
    // Feed 单击动画牵引任务
    autoPull: null, // { ropeIdx, nodeIdx, target, timer, duration }
    // 视觉动画与特效
    animTime: 0,
    tutorialVisible: true,
    particles: [],
    pulseCrossings: 0,
    statusBanner: '',
  };

  function recomputeCrossings() {
    const prevCount = state.crossings.count;
    state.crossings = countCrossings(state.level.ropes);
    state.nearWinPrompt = getNearWinPrompt(state.crossings.count);
    if (state.crossings.count < prevCount) {
      state.pulseCrossings = 1;
    }
  }

  function spawnConfetti(cx, cy, count = 20) {
    const palette = ['#ff6b6b', '#2ee6c5', '#ffd166', '#7b8cff', '#f472b6', '#ffffff'];
    for (let i = 0; i < count; i++) {
      if (state.particles.length >= MAX_PARTICLES) state.particles.shift();
      const angle = (Math.PI * 2 * i) / count + ((i * 37) % 10) * 0.05;
      const speed = 0.22 + ((i * 53) % 10) * 0.04;
      state.particles.push({
        x: cx,
        y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 0.14,
        life: 0,
        maxLife: 0.7 + ((i * 19) % 10) * 0.04,
        color: palette[i % palette.length],
        size: 5 + (i % 4) * 2,
      });
    }
  }

  function checkOutcome(afterMove = false) {
    if (state.status !== 'playing') return;
    recomputeCrossings();
    if (state.crossings.count === 0) {
      state.status = 'won';
      state.drag = null;
      state.autoPull = null;
      state.tutorialVisible = false;
      state.lastClearResult = store.recordLevelClear({
        levelId: state.levelId,
        isDaily: state.isDaily,
        dateKey: state.dateKey,
        moves: Math.max(1, state.moves),
        elapsedSec: state.elapsed,
        levelSpec: state.level,
      });
      state.statusBanner = `解开成功！获 ${state.lastClearResult.stars} 星`;
      spawnConfetti(0.5, 0.45, 28);
      return;
    }

    // 前 3 关无失败惩罚（moveLimit === null），仅有限步关卡在超步时判定失败
    if (afterMove && state.level.moveLimit !== null && state.moves >= state.level.moveLimit) {
      state.status = 'failed';
      state.drag = null;
      state.autoPull = null;
      store.recordFail();
      state.statusBanner = '步数用完，点「重开」再来一次';
    }
  }

  function loadBuiltLevel(lv) {
    state.level = lv;
    state.levelId = lv.id;
    state.isDaily = Boolean(lv.isDaily);
    state.dateKey = lv.dateKey || null;
    state.status = 'playing';
    state.moves = 0;
    state.elapsed = 0;
    state.drag = null;
    state.autoPull = null;
    state.settleTimer = 0;
    state.lastClearResult = null;
    state.particles.length = 0;
    state.pulseCrossings = 0;
    state.tutorialVisible = lv.id === 1 || Boolean(lv.newMechanic);
    state.statusBanner = lv.hint || '';
    state.crossings = countCrossings(lv.ropes);
    state.nearWinPrompt = getNearWinPrompt(state.crossings.count);
  }

  function loadLevel(levelId) {
    const safeId = Math.max(1, Math.min(LEVEL_SPECS.length, Number(levelId) || 1));
    store.setCurrentLevel(safeId);
    const lv = buildLevel(safeId);
    loadBuiltLevel(lv);
    return lv;
  }

  function loadDaily(dateKey = formatDateKey()) {
    const lv = getDailyLevel(dateKey);
    loadBuiltLevel(lv);
    return lv;
  }

  function restart() {
    if (state.isDaily) return loadDaily(state.dateKey || formatDateKey());
    return loadLevel(state.levelId);
  }

  function nextLevel() {
    if (state.isDaily) {
      return loadLevel(store.state.unlockedLevel || 1);
    }
    const nextId = state.levelId < LEVEL_SPECS.length ? state.levelId + 1 : 1;
    return loadLevel(nextId);
  }

  // ---------------- 详情页拖动输入 ----------------
  function beginDrag(normPoint, hitRadius = 0.068) {
    if (state.status !== 'playing' || !state.level) return false;
    state.autoPull = null;
    const hit = findNearestGrabbableNode(
      state.level.ropes,
      normPoint,
      hitRadius,
      Boolean(state.level.midOnly)
    );
    if (!hit) return false;
    state.drag = {
      ropeIdx: hit.ropeIdx,
      nodeIdx: hit.nodeIdx,
      startPos: { x: normPoint.x, y: normPoint.y },
      moved: false,
    };
    state.tutorialVisible = false;
    return true;
  }

  function moveDrag(normPoint) {
    if (!state.drag || state.status !== 'playing' || !state.level) return false;
    const rope = state.level.ropes[state.drag.ropeIdx];
    const prevC = state.crossings.count;
    dragRopeNode(rope, state.drag.nodeIdx, normPoint, state.level.obstacles, BOARD_BOUNDS, 12);
    if (Math.hypot(normPoint.x - state.drag.startPos.x, normPoint.y - state.drag.startPos.y) > 0.02) {
      state.drag.moved = true;
    }
    recomputeCrossings();
    if (state.crossings.count < prevCountSafe(prevC)) {
      spawnConfetti(normPoint.x, normPoint.y, 6);
    }
    if (state.crossings.count === 0) {
      // 拖动中一旦完全解开，记录本次有效步数并立即结算过关
      state.moves += 1;
      checkOutcome(true);
    }
    return true;
  }

  function prevCountSafe(c) {
    return typeof c === 'number' ? c : 0;
  }

  function endDrag() {
    if (!state.drag) return false;
    const wasMoved = state.drag.moved;
    state.drag = null;
    state.settleTimer = 0.22;
    settleRopes(state.level.ropes, state.level.obstacles, BOARD_BOUNDS, 4);
    if (wasMoved && state.status === 'playing') {
      state.moves += 1;
      checkOutcome(true);
    } else {
      recomputeCrossings();
    }
    return wasMoved;
  }

  function cancelDrag() {
    state.drag = null;
  }

  // ---------------- Feed 单击解结（严格只响应独立单击） ----------------
  /**
   * 玩家在 Feed 单击棋盘上的交叉点或绳结时，挑选距离最近的未解见证步，
   * 启动一段 0.24s 平滑软绳解结动画，单次点按立即见效、不依赖拖动或连击。
   */
  function triggerTapUntangle(normPoint) {
    if (state.status !== 'playing' || !state.level || state.autoPull) return false;
    const witness = state.level.witnessMoves || [];
    let bestMv = null;
    let bestScore = Infinity;

    for (let i = 0; i < witness.length; i++) {
      const mv = witness[i];
      const rope = state.level.ropes[mv.ropeIdx];
      if (!rope) continue;
      const node = rope.nodes[mv.nodeIdx];
      const target = mv.waypoints[mv.waypoints.length - 1];
      const remain = Math.hypot(node.x - target.x, node.y - target.y);
      if (remain < 0.035) continue; // 该结已解开
      const tapDist = normPoint ? Math.hypot(node.x - normPoint.x, node.y - normPoint.y) : 0;
      const score = tapDist;
      if (score < bestScore) {
        bestScore = score;
        bestMv = mv;
      }
    }

    // 若玩家拖动打乱过绳结导致见证节点均接近目标，回退到拉动仍在交叉中的第一条绳的中段回已解位
    if (!bestMv && state.crossings.points.length > 0) {
      const cp = state.crossings.points[0];
      const rIdx = cp.ropeA;
      const rope = state.level.ropes[rIdx];
      const solved = state.level.solvedRopes[rIdx];
      if (rope && solved) {
        let farthestNode = 8;
        let maxD = 0;
        for (let k = 4; k <= 12; k++) {
          const d = Math.hypot(rope.nodes[k].x - solved.nodes[k].x, rope.nodes[k].y - solved.nodes[k].y);
          if (d > maxD) {
            maxD = d;
            farthestNode = k;
          }
        }
        bestMv = {
          ropeIdx: rIdx,
          nodeIdx: farthestNode,
          waypoints: [{ x: solved.nodes[farthestNode].x, y: solved.nodes[farthestNode].y }],
        };
      }
    }

    if (!bestMv) return false;
    state.tutorialVisible = false;
    state.autoPull = {
      ropeIdx: bestMv.ropeIdx,
      nodeIdx: bestMv.nodeIdx,
      target: bestMv.waypoints[bestMv.waypoints.length - 1],
      timer: 0,
      duration: 0.24,
    };
    return true;
  }

  function tick(dt) {
    state.animTime += dt;
    let active = false;

    if (state.status === 'playing' && !state.autoPull && !state.drag) {
      state.elapsed += dt;
    } else if (state.status === 'playing') {
      state.elapsed += dt;
    }

    if (state.pulseCrossings > 0) {
      state.pulseCrossings = Math.max(0, state.pulseCrossings - dt * 3.5);
      active = true;
    }

    // Feed 单击触发的平滑软绳牵引动画
    if (state.autoPull && state.status === 'playing' && state.level) {
      const ap = state.autoPull;
      ap.timer += dt;
      const rope = state.level.ropes[ap.ropeIdx];
      const cur = rope.nodes[ap.nodeIdx];
      const frac = Math.min(1, dt / Math.max(0.04, ap.duration - ap.timer + dt));
      const stepTarget = {
        x: cur.x + (ap.target.x - cur.x) * Math.min(1, frac * 1.45),
        y: cur.y + (ap.target.y - cur.y) * Math.min(1, frac * 1.45),
      };
      dragRopeNode(rope, ap.nodeIdx, stepTarget, state.level.obstacles, BOARD_BOUNDS, 12);
      recomputeCrossings();
      active = true;

      const distLeft = Math.hypot(rope.nodes[ap.nodeIdx].x - ap.target.x, rope.nodes[ap.nodeIdx].y - ap.target.y);
      if (ap.timer >= ap.duration || distLeft < 0.012) {
        dragRopeNode(rope, ap.nodeIdx, ap.target, state.level.obstacles, BOARD_BOUNDS, 12);
        settleRopes(state.level.ropes, state.level.obstacles, BOARD_BOUNDS, 4);
        spawnConfetti(ap.target.x, ap.target.y, 8);
        state.autoPull = null;
        state.moves += 1;
        checkOutcome(true);
      }
    }

    // 松手后轻微收敛（不回弹）
    if (state.settleTimer > 0 && state.level) {
      state.settleTimer = Math.max(0, state.settleTimer - dt);
      settleRopes(state.level.ropes, state.level.obstacles, BOARD_BOUNDS, 3);
      recomputeCrossings();
      active = true;
    }

    // 庆祝粒子
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.life += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 0.55 * dt;
      if (p.life >= p.maxLife) {
        state.particles.splice(i, 1);
      } else {
        active = true;
      }
    }

    // 教学引导 / 交叉点呼吸提示时保持轻量动画（或在无动画时可暂停）
    if (state.status === 'playing' && (state.tutorialVisible || state.crossings.count <= 3 || state.drag)) {
      active = true;
    }
    return active;
  }

  // 初始化默认进入当前已解锁/上次关卡
  loadLevel(store.state.currentLevel || 1);

  return {
    state,
    store,
    loadLevel,
    loadDaily,
    restart,
    nextLevel,
    beginDrag,
    moveDrag,
    endDrag,
    cancelDrag,
    triggerTapUntangle,
    tick,
    recomputeCrossings,
  };
}

// Feed 与详情页共享的单例会话（ES 模块只初始化一次）
export const sharedStore = createProgressStore();
export const sharedSession = createGameSession(sharedStore);
