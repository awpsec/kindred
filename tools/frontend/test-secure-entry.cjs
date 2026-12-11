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
  code:{id:'code',run_id:'r1',bot_id:'piper',chat_id:chat.id,title:'Fastmail verification code',reason:'Fastmail sent a code to your phone ending 90.',fields:[{name:'code',label:'6-digit code',kind:'code'}],status:'pending',created:now-10},
  key:{id:'key',run_id:'r1',bot_id:'piper',chat_id:chat.id,title:'OpenWeather API key',reason:'For the forecast script. Used once as an environment variable.',url:'https://home.openweathermap.org/api_keys',fields:[{name:'api_key',label:'API key',kind:'api_key'}],status:'pending',created:now-5},
 };
 const posts=[];
 const messages=()=>[{seq:1,sender:'user',kind:'message',text:'Check my invoices',created:now-60},
  ...Object.values(requests).map((r,i)=>({seq:2+i,sender:'piper',kind:'secret_request',text:r.title,run_id:'r1',created:r.created,secret_request:r}))];
 const p=await browser.newPage({viewport:{width:1100,height:1000}}),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.route(origin+'/app.js',r=>r.fulfill({contentType:'text/javascript',body:fs.readFileSync(path.resolve(__dirname,'../../ui/app.js'),'utf8')+'\nwindow.secureTest={refresh};'}));
 await p.route(origin+'/api/**',r=>{const q=new URL(r.request().url()).pathname;let data;
  if(q.startsWith('/api/secret-requests/')){const id=q.split('/').pop(),body=r.request().postDataJSON();posts.push({id,body});requests[id].status=body.action==='decline'?'declined':'submitted';return r.fulfill({json:requests[id]});}
  if(q==='/api/chats')data=[chat];else if(q==='/api/chats/'+chat.id)data={chat,messages:messages()};else if(q==='/api/runs')data=[{id:'r1',bot_id:'piper',chat_id:chat.id,prompt:'Check my invoices',created:now-60,status:'awaiting_user',output:'',error:''}];else if(q.startsWith('/api/runs/'))data={run:{id:'r1',bot_id:'piper',chat_id:chat.id,status:'awaiting_user',created:now-60},events:[],attachments:[],approvals:[]};else if(q==='/api/activity')data={};else return r.continue();return r.fulfill({json:data});});
 await p.addInitScript(t=>sessionStorage.setItem('kindred-token',t),token);await p.goto(origin);
 const login=p.locator('[data-secret-request="login"]'),code=p.locator('[data-secret-request="code"]'),key=p.locator('[data-secret-request="key"]');
 await login.waitFor();
 const password=login.getByLabel('Password',{exact:true});
 assert.equal(await password.getAttribute('type'),'password','Secrets are masked');
 assert.equal(await login.getByText('Visible to Piper').count(),1,'Non-secret companion fields are labelled');
 assert.equal(await key.getByRole('link',{name:'Open home.openweathermap.org'}).count(),1,'Setup link names its host');
 for(const theme of ['dark','light']){
  await p.evaluate(t=>document.documentElement.dataset.theme=t,theme);
  await p.locator('.message-group.secret-message').first().evaluate(n=>n.scrollIntoView({block:'start'}));
  await p.screenshot({path:path.join(out,`${engine}-cards-${theme}.png`)});
 }
 // Typing and focus survive a chat refresh.
 await login.getByLabel('Email',{exact:true}).fill('me@example.invalid');
 await password.fill('correct horse battery');
 await p.evaluate(()=>secureTest.refresh(true));await p.waitForTimeout(200);
 assert.equal(await password.inputValue(),'correct horse battery','Refresh keeps what was typed');
 assert.equal(await p.evaluate(()=>document.activeElement?.name),'password','Refresh keeps focus in the field being typed');
 await login.getByRole('button',{name:'Show Password'}).click();
 assert.equal(await password.getAttribute('type'),'text','Reveal shows the value');
 await login.getByRole('button',{name:'Hide Password'}).click();
 assert.equal(await password.getAttribute('type'),'password');
 // Code field uses one-time-code entry slots.
 const codeInput=code.getByLabel('6-digit code');assert.equal(await codeInput.getAttribute('autocomplete'),'one-time-code');
 await codeInput.fill('482913');assert.equal(await code.locator('.verification-code-slot').first().textContent(),'4');
 await p.evaluate(t=>document.documentElement.dataset.theme=t,'dark');
 await login.screenshot({path:path.join(out,`${engine}-login-filled.png`)});
 // Send: only the secure endpoint receives the value, then the card collapses to a receipt.
 await login.getByRole('button',{name:'Send securely'}).click();
 await login.getByText('Sent securely · not saved').waitFor();
 assert.deepEqual(posts[0],{id:'login',body:{action:'submit',values:{email:'me@example.invalid',password:'correct horse battery'}}});
 assert.equal(await login.locator('input').count(),0,'No inputs remain after sending');
 await key.getByRole('button',{name:'Decline'}).click();await key.getByText('Declined').waitFor();
 assert.deepEqual(posts[1],{id:'key',body:{action:'decline'}});
 // Empty values are not sent.
 await code.getByLabel('6-digit code').fill('');await code.getByRole('button',{name:'Send securely'}).click();await p.waitForTimeout(150);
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
 assert.deepEqual(errors,[]);
 console.log(JSON.stringify({passed:true,engine,out}));
}finally{await browser.close();server.closeAllConnections();server.close();}})().catch(e=>{console.error(e);process.exit(1);});
