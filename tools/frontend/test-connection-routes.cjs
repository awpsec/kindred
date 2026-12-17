const assert = require('node:assert/strict');
const {chromium, webkit} = require(process.env.KINDRED_PLAYWRIGHT_MODULE || 'playwright');
const {server, token} = require('./fixtures/desktop.cjs');

(async () => {
  const engine = process.env.WEBKIT ? webkit : chromium;
  const browser = await engine.launch();
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const origin = 'http://127.0.0.1:' + server.address().port;
    const page = await browser.newPage({viewport:{width:1100,height:800}, reducedMotion:'reduce'});
    const errors = [], configRequests = [];
    page.setDefaultTimeout(9000);
    page.on('pageerror', e => errors.push(e.message));
    page.on('request', r => {
      if (/\/api\/(?:connection-routes|admin|computer\/network)/.test(r.url())) configRequests.push(r.url());
    });
    await page.addInitScript(t => {
      sessionStorage.setItem('kindred-token', t);
      window.__KINDRED_DESKTOP = {platform:'macos'};
      if (location.search !== '?legacy') window.__KINDRED_CONNECTION_ROUTES = true;
      window.calls = [];
      window.settingsCalls = [];
      window.snapshot = {origin:'https://kindred.example.test', discovery:'current', routes:[
        {kind:'lan', address:'192.168.1.5:443', state:'active', latencyMs:0},
        {kind:'tailscale', address:'100.64.2.5:443', state:'ready', latencyMs:18},
      ]};
      window.__TAURI__ = {core:{invoke:async (command, args) => {
        if (command === 'open_local_network_settings') {
          settingsCalls.push(args);
          if (window.failOpen) throw new Error('Internal native error');
          return null;
        }
        if (command !== 'connection_routes') return null;
        calls.push(args);
        if (window.failRead) throw new Error('Internal native error');
        const result = JSON.parse(JSON.stringify(snapshot));
        if (window.holdNext) {
          window.holdNext = false;
          await new Promise(resolve => window.resumeRead = resolve);
        }
        return result;
      }}};
    }, token);
    const tab = page.locator('#settings-nav [data-settings-page=network]');
    const group = page.locator('#settings-content .connection-routes');
    const rows = group.locator('.route-row');
    const privacy = group.getByRole('button',{name:'Open Privacy & Security'});
    const count = () => page.evaluate(() => calls.length);
    const forced = () => page.evaluate(() => calls.filter(c => c.refresh).length);
    const open = async suffix => {
      await page.goto(origin + suffix);
      await page.locator('#identity-button').click();
      await page.locator('#identity-menu').getByRole('menuitem',{name:'Settings', exact:true}).click();
      await page.locator('#settings-dialog').waitFor();
    };
    await open('/?legacy');
    assert.equal(await tab.count(), 0);
    assert.equal(await count(), 0);

    await open('/');
    assert.equal(await count(), 0);
    await tab.click();
    await group.getByText('In use').waitFor();
    assert.equal(await group.locator('.route-origin').textContent(), 'https://kindred.example.test');
    assert.deepEqual(await rows.locator('code').allTextContents(), ['192.168.1.5:443','100.64.2.5:443']);
    assert.deepEqual(await rows.locator('.route-state').allTextContents(), ['In use','Ready']);
    assert.deepEqual(await rows.locator('.route-latency').allTextContents(), ['0 ms','18 ms']);
    assert.deepEqual(await page.evaluate(() => calls[0]), {refresh:true});
    assert.doesNotMatch(await group.getByRole('status').textContent(), /Local Network/);

    // Poll without any bridge event. A later event must also update the visible routes immediately.
    await page.evaluate(() => snapshot.routes[1].state = 'checking');
    await group.getByText('Checking',{exact:true}).waitFor({timeout:5700});
    await page.evaluate(() => {
      Object.assign(snapshot.routes[0], {state:'unreachable',latencyMs:null});
      snapshot.routes[1].state = 'active';
      snapshot.discovery = 'cached';
      window.dispatchEvent(new Event('kindred-route-changed'));
    });
    await group.getByText('Unreachable').waitFor({timeout:1800});
    assert.equal(await rows.last().locator('.route-state').textContent(), 'In use');
    assert.equal(await rows.first().locator('.route-latency').textContent(), '');
    assert.match(await group.getByRole('status').textContent(), /saved routes/i);
    assert.match(await group.getByRole('status').textContent(), /Privacy & Security → Local Network/);

    assert.equal(await forced(), 1);
    assert.equal(await privacy.count(), 0);

    // Sanitize diagnostics and update a row even if its underlying state stays the same.
    const report = async (failure,label) => {
      await page.evaluate(code => {
        snapshot.routes[0].failure = code;
        window.dispatchEvent(new Event('kindred-routes-updated'));
      },failure);
      await rows.first().getByText(label,{exact:true}).waitFor({timeout:1800});
    };
    for (const [code,label] of [
      ['accessDenied','Access denied'], ['noRoute','No route'], ['timeout','Timed out'],
      ['tls','HTTPS failed'], ['identity','Unverified server'], ['connection','Connection failed'],
      ['Internal native error','Unreachable'], ['refused','Connection refused'],
    ]) {
      await report(code,label);
      assert.equal(await privacy.count(), 0);
      assert.doesNotMatch(await group.textContent(), /Internal native error|Local Network off/);
      if (['accessDenied','noRoute'].includes(code)) {
        assert.match(await group.getByRole('status').textContent(), /missing, click \+ and choose Kindred from Applications/);
      } else {
        assert.doesNotMatch(await group.textContent(), /Local Network/);
      }
    }
    await page.setViewportSize({width:345,height:695});
    await page.evaluate(() => {
      document.documentElement.dataset.theme = 'light';
      document.documentElement.style.setProperty('--text-scale','1.25');
      snapshot.routes[0].address = '[fd00:2222:3333:4444:5555:6666:7777:8888]:8443';
      window.dispatchEvent(new Event('kindred-routes-updated'));
    });
    await group.getByText(/fd00/).waitFor({timeout:1800});
    await report('http','Health check failed');
    assert(await group.evaluate(el => [...el.querySelectorAll('.route-row,code,.route-status,.route-origin')]
      .every(n => n.scrollWidth <= n.clientWidth + 1 && n.getBoundingClientRect().right <= innerWidth)));

    // macOS confirmed a Local Network denial. Only explicit clicks open System Settings.
    await report('localNetworkDenied','Local Network off');
    await privacy.waitFor();
    assert.match(await group.getByRole('status').textContent(), /Privacy & Security → Local Network, turn on Kindred/);
    assert.deepEqual(await page.evaluate(() => settingsCalls), []);
    assert(await privacy.evaluate(el => el.getBoundingClientRect().right <= innerWidth));
    await privacy.click();
    assert.deepEqual(await page.evaluate(() => settingsCalls), [{}]);
    await page.evaluate(() => {
      snapshot.routes[0].state = 'active';
      snapshot.routes[1].state = 'ready';
      window.dispatchEvent(new Event('focus'));
      window.dispatchEvent(new Event('kindred-desktop-resume'));
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await rows.first().getByText('In use').waitFor({timeout:1800});
    assert.equal(await forced(), 2);
    assert.equal(await privacy.count(), 0);
    assert.doesNotMatch(await group.getByRole('status').textContent(), /Local Network/);

    // If the OS could not open Settings, keep plain instructions and suppress repeat actions.
    await page.evaluate(() => {snapshot.routes[0].state = 'unreachable'; window.failOpen = true;});
    await report('localNetworkDenied','Local Network off');
    await privacy.click();
    await group.getByText(/Couldn’t open System Settings/).waitFor();
    await page.evaluate(() => window.dispatchEvent(new Event('kindred-routes-updated')));
    assert.equal(await privacy.count(), 0);
    assert.match(await group.getByRole('status').textContent(), /Privacy & Security → Local Network, turn on Kindred/);
    assert.doesNotMatch(await group.textContent(), /Internal native error/);
    assert.deepEqual(await page.evaluate(() => settingsCalls), [{},{}]);

    // A delayed read cannot overwrite a manual refresh or paint into a different page.
    const delayRead = async () => {
      await page.evaluate(() => {
        window.resumeRead = null;
        window.holdNext = true;
        window.dispatchEvent(new Event('kindred-routes-updated'));
      });
      await page.waitForFunction(() => !!window.resumeRead);
    };
    await delayRead();
    await page.evaluate(() => {
      snapshot.discovery = 'empty';
      snapshot.routes = [{kind:'hostname',address:'kindred.example.test',state:'unverified',latencyMs:null}];
    });
    await group.getByRole('button',{name:'Refresh routes'}).click();
    await group.getByText('Server name').waitFor();
    assert.equal(await forced(), 3);
    await page.evaluate(() => window.resumeRead());
    assert.equal(await rows.count(), 1);
    assert.equal(await rows.locator('.route-state').textContent(), 'Unverified');
    assert.match(await group.getByRole('status').textContent(), /hasn’t shared/);
    await delayRead();
    await page.locator('#settings-nav [data-settings-page=general]').click();
    const afterTab = await count();
    await page.evaluate(() => {window.resumeRead(); window.dispatchEvent(new Event('kindred-routes-updated'));});
    assert.equal(await group.count(), 0);
    assert.equal(await count(), afterTab);

    await page.evaluate(() => window.failRead = true);
    await tab.click();
    await group.getByText(/information is unavailable/).waitFor();
    assert.equal(await rows.count(), 0);
    await page.evaluate(() => {
      window.failRead = false;
      snapshot.discovery = 'restart';
      window.dispatchEvent(new Event('kindred-routes-updated'));
    });
    await group.getByText(/Restart Kindred/).waitFor();
    await page.locator('#settings-close').click();
    const closed = await count();
    await page.evaluate(() => window.dispatchEvent(new Event('kindred-routes-updated')));
    await page.waitForTimeout(3300);
    assert.equal(await count(), closed);
    // A network change must reach the native monitor even outside Settings.
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    assert.equal(await count(), closed+1);
    assert.deepEqual(await page.evaluate(() => calls.at(-1)), {refresh:true});
    // A Mac-specific Settings action must never appear on other platforms.
    await page.setViewportSize({width:1100,height:800});
    await open('/');
    await page.evaluate(() => {
      window.__KINDRED_DESKTOP.platform = 'windows';
      Object.assign(snapshot.routes[0], {state:'unreachable',failure:'localNetworkDenied',latencyMs:null});
    });
    await tab.click();
    await group.getByText('Access denied').waitFor();
    assert.equal(await privacy.count(), 0);
    assert.doesNotMatch(await group.getByRole('status').textContent(), /System Settings/);
    assert.deepEqual(configRequests, []);
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({passed:true,engine:engine.name(),polling:true,routeSwitch:true,diagnostics:true,macPrivacy:true,staleReadsIgnored:true,legacyHidden:true}));
  } finally {
    await browser.close();
    server.closeAllConnections();
    server.close();
  }
})().catch(error => {console.error(error); process.exitCode = 1;});
