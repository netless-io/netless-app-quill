/** Scene configuration for a new Quill app with whiteboard annotations. */
export function quillSceneOptions(documentId: string) {
  return { scenePath: `/quill/${encodeURIComponent(documentId)}`, scenes: [{ name: "page1" }] };
}
