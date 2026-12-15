# 任务书 lane/douyin — 解线 Untangle 抖音小站互动内容（第一轮）

工作目录就是本 worktree（~/wt-untangle-douyin）。先读：
1. `docs/SPEC.md`（用户原话 + 硬约束 + 验收）
2. Mac 上随包规范：`~/.agents/skills/douyin-interact-bridge-skill/SKILL.md` 及 `references/canvas2d.md`、`references/container.md`、`references/dy.md`——必须按规范写容器代码，不许凭记忆。

本轮只做 `douyin/` 子目录与 `docs/` 下的文档，**不要动 `web/`**，不要 git push（暂无远端）。

## 目标
用 `env -u NODE_CHANNEL_FD ~/.local/bin/douyin-interact-bridge-cli` 建 `douyin/` 工程（先 template 到临时目录 `~/dev/untangle-tpl`，再 `mv` 成仓库的 `douyin/`，不要对已有内容的仓库根跑 template），实现竖屏 canvas 互动内容：耳机线/毛线缠绕解谜，≥30 关，教学关 + 难度曲线 + 上瘾钩子，按 `docs/SPEC.md` 第 1–3 节和随包规范。
注意：本仓库里还没有 web/ 的代码可供复制（另一条车道在做），玩法内核你自己在本目录内实现（可放 `douyin/shared/`），逻辑与渲染分离，用 `node --test` 可测。

## 实现要求（补充 SPEC）
- Feed 与详情页两个文件（scenes/feed.js、scenes/detail.js），共用玩法模块；遵循随包规范（禁 ctx.clip、禁文字输入、热区 ≥88×88、首屏在 dy.deferFeedReady 回调里就绪、只用平台主按钮等，全部按规范来）。
- 补 `douyin/package.json`（`"test": "node --test"`，零外部依赖）。
- 关卡数据、绳体物理、交叉检测、存档 → `douyin/shared/` 内模块，node 可直接 import 测试。
- 提供 dev-only 入口：URL 带 `?scene=detail` 或 `#detail` 直达详情页（浏览器试玩用）；不带参数行为与容器一致。
- 纯程序化矢量绘制，零外链资源；观感要像成熟手游。
- 支持 30 关 + 章节、教学关（前 3 关无失败惩罚），具体数值与机制由你设计并写进 `docs/DESIGN.md`（若 web 车道已写出 DESIGN.md 则对齐其关卡曲线口径）。

## 验收（自己跑完并把真实输出贴进 docs/REPORT-douyin.md）
1. `douyin-interact-bridge-cli check . --json > /tmp/chk.json`（在 douyin 目录内）→ `ok:true` 且 `errors` 为空；只忽略 `dy-web-chunks/` 的 warnings。
2. `preview . --no-open`：`nohup` 起、读日志确认首屏就绪、无白屏、画面有变化（跨隧道别前台等）。
3. `npm test` 全绿，覆盖 SPEC 第 4 节全部条目。
4. `grep -rn 'https\?://' douyin` 命中只能是平台 SDK。
5. 提交：`git add douyin docs && git commit`（作者用仓库 git config 的 Yuting Wang <yw4554@nyu.edu>），在 `lane/douyin` 分支。不要 push。

## 报告
`docs/REPORT-douyin.md`：设计要点、关卡参数表、上瘾钩子位置、check/test/preview 真实输出、已知遗留。
