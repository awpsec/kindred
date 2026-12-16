// A steered message reaching a running task briefly stops and restarts the
// working bubbles instead of the bot posting a "your message is landing" line.
const {chromium,webkit}=require(process.env.KINDRED_PLAYWRIGHT_MODULE||'playwright');
const {server,token}=require('./fixtures/desktop.cjs');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
const browser=await(process.env.WEBKIT?webkit:chromium).launch({headless:true});try{
 const p=await browser.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
 const now=Math.floor(Date.now()/1000),chat={id:'dm-piper',name:'Piper',members:['piper']};
 let picked=false;
 const runs=()=>[{id:'r1',bot_id:'piper',chat_id:chat.id,prompt:'Long job',created:now-30,status:'running',output:'',error:''},
  {id:'r2',bot_id:'piper',chat_id:chat.id,prompt:'Also check the totals',created:now-5,status:picked?'steered':'queued',output:'',error:''}];
 const messages=()=>[{seq:1,sender:'user',kind:'message',text:'Long job',created:now-30,delivery:[{run_id:'r1',bot_id:'piper',status:'running'}]},
  {seq:2,sender:'user',kind:'message',text:'Also check the totals',created:now-5,delivery:[{run_id:'r2',bot_id:'piper',status:picked?'steered':'queued',mode:'steer',steer_requested:!picked,...(picked?{into_run_id:'r1',task_status:'running'}:{})}]}];
 await p.route(origin+'/app.js',r=>r.fulfill({contentType:'text/javascript',body:fs.readFileSync(path.resolve(__dirname,'../../ui/app.js'),'utf8')+'\nwindow.steerTest={refresh};'}));
 await p.route(origin+'/api/**',r=>{const q=new URL(r.request().url()).pathname;let data;
  if(q==='/api/chats')data=[chat];else if(q==='/api/chats/'+chat.id)data={chat,messages:messages()};else if(q==='/api/runs')data=runs();else if(q.startsWith('/api/runs/'))data={run:runs().find(x=>q.endsWith(x.id)),events:[],attachments:[],approvals:[]};else if(q==='/api/activity')data={};else return r.continue();return r.fulfill({json:data});});
 await p.addInitScript(t=>sessionStorage.setItem('kindred-token',t),token);await p.goto(origin);
 const line=p.locator('[data-work-line="r1"]');await line.waitFor();
 const pausing=()=>line.evaluate(n=>n.hasAttribute('data-steer-pause'));
 // Ordinary refreshes do not pause.
 await p.evaluate(()=>steerTest.refresh(true));await p.waitForTimeout(150);assert.equal(await pausing(),false,'No pause before a pickup');
 picked=true;await p.evaluate(()=>steerTest.refresh(true));
 await p.waitForFunction(()=>document.querySelector('[data-work-line="r1"]')?.hasAttribute('data-steer-pause'));
 // Sample the animation timeline directly. Timer delays on busy runners can
 // otherwise land on the recovery frame instead of the middle of the pause.
 const dip=await line.evaluate(n=>['.work-visual','.work-status'].map(selector=>{
  const target=n.querySelector(selector),animation=target.getAnimations().find(a=>a.effect.getTiming().duration===950);
  animation.currentTime=400;
  return Number(getComputedStyle(target).opacity);
 }));
 assert(dip.every(v=>v<0.2),'The face and status dip together ('+dip+')');
 await p.waitForFunction(()=>!document.querySelector('[data-work-line="r1"]')?.hasAttribute('data-steer-pause'),null,{timeout:3000});
 assert.equal(Number(await line.evaluate(n=>getComputedStyle(n.querySelector('.work-visual')).opacity)),1,'Bubbles come back');
 // The same pickup seen again does not replay.
 await p.evaluate(()=>steerTest.refresh(true));await p.waitForTimeout(150);assert.equal(await pausing(),false,'A pickup pauses once');
 assert.deepEqual(errors,[]);
 console.log(JSON.stringify({passed:true,engine:process.env.WEBKIT?'webkit':'chromium'}));
}finally{await browser.close();server.closeAllConnections();server.close();}})().catch(e=>{console.error(e);process.exit(1);});
