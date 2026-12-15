# 任务书 lane/web — 解线 Untangle 网页版（第一轮）

工作目录就是本 worktree（~/wt-untangle-web）。先读 `docs/SPEC.md`（用户原话 + 硬约束 + 验收）。本轮只做 `web/` 子目录与 `docs/` 下的文档，**不要动 `douyin/`**，不要 git push（仓库暂无远端）。

## 目标
做出完整可玩的纯静态 H5 小游戏 `web/`：耳机线/毛线缠绕解谜，≥30 关，教学关 + 难度曲线 + 上瘾钩子，按 `docs/SPEC.md` 第 1–3 节。具体数值、机制顺序、渲染和物理方案由你设计并写进 `docs/DESIGN.md`（含每关表：绳数/交叉数/机制/最少步数/预计胜率/上瘾钩子触发点）。

## 实现要求（补充 SPEC）
- 代码放 `web/`：`web/index.html`、`web/src/*.js`（ES module，无打包器、无可外链依赖）、`web/package.json`（`"test": "node --test"`，零外部依赖；Playwright 若用可放 devDependencies）。
- 逻辑与渲染分离：核心玩法（关卡数据、绳体物理、交叉检测、过关判定、存档）能在 node 里直接 import 测试。
- 竖屏 390×844 优先，支持 touch + 鼠标；canvas 按 DPR 适配；拖拽命中半径 ≥ 屏宽 5%。
- `?level=N` 直达第 N 关；其余正常流程。
- 纯程序化矢量绘制，不引入任何图片/字体外链；观感要像成熟手游（不 Demo 感）。
- 必须有可见的关卡选择/进度界面、过关动效、重开与下一关按钮。

## 验收（自己跑完并把真实输出贴进 docs/REPORT-web.md）
1. `cd web && npm test` 全绿（覆盖 SPEC 第 4 节全部条目）。
2. Playwright E2E：真实浏览器（用本机已装 chromium 或 devDependency）能拖拽解开第 1 关并出现过关态；`?level=N` 生效；重开 < 300ms；`--repeat-each=3` 稳定全绿。把命令与输出写进报告。
3. `grep -rn 'https\?://' web --include=*.js --include=*.html --include=*.css`（排除文档）不应有外链资源。
4. 提交：`git add web docs && git commit`（作者用仓库 git config 的 Yuting Wang <yw4554@nyu.edu>），在 `lane/web` 分支上。不要 push。

## 报告
`docs/REPORT-web.md`：设计要点、30+ 关参数表、上瘾钩子实现位置（文件+函数）、测试/E2E 真实输出、已知遗留和下一轮建议。
