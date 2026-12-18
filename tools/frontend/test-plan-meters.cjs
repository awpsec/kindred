const {chromium,webkit}=require(process.env.KINDRED_PLAYWRIGHT_MODULE||'playwright');
const {server,token}=require('./fixtures/desktop.cjs');
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');

(async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const origin='http://127.0.0.1:'+server.address().port;
  const browser=await(process.env.WEBKIT?webkit:chromium).launch();
  try{
    const page=await browser.newPage({viewport:{width:1200,height:900},timezoneId:'America/New_York'});
    page.setDefaultTimeout(10000);
    const errors=[],hits=[],now=Math.floor(Date.now()/1000);
    const slots=[{id:'',nickname:'Personal'},{id:'work',nickname:'Work'}];
    const codex={id:'codex',name:'Codex',kind:'subscription',accounts:slots};
    const providers=[codex,
      {id:'claude-code',name:'Claude Code',kind:'subscription',has_usage:true},
      {id:'kimi-code',name:'Kimi Code',kind:'subscription'},
      {id:'opencode-go',name:'OpenCode Go',kind:'api',connected:true},
      {id:'opencode',name:'OpenCode Zen',kind:'api',connected:true}];
    let resetTest=false,afterReset=false,online=true;
    page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(t=>sessionStorage.setItem('kindred-token',t),token);
    await page.route('**/api/**',r=>{
      const url=new URL(r.request().url()),name=url.pathname.slice(4),send=json=>r.fulfill({json});
      const slot=url.searchParams.get('account_id')||'';
      hits.push(name+(slot?'#'+slot:''));
      if(name==='/providers')return send({providers});
      if(name==='/codex/account')return send({account:online?{type:'chatgpt'}:null});
      if(name==='/codex/usage'){
        if(!online)return send({account:null,limits:null});
        const limits={rateLimits:{primary:{usedPercent:89,windowDurationMins:300}},
          rateLimitsByLimitId:{codex:{
            primary:{usedPercent:slot?90:28,windowDurationMins:300,resetsAt:now+7200},
            secondary:{usedPercent:slot?100:54,windowDurationMins:10080,resetsAt:now+259200}
          }}};
        if(!slot)limits.rateLimitsByLimitId.spark={limitName:'Spark',primary:{usedPercent:29,windowDurationMins:60,resetsAt:now+1800}};
        return send({account:{type:'chatgpt',planType:slot?'team':'plus'},limits});
      }
      if(name.endsWith('/account'))return send({connected:true});
      if(name==='/provider-cli/claude-code/usage')return send({connected:true,usage_cached:true,windows:[
        {label:'5 hours',used:.425,limit:1,minutes:300,resets_at:now+7200},
        {label:'Weekly',used:null,limit:1},{label:'Weekly · Sonnet',used:.998,limit:1},
        {label:'Extra usage',used:1,limit:0},{label:'Missing',used:'',limit:1},
        {label:'Expired',used:0,limit:1,resets_at:now-5},{label:'Negative',used:-1,limit:1}]});
      if(name==='/provider-cli/kimi-code/usage')return send({connected:true,windows:[
        {label:'Weekly',used:9,limit:12,reset_hint:'Resets in 4 days'},
        {label:'Monthly',used:0,limit:3},{label:'Long '+('m'.repeat(50)),used:120,limit:100}]});
      if(name==='/opencode/opencode-go/usage'){
        assert.equal(r.request().method(),'GET');
        if(resetTest&&!afterReset){
          afterReset=true;
          return send({windows:[{label:'5 hours',used:100,limit:100,resets_at:Math.floor(Date.now()/1000)+2}]});
        }
        return send({windows:[{label:'5 hours',used:30,limit:100,resets_at:now+10000},
          {label:'Weekly',used:100,limit:100},{label:'Monthly',used:50,limit:100}]});
      }
      if(name==='/providers/claude-code/usage')return r.fulfill({status:503,json:{error:'offline'}});
      if(name.endsWith('/usage'))return send({bots:[]});
      return r.continue();
    });
    const menu=async()=>{
      await page.locator('#identity-button').click();
      await page.getByRole('menuitem',{name:'Usage',exact:true}).hover();
    };
    const item=name=>page.locator('.provider-usage-list').getByRole('button',{name,exact:true});
    const detail=page.locator('.provider-usage-detail:not([hidden])');
    async function visit(name){
      await menu();await item(name).hover();
      await detail.locator('[role=meter]').first().waitFor();
    }
    const close=()=>page.keyboard.press('Escape');
    const meters=async(container,expected)=>{
      await container.locator('[role=meter]').nth(expected.length-1).waitFor();
      const values=await container.locator('[role=meter]').evaluateAll(nodes=>nodes.map(n=>{
        const fill=n.querySelector('i');
        return [Number(n.getAttribute('aria-valuenow')),parseFloat(fill.style.width),n.getAttribute('aria-valuetext'),fill.getBoundingClientRect().width/n.getBoundingClientRect().width];
      }));
      assert.deepEqual(values.map(v=>v[0]),expected);
      for(const [left,width,value,fraction] of values){
        assert.equal(left,width);assert(Math.abs(fraction-left/100)<.002);
        assert(value.endsWith('% left')||value.endsWith('% remaining'));
      }
    };
    const settings=async()=>{
      await page.locator('#identity-button').click();
      await page.getByRole('menuitem',{name:'Settings',exact:true}).click();
      await page.locator('#settings-dialog').getByRole('button',{name:'Connections',exact:true}).click();
    };
    const row=id=>page.locator('.ai-account[data-provider="'+id+'"]');
    const shot=async(n,name)=>{
      if(process.env.KINDRED_TEST_ARTIFACTS){
        fs.mkdirSync(process.env.KINDRED_TEST_ARTIFACTS,{recursive:true});
        await n.screenshot({path:path.join(process.env.KINDRED_TEST_ARTIFACTS,name+'.png')});
      }
    };
    await page.goto(origin);await page.locator('#prompt').waitFor();
    // Limits are read once in the background so the menu can show them at once.
    await page.waitForFunction(()=>{const saved=JSON.parse(localStorage.getItem('kindred-plan-limits')||'{}');return saved.codex&&saved['codex#work']&&saved['opencode-go'];});
    assert(hits.filter(x=>x.startsWith('/opencode/opencode-go/usage')).length<=1,'At most one background plan request per account');
    await page.evaluate(()=>{window.limitsLoading=false;new MutationObserver(()=>{if(/Loading limits/.test(document.querySelector('.provider-usage-list')?.textContent||''))window.limitsLoading=true;}).observe(document.body,{childList:true,subtree:true,characterData:true});});
    await visit('Codex');assert(await detail.locator('[role=meter]').count()>0,'Saved limits show at once');await meters(detail,[72,46,71,10,0]);
    assert.equal(await page.evaluate(()=>window.limitsLoading),false,'No loading placeholder once limits were read');
    assert(hits.includes('/codex/usage#work'));
    assert.equal(await detail.getByText('Spark',{exact:true}).count(),1);
    const resets=await detail.locator('.window-reset').allTextContents();assert.equal(resets.length,5);
    await shot(detail,'codex-usage');await close();
    await visit('Claude Code');await detail.getByText(/history is temporarily unavailable/).waitFor();
    await meters(detail,[57.5,.2]);
    assert.equal(await detail.getByText('Not reported',{exact:true}).count(),5);
    await detail.getByText(/saved limits/).waitFor();await detail.getByText('<1% remaining',{exact:true}).waitFor();
    await detail.getByText('58% remaining',{exact:true}).waitFor();await close();
    await visit('Kimi Code');await meters(detail,[25,100,0]);await detail.getByText('Resets in 4 days').waitFor();await close();
    resetTest=true;await visit('OpenCode Go');
    await detail.getByText('0% remaining',{exact:true}).waitFor();
    await meters(detail,[70,0,50]);await detail.getByText('Monthly').waitFor();await close();
    // Background read, the refresh on opening, then the refresh at reset.
    assert.equal(hits.filter(x=>x==='/opencode/opencode-go/usage').length,3,'Refresh a visible meter on reset');
    await settings();const c=row('codex');await c.locator(':scope>summary').click();
    await meters(c,[72,46,71,10,0]);
    assert.deepEqual(await c.locator('.window-reset').allTextContents(),resets);
    await shot(c,'codex-accounts');
    await row('claude-code').locator(':scope>summary').click();
    await meters(row('claude-code'),[57.5,.2]);await row('claude-code').getByText('58% left').waitFor();
    await row('claude-code').getByText(/saved limits/).waitFor();
    await row('kimi-code').locator(':scope>summary').click();await meters(row('kimi-code'),[25,100,0]);
    await row('kimi-code').getByText('Resets in 4 days').waitFor();
    const oc=page.locator('.ai-account').filter({has:page.locator('[aria-label="OpenCode plan"]')});
    await oc.locator(':scope>summary').click();await meters(oc,[70,0,50]);
    await oc.locator('select').selectOption('opencode');assert.equal(await oc.locator('[role=meter]').count(),0);
    for(const width of [912,390]){
      await page.setViewportSize({width,height:860});await page.evaluate(()=>KindredReadingSize.set(150));
      assert(await page.locator('.subscription-meters').evaluateAll(nodes=>nodes.every(n=>n.scrollWidth<=n.clientWidth+1)));
    }
    await page.setViewportSize({width:1200,height:900});await page.evaluate(()=>KindredReadingSize.set(100));
    await page.evaluate(()=>document.querySelector('#settings-dialog').close());
    codex.accounts=slots.slice(0,1);
    await page.reload();await page.locator('#prompt').waitFor();await visit('Codex');
    await meters(detail,[72,46,71]);await detail.getByText('ChatGPT Plus').waitFor();await close();
    online=false;await page.reload();await page.locator('#prompt').waitFor();await settings();
    await row('codex').locator(':scope>summary').click();await row('codex').getByText('No subscription connected').waitFor();
    await page.evaluate(()=>document.querySelector('#settings-dialog').close());await menu();
    await item('OpenCode Go').waitFor();assert.equal(await item('Codex').count(),0,'A saved slot alone must not connect the provider');
    assert.deepEqual(errors,[]);
    console.log('Plan meters passed for Codex, Claude, Kimi and OpenCode Go.');
  }finally{await browser.close();server.closeAllConnections();server.close();}
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
