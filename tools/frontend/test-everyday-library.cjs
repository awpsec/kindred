// Search a real catalog, open its document and exercise the trailing menu
// with an oversized title, a pinned marker and scaled interface text.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium,webkit}=require(process.env.KINDRED_PLAYWRIGHT_MODULE||'playwright');
const {server,token}=require('./fixtures/desktop.cjs');
const engine=process.env.WEBKIT?'webkit':'chromium',out=process.env.KINDRED_TEST_ARTIFACTS;

(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port,browser=await({chromium,webkit}[engine]).launch();
 try{for(const touch of [false,true]){
  const page=await browser.newPage({viewport:{width:touch?390:1180,height:810},hasTouch:touch,reducedMotion:'reduce'});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(token=>{
   sessionStorage.setItem('kindred-token',token);
   localStorage.setItem('kindred-pinned-artifacts','["quarterly"]');
   localStorage.setItem('kindred-artifact-library-pinned','true');
  },token);
  const item={id:'quarterly',title:'Quarterly forecast for a very long project name '+('A'.repeat(100)),language:'markdown',kind:'document',source:'# Forecast',state:{},revision:1,updated:Date.now()/1000};
  let catalogs=0;
  await page.route(origin+'/api/workspace-artifacts**',route=>{
   if(route.request().url().endsWith('/workspace-artifacts')){catalogs++;return route.fulfill({json:[item]});}
   return route.fulfill({json:item});
  });
  await page.goto(origin);await page.locator('#prompt').waitFor();
  await page.keyboard.press('Control+k');
  const search=page.locator('.navigation-search'),input=search.getByRole('combobox');
  await input.fill('quarterly');
  const match=search.locator('[data-item-id="artifact:quarterly"]');
  await match.waitFor();assert.equal(await match.locator('.artifact-kind-icon').count(),1);
  assert.equal(await match.locator('mark').innerText(),'Quarterly');
  const messages=page.waitForResponse(r=>r.url().includes('/messages/search?q=forecast'));
  await input.fill('forecast');await messages;
  assert.equal(catalogs,1,'The palette reuses the index for other queries');
  await match.click();await page.waitForURL('**/artifacts/quarterly');
  await page.locator('.artifact-studio-preview .markdown-document').waitFor();
  if(touch)await page.locator('.artifact-library-reveal').click();
  const row=page.locator('.artifact-library-row').filter({hasText:'Quarterly forecast'});
  const menu=row.locator('.artifact-item-actions');
  await row.waitFor();
  if(!touch)await row.hover();
  for(const scale of [1,1.5]){
   await page.evaluate(s=>document.documentElement.style.setProperty('--text-scale',String(s)),scale);
   const box=await row.evaluate(n=>{
    const rect=sel=>n.querySelector(sel).getBoundingClientRect(),font=sel=>parseFloat(getComputedStyle(n.querySelector(sel)).fontSize);
    const button=rect('.artifact-item-actions'),title=rect('.artifact-studio-library-title'),detail=rect('.artifact-library-identity'),pin=rect('.artifact-item-pin');
    return {w:button.width,h:button.height,clearance:button.x-Math.max(title.right,detail.right,pin.right),
      textSize:font('.artifact-studio-library-title'),overflow:n.scrollWidth-n.clientWidth};
   });
   assert.equal(box.textSize,15*scale);assert(box.clearance>=3&&box.overflow<=1,JSON.stringify(box));
   assert.equal(box.w,touch?44:32);assert.equal(box.h,box.w);
  }
  if(out){fs.mkdirSync(out,{recursive:true});await page.screenshot({path:path.join(out,engine+(touch?'-touch':'-pointer')+'-library.png')});}
  await menu.click();await page.getByRole('menuitem',{name:'Unpin artifact',exact:true}).click();
  assert.equal(await row.locator('.artifact-item-pin').count(),0);
  assert.deepEqual(errors,[]);await page.close();
  console.log('PASS',engine,touch?'touch':'pointer','catalog reuse, search, document navigation and long pinned titles');
 }}finally{await browser.close();server.closeAllConnections();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;server.close();});
