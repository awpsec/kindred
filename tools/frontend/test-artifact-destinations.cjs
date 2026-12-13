process.env.KINDRED_TEST_SECURITY_HEADERS='1';
const {server,token}=require('./fixtures/desktop.cjs');
const {chromium,webkit}=require(process.env.KINDRED_PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port,engine=process.env.WEBKIT?'webkit':'chromium';
 const browser=await ({chromium,webkit}[engine]).launch();
 try{
  const context=await browser.newContext({viewport:{width:1380,height:790}});
  const desktop=await context.newPage(),errors=[],external=[],out=process.env.KINDRED_TEST_ARTIFACTS;
  const shot=async(page,name)=>{if(out){fs.mkdirSync(out,{recursive:true});await page.screenshot({path:path.join(out,engine+'-'+name+'.png')});}};
  context.on('weberror',e=>errors.push(e.error().stack||e.error().message));
  await desktop.exposeFunction('launchBrowser',url=>external.push(url));
  await context.addInitScript(({origin,token})=>{if(window===top&&location.origin===origin)sessionStorage.setItem('kindred-token',token);},{origin,token});
  await desktop.addInitScript(()=>{
   if(window!==top)return;
   window.__KINDRED_DESKTOP={platform:'macos'};window.__KINDRED_MAC_OVERLAY=true;
   window.__KINDRED_FILE_DELIVERY=true;window.__KINDRED_ARTIFACT_FRAME=true;window.__KINDRED_EXTERNAL_LINKS=true;
   window.__TAURI__={core:{invoke:async(name,args)=>name==='open_external_url'?(window.launched=await window.launchBrowser(args.url)):null}};
   localStorage.setItem('kindred-artifact-library-pinned','true');
  });
  const now=Math.floor(Date.now()/1000),id='clients',href='/artifacts/'+id;
  const source=fs.readFileSync(path.join(__dirname,'fixtures','client-board.html'),'utf8');
  const summary={id,title:'Client dashboard',kind:'app',language:'html',path:href,folder:'Projects',revision:1,updated:now-150,chat_id:'dm-piper'};
  let record={...summary,source,state:{approved:false}};
  const messages=[
   {seq:1,kind:'message',sender:'user',text:'Can you keep a dashboard of our active clients and flag anything waiting on me?',created:now-300},
   {seq:2,kind:'message',sender:'piper',text:'Birch Studio is the only client waiting for approval. The other three are on schedule.',created:now-160},
   {seq:3,kind:'workspace_artifact',sender:'piper',artifact_action:'created',workspace_artifact:summary,text:summary.title,created:now-150}
  ];
  await context.route(origin+'/api/chats/dm-piper*',r=>r.fulfill({json:{chat:{id:'dm-piper',name:'Piper',members:['piper']},messages,page:{has_before:false,has_after:false}}}));
  const [run]=await (await fetch(origin+'/api/runs')).json();
  await context.route(origin+'/api/runs',r=>r.fulfill({json:[{...run,output:summary.title}]}));
  await context.route(origin+'/api/workspace-artifact**',async r=>{
   const req=r.request(),url=new URL(req.url()).pathname;
   if(url.endsWith('folders'))return r.fulfill({json:['Projects']});
   if(url.endsWith('artifacts'))return r.fulfill({json:[{...summary,revision:record.revision,updated:record.updated}]});
   assert.equal(url,'/api/workspace-artifacts/'+id);
   if(req.method()==='PATCH'){
    const patch=req.postDataJSON();assert.equal(patch.expected_revision,record.revision);
    record={...record,...patch,revision:record.revision+1};
   }
   return r.fulfill({json:record});
  });
  // Serve the same app shell as the server's direct artifact route.
  await context.route(origin+href,async r=>r.fulfill({response:await r.fetch({url:origin+'/'})}));
  const card=desktop.locator('#content .artifact-file-row'),link=card.locator('.workspace-artifact-link');
  const pane=desktop.locator('.document-review'),draft=desktop.locator('#prompt');
  const frame=root=>root.frameLocator('iframe.artifact-frame:not(.artifact-frame-pending)');
  const board=frame(pane),ready=async(root,text)=>{await frame(root).getByText(text,{exact:true}).waitFor();};
  const launch=async root=>{
   const count=external.length;
   await root.getByRole('link',{name:'Open in browser',exact:true}).click();
   await desktop.waitForFunction(count=>window.launched===count,count+1);
   assert.deepEqual(external,Array(count+1).fill(origin+href));
  };
  await desktop.goto(origin);await link.waitFor();await draft.fill('Can you add a delivery date for Fieldwork?');
  await shot(desktop,'client-closed');
  await link.click();await ready(pane,'12 of 16');
  assert.equal(new URL(desktop.url()).pathname,'/');assert.equal(await desktop.locator('iframe.artifact-frame').count(),1);
  await launch(card);await launch(pane);await ready(pane,'12 of 16');
  await desktop.mouse.move(50,480);await shot(desktop,'client-chat');
  const web=await context.newPage();await web.goto(external[0]);await ready(web,'12 of 16');
  assert.equal(await web.locator('.artifact-workbench-actions .artifact-browser-link').count(),0);
  record={...record,state:{approved:true},revision:2,updated:now};
  await ready(web,'13 of 16');await web.evaluate(()=>document.documentElement.dataset.theme='light');
  await frame(web).locator('html[data-kindred-theme=light]').waitFor();await shot(web,'client-browser');
  await desktop.bringToFront();await ready(pane,'13 of 16');assert.equal(await draft.innerText(),'Can you add a delivery date for Fieldwork?');
  await shot(desktop,'client-updated');
  await link.click();await pane.waitFor({state:'hidden'});
  // Both modifier keys open the library directly, including from a closed pane.
  for(const modifier of ['Control','Meta']){
   await link.click({modifiers:[modifier]});await ready(desktop.locator('.artifact-studio'),'13 of 16');
   assert.equal(new URL(desktop.url()).pathname,href);await launch(desktop.locator('.artifact-studio'));
   if(modifier==='Meta')await shot(desktop,'client-library');
   await desktop.getByRole('button',{name:'Back to chat',exact:true}).click();await link.waitFor();
  }
  assert.equal(external.length,4);assert.equal(context.pages().length,2);
  messages.push(...[4,5].map(seq=>({...messages[2],seq,created:now,artifact_action:'updated'})));
  await desktop.reload();const receipt=desktop.locator('.artifact-update-row:visible');
  await receipt.locator('.artifact-update-link').click();await ready(pane,'13 of 16');await launch(receipt);
  await board.getByText('Add note').click();await board.getByLabel('Note').fill('Client approved');
  await desktop.waitForFunction(()=>document.querySelector('.document-review .workspace-artifact').hasArtifactDraft());
  let warnings=0;desktop.on('dialog',d=>{warnings++;return d.dismiss();});
  await link.click();assert.equal(warnings,1);assert.equal(await board.getByLabel('Note').inputValue(),'Client approved');
  await link.click({modifiers:['Meta']});assert.equal(warnings,2);assert.equal(new URL(desktop.url()).pathname,'/');
  await launch(pane);assert.equal(warnings,2);
  await board.getByText('Save',{exact:true}).click();
  await desktop.waitForFunction(()=>!document.querySelector('.document-review .workspace-artifact').hasArtifactDraft());
  assert.equal(record.state.note,'Client approved');
  await receipt.locator('.artifact-update-link').click({modifiers:['Control']});
  await ready(desktop.locator('.artifact-studio'),'13 of 16');assert.equal(warnings,2);
  await web.bringToFront();await ready(web,'Client approved');
  await frame(web).getByText('Add note').click();assert.equal(await frame(web).getByLabel('Note').inputValue(),'Client approved');
  assert.deepEqual(errors,[]);console.log('PASS',engine,'desktop toggle, updates, external URL, library shortcuts, live browser revision, draft and shared save');
 }finally{await browser.close();server.closeAllConnections();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;server.close();});
