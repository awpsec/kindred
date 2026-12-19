// Exercise the shipped page and installed-app layout with the Duo's horizontal
// toolbar touch region present. WebKit alone cannot model native bar hit tests.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {webkit}=require(process.env.KINDRED_PLAYWRIGHT_MODULE||'playwright');
const {server,token,profileID}=require('./fixtures/duo.cjs');
const bundle=path.resolve(__dirname,'../../mobile/ios/KindredCompanion/Web');
const open=require('./fixtures/duo-display-contours.json').open;
const out=process.env.KINDRED_TEST_ARTIFACTS||'/tmp/kindred-duo-sidebar-hitbox';
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const browser=await webkit.launch(),reports=[];fs.mkdirSync(out,{recursive:true});
 try {
  for(const rail of [false,true]) {
   const page=await browser.newPage({viewport:{width:669,height:951},hasTouch:true}),errors=[];
   page.setDefaultTimeout(30000);page.on('pageerror',error=>{errors.push(error.message);console.error('pageerror',error.message);});
   await page.addInitScript(({token,profileID,css,js,open,rail})=>{
    sessionStorage.setItem('kindred-token',token);
    // The rail case uses an older saved preference with no portrait width:
    // open portrait must still start as the avatar rail, landscape as the list.
    localStorage.setItem('kindred-ios-sidebar-v1:'+profileID,JSON.stringify(rail?{width:210,hidden:false}:{width:210,portraitWidth:210,hidden:false}));
    Object.assign(window,{__KINDRED_MOBILE:true,__KINDRED_MOBILE_PLATFORM:'ios',__KINDRED_MOBILE_PROFILE:profileID,__KINDRED_NATIVE_SESSION_BOOTSTRAP:true});
    window.webkit={messageHandlers:{kindredAccounts:{postMessage:()=>{}},kindredNavigation:{postMessage:()=>{}},kindredSession:{postMessage:()=>{}}}};
    window.__KINDRED_IOS_TOOLBAR={x:180,y:30,width:272,height:52};
    window.__KINDRED_IOS_LAYOUT={topInset:24,bottomInset:34,leftInset:0,rightInset:0,railSide:'none',isDuo:true,isDuoInner:true,usesNativeRail:true,isSlab:false,isPortrait:true,viewportHeight:951};
    const contour=open.displayContour.map(([command,...points])=>[command,...points.map((_,i)=>points[i%2?i-1:i+1])]);
    window.__KINDRED_NATIVE_GEOMETRY={width:669,height:951,windowWidth:669,windowHeight:951,displayCorners:open.displayCorners,displayContour:contour,reservedRegions:[{kind:'division',active:false,x:334.5,y:0,width:0,height:951}]};
    document.addEventListener('DOMContentLoaded',()=>{
     const style=document.createElement('style');style.textContent=css;document.head.append(style);(0,eval)(js);
     const toolbar=document.createElement('div');toolbar.id='fixture-native-toolbar';toolbar.setAttribute('aria-hidden','true');
     toolbar.style.cssText='position:fixed;left:180px;top:30px;width:272px;height:52px;z-index:2147483647';document.body.append(toolbar);
    },{once:true});
   },{token,profileID,rail,open,css:fs.readFileSync(path.join(bundle,'MobileLayout.css'),'utf8'),js:fs.readFileSync(path.join(bundle,'MobileLayout.js'),'utf8')});
   // Render a real pinned tile and a normal row in the same portrait rail.
   await page.route('**/api/bots',async route=>{
    const response=await route.fetch(),bots=await response.json();
    bots.find(bot=>bot.id==='izabella').profile.pinned=true;
    await route.fulfill({response,json:bots});
   });
   await page.goto('http://127.0.0.1:'+server.address().port+'/#kindred-chat=dm-vivienne',{waitUntil:'domcontentloaded',timeout:60000});
   await page.locator('#content [data-message="72"]').waitFor({state:'attached'});
   await page.locator('#startup-status').waitFor({state:'hidden'});
   const settled=()=>page.waitForFunction(()=>window.__kindredNativeSidebar?.active()&&!document.querySelector('#app').dataset.mobileResizing&&!document.documentElement.dataset.iosChromeMorphing);
   await settled();
   const first=page.locator('#bots .bot-link').first();
   const proof=()=>first.evaluate(link=>{
    const r=link.getBoundingClientRect(),avatar=link.querySelector('.character').getBoundingClientRect();
    const points=[{x:avatar.x+avatar.width/2,y:avatar.y+avatar.height/2}];
    // A finger-sized square around the avatar must remain reachable, not just
    // a fortunate point in the bottom of the first row.
    for(const dx of [-21,0,21])for(const dy of [-21,0,21])points.push({x:avatar.x+avatar.width/2+dx,y:avatar.y+avatar.height/2+dy});
    if(getComputedStyle(link.querySelector('.bot-info')).display!=='none')points.push({x:r.right-20,y:r.top+r.height/2});
    return {top:r.top,bottom:r.bottom,points:points.map(point=>({...point,hit:document.elementFromPoint(point.x,point.y)?.closest('.bot-link')===link})),label:link.getAttribute('aria-label'),padding:getComputedStyle(document.querySelector('.sidebar')).paddingTop};
   });
   // The first row and its selected fill rest inside the display contour:
   // sample the row's rounded top-left corner and left edge against the
   // same path that clips the list.
   const corner=()=>page.evaluate(()=>{
    const bots=document.querySelector('#bots'),link=document.querySelector('#bots .bot-link');
    const d=bots.style.getPropertyValue('--ios-display-contour').match(/^path\("(.*)"\)$/)?.[1];
    if(!d)return {ok:false,reason:'no contour'};
    const path=new Path2D(d),ctx=document.createElement('canvas').getContext('2d'),b=bots.getBoundingClientRect(),r=link.getBoundingClientRect();
    const radius=parseFloat(getComputedStyle(link).borderTopLeftRadius)||0,points=[];
    for(let i=0;i<=12;i++){const a=Math.PI/2*i/12;points.push([r.left+radius-radius*Math.cos(a)+.5,r.top+radius-radius*Math.sin(a)+.5]);}
    for(let y=r.top+radius;y<r.bottom;y+=2)points.push([r.left+.5,y]);
    const outside=points.filter(([x,y])=>!ctx.isPointInPath(path,x-b.left,y-b.top));
    return {ok:!outside.length,outside,top:r.top,left:r.left};
   });
   const listTop=()=>page.evaluate(()=>({rail:document.documentElement.dataset.iosNativeSidebarRail,
     recent:[...document.querySelectorAll('#bots .recent-heading')].some(node=>node.getClientRects().length)}));
   const chrome=await page.evaluate(()=>{
    const frost=document.querySelector('.chat-top-frost'),history=document.querySelector('#content');
    const rect=frost.getBoundingClientRect();
    return {edge:rect.top,depth:rect.height,history:history.getBoundingClientRect().top,
      clearance:getComputedStyle(history).scrollPaddingTop,
      layers:[...frost.children].filter(el=>getComputedStyle(el).backdropFilter.includes('blur')&&getComputedStyle(el).webkitMaskImage.includes('gradient')).length};
   });
   assert.equal(chrome.edge,0,'the portrait blur reaches the physical viewport edge');
   assert.equal(chrome.history,0,'history can scroll behind the capsule');
   assert.equal(chrome.depth,126,'the blur extends below the measured 82-point rail bottom');
   assert.equal(chrome.clearance,'90px','first message clears the actual controls');
   assert.equal(chrome.layers,4);
   if(rail){
    const pinned=await page.locator('.pinned-bot .character').first().boundingBox();
    const normal=await first.locator('.character').boundingBox();
    assert(pinned&&normal&&Math.abs(pinned.x+pinned.width/2-normal.x-normal.width/2)<1,
      'pinned and unpinned avatars share one center line');
   }
   const before=await proof();
   fs.writeFileSync(path.join(out,`portrait-${rail?'rail':'list'}.json`),JSON.stringify(before,null,2));
   await page.screenshot({path:path.join(out,`portrait-${rail?'rail':'list'}.png`)});
   const state=await listTop();
   assert.equal(state.rail,String(rail),'open portrait starts as the avatar rail unless a portrait width was saved');
   assert(!state.recent,'the open display has no "Recent" heading');
   // A list that reaches under the horizontal toolbar starts below it; the
   // thin rail beside the toolbar starts level with the status-bar clock.
   if(rail)assert(before.top>=50&&before.top<=52,'first rail avatar aligns with the clock beside the toolbar: '+JSON.stringify(before));
   else assert(before.top>=82,'first bot must be below the native horizontal toolbar: '+JSON.stringify(before));
   const clear=await corner();assert(clear.ok,'the first row clears the rounded display corner: '+JSON.stringify(clear));
   assert(before.points.every(point=>point.hit),'the first avatar has an unobstructed 44-point touch target');
   const selected=await first.getAttribute('aria-label'),point=before.points[0];
   await page.touchscreen.tap(point.x,point.y);
   await page.waitForFunction(label=>document.querySelector('#chat-title')?.textContent===label||document.querySelector('.bot-heading strong')?.textContent===label,selected);
   const loadID=await page.evaluate(()=>__KINDRED_DUO_FIXTURE.snapshot().loadID);
   // Search is already inside the safe container; it must not add the top
   // safe-area inset a second time.
   if(!rail&&await page.locator('.sidebar>.search').count()){
    await page.evaluate(()=>document.querySelector('.sidebar').classList.add('ios-searching'));
    const search=await page.locator('.sidebar>.search').boundingBox();
    assert(search.y>=82&&search.y<=94,'search uses the same inset exactly once');
    await page.evaluate(()=>document.querySelector('.sidebar').classList.remove('ios-searching'));
   }
   for(const portrait of [false,true,false,true]) {
    const width=portrait?669:951,height=portrait?951:669;await page.setViewportSize({width,height});
    await page.evaluate(({portrait,width,height,open})=>{
     Object.assign(__KINDRED_IOS_LAYOUT,{topInset:24,rightInset:portrait?0:84,railSide:portrait?'none':'right',isPortrait:portrait,viewportHeight:height});
     window.__KINDRED_IOS_TOOLBAR=portrait?{x:180,y:30,width:272,height:52}:{x:876,y:180,width:52,height:272};
     const contour=portrait?open.displayContour.map(([command,...points])=>[command,...points.map((_,i)=>points[i%2?i-1:i+1])]):open.displayContour;
     Object.assign(__KINDRED_NATIVE_GEOMETRY,{width,height,windowWidth:width,windowHeight:height,displayContour:contour,reservedRegions:[{kind:'division',active:false,x:width/2,y:0,width:0,height}]});
     document.querySelector('#fixture-native-toolbar').style.display=portrait?'block':'none';
     dispatchEvent(new CustomEvent('kindred-ios-layout',{detail:__KINDRED_IOS_LAYOUT}));dispatchEvent(new Event('kindred-native-geometry'));
    },{portrait,width,height,open});
    await settled();
    const current=await proof();
    assert.equal(current.padding,portrait?(rail?'50px':'82px'):'34px','rotation moves the list between the toolbar and the clock line');
    assert.equal((await listTop()).rail,String(portrait&&rail),'only open portrait uses the default rail');
    const clear=await corner();assert(clear.ok,'rotation keeps the first row clear of the display corner: '+JSON.stringify(clear));
    if(portrait)assert(current.points.every(point=>point.hit),'rotation restores the complete first-row target');
   }
   // Keyboard height changes do not move the window's portrait toolbar.
   await page.setViewportSize({width:669,height:520});
   await page.evaluate(()=>{Object.assign(__KINDRED_IOS_LAYOUT,{keyboardVisible:true,viewportHeight:520});dispatchEvent(new CustomEvent('kindred-ios-layout',{detail:__KINDRED_IOS_LAYOUT}));});
   await settled();assert.equal((await proof()).padding,rail?'50px':'82px');
   assert.equal((await listTop()).rail,String(rail),'a keyboard-shortened viewport keeps the portrait list mode');
   assert.equal(await page.evaluate(()=>__KINDRED_DUO_FIXTURE.snapshot().loadID),loadID,'the retained page is not reloaded');
   assert.deepEqual(errors,[]);reports.push({rail,firstBot:selected,portraitHitbox:true,touchSelects:true,rotation:true,keyboard:true});await page.close();
  }
  console.log(JSON.stringify({passed:true,reports}));
 }finally{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1});
