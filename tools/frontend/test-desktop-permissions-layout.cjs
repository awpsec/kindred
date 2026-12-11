const {chromium,webkit}=require(process.env.KINDRED_PLAYWRIGHT_MODULE||'playwright');
const {server}=require('./fixtures/desktop.cjs');
const assert=require('node:assert/strict');

(async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const browser=await(process.env.WEBKIT?webkit:chromium).launch();
  try{
    const page=await browser.newPage(),errors=[];
    page.setDefaultTimeout(8000);
    page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(()=>{
      const longName='a'.repeat(180);
      window.blocked=[];
      document.addEventListener('securitypolicyviolation',e=>blocked.push(e.violatedDirective));
      window.calls=[];
      window.__TAURI__={core:{invoke:async name=>{
        calls.push(name);
        if(name==='local_access_state')return {
          mode:'ask',theme:new URLSearchParams(location.search).get('theme'),
          workspace:'/workspace/'+longName,
          pending:{id:'request',bot:'Piper',tool:'local_read',path:'/reports/'+longName+'.txt'}
        };
      }}};
    });
    const url='http://127.0.0.1:'+server.address().port+'/local-access.html';
    for(const theme of ['light','dark'])for(const embedded of [0,1]){
      await page.setViewportSize({width:560,height:680});
      await page.goto(url+'?theme='+theme+'&embedded='+embedded);
      await page.locator('#explanation:not(:empty)').waitFor();
      await page.evaluate(()=>KindredReadingSize.set(150));
      assert.equal(await page.locator('#request').isVisible(),!embedded);
      for(const id of embedded?['#save']:['#save','#allow']){
        const button=page.locator(id);await button.hover();
        const [fg,bg]=await button.evaluate(n=>[getComputedStyle(n).color,getComputedStyle(n).backgroundColor]);
        assert.notEqual(fg,bg,id+' must stay legible on hover in '+theme);
      }
      for(const width of [560,320]){
        await page.setViewportSize({width,height:680});
        await page.evaluate(()=>document.fonts.ready);
        assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Long file paths must wrap at '+width);
      }
      assert(await page.evaluate(()=>document.fonts.check('400 16px Geist')),'Bundled typeface loads');
      assert.deepEqual(await page.evaluate(()=>blocked),[],'Bundled fonts and select arrow are allowed');
      assert.deepEqual(await page.evaluate(()=>[...new Set(calls)]),['local_access_state'],'Viewing permissions does not change access');
    }
    assert.deepEqual(errors,[]);
    console.log('Desktop permissions passed in both themes and embedded and standalone views');
  }finally{await browser.close();server.closeAllConnections();server.close();}
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
