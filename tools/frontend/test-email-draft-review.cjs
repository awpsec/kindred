async function showFull(view){const b=view.getByRole('button',{name:'Show full email',exact:true});await view.getByRole('button',{name:/full email$/}).waitFor();if(await b.count())await b.click();}
async function emailAction(view,name){const action=view.getByRole('button',{name,exact:true});if(!await action.isVisible())await view.getByRole('button',{name:'More email options',exact:true}).click();await action.click();}
const {chromium,webkit}=require(process.env.KINDRED_PLAYWRIGHT_MODULE||'playwright');
const {server,token}=require('./fixtures/desktop.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await (process.env.WEBKIT?webkit:chromium).launch({headless:true});try{
 const page=await browser.newPage({viewport:{width:1260,height:1080}}),origin='http://127.0.0.1:'+server.address().port,actions=[];
 page.on('pageerror',e=>console.error('PAGE ERROR',e.message));
 const card={id:'email-review',bot_id:'piper',kind:'email',connection:'Gmail',connector:'gmail',source:'Claude',tool:'send_email',title:'A quick project update',email_send:true,status:'pending',approval_id:'approval-email',revision:1,account:'casey@example.invalid',input:{to:['jordan@example.invalid'],subject:'A quick project update',body:'Hi Jordan,\n\nThe first round of testing is complete. We’re continuing the remaining checks during tonight’s agreed window.\n\nI’ll share the report once we’ve reviewed the results. Let me know if anything has changed on your side.\n\nThanks,\nCasey',attachments:[{filename:'project-summary.pdf'}]},records:[]};
 const fields=()=>{card.email={};for(const key of ['to','subject','body'])card.email[key]={key,text:Array.isArray(card.input[key])?card.input[key].join(', '):card.input[key],editable:true};};fields();card.email.from={text:'<sender.user>',editable:false};
 let historySize=0,priorEmail=false,queued=false;
 const messages=()=>{
  const draft={seq:historySize?21:1,sender:'piper',kind:'connector_artifact',text:card.title,run_id:'preview',created:1789050000,connector_artifact:card};
  if(!historySize)return [draft];
  const rows=Array.from({length:historySize},(_,i)=>i===20?draft:{seq:i+1,sender:'piper',kind:'message',text:'Conversation message '+i,created:1789050000+i-20});
  if(priorEmail)rows[19]={...draft,seq:20,connector_artifact:{...card,id:'previous-email',approval_id:'previous-approval',status:'completed'}};
  if(queued)rows.push({seq:historySize+1,sender:'user',kind:'message',text:'After this turn',created:1789050050,delivery:[{bot_id:'piper',run_id:'later',status:'queued',mode:'queue'}]});
  return rows;
 };
 await page.addInitScript(t=>sessionStorage.setItem('kindred-token',t),token);
 await page.route(origin+'/api/chats/dm-piper*',r=>r.fulfill({json:{chat:{id:'dm-piper',name:'Piper',members:['piper']},messages:messages(),page:{has_before:false,has_after:false}}}));
 await page.route(origin+'/api/chats/dm-piper/messages*',r=>r.fulfill({json:{messages:messages(),page:{has_before:false,has_after:false}}}));
 let rejectEdit=true;await page.route(origin+'/api/connector-artifacts/*',r=>{const v=r.request().postDataJSON();actions.push(v);assert.equal(v.revision,card.revision);if(v.action==='edit'&&rejectEdit){rejectEdit=false;return r.fulfill({status:409,json:{error:'This draft changed. Review the current card.'}});}if(v.action==='remove_attachments')card.input.attachments=[];else if(v.action==='edit'){Object.assign(card.input,v.fields);fields();}else if(v.action==='changes')card.status='changes_requested';else if(v.action==='approve')card.status='ready';else if(v.action==='deny')card.status='denied';else throw new Error('Unexpected action');card.revision++;return r.fulfill({json:card});});
 await page.route(origin+'/api/approvals',r=>r.fulfill({json:[{id:'approval-email',run_id:'preview',tool:'claude_connector',status:'pending',args:{artifact_id:card.id},connector_artifact:card}]}));
 await page.route(origin+'/api/runs/preview',r=>r.fulfill({json:{run:{id:'preview',bot_id:'piper',chat_id:'dm-piper',status:'awaiting_approval',prompt:'Review email',output:'',error:'',depth:0,created:1789050000},events:[],attachments:[],approvals:[]}}));
 await page.route(origin+'/api/runs',r=>r.fulfill({json:[{id:'preview',bot_id:'piper',chat_id:'dm-piper',status:'awaiting_approval',prompt:'Review email',output:'',error:'',depth:0,created:1789050000}]}));
 await page.route(origin+'/identity/meta',r=>r.fulfill({status:404,body:''}));
 await page.goto(origin);
 const senders=await page.evaluate(async()=>{const {emailSenderLabel}=await import('/connector-cards.js');return [
  emailSenderLabel({from:{text:'<sender.user>'}},'casey@example.invalid'),
  emailSenderLabel({from:{text:'{{sender.user}}'}},'account_123'),
  emailSenderLabel({from:{text:{emailAddress:{address:'casey@example.invalid'}}}},''),
  emailSenderLabel({from:{text:'Casey <casey@example.invalid>'}},''),
  emailSenderLabel({from:{text:'me'}},'Work'),
 ];});
 assert.deepEqual(senders,['casey@example.invalid','Connected account','casey@example.invalid','Casey <casey@example.invalid>','Connected account']);
 const view=page.locator('[data-connector-artifact="email-review"]');await view.getByText('Email draft · Not sent',{exact:true}).waitFor();assert.equal(await view.locator('.email-notice-recipient').textContent(),'To jordan@example.invalid · 1 attachment');
 assert(await view.getByRole('button',{name:'Send email',exact:true}).isVisible(),'Send is first-class before Review');
 assert.equal(await view.getByRole('button',{name:'More email options',exact:true}).count(),0,'No menu hides a single action');
 const discussButton=view.getByRole('button',{name:'Chat about this',exact:true});assert(await discussButton.isVisible(),'Chat about this is first-class beside Send and Edit');
 assert.deepEqual(await view.locator('.email-quick-actions>button').evaluateAll(ns=>ns.map(n=>n.getAttribute('aria-label'))),['Send email','Edit draft','Chat about this'],'Send, Edit and Chat about this, in that order');
 await discussButton.click();await view.getByLabel('What would you like changed?').waitFor();assert(await view.locator('.connector-artifact-content').isHidden(),'Chat about this leaves the review collapsed');
 await view.getByRole('button',{name:'Cancel',exact:true}).click();assert.equal(actions.length,0,'Opening and cancelling chat cannot send or edit');
await emailAction(view,'Edit draft');await view.getByRole('form',{name:'Edit email draft'}).getByRole('button',{name:'Close',exact:true}).click();
 assert.equal(await view.locator('.connector-email-subject').count(),0,'Subject appears once in the email header');assert.equal(actions.length,0,'Opening and closing the editor does not save or send');
 await showFull(view);assert.equal(await view.getByText('<sender.user>',{exact:true}).count(),0);assert.equal(await view.getByText('casey@example.invalid',{exact:true}).count(),1);
 assert.equal(await page.locator('[data-approval="approval-email"]').count(),1,'Only the email card owns this approval');
 const output=process.env.KINDRED_TEST_ARTIFACTS||'/opt/kindred/testing/email-review';fs.mkdirSync(output,{recursive:true});
 for(const theme of ['dark','light']){await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);await view.screenshot({path:path.join(output,'email-draft-'+theme+'.png')});}
 await emailAction(view,'Edit draft');const editor=view.getByRole('form',{name:'Edit email draft'});
 assert(await view.getByRole('button',{name:'Send email',includeHidden:true,exact:true}).isDisabled());
 await view.screenshot({path:path.join(output,'email-editor-light.png')});
 await editor.getByLabel('Message',{exact:true}).fill('Updated draft, still not sent.');await editor.getByRole('button',{name:'Save edits',exact:true}).click();await editor.getByRole('alert').waitFor();assert.equal(await editor.getByLabel('Message',{exact:true}).inputValue(),'Updated draft, still not sent.','A revision conflict preserves the unsaved draft');await editor.getByRole('button',{name:'Save edits',exact:true}).click();await view.getByText('Updated draft, still not sent.',{exact:true}).waitFor();
 await view.locator('.connector-email-attachments > summary').click();
 await view.getByRole('button',{name:'Remove attachment',exact:true}).click();await view.getByText('project-summary.pdf',{exact:true}).waitFor({state:'detached'});
 assert.equal(card.status,'pending');assert.deepEqual(actions.map(a=>a.action),['edit','edit','remove_attachments']);
 for(const width of [390,1000])for(const scale of [1,1.5]){await page.setViewportSize({width,height:900});await page.evaluate(scale=>document.documentElement.style.setProperty('--text-scale',scale),scale);await page.waitForTimeout(400);const boxes=await Promise.all(['Edit draft','Discard draft','Send email','Chat about this'].map(name=>view.getByRole('button',{name,exact:true}).boundingBox()));assert(boxes.every(Boolean));assert(boxes.every(b=>Math.abs(b.y+b.height/2-boxes[2].y-boxes[2].height/2)<=2),'Send, Edit, Chat and Discard share one row');assert(boxes[0].x<boxes[3].x&&boxes[3].x<boxes[1].x,'Chat follows Edit');assert(boxes[2].x<boxes[0].x&&boxes[0].x<boxes[1].x,'Send leads and Discard is the trailing action');const card=await view.boundingBox();assert(boxes[1].x+boxes[1].width<=card.x+card.width+1,'Actions stay inside the card');}await page.evaluate(()=>document.documentElement.style.removeProperty('--text-scale'));await page.setViewportSize({width:390,height:900});await view.screenshot({path:path.join(output,'email-draft-mobile.png')});
 await page.setViewportSize({width:320,height:900});await page.evaluate(()=>document.documentElement.style.setProperty('--text-scale',1.5));await page.waitForTimeout(300);
 const narrow=await view.evaluate(card=>{const box=card.getBoundingClientRect();return [...card.querySelectorAll('.email-review-final button')].filter(n=>n.getClientRects().length).map(n=>{const r=n.getBoundingClientRect();return {label:n.getAttribute('aria-label'),inside:r.left>=box.left-1&&r.right<=box.right+1&&r.right<=innerWidth};});});
 assert(narrow.length===4&&narrow.every(n=>n.inside),'All email actions fit the narrow viewport at larger text size '+JSON.stringify(narrow));
 await page.screenshot({path:path.join(output,'email-actions-narrow.png')});await page.evaluate(()=>document.documentElement.style.removeProperty('--text-scale'));await page.setViewportSize({width:390,height:900});
assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 // Explicit Save repairs a pre-upgrade stale alternative even when the visible
 // text is unchanged; merely opening/closing still writes nothing.
 card.body_resave_required=true;await page.reload();await showFull(view);
 await emailAction(view,'Edit draft');
 await view.getByRole('form',{name:'Edit email draft'}).getByRole('button',{name:'Save edits',exact:true}).click();
 await page.waitForFunction(()=>!document.querySelector('.connector-card-editor'));
 assert.deepEqual(actions.at(-1).fields,{body:'Updated draft, still not sent.'});
 assert.equal(actions.at(-1).action,'edit');assert.equal(card.status,'pending');
 card.body_resave_required=false;
 card.input={to:['jordan@example.invalid'],subject:'HTML-only review',htmlBody:'<p>Visible <strong>formatted</strong> message</p>'};
 card.email={to:{key:'to',text:'jordan@example.invalid',editable:true},subject:{key:'subject',text:card.input.subject,editable:true},body:{key:'htmlBody',text:card.input.htmlBody,format:'html',editable:true}};
 await page.reload();await showFull(view);
 assert.equal(await view.locator('.connector-email-body strong').textContent(),'formatted');
 assert.equal(await view.getByText(card.input.htmlBody,{exact:true}).count(),0,'HTML-only preview renders metadata-marked HTML rather than source');
 card.input={draft_id:'opaque-draft-id'};card.email={};await page.reload();
 await showFull(view);await view.getByText('Email preview unavailable',{exact:true}).waitFor();
 assert(await view.getByRole('button',{name:'Send email',exact:true}).isDisabled());
 assert.equal(await view.getByText('opaque-draft-id',{exact:true}).count(),0);
 assert.equal(await page.locator('[data-approval="approval-email"]').count(),1);
 await view.screenshot({path:path.join(output,'email-preview-unavailable.png')});
 await view.getByRole('button',{name:'Load preview',exact:true}).click();await page.waitForFunction(()=>!document.querySelector('.email-load-preview'));
 assert.equal(actions.at(-1).action,'changes');assert.match(actions.at(-1).feedback,/Do not send it yet/);
 card.status='pending';card.remote_draft_preview=true;card.body_resave_required=false;card.review_digest='a'.repeat(64);
 card.email={bcc:{text:'review@example.invalid',editable:false},subject:{text:'Draft loaded from connected account',editable:false},body:{text:'The complete message is ready for your review.',editable:false},attachments:[{filename:'report.docx'}]};
 await page.reload();const send=view.getByRole('button',{name:'Send email',exact:true});await send.waitFor();assert(await send.isEnabled());
 assert.match(await view.locator('.email-notice-recipient').textContent(),/Bcc review@example.invalid · 1 attachment/);
 card.email.to={text:'primary@example.invalid',editable:false};card.email.cc={text:'copy@example.invalid',editable:false};await page.reload();await send.waitFor();assert.match(await view.locator('.email-notice-recipient').textContent(),/To primary@example.invalid · Cc copy@example.invalid · Bcc review@example.invalid/);
 assert.equal(await view.getByRole('button',{name:'Edit draft',exact:true}).count(),0);
 for(const width of [390,1000,1260]){await page.setViewportSize({width,height:900});await view.screenshot({path:path.join(output,'remote-draft-compact-'+width+'.png')});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));}
 await showFull(view);await view.locator('.connector-email-attachments > summary').click();await view.getByText('report.docx',{exact:true}).waitFor();assert.equal(await view.getByRole('button',{name:'Remove attachment',exact:true}).count(),0);
 await view.getByRole('button',{name:'Hide full email',exact:true}).click();
 card.draft_contract_changed=true;await page.reload();await send.waitFor();assert(await send.isDisabled(),'A changed provider draft cannot be sent from the old review');await showFull(view);await view.getByText('This draft changed after review. Load the updated preview before sending.',{exact:true}).waitFor();
 card.draft_contract_changed=false;await page.reload();await send.waitFor();
 await send.evaluate(b=>{b.click();b.click();});await view.getByText('Sending…',{exact:true}).waitFor();
 assert.equal(actions.at(-1).review_digest,card.review_digest,'Approval binds the exact reviewed draft');
 assert.equal(actions.filter(a=>a.action==='approve').length,1,'Double tap sends one approval');
 assert.deepEqual(card.input,{draft_id:'opaque-draft-id'},'Preview never rewrites provider draft reference');
 // Pointer movement never changes the card. Header, excerpt and keyboard
 // all operate the same disclosure, separate from the message and actions.
 await page.setViewportSize({width:1260,height:1080});
 Object.assign(card,{status:'pending',remote_draft_preview:false,review_digest:undefined,input:{to:['jordan@example.invalid'],subject:'Review check',body:'Short note for review.'}});fields();card.email.from={text:'casey@example.invalid',editable:false};
 await page.reload();await view.getByRole('button',{name:'Send email',exact:true}).waitFor();
 const content=view.locator('.connector-artifact-content'),title=view.locator('.email-notice-title'),toggle=view.locator('.email-review-toggle');
 assert(await content.isHidden(),'Starts collapsed');
 await title.hover();await page.waitForTimeout(350);assert(await content.isHidden(),'Hover leaves the email closed');
 const initialActions=actions.length;
 await title.click();await content.waitFor();await page.mouse.move(5,5);await page.waitForTimeout(350);
 assert(await content.isVisible(),'Click opens the email until explicitly collapsed');
 await view.locator('.connector-email-body').click();assert(await content.isVisible(),'Reading the body cannot collapse it');
 await title.click();assert(await content.isHidden(),'One header click collapses the email');
 await toggle.press('Enter');await content.waitFor();
 assert(await toggle.evaluate(n=>n===document.activeElement&&n.getAttribute('aria-expanded')==='true'&&!document.getElementById(n.getAttribute('aria-controls')).hidden),'The keyboard toggle keeps focus and identifies the opened content');
 await toggle.press('Space');await content.waitFor({state:'hidden'});
 assert.equal(actions.length,initialActions,'Reviewing a draft cannot submit it');
 await emailAction(view,'Edit draft');const sendEditor=view.getByRole('form',{name:'Edit email draft'});await page.mouse.move(5,5);await page.waitForTimeout(400);assert(await sendEditor.isVisible(),'Moving away does not close an open editor');
 await title.click();assert(await sendEditor.isVisible()&&await toggle.isDisabled()&&await toggle.getAttribute('aria-expanded')==='true','A disabled header cannot toggle during edits');
 await sendEditor.getByLabel('Message',{exact:true}).fill('Edited and sent from the card.');const before=actions.length;await sendEditor.getByRole('button',{name:'Send',exact:true}).click();
 await view.getByText('Sending…',{exact:true}).waitFor();assert.deepEqual(actions.slice(before).map(a=>a.action),['edit','approve'],'Send saves the edit, then sends that revision');assert.equal(card.input.body,'Edited and sent from the card.');
 card.status='pending';card.revision++;await page.reload();const discardBefore=actions.length;await view.getByRole('button',{name:'Discard draft',exact:true}).click();await view.getByText('Cancelled · Not sent',{exact:true}).or(view.getByText('Declined',{exact:true})).or(view.locator('.status-denied')).first().waitFor();assert.equal(actions[discardBefore].action,'deny');
 await page.setViewportSize({width:390,height:900});card.status='pending';card.revision++;await page.reload();await page.mouse.move(0,0);
 // Tapping the summary opens and keeps it open; tapping the header closes it.
 await view.locator('.email-notice-excerpt').click();await page.mouse.move(0,0);await page.waitForTimeout(400);assert(await view.locator('.connector-email-body').isVisible(),'A tapped card stays open');
 await view.locator('.email-notice-title').click();await view.locator('.connector-artifact-content').waitFor({state:'hidden'});
 await view.screenshot({path:path.join(output,'email-draft-collapsed-mobile.png')});
 // Check drafts at the composer edge, in history and beside another open email.
 for(const [height,position] of [[900,'near composer'],[600,'near composer'],[900,'fits'],[600,'latest'],[1050,'adjacent']]){
  historySize=position==='latest'?21:41;priorEmail=position==='adjacent';queued=false;
  await page.mouse.move(5,5);await page.setViewportSize({width:1100,height});
  card.input.body='An email with several lines of text.\n'.repeat(height===900?9:45);fields();
  await page.reload();await view.waitFor();await page.locator('#chat-loading').waitFor({state:'detached'});
  await page.evaluate(()=>document.fonts.ready);
  if(priorEmail){
   const prior=page.locator('[data-connector-artifact="previous-email"]');
   await prior.locator('.email-notice-title').click();await prior.locator('.connector-email-body').waitFor();await page.waitForTimeout(300);
  }
  const point=await view.evaluate((n,position)=>{
   const chat=document.querySelector('#content'),edge=document.querySelector('#composer-area').getBoundingClientRect().top;
   if(position==='latest'){
    // Sample the opening mutation before ResizeObserver or another frame
    // can cover up an expansion that left the viewport stationary.
    const opening=new MutationObserver(()=>{
     if(!n.classList.contains('email-review-open'))return;
     opening.disconnect();window.firstEmailScroll=chat.scrollTop;
    });
    opening.observe(n,{attributes:true,attributeFilter:['class']});
   }
   if(position==='fits')chat.scrollTop+=n.getBoundingClientRect().top-120;
   if(position==='near composer'||position==='adjacent')chat.scrollTop+=n.getBoundingClientRect().bottom-edge+12;
   const title=n.querySelector('.email-notice-title').getBoundingClientRect();
   return {x:title.left+30,y:title.top+title.height/2,scroll:chat.scrollTop};
  },position);
  await page.waitForTimeout(300);await page.mouse.move(point.x,point.y);await page.waitForTimeout(300);
  assert(await content.isHidden(),'Pointer movement cannot expand the review');
  assert.equal(await page.locator('#content').evaluate(n=>n.scrollTop),point.scroll,'Pointer movement cannot scroll the chat');
  await page.mouse.click(point.x,point.y);await page.mouse.move(5,5);
  await view.locator('.connector-email-body').waitFor({timeout:3000});await page.waitForTimeout(500);
  const geometry=()=>view.evaluate(n=>{
   const chat=document.querySelector('#content'),box=n.getBoundingClientRect();
   return {scroll:chat.scrollTop,gap:chat.scrollHeight-chat.clientHeight-chat.scrollTop,
    top:box.top,header:document.querySelector('.conversation-header').getBoundingClientRect().bottom,
    bottom:box.bottom,composer:document.querySelector('#composer-area').getBoundingClientRect().top};
  });
  const result=await geometry();
  if(position==='fits')assert.equal(result.scroll,point.scroll,'A draft with enough room leaves the chat still');
  else if(!priorEmail)assert(result.scroll>point.scroll,'The chat moves to reveal the expanded draft');
  if(position==='latest'){
   assert(await page.evaluate(()=>window.firstEmailScroll)>point.scroll,'The chat moves in the same update that opens the latest email');
   assert(result.gap<2,'A tall draft at the end keeps following the latest message');
  }
  assert(result.top>=result.header&&result.bottom<=result.composer,'The whole card fits between the chat header and composer');
  if(priorEmail)assert(await page.locator('[data-connector-artifact=previous-email] .connector-email-body').isVisible(),'Multiple reviews can stay open together');
  if(height===600)assert(await view.locator('.connector-artifact-content').evaluate(n=>n.scrollHeight>n.clientHeight),'Long mail scrolls within the card');
  if(height===600&&position==='near composer'){
   // A newly queued message changes the floating composer's height. A
   // subsequent revision replaces the card but keeps its open state.
   queued=true;await page.evaluate(()=>window.dispatchEvent(new Event('kindred-desktop-resume')));
   await page.locator('#queued-messages .queued-message').waitFor();await page.waitForTimeout(500);
   const queueFit=await geometry();
   assert(queueFit.composer<result.composer&&queueFit.top>=queueFit.header&&queueFit.bottom<=queueFit.composer,'An arriving queue row leaves the open draft and its controls visible');
   await toggle.focus();card.revision++;card.input.body='Updated email body.\n'.repeat(45);fields();
   await page.evaluate(()=>window.dispatchEvent(new Event('kindred-desktop-resume')));
   await view.locator('.connector-email-body').filter({hasText:'Updated email body.'}).waitFor();await page.waitForTimeout(500);
   const revised=await geometry();
   assert(revised.top>=revised.header&&revised.bottom<=revised.composer,'A replacement draft stays above the queue');
   assert(await toggle.evaluate(n=>n===document.activeElement),'A replacement draft preserves keyboard focus');
  }
  if(position==='latest'){
   historySize=41;await page.evaluate(()=>window.dispatchEvent(new Event('kindred-desktop-resume')));
   await page.getByText('Conversation message 40',{exact:true}).waitFor();await page.waitForTimeout(500);
   assert((await geometry()).gap<2,'An open draft cannot pull a following chat away from new messages');
   assert(await content.isVisible(),'New messages leave the review open');
  }
  await view.locator('.email-notice-title').click();await view.locator('.connector-artifact-content').waitFor({state:'hidden',timeout:2500});
 }
 console.log('Email draft: saving and removing attachments never send; click-only disclosure and chat fit, pending state, light/dark/mobile previews passed');
}finally{await browser.close();server.closeAllConnections();server.close();}})().catch(e=>{console.error(e);process.exit(1)});
