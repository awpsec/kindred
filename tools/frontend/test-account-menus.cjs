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
  const placement=menu=>menu.evaluate(async el=>{
   // Measure after the entrance transform has cleared in WebKit as well.
   await Promise.all(el.getAnimations().map(a=>a.finished));
   await new Promise(requestAnimationFrame);
   const anchor=document.querySelector('#identity-button').getBoundingClientRect();
   const {left,bottom,width}=el.getBoundingClientRect();
   return {left,bottom,width,gap:anchor.top-bottom,anchorLeft:anchor.left};
  });
  for(const t of ['dark','light']){
   theme=t;await p.goto(origin);await p.locator('#app').waitFor({state:'visible'});await p.locator('#switch-profiles').waitFor();
   await p.locator('#identity-button').click();const identity=p.locator('#identity-menu');await identity.waitFor();
   const general=await placement(identity);
   await p.screenshot({path:path.join(artifacts,engine+'-identity-'+t+'.png'),clip:{x:0,y:300,width:560,height:460}});
   const look=sel=>p.locator(sel).evaluate(n=>{const s=getComputedStyle(n);return {bg:s.backgroundColor,radius:s.borderRadius,border:s.borderTopColor,shadow:s.boxShadow,padding:s.paddingTop};});
   const identityLook=await look('#identity-menu');await p.keyboard.press('Escape');await p.mouse.click(900,100);
   await p.locator('#switch-profiles').click();const menu=p.getByRole('menu',{name:'Kindred accounts'});await menu.waitFor();
   const menuLook=await look('#profile-menu'),switcher=await placement(menu);
   assert.deepEqual(menuLook,identityLook,'The account switcher uses the identity menu surface');
   const badge=menu.locator('.profile-notification');assert.equal(await badge.textContent(),'9+');
   const colors=await badge.evaluate(n=>{const s=getComputedStyle(n);return [s.backgroundColor,s.color];});
   const [r,g,b]=colors[0].match(/\d+/g).map(Number);assert(b>150&&b>r+60,'badge is blue: '+colors[0]);assert.equal(colors[1],'rgb(255, 255, 255)');
   const rows=await menu.locator('.profile-menu-row:not([aria-disabled=true])').first().evaluate(n=>getComputedStyle(n).fontSize);
   const items=await p.evaluate(()=>{const b=document.createElement('button');b.className='identity-menu-item';document.body.append(b);const f=getComputedStyle(b).fontSize;b.remove();return f;});
   assert.equal(rows,items,'Rows share the identity menu type size');
   await p.screenshot({path:path.join(artifacts,engine+'-accounts-'+t+'.png'),clip:{x:0,y:220,width:560,height:540}});
   assert.deepEqual(switcher,general,'Both menus share their left, width and bottom edge');
   assert.equal(general.gap,8);assert.equal(general.left,general.anchorLeft);
   await p.keyboard.press('Escape');result[t]={menu:menuLook,badge:colors,general,switcher};
  }
  await p.emulateMedia({reducedMotion:'reduce'});
  // The collapsed rail stacks the switch button below the name button.
  await p.evaluate(()=>{
   const shell=document.querySelector('.shell');
   shell.classList.add('sidebar-rail','sidebar-sized');
   shell.style.setProperty('--sidebar-width','76px');
  });
  for(const layout of ['rail','narrow']){
   if(layout==='narrow'){
    await p.setViewportSize({width:290,height:420});await p.reload();
    await p.locator('#mobile-menu').click();
   }
   await p.locator('#identity-button').click();
   const general=await placement(p.locator('#identity-menu'));
   assert.equal(general.gap,8);
   assert(general.left>=8&&general.left+general.width<=await p.evaluate(()=>innerWidth-8));
   await p.locator('#switch-profiles').click();
   const switcher=p.locator('#profile-menu');
   assert.deepEqual(await placement(switcher),general,layout+' switcher placement');
   if(layout==='narrow'){
    assert(await switcher.evaluate(el=>el.getBoundingClientRect().top>=8&&el.scrollHeight>el.clientHeight));
    await p.keyboard.press('End');
    await p.waitForFunction(()=>document.querySelector('#profile-menu').scrollTop>0);
    await p.setViewportSize({width:320,height:500});
    await p.waitForFunction(()=>document.querySelector('#profile-menu').getBoundingClientRect().bottom===document.querySelector('#identity-button').getBoundingClientRect().top-8);
    const resized=await placement(switcher);
    await p.locator('#identity-button').click();
    assert.deepEqual(await placement(p.locator('#identity-menu')),resized,'Resize and direct switch preserve placement');
   }
   await p.keyboard.press('Escape');result[layout]=general;
  }
  assert.deepEqual(errors,[]);console.log(JSON.stringify({passed:true,engine,...result}));
 } finally {await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exit(1);});
