# @netless/app-quill 1.0.0 发布检查

日期：2026-11-30。源码基线：`49f8402`，包含后续宿主依赖边界修复。

## 版本与依赖

- 包版本与构建内版本均为 `1.0.0`，发布到公共 npm registry，正式 dist-tag 使用 `latest`。
- `white-web-sdk: ^2.16.63`、`@netless/appliance-plugin: ^1.1.45`、`@netless/window-manager: >=1.0.12` 都是可选 peer，由宿主提供，不进入库的 JavaScript bundle。
- example 保留三个宿主包的开发固定版本；库公开类型需要的 `@wopjs/disposable` 与 `lib0` 列入生产依赖。消费端实装检查曾发现前者缺失，已修复并复验。
- 发布包含 CJS、ESM、IIFE、ES5、类型声明与 CHANGELOG；不包含 example、凭据、node_modules 或测试日志。

## 验证

- `pnpm test`：9/9 通过。
- `pnpm build`：四种 JS 产物及声明生成通过；库构建的完整依赖图检查通过。
- `pnpm exec tsc -p example/tsconfig.json`、`pnpm example:build`：通过。
- `pnpm check:package`：实际 tarball 的文件列表、三个可选 peer、公开声明依赖和两个 consumer 的生产依赖解析通过。两类 consumer 均解析 18 个包，未额外解析三个宿主包。
- 系统临时目录中实际安装 tarball 后，使用宿主 WindowManager 类型检查 Quill 导出，通过。检查启用 `skipLibCheck=false`、`lib=ESNext,DOM`；`noImplicitAny=false` 与本项目一致，适配上游 SDK 的声明环境。
- 从上述实际 consumer 打包浏览器 ESM，通过，依赖图 754 个输入模块，三个宿主运行时输入为 0。
- 继承 2026-11-27 的 [49 项真实 Chrome 功能检查](validation-permissions-2026-11-27.md)。本轮主要调整依赖 / 发布配置，没有重新运行房间验收；未扩展移动端验证结论。

正式发布应使用源码提交后重新生成并核验的同一个 tarball。执行记录、最终 SHA-256、npm registry 及远端 tag 回读结果保留于 workspace 的 `ai/records/2026/` 和 `docs/releases/2026/`。

## 接入

```sh
npm install @netless/app-quill@1.0.0
```

宿主按自己的版本策略提供 SDK、WindowManager 与 Appliance，并每端注册 Quill。需要批注时，创建实例须使用全局唯一 scenePath；无 scenePath 的历史实例继续为纯文档。详见 [批注接入](annotation-viewport.md)、[依赖边界](package-boundary.md) 与 [CHANGELOG](../CHANGELOG.md)。
