const {server,token}=require('./fixtures/desktop.cjs');
const {chromium,webkit}=require(process.env.KINDRED_PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');

(async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const origin='http://127.0.0.1:'+server.address().port;
  const engine=process.env.WEBKIT?'webkit':'chromium',browser=await ({chromium,webkit}[engine]).launch();
  try{
    for(const platform of ['macos','windows']){
      const mac=platform==='macos',modifier=mac?'Meta':'Control';
      const p=await browser.newPage({viewport:{width:mac?1080:560,height:720}});
      p.setDefaultTimeout(10000);
      const errors=[],writes=[],now=Math.floor(Date.now()/1000)-300;
      const chat={id:'dm-piper',name:'Piper',members:['piper']};
      const other={id:'dm-izabella',name:'Izabella',members:['izabella']};
      const shared={id:'server-team',name:'Team',members:['piper'],shared:true,me:'person:me',
        participants:[{id:'person:me',kind:'person',account:'me',name:'You'},{id:'bot:me:piper',kind:'bot',bot_id:'piper',name:'Piper',account:'me'}]};
      const run={id:'working',bot_id:'piper',chat_id:chat.id,status:'running',created:now,prompt:'Draft a report',output:'',error:''};
      const runs=[run],messages=[{seq:1,sender:'user',kind:'message',text:run.prompt,created:now}];
      function progress(text){
        const seq=messages.length+1;
        messages.push({seq,sender:'piper',kind:'assistant',run_id:run.id,text,created:now+seq});
      }
      for(let i=0;i<22;i++)progress('Reviewing section '+(i+1));
      let offPage=false;
      p.on('pageerror',e=>errors.push(e.message));
      await p.addInitScript(({token,platform})=>{
        sessionStorage.setItem('kindred-token',token);
        window.__KINDRED_DESKTOP={platform};
        window.__TAURI__={core:{invoke:async()=>null}};
      },{token,platform});
      await p.route(origin+'/app.js',r=>r.fulfill({contentType:'text/javascript',
        body:fs.readFileSync(path.resolve(__dirname,'../../ui/app.js'),'utf8')+
          '\nwindow.queueFixture={refresh:()=>refresh(true),choose:id=>id.startsWith("dm-")?chooseBot(state.bots.find(b=>"dm-"+b.id===id)):chooseChat(state.chats.find(c=>c.id===id)),ready:()=>state.chats.length===3,runs:()=>state.allRuns};'}));
      await p.route(origin+'/api/**',r=>{
        const req=r.request(),name=new URL(req.url()).pathname.slice(4),send=json=>r.fulfill({json});
        if(name==='/settings')return send({name:'You',theme:mac?'dark':'light',reduced_motion:true,approval_mode:'auto'});
        if(name==='/chats')return send([chat,other,shared]);
        if(name==='/server-chats/'+shared.id)return send({chat:shared,messages:[],workers:[]});
        if(name==='/runs')return send(runs);
        if(name.startsWith('/runs/'))return send({run:runs.find(x=>name.endsWith(x.id)),events:[],approvals:[],attachments:[]});
        if(name==='/bots')return send([chat,other].map(c=>({id:c.members[0],name:c.name,memory:'',provider:'codex',model:'test',profile:{shape:'round',color:'#2475ff'}})));
        if(name==='/chats/'+other.id)return send({chat:other,messages:[{seq:101,sender:'izabella',text:'Other conversation',kind:'message',created:now}]});
        if(name==='/chats/'+chat.id){
          const outside=offPage?messages.filter(m=>m.delivery?.[0].mode==='queue'&&m.delivery[0].status==='queued'):[];
          return send({chat,messages:messages.filter(m=>!outside.includes(m)),queued_messages:outside});
        }
        if(name==='/chats/'+chat.id+'/messages'){
          const body=req.postDataJSON(),seq=messages.length+1;
          writes.push(body);
          const next={...run,id:'next-'+seq,prompt:body.prompt,status:'queued',created:now+seq};
          runs.push(next);
          messages.push({seq,sender:'user',kind:'message',text:body.prompt,created:now+seq,
            delivery:[{bot_id:'piper',run_id:next.id,status:'queued',mode:body.delivery_mode}]});
          return send({runs:[next.id]});
        }
        return r.continue();
      });
      const editor=p.locator('#prompt'),send=p.locator('#send'),list=p.locator('#queued-messages');
      const label=()=>send.getAttribute('aria-label');
      const open=async()=>{
        await p.goto(origin);await p.waitForFunction(()=>window.queueFixture?.ready());
        await p.evaluate(()=>queueFixture.choose('dm-piper'));await editor.waitFor();
      };
      const sent=()=>p.waitForFunction(()=>!document.getElementById('prompt').value&&!document.getElementById('send').disabled);
      const refresh=()=>p.evaluate(()=>queueFixture.refresh());
      await open();
      await editor.fill('Include the client timeline next.');
      const arrow=await send.locator('path').getAttribute('d');
      await p.keyboard.down(modifier);
      assert.equal(await label(),'Queue message');
      assert.notEqual(await send.locator('path').getAttribute('d'),arrow);
      await p.evaluate(()=>window.dispatchEvent(new Event('blur')));
      assert.equal(await label(),'Send message');
      await p.keyboard.up(modifier);
      // A composing Enter accepts the input method candidate, never the draft.
      await editor.dispatchEvent('keydown',{key:'Enter',isComposing:true,metaKey:mac,ctrlKey:!mac});
      assert.equal(writes.length,0);
      await editor.press(modifier+'+Enter');await sent();
      assert.equal(writes.length,1);assert.equal(writes[0].delivery_mode,'queue');
      assert.equal(await label(),'Send message');assert.equal(await send.locator('path').getAttribute('d'),arrow);
      const bubble=list.locator('.queued-message').first();
      await bubble.waitFor();
      assert.equal(await p.locator('#content').getByText(writes[0].prompt).count(),0);
      assert.equal(await bubble.evaluate(n=>getComputedStyle(n).borderStyle),'dashed');
      const first=await bubble.boundingBox(),form=await p.locator('#composer').boundingBox();
      assert(Math.abs(first.x-form.x-10)<2&&Math.abs(first.x+first.width-form.x-form.width+10)<2,
        'Queued drafts span the composer with equal insets');
      const queue=await list.boundingBox();
      assert(Math.abs(queue.y+queue.height-form.y)<=1,'Queue meets the top of the composer');
      assert(await bubble.evaluate(row=>{
        const r=row.getBoundingClientRect();
        return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('button')===row.querySelector('button');
      }),'An edit can start anywhere on the queued draft');
      assert(first.y+first.height<form.y);
      await bubble.evaluate(n=>n.dataset.testStable='yes');
      for(let i=0;i<12;i++)progress('Adding a new paragraph '+i);
      await refresh();await p.getByText('Adding a new paragraph 11',{exact:true}).waitFor();
      assert.equal(await bubble.getAttribute('data-test-stable'),'yes','streaming must preserve the preview node');
      assert(Math.abs((await bubble.boundingBox()).y-first.y)<1);
      const last=await p.getByText('Adding a new paragraph 11',{exact:true}).boundingBox();
      assert(last.y+last.height<=first.y,'streamed text clears the queue');
      await editor.fill('Then write the executive summary.');
      await p.keyboard.down(modifier);
      if(process.env.KINDRED_TEST_ARTIFACTS)await p.screenshot({path:path.join(process.env.KINDRED_TEST_ARTIFACTS,'queue-'+platform+'.png')});
      await send.click();await p.keyboard.up(modifier);await sent();
      assert.deepEqual(writes.map(w=>w.delivery_mode),['queue','queue']);
      assert.deepEqual(await list.locator('.queued-text').allTextContents(),writes.map(w=>w.prompt));
      await editor.fill('Use the project notes already in this chat.');
      await editor.press('Enter');await sent();
      assert.equal(writes[2].delivery_mode,'steer');
      await p.locator('#content').getByText(writes[2].prompt,{exact:true}).waitFor();
      await p.evaluate(()=>queueFixture.choose('dm-izabella'));await p.getByText('Other conversation').waitFor();
      assert(await list.isHidden());await p.keyboard.down(modifier);assert.equal(await label(),'Send message');await p.keyboard.up(modifier);
      offPage=true;await open();await bubble.waitFor();
      assert.deepEqual(await list.locator('.queued-text').allTextContents(),writes.slice(0,2).map(w=>w.prompt));
      offPage=false;
      for(let i=0;i<2;i++){
        runs[i].status='completed';runs[i+1].status='running';
        messages.find(m=>m.text===writes[i].prompt).delivery[0].status='running';
        await refresh();
        await p.locator('#content').getByText(writes[i].prompt,{exact:true}).waitFor();
        assert.equal(await list.locator('.queued-message').count(),1-i);
        assert.equal(await p.getByText(writes[i].prompt,{exact:true}).count(),1);
      }
      assert(await list.isHidden());
      // A forced refresh can coalesce with a poll already in flight. Wait
      // for the new run snapshot before testing idle and shared-room actions.
      for(const r of runs)r.status='completed';
      await refresh();
      await p.waitForFunction(()=>queueFixture.runs().every(r=>r.status==='completed'));
      await p.keyboard.down(modifier);assert.equal(await label(),'Send message');await p.keyboard.up(modifier);
      runs.push({...run,id:'shared-run',chat_id:shared.id,status:'running'});
      await refresh();
      await p.waitForFunction(()=>queueFixture.runs().some(r=>r.id==='shared-run'));
      await p.evaluate(()=>queueFixture.choose('server-team'));
      await p.keyboard.down(modifier);assert.equal(await label(),'Send message');await p.keyboard.up(modifier);
      assert.deepEqual(errors,[]);
      await p.close();
    }
    console.log(engine+' command queue passed. Checked keyboard, click, blur, streaming, ordered pickup, normal steer, chat scope and reload.');
  }finally{await browser.close();server.closeAllConnections();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;server.closeAllConnections();server.close();});
