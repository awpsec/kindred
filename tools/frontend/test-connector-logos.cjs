const assert = require('node:assert/strict');
const {chromium, webkit} = require(process.env.KINDRED_PLAYWRIGHT_MODULE || 'playwright');
const {server, token} = require('./fixtures/desktop.cjs');
const catalog = require('../../ui/connector-catalog.json');
const meeting = require('./fixtures/connector-rendered.json').find(c => c.connector === 'zoom');

// Use two different spellings of the same service before the other two brands.
// The collapsed stack only has three slots, so duplicate marks displace a service.
const calls = [
  ['claude.ai Otter.ai', 'mcp__claude_ai_Otter_ai__search_meetings'],
  ['Otter', 'list_meetings'],
  ['Zoom Meetings', 'list_meetings'],
  ['gcal', 'list_events'],
  ['claude.ai Otter.ai', 'mcp__claude_ai_Otter_ai__search_meetings', 'pending'],
];
const messages = calls.map(([connection, tool, status = 'completed'], i) => ({
  seq: i + 1, sender: 'piper', run_id: meeting.run_id, created: meeting.created + i,
  kind: 'connector_artifact', text: connection,
  connector_artifact: {...meeting, id: 'meeting-' + i, connection, connector: 'claude_connector', source: 'Claude', tool, status},
}));

async function marks(boxes, expected) {
  const actual = await boxes.evaluateAll(nodes => nodes.map(box => {
    const svg = box.querySelector('svg');
    const rect = svg?.getBoundingClientRect();
    if (!svg?.querySelector('path[d]') || !rect.width || !rect.height || !svg.getBBox().width) return 'missing artwork';
    return box.dataset.brand || svg.closest('[data-brand]')?.dataset.brand;
  }));
  assert.deepEqual(actual, expected);
}

(async () => {
  const engine = process.env.WEBKIT ? webkit : chromium;
  const browser = await engine.launch();
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const origin = 'http://127.0.0.1:' + server.address().port;
    const page = await browser.newPage({reducedMotion: 'reduce'});
    const errors = [], remote = [];
    page.setDefaultTimeout(10000);
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(t => sessionStorage.setItem('kindred-token', t), token);
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin === origin) return route.continue();
      if (url.protocol === 'https:' || url.protocol === 'http:') remote.push(url.hostname);
      return route.abort();
    });
    await page.route(url => url.origin === origin && url.pathname.startsWith('/api/chats/dm-piper'), r => r.fulfill({json: {
      chat: {id: 'dm-piper', name: 'Piper', members: ['piper']}, messages, page: {has_before: false, has_after: false},
    }}));
    await page.route(origin + '/api/composio', r => r.fulfill({json: {configured: true, apps: []}}));
    const apps = [...catalog, {id: 'otter', name: 'Otter.ai', description: 'Meeting notes'}]
      .map(({id, name, description}) => ({id, name, description, logo: 'https://example.invalid/' + id + '.svg'}));
    const items = [...apps, {id: 'unknown-fixture', name: 'Unlisted app'}];
    await page.route(origin + '/api/marketplace?*', r => r.fulfill({json: {items, next_cursor: null}}));

    await page.goto(origin);
    const mappings = await page.evaluate(async () => {
      const {connectorBrand, connectorSite, connectorMark} = await import('/connector-brands.js');
      const brand = (...args) => connectorBrand(...args).key;
      const site = raw => connectorSite(new URL(raw)) || 'web';
      return [
        brand('claude_connector', 'mcp__claude_ai_Otter_ai__search_meetings'),
        brand('codex Otter.ai'), brand('codex_connector', 'mcp__codex_apps__google_meet_list_conferences'),
        brand('Meetings', 'list_meetings', 'google_meet'),
        brand('Meetings', 'search_meetings'), brand('Gmail', 'zoom_create_meeting'),
        brand('Connected app', 'OTTER_AI_LIST_MEETINGS'), brand('Microsoft Teams Meetings'),
        brand('Google Workspace', 'google_meet_list_conferences'), brand('Atlassian', 'getJiraIssue'),
        brand('Fireflies.ai'), brand('Cisco Webex Meetings'), brand('Granola AI'),
        brand('Fathom Video'), brand('Not Otter', 'search_meetings'),
        site('https://otter.ai/u/recording'), site('https://us06web.zoom.us/j/123'),
        site('https://meet.google.com/abc'), site('https://docs.google.com/spreadsheets/d/123'),
        site('https://otter.ai.invalid/'), site('https://meet.google.com@invalid.example/'),
        site('https://guest@zoom.us/'), site('https://constructor/'), connectorMark('constructor'),
      ];
    });
    assert.deepEqual(mappings, [
      'otter', 'otter', 'googlemeet', 'googlemeet', 'meetings', 'gmail', 'otter', 'microsoftteams', 'googlemeet', 'jira',
      'fireflies', 'webex', 'granola', 'fathom', 'nototter', 'otter', 'zoom', 'googlemeet', 'googlesheets',
      'web', 'web', 'web', 'web', null,
    ]);
    const stack = page.locator('.connector-stack');
    await stack.waitFor();
    for (const theme of ['dark', 'light']) for (const chatLayout of ['dock', 'reader', 'thread']) {
      await page.evaluate(settings => {Object.assign(document.documentElement.dataset, settings);}, {theme, chatLayout});
      await marks(stack.locator('.connector-stack-logos .connector-logo'), ['otter', 'zoom', 'googlecalendar']);
      await marks(page.locator('.connector-request .connector-artifact-header .connector-logo'), ['otter']);
    }
    await stack.locator(':scope > summary').click();
    const summaries = stack.locator('.connector-call-summary');
    await summaries.first().click();
    await stack.locator('[data-connector-artifact="meeting-0"]').waitFor();
    await marks(summaries.locator('.connector-logo'), ['otter', 'otter', 'zoom', 'googlecalendar']);

    await page.locator('#identity-button').click();
    await page.getByRole('menuitem', {name: 'Marketplace', exact: true}).click();
    const market = page.getByRole('dialog', {name: 'Marketplace', exact: true});
    const fallback = market.locator('[data-app-id="unknown-fixture"] .app-monogram');
    await fallback.waitFor();
    assert.equal(await fallback.textContent(), 'UN');
    await marks(market.locator('.market-app:not([data-app-id="unknown-fixture"]) .app-monogram'), apps.map(a => a.id));
    await market.locator('[data-app-id="otter"] .market-app-open').click();
    const hero = page.locator('.app-detail-hero .app-monogram');
    await hero.waitFor();
    await marks(hero, ['otter']);
    assert.deepEqual(remote, []);
    assert.deepEqual(errors, []);
    console.log(engine.name(), 'passed', catalog.length, 'catalog marks, meeting aliases, stack, approval and Marketplace');
  } finally {
    await browser.close();
    server.close();
  }
})().catch(e => {console.error(e); process.exitCode = 1;});
