/** Missing scenePath stays text-only, including after joining with the new app. */
async (page) => {
  const report = { checks: [] };
  const check = (name, condition) => {
    report.checks.push({ name, passed: !!condition });
    if (!condition) throw new Error(name);
  };
  const read = () => page.evaluate(() => {
    const q = window.quillExample.current();
    const descriptor = window.quillExample.manager.apps[q.context.appId];
    return { id: q.context.appId, text: q.editor.getText(), storage: JSON.stringify(q.storage$$.state),
      options: JSON.stringify(descriptor.options), scenePath: descriptor.options?.scenePath,
      hasView: !!q.context.getView(), enabled: q.editor.isEnabled(),
      hidden: q.viewport.$toggle.hidden, drawing: q.viewport.drawing,
      canvases: q.viewport.$overlay.querySelectorAll('canvas').length };
  });
  try {
    await page.waitForFunction(() => !!window.quillExample?.plugin, null, { timeout: 30000 });
    await page.getByRole('button', { name: '创建纯文档测试实例', exact: true }).click();
    await page.waitForFunction(() => !!window.quillExample.current()?.viewport && !window.quillExample.current().context.getView());
    await page.evaluate(() => {
      const q = window.quillExample.current();
      q.editor.setText('旧文档继续编辑，保持原有数据。\n', 'user');
      window.__legacyRoom = window.quillExample.room;
    });
    let before = await read();
    check('missing scenePath keeps the app text-only and editable', !before.scenePath && !before.hasView && before.enabled);
    check('text-only app has no visible floating pencil', before.hidden && await page.locator(`[data-quill-app-id="${before.id}"] .netless-app-quill-mode`).isHidden());
    await page.getByRole('button', { name: '铅笔', exact: true }).click();
    await page.locator(`[data-quill-app-id="${before.id}"] .ql-editor`).click({ position: { x: 70, y: 30 } });
    const length = before.text.length;
    await page.keyboard.type('editing');
    let after = await read();
    check('Room pencil still allows actual text input without a View', after.enabled && !after.drawing && after.text.length === length + 7);
    check('tool change does not create a View, patch options or rejoin', !after.hasView && !after.canvases && after.hidden && after.options === before.options &&
      await page.evaluate(() => window.__legacyRoom === window.quillExample.room));
    await page.waitForTimeout(700);
    before = await read();
    await page.getByRole('button', { name: '重新入房', exact: true }).click();
    await page.waitForFunction(id => !!window.quillExample.plugin && !!window.quillExample.instances.get(id)?.viewport, before.id, { timeout: 30000 });
    after = await read();
    check('rejoin preserves the same appId, text and persisted Yjs bytes', after.id === before.id && after.text === before.text && after.storage === before.storage);
    check('rejoin does not add scenePath or enable the floating pencil', !after.scenePath && !after.hasView && after.hidden && after.options === before.options);
    await page.screenshot({ path: 'output/playwright/legacy-text-only.png' });
    await page.getByRole('button', { name: '新建文档', exact: true }).click();
    await page.waitForFunction(() => !!window.quillExample.current()?.context.getView());
    after = await read();
    check('new annotated app in the same room has a View and visible pencil', !!after.scenePath && after.hasView && !after.hidden);
  } finally {
    await page.evaluate(report => { window.__quillLegacy = report; }, report);
  }
}
