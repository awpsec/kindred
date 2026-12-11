const {chromium,webkit}=require(process.env.KINDRED_PLAYWRIGHT_MODULE||'playwright');
const {server}=require('./fixtures/desktop.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const address='https://computer.tailnet.ts.net';
const missing='Install Tailscale on this computer, then check again.';
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const origin='http://127.0.0.1:'+server.address().port,engine=process.env.WEBKIT?'webkit':'chromium';
 const browser=await(process.env.WEBKIT?webkit:chromium).launch({headless:true});
 const out=process.env.KINDRED_TEST_ARTIFACTS||path.resolve(__dirname,'../../test-results/standalone-access');
 fs.mkdirSync(out,{recursive:true});
 try{
  const p=await browser.newPage({viewport:{width:1100,height:900}}),errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/standalone-fixture.html',r=>r.fulfill({contentType:'text/html',body:`<!doctype html>
   <html data-theme="dark" data-motion="off"><head><link rel="stylesheet" href="/fonts.css"><link rel="stylesheet" href="/style.css"></head>
   <body><dialog class="settings-dialog server-admin-dialog"><section class="settings-main">
   <header><h2>Networking</h2></header><div class="server-admin-content">
   <div class="server-admin-page" id="phone"></div>
   <div class="server-admin-page" id="updates" hidden><section class="local-server-admin"><h3>Local server</h3></section></div>
   </div></section></dialog></body></html>`}));
  await p.goto(origin+'/standalone-fixture.html');
  await p.evaluate(async({address,missing})=>{
   const {mountPhoneAccess,mountLocalServer}=await import('/standalone-access.js');
   window.calls=[];
   window.fixture={connection_access_supported:true,connection_access_server_supported:true,access:'local',
    active_bindings:['127.0.0.1'],active_origins:[],applied_addresses:[],pending:false,
    tailnet:{state:'unavailable',message:missing},tailnet_https:false,tailnet_address_ready:false};
   window.operation={status:'idle',local_server:{version:'0.85.3',desktop_version:'0.85.4',update_available:true}};
   window.confirmations=[];
   window.confirm=message=>{confirmations.push(message);return true;};
   const dialog=document.querySelector('dialog');
   dialog.showModal();
   const nativeInvoke=async(name,args={})=>{
    calls.push({name,args});
    if(name==='standalone_status')return structuredClone(operation);
    if(['prepare_local_server','restart_local_server'].includes(name)){
     operation={status:'working',stage:'Local server restarting · reconnecting…',completed_stages:2,stage_count:5};
     return;
    }
    if(name!=='standalone_network')throw Error('Unexpected command '+name);
    if(args.applyAccess){
     if(window.failSave)throw Error('Could not save this access choice.');
     // Hold the save through every screenshot, independent of rendering speed.
     if(args.tailnetHttps)await new Promise(resolve=>window.releaseSave=resolve);
     fixture={...fixture,access:args.access,tailnet_https:args.tailnetHttps,pending:args.tailnetHttps,
      tailnet:{state:args.tailnetHttps?'shared':'not_set_up',address},tailnet_address_ready:false,
      active_origins:[],applied_addresses:[]};
    }
    return structuredClone(fixture);
   };
   const options={nativeInvoke,dialog,workingBots:()=>2};
   mountPhoneAccess(document.querySelector('#phone'),{...options,onPair:()=>calls.push({name:'pair'})});
   window.mountUpdates=()=>mountLocalServer(document.querySelector('.local-server-admin'),options);
   mountUpdates();
  },{address,missing});
  const capture=async stage=>{
   for(const theme of ['dark','light'])for(const scale of [1,1.5]){
    await p.evaluate(async({theme,scale})=>{
     document.documentElement.dataset.theme=theme;
     document.documentElement.style.setProperty('--text-scale',scale);
     await document.fonts.ready;
     for(const a of document.getAnimations())if(Number.isFinite(a.effect?.getComputedTiming().endTime))a.finish();
    },{theme,scale});
    await p.screenshot({path:path.join(out,`${engine}-${stage}-${theme}-${scale}.png`)});
   }
  };
  const button=name=>p.getByRole('button',{name,exact:true});
  const check=button('Check again'),save=button('Save'),pair=button('Connect mobile app'),copy=button('Copy address');
  const tailscale=p.getByRole('radio',{name:/My devices with Tailscale/});
  const writes=()=>p.evaluate(()=>calls.filter(c=>c.name==='standalone_network'&&Object.keys(c.args).length).map(c=>c.args));
  const confirmation=p.getByRole('dialog',{name:'Confirm connection access'});
  await p.getByText('Currently: only this computer.',{exact:true}).waitFor();
  assert.deepEqual(await p.evaluate(()=>[...new Set(calls.map(c=>c.name))].sort()),['standalone_network','standalone_status']);
  assert.deepEqual(await writes(),[],'Opening must not mutate');
  await tailscale.check();
  await p.getByText(missing,{exact:true}).waitFor();
  assert(await save.isDisabled());
  await check.click();
  assert(await tailscale.isChecked(),'Checking preserves an unsaved access choice');
  await capture('missing');

  await p.evaluate(address=>fixture.tailnet={state:'not_set_up',address},address);
  await check.click();
  await p.getByText('Will be: '+address,{exact:true}).waitFor();
  assert(await copy.isHidden());
  assert(await pair.isDisabled());
  await capture('not-set-up');
  await save.click();
  await confirmation.getByText(address,{exact:true}).waitFor();
  await confirmation.getByText(/2 bots are working and will be interrupted/).waitFor();
  assert.deepEqual(await writes(),[],'Changing access requires explicit confirmation');
  await confirmation.getByRole('button',{name:'Save and restart',exact:true}).click();
  await p.getByText('Saving…',{exact:true}).waitFor();
  assert(await save.isDisabled());
  assert(await check.isDisabled());
  await capture('setting-up');
  await p.evaluate(()=>releaseSave());
  await p.getByText('Saved settings, but access is not confirmed yet. Check Currently before trying again.',{exact:true}).waitFor();
  assert(await pair.isDisabled());
  assert(await copy.isHidden());
  const request={applyAccess:true,access:'tailnet',addresses:[],interfaces:[],allNetworks:false,tailnetHttps:true,confirmedHttpOrigins:[]};
  assert.deepEqual(await writes(),[request]);
  await capture('needs-restart');

  await p.evaluate(address=>Object.assign(fixture,{pending:false,active_origins:[address],applied_addresses:[address],tailnet_address_ready:true}),address);
  await check.click();
  await p.getByText('Listening · Encrypted · Tailscale HTTPS',{exact:true}).waitFor();
  assert.equal(await p.locator('.access-status').textContent(),'','A confirmed address clears the pending warning');
  assert(await copy.isEnabled());
  await capture('ready');
  await pair.click();
  assert.equal(await p.evaluate(()=>calls.filter(c=>c.name==='pair').length),1);
  await p.getByRole('radio',{name:/^Only this computer/}).check();
  await save.click();
  await confirmation.getByRole('button',{name:'Save and restart',exact:true}).click();
  await p.getByText('Saved. Kindred is listening on this computer.',{exact:true}).waitFor();
  assert(await pair.isDisabled());
  assert(await copy.isHidden());
  assert.deepEqual(await writes(),[request,{...request,access:'local',tailnetHttps:false}]);
  await p.evaluate(()=>{
   fixture.sharing_unknown=true;
   fixture.tailnet={state:'problem',message:'Another service already uses this phone address.'};
  });
  await check.click();
  await p.locator('.access-current').filter({hasText:'Another service already uses this phone address.'}).waitFor();
  assert.equal(await p.locator('.access-status').textContent(),'','A fresh check supersedes the previous success message');
  await capture('problem');

  await p.evaluate(address=>{
   fixture.sharing_unknown=false;
   fixture.tailnet={state:'not_set_up',address};
   window.failSave=true;
  },address);
  await check.click();
  await tailscale.check();
  await save.click();
  await confirmation.getByRole('button',{name:'Save and restart',exact:true}).click();
  const partial='Some changes may not have been applied. Check Currently before trying again.';
  await p.getByText(partial,{exact:true}).waitFor();
  await check.click();
  assert(await tailscale.isChecked(),'Checking after a failed save preserves the pending choice');
  assert.equal(await p.locator('.access-status').textContent(),partial);
  assert(await p.getByText('Could not save this access choice.',{exact:true}).isVisible());
  assert.deepEqual(await writes(),[request,{...request,access:'local',tailnetHttps:false},request],'No retry on refresh');

  await p.evaluate(()=>{
   document.querySelector('#phone').hidden=true;
   document.querySelector('#updates').hidden=false;
   document.querySelector('header h2').textContent='Updates';
  });
  const restarting='Local server restarting · reconnecting…';
  await button('Update local server').click();
  await p.getByText(restarting,{exact:true}).waitFor();
  assert(await button('Update local server').isDisabled());
  await capture('local-restarting');
  await p.evaluate(()=>operation={status:'awaiting_restart',message:'Prepared',local_server:{version:'0.85.3',desktop_version:'0.85.4',update_available:true}});
  await p.getByText('Update ready · restart the local server to apply.',{exact:true}).waitFor();
  await capture('local-awaiting-restart');
  await button('Restart local server').click();
  await p.evaluate(()=>operation={status:'ready',local_server:{version:'0.85.4',desktop_version:'0.85.4',update_available:false}});
  await p.getByText('Updated to 0.85.4',{exact:true}).waitFor();
  assert(await button('Update local server').isHidden());
  await capture('local-updated');
  await p.evaluate(()=>operation={status:'error',message:'Disposable fixture download failed. Retry from Repair.',detail:'Offline fixture: download unavailable. No host operation ran.'});
  await p.getByText('Disposable fixture download failed. Retry from Repair.',{exact:true}).waitFor();
  await p.getByText('Troubleshooting',{exact:true}).click();
  await p.getByText('Progress details',{exact:true}).click();
  await p.getByText('Offline fixture: download unavailable. No host operation ran.',{exact:true}).waitFor();
  await capture('local-error');
  await p.evaluate(async restarting=>{
   const dialog=document.querySelector('dialog');
   await new Promise(resolve=>{dialog.addEventListener('close',resolve,{once:true});dialog.close();});
   operation={status:'working',stage:restarting};
   document.querySelector('.local-server-admin').innerHTML='<h3>Local server</h3>';
   dialog.showModal();
   mountUpdates();
  },restarting);
  await p.getByText(restarting,{exact:true}).waitFor();
  await capture('local-reopened');
  assert.deepEqual(await p.evaluate(()=>calls.map(c=>c.name).filter(name=>name.endsWith('_local_server'))),['prepare_local_server','restart_local_server']);
  const confirmations=await p.evaluate(()=>window.confirmations);
  assert.equal(confirmations.length,2);
  for(const message of confirmations)assert.match(message,/2 bots are working/);
  fs.writeFileSync(path.join(out,engine+'-confirmations.json'),JSON.stringify(confirmations,null,2));
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({passed:true,engine,openingReadOnly:true,explicitEnable:true,pendingNotReady:true,inlineNativeProgress:true,duplicateGuard:true}));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>server.close());
