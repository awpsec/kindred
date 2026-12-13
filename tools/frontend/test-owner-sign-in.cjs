// All URLs and VM results are fixtures. No real sign-in or computer access.
const {chromium,webkit}=require(process.env.KINDRED_PLAYWRIGHT_MODULE||'playwright');
const {server,token}=require('./fixtures/desktop.cjs');
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
(async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const origin='http://127.0.0.1:'+server.address().port;
  const engine=process.env.WEBKIT?'webkit':'chromium',browser=await ({chromium,webkit}[engine]).launch();
  try{
    const now=Math.floor(Date.now()/1000),chat={id:'dm-piper',name:'Piper',members:['piper']};
    const cards=[
      {id:'link',interaction:'device_link',title:'Connect the bot VM to Tailscale',service:'Tailscale',host:'login.tailscale.com'},
      {id:'phone',interaction:'push',title:'Approve sign-in to Example',service:'Example',destination:'Your phone'},
    ].map((r,i)=>({...r,run_id:'r'+i,chat_id:chat.id,bot_id:'piper',status:'pending',created:now-10+i}));
    const url='https://login.tailscale.com/a/fixtureonly123',posts=[],errors=[];
    const p=await browser.newPage({viewport:{width:1050,height:950}});
    p.setDefaultTimeout(8000);
    p.on('pageerror',e=>errors.push(e.message));
    await p.addInitScript(t=>sessionStorage.setItem('kindred-token',t),token);
    await p.route(origin+'/app.js',r=>r.fulfill({contentType:'text/javascript',body:fs.readFileSync(path.resolve(__dirname,'../../ui/app.js'),'utf8')+'\nwindow.refreshFixture=()=>refresh(true);'}));
    let response={url:'https://login.tailscale.com.invalid/a/fixtureonly123'};
    const runs=()=>cards.map(c=>({id:c.run_id,chat_id:c.chat_id,bot_id:c.bot_id,prompt:'Sign in',created:now-25,status:c.status==='pending'?'awaiting_user':'running',output:'',error:''}));
    await p.route(origin+'/api/**',async route=>{
      const req=route.request(),q=new URL(req.url()).pathname;
      if(q.startsWith('/api/secret-requests/')){
        const card=cards.find(c=>c.id===q.split('/').pop()),body=req.postDataJSON();
        assert.deepEqual(body,{run_id:card.run_id,bot_id:'piper',action:body.action});
        posts.push(body.action);
        if(body.action==='open')return route.fulfill({json:response});
        card.status=body.action==='confirm'?'confirmed':'declined';
        return route.fulfill({json:card});
      }
      if(req.method()==='POST'&&/takeover|computer|user-tasks/.test(q))errors.push(q);
      if(q==='/api/chats')return route.fulfill({json:[chat]});
      if(q==='/api/chats/'+chat.id)return route.fulfill({json:{chat,messages:cards.map((c,i)=>({seq:i+1,sender:'piper',kind:'secret_request',text:c.title,run_id:c.run_id,created:c.created,secret_request:c}))}});
      if(q==='/api/runs')return route.fulfill({json:runs()});
      if(q.startsWith('/api/runs/'))return route.fulfill({json:{run:runs().find(r=>r.id===q.split('/').pop()),events:[],attachments:[],approvals:[]}});
      if(q==='/api/activity')return route.fulfill({json:{}});
      return route.continue();
    });
    await p.goto(origin);
    const card=p.locator('[data-secret-request="link"]'),phone=p.locator('[data-secret-request="phone"]');
    const open=card.getByRole('button',{name:'Open Tailscale'});
    await open.waitFor();
    await p.evaluate(()=>{
      window.__KINDRED_EXTERNAL_LINKS=true;
      window.calls=[];
      window.__TAURI__={core:{invoke:async(cmd,args)=>window.calls.push({cmd,args})}};
    });
    assert.equal(await card.locator('input,a[href]').count(),0);
    assert.equal(await p.getByText('Take over',{exact:true}).count(),0);
    assert.deepEqual(posts,[]);
    await open.click();
    await card.getByText('Tailscale returned an unexpected sign-in address.').waitFor();
    assert.deepEqual(await p.evaluate(()=>window.calls),[]);
    response={url};await open.click();
    await p.waitForFunction(()=>window.calls.length===1);
    assert.deepEqual(await p.evaluate(()=>window.calls),[{cmd:'open_external_url',args:{url}}]);
    assert.equal(cards[0].status,'pending');
    assert.ok(!await p.evaluate(()=>[document.body.innerHTML,JSON.stringify(localStorage),JSON.stringify(sessionStorage)].some(s=>s.includes('fixtureonly123'))));
    // Exercise the web-only path without navigating any real browser to the provider.
    await p.evaluate(()=>{
      window.__KINDRED_EXTERNAL_LINKS=false;
      window.open=()=>({opener:null,document:{body:{}},location:{replace:value=>window.opened=value},closed:false});
    });
    await open.click();await p.waitForFunction(()=>window.opened);
    assert.equal(await p.evaluate(()=>window.opened),url);
    await phone.getByRole('button',{name:'I approved it'}).click();
    await phone.getByText('Approval reported').waitFor();
    await p.setViewportSize({width:370,height:850});
    assert.ok(await card.evaluate(n=>n.getBoundingClientRect().right<=innerWidth&&n.scrollWidth<=n.clientWidth+1));
    await card.getByRole('button',{name:'Skip this step'}).click();
    await card.getByText('Skipped').waitFor();
    assert.deepEqual(posts,['open','open','open','confirm','decline']);
    cards[0].status='verified';await p.evaluate(()=>refreshFixture());
    await card.getByText('VM connected').waitFor();
    assert.equal(await card.locator('button').count(),0);
    assert.deepEqual(errors,[]);
    console.log(engine,'private browser open, URL validation, push, skip, verified receipt and narrow layout passed');
  }finally{await browser.close();server.closeAllConnections();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
