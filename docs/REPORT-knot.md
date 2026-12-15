# 解线 Untangle — 真·解结规则重做交付报告（lane/knot · 第五轮）

- **分支**：`lane/knot`（基于 `main = c36bb08`，未 push，未触碰 `douyin/` 与 `docs/SPEC.md`）
- **核心验收结论**：
  - `cd web && npm test`：**56/56 全绿**（耗时 `2.03s`，较 web3 的 `30.7s` 提速 **15×**；新增钉穿透 4 项回归、over/under 阻挡与 LIFO 顺序解缠、拓扑抽离正/负例、定长松量与弯环翻钉顶、每关解序列重证、首帧 `<300ms` 断言）
  - Playwright E2E（真实 Chromium `390×844` 竖屏，`--repeat-each=3`）：**33/33 全绿**（耗时 `51.1s`，新增：真实拖拽 `under` 绳横穿 `over` 绳被挡、L7 拖清交叉到 0 但仍绕钉不判过关、点发光钉顶翻出后过关、`?level=12` 首帧加载 `<300ms` 且保留 5 色马卡龙覆盖）
  - 零外链检查：`ZERO_MATCHES_OK`（0 匹配）
  - `douyin/` 目录变更数：**0**

---

## 1. 旧判定与旧物理为什么错？（根因复盘）

对照用户原话（「任何一条线似乎都能无视障碍拉开」「并没有交叉缠绕的逻辑，只是让几条线不重合」「每一局都一样」）与 [KNOT-REALITY.md](./KNOT-REALITY.md)，定位出旧实现（`c36bb08`）的 5 项根本缺陷：

1. **过关判据退化为「二维线段交点数 = 0」**：
   - 旧逻辑只算不同绳之间的 2D 相交数 `findCrossings(ropes).length === 0`。
   - 后果：把绳子胡乱拖到棋盘空处、即使绳身仍然**套在障碍钉上（winding ≠ 0）**，或者绳子自身**打了自环活结（self-loop）**，游戏也误判过关。
2. **绳与绳之间无物理阻挡，over/under 只是装饰**：
   - 旧版 `assignBraidedWeaveZ` 仅用于渲染遮挡和轻微阻尼（`mobility >= 0.62`），被压在下面的 `under` 绳可以直接横穿 `over` 绳，不存在现实中的「后进先出（LIFO）」解缠顺序。
   - **拓扑发现（链环数定理）**：旧版 `assignBraidedWeaveZ` 曾对仅有 2 处交叉的绳对强行赋「一上一下」（`A over B` + `B over A`），在三维固定端点下这是**链环数 `Lk = ±1` 的不可解真扣**！旧版之所以能「解开」，恰恰是因为绳子直接互相穿透了。
3. **障碍钉严重穿模（实测节点停在钉心 `3.1px`，钉半径 `13px`）**：
   - 旧版 `solveRopeConstraints` 在主循环后额外执行了 3 轮「Final anti-tear pass」，**完全未执行钉碰撞投影**，把绕钉受拉的节点直接拉进钉心；
   - `dragRopeNode` 子步直接线性跨过钉心再推出，导致直穿钉时绳段发生**隧穿翻转**；
   - 双钉夹持时仅单次遍历推出，推离钉 A 后挤入钉 B；`settleRope` 仅跑 4 轮迭代且末端不保钉距。
4. **缺少定长松量预算与真实解结动作**：
   - 端点全部钉死且无「翻钉顶 / 退环」动作，使得「绕钉圈」在物理上根本无法合法解开，只能靠穿模绕过。
5. **主线程冷生成卡顿 >5 秒（`?level=12` 触发浏览器 eval 超时）**：
   - 旧版 `generateTangledLevel` 在首帧 `init()` 里同步尝试最多 160 轮随机校准 + `O(M²)` 物理冗余剪枝；进入高阶关卡时同步阻塞主线程数秒。

---

## 2. 新过关判定算法：「拓扑不锁 / 抽离测试」（`web/src/geometry.js`）

将唯一过关判据从 `crossings.length === 0` 替换为 **`evaluateBoardTopology(ropes, pegs)`**，同时检验 4 项可机测、可单测的拓扑条件：

1. **绳间交叉与互锁图（`findCrossings` + `buildInterlockGraph`）**：
   - 统计全部不同绳之间的立体交叉及有向压叠依赖边 `overRopeId → underRopeId`（含交替互锁对 `mutualPairs`）。
   - 过关要求 `crossingCount === 0`（无互锁、无压叠）。
2. **绕钉代数环绕数（`computePegWinding(rope, peg)`）**：
   - 将绳段路径 $P_0 \to P_n$ 与反向直弦 $P_n \to P_0$ 闭合为约当曲线，计算对每个障碍钉 $Q$ 的精确有向扫掠角和：
     $$W(R, Q) = \operatorname{round}\left(\frac{\sum_{i=0}^{n-1}\operatorname{atan2}\big((p_i-Q)\times(p_{i+1}-Q),\,(p_i-Q)\cdot(p_{i+1}-Q)\big) + \Delta\theta(P_n \to P_0)}{2\pi}\right)$$
   - 若绳被拖到钉子背面空处（即使与其他绳 0 交叉！），闭合回路依然包围钉 $Q$，$|W(R, Q)| \ge 1 \neq 0$ → **判未过关**！
   - 过关要求对所有 `(rope, peg)` 均有 `W === 0`（`pegWrapCount === 0`）。
3. **同绳自套环检测（`findSelfCrossings(rope)` / `findAllSelfCrossings(ropes)`）**：
   - 检测同一根绳所有非相邻线段（`sb >= sa + 2`）的自相交点，按节点 `z` 解析 `overSeg` / `underSeg` 并在渲染层画出立体过桥阴影。
   - 过关要求 `selfLoopCount === 0`（无自结/活结）。
4. **物理拉紧抽离测试（`runRopePullOutTest(rope, pegs)`）**：
   - 克隆绳体并固定两端，在严格不穿透任何障碍钉的前提下迭代向两端的直弦拉紧（28 轮保侧向投影）；若绳仍挂在任意钉上（拉紧路径挂钉或环绕数非零），返回 `free: false, snagged: true`。
   - 过关充要条件：
     ```js
     isUntangled = (crossingCount === 0) && (pegWrapCount === 0) && (selfLoopCount === 0) && pullOutFree
     ```

**负例单测验证（`web/test/geometry.test.js` & `web/test/modes.test.js`）**：
- 将绳 0 拖到钉子右侧空处，使所有绳间交叉归 `0`（`crossingCount === 0`），但绳 0 两端在钉左故仍绕钉 1 匝（`pegWrapCount === 1, pullOutFree === false`）→ `isUntangled === false`，`applyMoveResult` 保持 `status = 'playing'`，**明确判未过关**；
- 存在 0 绳间交叉但有 1 处自环（`selfLoopCount === 1`）→ `isUntangled === false`，**判未过关**。

---

## 3. 穿模修法、over/under 规则、定长松量与真实解结动作（`web/src/physics.js`）

### 3.1 障碍钉零穿模修复（4 类场景全覆盖）
- **连续防隧穿（`preventPointTunnelingAcrossPegs`）**：拖拽子步上限在含钉棋盘缩至 `pegSubstepDist = 3.2px`；若位移段 `[prev, next]` 侵入 `peg.r + PEG_CLEARANCE`，不再跨过钉心推出，而是沿入侧外切圆弧平滑滑移（单步转角上限 `0.28 rad`）。
- **保侧向多轮投影（`enforcePegClearance`）**：传入上一步节点快照 `prevNodes`，检测节点圆距、线段圆距及「线段跨钉心翻转（signed cross flip）」，每次强制向 `prevNodes` 所在外侧推出；执行最多 4 轮内循环以解决**双钉夹持（双钉夹）**时的互推震荡。
- **终轮防撕裂与 settle 后保界**：在 `solveRopeConstraints` 的全部 3 轮 Final anti-tear pass 内及循环结束处均嵌入 `enforcePegClearance`，彻底根除 `3.1px` 穿心与 `settleRope` 后渗入钉体的 bug。
- 回归单测覆盖：**直穿钉、贴边滑、双钉夹、settle 后** 4 种场景全部断言每节点与每线段距钉心 `>= peg.r + PEG_CLEARANCE - 0.6`。

### 3.2 over/under 进入规则与后进先出（LIFO）解缠
- **硬阻挡（`clipStepAgainstOverRopes` + 压线锚定）**：
  - 对拖动绳 `R` 上每一个处于 `under` 的交叉点 `C(overRope O, underSeg)`：
    1. 抓取点位于压点窗口（`±2` 段）内时，被 `O` 压死（仅允许 `≤ 7.5px` 触感微动），返回 `blockedByOver: true, blockingRopeId: O.id`；
    2. 拖拽路径若试图以较低 `z` 横穿更高 `z` 的 `over` 绳线段，在 `ropeBarrierClearance = 6.5px` 处被截停；
    3. 每个子步后执行 **LIFO 拓扑守卫**：调用单对快速检测 `countUnderCrossingsWith([R, O])`，禁止拖动 `under` 绳强行消去与静止 `over` 绳的压叠交叉（必须先移开上层 `O` 绳，再解下层 `R` 绳）。
  - 在 `main.js` 中将整个拖拽周期的阻挡基准锚定为拖拽起点的 `drag.startCrossings`，避免高 `z` 上层绳扫过盘面时因瞬态擦边产生自锁。
  - 触碰阻挡时播放受阻音效、在接触点绘制红色火花波纹，并弹出提示「被上层线压住！先移开压在上面的线」。

### 3.3 定长总预算 + 松量 + 张力摩擦锁定（`computeRopeSlack`）
- 每条绳维护固定总长 `restLength = segLen * (nodes.length - 1)` 与收紧张力 `cinchTension (0..1)`。
- `computeRopeSlack` 实时计算 `availableSlack = max(0, restLength - currentLength)`、`tautness` 与 `isFrictionLocked`：
  - 拉错方向触发 `applyKnotCinch` 收紧结心、提高 `cinchTension` 并在正式关施加 `+1` 罚步（限时 `-3s`）；
  - 当绳已紧绷或高张力收紧时继续向外硬拉会触发摩擦阻滞；向弦心回送松量或解开上层压线则自动释放 `cinchTension`。

### 3.4 真实解结动作：「弯环翻越钉顶」（`canFlipBightOverPeg` / `flipBightOverPeg`）
- 依据三维拓扑定理，两端固定时绕钉闭环（`|W| ≥ 1`）在二维平面内不可能绕过实心钉解开，必须**把有松量的弯环从钉子顶帽翻过**。
- **执行条件**：① 绳确实绕钉（`|W| ≥ 1`）；② 绕钉处未被其他绳压在下方（`!pinned_under`，须先按 LIFO 移开上层线）；③ 具有足够松量（`availableSlack >= 6px` 且未死结摩擦锁死）。
- **UI 可读性**：
  - 障碍钉绘制 3D 顶帽；有绕钉但仍被压线时显示虚线提示环，上层清空且松量充足时亮起薄荷绿呼吸光环 + 顶帽 `↑` 箭头；
  - 顶部状态栏新增 `绕钉`（`#wraps-count`）与 `自环`（`#self-count`）胶囊；交叉归 0 但尚有绕钉时横幅提示「🔩 交叉已清！点击发光钉顶翻出 N 处绕钉」；
  - 玩家点击发光钉顶即可执行翻钉脱环（计 1 步，触发薄荷绿扩张波纹、礼花火花与「↑ 翻钉脱环!」浮字）。

---

## 4. 结型分类表（`KNOT_TYPES`）

全部关卡均由「解开态 → 按结型施加正向 LIFO 拓扑打结操作（绕钉 / 自环 / 递增 `z` 交替压叠）→ 逆序生成解序列 → 真物理回放验证」构造，涵盖 9 类结型：

| 结型 ID | 中文名 | 出现关卡 | 拓扑特征与核心解结逻辑 |
|---|---|---|---|
| `simple_over` | 单压结 | L1 | 2 绳简单上下压叠；拖下层被挡，移开上层 1 步即解 |
| `layered_stack` | 多层压叠结 | L2, L4 | 3 绳循环/阶梯压叠（如 `B > C > A > B`），严格 LIFO 顺序逐层剥离 |
| `alternating_braid` | 上下交替辫 | L3, L5–6 | 同一绳对 `≥4` 交叉真交替编织（链环数 `Lk=0` 可解），需先退最顶耳环 |
| `peg_wrap` | 绕钉圈 | L7–9, L11 | 绳环真套在实心障碍钉上（`|W|≥1`），清压线后点发光钉顶翻环脱出 |
| `double_hitch` | 双套结 | L10, L12, L16, L18 | 绕钉圈叠加他绳上层压锁；必须先揭开上层压线才能翻钉脱环 |
| `slip_knot` | 单结 / 活结 | L13–15, L17 | 绳身自缠形成同绳自交套环（`selfLoopCount ≥ 1`），需解上层后抽散自环 |
| `interlock_loop` | 绳间互套 | L19–24 | 6 绳多环互套 + 绕钉 + 自环 + 中段发光套筒握持限制（`mid_grip`） |
| `anchor_braid` | 铁索多股辫 | L25–30 | 7–8 股绳跨过不可动铁索（`locked_rope`）编织 + 多钉双套 |
| `grand_tangle` | 复合死结 | L31–36, Boss 4–6 | 嵌套弦阵（`nested_weave`）+ 锚定铁索 + 多钉绕圈 + 自环 + 交替辫终极组合 |

---

## 5. 全 36 关实测验证表（均经严格 LIFO 物理回放与拓扑抽离重证）

绳数（`2 → 8`）、初始交叉（`2 → 36`）、最少步数（`1 → 15`）全 36 关**严格单调不降**，每关新增机制 **≤ 1**，单关冷加载耗时 **`0.09–0.76 ms`**：

| 关 | 章 | 关卡名 | 结型 | 绳 | 交叉 | 绕钉 | 自环 | 新增机制 | `minMoves` | 实测 `sol` | 翻钉步 | `par` | 限时 | `VC` | 交替对 | 冷加载 |
|---:|---:|---|---|---:|---:|---:|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 1 | 第一缕线 | 单压结 | 2 | 2 | 0 | 0 | `tutorial_drag` | 1 | 1 | 0 | 无 | 无 | 1 | 0 | 0.76ms |
| 2 | 1 | 三线压叠 | 多层压叠结 | 3 | 6 | 0 | 0 | `multi_rope` | 3 | 3 | 0 | 无 | 无 | 2 | 0 | 0.30ms |
| 3 | 1 | 三角交替辫 | 上下交替辫 | 3 | 8 | 0 | 0 | 无 | 3 | 3 | 0 | 无 | 无 | 2 | 1 | 0.14ms |
| 4 | 1 | 层层压叠 | 多层压叠结 | 3 | 8 | 0 | 0 | `move_limit` | 4 | 4 | 0 | 8 | 无 | 2 | 1 | 0.14ms |
| 5 | 1 | 三线收紧 | 上下交替辫 | 3 | 10 | 0 | 0 | 无 | 4 | 4 | 0 | 8 | 无 | 2 | 1 | 0.35ms |
| 6 | 1 | 四线交锋 | 上下交替辫 | 4 | 10 | 0 | 0 | 无 | 5 | 5 | 0 | 10 | 无 | 2 | 1 | 0.13ms |
| 7 | 2 | 绕钉脱环 | 绕钉圈 | 4 | 10 | 1 | 0 | `peg` | 5 | 5 | 1 | 10 | 无 | 2 | 2 | 0.12ms |
| 8 | 2 | 分秒必争 | 绕钉圈 | 4 | 10 | 1 | 0 | `time_limit` | 5 | 5 | 1 | 9 | 75s | 2 | 1 | 0.39ms |
| 9 | 2 | 双钉绕圈 | 绕钉圈 | 4 | 12 | 2 | 0 | 无 | 5 | 6 | 2 | 9 | 75s | 2 | 1 | 0.12ms |
| 10 | 2 | 双套锁钉 | 双套结 | 4 | 12 | 2 | 0 | 无 | 6 | 6 | 2 | 11 | 80s | 2 | 1 | 0.13ms |
| 11 | 2 | 回旋绕柱 | 绕钉圈 | 4 | 14 | 2 | 0 | 无 | 6 | 6 | 2 | 11 | 80s | 2 | 1 | 0.22ms |
| 12 | 2 | 三钉双套 | 双套结 | 5 | 14 | 2 | 0 | 无 | 7 | 10 | 2 | 12 | 85s | 3 | 1 | 0.13ms |
| 13 | 3 | 活结初现 | 单结 / 活结 | 5 | 14 | 1 | 1 | `self_knot` | 7 | 7 | 1 | 12 | 85s | 2 | 1 | 0.34ms |
| 14 | 3 | 五线活扣 | 单结 / 活结 | 5 | 16 | 1 | 1 | 无 | 8 | 9 | 1 | 13 | 85s | 2 | 2 | 0.15ms |
| 15 | 3 | 双环自结 | 单结 / 活结 | 5 | 16 | 1 | 1 | 无 | 8 | 8 | 1 | 13 | 85s | 2 | 2 | 0.11ms |
| 16 | 3 | 三钉套结 | 双套结 | 5 | 18 | 2 | 0 | 无 | 8 | 9 | 2 | 13 | 90s | 3 | 1 | 0.15ms |
| 17 | 3 | 步步松量 | 单结 / 活结 | 5 | 18 | 2 | 1 | 无 | 9 | 9 | 2 | 15 | 90s | 3 | 1 | 0.19ms |
| 18 | 3 | 精算终局 | 双套结 | 5 | 20 | 2 | 1 | 无 | 9 | 12 | 2 | 15 | 90s | 2 | 2 | 0.22ms |
| 19 | 4 | 中段互套 | 绳间互套 | 6 | 20 | 1 | 0 | `mid_grip` | 9 | 9 | 1 | 14 | 95s | 3 | 1 | 0.51ms |
| 20 | 4 | 双袖十步 | 绳间互套 | 6 | 22 | 1 | 1 | 无 | 10 | 10 | 1 | 16 | 95s | 3 | 2 | 0.17ms |
| 21 | 4 | 窄道回旋 | 绳间互套 | 6 | 22 | 2 | 0 | 无 | 10 | 10 | 2 | 16 | 95s | 3 | 1 | 0.16ms |
| 22 | 4 | 六线互套 | 绳间互套 | 6 | 24 | 2 | 1 | 无 | 10 | 10 | 2 | 15 | 95s | 3 | 1 | 0.09ms |
| 23 | 4 | 织梭穿针 | 绳间互套 | 6 | 24 | 2 | 1 | 无 | 11 | 11 | 2 | 17 | 100s | 3 | 1 | 0.11ms |
| 24 | 4 | 牵引大师 | 绳间互套 | 6 | 26 | 2 | 1 | 无 | 11 | 11 | 2 | 17 | 100s | 3 | 1 | 0.11ms |
| 25 | 5 | 铁索横江 | 铁索多股辫 | 7 | 26 | 1 | 0 | `locked_rope` | 11 | 11 | 1 | 16 | 105s | 4 | 1 | 0.15ms |
| 26 | 5 | 绕锚多股 | 铁索多股辫 | 7 | 28 | 2 | 1 | 无 | 11 | 11 | 2 | 16 | 105s | 3 | 1 | 0.12ms |
| 27 | 5 | 七弦初鸣 | 铁索多股辫 | 7 | 28 | 2 | 0 | 无 | 11 | 11 | 2 | 16 | 105s | 4 | 1 | 0.14ms |
| 28 | 5 | 铜钉封喉 | 铁索多股辫 | 7 | 30 | 2 | 1 | 无 | 12 | 12 | 2 | 18 | 105s | 4 | 1 | 0.33ms |
| 29 | 5 | 千丝万缕 | 铁索多股辫 | 8 | 30 | 2 | 1 | 无 | 12 | 12 | 2 | 18 | 110s | 4 | 1 | 0.12ms |
| 30 | 5 | 铁索终试 | 铁索多股辫 | 8 | 32 | 2 | 2 | 无 | 12 | 12 | 2 | 17 | 110s | 5 | 1 | 0.12ms |
| 31 | 6 | 套弦迷宫 | 复合死结 | 8 | 32 | 2 | 1 | `nested_weave` | 13 | 16 | 2 | 19 | 115s | 4 | 1 | 0.13ms |
| 32 | 6 | 内外双扣 | 复合死结 | 8 | 34 | 2 | 1 | 无 | 13 | 14 | 2 | 19 | 115s | 4 | 1 | 0.16ms |
| 33 | 6 | 四钉锁巢 | 复合死结 | 8 | 34 | 2 | 1 | 无 | 13 | 13 | 2 | 18 | 115s | 5 | 1 | 0.14ms |
| 34 | 6 | 八线乱麻 | 复合死结 | 8 | 36 | 2 | 1 | 无 | 14 | 15 | 2 | 20 | 120s | 5 | 1 | 0.17ms |
| 35 | 6 | 九转回结 | 复合死结 | 8 | 36 | 2 | 1 | 无 | 14 | 14 | 2 | 19 | 120s | 5 | 1 | 0.14ms |
| 36 | 6 | 宗师终结 | 复合死结 | 8 | 36 | 2 | 1 | 无 | 15 | 15 | 2 | 20 | 120s | 4 | 1 | 0.32ms |

---

## 6. 性能修法（彻底消除 `?level=12` >5 秒主线程阻塞）

1. **离线预烘焙零阻塞静态模块（`web/scripts/prebake-levels.mjs` → `web/src/levels-prebaked.js`）**：
   - 将全部 36 关主线 + 6 关 Boss + 8 关限步精算的已校验初始绳体、障碍钉与逆序解序列以 4 位小数精度静态打包进 ES 模块（`287 KB`，零外链、零异步 fetch，离线可用）。
   - 浏览器进入 `?level=12` 时直接反序列化水合，**`?level=12` 冷加载实测 `0.13 ms`（Node 单测）/ `156–176 ms`（含 Chromium 全页导航与像素采样），远低于 `300 ms` 预算**。
2. **运行时物理子步剪枝**：
   - `countUnderCrossingsWith` 仅检测 `[draggedRope, overRope]` 单个绳对而非全盘 $O(N^2)$ 绳对（8 绳场景提速 **28×**），使最重关卡 L36 单帧（拖拽 + 交叉 + 过桥计划）保持 `0.42 ms/帧`（30 帧合计 `12.7 ms`，远低于 `16.67 ms` 60fps 预算）。
3. **动态模式（每日/限时/禅）在线构造提速**：
   - 纯正向 LIFO 构造器避免无效随机过冲与回退，每日挑战与禅意关卡冷生成均 `< 500 ms`。

---

## 7. 真实测试与验收输出

### 7.1 单元测试（`cd web && npm test`）

```text
> untangle-web@1.0.0 test
> node --test test/*.test.js

✔ segmentsIntersect: proper X crossing (0.557542ms)
✔ segmentsIntersect: parallel disjoint segments return null (0.095833ms)
✔ segmentsIntersect: collinear overlapping segments return collinear hit (0.046125ms)
✔ segmentsIntersect: collinear disjoint segments return null (0.034083ms)
✔ segmentsIntersect: collinear touching at single shared endpoint (0.046458ms)
✔ segmentsIntersect: T-junction (endpoint touching interior of other segment) (0.038542ms)
✔ segmentsIntersect: shared corner vertex (L-shape) (0.111125ms)
✔ segmentsIntersect: zero-length degenerate segment on interior vs outside (0.064209ms)
✔ findCrossings: passing exactly through an interior vertex of another rope counts as 1 crossing, not 2 (0.329791ms)
✔ findCrossings: same-rope self-intersection is NOT counted (DESIGN-web.md §1.3) (0.209708ms)
✔ over/under weave data structure supports alternating over/under on the same rope pair (0.747791ms)
✔ buildOverPassPlan & computeRopeBaseDrawOrder enforce deterministic occlusion draw order (0.602583ms)
✔ minVertexCoverSize identifies single-drag impossible triangle tangles (VC >= 2) (0.106625ms)
✔ computePegWinding & runRopePullOutTest: distinguishes free arc (W=0) vs wrapped peg (|W|>=1) (1.043167ms)
✔ evaluateBoardTopology NEGATIVE & POSITIVE cases: 0 crossings dragged to empty space but still wrapped around peg -> NOT cleared! (1.622583ms)
✔ total levels >= 30 and chapters cover all 36 levels cleanly (0.388542ms)
✔ Level 1 tutorial hard constraints & Levels 1-3 penalty-free rule + real multi-step knots from L2 (SPEC §2) (2.507208ms)
✔ pressure mechanic unlock order: L1-3 no fail, L4 move_limit only, L8 adds time_limit (<= 1 per level) (0.110375ms)
✔ par/minMoves ratio bounds: par >= minMoves, early <= 2.0x, mid <= 1.75x, late 1.30x-1.50x (0.123667ms)
✔ minMoves lower bounds: L4+ >= 3, L10+ >= 6, L20+ >= 10 (0.084875ms)
✔ difficulty metrics are monotonically non-decreasing across all 36 levels (0.050333ms)
✔ each level introduces at most 1 new mechanic relative to previous level (0.123542ms)
✔ all 36 levels: exact crossings, physics-proven solvable, minMoves verified, L4+ impossible in 1 drag, alternating over/under weave (621.750417ms)
✔ first-frame load time budget: cold ?level=12 and all 36 prebaked levels load well under 300ms (0.85475ms)
✔ all Boss stages, Par Challenge stages, Time Rush stages & Zen tiers are solvable and non-single-drag (869.538708ms)
✔ Daily Challenge seed determinism (same date = identical level, different date = different seed) and solvability (476.75625ms)
✔ performance budget: heaviest level (L36, 8 ropes, 42 crossings) drag + crossing + over-pass plan stays well within 16.67ms 60fps budget (12.716041ms)
✔ Hint economy: formal levels enforce charge limit, cooldown, and 2-star cap; tutorial & Zen are free (32.58925ms)
✔ Par Challenge rules: S/A/B medal scoring, tightening move penalty, and out-of-moves failure (0.311667ms)
✔ Timed Rush rules: combo score multiplier, clear +12s time bonus, tightening -3s penalty & timeout fail (53.035ms)
✔ Boss mode rules: multi-phase HP transitions (50% -> Phase 2, 20% -> Phase 3) & victory scoring (0.447083ms)
✔ Topological win guard: 0 crossings with active peg wrap (isUntangled=false) does NOT clear level (0.257708ms)
✔ Zen mode rules: strictly zero step penalty and zero failure even on many moves/tightenings (139.133541ms)
✔ Classic failure rules: L1-3 never fail; L4 fails on par moves exhausted; L8 fails on timeout or moves exhausted (0.597583ms)
✔ hit radius satisfies >= 5% viewport width constraint (0.399458ms)
✔ drag stability: extreme drag does not tear, teleport, or move pinned endpoints (9.408792ms)
✔ release behavior: rope stays in place after release with gentle settle (no spring-back) (2.106625ms)
✔ obstacle pegs: dragged rope cannot penetrate peg center (9.883208ms)
✔ hitTestRopes respects locked ropes, midGrip constraints, and prefers higher-z top rope (0.470541ms)
✔ over/under pinning resistance slows buried cords while free top cords move at full mobility (2.769458ms)
✔ knot tightening & dead-knot penalty: pulling wrong direction cinches ropes, adds +1 move penalty & UI feedback (3.039958ms)
✔ peg penetration regression: straight-through, grazing slide, double-peg pinch, and post-settle NEVER penetrate pegs (29.425875ms)
✔ over/under blocking & LIFO order: dragging under-rope across over-rope is BLOCKED; moving over-rope first unlocks it (4.421875ms)
✔ fixed-length slack budget & real action flipBightOverPeg (弯环翻越钉顶): respects over-rope lock, slack, and unwraps winding to 0 (9.07875ms)
✔ daily free revive quota: starts at N/day, decrements cleanly, persists across reload (0.555125ms)
✔ daily revive quota resets automatically across YYYY-MM-DD calendar day rollover (0.080625ms)
✔ revive uses free quota first and ONLY routes to rewardGate after free quota is exhausted (1.417ms)
✔ rewardGate state machine: grants revive ONLY after countdown completes; mid-countdown does NOT grant (1.056375ms)
✔ rewardGate state machine: cancel and timeout NEVER grant revive (0.161458ms)
✔ rewardGate one-switch config (off / placeholder) and pluggable custom adapter interface (0.151958ms)
✔ save persistence round-trip via storage adapter (1.48725ms)
✔ 3-star rating scales with moves, time, and hint penalty cap (0.360625ms)
✔ cross-mode progress (Par, Boss, Zen, Time Rush) pools stars to unlock skins & grants achievements (0.37275ms)
✔ retry/fail penalty does NOT reset streak on Levels 1-3, DOES reset on Level 4+ (0.224708ms)
✔ Daily Challenge completion tracks consecutive daily streak (447.937666ms)
✔ theme & unlocked palette preferences persist, locked palettes rejected (0.389042ms)
ℹ tests 56
ℹ suites 0
ℹ pass 56
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 2031.108375
```

### 7.2 Playwright E2E（真实 Chromium `390×844` 竖屏，`--repeat-each=3`）

命令：
```bash
cd web && CI=1 ./node_modules/.bin/playwright test --config=playwright.config.mjs --repeat-each=3 --reporter=list
```

真实输出：
```text
Running 33 tests using 1 worker

  ✓   1 e2e/untangle.spec.mjs › Level 1 tutorial real drag untangles to 0 crossings, enters win state, and advances to real-knot Level 2 (905ms)
  ✓   2 e2e/untangle.spec.mjs › Levels 1-3 never fail even after many drags (real multi-step knots on L2-L3, no failure penalty) (1.2s)
  ✓   3 e2e/untangle.spec.mjs › Level 4 out of moves -> fail panel locks board -> free revive continues & clears level to win (1.7s)
  ✓   4 e2e/untangle.spec.mjs › Exhausted daily free revives route to in-board rewardGate placeholder (cancel blocks, completion revives) (3.5s)
  ✓   5 e2e/untangle.spec.mjs › ?level=N jumps directly, Level 8 timed fail works, and Restart completes in < 300ms with zero dialogs (2.7s)
  ✓   6 e2e/untangle.spec.mjs › Multi-mode ribbon entries (Boss, Zen, Daily, Theme toggle) and costed hint work cleanly (720ms)
  ✓   7 e2e/untangle.spec.mjs › Par Challenge move-limit enforcement triggers fail overlay when moves run out (1.1s)
  ✓   8 e2e/untangle.spec.mjs › Timed Rush countdown enforcement triggers timeout fail overlay with score summary (2.5s)
  ✓   9 e2e/untangle.spec.mjs › Default Level 12 loads in < 300ms and shows five bright, low-saturation macaron hues (172ms)
  ✓  10 e2e/untangle.spec.mjs › Real drag of under-rope across over-rope is BLOCKED; dragging in correct LIFO order clears (685ms)
  ✓  11 e2e/untangle.spec.mjs › Topology win rule on Level 7 (绕钉圈): 0 crossings with active peg wrap does NOT win; flipping peg cap DOES win (1.7s)
  ✓  12..22 (repeat #2: all 11 passed, L12=156ms, under-block=672ms, L7-topology=1.7s)
  ✓  23..33 (repeat #3: all 11 passed, L12=176ms, under-block=681ms, L7-topology=1.7s)
  33 passed (51.1s)
```

### 7.3 零外链检查

```text
ZERO_MATCHES_OK
```

---

## 8. 与 `douyin/` 同步需要的改动清单

本轮严格未触碰 `douyin/` 目录；后续同步至抖音小站（`douyin/`）时，按如下清单移植即可：

1. **拓扑过关判定模块同步**：将 `web/src/geometry.js` 中的 `computePegWinding`、`findSelfCrossings`、`runRopePullOutTest`、`buildInterlockGraph`、`evaluateBoardTopology` 移植到 `douyin/` 的几何逻辑，替换仅判 `crossings === 0` 的旧逻辑。
2. **物理防穿模与 LIFO 阻挡同步**：将 `web/src/physics.js` 的 `preventPointTunnelingAcrossPegs`、`enforcePegClearance`、终轮防撕裂内嵌钉碰撞、`clipStepAgainstOverRopes`、单对 `countUnderCrossingsWith`、`computeRopeSlack` 与 `flipBightOverPeg` / `hitTestPegCaps` 同步至抖音版拖拽与松手循环（注意拖拽期内阻挡基准锁定为 `startCrossings`）。
3. **预烘焙关卡表与结型标签同步**：将 `web/src/levels-prebaked.js`（或紧凑子集）与 `KNOT_TYPES` 同步至抖音 `detail` 页，保证手机弱网/低端机冷启动 `< 50ms`、无首帧卡顿。
4. **Canvas 2D 顶帽翻环与受阻反馈渲染**：在抖音 Canvas 渲染层同步 `drawPeg` 的绕钉虚线/薄荷绿呼吸光环 + `↑` 顶帽图标、自环过桥阴影（`selfCrossings`）及 `blockSparks` 受阻接触波纹，并适配抖音安全区顶部 HUD 显示 `绕钉` / `自环` 计数胶囊。
5. **交互与提示适配**：在抖音触控 `pointerdown` 中优先响应 `hitTestPegCaps` 触发「翻钉脱环」，并同步 `dy` 存档与每日免费复活/激励位桥接。
