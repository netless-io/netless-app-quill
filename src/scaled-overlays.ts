import type Quill from "quill";
import type QuillCursors from "quill-cursors";

type Rect = { top: number; left: number; width: number; height: number };
function logicalRect(rect: Rect, scale: number): DOMRect {
  return new DOMRect(rect.left / scale, rect.top / scale, rect.width / scale, rect.height / scale);
}

/** Quill's DOM measurements include CSS transforms; its overlay styles do not. */
export function scaleQuillOverlays(editor: Quill, cursors: QuillCursors | undefined, getScale: () => number) {
  const wrapped = new WeakSet<object>();
  const wrapCursor = (cursor: any) => {
    if (wrapped.has(cursor)) return cursor;
    wrapped.add(cursor);
    const caret = cursor.updateCaret.bind(cursor);
    const selection = cursor.updateSelection.bind(cursor);
    cursor.updateCaret = (bounds: Rect, container: Rect) => caret(logicalRect(bounds, getScale()), logicalRect(container, getScale()));
    cursor.updateSelection = (rects: Rect[], container: Rect) => selection(
      Array.from(rects || [], rect => logicalRect(rect, getScale())), logicalRect(container, getScale()));
    return cursor;
  };
  if (cursors) {
    const create = cursors.createCursor.bind(cursors);
    cursors.createCursor = (...args) => wrapCursor(create(...args));
    cursors.cursors().forEach(wrapCursor);
  }
  const tooltip = (editor.theme as any).tooltip;
  if (tooltip?.position) {
    const position = tooltip.position.bind(tooltip);
    tooltip.position = (bounds: Rect) => position(logicalRect(bounds, getScale()));
  }
}
