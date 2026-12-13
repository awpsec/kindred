// macOS can end a background page's process; Tauri reloads it. A reload must
// return to the conversation you were in, and a notification click sent while
// the page was reloading must still open the sender's conversation.
const assert=require('node:assert/strict');
const {server,token}=require('./fixtures/desktop.cjs');
const {chromium,webkit}=require(process.env.KINDRED_PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const origin='http://127.0.0.1:'+server.address().port,engine=process.env.WEBKIT?'webkit':'chromium';
 const browser=await({chromium,webkit}[engine]).launch();
 try{
  const p=await browser.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.addInitScript(({token})=>{
   sessionStorage.setItem('kindred-token',token);window.__KINDRED_DESKTOP={platform:'macos'};window.nativeListeners={};
   window.__TAURI__={core:{invoke:async command=>{if(command!=='take_notification_open')return null;const v=sessionStorage.getItem('test-pending-open');sessionStorage.removeItem('test-pending-open');return v?JSON.parse(v):null;}},event:{listen:async(name,cb)=>{window.nativeListeners[name]=cb;return()=>{};}}};
  },{token});
  const names={ochrane:'Ochrane',helia:'Helia',perseus:'Perseus'};
  const bots=Object.entries(names).map(([id,name])=>({id,name,provider:'codex',model:'test',profile:{shape:'round',color:'#2475ff',notifications:true}}));
  const chats=bots.map(b=>({id:'dm-'+b.id,name:b.name,members:[b.id],archived:false}));
  await p.route(origin+'/api/**',r=>{
   const name=new URL(r.request().url()).pathname,send=json=>r.fulfill({json});
   if(name==='/api/bots')return send(bots);if(name==='/api/chats')return send(chats);
   if(name==='/api/runs')return send([]);if(name==='/api/activity')return send({});
   if(name.startsWith('/api/chats/dm-')){const id=name.split('/dm-')[1].split('/')[0];return send({chat:chats.find(c=>c.id==='dm-'+id),messages:[{seq:1,sender:id,kind:'result',text:names[id]+' conversation',created:1}]});}
   if(name==='/api/notification-target/100')return send({chat_id:'dm-ochrane',bot_id:'ochrane',run_id:'r1',request_kind:'run_finished',request_id:''});
   return r.continue();
  });
  const showing=n=>p.getByText(n+' conversation',{exact:true}).waitFor();
  await p.goto(origin);await p.waitForFunction(()=>!!nativeListeners['kindred-notification-open']);
  for(const n of ['Helia','Perseus']){await p.locator('#bots').getByText(n,{exact:true}).first().click();await showing(n);}
  // The process ends and the page reloads: you are back where you were.
  await p.reload();await showing('Perseus');
  assert.equal(await p.getByText('Helia conversation',{exact:true}).count(),0);
  // A click on an Ochrane banner arrives while the page reloads: it still wins.
  await p.evaluate(()=>sessionStorage.setItem('test-pending-open',JSON.stringify({id:100,chat_id:'dm-ochrane',bot_id:'ochrane'})));
  await p.reload();await showing('Ochrane');
  assert.equal(await p.evaluate(()=>sessionStorage.getItem('test-pending-open')),null);
  // The old page may still receive native events after pagehide. It must
  // leave the click for the restored page rather than consume it while frozen.
  await p.evaluate(()=>{
   dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}));
   const payload={chat_id:'dm-helia',bot_id:'helia'};
   sessionStorage.setItem('test-pending-open',JSON.stringify(payload));
   nativeListeners['kindred-notification-open']({payload});
  });
  assert(await p.evaluate(()=>!!sessionStorage.getItem('test-pending-open')));
  await p.evaluate(()=>dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
  await showing('Helia');
  assert.equal(await p.evaluate(()=>sessionStorage.getItem('test-pending-open')),null);
  assert.deepEqual(errors,[]);
  console.log(engine+': reload returns to the current conversation and a click sent during a reload opens its sender');
 }finally{await browser.close();server.closeAllConnections();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;server.close();});
