# 任务书 lane/mergevis — 合并 visual（马卡龙/线材质感）到 main，解冲突并保住两边

本 worktree 已 `git merge lane/visual` 并停在冲突态（冲突文件：`web/styles.css`、`web/src/renderer.js`、`web/e2e/untangle.spec.mjs`）。main 侧刚合入 lane/web3（失败判定/复活面板/rewardGate/极简教学/49 测试），lane/visual 侧是马卡龙配色 + 新线材质（40 测试基线）。**两边都要保留，不许丢掉任何一边的功能。**

## 解冲突口径
1. 以 **main（web3）的逻辑与面板结构**为准，把 **visual 的配色/渲染**叠上去：马卡龙 `PALETTES`（新存档默认「奶霜马卡龙」耳机线；旧配色 ID/星数门槛全部保留，旧存档选色保留）、绳体新绘制（立体渐变、捻纹、接触阴影、过桥桥段渐隐）、阴影/样式。
2. 冲突里 web3 新增的失败面板 / 复活 / rewardGate 占位页 / 极简教学手势 / 模式栏 等元素，若 visual 侧没改过就保留 main 版；若 visual 的样式块需要套新配色，用马卡龙色值。`renderer.js` 里 visual 的绘制函数与 web3 的面板绘制函数都不能删。
3. E2E 冲突：合并两边用例（web3 的失败面板/复活/rewardGate/教学用例 + visual 的配色/截图断言），不删任何一边的断言。
4. 配色断言按 visual 版阈值；确保 `PALETTES[0]` 是马卡龙、默认偏好为马卡龙。

## 验收（自己跑把真实输出写进 docs/REPORT-mergevis.md）
1. `cd web && npm test` 全绿（期望 ~49+ 项，含 visual 配色断言与 web3 全部断言）。
2. Playwright E2E `--repeat-each=3` 全绿。
3. `grep -rn 'https\?://' web --include=*.js --include=*.html --include=*.css` 无匹配（排除 node_modules）。
4. 解析冲突后 `git add -A && git commit`（作者 Yuting Wang <yw4554@nyu.edu>），提交信息写清合并；**保留 merge commit 关系**（不要在冲突时 abort，直接完成这次 merge）。不要 push。

## 报告
`docs/REPORT-mergevis.md`：冲突文件列表、各自取舍、测试/E2E 输出。
