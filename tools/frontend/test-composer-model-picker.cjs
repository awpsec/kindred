// Exercise the production picker against local bot, account and model fixtures.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium,webkit}=require(process.env.KINDRED_PLAYWRIGHT_MODULE||'playwright');
const {server,token}=require('./fixtures/desktop.cjs');
const engine=process.env.WEBKIT?'webkit':'chromium';
const effort=['low','medium','high'].map(reasoningEffort=>({reasoningEffort,description:reasoningEffort+' effort'}));
const provider=(id,name)=>({id,name,kind:'subscription',accounts:[{id:'',nickname:'Personal'}]});
const claude=provider('claude-code','Claude Code');
claude.accounts.push({id:'team',nickname:'Work'},{id:'offline',nickname:'Offline'});
const providers=[provider('codex','Codex'),claude,{id:'openrouter',name:'OpenRouter',kind:'api',connected:false}];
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
    await page.route(origin+'/api/codex/account',r=>r.fulfill({json:{account:{type:'chatgpt'}}}));
    await page.route(origin+'/api/codex/models',r=>r.fulfill({json:{data:models}}));
    await page.route(origin+'/api/provider-cli/claude-code/account',r=>r.fulfill({json:{connected:r.request().postDataJSON().account_id!=='offline'}}));
    await page.route(origin+'/api/provider-cli/claude-code/models',r=>{
      slots.push(r.request().postDataJSON().account_id);
      return r.fulfill({json:{data:[{model:'opus',displayName:'Opus',description:'Large context. Requires usage credits.',reasoning:true},{model:'sonnet',displayName:'Sonnet',reasoning:true},
        {model:'fixed',advanced:true,selectionKind:'fixed',versionLabel:'Pinned version'}]}});
    });
    await page.goto(origin+'/#kindred-chat=dm-piper');
    const prompt=page.locator('#prompt'),trigger=page.locator('.composer-provider'),menu=page.locator('.composer-model-picker[open]');
    const click=name=>menu.getByRole('button',{name}).click();
    const close=async()=>{await page.mouse.click(3,3);await menu.waitFor({state:'detached'});};
    await prompt.fill('Keep my draft');
    await trigger.click();await menu.getByText('Test model',{exact:true}).waitFor();
    assert.equal(await menu.getByText('hidden',{exact:true}).count(),0);
    await click(/Effort/);await click(/^Medium/);
    assert.equal(writes.length,0);
    saved.profile.label='Updated elsewhere';
    await close();
    assert.equal(writes.length,1);assert.equal(saved.reasoning_effort,'medium');assert(saved.preserve_text);
    assert.equal(saved.profile.label,'Updated elsewhere');
    await trigger.click();await click(/Change provider/);await menu.getByText('Work').waitFor();
    assert.equal(await menu.getByText(/Offline|OpenRouter/).count(),0);
    await click(/Claude Code.*Work/);await click(/^Opus$/);
    await menu.getByText('Requires usage credits',{exact:true}).waitFor();
    assert.equal(await menu.getByText('Pinned version').count(),0);
    await click('Versions');await menu.getByText('Pinned version').waitFor();
    await click(/Effort/);await click(/^High/);
    if(out)await page.screenshot({path:path.join(out,'desktop.png')});
    await click('Done');await menu.waitFor({state:'detached'});
    assert.equal(writes.length,2);assert(slots.includes('team'));
    assert.equal(saved.provider,'claude-code');assert.equal(saved.profile.provider_account_id,'team');assert.equal(saved.model,'opus');
    assert.equal(saved.reasoning_effort,'high');assert.equal(await trigger.getAttribute('data-provider'),'claude-code');
    await page.setViewportSize({width:390,height:660});await trigger.click();
    await menu.getByText('Sonnet').waitFor();
    const bounds=await menu.boundingBox();
    assert(bounds.x>=0&&bounds.x+bounds.width<=390&&bounds.y>=0&&bounds.y+bounds.height<=660);
    if(out)await page.screenshot({path:path.join(out,'phone.png')});
    await click('Sonnet');await page.keyboard.press('Escape');await menu.waitFor({state:'detached'});
    assert.equal(writes.length,2);
    await trigger.click();await click('Sonnet');reject=true;await click('Done');
    await menu.getByText(/Finish active work/).waitFor();
    assert.equal(saved.model,'opus');await click('Cancel');
    assert.equal(await prompt.evaluate(n=>n.value),'Keep my draft');
    assert.deepEqual(errors,[]);console.log(engine,'picker, effort-only update, account filtering, versions, cancel, save error and draft retention passed');
  }finally{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
})().catch(e=>{console.error(e);process.exitCode=1;});
