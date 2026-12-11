const {chromium,webkit}=require(process.env.KINDRED_PLAYWRIGHT_MODULE||'playwright');
const {server,token}=require('./fixtures/desktop.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const artifacts=process.env.KINDRED_TEST_ARTIFACTS||path.resolve(__dirname,'../../test-results/account-menus');fs.mkdirSync(artifacts,{recursive:true});
// The account switcher should read as the same family of menu as the identity menu,
// and account alerts should be a legible blue badge.
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
 const engine=process.env.WEBKIT?'webkit':'chromium',browser=await(process.env.WEBKIT?webkit:chromium).launch({headless:true});
 try {
  const context=await browser.newContext({viewport:{width:1200,height:760}}),p=await context.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(12000);
  let theme='dark';const profiles=[{id:'personal',name:'Alex Morgan',unread:0},{id:'work',name:'Work',unread:17}];
  await context.route(origin+'/**',route=>{
   const name=new URL(route.request().url()).pathname,send=json=>route.fulfill({json});
   if(name==='/identity/meta')return send({profiles:true,first_user:false,registration:true,legacy_claim:false});
   if(name==='/identity/profiles')return send({active:'personal',legacy:false,admin:true,account_id:'owner',username:'alex',profiles:profiles.map(r=>({...r,active:r.id==='personal'})),directory:[]});
   if(name==='/api/settings')return send({name:'Alex Morgan',theme,approval_mode:'ask'});
   return route.continue();
  });
  await context.addInitScript(t=>sessionStorage.setItem('kindred-token',t),token);
  const result={};
  for(const t of ['dark','light']){
   theme=t;await p.goto(origin);await p.locator('#app').waitFor({state:'visible'});await p.locator('#switch-profiles').waitFor();
   await p.locator('#identity-button').click();const identity=p.locator('#identity-menu');await identity.waitFor();
   await p.screenshot({path:path.join(artifacts,engine+'-identity-'+t+'.png'),clip:{x:0,y:300,width:560,height:460}});
   const look=sel=>p.locator(sel).evaluate(n=>{const s=getComputedStyle(n);return {bg:s.backgroundColor,radius:s.borderRadius,border:s.borderTopColor,shadow:s.boxShadow,padding:s.paddingTop};});
   const identityLook=await look('#identity-menu');await p.keyboard.press('Escape');await p.mouse.click(900,100);
   await p.locator('#switch-profiles').click();const menu=p.getByRole('menu',{name:'Kindred accounts'});await menu.waitFor();
   const menuLook=await look('#profile-menu');
   assert.deepEqual(menuLook,identityLook,'The account switcher uses the identity menu surface');
   const badge=menu.locator('.profile-notification');assert.equal(await badge.textContent(),'9+');
   const colors=await badge.evaluate(n=>{const s=getComputedStyle(n);return [s.backgroundColor,s.color];});
   const [r,g,b]=colors[0].match(/\d+/g).map(Number);assert(b>150&&b>r+60,'badge is blue: '+colors[0]);assert.equal(colors[1],'rgb(255, 255, 255)');
   const rows=await menu.locator('.profile-menu-row:not([aria-disabled=true])').first().evaluate(n=>getComputedStyle(n).fontSize);
   const items=await p.evaluate(()=>{const b=document.createElement('button');b.className='identity-menu-item';document.body.append(b);const f=getComputedStyle(b).fontSize;b.remove();return f;});
   assert.equal(rows,items,'Rows share the identity menu type size');
   await p.screenshot({path:path.join(artifacts,engine+'-accounts-'+t+'.png'),clip:{x:0,y:220,width:560,height:540}});
   await p.keyboard.press('Escape');result[t]={menu:menuLook,badge:colors};
  }
  assert.deepEqual(errors,[]);console.log(JSON.stringify({passed:true,engine,...result}));
 } finally {await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exit(1);});
