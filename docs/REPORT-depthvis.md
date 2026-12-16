# 压叠层级可读性验收

2026-12-17 · `lane/depthvis` · 基线 `origin/main` 的 `cb975c2`

第 12 关左上角原本是粉色线尾盖在紫圈上。模型里紫圈的层序更高，但旧版会画完全部线圈再画全部线尾。现在粉线在紫圈两侧中断，蓝色外层的高光从左下连续延伸到右上线头。第 1 关沿蓝线测到的上侧接触边亮度差由 **11 增至 50**，下侧投影与远处蓝线的亮度差由 **−4 增至 20**。

运行时代码仅改 `web/src/renderer.js`。沿用现有关卡、压制关系、抽线判定、命中区域、配色表、HUD 和教学。没有新增锁、箭头、文字或弹窗。

## 手机视口对照

Playwright 触控视口 390 × 844 CSS px，DPR 2，PNG 为 780 × 1688。用同一版 Chrome、全新存档、经典模式和默认奶霜马卡龙毛线，打开 `?level=N` 后将页面时钟推进 640 ms，使手势与倒计时对齐。左栏来自基线，右栏来自本分支。原图存放在 `docs/shots/`。

| 关卡 | 改前 | 改后 |
| --- | --- | --- |
| 1 · 两层 | ![第 1 关改前](shots/depthvis-01-before.png) | ![第 1 关改后](shots/depthvis-01-after.png) |
| 12 · 十一层 | ![第 12 关改前](shots/depthvis-12-before.png) | ![第 12 关改后](shots/depthvis-12-after.png) |
| 30 · 二十层 | ![第 30 关改前](shots/depthvis-30-before.png) | ![第 30 关改后](shots/depthvis-30-after.png) |

- **第 1 关**　粉线跨过蓝圈，边缘处蓝色捻纹被截断，暗部偏向右下。蓝线头保留本色，粉线头有亮白握环。
- **第 12 关**　左上粉色线尾从紫圈下方穿出，蓝线横跨多股时高光仍连贯。紫圈下方、黄线附近能看见短阴影。
- **第 30 关**　原来上半圈橙色双匝的捻纹叠成一片。现在可从左侧橙色线头顺着外匝向上追踪，内匝在接触边下方变暗。密集处仍有被完全遮住的短段，线头保留在可抓取位置。

## 绘制实现

1. `BoardRenderer.render` 按 `getRemainingLayers` 的升序绘制。只给各股的 `getTopRemainingLayerForStrand` 拼接线尾，最后单独画握点。可抽条件还要满足 `!isLayerBlocked(board, layer)`，兼容多股同时可抽。已有方向标记在静止时仍位于出线段下方。
2. `getWrapPaths` 将活动曲线与去掉重复起点的线尾连成同一路径。按曲线引用使用 `WeakMap` 缓存，同时校验线尾引用、宽度和材质。拖动、抖动、退绕、换主题导致路径变化时重新建图。
3. `buildCurvePaths` 把双匝从中段分为前后两笔，八字圈则在中间约 35% 至 65% 范围内选横向离中心最远的点分笔。前笔继承二次曲线端点与捻纹间距余量，用半径 `w/2 + 10` 的圆形反向裁剪藏住接缝处的圆头。
4. `strokeYarnCurve` 先画三道偏右下的半透明投影，盖在已画好的下层上。随后用不透明深色轮廓遮断下层的线身、捻纹和高光，再叠加本色、捻纹与连续高光。阴影同样落在裸露的底板上。没有逐帧查找交点或读取像素。

### 色彩与阴影

单位为棋盘逻辑像素。令 `d = i/(L−1)`，其中 i 是剩余层按 order 排序后的下标，仅剩一层时 d 为 1。令 `b = (1−cos(π·nowSec))/2`，呼吸周期 2 秒。下表为毛线主题。

| 项目 | 参数 |
| --- | --- |
| 线宽 w | 基础 12.4，双阶段 ×1.15，拖动 ×1.06 |
| `depthTint` | 原色各通道向 RGB 均值混合 8% × (1−d)，再加 −11 至 +5，限定 0 至 255 |
| 投影颜色与系数 k | 浅色板 #412139，深色板 #090611。k = 0.8 + 0.4d，深色板再乘 1.25 |
| 远、中、近投影 | 宽 w+12、w+8、w+6。偏移 (1.2, 3.5)、(0.8, 2.6)、(0.2, 0.6)。不透明度分别为 0.055k、0.11k、0.16k |
| 接触边与内缘 | 遮断宽 w+2.4，通道 −79。内缘宽 w+0.6，通道 −30 |
| 捻纹与高光 | 捻纹间距 5.6。高光宽 0.38w 与 0.18w，窄脊白色不透明度 0.14，可抽层额外加 0.08 + 0.18b |
| `drawFreeEndTip` | 可抽端白环配同色晕光，晕光半径 18 + 2b。受压端外缘 −63，握环 +16，反光点不透明度 0.26 |

第 12 关按现有像素分类采样，彩色覆盖率 9.36%，其中明亮马卡龙色占 78.10%。粉、蓝、薄荷绿、黄、紫各占彩色像素的 19.58%、18.82%、3.38%、11.47%、23.02%。原测试阈值保持不变。

## 新增像素断言

`web/e2e/untangle.spec.mjs` 的 `Yarn depth` 用 `sampleCrossing` 在实际游戏画布上读 3 × 2 逻辑像素的小块，按画布分辨率缩放。用 R−B 区分粉线与蓝线或紫线，用 0.21R + 0.72G + 0.07B 计算亮度。表内为同视口采样的舍入值。

| 采样项 | 基线 | 改后 | 断言 |
| --- | ---: | ---: | ---: |
| 第 1 关蓝线上侧 (149,185) 减接触边 (148,190) | 11 | 50 | > 30 |
| 蓝线下侧 (154,218) 减接触边 (149,208) | 54 | 75 | > 50 |
| 蓝线下侧 (154,218) 减落影 (150,212) | −4 | 20 | > 10 |
| 第 12 关 (132,169) 粉线尾与紫圈交点 R−B | +24 | −33 | < −15 |

第 1 关另查粉线左、中、右三个采样点的 R−B 均大于 15，蓝线上方、落影和下方均小于 −15。实际鼠标抽走粉线后，原 `snagPoint` 中心从粉色变为蓝色。上述坐标针对当前关卡构图。将同一新增测试放到基线运行，首个接触边断言确实失败，输出节选如下。

```text
    Error: expect(received).toBeGreaterThan(expected)

    Expected: > 30
    Received:   11
```

## 性能

Node v22.23.5，Playwright 1.66.0，桌面无头 Chrome 159.0.8154.107，视口及 DPR 同截图。未冻结时钟。各关静置预热 16 帧，随后采集 120 个 requestAnimationFrame 间隔，使用 performance.now() 包围原 `BoardRenderer.render`。同步耗时包含 Canvas 绘制命令提交，不含异步 GPU 完成时间。数据来自一次本机对照，未在实体手机上测量。

| 关卡 | 平均 fps 前 → 后 | 帧间隔 P95 ms 前 → 后 | render 均值 ms 前 → 后 | render P95 ms 前 → 后 | bootLoadMs 前 → 后 |
| --- | --- | --- | --- | --- | --- |
| 1 | 60 → 60 | 16.7 → 16.7 | 0.267 → 0.226 | 0.4 → 0.3 | 3.0 → 3.0 |
| 12 | 60 → 60 | 16.7 → 16.8 | 0.681 → 0.441 | 0.8 → 0.6 | 3.2 → 2.2 |
| 30 | 60.01 → 60 | 16.7 → 16.7 | 1.000 → 0.742 | 1.3 → 0.9 | 4.2 → 4.5 |
| 36 | 60 → 60.01 | 16.7 → 16.7 | 1.037 → 0.761 | 1.4 → 1.0 | 3.1 → 4.4 |

单元测试中的第 36 关性能用例独立检查连续 30 次抽线更新与判定，要求平均耗时低于 8 ms。下方 TAP 的 duration_ms 是整条用例耗时。

## 测试实录

单元测试 **39/39** 通过，Playwright **27/27** 通过（9 项 × 3 轮）。在 `web/` 下执行 `npm test` 和 `CI=1 npm run test:e2e -- --repeat-each=3`。

<details>
<summary>单元测试完整输出</summary>

```text

> untangle-web@1.0.0 test
> node --test test/*.test.js

TAP version 13
# Subtest: segmentsIntersect: proper X crossing
ok 1 - segmentsIntersect: proper X crossing
  ---
  duration_ms: 0.357291
  type: 'test'
  ...
# Subtest: segmentsIntersect: parallel disjoint segments return null
ok 2 - segmentsIntersect: parallel disjoint segments return null
  ---
  duration_ms: 0.07225
  type: 'test'
  ...
# Subtest: segmentsIntersect: collinear overlapping vs disjoint segments
ok 3 - segmentsIntersect: collinear overlapping vs disjoint segments
  ---
  duration_ms: 0.043708
  type: 'test'
  ...
# Subtest: segmentsIntersect: T-junction, shared corner, and zero-length degenerate segment
ok 4 - segmentsIntersect: T-junction, shared corner, and zero-length degenerate segment
  ---
  duration_ms: 0.063667
  type: 'test'
  ...
# Subtest: slicePolylineByFraction preserves proportional arc length during unwinding
ok 5 - slicePolylineByFraction preserves proportional arc length during unwinding
  ---
  duration_ms: 0.260958
  type: 'test'
  ...
# Subtest: countGeometricCrossings distinguishes crossing vs disjoint polylines
ok 6 - countGeometricCrossings distinguishes crossing vs disjoint polylines
  ---
  duration_ms: 0.075
  type: 'test'
  ...
# Subtest: total levels >= 30 and chapters cleanly partition all 36 levels
ok 7 - total levels >= 30 and chapters cleanly partition all 36 levels
  ---
  duration_ms: 0.336667
  type: 'test'
  ...
# Subtest: Level 1 tutorial constraints & Levels 1-3 zero failure penalty
ok 8 - Level 1 tutorial constraints & Levels 1-3 zero failure penalty
  ---
  duration_ms: 3.174708
  type: 'test'
  ...
# Subtest: difficulty metrics (strandCount, layerCount, minMoves) are strictly monotonically non-decreasing across all 36 levels
ok 9 - difficulty metrics (strandCount, layerCount, minMoves) are strictly monotonically non-decreasing across all 36 levels
  ---
  duration_ms: 0.077625
  type: 'test'
  ...
# Subtest: each level introduces at most 1 new mechanic relative to previous level
ok 10 - each level introduces at most 1 new mechanic relative to previous level
  ---
  duration_ms: 0.064084
  type: 'test'
  ...
# Subtest: all 36 classic levels: 100% solvable by real free-end pulling, length-conserved, genuine pinned layers & <300ms cold load
ok 11 - all 36 classic levels: 100% solvable by real free-end pulling, length-conserved, genuine pinned layers & <300ms cold load
  ---
  duration_ms: 25.456833
  type: 'test'
  ...
# Subtest: all Boss stages, Par Challenge stages, Time Rush stages & Zen tiers are 100% solvable by pulling
ok 12 - all Boss stages, Par Challenge stages, Time Rush stages & Zen tiers are 100% solvable by pulling
  ---
  duration_ms: 10.294292
  type: 'test'
  ...
# Subtest: Daily Challenge seed determinism (same YYYY-MM-DD = identical tangle, different day = different) and solvability
ok 13 - Daily Challenge seed determinism (same YYYY-MM-DD = identical tangle, different day = different) and solvability
  ---
  duration_ms: 0.983542
  type: 'test'
  ...
# Subtest: Classic failure rules: L1-3 never fail; L4 fails on par moves exhausted; L8 fails on timeout
ok 14 - Classic failure rules: L1-3 never fail; L4 fails on par moves exhausted; L8 fails on timeout
  ---
  duration_ms: 3.545917
  type: 'test'
  ...
# Subtest: Layer-clear win guard: remainingLayers > 0 NEVER clears even if caller passes isCleared=true
ok 15 - Layer-clear win guard: remainingLayers > 0 NEVER clears even if caller passes isCleared=true
  ---
  duration_ms: 0.111042
  type: 'test'
  ...
# Subtest: Hint economy: formal levels enforce charge limit, cooldown, and 2-star cap; tutorial & Zen are free
ok 16 - Hint economy: formal levels enforce charge limit, cooldown, and 2-star cap; tutorial & Zen are free
  ---
  duration_ms: 1.053167
  type: 'test'
  ...
# Subtest: Par Challenge rules: S/A/B medal scoring, snag cinch move penalty & out-of-moves fail
ok 17 - Par Challenge rules: S/A/B medal scoring, snag cinch move penalty & out-of-moves fail
  ---
  duration_ms: 0.225458
  type: 'test'
  ...
# Subtest: Timed Rush rules: combo score multiplier, clear +12s bonus, cinch -3s penalty & timeout fail
ok 18 - Timed Rush rules: combo score multiplier, clear +12s bonus, cinch -3s penalty & timeout fail
  ---
  duration_ms: 0.191917
  type: 'test'
  ...
# Subtest: Boss mode rules: multi-phase HP transitions (50% -> Phase 2, 20% -> Phase 3)
ok 19 - Boss mode rules: multi-phase HP transitions (50% -> Phase 2, 20% -> Phase 3)
  ---
  duration_ms: 0.355458
  type: 'test'
  ...
# Subtest: Zen mode rules: strictly zero step penalty and zero failure even on many snags
ok 20 - Zen mode rules: strictly zero step penalty and zero failure even on many snags
  ---
  duration_ms: 0.140709
  type: 'test'
  ...
# Subtest: daily free revive quota: starts at N/day, decrements cleanly, persists across reload
ok 21 - daily free revive quota: starts at N/day, decrements cleanly, persists across reload
  ---
  duration_ms: 0.513959
  type: 'test'
  ...
# Subtest: daily revive quota resets automatically across YYYY-MM-DD calendar day rollover
ok 22 - daily revive quota resets automatically across YYYY-MM-DD calendar day rollover
  ---
  duration_ms: 0.461334
  type: 'test'
  ...
# Subtest: revive uses free quota first and ONLY routes to rewardGate after free quota is exhausted
ok 23 - revive uses free quota first and ONLY routes to rewardGate after free quota is exhausted
  ---
  duration_ms: 3.426583
  type: 'test'
  ...
# Subtest: rewardGate state machine: grants revive ONLY after countdown completes; mid-countdown does NOT grant
ok 24 - rewardGate state machine: grants revive ONLY after countdown completes; mid-countdown does NOT grant
  ---
  duration_ms: 0.689792
  type: 'test'
  ...
# Subtest: rewardGate state machine: cancel and timeout NEVER grant revive
ok 25 - rewardGate state machine: cancel and timeout NEVER grant revive
  ---
  duration_ms: 0.553542
  type: 'test'
  ...
# Subtest: rewardGate one-switch config (off / placeholder) and pluggable custom adapter interface
ok 26 - rewardGate one-switch config (off / placeholder) and pluggable custom adapter interface
  ---
  duration_ms: 0.204625
  type: 'test'
  ...
# Subtest: save persistence round-trip via storage adapter
ok 27 - save persistence round-trip via storage adapter
  ---
  duration_ms: 1.134542
  type: 'test'
  ...
# Subtest: 3-star rating scales with moves, time, and hint penalty cap
ok 28 - 3-star rating scales with moves, time, and hint penalty cap
  ---
  duration_ms: 1.531417
  type: 'test'
  ...
# Subtest: cross-mode progress (Par, Boss, Zen, Time Rush) pools stars to unlock skins & grants achievements
ok 29 - cross-mode progress (Par, Boss, Zen, Time Rush) pools stars to unlock skins & grants achievements
  ---
  duration_ms: 0.535792
  type: 'test'
  ...
# Subtest: retry/fail penalty does NOT reset streak on Levels 1-3, DOES reset on Level 4+
ok 30 - retry/fail penalty does NOT reset streak on Levels 1-3, DOES reset on Level 4+
  ---
  duration_ms: 0.40275
  type: 'test'
  ...
# Subtest: Daily Challenge completion tracks consecutive daily streak
ok 31 - Daily Challenge completion tracks consecutive daily streak
  ---
  duration_ms: 2.2425
  type: 'test'
  ...
# Subtest: theme & unlocked palette preferences persist, locked palettes rejected
ok 32 - theme & unlocked palette preferences persist, locked palettes rejected
  ---
  duration_ms: 0.368584
  type: 'test'
  ...
# Subtest: hit radius for free ends satisfies >= 5% viewport width and refuses mid-ball body grabs
ok 33 - hit radius for free ends satisfies >= 5% viewport width and refuses mid-ball body grabs
  ---
  duration_ms: 1.669084
  type: 'test'
  ...
# Subtest: pulling a PINNED (blocked) layer: remaining layers do NOT decrease, triggers snag point & cinch on hard pull, length conserved
ok 34 - pulling a PINNED (blocked) layer: remaining layers do NOT decrease, triggers snag point & cinch on hard pull, length conserved
  ---
  duration_ms: 1.56725
  type: 'test'
  ...
# Subtest: pulling the OUTERMOST (unblocked) layer: remaining layers -1, coiled shrinks, free grows, total length strictly conserved
ok 35 - pulling the OUTERMOST (unblocked) layer: remaining layers -1, coiled shrinks, free grows, total length strictly conserved
  ---
  duration_ms: 0.81
  type: 'test'
  ...
# Subtest: layer-by-layer peeling exposes inner layers and ONLY clears when ALL layers reach 0
ok 36 - layer-by-layer peeling exposes inner layers and ONLY clears when ALL layers reach 0
  ---
  duration_ms: 2.666166
  type: 'test'
  ...
# Subtest: NEGATIVE WIN GUARD: zero 2D geometric overlap while wrap layers remain MUST NOT win!
ok 37 - NEGATIVE WIN GUARD: zero 2D geometric overlap while wrap layers remain MUST NOT win!
  ---
  duration_ms: 0.325583
  type: 'test'
  ...
# Subtest: directional_pull mechanic rejects wrong-angle pull and succeeds along exit tangent
ok 38 - directional_pull mechanic rejects wrong-angle pull and succeeds along exit tangent
  ---
  duration_ms: 0.195666
  type: 'test'
  ...
# Subtest: performance budget: heaviest level (L36, 8 strands, 24 layers) pull + evaluate stays far below 16.67ms
ok 39 - performance budget: heaviest level (L36, 8 strands, 24 layers) pull + evaluate stays far below 16.67ms
  ---
  duration_ms: 7.087083
  type: 'test'
  ...
1..39
# tests 39
# suites 0
# pass 39
# fail 0
# cancelled 0
# skipped 0
# todo 0
# duration_ms 75.361917

```

</details>

<details>
<summary>Playwright 三轮完整输出</summary>

```text

> untangle-web@1.0.0 test:e2e
> playwright test --config=playwright.config.mjs --repeat-each=3


Running 27 tests using 1 worker

  ✓   1 e2e/untangle.spec.mjs:141:1 › Yarn depth: continuous overpass, two contact edges, cast shadow and buried tail (555ms)
  ✓   2 e2e/untangle.spec.mjs:167:1 › Level 1 tutorial: pulling pinned end snags; pulling outer free end unwinds layer (-1 + pixel diff + length conserved) and clears to WIN (1.5s)
  ✓   3 e2e/untangle.spec.mjs:249:1 › Levels 1-3 never fail even after repeated blocked hard-pulls (penalty-free learning) (1.4s)
  ✓   4 e2e/untangle.spec.mjs:270:1 › Level 4 hard-pulling pinned strand incurs snag cinch penalty -> out-of-moves fail locks board -> free revive continues & clears to WIN (4.4s)
  ✓   5 e2e/untangle.spec.mjs:312:1 › Exhausted daily free revives route to in-board rewardGate placeholder (cancel blocks, completion revives) (4.5s)
  ✓   6 e2e/untangle.spec.mjs:349:1 › ?level=N jumps directly, Level 8 timed fail works, and Restart completes in < 300ms with zero dialogs (2.8s)
  ✓   7 e2e/untangle.spec.mjs:382:1 › Multi-mode ribbon (Boss, Zen, Daily, Theme toggle) and costed Hint work cleanly (285ms)
  ✓   8 e2e/untangle.spec.mjs:415:1 › Default Level 12 loads first frame in < 300ms and preserves bright macaron yarn palette (119ms)
  ✓   9 e2e/untangle.spec.mjs:464:1 › Par Challenge & Time Rush modes enforce move limits and countdown cleanly (4.6s)
  ✓  10 e2e/untangle.spec.mjs:141:1 › Yarn depth: continuous overpass, two contact edges, cast shadow and buried tail (588ms)
  ✓  11 e2e/untangle.spec.mjs:167:1 › Level 1 tutorial: pulling pinned end snags; pulling outer free end unwinds layer (-1 + pixel diff + length conserved) and clears to WIN (1.5s)
  ✓  12 e2e/untangle.spec.mjs:249:1 › Levels 1-3 never fail even after repeated blocked hard-pulls (penalty-free learning) (1.4s)
  ✓  13 e2e/untangle.spec.mjs:270:1 › Level 4 hard-pulling pinned strand incurs snag cinch penalty -> out-of-moves fail locks board -> free revive continues & clears to WIN (4.3s)
  ✓  14 e2e/untangle.spec.mjs:312:1 › Exhausted daily free revives route to in-board rewardGate placeholder (cancel blocks, completion revives) (4.5s)
  ✓  15 e2e/untangle.spec.mjs:349:1 › ?level=N jumps directly, Level 8 timed fail works, and Restart completes in < 300ms with zero dialogs (2.8s)
  ✓  16 e2e/untangle.spec.mjs:382:1 › Multi-mode ribbon (Boss, Zen, Daily, Theme toggle) and costed Hint work cleanly (278ms)
  ✓  17 e2e/untangle.spec.mjs:415:1 › Default Level 12 loads first frame in < 300ms and preserves bright macaron yarn palette (127ms)
  ✓  18 e2e/untangle.spec.mjs:464:1 › Par Challenge & Time Rush modes enforce move limits and countdown cleanly (4.6s)
  ✓  19 e2e/untangle.spec.mjs:141:1 › Yarn depth: continuous overpass, two contact edges, cast shadow and buried tail (572ms)
  ✓  20 e2e/untangle.spec.mjs:167:1 › Level 1 tutorial: pulling pinned end snags; pulling outer free end unwinds layer (-1 + pixel diff + length conserved) and clears to WIN (1.5s)
  ✓  21 e2e/untangle.spec.mjs:249:1 › Levels 1-3 never fail even after repeated blocked hard-pulls (penalty-free learning) (1.4s)
  ✓  22 e2e/untangle.spec.mjs:270:1 › Level 4 hard-pulling pinned strand incurs snag cinch penalty -> out-of-moves fail locks board -> free revive continues & clears to WIN (4.3s)
  ✓  23 e2e/untangle.spec.mjs:312:1 › Exhausted daily free revives route to in-board rewardGate placeholder (cancel blocks, completion revives) (4.2s)
  ✓  24 e2e/untangle.spec.mjs:349:1 › ?level=N jumps directly, Level 8 timed fail works, and Restart completes in < 300ms with zero dialogs (2.8s)
  ✓  25 e2e/untangle.spec.mjs:382:1 › Multi-mode ribbon (Boss, Zen, Daily, Theme toggle) and costed Hint work cleanly (264ms)
  ✓  26 e2e/untangle.spec.mjs:415:1 › Default Level 12 loads first frame in < 300ms and preserves bright macaron yarn palette (124ms)
  ✓  27 e2e/untangle.spec.mjs:464:1 › Par Challenge & Time Rush modes enforce move limits and countdown cleanly (4.6s)

  27 passed (1.0m)
```

</details>
