# AGENTS.md

《魔女的第十三次死亡》— Web 2D 暗黑哥特像素风类魂动作单机原型（PC 键鼠）。
技术栈：TypeScript + Vite + 原生 HTML5 Canvas 2D + 原生 HTML/CSS UI + Tweakpane + Vitest。

## 先读文档（按需读取，勿凭记忆猜测）
- `PROCESS.md`：里程碑看板、三方协同流程与干净的交接日志。
- `PHASE.md`：当前活跃阶段与 Sprint 任务拆解（执行方按当前 Sprint 施工）。
- `docs/PRD-v0.3.md`：最新权威需求（微型箱庭类魂切片）；`docs/PRD-v0.2.md` 为底层战斗与构筑基线。
- `docs/decisions-game-design.md`：D1–D20 关键设计决策及背后理由。

## 智能体分工
- **决策/验收会话**：需求拍板、里程碑审核验收、维护决策与进度，不写常规业务代码。
- **Codex（工程实现）**：按 `PROCESS.md` 当前阶段实现工程代码与 Vitest 单测；严禁偷跑未开启阶段的功能。
- **AGY（视觉与多模态验收）**：负责浏览器多模态画面/手感辅助验收，以及 M5 暗黑像素美术与特效包装。

## 核心工程铁律
1. **逻辑与渲染彻底解耦**：`src/game/core/` 为纯 TypeScript 固定时间步模拟层，严禁引入 DOM/Canvas 依赖，保证 Vitest 可脱离浏览器直接单测，且后期可仅替换 `src/game/render/` 升级至 PixiJS v8。
2. **参数数据驱动**：所有帧数、前后摇、判定范围、伤害与构筑参数集中在 `src/game/config/`，并同步暴露给 `F1` Tweakpane 调试面板。
3. **像素与坐标系基准**：采用正交 2D 逻辑碰撞 + 3/4 俯视视觉表现；虚拟画布整数倍最近邻缩放（`imageSmoothingEnabled = false`）。
4. **交接闭环**：每轮开发自测通过（构建与单测全绿）后直接执行本地 `git commit`，并更新 `PROCESS.md` 的阶段状态与交接日志（附可复核的命令/测试/画面证据）。
