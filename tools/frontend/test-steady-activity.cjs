// A tool loop reports a new step every second or less (command, result, model
// wait). The chat line and avatar must not flicker through every hop, but a
// lasting step, a new turn and a request for the person still show at once.
const {chromium,webkit}=require(process.env.KINDRED_PLAYWRIGHT_MODULE||'playwright');
const {server,token}=require('./fixtures/desktop.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const origin='http://127.0.0.1:'+server.address().port,engine=process.env.WEBKIT?'webkit':'chromium';
 const browser=await({chromium,webkit}[engine]).launch();
 try{
  const p=await browser.newPage({viewport:{width:1100,height:844}}),errors=[];p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(10000);
  const now=Math.floor(Date.now()/1000),chat={id:'dm-piper',name:'Piper',members:['piper']};
  let run={id:'loop',bot_id:'piper',chat_id:chat.id,status:'running',created:now-30,output:'',error:''};
  let activity={run_id:'loop',status:'running',shape:'think',label:'Thinking it through',started_at:now,server_time:now};
  const messages=[{seq:1,kind:'message',sender:'user',created:now-30,text:'Scan the host.'}];
  await p.route(origin+'/app.js',r=>r.fulfill({contentType:'text/javascript',body:fs.readFileSync(path.resolve(__dirname,'../../ui/app.js'),'utf8')+'\nwindow.workRefresh=async()=>{while(state.refreshing)await new Promise(r=>setTimeout(r,10));await refresh(true);};export {state,updateReactions};'}));
  await p.route(origin+'/api/**',r=>{const name=new URL(r.request().url()).pathname,send=json=>r.fulfill({json});
   if(name==='/api/runs')return send([run]);if(name.startsWith('/api/runs/'))return send({run,events:[],approvals:[],attachments:[]});
   if(name==='/api/chats')return send([chat]);if(name==='/api/chats/'+chat.id)return send({chat,messages,page:{has_before:false,has_after:false}});
   if(name==='/api/activity')return send({piper:activity});if(['/api/questions','/api/approvals','/api/user-tasks'].includes(name))return send([]);return r.continue();});
  await p.addInitScript(t=>sessionStorage.setItem('kindred-token',t),token);await p.goto(origin);await p.locator('.in-chat-work').waitFor();
  const refresh=()=>p.evaluate(()=>workRefresh()),caption=()=>p.locator('.in-chat-work .work-caption').innerText();
  await p.evaluate(()=>{
   window.seen={captions:[],actions:[]};
   const line=document.querySelector('.in-chat-work'),face=line.querySelector('.work-visual .character');
   new MutationObserver(()=>{const t=line.querySelector('.work-caption')?.textContent;if(t&&t!==seen.captions.at(-1))seen.captions.push(t);}).observe(line,{childList:true,subtree:true,characterData:true});
   new MutationObserver(()=>{const a=face.dataset.action;if(a!==seen.actions.at(-1))seen.actions.push(a);}).observe(face,{attributes:true,attributeFilter:['data-action']});
  });
  // Seven seconds of a fast loop: a step every 350ms.
  const loop=[['terminal','Running a command'],['read','Reviewing results'],['think','Waiting for model'],['hammer','Building something'],['investigate','Searching'],['think','Waiting for model']];
  const started=Date.now();
  for(let i=0;Date.now()-started<7000;i++){
   const [shape,label]=loop[i%loop.length];activity={...activity,shape,label};await refresh();await p.waitForTimeout(350);
  }
  const seen=await p.evaluate(()=>window.seen);
  assert(seen.captions.length<=2,'Chat caption flickered: '+JSON.stringify(seen.captions));
  assert(seen.actions.length<=2,'Avatar flickered: '+JSON.stringify(seen.actions));
  // A step that lasts appears without waiting for the hold.
  activity={...activity,shape:'investigate',label:'Searching the subnet'};await refresh();
  await p.locator('.in-chat-work .work-caption',{hasText:'Searching the subnet'}).waitFor({timeout:3500});
  assert.equal(await p.locator('.work-visual .character').getAttribute('data-action'),'searching');
  // A request for the person is never held back.
  run={...run,status:'awaiting_approval'};activity={...activity,status:'awaiting_approval',shape:'waiting',label:'Waiting for your okay'};await refresh();await p.waitForTimeout(300);
  assert.match(await caption(),/okay|approval/i);
  // Nor is the first step of a new turn.
  run={...run,id:'next',status:'running'};activity={...activity,run_id:'next',status:'running',shape:'hammer',label:'Building something'};await refresh();await p.waitForTimeout(300);
  assert.equal(await caption(),'Building something');
  assert.deepEqual(errors,[]);console.log(engine,'fast tool loops hold steady; lasting steps, approvals and new turns show at once');
 }finally{await browser.close();server.closeAllConnections();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});
