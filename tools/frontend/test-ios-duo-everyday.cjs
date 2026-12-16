// Real page and bundled iOS adapter, with local messages and synthetic host geometry.
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const {webkit} = require(process.env.KINDRED_PLAYWRIGHT_MODULE || 'playwright');
const {server,token,profileID} = require('./fixtures/duo.cjs');
const read = name => fs.readFileSync(path.resolve(__dirname,'../../mobile/ios/KindredCompanion/Web',name),'utf8');
const inner = {width:951,height:669,windowWidth:951,windowHeight:669};
const cover = {width:466,height:678,windowWidth:466,windowHeight:678};
const book = {kind:'division',x:455,y:0,width:40,height:669};
const tabletop = {kind:'division',x:0,y:300,width:951,height:28};
const draft = 'Keep my draft';
const reports = [];
(async () => {
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  const browser = await webkit.launch();
  try {
    const page = await browser.newPage({viewport:inner,hasTouch:true,reducedMotion:'reduce'});
    const origin = 'http://127.0.0.1:'+server.address().port, errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route(origin+'/api/bots',async route => {
      const response = await route.fetch(), bots = await response.json();
      bots[0].name = 'Piper with a very long conversation name that will truncate on narrow displays';
      bots[0].profile.pinned = true;
      await route.fulfill({response,json:bots});
    });
    await page.route(origin+'/api/chats/dm-piper*',async route => {
      const response = await route.fetch(), chat = await response.json();
      const card = {id:'email',bot_id:'piper',kind:'email',connection:'Mail',connector:'gmail',tool:'send_email',
        title:'Schedule for the review',email_send:true,status:'pending',approval_id:'review',revision:1,
        email:{to:{text:'team@example.invalid'},body:{text:'Here is the schedule. '.repeat(20)},attachments:[{name:'schedule.pdf',size:2048},{name:'calendar.ics'}]},records:[]};
      const question = {id:'meeting',bot_id:'piper',question:'Choose a time for the review',status:'pending',
        options:['Today','Tomorrow'],context:'The draft will stay open while you decide.',created:1791302499};
      chat.messages.push({seq:73,sender:'piper',kind:'connector_artifact',text:card.title,connector_artifact:card,created:1791302500},
        {seq:74,sender:'user',kind:'message',text:'After you finish this. '.repeat(32),created:1791302501,
          delivery:[{bot_id:'piper',run_id:'later',status:'queued',mode:'queue'}]},
        {seq:75,sender:'piper',kind:'question',question,text:question.question,created:1791302502});
      await route.fulfill({response,json:chat});
    });
    await page.addInitScript(({token,profileID,css,layout,composer,inner}) => {
      Object.assign(window,{__KINDRED_MOBILE:true,__KINDRED_MOBILE_PLATFORM:'ios',__KINDRED_MOBILE_PROFILE:profileID,
        __KINDRED_NATIVE_SESSION_BOOTSTRAP:true,__KINDRED_NATIVE_GLASS:true});
      sessionStorage.setItem('kindred-token',token);
      window.webkit = {messageHandlers:{kindredAccounts:{postMessage(message) {
        if (message.action === 'glass-controls') window.glass = message;
        if (message.action === 'duo-navigation') window.navigationState = message;
      }},kindredNavigation:{postMessage(){}},kindredSession:{postMessage(){}}}};
      window.__KINDRED_IOS_LAYOUT = {topInset:0,bottomInset:16,leftInset:0,rightInset:84,railSide:'right',
        isDuo:true,isDuoInner:true,usesNativeRail:true,isPortrait:false,viewportHeight:inner.height};
      window.__KINDRED_NATIVE_GEOMETRY = {...inner,reservedRegions:[{kind:'division',active:false}]};
      addEventListener('DOMContentLoaded',() => {
        const style = document.createElement('style');style.textContent=css;document.head.append(style);
        (0,eval)(composer); (0,eval)(layout);
      },{once:true});
    },{token,profileID,css:read('MobileLayout.css'),layout:read('MobileLayout.js'),composer:read('NativeComposer.js'),inner});
    await page.goto(origin+'/#kindred-chat=dm-piper');
    await page.locator('#queued-messages .queued-message').waitFor();
    await page.locator('#heading-status[data-tone="review"]').waitFor();
    await page.locator('#request-tray .question-option').first().waitFor();
    await page.locator('#prompt').fill(draft);
    const load = await page.evaluate(() => __KINDRED_DUO_FIXTURE.snapshot().loadID);
    const check = async (name, bounds, division, scale=1) => {
      const open = bounds.width === inner.width, keyboard = bounds.height < bounds.windowHeight;
      // A host resize may arrive before UIKit's keyboard and focus callbacks.
      // Let WebKit actually observe that short window first.
      if(name==='flat-keyboard')await page.locator('#prompt').evaluate(node=>node.blur());
      await page.setViewportSize({width:bounds.width,height:bounds.height});
      if(name==='flat-keyboard'){
        await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
        await page.waitForFunction(()=>!document.querySelector('#app').dataset.mobileResizing);
      }
      await page.evaluate(({bounds,division,scale,open,keyboard}) => {
        Object.assign(__KINDRED_IOS_LAYOUT,{isDuoInner:open,isSlab:!open,isPortrait:!open,viewportHeight:bounds.height,
          keyboardVisible:keyboard,bottomInset:keyboard ? 0 : 16});
        const reservedRegions = division ? [division] : open ? [{kind:'division',active:false}] : [];
        if(open)reservedRegions.push({kind:'occlusion',x:bounds.width-84,y:0,width:84,height:120});
        Object.assign(__KINDRED_NATIVE_GEOMETRY,bounds,{reservedRegions});
        dispatchEvent(new CustomEvent('kindred-system-text-size',{detail:{scale}}));
        dispatchEvent(new CustomEvent('kindred-ios-layout',{detail:__KINDRED_IOS_LAYOUT}));
        dispatchEvent(new Event('kindred-native-geometry'));
      },{bounds,division,scale,open,keyboard});
      await page.waitForFunction(() => !document.querySelector('#app').dataset.mobileResizing &&
        !document.documentElement.dataset.iosChromeMorphing && window.glass?.composer);
      const stats = await page.evaluate(async () => {
        const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
        await frame(); await frame();
        const history = document.querySelector('#content'); history.scrollTop=history.scrollHeight;
        await frame(); await frame();
        const box = selector => document.querySelector(selector).getBoundingClientRect().toJSON();
        const size = selector => parseFloat(getComputedStyle(document.querySelector(selector)).fontSize);
        return {load:__KINDRED_DUO_FIXTURE.snapshot().loadID,draft:document.querySelector('#prompt').value,
          title:size('#heading'),subtitle:size('#heading-status'),header:box('.conversation-header'),tag:box('#bot-details'),
          identity:glass.controls.find(c=>c.id==='identity'),status:navigationState?.status,
          area:box('#composer-area'),composer:box('#composer'),prompt:box('#prompt'),provider:box('#composer .composer-provider'),
          edit:box('#queued-messages button'),send:box('#send'),
          history:box('#content'),last:box('[data-connector-artifact="email"]'),tray:box('#request-tray'),
          minimize:box('.request-tray-minimize'),question:box('.request-tray-heading'),
          review:box('.email-review-toggle'),confirm:box('.email-send-icon'),decline:box('.email-action-close'),
          confirmLabel:box('.email-send-icon span'),confirmSize:size('.email-send-icon'),
          queue:box('#queued-messages'),scroll:parseFloat(getComputedStyle(history).paddingBottom),
          layout:document.documentElement.dataset.iosLayout};
      });
      const why = name+' '+JSON.stringify(stats);
      assert.equal(stats.load,load,why); assert.equal(stats.draft,draft,why);
      assert(Math.abs(stats.title-17*scale)<.02 && Math.abs(stats.subtitle-13*scale)<.02,why);
      if (open) {
        assert.equal(stats.identity?.status?.label,'Needs review',why);
        assert.equal(stats.identity?.status?.tone,'review',why);
        assert(Math.abs(stats.identity.fontSize-17*scale)<.02,why);
        assert(stats.tag.height>=44 && stats.tag.bottom<=stats.header.bottom-9 && stats.tag.right<=bounds.width-84,why);
      } else {
        assert.equal(stats.status?.label,'Needs review',why);
        assert.equal(stats.tag.width,0,why);
      }
      if (division === book) assert(stats.tag.left>=book.x+book.width || stats.tag.right<=book.x,why);
      if (division === tabletop && bounds.height === inner.height) {
        assert(stats.history.bottom<=tabletop.y && stats.area.top>=tabletop.y+tabletop.height,why);
        assert.equal(stats.scroll,12,why);
      } else {
        assert(stats.scroll>=stats.area.height+10 && stats.area.top>=stats.header.bottom,why);
      }
      assert(stats.last.bottom<=stats.area.top-6 && stats.composer.bottom<=bounds.height,why);
      assert(stats.edit.height>=44 && stats.edit.width>=44 && stats.send.height>=44 && stats.send.width>=44,why);
      assert(stats.edit.top>=stats.queue.top && stats.edit.bottom<=stats.queue.bottom && stats.queue.bottom<=stats.composer.top,why);
      assert(stats.provider.width>=44 && stats.provider.height>=44 && stats.provider.right<=stats.send.left,why);
      assert(stats.prompt.bottom<=stats.provider.top+1 && stats.prompt.bottom<=stats.send.top+1,why);
      if (keyboard) assert(stats.send.right<=bounds.width-84,why);
      if (name==='flat-keyboard') assert.equal(stats.layout,'regular',why);
      assert(stats.tray.height>=44 && stats.tray.bottom<=stats.composer.top &&
        (stats.tray.top>=stats.queue.bottom || stats.tray.left>=stats.queue.right),why);
      if (keyboard) assert(stats.minimize.bottom<=stats.tray.bottom && stats.question.bottom<=stats.tray.bottom,why);
      for (const action of [stats.confirm,stats.decline]) {
        assert(action.width>=44 && action.height>=44 && action.top>=stats.tag.bottom && action.bottom<=stats.area.top,why);
      }
      if (stats.confirmLabel.width) assert(stats.confirm.height >= 1.35 * stats.confirmSize,why);
      if (open && !keyboard && scale===1) {
        assert(stats.review.top>=stats.tag.bottom && stats.review.height>=44,why);
      }
      reports.push(name);
      if (process.env.KINDRED_TEST_ARTIFACTS) await page.screenshot({path:path.join(process.env.KINDRED_TEST_ARTIFACTS,'everyday-'+name+'.png')});
    };
    const reviewEmail = async () => {
      const card=page.locator('[data-connector-artifact="email"]'), content=card.locator('.connector-artifact-content');
      assert(await content.isHidden());
      await card.locator('.email-notice-excerpt').tap();
      await content.waitFor();
      assert(await card.evaluate(n=>{
        const box=n.getBoundingClientRect();
        return box.top>=document.querySelector('.conversation-header').getBoundingClientRect().bottom &&
          box.bottom<=document.querySelector('#composer-area').getBoundingClientRect().top;
      }),'The expanded review fits above the Duo composer');
      const files=card.locator('.connector-email-attachments > summary');
      await files.tap();
      await card.getByText('schedule.pdf',{exact:true}).waitFor();
      assert(await files.evaluate(n=>n.getBoundingClientRect().height>=44),'Duo attachment disclosure has a full tap target');
      assert(await card.evaluate(n=>n.scrollWidth<=n.clientWidth+1 && n.querySelector('.connector-email-attachments').open),'Attachment disclosure fits inside the open email');
      await files.tap();
      assert(await content.isVisible());
      await card.locator('.email-notice-title').tap();
      await content.waitFor({state:'hidden'});
    };
    await check('flat',inner);
    await reviewEmail();
    const pinned = await page.locator('#bots .pinned-bot').evaluate(n => ({
      touch:getComputedStyle(n).touchAction,width:n.clientWidth,height:n.clientHeight,avatar:n.querySelector('.character').clientWidth
    }));
    assert.equal(pinned.touch,'pan-y');assert(pinned.width>pinned.height && pinned.avatar<=44,JSON.stringify(pinned));
    await page.evaluate(()=>KindredChatLayout.set('thread'));
    await check('book',inner,book);
    await page.evaluate(()=>KindredChatLayout.set('reader'));
    await check('cover',cover);
    await reviewEmail();
    await page.evaluate(()=>KindredChatLayout.set('dock'));
    await page.evaluate(()=>__kindredDuoActions.perform('back'));
    await page.locator('#bots .pinned-bot').waitFor();
    await page.waitForFunction(()=>document.querySelector('#bots .pinned-entry').getBoundingClientRect().right<=innerWidth-84);
    const list = await page.locator('#bots .pinned-bot').evaluate(n=>({
      name:parseFloat(getComputedStyle(n.querySelector('strong')).fontSize),
      preview:parseFloat(getComputedStyle(n.querySelector('.bot-preview')).fontSize),
      height:n.clientHeight,avatar:n.querySelector('.character').clientWidth,
      hit:n.contains(document.elementFromPoint(n.getBoundingClientRect().right-30,n.getBoundingClientRect().top+24))
    }));
    assert(list.hit && list.name===17 && list.preview===15 && list.height>=44 && list.avatar<=44,JSON.stringify(list));
    if (process.env.KINDRED_TEST_ARTIFACTS) await page.screenshot({path:path.join(process.env.KINDRED_TEST_ARTIFACTS,'everyday-chats.png')});
    await page.locator('#bots .pinned-bot').tap();
    await page.locator('#prompt').waitFor();
    await check('large',inner,null,53/17);
    await check('tabletop',inner,tabletop);
    await check('unfolded',inner);
    await check('flat-keyboard',{...inner,height:360});
    await check('tabletop-short',{...inner,height:390},tabletop);
    await check('tabletop-keyboard',{...inner,height:315},tabletop);
    await check('folded-keyboard',{...cover,height:370});
    await check('restored',inner);
    // UIKit owns focus. Preserve the layout even before the native keyboard
    // visibility update has arrived, when WebKit's editable flag is false.
    await page.evaluate(() => {
      __kindredGlassControls.setActive(glass.document,['composer'],glass.sequence);
      __kindredNativeComposer.perform({action:'focus',document:glass.document,context:glass.composer.context,
        revision:0,text:glass.composer.text,focused:true,selection:[1,4]});
    });
    assert(await page.locator('#composer').evaluate(n=>n.hasAttribute('data-ios-native-focused')));
    await page.setViewportSize({width:inner.width,height:350});
    await page.evaluate(() => {
      Object.assign(__KINDRED_IOS_LAYOUT,{viewportHeight:350});
      __KINDRED_NATIVE_GEOMETRY.height=350;
      dispatchEvent(new CustomEvent('kindred-ios-layout',{detail:__KINDRED_IOS_LAYOUT}));
      dispatchEvent(new Event('kindred-native-geometry'));
    });
    await page.waitForFunction(()=>!document.querySelector('#app').dataset.mobileResizing);
    assert.equal(await page.locator('html').getAttribute('data-ios-layout'),'regular');
    assert.equal(await page.locator('#prompt').getAttribute('contenteditable'),'false');
    assert.equal(await page.locator('#prompt').evaluate(n=>n.value),draft);
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify({passed:true,reports}));
  } finally { await browser.close();server.closeAllConnections();server.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
