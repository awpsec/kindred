const assert=require('node:assert/strict');
const {chromium,webkit}=require(process.env.KINDRED_PLAYWRIGHT_MODULE||'playwright');
const {server,token}=require('./fixtures/desktop.cjs');
(async()=>{
 const engine=process.env.WEBKIT?webkit:chromium,browser=await engine.launch();
 try{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const origin='http://127.0.0.1:'+server.address().port,chat={id:'dm-piper',name:'Piper',members:['piper']};
  const now=Math.floor(Date.now()/1000)-80,run={id:'batch',bot_id:'piper',chat_id:chat.id,created:now,status:'completed',prompt:'Share documents',output:'All set.',error:'',depth:0};
  const names=['review-'+'verylongfilename'.repeat(6)+'.txt','Budget.xlsx','Notes.docx','Briefing.pptx','Final.pdf'];
  const attachments=names.map((name,i)=>({name,id:'doc-'+i,size:1024,kind:'file',created:now+i+1}));
  const messages=[
   {seq:1,kind:'message',sender:'user',text:run.prompt,created:now},
   {seq:2,kind:'assistant',sender:'piper',text:'One more file.',run_id:run.id,created:now+4.5},
   {seq:3,kind:'result',sender:'piper',text:run.output,run_id:run.id,created:now+6,attachments},
  ];
  const page=await browser.newPage({hasTouch:true,reducedMotion:'reduce'}),errors=[],requests=[];
  page.setDefaultTimeout(10000);
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(t=>sessionStorage.setItem('kindred-token',t),token);
  await page.route(origin+'/api/**',r=>{
   const path=new URL(r.request().url()).pathname,send=json=>r.fulfill({json});
   if(path==='/api/runs')return send([run]);
   if(path==='/api/runs/batch')return send({run,attachments,events:[],approvals:[]});
   if(path.startsWith('/api/chats/dm-piper'))return send({chat,messages,page:{has_before:false,has_after:false}});
   if(path.startsWith('/api/deliverables/')){requests.push(path);return r.fulfill({contentType:'text/plain',body:'Original file contents'});}
   return r.continue();
  });
  await page.goto(origin);
  const group=page.locator('.shared-attachment-message .document-stack'),first=group.locator('.deliverable-card').first();
  await group.locator('summary').click();
  await first.waitFor();
  assert.match(await group.locator('summary').innerText(),/4 files\s*4.0 KB/);
  assert.deepEqual(await page.locator('#content .deliverable-name').allTextContents(),names);
  assert.equal(await group.locator('.deliverable-card').count(),4);
  assert.equal(await group.locator('.deliverable-card').last().locator('.file-preview').isDisabled(),true);
  assert.equal(await page.locator('[data-message="attachment:doc-4"] .deliverable-card').count(),1);
  for(const [width,theme] of [[1200,'light'],[390,'dark'],[320,'light']]){
   await page.setViewportSize({width,height:820});
   for(const mode of ['dock','reader','thread']){
    await page.evaluate(([chatLayout,theme])=>{Object.assign(document.documentElement.dataset,{chatLayout,theme});},[mode,theme]);
    const metrics=await first.evaluate(card=>{
     const name=card.querySelector('.deliverable-name'),rect=name.getBoundingClientRect(),actions=card.querySelector('.deliverable-actions').getBoundingClientRect();
     return {wrap:name.scrollWidth<=name.clientWidth+1 && rect.height>parseFloat(getComputedStyle(name).lineHeight)*1.5,
      fits:card.scrollWidth<=card.clientWidth+1 && (rect.right<=actions.left+1||rect.bottom<=actions.top+1),
      touch:[...card.querySelectorAll('.deliverable-actions button')].every(b=>b.offsetWidth>=44&&b.offsetHeight>=44)};
    });
    assert.deepEqual(metrics,{wrap:true,fits:true,touch:true},mode+' at '+width+'px');
   }
  }
  assert.deepEqual(requests,[],'Rendering and expanding files must not download them');
  await first.locator('.deliverable-name').click();
  await page.getByText('Original file contents',{exact:true}).waitFor();
  assert.deepEqual(requests,['/api/deliverables/doc-0']);
  assert.deepEqual(errors,[]);
  console.log(engine.name(),'document grouping, real filenames, preview on demand and mobile actions passed');
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
