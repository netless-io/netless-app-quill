# Changelog

## 1.0.0 — 2026-11-30

- Support whiteboard annotations on Quill documents created with a unique scenePath, with a floating pencil/document switch and host tool synchronization.
- Synchronize document scrolling and WhiteboardView cameras across different window sizes using a shared logical document layout.
- Anchor annotations to Yjs text positions so whole shapes follow text movement and hide when their anchor is deleted.
- Use the host's writable/read-only permission for editing, drawing and shared scrolling, without a separate viewport takeover role.
- Preserve text-only documents without scenePath and hide their annotation switch.
- Declare White SDK, Appliance Plugin and WindowManager as optional host peers; reject runtime host imports in all library builds.
- Declare the disposable and observable libraries referenced by the public type declarations as production dependencies.
- Include a standalone SDK/WindowManager/Appliance example, synchronization tests and package-consumer validation.

The host initializes the whiteboard SDK and plugins and supplies AppContext. The example pins White SDK 2.16.63, Appliance Plugin 1.1.45 and WindowManager 1.0.25 as development dependencies. Annotation geometry follows a single text anchor as a whole shape; it does not reshape itself around edited text ranges. See `docs/annotation-viewport.md` and `docs/package-boundary.md` in the source repository for integration details and validation limits.
