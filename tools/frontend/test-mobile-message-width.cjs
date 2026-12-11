const {chromium,webkit}=require(process.env.KINDRED_PLAYWRIGHT_MODULE||'playwright');
const {server,token}=require('./fixtures/desktop.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const artifacts=process.env.KINDRED_TEST_ARTIFACTS||path.resolve(__dirname,'../../test-results');fs.mkdirSync(artifacts,{recursive:true});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
 const engine=process.env.WEBKIT?'webkit':'chromium',browser=await(process.env.WEBKIT?webkit:chromium).launch(process.env.WEBKIT?{headless:true}:{headless:true});
 try{
  const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,...(process.env.WEBKIT?{}:{isMobile:true})}),p=await context.newPage(),errors=[],sent=[],reacted=[];p.setDefaultTimeout(16000);p.on('pageerror',e=>errors.push(e.message));
  const bots=['Piper','Izabella'].map((name,i)=>({id:'b'+i,name,memory:'',provider:'codex',profile:{shape:i?'capsule':'cloud',color:i?'#ff9638':'#2475ff'}}));
  const chat={id:'pair',name:'Piper, Izabella',members:['b0','b1'],pinned:true,archived:false},chats=[...bots.map(b=>({id:'dm-'+b.id,name:b.name,members:[b.id],archived:false})),chat];
  let settings={name:'CZ',theme:'dark',reduced_motion:false,approval_mode:'auto'},failSend=false;
  const now=Math.floor(Date.now()/1000),messages=[['b0','Good. Empty of real mail is the right first pass.'],['b1',"Thanks. I’ll ping the room if something real lands."],['user','Keep me posted.']].map(([sender,text],i)=>({seq:i+1,sender,text,kind:'message',created:now+i,reactions:[]}));
  await context.addInitScript(t=>{window.__KINDRED_MOBILE=true;sessionStorage.setItem('kindred-token',t);Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{if(window.fixtureCopyFails)throw new Error('Clipboard denied');window.fixtureCopied=text;}}});},token);
  await context.route(origin+'/api/**',async route=>{
   const req=route.request(),url=new URL(req.url()),name=url.pathname.slice(4),send=json=>route.fulfill({json});
   if(name==='/settings')return send(settings);if(name==='/bots')return send(bots);if(name==='/chats')return send(chats);if(name==='/runs')return send([]);if(name==='/activity')return send({});
   let match=name.match(/^\/chats\/([^/]+)\/messages\/(\d+)\/reaction$/);
   if(match){const body=req.postDataJSON(),m=messages.find(m=>m.seq===Number(match[2]));reacted.push({chat:match[1],seq:m.seq,...body});m.reactions=m.reactions.filter(r=>!r.user);if(body.emoji)m.reactions.push({user:true,emoji:body.emoji});return send({ok:true});}
   match=name.match(/^\/chats\/([^/]+)\/messages$/);
   if(match){const body=req.postDataJSON();if(failSend){failSend=false;return route.fulfill({status:400,json:{error:'Fixture send failed'}});}sent.push({chat:match[1],...body});const quote=messages.find(m=>m.seq===body.reply_to);messages.push({seq:Math.max(...messages.map(m=>m.seq))+1,sender:'user',text:body.prompt,kind:'message',created:now+messages.length,reactions:[],reply_to:quote?{seq:quote.seq,sender:quote.sender,author:bots.find(b=>b.id===quote.sender)?.name||'You',text:quote.text,...(body.reply_excerpt?{excerpt:body.reply_excerpt}:{})}:undefined});return send({runs:[]});}
   match=name.match(/^\/chats\/([^/]+)$/);
   if(match){const c=chats.find(c=>c.id===match[1]),all=c.id==='pair'?messages:[],before=Number(url.searchParams.get('before')),after=Number(url.searchParams.get('after')),inclusive=url.searchParams.get('inclusive')==='true',limit=Number(url.searchParams.get('limit')||50);let rows=all.filter(m=>(!before||(inclusive?m.seq<=before:m.seq<before))&&(!after||(inclusive?m.seq>=after:m.seq>after)));rows=after?rows.slice(0,limit):rows.slice(-limit);return send({chat:c,messages:rows,page:{has_before:all.some(m=>m.seq<rows[0]?.seq),has_after:all.some(m=>m.seq>rows.at(-1)?.seq)}});}
   return route.continue();
  });
  // Phone layout: message actions are hidden, and bot text must keep its full bubble width.
  await p.setViewportSize({width:1100,height:844});await p.goto(origin);await p.locator('#pinned-bots').getByRole('button',{name:'#piper-izabella',exact:true}).evaluate(n=>n.click());await p.setViewportSize({width:390,height:844});
  await p.locator('[data-message="1"] .message-bubble').waitFor();await p.waitForFunction(()=>document.documentElement.hasAttribute('data-kindred-mobile-messages'));await p.waitForTimeout(300);
  const widths=await p.locator('#content .message-group[data-message]').evaluateAll(groups=>groups.map(g=>{const b=g.querySelector('.message-bubble').getBoundingClientRect();const more=[...g.querySelectorAll('button')].find(x=>/show more/i.test(x.textContent)&&x.getClientRects().length);return {seq:g.dataset.message,width:Math.round(b.width),height:Math.round(b.height),more:!!more,anchor:g.querySelector('.message-actions-anchor')?getComputedStyle(g.querySelector('.message-actions-anchor')).display:'none'};}));
  await p.screenshot({path:path.join(artifacts,engine+'-mobile-messages.png')});
  for(const w of widths){assert(w.width>150,'Bubble keeps its width: '+JSON.stringify(w));assert(!w.more,'No stray Show more: '+JSON.stringify(w));assert.equal(w.anchor,'none');}
  assert.deepEqual(errors,[]);console.log(JSON.stringify({passed:true,engine,widths}));
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exit(1);});
