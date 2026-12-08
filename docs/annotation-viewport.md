# Quill 文档批注与共同视口

需要白板批注的新实例使用独立的 scenePath 创建；`scenePath` 让 WindowManager 创建 View，Quill 内部还会显式 `mountView`。没有 scenePath 的历史实例保持纯文档模式，不显示悬浮 pencil，也不自动补场景或重新入房。本示例固定使用 `white-web-sdk@2.16.63`（2026-11-27 查询 npm 最新稳定版）、`@netless/window-manager@1.0.25`、`@netless/appliance-plugin@1.1.45`，三者由根目录统一安装，不再引入 fastboard。

上述固定版本均为开发依赖，供 example 和类型检查使用，不进入 Quill 库的运行时依赖或 bundle。三个宿主包同时声明为可选 peer，由接入方提供；库只接收宿主传入的 AppContext，WindowManager 仅有类型导入，SDK / Appliance 由宿主初始化。构建和 npm 安装边界见 [包验证说明](package-boundary.md)。

## 启动 example

```sh
pnpm install
cp .env.example .env.local
# 在 .env.local 填 VITE_APPID，按需填房间 UUID / Token。
pnpm example
```

打开 http://127.0.0.1:3038 。可以填已有房间，也可以用支持公共测试服务的 App Identifier 点击“创建测试房间”。测试房间服务通过 Vite 开发代理访问；生产环境应使用自己的后端提供房间凭据。凭据只留在当前标签的 sessionStorage 和被 Git 忽略的本地配置中。

权限与原 AppContext 保持一致，只依据 `context.getIsWritable()`：可写端可以编辑正文、绘制批注（实例具有 View 时）和滚动文档；只读端只能查看并跟随同步内容。任何可写端滚动、抓手拖动或移动 camera 都会同步正文和白板视口，不需要接管。没有额外的“编辑跟随者”角色或 `canControlViewport` 配置。示例只有可写、只读两个选项，业务授权应由宿主和服务端执行。

`WindowManager.register` 每端调用；`addApp` 由创建者调用一次。其他端通过房间属性恢复同一个 appId，不重复创建文档。

```ts
await WindowManager.register({
  kind: 'Quill',
  src: NetlessAppQuill,
  appOptions: {
    // 参考 example/src/appliance-annotations.ts：需在 Appliance 初始化完成后提供。
    annotationAdapter: context => applianceAnnotations(plugin, context),
    isAnnotationReady: context =>
      plugin.currentManager.isServiceSyncReady(context.appId) &&
      !plugin.currentManager.isToolChangePending,
  },
});
await manager.addApp({
  kind: 'Quill',
  options: { title: '协作文档', ...quillSceneOptions(crypto.randomUUID()) },
  attributes: { layout: { width: 1200, height: 800 } },
});
```

完整的 SDK 初始化、`useMultiViews`、InvisiblePlugin、WindowManager 挂载、Appliance worker 初始化顺序见 `example/src/main.ts`。重新入房还原的实例可能在 Appliance 就绪前完成 setup，宿主此时须在插件就绪后调用实例的 `attachAnnotationAdapter()`；example 已处理该时序。

宿主工具栏通过 `room.setMemberState({ currentApplianceName: "pencil" })` 选择白板教具。右上角按钮为当前客户端的 Quill 实例切换输入模式，默认是文档编辑。宿主在实例的 `ready` 完成后也可调用 `instance.viewport.setInputMode("edit")` 或 `instance.viewport.setInputMode("annotation")`。批注模式需要已有 View、写权限和非空正文（`editor.getText().trim()` 非空）；placeholder 和只有空白字符的正文不满足条件。

正文为空时，Quill 的批注切换按钮禁用，`setInputMode("annotation")` 返回 `false`，经 WindowManager 统一 `dispatchDocsEvent("setEditorMode", { mode: "annotation", target? })` 调用时同样拒绝。批注期间正文被本端或远端删空，当前实例自动回到 `edit`。重新输入正文只恢复按钮可用，不会自动切回批注；返回 `edit` 不要求正文非空。输入模式属于本客户端的实例状态，不改变房间写权限或当前教具。

Quill App 根据输入模式和 AppContext 写权限管理编辑器使能。宿主通过 `setInputMode()` 切换输入目标，并通过房间的写权限 API 控制可写状态。

## 坐标与输入约定

- 所有端使用相同的逻辑文档宽度、行高、内边距和随包提供的 Noto Sans SC 字体。物理窗口只改变 fit scale，留白补齐比例，因此不同窗口仍显示同一顶部、底部和行布局。自定义字体、样式或嵌入资源也必须在所有端一致。
- Toolbar 留在视口外。文档编辑模式下，批注继续显示，指针穿过整层 View 进入正文。白板批注模式下，View 接收指针并按当前教具处理，Quill 暂停本地编辑。`clicker` 处理白板指针，`selector` 选取批注对象。
- 编辑 DOM 按 fit scale 缩放；Canvas 保持实际 CSS 尺寸。Camera 为 `{centerX: W/2, centerY: scrollY+H/2, scale: fitScale}`，Canvas 不重复缩放。
- 纵向滚动条、滚轮、抓手和 View camera 移动都经过同一视口控制器。为保证各端显示相同文档区域，独立水平移动和缩放受限；调整宿主窗口大小只改变 fit scale。
- 视口状态写入独立 Storage，最多约 10 次/秒。多个可写端交互时，自动使用最近交互端的位置；不增加用户权限或接管步骤。内部仍使用 control 字段和独立 position key，隔离迟到的旧位置并避免多端重复发布批注位移。晚加入和重新入房先恢复文档和最新位置，不把暂时不足的 scrollHeight 回写成新位置。只读端的滚轮、滚动控件和输入不改变共享位置或正文。
- Quill 的字体、图片加载和排版变化会重新计算批注位置。缩放后的 Quill 光标与格式浮层也转换回逻辑坐标。

## 正文编辑后的批注跟随

每一笔/图形的文档位置绑定到最近的 Yjs 字符身份，并记录几何偏移。插入、删除前文、换行、文字格式或图片高度变化后，内部协调出的发布端重新求取该文字的位置，将笔迹按绝对偏移平移，同步到其他端。任意可写端编辑或绘制时都会自动参与这一协调，不需要单独授权。锚点与正文在同一个 Y.Doc 中持久化，其他端或重入端可恢复，不累计平移误差。

新建锚点时，字符相对位置和原点坐标使用同一个有效字符 index，避免命中 Quill 隐含末尾换行时在首次协调后产生整笔横移。已有持久化锚点继续按原记录恢复，本修复不迁移其历史 origin，也不自动复位此前已错位的批注。

批注作为一个图形整体跟随锚点，保留原形状；不会按每个字符扭曲路径或把圈画自动拉伸成新段落的外框。锚定字符被删除时，批注保留数据并隐藏，避免落到无关正文上；重新输入相同文字不会按字符串猜测重新绑定。文本 undo 的重新关联不作保证。若业务需要整段范围标记自动扩展，应另外使用文本范围标记。

`AnnotationAdapter` 负责列出笔迹并应用绝对位移。示例适配器隔离了 Appliance 1.1.45 的 Collector 和本地服务渲染接口，保留原始几何和颜色。公共 `updateElement` 只支持样式，不能替代此适配器。更换插件版本必须验证适配器；其他宿主应提供等价的几何桥接，否则只有文档视口与普通 Canvas 批注，不会自动获得正文锚定。

## 历史纯文档

房间中保存的 Quill 实例如果没有 `options.scenePath`，按原数据还原为纯文档。保留原 appId、options 和 Yjs 正文；隐藏悬浮批注按钮，外部教具切换不会拦截正文输入。重新入房后仍保持该行为。

已移除自动升级场景、恢复回调和通过重新入房补 View 的逻辑。example 的“创建纯文档测试实例”用于验证兼容；“重新入房”只执行普通连接生命周期。已有 scenePath 的实例仍还原自身 View，并支持原有批注和视口同步。

## 验证

```sh
pnpm test
pnpm types
pnpm exec tsc -p example/tsconfig.json
pnpm build
pnpm example:build
```

浏览器验收脚本是 Playwright CLI 的 `run-code` 函数，不依赖 Playwright Test。先在独立测试房间入房，再执行：

```sh
npx @playwright/cli --session quill open http://127.0.0.1:3038 --headed
# 在该浏览器中创建或加入测试房间。
npx @playwright/cli --session quill run-code --filename test/browser-acceptance.cjs
npx @playwright/cli --session quill run-code --filename test/browser-legacy.cjs
npx @playwright/cli --session quill run-code --filename test/browser-tools.cjs
npx @playwright/cli --session quill run-code --filename test/browser-pencil.cjs
```

验收脚本会新建测试文档，只清理同一标签已记录的上轮测试 appId，并创建/关闭同一自动化浏览器中的其他可写、只读标签。请在独立测试会话执行。截图与原始数值保存在 `output/playwright/`，不进入 Git。当前权限行为见 [可写 / 只读验收](validation-permissions-2026-11-27.md)，历史纯文档兼容见 [兼容验收](validation-legacy-policy-2026-11-27.md)；其他验收记录保留此前实现阶段的证据。
