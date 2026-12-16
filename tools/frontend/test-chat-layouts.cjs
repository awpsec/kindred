// Exercise the shared chat surface with a live job, a queued prompt and a draft.
process.env.KINDRED_TEST_SECURITY_HEADERS='1';
const {server,token}=require('./fixtures/desktop.cjs');
const {chromium,webkit}=require(process.env.KINDRED_PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port,engine=process.env.WEBKIT?'webkit':'chromium';
 const browser=await ({chromium,webkit}[engine]).launch(),out=process.env.KINDRED_TEST_ARTIFACTS;
 try{
  const p=await browser.newPage({viewport:{width:1020,height:870}}),errors=[];
  p.setDefaultTimeout(8000);p.on('pageerror',e=>errors.push(e.message));
  await p.addInitScript(t=>{
   sessionStorage.setItem('kindred-token',t);
   window.__KINDRED_DESKTOP={platform:'macos'};window.__TAURI__={core:{invoke:async()=>null}};
  },token);
  const now=Math.floor(Date.now()/1000)-300,chat={id:'dm-piper',name:'Piper',members:['piper']};
  const artifact={id:'weekly',title:'Weekly client report',kind:'document',language:'markdown',path:'/artifacts/weekly',updated:now+55,revision:1,chat_id:chat.id};
  const run={id:'working',prompt:'Add owners and due dates, too.',bot_id:'piper',chat_id:chat.id,status:'running',created:now+120,output:'',error:''};
  const next={...run,id:'next',status:'queued',created:now+150,prompt:'Draft a note to Mia.'};
  const messages=[
   {seq:1,sender:'user',kind:'message',text:'Which clients need my input this week?',created:now},
   {seq:2,sender:'piper',kind:'message',text:'**Just Alder.** Mia needs your feedback on the new proof by Thursday. Fieldwork and Orbit are on track.',created:now+50},
   {seq:3,sender:'piper',kind:'workspace_artifact',artifact_action:'created',workspace_artifact:artifact,text:artifact.title,created:now+55},
   {seq:4,sender:'user',kind:'message',text:run.prompt,created:run.created},
   {seq:5,sender:'user',kind:'message',text:next.prompt,created:next.created,delivery:[{bot_id:'piper',run_id:next.id,status:'queued',mode:'queue'}]}
  ];
  await p.route(origin+'/api/**',r=>{
   const name=new URL(r.request().url()).pathname,send=json=>r.fulfill({json});
   if(name==='/api/runs')return send([run,next]);
   if(name.startsWith('/api/runs/'))return send({run:name.endsWith('next')?next:run,events:[],approvals:[],attachments:[]});
   if(name==='/api/chats')return send([chat]);
   if(name==='/api/chats/'+chat.id)return send({chat,messages,page:{has_before:false,has_after:false}});
   if(name==='/api/activity')return send({piper:{run_id:run.id,status:'running',shape:'read',label:'Adding owners',started_at:run.created,server_time:now+300}});
   if(['/api/questions','/api/approvals','/api/user-tasks'].includes(name))return send([]);
   return r.continue();
  });
  await p.goto(origin);await p.locator('#content .in-chat-work').waitFor();
  await p.locator('#queued-messages .queued-text').waitFor();
  assert.equal(await p.evaluate(()=>KindredChatLayout.get()),'dock');
  await p.locator('#prompt').fill('Keep this draft');
  await p.evaluate(()=>window.kept=['#prompt','#content .in-chat-work','.queued-message','.chat-artifact .workspace-artifact'].map(s=>document.querySelector(s)));
  // A direct chat can be selected by bot alone, with no explicit chat object.
  await p.locator('.chat-portrait').first().evaluate(async face=>{
   const url=getComputedStyle(face).backgroundImage;
   if(!url.startsWith('url('))throw Error('Missing bot portrait');
   const image=new Image();image.src=url.slice(5,-2);await image.decode();
  });
  for(const width of [1020,390]){
   await p.setViewportSize({width,height:870});
   let baseline;
   for(const layout of ['dock','reader','thread']){
    await p.evaluate(view=>KindredChatLayout.set(view),layout);
    await p.waitForTimeout(450);
    const result=await p.evaluate(()=>{
     const q=s=>document.querySelector(s),box=e=>e.getBoundingClientRect(),css=e=>getComputedStyle(e);
     const content=q('#content'),self=q('[data-message="1"] .message-bubble'),bot=q('[data-message="2"] .message-bubble');
     const card=q('.chat-artifact .workspace-artifact'),col=box(q('[data-message="1"]')),reply=box(bot),composer=box(q('#composer'));
     return {
      retained:window.kept.every(n=>n?.isConnected),overflow:content.scrollWidth-content.clientWidth,
      bylines:[1,2].map(n=>!!q('[data-message="'+n+'"] .chat-byline').offsetHeight),
      accent:css(document.documentElement).getPropertyValue('--bot-accent').trim(),
      color:css(self).backgroundColor,rule:css(self).borderInlineStartWidth,
      sentOffset:box(self).left-col.left,sentEnd:col.right-box(self).right,replyOffset:reply.left-col.left,
      cardOffset:box(card).left-col.left,cardWidth:box(card).width,colWidth:col.width,cardHeight:box(card).height,
      draft:q('#prompt').textContent,queued:q('#queued-messages .queued-text').textContent,
      composer:[composer.width,composer.height,composer.bottom,box(q('#queued-messages')).height],
      jobClear:box(q('.in-chat-work')).bottom<=box(q('#queued-messages')).top+1,
      bubbleSize:parseFloat(css(bot).fontSize),image:getComputedStyle(card.querySelector('.workspace-artifact-link'),'::before').backgroundImage.startsWith('url(')
     };
    });
    if(out){fs.mkdirSync(out,{recursive:true});await p.screenshot({path:path.join(out,engine+'-'+layout+'-'+width+'.png')});}
    const note=layout+' '+width+' '+JSON.stringify(result);
    assert(result.retained&&result.image&&result.jobClear&&result.overflow<1,note);
    assert.equal(result.draft,'Keep this draft');assert.equal(result.queued,next.prompt);
    baseline??=result;assert.deepEqual(result.composer,baseline.composer,note);
    assert.deepEqual(result.bylines,[layout==='thread',layout!=='reader'],note);
    if(layout==='dock'){
     assert(result.sentOffset>1&&Math.abs(result.sentEnd)<1&&Math.abs(result.replyOffset)<1,note);
     assert.match(result.accent,/^#[a-f0-9]{6}$/i);
     assert.equal(result.color,'rgb('+result.accent.slice(1).match(/../g).map(c=>parseInt(c,16)).join(', ')+')',note);
     assert(result.cardWidth<=345&&result.cardHeight<100,note);
    }else{
     assert.equal(result.color,'rgba(0, 0, 0, 0)',note);
     assert(Math.abs(result.sentOffset-result.replyOffset)<1&&Math.abs(result.replyOffset-result.cardOffset)<1,note);
     if(layout==='reader'){
      assert(result.rule==='3px'&&result.replyOffset===0&&result.bubbleSize>baseline.bubbleSize,note);
      assert(result.cardHeight>=143&&Math.abs(result.cardWidth-result.colWidth)<1,note);
     }else assert(result.sentOffset>=37&&result.cardWidth<=450&&result.cardHeight<100,note);
    }
   }
  }
  // Exercise the actual long-job disclosure. Queue and job are different
  // surfaces and expanding a job must survive a layout change.
  const marker={seq:6,sender:'piper',created:now+170,run_id:run.id,task_title:'Update report'};
  const progress={mode:'summaries',phase:'commentary',run_id:run.id,group_id:'report',work_qualified:true,
    task_title:marker.task_title,marker,activity:{seconds:70,completed:2,last_at:now+280}};
  messages.push({...marker,kind:'task_progress',text:'',progress});
  for(let i=0;i<4;i++)messages.push({...marker,seq:7+i,created:now+175+10*i,kind:'assistant',text:'Checking section '+(i+1),progress});
  await p.reload();const job=p.locator('#content .task-gather'),details=job.locator('details').first();
  await job.waitFor();await job.locator('summary').first().click();
  await p.evaluate(()=>{document.documentElement.style.setProperty('--text-scale','1.5');document.documentElement.dataset.theme='light';});
  for(const layout of ['thread','dock','reader']){
   await p.evaluate(view=>KindredChatLayout.set(view),layout);await p.waitForTimeout(300);
   assert(await details.evaluate(n=>n.open));assert.equal(await p.locator('#content .task-commentary:visible').count(),4);
   assert.equal(await p.locator('#queued-messages .queued-text').innerText(),next.prompt);
   assert.equal(await p.locator('#composer-area .task-gather').count(),0);
   assert(await p.locator('#content').evaluate(n=>n.scrollWidth<=n.clientWidth+1),'large type stays inside '+layout);
   if(out)await p.screenshot({path:path.join(out,engine+'-job-'+layout+'.png')});
  }
  assert.deepEqual(errors,[]);console.log(engine+' chat layouts, draft, work, queue and artifact geometry passed');
 }finally{await browser.close();server.closeAllConnections();await new Promise(r=>server.close(r));}
})().catch(error=>{console.error(error);process.exitCode=1;server.close();});
