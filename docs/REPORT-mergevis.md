# 合并报告 `lane/mergevis` — 合并 `lane/visual` 到 `main`（含 `lane/web3`）

- 日期：2026-12-15
- 分支：`lane/mergevis`
- 父提交：`HEAD = cfc4ec5`（`origin/main`，已合入 `lane/web3` `2d7fbb5`） + `MERGE_HEAD = 820bbda`（`origin/lane/visual`）
- 共同基线：`b12ff14`（`lane/web2`）
- 合并策略：保留 merge commit 关系（未 abort），以 `main (web3)` 的玩法逻辑、失败/复活状态机、rewardGate 与极简教学为准，完整叠加 `lane/visual` 的奶霜马卡龙配色、程序化立体捻纹线材、过桥渐隐阴影与内联 SVG 图标。

## 1. 冲突文件列表与取舍

本次 `git merge lane/visual` 共出现 3 个冲突文件，其余文件（`web/index.html`、`web/src/constants.js`、`web/src/main.js`、`web/src/storage.js`、`web/test/storage.test.js`、`docs/REPORT-visual.md` 及截图）由 Git 自动无损合并。

| 冲突文件 | `main (web3)` 侧变更 | `lane/visual` 侧变更 | 合并取舍 |
| --- | --- | --- | --- |
| `web/styles.css` | 文末新增盘面锁定态（`.board-frame.board-locked`）、失败面板动作区（`.revive-meta`、`.fail-actions`、`.btn-revive`）及 `rewardGate` 占位倒计时面板与设置开关样式（`.gate-card`、`.gate-timer-box`、`.gate-countdown`、`.gate-progress-*`、`.gate-setting-row` 等）。 | 文末新增短屏与窄屏响应式规则 `@media (max-height: 740px)` 和 `@media (max-width: 370px)`；全局已替换为奶霜马卡龙色值与按钮阴影。 | **两边全保留**：完整保留 `web3` 的盘面锁定、复活与 `rewardGate` 全部样式，并将 `.btn-revive`、`.gate-card`、`.gate-progress-fill` 配色微调为马卡龙薄荷色系（与 `.action-next.ready` 统一）；同时在文末保留 `visual` 的两段 `@media` 响应式规则。 |
| `web/src/renderer.js` | 将旧教学覆盖层替换为 `drawMinimalSwipeGesture`（仅在 L1 显示轻柔单指轻推光环，无虚线箭头、无落点答案圈）与 `drawHintNodePulse`（付费提示仅高亮可抓上层绳节点）；`render()` 保持禁用全关卡防剧透交叉圈并按 `guideMove.kind` 分发。 | 全新程序化绘制（`ropePaths`、`strokeRopeMaterial`、`ropeLayer`、`drawRope`、`drawCrossingOverBridge`、`drawPeg`、`drawEndpoint`、`drawPinShadow`、`drawWoodGrain`、`ensureBoardCache`），并更新了 `drawGuideOverlay` 的马卡龙配色与手势图形。 | **两边函数全保留，运行逻辑以 web3 为准**：保留 `visual` 的全部线材/棋盘/过桥渐隐/木钉/插头绘制函数；`render()` 维持 `web3` 的分发逻辑（L1 调用 `drawMinimalSwipeGesture`，提示调用 `drawHintNodePulse`），并将两者的描边/填充色适配为马卡龙玫瑰粉（`#D66388` / `#DB7391`）与薄荷绿（`#62B69F` / `#347C70`）；同时完整保留 `visual` 的 `drawGuideOverlay` 方法不删除。 |
| `web/e2e/untangle.spec.mjs` | 6 个覆盖 `web3` 核心流程的用例（L1 极简教学过关进 L2、L1–L3 零失败压力、L4 步数用尽锁盘+免费复活通关、每日免费复活耗尽走 `rewardGate` 占位取消/完成、L7/L8 限时失败+`<300ms` 重开、多模式栏+扣费提示+主题切换）。 | 3 个用例（`Par Challenge` 限步失败+重开、`Timed Rush` 2s 倒计时超时汇总、`Default Level 12` 马卡龙 5 色低饱和高明度像素断言）。 | **9 个用例全部合并保留，不删任何一边断言**；另外发现马卡龙棋盘边框加宽（2px）导致棋盘渲染宽 366px 时，`solveCurrentBoardWithRealDrags` 原先未按其注释先重放 `solutionMoves`、直接先拖底层 `rope[0]` 会触发一次收紧扣步导致 L4 复活后 8 步耗尽，已按原注释补全优先沿 `solutionMoves` 从当前活节点按上→下顺序执行真实鼠标拖拽后再兜底清扫，使全用例稳定通过。 |

## 2. 配色与旧存档兼容性核查

自动合并文件核查结果：
- `PALETTES[0]` 为 `macaron`（「奶霜马卡龙」，`unlockStars: 0`）。
- 原有 6 套配色 ID、色值与星数门槛全部保留：`classic` (★0)、`pastel` (★3)、`neon` (★12)、`matcha` (★24)、`sunset` (★42)、`gold` (★65)。
- `createDefaultSave()` 默认 `theme: 'earbud'`、`palette: PALETTES[0].id`（`'macaron'`）。
- 旧存档读取测试（已存 `palette: 'classic'`、`theme: 'yarn'`）保持玩家原选色不变。

```text
PALETTES: macaron(奶霜马卡龙,★0), classic(经典原色,★0), pastel(马卡龙软糖,★3), neon(赛博霓虹,★12), matcha(京都抹茶,★24), sunset(落日橘海,★42), gold(鎏金织锦,★65)
Default save: { theme: 'earbud', palette: 'macaron' }
Old save loaded: { theme: 'yarn', palette: 'classic' }
```

## 3. 验收实测输出

### 3.1 单元测试（`cd web && npm test`）

49/49 全绿（含 `visual` 的 `macaron` 默认/双免费配色/切回 `classic` 持久化断言，以及 `web3` 的失败判定、每日免费复活、`rewardGate` 状态机与 36 关可解性/性能断言）：

```text
> untangle-web@1.0.0 test
> node --test test/*.test.js

✔ segmentsIntersect: proper X crossing (0.45625ms)
✔ segmentsIntersect: parallel disjoint segments return null (0.091833ms)
✔ segmentsIntersect: collinear overlapping segments return collinear hit (0.04425ms)
✔ segmentsIntersect: collinear disjoint segments return null (0.03425ms)
✔ segmentsIntersect: collinear touching at single shared endpoint (0.044875ms)
✔ segmentsIntersect: T-junction (endpoint touching interior of other segment) (0.038583ms)
✔ segmentsIntersect: shared corner vertex (L-shape) (0.075625ms)
✔ segmentsIntersect: zero-length degenerate segment on interior vs outside (0.057208ms)
✔ findCrossings: passing exactly through an interior vertex of another rope counts as 1 crossing, not 2 (0.319ms)
✔ findCrossings: same-rope self-intersection is NOT counted (DESIGN-web.md §1.3) (0.198125ms)
✔ over/under weave data structure supports alternating over/under on the same rope pair (1.053291ms)
✔ buildOverPassPlan & computeRopeBaseDrawOrder enforce deterministic occlusion draw order (0.45375ms)
✔ minVertexCoverSize identifies single-drag impossible triangle tangles (VC >= 2) (0.083708ms)
✔ total levels >= 30 and chapters cover all 36 levels cleanly (0.374375ms)
✔ Level 1 tutorial hard constraints & Levels 1-3 penalty-free rule + real multi-step knots from L2 (SPEC §2) (43.167958ms)
✔ pressure mechanic unlock order: L1-3 no fail, L4 move_limit only, L8 adds time_limit (<= 1 per level) (0.125708ms)
✔ par/minMoves ratio bounds: par >= minMoves, early <= 2.0x, mid <= 1.75x, late 1.30x-1.50x (0.112958ms)
✔ minMoves lower bounds: L4+ >= 3, L10+ >= 6, L20+ >= 10 (0.086917ms)
✔ difficulty metrics are monotonically non-decreasing across all 36 levels (0.051583ms)
✔ each level introduces at most 1 new mechanic relative to previous level (0.119459ms)
✔ all 36 levels: exact crossings, physics-proven solvable, minMoves verified, L4+ impossible in 1 drag, alternating over/under weave (22186.985208ms)
✔ all Boss stages, Par Challenge stages, Time Rush stages & Zen tiers are solvable and non-single-drag (4306.896875ms)
✔ Daily Challenge seed determinism (same date = identical level, different date = different seed) and solvability (1477.535792ms)
✔ performance budget: heaviest level (L36, 8 ropes, 42 crossings) drag + crossing + over-pass plan stays well within 16.67ms 60fps budget (3.983667ms)
✔ Hint economy: formal levels enforce charge limit, cooldown, and 2-star cap; tutorial & Zen are free (41.581375ms)
✔ Par Challenge rules: S/A/B medal scoring, tightening move penalty, and out-of-moves failure (13.328708ms)
✔ Timed Rush rules: combo score multiplier, clear +12s time bonus, tightening -3s penalty & timeout fail (8.503959ms)
✔ Boss mode rules: multi-phase HP transitions (50% -> Phase 2, 20% -> Phase 3) & victory scoring (258.559166ms)
✔ Zen mode rules: strictly zero step penalty and zero failure even on many moves/tightenings (32.170958ms)
✔ Classic failure rules: L1-3 never fail; L4 fails on par moves exhausted; L8 fails on timeout or moves exhausted (39.763583ms)
✔ hit radius satisfies >= 5% viewport width constraint (0.319791ms)
✔ drag stability: extreme drag does not tear, teleport, or move pinned endpoints (7.575167ms)
✔ release behavior: rope stays in place after release with gentle settle (no spring-back) (1.501209ms)
✔ obstacle pegs: dragged rope cannot penetrate peg center (3.535208ms)
✔ hitTestRopes respects locked ropes, midGrip constraints, and prefers higher-z top rope (0.415833ms)
✔ over/under pinning resistance slows buried cords while free top cords move at full mobility (2.081667ms)
✔ knot tightening & dead-knot penalty: pulling wrong direction cinches ropes, adds +1 move penalty & UI feedback (2.071125ms)
✔ daily free revive quota: starts at N/day, decrements cleanly, persists across reload (0.844625ms)
✔ daily revive quota resets automatically across YYYY-MM-DD calendar day rollover (0.108708ms)
✔ revive uses free quota first and ONLY routes to rewardGate after free quota is exhausted (26.556084ms)
✔ rewardGate state machine: grants revive ONLY after countdown completes; mid-countdown does NOT grant (39.084917ms)
✔ rewardGate state machine: cancel and timeout NEVER grant revive (0.163333ms)
✔ rewardGate one-switch config (off / placeholder) and pluggable custom adapter interface (0.14675ms)
✔ save persistence round-trip via storage adapter (6.665416ms)
✔ 3-star rating scales with moves, time, and hint penalty cap (23.316291ms)
✔ cross-mode progress (Par, Boss, Zen, Time Rush) pools stars to unlock skins & grants achievements (0.516167ms)
✔ retry/fail penalty does NOT reset streak on Levels 1-3, DOES reset on Level 4+ (9.029666ms)
✔ Daily Challenge completion tracks consecutive daily streak (1379.72375ms)
✔ theme & unlocked palette preferences persist, locked palettes rejected (0.39175ms)
ℹ tests 49
ℹ suites 0
ℹ pass 49
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 28059.612417
```

### 3.2 Playwright E2E（`cd web && npm run test:e2e -- --repeat-each=3`）

9 个合并用例 × 3 轮 = 27/27 全绿：

```text
> untangle-web@1.0.0 test:e2e
> playwright test --config=playwright.config.mjs --repeat-each=3

Running 27 tests using 1 worker

  ✓   1 … crossings, enters win state, and advances to real-knot Level 2 (885ms)
  ✓   2 … many drags (real multi-step knots on L2-L3, no failure penalty) (1.2s)
  ✓   3 …panel locks board -> free revive continues & clears level to win (2.6s)
  ✓   4 …board rewardGate placeholder (cancel blocks, completion revives) (3.2s)
  ✓   5 …d fail works, and Restart completes in < 300ms with zero dialogs (2.8s)
  ✓   6 …s (Boss, Zen, Daily, Theme toggle) and costed hint work cleanly (581ms)
  ✓   7 … move-limit enforcement triggers fail overlay when moves run out (1.2s)
  ✓   8 …own enforcement triggers timeout fail overlay with score summary (2.5s)
  ✓   9 … Level 12 canvas shows five bright, low-saturation macaron hues (399ms)
  ✓  10 … crossings, enters win state, and advances to real-knot Level 2 (914ms)
  ✓  11 … many drags (real multi-step knots on L2-L3, no failure penalty) (1.2s)
  ✓  12 …panel locks board -> free revive continues & clears level to win (2.6s)
  ✓  13 …board rewardGate placeholder (cancel blocks, completion revives) (3.2s)
  ✓  14 …d fail works, and Restart completes in < 300ms with zero dialogs (2.8s)
  ✓  15 …s (Boss, Zen, Daily, Theme toggle) and costed hint work cleanly (564ms)
  ✓  16 … move-limit enforcement triggers fail overlay when moves run out (1.3s)
  ✓  17 …own enforcement triggers timeout fail overlay with score summary (2.5s)
  ✓  18 … Level 12 canvas shows five bright, low-saturation macaron hues (393ms)
  ✓  19 … crossings, enters win state, and advances to real-knot Level 2 (908ms)
  ✓  20 … many drags (real multi-step knots on L2-L3, no failure penalty) (1.2s)
  ✓  21 …panel locks board -> free revive continues & clears level to win (2.6s)
  ✓  22 …board rewardGate placeholder (cancel blocks, completion revives) (3.2s)
  ✓  23 …d fail works, and Restart completes in < 300ms with zero dialogs (2.8s)
  ✓  24 …s (Boss, Zen, Daily, Theme toggle) and costed hint work cleanly (599ms)
  ✓  25 … move-limit enforcement triggers fail overlay when moves run out (1.2s)
  ✓  26 …own enforcement triggers timeout fail overlay with score summary (2.5s)
  ✓  27 … Level 12 canvas shows five bright, low-saturation macaron hues (396ms)
  27 passed (47.5s)
```

### 3.3 外链扫描

```text
$ grep -rn 'https\?://' web --include='*.js' --include='*.html' --include='*.css' --exclude-dir=node_modules
(无匹配，退出码 1 / CLEAN)
```
