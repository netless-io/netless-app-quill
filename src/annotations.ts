import * as Y from "yjs";

export interface DocumentPoint { x: number; y: number }
export interface AnnotationRecord {
  id: string;
  /** Stable document point before any text-following translation. */
  point: DocumentPoint;
}
/** Host bridge: Quill does not depend on a particular appliance implementation. */
export interface AnnotationAdapter {
  list(): AnnotationRecord[];
  /** Absolute offset from the record's unanchored geometry; never incremental. */
  place(id: string, offset: DocumentPoint, hidden: boolean): void;
  destroy?(): void;
}
export interface TextAnchor {
  start: object;
  end: object;
  origin: DocumentPoint;
}
function anchorIndex(text: Y.Text, index: number): number {
  return Math.max(0, Math.min(index, Math.max(0, text.length - 1)));
}
export function createTextAnchor(text: Y.Text, index: number, origin: DocumentPoint): TextAnchor {
  const start = anchorIndex(text, index);
  return {
    start: Y.relativePositionToJSON(Y.createRelativePositionFromTypeIndex(text, start, 0)),
    end: Y.relativePositionToJSON(Y.createRelativePositionFromTypeIndex(text, start + 1, -1)),
    origin,
  };
}
export function resolveTextAnchor(doc: Y.Doc, text: Y.Text, anchor: TextAnchor) {
  const start = Y.createAbsolutePositionFromRelativePosition(Y.createRelativePositionFromJSON(anchor.start), doc);
  const end = Y.createAbsolutePositionFromRelativePosition(Y.createRelativePositionFromJSON(anchor.end), doc);
  if (!start || !end || start.type !== text || end.type !== text) return null;
  return { index: start.index, deleted: end.index <= start.index };
}

/** Anchors travel in the same Yjs update stream as the document (including snapshots). */
export class TextAnnotations {
  private anchors: Y.Map<TextAnchor>;
  private placed = new Map<string, string>();
  constructor(
    private doc: Y.Doc,
    private text: Y.Text,
    private adapter: AnnotationAdapter,
    private hitTest: (point: DocumentPoint) => number,
    private bounds: (index: number) => DocumentPoint,
  ) {
    this.anchors = doc.getMap("quill-annotation-anchors-v1");
  }
  reconcile(canPublish: boolean) {
    if (!canPublish) return;
    for (const note of this.adapter.list()) {
      let anchor = this.anchors.get(note.id);
      if (!anchor && this.text.length === 0) {
        // An empty notebook still has a drawable Whiteboard View. Leave new
        // ink unanchored until a character exists instead of creating a
        // zero-length range that resolves as deleted and hides the stroke.
        this.place(note.id, { x: 0, y: 0 }, false);
        continue;
      }
      if (!anchor) {
        // Quill has an implicit final newline which need not exist in Y.Text.
        // Resolve both the relative position and its origin from the same
        // stored character, or the first reconciliation moves the whole note.
        const index = anchorIndex(this.text, this.hitTest(note.point));
        anchor = createTextAnchor(this.text, index, this.bounds(index));
        this.anchors.set(note.id, anchor);
      }
      const position = resolveTextAnchor(this.doc, this.text, anchor);
      const hidden = !position || position.deleted;
      const point = position ? this.bounds(position.index) : anchor.origin;
      const offset = { x: point.x - anchor.origin.x, y: point.y - anchor.origin.y };
      this.place(note.id, offset, hidden);
    }
  }
  private place(id: string, offset: DocumentPoint, hidden: boolean) {
    const signature = JSON.stringify([offset.x, offset.y, hidden]);
    if (this.placed.get(id) !== signature) {
      this.adapter.place(id, offset, hidden);
      this.placed.set(id, signature);
    }
  }
  getPositions() {
    return Object.fromEntries([...this.anchors].map(([id, anchor]) => [id, resolveTextAnchor(this.doc, this.text, anchor)]));
  }
  destroy() { this.adapter.destroy?.(); this.placed.clear(); }
}
