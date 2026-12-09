// Back-to-back failures fold into one incident: the latest stays in full with its action.
const {chromium,webkit}=require(process.env.KINDRED_PLAYWRIGHT_MODULE||'playwright');
const {server,token}=require('./fixtures/desktop.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const artifacts=process.env.KINDRED_TEST_ARTIFACTS||path.resolve(__dirname,'../../test-results');fs.mkdirSync(artifacts,{recursive:true});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port,engine=process.env.WEBKIT?'webkit':'chromium';
 const browser=await(process.env.WEBKIT?webkit:chromium).launch({headless:true});
 try{
  const context=await browser.newContext({viewport:{width:1280,height:820}}),p=await context.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
  const bots=[{id:'b0',name:'Ochrane',memory:'',provider:'claude-code',profile:{shape:'cloud',color:'#2475ff'}}],chats=[{id:'dm-b0',name:'Ochrane',members:['b0'],archived:false}];
  const now=Math.floor(Date.now()/1000),t0=now-6*3600,limit='Claude has reached its subscription usage limit.';
  const runs=[['r1',t0,limit],['r2',t0+4000,limit],['r3',t0+19000,limit],['r4',t0+20000,'The provider stopped responding.']].map(([id,created,error])=>({id,bot_id:'b0',chat_id:'dm-b0',prompt:'x',status:'failed',error,output:'',created,depth:0}));
  const messages=[
   {seq:1,sender:'b0',kind:'message',text:'Status is quiet.',created:t0-120,reactions:[]},
   {seq:2,sender:'b0',kind:'result',run_id:'r1',text:limit,created:t0,reactions:[]},
   {seq:3,sender:'b0',kind:'result',run_id:'r2',text:limit,created:t0+4000,reactions:[]},
   {seq:4,sender:'b0',kind:'result',run_id:'r3',text:limit,created:t0+19000,reactions:[],routine_incident:{routine_id:'rt1',name:'Daily running list',enabled:true,error:limit,failures:1,active:true}},
  ];
  await context.addInitScript(t=>sessionStorage.setItem('kindred-token',t),token);
  await context.route(origin+'/api/**',route=>{
   const req=route.request(),name=new URL(req.url()).pathname.slice(4),send=json=>route.fulfill({json});
   if(name==='/settings')return send({name:'CZ',theme:'dark',reduced_motion:false,approval_mode:'auto'});if(name==='/bots')return send(bots);if(name==='/chats')return send(chats);
   if(name==='/runs')return send(runs.filter(r=>messages.some(m=>m.run_id===r.id)));if(name==='/activity')return send({});
   if(name==='/routines')return send([{id:'rt1',bot_id:'b0',name:'Daily running list',enabled:true,trigger:'schedule'}]);
   const run=name.match(/^\/runs\/(r\d)$/);if(run)return send({run:runs.find(r=>r.id===run[1]),events:[],attachments:[]});
   if(/^\/chats\/dm-b0(\/messages)?$/.test(name)&&req.method()==='GET')return send({chat:chats[0],messages,page:{has_before:false,has_after:false}});
   return route.continue();
  });
  await p.goto(origin);await p.locator('[data-message="4"]').waitFor();
  const stack=p.locator('.failure-stack');assert.equal(await stack.count(),1);
  const summary=stack.locator('.failure-stack-earlier>summary');assert.match(await summary.textContent(),/^Failed 3 times since .+ · same reason$/);
  assert(await stack.getByRole('button',{name:'Retry check',exact:true}).isVisible(),'The latest failure keeps its action');
  assert(!await stack.locator('[data-message="2"]').isVisible(),'Earlier failures start folded');
  assert.equal(await p.locator('.chat-timestamp').count(),1,'Dividers between folded failures move into the rows');
  await summary.click();
  for(const seq of ['2','3']){const row=stack.locator(`[data-message="${seq}"]`);await row.waitFor();assert(await row.getByRole('button',{name:'Continue task',exact:true}).isVisible());assert(!await row.locator('.chat-status-copy').isVisible(),'A repeated reason is not repeated');assert(await row.locator('.failure-stack-time').isVisible());}
  await p.screenshot({path:path.join(artifacts,engine+'-failure-stack-open.png')});
  // A new failure with a different reason joins the same incident and keeps it open.
  messages.push({seq:5,sender:'b0',kind:'result',run_id:'r4',text:'The provider stopped responding.',created:t0+20000,reactions:[]});
  await p.evaluate(()=>window.dispatchEvent(new Event('focus')));await p.locator('[data-message="5"]').waitFor({timeout:20000});
  assert.equal(await p.locator('.failure-stack').count(),1);assert.match(await p.locator('.failure-stack-earlier>summary').textContent(),/^Failed 4 times since [^·]+$/);
  assert(await p.locator('.failure-stack-earlier').evaluate(n=>n.open),'An opened incident stays open as it grows');
  assert(await p.locator('.failure-stack [data-message="4"] .chat-status-copy').isVisible(),'A different reason is shown');
  assert.deepEqual(errors,[]);console.log(JSON.stringify({passed:true,engine,folded:true,latestKeepsAction:true,growsInPlace:true}));
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
