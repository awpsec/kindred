const {chromium,webkit}=require(process.env.KINDRED_PLAYWRIGHT_MODULE||'playwright');
const {server,token}=require('./fixtures/desktop.cjs'),{createFiles}=require('./test-document-previews.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
(async()=>{const files=await createFiles();files['counter.html']=Buffer.from('<button onclick="this.textContent=String(Number(this.textContent)+1)">0</button>');
await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port,engine=process.env.WEBKIT?'webkit':'chromium',browser=await({chromium,webkit}[engine]).launch();let passed=0;
try{const p=await browser.newPage({viewport:{width:1500,height:1000}}),errors=[];p.setDefaultTimeout(20000);p.on('pageerror',e=>errors.push(e.message));
await p.addInitScript(t=>{if(window.top!==window)return;sessionStorage.setItem('kindred-token',t);window.__KINDRED_FILE_DELIVERY=true;window.__KINDRED_ARTIFACT_FRAME=true;window.__KINDRED_DESKTOP={platform:'linux'};window.__TAURI__={core:{invoke:async()=>null}};},token);
const attachments=['review.docx','forecast.xlsx','review.pdf','counter.html'].map(name=>({id:name,kind:'file',name,size:files[name].length}));
const dashboard={id:'clients',path:'/artifacts/clients',title:'Clients',language:'html',kind:'app',revision:1,chat_id:'dm-piper'};
const source=`<input aria-label="Note"><button onclick="kindredArtifact.save({note:document.querySelector('input').value})">Save</button>`;
let releaseSave,saved={};
const saving=new Promise(resolve=>releaseSave=resolve);
await p.route(origin+'/api/workspace-artifacts/clients',async route=>{
 if(route.request().method()==='PATCH'){
  await saving;
  saved=route.request().postDataJSON().state;dashboard.revision++;
 }
 await route.fulfill({json:{...dashboard,source,state:saved}});
});
const messages=()=>Array.from({length:70},(_,i)=>i===68?{seq:69,kind:'workspace_artifact',artifact_action:'created',workspace_artifact:dashboard,sender:'piper',text:'Clients',created:1789050068}:({seq:i+1,kind:i===69?'result':'message',sender:i===69||i%3?'piper':'user',text:`Message ${i+1}. `+'A stable reading position matters while reviewing a document. '.repeat(5),created:1789050000+i,attachments:i===69?attachments:[]}));
await p.route(origin+'/api/chats/dm-piper*',r=>r.fulfill({json:{chat:{id:'dm-piper',name:'Piper',members:['piper']},messages:messages(),page:{has_before:false,has_after:false}}}));
await p.route(origin+'/api/deliverables/*',r=>{const name=decodeURIComponent(new URL(r.request().url()).pathname.split('/').pop());return name==='preview'?r.fulfill({status:503,body:'Conversion unavailable'}):r.fulfill({body:files[name],contentType:'application/octet-stream'});});
await p.route(origin+'/app.js',r=>r.fulfill({contentType:'text/javascript',body:fs.readFileSync(path.resolve(__dirname,'../../ui/app.js'),'utf8')+'\nwindow.reviewFixture={refresh,showPane,hidePane,finishComputerTransition,state,renderHeader,documentReview,chooseChat,chooseBot,openComputer};'}));
await p.goto(origin);await p.locator('#prompt').waitFor();await p.locator('.document-stack>summary').click();await p.locator('.file-preview').first().waitFor();
const pane=p.getByRole('complementary',{name:'File review'}),draft=p.locator('#prompt');
const open=async name=>{await p.waitForFunction(name=>!document.querySelector('[aria-label="File: '+CSS.escape(name)+'"] .file-preview')?.disabled,name);await p.getByRole('region',{name:'File: '+name,exact:true}).getByRole('button',{name:'Preview',exact:true}).evaluate(b=>b.click());await pane.waitFor();};
const close=async()=>{await pane.getByRole('button',{name:'Close preview',exact:true}).click();await pane.waitFor({state:'hidden'});};
await draft.fill('Keep this unsent draft.\nAnd this second line.');await p.locator('#content').evaluate(n=>n.scrollTop=n.scrollHeight);await p.waitForTimeout(180);
await open('forecast.xlsx');await pane.getByRole('button',{name:'Forecast',exact:true}).waitFor();await p.waitForTimeout(400);
assert.equal(await draft.innerText(),'Keep this unsent draft.\nAnd this second line.');assert(await p.locator('#content').evaluate(n=>Math.abs(n.scrollHeight-n.clientHeight-n.scrollTop)<3),'Opening stays at bottom');passed++;
await pane.getByRole('button',{name:'Forecast',exact:true}).click();await pane.getByRole('cell',{name:/^55,?000$/}).waitFor();
await open('review.docx');await pane.locator('.document-review-file:not([hidden]) .document-word').getByText('Quarterly review',{exact:true}).waitFor();
await pane.getByRole('button',{name:'forecast.xlsx',exact:true}).click();assert.equal(await pane.getByRole('button',{name:'Forecast',exact:true}).getAttribute('aria-pressed'),'true','Sheet selection survives switching files');passed++;
await open('review.pdf');await pane.locator('.document-review-file:not([hidden]) canvas').first().waitFor();passed++;
await open('counter.html');const frame=pane.locator('.document-review-file:not([hidden]) iframe');await frame.waitFor();await frame.contentFrame().getByRole('button',{name:'0',exact:true}).click();
await p.getByRole('region',{name:'File: counter.html',exact:true}).evaluate(n=>n.remove());await p.waitForTimeout(50);assert.equal(await frame.contentFrame().getByRole('button',{name:'1',exact:true}).count(),1,'Source card replacement does not dispose reader');
await pane.getByRole('button',{name:'Enlarge preview',exact:true}).click();await p.waitForTimeout(300);assert.equal(await frame.contentFrame().getByRole('button',{name:'1',exact:true}).count(),1,'Expansion retains iframe state');
await p.keyboard.press('Escape');await p.waitForTimeout(100);assert.equal(await pane.getByRole('button',{name:'Enlarge preview',exact:true}).count(),1);
await p.evaluate(()=>reviewFixture.refresh(true));assert.equal(await frame.contentFrame().getByRole('button',{name:'1',exact:true}).count(),1,'Refresh retains preview');passed++;
const out=process.env.KINDRED_TEST_ARTIFACTS||path.resolve(__dirname,'../../test-results/document-review');fs.mkdirSync(out,{recursive:true});
await pane.getByRole('button',{name:'forecast.xlsx',exact:true}).click();
for(const width of [1500,1100,900,760,390,320]){await p.setViewportSize({width,height:1000});await p.waitForTimeout(300);
 const geometry=await p.evaluate(()=>{const rect=s=>{const r=document.querySelector(s).getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width};};return {pane:rect('.document-review'),composer:rect('#composer'),root:rect('.conversation'),overflow:document.documentElement.scrollWidth>innerWidth+1};});
 assert(!geometry.overflow,JSON.stringify(geometry));assert(geometry.pane.right<=width+1&&geometry.pane.left>=0,'Preview fits viewport');
 assert(geometry.composer.right<=geometry.pane.left+1||geometry.composer.bottom<=geometry.pane.top+1,'Composer cannot be covered');
 if([1500,390].includes(width))await p.screenshot({path:path.join(out,engine+'-'+width+'-review.png')});passed++;
}
await close();assert.equal(await draft.innerText(),'Keep this unsent draft.\nAnd this second line.');
await p.setViewportSize({width:1500,height:1000});await p.waitForTimeout(150);
await p.locator('#content').evaluate(n=>n.scrollTop=n.scrollHeight*.45);await p.waitForTimeout(200);
const anchor=()=>p.locator('#content').evaluate(n=>{const top=n.getBoundingClientRect().top;const row=[...n.querySelectorAll(':scope>[data-message]')].find(r=>r.getBoundingClientRect().bottom>top+1);return {seq:row?.dataset.message,y:row?.getBoundingClientRect().top-top};});
const before=await anchor();await open('forecast.xlsx');await pane.getByRole('button',{name:'Overview',exact:true}).waitFor();await p.waitForTimeout(400);const during=await anchor();assert.equal(during.seq,before.seq);assert(Math.abs(during.y-before.y)<3,JSON.stringify({before,during}));await close();const after=await anchor();assert.equal(after.seq,before.seq);assert(Math.abs(after.y-before.y)<3,JSON.stringify({before,after}));passed++;
// Sample motion directly: the composer and name tag travel, with no layout
// property keyframes. A typed draft remains the same DOM/editor throughout.
await p.locator('#content').evaluate(n=>n.scrollTop=n.scrollHeight);await p.waitForTimeout(150);
await p.waitForFunction(()=>!document.querySelector('[aria-label="File: forecast.xlsx"] .file-preview').disabled);
const motion=await p.evaluate(async()=>{document.activeElement?.blur();const form=document.querySelector('#composer'),name=document.querySelector('#bot-details');const surface=document.querySelector('.composer-resize-surface'),rect=n=>{const r=n.getBoundingClientRect();return {x:r.x,width:r.width};};const before={form:form.getBoundingClientRect().x,name:name.getBoundingClientRect().x,surface:rect(surface)};const {openDocumentPreview}=await import('/document-preview.js');openDocumentPreview({card:document.querySelector('[aria-label="File: forecast.xlsx"]'),name:'Motion fixture.txt',extension:'txt',getBlob:async()=>new Blob(['Motion fixture'])});const animations=document.getAnimations().filter(a=>a.effect.getTiming().duration===240);for(const a of animations)a.pause();const frames=[];for(const t of [0,80,160,239]){for(const a of animations)a.currentTime=t;frames.push({form:form.getBoundingClientRect().x,name:name.getBoundingClientRect().x,surface:rect(surface)});}const keys=animations.flatMap(a=>a.effect.getKeyframes().flatMap(f=>Object.keys(f)));for(const a of animations)a.play();return {before,frames,keys,count:animations.length,motion:document.documentElement.dataset.motion};});
assert(Math.abs(motion.before.surface.x-motion.frames[0].surface.x)<2,'Composer surface begins without snapping');assert(Math.abs(motion.before.surface.width-motion.frames[0].surface.width)<2,'Composer width begins without snapping');
assert(motion.frames.some(f=>Math.abs(f.form-motion.frames[0].form)>10),'Composer slides '+JSON.stringify(motion));assert(motion.frames.some(f=>Math.abs(f.name-motion.frames[0].name)>10),'Name tag slides');assert(!motion.keys.some(k=>['height','width','left','right','top','bottom','margin','padding'].includes(k)),'No layout properties animated');passed++;
await close();await p.emulateMedia({reducedMotion:'reduce'});await open('forecast.xlsx');assert.equal(await p.evaluate(()=>document.getAnimations().filter(a=>a.effect.getTiming().duration===240&&a.playState==='running').length),0);await close();passed++;
await p.emulateMedia({reducedMotion:'no-preference'});await open('forecast.xlsx');await p.evaluate(()=>reviewFixture.showPane(document.querySelector('#details-panel')));await pane.waitFor({state:'hidden'});await p.evaluate(()=>reviewFixture.finishComputerTransition());assert.equal(await draft.innerText(),'Keep this unsent draft.\nAnd this second line.');passed++;
await p.evaluate(()=>{reviewFixture.hidePane(document.querySelector('#details-panel'));reviewFixture.finishComputerTransition();});await open('forecast.xlsx');await p.evaluate(()=>{reviewFixture.state.token='changed';reviewFixture.renderHeader();});await pane.waitFor({state:'hidden'});assert.equal(await pane.locator('.document-inline').count(),0);passed++;
// Reversing before a pending renderer finishes must leave one usable pane.
await p.evaluate(()=>{reviewFixture.state.token=sessionStorage.getItem('kindred-token');reviewFixture.renderHeader();});
await open('forecast.xlsx');await p.evaluate(()=>reviewFixture.documentReview.close({restore:false}));await open('review.pdf');await pane.locator('.document-review-file:not([hidden]) canvas').first().waitFor();await p.waitForTimeout(400);assert.equal(await pane.count(),1);assert.equal(await draft.innerText(),'Keep this unsent draft.\nAnd this second line.');await close();passed++;
// Exercise a real sandboxed dashboard, its draft bridge and the host together.
const clients=p.getByRole('link',{name:'Toggle Clients beside chat'}),dashboardFrame=pane.locator('iframe.artifact-frame:not(.artifact-frame-pending)').contentFrame();
const note=dashboardFrame.getByLabel('Note');
await clients.click();await note.fill('Call tomorrow');
await p.waitForFunction(()=>document.querySelector('.document-review .workspace-artifact')?.hasArtifactDraft());
const browserLink=pane.getByRole('link',{name:'Open in browser'});
assert.equal(await browserLink.getAttribute('target'),'_blank');assert.equal(new URL(await browserLink.getAttribute('href')).pathname,'/artifacts/clients');
await pane.getByRole('button',{name:'Enlarge preview',exact:true}).click();
await pane.getByRole('button',{name:'Return to conversation'}).click();
await p.evaluate(()=>reviewFixture.refresh(true));
assert.equal(await note.inputValue(),'Call tomorrow');passed++;
// The oldest tab is dirty. A fifth file must displace a clean tab instead.
await p.evaluate(async()=>{
 const card=document.querySelector('#content [data-workspace-artifact="clients"]');
 for(const name of ['One','Two','Three','Four'])await reviewFixture.documentReview.host({card,name,key:name,renderInto:mount=>mount.textContent=name});
});
assert.deepEqual(await pane.locator('.document-review-tab').allTextContents(),['Clients','Two','Three','Four']);
assert.equal(await browserLink.count(),0);
const cancel=async action=>{
 let prompt;p.once('dialog',async d=>{prompt=d.message();await d.dismiss();});await action();
 assert.match(prompt,/Discard your unsaved artifact edits/);assert(await pane.isVisible());
};
await cancel(()=>pane.getByRole('button',{name:'Close preview',exact:true}).click());
await clients.click();assert.equal(await note.inputValue(),'Call tomorrow');assert.equal(await browserLink.count(),1);passed++;
await cancel(()=>clients.click());
await draft.focus();await cancel(()=>p.keyboard.press('Escape'));
await cancel(()=>p.evaluate(()=>reviewFixture.chooseChat({id:'other'})));
await cancel(()=>p.evaluate(()=>reviewFixture.chooseBot({id:'other'})));
await cancel(()=>p.evaluate(()=>reviewFixture.openComputer()));
await cancel(()=>p.evaluate(()=>document.querySelector('#artifacts-button').click()));
await cancel(()=>pane.getByRole('button',{name:'Open in Artifacts',exact:true}).click());
assert.equal(new URL(p.url()).pathname,'/');
await cancel(()=>p.evaluate(()=>{history.pushState({},'', '/artifacts/clients');window.dispatchEvent(new PopStateEvent('popstate'));}));
assert.equal(new URL(p.url()).pathname,'/');assert.equal(await note.inputValue(),'Call tomorrow');passed++;
// A pending write blocks closing without a discard prompt. Once saved, the
// same chat link dismisses the pane and no extra prompt appears.
await dashboardFrame.getByRole('button',{name:'Save'}).click();
await p.waitForFunction(()=>document.querySelector('.document-review .workspace-artifact')?.isSavingArtifact());
await clients.click();assert(await pane.isVisible());
assert.equal(await p.locator('#notice').innerText(),'Wait for your artifact to finish saving.');
releaseSave();
await p.waitForFunction(()=>!document.querySelector('.document-review .workspace-artifact').hasArtifactDraft());
assert.deepEqual(saved,{note:'Call tomorrow'});
await clients.click();await pane.waitFor({state:'hidden'});passed++;
await clients.click();await note.fill('Discard this edit');
await p.waitForFunction(()=>document.querySelector('.document-review .workspace-artifact')?.hasArtifactDraft());
p.once('dialog',d=>d.accept());await clients.click();await pane.waitFor({state:'hidden'});
assert.equal(await p.locator('.document-review iframe').count(),0);assert.equal(await draft.innerText(),'Keep this unsent draft.\nAnd this second line.');passed++;
// The native mobile platform does not install the desktop review host.
const mobile=await browser.newPage({viewport:{width:390,height:844}});await mobile.addInitScript(t=>{sessionStorage.setItem('kindred-token',t);window.__KINDRED_DESKTOP={platform:'ios'};window.__KINDRED_MOBILE_PLATFORM='ios';},token);await mobile.goto(origin);await mobile.waitForFunction(()=>document.querySelector('#prompt')?.dataset.placeholder==='Message Piper');assert.equal(await mobile.locator('.document-review').count(),0);await mobile.close();passed++;
assert.deepEqual(errors,[]);const receipt={engine,passed,draft:true,readerAnchor:true,bottomFollow:true,retainedRenderer:true,artifactDraftGuard:true,compositorMotion:true,iosUnchanged:true};fs.writeFileSync(path.join(out,engine+'-checks.json'),JSON.stringify({receipt,motion},null,2));console.log(JSON.stringify(receipt));
}finally{await browser.close();server.closeAllConnections();server.close();}})().catch(e=>{console.error(e);process.exit(1)});
