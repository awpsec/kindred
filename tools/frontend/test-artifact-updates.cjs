const {server,token}=require('./fixtures/desktop.cjs');
const {chromium,webkit}=require(process.env.KINDRED_PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port,browser=await(process.env.WEBKIT?webkit:chromium).launch();try{
 const p=await browser.newPage(),errors=[],external=[];p.on('pageerror',e=>errors.push(e.message));
 await p.exposeFunction('openExternal',args=>external.push(args.url));
 await p.addInitScript(t=>{sessionStorage.setItem('kindred-token',t);window.__KINDRED_DESKTOP={platform:'macos'};window.__KINDRED_EXTERNAL_LINKS=true;window.__TAURI__={core:{invoke:async(name,args)=>name==='open_external_url'?(window.launched=await window.openExternal(args)):null}};},token);
 const artifact={id:'brief',title:'Daily brief',kind:'document',language:'markdown',source:'# Brief',state:{},revision:3,path:'/artifacts/brief',updated:1};
 const messages=[{seq:1,sender:'piper',text:'Daily brief',kind:'workspace_artifact',artifact_action:'created',workspace_artifact:artifact,created:1},...[2,3].map(seq=>({seq,sender:'piper',text:'Daily brief',kind:'workspace_artifact',artifact_action:'updated',workspace_artifact:artifact,created:seq}))];
 await p.route(origin+'/api/chats/dm-piper*',r=>r.fulfill({json:{chat:{id:'dm-piper',name:'Piper',members:['piper']},messages}}));
 await p.route(origin+'/api/workspace-artifacts**',r=>r.fulfill({json:new URL(r.request().url()).pathname==='/api/workspace-artifacts'?[artifact]:artifact}));
 await p.goto(origin);await p.locator('.activity-pager:visible').waitFor();
 assert.equal(await p.locator('.workspace-artifact').count(),1);
 const receipt=p.locator('.artifact-update-row:visible'),pager=receipt.locator('.activity-pager:visible'),toggle=pager.locator('.activity-toggle');assert.equal(await pager.locator('.activity-count').innerText(),'2 updates');assert.equal(await p.locator('.artifact-update-row:visible').count(),1);
 await toggle.click();
 const list=p.locator('.activity-history:visible');assert.deepEqual(await list.locator('.activity-option-name').allInnerTexts(),['Updated Daily brief','Updated Daily brief']);
 for(const layout of ['thread','reader','dock']){
  await p.evaluate(name=>document.documentElement.dataset.chatLayout=name,layout);
  const metrics=await receipt.evaluate(row=>{
   const trigger=row.querySelector('.activity-toggle'),bounds=trigger.getBoundingClientRect();
   const hit=document.elementFromPoint(bounds.x+bounds.width/2,bounds.y+bounds.height/2);
   const line=document.createRange();line.selectNodeContents(trigger.querySelector('.activity-count'));
   return [getComputedStyle(row).display,trigger.contains(hit),row.scrollWidth<=row.clientWidth+1,line.getClientRects().length];
  });
  assert.deepEqual(metrics,['grid',true,true,1],layout+' count is in the row and clickable independently of its document link');
  assert(await list.isVisible());
 }
 await list.locator('[data-activity-option="2"]').click();assert.equal(await pager.locator('.activity-count').innerText(),'1 of 2');
 await toggle.press('ArrowRight');assert.equal(await pager.locator('.activity-count').innerText(),'2 updates');
 await receipt.getByRole('link',{name:'Open in browser',exact:true}).click();await p.waitForFunction(()=>window.launched===1);
 assert.equal(external.length,1);assert.match(external[0],/\/artifacts\/brief$/);assert(!p.url().includes('/artifacts/brief'));assert.equal(await pager.locator('.activity-count').innerText(),'2 updates');
 const batches=await p.evaluate(async()=>{const {artifactUpdateBatches}=await import('/workspace-artifacts.js');const m=(seq,action)=>({seq,artifact_action:action,workspace_artifact:{id:'x'}});return [artifactUpdateBatches([m(1,'updated')]).size,[...artifactUpdateBatches([m(1,'created'),m(2,'updated'),m(3,'updated'),{seq:4,text:'Hi'},m(5,'updated')]).values()].map(b=>b.map(m=>m.seq))];});assert.deepEqual(batches,[0,[[2,3]]]);
 messages.push({...messages[2],seq:4,created:4});await p.reload();await p.locator('.activity-count').filter({hasText:'3 updates'}).waitFor();assert.equal(await p.locator('.artifact-update-row:visible').count(),1);await receipt.locator('.artifact-update-link').click({modifiers:['Control']});await p.waitForURL('**/artifacts/brief');await p.locator('.artifact-studio').waitFor();assert.equal(external.length,1);assert.deepEqual(errors,[]);
 console.log('Creation card, paged updates, and native/browser artifact destinations passed');
}finally{await browser.close();await new Promise(r=>server.close(r));}})().catch(e=>{console.error(e);process.exitCode=1;server.close();});
