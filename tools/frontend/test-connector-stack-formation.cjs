const {chromium,webkit}=require(process.env.KINDRED_PLAYWRIGHT_MODULE||'playwright'),{server,token}=require('./fixtures/desktop.cjs'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port,engine=process.env.WEBKIT?'webkit':'chromium',browser=await({chromium,webkit}[engine]).launch();try{
 const out=process.env.KINDRED_TEST_ARTIFACTS||'/opt/kindred/testing/connector-formation';
 const p=await browser.newPage({viewport:{width:1100,height:800},recordVideo:process.env.RECORD?{dir:out,size:{width:1100,height:800}}:undefined}),errors=[];fs.mkdirSync(out,{recursive:true});p.on('pageerror',e=>errors.push(e.message));await p.addInitScript(t=>sessionStorage.setItem('kindred-token',t),token);
 await p.route(origin+'/app.js',r=>r.fulfill({contentType:'text/javascript',body:fs.readFileSync(path.resolve(__dirname,'../../ui/app.js'),'utf8')+`\nexport {refresh,renderChat};window.refreshConnectorFixture=async()=>{const count=await(await fetch('/fixture/connector-count')).json();for(let i=0;i<40;i++){await refresh(true);if(document.querySelectorAll('.connector-message').length===count)return;await new Promise(r=>setTimeout(r,10));}throw Error('Connector refresh did not arrive');};`}));await p.route(origin+'/api/runs',r=>r.fulfill({json:[]}));
 const now=Math.floor(Date.now()/1000),card=i=>({seq:i+2,sender:'piper',kind:'connector_artifact',text:'Read project context',run_id:'review',created:now+i,connector_artifact:{id:'call-'+i,bot_id:'piper',connection:i%2?'Atlassian':'Slack',source:'Claude',kind:'task',tool:i%2?'confluence_read_page':'slack_read_channel',title:'Read project context',status:'completed',revision:1,input:{},records:[]}});
 let messages=[{seq:1,sender:'user',kind:'message',text:'Check the project notes and recent team updates.',created:now},card(0),card(1)];const chat={id:'dm-piper',name:'Piper',members:['piper']};await p.route(origin+'/api/chats/dm-piper*',r=>r.fulfill({json:{chat,messages,page:{has_before:false,has_after:false}}}));
 await p.route(origin+'/fixture/connector-count',r=>r.fulfill({json:messages.length-1}));
 await p.goto(origin);await p.locator('.connector-message').nth(1).waitFor();await p.screenshot({path:out+'/'+engine+'-before.png'});
 if(process.env.RECORD)await p.waitForTimeout(1000);
 messages.push(card(2));messages.at(-1).connector_artifact.status='executing';
 const samples=await p.evaluate(async()=>{const app=await import('/app.js');for(let i=0;i<20&&!document.querySelector('.connector-stack-group');i++){await app.refresh(true);if(!document.querySelector('.connector-stack-group'))await new Promise(r=>setTimeout(r,25));}const group=document.querySelector('.connector-stack-group'),summary=group.querySelector('.connector-stack-summary'),sample=()=>({height:group.getBoundingClientRect().height,opacity:Number(getComputedStyle(summary).opacity),forming:group.classList.contains('is-forming')});const samples=[sample()];
   // Use the actual WAAPI timelines. An overloaded frame scheduler can skip
   // every intermediate opacity in this short transition.
   const motions=[...group.getAnimations(),...summary.getAnimations()].filter(a=>a.effect.getKeyframes().some(f=>f.height||f.opacity));
   for(const a of motions)a.pause();
   for(const time of [30,60,90,120,165]){for(const a of motions)a.currentTime=time;samples.push(sample());}
   for(const a of motions)a.play();
   await app.renderChat(true,'cached');if(group!==document.querySelector('.connector-stack-group'))throw Error('Animation remounted');
   await new Promise(r=>setTimeout(r,420));samples.push(sample());return samples;});
 assert(samples[0].forming);assert(samples[0].opacity<.2);assert(samples.some(s=>s.opacity>.1&&s.opacity<.9));const low=Math.min(samples[0].height,samples.at(-1).height),high=Math.max(samples[0].height,samples.at(-1).height);if(high-low>3)assert(samples.some(s=>s.height>low+1&&s.height<high-1));assert(!samples.at(-1).forming);assert.equal(await p.locator('.connector-collapse-ghosts').count(),0);await p.screenshot({path:out+'/'+engine+'-after.png'});assert.match(await p.locator('.connector-stack-summary').innerText(),/Calling/);
 if(process.env.RECORD){await p.waitForTimeout(1000);const video=p.video();await p.close();await video.saveAs(out+'/transition.webm');console.log('Recorded live transition');return;}
 await p.locator('.connector-stack>summary').click();await p.waitForTimeout(260);assert.equal(await p.locator('.connector-call-summary:visible').count(),3);await p.locator('.connector-stack>summary').click();await p.waitForTimeout(260);
 // Later calls update the one summary in place without shifting the transcript.
 const summary=p.locator('.connector-stack-summary'),height=(await summary.boundingBox()).height;
 messages.push(card(3));await p.evaluate(()=>window.refreshConnectorFixture());
 assert.equal((await summary.boundingBox()).height,height);assert.match(await summary.innerText(),/4 tool calls.*Calling Slack/);
 assert.equal(await p.locator('.connector-stack-body>.connector-message:last-child').getAttribute('data-message'),'5');
 assert.equal(await p.locator('.connector-collapse-ghosts,.connector-call-summary:visible').count(),0);
 // Bursts and status-only renders must not remount the group or accumulate ghosts.
 await p.evaluate(()=>window.stackUnderTest=document.querySelector('.connector-stack-group'));
 for(let i=4;i<12;i++){
  messages.push(card(i));
  const snapshot=await p.evaluate(async()=>{await window.refreshConnectorFixture();const group=document.querySelector('.connector-stack-group');return {same:group===window.stackUnderTest,ghosts:group.querySelectorAll('.connector-collapse-ghosts').length};});
  assert(snapshot.same);assert.equal(snapshot.ghosts,0);
  messages.at(-1).connector_artifact.status='executing';
  await p.evaluate(async()=>{await window.refreshConnectorFixture();});
 }
 await p.waitForTimeout(500);assert.equal(await p.locator('.connector-stack-body>.connector-message:last-child').getAttribute('data-message'),'13');assert.equal(await p.locator('.connector-collapse-ghosts').count(),0);
 // A keyboard interaction opens all receipts and leaves the disclosure usable.
 messages.push(card(12));await p.evaluate(async()=>{await window.refreshConnectorFixture();});
 await p.locator('.connector-stack>summary').focus();await p.keyboard.press('Enter');await p.waitForTimeout(400);
 assert(await p.locator('.connector-stack').evaluate(n=>n.open));assert.equal(await p.locator('.connector-call-summary:visible').count(),13);assert.equal(await p.locator('.connector-collapse-ghosts').count(),0);
 messages.push(card(13));await p.evaluate(async()=>{await window.refreshConnectorFixture();});assert(await p.locator('.connector-stack').evaluate(n=>n.open));assert.equal(await p.locator('.connector-call-summary:visible').count(),14);assert.equal(await p.locator('.connector-collapse-ghosts').count(),0);
 // Another receipt may arrive before the initial third-call collapse finishes.
 messages=messages.slice(0,3);await p.reload();await p.locator('.connector-message').nth(1).waitFor();
 messages.push(card(2));await p.evaluate(async()=>{await window.refreshConnectorFixture();});
 messages.push(card(3));await p.evaluate(async()=>{await window.refreshConnectorFixture();});
 assert((await p.locator('.connector-collapse-ghosts').count())<=1,'A burst must not add a second animation layer');await p.waitForTimeout(500);assert.equal(await p.locator('.is-forming,.connector-collapse-ghosts').count(),0);
 // Initial history never replays the live transition; reduced motion switches immediately.
 await p.reload();await p.locator('.connector-stack').waitFor();assert.equal(await p.locator('.is-forming').count(),0);
 messages=messages.slice(0,3);await p.reload();await p.locator('.connector-message').nth(1).waitFor();await p.emulateMedia({reducedMotion:'reduce'});messages.push(card(2));await p.evaluate(async()=>await(await import('/app.js')).refresh(true));assert.equal(await p.locator('.is-forming,.connector-collapse-ghosts').count(),0);
 // Reading an individual receipt must survive the next call forming a group.
 messages=messages.slice(0,3);await p.reload();const reading=p.locator('.connector-call').nth(1);
 await reading.locator(':scope>summary').focus();await p.keyboard.press('Enter');
 await reading.evaluate(row=>{window.readingCall=row;});messages.push(card(2));await p.evaluate(()=>window.refreshConnectorFixture());
 assert.equal(await p.locator('.connector-stack').evaluate(n=>n.open&&n.contains(window.readingCall)&&window.readingCall.open&&window.readingCall.contains(document.activeElement)),true);
 assert.deepEqual(errors,[]);fs.writeFileSync(out+'/'+engine+'-samples.json',JSON.stringify(samples));console.log('PASS smooth 2-to-3 formation, intermediate heights/opacities, live refresh, rapid bursts, keyboard focus, expanded arrivals, initial history and reduced motion');
}finally{await browser.close();server.closeAllConnections();server.close();}})().catch(e=>{console.error(e);process.exitCode=1});
