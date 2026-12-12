const {chromium,webkit}=require(process.env.KINDRED_PLAYWRIGHT_MODULE||'playwright');
const {server,token}=require('./fixtures/desktop.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
 const engine=process.env.WEBKIT?'webkit':'chromium',browser=await({chromium,webkit}[engine]).launch({headless:true});
 try{
  const p=await browser.newPage({viewport:{width:1200,height:850}}),errors=[];p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(15000);
  const now=Math.floor(Date.now()/1000),marker='<mcp__kindred__finish_quietly> </mcp__kindred__finish_quietly>';
  const bot={id:'harold',name:'Harold',provider:'claude-code',profile:{shape:'round',color:'#7755ff',label:'Inbox monitor'}};
  const normal={id:'alert',bot_id:bot.id,chat_id:'dm-harold',status:'completed',prompt:'Check inbox',output:'A client needs a reply.',error:'',created:now-3600};
  const runs=[normal],messages=[{seq:1,sender:bot.id,kind:'result',text:normal.output,run_id:normal.id,created:normal.created}];
  const chat={id:'dm-harold',name:'Harold',members:[bot.id],last_message:messages[0]};
  const details=new Set(),archived=new Map(),events=new Map(),approvals=[],writes=[];
  let legacy=false;
  await p.route(origin+'/api/**',async route=>{
   const name=new URL(route.request().url()).pathname.slice(4),send=json=>route.fulfill({json});
   if(name==='/bots')return send([bot]);if(name==='/chats')return send(legacy?[]:[chat]);if(name==='/runs')return send(runs);
   if(name==='/chats/'+chat.id)return send({chat,messages});
   if(name==='/settings')return send({show_activity:true,reduced_motion:true});
   if(name==='/approvals')return send(approvals);
   if(name==='/connector-artifacts/reply'){
    writes.push(route.request().postDataJSON());
    approvals.length=0;messages.pop();runs[0].status='completed';
    return send({status:'approved'});
   }
   if(name.startsWith('/runs/')){
    const id=name.slice(6),run=runs.find(r=>r.id===id)||archived.get(id);details.add(id);
    return send({run,events:events.get(id)||[],attachments:[],approvals:approvals.filter(a=>a.run_id===id)});
   }
   if(name==='/activity'){const run=runs[0];return send({harold:{run_id:run.id,status:run.status,shape:'think',label:'Checking inbox',started_at:run.created}});}
   return route.continue();
  });
  await p.addInitScript(t=>sessionStorage.setItem('kindred-token',t),token);await p.goto(origin);
  const row=p.locator('#bots .bot-link'),preview=row.locator('.bot-preview');await p.getByText(normal.output,{exact:true}).last().waitFor();
  const stamp=await row.locator('.bot-time').textContent();assert.equal(await preview.textContent(),normal.output);
  // Both event monitors share a DM with normal tasks. Only chat-owned results
  // should surface, even with Show activity enabled and a legacy event feed.
  const tool={kind:'tool_requested',seq:14,body:{tool:'codex_connector',args:{connection:'Slack',tool_name:'send_message'}}};
  const automatic=[{kind:'assistant',seq:13,body:{text:'Private monitoring step'}},tool];
  const slack={...normal,id:'slack-wake',monitor_origin:'slack',status:'running',prompt:'Private Slack event',output:'',created:now};
  const mail={...slack,id:'mail-wake',monitor_origin:'mail',status:'queued',prompt:'Private Gmail event'};
  events.set(slack.id,automatic);events.set(mail.id,automatic);
  runs.unshift(slack,mail);
  const sync=async()=>{
   await p.waitForRequest(request=>new URL(request.url()).pathname==='/api/runs');
   await p.waitForResponse(response=>new URL(response.url()).pathname==='/api/chats/'+chat.id);
   await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
  };
  const quietChat=async()=>{
   assert.equal(await p.locator('#content .work-line,#content .activity').count(),0);
   assert.doesNotMatch(await p.locator('#content').textContent(),/Private|Replied in Slack/);
   assert.equal(await preview.textContent(),normal.output);
   assert.equal(await row.locator('.bot-time').textContent(),stamp);
  };
  await sync();await quietChat();
  slack.status='completed';slack.output='Replied in Slack';mail.status='running';
  await sync();await quietChat();
  assert(!details.has(mail.id)&&!details.has(slack.id),'Monitor actions alone should never fetch a transcript');
  mail.status='completed';mail.output='Renewal needs approval today.';
  messages.push({seq:8,sender:bot.id,kind:'result',text:mail.output,run_id:mail.id,created:now});
  chat.last_message=messages.at(-1);
  await p.locator('#content [data-message="8"]').waitFor();
  assert.equal(await preview.textContent(),mail.output);
  assert.equal(await p.locator('#content .activity').count(),0,'The alert never expands into monitor tools');
  // Older results can be missing from /runs and still have /runs/:id details.
  archived.set(mail.id,mail);runs.splice(1,1);await p.reload();await p.locator('#content [data-message="8"]').waitFor();
  assert.equal(await p.locator('#content .activity').count(),0);
  messages.pop();chat.last_message=messages[0];
  const input={channel_id:'C300',message_ts:'12345.0678',thread_ts:'12345.0123',text:'Welcome <@U555>!'};
  const card={id:'reply',status:'pending',tool:'slack_reply',connector:'slack',connection:'Slack',source:'Kindred',kind:'message',preview_records:[{title:'Slack message',excerpt:input.text}],account:'helpdesk · Example team',review_scope:{origin:'slack-monitor'},permission_persistence_available:false,input,revision:1,approval_id:'review',run_id:slack.id,bot_id:bot.id};
  slack.status='awaiting_approval';slack.output='';
  approvals.push({id:'review',tool:'slack_reply',args:{artifact_id:card.id},run_id:slack.id,connector_artifact:card});
  messages.push({seq:9,sender:bot.id,kind:'connector_artifact',text:card.id,connector_artifact:card,run_id:slack.id,created:now});
  const review=p.locator('#content [data-approval="review"]');await review.waitFor();
  await review.getByText('Send a Slack reply',{exact:true}).waitFor();
  for(const value of [card.account,input.channel_id,input.thread_ts,input.text])assert((await review.innerText()).includes(value));
  assert.equal(await review.getByText(input.text,{exact:true}).count(),1,'Review the proposed reply once');
  assert.doesNotMatch(await review.textContent(),/always allow|future emails|sending permissions/i);
  await review.getByRole('button',{name:'Decline',exact:true}).waitFor();
  await review.getByRole('button',{name:'Allow once',exact:true}).click();await review.waitFor({state:'detached'});
  assert.deepEqual(writes,[{action:'approve',revision:1}]);
  slack.output='Replied in Slack';
  // Explicit tasks still show activity for the same tool.
  const direct={...normal,id:'explicit',status:'running',prompt:'Send a Slack message',output:'',created:now};
  events.set(direct.id,[tool]);runs.unshift(direct);
  await p.locator('[data-work-line="explicit"]').waitFor();
  await p.locator('#content .activity').getByText('View activity',{exact:true}).waitFor();
  runs.shift();legacy=true;await p.reload();await p.locator('#content [data-run="alert"]').waitFor();
  await quietChat();
  legacy=false;runs.shift();await p.reload();await p.locator('#content [data-message="1"]').waitFor();
  const quiet={...normal,id:'quiet',status:'running',output:'',created:now};runs.unshift(quiet);
  await p.locator('#content .work-line').waitFor();
  quiet.status='completed';quiet.output=marker;messages.push({seq:2,sender:bot.id,kind:'result',text:marker,run_id:quiet.id,created:now});chat.last_message=messages.at(-1);
  await p.waitForFunction(()=>document.querySelectorAll('#content .work-line').length===0);
  await p.waitForTimeout(2000);
  assert.equal(await p.locator('#content [data-message="2"]').count(),0);
  assert.equal(await preview.textContent(),normal.output);assert.equal(await row.locator('.bot-time').textContent(),stamp);
  await p.reload();await preview.waitFor();assert.equal(await preview.textContent(),normal.output);
  await p.waitForFunction(()=>document.querySelector('#content [data-message="1"]'));
  assert.equal(await p.locator('#content [data-message="2"]').count(),0,'Old backend history must not restore a blank bubble');
  const failed={...normal,id:'failed',monitor_origin:'mail',status:'failed',output:'',error:'Gmail access denied',created:now+1};runs.unshift(failed);
  messages.push({seq:3,sender:bot.id,kind:'result',text:'Gmail access denied',run_id:failed.id,created:failed.created});chat.last_message=messages.at(-1);
  await p.locator('#content [data-message="3"]').waitFor();await p.waitForFunction(()=>document.querySelector('#bots .bot-preview')?.textContent==='Gmail access denied');
  messages.push({seq:4,sender:bot.id,kind:'result',text:'Example: `<finish_quietly/>`',run_id:normal.id,created:now+2});
  messages.push({seq:5,sender:'user',kind:'message',text:marker,created:now+3});
  await p.locator('#content [data-message="4"] code').waitFor();await p.locator('#content [data-message="5"]').waitFor();
  assert.equal(await p.locator('#content [data-message="4"] code').textContent(),'<finish_quietly/>');
  assert.equal(await p.locator('#content [data-message="5"] .message-text-content').textContent(),marker);
  await p.setViewportSize({width:420,height:850});await p.waitForTimeout(200);
  const out=process.env.KINDRED_TEST_ARTIFACTS||path.resolve(__dirname,'../../test-results/quiet-routines');fs.mkdirSync(out,{recursive:true});
  await p.screenshot({path:path.join(out,engine+'-quiet-routines.png')});assert.deepEqual(errors,[]);
  console.log(JSON.stringify({passed:true,engine,monitorWakeups:true,directWork:true,oneTimeSlackReview:true,noBlankBubble:true,noMarkerPreview:true,stableTimestamp:true,noStuckWorker:true,reload:true,errorsAndQuotedCodeVisible:true,userTextPreserved:true}));
 }finally{await browser.close();server.closeAllConnections();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});
