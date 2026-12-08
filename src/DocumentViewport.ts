import type Quill from "quill";
import type { AppContext } from "./yjs-binding";
import type { QuillAppOptions } from "./app-quill";
import { cameraViewport, fitScale, controlledViewport, controlPositionKey, sessionId, validLayout, viewportCamera, type ViewportSnapshot } from "./viewport";

const PENCIL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m16 3 5 5-12 12-6 1 1-6L16 3Zm-11 13 3 3M14 5l5 5"/></svg>';
const DOCUMENT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3H5v18h14V8l-5-5Zm0 0v6h5M8 13h8M8 17h6"/></svg>';

export type QuillInputMode = "edit" | "annotation";

export class DocumentViewport {
  readonly session = sessionId();
  readonly storage;
  readonly $host = document.createElement("div");
  readonly $stage = document.createElement("div");
  readonly $paper = document.createElement("div");
  readonly $overlay = document.createElement("div");
  readonly $toggle = document.createElement("button");
  readonly $scroll = document.createElement("input");
  snapshot: ViewportSnapshot;
  scale = 1;
  private mode: QuillInputMode = "edit";
  private dead = false;
  private timer = 0;
  private disposers: (() => void)[] = [];
  private resize: ResizeObserver;
  private pending = false;
  private inputSignature = "";
  private drag?: { y: number; scroll: number };

  constructor(readonly context: AppContext, readonly editor: Quill, container: HTMLElement, toolbar: HTMLElement) {
    const attributes = context.getAttributes() || {};
    const layout = validLayout(attributes.layout);
    this.storage = context.createStorage<Record<string, any>>(`${context.appId}-viewport`, {});
    this.snapshot = controlledViewport(this.storage.state) ||
      { ...layout, version: 1, controller: "", epoch: 0, seq: 0, x: 0, y: 0 };
    this.$host.className = "netless-app-quill-viewport";
    this.$stage.className = "netless-app-quill-stage";
    this.$paper.className = "netless-app-quill-paper";
    this.$overlay.className = "netless-app-quill-overlay";
    this.$toggle.className = "netless-app-quill-mode";
    this.$toggle.type = "button";
    this.$scroll.className = "netless-app-quill-scroll";
    this.$scroll.type = "range";
    this.$scroll.min = "0";
    this.$scroll.step = "1";
    this.$scroll.setAttribute("aria-label", "文档滚动位置");
    this.$paper.append(editor.container);
    this.$stage.append(this.$paper, this.$overlay);
    this.$host.append(this.$stage, this.$scroll);
    container.append(this.$host);
    toolbar.append(this.$toggle);

    const view = context.getView();
    if (view) {
      context.mountView(this.$overlay);
      // Camera is derived from the document, so zoom cannot change line wrapping
      // or expose a different region. Hand panning below uses the same controller.
      view.disableCameraTransform = true;
      const cameraChanged = () => {
        if (this.dead) return;
        const camera = view.camera;
        const expected = viewportCamera(this.snapshot, this.scale);
        if (Math.abs(camera.centerY - expected.centerY) < 0.5 &&
          Math.abs(camera.centerX - expected.centerX) < 0.5 && Math.abs(camera.scale - expected.scale) < 0.0001) return;
        if (this.context.getIsWritable()) {
          const position = cameraViewport(camera, this.snapshot);
          this.scrollTo(position.y);
        } else this.apply();
      };
      view.callbacks.on("onCameraUpdated", cameraChanged);
      this.disposers.push(() => view.callbacks.off("onCameraUpdated", cameraChanged));
    }

    this.on(this.$toggle, "click", () => this.setInputMode(this.drawing ? "edit" : "annotation"));
    this.on(this.$scroll, "input", () => this.scrollTo(Number(this.$scroll.value)));
    this.on(editor.root, "scroll", () => {
      if (Math.abs(editor.root.scrollTop - this.snapshot.y) < 0.5) return;
      if (this.context.getIsWritable()) this.scrollTo(editor.root.scrollTop);
      else this.apply();
    });
    this.on(this.$stage, "wheel", (event: WheelEvent) => {
      event.preventDefault();
      if (event.ctrlKey || event.metaKey) return;
      const delta = event.deltaY * (event.deltaMode === 1 ? 24 : event.deltaMode === 2 ? this.snapshot.height : 1);
      this.scrollTo(this.snapshot.y + delta / this.scale);
    }, { passive: false, capture: true });
    this.on(this.$overlay, "pointerdown", (event: PointerEvent) => {
      if (!this.context.getIsWritable() || !this.annotationReady) {
        event.preventDefault(); event.stopImmediatePropagation(); return;
      }
      if (this.tool === "clicker") return;
      this.beginInteraction();
      if (this.tool !== "hand") return;
      event.preventDefault(); event.stopImmediatePropagation();
      this.drag = { y: event.clientY, scroll: this.snapshot.y };
      this.$overlay.setPointerCapture(event.pointerId);
    }, true);
    this.on(this.$overlay, "pointermove", (event: PointerEvent) => {
      if (!this.drag) return;
      event.preventDefault(); event.stopImmediatePropagation();
      this.scrollTo(this.drag.scroll + (this.drag.y - event.clientY) / this.scale);
    }, true);
    this.on(this.$overlay, "pointerup", () => { this.drag = undefined; this.flush(); }, true);
    this.on(this.$overlay, "pointercancel", () => { this.drag = undefined; });
    this.on(editor.root, "load", () => this.refresh(), true);
    this.disposers.push(this.storage.addStateChangedListener(() => {
      const incoming = controlledViewport(this.storage.state);
      if (incoming) {
        if (this.pending && this.ownsViewport && incoming.controller === this.session && incoming.epoch === this.snapshot.epoch && incoming.seq <= this.snapshot.seq) return;
        this.snapshot = incoming; this.pending = false; this.refresh();
      }
      else this.updateTool();
    }));
    this.disposers.push(context.emitter.on("writableChange", () => {
      if (!context.getIsWritable()) { this.pending = false; this.drag = undefined; }
      this.updateTool();
    }));
    // Remote Yjs changes use their binding as origin; only local edits become
    // the active publisher for annotation placement. This is not a user role.
    const textChanged = (_delta: unknown, _old: unknown, source: unknown) => {
      if (source === "user" || source === "api") this.beginInteraction();
      this.updateTool();
    };
    editor.on("text-change", textChanged);
    this.disposers.push(() => editor.off("text-change", textChanged));
    const displayer = context.getDisplayer();
    const event = context.isReplay ? "onPlayerStateChanged" : "onRoomStateChanged";
    const stateChanged = () => this.updateTool();
    displayer.callbacks.on(event, stateChanged);
    this.disposers.push(() => displayer.callbacks.off(event, stateChanged));
    this.resize = new ResizeObserver(() => this.refresh());
    this.resize.observe(this.$host);
    this.disposers.push(() => this.resize.disconnect());
    this.timer = window.setInterval(() => { this.flush(); this.refresh(); }, 100);
    this.disposers.push(() => clearInterval(this.timer));
    void document.fonts?.ready.then(() => { if (!this.dead) this.refresh(); });
    if (!this.snapshot.controller && context.isAddApp && context.getIsWritable()) this.beginInteraction();
    this.updateTool(); this.refresh();
  }
  private on(target: EventTarget, event: string, callback: any, options?: AddEventListenerOptions | boolean) {
    target.addEventListener(event, callback, options);
    this.disposers.push(() => target.removeEventListener(event, callback, options));
  }
  /** Internal publisher coordination; every writable client can interact. */
  get ownsViewport() {
    const control = this.storage.state.control || this.snapshot;
    return this.context.getIsWritable() && control.controller === this.session && control.epoch === this.snapshot.epoch;
  }
  get annotationReady() {
    return !!this.context.getView() && ((this.context.getAppOptions() as QuillAppOptions)?.isAnnotationReady?.(this.context) ?? true);
  }
  get tool(): string { return this.context.getRoom()?.state.memberState.currentApplianceName || "clicker"; }
  get inputMode(): QuillInputMode { return this.mode; }
  get drawing(): boolean { return this.mode === "annotation"; }
  private beginInteraction() {
    if (!this.context.getIsWritable()) return false;
    if (this.ownsViewport) return true;
    const epoch = Math.max(this.snapshot.epoch, this.storage.state.control?.epoch || 0) + 1;
    this.snapshot = { ...this.snapshot, controller: this.session, epoch, seq: 1 };
    const positionKey = controlPositionKey(this.session, epoch);
    this.pending = false;
    this.storage.setState({ control: { controller: this.session, epoch, positionKey }, [positionKey]: this.snapshot });
    this.updateTool();
    return true;
  }
  /** Select this instance's input target independently of the room appliance. */
  setInputMode(mode: QuillInputMode): boolean {
    if (mode === "annotation" && (!this.context.getIsWritable() || !this.context.getView())) return false;
    if (mode === "annotation" && !this.editor.getText().trim()) return false;
    if (this.mode === mode) return true;
    this.mode = mode;
    if (mode === "annotation" && this.editor.hasFocus()) this.editor.blur();
    this.updateTool();
    return true;
  }
  updateTool() {
    const writable = this.context.getIsWritable();
    const hasView = !!this.context.getView();
    const ready = this.annotationReady;
    const hasText = this.editor.getText().trim().length > 0;
    if (!hasText && this.drawing) this.mode = "edit";
    const signature = `${writable}:${this.mode}:${ready}:${hasView}:${hasText}`;
    if (signature === this.inputSignature) return;
    this.inputSignature = signature;
    const annotation = hasView && this.drawing;
    const interactive = writable && annotation;
    this.editor.enable(writable && !annotation);
    this.$overlay.dataset.interactive = String(interactive);
    this.$overlay.style.pointerEvents = interactive ? "auto" : "none";
    this.$toggle.hidden = !hasView;
    this.$toggle.disabled = !writable || !hasView || (!annotation && !hasText);
    this.$toggle.innerHTML = annotation ? DOCUMENT : PENCIL;
    const title = annotation ? "切换到文档编辑" : hasText ? "切换到白板批注" : "请先输入正文再切换白板批注";
    const preparing = interactive && !ready;
    this.$toggle.setAttribute("aria-busy", String(preparing));
    this.$overlay.style.cursor = preparing ? "wait" : "";
    this.$toggle.title = preparing ? "批注层准备中" : title;
    this.$toggle.setAttribute("aria-label", title);
    this.$toggle.setAttribute("aria-pressed", String(annotation));
    this.$scroll.disabled = !writable;
  }
  scrollTo(y: number) {
    if (!this.context.getIsWritable()) { this.apply(); return; }
    const max = Math.max(0, this.editor.root.scrollHeight - this.snapshot.height);
    const nextY = Math.max(0, Math.min(max, y));
    if (Math.abs(nextY - this.snapshot.y) < 0.5) { this.apply(); return; }
    this.beginInteraction();
    this.snapshot = { ...this.snapshot, x: 0, y: nextY };
    this.pending = true; this.apply();
  }
  flush() {
    if (this.dead || !this.pending || !this.ownsViewport) return;
    this.pending = false;
    this.snapshot = { ...this.snapshot, seq: this.snapshot.seq + 1 };
    const key = this.storage.state.control?.positionKey || "viewport";
    this.storage.setState({ [key]: this.snapshot });
  }
  refresh() {
    if (this.dead) return;
    const { width, height } = this.snapshot;
    this.scale = fitScale(this.snapshot, Math.max(1, this.$host.clientWidth - 20), Math.max(1, this.$host.clientHeight));
    Object.assign(this.$stage.style, { width: `${width * this.scale}px`, height: `${height * this.scale}px` });
    Object.assign(this.$paper.style, { width: `${width}px`, height: `${height}px`, transform: `scale(${this.scale})` });
    this.$scroll.max = String(Math.max(0, this.editor.root.scrollHeight - height));
    this.updateTool(); this.apply();
  }
  private apply() {
    this.editor.root.scrollTop = this.snapshot.y;
    this.editor.root.scrollLeft = 0;
    this.$scroll.value = String(this.snapshot.y);
    const view = this.context.getView();
    if (!view || this.$stage.clientWidth === 0) return;
    const target = viewportCamera(this.snapshot, this.scale);
    const camera = view.camera;
    if (Math.abs(camera.centerX - target.centerX) > 0.1 || Math.abs(camera.centerY - target.centerY) > 0.1 || Math.abs(camera.scale - target.scale) > 0.0001) {
      view.moveCamera({ ...target, animationMode: "immediately" as any });
    }
  }
  destroy() {
    this.pending = false; this.dead = true;
    this.disposers.splice(0).reverse().forEach(dispose => dispose());
    this.storage.destroy();
  }
}
