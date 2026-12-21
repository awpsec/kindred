const {chromium,webkit}=require(process.env.KINDRED_PLAYWRIGHT_MODULE||'playwright');
const {server,token,setScreenshot}=require('./fixtures/desktop.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const artifacts=process.env.KINDRED_TEST_ARTIFACTS||path.resolve(__dirname,'../../test-results');fs.mkdirSync(artifacts,{recursive:true});
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port;
 const engine=process.env.WEBKIT?'webkit':process.env.KINDRED_TEST_BROWSER==='edge'?'edge':'chromium';
 const browser=await(process.env.WEBKIT?webkit:chromium).launch(process.env.WEBKIT?{headless:!process.env.KINDRED_HEADED}:{headless:!process.env.KINDRED_HEADED,...(engine==='edge'?{channel:'msedge'}:{})});
 const errors=[];
 for(const platform of ['windows','linux','macos']) {
  const context=await browser.newContext({viewport:{width:1320,height:860},acceptDownloads:true});
  await context.addInitScript(({token,platform})=>{
   sessionStorage.setItem('kindred-token',token);window.__KINDRED_DESKTOP={platform};window.nativeCalls=[];let maximized=false;
   window.__TAURI__={core:{invoke:async(command,args={})=>{nativeCalls.push({command,args});if(command==='window_action'){if(args.action==='maximize')maximized=!maximized;return maximized;}if(command==='notification_status')return {enabled:true,error:''};return null;}}};
  },{token,platform});
  const p=await context.newPage();p.setDefaultTimeout(12000);p.on('pageerror',e=>errors.push(e.message));
  await context.route('**/*',r=>r.request().url().startsWith(origin)||r.request().url().startsWith('blob:')?r.continue():r.abort());
  await p.setViewportSize({width:640,height:360});await p.goto(origin+'/fixture/site');const png=await p.screenshot();setScreenshot(png);
  await p.setViewportSize({width:1320,height:860});await p.goto(origin);await p.locator('.chat-media-thumbnail img').waitFor();
  await p.waitForFunction(()=>document.querySelector('.chat-media-thumbnail img')?.naturalWidth===640);
  await p.locator('#identity-button').hover();
  const identity=await p.locator('#identity-button').evaluate(row=>{
   const center=node=>{const r=node.getBoundingClientRect();return r.y+r.height/2;};
   return {row:center(row),avatar:center(row.querySelector('.user-avatar')),name:center(row.querySelector('#identity-name'))};
  });
  assert(Math.abs(identity.row-identity.avatar)<1&&Math.abs(identity.row-identity.name)<1,JSON.stringify(identity));
  const screenshotControl=p.locator('.chat-media-dialog').getByRole('button',{name:'Download',exact:true});
  for(const width of [1320,390]) {
   await p.setViewportSize({width,height:860});
   await p.getByRole('button',{name:'Open image: Website screenshot',exact:true}).click();
   await p.waitForFunction(()=>document.querySelector('.chat-media-dialog img')?.naturalWidth===640);
   const placement=await p.locator('.chat-media-dialog img').evaluate(image=>{const r=image.getBoundingClientRect();return {inside:r.x>=0&&r.right<=innerWidth&&r.y>=0&&r.bottom<=innerHeight};});
   assert(placement.inside,JSON.stringify(placement));
   assert(await screenshotControl.locator('svg').count());
   await screenshotControl.focus();assert(await screenshotControl.evaluate(n=>n===document.activeElement));
   await p.screenshot({path:path.join(artifacts,`${engine}-${platform}-${width}-media.png`)});
   await p.keyboard.press('Escape');
  }
  await p.setViewportSize({width:1320,height:860});
  assert.equal(await p.locator('.window-control').count(),3);assert.equal(await p.locator('.desktop-titlebar.macos').count(),platform==='macos'?1:0);
  if(platform==='macos')await p.getByRole('button',{name:'Toggle full screen',exact:true}).click();
  else {await p.getByRole('button',{name:'Maximize window',exact:true}).click();await p.getByRole('button',{name:'Restore window',exact:true}).click();}
  assert(await p.evaluate(()=>nativeCalls.some(c=>c.command==='start_desktop')));
  const dragResult=await p.evaluate(()=>{
   const panel=document.querySelector('#computer-panel');panel.classList.add('expanded');panel.hidden=false;
   const region=panel.querySelector('.computer-window-drag'),before=nativeCalls.length;
   region.dispatchEvent(new MouseEvent('mousedown',{bubbles:true,button:0,detail:1}));
   const dragged=nativeCalls.slice(before).some(c=>c.command==='window_action'&&c.args.action==='drag');
   const controlsBefore=nativeCalls.length;
   panel.querySelector('button').dispatchEvent(new MouseEvent('mousedown',{bubbles:true,button:0,detail:1}));
   const controlDragged=nativeCalls.slice(controlsBefore).some(c=>c.command==='window_action'&&c.args.action==='drag');
   const width=region.getBoundingClientRect().width;panel.hidden=true;panel.classList.remove('expanded');
   return {dragged,controlDragged,width};
  });
  assert(dragResult.dragged&&!dragResult.controlDragged&&dragResult.width>=48,JSON.stringify(dragResult));
  // An enlarged file preview covers the chat header; its own header must move the window.
  const reviewDrag=await p.evaluate(()=>{
   const conversation=document.querySelector('.conversation'),pane=conversation.querySelector('.document-review');
   conversation.classList.add('has-document-review','document-review-full');pane.hidden=false;pane.inert=false;
   const r=pane.querySelector('.document-review-header').getBoundingClientRect(),hit=document.elementFromPoint(r.x+40,r.y+r.height/2);
   const before=nativeCalls.length;hit.dispatchEvent(new MouseEvent('mousedown',{bubbles:true,button:0,detail:1}));
   const dragged=nativeCalls.slice(before).some(c=>c.command==='window_action'&&c.args.action==='drag');
   const controlsBefore=nativeCalls.length;pane.querySelector('.document-review-header button').dispatchEvent(new MouseEvent('mousedown',{bubbles:true,button:0,detail:1}));
   const controlDragged=nativeCalls.slice(controlsBefore).some(c=>c.command==='window_action'&&c.args.action==='drag');
   conversation.classList.remove('has-document-review','document-review-full');pane.hidden=true;pane.inert=true;
   return {inHeader:!!hit?.closest('.document-review-header'),top:r.y,dragged,controlDragged};
  });
  assert(reviewDrag.inHeader&&reviewDrag.top<=48&&reviewDrag.dragged&&!reviewDrag.controlDragged,JSON.stringify(reviewDrag));

  await p.getByRole('button',{name:'Open image: Website screenshot',exact:true}).click();
  const downloaded=p.waitForEvent('download');await screenshotControl.click();
  const download=await downloaded,downloadPath=path.join(artifacts,`${engine}-${platform}-screenshot.png`);await download.saveAs(downloadPath);assert.deepEqual(fs.readFileSync(downloadPath),png);
  await p.waitForFunction(()=>document.querySelector('.chat-media-dialog img')?.naturalWidth===640);
  await p.locator('.chat-media-dialog').getByRole('button',{name:'Close',exact:true}).click();
  await p.reload();await p.waitForFunction(()=>document.querySelector('.chat-media-thumbnail img')?.naturalWidth===640);
  await p.screenshot({path:path.join(artifacts,`${engine}-${platform}-chat.png`)});
  await p.locator('#bot-details').click();await p.locator('.avatar-customize').hover();
  await p.waitForFunction(()=>getComputedStyle(document.querySelector('.avatar-customize .character-body > path')).strokeWidth==='6px');
  const hover=await p.locator('.avatar-customize').evaluate(n=>({background:getComputedStyle(n).backgroundColor,stroke:getComputedStyle(n.querySelector('.character-body > path')).strokeWidth}));
  assert.equal(hover.background,'rgba(0, 0, 0, 0)');assert.equal(hover.stroke,'6px');
  for(const [theme,ink] of [['dark','rgb(0, 0, 0)'],['light','rgb(255, 255, 255)']]) {
   await p.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);await p.waitForTimeout(240);
   assert.equal(await p.locator('.avatar-customize .character-eyes').evaluate(n=>getComputedStyle(n).fill),ink);
   if(theme==='dark')assert.equal(await p.locator('body').evaluate(n=>getComputedStyle(n).backgroundColor),'rgb(0, 0, 0)');
  }
  await p.locator('.avatar-customize').hover();
  const picker=p.locator('.avatar-popover');
  assert.equal(await picker.locator('.shape-option').count(),8);assert.equal(await picker.locator('.color-option').count(),14);
  assert.equal(await p.getByRole('button',{name:'Shape & color',exact:true}).count(),0);
  await picker.getByRole('button',{name:'hexagon',exact:true}).focus();await p.keyboard.press('Enter');
  await p.waitForFunction(()=>document.querySelector('.quick-shapes .selected')?.getAttribute('aria-label')==='hexagon');
  assert.equal((await(await fetch(origin+'/api/bots')).json())[0].profile.shape,'hexagon');
  assert(await picker.getByRole('button',{name:'hexagon',exact:true}).evaluate(n=>n===document.activeElement));
  await picker.getByRole('button',{name:'cloud',exact:true}).focus();await p.keyboard.press('Enter');
  await p.waitForFunction(()=>document.querySelector('.quick-shapes .selected')?.getAttribute('aria-label')==='cloud');
  await picker.locator('.color-option').last().click();
  await p.waitForFunction(()=>document.querySelector('.quick-colors button:last-child')?.getAttribute('aria-pressed')==='true');
  assert.equal((await(await fetch(origin+'/api/bots')).json())[0].profile.shape,'cloud');
  assert.equal(await p.locator('#avatar-dialog').evaluate(n=>n.open),false);
  await p.evaluate(()=>document.documentElement.dataset.theme='dark');await p.waitForTimeout(240);
  await p.screenshot({path:path.join(artifacts,`${engine}-${platform}-picker.png`)});
  let releaseBots,requestedBots;
  const botsRequested=new Promise(resolve=>{requestedBots=resolve;}),botsGate=new Promise(resolve=>{releaseBots=resolve;});
  const delayedBots=async route=>{requestedBots();await botsGate;await route.continue();};
  await context.route(origin+'/api/bots',delayedBots);
  await p.reload();await botsRequested;
  assert(await p.locator('#bot-details').isDisabled(),'Details must wait for the conversation to load.');
  releaseBots();await p.locator('#bot-details').click();await p.locator('.avatar-customize').hover();
  await context.unroute(origin+'/api/bots',delayedBots);
  assert.equal(await p.locator('.quick-shapes .selected').getAttribute('aria-label'),'cloud');
  await p.locator('#details-panel .bot-center-actions').getByRole('button',{name:'Bot settings',exact:true}).click();await p.locator('[data-bot-settings-group=behavior]>summary').click();
  await p.getByRole('switch',{name:/Notifications/}).uncheck();
  await p.waitForTimeout(850);assert.equal((await(await fetch(origin+'/api/bots')).json())[0].profile.notifications,false);
  await p.getByRole('switch',{name:/Notifications/}).check();await p.waitForTimeout(850);
  assert.equal((await(await fetch(origin+'/api/bots')).json())[0].profile.notifications,true);
  assert.equal(await p.getByRole('button',{name:'Send test notification',exact:true}).count(),0);
  await context.close();
 }
 const touchContext=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,acceptDownloads:true});
 await touchContext.addInitScript(t=>sessionStorage.setItem('kindred-token',t),token);
 const touchPage=await touchContext.newPage();touchPage.on('pageerror',e=>errors.push(e.message));
 await touchPage.goto(origin);await touchPage.locator('.chat-media-open').first().tap();const touchDialog=touchPage.locator('.chat-media-dialog');const touchDownload=touchDialog.getByRole('button',{name:'Download',exact:true});await touchDownload.waitFor();
 assert(await touchPage.evaluate(()=>matchMedia('(hover:none)').matches));
 assert(await touchDownload.isVisible());
 const touched=touchPage.waitForEvent('download');await touchDownload.tap();assert.equal((await touched).suggestedFilename(),'Website screenshot.png');
  await touchPage.screenshot({path:path.join(artifacts,`${engine}-touch-screenshot-control.png`)});
  await touchDialog.getByRole('button',{name:'Close',exact:true}).tap();await touchPage.locator('#bot-details').tap();await touchPage.locator('.avatar-customize').tap();
  await touchPage.locator('.quick-shapes').getByRole('button',{name:'pebble',exact:true}).tap();
  await touchPage.waitForFunction(()=>document.querySelector('.quick-shapes .selected')?.getAttribute('aria-label')==='pebble');
  const touchBounds=await touchPage.locator('.avatar-popover').evaluate(n=>{const r=n.getBoundingClientRect();return {left:r.left,right:r.right,bottom:r.bottom,width:innerWidth,height:innerHeight,visible:getComputedStyle(n).visibility};});
  assert(touchBounds.left>=0&&touchBounds.right<=touchBounds.width&&touchBounds.bottom<=touchBounds.height&&touchBounds.visible==='visible',JSON.stringify(touchBounds));
  await touchPage.screenshot({path:path.join(artifacts,`${engine}-touch-avatar-picker.png`)});await touchContext.close();
 const webContext=await browser.newContext({viewport:{width:1320,height:860}});
 await webContext.addInitScript(token=>{
  sessionStorage.setItem('kindred-token',token);window.browserNotices=[];
  window.Notification=class {static permission='default';static async requestPermission(){this.permission='granted';return 'granted';}constructor(title,options){browserNotices.push({title,options});}close(){}};
 },token);
 const webPage=await webContext.newPage();webPage.on('pageerror',e=>errors.push(e.message));
 await webPage.goto(origin);await webPage.locator('#bots .bot-link').waitFor();
 assert.equal(await webPage.locator('.desktop-titlebar').count(),0);
 await webPage.locator('#bot-details').click();await webPage.locator('#details-panel .bot-center-actions').getByRole('button',{name:'Bot settings',exact:true}).click();await webPage.locator('[data-bot-settings-group=behavior]>summary').click();
 await webPage.getByRole('switch',{name:'Notifications',exact:true}).uncheck();
 await webPage.getByRole('switch',{name:'Notifications',exact:true}).check();
 await webPage.waitForFunction(()=>Notification.permission==='granted');
 assert.equal(await webPage.evaluate(()=>browserNotices.length),0);
 await fetch(origin+'/fixture/finish',{method:'POST'});
 await webPage.waitForFunction(()=>browserNotices.length===1);
 await webPage.waitForTimeout(4200);assert.equal(await webPage.evaluate(()=>browserNotices.length),1);
 await webContext.close();
 assert.deepEqual(errors,[]);await browser.close();server.close();
 console.log(JSON.stringify({passed:true,engine,checks:['authenticated image display, download, enlarge and reload','media viewer download control with keyboard and touch access','black/white eyes and darker background','eight shapes and silhouette hover outline','no expression or reaction test controls','notification preference persistence','Windows, Linux and macOS chrome rendering and command dispatch']}));
})().catch(e=>{console.error(e);server.close();process.exit(1);});
