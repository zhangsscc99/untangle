# 解线 Untangle — 缠绕玩法多样性与决策深度交付报告（lane/variety · 第七轮）

- **分支**：`lane/variety`（基于 `origin/main = 3dcc8e6`，未 push，未触碰 `douyin/` 与 `docs/SPEC.md`）
- **核心目标**：
  1. 打破「只按层序从最上面往下抽（LIFO）」的单一逻辑，引入 **5 大决策多样性**（非 LIFO 菱形牵连依赖、线头被埋、互相牵连 choke、多种真实动作 `pull_end` / `pull_bight` / `thread_back`、多种机器可验证目标 `clear_all` / `rescue_strand` / `clear_color` / `no_cinch`）。
  2. 引入 **6 大真实可区分的新缠绕类型**（拧麻花 `twist`、活结套扣 `hitch`、穿环回穿 `thread`、绕多桩八字 `peg_fig8`、旋转线球 `spiral_ball`、三股辫织 `braid`；连同基础 `coil`/`cross_strap`/`slip_loop` 共 9 种缠型），每类均具备独立交互规则、卡点原因、解法序与一眼可辨的视觉语言。
  3. **每关都有独有新意**：36 关全部配置非空 `newTwist`，相邻关卡零重复，共 **29 种不同 twist**（要求 ≥ 20），且每一种 twist 均有真实规则逻辑与行为单元测试，零“换皮/纯文案”。
  4. 完整保留既有规则与 `lane/depthvis` 压叠视觉品质（L1/L12 像素回归断言与 5 色马卡龙验证全绿，被压层卡点、外层 -1 总长守恒、逐层清完过关不变）。
- **验收摘要**：
  - `cd web && npm test`：**51/51 全绿**（耗时 `261.0 ms`）。
  - Playwright E2E（真实 Chromium `390×844` 竖屏，`--repeat-each=3`）：**39/39 全绿**（13 项 × 3 轮，耗时 `1.5 m`），覆盖 `Yarn depth` 压叠回归、L1 教学、L4/L8 失败复活、多模式，以及 **拧麻花（L3）、活结弯环（L7）、穿环回穿（L13）、菱形非 LIFO 陷阱（L6）与旋转线球（L25）** 真实鼠标拖拽解法与错误操作拦截。
  - 零外链检查：`ZERO_MATCHES_OK`；`douyin/` 变更数：**0**。

---

## 1. 缠绕类型总表（6 大新缠型 + 基础缠型）

| 缠绕类型 | 代码 ID | 交互与决策规则 | 正确解法 | 错误操作与卡点原因 | 关卡分布（主线 + 多模式） | 视觉语言（一眼区分） |
|---|---|---|---|---|---|---|
| **拧麻花** | `twist` | 两股线绞合成双螺旋，单股连抽会越拧越紧 | 两股交替向相反外侧抽（A → B → A / B → A → B → A） | 连抽同一股且搭档股未清 → 触发 `twist_tighten` + 收紧罚 | L3, L5, L29, L36；Boss 1,6；Par 2,8；Zen 轻柔；每日/冲刺 | 双股正弦反相双螺旋绞合曲线 + 居中 `⇄` 交替标记 |
| **活结套扣** | `hitch` | `hitch_collar` 套扣勒住（choke）高序线；顺序反转（**非 LIFO**） | **抽中段弯环 (`pull_bight`)**：捏住凸出的 U 形弯环耳往外抽弹开套扣，释放被勒线 | 先抽被勒线 → `choke_snag`；拉活结常规线尾 → `hitch_tighten`（越拉越死） | L7–L11, L17, L24, L33, L36；Boss 2,6；Par 3,8；每日/冲刺 | 三道紧箍平行套扣环 + 侧边凸出青白色空心圆环弯环耳 + 箭头 |
| **穿环回穿** | `thread` | `thread_pass` 穿过高序 `thread_ring` 洞口；顺序反转（**非 LIFO**） | **反向穿回环口 (`thread_back`)**：将穿环线头反向拖回/穿过洞口脱环，再抽外环 | 先抽外环 → `thread_jam`（环内有穿线）；往外硬拉穿环线 → `wrong_action_thread` | L13–L18, L30, L36；Boss 3,5,6；Par 4,8；Zen 沉浸；每日/冲刺 | 深色镂空圆环洞口 + 穿入/穿出压叠 + 动效虚线回穿指引箭头 |
| **绕多桩八字** | `peg_fig8` | 围绕 2 枚或 3 枚固定木/铜桩做八字/蛇形缠绕 | 按绕桩交错层序顺切线/开放侧退绕，避开木桩卡口 | 硬拉被压绕桩层或违背单侧/切线方向 → 在木桩交点硬卡收紧 | L19–L24；Boss 4；Par 5；每日/冲刺 | 2–3 枚带阴影与高光顶帽的立体木/铜桩 + 贴桩八字绕圈 |
| **旋转线球** | `spiral_ball` | 同心螺旋多层缠于可旋转球核；抽外层驱动球核实时转动 | 顺切向拉动外层螺旋，带动 `coreSpinAngle` 与内层同步转动暴露新口 | 逆向/被埋硬扯卡死；二段厚圈需两次拉足 | L25–L30；Boss 5；Par 6；Zen 冥想；每日/冲刺 | 带旋转经纬缝线与轴心的可转动毛线球核 + 同心螺旋线实时旋转动画 |
| **三股辫织** | `braid` | 三股斜向编织麻花辫，高序中央锁芯被左右两股共锁（**非 LIFO**） | 先解左右两侧编股，最后抽出中央锁芯 | 先抽中央锁芯 → `braid_jam` 死锁收紧 | L31–L36；Boss 6；Par 7,8；每日 | 顶部缝线束扣 + 三股经典交错正弦麻花辫 |
| **基础绕圈 / 跨压 / 套环** | `coil` / `cross_strap` / `slip_loop` | 经典外压内逐层剥离（L1 教学与 L12 零收紧严苛关，完整保留 `depthvis` 构图） | 从最外层逐层抽线头退绕 | 硬拉被压层 → `snagged` / `snag_cinch` | L1, L2, L4, L6, L12；Par 1；冲刺 #1 | 同心叠圈 / 对角跨带 / 套环领口（完整保留 `depthvis` 双接触边与投射阴影） |

---

## 2. 决策多样性（打破单一 LIFO 抽顶层）与 29 种每关新意（`newTwist`）

### 2.1 五大决策多样性支柱
1. **不总是 LIFO 与菱形牵连依赖（22/36 关为非 LIFO）**：
   - `solutionOrder` 显式不等于层序逆序 `[L-1, ..., 0]` 的关卡共 **22 关**（要求 ≥ 3 关）。
   - **菱形牵连（`diamond_choke`：L6, L24, L34）**：两根线头同时亮起且无静态压叠，但外层与内层间有可见橙红牵连虚环；先抽外层会触发 `choke_trap_triggered`（受罚并动态勒紧内层 `victim.chokedTight = true, victim.requiresTwoPulls = true`），先抽内层再抽外层则零惩罚丝滑通关。
2. **线头可能被埋（`buried_end`：L5, L23, L13, L25, L36 等）**：
   - 被埋线头绘制在覆盖层之下、缩小变暗且**无白色发光握环**；`hitTestFreeEnds` 拒绝抓取，`hitTestInteractables` 返回 `buried_end` 并高亮提示覆盖它的上层；抽走覆盖层后线头自动弹出点亮。
3. **互相牵连（Choke）**：
   - 包括活结静态勒锁（低序 `hitch_collar` 勒死高序 `victim`）与菱形动态牵连（抽 A 实时改变 B 的收紧态与抗拉段数）。
4. **多种真实手势动作（3 种真实拖拽动作）**：
   - `pull_end`：捏线头往外抽（含单侧限制与切线限制）；
   - `pull_bight`：捏住活结凸出的**中段弯环耳**往外抽（L7–L11, L17, L24, L33, L36）；
   - `thread_back`：捏住穿环线头**反向拖回/穿过洞口**（L13–L18, L30, L36）。
5. **多种机器可验证目标（4 种关卡目标）**：
   - `clear_all`：抽清全部缠层（保持严格 `remainingLayers === 0` 守卫）；
   - `rescue_strand`（L10, L28）：只救出带金色 `★` 标记的深埋目标线即刻过关（允许保留无关干扰层）；
   - `clear_color`（L18）：优先清完指定色线即过关，未解完前触碰警戒虚环色直接触发 `forbidden_color` 罚；
   - `no_cinch`（L12, L35）：零收紧严苛挑战，触发任意一次卡点收紧即以 `failReason: 'cinch_violated'` 判负。

### 2.2 29 种 `newTwist` 分布（36 关全非空、相邻零重复、均有行为断言）
`first_pull`、`cross_weave`、`twist_helix`、`move_budget`、`buried_end`、`diamond_choke`、`hitch_bight`、`countdown_rush`、`decoy_end`（回折假线头）、`rescue_target`、`choke_chain`、`zero_cinch_strict`、`thread_eyelet`、`reverse_lock`、`nested_rings`、`side_pull_right`、`thread_then_pull`、`color_priority`、`peg_figure8`、`tri_peg_weave`、`side_pull_left`、`tangent_pull`、`mutual_cinch`、`spiral_spin`、`double_pull_heavy`（二段重抽厚圈，第一次抽松 45% 且总长严格守恒）、`twin_release`（束环一抽双解）、`three_braid`、`twin_core_bridge`、`grand_medley`（全缠型宗师大考：同关融合麻花+穿环+活结弯环+三股辫+埋头）。

---

## 3. 非 LIFO 反向构造生成法与 100% 可解重证（`web/src/levels.js` & `web/src/unwind.js`）

1. **基底反向缠绕 + 专项缠型母题注入**：
   - 先按 `order = 0..L-1` 自内向外构建基础缠层，随后按关卡 `tangleType` 与 `newTwist` 注入双螺旋麻花块、三股辫组、穿环（`thread_pass` + `thread_ring`）、活结套扣（`hitch_collar` + `victim`）、菱形牵连陷阱（`chokeTraps`）、束环联解（`bundle_tie`）、二段重抽、埋头与假头。
   - **非 LIFO 无环保证（`ensureNonLifoSafePair` + `noPinPairs`）**：凡建立 `U`（低序）先于 `V`（高序）的逆序依赖边（如 `thread_pass → thread_ring`、`hitch_collar → victim`、`braid side → center`、`diamond victim → trigger`），均从几何求交压叠集合中剔除 `V → U` 反向压边与埋边，确保总依赖图严格无环（DAG）。
2. **真实物理求解与全量重证**：
   - 构造完成后由 `computeExactSolutionSteps()` 在克隆棋盘上调用真实拖拽引擎（`beginPull` / `updatePull` / `endPull`）求出精确多动作解序列 `solutionSteps` 与 `solutionOrder`。
   - 每次验收通过 `verifyLevelSolvableByPulling()` 按真实步长重放全部步骤，逐帧校验：目标层未卡死、缠层数按预期递减、任意时刻 `|coiledLength + freeLength - totalLength| < 1e-4` 严格守恒，且单关冷生成耗时仅 **0.69–3.99 ms**。

---

## 4. 全 36 关实测关卡表（难度严格单调、每关新机制 ≤ 1、每关 `newTwist` 不重样）

股数（`2 → 8`）、缠层数（`2 → 24`）与最少步数 `minMoves`（`2 → 24`）全 36 关严格单调不降；共 **22 关非 LIFO**、**29 种不同 `newTwist`**、**100% 真实物理可解重证**：

| 关 | 章 | 关卡名 | 缠型 | 股数 | 缠层 | 最少步 | 新增机制 | `newTwist`（本关新意） | 目标 | 解法动作 | 解序 | 步限 | 限时 | 可解重证 | 冷加载 |
|---:|---|---|---|---:|---:|---:|---|---|---|---|---|---:|---:|---|---:|
| 1 | Ch1 | 第一缕线 | 绕圈 | 2 | 2 | 2 | `pull_end` | `first_pull` (初抽外层) | clear_all | pull_end | LIFO | 无 | 无 | ✓ 2步 | 3.15ms |
| 2 | Ch1 | 三线跨压 | 跨压 | 3 | 4 | 4 | `cross_strap` | `cross_weave` (三股跨压) | clear_all | pull_end | LIFO | 无 | 无 | ✓ 4步 | 1.58ms |
| 3 | Ch1 | 耳机麻花 | 麻花 | 3 | 5 | 5 | `twist` | `twist_helix` (双股拧麻花) | clear_all | pull_end | LIFO | 无 | 无 | ✓ 5步 | 2.00ms |
| 4 | Ch1 | 步数初试 | 跨压 | 3 | 6 | 6 | `move_limit` | `move_budget` (步数精算) | clear_all | pull_end | LIFO | 10 | 无 | ✓ 6步 | 0.91ms |
| 5 | Ch1 | 埋头寻踪 | 麻花 | 3 | 6 | 6 | 无 | `buried_end` (被埋线头) | clear_all | pull_end | LIFO | 10 | 无 | ✓ 6步 | 1.03ms |
| 6 | Ch1 | 菱形暗扣 | 跨压 | 4 | 7 | 7 | 无 | `diamond_choke` (菱形牵连陷阱) | clear_all | pull_end | **非LIFO** | 12 | 无 | ✓ 7步 | 0.69ms |
| 7 | Ch2 | 活结初现 | 活结 | 4 | 8 | 8 | `hitch` | `hitch_bight` (活结抽弯环) | clear_all | pull_bight+pull_end | **非LIFO** | 13 | 无 | ✓ 8步 | 1.37ms |
| 8 | Ch2 | 分秒必抽 | 活结 | 4 | 8 | 8 | `time_limit` | `countdown_rush` (限时解扣) | clear_all | pull_bight+pull_end | **非LIFO** | 13 | 70s | ✓ 8步 | 0.80ms |
| 9 | Ch2 | 假头迷局 | 活结 | 4 | 9 | 9 | 无 | `decoy_end` (回折假线头) | clear_all | pull_bight+pull_end | **非LIFO** | 14 | 75s | ✓ 9步 | 0.72ms |
| 10 | Ch2 | 营救星线 | 活结 | 4 | 10 | 9 | 无 | `rescue_target` (营救星标线) | rescue_strand | pull_bight+pull_end | **非LIFO** | 14 | 75s | ✓ 9步 | 0.96ms |
| 11 | Ch2 | 连环勒扣 | 活结 | 5 | 10 | 10 | 无 | `choke_chain` (连环套扣链) | clear_all | pull_bight+pull_end | **非LIFO** | 15 | 80s | ✓ 10步 | 0.85ms |
| 12 | Ch2 | 五色花团 | 套环 | 5 | 11 | 11 | 无 | `zero_cinch_strict` (零收紧严苛) | no_cinch | pull_end | LIFO | 17 | 85s | ✓ 11步 | 0.95ms |
| 13 | Ch3 | 穿环初结 | 穿环 | 5 | 12 | 12 | `thread` | `thread_eyelet` (穿环反向回穿) | clear_all | thread_back+pull_end | **非LIFO** | 18 | 85s | ✓ 12步 | 1.19ms |
| 14 | Ch3 | 内层反锁 | 穿环 | 5 | 12 | 12 | 无 | `reverse_lock` (内层反锁外环) | clear_all | thread_back+pull_end | **非LIFO** | 18 | 85s | ✓ 12步 | 0.98ms |
| 15 | Ch3 | 环中套环 | 穿环 | 5 | 13 | 13 | 无 | `nested_rings` (环中套环) | clear_all | thread_back+pull_end | **非LIFO** | 19 | 90s | ✓ 13步 | 1.15ms |
| 16 | Ch3 | 右侧出线 | 穿环 | 5 | 13 | 13 | 无 | `side_pull_right` (右侧单向出线) | clear_all | thread_back+pull_end | **非LIFO** | 19 | 90s | ✓ 13步 | 1.39ms |
| 17 | Ch3 | 先穿后抽 | 穿环 | 5 | 14 | 14 | 无 | `thread_then_pull` (先穿环再抽弯环) | clear_all | thread_back+pull_bight+pull_end | **非LIFO** | 20 | 90s | ✓ 14步 | 1.18ms |
| 18 | Ch3 | 禁色穿环 | 穿环 | 5 | 15 | 14 | 无 | `color_priority` (指定色优先禁碰) | clear_color | thread_back+pull_end | **非LIFO** | 20 | 90s | ✓ 14步 | 1.34ms |
| 19 | Ch4 | 双桩八字 | 八字桩 | 6 | 15 | 15 | `peg_fig8` | `peg_figure8` (双桩八字缠) | clear_all | pull_end | LIFO | 21 | 95s | ✓ 15步 | 1.77ms |
| 20 | Ch4 | 三桩蛇绕 | 八字桩 | 6 | 15 | 15 | 无 | `tri_peg_weave` (三桩蛇形织) | clear_all | pull_end | LIFO | 21 | 95s | ✓ 15步 | 1.28ms |
| 21 | Ch4 | 左侧顺抽 | 八字桩 | 6 | 16 | 16 | 无 | `side_pull_left` (左侧单向出线) | clear_all | pull_end | LIFO | 22 | 95s | ✓ 16步 | 1.48ms |
| 22 | Ch4 | 切线绕桩 | 八字桩 | 6 | 16 | 16 | 无 | `tangent_pull` (环口切线顺抽) | clear_all | pull_end | LIFO | 22 | 100s | ✓ 16步 | 1.38ms |
| 23 | Ch4 | 桩后埋头 | 八字桩 | 6 | 17 | 17 | 无 | `buried_end` (被埋线头) | clear_all | pull_end | LIFO | 23 | 100s | ✓ 17步 | 1.48ms |
| 24 | Ch4 | 双向互勒 | 八字桩 | 6 | 17 | 17 | 无 | `mutual_cinch` (双向互勒拆解) | clear_all | pull_bight+pull_end | **非LIFO** | 23 | 100s | ✓ 17步 | 1.50ms |
| 25 | Ch5 | 旋转线球 | 旋球 | 7 | 18 | 18 | `spiral_ball` | `spiral_spin` (旋球切向退绕) | clear_all | pull_end | LIFO | 24 | 105s | ✓ 18步 | 2.46ms |
| 26 | Ch5 | 二段厚圈 | 旋球 | 7 | 18 | 19 | 无 | `double_pull_heavy` (二段重抽厚圈) | clear_all | pull_end | LIFO | 25 | 105s | ✓ 19步 | 2.70ms |
| 27 | Ch5 | 束环联解 | 旋球 | 7 | 20 | 19 | 无 | `twin_release` (束环双股联解) | clear_all | pull_end | **非LIFO** | 25 | 110s | ✓ 19步 | 2.66ms |
| 28 | Ch5 | 旋球营救 | 旋球 | 7 | 20 | 19 | 无 | `rescue_target` (营救星标线) | rescue_strand | pull_end | **非LIFO** | 26 | 110s | ✓ 19步 | 2.80ms |
| 29 | Ch5 | 旋球麻花 | 旋球 | 8 | 20 | 20 | 无 | `twist_helix` (双股拧麻花) | clear_all | pull_end | LIFO | 26 | 110s | ✓ 20步 | 3.18ms |
| 30 | Ch5 | 旋球穿环 | 旋球 | 8 | 20 | 20 | 无 | `thread_eyelet` (穿环反向回穿) | clear_all | thread_back+pull_end | **非LIFO** | 26 | 115s | ✓ 20步 | 2.99ms |
| 31 | Ch6 | 三股辫织 | 辫织 | 8 | 21 | 21 | `braid` | `three_braid` (三股麻花辫) | clear_all | pull_end | **非LIFO** | 27 | 115s | ✓ 21步 | 3.36ms |
| 32 | Ch6 | 双团跨桥 | 辫织 | 8 | 21 | 21 | 无 | `twin_core_bridge` (双团跨桥编织) | clear_all | pull_end | **非LIFO** | 27 | 115s | ✓ 21步 | 2.98ms |
| 33 | Ch6 | 辫中活结 | 辫织 | 8 | 22 | 22 | 无 | `hitch_bight` (活结抽弯环) | clear_all | pull_end+pull_bight | **非LIFO** | 28 | 120s | ✓ 22步 | 3.23ms |
| 34 | Ch6 | 菱形辫锁 | 辫织 | 8 | 22 | 22 | 无 | `diamond_choke` (菱形牵连陷阱) | clear_all | pull_end | **非LIFO** | 28 | 120s | ✓ 22步 | 3.35ms |
| 35 | Ch6 | 零错密辫 | 辫织 | 8 | 23 | 23 | 无 | `zero_cinch_strict` (零收紧严苛) | no_cinch | pull_end | **非LIFO** | 29 | 120s | ✓ 23步 | 3.50ms |
| 36 | Ch6 | 宗师大团 | 辫织 | 8 | 24 | 24 | 无 | `grand_medley` (全缠型宗师考) | clear_all | pull_end+thread_back+pull_bight | **非LIFO** | 30 | 125s | ✓ 24步 | 3.99ms |

同时 6 关 Boss、8 关限步精抽、限时冲刺、禅意慢抽 3 档、每日一团均已接入 6 大新缠型并通过 100% 可解重证。

---

## 5. 真实测试与验收输出

### 5.1 单元测试（`cd web && npm test`）

```text
> untangle-web@1.0.0 test
> node --test test/*.test.js

✔ segmentsIntersect: proper X crossing (0.360041ms)
✔ segmentsIntersect: parallel disjoint segments return null (0.0725ms)
✔ segmentsIntersect: collinear overlapping vs disjoint segments (0.043583ms)
✔ segmentsIntersect: T-junction, shared corner, and zero-length degenerate segment (0.064875ms)
✔ slicePolylineByFraction preserves proportional arc length during unwinding (0.263916ms)
✔ countGeometricCrossings distinguishes crossing vs disjoint polylines (0.077459ms)
✔ total levels >= 30 and chapters cleanly partition all 36 levels (0.376083ms)
✔ Level 1 tutorial constraints & Levels 1-3 zero failure penalty (9.241333ms)
✔ difficulty metrics (strandCount, layerCount, minMoves) are strictly monotonically non-decreasing across all 36 levels (64.745167ms)
✔ every level has a non-empty newTwist, no two adjacent levels share the same twist, and >= 20 distinct twists exist (0.181916ms)
✔ at least 5 distinct tangle archetypes exist and >= 3 levels have genuinely Non-LIFO solutionOrder (53.02225ms)
✔ each level introduces at most 1 new mechanic relative to previous level (0.129208ms)
✔ all 36 classic levels: 100% solvable by real free-end pulling, length-conserved, genuine pinned layers & <300ms cold load (56.649334ms)
✔ all Boss stages, Par Challenge stages, Time Rush stages & Zen tiers are 100% solvable by pulling (35.528792ms)
✔ Daily Challenge seed determinism (same YYYY-MM-DD = identical tangle, different day = different) and solvability (3.254334ms)
✔ Classic failure rules: L1-3 never fail; L4 fails on par moves exhausted; L8 fails on timeout (8.51275ms)
✔ Layer-clear win guard: remainingLayers > 0 NEVER clears even if caller passes isCleared=true (0.675542ms)
✔ Hint economy: formal levels enforce charge limit, cooldown, and 2-star cap; tutorial & Zen are free (2.458083ms)
✔ Par Challenge rules: S/A/B medal scoring, snag cinch move penalty & out-of-moves fail (0.783083ms)
✔ Timed Rush rules: combo score multiplier, clear +12s bonus, cinch -3s penalty & timeout fail (0.880625ms)
✔ Boss mode rules: multi-phase HP transitions (50% -> Phase 2, 20% -> Phase 3) (2.531042ms)
✔ Zen mode rules: strictly zero step penalty and zero failure even on many snags (0.531458ms)
✔ daily free revive quota: starts at N/day, decrements cleanly, persists across reload (0.558167ms)
✔ daily revive quota resets automatically across YYYY-MM-DD calendar day rollover (0.110208ms)
✔ revive uses free quota first and ONLY routes to rewardGate after free quota is exhausted (8.560167ms)
✔ rewardGate state machine: grants revive ONLY after countdown completes; mid-countdown does NOT grant (1.450083ms)
✔ rewardGate state machine: cancel and timeout NEVER grant revive (1.569542ms)
✔ rewardGate one-switch config (off / placeholder) and pluggable custom adapter interface (0.838625ms)
✔ save persistence round-trip via storage adapter (3.877875ms)
✔ 3-star rating scales with moves, time, and hint penalty cap (2.93025ms)
✔ cross-mode progress (Par, Boss, Zen, Time Rush) pools stars to unlock skins & grants achievements (0.441917ms)
✔ retry/fail penalty does NOT reset streak on Levels 1-3, DOES reset on Level 4+ (1.03575ms)
✔ Daily Challenge completion tracks consecutive daily streak (3.544209ms)
✔ theme & unlocked palette preferences persist, locked palettes rejected (0.340791ms)
✔ hit radius for free ends satisfies >= 5% viewport width and refuses mid-ball body grabs (3.383667ms)
✔ pulling a PINNED (blocked) layer: remaining layers do NOT decrease, triggers snag point & cinch on hard pull, length conserved (1.883958ms)
✔ pulling the OUTERMOST (unblocked) layer: remaining layers -1, coiled shrinks, free grows, total length strictly conserved (1.726708ms)
✔ layer-by-layer peeling exposes inner layers and ONLY clears when ALL layers reach 0 (2.736417ms)
✔ NEGATIVE WIN GUARD: zero 2D geometric overlap while wrap layers remain MUST NOT win! (0.975917ms)
✔ directional_pull mechanic rejects wrong-angle pull and succeeds along exit tangent (0.395792ms)
✔ performance budget: heaviest level (L36, 8 strands, 24 layers) pull + evaluate stays far below 16.67ms (12.300166ms)
✔ Tangle Type 1 — twist (拧麻花): alternating pulls unwind; pulling same strand twice tightens & penalizes (7.2105ms)
✔ Tangle Type 2 — hitch (活结套扣 + pull_bight): choked victim & wrong tail blocked; pulling bight ear frees victim (Non-LIFO) (2.695791ms)
✔ Tangle Type 3 — thread (穿环 + thread_back): pulling ring early jams; pulling outward snags; threading back through eyelet wins (Non-LIFO) (4.448292ms)
✔ Tangle Type 4 — peg_fig8 (绕多桩八字): fixed pegs present, pinned peg-trapped wrap snags, interleaved unwind succeeds (5.114833ms)
✔ Tangle Type 5 — spiral_ball (缠成球旋转): pulling outer spiral rotates coreSpinAngle & imparts angular velocity (3.477833ms)
✔ Tangle Type 6 — braid (三股辫织): center lock strand jams if pulled before side plaits; side-side-center succeeds (Non-LIFO) (5.460292ms)
✔ Decision Diversity — Diamond Choke Dependency (L6): both ends look movable, outer-first cinches victim & mutates state; inner-first wins cleanly (0.67775ms)
✔ Decision Diversity — Buried Free End (L5, L23): buried end cannot be grabbed until covering wrap is unwound (0.576125ms)
✔ Decision Diversity — Alternative Goals: rescue_strand (L10), clear_color + forbidden touch (L18), no_cinch strict fail (L12, L35) (3.86ms)
✔ Every single distinct newTwist across all 36 levels has verified behavioral effect (39.804917ms)
ℹ tests 51
ℹ suites 0
ℹ pass 51
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 260.951833
```

### 5.2 Playwright E2E（真实 Chromium `390×844` 竖屏，`--repeat-each=3`）

命令：
```bash
cd web && CI=1 ./node_modules/.bin/playwright test --config=playwright.config.mjs --repeat-each=3 --reporter=list
```

真实输出：
```text
Running 39 tests using 1 worker

  ✓   1 e2e/untangle.spec.mjs › Yarn depth: continuous overpass, two contact edges, cast shadow and buried tail (583ms)
  ✓   2 e2e/untangle.spec.mjs › Level 1 tutorial: pulling pinned end snags; pulling outer free end unwinds layer (-1 + pixel diff + length conserved) and clears to WIN (1.5s)
  ✓   3 e2e/untangle.spec.mjs › Levels 1-3 never fail even after repeated blocked hard-pulls (penalty-free learning) (1.4s)
  ✓   4 e2e/untangle.spec.mjs › Level 4 hard-pulling pinned strand incurs snag cinch penalty -> out-of-moves fail locks board -> free revive continues & clears to WIN (4.3s)
  ✓   5 e2e/untangle.spec.mjs › Exhausted daily free revives route to in-board rewardGate placeholder (cancel blocks, completion revives) (4.7s)
  ✓   6 e2e/untangle.spec.mjs › ?level=N jumps directly, Level 8 timed fail works, and Restart completes in < 300ms with zero dialogs (2.8s)
  ✓   7 e2e/untangle.spec.mjs › Multi-mode ribbon (Boss, Zen, Daily, Theme toggle) and costed Hint work cleanly (291ms)
  ✓   8 e2e/untangle.spec.mjs › Default Level 12 loads first frame in < 300ms and preserves bright macaron yarn palette (124ms)
  ✓   9 e2e/untangle.spec.mjs › Par Challenge & Time Rush modes enforce move limits and countdown cleanly (4.7s)
  ✓  10 e2e/untangle.spec.mjs › Variety E2E 1 — Twist (拧麻花 L3): pulling same strand twice is blocked (twist_tighten); alternating mouse drags clear to WIN (1.6s)
  ✓  11 e2e/untangle.spec.mjs › Variety E2E 2 — Hitch & Bight (活结弯环 L7): choked victim & wrong tail blocked; real mouse drag on bight ear frees victim & clears to WIN (2.7s)
  ✓  12 e2e/untangle.spec.mjs › Variety E2E 3 — Thread Back (穿环回穿 L13): pulling outer ring jams; dragging threaded end back through eyelet unlocks & clears to WIN (3.7s)
  ✓  13 e2e/untangle.spec.mjs › Variety E2E 4 — Diamond Non-LIFO Trap (L6) & Spinning Spiral Ball (L25) verified with real mouse drags (2.4s)
  ✓  14..26 (repeat #2: 13/13 passed, Yarn depth=595ms, L12=125ms, Twist=1.6s, Hitch=2.6s, Thread=3.7s, Diamond+Spiral=2.4s)
  ✓  27..39 (repeat #3: 13/13 passed, Yarn depth=578ms, L12=121ms, Twist=1.7s, Hitch=2.7s, Thread=3.6s, Diamond+Spiral=2.5s)
  39 passed (1.5m)
```

### 5.3 零外链与边界检查

```text
$ cd web && grep -rnE "https?://" index.html styles.css src/ || echo "ZERO_MATCHES_OK"
ZERO_MATCHES_OK

$ git diff --stat -- douyin/ && echo "DOUYIN_UNTOUCHED_OK"
DOUYIN_UNTOUCHED_OK
```
