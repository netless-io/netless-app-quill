import { WhiteWebSdk } from "white-web-sdk";
import type { Room } from "white-web-sdk";
import { WindowManager } from "@netless/window-manager";
import { ApplianceMultiPlugin, ApplianceNames, type AppliancePluginInstance } from "@netless/appliance-plugin";
import fullWorker from "@netless/appliance-plugin/dist/fullWorker.js?raw";
import subWorker from "@netless/appliance-plugin/dist/subWorker.js?raw";
import "@netless/window-manager/dist/style.css";
import "@netless/appliance-plugin/dist/style.css";
import { NetlessAppQuill, quillSceneOptions } from "../../src";
import type { QuillEditor } from "../../src/QuillEditor";
import { applianceAnnotations } from "./appliance-annotations";
import "./style.css";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const field = (id: string) => $<HTMLInputElement>(id);
const status = (message: string) => { $("status").textContent = message; };
field("appid").value = import.meta.env.VITE_APPID || import.meta.env.VITE_APPIDENTIFIER || "";
field("uuid").value = import.meta.env.VITE_ROOM_UUID || "";
field("token").value = import.meta.env.VITE_ROOM_TOKEN || "";
try {
  const saved = JSON.parse(sessionStorage.getItem("quill-example-room") || "null");
  if (saved) for (const id of ["appid", "uuid", "token", "region", "role"]) {
    field(id).value = id === "role" ? saved[id] === "reader" ? "reader" : "writer" : saved[id];
  }
} catch { /* Ignore invalid session data. */ }
const instances = new Map<string, QuillEditor>();
let room: Room | undefined, manager: WindowManager | undefined, plugin: AppliancePluginInstance | undefined;
let activeId = "";
const workerUrls = [fullWorker, subWorker].map(source => URL.createObjectURL(new Blob([source], { type: "text/javascript" })));

async function join() {
  if (room) await leave();
  status("正在入房…");
  sessionStorage.setItem("quill-example-room", JSON.stringify(Object.fromEntries(
    ["appid", "uuid", "token", "region", "role"].map(id => [id, field(id).value]))));
  const role = field("role").value;
  await WindowManager.register({ kind: "Quill", src: {
    ...NetlessAppQuill,
    setup(context) {
      const instance = NetlessAppQuill.setup(context) as QuillEditor;
      instances.set(context.appId, instance);
      activeId = context.appId;
      context.emitter.on("destroy", () => { instances.delete(context.appId); });
      return instance;
    },
  }, appOptions: {
    isAnnotationReady: context => !!plugin?.currentManager?.isServiceSyncReady(context.appId) && !plugin.currentManager.isToolChangePending,
    annotationAdapter: context => plugin ? applianceAnnotations(plugin, context) : undefined,
  } });
  const sdk = new WhiteWebSdk({ appIdentifier: field("appid").value.trim(), region: field("region").value as any, useMobXState: true });
  const uid = crypto.randomUUID();
  room = await sdk.joinRoom({
    uuid: field("uuid").value.trim(), roomToken: field("token").value.trim(),
    uid, userPayload: { uid, nickName: role }, isWritable: role !== "reader",
    useMultiViews: true, invisiblePlugins: [WindowManager as any, ApplianceMultiPlugin],
    disableMagixEventDispatchLimit: true,
  });
  manager = await WindowManager.mount({ room, container: $("whiteboard"), cursor: true, supportAppliancePlugin: true });
  plugin = await ApplianceMultiPlugin.getInstance(manager as any, { options: {
    cdn: { fullWorkerUrl: workerUrls[0], subWorkerUrl: workerUrls[1] },
    extras: { useWorker: "auto", useSimple: true, cursor: { enable: true } },
  } });
  for (const instance of instances.values()) { await instance.ready; instance.attachAnnotationAdapter(); }
  if (room.isWritable) room.setMemberState({ currentApplianceName: ApplianceNames.clicker, strokeColor: [214, 39, 49], strokeWidth: 3 } as any);
  manager.setMaximized(true);
  $("tools").hidden = false;
  $("join-form").hidden = true;
  for (const id of ["add-quill", "add-legacy", "sample"]) $<HTMLButtonElement>(id).disabled = !room.isWritable;
  document.querySelectorAll<HTMLButtonElement>("[data-tool]").forEach(button => { button.disabled = !room!.isWritable; });
  status(`已入房 · ${room.isWritable ? "可写" : "只读"} · ${room.isWritable ? "可编辑、绘制和滚动文档" : "查看同步内容"}`);
}
async function leave() {
  const previous = room;
  const previousManager = manager;
  const previousPlugin = plugin;
  room = undefined; plugin = undefined;
  if (previous) await previous.disconnect();
  await previousPlugin?.currentManager?.destroy({ preserveStorage: true });
  previousManager?.destroy();
  manager = undefined; instances.clear(); activeId = "";
  $("whiteboard").replaceChildren();
  $("tools").hidden = true; $("join-form").hidden = false;
}
async function add(legacy = false) {
  if (!manager || !room?.isWritable) return;
  activeId = await manager.addApp({ kind: "Quill", options: {
    title: legacy ? "纯文档（无白板批注）" : "协作文档与批注",
    ...(legacy ? {} : quillSceneOptions(crypto.randomUUID())),
  }, attributes: { layout: { width: 1200, height: 800 } } }) || "";
}
function current() { return instances.get(manager?.focused || activeId) || instances.get(activeId) || [...instances.values()].at(-1); }
function sample() {
  const editor = current()?.editor;
  if (!room?.isWritable || !editor) return;
  editor.setText(Array.from({ length: 90 }, (_, i) => `第 ${String(i + 1).padStart(2, "0")} 段 · 协作文档：文字、批注与视口应在不同窗口中保持对齐。\n`).join(""), "user");
}
const run = (action: () => Promise<unknown>) => { void action().catch(error => { console.error(error); status(`操作失败：${error.message}`); }); };
$("join-form").addEventListener("submit", event => { event.preventDefault(); run(join); });
$("demo-room").addEventListener("click", () => run(async () => {
  if (!field("appid").value.trim()) throw new Error("请先填写 App Identifier");
  const response = await fetch(`/demo-api/room/create?region=${field("region").value}`, { method: "POST" });
  if (!response.ok) throw new Error(`测试房间服务 ${response.status}`);
  const data = await response.json();
  field("uuid").value = data.roomUUID; field("token").value = data.roomToken;
  await join();
}));
$("add-quill").addEventListener("click", () => run(() => add()));
$("add-legacy").addEventListener("click", () => run(() => add(true)));
$("sample").addEventListener("click", sample);
$("rejoin").addEventListener("click", () => run(join));
$("disconnect").addEventListener("click", () => run(leave));
document.querySelectorAll<HTMLButtonElement>("[data-tool]").forEach(button => button.addEventListener("click", () => {
  if (!room?.isWritable) return;
  room.setMemberState({ currentApplianceName: button.dataset.tool as any });
}));

// Intentionally no token in diagnostics. The instance accessor supports manual acceptance.
(window as any).quillExample = {
  current, instances, add, sample, join, leave,
  get room() { return room; }, get manager() { return manager; }, get plugin() { return plugin; },
  diagnostics() {
    const instance = current();
    return { appId: instance?.context.appId, textLength: instance?.editor.getLength(),
      viewport: instance?.viewport.snapshot, scale: instance?.viewport.scale,
      camera: instance?.context.getView()?.camera, writable: room?.isWritable,
      tool: room?.state.memberState.currentApplianceName,
      notes: plugin?.currentManager?.collector?.storage[instance?.context.appId || ""] };
  },
};
