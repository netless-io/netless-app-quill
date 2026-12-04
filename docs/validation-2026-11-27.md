# Quill 批注与共同视口验收记录

> 权限策略已更新：只保留可写 / 只读，任意可写端均可滚动同步，无需接管。当前权限行为与复验见 [权限验收](validation-permissions-2026-11-27.md)；本页保留当时的测试证据。

> 历史阶段记录。后续按用户约定移除了缺失 scenePath 的自动迁移与恢复，无 scenePath 时不显示悬浮 pencil。当前行为与验收以 [纯文档兼容策略](validation-legacy-policy-2026-11-27.md) 为准。

- 日期：2026-11-27（Asia/Shanghai）
- 分支：`codex/quill-annotation-shared-viewport`
- 代码基线：`f5f7bc945851c093a167542b456bf82e2f392464`
- 结论：本记录列出的 6 个单测、31 个浏览器检查项、类型检查和两种构建通过。改动保留在本地，未提交、未发布。

后续已更新 White SDK 2.16.63 并修复 pencil 切换及 View 恢复入口，追加 10 项针对性检查、复跑本页 31 项浏览器检查，见 [后续复验记录](validation-pencil-2026-11-27.md)。本页保留初次验收的依赖基线。

## 环境与依赖

示例使用 Chrome、Vite `http://127.0.0.1:3038`，通过真实 White 测试房间进行验证。测试只使用本任务创建的房间与文档。浏览器检查由 Playwright CLI 的 `run-code` 执行，脚本保存在 `test/browser-*.cjs`。

| 依赖 | 版本 |
| --- | --- |
| white-web-sdk | 2.16.59 |
| @netless/window-manager | 1.0.25 |
| @netless/appliance-plugin | 1.1.45 |
| @fontsource/noto-sans-sc | 5.2.8 |

上述依赖由仓库根目录锁文件统一管理。未修改工作区内的 White SDK、WindowManager、Appliance 或 SpriteJS 仓库。

## 自动检查

| 命令 | 结果 |
| --- | --- |
| `pnpm test` | 6/6 通过 |
| `pnpm types` | 通过 |
| `pnpm exec tsc -p example/tsconfig.json` | 通过 |
| `pnpm build` | 通过 |
| `pnpm example:build` | 通过 |
| `git diff --check` | 通过 |

单测覆盖固定视口与 camera 换算、Yjs 锚点的并发编辑/删除/持久化、批注绝对位移与控制权、存量迁移幂等与数据保留、同 uid 多实例更新及压缩、旧控制者延迟位置隔离。

## 真实浏览器验收

`test/browser-acceptance.cjs` 的 20 个检查项通过（含 1 个完成汇总项）。使用演示者、编辑跟随端、只读端，初始窗口分别为 1400×1000、740×1000、1680×760。

- 三端恢复相同 appId 和正文，逻辑正文区域统一为 1200×800；滚动到文档坐标 y=320 时，三端顶部/底部文字 index 均为 420/1470。fit scale 分别为 0.9、0.405、0.76625，camera centerY 均为 720。
- 使用真实鼠标绘制 pencil，读取 Canvas 红色像素验证三端均有笔迹，文档位置差小于 1 像素；验证并非只比较 Storage。
- 前插两段正文后，笔迹随锚定文字整体下移约 51.2 文档像素；滚动与 resize 后位置保持对齐。
- 验证实际悬浮按钮、外部 shape/selector 切换，以及 clicker/selector 下点击和键盘输入能够穿过白板层到达 Quill。
- 直接移动 WhiteboardView camera 会同步正文视口；跟随端不能发布位置；接管后旧控制者的位置不能覆盖新位置。
- 只读端保持不可写；重新入房后恢复相同正文、视口与真实笔迹。
- 删除锚定文字后，三端对应红色笔迹像素数均为 0。

`test/browser-migration.cjs` 的 5 个检查项通过：

- 构造有正文、无 View 的存量实例。
- 受控重入后保留 appId 与正文。
- 迁移前后原 Yjs 更新的 key 和字节内容完全相同。
- 恢复唯一场景和独立 View。
- 恢复的旧文档可使用真实 pencil 绘制。

`test/browser-tools.cjs` 的 6 个检查项通过：

- shape 工具绘制并持久化真实矩形，截图确认可见。
- 批注模式滚轮可滚动正文。
- hand 拖动 60 逻辑像素后，正文 scroll 约增加 60，且没有新增笔迹。
- 在 1100×800、800×1000 两种窗口下，远端光标和选区与正文对齐，最大测量误差约 0.0035 像素。

## 本地证据

以下路径相对于仓库根目录。`output/` 被 Git 忽略，保留于本地供复核；原始浏览器日志可能含测试房间配置，不应公开上传。

| 文件 | 内容 |
| --- | --- |
| `output/playwright/acceptance.json` | 三端 20 个检查项、视口与 camera 数值 |
| `output/playwright/migration.json` | 存量 5 个检查项 |
| `output/playwright/tools.json` | 工具及缩放光标 6 个检查项 |
| `output/playwright/client-1.png`、`client-2.png`、`client-3.png` | 三种窗口的正文与笔迹 |
| `output/playwright/legacy-recovered.png` | 存量文档恢复 View |
| `output/playwright/shape-and-tools.png` | shape 绘制与工具验证 |
| `output/build.log`、`output/example-build.log` | 两种构建日志 |

## 边界与后续事项

- 每笔/图形整体绑定最近的 Yjs 字符身份，正文编辑后按绝对偏移平移，保留原形状。不会逐字变形或自动拉伸圈画范围；删除锚定字符后隐藏但保留数据，文字 undo 后的重新关联不作保证。
- Appliance 几何桥接固定适配 1.1.45，使用该版本 Collector 和本地服务渲染接口。宿主须提供同等适配器；插件升级时需重新验收。
- 严格共同区域通过固定逻辑排版、fit scale 和留白实现；独立水平平移与任意 zoom 受限。自定义字体、图片和样式须保证各端一致。本次只覆盖 Chrome，未覆盖移动端浏览器。
- 构建将完整中文字体内联，未压缩 ESM 约 8.5 MB、IIFE 约 9.4 MB，存在包体代价。构建还报告大 chunk、Browserslist 数据陈旧及 named/default export 提示，不影响本次构建结果。
- 测试期间控制台出现 White SDK 可选 `agora-foundation` 日志模块不可用、回退 Argus 的诊断；曾出现一次 `mainView` camera transport timeout。后续文档 View 的 camera、重入和工具运行检查通过。上述诊断保留在本地原始日志，不能据本次功能检查宣称 SDK 控制台无错误。
- 公共测试房间服务仅用于示例开发，生产宿主仍需自己的凭据与授权流程。存量在线实例需要受控重入，混用旧版 Quill 客户端的场景未纳入兼容保证。
