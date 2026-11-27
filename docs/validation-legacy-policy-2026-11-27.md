# 历史纯文档与教具监听验收

> 权限策略已更新：只保留可写 / 只读，任意可写端均可滚动同步，无需接管。当前权限行为与复验见 [权限验收](validation-permissions-2026-11-27.md)；本页保留当时的测试证据。

- 日期：2026-11-27（Asia/Shanghai）
- 分支：`codex/quill-annotation-shared-viewport`
- 依赖：White SDK 2.16.63、WindowManager 1.0.25、Appliance 1.1.45，本轮保持不变。

## 当前行为

以保存的 App 配置为准。没有 `options.scenePath` 的历史实例不创建或挂载 View，不显示悬浮 pencil，仍按权限编辑文字；Room 切到 pencil 时不会拦截该文档的输入。入房不补 scenePath，也不提供自动恢复回调。

已有 scenePath 的实例还原自身 View，悬浮按钮与宿主工具栏只调用 `room.setMemberState`。App 监听 Room 状态变化，切换 Quill 编辑和白板层事件路由。正常切换保持同一 Room、Quill 实例及 View，不重新入房。

本轮移除 `upgradeLegacyQuillApps`、`recoverAnnotationView`、自动重入恢复，以及对应迁移测试。新文档使用的 `quillSceneOptions` 移至 `src/scene-options.ts`。旧数据已存在的 scenePath 不回溯删除。

## 验收

| 检查 | 结果 |
| --- | --- |
| `pnpm test` | 5/5；移除了已不适用的迁移单测 |
| `pnpm types` | 通过 |
| `pnpm exec tsc -p example/tsconfig.json` | 通过 |
| `pnpm build` | 通过 |
| `pnpm example:build` | 通过 |
| `git diff --check` | 通过 |
| `test/browser-legacy.cjs` | 7/7 |
| `test/browser-pencil.cjs` | 5/5 |
| `test/browser-acceptance.cjs` | 20/20（含 1 个完成汇总项） |

合计 5 个单测和 32 个浏览器检查项通过。

使用独立 Chrome 会话和真实 White 测试房间。纯文档验收检查缺失 scenePath 时仍能编辑、悬浮按钮在 DOM 与视觉上隐藏、顶部切换 pencil 后实际键盘输入可达、不会生成 Canvas 或修改 options、不会隐式重入，手动重入后 appId/正文/Yjs 更新 key 和字节保留且仍无 View。最后确认同一房间中新建的带 scenePath 文档有 View 且显示按钮。

已有 View 的验收通过实际鼠标绘制和新增锚点/Canvas 像素确认悬浮与顶部 pencil 均能绘图；切回文档恢复编辑，并验证切换前后 Room、Quill 实例和 View 的对象身份完全相同。另执行三端正文、共同视口、camera、批注、只读、接管与重入回归。

## 本地证据

以下路径相对于仓库根目录，位于 Git 忽略的 `output/`：

- `output/playwright/legacy-policy.json`：7 项纯文档检查。
- `output/playwright/legacy-policy-pencil.json`：5 项绘制及同实例检查。
- `output/playwright/legacy-policy-acceptance.json`：三端回归检查。
- `output/playwright/legacy-text-only.png`：纯文档无悬浮 pencil，已查看截图。
- `output/playwright/pencil.png`：已有 View 的实际绘制。
- `output/legacy-policy-build.log`、`output/legacy-policy-example-build.log`：构建日志。

先前两份验收记录保留历史阶段证据，其中的自动迁移/恢复策略已被本页取代。原有批注整体锚定、固定共同区域、版本专属几何适配器、中文字体包体及 Chrome 覆盖范围等边界不变。
