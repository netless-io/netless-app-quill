/** Run against an already joined example using playwright-cli run-code --filename. */
async (page) => {
  for(const peer of page.context().pages()) if(peer!==page) await peer.close();
  const report = {checks:[], clients:[]};
  const check = (name, condition, detail) => {
    report.checks.push({name, passed:!!condition, detail});
    if (!condition) throw new Error(name + ': ' + JSON.stringify(detail));
  };
  const ready = async p => {
    await p.waitForFunction(() => !!window.quillExample?.plugin && !!window.quillExample.current()?.viewport, null, {timeout:30000});
    await p.evaluate(() => document.fonts.ready);
  };
  const read = p => p.evaluate(() => {
    const q=window.quillExample.current(), v=q.viewport;
    const r=v.$stage.getBoundingClientRect();
    return {id:q.context.appId, length:q.editor.getLength(), text:q.editor.getText(),
      viewport:{...v.snapshot},scale:v.scale,scroll:q.editor.root.scrollTop,enabled:q.editor.isEnabled(),
      camera:{...q.context.getView().camera},actualWidth:r.width/v.scale,actualHeight:r.height/v.scale,
      top:q.nearestTextIndex({x:40,y:v.snapshot.y+25}),bottom:q.nearestTextIndex({x:40,y:v.snapshot.y+v.snapshot.height-10}),
      anchorCount:q.yDoc.getMap('quill-annotation-anchors-v1').size};
  });
  const redInk = p => p.evaluate(() => {
    const q=window.quillExample.current();
    const target=document.createElement('canvas'); target.width=1200;target.height=800;
    const ctx=target.getContext('2d');
    for(const c of q.viewport.$overlay.querySelectorAll('canvas')) {
      if(c.width && c.height) ctx.drawImage(c,0,0,1200,800);
    }
    const pixels=ctx.getImageData(0,0,1200,800).data;
    let count=0,x=0,y=0;
    for(let i=0;i<pixels.length;i+=4) if(pixels[i]>150 && pixels[i+1]<100 && pixels[i+2]<110 && pixels[i+3]>80) {
      count++; x+=(i/4)%1200; y+=Math.floor(i/4/1200);
    }
    return {count,x:count?x/count:0,y:count?y/count+q.viewport.snapshot.y:0};
  });
  const scroll = async y => {await page.evaluate(y=>window.quillExample.current().viewport.scrollTo(y),y);};
  try {
    await page.waitForFunction(()=>!!window.quillExample);
    await page.setViewportSize({width:1400,height:1000});
    if(await page.locator('#join-form').isVisible()) await page.getByRole('button',{name:'加入房间',exact:true}).click();
    await page.waitForFunction(()=>!!window.quillExample?.plugin,null,{timeout:30000});
    // This is a newly created disposable acceptance room. Close only this run's prior test apps.
    await page.evaluate(async()=>{
      const ids=JSON.parse(sessionStorage.getItem('quill-acceptance-apps')||'[]');
      for(const id of ids) if(window.quillExample.instances.has(id)) await window.quillExample.manager.closeApp(id);
    });
    await page.getByRole('button',{name:'新建文档',exact:true}).click();
    await ready(page);
    await page.waitForFunction(()=>window.quillExample.current().viewport.ownsViewport);
    await page.evaluate(()=>sessionStorage.setItem('quill-acceptance-apps',JSON.stringify([window.quillExample.current().context.appId])));
    await page.getByRole('button',{name:'填入长文档',exact:true}).click();
    await page.waitForFunction(()=>window.quillExample.current().editor.getLength()>2000);
    const config=await page.evaluate(()=>Object.fromEntries(['appid','uuid','token','region'].map(id=>[id,document.getElementById(id).value])));
    for(const [role,width,height] of [['writer',740,1000],['reader',1680,760]]) {
      const peer=await page.context().newPage();
      await peer.setViewportSize({width,height});
      await peer.goto('http://127.0.0.1:3038');
      await peer.evaluate(({config,role})=>{
        for(const [id,value] of Object.entries(config)) document.getElementById(id).value=value;
        document.getElementById('role').value=role;
      },{config,role});
      await peer.getByRole('button',{name:'加入房间',exact:true}).click();
      await ready(peer);
      await peer.waitForFunction(()=>window.quillExample.current().editor.getLength()>2000);
    }
    const peers=page.context().pages().filter(p=>p!==page);
    const clients=[page,...peers];
    let states=await Promise.all(clients.map(read));
    const app = p => p.locator(`[data-quill-app-id="${states[0].id}"]`);
    check('three clients restore the same document',states.every(s=>s.id===states[0].id&&s.text===states[0].text),states.map(s=>({id:s.id,length:s.length})));
    check('reader stays read-only',states[2].enabled===false,states[2].enabled);
    await scroll(320);
    await peers[0].waitForFunction(()=>Math.abs(window.quillExample.current().viewport.snapshot.y-320)<1);
    await peers[1].waitForFunction(()=>Math.abs(window.quillExample.current().viewport.snapshot.y-320)<1);
    states=await Promise.all(clients.map(read));
    check('three different sizes see identical top and bottom',states.every(s=>s.top===states[0].top&&s.bottom===states[0].bottom),states.map(s=>({scale:s.scale,scroll:s.scroll,top:s.top,bottom:s.bottom,width:s.actualWidth,height:s.actualHeight})));
    check('WhiteboardView cameras match document scroll',states.every(s=>Math.abs(s.camera.centerY-720)<1&&Math.abs(s.camera.scale-s.scale)<.0001),states.map(s=>s.camera));
    check('example exposes only writable and read-only permissions',
      (await page.locator('#role option').evaluateAll(options=>options.map(option=>option.value))).join(',')==='writer,reader');
    check('both writable clients can edit',states[0].enabled&&states[1].enabled);
    check('no explicit viewport takeover button remains',await page.locator('.netless-app-quill-control').count()===0);
    // The second writable client can use the real scroll control immediately.
    const secondScroll=app(peers[0]).locator('.netless-app-quill-scroll');
    const secondMax=Number(await secondScroll.getAttribute('max'));
    await secondScroll.focus();
    await secondScroll.press('End');
    await page.waitForFunction(y=>Math.abs(window.quillExample.current().viewport.snapshot.y-y)<1,secondMax);
    await peers[1].waitForFunction(y=>Math.abs(window.quillExample.current().viewport.snapshot.y-y)<1,secondMax);
    check('second writable client scrolls and synchronizes all clients without takeover',
      secondMax>320&&(await Promise.all(clients.map(read))).every(s=>Math.abs(s.viewport.y-secondMax)<1));
    await scroll(320);
    await peers[0].waitForFunction(()=>Math.abs(window.quillExample.current().viewport.snapshot.y-320)<1);
    await peers[1].waitForFunction(()=>Math.abs(window.quillExample.current().viewport.snapshot.y-320)<1);
    check('first writable client can immediately scroll again',Math.abs((await read(page)).viewport.y-320)<1);
    const reader=peers[1],readerBefore=await read(reader);
    const readerStorage=await reader.evaluate(()=>JSON.stringify(window.quillExample.current().viewport.storage.state));
    check('reader cannot use the floating tool or scroll control',await app(reader).locator('.netless-app-quill-mode').isDisabled()&&await app(reader).locator('.netless-app-quill-scroll').isDisabled());
    const readerBox=await app(reader).locator('.ql-editor').boundingBox();
    await reader.mouse.move(readerBox.x+80,readerBox.y+80);
    await reader.mouse.wheel(0,350);
    await reader.mouse.click(readerBox.x+80,readerBox.y+80);
    await reader.keyboard.type('readonly');
    await reader.waitForTimeout(300);
    const readerAfter=await read(reader);
    check('reader wheel and keyboard input cannot change content or shared viewport',
      readerAfter.text===readerBefore.text&&readerAfter.viewport.y===readerBefore.viewport.y&&readerAfter.scroll===readerBefore.scroll&&
      readerStorage===await reader.evaluate(()=>JSON.stringify(window.quillExample.current().viewport.storage.state)));
    const secondToggle=app(peers[0]).locator('.netless-app-quill-mode');
    await secondToggle.click();
    await peers[0].waitForFunction(()=>window.quillExample.current().viewport.annotationReady);
    await app(peers[0]).locator('.netless-app-quill-overlay').click({position:{x:80,y:80}});
    check('clicker leaves the other writer in control of the shared viewport',
      await page.evaluate(()=>window.quillExample.current().viewport.ownsViewport) &&
      await peers[0].evaluate(()=>!window.quillExample.current().viewport.ownsViewport));
    await secondToggle.click();
    await page.getByRole('button',{name:'铅笔',exact:true}).click();
    await page.locator(`[data-quill-app-id="${(await read(page)).id}"] .netless-app-quill-mode`).click();
    await page.waitForFunction(()=>{const q=window.quillExample.current();return q.viewport.drawing && q.viewport.annotationReady;});
    check('annotation mode is local to one client',await peers[0].evaluate(()=>window.quillExample.current().editor.isEnabled()));
    const r=await page.locator(`[data-quill-app-id="${(await read(page)).id}"] .netless-app-quill-overlay`).boundingBox();
    const scale=(await read(page)).scale;
    await page.mouse.move(r.x+100*scale,r.y+140*scale); await page.mouse.down();
    await page.mouse.move(r.x+260*scale,r.y+140*scale,{steps:24}); await page.mouse.up();
    await page.waitForFunction(()=>window.quillExample.current().yDoc.getMap('quill-annotation-anchors-v1').size>0);
    await peers[1].waitForFunction(()=>window.quillExample.current().yDoc.getMap('quill-annotation-anchors-v1').size>0);
    // Rendering has its own worker ACK after the document state arrives.
    await page.waitForTimeout(800);
    let ink=await Promise.all(clients.map(redInk));
    for(let attempt=0;attempt<24 && !ink.every(p=>p.count>50&&Math.abs(p.x-ink[0].x)<3&&Math.abs(p.y-ink[0].y)<3);attempt++) {
      await page.waitForTimeout(250); ink=await Promise.all(clients.map(redInk));
    }
    check('actual canvas ink appears on all clients',ink.every(p=>p.count>50),ink);
    check('actual canvas ink aligns across sizes',ink.every(p=>Math.abs(p.y-ink[0].y)<3&&Math.abs(p.x-ink[0].x)<3),ink);
    const initialInk=ink[0];
    check('pencil disables local text editing',!(await read(page)).enabled);
    await page.locator(`[data-quill-app-id="${(await read(page)).id}"] .netless-app-quill-mode`).click();
    await page.waitForFunction(()=>window.quillExample.current().editor.isEnabled());
    await page.evaluate(()=>window.quillExample.current().editor.insertText(0,'新增第一段\n新增第二段\n','user'));
    await peers[1].waitForFunction(()=>window.quillExample.current().editor.getText().startsWith('新增第一段'));
    await page.waitForTimeout(900);
    ink=await Promise.all(clients.map(redInk));
    check('inserting paragraphs moves rendered ink with the text',Math.abs((ink[0].y-initialInk.y)-51.2)<2,ink);
    check('text-following ink is synchronized to reader',ink.every(p=>Math.abs(p.y-ink[0].y)<3),ink);
    await scroll(370);
    await peers[1].waitForFunction(()=>Math.abs(window.quillExample.current().viewport.snapshot.y-370)<1);
    await page.waitForTimeout(500);
    ink=await Promise.all(clients.map(redInk));
    check('scroll keeps ink in document coordinates',Math.abs(ink[0].y-initialInk.y-51.2)<2,ink);
    await page.setViewportSize({width:1100,height:800});
    await page.waitForTimeout(500);
    check('resize does not change annotation anchors',Math.abs((await redInk(page)).y-ink[0].y)<2,await redInk(page));
    // Room tool changes keep the document's input mode.
    await page.getByRole('button',{name:'矩形',exact:true}).click();
    await page.waitForFunction(()=>window.quillExample.current().viewport.tool==='rectangle');
    check('external shape tool leaves the editor enabled',(await read(page)).enabled);
    await page.getByRole('button',{name:'选择',exact:true}).click();
    await page.waitForFunction(()=>window.quillExample.current().viewport.tool==='selector');
    check('selector preserves the local editing mode',(await read(page)).enabled);
    // A camera operation goes through the same document viewport controller.
    await page.evaluate(()=>window.quillExample.current().context.getView().moveCamera({centerY:900,animationMode:'immediately'}));
    await peers[1].waitForFunction(()=>Math.abs(window.quillExample.current().viewport.snapshot.y-500)<1);
    check('camera pan synchronizes document viewport',Math.abs((await read(page)).scroll-500)<1);
    await scroll(320);
    await page.waitForTimeout(500);
    for(let i=0;i<clients.length;i++) await clients[i].screenshot({path:`output/playwright/client-${i+1}.png`});
    report.clients=await Promise.all(clients.map(read));
    // Rejoin the reader: no writes or permission promotion, preserve text and ink.
    await peers[1].getByRole('button',{name:'重新入房',exact:true}).click();
    await peers[1].waitForFunction(()=>!!window.quillExample.plugin && window.quillExample.current()?.editor.getLength()>2000);
    await peers[1].waitForTimeout(1000);
    await peers[1].waitForFunction(()=>{const q=window.quillExample.current();return window.quillExample.plugin.currentManager.isServiceSyncReady(q.context.appId);});
    const rejoined=await read(peers[1]), restoredInk=await redInk(peers[1]);
    const restoreDetail={textSame:rejoined.text===report.clients[0].text,y:rejoined.viewport.y,ink:restoredInk};
    check('reader rejoin restores document, viewport and ink', restoreDetail.textSame && Math.abs(restoreDetail.y-320)<1 && restoredInk.count>50,restoreDetail);
    // Both writers can keep alternating; internal publisher coordination is automatic.
    await peers[0].evaluate(()=>window.quillExample.current().viewport.scrollTo(640));
    await page.waitForFunction(()=>Math.abs(window.quillExample.current().viewport.snapshot.y-640)<1);
    await peers[1].waitForFunction(()=>Math.abs(window.quillExample.current().viewport.snapshot.y-640)<1);
    await scroll(0);
    await peers[0].waitForFunction(()=>Math.abs(window.quillExample.current().viewport.snapshot.y)<1);
    await peers[1].waitForFunction(()=>Math.abs(window.quillExample.current().viewport.snapshot.y)<1);
    check('both writable clients alternate shared scroll with no extra permission',
      (await Promise.all(clients.map(read))).every(s=>s.viewport.y===0));
    // Return to the note before checking orphaned-anchor rendering.
    await scroll(320);
    await peers[1].waitForFunction(()=>Math.abs(window.quillExample.current().viewport.snapshot.y-320)<1);
    // Text deletion orphans the note instead of attaching it to unrelated text.
    const anchorIndex=await page.evaluate(()=>Object.values(window.quillExample.current().annotations.getPositions())[0].index);
    await page.evaluate(index=>window.quillExample.current().editor.deleteText(index,1,'user'),anchorIndex);
    await page.waitForTimeout(1200);
    const deletedInk=await Promise.all(clients.map(redInk));
    check('deleted anchor text hides its annotation on every client',deletedInk.every(p=>p.count===0),deletedInk);
    // Input really reaches Quill through the inactive WhiteboardView descendants.
    const box=await page.locator(`[data-quill-app-id="${(await read(page)).id}"] .ql-editor`).boundingBox();
    await page.mouse.click(box.x+60,box.y+45);
    const beforeTyping=(await read(page)).length;
    await page.keyboard.type('editing');
    check('edit mode passes actual keyboard input to Quill while selector is selected',(await read(page)).length===beforeTyping+7);
    for(const peer of peers) await peer.waitForFunction(length=>window.quillExample.current().editor.getLength()===length,beforeTyping+7);
    const secondBox=await app(peers[0]).locator('.ql-editor').boundingBox();
    await peers[0].mouse.click(secondBox.x+50,secondBox.y+40);
    const secondBefore=(await read(peers[0])).length;
    await peers[0].keyboard.type('writer2');
    check('second writable client accepts actual keyboard input',(await read(peers[0])).length===secondBefore+7);
    await page.waitForFunction(length=>window.quillExample.current().editor.getLength()===length,secondBefore+7);
    await peers[1].waitForFunction(length=>window.quillExample.current().editor.getLength()===length,secondBefore+7);
    check('second writable client types directly and synchronizes the document',
      (await Promise.all(clients.map(read))).every(s=>s.length===secondBefore+7));
    await peers[0].getByRole('button',{name:'铅笔',exact:true}).click();
    await secondToggle.click();
    await peers[0].waitForFunction(()=>{const v=window.quillExample.current().viewport;return v.drawing&&v.annotationReady;});
    const secondOverlay=await app(peers[0]).locator('.netless-app-quill-overlay').boundingBox(),secondScale=(await read(peers[0])).scale;
    const previousAnchors=(await read(peers[0])).anchorCount;
    await peers[0].mouse.move(secondOverlay.x+120*secondScale,secondOverlay.y+120*secondScale);
    await peers[0].mouse.down();
    await peers[0].mouse.move(secondOverlay.x+240*secondScale,secondOverlay.y+120*secondScale,{steps:20});
    await peers[0].mouse.up();
    await peers[1].waitForFunction(count=>window.quillExample.current().yDoc.getMap('quill-annotation-anchors-v1').size>count,previousAnchors);
    ink=await Promise.all(clients.map(redInk));
    for(let attempt=0;attempt<24&&!ink.every(p=>p.count>50);attempt++) {
      await page.waitForTimeout(250);ink=await Promise.all(clients.map(redInk));
    }
    check('second writable client draws immediately and reader receives actual ink',ink.every(p=>p.count>50),ink);
    await secondToggle.click();
    // Existing Room writableChange remains the only runtime permission switch.
    await peers[0].evaluate(()=>window.quillExample.room.setWritable(false));
    await peers[0].waitForFunction(()=>!window.quillExample.current().editor.isEnabled()&&window.quillExample.current().viewport.$scroll.disabled);
    const demoted=await read(peers[0]);
    await peers[0].mouse.move(secondOverlay.x+80,secondOverlay.y+80);
    await peers[0].mouse.wheel(0,200);
    await peers[0].mouse.click(secondOverlay.x+80,secondOverlay.y+80);
    await peers[0].keyboard.type('denied');
    await peers[0].waitForTimeout(300);
    const denied=await read(peers[0]);
    check('Room writableChange to read-only disables editing drawing and scrolling',
      denied.text===demoted.text&&denied.viewport.y===demoted.viewport.y&&await secondToggle.isDisabled());
    await peers[0].evaluate(()=>window.quillExample.room.setWritable(true));
    await peers[0].waitForFunction(()=>window.quillExample.current().editor.isEnabled()&&!window.quillExample.current().viewport.$scroll.disabled);
    await peers[0].evaluate(()=>window.quillExample.current().viewport.scrollTo(700));
    await page.waitForFunction(()=>Math.abs(window.quillExample.current().viewport.snapshot.y-700)<1);
    await peers[1].waitForFunction(()=>Math.abs(window.quillExample.current().viewport.snapshot.y-700)<1);
    check('restoring Room writable permission immediately restores shared scrolling',true);
    check('all accepted states complete',true);
  } catch(error) {
    report.error=String(error);
    report.failureClients=await Promise.all(page.context().pages().map(p=>p.evaluate(()=>{
      const q=window.quillExample?.current();
      return q&&{length:q.editor.getLength(),writable:q.context.getIsWritable(),enabled:q.editor.isEnabled(),tool:q.viewport.tool,viewport:q.viewport.snapshot};
    }).catch(()=>null)));
    for(const peer of page.context().pages()) if(peer!==page) {
      const cdp=await page.context().newCDPSession(peer);
      await cdp.send('Runtime.terminateExecution').catch(()=>{});
      await peer.close().catch(()=>{});
    }
    throw error;
  } finally {
    await page.evaluate(report=>window.__quillAcceptance=report,report);
  }
}
