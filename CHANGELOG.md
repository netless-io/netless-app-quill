# Changelog

## 1.0.2 — 2026-12-08

- Keep a newly drawn annotation in place when its text hit resolves to Quill's implicit final newline. The text anchor and its coordinate origin now use the same stored character.
- Disable the annotation toggle and reject `viewport.setInputMode("annotation")` when `editor.getText().trim()` is empty. Hosts using WindowManager's unified `setEditorMode` command receive a rejected command as well.
- Automatically return to document editing when local or remote changes clear the text. Typing again enables the annotation toggle without automatically entering annotation mode.
- Preserve existing stored annotation anchors and geometry; this release does not migrate historical anchor origins or automatically reposition previously displaced ink.

## 1.0.1

- Each Quill window starts in document editing mode. Its top-right button toggles the input target between the document and its annotation view for the current client.
- In annotation mode, the active whiteboard tool handles input on the Quill view. `clicker` routes pointer input to the view, and `selector` selects whiteboard objects in that view.
- **Migration from 1.0.0**. Hosts that entered annotation mode by selecting a drawing tool with `room.setMemberState()` must now activate annotation mode as well. Use the top-right button or await `instance.ready` and call `instance.viewport.setInputMode("annotation")`. Call `setInputMode("edit")` to restore document input. Continue using `room.setMemberState()` to select the whiteboard tool.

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
