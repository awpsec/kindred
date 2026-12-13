// Exercise actual screen pixels, including a Word conversion containing a photo.
const assert=require('node:assert/strict');
const {chromium,webkit}=require(process.env.KINDRED_PLAYWRIGHT_MODULE||'playwright');
const {server}=require('./fixtures/desktop.cjs');

function pdf(image){
 const content='BT /F1 28 Tf 70 400 Td (Quarterly review) Tj ET\n'+(image?'q 180 0 0 130 82 230 cm /Im1 Do Q\n':'');
 const objects=[
  '<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
  '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 610 460] /Resources << /Font << /F1 5 0 R >> /XObject << /Im1 6 0 R >> >> /Contents 4 0 R >>',
  '<< /Length '+content.length+' >>\nstream\n'+content+'endstream',
  '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  '<< /Type /XObject /Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /ASCIIHexDecode /Length 7 >>\nstream\nff6347>\nendstream'
 ];
 let text='%PDF-1.4\n';const offsets=[];
 objects.forEach((obj,i)=>{offsets.push(text.length);text+=i+1+' 0 obj\n'+obj+'\nendobj\n';});
 const start=text.length;
 return Buffer.from(text+'xref\n0 '+(objects.length+1)+'\n0000000000 65535 f \n'+offsets.map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+(objects.length+1)+' /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF');
}
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await (process.env.WEBKIT?webkit:chromium).launch();
 try{
  const page=await browser.newPage({viewport:{width:1100,height:860}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const url='http://127.0.0.1:'+server.address().port+'/theme';
  await page.route(url,r=>r.fulfill({contentType:'text/html',body:'<!doctype html><html data-theme="dark"><head><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/shell-polish.css"></head><body><main style="height:100dvh;display:flex;flex-direction:column"></main></body></html>'}));
  await page.goto(url);
  const theme=next=>page.evaluate(t=>document.documentElement.dataset.theme=t,next);
  for(const extension of ['pdf','docx']){
   await page.evaluate(async({extension,bytes})=>{
    const {openDocumentPreview}=await import('/document-preview.js');
    const mount=document.querySelector('main');
    let requests=0;
    const get=async()=>{requests++;return new Blob([new Uint8Array(bytes)]);};
    const preview=await openDocumentPreview({card:mount,mount,name:'Report',extension,getBlob:get,getPagePreview:extension==='docx'?get:null});
    const original=mount.querySelector('canvas');
    window.preview=preview;
    window.retained=()=>requests===1&&original===mount.querySelector('canvas');
   },{extension,bytes:[...pdf(extension==='docx')]});
   const canvas=page.locator('.document-pdf-page canvas');
   for(const t of ['dark','light','dark']){
    await theme(t);
    const shot=await canvas.screenshot();
    const {paper,ink,photo}=await page.evaluate(async data=>{
     const img=new Image();img.src='data:image/png;base64,'+data;await img.decode();
     const canvas=document.createElement('canvas');canvas.width=610;canvas.height=460;
     const c=canvas.getContext('2d');c.drawImage(img,0,0,610,460);
     const color=(x,y)=>[...c.getImageData(x,y,1,1).data].slice(0,3);
     const text=c.getImageData(50,20,320,65).data.filter((_,i)=>i%4===0);
     return {paper:color(30,30)[0],ink:Math.max(...text)-Math.min(...text),photo:color(130,155)};
    },shot.toString('base64'));
    assert(t==='dark'?paper<40:paper>245,extension+' '+t+' paper was '+paper);
    assert(ink>165,'text contrasts with the paper');
    if(extension==='docx')assert.deepEqual(photo,[255,99,71],'embedded image retains original pixels');
    assert(await page.evaluate(()=>retained()),'theme switches never reload the report or discard its rendered canvas');
   }
   await page.evaluate(()=>preview.dispose());
  }
  await page.evaluate(async()=>{
   const {createArtifactEditor,sheetSource}=await import('/artifact-editors.js');
   window.create=async sheet=>{
    const value=sheet?{kind:'sheet',language:'html',source:sheetSource(),state:{rows:[['First','Second','Third']],cellStyles:{'0:0':{backgroundColor:'#ffffff'},'0:1':{backgroundColor:'#000000'}}}}:
     {kind:'document',language:'html',source:'<!--kindred-document-v1--><main><p><span style="color:#000">A report</span></p></main>',state:{}};
    window.control=await createArtifactEditor(value);document.querySelector('main').replaceChildren(control.root);
   };
   await create(false);
  });
  const content=page.getByRole('textbox',{name:'Document content'});
  const ink=()=>content.locator('span').first().evaluate(n=>{
   const ctx=document.createElement('canvas').getContext('2d');
   ctx.fillStyle=getComputedStyle(n).webkitTextFillColor;ctx.fillRect(0,0,1,1);return ctx.getImageData(0,0,1,1).data[0];
  });
  assert(await ink()>145,'authored black type on dark paper becomes legible');
  await theme('light');assert(await ink()<30,'authored black type returns on white paper');
  await theme('dark');await content.fill('Unsaved notes');const before=await page.evaluate(()=>control.snapshot());
  await theme('light');await theme('dark');assert.deepEqual(await page.evaluate(()=>control.snapshot()),before);
  assert.equal(await content.evaluate(el=>el===document.activeElement),true);
  await page.evaluate(async()=>{control.destroy();await create(true);});
  const cell=name=>page.getByRole('textbox',{name,exact:true});
  await cell('C1').fill('Unsaved value');
  for(const t of ['light','dark']){
   await theme(t);
   assert.equal(await cell('C1').inputValue(),'Unsaved value');
   assert.equal(await cell('C1').evaluate(el=>el===document.activeElement),true);
   assert.equal(await cell('A1').evaluate(el=>getComputedStyle(el).color),'rgb(0, 0, 0)');
   assert.equal(await cell('B1').evaluate(el=>getComputedStyle(el).color),'rgb(255, 255, 255)');
  }
  const saved=await page.evaluate(()=>control.snapshot());assert.deepEqual(saved.state.cellStyles['0:0'],{backgroundColor:'#ffffff'});
  assert.equal(saved.state.rows[0][2],'Unsaved value');
  await page.evaluate(()=>control.destroy());assert.deepEqual(errors,[]);
  console.log('PASS PDF and converted Word screen pixels, image colors, retained edits and cell contrast.');
 }finally{await browser.close();server.closeAllConnections();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});
