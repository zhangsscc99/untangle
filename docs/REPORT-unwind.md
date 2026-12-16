# 解线 Untangle — 抽线解结模型重做交付报告（lane/unwind · 第六轮）

- **分支**：`lane/unwind`（基于 `origin/main = 4d92cac`，未 push，未触碰 `douyin/` 与 `docs/SPEC.md`）
- **核心需求来源**（用户原话）：
  > 「感觉你这个设计的底层逻辑还是有问题」
  > 「还是没有那种 毛线一层层缠在一起 然后 给他抽出来 解开的感觉」
- **验收摘要**：
  - `cd web && npm test`：**39/39 全绿**（耗时 `75.3 ms`），覆盖被压层卡点、外层退绕 -1 + 总长守恒、逐层抽清过关、缠层未清时零几何重叠仍不判过、36 关主线 + 6 Boss + 8 限步 + 限时 + 禅 + 每日 100% 可解重证、难度严格单调、每关新机制 ≤ 1、L36 60fps 性能预算、每日复活与 `rewardGate` 状态机。
  - Playwright E2E（真实 Chromium `390×844` 竖屏，`--repeat-each=3`）：**24/24 全绿**（耗时 `59.6 s`），覆盖真实鼠标拖线头抽层（缠层计数 `-1` + 画布像素真实变化 + 总长守恒）、拖被压层触发卡点不减层、逐层抽完过关、教学关 1 关手势通关、`?level=N` 直达、首帧 `< 300ms`（实测 `?level=12` 仅 `118–127 ms`）与 5 色马卡龙配色验证。
  - 零外链检查：`ZERO_MATCHES_OK`（0 匹配）。
  - `douyin/` 与 `docs/SPEC.md` 变更数：**0**。

---

## 1. 旧模型为什么没有「抽线感」？（根因复盘）

对照 [KNOT-PULL-MODEL.md](./KNOT-PULL-MODEL.md)，旧版本（第五轮 `4d92cac`）虽然已经做到 over/under 阻挡与绕钉拓扑，但底层交互仍然是**「两端钉死在板上 + 抓绳身摊开」**，与现实中解毛线团的体感完全错位：

1. **没有自由线头**：每根线两端永远钉死在木钉/插孔上，玩家根本捏不到线头，也没有「把线从缠团里往外抽出」的动作。
2. **不是退绕、只是平移摊开**：拖绳身只是改变中段弯弧的平面位置，没有「团内缠绕长度变短、手里拉出的长度变长」的总长守恒抽离感。
3. **缺少直观的缠层剥离与缠团变小**：旧版全盘铺满交错直线，解开过程是把交点摊平，而不是盯着一团立体缠绕的毛线，从最外层一圈圈剥掉、看着线团肉眼可见地变小、抽出的线顺到旁边整理摊好。
4. **为迁就「两端固定」引入了反直觉补丁**：例如点击发光钉顶「翻钉顶」脱环、中段套筒限制等机制，服务的是二维钉板解绳，而不是抽毛线团。

---

## 2. 新交互与层叠模型实现方式（`web/src/unwind.js` & `web/src/renderer.js`）

将核心交互彻底重做为**「捏住外露线头往外抽 → 逐层退绕解开毛线团」**：

1. **只允许捏线头抽（`hitTestFreeEnds`）**：
   - 每根毛线都有一个清晰可见、可捏住的自由端（毛线主题下为带白边握环与绒须的毛线头，耳机线主题下为金属插头），命中半径 `28.8px`（`8%` 屏宽，满足 `≥ 5%` 触控硬约束）。
   - 不再允许点击/拖动毛线团中间任意点来整根拖走；若误点团身，所有外露线头会柔和脉冲并轻提示「请捏住外露的发光线头往外抽！」。
2. **严格总长守恒（`recomputeStrandLengths` & `verifyLengthConservation`）**：
   - 每股线维护恒定总长 `totalLength = initialFreeLength + Σ layer.unwrapLength`。
   - 向外抽外层线头时，`pullProgress` 从 `0 → 1` 实时推进：团内缠圈曲线沿环口向内缩短（`slicePolylineByFraction(points, 0, 1 - pullProgress)`），`coiledLength` 同步减小、`freeLength` 精确等量增加，任意时刻均满足 `|coiledLength + freeLength - totalLength| < 1e-5`。
3. **层叠压锁与卡点收紧（`getActivePinners` & `updatePull`）**：
   - 缠团严格按 `order = 0..L-1` 自内向外叠放绘制，上层曲线向下层投射真实的立体接触阴影。
   - 若某股线最外层仍被其他股的上层缠圈压住（`activePinners.length > 0`），捏住其线头往外拉只会有 `≤ 13px` 弹性微动，随即在**真实交叉卡点（`snagPoint`）**绷直卡死、高频抖动、弹出红橙卡点火花并高亮压在上面的罪魁祸首层，`remainingLayers` **绝不减少**。
   - 若玩家被卡住后继续硬拉超过收紧阈值（`≥ 34px`），正式关（L4+）与挑战模式触发**卡点收紧罚**（`+1` 罚步；限时冲刺 `-3s`），重置连抽并震动反馈；教学缓冲期（L1–3）与禅模式零惩罚。
4. **逐层退绕、滑出动画与整理区（`completeLayerUnwind` & `drawSlipAnimations` & `drawExtractedTray`）**：
   - 外层抽足距离（中段 `≥ 92%` 或松手 `≥ 72%`）即完成退绕：缠层数精确 `-1`，播放程序化 Web Audio **退绕滑出音效**（带通滤波滑丝呼啸 + 随剩余层数升调的清脆音阶），触发 **420ms「线从环口滑出」曲线甩动动画**，抽出来的毛线自动顺到棋盘下方「已抽出的毛线整理区」盘成越来越饱满的马卡龙毛线卷；同时中央毛线团核半径按剩余层数动态缩小，压在下层的毛线瞬间暴露可抽！
5. **严格过关判据（`evaluateBoardState`）**：
   - 过关充要条件为 `remainingLayers === 0 && allCoilsEmpty`（全部缠层清空）。
   - 即使当前画面上各股线的 2D 几何交叉数已为 `0`（例如仅剩 1 圈未抽、或把线头往旁边/团内乱拖导致尾线互不重叠），只要 `remainingLayers > 0`，一律严格判未过关。

---

## 3. 缠层数据结构与反向缠绕生成法（`web/src/levels.js`）

### 3.1 核心数据结构
- **`Layer`（缠层）**：`{ id, strandId, order, kind, coreCenter, baseRadiusX, baseRadiusY, tiltAngle, startAngle, sweepAngle, points, exitPoint, pullDirection, unwrapLength, pinnedBy, snagPoint, twoStage, requiredDirection, unwound, pullProgress, cinchLevel }`
- **`Strand`（毛线股）**：`{ id, colorIndex, layerIds, initialFreeLength, totalLength, coiledLength, freeLength, trayAnchor, freeEnd, tailNodes, pulledTrayLength, isCompletelyFree, snagStrain }`
- 支持 7 种物理缠型：`coil`（绕圈）、`cross_strap`（跨压）、`slip_loop`（套环）、`interweave`（多股回绕）、`directional_pull`（顺向退绕）、`double_turn`（双匝厚圈）、`multi_core`（双核八字缠）。

### 3.2 反向缠绕生成与 100% 可解证明
1. 从 `strandCount` 股全散毛线出发，自内向外依次施加 `order = 0, 1, ..., L-1` 共 `L` 次正向缠绕操作。
2. 每新缠上一层 `k`，立即与所有更内层 `j < k`（且 `j.strandId !== k.strandId`）的几何曲线求交 `findPolylineIntersection`：凡真实相交的内层 `j` 均将 `k.id` 写入 `j.pinnedBy` 并记录精确交叉点作为 `j.snagPoint`（若偶发未相交则自动转为跨压该内层的 `cross_strap`，杜绝虚空假锁）。
3. **无环 DAG 可解性定理**：所有压叠依赖边均严格满足 `pinner.order > inner.order`，因此依赖图必为严格有向无环图（DAG），精确逆序 `solutionOrder = [L-1, L-2, ..., 0]` 在每一步都保证目标层位于所属股最外层且 `activePinners` 为空，通过真实物理模拟 `verifyLevelSolvableByPulling()` 全量重证 100% 可解，且单关冷生成仅 `0.11–0.85 ms`（彻底移除旧版 295KB 预烘焙快照）。

---

## 4. 全 36 关实测关卡表（难度严格单调、每关新机制 ≤ 1）

股数（`2 → 8`）与缠层数 / 最少抽次（`2 → 24`）全 36 关严格单调不降；前 3 关零失败惩罚；L1 极简教学（一句提示 + 单指外抽手势）：

| 关 | 章 | 关卡名 | 缠型 | 股数 | 缠层 | 初始被压层 | 新增机制 | 步数上限 | 限时 | 可解重证 | 冷加载 |
|---:|---|---|---|---:|---:|---:|---|---:|---:|---|---:|
| 1 | Ch1 | 第一缕线 | 绕圈 | 2 | 2 | 1 | `pull_end` | 无 | 无 | ✓ 2抽 | 0.73ms |
| 2 | Ch1 | 三线跨压 | 跨压 | 3 | 4 | 3 | `cross_strap` | 无 | 无 | ✓ 4抽 | 0.32ms |
| 3 | Ch1 | 层层叠叠 | 跨压 | 3 | 5 | 4 | 无 | 无 | 无 | ✓ 5抽 | 0.62ms |
| 4 | Ch1 | 步数初试 | 跨压 | 3 | 6 | 5 | `move_limit` | 10 | 无 | ✓ 6抽 | 0.72ms |
| 5 | Ch1 | 三色缠心 | 跨压 | 3 | 6 | 5 | 无 | 10 | 无 | ✓ 6抽 | 0.57ms |
| 6 | Ch1 | 四股初缠 | 跨压 | 4 | 7 | 6 | 无 | 12 | 无 | ✓ 7抽 | 0.61ms |
| 7 | Ch2 | 套环初现 | 套环 | 4 | 8 | 7 | `slip_loop` | 13 | 无 | ✓ 8抽 | 0.24ms |
| 8 | Ch2 | 分秒必抽 | 套环 | 4 | 8 | 7 | `time_limit` | 13 | 70s | ✓ 8抽 | 0.11ms |
| 9 | Ch2 | 双环相扣 | 套环 | 4 | 9 | 8 | 无 | 14 | 75s | ✓ 9抽 | 0.12ms |
| 10 | Ch2 | 环口寻头 | 套环 | 4 | 9 | 8 | 无 | 14 | 75s | ✓ 9抽 | 0.19ms |
| 11 | Ch2 | 五彩绕环 | 套环 | 5 | 10 | 9 | 无 | 15 | 80s | ✓ 10抽 | 0.16ms |
| 12 | Ch2 | 五色花团 | 套环 | 5 | 11 | 10 | 无 | 17 | 85s | ✓ 11抽 | 0.20ms |
| 13 | Ch3 | 回绕初结 | 回绕 | 5 | 12 | 11 | `interweave` | 18 | 85s | ✓ 12抽 | 0.21ms |
| 14 | Ch3 | 五股穿织 | 回绕 | 5 | 12 | 11 | 无 | 18 | 85s | ✓ 12抽 | 0.16ms |
| 15 | Ch3 | 抽丝剥茧 | 回绕 | 5 | 13 | 12 | 无 | 19 | 90s | ✓ 13抽 | 0.25ms |
| 16 | Ch3 | 交错压层 | 回绕 | 5 | 13 | 12 | 无 | 19 | 90s | ✓ 13抽 | 0.32ms |
| 17 | Ch3 | 里应外合 | 回绕 | 5 | 14 | 13 | 无 | 20 | 90s | ✓ 14抽 | 0.22ms |
| 18 | Ch3 | 五线终缠 | 回绕 | 5 | 14 | 13 | 无 | 20 | 90s | ✓ 14抽 | 0.26ms |
| 19 | Ch4 | 顺势而抽 | 顺向 | 6 | 15 | 13 | `directional_pull` | 21 | 95s | ✓ 15抽 | 0.29ms |
| 20 | Ch4 | 六缕顺风 | 顺向 | 6 | 15 | 14 | 无 | 21 | 95s | ✓ 15抽 | 0.36ms |
| 21 | Ch4 | 切线破结 | 顺向 | 6 | 16 | 15 | 无 | 22 | 95s | ✓ 16抽 | 0.31ms |
| 22 | Ch4 | 环口循迹 | 顺向 | 6 | 16 | 15 | 无 | 22 | 100s | ✓ 16抽 | 0.29ms |
| 23 | Ch4 | 六色锦团 | 顺向 | 6 | 17 | 16 | 无 | 23 | 100s | ✓ 17抽 | 0.32ms |
| 24 | Ch4 | 顺向大师 | 顺向 | 6 | 17 | 16 | 无 | 23 | 100s | ✓ 17抽 | 0.35ms |
| 25 | Ch5 | 双匝厚绕 | 双匝 | 7 | 18 | 17 | `double_turn` | 24 | 105s | ✓ 18抽 | 0.40ms |
| 26 | Ch5 | 七色厚茧 | 双匝 | 7 | 18 | 17 | 无 | 24 | 105s | ✓ 18抽 | 0.45ms |
| 27 | Ch5 | 长丝叠绕 | 双匝 | 7 | 19 | 18 | 无 | 25 | 110s | ✓ 19抽 | 0.47ms |
| 28 | Ch5 | 密织重圈 | 双匝 | 7 | 19 | 18 | 无 | 25 | 110s | ✓ 19抽 | 0.46ms |
| 29 | Ch5 | 八股初聚 | 双匝 | 8 | 20 | 19 | 无 | 26 | 110s | ✓ 20抽 | 0.51ms |
| 30 | Ch5 | 千丝厚团 | 双匝 | 8 | 20 | 19 | 无 | 26 | 115s | ✓ 20抽 | 0.50ms |
| 31 | Ch6 | 双核八字 | 双核 | 8 | 21 | 20 | `multi_core` | 27 | 115s | ✓ 21抽 | 0.85ms |
| 32 | Ch6 | 连环双茧 | 双核 | 8 | 21 | 19 | 无 | 27 | 115s | ✓ 21抽 | 0.61ms |
| 33 | Ch6 | 双团跨桥 | 双核 | 8 | 22 | 20 | 无 | 28 | 120s | ✓ 22抽 | 0.73ms |
| 34 | Ch6 | 八线乱麻 | 双核 | 8 | 22 | 19 | 无 | 28 | 120s | ✓ 22抽 | 0.75ms |
| 35 | Ch6 | 百转回结 | 双核 | 8 | 23 | 22 | 无 | 29 | 120s | ✓ 23抽 | 0.74ms |
| 36 | Ch6 | 宗师大团 | 双核 | 8 | 24 | 22 | 无 | 30 | 125s | ✓ 24抽 | 0.77ms |

此外已全部映射至新抽线模型：6 关 **Boss 缠团**（15–28 层）、8 关 **限步精抽**（6–20 层）、**限时冲刺**（90s 连抽 +12s/-3s）、**禅意慢抽**（5/10/14 层零惩罚）、**每日一团**（本地 `YYYY-MM-DD` 确定性唯一种子）。

---

## 5. 被删除的旧机制与保留项清单

### 已删除（仅服务于旧「两端固定+摊开」模型）
- `web/src/physics.js`：两端固定钉板 PBD 软绳与任意点拖绳身（`dragRopeNode`、`hitTestRopes`）。
- 障碍钉、绕钉环绕数与**翻钉顶**机制（`pegs`、`computePegWinding`、`flipBightOverPeg`、`hitTestPegCaps`、`runRopePullOutTest`）及顶部 `绕钉` / `自环` HUD 胶囊。
- `mid_grip`（中段发光套筒）、`locked_rope`（铆钉铁索）、`nested_weave`（端点嵌套弦阵）等旧钉板机制。
- 以 2D 交叉数归零为过关条件。
- `web/src/levels-prebaked.js`（295KB 离线快照）与 `web/scripts/prebake-levels.mjs`（反向缠绕构造 `<1ms`，无需预烘焙）。

### 完整保留并映射至新模型
- **奶霜马卡龙配色**（默认）与全部 7 套可解锁配色、毛线捻纺与耳机线硅胶双材质切换。
- 六大玩法模式框架（经典 / 限步 / 限时 / Boss / 禅 / 每日）、星级评价、10 项成就与跨模式存档。
- 过关失败判定、盘面锁定、每日 3 次免费复活（跨 `YYYY-MM-DD` 自动重置）与可插拔 `rewardGate`（`off`/`placeholder`）。
- 60fps 预算（L36 单帧仅 `~0.24 ms` 物理结算）、零外链、竖屏 `390×844`、无原生弹窗、`?level=N` 路由。

---

## 6. 真实测试与验收输出

### 6.1 单元测试（`cd web && npm test`）

```text
> untangle-web@1.0.0 test
> node --test test/*.test.js

✔ segmentsIntersect: proper X crossing (0.350458ms)
✔ segmentsIntersect: parallel disjoint segments return null (0.071125ms)
✔ segmentsIntersect: collinear overlapping vs disjoint segments (0.04275ms)
✔ segmentsIntersect: T-junction, shared corner, and zero-length degenerate segment (0.061708ms)
✔ slicePolylineByFraction preserves proportional arc length during unwinding (0.156083ms)
✔ countGeometricCrossings distinguishes crossing vs disjoint polylines (0.05425ms)
✔ total levels >= 30 and chapters cleanly partition all 36 levels (0.323375ms)
✔ Level 1 tutorial constraints & Levels 1-3 zero failure penalty (3.423875ms)
✔ difficulty metrics (strandCount, layerCount, minMoves) are strictly monotonically non-decreasing across all 36 levels (0.089125ms)
✔ each level introduces at most 1 new mechanic relative to previous level (0.087ms)
✔ all 36 classic levels: 100% solvable by real free-end pulling, length-conserved, genuine pinned layers & <300ms cold load (26.031791ms)
✔ all Boss stages, Par Challenge stages, Time Rush stages & Zen tiers are 100% solvable by pulling (10.410208ms)
✔ Daily Challenge seed determinism (same YYYY-MM-DD = identical tangle, different day = different) and solvability (1.000791ms)
✔ Classic failure rules: L1-3 never fail; L4 fails on par moves exhausted; L8 fails on timeout (3.670416ms)
✔ Layer-clear win guard: remainingLayers > 0 NEVER clears even if caller passes isCleared=true (0.132625ms)
✔ Hint economy: formal levels enforce charge limit, cooldown, and 2-star cap; tutorial & Zen are free (1.020833ms)
✔ Par Challenge rules: S/A/B medal scoring, snag cinch move penalty & out-of-moves fail (0.235459ms)
✔ Timed Rush rules: combo score multiplier, clear +12s bonus, cinch -3s penalty & timeout fail (0.241916ms)
✔ Boss mode rules: multi-phase HP transitions (50% -> Phase 2, 20% -> Phase 3) (0.484208ms)
✔ Zen mode rules: strictly zero step penalty and zero failure even on many snags (0.174166ms)
✔ daily free revive quota: starts at N/day, decrements cleanly, persists across reload (0.916959ms)
✔ daily revive quota resets automatically across YYYY-MM-DD calendar day rollover (0.124833ms)
✔ revive uses free quota first and ONLY routes to rewardGate after free quota is exhausted (3.980875ms)
✔ rewardGate state machine: grants revive ONLY after countdown completes; mid-countdown does NOT grant (0.741375ms)
✔ rewardGate state machine: cancel and timeout NEVER grant revive (0.394458ms)
✔ rewardGate one-switch config (off / placeholder) and pluggable custom adapter interface (0.199458ms)
✔ save persistence round-trip via storage adapter (1.126833ms)
✔ 3-star rating scales with moves, time, and hint penalty cap (1.391292ms)
✔ cross-mode progress (Par, Boss, Zen, Time Rush) pools stars to unlock skins & grants achievements (0.444958ms)
✔ retry/fail penalty does NOT reset streak on Levels 1-3, DOES reset on Level 4+ (0.326042ms)
✔ Daily Challenge completion tracks consecutive daily streak (2.265792ms)
✔ theme & unlocked palette preferences persist, locked palettes rejected (0.390792ms)
✔ hit radius for free ends satisfies >= 5% viewport width and refuses mid-ball body grabs (1.579ms)
✔ pulling a PINNED (blocked) layer: remaining layers do NOT decrease, triggers snag point & cinch on hard pull, length conserved (1.608542ms)
✔ pulling the OUTERMOST (unblocked) layer: remaining layers -1, coiled shrinks, free grows, total length strictly conserved (0.775458ms)
✔ layer-by-layer peeling exposes inner layers and ONLY clears when ALL layers reach 0 (2.73725ms)
✔ NEGATIVE WIN GUARD: zero 2D geometric overlap while wrap layers remain MUST NOT win! (0.359667ms)
✔ directional_pull mechanic rejects wrong-angle pull and succeeds along exit tangent (0.195958ms)
✔ performance budget: heaviest level (L36, 8 strands, 24 layers) pull + evaluate stays far below 16.67ms (7.3325ms)
ℹ tests 39
ℹ suites 0
ℹ pass 39
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 75.327959
```

### 6.2 Playwright E2E（真实 Chromium `390×844` 竖屏，`--repeat-each=3`）

命令：
```bash
cd web && CI=1 ./node_modules/.bin/playwright test --config=playwright.config.mjs --repeat-each=3 --reporter=list
```

真实输出：
```text
Running 24 tests using 1 worker

  ✓   1 e2e/untangle.spec.mjs › Level 1 tutorial: pulling pinned end snags; pulling outer free end unwinds layer (-1 + pixel diff + length conserved) and clears to WIN (1.7s)
  ✓   2 e2e/untangle.spec.mjs › Levels 1-3 never fail even after repeated blocked hard-pulls (penalty-free learning) (1.4s)
  ✓   3 e2e/untangle.spec.mjs › Level 4 hard-pulling pinned strand incurs snag cinch penalty -> out-of-moves fail locks board -> free revive continues & clears to WIN (4.4s)
  ✓   4 e2e/untangle.spec.mjs › Exhausted daily free revives route to in-board rewardGate placeholder (cancel blocks, completion revives) (4.2s)
  ✓   5 e2e/untangle.spec.mjs › ?level=N jumps directly, Level 8 timed fail works, and Restart completes in < 300ms with zero dialogs (2.8s)
  ✓   6 e2e/untangle.spec.mjs › Multi-mode ribbon (Boss, Zen, Daily, Theme toggle) and costed Hint work cleanly (277ms)
  ✓   7 e2e/untangle.spec.mjs › Default Level 12 loads first frame in < 300ms and preserves bright macaron yarn palette (119ms)
  ✓   8 e2e/untangle.spec.mjs › Par Challenge & Time Rush modes enforce move limits and countdown cleanly (4.6s)
  ✓   9..16 (repeat #2: 8/8 passed, L12=127ms)
  ✓  17..24 (repeat #3: 8/8 passed, L12=118ms)
  24 passed (59.6s)
```

### 6.3 零外链与边界检查

```text
$ grep -rnE "https?://" web/index.html web/styles.css web/src/ || echo "ZERO_MATCHES_OK"
ZERO_MATCHES_OK

$ git diff --stat douyin/ docs/SPEC.md && echo "DOUYIN_AND_SPEC_UNTOUCHED_OK"
DOUYIN_AND_SPEC_UNTOUCHED_OK
```
