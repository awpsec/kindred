const {chromium,webkit}=require(process.env.KINDRED_PLAYWRIGHT_MODULE||'playwright');
const {server,token}=require('./fixtures/desktop.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs');
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await(process.env.WEBKIT?webkit:chromium).launch({headless:true});
try{
 const page=await browser.newPage({viewport:{width:1200,height:900}}),now=Math.floor(Date.now()/1000);page.setDefaultTimeout(15000);
 let phase='pending',takeover=false,outcome='done';const writes=[],sessions=[],completions=[];
 const run=()=>({id:'human-run',bot_id:'piper',chat_id:'dm-piper',status:phase==='pending'?'awaiting_user':phase==='running'?'running':'completed',prompt:'Search the web.',output:phase==='done'?'Verified the page after your help.':'',created:now-10});
 const task=()=>({id:'human-step',run_id:'human-run',bot_id:'piper',title:'Complete browser verification',instructions:'Complete the CAPTCHA in the browser, then return control.',status:phase==='pending'?'pending':'resumed',outcome:phase==='pending'?'':outcome,created:now-5});
 await page.addInitScript(t=>sessionStorage.setItem('kindred-token',t),token);
 await page.route('**/api/**',async r=>{const req=r.request(),name=new URL(req.url()).pathname,send=json=>r.fulfill({json});
 if(name==='/api/runs')return send([run()]);
 if(name==='/api/runs/human-run')return send({run:run(),events:[],approvals:[]});
 if(name==='/api/user-tasks')return send([task()]);
 if(name==='/api/status')return send({screen_bot_id:'piper',takeover,vm_enabled:true});
 if(name==='/api/takeover'){writes.push(req.postDataJSON());takeover=req.postDataJSON().enabled;return send({ok:true});}
 if(name==='/api/computer/session'){sessions.push(req.postDataJSON());return send({ticket:'fixture'});}
 if(name==='/api/user-tasks/human-step/complete'){
  const body=req.postDataJSON();completions.push(body);outcome=body.outcome;phase='running';takeover=false;
  return send({ok:true,status:'ready'});
 }
 if(name==='/api/activity')return send({});
 if(name==='/api/chats/dm-piper')return send({chat:{id:'dm-piper',name:'Piper',members:['piper']},messages:[
 {seq:1,sender:'user',kind:'message',text:'Search the web.',created:now-10},
 {seq:2,sender:'piper',kind:'assistant',text:'The browser needs your help.',run_id:'human-run',created:now-6},
 ...(phase==='pending'?[]:[{seq:3,sender:'piper',kind:phase==='done'?'result':'assistant',text:phase==='done'?run().output:'Checking the page now.',run_id:'human-run',created:now-2}])
 ],page:{has_before:false,has_after:false}});
 return r.continue();});
 const origin='http://127.0.0.1:'+server.address().port;await page.goto(origin);
 const handoff=page.locator('[data-message="human-task-human-step"]');await handoff.waitFor();
 const panel=page.locator('#computer-panel'),draft=page.locator('#prompt');
 const skip=handoff.getByRole('button',{name:'Skip this step',exact:true});
 await draft.fill('Keep my draft');
 await skip.click();
 await handoff.locator('.decision-receipt-outcome').filter({hasText:/^Skipped$/}).waitFor();
 assert.deepEqual(completions,[{bot_id:'piper',run_id:'human-run',outcome:'skipped'}]);
 assert(await panel.isHidden(),'Skipping must leave the computer closed');
 assert.deepEqual(sessions,[],'Skipping must not start a desktop session');
 assert.deepEqual(writes,[],'Skipping must not request control');
 assert.equal(await draft.innerText(),'Keep my draft');
 phase='pending';outcome='done';await page.reload();await handoff.waitFor();
 await handoff.getByRole('button',{name:'Take over',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('#computer-panel').classList.contains('expanded'));
 for(let i=0;!writes.length&&i<100;i++)await page.waitForTimeout(50);
 assert(writes.some(w=>w.enabled===true&&w.bot_id==='piper'));
 await page.locator('#done-subtask').click();
 await handoff.locator('.decision-receipt-outcome').filter({hasText:/^Completed$/}).waitFor();
 assert.deepEqual(completions.slice(1),[{bot_id:'piper',run_id:'human-run',outcome:'done'}]);
 assert.equal(takeover,false,'Done still returns control');
 // The chat card follows local control even when neither the task nor the run changed.
 phase='pending';await page.reload();await handoff.waitFor();
 await handoff.getByRole('button',{name:'Take over',exact:true}).press('Enter');
 await page.locator('#done-subtask').waitFor();
 await page.locator('#computer-close').click();
 await panel.waitFor({state:'hidden'});
 const finish=handoff.getByRole('button',{name:'Done & resume',exact:true});
 await finish.waitFor();
 assert(await handoff.getByRole('button',{name:'Open computer',exact:true}).isVisible());
 assert.equal(await handoff.getByRole('button',{name:'Take over',exact:true}).count(),0);
 const sessionCount=sessions.length;
 await finish.press('Enter');
 await handoff.locator('.decision-receipt-outcome').filter({hasText:/^Completed$/}).waitFor();
 assert.deepEqual(completions.slice(2),[{bot_id:'piper',run_id:'human-run',outcome:'done'}]);
 assert.equal(sessions.length,sessionCount,'Finishing in chat leaves the computer closed');
 assert.equal(takeover,false);
 for(const stage of ['running','done']){
 phase=stage;await page.reload();await handoff.waitFor();
 assert.equal(await page.locator('[data-user-task="human-step"]').count(),1);
 if(stage==='done')assert.equal(await handoff.locator('.decision-receipt-outcome').innerText(),'Completed');
 assert(await page.locator('#content').evaluate(n=>{
  const card=n.querySelector('[data-message="human-task-human-step"]'),reply=n.querySelector('[data-message="3"]'),work=n.querySelector('[data-run="human-run"]:not([data-message])');
  return Boolean(card.compareDocumentPosition(reply)&Node.DOCUMENT_POSITION_FOLLOWING)&&(!work||Boolean(card.compareDocumentPosition(work)&Node.DOCUMENT_POSITION_FOLLOWING));
 }));
 }
 const out=process.env.KINDRED_TEST_ARTIFACTS||'/tmp/kindred-human-handoff';fs.mkdirSync(out,{recursive:true});
 await page.screenshot({path:out+'/handoff-order.png'});
 console.log('Skip stays in chat, Take over expands the correct screen, and the handoff stays before subsequent replies.');
}finally{await browser.close();server.closeAllConnections();server.close();}})().catch(e=>{console.error(e);process.exitCode=1});
