# Pencil 输入修复与 White SDK 2.16.63 复验

> 权限策略已更新：只保留可写 / 只读，任意可写端均可滚动同步，无需接管。当前权限行为与复验见 [权限验收](validation-permissions-2026-11-27.md)；本页保留当时的测试证据。

> 历史阶段记录。后续按用户约定移除了本页的自动恢复方案、回调及相关迁移验收；缺失 scenePath 时保留纯文档并隐藏悬浮 pencil。当前行为与验收以 [纯文档兼容策略](validation-legacy-policy-2026-11-27.md) 为准。

- 日期：2026-11-27（Asia/Shanghai）
- 分支：`codex/quill-annotation-shared-viewport`
- White SDK：从 2.16.59 更新至 2.16.63（本日查询的 npm 最新稳定版）。WindowManager 仍为 1.0.25，Appliance 仍为 1.1.45。
- 结果：6 个单测、41 个真实浏览器检查项、库和 example 类型检查及构建通过。

## 问题与修复

可写权限、pencil 教具状态、App View、插件输入就绪是不同条件。原悬浮按钮在没有 View 时直接禁用，顶部工具栏只调用 `room.setMemberState`，因此能出现“可以编辑文字，按钮不可用”或“已经是 pencil，却没有绘图层”的情况。不能根据文档标题、新旧或 SDK 版本判断 App 是否有 View。

悬浮按钮和顶部工具栏现在共用 `DocumentViewport.selectTool()`：检查可写权限；缺少 View 时调用宿主的 `recoverAnnotationView`；恢复同一 appId 后再激活绘图工具。未得到 View 时继续允许编辑文字，避免进入既不能编辑又不能绘图的状态；准备过程显示提示，失败可重试。只读端不会执行恢复。

example 的恢复回调保存已加载文档的 Y.Doc 快照，受控重新入房后等待目标实例实际完成 setup，再恢复焦点、合并本地未完成上传的文字，并恢复原控制者的视口控制权。`WindowManager.mount` / Appliance 初始化完成不保证所有 App 已完成 setup，不能直接取实例后就开始切换。恢复不调用 `closeApp` / `addApp`，保持原 appId 与文档数据。

宿主调用约定及回调类型见 [使用说明](annotation-viewport.md)。本轮没有改动 White SDK、WindowManager、Appliance 或 SpriteJS 的工作区源码。

## 验证

| 检查 | 结果 |
| --- | --- |
| `pnpm test` | 6/6 |
| `pnpm types` | 通过 |
| `pnpm exec tsc -p example/tsconfig.json` | 通过 |
| `pnpm build` | 通过 |
| `pnpm example:build` | 通过 |
| `git diff --check` | 通过 |
| `test/browser-pencil.cjs` | 10/10 |
| `test/browser-acceptance.cjs` | 20/20（含 1 个完成汇总项） |
| `test/browser-migration.cjs` | 5/5 |
| `test/browser-tools.cjs` | 6/6 |

在独立 Chrome 会话和真实 White 测试房间验证：

- 普通新建文档：悬浮按钮可用，点击 pencil 后鼠标能实际绘制；切回文档后恢复文字编辑；顶部 pencil 同样能绘制新笔迹。
- 使用普通标题创建缺少 View 的同类文档：保持文字可编辑、按钮可点击；点击悬浮按钮后自动恢复 View，appId、正文及已持久化 Yjs 更新 key / bytes 完全相同，并可实际绘制。
- 顶部 pencil 同样会执行恢复；紧接着输入后立即切换，最后输入的文字仍保留。
- 每次绘图同时检查新增批注锚点和实际 Canvas 红色像素，避免把历史笔迹或纯 Storage 更新当成新绘制。最后一次绘图读取到 1158 个红色像素，并查看截图确认红色线条可见。
- 新 SDK 上重新完成三种窗口尺寸的正文/视口/camera/笔迹同步、只读、接管、重入、文字锚点插入/删除、真实键盘穿透，以及 shape、滚轮、hand 和缩放光标回归。

## 本地证据与边界

以下路径相对于仓库根目录，均位于被 Git 忽略的 `output/`：

- `output/playwright/pencil.json`：本次 10 项检查，及最后一次绘制的像素数。
- `output/playwright/pencil-recovery.png`：恢复正文和即时输入后实际绘制的红色线条。
- `output/playwright/sdk-2.16.63-acceptance.json`、`sdk-2.16.63-migration.json`、`sdk-2.16.63-tools.json`：31 项回归检查。
- `output/pencil-build.log`、`output/pencil-example-build.log`：构建日志。

测试控制台仍有 White SDK 可选 `agora-foundation` 日志模块回退 Argus 的诊断。原有批注整体锚定、插件适配版本、固定共同区域、中文字体包体和仅覆盖 Chrome 等边界见 [初次验收记录](validation-2026-11-27.md)，本次不扩大这些保证。

代码更新后，已打开的浏览器需刷新并重新加入同一房间，才能使用新的 SDK 和工具切换逻辑。
