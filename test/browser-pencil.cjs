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
      disabled: q.viewport.$toggle.disabled, tool: q.viewport.tool, mode: q.viewport.inputMode };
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
    const app = page.locator(`[data-quill-app-id="${state.id}"]`);
    const toggle = app.locator('.netless-app-quill-mode');
    const overlay = app.locator('.netless-app-quill-overlay');
    const rect = await overlay.boundingBox();
    const point = { x: rect.x + rect.width * .2, y: rect.y + rect.height * .12 };
    await page.mouse.click(point.x, point.y);
    await page.keyboard.type('clicker-edit');
    state = await read();
    check('clicker reaches Quill in edit mode', state.enabled && state.text.includes('clicker-edit') && state.tool === 'clicker');

    await toggle.click();
    await page.waitForFunction(() => window.quillExample.current().viewport.annotationReady);
    await page.evaluate(() => {
      const { plugin, current } = window.quillExample;
      const { viewport } = current();
      const worker = plugin.currentManager.worker;
      const sendCursorEvent = worker.sendCursorEvent;
      window.__quillClickerInputs = { viewIds: [], controller: viewport.storage.state.control };
      worker.sendCursorEvent = function (point, viewId) {
        if (Array.isArray(point) && point.length === 2 && point.every(Number.isFinite)) {
          window.__quillClickerInputs.viewIds.push(viewId);
        }
        return sendCursorEvent.call(this, point, viewId);
      };
      window.__quillRestoreCursorProbe = () => { worker.sendCursorEvent = sendCursorEvent; };
    });
    await page.mouse.click(point.x, point.y);
    await page.keyboard.type('blocked-in-annotation-mode');
    const clicker = await page.evaluate(() => {
      const q = window.quillExample.current();
      const probe = window.__quillClickerInputs;
      return { viewIds: probe.viewIds, sameController:
        JSON.stringify(probe.controller) === JSON.stringify(q.viewport.storage.state.control) };
    });
    const annotated = await read();
    check('clicker reaches this App View in annotation mode', clicker.viewIds.includes(state.id) &&
      annotated.mode === 'annotation' && annotated.tool === 'clicker', clicker);
    check('clicker preserves document text and viewport ownership', annotated.text === state.text && clicker.sameController);

    await page.getByRole('button', { name: '铅笔', exact: true }).click();
    check('switching to pencil in annotation mode draws actual pixels', (await drawAndCount()) > 30);
    await page.getByRole('button', { name: '选择', exact: true }).click();
    await page.waitForFunction(() => {
      const v = window.quillExample.current().viewport;
      return v.tool === 'selector' && v.annotationReady;
    });
    await page.mouse.move(rect.x + rect.width * .1, rect.y + rect.height * .16);
    await page.mouse.down();
    await page.mouse.move(rect.x + rect.width * .5, rect.y + rect.height * .24, { steps: 20 });
    await page.mouse.up();
    await page.waitForFunction(() => {
      const q = window.quillExample.current();
      return window.quillExample.plugin.currentManager.collector.hasSelector(q.context.appId, q.context.getView().focusScenePath);
    }, null, { timeout: 10000 });
    check('selector marquee selects ink in the current Quill App View', (await read()).mode === 'annotation');
    await toggle.click();
    state = await read();
    check('returning to edit mode preserves the selected room tool', state.enabled && state.tool === 'selector');
    check('tool changes keep the same Room, app instance and View', await page.evaluate(() => {
      const before = window.__quillPencilIdentity, q = window.quillExample.current();
      return before.room === window.quillExample.room && before.editor === q && before.view === q.context.getView();
    }));
    await page.screenshot({ path: 'output/playwright/pencil.png' });
  } finally {
    await page.evaluate(report => {
      window.__quillRestoreCursorProbe?.();
      delete window.__quillRestoreCursorProbe;
      window.__quillPencil = report;
    }, report);
  }
}
