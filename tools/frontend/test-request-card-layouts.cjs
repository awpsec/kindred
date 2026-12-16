// Exercise mounted request cards across device layouts using synthetic data only.
const {server,token}=require('./fixtures/desktop.cjs');
const {chromium,webkit}=require(process.env.KINDRED_PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port,engine=process.env.WEBKIT?'webkit':'chromium';
 const browser=await ({chromium,webkit}[engine]).launch(),out=process.env.KINDRED_TEST_ARTIFACTS;
 try{
  const page=await browser.newPage({viewport:{width:1040,height:900},reducedMotion:'reduce'}),errors=[],writes=[];
  page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(t=>sessionStorage.setItem('kindred-token',t),token);
  const now=Math.floor(Date.now()/1000),chat={id:'dm-piper',name:'Piper',members:['piper']};
  const request={id:'verify',bot_id:'piper',chat_id:chat.id,run_id:'verify',status:'pending',created:now-30,title:'Confirm your sign-in',fields:[{kind:'code',name:'code',label:'Six-digit code'}]};
  const approval={id:'done',bot_id:'piper',run_id:'done',status:'approved',tool:'computer_click',args:{x:1,y:5},message_seq:1};
  const input={to:'mia@example.invalid',subject:'Re: Alder proof review',body:'Thursday at two works for us.'};
  const email={id:'draft',approval_id:'review',bot_id:'piper',connection:'Gmail',kind:'email',connector:'gmail',source:'Codex',tool:'send_email',title:input.subject,email_send:true,status:'pending',revision:1,account:'casey@example.invalid',input,email:Object.fromEntries(Object.entries(input).map(([key,text])=>[key,{key,text,editable:true}]))};
  const messages=[
   {seq:1,kind:'approval',sender:'piper',run_id:approval.run_id,text:'Click',created:now-90,approval},
   {seq:2,kind:'secret_request',sender:'piper',run_id:request.run_id,text:request.title,created:now-30,secret_request:request},
   {seq:3,kind:'connector_artifact',sender:'piper',run_id:'mail',created:now-20,text:email.title,connector_artifact:email}
  ];
  await page.route(origin+'/api/**',r=>{
   const name=new URL(r.request().url()).pathname,send=json=>r.fulfill({json});
   if(r.request().method()==='POST'&&/secret-requests|connector-artifacts|approvals/.test(name)){writes.push(name);return r.fulfill({status:409,json:{error:'Unexpected decision'}});}
   if(name==='/api/chats')return send([chat]);
   if(name==='/api/chats/'+chat.id)return send({chat,messages,page:{has_before:false,has_after:false}});
   if(name==='/api/runs'||name==='/api/approvals')return send([]);
   return r.continue();
  });
  await page.goto(origin);
  const entry=page.locator('[data-secret-request=verify] input'),draft=page.locator('[data-connector-artifact=draft]'),receipt=page.locator('[data-receipt-key="approval:done"]');
  await entry.fill('012');
  await draft.getByRole('button',{name:'Show full email'}).press('Enter');
  await draft.locator('.connector-artifact-content').waitFor();
  await receipt.locator('.decision-receipt-summary').press('Enter');
  for(const width of [1040,390,320]){
   await page.setViewportSize({width,height:900});
   for(const [layout,size] of [['dock',width>620?42:35],['thread',37],['reader',24]]){
    await page.evaluate(view=>KindredChatLayout.set(view),layout);
    for(const theme of ['dark','light']){
     await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
     const state=await page.evaluate(()=>{
      const request=document.querySelector('[data-secret-request=verify]'),draft=document.querySelector('[data-connector-artifact=draft]'),receipt=document.querySelector('[data-receipt-key="approval:done"]');
      const rect=n=>n.getBoundingClientRect(),logo=draft.querySelector('.connector-logo'),subject=draft.querySelector('.email-notice-title'),symbol=request.querySelector('.request-symbol');
      return {overflow:[request,draft,receipt].some(n=>n.scrollWidth>n.clientWidth+1),logo:rect(logo).width,symbol:rect(symbol).width,gap:rect(subject).left-rect(logo).right,
       draft:draft.querySelector('.email-review-toggle').getAttribute('aria-expanded')==='true'&&!draft.querySelector('.connector-artifact-content').hidden,receipt:receipt.querySelector('details').open,slots:request.querySelectorAll('.verification-code-slot').length};
     });
     assert.equal(state.overflow,false,layout+' fits at '+width);assert.equal(state.logo,size);assert.equal(state.symbol,size);
     assert(state.gap>=6&&state.gap<=14,layout+' heading aligns to its icon, gap '+state.gap);
     assert(state.draft&&state.receipt,'Open requests survive layout and theme changes');assert.equal(state.slots,6);assert.equal(await entry.inputValue(),'012');
    }
    if(out&&width===390){fs.mkdirSync(out,{recursive:true});await draft.screenshot({path:path.join(out,engine+'-request-'+layout+'.png')});}
   }
  }
  await draft.getByRole('button',{name:'Hide full email'}).press('Space');await draft.locator('.connector-artifact-content').waitFor({state:'hidden'});
  assert.equal(await draft.getByRole('button',{name:'Show full email'}).getAttribute('aria-expanded'),'false');
  await receipt.locator('.decision-receipt-summary').press('Space');assert.equal(await receipt.locator('.decision-receipt-summary').getAttribute('aria-expanded'),'false');
  assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);
  console.log(engine+' request layouts passed in 18 layout, width and theme combinations');
 }finally{await browser.close();server.closeAllConnections();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
