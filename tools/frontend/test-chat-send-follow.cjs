// Force the poll, send, transcript layout and first answer to overlap in a long DM.
const {chromium,webkit}=require(process.env.KINDRED_PLAYWRIGHT_MODULE||'playwright');
const {server,token}=require('./fixtures/desktop.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const engine=process.env.WEBKIT?'webkit':'chromium';
const app=fs.readFileSync(path.join(__dirname,'../../ui/app.js'),'utf8');
const chat={id:'dm-piper',name:'Piper',members:['piper'],archived:false};
const team={id:'team',name:'Team',members:['piper'],archived:false};
const frames=p=>p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())))));
async function check(browser,origin,scenario){
 const p=await browser.newPage({viewport:{width:1100,height:745}});
 p.setDefaultTimeout(10000);
 const errors=[],now=Math.floor(Date.now()/1000),history=Array.from({length:1584},(_,i)=>({
  seq:i+1,chat_id:chat.id,kind:'message',sender:i%2?'piper':'user',created:now-1600+i,
  text:'Row '+(i+1)+'. '+'Some normal history with enough detail to wrap. '.repeat(i%4===3?12:3)
 }));
 const prior={id:'prior',chat_id:chat.id,bot_id:'piper',status:'running',created:now-10,prompt:'Previous task',output:'',error:''};
 const runs=scenario==='detail'?[prior]:[],older=scenario==='history'||scenario==='switch';
 let block='',release,held;
 const hold=name=>{block=name;held=new Promise(resolve=>release=resolve);};
 const pause=async name=>{if(name===block){block='';await held;}};
 const until=async test=>{const end=Date.now()+10000;while(!test()){assert(Date.now()<end,'Expected '+block+' request');await p.waitForTimeout(15);}};
 try{
  p.on('pageerror',e=>errors.push(e.message));
  await p.addInitScript(t=>{
   sessionStorage.setItem('kindred-token',t);
   window.__KINDRED_DESKTOP={platform:'macos'};window.__KINDRED_MAC_OVERLAY=true;
   window.__TAURI__={core:{invoke:async()=>null}};
   // Drive refresh explicitly to control which snapshot each request sees.
   const interval=window.setInterval.bind(window);
   window.setInterval=(fn,ms,...args)=>ms===2500?0:interval(fn,ms,...args);
  },token);
  await p.route(origin+'/app.js',r=>r.fulfill({contentType:'text/javascript',body:app+
   '\nwindow.fixture={renderChat,refresh,loadHistoryPage,state,beginChatLayoutChange,chooseChat,chooseBot};'}));
  await p.route(origin+'/api/**',async route=>{
   const req=route.request(),u=new URL(req.url()),name=u.pathname.slice(4),send=json=>route.fulfill({json});
   if(name==='/chats')return send([chat,team]);
   if(name==='/chats/team')return send({chat:team,messages:[{seq:1,sender:'piper',chat_id:'team',kind:'message',text:'Other conversation',created:now}],page:{has_before:false,has_after:false}});
   if(name==='/activity')return send({});
   if(name==='/runs')return send(runs);
   if(name.startsWith('/runs/')){
    const run=structuredClone(runs.find(r=>r.id===name.slice(6)));
    await pause('detail');return send({run,events:[],attachments:[],approvals:[]});
   }
   if(name==='/chats/dm-piper/messages'&&req.method()==='POST'){
    await pause('post');
    const prompt=req.postDataJSON().prompt;
    runs.unshift({...prior,id:'new',status:'queued',prompt,created:now});
    history.push({seq:1585,sender:'user',chat_id:chat.id,kind:'message',text:prompt,created:now});
    return send(['new']);
   }
   if(name==='/chats/dm-piper'){
    const q=u.searchParams,before=+(q.get('before')||Infinity),after=+(q.get('after')||0),limit=+(q.get('limit')||50);
    const rows=history.filter(m=>q.get('inclusive')==='true'?m.seq<=before&&m.seq>=after:m.seq<before&&m.seq>after);
    const messages=structuredClone(after?rows.slice(0,limit):rows.slice(-limit));
    const page={has_before:messages[0].seq>1,has_after:messages.at(-1).seq<history.at(-1).seq};
    if(after&&before<Infinity)await pause('history');
    return send({chat,messages,page});
   }
   return route.continue();
  });
  await p.goto(origin);await p.locator('[data-message="1584"]').first().waitFor({state:'attached'});
  await p.locator('#chat-loading').waitFor({state:'hidden'});await p.evaluate(()=>document.fonts.ready);await frames(p);
  const area=p.locator('#content'),prompt=p.locator('#prompt');
  const gap=()=>area.evaluate(a=>a.scrollHeight-a.scrollTop-a.clientHeight);
  const latest=async stage=>{
   await frames(p);const distance=await gap();
   assert(Math.abs(distance)<3,stage+' left '+distance+'px below viewport');
   assert(await p.locator('.jump-latest').isHidden(),stage+' still shows Latest');
  };
  if(older){
   // Scroll back far enough for the bounded page to exclude the newest messages.
   for(let i=0;i<3;i++){
    await area.evaluate(a=>{a.dispatchEvent(new WheelEvent('wheel',{deltaY:-300}));a.scrollTop=450;});
    await frames(p);await p.evaluate(()=>fixture.loadHistoryPage('older'));
   }
   assert.equal(await area.locator('[data-message="1584"]').count(),0);
  }
  await prompt.fill(scenario==='clamp'?'A long draft that will shrink when accepted. '.repeat(22):'Send a new message');
  await frames(p);
  if(scenario==='detail'||older){
   hold(older?'history':'detail');
   await p.evaluate(()=>{window.inFlight=fixture.renderChat(true);});await until(()=>!block);
  }else hold('post');
  if(scenario==='clamp')await p.locator('#send').click();else await prompt.press('Enter');
  await until(()=>!block);
  if(scenario==='clamp'){
   // Let a pane transition finish while the send is still in flight.
   await p.evaluate(()=>fixture.beginChatLayoutChange()());await frames(p);
   // Force a browser scrollTop clamp without any wheel, key or pointer input.
   const moved=await area.evaluate(a=>{
    window.clamp=()=>{
     const top=a.scrollTop,rows=[...a.children].slice(-6);
     for(const row of rows)row.style.display='none';
     const distance=top-a.scrollTop;
     for(const row of rows)row.style.removeProperty('display');
     return distance;
    };
    return window.clamp();
   });
   assert(moved>100,'Expected layout to clamp scrollTop');await frames(p);
  }
  if(scenario==='click'){
   // A plain click while the send is in flight must not turn off following.
   const point=await area.evaluate(a=>{
    const bounds=a.getBoundingClientRect();
    for(const row of a.querySelectorAll('.message-bubble')){
     const b=row.getBoundingClientRect(),x=b.left+b.width/2,y=b.top+b.height/2;
     if(y>bounds.top+50&&y<bounds.top+bounds.height/2&&row.contains(document.elementFromPoint(x,y)))return {x,y};
    }
   });
   assert(point,'Expected a visible chat bubble');await p.mouse.click(point.x,point.y);await frames(p);
   assert(Math.abs(await gap())<3,'A plain click should leave the viewport at the bottom');
  }
  let anchor;
  if(scenario==='read'){
   anchor=await area.evaluate(a=>{
    a.dispatchEvent(new WheelEvent('wheel',{deltaY:-500}));a.scrollTop-=650;
    const row=[...a.children].find(n=>n.dataset.message&&n.getBoundingClientRect().bottom>a.getBoundingClientRect().top);
    return {seq:row.dataset.message,y:row.getBoundingClientRect().top};
   });
   await frames(p);
  }
  if(older)await until(()=>runs.length);
  if(scenario==='switch'){
   await p.evaluate(()=>fixture.chooseChat(fixture.state.chats.find(c=>c.id==='team')));
   await area.getByText('Other conversation',{exact:true}).first().waitFor();
  }
  if(scenario==='detail'){prior.status='completed';prior.output='Done';}
  else release();
  await p.waitForFunction(()=>!document.querySelector('#prompt').value&&!document.querySelector('#send').dataset.pending);
  if(scenario==='detail'){
   assert.equal(await area.locator('[data-message="1585"]').count(),1);
   release();await p.evaluate(()=>window.inFlight);
   assert.equal(await p.evaluate(()=>fixture.state.details.get('prior').run.status),'completed','Old detail replaced the new one');
  }
  if(scenario==='switch'){
   assert.equal(await area.locator('[data-message="1585"]').count(),0,'Late response crossed into another chat');
   await p.evaluate(()=>fixture.chooseBot(fixture.state.bots.find(b=>b.id==='piper')));
  }
  assert.equal(await area.locator('[data-message="1585"]').count(),1,'Accepted message missing from visible history');
  if(!anchor)await latest('Accepted send');
  runs[0].status='running';await p.evaluate(()=>fixture.refresh(true));
  if(!anchor)await latest('First activity');
  if(scenario==='clamp')await area.evaluate(a=>{
   // The send has settled. Reflow once more as the first answer mounts.
   const observer=new MutationObserver(()=>{
    if(!a.querySelector('[data-message="1586"]'))return;
    observer.disconnect();window.answerClamp=window.clamp();
   });
   observer.observe(a,{childList:true,subtree:true});
  });
  runs[0].status='completed';runs[0].output='The new reply. '+'A longer answer to the latest message. '.repeat(35);
  history.push({seq:1586,sender:'piper',chat_id:chat.id,kind:'result',text:runs[0].output,run_id:'new',created:now+1});
  await p.evaluate(()=>fixture.refresh(true));await frames(p);
  assert.equal(await area.locator('[data-message="1586"]').count(),1);
  if(anchor){
   const y=await area.locator('[data-message="'+anchor.seq+'"]').evaluate(n=>n.getBoundingClientRect().top);
   assert(Math.abs(y-anchor.y)<3,'Send displaced deliberate reading');assert(await gap()>500);
   await p.locator('.jump-latest').click();
  }
  await latest('Answer');
  if(scenario==='clamp'){
   assert(await p.evaluate(()=>window.answerClamp>100),'First answer must exercise the clamp');
   // Native scrollbar drags can produce just a scroll event after settling.
   await area.evaluate(a=>a.scrollTop-=350);await frames(p);
   assert(await gap()>300,'Following the send must not lock the scrollbar');
  }
  assert.deepEqual(errors,[]);
 }finally{release?.();await p.close();}
}
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await ({chromium,webkit}[engine]).launch({headless:true});
 try{
  for(const scenario of ['click','clamp','history','switch','detail','read']){
   try{await check(browser,'http://127.0.0.1:'+server.address().port,scenario);console.log(engine,scenario,'passed');}
   catch(e){console.error(engine,scenario,e);process.exitCode=1;}
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>server.close());
