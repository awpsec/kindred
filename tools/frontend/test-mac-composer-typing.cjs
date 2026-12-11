const {chromium,webkit}=require(process.env.KINDRED_PLAYWRIGHT_MODULE||'playwright');
const {server,token}=require('./fixtures/desktop.cjs');
const assert=require('node:assert/strict');

// Browser fixture for the Mac desktop layout. macOS draws the native text
// overlay separately. Check the coordinates and selection Kindred gives it.
(async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const engine=process.env.WEBKIT?'webkit':'chromium',browser=await ({chromium,webkit}[engine]).launch();
  try{
    const page=await browser.newPage({viewport:{width:1060,height:800},deviceScaleFactor:2}),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(t=>{
      sessionStorage.setItem('kindred-token',t);
      window.__KINDRED_DESKTOP={platform:'macos'};
      window.__KINDRED_MAC_OVERLAY=true;
      window.__TAURI__={core:{invoke:async()=>null}};
    },token);
    await page.goto('http://127.0.0.1:'+server.address().port);
    const editor=page.locator('#prompt');
    await editor.waitFor();await page.evaluate(()=>document.fonts.ready);await editor.focus();
    for(const scale of [100,125,150]){
      await page.evaluate(s=>KindredReadingSize.set(s),scale);
      await editor.evaluate(n=>{n.value='m';});await page.waitForTimeout(300);
      const sample=await editor.evaluate(async n=>{
        const form=n.closest('form'),range=document.createRange();
        // Wider than the compact column, still a single line above the controls.
        range.selectNodeContents(n);
        const count=Math.ceil(n.clientWidth/range.getBoundingClientRect().width)+2;
        const word='m'.repeat(count);
        n.firstChild.replaceData(0,1,word);
        getSelection().collapse(n.firstChild,count);
        n.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText',data:word}));
        const frames=[];
        const measure=()=>{
          range.selectNodeContents(n);
          const r=range.getBoundingClientRect();
          frames.push([r.x,r.y,getComputedStyle(n).clipPath]);
        };
        measure();
        for(let i=0;i<5;i++){await new Promise(requestAnimationFrame);measure();}
        await new Promise(resolve=>setTimeout(resolve,250));measure();
        // Even an unpainted compact layout pass can give native text checking
        // the wrong coordinates. Observe every class mutation during correction.
        const observer=new MutationObserver(()=>{});
        observer.observe(form,{attributes:true,attributeFilter:['class'],attributeOldValue:true});
        const node=n.firstChild;
        node.replaceData(0,1,'M');
        n.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertReplacementText',data:'M'}));
        const compact=observer.takeRecords().some(r=>!r.oldValue.split(' ').includes('is-multiline'));
        observer.disconnect();measure();
        return {frames,compact,expanded:form.classList.contains('is-multiline'),caret:getSelection().anchorNode===node&&getSelection().anchorOffset===count};
      });
      assert(sample.expanded&&sample.caret,JSON.stringify(sample));
      assert(!sample.compact,'Replacement briefly collapsed the live editor '+JSON.stringify(sample));
      assert(sample.frames.every(([x,y,clip])=>x===sample.frames[0][0]&&y===sample.frames[0][1]&&clip==='none'),'Word moved after layout '+JSON.stringify(sample));
      await editor.evaluate(n=>{
        n.innerHTML='<div>Short</div>';
        n.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'deleteContentBackward'}));
      });
      assert(!await page.locator('#composer').evaluate(f=>f.classList.contains('is-multiline')),'Shortening still returns to one row');
    }
    assert.equal(await editor.getAttribute('writingsuggestions'),'false');
    assert.equal(await editor.getAttribute('autocorrect'),'off');
    assert(await editor.evaluate(n=>n.spellcheck));
    // Starting a reply focuses the composer immediately. There must be no
    // translated editor still moving under a newly typed word.
    const reply=await page.evaluate(()=>{
      const n=document.querySelector('#prompt'),form=n.closest('form');
      document.querySelector('[data-message-action="reply"]').click();
      const stable=form.classList.contains('is-replying')&&!n.getAnimations().length&&getComputedStyle(n).transform==='none';
      form.querySelector('#composer-reply button').click();
      return stable&&!n.getAnimations().length;
    });
    assert(reply,'Reply transitions must leave the Mac editor at its final position');
    await editor.focus();
    const marked=await editor.evaluate(n=>{
      n.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}));
      const t=document.createTextNode('@Piper');n.replaceChildren(t);getSelection().collapse(t,t.length);
      n.dispatchEvent(new InputEvent('input',{bubbles:true,isComposing:true,inputType:'insertCompositionText',data:t.data}));
      const enter=new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true});
      n.dispatchEvent(enter);
      const preserved=!enter.defaultPrevented&&n.firstChild===t&&getSelection().anchorNode===t&&getSelection().anchorOffset===t.length;
      n.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true,data:t.data}));
      return preserved;
    });
    assert(marked,'A matching mention must not replace marked text or move its caret');
    assert.equal(await editor.locator('[data-mention="piper"]').count(),1,'Convert the mention once after commit');
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify({passed:true,engine,scales:[100,125,150],replacement:true,markedMention:true}));
  }finally{await browser.close();server.closeAllConnections();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;server.close();});
