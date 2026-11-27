# Quill 可写 / 只读权限验收

- 日期：2026-11-27（Asia/Shanghai）
- 分支：`codex/quill-annotation-shared-viewport`
- 基线：`f5f7bc945851c093a167542b456bf82e2f392464`，本地工作区改动。
- 依赖保持 White SDK 2.16.63、WindowManager 1.0.25、Appliance 1.1.45。

## 权限规则

唯一权限来源是 `context.getIsWritable()`，与原 AppContext 一致：

| 权限 | 编辑正文 | 已有 View 上批注 | 滚动正文与白板视口 | 跟随远端内容 |
| --- | --- | --- | --- | --- |
| 可写 | 支持 | 支持 | 支持，并同步其他端 | 支持 |
| 只读 | 禁止 | 禁止 | 禁止独立改变位置 | 支持 |

移除 `canControlViewport` 配置、显式 `takeControl()` 和“接管视口”按钮。example 只保留可写、只读两个选项，旧 sessionStorage 的其他角色值按可写兼容。

最近交互的可写端自动发布视口；内部仍隔离不同发布端的位置 key，防止迟到旧消息覆盖新位置。该协调只用于同步去重，不构成用户权限；任何可写端都可以继续编辑、绘制、滚动，无需授权或手动接管。远端 Yjs 正文更新不会触发本地接管。只读端不发布视口状态。

无 scenePath 的历史实例继续保持纯文档模式，不显示悬浮 pencil、不补配置、不恢复 View。

## 自动化与构建

- `pnpm test`：5/5，通过坐标、Yjs 锚点、批注平移、同 uid 并发更新和迟到位置隔离检查。
- `pnpm types`、`pnpm exec tsc -p example/tsconfig.json`：通过。
- `pnpm build`、`pnpm example:build`：通过。
- `git diff --check`：通过。

## 真实浏览器

独立 Chrome 会话 `quill-permissions`，通过 example 创建测试房间，使用两个可写端和一个只读端，初始窗口为 1400×1000、740×1000、1680×760。

`test/browser-acceptance.cjs` 的 31/31 项检查通过（含 1 项完成汇总）：

- 第二个可写端用真实滚动控件滚到文档末尾，其他端跟随；第一个可写端可以直接滚回，反复交替不需要接管。
- 两个可写端均通过真实键盘输入和鼠标绘制，其他端同步正文、Yjs 锚点和 Canvas 笔迹。
- 只读端的悬浮按钮与滚动控件禁用；真实滚轮及键盘输入不改变正文、位置或视口 Storage。
- Room 在运行中调用 `setWritable(false)` 后，编辑、绘图按钮和滚动立即禁用；恢复 `setWritable(true)` 后可以直接滚动并同步全体。
- 不同窗口尺寸显示相同文档顶部和底部，View camera 与正文滚动一致；正文插入后笔迹跟随，删除锚点后隐藏。
- 外部教具切换、窗口 resize、camera 移动与只读端重新入房恢复通过。

首轮新增的第二端输入检查曾因尚未等待第一端逐字输入同步完成，导致长度基线取早而超时。补充远端输入收敛等待后，本轮 31 项全部通过。

其他回归：`test/browser-tools.cjs` 6/6（矩形、滚轮、抓手及光标缩放），`test/browser-pencil.cjs` 5/5（悬浮 / 顶部 pencil 真实绘图及输入恢复），`test/browser-legacy.cjs` 7/7（无 scenePath 保持纯文档、无悬浮按钮、真实输入、重入数据保留）。合计 49/49 项浏览器检查通过，包含 1 项完成汇总。

脱敏结果及截图保存在被 Git 忽略的 `output/playwright/permissions-*.json`、`client-*.png`；构建日志为 `output/permissions-*.log`。已查看三端截图，界面不再显示接管按钮。测试结束关闭本轮独立浏览器会话。原始浏览器日志可能含测试凭据，不进入版本库。

## 边界

本轮只验证 Chrome 与指定依赖版本；未验证移动端。固定逻辑排版、图形整体跟随单个文字锚点、Appliance 几何适配版本等边界沿用 [接入说明](annotation-viewport.md)。构建保留既有字体体积、Browserslist 与混合导出提示。未提交、推送或发布。
