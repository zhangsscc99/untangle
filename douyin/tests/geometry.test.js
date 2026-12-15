import assert from 'node:assert/strict';
import test from 'node:test';
import { countCrossings, segmentsIntersect } from '../shared/geometry.js';

test('segmentsIntersect: 标准十字相交与不相交', () => {
  const hit = segmentsIntersect({ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }, { x: 1, y: 0 });
  assert.ok(hit);
  assert.ok(Math.abs(hit.x - 0.5) < 1e-6);
  assert.ok(Math.abs(hit.y - 0.5) < 1e-6);
  assert.equal(hit.collinear, false);

  const miss = segmentsIntersect({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 });
  assert.equal(miss, null);
});

test('segmentsIntersect: 端点相邻、T 形接触、共线重叠与共线分离等退化情形', () => {
  // 共享端点
  const touchEnd = segmentsIntersect({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 1 });
  assert.ok(touchEnd);
  assert.ok(Math.abs(touchEnd.x - 1) < 1e-6);

  // T 形接触（端点落在对方线段中段）
  const tJunction = segmentsIntersect({ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 2 });
  assert.ok(tJunction);
  assert.ok(Math.abs(tJunction.x - 1) < 1e-6);
  assert.ok(Math.abs(tJunction.y - 0) < 1e-6);

  // 共线重叠
  const colOverlap = segmentsIntersect({ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 1, y: 0 }, { x: 3, y: 0 });
  assert.ok(colOverlap);
  assert.equal(colOverlap.collinear, true);

  // 共线但不重叠
  const colDisjoint = segmentsIntersect({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }, { x: 3, y: 0 });
  assert.equal(colDisjoint, null);

  // 退化点线段落在线段上与不在线段上
  const pointOn = segmentsIntersect({ x: 0.5, y: 0.5 }, { x: 0.5, y: 0.5 }, { x: 0, y: 0 }, { x: 1, y: 1 });
  assert.ok(pointOn);
  const pointOff = segmentsIntersect({ x: 0.5, y: 0.8 }, { x: 0.5, y: 0.8 }, { x: 0, y: 0 }, { x: 1, y: 1 });
  assert.equal(pointOff, null);
});

test('countCrossings: 仅计异绳交叉，同绳自交不计入过关交叉数（DESIGN 1.2）', () => {
  // 单根绳自身打结自交（8 字环）
  const selfLoopRope = {
    nodes: [
      { x: 0.1, y: 0.5 },
      { x: 0.6, y: 0.2 },
      { x: 0.6, y: 0.8 },
      { x: 0.1, y: 0.2 },
    ],
  };
  const selfRes = countCrossings([selfLoopRope]);
  assert.equal(selfRes.count, 0);

  // 两根不同绳相交 1 次（且穿过其中一根绳的共享顶点，验证不重复计数）
  const ropeA = {
    nodes: [
      { x: 0.1, y: 0.5 },
      { x: 0.5, y: 0.5 },
      { x: 0.9, y: 0.5 },
    ],
  };
  const ropeB = {
    nodes: [
      { x: 0.5, y: 0.1 },
      { x: 0.5, y: 0.9 },
    ],
  };
  const crossRes = countCrossings([ropeA, ropeB]);
  assert.equal(crossRes.count, 1);
});
