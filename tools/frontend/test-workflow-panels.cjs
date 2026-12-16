const {chromium,webkit}=require(process.env.KINDRED_PLAYWRIGHT_MODULE||'playwright');
const {server,token}=require('./fixtures/desktop.cjs'),assert=require('node:assert/strict'),fs=require('node:fs');
const base={revision:1,source:'Sample workspace',as_of:'Demo'};
const panels=[
 {...base,id:'project',key:'project',kind:'project',title:'Acme · handoff',dependencies:[{requester_id:'piper',requester:'Piper',bot_id:'larion',name:'Rowan',chat_id:'dm-piper',status:'running',resolved:false},{requester_id:'piper',requester:'Piper',bot_id:'avery',name:'Avery',chat_id:'dm-piper',status:'waiting',resolved:false}]},
 {...base,id:'review',key:'review',kind:'review',title:'Review the Acme report',file:{id:'file',name:'Acme assessment.docx',kind:'file',size:251904}},
 {...base,id:'schedule',key:'schedule',kind:'schedule',title:'Acme review · 30 min',calendar:'Work calendar',account:'Google Calendar · Work',timezone:'America/New_York',meeting_options:[{id:'none',kind:'none'},{id:'meet',kind:'google_meet'},{id:'zoom',kind:'zoom',url:'https://example.zoom.us/j/123'}],attendees:['Alex@example.invalid','jordan@example.invalid'],slots:[{id:'one',start:1790085600,end:1790087400},{id:'two',start:1790186400,end:1790188200}]},
 {...base,id:'sources',key:'sources',kind:'sources',title:'Sources',sources:[{title:'Migration guide',url:'https://example.invalid/guide'},{title:'Release notes',url:'https://example.invalid/releases'}]},
 {...base,id:'upload',key:'upload',kind:'upload',title:'Upload reviewed report',file:{id:'file',name:'Acme assessment.docx',kind:'file',size:251904},destination:'Clients / Acme / Reports',destination_url:'https://drive.google.com/drive/folders/example',account:'Google Drive · Work',filename:'Acme assessment — final.docx'},
 {...base,id:'monitor',key:'monitor',kind:'monitor',title:'Inbox monitor',monitor_state:{name:'Acme inbox',enabled:true}}
];

panels[0].dependencies.push({requester_id:'avery',requester:'Avery',bot_id:'quinn',name:'Quinn',chat_id:'dm-piper',status:'running',resolved:false},{requester_id:'larion',requester:'Rowan',bot_id:'quinn',name:'Quinn',chat_id:'dm-piper',status:'running',resolved:false});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await(process.env.WEBKIT?webkit:chromium).launch({headless:true});try{const page=await browser.newPage({viewport:{width:1350,height:1000}});page.setDefaultTimeout(15000);const errors=[],responses=[];page.on('pageerror',e=>errors.push(e.message));await page.addInitScript(t=>sessionStorage.setItem('kindred-token',t),token);
 await page.route('**/api/chats/dm-piper*',r=>r.fulfill({json:{chat:{id:'dm-piper',name:'Piper',members:['piper']},messages:panels.map((p,i)=>({seq:100+i,sender:'piper',kind:'visual_panel',text:p.title,created:1789050000+i,visual_panel:p})),page:{has_before:false,has_after:false}}}));
 await page.route('**/api/chats/dm-piper/panels/*/respond',r=>{const input=r.request().postDataJSON(),id=r.request().url().split('/').at(-2);responses.push({id,input});const p=panels.find(p=>p.id===id);p.response={action:input.action,input,filename:input.filename};return r.fulfill({json:p.response});});
 await page.goto('http://127.0.0.1:'+server.address().port+'/');await page.locator('[data-visual-panel="project"]').waitFor();const out=process.env.KINDRED_TEST_ARTIFACTS||'/tmp/kindred-workflow-panels';fs.mkdirSync(out,{recursive:true});
 for(const theme of ['dark','light']){await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);for(const p of panels)await page.locator(`[data-visual-panel="${p.id}"]`).screenshot({path:`${out}/${p.id}-${theme}.png`});}

 await page.evaluate(()=>document.documentElement.dataset.theme='dark');
 const project=page.locator('[data-visual-panel="project"]');await project.scrollIntoViewIfNeeded();const box=await project.boundingBox(),clip={x:box.x,y:box.y,width:box.width,height:Math.min(410,1000-box.y)};
 for(let i=0;i<14;i++){if(i===1||i===8)await project.locator('summary').click();await page.waitForTimeout(40);await page.screenshot({path:`${out}/project-frame-${String(i).padStart(2,'0')}.png`,clip});}
 const schedule=page.locator('[data-visual-panel="schedule"]');
 assert.deepEqual(await schedule.locator('.workflow-choice svg').evaluateAll(marks=>marks.map(mark=>mark.dataset.brand)),['googlemeet','zoom']);
 await schedule.locator('.workflow-slot').nth(1).click();assert.equal(await schedule.getByText('Create link',{exact:true}).count(),0);assert.equal(await schedule.getByText('View link ↗',{exact:true}).count(),0);await schedule.getByLabel('Zoom',{exact:true}).check();await schedule.getByText('Meeting details',{exact:true}).click();await schedule.getByRole('link',{name:'https://example.zoom.us/j/123',exact:true}).waitFor();await page.reload();await schedule.waitFor();await schedule.locator('.workflow-slot').nth(1).click();await schedule.getByRole('button',{name:'Review invitation'}).click();assert.equal(responses.length,0);assert((await schedule.locator('output').textContent()).includes('Choose a meeting format'));await schedule.getByLabel('No conferencing',{exact:true}).check();await schedule.getByRole('button',{name:'Review invitation'}).click();await page.waitForFunction(()=>document.querySelector('[data-visual-panel="schedule"] .workflow-feedback')?.textContent.includes('selected'));assert.equal(responses[0].input.slot_id,'two');assert.equal(responses[0].input.meeting_option_id,'none');
 const upload=page.locator('[data-visual-panel="upload"]');await upload.locator('.workflow-notice-disclosure>summary').click();await upload.locator('input').fill('Acme reviewed.docx');await upload.getByRole('button',{name:'Approve upload'}).click();await page.waitForFunction(()=>document.querySelector('[data-visual-panel="upload"] .workflow-feedback')?.textContent.includes('approved'));assert.equal(responses[1].input.filename,'Acme reviewed.docx');
 const review=page.locator('[data-visual-panel="review"]');
 // Dock encloses a panel. Thread and Reader put a rule on just one edge.
 const layout=await page.evaluate(()=>document.documentElement.dataset.chatLayout);
 for(const [mode,borders] of [['dock',[1,1,1,1]],['thread',[0,0,0,1]],['reader',[0,0,1,0]]]){
   await page.evaluate(mode=>document.documentElement.dataset.chatLayout=mode,mode);
   assert.deepEqual(await review.evaluate(n=>['Top','Right','Bottom','Left'].map(side=>parseFloat(getComputedStyle(n)['border'+side+'Width']))),borders,mode);
 }
 await page.evaluate(layout=>document.documentElement.dataset.chatLayout=layout,layout);
 assert(await review.getByRole('button',{name:'Request changes'}).isHidden());assert.equal(await review.locator('summary').evaluate(n=>getComputedStyle(n,'::before').position),'static');await review.locator('.workflow-notice-disclosure>summary').click();await page.waitForTimeout(250);await review.screenshot({path:`${out}/review-expanded-dark.png`});await review.getByRole('button',{name:'Request changes'}).click();await review.locator('textarea').fill('Clarify finding four.');await review.getByRole('button',{name:'Request changes'}).click();await page.waitForFunction(()=>document.querySelector('[data-visual-panel="review"] .workflow-feedback')?.textContent.includes('requested'));assert.equal(responses[2].input.notes,'Clarify finding four.');
 await page.waitForFunction(()=>!document.querySelector('[data-visual-panel="schedule"] .decision-receipt-disclosure').open);
 assert.equal(await schedule.locator('.decision-receipt-outcome').innerText(),'Time selected');
 assert.equal(await upload.locator('.decision-receipt-outcome').innerText(),'Upload approved');
 assert.equal(await review.locator('.decision-receipt-summary').count(),0,'Change requests keep the pane expanded');
 // A revised invitation uses the same panel ID, but clears the old decision.
 panels[2].revision++;delete panels[2].response;panels[2].title='Acme review · revised time';await page.reload();await schedule.waitFor();
 assert.equal(await schedule.locator('.decision-receipt-summary').count(),0);assert.equal(await schedule.count(),1);
 await schedule.getByRole('button',{name:'Decline',exact:true}).click();
 await schedule.locator('.decision-receipt-summary').waitFor();assert.equal(await schedule.locator('.decision-receipt-outcome').innerText(),'Declined');
 assert.equal(responses.at(-1).input.action,'decline');assert.equal(responses.at(-1).input.revision,2);
 const checks=await page.evaluate(async()=>{const{compactChanges}=await import('/visual-panels.js');const small=compactChanges('Follow up tomorrow.','Follow up in three days.'),large=compactChanges(Array(30).fill('Old line').join('\n'),Array(30).fill('New line').join('\n'));document.body.append(small,large);return{smallInline:!!small.querySelector(':scope > .workflow-diff'),largeCollapsed:!large.querySelector('details').open,text:large.textContent};});assert(checks.smallInline&&checks.largeCollapsed);assert(checks.text.includes('30 current lines'));
 await page.evaluate(()=>document.querySelectorAll('.workflow-changes').forEach(n=>Object.assign(n.style,{width:'600px',maxWidth:'100%',padding:'16px',background:'var(--panel)',color:'var(--fg)'})));for(const [i,n]of (await page.locator('.workflow-changes').all()).entries())await n.screenshot({path:`${out}/changes-${i?'long':'short'}.png`});
 await page.setViewportSize({width:650,height:900});for(const p of panels){const el=page.locator(`[data-visual-panel="${p.id}"]`);assert(await el.evaluate(n=>n.scrollWidth<=n.clientWidth+1),p.id+' overflow');}assert.deepEqual(errors,[]);console.log('Workflow panels: themes, sizing, slot selection, revision payloads, upload rename, review feedback and bounded diffs passed.');
 }finally{await browser.close();server.closeAllConnections();server.close();}})().catch(e=>{console.error(e);process.exitCode=1});
