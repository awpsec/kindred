const {chromium,webkit}=require(process.env.KINDRED_PLAYWRIGHT_MODULE||'playwright');
const {server,token}=require('./fixtures/desktop.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const artifacts=process.env.KINDRED_TEST_ARTIFACTS||path.resolve(__dirname,'../../test-results');fs.mkdirSync(artifacts,{recursive:true});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
 const engine=process.env.WEBKIT?'webkit':'chromium',browser=await(process.env.WEBKIT?webkit:chromium).launch(process.env.WEBKIT?{headless:true}:{headless:true});
 try{
  const context=await browser.newContext({viewport:{width:1320,height:950}}),p=await context.newPage();p.setDefaultTimeout(10000);const errors=[],writes=[];p.on('pageerror',e=>errors.push(e.message));
  let items=[];
  const scheduled={id:'daily',bot_id:'piper',name:'Daily review',prompt:'Review my work',interval_seconds:86400,enabled:true,next_run:Math.floor(Date.now()/1000)+86400};
  const now=()=>Math.floor(Date.now()/1000);
  await context.route(origin+'/**',route=>{
   const req=route.request(),u=new URL(req.url()),send=json=>route.fulfill({json});
   if(u.pathname==='/identity/meta')return send({profiles:false});
   if(u.pathname==='/api/composio')return send({configured:true,apps:[{id:'gmail',accounts:[{id:'ca_work',name:'Work',status:'ACTIVE'}]}]});
   if(u.pathname==='/api/routines')return send([scheduled,...items.map(w=>({id:w.id,bot_id:w.bot_id,name:w.name,enabled:w.enabled,trigger:'activity',frequency:'Constant',monitor:w}))]);
   if(u.pathname==='/api/inbox-monitors'){
    if(req.method()==='GET')return send({items,connections:[{id:'ca_work',name:'Work',status:'connected',source:'kindred'}],public_url:'https://kindred.example.test',minimum_check_seconds:15});
    const v=req.postDataJSON();writes.push(v);assert.equal(v.bot_id,'piper');assert.equal(v.account_id,'ca_work');assert(v.instructions);assert(!('status'in v));
    const w={...v,id:'11111111-2222-4333-8444-555555555555',status:v.enabled?(v.mode==='push'?'waiting_for_push':'fast'):'paused',mailbox:'work@example.test',checked_at:now(),next_check:now()+15,push_at:0,pending_messages:0,error:'',callback_url:v.mode==='push'?'https://kindred.example.test/hooks/gmail/11111111-2222-4333-8444-555555555555':''};items=[w];return send(w);
   }
   if(u.pathname.endsWith('/pause')){items[0].enabled=false;items[0].status='paused';return send({paused:true});}
   if(u.pathname.endsWith('/check')){items[0].checked_at=now();return send(items[0]);}
   return route.continue();
  });
  await context.addInitScript(t=>sessionStorage.setItem('kindred-token',t),token);await p.goto(origin);await p.locator('#app').waitFor({state:'visible'});
  async function openMonitors(page){
   if(await page.locator('#mobile-menu').isVisible())await page.locator('#mobile-menu').click();
   await page.locator('#identity-button').click();
   await page.locator('#identity-menu').getByRole('menuitem',{name:'Settings',exact:true}).click();
   await page.locator('#settings-nav').getByRole('button',{name:'Routines',exact:true}).click();
   await page.getByRole('heading',{name:'Monitors',exact:true}).waitFor();
  }
  async function addGmail(page){
   await page.getByRole('button',{name:'Add monitor',exact:true}).click();
   await page.locator('.monitor-source-dialog').getByRole('button',{name:/^Gmail/}).click();
  }
  await openMonitors(p);
  await p.getByRole('button',{name:'Daily review',exact:true}).waitFor();
  await addGmail(p);
  const d=p.locator('.inbox-monitor-dialog'),row=p.locator('.monitor-row'),heading=row.locator('.monitor-heading');
  await d.getByLabel('Monitor name').fill('Important work mail');
  await d.getByRole('button',{name:'Create monitor',exact:true}).click();await d.waitFor({state:'detached'});
  await heading.getByText('Monitoring',{exact:true}).waitFor();
  assert.equal(await row.getAttribute('open'),null);assert((await heading.boundingBox()).height<40);
  await p.screenshot({path:path.join(artifacts,'inbox-monitors-'+engine+'-compact.png')});
  await heading.click();
  const fast=row.getByText('Gmail check every 15 seconds · no AI until mail arrives',{exact:true});
  await fast.waitFor();assert.equal(writes.length,1);assert.equal(writes[0].mode,'fast');
  await row.getByRole('button',{name:'Pause',exact:true}).click();await heading.getByText('Paused',{exact:true}).waitFor();
  await row.getByRole('button',{name:'Resume',exact:true}).click();await fast.waitFor();
  assert.equal(writes.length,2);assert.equal(writes[1].enabled,true);
  // Existing push monitors keep their delivery settings when edited in Routines.
  const push={mode:'push',topic:'projects/my-project/topics/inbox',service_account:'push@my-project.iam.gserviceaccount.com',public_url:'https://kindred.example.test'};
  Object.assign(items[0],push,{status:'waiting_for_push',callback_url:push.public_url+'/hooks/gmail/'+items[0].id});
  await row.getByRole('button',{name:'Check now',exact:true}).click();
  await row.getByText('Waiting for push · 15-second checks active',{exact:true}).waitFor();
  await row.getByRole('button',{name:'Edit',exact:true}).click();
  await d.getByLabel('Monitor name').fill('Urgent mail');
  await d.getByRole('button',{name:'Save monitor',exact:true}).click();await d.waitFor({state:'detached'});
  assert.equal(writes.length,3);assert.equal(writes[2].name,'Urgent mail');
  for(const [key,value] of Object.entries(push))assert.equal(writes[2][key],value);
  await p.getByText('Google Cloud delivery setup',{exact:true}).click();assert((await p.getByLabel('Push endpoint').inputValue()).includes('/hooks/gmail/'));
  await p.screenshot({path:path.join(artifacts,'inbox-monitors-'+engine+'-desktop.png')});
  assert.equal(await heading.locator('.routine-assignee .character[data-bot-id="piper"]').count(),1);
  assert.equal(await p.locator('#settings-content .routine-card[data-routine-id="daily"] .routine-avatar .character[data-bot-id="piper"]').count(),1);
  await p.locator('.monitor-row').getByRole('button',{name:'Edit',exact:true}).click();
  await d.locator('.dialog-header').getByRole('button',{name:'Close',exact:true}).click();await d.waitFor({state:'detached'});
  await p.locator('#settings-nav').getByRole('button',{name:'Skills',exact:true}).click();
  await p.getByRole('button',{name:'Add skill',exact:true}).click();await p.locator('.skill-dialog').waitFor({state:'visible'});
  await context.close();
  const mobile=await browser.newContext({viewport:{width:390,height:844},colorScheme:'light'}),m=await mobile.newPage();m.setDefaultTimeout(12000);m.on('pageerror',e=>errors.push(e.message));
  await mobile.route(origin+'/**',route=>{
   const u=new URL(route.request().url());if(u.pathname==='/identity/meta')return route.fulfill({json:{profiles:false}});
   if(u.pathname==='/api/composio')return route.fulfill({json:{configured:true,apps:[]}});
   if(u.pathname==='/api/settings')return route.fulfill({json:{name:'You',theme:'light',approval_mode:'auto',notifications:'all'}});
   if(u.pathname==='/api/routines')return route.fulfill({json:[]});
   if(u.pathname==='/api/inbox-monitors')return route.fulfill({json:{items:[],connections:[],public_url:'https://kindred.example.test'}});
   return route.continue();
  });
  await mobile.addInitScript(t=>sessionStorage.setItem('kindred-token',t),token);await m.goto(origin);await m.locator('#app').waitFor({state:'visible'});await openMonitors(m);
  await addGmail(m);
  const connection=m.getByRole('dialog',{name:'Connect Gmail monitoring'});
  await connection.waitFor();
  assert.equal(await m.locator('.inbox-monitor-dialog').count(),0);
  await connection.evaluate(async el=>{await Promise.all(el.getAnimations().map(a=>a.finished.catch(()=>{})));});
  await m.screenshot({path:path.join(artifacts,'inbox-monitors-'+engine+'-mobile.png')});assert(await m.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await mobile.close();assert.deepEqual(errors,[]);console.log(JSON.stringify({engine,inboxRoutines:'passed',unifiedScheduledAndActivity:true,constantFrequency:true,saved:writes.length,pausedResumed:true,existingPushPreserved:true,missingAccount:true}));
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;server.close();});
