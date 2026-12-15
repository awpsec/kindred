// Design review captures from the real UI, using only local synthetic accounts.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium,webkit}=require(process.env.KINDRED_PLAYWRIGHT_MODULE||'playwright');
const {server,token}=require('./fixtures/desktop.cjs');
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const engine=process.env.WEBKIT?'webkit':'chromium',browser=await({chromium,webkit}[engine]).launch(),out=process.env.KINDRED_TEST_ARTIFACTS||path.resolve('test-results/appearance-preview');fs.mkdirSync(out,{recursive:true});
 try{
  const page=await browser.newPage({viewport:{width:1360,height:960},deviceScaleFactor:1}),errors=[];page.on('pageerror',e=>{errors.push(e.message);console.log('Page error:',e.message);});
  await page.addInitScript(t=>sessionStorage.setItem('kindred-token',t),token);
  const now=Math.floor(Date.now()/1000);
  await page.route('**/api/runs',r=>r.fulfill({json:[]}));
  await page.route('**/api/chats/dm-piper*',r=>r.fulfill({json:{chat:{id:'dm-piper',name:'Piper',members:['piper']},messages:[
   {seq:1,sender:'user',text:'Can you help me organize the ideas for the next project?',kind:'message',run_id:'',created:now-300},
   {seq:2,sender:'piper',text:'Absolutely. I can collect the notes, turn them into a clear outline, and bring you a first draft to review.',kind:'message',run_id:'',created:now-260},
   {seq:3,sender:'user',text:'Start with a short outline. Keep it simple and leave space for us to explore.',kind:'message',run_id:'',created:now-180},
   {seq:4,sender:'piper',text:'I’d start with three questions:\n\n- What do we want to make easier?\n- Who are we making it for?\n- What would a useful first version look like?\n\nWe can build the rest around those answers.',kind:'message',run_id:'',created:now-120}
  ]}}));
  console.log('Opening fixture');await page.goto('http://127.0.0.1:'+server.address().port,{waitUntil:'domcontentloaded'});await page.locator('#bots').getByRole('button',{name:'Piper',exact:true}).waitFor();console.log('Opening settings');await page.locator('#settings-button').evaluate(n=>n.click());
  const accent=page.locator('select[aria-label="Accent color"]');await accent.waitFor();
  const theme=page.getByRole('combobox',{name:'Theme',exact:true});
  const tiles=page.getByRole('group',{name:'Theme previews'}),sample=page.getByRole('group',{name:'Sample conversation'});
  const reply=sample.locator('.appearance-reply'),sent=sample.locator('.appearance-sent');
  const size=page.getByRole('combobox',{name:'Text size'}),style=page.getByRole('combobox',{name:'Bot messages'});
  const save=async change=>{
   const [response]=await Promise.all([page.waitForResponse(r=>r.url().endsWith('/api/settings')&&r.request().method()==='PUT'),change()]);
   assert(response.ok());return response.json();
  };
  const background=el=>el.evaluate(n=>getComputedStyle(n).backgroundColor);
  assert.deepEqual(await tiles.getByRole('button').allTextContents(),['Light','Dark','Auto']);
  assert.equal(await tiles.getByRole('button',{pressed:true}).innerText(),'Dark');
  assert.equal(await sample.locator('strong').innerText(),'Piper');
  assert.equal(await sample.locator('.character').getAttribute('data-bot-id'),'piper');
  assert.equal(await background(sent),await background(page.locator('.accent-control .accent-swatch')));
  const auto=tiles.getByRole('button',{name:'Auto'});
  await auto.focus();assert.equal((await save(()=>auto.press('Space'))).theme,'system');
  assert.equal(await auto.getAttribute('aria-pressed'),'true');assert.equal(await theme.inputValue(),'system');
  for(const colorScheme of ['light','dark']){
   await page.emulateMedia({colorScheme});
   await page.waitForFunction(mode=>document.documentElement.dataset.theme===mode,colorScheme);
   assert.equal(await auto.getAttribute('aria-pressed'),'true');
  }
  const original=await size.inputValue();
  for(const scale of ['100','115','125','150']){
   await size.selectOption(scale);
   assert.equal(await reply.evaluate(n=>parseFloat(getComputedStyle(n).fontSize)),15*Number(scale)/100);
  }
  await size.selectOption(original);await style.selectOption('prose');
  assert.equal(await background(reply),'rgba(0, 0, 0, 0)');
  await style.selectOption('bubbles');assert.notEqual(await background(reply),'rgba(0, 0, 0, 0)');
  const motion=page.getByRole('switch',{name:'Reduce motion',exact:true});
  await save(()=>motion.check());
  assert.equal(await sample.evaluate(n=>n.getAnimations({subtree:true}).filter(a=>a.playState==='running').length),0);
  await save(()=>motion.uncheck());
  for(const mode of ['dark','light']){
   console.log('Capturing '+mode);
   const card=tiles.locator('button[value="'+mode+'"]');
   assert.equal((await save(()=>mode==='dark'?card.click():theme.selectOption(mode))).theme,mode);
   assert.equal(await card.getAttribute('aria-pressed'),'true');assert.equal(await theme.inputValue(),mode);
   assert.equal(await page.locator('html').getAttribute('data-theme'),mode);
   const filter=await page.locator('.settings-header-art').evaluate(n=>getComputedStyle(n).filter);assert.equal(filter,mode==='dark'?'grayscale(1)':'none');
   const artwork=page.locator('.settings-header-art');
   const beforeArt=await artwork.evaluate(n=>({svg:n.innerHTML,x:n.getBoundingClientRect().x,width:n.getBoundingClientRect().width}));
   await page.locator('.settings-nav').getByRole('button',{name:'Archived',exact:true}).click();
   await page.waitForTimeout(200);
   await page.locator('.settings-nav').getByRole('button',{name:'General',exact:true}).click();
   await page.waitForTimeout(200);
   assert.deepEqual(await artwork.evaluate(n=>({svg:n.innerHTML,x:n.getBoundingClientRect().x,width:n.getBoundingClientRect().width})),beforeArt,'Header artwork must remain still across tabs');
   assert.equal(await artwork.evaluate(n=>getComputedStyle(n).opacity),mode==='dark'?'0.24':'0.65');
   await page.locator('#settings-dialog').screenshot({path:path.join(out,'general-'+mode+'.png')});
   await accent.click();await page.getByRole('listbox',{name:'Accent color'}).waitFor();
   assert.deepEqual(await page.locator('.themed-select-option .accent-swatch + span').allTextContents(),['Bot based','Monochrome','Blue','Green','Orange','Purple','Pink']);
   await page.locator('#settings-dialog').screenshot({path:path.join(out,'accent-menu-'+mode+'.png')});
   await page.getByRole('listbox',{name:'Accent color'}).getByRole('option',{name:'Blue',exact:true}).click();await page.waitForTimeout(650);
   assert.equal(await page.locator('html').getAttribute('data-accent'),'blue');
   assert.equal(await background(sent),'rgb(23, 107, 209)');
   await page.locator('#settings-close').click();await page.waitForTimeout(250);
   await page.locator('#prompt').fill('That sounds good. Let’s work through the first question.');
   await page.screenshot({path:path.join(out,'chat-blue-'+mode+'.png')});
   await page.locator('#bot-details').click();await page.locator('#details-panel .bot-center-actions').getByRole('button',{name:'Bot settings',exact:true}).click();await page.locator('.bot-edit-form').waitFor();await page.waitForTimeout(250);
   await page.locator('[data-bot-settings-group=identity]>summary').click();const botForm=page.locator('.bot-edit-form');assert.equal(await botForm.getByRole('textbox',{name:'Name',exact:true}).count(),1);assert.equal(await botForm.getByRole('textbox',{name:'Role',exact:true}).count(),1);
   await page.locator('[data-bot-settings-group=behavior]>summary').click();const initiative=botForm.getByRole('switch',{name:'Take initiative',exact:true});assert.equal(await initiative.count(),1);assert.equal(await initiative.isChecked(),false);
   await page.locator('[data-bot-settings-group=identity]>summary').click();const nameInput=botForm.getByRole('textbox',{name:'Name',exact:true});await nameInput.focus();assert.equal(await nameInput.evaluate(n=>getComputedStyle(n).outlineStyle),'solid');
   await page.locator('#details-content').evaluate(n=>n.scrollTop=0);
   await page.screenshot({path:path.join(out,'bot-settings-'+mode+'.png')});
   await page.locator('#details-close').click();
   await page.locator('#settings-button').evaluate(n=>n.click());await accent.waitFor();
  }
  assert.deepEqual(errors,[]);console.log(JSON.stringify({engine,screenshots:8,accessibleLabels:true,focusIndicator:true,initiativePresent:true,themes:['dark','light','system'],accentOptions:7,liveSample:true,blueAccent:true,source:'Real app with local fixture content'}));
 }finally{await browser.close();server.closeAllConnections();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1});
