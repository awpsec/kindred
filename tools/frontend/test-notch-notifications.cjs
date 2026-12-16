const {chromium,webkit}=require(process.env.KINDRED_PLAYWRIGHT_MODULE||'playwright');
const {server,token}=require('./fixtures/desktop.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const artifacts=process.env.KINDRED_TEST_ARTIFACTS||path.resolve(__dirname,'../../test-results/notch');fs.mkdirSync(artifacts,{recursive:true});
// The native window is one fixed frame under the camera: bridge + 200 wide,
// menu bar + 150 tall (see frame() in desktop/src/notch.rs).
const W=376,H=182;
const avatars={ochrane:{name:'Ochrane',shape:'capsule',color:'#7960ff',eyes:'curious'},piper:{name:'Piper',shape:'pebble',color:'#e5795f',eyes:'happy'}};
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
 const engine=process.env.WEBKIT?'webkit':'chromium',browser=await(process.env.WEBKIT?webkit:chromium).launch();
 try{
  const context=await browser.newContext({viewport:{width:W,height:H}}),p=await context.newPage(),errors=[];
  p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(12000);
  await p.route(origin+'/notch.*',route=>{const file=new URL(route.request().url()).pathname.slice(1);return route.fulfill({contentType:file.endsWith('.html')?'text/html':file.endsWith('.css')?'text/css':'text/javascript',body:fs.readFileSync(path.resolve(__dirname,'../../ui',file),'utf8')});});
  await p.addInitScript(avatars=>{
   // Keep layout/interaction fixtures alive under a busy test host. The
   // "expiry" alert separately checks the real countdown, including hover.
   const schedule=window.setTimeout.bind(window);window.setTimeout=(fn,delay,...args)=>schedule(fn,(delay===3000||delay===4000)&&window.queue?.[0]?.id!=='expiry'?30000:delay,...args);
   window.calls=[];window.animated=[];window.visible=false;window.mode='hidden';window.activity=[];
   const animate=Element.prototype.animate;Element.prototype.animate=function(frames,options){animated.push({id:window.queue?.[0]?.id,props:[...new Set(frames.flatMap(Object.keys))].filter(k=>!['offset','easing','composite'].includes(k))});return animate.call(this,frames,options);};
   window.layout={top:32,notched:true,bridge_width:176};
   window.queue=[{id:'first',title:'Harold',kind:'run_finished',preview:'Your inbox is checked. Two messages need your attention.',avatar:{shape:'capsule',color:'#7960ff',eyes:'curious'}}];
   window.avatars=avatars;
   // A faithful stand-in for native::action: state, present/mode/hidden, alert actions.
   window.__TAURI__={event:{listen:async(_,callback)=>{window.changed=callback;return()=>{};}},core:{invoke:async(command,args)=>{
    calls.push({command,...args,at:Date.now(),paint:args.action==='present'?{clip:getComputedStyle(document.querySelector('#alert')).clipPath,card:getComputedStyle(document.querySelector('#card')).opacity}:null});
    const current=queue[0],a=args.action;
    if(a==='state')return current||activity.length?structuredClone({alert:current?{...current,queued:queue.length-1}:null,activity,reduced_motion:!!current?.reduced_motion,layout,visible}):null;
    if(a==='present'){if(args.mode==='card'&&current?.id!==args.id)return null;visible=true;mode=args.mode;if(current)window.lastRenewed=Date.now();return null;}
    if(a==='mode'){if(visible)mode=args.mode;return null;}
    if(a==='hidden'){visible=false;mode='hidden';return null;}
    if(a==='open_activity')return null;
    if(current?.id!==args.id)return null;
    if(['hold','release'].includes(a))window.lastRenewed=Date.now();
    if(a==='open')(window.opened||=[]).push(args.id);
    if(['open','dismiss'].includes(a)){queue.shift();setTimeout(()=>changed(),0);}
    return null;
   }}};
   setInterval(()=>{if(queue[0]?.id==='expiry'&&lastRenewed&&Date.now()-lastRenewed>=6000){calls.push({action:'watchdog'});queue.shift();changed();}},100);
  },avatars);
  const settled=()=>p.waitForFunction(()=>document.getAnimations().every(a=>a.playState!=='running'||a.effect?.target?.closest?.('.character')||a.effect?.target?.closest?.('.bars')));
  const box=selector=>p.locator(selector).evaluate(n=>{const r=n.getBoundingClientRect();return{top:r.top,bottom:r.bottom,left:r.left,right:r.right,width:r.width,height:r.height};});
  // The pointer bridge native code evaluates (WKWebView hover is dead in a non-key window).
  const rust=fs.readFileSync(path.resolve(__dirname,'../../desktop/src/notch.rs'),'utf8');
  const nativeScript=rust.match(/window\.eval\(&format!\(r#"([\s\S]*?)"#\)\)/)[1];
  const nativePointer=(x,y,inside=true)=>nativeScript.replaceAll('{{','{').replaceAll('}}','}').replaceAll('{x}',String(x)).replaceAll('{y}',String(y)).replaceAll('{inside}',String(inside));

  // Arrival: the collapsed notch is painted before native presentation, then
  // the silhouette blooms into a card with the avatar, name and a preview.
  // Park the real mouse in a corner no silhouette reaches (Chromium clamps negatives to 0,0).
  await p.mouse.move(W-1,H-1);await p.goto(origin+'/notch.html');await p.waitForFunction(()=>calls.some(c=>c.action==='present'));await p.mouse.move(W-1,H-1);
  const first=await p.evaluate(()=>calls.find(c=>c.action==='present'));
  assert.equal(first.mode,'card');assert(first.paint.clip.startsWith('path('),'Presentation starts from the collapsed silhouette');assert.equal(first.paint.card,'0','Content must not flash before expansion');
  await settled();
  assert.equal(await p.locator('#avatar .character').count(),1);
  assert.equal(await p.locator('#announce').textContent(),'Harold: Your inbox is checked. Two messages need your attention.');
  assert.equal(await p.locator('#announce').getAttribute('role'),'status');
  assert.equal(await p.locator('#preview').textContent(),'Your inbox is checked. Two messages need your attention.');
  const type=await p.evaluate(()=>['#title','#preview'].map(s=>{const c=getComputedStyle(document.querySelector(s));return{size:parseFloat(c.fontSize),weight:+c.fontWeight};}));
  assert(type[0].size>=13&&type[0].weight>=600&&type[1].size>=12,JSON.stringify(type));
  assert(await p.evaluate(()=>animated.filter(a=>a.id==='first').some(a=>a.props.includes('clipPath'))),'Arrival morphs the silhouette');
  assert.equal(await p.locator('#alert').evaluate(n=>getComputedStyle(n).backgroundColor),'rgb(0, 0, 0)');
  // Content sits below the camera clearance and inside the card for each housing height.
  for(const top of [32,37,48]){
   await p.evaluate(top=>{layout.top=top;changed();},top);
   await p.waitForFunction(top=>Math.abs(document.querySelector('#card').getBoundingClientRect().top-(top+8))<.5,top);
   for(const selector of ['#avatar','#title','#preview']){const b=await box(selector);assert(b.top>=top&&b.bottom<=top+80&&b.left>=0&&b.right<=W&&b.width>0,selector+' '+JSON.stringify(b));}
  }
  await p.evaluate(()=>{layout.top=32;changed();});
  assert.equal(await p.locator('#avatar .character').getAttribute('data-shape'),'capsule');
  await p.screenshot({path:path.join(artifacts,engine+'-card.png'),omitBackground:true});

  // Message kinds: a short phrase beside the name, server prefixes removed, and
  // untrusted text rendered as text on at most two lines.
  for(const [kind,preview,phrase,shown] of [
   ['question','Should I reply to the venue now?','asked you something','Should I reply to the venue now?'],
   ['approval','Gmail draft ready for review.','needs your approval','Gmail draft ready for review.'],
   ['approval','Approval requested: gmail_send','needs your approval','Wants to use gmail_send'],
   ['run_finished','Needs help: The server timed out.','needs help','The server timed out.'],
   ['reminder','Reminder: Call Sam','reminder','Call Sam'],
   ['run_finished','','sent you a message.',''],
   ['run_finished','Untrusted <img src=x onerror=alert(1)> '+'A long message with useful details. '.repeat(12),'',null],
  ]){
   await p.evaluate(([kind,preview])=>{queue[0]={id:'kind-'+kind+preview.length,title:'Piper',kind,preview,avatar:avatars.piper};changed();},[kind,preview]);
   await p.waitForFunction(id=>calls.some(c=>c.action==='present'&&c.id===id),'kind-'+kind+preview.length);
   await p.waitForFunction(()=>document.querySelector('#title').textContent==='Piper');
   assert.equal(await p.locator('#kind').textContent(),phrase,kind);
   if(shown!==null)assert.equal(await p.locator('#preview').textContent(),shown,kind);
  }
  assert.equal(await p.locator('#preview img').count(),0);
  const clamp=await box('#preview');assert(clamp.height<=32&&clamp.bottom<=32+80,'Preview clamps to two lines '+JSON.stringify(clamp));
  assert(await p.locator('#alert').isVisible(),'Replacing a visible alert keeps the surface open');

  // Hover through the native pointer bridge holds the card and renews the native
  // lease; leaving restarts the countdown.
  await p.evaluate(()=>{queue[0]={id:'expiry',title:'Mira',kind:'run_finished',preview:'Done.',avatar:{shape:'round',color:'#2475ff'}};changed();});
  await p.waitForFunction(()=>calls.some(c=>c.action==='present'&&c.id==='expiry'));await settled();
  const restingClip=await p.locator('#alert').evaluate(n=>n.style.clipPath);
  await p.evaluate(nativePointer(W/2,32+40));
  await p.waitForTimeout(4500);
  assert(await p.locator('#alert').isVisible(),'Hover must outlast the dismissal deadline');
  assert.equal(await p.evaluate(()=>calls.filter(c=>c.action==='dismiss'&&c.id==='expiry').length),0);
  assert(await p.evaluate(()=>calls.filter(c=>c.action==='hold'&&c.id==='expiry').length)>=4,'Native watchdog lease renews while hovered');
  assert.notEqual(await p.locator('#alert').evaluate(n=>n.style.clipPath),restingClip,'Hover swells the silhouette');
  assert.equal(await p.locator('#alert').evaluate(n=>getComputedStyle(n).transform),'none','Text is never magnified');
  assert.equal(await p.evaluate(()=>calls.filter(c=>c.action==='watchdog').length),0);
  const released=Date.now();await p.evaluate(nativePointer(2,H-2,false));
  await p.waitForFunction(()=>calls.some(c=>c.action==='dismiss'&&c.id==='expiry'));
  assert(Date.now()-released>=2800&&Date.now()-released<4500,'Leaving restarts the three-second countdown');
  await p.locator('#alert').waitFor({state:'hidden'});
  assert(await p.evaluate(()=>calls.some(c=>c.action==='hidden')),'Native window is told the surface folded away');
  assert.equal(await p.locator('#announce').textContent(),'');

  // Keyboard: focus holds like hover, Escape dismisses, and a queued alert takes
  // over the open shape without collapsing in between.
  await p.evaluate(()=>{queue.push({id:'keys',title:'Mira',preview:'x',avatar:{shape:'round',color:'#2475ff'}},{id:'next',title:'Juno',preview:'x',avatar:{shape:'round',color:'#ff9638'}});changed();});
  await p.waitForFunction(()=>calls.some(c=>c.action==='present'&&c.id==='keys'));
  await p.waitForFunction(()=>document.querySelector('#count').textContent==='+1'&&document.querySelector('#ear').dataset.mode==='count');
  await p.keyboard.press('Tab');
  assert.equal(await p.evaluate(()=>document.activeElement.id),'alert');
  await p.waitForFunction(()=>calls.some(c=>c.action==='hold'&&c.id==='keys'));
  await p.evaluate(()=>{window.hiddenDuringHandoff=false;new MutationObserver(()=>{if(document.querySelector('#alert').hidden)hiddenDuringHandoff=true;}).observe(document.querySelector('#alert'),{attributes:true,attributeFilter:['hidden']});});
  await p.keyboard.press('Escape');
  await p.waitForFunction(()=>calls.some(c=>c.action==='present'&&c.id==='next'));
  assert(await p.evaluate(()=>calls.some(c=>c.action==='dismiss'&&c.id==='keys')));
  assert.equal(await p.evaluate(()=>hiddenDuringHandoff),false,'Queued handoff keeps the surface open');
  await p.waitForFunction(()=>document.querySelector('#title').textContent==='Juno'&&getComputedStyle(document.querySelector('#card')).opacity==='1');
  await p.locator('#alert').focus();await p.keyboard.press('Enter');
  await p.waitForFunction(()=>calls.some(c=>c.action==='open'&&c.id==='next'));
  await p.locator('#alert').waitFor({state:'hidden'});

  // Clicking a card brings Kindred forward, and an active Kindred retires notch
  // alerts almost at once (macOS activates on mouse-down). The click must still
  // open the conversation it names, not leave you on whatever chat was open.
  for(const [id,title] of [['ochrane-click','Ochrane'],['perseus-click','Perseus']]){
   await p.evaluate(([id,title])=>{queue.push({id,title,kind:'run_finished',preview:title+' finished.',avatar:avatars.piper});changed();},[id,title]);
   await p.waitForFunction(id=>calls.some(c=>c.action==='present'&&c.id===id),id);await settled();
   await p.evaluate(()=>document.querySelector('#alert').addEventListener('click',()=>setTimeout(()=>{queue=queue.filter(a=>a.test);},60),{once:true,capture:true}));
   await p.locator('#alert').click({position:{x:W/2,y:32+40}});
   await p.waitForFunction(id=>(window.opened||[]).includes(id),id);
   await p.locator('#alert').waitFor({state:'hidden'});await p.mouse.move(W-1,H-1);
  }
  // Working bots: wings sprout beside the notch, the lead avatar on the left
  // and live bars with a count on the right.
  await p.evaluate(()=>{const now=Date.now()/1000;activity=[{id:'run-ochrane',name:'Ochrane',avatar:avatars.ochrane,label:'Drafting the Q4 client summary',started:now-134},{id:'run-piper',name:'Piper',avatar:avatars.piper,label:'Checking the inbox',started:now-41}];changed();});
  await p.waitForFunction(()=>calls.some(c=>c.action==='present'&&c.id==='activity'&&c.mode==='wings'));await settled();
  assert.equal(await p.locator('#ear').getAttribute('data-mode'),'both');assert.equal(await p.locator('#count').textContent(),'2');
  assert.equal(await p.locator('#alert').getAttribute('aria-label'),'2 bots working. Open Kindred');
  const avatar=await box('#avatar');assert(avatar.bottom<=32.5&&avatar.right<=W/2-88,'Lead avatar sits in the left ear '+JSON.stringify(avatar));
  const ears=await box('#ear');assert(ears.left>=W/2+88&&ears.bottom<=32.5,'Bars sit in the right ear '+JSON.stringify(ears));
  await p.screenshot({path:path.join(artifacts,engine+'-wings.png'),omitBackground:true});
  // Hovering the wings opens a panel with one row per bot; a row opens that bot.
  await p.evaluate(nativePointer(W/2-110,16));
  await p.waitForFunction(()=>calls.some(c=>c.action==='mode'&&c.mode==='panel'));await settled();
  assert.equal(await p.locator('.panel-row').count(),2);
  assert.equal(await p.locator('.panel-row').first().locator('.panel-label').textContent(),'Drafting the Q4 client summary');
  assert.match(await p.locator('.panel-row').first().locator('.panel-time').textContent(),/^2m$/);
  const rows=await box('#panel');assert(rows.top>=32&&rows.bottom<=32+20+80+.5,'Panel stays inside its silhouette '+JSON.stringify(rows));
  await p.screenshot({path:path.join(artifacts,engine+'-panel.png'),omitBackground:true});
  await p.evaluate(nativePointer(2,H-2,false));
  await p.waitForFunction(()=>calls.filter(c=>c.action==='mode'&&c.mode==='wings').length>0&&document.querySelector('#panel').style.opacity==='0');
  await p.evaluate(nativePointer(W/2-110,16));
  await p.waitForFunction(()=>calls.filter(c=>c.action==='mode'&&c.mode==='panel').length===2);await settled();
  await p.locator('.panel-row').nth(1).click();
  await p.waitForFunction(()=>calls.some(c=>c.action==='open_activity'&&c.id==='run-piper'));
  await p.mouse.move(W-1,H-1);
  await p.evaluate(nativePointer(2,H-2,false));
  // The row collapsed the surface; with work still running it returns as wings.
  await p.waitForFunction(()=>calls.filter(c=>c.action==='present'&&c.id==='activity').length>=2);await settled();

  // A message over working wings opens from them and folds back into them.
  await p.evaluate(()=>{queue.push({id:'over-wings',title:'Piper',kind:'question',preview:'Reply to the venue now?',avatar:avatars.piper});changed();});
  await p.waitForFunction(()=>calls.some(c=>c.action==='present'&&c.id==='over-wings'&&c.mode==='card'));await settled();
  assert.equal(await p.locator('#ear').getAttribute('data-mode'),'both','Ears keep showing work under a message');
  await p.locator('#alert').focus();await p.keyboard.press('Escape');
  await p.waitForFunction(()=>calls.some(c=>c.action==='dismiss'&&c.id==='over-wings'));
  await p.waitForFunction(()=>mode==='wings');
  assert(await p.locator('#alert').isVisible(),'Dismissing over working bots folds into the wings, not away');

  // Kindred came forward and native code hid the window: the surface restarts
  // from the notch instead of believing it is still showing.
  const presented=await p.evaluate(()=>calls.filter(c=>c.action==='present').length);
  await p.evaluate(()=>{visible=false;mode='hidden';changed();});
  await p.waitForFunction(n=>calls.filter(c=>c.action==='present').length>n&&visible,presented);await settled();

  // Work finished: the wings fold into the notch and the window is released.
  await p.evaluate(()=>{activity=[];changed();});
  await p.locator('#alert').waitFor({state:'hidden'});
  await p.waitForFunction(()=>mode==='hidden');

  // External display (no camera housing) and Reduce Motion: a contained card
  // that only dissolves.
  await p.setViewportSize({width:440,height:162});
  await p.evaluate(()=>{layout={top:12,notched:false,bridge_width:240};queue.push({id:'external',title:'A very long bot name that must stay contained',preview:'A long message with useful details. '.repeat(20),avatar:{shape:'hexagon',color:'#ff9638'},reduced_motion:true});changed();});
  await p.waitForFunction(()=>calls.some(c=>c.action==='present'&&c.id==='external'));await settled();
  assert.equal(await p.locator('html').getAttribute('data-notched'),'false');
  for(const selector of ['#title','#preview','#avatar']){const b=await box(selector);assert(b.top>=12&&b.bottom<=12+80&&b.left>=0&&b.right<=440,selector+' '+JSON.stringify(b));}
  assert.deepEqual(await p.evaluate(()=>[...new Set(animated.filter(a=>a.id==='external').flatMap(a=>a.props))]),['opacity'],'Reduce Motion dissolves without morphing, moving or blurring');
  await p.screenshot({path:path.join(artifacts,engine+'-external.png'),omitBackground:true});
  await p.emulateMedia({reducedMotion:'reduce'});
  assert.equal(await p.locator('#dismiss').count(),0,'No close button');
  await p.locator('#alert').click({position:{x:220,y:40}});
  await p.waitForFunction(()=>calls.some(c=>c.action==='open'&&c.id==='external'));
  assert.deepEqual(errors,[]);await context.close();

  // Settings on each platform, and the main window's working-bot feed on macOS.
  for(const platform of ['macos','windows','linux']){
   const c=await browser.newContext({viewport:{width:1250,height:900}}),page=await c.newPage();
   await page.route(url=>url.pathname==='/api/runs',route=>route.request().method()==='GET'?route.fulfill({contentType:'application/json',body:JSON.stringify([{id:'run-live',bot_id:'piper',chat_id:'dm-piper',prompt:'Long prompt that should not be shown',task_title:'Drafting the Q4 summary',status:'running',output:'',error:'',created:Math.floor(Date.now()/1000)-30,depth:0}])}):route.continue());
   await c.addInitScript(({platform,token})=>{
    sessionStorage.setItem('kindred-token',token);window.__KINDRED_DESKTOP={platform};window.calls=[];
    window.__TAURI__={core:{invoke:async(command,args)=>{calls.push({command,args});if(command==='notification_status')return{enabled:true,notch:{supported:platform==='macos',enabled:false,activity:true}};return null;}}};
   },{platform,token});
   await page.goto(origin);
   if(platform==='macos'){
    await page.waitForFunction(()=>calls.some(c=>c.command==='set_notch_activity'&&c.args.items.length));
    const feed=await page.evaluate(()=>calls.find(c=>c.command==='set_notch_activity'&&c.args.items.length).args);
    assert.deepEqual({...feed.items[0],avatar:undefined},{id:'run-live',bot_id:'piper',chat_id:'dm-piper',name:'Piper',label:'Drafting the Q4 summary',started:feed.items[0].started,avatar:undefined});
    assert.equal(feed.items[0].avatar.name,'Piper');assert.equal(feed.reducedMotion,false);
   }
   await page.locator('#identity-button').click();await page.locator('#identity-menu').getByRole('menuitem',{name:'Settings',exact:true}).click();
   if(platform==='macos'){
    const toggle=page.getByRole('switch',{name:'Notch notifications',exact:true});await toggle.waitFor();
    const wings=page.getByRole('switch',{name:'Show working bots beside the notch',exact:true});
    assert.equal(await wings.isVisible(),false,'The working-bots option appears with notch notifications');
    await toggle.click();
    assert(await page.evaluate(()=>calls.some(c=>c.command==='set_notch_notifications'&&c.args.enabled===true)));
    await wings.waitFor();await wings.click();
    await page.waitForFunction(()=>calls.some(c=>c.command==='set_notch_notifications'&&c.args.enabled===true&&c.args.activity===false));
    await page.getByRole('button',{name:'Test notification',exact:true}).click();assert(await page.getByText('Notch test sent.',{exact:false}).isVisible());
   }else{
    await page.getByRole('button',{name:'Test notification',exact:true}).waitFor();assert.equal(await page.getByText('Notch notifications',{exact:true}).count(),0);
    assert.equal(await page.evaluate(()=>calls.filter(c=>c.command==='set_notch_activity').length),0);
   }
   await c.close();
  }
  console.log(engine+': card arrival and kinds, safe two-line preview, hover hold through the native pointer bridge, keyboard hold/escape/enter, queued handoff, working-bot wings, hover panel and row open, fold back to wings, native re-show, external display, dissolve-only reduced motion, settings on three platforms and the macOS activity feed passed');
 }finally{await browser.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;server.close();});
