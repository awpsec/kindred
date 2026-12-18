// Exercise the production picker against local bot, account and model fixtures.
const assert=require('node:assert/strict'),path=require('node:path');
const {chromium,webkit}=require(process.env.KINDRED_PLAYWRIGHT_MODULE||'playwright');
const {server,token}=require('./fixtures/desktop.cjs');
const engine=process.env.WEBKIT?'webkit':'chromium';
const effort=['low','medium','high'].map(reasoningEffort=>({reasoningEffort,description:reasoningEffort+' effort'}));
const subscription=(id,name)=>({id,name,kind:'subscription',accounts:[{id:'',nickname:'Personal'}]});
const claude=subscription('claude-code','Claude Code');
claude.accounts.push({id:'team',nickname:'Work'},{id:'offline',nickname:'Offline'});
const providers=[subscription('codex','Codex'),claude,{id:'opencode',name:'OpenCode',kind:'api',connected:true},{id:'openrouter',name:'OpenRouter',kind:'api',connected:false}];
const models=[{model:'test',displayName:'Test model',supportedReasoningEfforts:effort},{model:'other',displayName:'Other model'},{model:'hidden',hidden:true}];
const out=process.env.KINDRED_TEST_ARTIFACTS;
(async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const origin='http://127.0.0.1:'+server.address().port,browser=await ({chromium,webkit}[engine]).launch();
  try{
    const page=await browser.newPage({viewport:{width:1050,height:785},reducedMotion:'reduce'});
    const writes=[],slots=[],errors=[];
    page.setDefaultTimeout(9000);page.on('pageerror',e=>errors.push(e.message));
    let saved,reject=false;
    await page.addInitScript(token=>sessionStorage.setItem('kindred-token',token),token);
    await page.route(origin+'/api/bots',async route=>{
      if(!saved)saved=(await (await route.fetch()).json())[0];
      await route.fulfill({json:[saved]});
    });
    await page.route(origin+'/api/bots/piper',route=>{
      if(route.request().method()!=='PUT')return route.continue();
      const next=route.request().postDataJSON();
      writes.push(next);
      if(reject)return route.fulfill({status:409,json:{error:'Finish active work before switching.'}});
      saved=next;return route.fulfill({json:saved});
    });
    await page.route(origin+'/api/providers',r=>r.fulfill({json:{providers}}));
    await page.route(origin+'/api/opencode/opencode/models',r=>r.fulfill({json:{data:Array.from({length:18},(_,i)=>({
      model:'api-'+i,displayName:'An unusually long provider catalogue entry for a versioned model '+i
    }))}}));
    await page.route(origin+'/api/codex/account',r=>r.fulfill({json:{account:{type:'chatgpt'}}}));
    await page.route(origin+'/api/codex/models',r=>r.fulfill({json:{data:models}}));
    await page.route(origin+'/api/provider-cli/claude-code/account',r=>r.fulfill({json:{connected:r.request().postDataJSON().account_id!=='offline'}}));
    await page.route(origin+'/api/provider-cli/claude-code/models',r=>{
      const id=r.request().postDataJSON().account_id||'';
      slots.push(id);
      return r.fulfill({json:{data:[{model:id==='team'?'work-only':'personal-only',displayName:id==='team'?'Work model':'Personal model'},
        {model:'opus',displayName:'Opus',description:'Large context. Requires usage credits.',reasoning:true},{model:'sonnet',displayName:'Sonnet',reasoning:true},
        {model:'fixed',advanced:true,selectionKind:'fixed',versionLabel:'Pinned version'}]}});
    });
    await page.goto(origin+'/#kindred-chat=dm-piper');
    const prompt=page.locator('#prompt'),trigger=page.locator('.composer-provider'),menu=page.locator('.composer-model-picker[open]');
    const rail=menu.locator('.model-picker-providers'),options=menu.locator('.model-picker-options');
    const provider=id=>rail.locator('button[data-provider="'+id+'"]');
    const model=id=>options.locator('button[data-model="'+id+'"]');
    const level=id=>menu.locator('.model-picker-levels button[data-level="'+id+'"]');
    const account=id=>menu.locator('.model-picker-accounts button[data-account="'+id+'"]');
    const done=menu.getByRole('button',{name:'Done',exact:true}),search=menu.locator('.model-picker-search');
    const selected=async row=>assert.equal(await row.getAttribute('aria-pressed'),'true');
    const closed=()=>menu.waitFor({state:'detached'});
    const frame=async previous=>{
      const box=await menu.boundingBox(),view=page.viewportSize();
      assert(box.x>=0&&box.x+box.width<=view.width&&box.y>=0&&box.y+box.height<=view.height,JSON.stringify({box,view}));
      if(previous)for(const key of ['x','y','width','height'])
        assert(Math.abs(box[key]-previous[key])<=1,'Picker moved or resized: '+JSON.stringify({box,previous}));
      return box;
    };
    async function columns(folded){
      const left=await rail.boundingBox(),middle=await model('opus').boundingBox(),right=await level('high').boundingBox();
      assert(left.x+left.width<=middle.x+1,'providers stay to the left of models');
      assert(folded?middle.y+middle.height<=right.y+1:middle.x+middle.width<=right.x+1,'effort beside models on wide screens, below on phones');
    }
    await prompt.fill('Keep my draft');
    // The composer names the model as the catalogue does, not by its raw id.
    await page.locator('.composer-provider',{hasText:'Test model'}).waitFor();
    assert.match(await trigger.innerText(),/^Test model · High/);
    await trigger.click();await model('test').waitFor();await provider('claude-code').waitFor();
    await selected(provider('codex'));await selected(model('test'));await selected(level('high'));
    await provider('opencode').waitFor();
    assert.equal(await rail.getByRole('button').count(),3,'only connected providers, no favorites');
    assert.equal(await provider('openrouter').count(),0);
    assert.equal(await model('hidden').count(),0);
    const desktop=await frame();
    // Browsing another provider shows its models without choosing one.
    const label=await trigger.innerText();
    await provider('opencode').click();await model('api-17').waitFor();await selected(provider('opencode'));
    assert.equal(await options.locator('[aria-pressed=true]').count(),0,'browsing does not select a model');
    await menu.locator('.model-picker-levels').getByText('Choose a model').waitFor();
    assert.equal(await trigger.getAttribute('data-provider'),'codex');assert.equal(await trigger.innerText(),label);
    assert.equal(await provider('codex').getAttribute('data-current'),'true');
    await provider('codex').click();await selected(model('test'));await selected(level('high'));
    await level('medium').click();await frame(desktop);
    assert.equal(writes.length,0);
    saved.profile.label='Updated elsewhere';
    await page.mouse.click(3,3);await closed();
    assert.equal(writes.length,1);assert.equal(saved.reasoning_effort,'medium');assert(saved.preserve_text);
    assert.equal(saved.profile.label,'Updated elsewhere');

    // Search spans connected providers, including normally collapsed versions.
    await trigger.click();await provider('claude-code').waitFor();await model('test').waitFor();
    await model('other').click();assert.equal(await level('high').count(),0);await frame(desktop);
    await provider('opencode').click();await model('api-17').click();await frame(desktop);
    assert(await options.evaluate(n=>n.scrollHeight>n.clientHeight&&n.scrollTop>0),'long catalogues scroll inside the list');
    assert(await menu.evaluate(n=>n.scrollWidth<=n.clientWidth&&n.scrollTop===0),'long names stay in the picker');
    await provider('codex').click();await model('test').click();await level('low').click();
    await model('test').press('ArrowRight');
    assert(await level('low').evaluate(n=>n===document.activeElement),'keyboard moves to active effort');
    await page.keyboard.press('/');
    assert(await search.evaluate(n=>n===document.activeElement));
    await search.fill('unlisted model');await menu.getByText(/No matching models/i).waitFor();
    assert.equal(await options.locator('button[data-model]').count(),0);await frame(desktop);
    await search.fill('Pinned version');await model('fixed').waitFor();
    assert.equal(await model('fixed').getAttribute('data-provider'),'claude-code');
    await search.fill('Sonnet');await model('sonnet').waitFor();
    await search.press('Enter');await selected(provider('claude-code'));await selected(model('sonnet'));
    await account('team').waitFor();assert.equal(await account('offline').count(),0);
    await selected(account(''));await model('personal-only').waitFor();
    await account('team').click();await model('work-only').waitFor();
    assert.equal(await model('personal-only').count(),0);
    assert.equal(await options.locator('[aria-pressed=true]').count(),0,'browsing an account keeps the chosen model');
    assert.match(await trigger.innerText(),/Sonnet/);
    await model('work-only').press('Control+2');await selected(model('opus'));
    await menu.getByText(/Requires usage credits/i).waitFor();
    assert.equal(await model('fixed').count(),0);
    await menu.locator('.model-picker-versions').click();await model('fixed').waitFor();
    await level('high').click();await columns(false);await frame(desktop);

    // Only the chosen account shows a choice; providers remember the account browsed.
    await account('').click();await model('personal-only').waitFor();
    assert.equal(await options.locator('[aria-pressed=true]').count(),0);
    await account('team').click();await model('work-only').waitFor();await selected(model('opus'));
    await provider('codex').click();await menu.locator('.model-picker-levels').getByText('Choose a model').waitFor();
    assert.equal(await options.locator('[aria-pressed=true]').count(),0);
    await provider('claude-code').click();await selected(account('team'));await selected(level('high'));
    assert.equal(writes.length,1);await frame(desktop);
    if(out)await page.screenshot({path:path.join(out,'desktop.png')});
    await done.click();await closed();
    assert.equal(writes.length,2);assert(slots.includes('team')&&!slots.includes('offline'));
    assert.equal(saved.provider,'claude-code');assert.equal(saved.profile.provider_account_id,'team');assert.equal(saved.model,'opus');
    assert.equal(saved.reasoning_effort,'high');assert.equal(await trigger.getAttribute('data-provider'),'claude-code');
    assert.match(await trigger.innerText(),/Opus.*High/i);

    await page.setViewportSize({width:390,height:660});await trigger.click();await model('sonnet').waitFor();
    await columns(true);const phone=await frame();
    if(out)await page.screenshot({path:path.join(out,'phone.png')});
    await provider('opencode').click();await model('api-17').click();await frame(phone);
    assert(await menu.evaluate(n=>n.scrollWidth<=n.clientWidth&&n.scrollTop===0));
    await page.keyboard.press('Escape');await closed();
    assert.equal(writes.length,2);assert.match(await trigger.innerText(),/^Opus · High/);assert.equal(await trigger.getAttribute('data-provider'),'claude-code');
    // A search result may arrive during a rejected save. Reopen with a cold catalogue
    // and finish that fetch while the picker is busy, then select the late provider.
    let releaseCatalogue,releaseSave;
    const catalogue=new Promise(resolve=>releaseCatalogue=resolve),saving=new Promise(resolve=>releaseSave=resolve);
    await page.route(origin+'/api/opencode/opencode/models',async r=>{await catalogue;return r.fallback();});
    await page.route(origin+'/api/bots/piper',async r=>{if(r.request().method()==='PUT')await saving;return r.fallback();});
    await page.reload();await prompt.fill('Keep my draft');
    await trigger.click();await model('sonnet').click();await provider('opencode').waitFor();
    const pending=page.waitForResponse(origin+'/api/opencode/opencode/models');
    await search.fill('Test model');await model('test').waitFor();
    reject=true;await done.click();await page.locator('dialog[aria-busy=true]').waitFor();
    releaseCatalogue();await (await pending).finished();
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    releaseSave();
    await menu.getByText(/Finish active work/).waitFor();await frame(phone);
    await provider('opencode').click();await model('api-17').waitFor();
    assert.equal(saved.model,'opus');await menu.getByRole('button',{name:'Cancel'}).click();await closed();
    assert.equal(writes.length,3);reject=false;

    // A concurrent change from another device must not be overwritten on dismissal.
    await trigger.click();await level('medium').click();saved.reasoning_effort='low';
    await page.mouse.click(3,3);await menu.getByText(/changed elsewhere/i).waitFor();
    assert.equal(writes.length,3);await page.keyboard.press('Escape');await closed();
    assert.equal(await prompt.evaluate(n=>n.value),'Keep my draft');
    assert.deepEqual(errors,[]);console.log(engine,'fixed desktop and phone picker, keyboard search, provider and account drafts, versions, apply, cancel, browse-only providers, display names and save error passed');
  }finally{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
})().catch(e=>{console.error(e);process.exitCode=1;});
