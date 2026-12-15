import assert from 'node:assert/strict';
import test from 'node:test';
import { countCrossings } from '../shared/geometry.js';
import { buildLevel } from '../shared/levels.js';
import {
  BOARD_BOUNDS,
  MAX_STEP_DIST,
  dragRopeNode,
  isNodeGrabbable,
  isObstacleBlockingRope,
  maxStretchRatio,
  settleRopes,
} from '../shared/physics.js';

test('拖拽稳定性：极端大幅度拖拽不撕裂、不瞬移、端点绝对固定', () => {
  const lv = buildLevel(1);
  const rope = lv.ropes[0];
  const anchorA0 = { ...rope.anchorA };
  const anchorB0 = { ...rope.anchorB };

  // 连续向棋盘外极端坐标拖拽 20 步
  const extremeTargets = [
    { x: 5.0, y: -3.0 },
    { x: -4.0, y: 6.0 },
    { x: 0.5, y: 0.02 },
    { x: 0.5, y: 0.98 },
  ];

  for (const target of extremeTargets) {
    for (let step = 0; step < 12; step++) {
      const before = { ...rope.nodes[8] };
      dragRopeNode(rope, 8, target, lv.obstacles, BOARD_BOUNDS, 12);
      const after = rope.nodes[8];

      // 不瞬移：单步位移不超过 MAX_STEP_DIST + 约束微小修正容差
      const moved = Math.hypot(after.x - before.x, after.y - before.y);
      assert.ok(moved <= MAX_STEP_DIST + 0.03, `单步位移异常过大: ${moved}`);

      // 不撕裂：任意段拉伸比 <= 1.08
      const stretch = maxStretchRatio(rope);
      assert.ok(stretch <= 1.08, `绳体发生撕裂拉伸: ${stretch}`);

      // 两端点绝对固定
      assert.deepEqual(rope.nodes[0], anchorA0);
      assert.deepEqual(rope.nodes[rope.nodes.length - 1], anchorB0);
    }
  }
});

test('松手保持形状：不自动回弹回初始位置', () => {
  const lv = buildLevel(1);
  const rope = lv.ropes[0];
  const initialY = rope.nodes[8].y;

  // 拖到上方 (0.50, 0.14)
  for (let i = 0; i < 15; i++) {
    dragRopeNode(rope, 8, { x: 0.5, y: 0.14 }, lv.obstacles, BOARD_BOUNDS, 12);
  }
  const droppedY = rope.nodes[8].y;
  assert.ok(Math.abs(droppedY - initialY) > 0.25);

  // 松手后执行多帧轻微收敛
  for (let f = 0; f < 20; f++) {
    settleRopes(lv.ropes, lv.obstacles, BOARD_BOUNDS, 4);
  }
  const settledY = rope.nodes[8].y;
  assert.ok(Math.abs(settledY - droppedY) < 0.03, `松手发生回弹: dropped=${droppedY}, settled=${settledY}`);
});

test('障碍钉排斥与同色门禁规则（colorGate）+ 仅拖中段规则（midOnly）', () => {
  const lv25 = buildLevel(25);
  assert.equal(lv25.midOnly, true);
  assert.equal(isNodeGrabbable(lv25.ropes[0], 2, true), false);
  assert.equal(isNodeGrabbable(lv25.ropes[0], 8, true), true);
  assert.equal(isNodeGrabbable(lv25.ropes[0], 14, true), false);

  const regularObs = { x: 0.5, y: 0.5, r: 0.03, colorId: null };
  const colorGate0 = { x: 0.5, y: 0.5, r: 0.03, colorId: 0 };
  assert.equal(isObstacleBlockingRope(regularObs, lv25.ropes[0]), true);
  assert.equal(isObstacleBlockingRope(colorGate0, lv25.ropes[0]), false); // 同色通行
  assert.equal(isObstacleBlockingRope(colorGate0, lv25.ropes[1]), true);  // 异色阻挡
});

test('60fps 性能预算：最重关卡（Lv 30, 6 绳 + 4 障碍）连续 60 帧拖拽 + 交叉检测耗时远低于预算', () => {
  const lv30 = buildLevel(30);
  const t0 = performance.now();
  for (let f = 0; f < 60; f++) {
    const angle = (f / 60) * Math.PI * 2;
    dragRopeNode(
      lv30.ropes[0],
      8,
      { x: 0.5 + Math.cos(angle) * 0.1, y: 0.5 + Math.sin(angle) * 0.1 },
      lv30.obstacles,
      BOARD_BOUNDS,
      12
    );
    countCrossings(lv30.ropes);
  }
  const elapsedMs = performance.now() - t0;
  // 60 帧（1 秒实时时间）内的纯逻辑+物理+交叉预算应远小于 250ms（单帧 < 4ms）
  assert.ok(elapsedMs < 250, `60 帧物理+交叉总耗时过高: ${elapsedMs.toFixed(2)}ms`);
});
