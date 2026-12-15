import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CHAPTERS,
  LEVEL_SPECS,
  buildLevel,
  getDailyLevel,
  verifyLevelSolvable,
} from '../shared/levels.js';

test('关卡总数 >= 30 且章节划分完整，前 3 关无失败惩罚且第 1 关符合教学约束', () => {
  assert.ok(LEVEL_SPECS.length >= 30);
  assert.equal(CHAPTERS.length, 5);

  const lv1 = buildLevel(1);
  assert.equal(lv1.ropes.length, 2);
  assert.equal(lv1.obstacles.length, 0);
  assert.ok(lv1.minMoves <= 2);
  assert.equal(lv1.moveLimit, null);

  for (let id = 1; id <= 3; id++) {
    const lv = buildLevel(id);
    assert.equal(lv.moveLimit, null, `第 ${id} 关不应有步数失败惩罚`);
    assert.equal(lv.obstacles.length, 0, `第 ${id} 关不应出现障碍物规则干扰`);
  }
});

test('全部 30 关可解性证明：通过真实物理引擎重放见证拖拽后严格归 0 交叉', () => {
  for (const spec of LEVEL_SPECS) {
    const lv = buildLevel(spec.id);
    const result = verifyLevelSolvable(lv);
    assert.equal(
      result.solvable,
      true,
      `第 ${spec.id} 关不可解: start=${result.startCrossings}, end=${result.endCrossings}, moves=${result.movesUsed}, limit=${lv.moveLimit}`
    );
    assert.equal(result.endCrossings, 0, `第 ${spec.id} 关解后交叉数必须为 0`);
    assert.ok(result.startCrossings > 0, `第 ${spec.id} 关初始交叉数必须 > 0`);
  }
});

test('难度三维度单调不降（绳数、初始交叉数、最少步数）且每关新机制 <= 1', () => {
  let prevRopes = 0;
  let prevCrossings = 0;
  let prevMinMoves = 0;
  let prevMechs = new Set();

  for (const spec of LEVEL_SPECS) {
    const lv = buildLevel(spec.id);
    assert.ok(lv.ropes.length >= prevRopes, `Lv ${spec.id} 绳数下降`);
    assert.ok(lv.initialCrossings >= prevCrossings, `Lv ${spec.id} 初始交叉数下降`);
    assert.ok(lv.minMoves >= prevMinMoves, `Lv ${spec.id} 最少步数下降`);

    if (spec.id > 1) {
      const added = spec.mechanics.filter((m) => !prevMechs.has(m));
      assert.ok(added.length <= 1, `Lv ${spec.id} 新增机制超过 1 个: ${added.join(',')}`);
    }

    prevRopes = lv.ropes.length;
    prevCrossings = lv.initialCrossings;
    prevMinMoves = lv.minMoves;
    prevMechs = new Set(spec.mechanics);
  }
});

test('每日一关种子确定性与离线可解性', () => {
  const dayA1 = getDailyLevel('2026-12-15');
  const dayA2 = getDailyLevel('2026-12-15');
  const dayB = getDailyLevel('2026-12-16');

  assert.equal(dayA1.seed, dayA2.seed);
  assert.equal(dayA1.initialCrossings, dayA2.initialCrossings);
  assert.deepEqual(dayA1.ropes[0].nodes, dayA2.ropes[0].nodes);
  assert.notEqual(dayA1.seed, dayB.seed);

  for (const dateKey of ['2026-12-15', '2026-12-16', '2026-12-17', '2026-12-25', '2027-01-01']) {
    const dl = getDailyLevel(dateKey);
    const res = verifyLevelSolvable(dl);
    assert.equal(res.solvable, true, `每日一关 ${dateKey} 必须可解`);
    assert.equal(res.endCrossings, 0);
  }
});
