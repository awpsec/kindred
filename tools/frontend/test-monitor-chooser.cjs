const {chromium,webkit}=require(process.env.KINDRED_PLAYWRIGHT_MODULE||'playwright');
const {server,token}=require('./fixtures/desktop.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const artifacts=process.env.KINDRED_TEST_ARTIFACTS||path.resolve(__dirname,'../../test-results/monitor-chooser');fs.mkdirSync(artifacts,{recursive:true});
// Routines has one + for monitors. Choosing Gmail opens a monitor with the cheap
// 15-second check only; no push or public-URL fields.
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
 const engine=process.env.WEBKIT?'webkit':'chromium',browser=await(process.env.WEBKIT?webkit:chromium).launch({headless:true});
 const saved=[],errors=[];let items=[];
 try{
  const context=await browser.newContext({viewport:{width:1280,height:1000},reducedMotion:'reduce'});
  await context.addInitScript(t=>sessionStorage.setItem('kindred-token',t),token);
  await context.route(origin+'/**',route=>{
   const req=route.request(),u=new URL(req.url()),send=json=>route.fulfill({json});
   if(u.pathname==='/identity/meta')return send({profiles:false});
   if(u.pathname==='/api/inbox-monitors'&&req.method()==='POST'){const v=req.postDataJSON();saved.push(v);items=[{...v,id:'gw1',status:'fast',checked_at:0,next_check:0,pending_messages:0,mailbox:'me@example.com'}];return send(items[0]);}
   if(u.pathname==='/api/inbox-monitors')return send({items,minimum_check_seconds:15,public_url:'',provider_sources:[],connections:[{id:'gmail_1',name:'Work Gmail',email:'me@example.com',status:'connected',source:'google'}]});
   if(u.pathname==='/api/composio')return send({configured:false,apps:[]});
   if(u.pathname==='/api/routines')return send([]);
   if(u.pathname==='/api/settings')return send({theme:'dark',reduced_motion:true,notifications:'all'});
   if(u.pathname==='/api/slack-monitoring')return send({connections:[],items:[]});
   return route.continue();
  });
  const p=await context.newPage();p.setDefaultTimeout(12000);p.on('pageerror',e=>errors.push(e.message));
  await p.goto(origin);await p.locator('#app').waitFor({state:'visible'});await p.locator('#identity-button').click();await p.locator('#identity-menu').getByRole('menuitem',{name:'Settings',exact:true}).click();await p.locator('#settings-nav').getByRole('button',{name:'Routines',exact:true}).click();
  await p.getByRole('region',{name:'Slack monitoring'}).waitFor();
  assert.equal(await p.getByRole('button',{name:'Add Slack monitor'}).count(),0,'Routines has one + for monitors');
  const plus=p.locator('.settings-group-head').getByRole('button',{name:'Add monitor',exact:true});assert.equal((await plus.innerText()).trim(),'','The add button is just a plus');
  await plus.click();const chooser=p.locator('.monitor-source-dialog');await chooser.waitFor();await p.screenshot({path:path.join(artifacts,engine+'-chooser.png')});
  await chooser.getByRole('button',{name:/^Gmail/}).click();const d=p.locator('.inbox-monitor-dialog');await d.waitFor();
  assert.equal(await d.getByLabel('Detection').count(),0);assert.equal(await d.getByText('Public Kindred URL').count(),0);assert.equal(await d.getByText('Pub/Sub topic').count(),0);
  const hint=d.getByText('The bot only runs when new mail arrives.',{exact:true});
  await hint.waitFor();await p.screenshot({path:path.join(artifacts,engine+'-gmail-editor.png')});
  await d.getByRole('button',{name:'Create monitor',exact:true}).click();await d.waitFor({state:'detached'});
  assert.equal(saved.length,1);assert.equal(saved[0].mode,'fast');assert.equal(saved[0].account_id,'gmail_1');assert.equal(saved[0].public_url,'');
  await p.locator('.monitor-heading').getByText('Monitoring',{exact:true}).waitFor();
  // Keep the polling explanation in the saved monitor's expanded details.
  const monitor=p.locator('.monitor-row');await monitor.locator('summary.monitor-heading').click();
  await monitor.getByText('Gmail check every 15 seconds · no AI until mail arrives',{exact:true}).waitFor();
  await monitor.getByRole('button',{name:'Edit',exact:true}).click();await hint.waitFor();
  assert.deepEqual(errors,[]);console.log(JSON.stringify({passed:true,engine,onePlus:true,chooseServiceFirst:true,fastOnly:true}));
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exit(1);});
