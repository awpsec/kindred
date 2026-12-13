process.env.KINDRED_TEST_SECURITY_HEADERS='1';
const {server,token}=require('./fixtures/desktop.cjs');
const {chromium,webkit}=require(process.env.KINDRED_PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port,engine=process.env.WEBKIT?'webkit':'chromium';
 const browser=await ({chromium,webkit}[engine]).launch();
 try{
  const context=await browser.newContext({viewport:{width:1330,height:820},acceptDownloads:true});
  const page=await context.newPage();
  const errors=[],out=process.env.KINDRED_TEST_ARTIFACTS;
  if(out)fs.mkdirSync(out,{recursive:true});
  const shot=async name=>{if(out)await page.screenshot({path:path.join(out,engine+'-'+name+'.png')});};
  page.setDefaultTimeout(30000);page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(t=>{
   if(window!==top)return;
   sessionStorage.setItem('kindred-token',t);
   localStorage.setItem('kindred-artifact-library-pinned','true');
   localStorage.setItem('kindred-pinned-artifacts','["guide"]');
   window.__KINDRED_DESKTOP={platform:'macos'};window.__KINDRED_MAC_OVERLAY=true;
   window.__TAURI__={core:{invoke:async()=>null}};
  },token);
  const now=Math.floor(Date.now()/1000);
  const content=['---','name: weekly-brief','description: Write the Friday update for the team.','---','',
   '# Weekly brief','','Start with **what changed** and one decision for the team.','',
   '## Before you send','','- [x] Check the dashboard against the weekly totals','- [ ] Add a short note from each project lead','- [ ] Share the final draft with the team','',
   '## Report format','','| Section | Owner | Due |','| --- | --- | --- |','| Highlights | Maya | Thu |','| Forecast | Sam | Fri |','',
   'Use the latest ' + String.fromCharCode(96)+'forecast.xlsx'+String.fromCharCode(96)+' from the project folder.','',
   ...Array.from({length:36},(_,i)=>['Note '+(i+1),'']).flat()].join('\r\n');
  let record={id:'guide',title:'SKILL.md',kind:'document',language:'markdown',source:content,state:{owner:'Team'},folder:'Editorial',path:'/artifacts/guide',revision:1,updated:now-120,chat_id:'dm-piper'};
  const others=[['Release notes.md','document','markdown','Editorial'],['Weekly traffic','app','html','Insights'],['December forecast','sheet','html','Insights'],['Team update','slides','html','Insights']];
  const library=()=>[record,...others.map(([title,kind,language,folder],i)=>({id:'a'+i,path:'/artifacts/a'+i,title,folder,kind,language,updated:now-[1320,8700,18000,90000][i],revision:1}))].map(({source,state,...item})=>item);
  const messages=[{seq:1,kind:'message',sender:'user',text:'Can you pull together a short checklist for the Friday brief?',created:now-300},
   {seq:2,kind:'message',sender:'piper',text:'I added the review steps and assigned an owner to each section.',created:now-200},
   {seq:3,sender:'piper',kind:'workspace_artifact',artifact_action:'created',text:'Weekly guide',workspace_artifact:library()[0],created:now-120}];
  await page.route(origin+'/api/chats/dm-piper*',r=>r.fulfill({json:{chat:{id:'dm-piper',name:'Piper',members:['piper']},messages,page:{has_before:false,has_after:false}}}));
  let conversions=0,held,release;
  await page.route(origin+'/api/workspace-artifact**',async r=>{
   const req=r.request(),url=new URL(req.url()).pathname;
   if(url.endsWith('folders'))return r.fulfill({json:['Editorial','Insights']});
   if(url.endsWith('artifacts'))return r.fulfill({json:library()});
   if(!url.endsWith('/guide')){conversions++;return r.fulfill({status:404});}
   if(req.method()==='PATCH'){
    const patch=req.postDataJSON();assert.equal(patch.expected_revision,record.revision);
    if(held){held();held=null;await new Promise(r=>release=r);}
    record={...record,...patch,revision:record.revision+1,updated:now};
   }
   return r.fulfill({json:record});
  });
  const button=(name,root=page)=>root.getByRole('button',{name,exact:true});
  const setTheme=async value=>{await page.evaluate(theme=>document.documentElement.dataset.theme=theme,value);await page.waitForTimeout(220);};
  await page.goto(origin);await page.getByRole('link',{name:'Toggle SKILL.md beside chat'}).waitFor();
  const draft=page.locator('#prompt');await draft.fill('Can we add one more review step?');
  await page.getByRole('link',{name:'Toggle SKILL.md beside chat'}).click();
  const pane=page.locator('.document-review'),code=pane.locator('.document-source-code');
  await code.waitFor();assert.equal(await code.textContent(),content);
  await button('Preview',pane).click();await pane.locator('h1').getByText('Weekly brief').waitFor();
  assert.equal(await pane.locator('details.markdown-properties').evaluate(n=>n.open),false);
  await setTheme('light');await shot('beside-chat');
  assert.equal(await draft.innerText(),'Can we add one more review step?');
  await button('Open in Artifacts',pane).click();
  const studio=page.locator('.artifact-studio'),source=studio.locator('.document-source-code');
  await source.waitFor();assert.equal(await source.textContent(),content);
  assert.equal(await studio.locator('.document-zoom,.document-pdf-page,.document-word').count(),0);
  await setTheme('dark');await shot('source');
  const scroller=studio.locator('.document-source');
  await scroller.evaluate(n=>n.scrollTop=180);
  await setTheme('light');assert.equal(await scroller.evaluate(n=>n.scrollTop),180);
  await button('Preview',studio).click();await studio.locator('h1').getByText('Weekly brief').waitFor();await shot('reading');
  await button('Refresh document').click();await studio.locator('.markdown-reading').waitFor();
  assert.equal(await button('Preview',studio).getAttribute('aria-pressed'),'true');
  await button('Download').click();
  const [file]=await Promise.all([page.waitForEvent('download'),button('Markdown (.md)').click()]);
  assert.equal(file.suggestedFilename(),'SKILL.md');assert.equal(fs.readFileSync(await file.path(),'utf8'),content);
  await button('Edit document').click();const editor=page.getByLabel('Document',{exact:true});
  const edited=content.replace(/\r\n/g,'\n')+'First draft';
  await editor.fill(edited);
  const pending=new Promise(r=>held=r);await editor.press('Control+s');await pending;
  await editor.fill(edited+' still typing');release();
  await page.waitForFunction(()=>!document.querySelector('.artifact-source-editor .primary').disabled);
  // A separate settings tab broadcasts a change. The reader resolves the
  // preference using its own settings API, with its unsaved draft still open.
  const settings=await context.newPage();
  await settings.addInitScript(t=>sessionStorage.setItem('kindred-token',t),token);
  await settings.goto(origin);await settings.locator('#identity-button').click();
  await settings.locator('#identity-menu').getByRole('menuitem',{name:'Settings',exact:true}).click();
  const theme=settings.getByRole('combobox',{name:'Theme',exact:true});
  await theme.selectOption('light');
  await settings.waitForFunction(()=>document.querySelector('.preference-status')?.textContent==='Saved');
  await theme.selectOption('dark');
  await page.waitForFunction(()=>document.documentElement.dataset.theme==='dark');
  await settings.close();await page.bringToFront();
  assert.equal(await editor.inputValue(),edited+' still typing');assert.equal(await page.locator('.artifact-save-status').textContent(),'Unsaved changes');
  await button('Save changes').click();await page.waitForFunction(()=>document.querySelector('.artifact-save-status')?.textContent==='');
  assert.equal(record.source,content+'First draft still typing');assert.equal(record.language,'markdown');assert.deepEqual(record.state,{owner:'Team'});
  await button('Finish editing').click();
  const row=page.locator('[data-artifact-id="guide"]'),search=page.getByLabel('Search artifacts',{exact:true});
  await page.locator('.artifact-folder-heading[data-folder="Editorial"]').click();assert.equal(await row.count(),0);
  await search.fill('SKILL');await row.waitFor();await search.fill('');assert.equal(await row.count(),0);
  await button('Show pinned artifacts').click();await row.waitFor();assert.equal(await studio.locator('[data-artifact-id]').count(),1);
  await button('Actions for SKILL.md').click();await page.getByRole('menuitem',{name:'Unpin artifact'}).click();assert.equal(await row.count(),0);
  await button('Show pinned artifacts').click();
  await page.setViewportSize({width:390,height:780});await source.waitFor();
  await page.waitForFunction(()=>document.querySelector('.artifact-studio-library').getBoundingClientRect().right<=1);await shot('phone');assert(await studio.evaluate(n=>n.scrollWidth<=innerWidth));
  await button('Back to chat').click();assert.equal(await draft.innerText(),'Can we add one more review step?');
  assert.equal(conversions,0);assert.deepEqual(errors,[]);
  console.log('PASS',engine,'hosted Markdown, chat review, theme, source download, concurrent typing, search and pins');
 }finally{await browser.close();server.closeAllConnections();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;server.close();});
