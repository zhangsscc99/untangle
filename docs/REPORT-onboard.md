# 报告：lane/onboard — 第一关真·手把手引导与新手阈值修复

- **分支**：`lane/onboard`（基线 `origin/main = fa600cd`）
- **范围**：`web/`（`douyin/` 零改动、零外链）

---

## 1. 现象与根因复现

基于基线 `fa600cd` 对第 1 关（`LEVEL_SPECS[0]`：`strandCount = 2, layerCount = 2`，外层草莓粉 `strand 0` 跨压内层天蓝 `strand 1`）的复现诊断：

1. **抽线完成阈值偏高，轻拖无反馈 → 体感“点不动/坏了”**：
   - `UNWIND_CONFIG.minPullRatioToComplete = 0.92`（基准阈值 `56` 逻辑 px，需持续拖出 `51.5px` 才自动抽出）。
   - `UNWIND_CONFIG.releaseCompleteRatio = 0.72`（松手完成也需拖出 `40.3px`；在 390px 竖屏上短拖 20–38px 松手直接无声弹回）。
   - 拖动偏离出线方向时投影折减，即使拖了 ~40px 也可能无法触发完成。
2. **第 1 关引导过弱，玩家不知道“拖哪根、往哪拖、拖多远”**：
   - 原版仅有一行顶部小字（`捏住外层发光线头往外抽，一层层解开毛线团。`）与一个浅粉色虚圆手势动画，无真实演示。
   - 两根线头视觉差异不足：被压住的线头依然高亮圆润，没有明确锁定/变暗标记；点击被压线头在松手时仅播放放下音效，缺少明确解释。
   - 可抽线头缺少向外方向箭头和「拖我出去」短词引导；拖动时仅在线头外圈画细弧（移动端易被手指遮挡），手指下方缺少明确进度反馈。
   - 第 1 关点提示仅做静态高亮，未直接演示或帮抽当前最外层。

---

## 2. 阈值与容差新旧对比

| 配置项 | 旧值（全关卡） | 新值：第 1–3 关（经典） | 新值：第 4 关及以上 / 其他模式 |
| --- | --- | --- | --- |
| `minPullRatioToComplete`（拖动自动完成比例） | `0.92`（~51.5px） | **`0.55`**（~30.8px） | `0.92`（保持现状） |
| `releaseCompleteRatio`（松手完成比例） | `0.72`（~40.3px） | **`0.35`**（~19.6px） | `0.72`（保持现状） |
| 方向容差（±角度） | 投影折减（无独立容差带） | **`±60°`**（`cos(60°) = 0.5`，扇区内足额计入进度） | 保持现状（方向层 `±80°`） |
| 拖错方向行为（第 1–3 关） | 进度为 0，无解释弹回 | **不判失败、不计卡点惩罚，弹性回弹**（`elastic_rebound` → `retract`）+ 轻提示「往箭头方向拖出去哦」 | 保持现状 |

---

## 3. 改动清单

| 文件 | 改动说明 |
| --- | --- |
| `web/src/constants.js` | 新增 L1–3 放宽阈值常量（`earlyLevelsMaxId: 3`、`earlyMinPullRatioToComplete: 0.55`、`earlyReleaseCompleteRatio: 0.35`、`earlyDirectionToleranceDeg: 60`、`earlyDirectionMinCos`）；更新 L1 文案为「按住发光的线头，往箭头方向拖出去」（去术语），L2 文案为「先抽发光的那根，被压住的抽不动」。 |
| `web/src/unwind.js` | `createBoardState` 写入 `modeId`；新增 `isEarlyOnboardingBoard`、`getBoardPullThresholds`、`retractActivePull`；`updatePull`/`endPull` 按关卡套用阈值并实现 L1–3 `±60°` 方向容差与错向弹性回弹；`dragSession` 实时记录 `pointerPos`、`completeRatio`、`releaseReady`、`wrongDirectionSoft`。 |
| `web/src/onboard.js`（新增） | 纯逻辑、零 DOM 依赖的第 1 关引导演示状态机：开局 2 秒幽灵手指演示（`mode: 'extract'` 真实调用 `beginPull`/`updatePull`/`endPull` 完成最外层，缠层 `2 → 1`）、演示期间输入拦截（`shouldBlockPlayerInput`）、跳过安全回弹（`cancelOnboardDemo`）、8 秒无有效操作自动重播（`tickOnboardIdle`，仅剩 1 层时走 `preview` 演示不抢过关）。 |
| `web/src/renderer.js` | 第 1 关可抽线头绘制白/金色呼吸光环 + 3 个向外飘动箭头 + 「拖我出去」短词胶囊；被压线头变暗无光 + Canvas 2D 矢量小锁图标；拖动时在手指下方绘制环形进度条 + 「还需 3/2/1 格」/「松手就抽出!」浮标；新增幽灵手指演示渲染（`drawGhostFingerDemo`）。 |
| `web/src/main.js` | 接入开局 2 秒自动演示、演示期输入拦截、跳过/重看按钮、8 秒闲置自动重播；第 1 关提示按钮免费触发当前最外层演示（>1 层直接演示并抽出，剩 1 层演示动作）；第 1 关点击被压线头即时弹出「这根被压住了，先拖发光的那根！」提示并高亮可抽线头；第 1 关临近通关横幅去术语；第 2 关开局弹轻量不挡画面提示；桥接暴露 `demoActive`/`openingDemoCompleted`。 |
| `web/index.html`、`web/styles.css` | 更新默认教学文案；在盘面右上角新增仅第 1 关可见的轻量「演示中… / 跳过 / 重看演示」浮条样式。 |
| `web/test/onboard.test.js`（新增） | 新增 6 项单元测试：L1 自动演示真实完成 1 层（2→1 + 长度守恒）、演示期输入拦截与跳过安全回弹、L1–3 阈值放宽与小距离松手完成（且 L4+ 不变）、±60° 方向容差与错向弹性回弹、8 秒闲置自动重播、无术语文案校验。 |
| `web/e2e/untangle.spec.mjs` | 保留全部既有 13 个用例（针对 L1 静态深度采样与手动 2 层流程适配点击「跳过」及新文案）；新增第 14 个端到端用例断言 L1 打开后自动演示缠层 `2 → 1`、期间输入拦截、玩家在发光线头拖 40px 松手即 `1 → 0` 过关、被压线头点击无效且零报错、L2 轻量开局提示。 |

---

## 4. 验收测试真实输出

### 4.1 单元测试：`cd web && npm test`（57/57 全绿）

```text
> untangle-web@1.0.0 test
> node --test test/*.test.js

✔ segmentsIntersect: proper X crossing (0.441875ms)
✔ segmentsIntersect: parallel disjoint segments return null (0.092292ms)
✔ segmentsIntersect: collinear overlapping vs disjoint segments (0.054ms)
✔ segmentsIntersect: T-junction, shared corner, and zero-length degenerate segment (0.076667ms)
✔ slicePolylineByFraction preserves proportional arc length during unwinding (0.24375ms)
✔ countGeometricCrossings distinguishes crossing vs disjoint polylines (0.12375ms)
✔ total levels >= 30 and chapters cleanly partition all 36 levels (0.380875ms)
✔ Level 1 tutorial constraints & Levels 1-3 zero failure penalty (10.488291ms)
✔ difficulty metrics (strandCount, layerCount, minMoves) are strictly monotonically non-decreasing across all 36 levels (74.042792ms)
✔ every level has a non-empty newTwist, no two adjacent levels share the same twist, and >= 20 distinct twists exist (0.222667ms)
✔ at least 5 distinct tangle archetypes exist and >= 3 levels have genuinely Non-LIFO solutionOrder (55.178875ms)
✔ each level introduces at most 1 new mechanic relative to previous level (0.147334ms)
✔ all 36 classic levels: 100% solvable by real free-end pulling, length-conserved, genuine pinned layers & <300ms cold load (58.672125ms)
✔ all Boss stages, Par Challenge stages, Time Rush stages & Zen tiers are 100% solvable by pulling (35.493167ms)
✔ Daily Challenge seed determinism (same YYYY-MM-DD = identical tangle, different day = different) and solvability (3.288084ms)
✔ Classic failure rules: L1-3 never fail; L4 fails on par moves exhausted; L8 fails on timeout (8.669667ms)
✔ Layer-clear win guard: remainingLayers > 0 NEVER clears even if caller passes isCleared=true (0.773333ms)
✔ Hint economy: formal levels enforce charge limit, cooldown, and 2-star cap; tutorial & Zen are free (2.930417ms)
✔ Par Challenge rules: S/A/B medal scoring, snag cinch move penalty & out-of-moves fail (1.013459ms)
✔ Timed Rush rules: combo score multiplier, clear +12s bonus, cinch -3s penalty & timeout fail (0.994792ms)
✔ Boss mode rules: multi-phase HP transitions (50% -> Phase 2, 20% -> Phase 3) (3.273ms)
✔ Zen mode rules: strictly zero step penalty and zero failure even on many snags (0.593875ms)
✔ L1 auto-demo really unwinds outer layer (2 -> 1), conserves length, and unlocks remaining layer (4.657ms)
✔ L1 demo blocks input while running and cancel/skip retracts mid-pull cleanly (0.987417ms)
✔ Relaxed thresholds for L1-3: release <= 0.35, auto <= 0.55, small pull completes on release; L4+ unchanged (5.540792ms)
✔ L1-3 ±60° direction tolerance: +55° completes cleanly; wrong direction (>60°) rebounds elastically without failure or snag (0.613125ms)
✔ L1 idle auto-replay triggers after 8s of no effective action without auto-winning last layer (1.003ms)
✔ Level 1 & Level 2 onboarding copy is clear and jargon-free (0.085042ms)
✔ daily free revive quota: starts at N/day, decrements cleanly, persists across reload (0.588833ms)
✔ daily free revive quota resets automatically across YYYY-MM-DD calendar day rollover (0.114ms)
✔ revive uses free quota first and ONLY routes to rewardGate after free quota is exhausted (8.651334ms)
✔ rewardGate state machine: grants revive ONLY after countdown completes; mid-countdown does NOT grant (1.634625ms)
✔ rewardGate state machine: cancel and timeout NEVER grant revive (1.681459ms)
✔ rewardGate one-switch config (off / placeholder) and pluggable custom adapter interface (0.89425ms)
✔ save persistence round-trip via storage adapter (3.6015ms)
✔ 3-star rating scales with moves, time, and hint penalty cap (3.331542ms)
✔ cross-mode progress (Par, Boss, Zen, Time Rush) pools stars to unlock skins & grants achievements (0.575292ms)
✔ retry/fail penalty does NOT reset streak on Levels 1-3, DOES reset on Level 4+ (1.106792ms)
✔ Daily Challenge completion tracks consecutive daily streak (4.460083ms)
✔ theme & unlocked palette preferences persist, locked palettes rejected (0.429583ms)
✔ hit radius for free ends satisfies >= 5% viewport width and refuses mid-ball body grabs (3.440417ms)
✔ pulling a PINNED (blocked) layer: remaining layers do NOT decrease, triggers snag point & cinch on hard pull, length conserved (2.258041ms)
✔ pulling the OUTERMOST (unblocked) layer: remaining layers -1, coiled shrinks, free grows, total length strictly conserved (1.967625ms)
✔ layer-by-layer peeling exposes inner layers and ONLY clears when ALL layers reach 0 (2.721416ms)
✔ NEGATIVE WIN GUARD: zero 2D geometric overlap while wrap layers remain MUST NOT win! (1.2485ms)
✔ directional_pull mechanic rejects wrong-angle pull and succeeds along exit tangent (0.390208ms)
✔ performance budget: heaviest level (L36, 8 strands, 24 layers) pull + evaluate stays far below 16.67ms (16.457958ms)
✔ Tangle Type 1 — twist (拧麻花): alternating pulls unwind; pulling same strand twice tightens & penalizes (7.853ms)
✔ Tangle Type 2 — hitch (活结套扣 + pull_bight): choked victim & wrong tail blocked; pulling bight ear frees victim (Non-LIFO) (2.712375ms)
✔ Tangle Type 3 — thread (穿环 + thread_back): pulling ring early jams; pulling outward snags; threading back through eyelet wins (Non-LIFO) (3.919458ms)
✔ Tangle Type 4 — peg_fig8 (绕多桩八字): fixed pegs present, pinned peg-trapped wrap snags, interleaved unwind succeeds (6.377125ms)
✔ Tangle Type 5 — spiral_ball (缠成球旋转): pulling outer spiral rotates coreSpinAngle & imparts angular velocity (5.49125ms)
✔ Tangle Type 6 — braid (三股辫织): center lock strand jams if pulled before side plaits; side-side-center succeeds (Non-LIFO) (7.489834ms)
✔ Decision Diversity — Diamond Choke Dependency (L6): both ends look movable, outer-first cinches victim & mutates state; inner-first wins cleanly (0.679083ms)
✔ Decision Diversity — Buried Free End (L5, L23): buried end cannot be grabbed until covering wrap is unwound (0.63625ms)
✔ Decision Diversity — Alternative Goals: rescue_strand (L10), clear_color + forbidden touch (L18), no_cinch strict fail (L12, L35) (3.84525ms)
✔ Every single distinct newTwist across all 36 levels has verified behavioral effect (43.412875ms)
ℹ tests 57
ℹ suites 0
ℹ pass 57
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 280.254542
```

### 4.2 Playwright E2E：`playwright test --config=playwright.config.mjs --repeat-each=3`（42/42 全绿）

```text
Running 42 tests using 1 worker

  ✓   1 Yarn depth: continuous overpass, two contact edges, cast shadow and buried tail (879ms)
  ✓   2 Level 1 tutorial: pulling pinned end snags; pulling outer free end unwinds layer (-1 + pixel diff + length conserved) and clears to WIN (1.5s)
  ✓   3 Levels 1-3 never fail even after repeated blocked hard-pulls (penalty-free learning) (1.4s)
  ✓   4 Level 4 hard-pulling pinned strand incurs snag cinch penalty -> out-of-moves fail locks board -> free revive continues & clears to WIN (4.3s)
  ✓   5 Exhausted daily free revives route to in-board rewardGate placeholder (cancel blocks, completion revives) (4.3s)
  ✓   6 ?level=N jumps directly, Level 8 timed fail works, and Restart completes in < 300ms with zero dialogs (2.8s)
  ✓   7 Multi-mode ribbon (Boss, Zen, Daily, Theme toggle) and costed Hint work cleanly (291ms)
  ✓   8 Default Level 12 loads first frame in < 300ms and preserves bright macaron yarn palette (144ms)
  ✓   9 Par Challenge & Time Rush modes enforce move limits and countdown cleanly (4.6s)
  ✓  10 Variety E2E 1 — Twist (拧麻花 L3): pulling same strand twice is blocked (twist_tighten); alternating mouse drags clear to WIN (1.6s)
  ✓  11 Variety E2E 2 — Hitch & Bight (活结弯环 L7): choked victim & wrong tail blocked; real mouse drag on bight ear frees victim & clears to WIN (2.6s)
  ✓  12 Variety E2E 3 — Thread Back (穿环回穿 L13): pulling outer ring jams; dragging threaded end back through eyelet unlocks & clears to WIN (3.7s)
  ✓  13 Variety E2E 4 — Diamond Non-LIFO Trap (L6) & Spinning Spiral Ball (L25) verified with real mouse drags (2.5s)
  ✓  14 Level 1 onboarding: 2s auto-demo extracts layer 2->1 (blocking input), 40px pull clears 1->0 to WIN, locked end tap is inert & error-free (2.8s)
  ... (repeats 2 & 3: runs 15–42 all passed)
  ✓  28 Level 1 onboarding: 2s auto-demo extracts layer 2->1 (blocking input), 40px pull clears 1->0 to WIN, locked end tap is inert & error-free (2.8s)
  ✓  42 Level 1 onboarding: 2s auto-demo extracts layer 2->1 (blocking input), 40px pull clears 1->0 to WIN, locked end tap is inert & error-free (2.8s)

  42 passed (1.7m)
```

### 4.3 约束核查
- **零外链**：扫描 `web/index.html`、`web/styles.css`、`web/src/` 无任何 `http://` / `https://` 外链。
- **范围控制**：`douyin/` 目录无任何改动；第 4 关及以上规则与阈值保持现状。
