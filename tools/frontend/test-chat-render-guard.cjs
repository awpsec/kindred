// A failed routine with the connection-retry reason, or any message that cannot be drawn, must not keep a chat from opening.
const {chromium,webkit}=require(process.env.KINDRED_PLAYWRIGHT_MODULE||'playwright');
const {server,token}=require('./fixtures/desktop.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const artifacts=process.env.KINDRED_TEST_ARTIFACTS||path.resolve(__dirname,'../../test-results');fs.mkdirSync(artifacts,{recursive:true});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port,engine=process.env.WEBKIT?'webkit':'chromium';
 const browser=await(process.env.WEBKIT?webkit:chromium).launch({headless:true});
 try{
  const context=await browser.newContext({viewport:{width:1100,height:760}}),p=await context.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
  const bots=[{id:'b0',name:'Seneca',memory:'',provider:'claude-code',profile:{shape:'cloud',color:'#2475ff'}}],chats=[{id:'dm-b0',name:'Seneca',members:['b0'],archived:false}];
  const t0=Math.floor(Date.now()/1000)-7200,reason='Connection issue - 5 retries failed.';
  const runs=['r1','r2'].map((id,i)=>({id,bot_id:'b0',chat_id:'dm-b0',prompt:'x',status:'failed',error:reason,output:'',created:t0+600*i,depth:0}));
  const messages=[
   {seq:1,sender:'b0',kind:'message',text:'Scan is scheduled.',created:t0-900,reactions:[]},
   {seq:2,sender:'b0',kind:'result',run_id:'r1',text:'failed: '+reason,created:t0,reactions:[],status_notice:{label:'Task failed',text:reason},routine_incident:{routine_id:'rt1',name:'Nessus export and hand-off',enabled:false,auto_paused:false,error:reason,failures:1,active:false}},
   {seq:3,sender:'b0',kind:'message',text:'The export is finished.',created:t0+300,reactions:[]},
   {seq:4,sender:'b0',kind:'checklist',text:'Broken checklist',created:t0+400,reactions:[],planning:{id:'c1'}},
   {seq:5,sender:'user',kind:'message',text:'Thanks, all good.',created:t0+500,reactions:[]},
   {seq:6,sender:'b0',kind:'result',run_id:'r2',text:'failed: '+reason,created:t0+600,reactions:[],status_notice:{label:'Task failed',text:reason}},
  ];
  await context.addInitScript(t=>sessionStorage.setItem('kindred-token',t),token);
  await context.route(origin+'/api/**',route=>{
   const req=route.request(),name=new URL(req.url()).pathname.slice(4),send=json=>route.fulfill({json});
   if(name==='/settings')return send({name:'CZ',theme:'dark',reduced_motion:false,approval_mode:'auto'});if(name==='/bots')return send(bots);if(name==='/chats')return send(chats);
   if(name==='/runs')return send(runs);if(name==='/activity')return send({});
   if(name==='/routines')return send([{id:'rt1',bot_id:'b0',name:'Nessus export and hand-off',enabled:false,trigger:'schedule'}]);
   const run=name.match(/^\/runs\/(r\d)$/);if(run)return send({run:runs.find(r=>r.id===run[1]),events:[],attachments:[]});
   if(/^\/chats\/dm-b0(\/messages)?$/.test(name)&&req.method()==='GET')return send({chat:chats[0],messages,page:{has_before:false,has_after:false}});
   return route.continue();
  });
  await p.goto(origin);await p.locator('[data-message="5"]').waitFor();
  const card=p.locator('.routine-incident[data-message="2"]');
  assert.match(await card.locator('.chat-status-label').textContent(),/Nessus export and hand-off\s*Paused/);
  assert.equal(await card.locator('.chat-status-copy').textContent(),reason);
  assert.equal(await card.locator('.routine-retry').count(),1,'The card keeps its action');
  // A plain task failure keeps its compact connection notice.
  assert.equal(await p.locator('[data-message="6"] .provider-retry-notice').textContent(),reason);
  const broken=p.locator('.message-unavailable[data-message="4"]');assert.equal(await p.locator('[data-message="4"]').count(),1);
  assert.match(await broken.textContent(),/This message can’t be displayed\s*Broken checklist/);
  for(const text of ['Scan is scheduled.','The export is finished.','Thanks, all good.'])assert(await p.getByText(text,{exact:true}).first().isVisible(),text);
  await p.screenshot({path:path.join(artifacts,engine+'-chat-render-guard.png')});
  assert.deepEqual(errors,[]);console.log(JSON.stringify({passed:true,engine,routineConnectionFailure:true,brokenMessageContained:true}));
 }finally{await browser.close();server.closeAllConnections();server.close();}
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
