// Real app shell and refresh paths with deterministic local conversations.
const {server,token}=require('./fixtures/desktop.cjs');
const {chromium,webkit}=require(process.env.KINDRED_PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
(async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const origin='http://127.0.0.1:'+server.address().port;
  const engine=process.env.WEBKIT?'webkit':'chromium',browser=await ({chromium,webkit}[engine]).launch();
  try{
    const p=await browser.newPage({viewport:{width:1220,height:830},reducedMotion:'reduce'}),errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    await p.addInitScript(t=>{sessionStorage.setItem('kindred-token',t);localStorage.setItem('kindred-text-size','100');},token);
    await p.route(origin+'/app.js',r=>r.fulfill({contentType:'text/javascript',body:fs.readFileSync(path.resolve(__dirname,'../../ui/app.js'),'utf8')+
      '\nexport {state,chatHistory,renderSidebar,renderHeader,updateReactions};'}));
    await p.goto(origin);
    await p.locator('#content [data-message="2"]').waitFor();
    await p.evaluate(async()=>{
      const app=window.fixture=await import('/app.js'),{state}=app;
      while(state.refreshing)await state.refreshing;
      state.refreshing=true;
      const bot=state.bot,now=Date.now()/1000;
      const add=(name,color,shape,description,pinned=false)=>({...bot,id:name.toLowerCase(),name,profile:{...bot.profile,label:'',color,shape,description,pinned}});
      bot.profile.pinned=true;
      state.bots=[bot,add('Atlas','#b29afa','squircle','The dashboard is up to date.',true),
        add('Clover','#aacf67','bean','Organizing notes'),add('Marigold','#ffba5b','capsule','I found three open times.'),
        add('Luna','#f6a9c9','pebble','The trip is on your calendar.')];
      state.chats=[...state.bots.map((b,i)=>({id:'dm-'+b.id,name:b.name,members:[b.id],last_message:{text:b.profile.description,created:now-60*i}})),
        {id:'studio',name:'Studio',members:['piper','atlas'],last_message:{text:'Atlas shared a new layout.',created:now-65}},
        {id:'agents',name:'Project check-in',members:['atlas','clover'],bot_only:true}];
      state.attention.chats={'dm-atlas':{unread:true},studio:{unread:true}};
      state.allRuns=[{id:'step',bot_id:'piper',chat_id:'dm-piper',status:'running',created:now-125,output:'',error:''}];
      state.activities={piper:{status:'running',shape:'read',run_id:'step',started_at:now-1,run_created_at:now-125}};
      state.activityReadAt=Date.now();
      const card={id:'email',chat_id:'dm-atlas',status:'pending',revision:1,email_send:true};
      state.approvals=[{id:'review',status:'pending',connector_artifact:card}];
      app.renderSidebar();app.renderHeader();app.updateReactions();
    });
    const pins=p.locator('#pinned-bots'),heading=p.locator('#heading-status');
    assert.deepEqual(await pins.locator('.bot-link').evaluateAll(ns=>ns.map(n=>n.dataset.sidebarId)),['piper','atlas']);
    assert.equal(await p.locator('#bots>.nav-entry>.bot-link').first().getAttribute('data-sidebar-id'),'studio');
    assert.equal(await heading.textContent(),'Working · 2 min');
    assert.equal(await pins.locator('[data-tone=review]').textContent(),'Review email draft');
    const check=async()=>{
      const metrics=await p.evaluate(()=>{
        const box=s=>document.querySelector(s).getBoundingClientRect();
        const x=s=>box(s).x+box(s).width/2;
        return {delta:x('#new-bot')-x('#sidebar-toggle'),inset:box('#bot-details').x-box('.conversation').x,
          clip:document.querySelector('#bots').scrollWidth-document.querySelector('#bots').clientWidth,
          unread:box('.pinned-bot .unread-dot').left-box('.pinned-bot.has-unread .bot-time').right};
      });
      assert(Math.abs(metrics.delta)<.5&&Math.abs(metrics.inset-16)<.5&&metrics.clip<=1,JSON.stringify(metrics));
      return metrics;
    };
    const standard=await check();
    if(process.env.KINDRED_TEST_ARTIFACTS)await p.screenshot({path:path.join(process.env.KINDRED_TEST_ARTIFACTS,'everyday-chat.png')});
    assert(standard.unread>=2,JSON.stringify(standard));
    await p.evaluate(()=>{
      const {state,updateReactions,chatHistory}=fixture;
      const receipt=state.approvals[0].connector_artifact;
      receipt.chat_id='dm-piper';updateReactions();
      if(document.querySelector('#heading-status').dataset.tone!=='review')throw Error('Review did not follow the current conversation');
      const page=chatHistory.get('dm-piper');
      page.messages=[...page.messages,{connector_artifact:{...receipt,revision:2,status:'completed'}}];
      updateReactions();
    });
    assert.equal(await heading.getAttribute('data-tone'),'working','A delivered draft wins over a pending feed');
    await p.evaluate(()=>{fixture.state.activityReadAt=Date.now()-20000;fixture.updateReactions();});
    assert.equal(await heading.getAttribute('data-tone'),'idle');
    assert.equal(await pins.locator('.everyday-wave').count(),0);
    await p.locator('#sidebar-toggle').click();
    await p.locator('.sidebar-rail').waitFor();
    assert.equal(await p.locator('#sidebar-toggle').getAttribute('aria-expanded'),'false');
    assert(await pins.locator('.bot-info').first().isHidden());
    await check();
    await p.locator('#sidebar-toggle').click();
    await p.locator('.sidebar-rail').waitFor({state:'detached'});
    await p.evaluate(()=>{KindredReadingSize.set(150);fixture.state.bots[1].name='A very long name '.repeat(6);fixture.renderSidebar();});
    await check();
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify({engine,standard,review:true,rail:true,enlargedText:true}));
  }finally{await browser.close();server.closeAllConnections();server.close();}
})().catch(error=>{console.error(error);process.exitCode=1;server.close();});
