// A native activation can overlap a suspended history request, or arrive before
// the webview is drawing frames again. Neither may hide a completed transcript.
const assert=require('node:assert/strict');
const {server,token}=require('./fixtures/desktop.cjs');
const {chromium,webkit}=require(process.env.KINDRED_PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port,engine=process.env.WEBKIT?'webkit':'chromium';
 const browser=await({chromium,webkit}[engine]).launch();
 try{
  const p=await browser.newPage(),errors=[];
  p.setDefaultTimeout(6500);
  p.on('pageerror',e=>errors.push(e.message));
  await p.addInitScript(token=>{
   sessionStorage.setItem('kindred-token',token);
   window.__KINDRED_DESKTOP={platform:'macos'};
   window.nativeListeners={};
   window.__TAURI__={core:{invoke:async()=>null},event:{listen:async(name,callback)=>{nativeListeners[name]=callback;return()=>{};}}};
   const request=window.fetch;
   window.fetch=(url,options)=>{
    if(window.holdOldHistory&&String(url).startsWith('/api/chats/dm-piper?')){
     window.holdOldHistory=false;
     return new Promise((resolve,reject)=>{
      window.releaseOldHistory=()=>{if(!options.signal.aborted)resolve(request(url,options));};
      options.signal.addEventListener('abort',()=>reject(options.signal.reason),{once:true});
     });
    }
    return request(url,options);
   };
  },token);
  const bots=['piper','orion','helia'].map(id=>({id,name:id[0].toUpperCase()+id.slice(1),provider:'codex',model:'test',profile:{shape:'round',color:'#2475ff',notifications:true}}));
  const chats=bots.map(b=>({id:'dm-'+b.id,name:b.name,members:[b.id],archived:false}));
  await p.route(origin+'/api/**',r=>{
   const path=new URL(r.request().url()).pathname,send=json=>r.fulfill({json});
   if(path==='/api/bots')return send(bots);
   if(path==='/api/chats')return send(chats);
   if(path==='/api/runs')return send([]);
   if(path==='/api/activity')return send({});
   if(path.startsWith('/api/notification-target/')){
    if(path.endsWith('/3'))return send({bot_id:'piper',chat_id:'dm-piper',request_kind:'secret_request',request_id:'private-form',status:'pending'});
    const bot_id=path.endsWith('/1')?'orion':'helia';
    return send({bot_id,chat_id:'dm-'+bot_id});
   }
   const chat=chats.find(c=>path==='/api/chats/'+c.id);
   if(chat){
    const messages=Array.from({length:24},(_,i)=>({seq:i+1,sender:chat.members[0],kind:'result',text:chat.name+' reply '+(i+1),created:i+1}));
    if(chat.id==='dm-piper')messages.push({seq:25,sender:'piper',kind:'secret_request',created:25,secret_request:{id:'private-form',status:'pending',title:'Fixture form',url:'https://example.invalid/',bot_id:'piper',fields:[{name:'fixture',label:'Fixture field',kind:'text'}]}});
    return send({chat,messages});
   }
   return r.continue();
  });
  const checkVisible=async name=>{
   await p.waitForFunction(name=>document.getElementById('heading').textContent===name,name);
   await p.waitForFunction(name=>{
    const body=document.getElementById('content');
    return body.innerText.includes(name+' reply 24')&&!body.inert&&getComputedStyle(body).visibility==='visible'&&!document.getElementById('chat-loading')&&body.scrollHeight-body.scrollTop-body.clientHeight<3;
   },name,{polling:50,timeout:2500});
  };
  const click=(id,bot_id)=>p.evaluate(({id,bot_id})=>nativeListeners['kindred-notification-open']({payload:{id,bot_id,chat_id:'dm-'+bot_id}}),{id,bot_id});
  await p.goto(origin);await checkVisible('Piper');
  await p.evaluate(()=>{window.holdOldHistory=true;window.dispatchEvent(new Event('kindred-desktop-resume'));});
  await p.waitForFunction(()=>!!window.releaseOldHistory);
  await click(1,'orion');
  let blocked;
  try{await checkVisible('Orion');}catch(e){blocked=e;}
  await p.evaluate(()=>releaseOldHistory());
  await checkVisible('Orion');
  // A webview that was backgrounded can miss the frame that reveals #content.
  await p.evaluate(()=>{window.restoreFrame=window.requestAnimationFrame;window.requestAnimationFrame=()=>87654321;});
  await click(2,'helia');
  await p.waitForFunction(()=>document.getElementById('content').textContent.includes('Helia reply 24'),null,{polling:50});
  await p.evaluate(()=>{window.requestAnimationFrame=window.restoreFrame;window.dispatchEvent(new Event('kindred-desktop-resume'));});
  let hidden;
  try{await checkVisible('Helia');}catch(e){hidden=e;}
  await click(3,'piper');
  await p.waitForFunction(()=>document.activeElement.matches('[data-secret-request="private-form"].notification-target input'));
  assert.deepEqual(errors,[]);
  assert.deepEqual({blocked:!!blocked,hidden:!!hidden},{blocked:false,hidden:false});
  console.log(engine+': notification replaces a stalled prior read and the destination is visible even after a dropped frame');
 }finally{await browser.close();server.closeAllConnections();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;server.close();});
