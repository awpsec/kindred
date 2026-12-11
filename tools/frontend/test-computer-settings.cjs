const {chromium,webkit}=require(process.env.KINDRED_PLAYWRIGHT_MODULE||'playwright');
const {server,token}=require('./fixtures/desktop.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');

(async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const origin='http://127.0.0.1:'+server.address().port,engine=process.env.WEBKIT?'webkit':'chromium';
  const browser=await ({chromium,webkit}[engine]).launch();
  try{
    const page=await browser.newPage({viewport:{width:1200,height:900}}),errors=[],renames=[],links=[];
    page.setDefaultTimeout(12000);page.on('pageerror',error=>errors.push(error.message));
    const remote={id:'studio',name:'Studio PC',online:false,mode:'workspace'};
    const devices=[remote,{id:'here',name:'MacBook Pro',online:true,mode:'ask'},
      {id:'mini',name:'Mac mini',online:true,mode:'full'},
      {id:'office',name:'Office laptop',online:false,mode:'off'},
      {id:'home',name:'Home PC',online:true,mode:'workspace'}];
    const link=origin+'/link/fixture';
    let settings={name:'You',theme:'dark',local_access:true,reduced_motion:true,approval_mode:'auto'};
    await page.addInitScript(t=>{
      sessionStorage.setItem('kindred-token',t);
      window.__KINDRED_LOCAL_ACCESS=true;
      window.__KINDRED_DESKTOP={platform:'macos'};
      window.__TAURI__={core:{invoke:async command=>command==='local_access_status'?{device_id:'here',mode:'ask'}:null}};
      Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>window.fixtureCopy=text}});
    },token);
    await page.route(origin+'/api/**',async route=>{
      const req=route.request(),url=new URL(req.url()).pathname,send=json=>route.fulfill({json});
      if(url==='/api/local/devices')return send({devices});
      if(url==='/api/local/devices/studio'&&req.method()==='PUT'){
        const body=req.postDataJSON();renames.push(body);remote.name=body.name;return send(remote);
      }
      if(url==='/api/devices/link'){links.push(req.method());return send({url:link});}
      if(url==='/api/settings'){
        if(req.method()==='PUT')settings=req.postDataJSON();
        return send(settings);
      }
      if(url==='/api/status')return send({...await (await route.fetch()).json(),public_url:origin});
      if(url==='/api/bots'){
        const [bot]=await (await route.fetch()).json();
        return send([['Piper','here'],['June','*'],['Archived','*']].map(([name,id])=>({
          ...bot,id:name.toLowerCase(),name,profile:{...bot.profile,local_access:true,local_device_id:id,archived:name==='Archived'}
        })));
      }
      return route.continue();
    });
    await page.goto(origin);await page.locator('#identity-button').click();
    await page.getByRole('menuitem',{name:'Settings',exact:true}).click();
    const dialog=page.locator('#settings-dialog'),content=dialog.locator('#settings-content');
    const button=(root,name)=>root.getByRole('button',{name,exact:true});
    await button(dialog,'Computer').click();
    const rows=content.locator('.saved-computers details.saved-computer'),here=rows.first();
    const studio=rows.filter({hasText:'Studio PC'}),summary=studio.locator(':scope>summary');
    await summary.waitFor();
    assert.equal(await rows.count(),5);
    assert.equal(await rows.evaluateAll(rows=>rows.filter(row=>row.open).length),1);
    assert.match(await here.locator('summary').textContent(),/MacBook Pro.*online.*ask.*2/i);
    assert.match(await summary.textContent(),/offline.*workspace.*1/i);
    assert(await button(here,'Desktop permissions').isVisible());
    for(const name of ['Piper','June'])await here.getByText(name,{exact:true}).waitFor();
    assert.equal(await content.getByText('Archived',{exact:true}).count(),0);
    assert((await summary.boundingBox()).height<=72,'A collapsed desktop fits in a compact row');
    const capture=async label=>{
      const out=process.env.KINDRED_TEST_ARTIFACTS;
      if(!out)return;
      fs.mkdirSync(out,{recursive:true});
      await dialog.screenshot({path:path.join(out,engine+'-computers-'+label+'.png')});
    };
    await capture('desktop');

    await summary.press('Enter');await button(studio,'Rename').waitFor();
    assert(!await here.evaluate(row=>row.open));
    assert.equal(await button(studio,'Desktop permissions').count(),0);
    // Wait for a real refresh to apply changed data, not a fixed delay.
    remote.online=true;
    await summary.filter({hasText:/online/i}).waitFor();
    assert(await studio.evaluate(row=>row.open),'Polling must preserve the selected computer');
    await button(studio,'Rename').click();
    const rename=page.getByRole('dialog',{name:'Rename computer',exact:true});
    const name='Studio '+('X'.repeat(80));
    const input=rename.getByLabel('Computer name',{exact:true});
    await input.fill(name);
    remote.online=false;
    await summary.filter({hasText:/offline/i}).waitFor();
    assert.equal(await input.inputValue(),name,'A refresh keeps the unsaved name');
    assert(await input.evaluate(n=>n===document.activeElement),'Editing keeps focus');
    await button(rename,'Save').click();
    await rows.filter({hasText:name}).waitFor();assert.deepEqual(renames,[{name}]);

    for(const [width,size] of [[390,100],[320,150]]){
      await page.setViewportSize({width,height:844});await page.evaluate(s=>KindredReadingSize.set(s),size);
      await page.waitForFunction(()=>{
        const tab=document.querySelector('#settings-nav [aria-current="page"]').getBoundingClientRect();
        const nav=document.querySelector('#settings-nav').getBoundingClientRect();
        return tab.left>=nav.left-1&&tab.right<=nav.right+1;
      });
      assert(await content.evaluate(n=>n.scrollWidth<=n.clientWidth+1),'No horizontal settings scroll at '+width);
      assert(await rows.locator('summary').evaluateAll(nodes=>nodes.every(n=>n.scrollWidth<=n.clientWidth+1)),'Rows fit at '+width);
      await capture(String(width));
    }
    const change=page.waitForResponse(r=>r.url()===origin+'/api/settings'&&r.request().method()==='PUT');
    await content.getByRole('switch',{name:'Allow local access',exact:true}).uncheck();
    await change;
    assert.equal(settings.local_access,false);
    await rows.filter({hasText:name}).getByText('Paused',{exact:true}).waitFor();
    await button(content,'Add computer').click();
    const add=page.getByRole('dialog',{name:/^Add (a )?computer$/i});
    await add.waitFor();
    assert(await add.evaluate(n=>n.scrollWidth<=n.clientWidth+1),'Add computer fits at 150%');
    assert.deepEqual(links,[],'Opening the dialog must not create a link');
    await button(add,'Create one-use device link').click();await button(add,'Copy device link').click();
    assert.equal(await page.evaluate(()=>window.fixtureCopy),link);
    assert.deepEqual(links,['POST']);assert.deepEqual(errors,[]);
    console.log(engine+' Computer settings passed. Current device, assignments, polling, rename, narrow layouts and one-use link verified.');
  }finally{await browser.close();server.closeAllConnections();server.close();}
})().catch(error=>{console.error(error);server.close();process.exitCode=1;});
