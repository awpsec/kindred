// A bot's secure entry card: masked fields, reveal, values posted only to the
// secure-entry endpoint, typing survives chat refreshes, and nothing is
// written to browser storage.
const {chromium,webkit}=require(process.env.KINDRED_PLAYWRIGHT_MODULE||'playwright');
const {server,token}=require('./fixtures/desktop.cjs');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
const engine=process.env.WEBKIT?'webkit':'chromium',out=process.env.KINDRED_TEST_ARTIFACTS||'/tmp/secure-entry';fs.mkdirSync(out,{recursive:true});
const browser=await(process.env.WEBKIT?webkit:chromium).launch({headless:true});try{
 const now=Math.floor(Date.now()/1000),chat={id:'dm-piper',name:'Piper',members:['piper']};
 const requests={
  login:{id:'login',run_id:'r1',bot_id:'piper',chat_id:chat.id,title:'Sign in to Fastmail',reason:'Your session expired while checking the invoices. I will type these into the sign-in page.',fields:[{name:'email',label:'Email',kind:'text'},{name:'password',label:'Password',kind:'password'}],status:'pending',created:now-20},
  code:{id:'code',run_id:'r1',bot_id:'piper',chat_id:chat.id,title:'Fastmail verification code',reason:'Fastmail sent a code to your phone ending 90.',fields:[{name:'code',label:'Verification digits',kind:'code'}],status:'pending',created:now-10},
  key:{id:'key',run_id:'r1',bot_id:'piper',chat_id:chat.id,title:'OpenWeather API key',reason:'For the forecast script. Used once as an environment variable.',url:'https://home.openweathermap.org/api_keys',fields:[{name:'api_key',label:'API key',kind:'api_key'}],status:'pending',created:now-5},
 };
 const posts=[];
 let hold,release;
 function holdPost(){hold=new Promise(resolve=>{release=()=>{hold=null;resolve();};});}
 const paste=(field,text)=>field.evaluate((input,text)=>{
   const e=new Event('paste',{bubbles:true,cancelable:true});
   Object.defineProperty(e,'clipboardData',{value:{getData:()=>text}});input.dispatchEvent(e);
 },text);
 const messages=()=>[{seq:1,sender:'user',kind:'message',text:'Check my invoices',created:now-60},
  ...Object.values(requests).map((r,i)=>({seq:2+i,sender:'piper',kind:'secret_request',text:r.title,run_id:'r1',created:r.created,secret_request:r}))];
 const p=await browser.newPage({viewport:{width:1100,height:1000}}),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.route(origin+'/app.js',r=>r.fulfill({contentType:'text/javascript',body:fs.readFileSync(path.resolve(__dirname,'../../ui/app.js'),'utf8')+'\nwindow.secureTest={refresh,clearPrivateEntries,privateDrafts};'}));
 await p.route(origin+'/api/**',async r=>{const q=new URL(r.request().url()).pathname;let data;
  if(q.startsWith('/api/secret-requests/')){const id=q.split('/').pop(),body=r.request().postDataJSON();posts.push({id,body});if(hold)await hold;requests[id].status=body.action==='decline'?'declined':'submitted';return r.fulfill({json:requests[id]});}
  if(q==='/api/chats')data=[chat];else if(q==='/api/chats/'+chat.id)data={chat,messages:messages()};else if(q==='/api/runs')data=[{id:'r1',bot_id:'piper',chat_id:chat.id,prompt:'Check my invoices',created:now-60,status:'awaiting_user',output:'',error:''}];else if(q.startsWith('/api/runs/'))data={run:{id:'r1',bot_id:'piper',chat_id:chat.id,status:'awaiting_user',created:now-60},events:[],attachments:[],approvals:[]};else if(q==='/api/activity')data={};else return r.continue();return r.fulfill({json:data});});
 await p.addInitScript(t=>sessionStorage.setItem('kindred-token',t),token);await p.goto(origin);
 const login=p.locator('[data-secret-request="login"]'),code=p.locator('[data-secret-request="code"]'),key=p.locator('[data-secret-request="key"]');
 await login.waitFor();
 const password=login.getByLabel('Password',{exact:true});
 assert.equal(await password.getAttribute('type'),'password','Secrets are masked');
 assert.equal(await login.getByText('Visible to Piper').count(),1,'Non-secret companion fields are labelled');
 assert.match(await login.locator('.secret-card-note').innerText(),/Private values stay out of chat/);
 assert.match(await code.locator('.secret-card-note').innerText(),/Your code stays out of chat/);
 assert(!/never the value|not saved anywhere/i.test(await login.innerText()));
 assert.equal(await key.getByRole('link',{name:'Open home.openweathermap.org'}).count(),1,'Setup link names its host');
 for(const theme of ['dark','light']){
  await p.evaluate(t=>document.documentElement.dataset.theme=t,theme);
  await p.locator('.message-group.secret-message').first().evaluate(n=>n.scrollIntoView({block:'start'}));
  await p.screenshot({path:path.join(out,`${engine}-cards-${theme}.png`)});
 }
 // Typing and focus survive a chat refresh.
 await login.getByLabel('Email',{exact:true}).fill('me@example.invalid');
 await password.fill('correct horse battery');
 await password.evaluate(input=>{input.setSelectionRange(1,5);input.dispatchEvent(new Event('select'));});
 requests.login.reason='Updated sign-in instructions';
 await p.evaluate(()=>secureTest.refresh(true));
 await login.getByText(requests.login.reason).waitFor();
 await p.waitForFunction(()=>document.activeElement?.name==='password');
 assert.deepEqual(await password.evaluate(input=>[input.selectionStart,input.selectionEnd]),[1,5]);
 assert.equal(await password.inputValue(),'correct horse battery','Refresh keeps what was typed');
 assert.equal(await p.evaluate(()=>document.activeElement?.name),'password','Refresh keeps focus in the field being typed');
 await login.getByRole('button',{name:'Show Password'}).click();
 assert.equal(await password.getAttribute('type'),'text','Reveal shows the value');
 assert.equal(await login.getByRole('button',{name:'Hide Password'}).getAttribute('title'),'Hide Password');
 await login.getByRole('button',{name:'Hide Password'}).click();
 await login.getByRole('button',{name:'Show Password'}).click();
 await p.evaluate(()=>{
   Object.defineProperty(document,'hidden',{configurable:true,value:true});
   document.dispatchEvent(new Event('visibilitychange'));delete document.hidden;
   document.dispatchEvent(new Event('visibilitychange'));
 });
 assert.equal(await password.getAttribute('type'),'password');
 // Code field uses one-time-code entry slots.
 const codeInput=code.getByLabel('Verification digits');assert.equal(await codeInput.getAttribute('autocomplete'),'one-time-code');
 assert.equal(await codeInput.getAttribute('inputmode'),'numeric');
 await codeInput.focus();await paste(codeInput,' 482-913 ');
 const digits=()=>code.locator('.verification-code-slot').evaluateAll(slots=>slots.map(n=>n.textContent).join(''));
 assert.equal(await digits(),'482913');assert.equal(await codeInput.inputValue(),'482913');
 await codeInput.blur();
 requests.code.reason='A code was sent to your phone.';
 await p.evaluate(()=>secureTest.refresh(true));await code.getByText(requests.code.reason).waitFor();
 assert.equal(await digits(),'482913','Pasted digits and slots survive a real remount without focus');
 await codeInput.selectText();await paste(codeInput,'12345678901234567');
 assert.equal(await digits(),'1234567890123456');assert.equal(await codeInput.inputValue(),await digits());
 await codeInput.fill('482913');
 await p.evaluate(t=>document.documentElement.dataset.theme=t,'dark');
 await login.screenshot({path:path.join(out,`${engine}-login-filled.png`)});
 // Send: only the secure endpoint receives the value, then the card collapses to a receipt.
 holdPost();
 await login.getByRole('button',{name:'Send securely'}).click();
 assert(await password.isDisabled());assert(await login.getByRole('button',{name:'Decline'}).isDisabled());
 assert(await login.getByRole('button',{name:'Show Password'}).isDisabled());
 release();
 await login.getByText('Sent securely',{exact:true}).waitFor();
 assert.deepEqual(posts[0],{id:'login',body:{action:'submit',values:{email:'me@example.invalid',password:'correct horse battery'}}});
 assert.equal(await login.locator('input').count(),0,'No inputs remain after sending');
 holdPost();
 const apiKey=key.getByLabel('API key',{exact:true});await apiKey.fill('disposable-fixture');
 await key.getByRole('button',{name:'Decline'}).click();
 assert.equal(await apiKey.inputValue(),'');assert(await apiKey.isDisabled());
 assert(await key.getByRole('button',{name:'Send securely'}).isDisabled());
 requests.key.reason='Rechecking request while declining.';
 await p.evaluate(()=>secureTest.refresh(true));await key.getByText(requests.key.reason).waitFor();
 assert(await apiKey.isDisabled(),'A remounted card stays locked while declining');
 release();await key.getByText('Declined').waitFor();
 assert.deepEqual(posts[1],{id:'key',body:{action:'decline'}});
 // Empty values are not sent.
 await code.getByLabel('Verification digits').fill('');await code.getByRole('button',{name:'Send securely'}).click();await p.waitForTimeout(150);
 assert.equal(posts.length,2,'Required fields block an empty send');
 await p.locator('.message-group.secret-message').first().evaluate(n=>n.scrollIntoView({block:'start'}));
 await p.screenshot({path:path.join(out,`${engine}-receipts-dark.png`)});
 const stored=await p.evaluate(()=>JSON.stringify({...localStorage})+JSON.stringify({...sessionStorage}));
 assert(!stored.includes('correct horse')&&!stored.includes('482913'),'Nothing typed is kept in browser storage');
 // Phone width.
 await p.setViewportSize({width:390,height:844});await p.evaluate(t=>document.documentElement.dataset.theme=t,'light');
 await code.scrollIntoViewIfNeeded();await p.screenshot({path:path.join(out,`${engine}-phone-light.png`)});
 const overflow=await p.evaluate(()=>[...document.querySelectorAll('.secret-card')].some(n=>n.getBoundingClientRect().right>innerWidth+1));
 assert.equal(overflow,false,'Cards fit a phone');
 // Session changes must discard mounted fields, display slots and in-memory drafts.
 await codeInput.fill('482913');
 await p.evaluate(()=>secureTest.clearPrivateEntries());
 assert.equal(await codeInput.inputValue(),'');assert.equal(await digits(),'');
 assert.equal(await p.evaluate(()=>secureTest.privateDrafts.size),0);
 await codeInput.fill('123');await code.getByRole('button',{name:'Send securely'}).click();
 assert.equal(posts.length,2,'Incomplete private codes stay local');
 await codeInput.fill('');await paste(codeInput,' 123 456 ');
 await code.getByRole('button',{name:'Send securely'}).click();
 await code.getByText('Sent securely',{exact:true}).waitFor();
 assert.deepEqual(posts[2],{id:'code',body:{action:'submit',values:{code:'123456'}}});
 assert.equal(await p.evaluate(()=>secureTest.privateDrafts.size),0);
 // Explicit six-digit requests use the same protected endpoint, without
 // requiring another click. Entering a code must never submit a second field.
 for(const [id,fields] of Object.entries({
  multi:[{name:'name',label:'Name',kind:'text'},{name:'code',label:'Six-digit code',kind:'code'}],
  typed:[{name:'code',label:'6-digit code',kind:'code'}],pasted:[{name:'code',label:'Six digits',kind:'code'}],autofill:[{name:'otp',label:'Enter 6‑digit code',kind:'code'}]
 })) requests[id]={...requests.code,id,fields,status:'pending',created:now};
 await p.evaluate(()=>secureTest.refresh(true));
 const field=id=>p.locator('[data-secret-request="'+id+'"] .verification-code-entry input');
 await field('multi').waitFor();
 await p.locator('[data-secret-request="multi"]').getByLabel('Name',{exact:true}).fill('User');
 await field('multi').fill('123456');
 await field('typed').fill('01234');
 assert.equal(posts.length,3);
 assert.equal(await field('typed').getAttribute('maxlength'),'6');
 assert.equal(await p.locator('[data-secret-request="typed"] .verification-code-slot').count(),6);
 holdPost();
 await field('typed').press('5');
 await p.waitForFunction(()=>document.querySelector('[data-secret-request="typed"] input').disabled);
 assert.equal(await field('typed').inputValue(),'');
 await field('typed').evaluate(input=>input.dispatchEvent(new Event('change')));
 release();
 await p.locator('[data-secret-request="typed"].is-resolved').waitFor();
 assert.deepEqual(posts.slice(3),[{id:'typed',body:{action:'submit',values:{code:'012345'}}}]);
 await paste(field('pasted'),'1234567');
 assert.equal(await field('pasted').inputValue(),'','Overlong paste never submits a truncated code');
 await paste(field('pasted'),' 123-456 ');
 await p.locator('[data-secret-request="pasted"].is-resolved').waitFor();
 assert.deepEqual(posts[4],{id:'pasted',body:{action:'submit',values:{code:'123456'}}});
 await field('autofill').evaluate(input=>{
  input.dispatchEvent(new CompositionEvent('compositionstart'));
  input.value='135790';input.dispatchEvent(new InputEvent('input',{isComposing:true}));
  input.dispatchEvent(new Event('change'));
 });
 assert.equal(await field('autofill').inputValue(),'135790');
 assert.equal(posts.length,5);
 await field('autofill').evaluate(input=>{
  input.dispatchEvent(new CompositionEvent('compositionend'));
  input.dispatchEvent(new InputEvent('input',{inputType:'insertReplacementText'}));
  input.dispatchEvent(new Event('change'));
 });
 await p.locator('[data-secret-request="autofill"].is-resolved').waitFor();
 assert.deepEqual(posts.slice(5),[{id:'autofill',body:{action:'submit',values:{otp:'135790'}}}]);
 assert.equal(await field('multi').inputValue(),'123456');
 await p.evaluate(()=>secureTest.clearPrivateEntries());
 assert.deepEqual(errors,[]);
 console.log(JSON.stringify({passed:true,engine,out}));
}finally{await browser.close();server.closeAllConnections();server.close();}})().catch(e=>{console.error(e);process.exit(1);});
