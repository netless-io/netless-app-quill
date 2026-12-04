import LZString from "lz-string";
import type { AppliancePluginInstance } from "@netless/appliance-plugin";
import type { AppContext } from "../../src/yjs-binding";
import type { AnnotationAdapter, DocumentPoint } from "../../src/annotations";

/** Version-pinned geometry bridge for @netless/appliance-plugin 1.1.45. */
export function applianceAnnotations(plugin: AppliancePluginInstance, context: AppContext): AnnotationAdapter {
  const manager = plugin.currentManager;
  if (!manager?.collector || !manager.worker) throw new Error("Appliance geometry bridge is unavailable");
  const collector = manager.collector;
  const viewId = context.appId;
  const scenePath = context.getView()?.focusScenePath || context.getInitScenePath();
  if (!scenePath) throw new Error("Quill annotations require a scenePath");
  const records = () => collector.storage[viewId]?.[scenePath] || {};
  return {
    list() {
      return Object.entries(records()).flatMap(([id, note]: [string, any]) => {
        if (!note || !note.opt || note.selectIds || ![6, 7].includes(note.type)) return [];
        try {
          const points = note.op || (note.ops && JSON.parse(LZString.decompress(note.ops)));
          const base = note.quillAnchorBase;
          const translate = base?.translate || note.opt.translate || [0, 0];
          const x = points?.[0] ?? note.opt.centerX;
          const y = points?.[1] ?? note.opt.centerY;
          if (!Number.isFinite(x) || !Number.isFinite(y)) return [];
          return [{ id, point: { x: x + translate[0], y: y + translate[1] } }];
        } catch { return []; }
      });
    },
    place(id: string, offset: DocumentPoint, hidden: boolean) {
      if (!context.getIsWritable()) return;
      const previous: any = records()[id];
      if (!previous) return; // A concurrent erase/close must win.
      const base = {
        strokeColor: previous.quillAnchorBase?.strokeColor ?? previous.opt.strokeColor,
        fillColor: previous.quillAnchorBase?.fillColor ?? previous.opt.fillColor,
        fontColor: previous.quillAnchorBase?.fontColor ?? previous.opt.fontColor,
        translate: previous.quillAnchorBase?.translate || previous.opt.translate || [0, 0],
        strokeOpacity: previous.quillAnchorBase?.strokeOpacity ?? previous.opt.strokeOpacity ?? 1,
        fillOpacity: previous.quillAnchorBase?.fillOpacity ?? previous.opt.fillOpacity ?? 1,
        textOpacity: previous.quillAnchorBase?.textOpacity ?? previous.opt.textOpacity ?? 1,
      };
      const next = {
        ...previous, type: 6, quillAnchorBase: base,
        updateNodeOpt: { useAnimation: false },
        opt: {
          ...previous.opt,
          translate: [base.translate[0] + offset.x, base.translate[1] + offset.y],
          fontColor: hidden ? "rgba(0,0,0,0)" : base.fontColor,
          strokeColor: hidden ? "rgba(0,0,0,0)" : base.strokeColor,
          fillColor: hidden ? "rgba(0,0,0,0)" : base.fillColor,
          strokeOpacity: hidden ? 0 : base.strokeOpacity,
          fillOpacity: hidden ? 0 : base.fillOpacity,
          textOpacity: hidden ? 0 : base.textOpacity,
        },
      };
      if (JSON.stringify(previous) === JSON.stringify(next)) return;
      collector.updateValue(id, next, { viewId, scenePath, isSync: true, preserveLastOperator: true });
      manager.worker.onServiceDerive(id, { oldValue: previous, newValue: next, viewId, scenePath });
    },
  };
}
