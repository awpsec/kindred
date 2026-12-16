const {chromium,webkit}=require(process.env.KINDRED_PLAYWRIGHT_MODULE||'playwright');
const {server,token}=require('./fixtures/desktop.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port,engine=process.env.WEBKIT?'webkit':'chromium';const browser=await(process.env.WEBKIT?webkit:chromium).launch();try{
 const ctx=await browser.newContext({viewport:{width:1200,height:900}}),p=await ctx.newPage(),errors=[],writes=[];p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(10000);
 const now=Math.floor(Date.now()/1000);let recovering=false,completed=false;
 const routine={id:'inbox',bot_id:'piper',name:'Inbox review',prompt:'Read current inbox and report actionable mail.',interval_seconds:3600,enabled:false,last_run:{id:'fail-15',status:'failed',error:'Quota exhausted'},incident:{routine_id:'inbox',name:'Inbox review',auto_paused:true,enabled:false,failures:15,streak:15,run_id:'fail-15',error:'Quota exhausted',active:false}};
 const chat={id:'dm-piper',name:'Piper',members:['piper'],archived:false};
 const run=i=>({id:'fail-'+i,chat_id:chat.id,bot_id:'piper',prompt:routine.prompt,output:'',status:'failed',error:'Quota exhausted',created:now+i});
 await ctx.addInitScript(t=>sessionStorage.setItem('kindred-token',t),token);
 await ctx.route(origin+'/api/**',async route=>{const req=route.request(),name=new URL(req.url()).pathname.slice(4),send=json=>route.fulfill({json});
 if(name==='/routines/inbox/recover'){writes.push(name);recovering=true;routine.enabled=true;routine.incident.active=true;routine.last_run={id:'current',status:'running'};return send({run_id:'current'});}
 if(name==='/routines')return send([routine]);if(name==='/runs')return send([...(recovering?[{...run(15),id:'current',status:completed?'completed':'running',output:completed?'Checked the inbox. Two client replies need your attention.':'',error:''}]:[]),...Array.from({length:15},(_,i)=>run(15-i))]);
 if(name==='/chats')return send([chat]);if(name.startsWith('/runs/'))return send({run:name.endsWith('current')?{...run(15),id:'current',status:completed?'completed':'running',error:''}:run(Number(name.split('-').at(-1))),events:[],attachments:[],approvals:[]});
 if(name==='/chats/dm-piper')return send({chat,messages:[{seq:1,sender:'user',kind:'message',text:'Keep an eye on my inbox.',created:now},...Array.from({length:15},(_,i)=>({seq:i+2,kind:'result',sender:'piper',run_id:'fail-'+(i+1),text:'Quota exhausted',created:now+i,status_notice:{label:'Task failed',text:'Quota exhausted'},interruption_hidden:i!==14||recovering,routine_incident:i===14&&!recovering?routine.incident:undefined})),...(completed?[{seq:20,kind:'result',sender:'piper',run_id:'current',text:'Checked the inbox. Two client replies need your attention.',created:now+60}]:[])]});return route.continue();});
 await p.goto(origin);try{await p.locator('.routine-incident').waitFor();}catch(e){console.error(errors,await p.locator('#notice').textContent(),await p.locator('#content').innerHTML());throw e;}assert.equal(await p.locator('.routine-incident').count(),1);assert.equal(await p.getByRole('button',{name:'Continue task',exact:true}).count(),0);assert.match(await p.locator('.routine-incident').innerText(),/15 consecutive/);
 const previewDir=process.env.KINDRED_TEST_ARTIFACTS||path.resolve('test-results');fs.mkdirSync(previewDir,{recursive:true});await p.screenshot({path:path.join(previewDir,engine+'-routine-incident.png')});
 for(const width of [1200,320]){
   await p.setViewportSize({width,height:900});
   for(const layout of ['thread','reader','dock']){
     await p.evaluate(value=>KindredChatLayout.set(value),layout);
     const card=p.locator('.routine-incident-content');
     const shape=await card.evaluate(el=>{
       const css=getComputedStyle(el),actions=el.querySelector('.routine-incident-actions');
       return {radius:css.borderRadius,rule:css.borderBottomWidth,rail:getComputedStyle(el,'::before').width,
         fits:el.scrollWidth<=el.clientWidth+1&&actions.getBoundingClientRect().right<=el.getBoundingClientRect().right+1};
     });
     assert(shape.fits,JSON.stringify({width,layout,shape}));
     assert.equal(shape.radius,layout==='dock'?'17px':'0px');
     if(layout==='thread')assert.equal(shape.rail,'1px');
     if(layout==='reader')assert.equal(shape.rule,'1px');
     assert(await card.getByRole('button',{name:'Resume routine'}).isEnabled());
   }
 }
 await p.setViewportSize({width:1200,height:900});
 await p.locator('#bot-details').click();const row=p.locator('#details-content [data-routine-id=inbox]');await row.getByRole('button',{name:'Review',exact:true}).click();await p.getByRole('dialog',{name:'Inbox review'}).waitFor();assert.match(await p.locator('.routine-review-dialog').innerText(),/Quota exhausted/);await p.locator('.routine-review-dialog').getByRole('button',{name:'Close',exact:true}).click();
 const options=row.getByRole('button',{name:'Options for Inbox review'});await options.focus();await p.keyboard.press('Enter');assert(await p.locator('.chat-context-menu').evaluate(n=>getComputedStyle(n).animationName==='none'));await p.keyboard.press('Escape');assert(await options.evaluate(n=>n===document.activeElement));
 await options.click();await p.locator('.chat-context-menu').getByRole('menuitem',{name:'Edit routine',exact:true}).click();await p.locator('#routine-dialog').waitFor();assert.equal(await p.locator('#routine-form').getByLabel('What should your bot do?').inputValue(),routine.prompt);await p.getByRole('button',{name:'Close routine'}).click();
 for(const width of [1200,390]){await p.setViewportSize({width,height:900});assert(await row.evaluate(n=>n.scrollWidth<=n.clientWidth+1));}
 await p.setViewportSize({width:1200,height:900});await p.locator('#details-panel').getByRole('button',{name:'Close bot center',exact:true}).click();await p.locator('.routine-incident').getByRole('button',{name:'Resume routine'}).click();await p.locator('.routine-incident').waitFor({state:'detached'});assert.deepEqual(writes,['/routines/inbox/recover']);assert.equal(await p.getByText('Task continued',{exact:true}).count(),0);assert.equal(await p.locator('.task-recovery-history').count(),0);
 completed=true;routine.last_run={id:'current',status:'completed',error:''};routine.incident={...routine.incident,failures:0,active:false};await p.waitForTimeout(2800);await p.locator('#content').getByText('Checked the inbox. Two client replies need your attention.',{exact:true}).waitFor();assert.equal(await p.locator('.chat-status-group').count(),0);
 await p.reload();await p.locator('#content').getByText('Checked the inbox. Two client replies need your attention.',{exact:true}).waitFor();assert.equal(await p.locator('.chat-status-group').count(),0);
 const dir=process.env.KINDRED_TEST_ARTIFACTS||path.resolve('test-results');fs.mkdirSync(dir,{recursive:true});await p.locator('#bot-details').click();await p.waitForTimeout(450);await p.screenshot({path:path.join(dir,engine+'-quiet-polish.png')});assert.deepEqual(errors,[]);console.log(JSON.stringify({engine,oneIncident:true,resumeOnce:true,clearsOnRecovery:true,reload:true,routineDetails:true,keyboard:true,narrow:true}));
 }finally{await browser.close();server.closeAllConnections();await new Promise(r=>server.close(r));}})().catch(e=>{console.error(e);process.exitCode=1;server.close();});
