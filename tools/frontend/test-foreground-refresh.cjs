const {chromium,webkit}=require(process.env.KINDRED_PLAYWRIGHT_MODULE||'playwright');
const {server,token}=require('./fixtures/desktop.cjs');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
async function verifyLiveDeadlines(p){
  await p.clock.install();
  await p.evaluate(()=>{
    const request=window.fetch;
    window.connections=[];
    // Simulate a transport that ignores abort while waiting for headers. Each
    // opened stream uses the browser's real Response and TextDecoderStream.
    window.fetch=(url,options)=>{
      if(url!=='/api/live')return request(url,options);
      const entry={signal:options.signal};connections.push(entry);
      return new Promise(resolve=>{
        entry.open=()=>{
          const body=new ReadableStream({
            start(controller){entry.push=text=>controller.enqueue(new TextEncoder().encode(text));},
            cancel(){entry.cancelled=true;}
          });
          resolve(new Response(body,{headers:{'content-type':'text/event-stream'}}));
        };
      });
    };
    window.startRoute=()=>dispatchEvent(new Event('kindred-route-changed'));
    window.ready='event: ready\ndata: 1\n\n';
    startRoute();
  });
  const count=async n=>p.waitForFunction(n=>connections.length===n,n,{timeout:2000});
  await count(1);
  await p.clock.fastForward(12001);
  assert(await p.evaluate(()=>connections[0].signal.aborted),'Bound the wait for response headers');
  await p.clock.fastForward(1501);await count(2);
  await p.evaluate(()=>{connections[1].open();connections[1].push(': ping\n\n');});
  await p.clock.fastForward(12001);
  assert(await p.evaluate(()=>connections[1].signal.aborted),'Pings before ready must not extend the handshake');
  await p.clock.fastForward(3001);await count(3);
  await p.evaluate(()=>{connections[2].open();connections[2].push(ready);});
  await p.waitForFunction(()=>testLive.connected());
  // The server pings every 20s. A healthy but idle conversation must stay live.
  for(let i=0;i<3;i++){
    await p.clock.fastForward(20000);
    await p.evaluate(()=>connections[2].push(': ping\n\n'));
    await p.waitForTimeout(20);
    assert(await p.evaluate(()=>testLive.connected()&&!connections[2].signal.aborted));
  }
  await p.clock.fastForward(45001);
  await p.waitForFunction(()=>connections[2].signal.aborted&&!testLive.connected());
  await p.clock.fastForward(1501);await count(4);
  await p.evaluate(()=>{connections[3].open();connections[3].push(ready);});
  await p.waitForFunction(()=>testLive.connected());
  await p.evaluate(()=>startRoute());await count(5);
  assert(await p.evaluate(()=>connections[3].signal.aborted&&!testLive.connected()));
  await p.waitForFunction(()=>connections[3].cancelled);
  // Headers arriving long after the original request timed out must never
  // mark its replacement ready or install a second reconnect timer.
  await p.evaluate(()=>{connections[0].open();connections[0].push(ready);});
  await p.waitForTimeout(50);
  assert.equal(await p.evaluate(()=>testLive.connected()),false);
  await p.evaluate(()=>{connections[4].open();connections[4].push(ready);});
  await p.waitForFunction(()=>testLive.connected());
  await p.clock.fastForward(1600);
  assert.equal(await p.evaluate(()=>connections.length),5);
}
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
 const engine=process.env.WEBKIT?'webkit':'chromium',browser=await({chromium,webkit}[engine]).launch();let release,releaseWrite;
 try{
  const p=await browser.newPage({viewport:{width:1100,height:800}}),errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.addInitScript(t=>{sessionStorage.setItem('kindred-token',t);const interval=window.setInterval;window.setInterval=(fn,ms,...args)=>ms===2500?0:interval(fn,ms,...args);},token);
  await p.route(origin+'/app.js',r=>r.fulfill({contentType:'text/javascript',body:fs.readFileSync(path.resolve(__dirname,'../../ui/app.js'),'utf8')+'\nwindow.testLive={connected:()=>liveConnected,age:()=>performance.now()-lastForegroundRefresh,pending:()=>state.refreshing};window.testWrite=()=>api("/fixture-pending-write","POST",{});'}));
  await p.route(origin+'/api/runs',r=>r.fulfill({json:[]}));
  let streams=0;
  await p.route(origin+'/api/live',async r=>{streams++;await r.fulfill({status:404});});
  let messages=[{seq:1,sender:'piper',kind:'message',text:'Initial message',created:100}],bots=0,hold=false,blocked=false,writes=0;
  await p.route(origin+'/api/bots',async r=>{bots++;await r.continue();});
  await p.route(origin+'/api/activity',async r=>{if(hold){hold=false;blocked=true;await new Promise(resolve=>release=resolve);}try{await r.fulfill({json:{}});}catch{}});
  await p.route(origin+'/api/fixture-pending-write',async r=>{writes++;await new Promise(resolve=>releaseWrite=resolve);await r.fulfill({json:{saved:true}});});
  await p.route(origin+'/api/chats/dm-piper*',r=>r.fulfill({json:{chat:{id:'dm-piper',name:'Piper',members:['piper']},messages,page:{has_before:false,has_after:false}}}));
  await p.goto(origin);await p.getByText('Initial message',{exact:true}).waitFor();await p.waitForTimeout(500);
  await p.locator('#prompt').fill('Keep my unsent draft');
  messages.push({seq:2,sender:'piper',kind:'message',text:'New work while minimized',created:101});
  const before=bots,start=Date.now();
  await p.evaluate(()=>{window.dispatchEvent(new Event('kindred-desktop-resume'));window.dispatchEvent(new Event('focus'));document.dispatchEvent(new Event('visibilitychange'));});
  await p.getByText('New work while minimized',{exact:true}).waitFor({timeout:1800});assert(Date.now()-start<1800);assert.equal(bots-before,1,'Foreground signals must coalesce');assert.equal(await p.locator('#prompt').evaluate(n=>n.value),'Keep my unsent draft');
  // A suspended read cannot block new foreground data; a dispatched write is untouched.
  await p.waitForTimeout(450);hold=true;await p.evaluate(()=>{window.dispatchEvent(new Event("online"));window.oldRefresh=testLive.pending();window.writeResult=window.testWrite();});
  const deadline=Date.now()+2000;
  while(!blocked||!releaseWrite){assert(Date.now()<deadline,"Expected a pending read and write");await p.waitForTimeout(10);}
  messages.push({seq:3,sender:'piper',kind:'message',text:'Fresh after stalled read',created:102});
  const previous=streams;
  const stream=p.waitForRequest(origin+'/api/live',{timeout:1800});
  const age=await p.evaluate(()=>{const age=testLive.age();window.dispatchEvent(new Event('kindred-route-changed'));return age;});
  assert(age<400,'Route change must exercise the foreground debounce window');
  await stream;
  await p.getByText('Fresh after stalled read',{exact:true}).waitFor({timeout:1800});
  assert.equal(streams,previous+1);assert.equal(writes,1);releaseWrite();releaseWrite=null;assert.deepEqual(await p.evaluate(()=>window.writeResult),{saved:true});release();release=null;
  await p.evaluate(()=>window.oldRefresh);assert.equal(await p.locator('#prompt').evaluate(n=>n.value),'Keep my unsent draft');assert.deepEqual(errors,[]);
  await verifyLiveDeadlines(p);
  assert.equal(writes,1);assert.equal(await p.locator('#prompt').evaluate(n=>n.value),'Keep my unsent draft');assert.deepEqual(errors,[]);
  console.log(JSON.stringify({passed:true,engine,routeBypassedDebounce:true,readyDeadline:true,heartbeat:true,idleRecovery:true,staleStreamIgnored:true,immediateForeground:true,coalesced:true,routeStreamRestarted:true,stalledReadReplaced:true,writePreserved:true,draftPreserved:true}));
 }finally{release?.();releaseWrite?.();await browser.close();server.closeAllConnections();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
