const {chromium,webkit}=require(process.env.KINDRED_PLAYWRIGHT_MODULE||'playwright');
const {server,token}=require('./fixtures/desktop.cjs');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
 const engine=process.env.WEBKIT?'webkit':'chromium',browser=await({chromium,webkit}[engine]).launch();let release;
 try{
 const p=await browser.newPage({viewport:{width:390,height:844}}),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.addInitScript(t=>{
  sessionStorage.setItem('kindred-token',t);window.fixtureHidden=false;Object.defineProperty(document,'hidden',{get:()=>window.fixtureHidden});
  const interval=window.setInterval,fetch=window.fetch;
  window.fixturePolls=[];
  window.setInterval=(fn,ms,...args)=>{
   if(ms!==2500)return interval(fn,ms,...args);
   window.fixturePolls.push(fn);return 0;
  };
  // A healthy stream stays quiet while a task waits for input.
  window.fetch=(url,...args)=>url==='/api/live'?Promise.resolve(new Response(new ReadableStream({
   start(controller){controller.enqueue(new TextEncoder().encode('event: ready\ndata: ready\n\n'));}
  }),{headers:{'content-type':'text/event-stream'}})):fetch(url,...args);
 },token);
 await p.route(origin+'/app.js',r=>r.fulfill({contentType:'text/javascript',body:fs.readFileSync(path.resolve(__dirname,'../../ui/app.js'),'utf8')+`
 window.resumeTest={
  connected:()=>liveConnected,
  tick:async age=>{
   await state.refreshing;
   state.activityReadAt=Date.now()-age;
   for(const poll of window.fixturePolls)poll();
   await state.refreshing;
   updateReactions();
  },
  age:()=>{state.activityReadAt=Date.now()-60000;updateReactions();},paint:()=>updateReactions(),readAt:()=>state.activityReadAt,deadline:()=>activityResumeUntil,refresh:()=>refresh(true),poll:()=>refreshActivityPoll(true),error:async(status)=>{const old=refresh;refresh=async()=>{const e=new Error('fixture');e.status=status;throw e;};try{await refreshActivityPoll();return 'quiet';}catch{return 'visible';}finally{refresh=old;}}};
 `}));
 const now=Math.floor(Date.now()/1000),run={id:'work',bot_id:'piper',chat_id:'dm-piper',prompt:'Review files',status:'running',output:'',error:'',created:now-90,depth:0};let hold=false,reads=0;
 await p.route(origin+'/api/runs',r=>r.fulfill({json:[run]}));
 await p.route(origin+'/api/runs/work*',r=>r.fulfill({json:{run,events:[],attachments:[],approvals:[]}}));
 await p.route(origin+'/api/activity',async r=>{reads++;if(hold)await new Promise(resolve=>release=resolve);try{await r.fulfill({json:{piper:{run_id:'work',status:'running',shape:'read',label:'Reading the files',server_time:now,started_at:now-20}}});}catch{}});
 await p.goto(origin);await p.locator('.work-label').first().waitFor();await p.waitForTimeout(450);await p.locator('#prompt').fill('Keep my draft');
 // Drive the real 2.5s safety callbacks without waiting for a real timeout.
 await p.waitForFunction(()=>resumeTest.connected());
 await p.evaluate(()=>resumeTest.tick(1000));const fresh=reads;
 await p.evaluate(()=>resumeTest.tick(3500));
 assert.equal(reads,fresh,'A fresh live snapshot should not be polled every tick');
 await p.evaluate(()=>resumeTest.tick(12000));
 assert.equal(reads,fresh+1,'Refresh a quiet live stream before the 15s stale warning');
 assert.doesNotMatch(await p.locator('.work-label').first().textContent(),/Connection lost/);
 // An uninterrupted, visible outage must still be reported.
 await p.evaluate(()=>resumeTest.age());assert.match(await p.locator('.work-label').first().textContent(),/Connection lost/);
 const readAt=await p.evaluate(()=>resumeTest.readAt());
 await p.evaluate(()=>{fixtureHidden=true;document.dispatchEvent(new Event('visibilitychange'));});
 assert.doesNotMatch(await p.locator('.work-label').first().textContent(),/Connection lost/);
 hold=true;await p.evaluate(()=>{fixtureHidden=false;document.dispatchEvent(new Event('visibilitychange'));});
 await p.waitForFunction(()=>resumeTest.deadline()>Date.now());
 assert.doesNotMatch(await p.locator('.work-label').first().textContent(),/Connection lost/);assert.equal(await p.evaluate(()=>resumeTest.readAt()),readAt,'Grace never falsifies snapshot freshness');
 // The timer remains paused even though the alarming label is suppressed.
 const timer=await p.locator('.work-timer').first().textContent();
 await p.clock.install();await p.clock.fastForward(5000);await p.evaluate(()=>{dispatchEvent(new Event('focus'));resumeTest.paint();});assert.equal(await p.locator('.work-timer').first().textContent(),timer);
 const deadline=await p.evaluate(()=>resumeTest.deadline());await p.evaluate(()=>dispatchEvent(new Event('online')));assert.equal(await p.evaluate(()=>resumeTest.deadline()),deadline,'Repeated foreground signals cannot extend recovery');
 assert.equal(await p.evaluate(()=>resumeTest.error()),'quiet');assert.equal(await p.evaluate(()=>resumeTest.error(503)),'quiet');assert.equal(await p.evaluate(()=>resumeTest.error(401)),'visible');assert.equal(await p.evaluate(()=>resumeTest.error(403)),'visible');
 await p.clock.fastForward(6000);await p.evaluate(()=>resumeTest.paint());assert.match(await p.locator('.work-label').first().textContent(),/Connection lost/);
 assert.equal(await p.evaluate(()=>resumeTest.error()),'visible','Real failed recovery remains visible');
 hold=false;release?.();release=null;await p.evaluate(()=>resumeTest.refresh());await p.waitForFunction(()=>!document.querySelector('.work-label').textContent.includes('Connection lost'));
 // Successful resume clears the grace period and leaves the composer intact.
 await p.evaluate(()=>{fixtureHidden=true;document.dispatchEvent(new Event('visibilitychange'));});await p.clock.fastForward(20000);await p.evaluate(()=>{resumeTest.age();fixtureHidden=false;document.dispatchEvent(new Event('visibilitychange'));});await p.waitForFunction(()=>resumeTest.deadline()===0);assert.doesNotMatch(await p.locator('.work-label').first().textContent(),/Connection lost/);assert.equal(await p.locator('#prompt').evaluate(n=>n.value),'Keep my draft');assert.deepEqual(errors,[]);
 console.log(JSON.stringify({engine,passed:true,quietLiveRefresh:true,silentResume:true,boundedRecovery:true,uninterruptedOutageVisible:true,snapshotAgePreserved:true,timerPaused:true,authErrorsVisible:true,draftPreserved:true}));
 }finally{release?.();await browser.close();server.closeAllConnections();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
