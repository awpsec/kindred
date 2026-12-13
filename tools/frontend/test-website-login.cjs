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
  const logins=[],errors=[],unexpected=[];
  try{
    page.setDefaultTimeout(18000);
    page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(t=>sessionStorage.setItem('kindred-token',t),token);
    await page.route('**/api/**',async route=>{
      const request=route.request(),name=new URL(request.url()).pathname,send=json=>route.fulfill({json});
      const body=request.postData()||'';
      if(body.includes(pass)||(!name.endsWith('/login')&&[secret,email].some(v=>body.includes(v))))unexpected.push(name);
      if(name==='/api/activity')return send({});
      if(name==='/api/status')return send({screen_bot_id:'piper',login_vault:true,takeover:false,vm_enabled:true});
      if(name==='/api/runs')return send([run]);
      if(name==='/api/runs/login-run')return send({run,events:[],approvals:[]});
      if(name==='/api/user-tasks')return send([task]);
      if(name==='/api/chats/dm-piper')return send({chat,messages:[
        {seq:1,sender:'user',kind:'message',text:run.prompt,created:now-8},
        {seq:2,sender:'piper',kind:'assistant',run_id:run.id,text:'I need help signing in.',created:now-7}
      ],page:{has_before:false,has_after:false}});
      if(name==='/api/login-vault'){
        if(request.method()==='GET')return send(record);
        const {scope,revision,envelope}=request.postDataJSON();
        assert.equal(scope,record.scope);assert.equal(revision,record.revision);
        record={scope,revision:revision+1,envelope};
        return send({scope,revision:revision+1});
      }
      if(name==='/api/user-tasks/web/login'){
        const payload=request.postDataJSON();
        if(payload.action==='inspect'){
          if(fail)return route.fulfill({status:400,json:{error:'Unsupported'}});
          return send({origin:site,stamp:'a'.repeat(64),username:true});
        }
        logins.push(payload);
        return send({status:'ready'});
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
    await click('Save & sign in');await dialog.getByRole('alert').getByText(/don’t match/).waitFor();
    assert.equal(record.revision,0);assert.equal(logins.length,0);
    await fill('New vault passphrase',secret);await fill('Confirm vault passphrase',secret);await click('Save & sign in');
    await dialog.getByRole('alert').getByText(/different from the website/).waitFor();
    assert.equal(record.revision,0);assert.equal(logins.length,0);
    await fill('New vault passphrase',pass);await fill('Confirm vault passphrase',pass);await click('Save & sign in');
    await dialog.waitFor({state:'detached'});
    assert.equal(record.revision,1);assert.equal(logins.length,1);
    assert.deepEqual(logins[0],{action:'submit',run_id:run.id,bot_id:run.bot_id,origin:site,stamp:'a'.repeat(64),
      username:email,password:secret,vault:{scope:record.scope,revision:1}});
    assert(![pass,email,site,secret].some(value=>JSON.stringify(record).includes(value)));
    await page.reload();await sign.click();await fill('Vault passphrase','wrong');await click('Unlock');
    await dialog.getByRole('alert').getByText(/Couldn’t unlock/).waitFor();assert.equal(logins.length,1);
    await fill('Vault passphrase',pass);await click('Unlock');
    await dialog.getByText(email).waitFor();await fit('approve');
    assert.equal(logins.length,1);
    assert(!await page.evaluate(s=>[...document.querySelectorAll('input')].some(i=>i.value===s),secret));
    await click('Sign in');await dialog.waitFor({state:'detached'});
    assert.deepEqual(logins[1],logins[0]);assert.equal(record.revision,1);
    site='https://other.example.test';
    await sign.click();await fill('Vault passphrase',pass);await click('Unlock');
    await dialog.getByText(/No saved login matches/).waitFor();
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
    await fill('Website','https://test.example.test');await click('Save login');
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
    assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
    const saved=await page.evaluate(()=>JSON.stringify([localStorage,sessionStorage,document.body.textContent]));
    for(const value of [pass,email,secret])assert(!saved.includes(value));
    console.log('Website sign-in, encrypted save and reuse, origin filtering, one-time entry, fallback, login management and lock passed.');
  }catch(e){
    console.error(errors);
    throw e;
  }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
