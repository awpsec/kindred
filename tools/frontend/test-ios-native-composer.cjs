// Exercise the production native foreground bridge against real draft/send handlers.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {webkit}=require(process.env.KINDRED_PLAYWRIGHT_MODULE||'playwright');
const {server,token,profileID}=require('./fixtures/duo.cjs');
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await webkit.launch();
 try{
  const page=await browser.newPage({viewport:{width:951,height:669}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  let releaseCommands;const commandsReady=new Promise(resolve=>releaseCommands=resolve);
  await page.route('**/api/commands',async route=>{await commandsReady;return route.fulfill({json:[{name:'domain-review',description:'Review a domain',source:'skill',action:'run',parameters:[],usage:'/domain-review'}]});});
  const dir=path.resolve(__dirname,'../../mobile/ios/KindredCompanion/Web');
  await page.addInitScript(({token,profileID,css,native,layout})=>{
   sessionStorage.setItem('kindred-token',token);Object.assign(window,{__KINDRED_MOBILE:true,__KINDRED_MOBILE_PLATFORM:'ios',__KINDRED_MOBILE_PROFILE:profileID,__KINDRED_NATIVE_SESSION_BOOTSTRAP:true,__KINDRED_NATIVE_GLASS:true});
   window.nativeMessages=[];
   window.webkit={messageHandlers:{kindredAccounts:{postMessage:m=>{nativeMessages.push(m);if(m.action==='glass-controls')queueMicrotask(()=>__kindredGlassControls.setActive(m.document,[...m.controls.map(c=>c.id),...(m.composer?['composer']:[])],m.sequence));}},kindredNavigation:{postMessage:()=>{}},kindredSession:{postMessage:()=>{}}}};
   window.__KINDRED_IOS_LAYOUT={topInset:0,bottomInset:24,leftInset:0,rightInset:84,railSide:'right',isDuo:true,isDuoInner:true,usesNativeRail:true,isPortrait:false,viewportHeight:669};
   window.__KINDRED_NATIVE_GEOMETRY={width:951,height:669,windowWidth:951,windowHeight:669,reservedRegions:[]};
   addEventListener('DOMContentLoaded',()=>{const style=document.createElement('style');style.textContent=css;document.head.append(style);(0,eval)(native);(0,eval)(layout);},{once:true});
  },{token,profileID,css:fs.readFileSync(path.join(dir,'MobileLayout.css'),'utf8'),native:fs.readFileSync(path.join(dir,'NativeComposer.js'),'utf8'),layout:fs.readFileSync(path.join(dir,'MobileLayout.js'),'utf8')});
  const base='http://127.0.0.1:'+server.address().port;
  await page.route(base+'/app.js',route=>route.fulfill({contentType:'text/javascript',body:fs.readFileSync(path.resolve(__dirname,'../../ui/app.js'),'utf8')+'\nwindow.nativeAccent=(color)=>{state.general.accent_color="bot";state.bot.profile.color=color;applyChatAccent();};'}));
  await page.route(base+'/api/providers',r=>r.fulfill({json:{providers:[{id:'codex',name:'Codex',kind:'subscription'}]}}));
  await page.route(base+'/api/codex/account',r=>r.fulfill({json:{account:{type:'chatgpt'}}}));
  await page.route(base+'/api/codex/models',r=>r.fulfill({json:{data:[{model:'test',displayName:'Test model',reasoning:true}]}}));
  await page.goto(base+'/#kindred-chat=dm-piper');
  await page.waitForFunction(()=>document.querySelector('#composer').hasAttribute('data-ios-native-composer'));
  const model=()=>page.evaluate(()=>nativeMessages.filter(m=>m.composer).at(-1));
  let state=await model();assert.equal(state.composer.context,'bots:piper|message');
  assert(await page.locator('#composer').evaluate(n=>getComputedStyle(n).backdropFilter==='none'&&getComputedStyle(n).opacity==='0'));
  assert.equal(await page.locator('#prompt').getAttribute('contenteditable'),'false');
  const call=async(action,extra={})=>{const m=await model();return page.evaluate(c=>__kindredNativeComposer.perform(c),{document:m.document,context:m.composer.context,revision:1,text:'Native 🦋 draft',selection:[15,0],action,...extra});};

  const plus=state.composer.items.find(i=>i.symbol==='plus');assert(plus);
  const provider=state.composer.items.find(i=>i.symbol==='chevron.down');
  assert.match(provider?.detail,/test.*High/i,'native button shows the selected model and reasoning effort');
  assert.equal(provider.provider,'codex','the UIKit composer receives the provider mark');
  assert.match(provider.text,/model settings.*codex/i,'VoiceOver describes what the provider button opens');
  assert(provider.rect[2]>=44&&provider.rect[3]>=44&&provider.rect[0]>=plus.rect[0]+plus.rect[2]);
  assert(!state.composer.items.some(item=>item.kind==='image'),'the brand mark is not an attachment');
  assert(await call('action',{id:provider.id}));
  const picker=page.locator('dialog.composer-model-picker[open]');
  async function checkPicker(){
    await picker.locator('.model-picker-providers button[data-provider="codex"][aria-pressed="true"]').waitFor();
    await picker.locator('button[data-model="test"][aria-pressed="true"]').waitFor();
    await picker.locator('button[data-level="high"][aria-pressed="true"]').waitFor();
    const sheet=await picker.boundingBox(),view=page.viewportSize(),insets=await page.evaluate(()=>__KINDRED_IOS_LAYOUT);
    assert(sheet.x>=0&&sheet.y>=0&&sheet.x+sheet.width<=view.width-insets.rightInset&&sheet.y+sheet.height<=view.height-insets.bottomInset,
      'picker must clear the Duo rail and home indicator: '+JSON.stringify({sheet,view,insets}));
    await picker.locator('button[data-level="low"]').click();
    await picker.getByRole('button',{name:'Cancel'}).click();
    await page.waitForFunction(()=>document.querySelector('#composer').hasAttribute('data-ios-native-composer'));
  }
  await checkPicker();
  assert(await call('action',{id:plus.id}));
  await page.waitForFunction(()=>nativeMessages.some(m=>m.action==='native-menu'&&m.items.some(i=>i.title==='Attach files')));
  const nativeMenu=await page.evaluate(()=>nativeMessages.filter(m=>m.action==='native-menu').at(-1));
  assert(nativeMenu.rect[2]>=44&&nativeMenu.rect[3]>=44,'native menu uses the retained composer tap target');
  assert.equal(await page.locator('#composer-menu').evaluate(n=>n.hidden),true,'the retained menu hands presentation to iOS');
  assert(await call('edit'));await page.waitForFunction(()=>document.querySelector('#prompt').value==='Native 🦋 draft');
  assert(await call('focus',{focused:true}));assert.equal(await page.evaluate(()=>__KINDRED_NATIVE_COMPOSER_FOCUSED),true);
  assert.equal(await call('edit',{context:'bots:wrong|message',text:'Must not leak'}),false);
  assert.equal(await call('edit',{revision:0,text:'Stale edit'}),false);
  assert.equal(await page.locator('#prompt').evaluate(n=>n.value),'Native 🦋 draft');
  assert.equal(await call('key',{key:'Enter'}),false,'Return without a completion cannot submit');
  assert(await call('edit',{revision:2,text:'@',selection:[1,0],composing:true}));
  assert(await page.locator('#mention-options').isHidden(),'marked text is left to the input method');
  assert(await call('selection',{revision:2,text:'@',selection:[1,0],composing:false}));
  assert.equal(await page.locator('#prompt').getAttribute('data-composing'),null,'a same-string IME commit restores shortcuts');
  await page.waitForFunction(()=>{const c=nativeMessages.filter(m=>m.composer).at(-1)?.composer;return c?.popup?.height>0&&c.items.some(i=>i.kind==='suggestion');});
  assert((await model()).composer.popup.height>0,'native suggestions keep their real scroll area');
  assert(await call('key',{key:'Enter',revision:2,text:'@',selection:[1,0]}));
  await page.waitForFunction(()=>document.querySelector('#prompt [data-mention]'));
  assert.equal((await (await fetch(base+'/fixture/state')).json()).messages['dm-piper'],72,'Return chooses the suggestion without sending');
  assert(await call('edit',{revision:3,text:'Native 🦋 draft',selection:[15,0]}));
  const top=await page.locator('#composer').boundingBox();await page.setViewportSize({width:466,height:678});
  await page.evaluate(()=>{Object.assign(__KINDRED_IOS_LAYOUT,{isDuoInner:false,isPortrait:true,viewportHeight:678});dispatchEvent(new CustomEvent('kindred-ios-layout',{detail:__KINDRED_IOS_LAYOUT}));});
  await page.waitForFunction(()=>!document.querySelector('#app').dataset.mobileResizing);
  assert.equal(await page.locator('#prompt').evaluate(n=>n.value),'Native 🦋 draft');assert((await page.locator('#composer').boundingBox()).width<top.width);
  const folded=(await model()).composer.items.find(i=>i.provider==='codex');
  assert(await call('action',{id:folded.id,revision:3}));await checkPicker();
  assert.equal(await page.locator('#prompt').evaluate(n=>n.value),'Native 🦋 draft');
  // Opening the modal resigns the native editor. Simulate the next tap to resume editing.
  assert(await call('focus',{focused:true,revision:3}));
  assert(await call('send',{revision:3}));await page.waitForFunction(()=>document.querySelector('#prompt').value==='');
  const response=await fetch(base+'/fixture/state'),receipt=await response.json();assert.equal(receipt.messages['dm-piper'],74,'one real fixture send adds one user and one bot message');
  assert.equal(await page.locator('.ios-reading-indicator').count(),0);
  assert.equal(await page.evaluate(()=>document.activeElement===document.querySelector('#prompt')),false,'UIKit, not WebKit, owns editing focus');
  assert(await call('edit',{revision:4,text:'/',selection:[1,0]}));
  await page.waitForFunction(()=>nativeMessages.filter(m=>m.composer).at(-1)?.composer.items.some(i=>i.kind==='suggestion-label'&&i.text.includes('Loading commands')));
  releaseCommands();
  await page.waitForFunction(()=>nativeMessages.filter(m=>m.composer).at(-1)?.composer.items.some(i=>i.kind==='suggestion'&&i.text.includes('/domain-review')));
  assert((await model()).composer.popup.height>0);
  let commandRow=(await model()).composer.items.find(i=>i.title==='/domain-review');
  assert.equal(commandRow.detail,'Review a domain');assert.equal(commandRow.badge,'Skill');assert.equal(commandRow.selected,true);
  const retainedChoice=await page.locator('#command-option-0').elementHandle();
  for(let i=0;i<5;i++)assert(await call('selection',{revision:4,text:'/',selection:[1,0]}));
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert(await page.evaluate(n=>n.isConnected,retainedChoice),'unchanged UIKit selection does not rebuild and flash command choices');
  assert.equal(await page.locator('#command-options').evaluate(n=>getComputedStyle(n).opacity),'0','only native glass paints the popup');
  assert(await call('edit',{revision:5,text:'/dom',selection:[4,0]}));
  await page.waitForFunction(()=>nativeMessages.filter(m=>m.composer).at(-1)?.composer.text==='/dom');
  // Let the selectionchange-driven command filter publish its replacement rows.
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  let choice=(await model()).composer.items.find(i=>i.kind==='suggestion'&&i.text.includes('/domain-review'));
  assert(await call('action',{revision:5,text:'/dom',selection:[4,0],id:choice.id}));
  await page.waitForFunction(()=>nativeMessages.filter(m=>m.composer).at(-1)?.composer.text==='/domain-review ');
  assert.deepEqual((await model()).composer.selection,[15,0]);
  assert(await call('edit',{revision:6,text:'Please use /dom next',selection:[15,0]}));
  await page.waitForFunction(()=>nativeMessages.filter(m=>m.composer).at(-1)?.composer.items.some(i=>i.kind==='suggestion'&&i.text.includes('/domain-review')));
  assert(await call('key',{key:'Enter',revision:6,text:'Please use /dom next',selection:[15,0]}));
  await page.waitForFunction(()=>nativeMessages.filter(m=>m.composer).at(-1)?.composer.text==='Please use /domain-review next');
  assert.deepEqual((await model()).composer.selection,[25,0],'completion keeps the caret before the existing suffix');
  assert(await call('edit',{revision:7,text:'/zz',selection:[3,0]}));
  await page.waitForFunction(()=>nativeMessages.filter(m=>m.composer).at(-1)?.composer.items.some(i=>i.kind==='suggestion-label'&&i.text.includes('No matching commands')));
  assert.equal((await (await fetch(base+'/fixture/state')).json()).messages['dm-piper'],74,'choosing a command never sends it');
  for(const [color,rgb,ink] of [['#ffffff',[117/255,117/255,117/255],[1,1,1]],['#16764b',[22/255,118/255,75/255],[1,1,1]]]){
   await page.evaluate(c=>nativeAccent(c),color);
   await page.waitForFunction(({rgb,ink})=>{const item=nativeMessages.filter(m=>m.composer).at(-1)?.composer.items.find(i=>i.symbol==='arrow.up');return item?.background?.every((v,i)=>Math.abs(v-rgb[i])<.001)&&item?.foreground?.every((v,i)=>Math.abs(v-ink[i])<.001);},{rgb,ink});
  }
  assert(await call('edit',{revision:8,text:'新',selection:[1,0],composing:true}));
  await page.evaluate(()=>document.querySelector('#settings-button').click());await page.locator('#settings-dialog[open]').waitFor();
  await page.waitForFunction(()=>!document.querySelector('#composer').hasAttribute('data-ios-native-composer'));
  assert.equal(await page.locator('#prompt').getAttribute('contenteditable'),'true');
  assert.equal(await page.evaluate(()=>__KINDRED_NATIVE_COMPOSER_FOCUSED),false);
  assert.equal(await page.locator('#prompt').getAttribute('data-composing'),null,'revocation clears pending marked text');
  assert.deepEqual(errors,[]);console.log(JSON.stringify({passed:true,nativeModelBridge:true,botAccentProjection:true,unicodeDraft:true,staleContextRejected:true,staleRevisionRejected:true,retainedResize:true,oneSend:true,nativeSlashLoadingFilteringSelection:true,completionCaretAndSuffix:true,emptyCommandStatus:true,modalRevocation:true,noSyntheticScrollbar:true}));
 }finally{await browser.close();server.closeAllConnections();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;server.close();});
