# 解线 Untangle — 网页版第三轮升级交付报告（lane/web3）

- **分支**：`lane/web3`（已本地提交，未 push，未触碰 `douyin/` 与 `docs/SPEC.md`）
- **交付范围**：先上瘾后加压（不弱智化）36 关难度与 par 曲线、过关失败判定与盘面锁定、每日免费复活（跨自然日重置）+ 可插拔 `rewardGate` 占位实现（**非真实广告**） + `docs/DESIGN-web.md`、`docs/STATUS.md`、`docs/REPORT-web3.md`
- **核心验收结论**：
  - `cd web && npm test`：**49/49 全绿**（零外部依赖 `node --test`，覆盖失败判定、每日复活额度、跨日重置、`rewardGate` 状态机、压力机制解锁顺序、`par/minMoves` 比值上界，以及全部既有的 36 关可解性、难度单调、每关新机制 ≤ 1、over/under、多模式、60fps 预算）
  - Playwright E2E（`--repeat-each=3`，真实 Chromium `390×844` 竖屏）：**18/18 全绿**（覆盖：L1 极简教学过关进 L2 真打结、L1–3 无失败、L4 步数用完 → 失败面板锁盘 → 免费复活 → 继续并最终通关、免费额度用尽进入画内 `rewardGate` 占位页且取消不发/完成发放、L8 超时失败与 `< 300ms` 零弹窗重开、多模式与禅模式零压力）
  - 零外链检查：`ZERO_MATCHES_OK`（0 匹配）
  - `douyin/` 目录变更数：**0**

---

## 1. 先上瘾、后加压，但不弱智化：设计落地与压力解锁顺序

### 1.1 极简教学 + 去答案化
- **仅第 1 关保留极简引导**：顶部仅 1 句超短提示（`按住绳身拖动，解开所有交叉。`）+ 1 个纯手势轻推圆点（`renderer.js` → `drawMinimalSwipeGesture`），**彻底移除虚线指路箭头、终点目标圈、全盘交叉黄/红圆环与长篇教学文案**。
- **全 36 关关闭默认交叉标注圆环**（`showCrossingMarkers = false`），必须凭立体接触阴影判断哪根绳压在上方。
- **第 2 关起就是真实打结**：前 3 关保持「零失败惩罚」（符合 SPEC §2，先让玩家进入心流上瘾），但第 2、3 关本身已是 **3 绳上下交替编织真线团**（6–8 处交叉、最小点覆盖 `VC = 2`、实测不可冗余步数 `4–5` 步、物理穷举证明 `canClearInSingleDrag === false`），绝非「一拖就开」的玩具关。

### 1.2 解锁式压力引入顺序（严格满足「每关新增机制 ≤ 1」）

| 解锁关卡 | 机制标识 | 压力/结构维度 | 数值与规则 |
|---|---|---|---|
| **L1** | `tutorial_drag` | 极简入门 | 2 绳、2 交叉、1 步可解、无失败 |
| **L2** | `multi_rope` | 真实打结上瘾期 | 3 绳交替编织、6 交叉、`minMoves = 3`、仍无失败（L2–L3） |
| **L4** | `move_limit` | **压力维度 1：步数上限（`par`）** | 引入步数上限与死结 `+1` 罚步，步数用尽即判失败；L4–L7 仅限步、不限时 |
| **L7** | `peg` | 空间障碍 | 引入固定障碍钉（不可穿透，绕行解结） |
| **L8** | `time_limit` | **压力维度 2：限时倒计时** | 引入关卡倒计时（L8 起 `75s → 120s`，平均每步时间由 `15s/步` 逐步收紧至 `8s/步`），超时即判失败 |
| **L19** | `mid_grip` | 操控受限 | 引入中段牵引套筒（仅中段 40% 可抓） |
| **L25** | `locked_rope` | 锚定阻碍 | 引入固定锚定铁索（不可拖动） |
| **L31** | `nested_weave` | 拓扑嵌套 | 引入同心非相交嵌套弦阵（8 绳高密死结） |

### 1.3 永久保留无压力玩法
- **🌿 禅意慢解（`zen`）**：无限步数、无计时、零拉紧罚步、永不判失败、提示免费无限，满足纯解压需求。

---

## 2. 完整 36 关 Par 表（含 `par / minMoves` 比值与实测验证）

Par 收窄梯度严格受单元测试断言约束：
- **早期（L4–12）**：`par / minMoves ≤ 2.00×`（实际 `1.71× – 2.00×`）
- **中期（L13–24）**：`par / minMoves ≤ 1.75×`（实际 `1.50× – 1.71×`）
- **后期（L25–36）**：`1.30× ≤ par / minMoves ≤ 1.50×`（实际 `1.33× – 1.50×`）
- **每关硬断言**：`par >= minMoves` 且物理引擎回放证明 `solutionMoves.length <= par`（绝无死局）。

| 关 | 章 | 关卡名 | 绳数 | 交叉 | 新增机制 | `minMoves` | 实测 `sol` | `par`（上限） | `par/minMoves` | 限时 | 钉/中/锚/嵌 | `VC` | 交替对 `alt` | 1步可清 |
|---:|---|---|---:|---:|---|---:|---:|---:|---:|---:|---|---:|---:|---|
| 1 | 1 | 第一缕线 | 2 | 2 | `tutorial_drag` | 1 | 1 | 无 | — | 无 | 0/0/0/否 | 1 | 0 | 教学 |
| 2 | 1 | 三线初结 | 3 | 6 | `multi_rope` | 3 | 4 | 无 | — | 无 | 0/0/0/否 | 2 | 3 | **否** |
| 3 | 1 | 三角互锁 | 3 | 8 | 无 | 3 | 5 | 无 | — | 无 | 0/0/0/否 | 2 | 3 | **否** |
| 4 | 1 | 步数初试 | 3 | 8 | `move_limit` | 4 | 5 | 8 | **2.00×** | 无 | 0/0/0/否 | 2 | 3 | **否** |
| 5 | 1 | 三线收紧 | 3 | 10 | 无 | 4 | 5 | 8 | **2.00×** | 无 | 0/0/0/否 | 2 | 3 | **否** |
| 6 | 1 | 四线交锋 | 4 | 10 | 无 | 5 | 6 | 10 | **2.00×** | 无 | 0/0/0/否 | 2 | 4 | **否** |
| 7 | 2 | 绕柱而行 | 4 | 12 | `peg` | 5 | 6 | 10 | **2.00×** | 无 | 1/0/0/否 | 2 | 5 | **否** |
| 8 | 2 | 分秒必争 | 4 | 12 | `time_limit` | 5 | 6 | 9 | **1.80×** | 75s | 1/0/0/否 | 3 | 5 | **否** |
| 9 | 2 | 双钉门扉 | 4 | 14 | 无 | 5 | 5 | 9 | **1.80×** | 75s | 2/0/0/否 | 3 | 5 | **否** |
| 10 | 2 | 穿廊解结 | 4 | 14 | 无 | 6 | 6 | 11 | **1.83×** | 80s | 2/0/0/否 | 2 | 4 | **否** |
| 11 | 2 | 回旋绕柱 | 4 | 16 | 无 | 6 | 6 | 11 | **1.83×** | 80s | 2/0/0/否 | 3 | 5 | **否** |
| 12 | 2 | 三钉困阵 | 5 | 16 | 无 | 7 | 7 | 12 | **1.71×** | 85s | 3/0/0/否 | 3 | 6 | **否** |
| 13 | 3 | 精准起步 | 5 | 18 | 无 | 7 | 7 | 12 | **1.71×** | 85s | 2/0/0/否 | 3 | 6 | **否** |
| 14 | 3 | 五线经纬 | 5 | 18 | 无 | 8 | 8 | 13 | **1.63×** | 85s | 2/0/0/否 | 3 | 6 | **否** |
| 15 | 3 | 节制牵引 | 5 | 20 | 无 | 8 | 8 | 13 | **1.63×** | 85s | 2/0/0/否 | 3 | 6 | **否** |
| 16 | 3 | 三钉交织 | 5 | 20 | 无 | 8 | 8 | 13 | **1.63×** | 90s | 3/0/0/否 | 3 | 5 | **否** |
| 17 | 3 | 步步为营 | 5 | 22 | 无 | 9 | 9 | 15 | **1.67×** | 90s | 3/0/0/否 | 3 | 7 | **否** |
| 18 | 3 | 精算终局 | 5 | 22 | 无 | 9 | 9 | 15 | **1.67×** | 90s | 3/0/0/否 | 3 | 6 | **否** |
| 19 | 4 | 握持中枢 | 6 | 22 | `mid_grip` | 9 | 10 | 14 | **1.56×** | 95s | 2/1/0/否 | 4 | 8 | **否** |
| 20 | 4 | 双袖十步 | 6 | 24 | 无 | 10 | 14 | 16 | **1.60×** | 95s | 2/1/0/否 | 4 | 5 | **否** |
| 21 | 4 | 窄道回旋 | 6 | 24 | 无 | 10 | 10 | 16 | **1.60×** | 95s | 3/2/0/否 | 4 | 7 | **否** |
| 22 | 4 | 六线华章 | 6 | 26 | 无 | 10 | 12 | 15 | **1.50×** | 95s | 3/2/0/否 | 4 | 7 | **否** |
| 23 | 4 | 织梭穿针 | 6 | 26 | 无 | 11 | 11 | 17 | **1.55×** | 100s | 3/2/0/否 | 3 | 5 | **否** |
| 24 | 4 | 牵引大师 | 6 | 28 | 无 | 11 | 11 | 17 | **1.55×** | 100s | 3/3/0/否 | 4 | 8 | **否** |
| 25 | 5 | 铁索横江 | 7 | 28 | `locked_rope` | 11 | 11 | 16 | **1.45×** | 105s | 2/1/1/否 | 4 | 9 | **否** |
| 26 | 5 | 绕锚解结 | 7 | 30 | 无 | 11 | 14 | 16 | **1.45×** | 105s | 2/2/1/否 | 4 | 11 | **否** |
| 27 | 5 | 七弦初鸣 | 7 | 30 | 无 | 11 | 11 | 16 | **1.45×** | 105s | 2/2/1/否 | 4 | 10 | **否** |
| 28 | 5 | 铜钉封喉 | 7 | 32 | 无 | 12 | 12 | 18 | **1.50×** | 105s | 3/2/1/否 | 4 | 9 | **否** |
| 29 | 5 | 千丝万缕 | 8 | 32 | 无 | 12 | 13 | 18 | **1.50×** | 110s | 2/2/1/否 | 5 | 12 | **否** |
| 30 | 5 | 铁索终试 | 8 | 34 | 无 | 12 | 12 | 17 | **1.42×** | 110s | 3/2/1/否 | 5 | 11 | **否** |
| 31 | 6 | 套弦迷宫 | 8 | 34 | `nested_weave` | 13 | 19 | 19 | **1.46×** | 115s | 3/2/1/是 | 5 | 7 | **否** |
| 32 | 6 | 内外双扣 | 8 | 36 | 无 | 13 | 19 | 19 | **1.46×** | 115s | 3/2/1/是 | 5 | 7 | **否** |
| 33 | 6 | 四钉锁巢 | 8 | 36 | 无 | 13 | 18 | 18 | **1.38×** | 115s | 4/2/1/是 | 5 | 8 | **否** |
| 34 | 6 | 八线乱麻 | 8 | 38 | 无 | 14 | 20 | 20 | **1.43×** | 120s | 4/2/1/是 | 5 | 11 | **否** |
| 35 | 6 | 九转回结 | 8 | 40 | 无 | 14 | 16 | 19 | **1.36×** | 120s | 4/3/1/是 | 5 | 8 | **否** |
| 36 | 6 | 宗师终结 | 8 | 42 | 无 | 15 | 18 | 20 | **1.33×** | 120s | 4/3/1/是 | 5 | 9 | **否** |

---

## 3. 过关失败判定、每日免费复活与可插拔 `rewardGate` 接口

### 3.1 失败判定与盘面锁定（`modes.js` + `main.js`）
- 步数上限关用尽步数即判 `out_of_moves` 失败；限时关倒计时归零即判 `timeout` 失败。
- 失败瞬间中断活跃拖拽、添加 `.board-locked` 与 `data-board-locked="true"`，`onPointerDown` 拒绝所有画布输入。
- 画内失败面板（`#fail-overlay`）明确展示「步数用完 / 超时」与「还差 N 处交叉」，给出两条路径：
  - **再试一次（免费）**：零弹窗瞬间重开；
  - **复活**：保留当前盘面绳位与交叉，回满步数（`moves = 0`）并按需加时（经典限时 `+30s` / 限时冲刺 `+25s`）。

### 3.2 每日免费复活额度设计（`web/src/revive.js` + `web/src/storage.js`）
- **每日免费次数**：`REVIVE_CONFIG.dailyFreeQuota = 3` 次/自然日。
- **持久化与跨日重置**：按本地自然日 `YYYY-MM-DD` 存于 `save.dailyRevive = { dateKey, usedFree, usedReward }`；跨自然日自动重置 `usedFree = 0`（恢复 `3/3`）。
- **严格优先级**：免费额度 `> 0` 时直接发放免费复活，**不进入 `rewardGate`**；仅当 `remainingFree === 0` 时才路由至 `rewardGate`。

### 3.3 可插拔奖励接口 `rewardGate`（预留 + 占位实现，**不是真广告**）
> **明确说明**：本轮**未接入任何真实广告 SDK 或外链**。`web/src/revive.js` 中的 `createRewardGate()` 为将来接入激励视频广告预留了标准化可插拔接口，当前内置的是**纯离线画内倒计时占位实现（`placeholder`）**。

- **一键切换配置**：支持 `off` / `placeholder` 两种模式：
  - `placeholder`（默认）：免费额度耗尽后点击复活，弹出画内倒计时占位页（`#reward-gate-overlay`，标示「占位演示（未接入广告）」，默认 `3s` 倒计时）。
  - `off`：关闭激励占位，免费额度耗尽后按钮禁用并提示「今日复活已用完」。
  - 可在外观设置抽屉一键切换，也支持 URL `?rewardGate=off|placeholder&gateSec=N` 与 `window.__UNTANGLE__.setRewardGateMode()`。
- **状态机硬不变量**：`idle → active → completed | cancelled | timed_out | disabled`
  - 仅在 `completed` 态调用 `finalizeRewardGateRevive()` 才发放复活；
  - 倒计时未完成（`active`）、用户主动取消（`cancelled`）或超时（`timed_out`）均**绝不发放复活**，盘面维持锁定。
- **未来真广告接入点**：`createRewardGate({ adapter: { async requestReward(context) { ... } } })`，外部广告 SDK 只需返回 `{ granted: boolean, status, reason }` 即可无缝替换占位实现。

---

## 4. 验收真实输出

### 4.1 单元测试（`cd web && npm test`）

```text
> untangle-web@1.0.0 test
> node --test test/*.test.js

✔ segmentsIntersect: proper X crossing (0.552375ms)
✔ segmentsIntersect: parallel disjoint segments return null (0.114333ms)
✔ segmentsIntersect: collinear overlapping segments return collinear hit (0.055708ms)
✔ segmentsIntersect: collinear disjoint segments return null (0.044459ms)
✔ segmentsIntersect: collinear touching at single shared endpoint (0.054ms)
✔ segmentsIntersect: T-junction (endpoint touching interior of other segment) (0.049416ms)
✔ segmentsIntersect: shared corner vertex (L-shape) (0.173875ms)
✔ segmentsIntersect: zero-length degenerate segment on interior vs outside (0.086291ms)
✔ findCrossings: passing exactly through an interior vertex of another rope counts as 1 crossing, not 2 (0.426417ms)
✔ findCrossings: same-rope self-intersection is NOT counted (DESIGN-web.md §1.3) (0.311ms)
✔ over/under weave data structure supports alternating over/under on the same rope pair (1.274791ms)
✔ buildOverPassPlan & computeRopeBaseDrawOrder enforce deterministic occlusion draw order (0.617208ms)
✔ minVertexCoverSize identifies single-drag impossible triangle tangles (VC >= 2) (0.098083ms)
✔ total levels >= 30 and chapters cover all 36 levels cleanly (0.449083ms)
✔ Level 1 tutorial hard constraints & Levels 1-3 penalty-free rule + real multi-step knots from L2 (SPEC §2) (48.827833ms)
✔ pressure mechanic unlock order: L1-3 no fail, L4 move_limit only, L8 adds time_limit (<= 1 per level) (0.283125ms)
✔ par/minMoves ratio bounds: par >= minMoves, early <= 2.0x, mid <= 1.75x, late 1.30x-1.50x (0.208166ms)
✔ minMoves lower bounds: L4+ >= 3, L10+ >= 6, L20+ >= 10 (0.127333ms)
✔ difficulty metrics are monotonically non-decreasing across all 36 levels (0.068708ms)
✔ each level introduces at most 1 new mechanic relative to previous level (0.224708ms)
✔ all 36 levels: exact crossings, physics-proven solvable, minMoves verified, L4+ impossible in 1 drag, alternating over/under weave (24153.231084ms)
✔ all Boss stages, Par Challenge stages, Time Rush stages & Zen tiers are solvable and non-single-drag (4789.440208ms)
✔ Daily Challenge seed determinism (same date = identical level, different date = different seed) and solvability (1703.751375ms)
✔ performance budget: heaviest level (L36, 8 ropes, 42 crossings) drag + crossing + over-pass plan stays well within 16.67ms 60fps budget (3.94825ms)
✔ Hint economy: formal levels enforce charge limit, cooldown, and 2-star cap; tutorial & Zen are free (45.872708ms)
✔ Par Challenge rules: S/A/B medal scoring, tightening move penalty, and out-of-moves failure (17.964292ms)
✔ Timed Rush rules: combo score multiplier, clear +12s time bonus, tightening -3s penalty & timeout fail (9.3695ms)
✔ Boss mode rules: multi-phase HP transitions (50% -> Phase 2, 20% -> Phase 3) & victory scoring (269.978458ms)
✔ Zen mode rules: strictly zero step penalty and zero failure even on many moves/tightenings (32.828166ms)
✔ Classic failure rules: L1-3 never fail; L4 fails on par moves exhausted; L8 fails on timeout or moves exhausted (39.025834ms)
✔ hit radius satisfies >= 5% viewport width constraint (0.323ms)
✔ drag stability: extreme drag does not tear, teleport, or move pinned endpoints (7.369417ms)
✔ release behavior: rope stays in place after release with gentle settle (no spring-back) (1.653542ms)
✔ obstacle pegs: dragged rope cannot penetrate peg center (3.630958ms)
✔ hitTestRopes respects locked ropes, midGrip constraints, and prefers higher-z top rope (0.399334ms)
✔ over/under pinning resistance slows buried cords while free top cords move at full mobility (1.945667ms)
✔ knot tightening & dead-knot penalty: pulling wrong direction cinches ropes, adds +1 move penalty & UI feedback (2.017292ms)
✔ daily free revive quota: starts at N/day, decrements cleanly, persists across reload (0.600375ms)
✔ daily revive quota resets automatically across YYYY-MM-DD calendar day rollover (0.115042ms)
✔ revive uses free quota first and ONLY routes to rewardGate after free quota is exhausted (28.5495ms)
✔ rewardGate state machine: grants revive ONLY after countdown completes; mid-countdown does NOT grant (46.018208ms)
✔ rewardGate state machine: cancel and timeout NEVER grant revive (0.288458ms)
✔ rewardGate one-switch config (off / placeholder) and pluggable custom adapter interface (0.271958ms)
✔ save persistence round-trip via storage adapter (7.112667ms)
✔ 3-star rating scales with moves, time, and hint penalty cap (26.0675ms)
✔ cross-mode progress (Par, Boss, Zen, Time Rush) pools stars to unlock skins & grants achievements (0.470375ms)
✔ retry/fail penalty does NOT reset streak on Levels 1-3, DOES reset on Level 4+ (9.608417ms)
✔ Daily Challenge completion tracks consecutive daily streak (1396.509333ms)
✔ theme & unlocked palette preferences persist, locked palettes rejected (0.117625ms)
ℹ tests 49
ℹ suites 0
ℹ pass 49
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 30744.965875
```

### 4.2 Playwright E2E（真实 Chromium `390×844` 竖屏，`--repeat-each=3`）

命令：
```bash
cd web && CI=1 ./node_modules/.bin/playwright test --config=playwright.config.mjs --repeat-each=3 --reporter=list
```

真实输出：
```text
Running 18 tests using 1 worker

  ✓   1 e2e/untangle.spec.mjs › Level 1 tutorial real drag untangles to 0 crossings, enters win state, and advances to real-knot Level 2 (863ms)
  ✓   2 e2e/untangle.spec.mjs › Levels 1-3 never fail even after many drags (real multi-step knots on L2-L3, no failure penalty) (1.1s)
  ✓   3 e2e/untangle.spec.mjs › Level 4 out of moves -> fail panel locks board -> free revive continues & clears level to win (2.6s)
  ✓   4 e2e/untangle.spec.mjs › Exhausted daily free revives route to in-board rewardGate placeholder (cancel blocks, completion revives) (3.5s)
  ✓   5 e2e/untangle.spec.mjs › ?level=N jumps directly, Level 8 timed fail works, and Restart completes in < 300ms with zero dialogs (2.8s)
  ✓   6 e2e/untangle.spec.mjs › Multi-mode ribbon entries (Boss, Zen, Daily, Theme toggle) and costed hint work cleanly (575ms)
  ✓   7 e2e/untangle.spec.mjs › Level 1 tutorial real drag untangles to 0 crossings, enters win state, and advances to real-knot Level 2 (872ms)
  ✓   8 e2e/untangle.spec.mjs › Levels 1-3 never fail even after many drags (real multi-step knots on L2-L3, no failure penalty) (1.1s)
  ✓   9 e2e/untangle.spec.mjs › Level 4 out of moves -> fail panel locks board -> free revive continues & clears level to win (2.4s)
  ✓  10 e2e/untangle.spec.mjs › Exhausted daily free revives route to in-board rewardGate placeholder (cancel blocks, completion revives) (3.3s)
  ✓  11 e2e/untangle.spec.mjs › ?level=N jumps directly, Level 8 timed fail works, and Restart completes in < 300ms with zero dialogs (2.8s)
  ✓  12 e2e/untangle.spec.mjs › Multi-mode ribbon entries (Boss, Zen, Daily, Theme toggle) and costed hint work cleanly (560ms)
  ✓  13 e2e/untangle.spec.mjs › Level 1 tutorial real drag untangles to 0 crossings, enters win state, and advances to real-knot Level 2 (869ms)
  ✓  14 e2e/untangle.spec.mjs › Levels 1-3 never fail even after many drags (real multi-step knots on L2-L3, no failure penalty) (1.1s)
  ✓  15 e2e/untangle.spec.mjs › Level 4 out of moves -> fail panel locks board -> free revive continues & clears level to win (2.6s)
  ✓  16 e2e/untangle.spec.mjs › Exhausted daily free revives route to in-board rewardGate placeholder (cancel blocks, completion revives) (3.3s)
  ✓  17 e2e/untangle.spec.mjs › ?level=N jumps directly, Level 8 timed fail works, and Restart completes in < 300ms with zero dialogs (2.8s)
  ✓  18 e2e/untangle.spec.mjs › Multi-mode ribbon entries (Boss, Zen, Daily, Theme toggle) and costed hint work cleanly (566ms)

  18 passed (35.0s)
```

### 4.3 零外链检查

```text
ZERO_MATCHES_OK
```
