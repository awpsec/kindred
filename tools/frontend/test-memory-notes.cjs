// The Memory window: one list of notes with search and delete, an "Add to
// memory" box that saves new notes, and Clear all memory. No core text box.
const {chromium,webkit}=require(process.env.KINDRED_PLAYWRIGHT_MODULE||'playwright');
const {server,token}=require('./fixtures/desktop.cjs');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
const engine=process.env.WEBKIT?'webkit':'chromium',out=process.env.KINDRED_TEST_ARTIFACTS||'/tmp/memory-notes';fs.mkdirSync(out,{recursive:true});
const browser=await(process.env.WEBKIT?webkit:chromium).launch({headless:true});try{
 const now=Math.floor(Date.now()/1000);
 let notes=[
  'Standing rules: Never send email without my approval.',
  'Standing rules: Prefer short Monday summaries.',
  'Key people: Dana runs finance at Acme.',
  'Acme renewal is due 2027-01-15; quote went out Dec 2.',
  'Client portal moved to portal2.example.test',
 ].map((text,i)=>({id:-(i+1),created:now-86400*(5-i),origin:'note',text}));
 const puts=[],deletes=[];
 const page=q=>{const items=notes.filter(n=>!q||n.text.toLowerCase().includes(q.toLowerCase())).slice().reverse();return {items,total:notes.length,next_offset:null};};
 const p=await browser.newPage({viewport:{width:1100,height:900}}),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.route(origin+'/app.js',r=>r.fulfill({contentType:'text/javascript',body:fs.readFileSync(path.resolve(__dirname,'../../ui/app.js'),'utf8')+'\nwindow.memoryTest={editBotText};'}));
 await p.route(origin+'/api/bots/piper/**',r=>{const u=new URL(r.request().url()),q=u.pathname,m=r.request().method();
  if(q==='/api/bots/piper/memory-archive')return r.fulfill({json:page(u.searchParams.get('q')||'')});
  if(q.startsWith('/api/bots/piper/memory-archive/')&&m==='DELETE'){const id=Number(q.split('/').pop());deletes.push(id);notes=notes.filter(n=>n.id!==id);return r.fulfill({json:{ok:true}});}
  if(q==='/api/bots/piper/text'&&m==='PUT'){const body=r.request().postDataJSON();puts.push(body);
   if(!body.value.trim())notes=[];else for(const line of body.value.split('\n').filter(l=>l.trim()))notes.push({id:-(notes.length+1),created:now,origin:'note',text:line.trim()});
   return r.fulfill({json:{id:'piper',name:'Piper',provider:'codex',model:'test',instructions:'Fixture',memory:'',approval_mode:'auto',profile:{}}});}
  return r.continue();});
 await p.addInitScript(t=>sessionStorage.setItem('kindred-token',t),token);await p.goto(origin);
 await p.waitForFunction(()=>window.memoryTest);
 await p.evaluate(()=>memoryTest.editBotText('piper','memory'));
 const dialog=p.locator('dialog[open]');
 await dialog.getByText('Client portal moved to portal2.example.test').waitFor();
 assert.equal(await dialog.getByLabel('Core memory').count(),0,'No core memory text box');
 assert.equal(await dialog.locator('h3').first().textContent(),'Notes');
 assert.equal(await dialog.getByText('5 notes').count(),1);
 assert.equal(await dialog.locator('.memory-archive-item p').first().textContent(),'Client portal moved to portal2.example.test','Newest first');
 for(const theme of ['dark','light']){
  await p.evaluate(t=>document.documentElement.dataset.theme=t,theme);
  await dialog.screenshot({path:path.join(out,`${engine}-memory-${theme}.png`)});
 }
 // Adding saves through the owner text endpoint and refreshes the list.
 const add=dialog.getByLabel('Add to memory');
 assert.equal(await dialog.getByRole('button',{name:'Add'}).isDisabled(),true,'Nothing to add yet');
 await add.fill('Invoices go out on Fridays.');
 await dialog.getByRole('button',{name:'Add'}).click();
 await dialog.getByText('Invoices go out on Fridays.').waitFor();
 assert.deepEqual(puts[0],{field:'memory',value:'Invoices go out on Fridays.',expected:''});
 assert.equal(await add.inputValue(),'','Box clears after adding');
 // Search, then delete one note.
 await dialog.getByLabel('Search memory').fill('dana');
 await p.waitForFunction(()=>document.querySelectorAll('dialog[open] .memory-archive-item').length===1);
 p.once('dialog',d=>d.accept());
 await dialog.getByRole('button',{name:'Delete from memory'}).click();
 await dialog.getByText('Nothing in memory matches.').waitFor();
 assert.deepEqual(deletes,[-3]);
 // Clear all asks first, then sends an empty save.
 await dialog.getByLabel('Search memory').fill('');
 p.once('dialog',d=>d.dismiss());
 await dialog.getByRole('button',{name:'Clear all memory'}).click();await p.waitForTimeout(150);
 assert.equal(puts.length,1,'Dismissed confirmation clears nothing');
 p.once('dialog',d=>d.accept());
 await dialog.getByRole('button',{name:'Clear all memory'}).click();
 await dialog.getByText('Nothing remembered yet.').waitFor();
 assert.deepEqual(puts[1],{field:'memory',value:'',expected:''});
 assert.deepEqual(errors,[]);
 console.log('memory notes window ok',engine);
}finally{await browser.close();server.close();}})().catch(e=>{console.error(e);process.exit(1);});
