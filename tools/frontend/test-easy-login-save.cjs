// On the owner's own device, saving a login takes a username and a password: the site is filled in,
// the vault makes its own passphrase, and later sign-ins need no unlock. Synthetic data only.
const {chromium,webkit}=require(process.env.KINDRED_PLAYWRIGHT_MODULE||'playwright');
const {server,token}=require('./fixtures/desktop.cjs');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const out=process.env.KINDRED_TEST_ARTIFACTS;if(out)fs.mkdirSync(out,{recursive:true});
(async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const origin='http://127.0.0.1:'+server.address().port,engine=process.env.WEBKIT?'webkit':'chromium';
  const browser=await(process.env.WEBKIT?webkit:chromium).launch();
  const now=Math.floor(Date.now()/1000),chat={id:'dm-piper',name:'Piper',members:['piper']};
  const run={id:'login-run',bot_id:'piper',chat_id:'dm-piper',status:'awaiting_user',output:'',prompt:'Upload the file.',created:now-10};
  const task={id:'web',created:now-5,outcome:'',bot_id:run.bot_id,run_id:run.id,status:'pending',title:'File share sign-in needs a hand',
    instructions:'Blocked on the email step (login.files.example, main tenant). I’m uploading agent.conf afterwards and will email person@mail.example nothing.',authentication:{method:'signin',service:'Files'}};
  const secret='synthetic-password-739',email='person@example.test',site='https://login.files.example';
  let record={scope:'5f5c0c9a-7dab-407d-88f9-ac68d9825319',revision:0,envelope:null},reason='identifier',seen='',inspectGate=null,decline=null;
  const logins=[],errors=[],leaks=[],vaultPosts=[];
  try{
    const context=await browser.newContext({viewport:{width:1000,height:860}}),page=await context.newPage();
    page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(t=>{localStorage.setItem('kindred-token',t);
      window.__copied=[];Object.defineProperty(navigator,'clipboard',{value:{writeText:async v=>{window.__copied.push(v);}}});},token);
    await page.route('**/api/**',async route=>{
      const request=route.request(),name=new URL(request.url()).pathname,send=json=>route.fulfill({json}),body=request.postData()||'';
      if(!name.endsWith('/login')&&[secret,email].some(v=>body.includes(v)))leaks.push(name);
      const kept=await page.evaluate(()=>Object.entries(localStorage).filter(([k])=>k.startsWith('kindred-vault-key:')).map(([,v])=>JSON.parse(v).key)).catch(()=>[]);
      if(kept.some(k=>body.includes(k)))leaks.push('key '+name);
      if(name==='/api/activity')return send({});if(name==='/api/chats')return send([chat]);
      if(name==='/api/status')return send({screen_bot_id:'piper',login_vault:true,login_check:true,takeover:false,vm_enabled:true,control_pauses:[]});
      if(name==='/api/runs')return send([run]);if(name==='/api/runs/login-run')return send({run,events:[],approvals:[]});
      if(name==='/api/user-tasks')return send([task]);
      if(name==='/api/chats/'+chat.id)return send({chat,messages:[{seq:1,sender:'user',kind:'message',text:run.prompt,created:now-8},{seq:2,sender:'piper',kind:'assistant',run_id:run.id,text:'I need help signing in.',created:now-7}],page:{has_before:false,has_after:false}});
      if(name==='/api/login-vault'){
        if(request.method()==='GET')return send(record);
        const {scope,revision,envelope}=request.postDataJSON();vaultPosts.push(body);
        assert.equal(revision,record.revision);record={scope,revision:revision+1,envelope};return send({scope,revision:revision+1});
      }
      if(name==='/api/user-tasks/web/login'){
        const payload=request.postDataJSON();
        if(payload.action==='check')return send(reason?{status:'unavailable',reason}:{status:'available'});
        if(payload.action==='inspect'){if(inspectGate)await inspectGate;return send(reason?{status:'unavailable',reason,...(seen?{origin:seen}:{})}:{origin:site,stamp:'a'.repeat(64),username:true});}
        logins.push(payload);if(decline){const reply=decline;decline=null;return send(reply);}return send({status:'ready',verified:false});
      }
      return route.continue();
    });
    const dialog=page.locator('.vault-dialog[open]'),card=page.locator('[data-message="human-task-web"]');
    const click=name=>dialog.getByRole('button',{name,exact:true}).click(),fill=(label,value)=>dialog.getByLabel(label,{exact:true}).fill(value);
    const website=()=>dialog.getByLabel('Website',{exact:true}).inputValue();
    const keys=()=>page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('kindred-vault-key:')).length);
    const shot=name=>out&&dialog.screenshot({path:path.join(out,engine+'-'+name+'.png')});
    const save=card.getByRole('button',{name:'Save login',exact:true}),sign=card.getByRole('button',{name:'Sign in',exact:true});
    await page.goto(origin);await save.click();
    // The one site the request names is there at once. Files and email addresses are not sites.
    await dialog.getByLabel('Website',{exact:true}).waitFor();assert.equal(await website(),site);
    assert.equal(await dialog.getByText(/^Only for/).count(),0,'the website is not repeated under its own field');
    assert.equal(await dialog.locator('input').count(),3,'Website, username and password only');
    await page.waitForFunction(()=>document.activeElement===[...document.querySelectorAll('.vault-dialog input')][1]);
    await shot('save-login');
    await fill('Username or email',email);await fill('Password',secret);await click('Save login');
    // The passphrase appears once, after the login is stored, and never leaves the device.
    const code=dialog.locator('.vault-recovery');await code.waitFor();const phrase=await code.textContent();
    assert.match(phrase,/^([a-z2-9]{4}-){5}[a-z2-9]{4}$/);assert.equal(record.revision,1);assert.equal(await keys(),1);
    assert(!vaultPosts.some(b=>[phrase,secret,email,site].some(v=>b.includes(v))));
    await shot('passphrase');await click('Copy passphrase');assert.deepEqual(await page.evaluate(()=>window.__copied),[phrase]);
    await click('Done');await dialog.waitFor({state:'detached'});assert.equal(logins.length,0,'Saving signs nothing in');
    // The page the bot's browser has open wins over the bot's words, unless the owner is already typing.
    seen='https://sso.files.example';await save.click();await page.waitForFunction(()=>document.querySelector('.vault-dialog input')?.value==='https://sso.files.example');
    assert.equal(await dialog.getByLabel('Vault passphrase',{exact:true}).count(),0,'Still unlocked here');
    await click('Cancel');await dialog.waitFor({state:'detached'});
    let release;inspectGate=new Promise(r=>release=r);await save.click();await fill('Website','https://typed.example');release();inspectGate=null;
    await page.waitForTimeout(300);assert.equal(await website(),'https://typed.example');await click('Cancel');await dialog.waitFor({state:'detached'});
    // A late answer never changes the site under a password that is already typed.
    inspectGate=new Promise(r=>release=r);await save.click();await fill('Password','half-typed');release();inspectGate=null;
    await page.waitForTimeout(300);assert.equal(await website(),site);await click('Cancel');await dialog.waitFor({state:'detached'});
    // After a restart, one click on Sign in uses the saved login.
    reason='';await page.reload();await sign.click();await dialog.waitFor({state:'detached'});
    assert.equal(logins.length,1);assert.deepEqual([logins[0].origin,logins[0].username,logins[0].password],[site,email,secret]);
    // A password the site declines can be corrected in place, on the password step it returned, and replaces the saved one.
    const correction='7b0b6f0e-2f0f-4d0c-9d0f-0a4a4b1f2c3d',before=record.revision;decline={status:'declined',correction,stamp:'b'.repeat(64),username:false};
    await sign.click();await dialog.getByRole('alert').getByText(/didn’t accept/).waitFor();
    assert.equal(await dialog.getByLabel('Username or email',{exact:true}).inputValue(),email);
    assert.equal(await dialog.getByLabel('Username or email',{exact:true}).evaluate(i=>i.readOnly),true);
    await fill('Password',secret+'-new');await click('Sign in & save');await dialog.waitFor({state:'detached'});
    assert.deepEqual([logins.at(-1).stamp,logins.at(-1).correction,logins.at(-1).username,logins.at(-1).vault],['b'.repeat(64),correction,email,undefined]);
    assert.equal(record.revision,before+1);await page.reload();await sign.click();await dialog.waitFor({state:'detached'});assert.equal(logins.at(-1).password,secret+'-new');
    // Locking this device asks for the passphrase again; the generated one opens the vault.
    await page.locator('#identity-button').click();await page.getByRole('menuitem',{name:'Settings',exact:true}).click();
    await page.getByRole('button',{name:'Connections',exact:true}).click();const settings=page.locator('.vault-settings');
    await settings.click();await dialog.getByText(email).waitFor();await click('Lock');await shot('lock');await click('Lock');await dialog.waitFor({state:'detached'});
    assert.equal(await keys(),0);
    await settings.click();await fill('Vault passphrase',phrase);await dialog.getByLabel('Keep unlocked on this device').uncheck();await click('Unlock');
    await dialog.getByText(email).waitFor();assert.equal(await keys(),0,'Staying unlocked is the owner’s choice');await click('Lock');await dialog.waitFor({state:'detached'});
    await settings.click();await fill('Vault passphrase',phrase);await click('Unlock');await dialog.getByText(email).waitFor();assert.equal(await keys(),1);
    // A new passphrase replaces the kept key, so this device stays open and others need the new one.
    const next='a much different phrase';await click('Change passphrase');await fill('New vault passphrase',next);await fill('Confirm vault passphrase',next);await click('Change passphrase');
    await dialog.getByText(email).waitFor();await page.keyboard.press('Escape');await dialog.waitFor({state:'detached'});
    await settings.click();await dialog.getByText(email).waitFor();await page.keyboard.press('Escape');await dialog.waitFor({state:'detached'});
    // A key from another vault version is dropped and the passphrase is asked for.
    await page.evaluate(()=>{const k=Object.keys(localStorage).find(k=>k.startsWith('kindred-vault-key:')),v=JSON.parse(localStorage[k]);v.key=btoa('x'.repeat(32));localStorage[k]=JSON.stringify(v);});
    await settings.click();await dialog.getByLabel('Vault passphrase',{exact:true}).waitFor();assert.equal(await keys(),0);
    assert.deepEqual(leaks,[]);assert.deepEqual(errors,[]);
    console.log(JSON.stringify({passed:true,engine,sitePrefilled:true,noPassphraseTyping:true,staysUnlocked:true,lockable:true}));
  }finally{await browser.close();server.closeAllConnections();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;server.closeAllConnections();server.close();});
