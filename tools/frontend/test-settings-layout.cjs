const {chromium,webkit}=require(process.env.KINDRED_PLAYWRIGHT_MODULE||'playwright');
const {server,token}=require('./fixtures/desktop.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const engine=process.env.WEBKIT?'webkit':'chromium';
const out=process.env.KINDRED_TEST_ARTIFACTS;
const pages=[
  ['general','.general-settings-form'],
  ['connections','.ai-account[data-provider=codex]'],
  ['routines','.monitor-row'],
  ['skills','.skill-row'],
  ['archived','.archived-bot-row'],
  ['bot-computer','.computer-settings-section .resource-row'],
];
async function fixture(page,origin){
  const now=Math.floor(Date.now()/1000);
  const bot={id:'piper',name:'Piper',provider:'codex',model:'test',profile:{label:'Assistant'}};
  const archived={...bot,id:'atlas',name:'Atlas',profile:{archived:true,label:'Travel and scheduling'}};
  const data={
    '/bots':[bot,archived],
    '/chats':[{id:'dm-piper',name:'Piper',members:['piper']},{id:'travel',name:'Conference travel and reservations',archived:true,members:['piper']}],
    '/routines':[{id:'brief',bot_id:'piper',name:'Morning briefing',prompt:'Summarize today’s calendar.',enabled:true,next_run:now+7200,interval_seconds:86400,schedule:{timezone:'America/New_York',days:[1,2,3,4,5],start:'09:00',end:'09:00',every_minutes:1440}}],
    '/inbox-monitors':{connections:[{id:'primary',status:'connected',name:'Work'}],items:[{id:'inbox',bot_id:'piper',account_id:'primary',mailbox:'scheduling.team@example.com',status:'fast',enabled:true,checked_at:now,next_check:now+15}]},
    '/slack-monitoring':{connections:[],items:[]},
    '/composio':{configured:false,apps:[]},
    '/providers':{providers:[{id:'codex',name:'Codex',kind:'subscription',accounts:[{id:'',nickname:'Personal'}]},{id:'openrouter',name:'OpenRouter',kind:'api',connected:false}]},
    '/codex/account':{account:{type:'chatgpt'}},
    '/codex/usage':{account:{type:'chatgpt',planType:'plus'},limits:{rateLimits:{primary:{windowDurationMins:300,usedPercent:28,resetsAt:now+7200}}}},
    '/connections/decisions':{configured:false},
    '/voice/settings':{configured:false,voices:[],pace:'normal'},
    '/skills':[{name:'Prepare a project update',body:'Collect highlights.',description:'Summarize progress and next steps for the team.'}],
    '/commands':[{skill_name:'Prepare a project update',usage:'/project-update'},{name:'new-skill',usage:'/new-skill [description]',source:'built-in',description:'Create a reusable workflow.'}],
    '/computer/state':{state:'running'},
    '/computer/resources':{cpu_percent:12,cpus:4,memory_used:2e9,memory_total:8e9,disk_used:6e9,disk_total:30e9,uptime_seconds:14400,sampled_at:now},
    '/computer/maintenance':{enabled:true,phase:'idle',requested:false,error:'',detail:''}
  };
  await page.route(origin+'/api/**',route=>{
    const name=new URL(route.request().url()).pathname.slice(4);
    return data[name]?route.fulfill({json:data[name]}):route.continue();
  });
  await page.addInitScript(t=>sessionStorage.setItem('kindred-token',t),token);
}
function geometry(){
  const content=document.querySelector('#settings-content'),dialog=document.querySelector('#settings-dialog');
  const bad=[],rect=content.getBoundingClientRect();
  if(content.scrollWidth>content.clientWidth+1)bad.push('content scrolls horizontally by '+(content.scrollWidth-content.clientWidth)+'px');
  for(const n of content.querySelectorAll('button,input,select,textarea,summary,.setting-row,.settings-pane,.skill-row,.archived-bot-row,.routine-card,.monitor-row,.subscription-window')){
    const r=n.getBoundingClientRect();
    if(!r.width||!r.height||!n.checkVisibility())continue;
    const name=(n.className||n.tagName)+' '+(n.getAttribute('aria-label')||n.textContent.trim()).slice(0,42);
    for(let box=n.parentElement;box&&box!==content;box=box.parentElement){
      if(getComputedStyle(box).overflowX==='hidden'){
        const b=box.getBoundingClientRect();
        if(r.left<b.left-1||r.right>b.right+1)bad.push(name+' clipped by '+box.className);
      }
    }
    if(r.left<rect.left-1||r.right>rect.right+1)bad.push(name+' outside content');
    if(!n.matches('input,textarea,select')&&n.scrollWidth>n.clientWidth+2)bad.push(name+' overflows by '+(n.scrollWidth-n.clientWidth)+'px');
  }
  // Playwright can scroll overflow:hidden ancestors to click an inaccessible
  // tab. The navigation should scroll independently of the dialog itself.
  if(dialog.scrollTop>1)bad.push('Using a tab moved the entire dialog');
  const mailbox=content.querySelector('.monitor-mailbox');
  if(mailbox?.checkVisibility()&&mailbox.clientWidth<parseFloat(getComputedStyle(mailbox).fontSize)*3)bad.push('Only '+mailbox.clientWidth+'px for a mailbox address');
  return bad;
}
(async()=>{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const origin='http://127.0.0.1:'+server.address().port;
  const browser=await({chromium,webkit}[engine]).launch();
  try {
    if(out)fs.mkdirSync(out,{recursive:true});
    const page=await browser.newPage({viewport:{width:1200,height:900},reducedMotion:'reduce'}),errors=[],issues=[];
    page.setDefaultTimeout(15000);
    page.on('pageerror',e=>errors.push(e.message));
    await fixture(page,origin);
    await page.goto(origin);await page.locator('#identity-button').click();
    await page.getByRole('menuitem',{name:'Settings',exact:true}).click();
    const dialog=page.locator('#settings-dialog'),content=page.locator('#settings-content');
    for(const [width,height,scale] of [[1200,900,100],[768,780,150],[601,780,150],[390,780,100],[390,780,150],[320,780,150],[844,390,150]]){
      await page.setViewportSize({width,height});
      await page.evaluate(({width,scale})=>{
        KindredReadingSize.set(scale);
        document.documentElement.dataset.theme=width===768||width===390?'light':'dark';
      },{width,scale});
      for(const [id,ready] of pages){
        const tab=dialog.locator('[data-settings-page="'+id+'"]');
        await tab.click();await content.locator(ready).first().waitFor();
        assert.equal(await tab.getAttribute('aria-current'),'page');
        if(id==='connections'){
          await content.locator('.ai-account[data-provider=codex]>summary').click();
          await content.locator('.subscription-window').first().waitFor();
        }
        await content.evaluate(async n=>{
          await document.fonts.ready;
          await Promise.all(n.getAnimations().map(a=>a.finished.catch(()=>{})));
        });
        const issuesHere=await page.evaluate(geometry);
        if(issuesHere.length){issues.push({width,scale,id,issuesHere});console.log(JSON.stringify(issues.at(-1)));}
        if(out)await dialog.screenshot({path:path.join(out,engine+'-'+width+'-'+scale+'-'+id+'.png')});
        if(id==='connections'||id==='general'){
          const section=id==='general'?'.voice-options':'.gmail-account';
          const inside=id==='general'?'.voice-pace':'.monitor-mailbox';
          await content.locator(section+'>summary').click();
          await content.locator(section+' '+inside).first().waitFor();
          if(id==='connections')assert.equal(await content.locator('.gmail-account .account-state').textContent(),'1 account · 1 monitor');
          const expanded=await page.evaluate(geometry);
          if(expanded.length){issues.push({width,scale,section,expanded});console.log(JSON.stringify(issues.at(-1)));}
        }
      }
    }
    assert.deepEqual(errors,[]);assert.deepEqual(issues,[]);
    console.log(engine+' settings navigation and layout passed at desktop, tablet and phone widths.');
  }finally{await browser.close();server.closeAllConnections();server.close();}
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
