# Quill 文档与白板批注 example

本示例直接使用 White Web SDK、WindowManager 和 Appliance Plugin，验证 Quill 编辑、批注、共同视口和历史纯文档兼容。

在仓库根目录执行：

```sh
pnpm install
cp .env.example .env.local
# 在 .env.local 填写 VITE_APPID，按需填写房间 UUID / Token。
pnpm example
```

打开 http://127.0.0.1:3038 ，创建测试房间或加入已有房间，再点击“新建文档”。用其他标签或窗口加入同一房间，选择可写或只读，检查不同窗口尺寸下的同步行为。任何可写端均可直接编辑、绘制和滚动同步文档；只读端只能查看，没有额外的接管操作。

依赖统一由根目录的 `package.json` 和 `pnpm-lock.yaml` 管理。构建示例使用 `pnpm example:build`。

根目录锁定的 White SDK、Appliance Plugin、WindowManager 属于开发依赖，供本示例和类型检查使用。它们会进入 example 自身的 Vite 产物；`@netless/app-quill` 的库构建独立执行，不打入这三个宿主包。三个包同时声明为可选 peer，由接入宿主提供，详见 [依赖边界](../docs/package-boundary.md)。

“新建文档”创建带白板批注的实例；“创建纯文档测试实例”模拟缺少 scenePath 的历史数据，仅编辑正文，不显示悬浮 pencil，不会自动补场景或重新入房。

接入、坐标约定和批注锚定边界见 [使用说明](../docs/annotation-viewport.md)；权限行为见 [权限验收](../docs/validation-permissions-2026-11-27.md)，纯文档兼容策略见 [兼容验收](../docs/validation-legacy-policy-2026-11-27.md)。
