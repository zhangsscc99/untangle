# 解线 Untangle — 进度台账（STATUS.md）

| 日期 | 车道 | 里程碑 | 状态 | 备注 |
|---|---|---|---|---|
| 2026-12-15 | 公共 | `docs/SPEC.md` 定稿 | 已完成 | 用户原话、核心玩法与机器验收标准已锁定 |
| 2026-12-15 | `lane/web` | `docs/DESIGN.md` 物理/32关曲线/上瘾钩子设计 | 已完成 | 5 章节 32 关 + 5 条上瘾钩子 + 性能预算 |
| 2026-12-15 | `lane/web` | `web/` 核心逻辑与高精矢量渲染实现 | 已完成 | 纯静态零外链 ES Module，耳机线/毛线双皮肤 + 6 配色 |
| 2026-12-15 | `lane/web` | 单元测试（`cd web && npm test`） | 已通过 | 27/27 全绿（32 关与每日一关物理求解校验全过） |
| 2026-12-15 | `lane/web` | Playwright E2E（`--repeat-each=3`） | 已通过 | 12/12 全绿（390×844 竖屏真拖拽过关、`?level=N`、重开 < 300ms） |
| 2026-12-15 | `lane/web` | `docs/REPORT-web.md` 与 `lane/web` 提交 | 已完成 | 详见 [REPORT-web.md](./REPORT-web.md) |
| 2026-12-15 | `lane/web2` | 第二轮加深：立体 over/under 编织 + 死结收紧 + 36 关 + 6 大模式 | 已完成 | 40/40 单测 + 18/18 Playwright E2E (`--repeat-each=3`) 全绿，详见 [REPORT-web2.md](./REPORT-web2.md) |
| 2026-12-15 | `lane/web3` | 第三轮：先上瘾后加压（L2起真打结/L4限步/L8限时）+ 过关失败锁定 + 每日免费复活 + 可插拔 `rewardGate` 占位 | 已完成 | 49/49 单测 + 18/18 Playwright E2E (`--repeat-each=3`) 全绿，详见 [REPORT-web3.md](./REPORT-web3.md) |
| 待定 | `lane/douyin` | 抖音小站版 `douyin/` | 独立车道 | 由 `lane/douyin` 推进，互不修改目录 |
| 待定 | 部署 | 公网部署 `openfolio.uk/untangle/`（端口 3043） | 待合并后执行 | 需完成线上手机竖屏指标采样 |
