// Device-local layout, keyboard navigation, live sample and storage changes.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium,webkit}=require(process.env.KINDRED_PLAYWRIGHT_MODULE||'playwright');
const {server,token}=require('./fixtures/desktop.cjs');
(async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const url='http://127.0.0.1:'+server.address().port,engine=process.env.WEBKIT?'webkit':'chromium';
  const browser=await({chromium,webkit}[engine]).launch(),out=process.env.KINDRED_TEST_ARTIFACTS;
  try{
    const context=await browser.newContext({viewport:{width:1240,height:1000}}),errors=[],writes=[];
    await context.addInitScript(t=>sessionStorage.setItem('kindred-token',t),token);
    const page=await context.newPage();
    page.setDefaultTimeout(15000);
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',req=>{if(req.method()==='PUT'&&req.url()===url+'/api/settings')writes.push(req.method());});
    const picker=page.getByRole('group',{name:'Chat layout',exact:true});
    const choice=name=>picker.getByRole('radio',{name,exact:true});
    const sample=page.getByRole('group',{name:'Sample conversation'});
    const style=page.getByRole('combobox',{name:'Bot messages',exact:true});
    const captured=new Set();
    const check=async(layout,reply)=>{
      assert.deepEqual(await page.evaluate(()=>[KindredChatLayout.get(),document.documentElement.dataset.chatLayout,
        KindredBotMessageStyle.get(),document.documentElement.dataset.botMessageStyle]),[layout,layout,reply,reply]);
      assert.equal(await picker.locator('input:checked').inputValue(),layout);
      assert.equal(await style.isVisible(),layout==='dock');
      if(layout==='dock')assert.equal(await style.inputValue(),reply);
      assert.equal(await sample.locator('.appearance-owner').isVisible(),layout==='thread');
      assert.equal(await sample.locator('.appearance-identity').isVisible(),layout!=='reader');
      assert.equal(await sample.locator('.appearance-sent').evaluate(n=>getComputedStyle(n).backgroundColor==='rgba(0, 0, 0, 0)'),layout!=='dock');
      const art=await sample.locator('.chat-artifact-cover').evaluate(cover=>({
        visible:getComputedStyle(cover).backgroundImage!=='none'&&cover.clientHeight>0,
        fullWidth:cover.clientWidth===cover.parentElement.clientWidth
      }));
      assert.deepEqual(art,{visible:true,fullWidth:layout==='reader'});
      const name=engine+'-'+layout+'-'+reply+'.png';
      if(out&&!captured.has(name)){
        captured.add(name);
        fs.mkdirSync(out,{recursive:true});
        await sample.scrollIntoViewIfNeeded();
        await page.locator('#settings-dialog').screenshot({path:path.join(out,name)});
      }
    };
    const open=async()=>{
      await page.locator('#settings-button').evaluate(n=>n.click());
      await picker.waitFor();await page.evaluate(()=>document.fonts.ready);
    };
    await page.goto(url);await page.locator('#prompt').fill('Keep this draft');await open();
    await check('dock','prose');
    await style.selectOption('bubbles');await check('dock','bubbles');
    await choice('Dock').focus();await page.keyboard.press('ArrowRight');
    await check('reader','prose');
    await page.keyboard.press('ArrowRight');await check('thread','prose');
    assert.equal(await page.locator('#prompt').innerText(),'Keep this draft');
    await page.reload();await open();await check('thread','prose');
    await choice('Dock').check();await check('dock','bubbles');
    await page.evaluate(()=>KindredChatLayout.set('unsupported'));await check('dock','bubbles');
    const other=await context.newPage();
    await other.goto(url+'/fixture/site');
    await other.evaluate(()=>localStorage.setItem('kindred-chat-layout','reader'));
    await page.waitForFunction(()=>document.documentElement.dataset.chatLayout==='reader');
    await check('reader','prose');
    await other.evaluate(()=>localStorage.removeItem('kindred-chat-layout'));
    await page.waitForFunction(()=>document.documentElement.dataset.chatLayout==='dock');
    await check('dock','bubbles');
    await other.close();
    await page.setViewportSize({width:320,height:740});
    await page.evaluate(()=>KindredReadingSize.set(150));
    await choice('Reader').check();
    assert(await picker.evaluate(n=>n.scrollWidth<=n.clientWidth+1&&[...n.querySelectorAll('label')].every(el=>el.scrollWidth<=el.clientWidth+1)));
    assert(await sample.evaluate(n=>n.scrollWidth<=n.clientWidth+1));
    assert.deepEqual(writes,[]);assert.deepEqual(errors,[]);
    console.log(engine+' layout settings passed including cross-tab updates, device storage, keyboard, previews and narrow screens.');
  }finally{await browser.close();server.closeAllConnections();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
