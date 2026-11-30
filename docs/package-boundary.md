# Quill 与宿主依赖的边界

本次核查日期：2026-11-30。Quill 基线为 `49f8402`。

根目录 `package.json` 同时服务库开发和 example。依赖声明不等于打进 bundle；是否打入取决于源码导入与构建配置，是否由使用方安装则取决于生产依赖和 peer 声明。

| 包 | Quill 中的声明 | 用途 | Quill 库中的运行时代码 |
| --- | --- | --- | --- |
| `white-web-sdk@2.16.63` | devDependency；另有可选 peer `^2.16.63` | example 初始化 SDK / Room | 不包含 |
| `@netless/appliance-plugin@1.1.45` | devDependency；另有可选 peer `^1.1.45` | example 初始化插件、Worker 与几何适配器 | 不包含 |
| `@netless/window-manager@1.0.25` | devDependency；另有可选 peer `>=1.0.12` | example 初始化容器；库的类型检查 | 不包含；仅 `import type` |

`@netless/app-quill` 的生产 dependencies 为 KaTeX、Quill、quill-cursors、y-quill、Yjs，以及公开类型声明需要的 `@wopjs/disposable` 和 `lib0`。后两项在 1.0.0 发布检查时移入生产依赖，避免使用方缺少声明引用的模块。发布的 package.json 会保留 devDependencies 元数据，使用方安装此包不会因此安装这些开发依赖。未配置 bundledDependencies，不将 node_modules 放进 tarball。example 和本地凭据不进入发布包。

## 本次修正

核查前，现有 ESM / CJS source map 没有这三个宿主包，源码也只有 WindowManager 类型导入；没有发现它们已被嵌入库。需要修正的是后续构建和安装的边界：

- 原 WindowManager 是必选 peer，npm 等包管理器可能自动补装它及其 SDK 依赖。现将 WindowManager、White SDK 和 Appliance 均声明为可选 peer，避免只安装 Quill 时拉入宿主包；开发依赖仍固定原版本，TypeScript 接入使用宿主提供的 WindowManager 类型。
- ESM / CJS 和 IIFE 的 Rollup、esbuild 均显式排除三个宿主包及其子路径。IIFE 继续打包编辑器依赖，ES5 由同一 IIFE 转换。
- esbuild 构建检查整个依赖图：宿主包出现值导入、side-effect 导入或已解析模块输入时，直接失败。包括间接依赖引入宿主和 `dist/...` 子路径，不能静默生成含宿主运行时的包。类型导入在编译时擦除，正常通过。
- example 的 Vite 构建单独执行，继续包含运行白板所需的三个宿主包和 Worker；库构建只从 `src/index.ts` 进入，不从 example 进入。

宿主通过 `setup(context)` 提供 AppContext、Room、View 和 Storage，Quill 不初始化另一套 SDK / WindowManager / Appliance。WindowManager 项目可以依赖 Quill；Quill 对它的反向引用保留为可选类型契约，不构成 JavaScript 的运行时导入循环。

## 验证

```sh
pnpm test
pnpm build
pnpm exec tsc -p example/tsconfig.json
pnpm example:build
pnpm check:package
```

- 9/9 测试通过：原 5 项同步测试，以及真实库入口依赖图、无宿主安装的类型擦除、外置包 / 子路径误导入和已解析宿主代码误打包的检查。
- 库的 CJS、ESM、IIFE、ES5 和类型声明构建通过；example 类型检查和 Vite 构建通过。库构建会执行上述依赖图检查。
- `check:package` 实际生成 npm tarball 并检查 manifest 与文件列表，确认三个宿主包都声明为可选 peer、四种 JS 产物存在、构建辅助文件完整，无 example / 本地配置 / node_modules。
- 从 tarball 分别创建普通 consumer 与名为 `@netless/window-manager` 的宿主 consumer，以 npm 默认 peer 处理方式解析生产依赖。三个宿主包均不出现在解析结果中，也没有第二套 WindowManager；包数量以本次 `verification.json` 为准。
- `pnpm install --lockfile-only --offline --ignore-scripts` 通过，不改变依赖版本或 lockfile；diff whitespace 检查通过。

包检查使用 `--package-lock-only --omit=dev --ignore-scripts`，验证的是实际 tarball 的依赖解析结果，不执行使用方生命周期脚本。构建产物、tarball SHA-256 和两个 consumer lockfile 保存在忽略目录 `output/package-boundary/`；最新汇总为 `verification.json`。本轮未改动宿主仓库、未重启此前已关闭的测试服务，也未运行完整 WindowManager 项目的构建或房间回归。
