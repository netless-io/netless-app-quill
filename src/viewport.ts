/** All positions are document CSS pixels, independent of the host window. */
export interface DocumentLayout { width: number; height: number }
export interface ViewportControl { controller: string; epoch: number; positionKey: string }
export interface ViewportSnapshot extends DocumentLayout {
  version: 1;
  controller: string;
  epoch: number;
  seq: number;
  x: number;
  y: number;
}
export const DEFAULT_LAYOUT: DocumentLayout = { width: 1200, height: 800 };
export function fitScale(layout: DocumentLayout, width: number, height: number): number {
  return Math.max(0.001, Math.min(width / layout.width, height / layout.height));
}
export function validLayout(value?: Partial<DocumentLayout>): DocumentLayout {
  return {
    width: Math.max(600, Math.min(2400, Number(value?.width) || DEFAULT_LAYOUT.width)),
    height: Math.max(400, Math.min(1600, Number(value?.height) || DEFAULT_LAYOUT.height)),
  };
}
export function viewportCamera(v: Pick<ViewportSnapshot, "x" | "y" | "width" | "height">, scale: number) {
  return { centerX: v.x + v.width / 2, centerY: v.y + v.height / 2, scale };
}
export function cameraViewport(camera: { centerX: number; centerY: number }, layout: DocumentLayout) {
  return { x: Math.max(0, camera.centerX - layout.width / 2), y: Math.max(0, camera.centerY - layout.height / 2) };
}
export function isViewport(value: unknown): value is ViewportSnapshot {
  const v = value as ViewportSnapshot | undefined;
  return !!v && v.version === 1 && typeof v.controller === "string" &&
    [v.width, v.height, v.epoch, v.seq, v.x, v.y].every(Number.isFinite) &&
    v.width >= 600 && v.width <= 2400 && v.height >= 400 && v.height <= 1600 && v.x >= 0 && v.y >= 0;
}
export function controlPositionKey(controller: string, epoch: number) { return `position:${epoch}:${controller}`; }
export function controlledViewport(state: Record<string, any>): ViewportSnapshot | undefined {
  const control = state.control as ViewportControl | undefined;
  const value = control ? state[control.positionKey] : state.viewport;
  return isViewport(value) && (!control || value.controller === control.controller && value.epoch === control.epoch) ? value : undefined;
}
export function sessionId(): string {
  return globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}
