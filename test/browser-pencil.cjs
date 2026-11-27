/** Run in a joined, isolated example room with playwright-cli run-code --filename. */
async (page) => {
  const report = { checks: [] };
  const check = (name, passed, detail) => {
    report.checks.push({ name, passed: !!passed, detail });
    if (!passed) throw new Error(name);
  };
  const read = () => page.evaluate(() => {
    const q = window.quillExample.current();
    return { id: q.context.appId, text: q.editor.getText(), storage: JSON.stringify(q.storage$$.state),
      hasView: !!q.context.getView(), writable: q.context.getIsWritable(), enabled: q.editor.isEnabled(),
      disabled: q.viewport.$toggle.disabled, tool: q.viewport.tool, ready: q.viewport.annotationReady };
  });
  const ready = () => page.waitForFunction(() => !!window.quillExample?.current()?.viewport, null, { timeout: 30000 });
  const drawAndCount = async () => {
    await page.waitForFunction(() => {
      const v = window.quillExample.current().viewport;
      return v.annotationReady && v.tool === 'pencil' && v.drawing;
    }, null, { timeout: 30000 });
    const id = (await read()).id;
    const before = await page.evaluate(() => window.quillExample.current().yDoc.getMap('quill-annotation-anchors-v1').size);
    const r = await page.locator(`[data-quill-app-id="${id}"] .netless-app-quill-overlay`).boundingBox();
    const y = r.y + r.height * (.2 + before % 4 * .08);
    await page.mouse.move(r.x + r.width * .15, y);
    await page.mouse.down();
    await page.mouse.move(r.x + r.width * .4, y, { steps: 24 });
    await page.mouse.up();
    await page.waitForFunction(before => {
      const q = window.quillExample.current();
      const composite = document.createElement('canvas');
      composite.width = 1200; composite.height = 800;
      const ctx = composite.getContext('2d');
      let red = 0;
      for (const c of q.viewport.$overlay.querySelectorAll('canvas')) {
        if (!c.width || !c.height) continue;
        ctx.drawImage(c, 0, 0, 1200, 800);
      }
      const p = ctx.getImageData(0, 0, 1200, 800).data;
      for (let i = 0; i < p.length; i += 4) if (p[i] > 150 && p[i + 1] < 100 && p[i + 2] < 110 && p[i + 3] > 80) red++;
      window.__quillPencilPixelCount = red;
      return red > 30 && q.yDoc.getMap('quill-annotation-anchors-v1').size > before;
    }, before, { timeout: 15000 });
    return page.evaluate(() => window.__quillPencilPixelCount);
  };
  try {
    await page.waitForFunction(() => !!window.quillExample?.plugin, null, { timeout: 30000 });
    await page.getByRole('button', { name: '新建文档', exact: true }).click();
    await ready();
    await page.getByRole('button', { name: '文档', exact: true }).click();
    await page.getByRole('button', { name: '填入长文档', exact: true }).click();
    let state = await read();
    await page.evaluate(() => { const q = window.quillExample.current(); window.__quillPencilIdentity = { room: window.quillExample.room, editor: q, view: q.context.getView() }; });
    check('ordinary writable document has an enabled floating pencil', state.hasView && state.writable && !state.disabled);
    await page.locator(`[data-quill-app-id="${state.id}"] .netless-app-quill-mode`).click();
    check('floating pencil draws actual pixels on ordinary text', (await drawAndCount()) > 30);
    state = await read();
    await page.locator(`[data-quill-app-id="${state.id}"] .netless-app-quill-mode`).click();
    await page.waitForFunction(() => window.quillExample.current().editor.isEnabled());
    check('floating document button restores text editing', (await read()).tool === 'clicker');
    await page.getByRole('button', { name: '铅笔', exact: true }).click();
    check('host pencil also draws actual pixels on ordinary text', (await drawAndCount()) > 30);
    check('tool changes keep the same Room, app instance and View', await page.evaluate(() => {
      const before = window.__quillPencilIdentity, q = window.quillExample.current();
      return before.room === window.quillExample.room && before.editor === q && before.view === q.context.getView();
    }));
    await page.screenshot({ path: 'output/playwright/pencil.png' });
  } finally {
    await page.evaluate(report => { window.__quillPencil = report; }, report);
  }
}
