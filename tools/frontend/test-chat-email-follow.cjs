// A real conversation with a pending send attached to a collapsed long job.
// Only synthetic local requests. An approval is never proof of delivery.
const {chromium,webkit}=require(process.env.KINDRED_PLAYWRIGHT_MODULE||'playwright');
const {server,token}=require('./fixtures/desktop.cjs');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const app=fs.readFileSync(path.join(__dirname,'../../ui/app.js'),'utf8');
const engine=process.env.WEBKIT?'webkit':'chromium';
const frames=p=>p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
async function check(browser,origin,layout,width,theme){
 const page=await browser.newPage({viewport:{width,height:width<600?780:810},hasTouch:width<600});
 const errors=[],actions=[],now=Math.floor(Date.now()/1000),chat={id:'dm-piper',name:'Piper',members:['piper']};
 const run={id:'review',bot_id:'piper',chat_id:chat.id,status:'awaiting_approval',created:now-300,progress_started:now-300,task_title:'Prepare a project update',output:'',error:''};
 const progress={mode:'summaries',phase:'commentary',run_id:run.id,group_id:'job',work_qualified:true,task_title:run.task_title,activity:{actions:35,completed:35,failed:0,seconds:300,recent:[],timeline:[],phase:'thinking'},presentation:{mode:'compact',promoted:false}};
 const input={to:'casey@example.invalid',subject:'Project review for the design team',body:'Hi Casey,\n\n'+'The new design is ready for the next round of comments. '.repeat(70)};
 const card={id:'draft',run_id:run.id,bot_id:'piper',chat_id:chat.id,progress_message_seq:21,approval_id:'approval',connection:'Gmail',connector:'gmail',source:'Claude',tool:'send_email',title:input.subject,kind:'email',email_send:true,status:'pending',revision:1,input,
  email:Object.fromEntries(Object.entries(input).map(([key,text])=>[key,{key,text,editable:true}]))};
 const messages=Array.from({length:20},(_,i)=>({seq:i+1,sender:'piper',kind:'message',text:'Earlier status update. '.repeat(6),created:now-360+i}));
 messages.push({seq:21,sender:'piper',run_id:run.id,kind:'task_progress',progress,text:'',created:run.created},
  {seq:22,sender:'piper',run_id:run.id,kind:'connector_artifact',text:card.title,connector_artifact:card,created:now-5});
 const draft=page.locator('#content [data-connector-artifact=draft]'),content=draft.locator('.connector-artifact-content');
 const action=name=>draft.getByRole('button',{name,exact:true});
 const latest=async stage=>{
  await frames(page);
  const state=await page.evaluate(()=>{
   const area=document.querySelector('#content'),composer=document.querySelector('#composer-area');
   const last=area.querySelector('[data-message="23"]')||area.querySelector('[data-connector-artifact=draft]');
   return {gap:area.scrollHeight-area.scrollTop-area.clientHeight,clearance:composer.getBoundingClientRect().top-last.getBoundingClientRect().bottom};
  });
  assert(Math.abs(state.gap)<2&&state.clearance>=0,stage+' '+JSON.stringify(state));
 };
 const screenshot=async name=>{
  if(process.env.KINDRED_TEST_ARTIFACTS)await draft.screenshot({path:path.join(process.env.KINDRED_TEST_ARTIFACTS,[layout,width,theme,name].join('-')+'.png')});
 };
 try{
  page.setDefaultTimeout(6000);page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(t=>{
   sessionStorage.setItem('kindred-token',t);
   const interval=window.setInterval.bind(window);
   window.setInterval=(fn,ms,...args)=>ms===2500?0:interval(fn,ms,...args);
  },token);
  await page.route(origin+'/app.js',r=>r.fulfill({contentType:'text/javascript',body:app+'\nwindow.mailTest={refresh,chatScroll};'}));
  await page.route(origin+'/api/**',r=>{
   const name=new URL(r.request().url()).pathname,send=json=>r.fulfill({json});
   if(name==='/api/connector-artifacts/draft'){
    const payload=r.request().postDataJSON();actions.push(payload);
    if(payload.action==='changes')return r.fulfill({status:503,json:{error:'Please try again.'}});
    if(payload.action!=='approve')return r.fulfill({status:400,json:{error:'Unexpected action'}});
    card.status='approved';card.revision++;run.status='running';return send(card);
   }
   if(name==='/api/chats')return send([chat]);
   if(name==='/api/chats/'+chat.id)return send({chat,messages,page:{has_before:false,has_after:false}});
   if(name==='/api/runs')return send([run]);
   if(name==='/api/runs/review')return send({run,events:[],attachments:[],approvals:[]});
   if(name==='/api/approvals')return send([]);
   if(name==='/api/activity')return send({});
   return r.continue();
  });
  await page.goto(origin);await draft.waitFor();await page.locator('.task-gather').waitFor();
  await page.evaluate(({layout,theme})=>{KindredChatLayout.set(layout);document.documentElement.dataset.theme=theme;},{layout,theme});
  await page.evaluate(()=>document.fonts.ready);await frames(page);
  const feedback=draft.getByLabel('What would you like changed?'),request=action('Request changes');
  const discuss=async()=>{await action('More email options').click();await action('Chat about this').click();await feedback.waitFor();};
  await discuss();
  assert(await draft.locator('.email-notice-preview').isVisible());
  assert(await request.isDisabled());await feedback.fill('   ');assert(await request.isDisabled());
  const note='Keep the opening brief.';
  await feedback.fill(note);
  assert(await draft.locator('footer').isHidden());
  await action('Show full email').click();await content.waitFor();await frames(page);
  assert.equal(await feedback.inputValue(),note);
  // Scroll the mail itself without changing chat follow.
  await content.evaluate(n=>{n.scrollTop=100;n.dispatchEvent(new WheelEvent('wheel',{deltaY:-20,bubbles:true}));n.scrollTop-=20;});
  await frames(page);
  assert(await page.evaluate(()=>mailTest.chatScroll.follow),'Reading the email should not detach a following chat');
  await feedback.focus();await page.evaluate(()=>mailTest.refresh(true));
  assert.equal(await feedback.inputValue(),note);
  const dimensions=await draft.evaluate(n=>{
   const area=document.querySelector('#content'),form=n.querySelector('form'),bottom=document.querySelector('#composer-area').getBoundingClientRect().top;
   return {overflow:n.scrollWidth-n.clientWidth,formOverflow:form.scrollWidth-form.clientWidth,
    clearance:bottom-form.getBoundingClientRect().bottom,top:form.getBoundingClientRect().top-area.getBoundingClientRect().top,
    resize:getComputedStyle(form.querySelector('textarea')).resize};
  });
  assert(dimensions.overflow<=1&&dimensions.formOverflow<=1&&dimensions.clearance>=0&&dimensions.top>=0&&dimensions.resize==='none',JSON.stringify(dimensions));
  await screenshot('feedback');
  await request.click();await draft.locator('[role=alert]').waitFor();
  assert.equal(await feedback.inputValue(),note);
  assert.deepEqual(actions,[{action:'changes',revision:1,feedback:note}]);
  await feedback.press('Escape');await feedback.waitFor({state:'detached'});
  await frames(page);assert(await action('Send email').isEnabled());
  if(layout==='thread'){await action('Edit draft').click();await draft.locator('.email-editor-send').waitFor();}
  // Recreate the anchored review state even if this particular draft fitted.
  await page.locator('#content').evaluate(n=>{n.dispatchEvent(new WheelEvent('wheel',{deltaY:-36}));n.scrollTop-=36;});
  await frames(page);assert.equal(await page.evaluate(()=>mailTest.chatScroll.follow),false);
  await (layout==='thread'?draft.locator('.email-editor-send'):action('Send email')).click();
  await draft.getByText('Sending…',{exact:true}).waitFor();await latest('Approval');
  assert.equal(await draft.getByText('Email sent',{exact:true}).count(),0);
  assert.deepEqual(actions[1],{action:'approve',revision:1});assert.equal(actions.length,2);
  Object.assign(card,{status:'completed',delivery_state:'sent',revision:3});
  run.status='completed';run.output='That wraps up the update.';
  messages.push({seq:23,sender:'piper',run_id:run.id,text:run.output,kind:'result',created:now});
  await page.evaluate(()=>mailTest.refresh(true));
  await draft.getByText('Email sent',{exact:true}).waitFor();await page.locator('[data-message="23"]').waitFor();
  await latest('Delivery and next reply');
  assert.equal(await draft.count(),1);assert.equal(await page.locator('.task-connector-drawer .email-notice').count(),0);
  await screenshot('sent');
  Object.assign(card,{status:'failed',delivery_state:'unknown',revision:4});
  await page.evaluate(()=>mailTest.refresh(true));await draft.getByText(/Delivery unknown/).first().waitFor();
  assert.equal(await draft.getByText('Email sent',{exact:true}).count(),0);
  assert.deepEqual(errors,[]);
 }finally{await page.close();}
}
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await ({chromium,webkit}[engine]).launch();
 try{
  for(const layout of ['dock','reader','thread'])for(const [width,theme] of [[1160,'dark'],[390,'light']]){
   try{await check(browser,'http://127.0.0.1:'+server.address().port,layout,width,theme);console.log(engine,layout,width,theme,'passed');}
   catch(e){console.error(engine,layout,width,theme,e);process.exitCode=1;}
  }
 }finally{await browser.close();server.closeAllConnections();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
