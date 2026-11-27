import type { NetlessApp } from '@netless/window-manager'

import katex from 'katex'
import { QuillEditor } from './QuillEditor'
import type { QuillOptions } from 'quill';
import { pkg_version } from './const';
import type { AnnotationAdapter } from './annotations';
import type { AppContext } from './yjs-binding';
import type { DocumentLayout } from './viewport';


export interface QuillAppAttributes {
  /**
   * Placeholder text to display when the editor is empty
   * @default ""
   */
  placeholder?: string;
  /** Shared fixed typesetting/viewport size. Set when creating the app. */
  layout?: DocumentLayout;
}

export interface QuillAppOptions {
  /**
   * Options for initializing a Quill instance
   */
  options?: QuillOptions;
  /**
   * Upload the base64 image to the image server and return the image url
   * @param base64Image 
   * @returns image url
   */
  uploadBase64Image?: (base64Image: string) => Promise<string>;
  /** Host readiness gate (e.g. Appliance View/worker ACK and tool transition). */
  isAnnotationReady?: (context: AppContext) => boolean;
  /** Version-specific geometry bridge supplied by the host. */
  annotationAdapter?: (context: AppContext) => AnnotationAdapter | undefined;
}

type RoomLogger = {
  debug: (...args: any) => void;
  info: (...args: any) => void;
  warn: (...args: any) => void;
};


export const NetlessAppQuill: NetlessApp<QuillAppAttributes, {}, QuillAppOptions, QuillEditor> = {
  kind: 'Quill',
  setup(context) {
    // quill need this
    if (!(globalThis as any).katex) {
      (globalThis as any).katex = katex
    }

    const editor = new QuillEditor(context)

    context.emitter.on('destroy', () => {
      editor.destroy()
    })
    const room = context.getRoom()
    if (room) {
      ((room as any).logger as RoomLogger)?.info(`[Quill] setup app ${context.appId}, use version ${pkg_version}`)
    }
    return editor
  }
}
