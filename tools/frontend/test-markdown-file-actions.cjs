const {chromium,webkit}=require(process.env.KINDRED_PLAYWRIGHT_MODULE||'playwright');
const {server,token}=require('./fixtures/desktop.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const metadata='---\r\nname: notes\r\ndescription: A project journal\r\n---\r\n';
const source=metadata+'# Skill draft — résumé 🦋\r\n\r\n日本語 é 👩🏽‍💻\n<script>window.sourceExecuted=true</script>\n\n[link](javascript:alert(1))\n<img src="https://example.invalid/private.png" onerror="window.sourceExecuted=true">\n\n![remote](https://example.invalid/read.gif)\n\n[Read more](https://example.invalid/notes)\n\n- [x] Review\n\n~~~shard-html\n<script>window.sourceExecuted=true</script>\n~~~\n\n\t'+'Long source line '.repeat(35)+'\n';
function pdf(){const stream='BT /F1 24 Tf 70 710 Td (Markdown change PDF regression) Tj ET',objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];let s='%PDF-1.4\n',offsets=[0];objects.forEach((obj,i)=>{offsets.push(s.length);s+=`${i+1} 0 obj\n${obj}\nendobj\n`;});const start=s.length;s+=`xref\n0 ${objects.length+1}\n0000000000 65535 f \n`+offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+`trailer\n<< /Size ${objects.length+1} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF`;return Buffer.from(s);}
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port,browser=await(process.env.WEBKIT?webkit:chromium).launch({headless:true});
 try{
  const out=process.env.KINDRED_TEST_ARTIFACTS||'/tmp/kindred-markdown-preview';fs.mkdirSync(out,{recursive:true});
  const page=await browser.newPage({viewport:{width:1100,height:820}}),calls=[],errors=[];page.setDefaultTimeout(20000);page.on('pageerror',e=>errors.push(e.message));
  const embeds=[];await page.route('https://example.invalid/**',route=>{embeds.push(route.request().url());return route.abort();});
  let failOpen=false,failSave=false;
  await page.exposeFunction('fileInvoke',async(command,args)=>{calls.push({command,args});if(command==='save_chat_file'){await new Promise(r=>setTimeout(r,80));if(failSave)throw Error('Download unavailable');return'receipt-'+args.id;}if(command==='open_chat_file'&&failOpen)throw Error('No Markdown app configured');return{};});
  await page.addInitScript(t=>{sessionStorage.setItem('kindred-token',t);window.__KINDRED_FILE_DELIVERY=true;window.__KINDRED_MARKDOWN_OPEN=true;window.__TAURI__={core:{invoke:(...args)=>window.fileInvoke(...args)}};},token);
  const files={'skill.md':Buffer.from(source),'report.pdf':pdf(),'original-v1.docx':fs.readFileSync(path.join(__dirname,'fixtures/document-originals/original-v1.docx'))};
  const messages=[{seq:1,kind:'result',sender:'piper',text:'Markdown files for review.',run_id:'run-screenshot',created:1789050000,attachments:Object.entries(files).map(([name,bytes])=>({id:name,kind:'file',name,size:bytes.length}))}];
  await page.route(origin+'/api/chats/dm-piper*',r=>r.fulfill({json:{chat:{id:'dm-piper',name:'Piper',members:['piper']},messages,page:{has_before:false,has_after:false}}}));
  await page.route(origin+'/api/chats/dm-piper/messages*',r=>r.fulfill({json:{messages,page:{has_before:false,has_after:false}}}));
  await page.route(origin+'/api/deliverables/*',r=>{const name=decodeURIComponent(new URL(r.request().url()).pathname.split('/').pop());return files[name]?r.fulfill({body:files[name],contentType:'application/octet-stream'}):r.fulfill({status:404,json:{error:'No page conversion in fixture'}});});
  await page.goto(origin);const card=name=>page.getByRole('region',{name:'File: '+name,exact:true}),md=card('skill.md');await md.waitFor();
  assert.equal(await md.getAttribute('data-kind'),'source');await page.screenshot({path:path.join(out,'markdown-file-card.png')});await md.getByRole('button',{name:'Open skill.md',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('[aria-label="File: skill.md"] .download-announcement').textContent.startsWith('Sent'));
  assert.deepEqual(calls.filter(c=>['save_chat_file','open_chat_file'].includes(c.command)),[{command:'save_chat_file',args:{id:'skill.md'}},{command:'open_chat_file',args:{receipt:'receipt-skill.md'}}]);
  await md.getByRole('button',{name:'Open skill.md',exact:true}).click();await page.waitForTimeout(120);assert.equal(calls.filter(c=>c.command==='save_chat_file').length,1);assert.equal(calls.filter(c=>c.command==='open_chat_file').length,2);
  await md.getByRole('button',{name:'Preview',exact:true}).click();await page.locator('.document-source-code').waitFor();
  assert.equal(await page.locator('.document-source-code').textContent(),source);assert.equal(await page.locator('.document-source-gutter').textContent(),source.split('\n').map((_,i)=>i+1).join('\n'));assert.equal(await page.locator('.document-source-gutter').getAttribute('aria-hidden'),'true');
  assert.equal(await page.locator('.document-source script,.document-source img,.document-source a,.document-prose').count(),0);assert.equal(await page.evaluate(()=>!!window.sourceExecuted),false);assert.equal(await page.locator('.document-source-code').evaluate(n=>getComputedStyle(n).whiteSpace),'pre');
  for(const theme of ['dark','light'])for(const width of [1100,390]){await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);await page.setViewportSize({width,height:820});
   // A mounted source node can precede the modal's 200 ms entrance. Capture
   // only the settled visible reading surface, not its backdrop/first frame.
   await page.waitForFunction(()=>{const dialog=document.querySelector('.document-dialog[open]');if(!dialog)return false;const css=getComputedStyle(dialog),box=dialog.getBoundingClientRect();return Number(css.opacity)===1&&css.transform==='none'&&box.width>0&&box.height>0&&box.left>=0&&box.top>=0&&box.right<=innerWidth&&box.bottom<=innerHeight&&!dialog.getAnimations().some(a=>a.playState==='running');});
   await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));await page.screenshot({path:path.join(out,`markdown-${theme}-${width}.png`)});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);assert(await page.locator('.document-source').evaluate(n=>n.scrollWidth>n.clientWidth));}
  const viewer=page.locator('.markdown-document');
  assert.equal(await viewer.locator('.document-source-code .hljs-section').first().textContent(),'# Skill draft — résumé 🦋');
  assert.equal(await viewer.locator('.document-source-code .hljs-attr').first().textContent(),'name:');
  await viewer.getByRole('button',{name:'Wrap lines'}).click();
  assert(await viewer.locator('.document-source').evaluate(n=>n.scrollWidth<=n.clientWidth));
  await viewer.getByRole('button',{name:'Preview',exact:true}).click();
  const reading=viewer.locator('.markdown-reading');
  await reading.waitFor();
  assert.equal(await reading.locator('h1').textContent(),'Skill draft — résumé 🦋');
  assert.equal(await reading.locator('h2').count(),0);
  assert.equal(await reading.locator('details[open]').count(),0);
  await reading.getByText('Front matter',{exact:true}).click();
  assert.equal(await reading.locator('details pre').textContent(),metadata);
  assert.equal(await reading.locator('iframe,img,script,style,object,embed,.inline-shard,a[href^="javascript:"]').count(),0);
  assert.equal(await reading.locator('a[href]').count(),1);
  assert.equal(await reading.locator('a[href]').getAttribute('rel'),'noopener noreferrer');
  assert.equal(await reading.locator('.markdown-code').count(),2);
  assert.equal(await reading.locator('.markdown-task input').isDisabled(),true);
  assert.equal(await page.evaluate(()=>!!window.sourceExecuted),false);
  const light=await reading.evaluate(n=>getComputedStyle(n).backgroundColor);
  await page.evaluate(()=>document.documentElement.dataset.theme='dark');
  assert.notEqual(await reading.evaluate(n=>getComputedStyle(n).backgroundColor),light);
  await page.screenshot({path:path.join(out,'markdown-reading-dark-390.png'),animations:'disabled'});
  await page.evaluate(async text=>{
   const {renderMarkdownDocument}=await import('/document-preview.js'),previous=document.querySelector('.markdown-document');
   previous.replaceWith(renderMarkdownDocument(text,'skill.md',previous));
  },source);
  assert(await reading.isVisible());assert.equal(await reading.locator('details[open]').count(),1);
  await viewer.getByRole('button',{name:'Source',exact:true}).click();
  assert.equal(await viewer.getByRole('button',{name:'Wrap lines'}).getAttribute('aria-pressed'),'true');
  assert.equal(await viewer.locator('.document-source-code').textContent(),source);
  assert.deepEqual(embeds,[]);
  await page.getByRole('button',{name:'Close',exact:true}).click();await page.setViewportSize({width:1100,height:820});
  failOpen=true;await md.getByRole('button',{name:'Open skill.md',exact:true}).click();await page.getByText(/Could not open skill.md/).waitFor();assert.equal(await md.getByRole('button',{name:'Open skill.md',exact:true}).isEnabled(),true);failOpen=false;
  // PDF and Word retain their established Download and document renderers.
  for(const name of ['report.pdf','original-v1.docx']){assert.equal(await card(name).getByRole('button',{name:'Open skill.md',exact:true}).count(),0);await card(name).getByRole('button',{name:'Download',exact:true}).waitFor();await card(name).getByRole('button',{name:'Preview',exact:true}).click();await page.locator(name.endsWith('.pdf')?'.document-pdf canvas':'.document-word').waitFor();assert.equal(await page.locator('.document-source').count(),0);await page.getByRole('button',{name:'Close',exact:true}).click();}
  // An older desktop/mobile/browser has no opener capability: retain safe download.
  await page.evaluate(async text=>{const {fileCard}=await import('/artifacts.js');document.querySelector('#content').append(fileCard({id:'browser-source',name:'browser.markdown'},{getBlob:async()=>new Blob([text]),notice:()=>{}}));},source);
  const fallback=card('browser.markdown');assert.equal(await fallback.getByRole('button',{name:'Open skill.md',exact:true}).count(),0);const downloading=page.waitForEvent('download');await fallback.getByRole('button',{name:'Download',exact:true}).click();const download=await downloading;assert.equal(fs.readFileSync(await download.path(),'utf8'),source);await fallback.getByRole('button',{name:'Preview',exact:true}).click();await page.locator('.document-source-code').waitFor();assert.equal(await page.locator('.document-source-code').textContent(),source);await page.keyboard.press('Escape');
  // A failed initial save never opens an absent file, and can be retried.
  await page.evaluate(async()=>{const {fileCard}=await import('/artifacts.js');document.querySelector('#content').append(fileCard({id:'failed',name:'retry.md'},{nativeSave:id=>window.fileInvoke('save_chat_file',{id}),nativeOpen:receipt=>window.fileInvoke('open_chat_file',{receipt}),getBlob:async()=>new Blob(['retry']),notice:()=>{}}));});
  failSave=true;const retry=card('retry.md');await retry.getByRole('button',{name:'Open retry.md',exact:true}).click();await retry.getByText(/Could not download/).waitFor({state:'attached'});assert.equal(calls.filter(c=>c.command==='open_chat_file'&&c.args.receipt==='receipt-failed').length,0);failSave=false;await retry.getByRole('button',{name:'Open retry.md',exact:true}).click();await retry.getByRole('status').getByText('Sent retry.md to your default app.',{exact:true}).waitFor({state:'attached'});assert.equal(calls.filter(c=>c.command==='open_chat_file'&&c.args.receipt==='receipt-failed').length,1);
  assert.deepEqual(errors,[]);console.log(JSON.stringify({passed:true,engine:process.env.WEBKIT?'webkit':'chromium',nativeDispatch:true,downloadOnceReopen:true,sourceUnicode:true,inertMarkup:true,lineNumbers:true,frontMatter:true,sourcePreview:true,themeFollow:true,pdfWordUnchanged:true,browserFallback:true,retry:true}));
 }finally{await browser.close();server.closeAllConnections();await new Promise(r=>server.close(r));}
})().catch(error=>{console.error(error);process.exitCode=1;});
