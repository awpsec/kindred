// Duo WebKit with a synthetic native keyboard and a long local conversation.
// Never reposition the transcript from the test, including after a resize.
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const {webkit} = require(process.env.KINDRED_PLAYWRIGHT_MODULE || 'playwright');
const {server,token,profileID} = require('./fixtures/duo.cjs');
const read = name => fs.readFileSync(path.resolve(__dirname,'../../mobile/ios/KindredCompanion/Web',name),'utf8');
const inner = {width:951,height:669};
(async () => {
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  const browser = await webkit.launch();
  try {
    const page = await browser.newPage({viewport:inner,hasTouch:true});
    const origin = 'http://127.0.0.1:'+server.address().port, errors = [], replies = [];
    page.setDefaultTimeout(8000);
    page.on('pageerror',error => errors.push(error.message));
    await page.addInitScript(({token,profileID,inner,css,layout,composer}) => {
      sessionStorage.setItem('kindred-token',token);
      Object.assign(window,{__KINDRED_MOBILE:true,__KINDRED_MOBILE_PLATFORM:'ios',__KINDRED_MOBILE_PROFILE:profileID,
        __KINDRED_NATIVE_SESSION_BOOTSTRAP:true,__KINDRED_NATIVE_GLASS:true});
      window.webkit = {messageHandlers:{kindredAccounts:{postMessage(message) {
        if (message.action === 'native-composer-focus') window.requestedFocus = message.focused;
        if (message.action !== 'glass-controls' || !message.composer) return;
        window.glass = message;
        queueMicrotask(() => __kindredGlassControls.setActive(message.document,['composer'],message.sequence));
      }},kindredNavigation:{postMessage(){}},kindredSession:{postMessage(){}}}};
      window.__KINDRED_IOS_LAYOUT = {topInset:0,bottomInset:16,leftInset:0,rightInset:84,railSide:'right',
        isDuo:true,isDuoInner:true,usesNativeRail:true,isPortrait:false,viewportHeight:inner.height};
      window.__KINDRED_NATIVE_GEOMETRY = {...inner,windowWidth:inner.width,windowHeight:inner.height,reservedRegions:[{kind:'division',active:false}]};
      addEventListener('DOMContentLoaded',() => {
        const style = document.createElement('style');style.textContent=css;document.head.append(style);
        (0,eval)(composer); (0,eval)(layout);
      },{once:true});
      // Deliver each refresh explicitly so the keyboard and reply ordering is deterministic.
      const interval = window.setInterval.bind(window);
      window.setInterval = (fn,ms,...args) => ms===2500 ? 0 : interval(fn,ms,...args);
    },{token,profileID,inner,css:read('MobileLayout.css'),layout:read('MobileLayout.js'),composer:read('NativeComposer.js')});
    const app = fs.readFileSync(path.resolve(__dirname,'../../ui/app.js'),'utf8');
    await page.route(origin+'/app.js',route => route.fulfill({contentType:'text/javascript',
      body:app+'\nwindow.receiveReplies=()=>renderChat(true);'}));
    await page.route(origin+'/api/chats/dm-piper*',async route => {
      if (route.request().method()!=='GET') return route.continue();
      const response = await route.fetch(), chat = await response.json();
      const query = new URL(route.request().url()).searchParams, after = Number(query.get('after'));
      chat.messages.push(...replies.filter(m => m.seq>after || (m.seq===after && query.get('inclusive')==='true')));
      await route.fulfill({response,json:chat});
    });
    await page.goto(origin+'/#kindred-chat=dm-piper');
    await page.locator('#composer[data-ios-native-composer]').waitFor({state:'attached'});
    await page.locator('#chat-loading').waitFor({state:'hidden'});
    await page.evaluate(() => document.fonts.ready);
    const frames = () => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    const latest = async stage => {
      const seq = 72 + replies.length;
      await page.locator('#content .message-group[data-message="'+seq+'"]').waitFor({state:'attached'});
      await frames();
      await page.waitForFunction(() => !document.querySelector('#app').dataset.mobileResizing && !document.documentElement.dataset.iosChromeMorphing);
      await frames();
      const position = await page.evaluate(() => {
        const area = document.querySelector('#content'), last = [...area.querySelectorAll('.message-group[data-message]')].at(-1);
        return {seq:Number(last.dataset.message),gap:area.scrollHeight-area.clientHeight-area.scrollTop,
          clearance:document.querySelector('#composer-area').getBoundingClientRect().top-last.getBoundingClientRect().bottom};
      });
      const why = stage+' '+JSON.stringify(position);
      assert.equal(position.seq,seq,why);
      assert(Math.abs(position.gap)<3 && position.clearance>=0,why);
      assert(await page.locator('.jump-latest').isHidden(),why);
    };
    const keyboard = async visible => {
      const height = visible ? inner.height-304 : inner.height;
      assert(await page.evaluate(focused => __kindredNativeComposer.perform({action:'focus',document:glass.document,
        context:glass.composer.context,revision:glass.composer.ack,text:glass.composer.text,focused,selection:[0,0]}),visible));
      await page.setViewportSize({width:inner.width,height});
      await page.evaluate(({height,visible}) => {
        Object.assign(__KINDRED_IOS_LAYOUT,{keyboardVisible:visible,bottomInset:visible?0:16,viewportHeight:height});
        __KINDRED_NATIVE_GEOMETRY.height=height;
        dispatchEvent(new CustomEvent('kindred-ios-layout',{detail:__KINDRED_IOS_LAYOUT}));
        dispatchEvent(new Event('kindred-native-geometry'));
      },{height,visible});
    };
    const reply = async stage => {
      const seq = 73 + replies.length;
      replies.push({seq,sender:'piper',kind:'message',created:1791302400+seq,
        text:'A new reply with enough detail to wrap across several lines in the Duo chat. '.repeat(5)});
      await page.evaluate(() => receiveReplies());
      await latest(stage);
    };
    const tap = async () => {
      const point = await page.evaluate(() => {
        window.requestedFocus = null;
        const area = document.querySelector('#content'), rect = area.getBoundingClientRect();
        const x = rect.left+rect.width/2, y = (rect.top+document.querySelector('#composer-area').getBoundingClientRect().top)/2;
        if (!area.contains(document.elementFromPoint(x,y))) throw Error('Tap must land inside the conversation');
        return {x,y};
      });
      await page.touchscreen.tap(point.x,point.y);
      assert.equal(await page.evaluate(() => window.requestedFocus),false,'A transcript tap requests native keyboard dismissal');
    };
    for(const layout of ['dock','reader','thread']){
      await page.evaluate(value=>KindredChatLayout.set(value),layout);
      await latest('open');
      await keyboard(true);
      await latest('keyboard open');
      await reply('reply above keyboard');
      await tap();
      await latest('tap without scrolling');
      await keyboard(false);
      await latest('keyboard dismissed');
      await reply('reply after keyboard dismissal');
      await tap();
      await reply('reply after plain tap');
      console.log(layout+' followed the keyboard and new replies');
    }
    assert.deepEqual(errors,[]);
    console.log('Duo kept new replies visible through taps and keyboard changes');
  } finally { await browser.close();server.closeAllConnections();server.close(); }
})().catch(error => {console.error(error);process.exitCode=1;});
