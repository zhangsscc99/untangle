# 解线 Untangle — 网页版（lane/web）第一轮交付报告

- **分支**：`lane/web`
- **交付范围**：`web/` 纯静态 H5 小游戏 + `docs/DESIGN.md`、`docs/STATUS.md`、`docs/REPORT-web.md`（未触碰 `douyin/`，未执行 `git push`）
- **核心验证**：
  - `cd web && npm test`：**27/27 全绿**（零外部依赖 `node --test`，含 32 关 + 每日一关真实物理求解证明）
  - Playwright E2E（`--repeat-each=3`，真实 Chromium 390×844 竖屏）：**12/12 稳定全绿**
  - 外链扫描 `grep -rn 'https\?://' web --include=*.js --include=*.html --include=*.css`：**0 匹配**

---

## 1. 设计与实现要点

1. **逻辑与渲染严格解耦（零打包器 ES Module）**：
   - 核心玩法全部沉淀在无 DOM 依赖模块中：`web/src/constants.js`、`web/src/rng.js`、`web/src/geometry.js`、`web/src/physics.js`、`web/src/levels.js`、`web/src/storage.js`，可在 Node.js 中直接 `import` 验收测试。
   - 渲染与交互位于 `web/src/renderer.js`、`web/src/audio.js`、`web/src/main.js`，配合 `web/index.html` 与 `web/styles.css`。
2. **软绳物理与防穿透稳定性**：
   - 每条绳由 20 段（21 质点）构成，采用非对称余量 PBD（不可拉伸上限防撕裂 + 柔性下限防硬弹鼓包）与子步拖拽（最大子步 `6px`）+ 节点/线段双向障碍钉防穿透投影。
   - 端点插孔/木钉永久固定（误差 `< 1e-9`）；松手后仅运行 4 轮无回弹收敛，原地保持形态。
   - 触控命中半径为棋盘宽度的 `7.5%`（`27` 逻辑像素，严格满足 `≥ 5%` 屏宽约束），同时支持触摸与鼠标 Pointer Events。
3. **交叉判定与同绳自交规则**：
   - `segmentsIntersect` 完整覆盖规范相交、平行、共线重叠/分离、T 型端点接触、共享顶点与退化点线段。
   - 仅统计不同绳子间交叉，同绳自交不计入（避免余量回环误罚）；穿越另一绳中间顶点时按同绳对坐标去重，避免重复计数。
4. **成熟手游观感（纯程序化矢量 + Web Audio 合成音效）**：
   - **耳机线（Earbud）**：带离屏缓存桌面微网格、高光硅胶线缆、随抬起加深的投影、沿切线定向的 3.5mm 金属插孔。
   - **毛线（Yarn）**：暖色亚麻编织底板、柔焦绒毛光晕、沿弧长逐段绘制的斜向捻纹、带黄铜钉帽的原木手工钉。
   - 特殊机制视觉一眼可读：`mid_grip`（两端深色绝缘套筒 + 中段发光呼吸握柄与白色界环）、`locked_rope`（金属色缆体 + 3 枚黄铜铆钉）、障碍钉（铜质/原木钉柱 + 首次出现脉冲光环）。
   - 零外链图片/字体/音频；内置 Web Audio 程序化拨弦音效（交叉减少时音高逐级上扬）与静音开关。
5. **构造式绝无死局关卡系统**：
   - 全 32 关按 5 大章节编排（每章 6–7 关），先生成 `0` 交叉归位态，再经受控缠绕校准至精确初始交叉数，并产出经真实物理引擎 `dragRopeNode + settleRope` 回放到 `0` 交叉的 `solutionMoves`。
   - 过关后异步预热下一关缓存，使「下一关」与「重开」均在 `< 20ms` 内完成。
   - 支持 URL `?level=N`（1–32）直达指定关卡；常规入口从存档进度恢复。

---

## 2. 32 关参数总表

完整设计详见 [DESIGN.md](./DESIGN.md)。全 32 关绳数（`2 → 7`）、初始交叉数（`2 → 30`）、最少步数（`1 → 15`）均单调不降，单关新增机制 `≤ 1`，前 3 关无任何失败惩罚或锁定项：

| 关 | 章节 | 关卡名 | 绳数 | 初始交叉 | 新增机制 | 最少步数 | 步数上限 | 障碍钉 | 中段绳 | 锚定线 | 预计胜率 | 上瘾钩子触发点 |
|---:|---|---|---:|---:|---|---:|---:|---:|---:|---:|---:|---|
| 1 | Ch1 初遇绕线 | 第一缕线 | 2 | 2 | `tutorial_drag` | 1 | 无 | 0 | 0 | 0 | 99% | 手势引导 + 秒解首胜 + 彩纸动效 |
| 2 | Ch1 初遇绕线 | 双向解扣 | 2 | 2 | 无 | 2 | 无 | 0 | 0 | 0 | 97% | 还差 1 处提示 + 三星首评 |
| 3 | Ch1 初遇绕线 | 双环相扣 | 2 | 4 | 无 | 2 | 无 | 0 | 0 | 0 | 94% | 3 连胜火苗 + 解锁「马卡龙软糖」 |
| 4 | Ch1 初遇绕线 | 三线初遇 | 3 | 4 | `multi_rope` | 3 | 无 | 0 | 0 | 0 | 92% | 新机制高亮 + 还差 1 处提示 |
| 5 | Ch1 初遇绕线 | 彩绳三角 | 3 | 6 | 无 | 3 | 无 | 0 | 0 | 0 | 89% | 连胜积累 + 三星冲榜 |
| 6 | Ch1 初遇绕线 | 章节小结 | 3 | 6 | 无 | 4 | 无 | 0 | 0 | 0 | 86% | Ch1 通关成就 + 每日一关推荐 |
| 7 | Ch2 木钉迷阵 | 绕柱而行 | 3 | 6 | `peg` | 4 | 无 | 1 | 0 | 0 | 85% | 障碍钉光环演示 |
| 8 | Ch2 木钉迷阵 | 独木难支 | 3 | 8 | 无 | 4 | 无 | 1 | 0 | 0 | 82% | 还差 2/1 处紧张提醒 |
| 9 | Ch2 木钉迷阵 | 四线入局 | 4 | 8 | 无 | 5 | 无 | 1 | 0 | 0 | 80% | 12★ 解锁「赛博霓虹」 |
| 10 | Ch2 木钉迷阵 | 双钉门扉 | 4 | 8 | 无 | 5 | 无 | 2 | 0 | 0 | 78% | 极速重开冲三星 |
| 11 | Ch2 木钉迷阵 | 交叉穿行 | 4 | 10 | 无 | 5 | 无 | 2 | 0 | 0 | 76% | 还差 3/2/1 处递进提示 |
| 12 | Ch2 木钉迷阵 | 回廊织影 | 4 | 10 | 无 | 6 | 无 | 2 | 0 | 0 | 74% | 连胜里程碑 |
| 13 | Ch2 木钉迷阵 | 钉阵终试 | 4 | 12 | 无 | 6 | 无 | 3 | 0 | 0 | 71% | Ch2 通关里程碑 |
| 14 | Ch3 步步精打 | 精准起步 | 4 | 12 | `move_limit` | 6 | 13 | 2 | 0 | 0 | 75% | 限步槽高亮演示 + <300ms 重开 |
| 15 | Ch3 步步精打 | 节制牵引 | 4 | 12 | 无 | 6 | 12 | 2 | 0 | 0 | 72% | 24★ 解锁「京都抹茶」 |
| 16 | Ch3 步步精打 | 五彩经纬 | 5 | 14 | 无 | 7 | 14 | 2 | 0 | 0 | 70% | 剩余步数 + 还差 1 处双重张力 |
| 17 | Ch3 步步精打 | 错落双钉 | 5 | 14 | 无 | 7 | 13 | 2 | 0 | 0 | 68% | 三星重玩动机 |
| 18 | Ch3 步步精打 | 步步为营 | 5 | 16 | 无 | 8 | 14 | 2 | 0 | 0 | 65% | 极速重开无弹窗 |
| 19 | Ch3 步步精打 | 精算终局 | 5 | 16 | 无 | 8 | 14 | 3 | 0 | 0 | 63% | Ch3 通关里程碑 |
| 20 | Ch4 中段牵引 | 握持中枢 | 5 | 16 | `mid_grip` | 8 | 15 | 2 | 1 | 0 | 66% | 中段发光套筒演示 |
| 21 | Ch4 中段牵引 | 双袖交锋 | 5 | 18 | 无 | 9 | 16 | 2 | 2 | 0 | 63% | 还差 2/1 处强反馈 |
| 22 | Ch4 中段牵引 | 窄道回旋 | 5 | 18 | 无 | 9 | 16 | 3 | 2 | 0 | 60% | 42★ 解锁「落日橘海」 |
| 23 | Ch4 中段牵引 | 六线华章 | 6 | 20 | 无 | 10 | 18 | 2 | 2 | 0 | 58% | 连胜保卫战 |
| 24 | Ch4 中段牵引 | 织梭穿针 | 6 | 20 | 无 | 10 | 17 | 3 | 2 | 0 | 55% | 三星冲刺 |
| 25 | Ch4 中段牵引 | 牵引大师 | 6 | 22 | 无 | 11 | 18 | 3 | 3 | 0 | 52% | Ch4 通关里程碑 |
| 26 | Ch5 极境解结 | 铁索横江 | 6 | 22 | `locked_rope` | 11 | 19 | 2 | 1 | 1 | 55% | 金属铆钉锚定线高亮演示 |
| 27 | Ch5 极境解结 | 绕锚解结 | 6 | 24 | 无 | 12 | 20 | 2 | 1 | 1 | 51% | 还差 3/2/1 处递进高亮 |
| 28 | Ch5 极境解结 | 铜钉封喉 | 6 | 24 | 无 | 12 | 19 | 3 | 2 | 1 | 48% | 65★ 解锁「鎏金织锦」 |
| 29 | Ch5 极境解结 | 七弦合鸣 | 7 | 26 | 无 | 13 | 22 | 2 | 2 | 1 | 46% | 高阶 7 绳交织成就感 |
| 30 | Ch5 极境解结 | 千丝万缕 | 7 | 26 | 无 | 13 | 21 | 3 | 2 | 1 | 44% | 30 关大关里程碑 |
| 31 | Ch5 极境解结 | 幽径绝艺 | 7 | 28 | 无 | 14 | 22 | 3 | 2 | 1 | 41% | 极限步数 + 极速重开 |
| 32 | Ch5 极境解结 | 终极解线 | 7 | 30 | 无 | 15 | 24 | 4 | 2 | 1 | 38% | 全通关荣耀 + 满星收集 |

---

## 3. 上瘾钩子实现位置（文件 + 函数）

SPEC 第 2 节列出的 5 条上瘾钩子全部落地实现：

| 上瘾钩子 | 实现文件与函数 | 说明 |
|---|---|---|
| **a. 接近成功提示「还差 N 处交叉」** | `web/src/main.js` → `updateNearWinBanner()`<br>`web/src/renderer.js` → `BoardRenderer.drawCrossingMarkers()`<br>`web/src/audio.js` → `SoundEngine.playUncross()` | 交叉数降至 1/2（大关含 3）时弹出脉冲提示横幅，画布对应交叉点切换为高亮琥珀光环，并播放逐级升调的拨弦音 |
| **b. 重开 / 下一关 < 300ms 无确认弹窗** | `web/src/main.js` → `restartCurrentLevel()`, `loadLevelObject()`, `startCampaignLevel()`, `handleWin()`（下一关异步预热） | 直接复用内存已缓存关卡同步重置与首帧绘制，无任何 `confirm()`/阻塞淡入，E2E 实测 `< 300ms` |
| **c. 三星评价（步数/时间）与进度界面** | `web/src/storage.js` → `calculateStars()`, `recordLevelClear()`<br>`web/src/main.js` → `handleWin()`, `renderLevelsModal()` | 按步数与耗时评定 1–3 星并持久化最高星数/最少步数，在过关卡片与 32 关选关抽屉清晰呈现 |
| **d. 连胜记录 + 离线每日一关** | `web/src/rng.js` → `hashString()`, `createRng()`, `formatLocalDateKey()`<br>`web/src/levels.js` → `generateDailyLevel()`<br>`web/src/storage.js` → `recordDailyClear()`, `recordLevelRetryOrFail()` | 连续通关累加 `currentStreak` / `bestStreak`（前 3 关免重置）；每日一关以本地日期 `YYYY-MM-DD` 确定性离线生成同日同局并统计连续打卡 `dailyStreak` |
| **e. 双材质皮肤 + 星数解锁式外观** | `web/src/constants.js` → `THEMES`, `PALETTES`<br>`web/src/storage.js` → `getUnlockedPalettes()`, `isPaletteUnlocked()`, `updatePreferences()`<br>`web/src/renderer.js` → `BoardRenderer.drawRope()`, `drawEndpoint()`, `ensureBoardCache()`<br>`web/src/main.js` → `renderPaletteModal()` | 耳机线/毛线双材质一键切换；6 套配色按总星数（0/3/12/24/42/65★）逐步解锁并写入 `localStorage`，解锁瞬间在过关卡片展示横幅 |

---

## 4. 验收真实输出

### 4.1 单元测试（`cd web && npm test`）

```text
> untangle-web@1.0.0 test
> node --test test/*.test.js

✔ segmentsIntersect: proper X crossing (0.415ms)
✔ segmentsIntersect: parallel disjoint segments return null (0.083792ms)
✔ segmentsIntersect: collinear overlapping segments return collinear hit (0.356417ms)
✔ segmentsIntersect: collinear disjoint segments return null (0.062ms)
✔ segmentsIntersect: collinear touching at single shared endpoint (0.060459ms)
✔ segmentsIntersect: T-junction (endpoint touching interior of other segment) (0.047459ms)
✔ segmentsIntersect: shared corner vertex (L-shape) (0.082208ms)
✔ segmentsIntersect: zero-length degenerate segment on interior vs outside (0.067708ms)
✔ findCrossings: passing exactly through an interior vertex of another rope counts as 1 crossing, not 2 (0.29325ms)
✔ findCrossings: same-rope self-intersection is NOT counted (DESIGN.md §1.3) (0.217334ms)
✔ total levels >= 30 and chapters cover all levels cleanly (0.269ms)
✔ Level 1 tutorial hard constraints & Levels 1-3 penalty-free rule (SPEC §2) (5.109916ms)
✔ difficulty metrics are monotonically non-decreasing across all 32 levels (0.123958ms)
✔ each level introduces at most 1 new mechanic relative to previous level (0.132375ms)
✔ all 32 levels generate exact initial crossings and are physically proven solvable to 0 crossings (1346.672375ms)
✔ Daily Challenge seed determinism (same date = identical level, different date = different seed) and solvability (144.755ms)
✔ performance budget: heaviest level (L32) drag + crossing check stays well within 16.67ms 60fps budget (3.0805ms)
✔ hit radius satisfies >= 5% viewport width constraint (0.634709ms)
✔ drag stability: extreme drag does not tear, teleport, or move pinned endpoints (5.9745ms)
✔ release behavior: rope stays in place after release with gentle settle (no spring-back) (1.23ms)
✔ obstacle pegs: dragged rope cannot penetrate peg center (3.101125ms)
✔ hitTestRopes respects locked ropes and midGrip constraints (0.288916ms)
✔ save persistence round-trip via storage adapter (5.321125ms)
✔ 3-star rating scales with moves and time (13.029375ms)
✔ retry/fail penalty does NOT reset streak on Levels 1-3, DOES reset on Level 4+ (3.234584ms)
✔ Daily Challenge completion tracks consecutive daily streak (61.870209ms)
✔ theme & unlocked palette preferences persist, locked palettes rejected (0.092875ms)
ℹ tests 27
ℹ suites 0
ℹ pass 27
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 1535.094083
```

### 4.2 Playwright E2E（真实 Chromium 390×844，`--repeat-each=3`）

命令：
```bash
cd web && ./node_modules/.bin/playwright test --config=playwright.config.mjs --repeat-each=3
```

真实输出：
```text
Running 12 tests using 1 worker

  ✓   1 e2e/untangle.spec.mjs:48:1 › Level 1 real drag untangles to 0 crossings, enters win state, and advances to Level 2 (889ms)
  ✓   2 e2e/untangle.spec.mjs:121:1 › ?level=N URL parameter jumps directly to target level (176ms)
  ✓   3 e2e/untangle.spec.mjs:135:1 › Restart completes in < 300ms with zero confirmation dialogs (311ms)
  ✓   4 e2e/untangle.spec.mjs:169:1 › Earbud/Yarn theme toggle, Level Select modal, and Daily Challenge work smoothly (234ms)
  ✓   5 e2e/untangle.spec.mjs:48:1 › Level 1 real drag untangles to 0 crossings, enters win state, and advances to Level 2 (884ms)
  ✓   6 e2e/untangle.spec.mjs:121:1 › ?level=N URL parameter jumps directly to target level (175ms)
  ✓   7 e2e/untangle.spec.mjs:135:1 › Restart completes in < 300ms with zero confirmation dialogs (316ms)
  ✓   8 e2e/untangle.spec.mjs:169:1 › Earbud/Yarn theme toggle, Level Select modal, and Daily Challenge work smoothly (236ms)
  ✓   9 e2e/untangle.spec.mjs:48:1 › Level 1 real drag untangles to 0 crossings, enters win state, and advances to Level 2 (889ms)
  ✓  10 e2e/untangle.spec.mjs:121:1 › ?level=N URL parameter jumps directly to target level (174ms)
  ✓  11 e2e/untangle.spec.mjs:135:1 › Restart completes in < 300ms with zero confirmation dialogs (312ms)
  ✓  12 e2e/untangle.spec.mjs:169:1 › Earbud/Yarn theme toggle, Level Select modal, and Daily Challenge work smoothly (215ms)
  12 passed (6.0s)
```

### 4.3 零外链检查

命令：
```bash
grep -rn 'https\?://' web --include='*.js' --include='*.html' --include='*.css' || echo "ZERO_MATCHES_OK"
```

真实输出：
```text
ZERO_MATCHES_OK
```

---

## 5. 已知遗留与下一轮建议

1. **Undo（撤销上一步）按钮**：当前仅提供极速重开与提示；下一轮可在底部操作栏增加单步撤销栈（特别适用于第 14–32 关限步章节），进一步降低挫败感。
2. **线上部署与真机触控压测**：待合并至 `main` 并部署到 `openfolio.uk/untangle/`（端口 3043）后，补跑公网 URL 手机竖屏指标采样与 iOS Safari / Android Chrome 真机多指防误触验证。
3. **高阶关卡视觉区分度增强**：第 26–32 关（6–7 根绳 + 22–30 交叉）在首次加载时线条较密集，下一轮可在拖拽某条绳时将非活动绳子轻微降饱和/半透明（例如 `alpha = 0.72`），让视觉聚焦更进一步提升。
4. **编织“上下穿插”立体遮挡**：当前每条绳按层级整体绘制（拖动绳置顶）；下一轮可按交叉点分段绘制局部“上压下”高光阴影，进一步放大真耳机线/毛线的 3D 立体缠绕质感。
