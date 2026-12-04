async(page) => {
  const report={checks:[]};
  const check=(name,condition,detail)=>{report.checks.push({name,passed:!!condition,detail});if(!condition)throw new Error(name+': '+JSON.stringify(detail));};
  const current=()=>page.evaluate(()=>{const q=window.quillExample.current();return {id:q.context.appId,scale:q.viewport.scale,y:q.viewport.snapshot.y};});
  const noteCount=()=>page.evaluate(()=>{const q=window.quillExample.current();return Object.values(window.quillExample.plugin.currentManager.collector.storage[q.context.appId]||{}).reduce((sum,s)=>sum+Object.values(s).filter(n=>n.type===6).length,0);});
  try {
    await page.getByRole('button',{name:'文档',exact:true}).click();
    await page.evaluate(()=>{const q=window.quillExample.current();q.editor.setText(Array.from({length:60},(_,i)=>`工具测试第 ${i+1} 行：正文应保持固定排版。\n`).join(''),'user');q.viewport.scrollTo(0);});
    const before=await noteCount();
    await page.getByRole('button',{name:'矩形',exact:true}).click();
    await page.getByRole('button',{name:'切换到白板批注'}).click();
    await page.waitForFunction(()=>{const q=window.quillExample.current();return q.viewport.drawing&&q.viewport.annotationReady;});
    const q=await current(),r=await page.locator(`[data-quill-app-id="${q.id}"] .netless-app-quill-overlay`).boundingBox();
    await page.mouse.move(r.x+250*q.scale,r.y+200*q.scale);await page.mouse.down();await page.mouse.move(r.x+400*q.scale,r.y+280*q.scale,{steps:20});await page.mouse.up();
    await page.waitForFunction(before=>{const q=window.quillExample.current();return Object.values(window.quillExample.plugin.currentManager.collector.storage[q.context.appId]||{}).reduce((sum,s)=>sum+Object.values(s).filter(n=>n.type===6).length,0)>before;},before);
    check('shape tool draws a real persisted shape',true);
    await page.mouse.move(r.x+350*q.scale,r.y+250*q.scale);
    await page.mouse.wheel(0,120);
    await page.waitForFunction(()=>window.quillExample.current().viewport.snapshot.y>50);
    const wheel=await current();
    check('wheel scrolls the document in annotation mode',wheel.y>50,wheel.y);
    await page.getByRole('button',{name:'抓手',exact:true}).click();
    await page.waitForFunction(()=>window.quillExample.current().viewport.annotationReady&&window.quillExample.current().viewport.tool==='hand');
    const notes=await noteCount();
    await page.mouse.move(r.x+350*q.scale,r.y+350*q.scale);await page.mouse.down();await page.mouse.move(r.x+350*q.scale,r.y+290*q.scale,{steps:12});await page.mouse.up();
    const hand=await current();
    check('hand pan routes through the same scroll controller',Math.abs(hand.y-wheel.y-60)<2,{before:wheel.y,after:hand.y});
    check('hand pan adds no accidental ink',await noteCount()===notes);
    await page.getByRole('button',{name:'切换到文档编辑'}).click();
    await page.evaluate(()=>window.quillExample.current().viewport.scrollTo(0));
    for(const [width,height] of [[1100,800],[800,1000]]) {
      await page.setViewportSize({width,height});
      await page.waitForTimeout(200);
      const alignment=await page.evaluate(()=>{
        const q=window.quillExample.current();
        const cursor=q.cursors.createCursor('overlay-probe','Probe','#00aacc');
        q.cursors.moveCursor('overlay-probe',{index:45,length:5});q.cursors.update();
        const caret=cursor._caretEl.getBoundingClientRect(),selection=cursor._selectionEl.firstElementChild.getBoundingClientRect();
        const parent=q.editor.container.getBoundingClientRect(),bounds=q.editor.getBounds(50),range=q.editor.getBounds(45,5);
        return {scale:q.viewport.scale,caretError:Math.max(Math.abs(caret.left+9*q.viewport.scale-parent.left-bounds.left),Math.abs(caret.top-parent.top-bounds.top)),
          selectionError:Math.max(Math.abs(selection.left-parent.left-range.left),Math.abs(selection.top-parent.top-range.top),Math.abs(selection.width-range.width))};
      });
      check(`remote caret and selection align at ${width}x${height}`,alignment.caretError<1&&alignment.selectionError<1,alignment);
    }
    await page.evaluate(()=>window.quillExample.current().cursors.removeCursor('overlay-probe'));
    await page.screenshot({path:'output/playwright/shape-and-tools.png'});
  } finally { await page.evaluate(report=>window.__quillTools=report,report); }
}
