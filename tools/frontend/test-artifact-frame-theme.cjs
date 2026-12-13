process.env.KINDRED_TEST_SECURITY_HEADERS='1';
const {server,token}=require('./fixtures/desktop.cjs');
const {chromium,webkit}=require(process.env.KINDRED_PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');

(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const engine=process.env.WEBKIT?webkit:chromium,browser=await engine.launch();
 try{
  const page=await browser.newPage({viewport:{width:1200,height:900},colorScheme:'light'});
  page.setDefaultTimeout(12000);
  await page.addInitScript(t=>{if(top===window)sessionStorage.setItem('kindred-token',t);},token);
  await page.goto('http://127.0.0.1:'+server.address().port);await page.locator('#composer').waitFor();
  await page.evaluate(async()=>{
   document.documentElement.dataset.theme='dark';
   const {workspaceArtifactCard}=await import('/workspace-artifacts.js');
   const {artifactPreview,inlineShard}=await import('/artifacts.js');
   const record={id:'test',path:'/artifacts/test',title:'Dashboard',language:'html',kind:'app',revision:1,
    state:{draft:'Saved'},source:'<input><p style="color:var(--kindred-muted)">Hint</p><div style="height:2000px"></div><script>kindredArtifact.ready.then(s=>document.querySelector("input").value=s.draft)</script>'};
   const host=document.createElement('div');
   host.style='position:fixed;inset:0;z-index:5000;display:grid;grid-template-columns:repeat(3,minmax(0,1fr))';
   document.body.append(host);
   const card=workspaceArtifactCard(record,{studio:true,api:async()=>record});
   card.classList.add('artifact-studio-preview');
   const preview=artifactPreview('export default function App(){return <><input/><div style={{color:"rgb(10, 40, 80)",background:"white"}}>Brand</div></>}','jsx');
   const shard=inlineShard('<p>Summary</p>','html');
   host.append(card,preview,shard);
   preview.querySelector('button').click();
   await card.openArtifact();
  });
  const studio=page.frameLocator('.artifact-studio-preview iframe');
  const chat=page.frameLocator('.artifact-preview iframe');
  const shard=page.frameLocator('.inline-shard iframe');
  assert.equal(await studio.locator('input').inputValue(),'Saved');
  await studio.locator('input').fill('My draft');
  await chat.locator('input').fill('Another draft');
  await studio.locator('body').evaluate(()=>{scrollTo(0,380);window.themeChanges=[];addEventListener('kindred-theme-change',e=>themeChanges.push(e.detail.scheme));});
  await shard.locator('p').waitFor();
  const frames=page.frames().slice(1);
  for(const scheme of ['dark','light','dark']){
   const colors=await page.evaluate(scheme=>{
    document.documentElement.dataset.theme=scheme;
    const probe=document.createElement('span');document.body.append(probe);
    const colors={};
    for(const prop of ['surface','bg','fg','muted']){probe.style.color='var(--'+prop+')';colors[prop]=getComputedStyle(probe).color;}
    probe.remove();return colors;
   },scheme);
   for(const frame of [studio,chat,shard]){
    await frame.locator('html[data-kindred-theme="'+scheme+'"]').waitFor({state:'attached'});
    const palette=await frame.locator('body').evaluate(body=>{const css=getComputedStyle(body);return [css.colorScheme,css.color,css.backgroundColor];});
    assert.deepEqual(palette,[scheme,colors.fg,frame===studio?colors.bg:colors.surface]);
   }
   assert.equal(await studio.locator('p').evaluate(p=>getComputedStyle(p).color),colors.muted);
   assert.equal(await chat.getByText('Brand').evaluate(div=>getComputedStyle(div).color),'rgb(10, 40, 80)');
   assert.equal(await studio.locator('input').inputValue(),'My draft');
   assert.equal(await chat.locator('input').inputValue(),'Another draft');
   assert.equal(await studio.locator('body').evaluate(()=>scrollY),380);
   assert.equal(await page.locator('.artifact-studio-preview').evaluate(card=>card.hasArtifactDraft()),true);
   assert.deepEqual(page.frames().slice(1),frames);
  }
  assert.deepEqual(await studio.locator('body').evaluate(()=>themeChanges),['light','dark']);
  console.log('PASS '+engine.name()+' HTML dashboard, JSX preview and shard reskin in place and preserve drafts, author colors and scroll');
 }finally{await browser.close();server.closeAllConnections();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
