const {server,token}=require('./fixtures/desktop.cjs');
const {chromium,webkit}=require(process.env.KINDRED_PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
// The nametag must stay crisp above the top chat frost, with or without the bot pane open.
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await(process.env.WEBKIT?webkit:chromium).launch();
 try{for(const platform of ['macos','windows','linux']){
  const page=await browser.newPage({viewport:{width:1280,height:850}});
  await page.addInitScript(({token,platform})=>{sessionStorage.setItem('kindred-token',token);window.__KINDRED_DESKTOP={platform};window.__TAURI__={core:{invoke:async()=>null}};},{token,platform});
  await page.goto('http://127.0.0.1:'+server.address().port);await page.locator('#bot-details:not([disabled])').waitFor();
  // The frost ignores pointer events, so hit testing would look straight through it.
  // Make it hit-testable for the probe only, then restore it.
  const topmost=()=>page.locator('#bot-details').evaluate(n=>{const frost=[...document.querySelectorAll('.chat-top-frost,.chat-top-frost>span')];frost.forEach(f=>f.style.pointerEvents='auto');const r=n.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);frost.forEach(f=>f.style.pointerEvents='');return{inside:n.contains(hit),hit:hit&&(hit.id||String(hit.className)||hit.tagName)};});
  assert((await topmost()).inside,'Closed pane: nametag is topmost ('+platform+')');
  await page.locator('#bot-details').click();await page.locator('#details-panel:not([hidden])').waitFor();await page.waitForTimeout(300);
  const open=await topmost();
  assert(open.inside,'Open pane: nametag must sit above the chat frost, got '+JSON.stringify(open)+' ('+platform+')');
  if(process.env.KINDRED_SHOT)await page.screenshot({path:`${process.env.KINDRED_SHOT}-${platform}.png`,clip:{x:0,y:0,width:1280,height:200}});
  await page.close();console.log(JSON.stringify({platform,engine:process.env.WEBKIT?'webkit':'chromium',passed:true}));
 }}finally{await browser.close();server.closeAllConnections();server.close();}
})().catch(e=>{console.error(e.message);server.closeAllConnections();server.close();process.exitCode=1});
