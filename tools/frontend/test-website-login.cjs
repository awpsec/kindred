// Exercise actual chat and settings views against a synthetic paused sign-in.
const {chromium,webkit}=require(process.env.KINDRED_PLAYWRIGHT_MODULE||'playwright');
const {server,token}=require('./fixtures/desktop.cjs');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
(async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const origin='http://127.0.0.1:'+server.address().port;
  const browser=await (process.env.WEBKIT?webkit:chromium).launch();
  const out=process.env.KINDRED_TEST_ARTIFACTS;
  const page=await browser.newPage({viewport:{width:1000,height:790}});
  const now=Math.floor(Date.now()/1000),chat={id:'dm-piper',name:'Piper',members:['piper']};
  const run={id:'login-run',bot_id:'piper',chat_id:'dm-piper',status:'awaiting_user',output:'',prompt:'Check the project.',created:now-10};
  const task={id:'web',created:now-5,outcome:'',bot_id:run.bot_id,run_id:run.id,status:'pending',title:'Sign in',instructions:'Sign in to open the project.',authentication:{method:'signin',service:'Example'}};
  const secret='synthetic-password-739',pass='A synthetic long vault phrase',email='person@example.test';
  let record={scope:'5f5c0c9a-7dab-407d-88f9-ac68d9825319',revision:0,envelope:null};
  let site='https://login.example.test',fail=false;
  const logins=[],errors=[],unexpected=[],controls=[];
  const stream=require('./fixtures/computer-stream.cjs').attachComputerStream(server);
  let loginCheck=false,reason='',checks=0,vaultReads=0,manual=false,completions=0,failSubmit=0;
  let inspections=0,inspectReasons=[];
  let checkGate,submitGate,step,submitStatus='ready',wantsUsername=true;
  const correction='574b88b3-e8db-4eb6-819c-1b67b11a00bd';
  try{
    page.setDefaultTimeout(30000);
    page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(t=>sessionStorage.setItem('kindred-token',t),token);
    await page.route('**/api/**',async route=>{
      const request=route.request(),name=new URL(request.url()).pathname,send=json=>route.fulfill({json});
      const body=request.postData()||'';
      if(body.includes(pass)||(!name.endsWith('/login')&&[secret,email].some(v=>body.includes(v))))unexpected.push(name);
      if(name==='/api/activity')return send({});
      if(name==='/api/bots'&&run.bot_id==='second-bot'){
        const [base]=await (await route.fetch()).json();
        return send([{...base,id:run.bot_id,name:'Second'}]);
      }
      if(name==='/api/chats')return send([chat]);
      if(name==='/api/status')return send({screen_bot_id:task.bot_id,login_vault:true,login_check:loginCheck,takeover:manual,vm_enabled:true,
        control_pauses:manual?[{control_id:'owned-control',bot_id:'piper',name:'Piper',reason:'manual'}]:[]});
      if(name==='/api/takeover'){controls.push(request.postDataJSON());manual=controls.at(-1).enabled;return send({ok:true});}
      if(name==='/api/computer/session')return send({ticket:stream.ticket('piper')});
      if(name==='/api/user-tasks/web/complete'){completions++;return send({status:'ready'});}
      if(name==='/api/runs')return send([run]);
      if(name==='/api/runs/login-run')return send({run,events:[],approvals:[]});
      if(name==='/api/user-tasks')return send([task]);
      if(name==='/api/chats/'+chat.id)return send({chat,messages:[
        {seq:1,sender:'user',kind:'message',text:run.prompt,created:now-8},
        {seq:2,sender:run.bot_id,kind:'assistant',run_id:run.id,text:'I need help signing in.',created:now-7}
      ],page:{has_before:false,has_after:false}});
      if(name==='/api/login-vault'){
        if(request.method()==='GET'){vaultReads++;return send(record);}
        const {scope,revision,envelope}=request.postDataJSON();
        assert.equal(scope,record.scope);assert.equal(revision,record.revision);
        record={scope,revision:revision+1,envelope};
        return send({scope,revision:revision+1});
      }
      if(name==='/api/user-tasks/'+task.id+'/login'){
        const payload=request.postDataJSON();
        if(payload.action==='check'){
          checks++;
          if(checkGate)await checkGate;
          assert.deepEqual(payload,{bot_id:task.bot_id,run_id:'login-run',action:'check'});
          return send(reason?{status:'unavailable',reason}:{status:'available'});
        }
        if(payload.action==='inspect'){
          inspections++;
          const blocked=inspectReasons.shift()||reason;
          if(blocked)return send({status:'unavailable',reason:blocked});
          if(fail)return route.fulfill({status:400,json:{error:'Unsupported'}});
          return send({origin:site,stamp:'a'.repeat(64),username:wantsUsername,step});
        }
        logins.push(payload);
        if(failSubmit)return route.fulfill({status:failSubmit,json:{error:'server details'}});
        if(submitGate)await submitGate;
        return send({status:submitStatus,verified:step==='docmost'&&submitStatus==='ready',
          correction:site==='https://next.example.test'&&submitStatus==='declined'?correction:undefined});
      }
      return route.continue();
    });
    const dialog=page.locator('.vault-dialog[open]'),sign=page.locator('[data-message="human-task-web"]').getByRole('button',{name:'Sign in',exact:true});
    const click=name=>dialog.getByRole('button',{name,exact:true}).click();
    const fill=(label,value)=>dialog.getByLabel(label,{exact:true}).fill(value);
    async function fit(label){
      for(const [theme,width] of [['dark',1000],['light',320]]){
        await page.setViewportSize({width,height:720});
        await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
        assert(await dialog.evaluate(d=>d.scrollWidth<=d.clientWidth+1&&d.getBoundingClientRect().right<=innerWidth+1),label);
        if(label==='save-only')assert(await dialog.evaluate(d=>{
          const action=d.querySelector('button[type=submit]').getBoundingClientRect();
          return action.bottom<=d.getBoundingClientRect().bottom&&action.top>=d.getBoundingClientRect().top;
        }),'Save login should stay visible while filling in the form');
        if(out)await dialog.screenshot({path:path.join(out,label+'-'+theme+'.png')});
      }
      await page.setViewportSize({width:1000,height:790});
    }
    await page.goto(origin);await sign.click();
    await dialog.getByText(site,{exact:true}).waitFor();
    await fit('first-login');
    await fill('Username or email',email);await fill('Password',secret);
    await dialog.getByRole('checkbox').check();
    await fill('New vault passphrase',pass);await fill('Confirm vault passphrase','different');
    await click('Sign in & save');await dialog.getByRole('alert').getByText(/don’t match/).waitFor();
    assert.equal(record.revision,0);assert.equal(logins.length,0);
    await fill('New vault passphrase',secret);await fill('Confirm vault passphrase',secret);await click('Sign in & save');
    await dialog.getByRole('alert').getByText(/different from the website/).waitFor();
    assert.equal(record.revision,0);assert.equal(logins.length,0);
    await fill('New vault passphrase',pass);await fill('Confirm vault passphrase',pass);await click('Sign in & save');
    await dialog.getByText('Did sign-in work?').waitFor();
    assert.equal(record.revision,0,'Submission is not proof of a successful login');
    await click('Yes, save login');await dialog.waitFor({state:'detached'});
    assert.equal(record.revision,1);assert.equal(logins.length,1);
    assert.deepEqual(logins[0],{action:'submit',run_id:run.id,bot_id:run.bot_id,origin:site,stamp:'a'.repeat(64),
      username:email,password:secret});
    assert(![pass,email,site,secret].some(value=>JSON.stringify(record).includes(value)));
    await page.reload();await sign.click();await fill('Vault passphrase','wrong');await click('Unlock & sign in');
    await dialog.getByRole('alert').getByText(/Couldn’t unlock/).waitFor();assert.equal(logins.length,1);
    await fill('Vault passphrase',pass);await click('Unlock & sign in');
    await dialog.waitFor({state:'detached'});assert.equal(logins.length,2);
    assert(!await page.evaluate(s=>[...document.querySelectorAll('input')].some(i=>i.value===s),secret));
    assert.deepEqual(logins[1],{...logins[0],vault:{scope:record.scope,revision:1}});assert.equal(record.revision,1);
    site='https://other.example.test';
    await sign.click();await fill('Vault passphrase',pass);await click('Unlock & sign in');
    await dialog.getByText(/No saved login matches/).waitFor();
    await dialog.getByLabel(/Save for all bots/).uncheck();
    assert.equal(await dialog.getByText(email).count(),0);
    await fill('Username or email',email);await fill('Password',secret);await click('Sign in');
    await dialog.waitFor({state:'detached'});
    assert.equal(record.revision,1);assert.equal(logins.length,3);assert(!logins[2].vault);
    fail=true;await sign.click();await dialog.getByRole('button',{name:'Take over'}).waitFor();
    assert.equal(await dialog.locator('input').count(),0);
    await page.keyboard.press('Escape');
    await page.locator('#identity-button').click();
    await page.getByRole('menuitem',{name:'Settings',exact:true}).click();
    await page.getByRole('button',{name:'Connections',exact:true}).click();
    const settings=page.locator('.vault-settings');
    await settings.click();await fill('Vault passphrase',pass);await click('Unlock');
    await dialog.getByText(/person@example.test/).waitFor();await fit('manager');
    await click('Add login');await fill('Website','http://test.example.test');
    await fill('Username or email','other@example.test');await fill('Password',secret);
    await click('Save login');await dialog.getByRole('alert').getByText(/exact HTTPS/).waitFor();
    await fill('Website','test.example.test/sign-in?next=https://other.example.test/');
    await dialog.getByText('Only for https://test.example.test',{exact:true}).waitFor();
    await click('Save login');
    await dialog.getByText(/other@example.test/).waitFor();
    await dialog.getByRole('button',{name:/Edit other/}).click();
    assert.equal(await dialog.getByLabel('New password').inputValue(),'');
    await fill('Username or email','updated@example.test');await click('Save changes');
    await dialog.getByRole('button',{name:/Delete updated/}).click();
    await click('Delete login');await click('Change passphrase');
    await fill('New vault passphrase',pass+'!');await fill('Confirm vault passphrase',pass+'!');await click('Change passphrase');
    await click('Lock');await dialog.waitFor({state:'detached'});
    await settings.click();await fill('Vault passphrase',pass+'!');await click('Unlock');
    await dialog.getByText(/person@example.test/).waitFor();
    assert.equal(record.revision,5);
    await click('Lock');
    await settings.click();await click('Forgot passphrase?');await fill('Type DELETE to confirm','DELETE');
    await click('Delete all logins');await dialog.waitFor({state:'detached'});
    assert.equal(record.envelope,null);assert.equal(record.revision,6);
    await settings.click();await fill('New vault passphrase',pass);
    await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')));
    await dialog.waitFor({state:'detached'});
    await page.keyboard.press('Escape');
    await dialog.waitFor({state:'detached'});
    // A live card checks eligibility once without opening the desktop, unlocking
    // the vault or displaying guest text. An explicit retry inspects afresh.
    fail=false;loginCheck=true;reason='identifier';
    const card=page.locator('[data-message="human-task-web"]');
    const checksBefore=checks,readsBefore=vaultReads;
    await page.reload();
    const retry=card.getByRole('button',{name:'Check again'});
    await retry.waitFor();
    assert.equal(await sign.count(),0);
    assert.equal(await card.getByText(/email field starts a sign-in/).count(),1);
    assert.equal(await page.locator('#computer-panel').isVisible(),false);
    assert.equal(await card.locator('.notice-primary').innerText(),'Take over');
    assert.equal(checks,checksBefore+1);
    assert.equal(vaultReads,readsBefore);
    await retry.click();
    await dialog.getByText('Check the sign-in page',{exact:true}).waitFor();
    assert.equal(await dialog.locator('input').count(),0);
    await fit('identifier');
    for(const [code,title] of [
      ['verification','Verification step'],['not_focused','Focus the sign-in page'],
      ['no_password','No password field'],['browser_unavailable','Browser unavailable'],
      ['unsupported','Manual sign-in needed'],['unknown-private-guest-text','Couldn’t check the page']
    ]){
      reason=code;
      await click('Check again');
      await dialog.getByText(title,{exact:true}).waitFor();
      if(code==='verification')assert.equal(await dialog.getByRole('button',{name:'Save login'}).count(),0);
      assert.equal(await dialog.locator('input').count(),0);
      assert(!(await dialog.innerText()).includes('private-guest-text'));
    }
    assert.equal(vaultReads,readsBefore);
    assert.equal(checks,checksBefore+1,'Ordinary refreshes must not repeatedly inspect the bot’s browser');
    reason='';
    await click('Check again');await dialog.getByLabel('Password',{exact:true}).waitFor();
    assert.equal(vaultReads,readsBefore+1);
    assert.equal(logins.length,3,'Check again must never submit a login');
    await click('Cancel');await dialog.waitFor({state:'detached'});
    await sign.waitFor();
    await page.reload();await sign.waitFor();
    assert.equal(checks,checksBefore+2,'A new visible card checks eligibility again');
    reason='identifier';
    let finish;
    checkGate=new Promise(resolve=>{finish=resolve;});
    await page.reload();await card.getByText('Checking sign-in…',{exact:true}).waitFor();
    for(let i=0;checks<checksBefore+3&&i<50;i++)await page.waitForTimeout(50);
    assert.equal(checks,checksBefore+3);
    await card.getByRole('button',{name:'Take over',exact:true}).click();
    assert.deepEqual(controls,[],'Takeover waits for the read lease');
    finish();checkGate=null;
    const toolbar=page.locator('#sign-in-subtask');
    await toolbar.waitFor();
    reason='';
    await toolbar.click();
    await dialog.getByLabel('Password',{exact:true}).waitFor();
    assert.deepEqual(controls.map(c=>c.enabled),[true,false]);
    assert.deepEqual(controls[1],{enabled:false,bot_id:'piper',control_id:'owned-control'});
    assert.equal(completions,0,'Checking the password page must leave the bot paused');
    await fill('Username or email',email);await fill('Password',secret);
    failSubmit=412;await click('Sign in');
    await dialog.getByText('Page changed',{exact:true}).waitFor();
    assert.equal(logins.length,4);
    await click('Check again');
    await fill('Username or email',email);await fill('Password',secret);
    assert.equal(logins.length,4,'A fresh check must require new approval');
    failSubmit=409;await click('Sign in');
    await dialog.getByText(/couldn’t confirm submission/).waitFor();
    assert.equal(logins.length,5);
    assert.equal(await dialog.getByRole('button',{name:'Check again'}).count(),0);
    assert.equal(await dialog.locator('input').count(),0);
    await click('Close');await dialog.waitFor({state:'detached'});
    await card.getByText(/already tried/).waitFor();assert.equal(await sign.count(),0);
    reason='attempted';await page.reload();
    await card.getByText(/already tried/).waitFor();assert.equal(await sign.count(),0);
    assert.equal(await retry.count(),0);assert.equal(logins.length,5);
    assert.equal(completions,0);
    // Both verified sign-in flows present a single private form. The
    // identifier case must never require opening the computer for the email.
    reason='';failSubmit=0;step='identifier';await page.reload();await sign.click();
    await dialog.getByText(/checks the website again/).waitFor();
    await fill('Username or email',email);await fill('Password',secret);await click('Sign in');
    await dialog.waitFor({state:'detached'});
    assert.equal(controls.length,2);assert.equal(logins.length,6);
    assert(!logins.at(-1).vault);assert.equal(record.envelope,null);
    step='docmost';await sign.click();
    await dialog.getByText('Sign in to Docmost',{exact:true}).waitFor();
    await fit('docmost');
    await fill('Email',email);await fill('Password',secret);
    await dialog.getByRole('checkbox').check();
    await fill('New vault passphrase',pass);await fill('Confirm vault passphrase',pass);
    await click('Sign in & save');await dialog.waitFor({state:'detached'});
    assert.equal(logins.length,7);assert(!logins.at(-1).vault);assert.equal(record.revision,7);
    assert(![email,secret,pass].some(v=>JSON.stringify(record).includes(v)));
    for(const [status,title] of [['verification','Verification required'],['declined','Sign-in declined']]){
      submitStatus=status;
      await page.reload();await sign.click();await dialog.getByText('Unlock saved logins',{exact:true}).waitFor();
      await fill('Vault passphrase',pass);await click('Unlock & sign in');await dialog.getByText(title,{exact:true}).waitFor();
      assert.equal(await dialog.getByRole('button',{name:'Check again'}).count(),0);
      await click('Close');await dialog.waitFor({state:'detached'});
    }
    assert.equal(controls.length,2);assert.equal(completions,0);
    // A password-only page cannot identify which saved account it belongs to.
    step=undefined;wantsUsername=false;submitStatus='ready';
    await page.reload();await sign.click();await fill('Vault passphrase',pass);await click('Unlock & sign in');
    await dialog.getByText(/only asks for a password/).waitFor();
    assert.equal(await dialog.getByRole('radio').count(),0);
    assert.equal(await dialog.getByText(email).count(),0);
    await click('Close');await dialog.waitFor({state:'detached'});
    // The visible card may recover from a slow initial render by itself.
    const saveOnly=card.getByRole('button',{name:'Save login',exact:true});
    const previousChecks=checks,previousReads=vaultReads,previousLogins=logins.length;
    wantsUsername=true;reason='loading';await page.reload();await saveOnly.waitFor();
    reason='';await sign.waitFor();
    assert.equal(checks,previousChecks+2);assert.equal(vaultReads,previousReads);
    assert.equal(logins.length,previousLogins);
    // The card saw a sign-in form, but the computer was momentarily
    // unavailable when its owner clicked. Recover inside the same dialog.
    const beforeInspection=inspections;
    inspectReasons=['busy'];
    await sign.click();
    await dialog.getByText('Checking the sign-in page once more…').waitFor();
    assert.equal(vaultReads,previousReads);
    await dialog.getByLabel('Vault passphrase',{exact:true}).waitFor();
    assert.equal(inspections,beforeInspection+2);assert.equal(vaultReads,previousReads+1);
    assert.equal(logins.length,previousLogins);assert.equal(controls.length,2);
    await click('Close');await dialog.waitFor({state:'detached'});
    // Closing during the delay cancels that recheck, even if a new
    // sign-in dialog for the same task opens immediately.
    inspectReasons=['loading','navigation','not_focused'];
    await sign.click();await dialog.getByText('Checking the sign-in page once more…').waitFor();
    await click('Close');await dialog.waitFor({state:'detached'});
    await sign.click();await dialog.getByText('Focus the sign-in page',{exact:true}).waitFor();
    assert.equal(await dialog.locator('.notice-primary').innerText(),'Check again');
    assert.equal(inspections,beforeInspection+5);assert.equal(vaultReads,previousReads+1);
    assert.equal(await dialog.locator('input').count(),0);
    await click('Close');await dialog.waitFor({state:'detached'});
    assert.equal(await card.locator('.notice-primary').innerText(),'Check again');
    await retry.click();await dialog.getByLabel('Vault passphrase',{exact:true}).waitFor();
    assert.equal(inspections,beforeInspection+6);assert.equal(vaultReads,previousReads+2);
    await click('Close');await dialog.waitFor({state:'detached'});
    assert.equal(logins.length,previousLogins);assert.equal(controls.length,2);assert.equal(completions,0);
    // An unsupported sign-in may still be saved privately. The entire add
    // flow, across both card and dialog, must never contact the website.
    reason='unsupported';record={...record,revision:record.revision+1,envelope:null};
    await page.reload();await saveOnly.click();
    site='https://vault.example.test:8040';
    await fill('Website','https://person@vault.example.test');
    await fill('Username or email',email);await fill('Password',secret);
    await fill('New vault passphrase',pass);await fill('Confirm vault passphrase',pass);
    await click('Save login');await dialog.getByRole('alert').getByText(/exact HTTPS/).waitFor();
    assert.equal(record.revision,8);
    await fill('Website',site+'/login?redirect=private#tab');
    await dialog.getByText('Only for '+site,{exact:true}).waitFor();
    await dialog.getByLabel('Website',{exact:true}).blur();
    assert.equal(await dialog.getByLabel('Website',{exact:true}).inputValue(),site);
    assert.equal(await dialog.locator('.vault-feedback').textContent(),'');
    await fit('save-only');
    await click('Save login');await dialog.waitFor({state:'detached'});
    assert.equal(record.revision,9);
    assert(![email,secret,pass,site,'redirect=private'].some(v=>JSON.stringify(record).includes(v)));
    await retry.click();await click('Save login');await fill('Vault passphrase',pass);await click('Unlock');
    await dialog.getByLabel('Website',{exact:true}).waitFor();
    await click('Cancel');await dialog.waitFor({state:'detached'});
    assert.equal(controls.length,2);assert.equal(completions,0);
    assert.equal(logins.length,previousLogins);assert.equal(record.revision,9);
    // Only an explicit approval for the correct site can use the new entry.
    reason='';await page.reload();await sign.click();await fill('Vault passphrase',pass);await click('Unlock & sign in');
    await dialog.waitFor({state:'detached'});
    assert.equal(logins.length,previousLogins+1);
    assert.deepEqual(logins.at(-1),{...logins[0],origin:site,vault:{scope:record.scope,revision:9}});
    // A rejected password is never committed. Only an explicit correction
    // can try the same document again, even after a concurrent refresh.
    site='https://next.example.test';step='docmost';submitStatus='declined';
    await page.reload();await sign.click();await click('Enter manually');
    await fill('Email',email);await fill('Password',secret);await dialog.getByRole('checkbox').check();
    let release;
    submitGate=new Promise(resolve=>{release=resolve;});
    await fill('Vault passphrase',pass);await click('Sign in & save');
    await dialog.locator('.vault-signing').waitFor();
    assert.equal(record.revision,9);assert.equal(await dialog.locator('input').count(),0);
    release();submitGate=null;
    await dialog.getByRole('alert').getByText(/didn’t accept/).waitFor();
    assert.equal(record.revision,9);assert.equal(logins.length,previousLogins+2);
    assert.equal(await dialog.getByLabel('Email',{exact:true}).inputValue(),email);
    assert.equal(await dialog.getByLabel('Password',{exact:true}).inputValue(),'');
    await fit('declined');
    submitStatus='ready';
    await fill('Password',secret+'2');await dialog.getByLabel('Password',{exact:true}).press('Enter');
    await dialog.waitFor({state:'detached'});
    assert.equal(logins.at(-1).correction,correction);
    assert.equal(record.revision,10);assert.equal(logins.length,previousLogins+3);
    await page.reload();await sign.click();await fill('Vault passphrase',pass);await click('Unlock & sign in');
    await dialog.waitFor({state:'detached'});
    assert.equal(logins.at(-1).password,secret+'2');assert.deepEqual(logins.at(-1).vault,{scope:record.scope,revision:10});
    // Only a fresh visible handoff on the authorized site can reuse the
    // temporary grant. A normal refresh of the original task is inert.
    await sign.click();await fill('Vault passphrase',pass);
    await dialog.getByLabel(/Allow Piper/).check();await click('Unlock & sign in');
    await dialog.waitFor({state:'detached'});const grantedCount=logins.length;
    const automatic=page.waitForResponse(r=>r.url().endsWith('/user-tasks/web-next/login')&&r.request().postDataJSON()?.action==='submit');
    task.id='web-next';await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
    await automatic;await dialog.waitFor({state:'detached'});
    assert.equal(logins.length,grantedCount+1);
    assert.equal(logins.at(-1).vault.revision,10);
    task.id='web';
    task.bot_id=run.bot_id='second-bot';run.chat_id=chat.id='dm-second-bot';chat.members=[task.bot_id];
    await page.reload();
    await sign.click();await fill('Vault passphrase',pass);await click('Unlock & sign in');
    await dialog.waitFor({state:'detached'});
    assert.equal(logins.at(-1).bot_id,'second-bot');assert.equal(logins.at(-1).password,secret+'2');
    task.bot_id=run.bot_id='piper';run.chat_id=chat.id='dm-piper';chat.members=[task.bot_id];await page.reload();
    // Two entries on the same origin require a deliberate selection.
    await sign.click();await click('Enter manually');
    await fill('Email','second@example.test');await fill('Password',secret+'3');
    await dialog.getByRole('checkbox').check();await fill('Vault passphrase',pass);await click('Sign in & save');
    await dialog.waitFor({state:'detached'});const beforeChoice=logins.length;
    await sign.click();await fill('Vault passphrase',pass);await click('Unlock & sign in');
    await dialog.getByText('Choose an account').waitFor();await fit('choose-login');
    assert.equal(logins.length,beforeChoice);assert.equal(await dialog.locator('.vault-choice').count(),2);
    await click('second@example.test');await dialog.waitFor({state:'detached'});
    assert.equal(logins.at(-1).password,secret+'3');assert.equal(logins.length,beforeChoice+1);
    assert.equal(controls.length,2);assert.equal(completions,0);
    assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
    const saved=await page.evaluate(()=>JSON.stringify([localStorage,sessionStorage,document.body.textContent]));
    for(const value of [pass,email,secret])assert(!saved.includes(value));
    console.log('Website sign-in, encrypted save and reuse, origin filtering, one-time entry, fallback, login management and lock passed.');
  }catch(e){
    console.error(errors);
    throw e;
  }finally{await browser.close();stream.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
