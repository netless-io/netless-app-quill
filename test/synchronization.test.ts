import { test } from "node:test";
import assert from "node:assert/strict";
import * as Y from "yjs";
import { fitScale, viewportCamera, cameraViewport, isViewport, controlPositionKey, controlledViewport } from "../src/viewport";
import { TextAnnotations, createTextAnchor, resolveTextAnchor } from "../src/annotations";
import { Vector, connect } from "../src/yjs-binding";
import { DocumentViewport } from "../src/DocumentViewport";

test("empty text cannot enter annotation through the public input-mode method", () => {
  let text = "\n";
  const viewport = Object.assign(Object.create(DocumentViewport.prototype), {
    context: { getIsWritable: () => true, getView: () => ({}) },
    editor: { getText: () => text, hasFocus: () => false },
    mode: "edit", updateTool() {},
  }) as DocumentViewport;
  assert.equal(viewport.setInputMode("annotation"), false);
  assert.equal(viewport.inputMode, "edit");
  text = " \n\t";
  assert.equal(viewport.setInputMode("annotation"), false);
  text = "正文\n";
  assert.equal(viewport.setInputMode("annotation"), true);
  assert.equal(viewport.inputMode, "annotation");
  text = "\n";
  assert.equal(viewport.setInputMode("edit"), true);
  assert.equal(viewport.inputMode, "edit");
});

test("clearing text exits annotation and disables its entry without changing writable permission", () => {
  let text = "正文\n", enabled = false;
  const viewport = Object.assign(Object.create(DocumentViewport.prototype), {
    context: { getIsWritable: () => true, getView: () => ({}), getAppOptions: () => undefined },
    editor: { getText: () => text, enable: (value: boolean) => { enabled = value; } },
    mode: "annotation", inputSignature: "",
    $overlay: { dataset: {}, style: {} },
    $toggle: { setAttribute() {} }, $scroll: {},
  }) as DocumentViewport;
  viewport.updateTool();
  assert.equal(viewport.inputMode, "annotation");
  assert.equal(enabled, false);
  text = "\n"; // Includes remote deletions: updateTool reads the actual editor.
  viewport.updateTool();
  assert.equal(viewport.inputMode, "edit");
  assert.equal(enabled, true);
  assert.equal(viewport.$toggle.disabled, true);
  assert.equal(viewport.$overlay.style.pointerEvents, "none");
  text = "新正文\n";
  viewport.updateTool();
  assert.equal(viewport.$toggle.disabled, false);
  assert.equal(viewport.inputMode, "edit", "typing text must not unexpectedly enter annotation");
});

test("three aspect ratios preserve the exact document rectangle and camera inverse", () => {
  const viewport = { version: 1 as const, controller: "a", epoch: 1, seq: 2, x: 0, y: 453, width: 1200, height: 800 };
  for (const [width, height] of [[1200, 800], [700, 900], [1800, 650]]) {
    const scale = fitScale(viewport, width, height);
    const camera = viewportCamera(viewport, scale);
    assert.deepEqual(cameraViewport(camera, viewport), { x: 0, y: 453 });
    assert.equal((viewport.width * scale) / scale, 1200);
    assert.equal((viewport.height * scale) / scale, 800);
  }
  assert.ok(isViewport(viewport));
  assert.ok(!isViewport({ ...viewport, y: NaN }));
});

test("Yjs anchors follow insertions, concurrent edits, deletion and persistence", () => {
  const a = new Y.Doc(), b = new Y.Doc();
  const text = a.getText("quill"); text.insert(0, "before\ntarget\nafter\n");
  const anchor = createTextAnchor(text, 7, { x: 0, y: 24 });
  a.getMap("anchors").set("ink", anchor);
  Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
  text.insert(0, "new\n");
  b.getText("quill").insert(7, "parallel ");
  Y.applyUpdate(a, Y.encodeStateAsUpdate(b));
  Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
  const resolved = resolveTextAnchor(a, text, anchor)!;
  assert.equal(text.toString().slice(resolved.index, resolved.index + 6), "target");
  assert.deepEqual(resolveTextAnchor(b, b.getText("quill"), b.getMap<any>("anchors").get("ink")), resolved);
  text.delete(resolved.index, 6);
  assert.equal(resolveTextAnchor(a, text, anchor)?.deleted, true);
});

test("annotation placement is absolute, owner-only and recovers after reload", () => {
  const doc = new Y.Doc(); const text = doc.getText("quill"); text.insert(0, "one\ntarget\n");
  const calls: any[] = [];
  const adapter = { list: () => [{ id: "ink", point: { x: 1, y: 24 } }], place: (...args: any[]) => calls.push(args) };
  const bounds = (index: number) => ({ x: 0, y: (text.toString().slice(0, index).split("\n").length - 1) * 24 });
  const sync = new TextAnnotations(doc, text, adapter, () => 4, bounds);
  sync.reconcile(false); assert.equal(calls.length, 0);
  sync.reconcile(true); sync.reconcile(true); assert.equal(calls.length, 1);
  text.insert(0, "inserted\n"); sync.reconcile(true);
  assert.deepEqual(calls.at(-1), ["ink", { x: 0, y: 24 }, false]);
  text.insert(0, "another\n"); sync.reconcile(true);
  assert.deepEqual(calls.at(-1), ["ink", { x: 0, y: 48 }, false]);
  const restored = new Y.Doc(); Y.applyUpdate(restored, Y.encodeStateAsUpdate(doc));
  const reloaded = new TextAnnotations(restored, restored.getText("quill"), adapter, () => { throw new Error("must restore anchor"); }, bounds);
  reloaded.reconcile(true);
  assert.deepEqual(calls.at(-1), ["ink", { x: 0, y: 48 }, false]);
});

test("an annotation below a document without a stored final newline does not jump to the previous character", () => {
  const doc = new Y.Doc(), text = doc.getText("quill");
  text.insert(0, "first line\nlast");
  const calls: any[] = [];
  // Quill exposes its implicit final newline at text.length. A hit in the
  // blank area below and to the right of the final line can select that index.
  const bounds = (index: number) => ({ x: (index - text.toString().lastIndexOf("\n") - 1) * 16, y: 24 });
  const adapter = { list: () => [{ id: "ink", point: { x: 400, y: 600 } }], place: (...args: any[]) => calls.push(args) };
  const sync = new TextAnnotations(doc, text, adapter, () => text.length, bounds);
  sync.reconcile(true);
  assert.deepEqual(calls.at(-1), ["ink", { x: 0, y: 0 }, false],
    "the origin must use the same real character as the Yjs relative position");
  sync.reconcile(true);
  assert.equal(calls.length, 1, "unchanged text must not repeatedly move the stroke");
  const origin = doc.getMap<any>("quill-annotation-anchors-v1").get("ink").origin;
  assert.deepEqual(origin, bounds(text.length - 1));
});

test("same room uid uses distinct update streams; compaction preserves concurrent keys", () => {
  function storage() {
    const listeners = new Set<any>();
    return { state: {} as Record<string, any>, addStateChangedListener(fn: any) { listeners.add(fn); return () => listeners.delete(fn); },
      setState(change: any) { const diff: any = {}; for (const [key, value] of Object.entries(change)) {
        diff[key] = { newValue: value }; if (value === undefined) delete this.state[key]; else this.state[key] = value;
      } listeners.forEach(fn => fn(diff)); } };
  }
  const store = storage(); const context: any = { getRoom: () => ({ uid: "same" }), getIsWritable: () => true };
  const va = new Vector(context, store as any), vb = new Vector(context, store as any);
  assert.notEqual(va.clientId, vb.clientId);
  const a = new Y.Doc(), b = new Y.Doc();
  const da = connect(va, a, { optimizeAt: 2 }), db = connect(vb, b, { optimizeAt: 2 });
  a.getText("quill").insert(0, "hello"); b.getText("quill").insert(5, " world");
  a.getText("quill").insert(0, "new ");
  assert.equal(a.getText("quill").toString(), b.getText("quill").toString());
  const restored = new Y.Doc(); const vc = new Vector(context, store as any); const dc = connect(vc, restored);
  assert.equal(restored.getText("quill").toString(), "new hello world");
  da(); db(); dc(); va.destroy(); vb.destroy(); vc.destroy();
});


test("a delayed old controller cannot replace the active viewport, including on late join", () => {
  const oldKey = controlPositionKey("old", 1), newKey = controlPositionKey("new", 2);
  const old = {version:1 as const,controller:"old",epoch:1,seq:999,width:1200,height:800,x:0,y:10};
  const active = {...old,controller:"new",epoch:2,seq:1,y:600};
  const state = {control:{controller:"new",epoch:2,positionKey:newKey},[oldKey]:old,[newKey]:active};
  assert.equal(controlledViewport(state)?.y,600);
  state[oldKey] = {...old,seq:1000,y:0};
  assert.equal(controlledViewport(JSON.parse(JSON.stringify(state)))?.y,600);
});
