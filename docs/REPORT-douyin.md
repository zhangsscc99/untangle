# 解线 Untangle — 抖音小站互动内容交付报告（lane/douyin 第一轮）

## 1. 设计要点与架构总览

### 1.1 目录与逻辑渲染分离
- 工程基于官方 `douyin-interact-bridge-cli template`（Canvas 2D 竖屏 `720×1560`）构建，位于 `douyin/`，零外部依赖、零外链资源，逻辑与渲染彻底分离：
  - `douyin/main.js`：容器入口，负责 `dy.deferFeedReady()` 同步首屏就绪上报、`dy.onLifecycleChange()` 唯一生命周期管理、`dy.getSafeArea()`/`dy.onSafeAreaChange()` 动态安全区避让、`cloud-progress.js` 云存档挂载、详情分包动态 `import('./scenes/detail.js')` 预加载，以及 dev-only 浏览器试玩入口（`?scene=detail` 或 `#detail`；无参数时行为与容器完全一致）。
  - `douyin/scenes/feed.js`：Feed 场景独立文件，严格**仅支持独立单击**（`TAP_SLOP=22`、`TAP_TIME=750ms`，禁用拖动/滑动/长按/双击/连击）；点按发光结触发 `0.24s` 软绳解结动画，一局可在 Feed 内完整解开过关并无缝衔接下一关；使用平台侧主按钮进详情，无弹窗/Toast/二级面板。
  - `douyin/scenes/detail.js`：详情页场景独立文件，与 Feed 共用 `sharedSession` 单例状态实现无缝续玩，支持详情页冷启动；安全区 `arena` 内开放流畅单指自由拖绳（避开左侧返回、右侧 44pt 个人主页热区与右下角原生音乐开关）；内置画内状态视图切换（游玩 / 30 关章节选关 / 材质与外观），无全屏遮罩弹窗、无底部 Tabbar、无文本输入。
  - `douyin/shared/`（Node 可直接 `import` 单元测试）：
    - `geometry.js`：严格二维线段相交判定（含端点接触、T 形接触、共线重叠、零长点线段等退化情形）、同绳自交忽略与顶点共享去重。
    - `physics.js`：`16` 段软绳 + 2-pass FABRIK/PBD 距离约束（`12` 次迭代）、双圆盘可达投影（零拉伸撕裂）、单步位移限幅（零瞬移）、障碍钉/同色门禁排斥、松手仅轻收敛不回弹。
    - `levels.js`：5 章节 × 6 关 = **30 关**确定性逆操作生成器 + 离线确定性「每日一关」生成器 + 见证解算自证函数 `verifyLevelSolvable()`。
    - `skins.js`：**耳机线 / 毛线**双材质自由切换 + 6 套解锁式配色外观。
    - `storage.js`：`dy` 云档校验/合并 + `localStorage` 本地兜底 + 三星评价 + 连胜统计 + 接近成功提示。
    - `game-state.js`：Feed 与详情页共享玩法状态机与粒子/动画驱动。
    - `renderer.js`：纯程序化矢量绘制（零 `ctx.clip`、零 `ctx.shadowBlur`、零每帧渐变、零 `lineDashOffset`），结合模板 `layer-cache.js` 缓存静态背景与工作板，耳机线含 3.5mm 音频插头/耳塞与光泽反光，毛线含双股绞花纹理与木质纽扣。

### 1.2 容器合规核对
- 全部交互热区 `≥ 88×88`（设计坐标），绳身触控拾取半径为棋盘宽 `7.5%`（`> 5%` 屏宽要求）。
- 前 3 关无失败惩罚、无障碍与规则干扰、无锁定项展示；每关相对上一关新机制 `≤ 1`。
- `dy.deferFeedReady()` 在同步初始化阶段获取并在首帧渲染 + 输入就绪后调用一次。

---

## 2. 30 关难度曲线参数表

所有 30 关均经 `verifyLevelSolvable()` 通过真实物理引擎重放见证拖拽证明 100% 可解至 `0` 交叉，且**绳数、初始交叉数、最少步数**三维度严格单调不降（完整设计见 `docs/DESIGN.md`）：

| 关卡 | 章节 | 绳数 | 初始交叉数 | 最少步数 | 步数上限 | 障碍 / 同色门禁 | 仅拖中段 | 新增机制 | 3★步数 | 预计胜率 |
|---:|---|---:|---:|---:|---:|---:|---|---|---:|---:|
| 1 | Ch1 桌角初遇 | 2 | 1 | 1 | ∞ | 0 / 0 | 否 | 基础解线（教学） | 1 | 98% |
| 2 | Ch1 桌角初遇 | 2 | 2 | 2 | ∞ | 0 / 0 | 否 | — | 2 | 95% |
| 3 | Ch1 桌角初遇 | 2 | 2 | 2 | ∞ | 0 / 0 | 否 | — | 2 | 93% |
| 4 | Ch1 桌角初遇 | 3 | 3 | 2 | ∞ | 0 / 0 | 否 | — | 3 | 90% |
| 5 | Ch1 桌角初遇 | 3 | 4 | 3 | ∞ | 0 / 0 | 否 | — | 3 | 88% |
| 6 | Ch1 桌角初遇 | 3 | 5 | 3 | ∞ | 0 / 0 | 否 | — | 4 | 85% |
| 7 | Ch2 桌面钉阵 | 3 | 5 | 3 | ∞ | 1 / 0 | 否 | + 固定钉子障碍 | 4 | 82% |
| 8 | Ch2 桌面钉阵 | 3 | 6 | 3 | ∞ | 1 / 0 | 否 | — | 4 | 80% |
| 9 | Ch2 桌面钉阵 | 4 | 6 | 4 | ∞ | 1 / 0 | 否 | — | 5 | 78% |
| 10 | Ch2 桌面钉阵 | 4 | 7 | 4 | ∞ | 2 / 0 | 否 | — | 5 | 75% |
| 11 | Ch2 桌面钉阵 | 4 | 8 | 4 | ∞ | 2 / 0 | 否 | — | 5 | 73% |
| 12 | Ch2 桌面钉阵 | 4 | 9 | 5 | ∞ | 2 / 0 | 否 | — | 6 | 70% |
| 13 | Ch3 精打细算 | 4 | 9 | 5 | 10 | 2 / 0 | 否 | + 限步数挑战 | 6 | 68% |
| 14 | Ch3 精打细算 | 4 | 10 | 5 | 10 | 2 / 0 | 否 | — | 6 | 66% |
| 15 | Ch3 精打细算 | 5 | 10 | 5 | 10 | 2 / 0 | 否 | — | 6 | 64% |
| 16 | Ch3 精打细算 | 5 | 11 | 6 | 11 | 2 / 0 | 否 | — | 7 | 62% |
| 17 | Ch3 精打细算 | 5 | 12 | 6 | 11 | 2 / 0 | 否 | — | 7 | 60% |
| 18 | Ch3 精打细算 | 5 | 13 | 6 | 11 | 2 / 0 | 否 | — | 7 | 58% |
| 19 | Ch4 中段握持 | 5 | 13 | 6 | 11 | 2 / 0 | 是 | + 仅拖绳中段 | 7 | 56% |
| 20 | Ch4 中段握持 | 5 | 14 | 7 | 12 | 2 / 0 | 是 | — | 8 | 54% |
| 21 | Ch4 中段握持 | 5 | 15 | 7 | 12 | 3 / 0 | 是 | — | 8 | 52% |
| 22 | Ch4 中段握持 | 5 | 16 | 7 | 12 | 3 / 0 | 是 | — | 8 | 50% |
| 23 | Ch4 中段握持 | 5 | 17 | 8 | 13 | 3 / 0 | 是 | — | 9 | 48% |
| 24 | Ch4 中段握持 | 5 | 18 | 8 | 13 | 3 / 0 | 是 | — | 9 | 46% |
| 25 | Ch5 色域交织 | 5 | 18 | 8 | 13 | 2 / 1 | 是 | + 同色门禁钉 | 9 | 44% |
| 26 | Ch5 色域交织 | 6 | 19 | 8 | 14 | 2 / 1 | 是 | — | 10 | 42% |
| 27 | Ch5 色域交织 | 6 | 20 | 9 | 14 | 2 / 2 | 是 | — | 10 | 40% |
| 28 | Ch5 色域交织 | 6 | 21 | 9 | 15 | 2 / 2 | 是 | — | 11 | 38% |
| 29 | Ch5 色域交织 | 6 | 22 | 10 | 15 | 2 / 2 | 是 | — | 11 | 36% |
| 30 | Ch5 色域交织 | 6 | 24 | 10 | 16 | 2 / 2 | 是 | — | 12 | 34% |

---

## 3. 上瘾钩子实现位置（全部 5 条均已落地）

1. **接近成功提示「还差 N 处交叉」**：`douyin/shared/storage.js`（`getNearWinPrompt`）生成文案，`douyin/scenes/feed.js` 与 `douyin/scenes/detail.js` 顶部琥珀色脉冲胶囊条实时展示，同时 `douyin/shared/renderer.js`（`drawCrossings`）放大残余 1~3 处交叉点光圈呼吸频率。
2. **秒级重开 / 下一关（< 300ms、无二次确认弹窗）**：`douyin/shared/game-state.js`（`restart` / `nextLevel`）纯内存即时重建，单测实测平均耗时 `< 5ms`；Feed 与详情页点击「重开」「下一关」直接切换零等待。
3. **三星评价与重玩刷星**：`douyin/shared/storage.js`（`evaluateStars`）按步数与用时评 1~3 星；`douyin/scenes/detail.js` 过关喜报卡与选关页均渲染纯矢量五角星，已过关卡随时重玩刷新星级。
4. **连胜记录 + 离线每日一关**：`douyin/shared/storage.js` 维护 `streak` / `bestStreak` / `dailyCompleted`；`douyin/shared/levels.js`（`getDailyLevel(YYYY-MM-DD)`）基于 FNV-1a + Mulberry32 确定性生成离线可解关卡；详情页底部按钮一键切换主线/每日。
5. **解锁式外观（耳机线/毛线 + 6 套质感配色）**：`douyin/shared/skins.js` 与 `douyin/shared/storage.js` 负责条件解锁（默认 2 套 + 9★/10★/22★/40★或5连胜解锁其余 4 套，首套解锁与第 4 关开启外观入口同步，前 3 关不露锁定干扰），云档与 `localStorage` 双重持久化。

---

## 4. 验收真实输出

### 4.1 `douyin-interact-bridge-cli check . --json > /tmp/chk.json`
```text
转换成互动内容产物…
CHECK ok: True
CHECK errors: []
CHECK total warnings: 5 non-chunk warnings: 0
CHECK canvas2d: 扫描 3 个 Canvas 2D 文件，发现 0 个错误、0 条提醒
```
（全部 5 条 warnings 均来自 CLI 转换生成的 `dy-web-chunks/index.js`，业务源码 0 errors、0 warnings、Canvas 2D API 0 errors / 0 warnings。）

### 4.2 `npm test`（在 `douyin/` 目录，零外部依赖 `node --test`）
```text
> untangle-douyin@1.0.0 test
> node --test tests/*.test.js

✔ segmentsIntersect: 标准十字相交与不相交 (0.394709ms)
✔ segmentsIntersect: 端点相邻、T 形接触、共线重叠与共线分离等退化情形 (0.099667ms)
✔ countCrossings: 仅计异绳交叉，同绳自交不计入过关交叉数（DESIGN 1.2） (0.110917ms)
✔ 关卡总数 >= 30 且章节划分完整，前 3 关无失败惩罚且第 1 关符合教学约束 (3.612875ms)
✔ 全部 30 关可解性证明：通过真实物理引擎重放见证拖拽后严格归 0 交叉 (155.670583ms)
✔ 难度三维度单调不降（绳数、初始交叉数、最少步数）且每关新机制 <= 1 (109.496917ms)
✔ 每日一关种子确定性与离线可解性 (11.567083ms)
✔ 拖拽稳定性：极端大幅度拖拽不撕裂、不瞬移、端点绝对固定 (4.927292ms)
✔ 松手保持形状：不自动回弹回初始位置 (1.011666ms)
✔ 障碍钉排斥与同色门禁规则（colorGate）+ 仅拖中段规则（midOnly） (7.460917ms)
✔ 60fps 性能预算：最重关卡（Lv 30, 6 绳 + 4 障碍）连续 60 帧拖拽 + 交叉检测耗时远低于预算 (13.869833ms)
✔ 存档持久化、云档合并与非法存档校验 (1.005958ms)
✔ 外观解锁与切换权限校验 (1.60825ms)
✔ 上瘾钩子全覆盖：接近成功提示、秒级重开(<300ms)、三星评价、Feed 单击过关与共享续玩 (6.208041ms)
ℹ tests 14
ℹ suites 0
ℹ pass 14
ℹ fail 0
ℹ duration_ms 318.227083
```

### 4.3 `preview` 验收（无头双 DPR 自检 + 交互画面变化 + `nohup preview . --no-open`）
1. **双 DPR（1 & 2）Feed 交互动作 + Feed → 详情 → Feed 往返自检**（`--scene feed --dpr both --actions /tmp/untangle-act/actions.json`）：
   - 动作 1：Feed 单击「换毛线」切换为毛线质感与木质纽扣，按钮变为「换耳机线」（画面变化验证通过）；
   - 动作 2：Feed 单击「点一下解开」解开第 1 关至 0 交叉并自动触发云档写入（`archive.save → 252 bytes`）；
   - 自动进入详情页无缝承接过关态（3★ 喜报卡 + 彩纸粒子），往返 Feed / 详情零报错。
```text
FINAL_FEED_ACTIONS ok: True errors: [] startup: passed round_trip: passed actions: passed stability: passed
  visuals: [{"scene": "feed", "non_black_ratio": 1, "center_non_black_ratio": 1, "luma_mean": 47.3, "luma_std": 35.1}, {"scene": "detail", "non_black_ratio": 1, "center_non_black_ratio": 1, "luma_mean": 47, "luma_std": 32}, {"scene": "feed-return", "non_black_ratio": 1, "center_non_black_ratio": 1, "luma_mean": 48.5, "luma_std": 37.9}, {"scene": "reenter-detail", "non_black_ratio": 1, "center_non_black_ratio": 1, "luma_mean": 46.9, "luma_std": 31.7}]
  dpr_checks: [feed-init mean_diff=0.0007, detail mean_diff=0.0009, feed-return mean_diff=0.001, reenter-detail mean_diff=0.0008, dpr_layout_mismatch=false]
```
2. **双 DPR（1 & 2）详情页独立冷启动自检**（`--scene detail --dpr both`）：
```text
FINAL_DETAIL_COLD ok: True errors: [] startup: passed round_trip: not_covered actions: not_covered stability: passed
  visuals: [{"scene": "detail", "non_black_ratio": 1, "center_non_black_ratio": 1, "luma_mean": 46.8, "luma_std": 29.1}]
  dpr_checks: [{"stage": "detail", "mean_diff": 0.0007, "dpr_layout_mismatch": false}]
```
3. **`nohup preview . --scene feed --no-open` 启动日志验证**：
```text
模拟器：http://127.0.0.1:55770/#cli=http%3A%2F%2F127.0.0.1%3A55771%2F__sim%2Fsession%2F568ddd0bf7885419ba61bb134c1508309abc853a9614c8d3%2F&scene=feed，请在浏览器打开以完成自检…
```
> 说明：模拟器和抖音真机的能力尚未完全对齐，预览结果仅供参考，实际效果以真机为准。

### 4.4 外链审计（`grep -rn --exclude-dir=.douyin-interact-bridge-cli 'https\?://' douyin`）
```text
douyin/douyin-interact-bridge-sdk.js:603:    var endpoint = "https://webcast.amemv.com/webcast/game/ai_game_common/open/archive/";
douyin/fonts/OFL-NotoSansSC.txt:1:Copyright 2014-2021 Adobe (http://www.adobe.com/), with Reserved Font Name 'Source'
douyin/fonts/OFL-NotoSansSC.txt:5:https://scripts.sil.org/OFL
```
除平台自带 SDK 归档接口与模板随包 SIL OFL 字体许可证文本外，全部代码、HTML、CSS、配置零 `http(s)://` 外链。

---

## 5. 已知遗留与后续建议

1. **包内子集字体字形覆盖**：模板随带的 `fonts/NotoSansSC-Subset.ttf` 仅包含 448 个基础常用字，模拟器与浏览器已通过 `sans-serif` 系统字体正常回退（截图中所有中文清晰无方框）；正式上架抖音真机（尤其是部分精简系统字库的 Android 机型）前，建议使用 `pyftsubset` 从完整思源黑体 TTF 重裁一份覆盖本作品全部 UI 用字的子集 TTF 替换 `NotoSansSC-Subset.ttf`。
2. **离线预制音效**：本轮按纯矢量零外链优先交付完整玩法与手感（已接入 `dy.vibrateShort` 节流触感反馈）；后续可离线烘焙 3 条 44.1 kHz MP3（抓绳轻响、解扣叮声、过关和弦）放进 `assets/` 提升解压反馈，且遵守详情页音频开关规范。
3. **真机安全区与手势终验**：模拟器已验证 Feed/详情双 DPR 布局与切页往返，待上传草稿后仍需在 Android / iOS 真机抖音 APP 内核验真实安全区、边缘返回与 44pt 个人页热区。
4. **跨车道口径对齐**：本轮执行时 `lane/web` 尚未提交 `docs/DESIGN.md`，因此由本车道率先落盘 `docs/DESIGN.md` 的 30 关参数口径，供后续合并时与 `web/` 对齐。
