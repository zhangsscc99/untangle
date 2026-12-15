# 解线 Untangle — 网页版第二轮升级交付报告（lane/web2）

- **分支**：`lane/web2`（未 push，未触碰 `douyin/`）
- **交付范围**：`web/` 核心几何/物理/关卡/多模式/存档/渲染/音效/UI 全面升级 + `docs/DESIGN-web.md`、`docs/STATUS.md`、`docs/REPORT-web2.md`
- **核心验收结论**：
  - `cd web && npm test`：**40/40 全绿**（零外部依赖 `node --test`，覆盖 36 关 + 6 Boss + 8 限步 + 限时 + 禅 + 每日可解性、minMoves 下限、单步不可清零证明、over/under 层级与遮挡顺序、拉紧罚步、各模式计分规则）
  - Playwright E2E（`--repeat-each=3`，真实 Chromium 390×844 竖屏）：**18/18 全绿**
  - 零外链检查（`grep -rn --exclude-dir=node_modules 'https\?://' web --include='*.js' --include='*.html' --include='*.css'`）：**0 匹配（`ZERO_MATCHES_OK`）**
  - `douyin/` 目录变更数：**0**

---

## 1. 第一轮为什么太简单、缺乏「打结感」？（根因复盘）

对照用户反馈（「一眼看穿、一点难度也没有、感受不到线和线之间打结的状态」），逐项定位出第一轮的 5 个根因：

1. **缺乏真实的上下（over/under）编织关系与立体遮挡**：第一轮按数组下标整根绘制，绳 B 永远完全盖住绳 A，交叉处没有接触阴影与局部拱桥遮挡，看起来像几条扁平彩带叠在桌上，根本没有“穿插打结”的空间结构。
2. **每根绳紧贴独立外扇区 + 求解器压扁步数**：第一轮每根绳两端紧邻在同一小扇区边缘，且生成器将解路径压缩为“每根绳中点拉回边缘 1 次”，导致声称的高步数关卡实际上往往 1–3 次顺手拉扯就能清零。
3. **默认满屏画出所有交叉圆环 + 免费无限提示**：第一轮 `drawCrossingMarkers` 默认把每一处交叉用红/黄圆环圈了出来，一眼就标清了所有障碍；提示按钮也零代价无限点，完全消解了观察线团结构的思考乐趣。
4. **缺少“拉错收紧 / 打死结”的物理阻滞**：绳子之间完全互不干涉，怎么乱拉都不会变紧或受罚，玩家随便胡乱拖几下也能蒙过关。
5. **玩法单一**：仅有主线 32 关与每日一关，缺少面向精算党、竞速党、硬核 Boss 党与解压党的差异化玩法模式与成就激励。

---

## 2. 本轮「打结感」与难度加深是怎么做的？

### 2.1 明确的上/下（Over/Under）编织数据结构与遮挡渲染
- **逐节点 3D 高度场（`web/src/physics.js` → `assignBraidedWeaveZ`）**：每条绳每个质点维护 `{ x, y, z }`，对任意相交 `≥ 2` 次的绳对强制施加平滑高度起伏，使同一对绳在不同交叉处形成**真正交替的一上一下（over → under → over）编织**（第 4–36 关实测每关拥有 `3–12` 对交替编织绳对）。
- **精确交叉层元数据（`web/src/geometry.js` → `findCrossings`）**：根据线段精确交点参数 `t, u` 插值 `zA, zB`，每个交叉点显式输出 `overRopeId`、`underRopeId`、`overSeg`、`underSeg`、`overZ`、`underZ`。
- **局部过桥遮挡与接触阴影渲染（`geometry.js` → `buildOverPassPlan` + `renderer.js` → `drawCrossingOverBridge`）**：
  - Base Pass 先按各绳平均高度 `meanZ` 升序绘制基础绳体（拖拽时非活动绳轻微降透明度至 `0.84` 突出焦点）；
  - Over-Bridge Pass 按 `overZ` 升序为每一个交叉点裁剪局部过桥窗口，先在下层绳上绘制**宽幅柔和接触阴影 + 紧贴暗折痕（Ambient Occlusion）**，再将上层绳局部弧段（含高光脊/毛线斜捻纹）重绘在最上方。
  - 同时 `hitTestRopes()` 在触点重叠时优先抓起视觉最上层的高 `z` 绳身，操作与视觉严丝合缝。

### 2.2 物理压线阻滞 + 拉错方向「收紧 / 死结」惩罚（机器可验证）
- **压线阻滞（`physics.js` → `computePinMobility`）**：抓取点附近被其他绳压在下方越多，拖动阻尼越明显（最低降至 `0.62` 移动率），直接用触感提醒玩家“这根线被压死了，先松开上层线”。
- **拉错收紧与死结罚步（`physics.js` → `applyKnotCinch`, `evaluateMoveTightening`）**：
  - 当松手结算发现总交叉数上升（`delta > 0`），物理引擎会将结心半径 `72px` 内的相邻非锚定绳段向交叉重心收拢（保证端点严格不动、线段绝不撕裂）；
  - 正式关（L4+）及挑战模式下：轻度收紧（`delta === 1`）重置连击并警告（限时扣 `-1s`）；严重收紧（`delta >= 2` 或已在 `dead_knot` 状态再次拉紧）触发**死结警报**：顶部状态胶囊红闪 `🪢 死结收紧!`，棋盘微震 + 红色应力波纹 + 低沉绳索吱呀音效 + 浮字提示，并施加 **`+1` 罚步**（限时冲刺额外扣 **`-3s`**）。
  - 教学关（L1–3）与禅模式严格保持零步数惩罚（遵守 SPEC §2）。

### 2.3 去答案化 + 有代价的提示按钮
- **正式关零剧透**：第 4 关起及全部挑战/Boss/禅/每日模式，`showCrossingMarkers = false`，默认**完全不显示任何交叉圆环与箭头**，玩家必须通过立体压线阴影沿线追踪结构。仅第 1 关教学保留首次拖动动画引导，第 1–3 关保留轻度交叉圆环。
- **提示代价体系（`modes.js` → `canUseHint`, `consumeHint`）**：
  - 经典 L4+ 与每日挑战限 `2` 次提示，限步/限时/Boss 限 `1` 次，教学 L1–3 与禅模式免费无限；
  - 正式关使用任意 1 次提示后，**本关最高星级锁定为 `2★`**（无法拿无提示 3★ / S 级金勋章），并触发 **`8s` 按钮冷却**；
  - 提示优先指向压在最上层的绳段（`overRopeId`），教会玩家按顺序解结。

### 2.4 多环构造器 + 单步不可清零数学/物理双重证明
- **两阶段多环缠绕（`levels.js` → `generateTangledLevel`）**：内缩安全环留出穿绕空间，先将各绳中段拉入中心互锁核心，再把各绳左右翼（`node 5/15` 或中段绳 `6/14`）向相反方向展耳形成独立线环，第 6 章（L31–36）与 Boss 关叠加**同心非相交嵌套弦（Nested Chords）**。
- **严格不可冗余解校验（`pruneRedundantMoves`）**：逆序回放并剔除一切可跳过步骤，确保剩余每一步都是必要步骤且 `solutionMoves.length >= minMoves`。
- **单步不可清零证明（`canClearInSingleDrag` + `minVertexCoverSize`）**：所有第 4–36 关、Boss、限步、限时、每日挑战均满足交叉图最小点覆盖 `VC >= 2`（图论上证明移动任意单根绳绝不可能清空其余绳对的交叉）且穷举单步物理搜索返回 `false`。

---

## 3. 新玩法模式、显眼入口与趣味反馈层

顶部常驻 6 格**模式切换条（Mode Ribbon）**，一触直达；所有模式进度持久化至 `localStorage`，且星数统一汇入跨模式星数池解锁 6 套 8 色配色与 10 枚成就徽章：

| 模式 | 入口标识 | 核心规则与计分 |
|---|---|---|
| **🪢 经典解结** | `mode-tab-classic` | 36 关 6 章节（2→8 绳、2→42 交叉、1→15+ 最少步数）；无提示 3★ / 用提示封顶 2★；每关新增机制 ≤ 1 |
| **🎯 限步精算** | `mode-tab-par_challenge` | 8 道精选高密度题，步数上限严格设为 `parMoves + 2`（含拉紧 +1 罚步），仅 1 次提示；按步数评 S 金勋(3★) / A 银勋(2★) / B 铜勋(1★)，超步立即判负 |
| **⏱️ 限时冲刺** | `mode-tab-time_rush` | 90 秒连续解线街机跑分（支持 `?mode=time_rush&time=N`）；解交叉按连击倍率 `×1..×5` 计分，破局加时 `+12s`，拉紧死结扣 `-3s`，归零弹出结算卡并记录历史最高分 |
| **👑 Boss 缠团** | `mode-tab-boss` | 6 大多绳多钉嵌套终极线团（6–8 绳、24–42 交叉）；专属 Boss 缠绕度 HP 条，在 50%/20% 交叉触发阶段 II/III 破防演出（和弦+浮字），击破赢取 Boss 奖杯与 3★ |
| **🌿 禅意慢解** | `mode-tab-zen` | 无限步数、无计时、零拉紧罚步、提示免费；支持「轻柔 3 绳 / 沉浸 5 绳 / 冥想 6 绳」三档切换，每 2 局贡献 +1★ 解锁配色 |
| **📅 每日挑战** | `mode-tab-daily` | 本地日期 `YYYY-MM-DD` 离线确定性唯一种子 + 连续打卡天数 `dailyStreak` |

### 趣味性与触感反馈层（100% 程序化，零外链）
- **Web Audio 分层音效（`web/src/audio.js`）**：耳机线/毛线差异化抓线音、随剩余交叉数与连击数双维度升调的拨弦音、3+ 连击泛音钟声、拉紧绳索摩擦吱呀音、Boss 破防低音和弦、限时最后 10 秒滴答、成就/Boss 胜利 fanfare。
- **视觉反馈（`web/src/renderer.js`）**：立体接触阴影桥梁、彩色解交叉粒子、浮字战报（`-2 交叉!` / `⚡ 连击 x3!` / `拉紧! +1罚步`）、死结红圈脉冲与棋盘微震、Boss 双倍礼花。
- **10 枚成就徽章（`web/src/constants.js`）**：初解一结、慧眼识结（无提示 3★）、丝滑连解（4 连击）、五连不败、精算金勋、疾风解手（限时 500 分）、初破缠团、缠团终结者、心如止水、化险为夷（死结逃生）。

---

## 4. 新 36 关完整参数与实测验证表

下表包含生成器实际产出并经 `npm test` 物理回放验证的**不可冗余解步数（`sol`）**、**最小点覆盖（`VC`）**与**交替编织绳对数（`alt`）**：

| 关 | 章 | 关卡名 | 绳数 | 交叉 | 新增机制 | 下限 `minMoves` | 实测必要步 `sol` | 步数上限 | 钉/中段/锚定/嵌套 | 最小点覆盖 `VC` | 交替编织对 `alt` | 单步可清零 |
|---:|---|---|---:|---:|---|---:|---:|---:|---|---:|---:|---|
| 1 | 1 | 第一缕线 | 2 | 2 | `tutorial_drag` | 1 | 1 | 无 | 0/0/0/否 | 1 | 0 | 教学(1步) |
| 2 | 1 | 双向解扣 | 2 | 4 | 无 | 2 | 2 | 无 | 0/0/0/否 | 1 | 0 | 教学(2步) |
| 3 | 1 | 双环相扣 | 2 | 4 | 无 | 2 | 2 | 无 | 0/0/0/否 | 1 | 1 | 教学(2步) |
| 4 | 1 | 三线初结 | 3 | 6 | `multi_rope` | 3 | 5 | 无 | 0/0/0/否 | 2 | 3 | **否** |
| 5 | 1 | 三角互锁 | 3 | 8 | 无 | 4 | 5 | 无 | 0/0/0/否 | 2 | 3 | **否** |
| 6 | 1 | 初章死结 | 3 | 10 | 无 | 4 | 5 | 无 | 0/0/0/否 | 2 | 3 | **否** |
| 7 | 2 | 绕柱而行 | 3 | 10 | `peg` | 5 | 5 | 无 | 1/0/0/否 | 2 | 3 | **否** |
| 8 | 2 | 四线围钉 | 4 | 12 | 无 | 5 | 6 | 无 | 1/0/0/否 | 3 | 5 | **否** |
| 9 | 2 | 双钉门扉 | 4 | 12 | 无 | 5 | 5 | 无 | 2/0/0/否 | 3 | 4 | **否** |
| 10 | 2 | 穿廊解结 | 4 | 14 | 无 | 6 | 6 | 无 | 2/0/0/否 | 2 | 4 | **否** |
| 11 | 2 | 回旋绕柱 | 4 | 16 | 无 | 6 | 6 | 无 | 2/0/0/否 | 3 | 5 | **否** |
| 12 | 2 | 三钉困阵 | 5 | 16 | 无 | 7 | 7 | 无 | 3/0/0/否 | 3 | 6 | **否** |
| 13 | 3 | 精准起步 | 5 | 16 | `move_limit` | 7 | 7 | 16 | 2/0/0/否 | 3 | 6 | **否** |
| 14 | 3 | 五线经纬 | 5 | 18 | 无 | 8 | 8 | 17 | 2/0/0/否 | 3 | 6 | **否** |
| 15 | 3 | 节制牵引 | 5 | 18 | 无 | 8 | 8 | 17 | 2/0/0/否 | 3 | 6 | **否** |
| 16 | 3 | 三钉交织 | 5 | 20 | 无 | 8 | 8 | 18 | 3/0/0/否 | 3 | 5 | **否** |
| 17 | 3 | 步步为营 | 5 | 20 | 无 | 9 | 9 | 19 | 3/0/0/否 | 3 | 7 | **否** |
| 18 | 3 | 精算终局 | 5 | 22 | 无 | 9 | 9 | 19 | 3/0/0/否 | 3 | 6 | **否** |
| 19 | 4 | 握持中枢 | 6 | 22 | `mid_grip` | 9 | 10 | 19 | 2/1/0/否 | 4 | 8 | **否** |
| 20 | 4 | 双袖十步 | 6 | 24 | 无 | 10 | 14 | 20 | 2/1/0/否 | 4 | 5 | **否** |
| 21 | 4 | 窄道回旋 | 6 | 24 | 无 | 10 | 10 | 20 | 3/2/0/否 | 4 | 7 | **否** |
| 22 | 4 | 六线华章 | 6 | 26 | 无 | 10 | 10 | 21 | 3/2/0/否 | 3 | 9 | **否** |
| 23 | 4 | 织梭穿针 | 6 | 26 | 无 | 11 | 11 | 22 | 3/2/0/否 | 3 | 5 | **否** |
| 24 | 4 | 牵引大师 | 6 | 28 | 无 | 11 | 12 | 22 | 3/3/0/否 | 4 | 6 | **否** |
| 25 | 5 | 铁索横江 | 7 | 28 | `locked_rope` | 11 | 11 | 22 | 2/1/1/否 | 4 | 11 | **否** |
| 26 | 5 | 绕锚解结 | 7 | 30 | 无 | 11 | 14 | 23 | 2/2/1/否 | 4 | 11 | **否** |
| 27 | 5 | 七弦初鸣 | 7 | 30 | 无 | 11 | 11 | 24 | 2/2/1/否 | 4 | 10 | **否** |
| 28 | 5 | 铜钉封喉 | 7 | 32 | 无 | 12 | 12 | 24 | 3/2/1/否 | 4 | 9 | **否** |
| 29 | 5 | 千丝万缕 | 8 | 32 | 无 | 12 | 13 | 25 | 2/2/1/否 | 5 | 12 | **否** |
| 30 | 5 | 铁索终试 | 8 | 34 | 无 | 12 | 12 | 25 | 3/2/1/否 | 5 | 11 | **否** |
| 31 | 6 | 套弦迷宫 | 8 | 34 | `nested_weave` | 13 | 22 | 26 | 3/2/1/是 | 5 | 7 | **否** |
| 32 | 6 | 内外双扣 | 8 | 36 | 无 | 13 | 19 | 27 | 3/2/1/是 | 5 | 7 | **否** |
| 33 | 6 | 四钉锁巢 | 8 | 36 | 无 | 13 | 18 | 27 | 4/2/1/是 | 5 | 8 | **否** |
| 34 | 6 | 八线乱麻 | 8 | 38 | 无 | 14 | 20 | 28 | 4/2/1/是 | 5 | 11 | **否** |
| 35 | 6 | 九转回结 | 8 | 40 | 无 | 14 | 16 | 29 | 4/3/1/是 | 5 | 8 | **否** |
| 36 | 6 | 宗师终结 | 8 | 42 | 无 | 15 | 21 | 30 | 4/3/1/是 | 5 | 7 | **否** |

---

## 5. 验收真实输出

### 5.1 单元测试（`cd web && npm test`）

```text
> untangle-web@1.0.0 test
> node --test test/*.test.js

✔ segmentsIntersect: proper X crossing (0.439208ms)
✔ segmentsIntersect: parallel disjoint segments return null (0.084875ms)
✔ segmentsIntersect: collinear overlapping segments return collinear hit (0.050291ms)
✔ segmentsIntersect: collinear disjoint segments return null (0.03125ms)
✔ segmentsIntersect: collinear touching at single shared endpoint (0.038416ms)
✔ segmentsIntersect: T-junction (endpoint touching interior of other segment) (0.0385ms)
✔ segmentsIntersect: shared corner vertex (L-shape) (0.074333ms)
✔ segmentsIntersect: zero-length degenerate segment on interior vs outside (0.053792ms)
✔ findCrossings: passing exactly through an interior vertex of another rope counts as 1 crossing, not 2 (0.320458ms)
✔ findCrossings: same-rope self-intersection is NOT counted (DESIGN-web.md §1.3) (0.201417ms)
✔ over/under weave data structure supports alternating over/under on the same rope pair (1.1765ms)
✔ buildOverPassPlan & computeRopeBaseDrawOrder enforce deterministic occlusion draw order (0.462417ms)
✔ minVertexCoverSize identifies single-drag impossible triangle tangles (VC >= 2) (0.084167ms)
✔ total levels >= 30 and chapters cover all 36 levels cleanly (0.357542ms)
✔ Level 1 tutorial hard constraints & Levels 1-3 penalty-free rule (SPEC §2) (5.6365ms)
✔ minMoves lower bounds: L4+ >= 3, L10+ >= 6, L20+ >= 10 (0.109875ms)
✔ difficulty metrics are monotonically non-decreasing across all 36 levels (0.064583ms)
✔ each level introduces at most 1 new mechanic relative to previous level (0.157334ms)
✔ all 36 levels: exact crossings, physics-proven solvable, minMoves verified, L4+ impossible in 1 drag, alternating over/under weave (16080.966792ms)
✔ all Boss stages, Par Challenge stages, Time Rush stages & Zen tiers are solvable and non-single-drag (4295.227708ms)
✔ Daily Challenge seed determinism (same date = identical level, different date = different seed) and solvability (1493.601291ms)
✔ performance budget: heaviest level (L36, 8 ropes, 42 crossings) drag + crossing + over-pass plan stays well within 16.67ms 60fps budget (3.944709ms)
✔ Hint economy: formal levels enforce charge limit, cooldown, and 2-star cap; tutorial & Zen are free (35.17675ms)
✔ Par Challenge rules: S/A/B medal scoring, tightening move penalty, and out-of-moves failure (12.139417ms)
✔ Timed Rush rules: combo score multiplier, clear +12s time bonus, tightening -3s penalty & timeout fail (8.183667ms)
✔ Boss mode rules: multi-phase HP transitions (50% -> Phase 2, 20% -> Phase 3) & victory scoring (253.63175ms)
✔ Zen mode rules: strictly zero step penalty and zero failure even on many moves/tightenings (30.807375ms)
✔ hit radius satisfies >= 5% viewport width constraint (0.30125ms)
✔ drag stability: extreme drag does not tear, teleport, or move pinned endpoints (6.390167ms)
✔ release behavior: rope stays in place after release with gentle settle (no spring-back) (1.232667ms)
✔ obstacle pegs: dragged rope cannot penetrate peg center (3.30925ms)
✔ hitTestRopes respects locked ropes, midGrip constraints, and prefers higher-z top rope (0.330084ms)
✔ over/under pinning resistance slows buried cords while free top cords move at full mobility (1.806708ms)
✔ knot tightening & dead-knot penalty: pulling wrong direction cinches ropes, adds +1 move penalty & UI feedback (2.078042ms)
✔ save persistence round-trip via storage adapter (6.245958ms)
✔ 3-star rating scales with moves, time, and hint penalty cap (20.23275ms)
✔ cross-mode progress (Par, Boss, Zen, Time Rush) pools stars to unlock skins & grants achievements (0.422041ms)
✔ retry/fail penalty does NOT reset streak on Levels 1-3, DOES reset on Level 4+ (2.119125ms)
✔ Daily Challenge completion tracks consecutive daily streak (1354.151458ms)
✔ theme & unlocked palette preferences persist, locked palettes rejected (0.113875ms)
ℹ tests 40
ℹ suites 0
ℹ pass 40
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 21919.514333
```

### 5.2 Playwright E2E（真实 Chromium 390×844 竖屏，`--repeat-each=3`）

命令：
```bash
cd web && CI=1 ./node_modules/.bin/playwright test --config=playwright.config.mjs --repeat-each=3 --reporter=list
```

真实输出：
```text
Running 18 tests using 1 worker

  ✓   1 e2e/untangle.spec.mjs › Level 1 tutorial real drag untangles to 0 crossings, enters win state, and advances to Level 2 (892ms)
  ✓   2 e2e/untangle.spec.mjs › Formal Level 4 single drag does NOT clear level, renders over/under bridges, and enforces costed hint (446ms)
  ✓   3 e2e/untangle.spec.mjs › ?level=N jumps directly and Restart completes in < 300ms with zero confirmation dialogs (665ms)
  ✓   4 e2e/untangle.spec.mjs › Multi-mode ribbon entries (Boss, Zen, Daily, Theme toggle) are visible and playable (952ms)
  ✓   5 e2e/untangle.spec.mjs › Par Challenge move-limit enforcement triggers fail overlay when moves run out (1.4s)
  ✓   6 e2e/untangle.spec.mjs › Timed Rush countdown enforcement triggers timeout fail overlay with score summary (3.5s)
  ✓   7 e2e/untangle.spec.mjs › Level 1 tutorial real drag untangles to 0 crossings, enters win state, and advances to Level 2 (890ms)
  ✓   8 e2e/untangle.spec.mjs › Formal Level 4 single drag does NOT clear level, renders over/under bridges, and enforces costed hint (458ms)
  ✓   9 e2e/untangle.spec.mjs › ?level=N jumps directly and Restart completes in < 300ms with zero confirmation dialogs (707ms)
  ✓  10 e2e/untangle.spec.mjs › Multi-mode ribbon entries (Boss, Zen, Daily, Theme toggle) are visible and playable (903ms)
  ✓  11 e2e/untangle.spec.mjs › Par Challenge move-limit enforcement triggers fail overlay when moves run out (1.2s)
  ✓  12 e2e/untangle.spec.mjs › Timed Rush countdown enforcement triggers timeout fail overlay with score summary (3.4s)
  ✓  13 e2e/untangle.spec.mjs › Level 1 tutorial real drag untangles to 0 crossings, enters win state, and advances to Level 2 (885ms)
  ✓  14 e2e/untangle.spec.mjs › Formal Level 4 single drag does NOT clear level, renders over/under bridges, and enforces costed hint (436ms)
  ✓  15 e2e/untangle.spec.mjs › ?level=N jumps directly and Restart completes in < 300ms with zero confirmation dialogs (682ms)
  ✓  16 e2e/untangle.spec.mjs › Multi-mode ribbon entries (Boss, Zen, Daily, Theme toggle) are visible and playable (902ms)
  ✓  17 e2e/untangle.spec.mjs › Par Challenge move-limit enforcement triggers fail overlay when moves run out (1.3s)
  ✓  18 e2e/untangle.spec.mjs › Timed Rush countdown enforcement triggers timeout fail overlay with score summary (3.4s)
  18 passed (24.2s)
```

### 5.3 零外链检查

命令：
```bash
grep -rn --exclude-dir=node_modules 'https\?://' web --include='*.js' --include='*.html' --include='*.css' || echo "ZERO_MATCHES_OK"
```

真实输出：
```text
ZERO_MATCHES_OK
```

---

## 6. 已知遗留与后续建议

1. **高阶关卡首次冷生成耗时优化**：目前 L1–L24 与 L31–L36 单关生成均在 `10–600ms`，少数 7–8 绳锚定关（如 L25–L30）在首次冷生成时需 `0.5–1.2s`（已做过关后异步预热 + 内存缓存，切换下一关与重开均 `< 20ms`）；后续可将全部 36 关 + 6 Boss 预烘焙为紧凑静态种子快照 JSON，实现全关卡冷启动 `< 5ms`。
2. **线上真机与弱网回归**：合并至 `main` 并部署到 `openfolio.uk/untangle/`（端口 3043）后，建议在 iOS Safari / Android Chrome 390×844 真机上实测 8 绳嵌套关（L31–36）的触控阻滞手感与过桥接触阴影清晰度。
3. **跨端同步到 `douyin/`**：本轮严格未修改 `douyin/`；待网页版第二轮体验确认后，可将 `over/under` 立体过桥渲染、拉紧死结规则及多模式规则按 `douyin/` 架构同步移植。
