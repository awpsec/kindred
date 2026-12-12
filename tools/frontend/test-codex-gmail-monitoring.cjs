const {chromium,webkit}=require(process.env.KINDRED_PLAYWRIGHT_MODULE||'playwright');
const {server,token}=require('./fixtures/desktop.cjs');
const assert=require('node:assert/strict');

const bots=['piper','sam'].map(id=>({id,name:id==='piper'?'Piper':'Sam',provider:'codex',model:'test',profile:{shape:'round',color:'#2475ff'}}));
bots.push(
 {id:'extra',name:'Extra',provider:'codex',model:'test',profile:{provider_account_id:'other'}},
 {id:'archived',name:'Archived',provider:'codex',model:'test',profile:{archived:true,provider_account_id:'old'}},
 {id:'claude',name:'Claude',provider:'claude-code',model:'test',profile:{provider_account_id:'unrelated'}}
);
const codex=['work','personal','support'].map((name,i)=>({
 id:'codex_gmail_fixture'+i,source:'codex',name:'Primary',email:name+'@example.test',status:'connected',bot_ids:['piper']
}));
const composio={id:'connected_fixture',source:'kindred',name:'Primary',status:'connected'};
const target=codex[1],label='Primary · personal@example.test · Codex';
const visibleOptions=el=>Array.from(el.options).filter(o=>o.value).map(o=>o.textContent);

(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const origin='http://127.0.0.1:'+server.address().port,engine=process.env.WEBKIT?'webkit':'chromium';
 const browser=await(process.env.WEBKIT?webkit:chromium).launch({headless:true});
 const saved=[],completed=[],refreshes=[],errors=[];
 let connections=[composio,...codex],items=[],setupBot='sam',computerStopped=false;
 try{
  const context=await browser.newContext({viewport:{width:1280,height:980},reducedMotion:'reduce'});
  await context.addInitScript(t=>sessionStorage.setItem('kindred-token',t),token);
  await context.route(origin+'/**',route=>{
   const req=route.request(),u=new URL(req.url()),send=json=>route.fulfill({json});
   if(u.pathname==='/identity/meta')return send({profiles:false});
   if(u.pathname==='/api/bots')return send(bots);
   if(u.pathname==='/api/codex/connectors'){
    assert.equal(req.method(),'POST');
    const slot=u.searchParams.get('account_id');refreshes.push(slot);
    if(computerStopped)return send({installed:false,connected:false,setup:'stopped',data:[],message:'Your bot computer is off. Choose Sign in to start it and reconnect.'});
    if(slot==='other')return route.fulfill({status:503,json:{error:'Extra Codex account unavailable'}});
    connections=[composio,...codex];return send({connections:[]});
   }
   if(u.pathname==='/api/chats/dm-piper')return send({chat:{id:'dm-piper',name:'Piper',members:['piper'],archived:false},messages:[{
    seq:1,sender:'piper',kind:'connection_card',text:JSON.stringify({toolkit:'gmail_events',question_id:'q',bot_id:setupBot}),run_id:'run-screenshot',created:101
   }],page:{has_before:false,has_after:false}});
   if(u.pathname==='/api/gmail-setup/q/complete'){completed.push(req.postDataJSON());return send({status:'connected'});}
   if(u.pathname==='/api/inbox-monitors'){
    if(req.method()==='POST'){
     const v=req.postDataJSON();saved.push(v);
     items=[{...v,id:'watch',mailbox:target.email,status:'fast',checked_at:0,next_check:0,pending_messages:0}];return send(items[0]);
    }
    return send({items,connections,minimum_check_seconds:15,public_url:'',provider_sources:[]});
   }
   if(u.pathname==='/api/composio')return send({configured:false,apps:[]});
   if(u.pathname==='/api/routines')return send([]);
   if(u.pathname==='/api/slack-monitoring')return send({connections:[],items:[]});
   return route.continue();
  });
  const p=await context.newPage();p.setDefaultTimeout(10000);p.on('pageerror',e=>errors.push(e.message));
  const card=p.locator('.slack-setup-card'),useAccounts=card.getByRole('button',{name:/^Use /});
  await p.goto(origin);await useAccounts.first().waitFor();
  assert.equal(await useAccounts.count(),1,'The setup card must use its requesting bot, even in another chat');
  assert.match(await useAccounts.first().innerText(),/Composio/);
  connections=codex;
  await card.getByRole('button',{name:'Check again'}).click();await card.getByText(/permission to read Gmail automatically/).waitFor();
  assert.equal(await useAccounts.count(),0);
  connections=[composio,...codex];setupBot='piper';await p.reload();
  await card.getByRole('button',{name:'Use '+label,exact:true}).click();await card.getByText('Connected · setup continuing').waitFor();
  assert.deepEqual(completed,[{account_id:target.id}]);
  await p.locator('#identity-button').click();
  await p.locator('#identity-menu').getByRole('menuitem',{name:'Settings',exact:true}).click();
  const settings=page=>p.locator('#settings-nav').getByRole('button',{name:page,exact:true}).click();
  await settings('Routines');await p.getByRole('region',{name:'Slack monitoring'}).waitFor();
  await p.locator('.settings-group-head').getByRole('button',{name:'Add monitor',exact:true}).click();
  await p.locator('.monitor-source-dialog').getByRole('button',{name:/^Gmail/}).click();
  const d=p.locator('.inbox-monitor-dialog'),bot=d.getByLabel('Assigned bot',{exact:true}),account=d.getByLabel('Gmail account',{exact:true});
  const create=d.getByRole('button',{name:'Create monitor'}),save=d.getByRole('button',{name:'Save monitor'});
  const close=async()=>{await d.locator('.dialog-header').getByRole('button',{name:'Close',exact:true}).click();await d.waitFor({state:'detached'});};
  await bot.selectOption('piper');
  assert.deepEqual(await account.evaluate(visibleOptions),['Primary · Composio','Primary · work@example.test · Codex',label,'Primary · support@example.test · Codex']);
  assert(await create.isDisabled());
  await account.selectOption({label});await bot.selectOption('sam');
  assert.deepEqual(await account.evaluate(visibleOptions),['Primary · Composio']);
  assert.equal(await account.inputValue(),'','Losing access must not switch mailboxes');
  assert(await create.isDisabled());await d.getByText(/permission to read Gmail automatically/).waitFor();
  await bot.selectOption('piper');await account.click();
  await d.getByRole('listbox').getByRole('option',{name:label,exact:true}).click();
  await create.click();await d.waitFor({state:'detached'});
  assert.equal(saved.length,1);assert.equal(saved[0].account_id,target.id);assert.equal(saved[0].bot_id,'piper');assert.equal(saved[0].mode,'fast');
  items[0].enabled=false;
  connections=[]; // Exercise manual discovery from an empty connector cache.
  await settings('Connections');await p.locator('.gmail-account > summary').click();
  const region=p.getByRole('region',{name:'Gmail monitoring'}),filter=p.getByLabel('Show Gmail monitors for',{exact:true});
  const list=region.locator('.slack-connections'),rows=list.locator('.slack-connection-row');
  const discover=list.getByRole('button',{name:'Refresh Codex accounts',exact:true});
  await discover.waitFor();assert.equal(await rows.count(),0);assert.deepEqual(refreshes,[],'Viewing Gmail should not call Codex');
  await discover.click();await rows.nth(3).waitFor();
  await p.getByText(/Extra Codex account unavailable/).waitFor();
  assert.deepEqual(refreshes.slice().sort(),[null,'other'],'Refresh each active Codex sign-in once, including primary');
  assert.match(await rows.nth(2).innerText(),/personal@example.test · Connected · Codex/);
  await filter.selectOption('claude');await p.locator('.gmail-account .account-state').getByText('1 account · 0 monitors').waitFor();
  assert.equal(await discover.count(),0);
  await filter.selectOption('sam');await discover.waitFor();assert.equal(refreshes.length,2);
  computerStopped=true;
  await discover.click();await p.getByText(/Your bot computer is off/).waitFor();
  assert.equal(await p.getByText('Codex accounts refreshed.',{exact:true}).count(),0);
  computerStopped=false;
  await discover.click();await p.getByText('Codex accounts refreshed.',{exact:true}).waitFor();
  assert.deepEqual(refreshes.slice(2),[null,null]);assert.equal(await rows.count(),1);
  await region.getByRole('button',{name:'Add Gmail monitor'}).click();
  assert.equal(await bot.inputValue(),'sam');assert.deepEqual(await account.evaluate(visibleOptions),['Primary · Composio']);await close();
  await filter.selectOption('piper');
  const monitor=region.locator('[data-monitor-id="watch"]');
  await monitor.getByText('Paused',{exact:true}).click();
  const edit=monitor.getByRole('button',{name:'Edit',exact:true});
  await edit.click();
  assert(await bot.isDisabled());assert(await account.isDisabled());assert.equal(await account.inputValue(),target.id);
  await save.click();await d.waitFor({state:'detached'});
  assert.equal(saved.length,2);assert.deepEqual(saved[1],{...saved[0],id:'watch',enabled:false});
  // Permission loss and removal of the assigned bot must never reroute a saved monitor.
  connections=[{...target,status:'disconnected',bot_ids:[]}];
  await filter.selectOption('');await rows.getByText(/personal@example.test · Unavailable · Codex/).waitFor();
  await filter.selectOption('sam');await region.getByText('No Gmail monitors for this bot yet.').waitFor();
  await region.getByRole('button',{name:'Add Gmail monitor'}).click();
  assert(await account.isDisabled());assert(await create.isDisabled());await d.getByText(/permission to read Gmail automatically/).waitFor();await close();
  await filter.selectOption('piper');await monitor.locator('summary').click();await edit.click();
  assert.equal(await account.inputValue(),'');assert(await save.isDisabled());await d.getByText(/no longer access the saved mailbox/).waitFor();await close();
  items[0].bot_id='removed';connections=[composio,...codex];
  await settings('Routines');const stale=p.locator('.monitor-row');await stale.locator('summary').click();
  await stale.getByRole('button',{name:'Edit',exact:true}).click();
  assert.equal(await bot.inputValue(),'');assert(await save.isDisabled());await d.getByText('The assigned bot is unavailable.').waitFor();
  assert.equal(saved.length,2);await close();
  // Editing alert criteria must preserve existing Google and Composio push delivery.
  const google={id:'gmail_fixture',name:'Direct',email:'direct@example.test',source:'google',status:'connected'};
  connections=[google,composio];
  const push={...saved[0],mode:'push',topic:'projects/test-project/topics/inbox',service_account:'push@test-project.iam.gserviceaccount.com',public_url:'https://kindred.example.test'};
  for(const connection of connections){
   const original={...push,id:'watch',account_id:connection.id,enabled:connection===google};
   items=[{...original,status:original.enabled?'push':'paused',mailbox:'test@example.test',checked_at:1,pending_messages:0}];
   await settings('Connections');await p.locator('.gmail-account > summary').click();
   await monitor.locator('summary').click();await edit.click();
   const instructions='Alert me about orders sent to '+connection.name;
   await d.getByLabel('When should the bot alert you?',{exact:true}).fill(instructions);
   await save.click();await d.waitFor({state:'detached'});
   assert.deepEqual(saved.at(-1),{...original,instructions},'An edit must preserve push delivery and enabled state');
   await settings('Routines');await p.getByRole('region',{name:'Slack monitoring'}).waitFor();
  }
  assert.equal(saved.length,4);assert.deepEqual(errors,[]);
  console.log(JSON.stringify({passed:true,engine,scopedAccounts:true,exactMailbox:true,manualRefresh:true,offlineRefresh:true,pushEdit:true,pausedEdit:true,noSilentFallback:true}));
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;server.close();});
