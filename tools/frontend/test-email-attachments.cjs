// Synthetic mail only. Every action is intercepted and must be a file removal.
const { chromium, webkit } = require(process.env.KINDRED_PLAYWRIGHT_MODULE || 'playwright');
const { server, token } = require('./fixtures/desktop.cjs');
const assert = require('node:assert/strict');
const path = require('node:path');

(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const browser = await (process.env.WEBKIT ? webkit : chromium).launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 920 } });
    const errors = [], actions = [];
    page.setDefaultTimeout(12000);
    page.on('pageerror', error => errors.push(error.message));
    const files = [
      { filename: 'Project overview.pdf', size: 143360, mimeType: 'application/pdf' },
      { filename: 'image001.png', size: 2301, isInline: true, suspected_inline: true },
      { name: 'logo.png', size: 1200, suspected_inline: true },
      { id: 'UNDISPLAYABLE_ID' },
      { name: 'Milestones-' + 'x'.repeat(75) + '.csv' },
    ];
    const card = {
      id: 'review-files', bot_id: 'piper', kind: 'email', connector: 'gmail', connection: 'Gmail',
      source: 'Codex', tool: 'send_email', title: 'Project update', email_send: true, status: 'pending',
      approval_id: 'review-files', revision: 7, can_remove_attachments: true, attachment_review: true,
      input: { attachments: files.map(file => ({ ...file, contentBytes: 'PRIVATE_CONTENT' })) },
      email: {
        to: { text: 'reader@example.invalid' }, subject: { text: 'Project update' },
        body: { text: 'Here are the updated milestones and the project overview.' },
        attachments: files,
      },
    };
    const messages = () => [{seq:1, sender:'piper', kind:'connector_artifact', run_id:'preview', created:1789050000, connector_artifact:card, text:card.title}];
    await page.addInitScript(value => sessionStorage.setItem('kindred-token', value), token);
    await page.route(origin+'/api/chats/dm-piper*', route => route.fulfill({json:{
      chat:{id:'dm-piper', name:'Piper', members:['piper']}, messages:messages(), page:{has_before:false,has_after:false}
    }}));
    await page.route(origin+'/api/connector-artifacts/*', route => {
      const body = route.request().postDataJSON();
      actions.push(body);
      assert.equal(body.action, 'remove_selected_attachments');
      assert.equal(body.revision, card.revision);
      card.email.attachments = card.email.attachments.filter((_, i) => !body.indices.includes(i));
      card.input.attachments = card.input.attachments.filter((_, i) => !body.indices.includes(i));
      card.attachment_review = card.email.attachments.some(file => file.suspected_inline);
      card.revision++;
      return route.fulfill({ json: card });
    });
    await page.goto(origin);
    const view = page.locator('[data-connector-artifact="review-files"]');
    const disclosure = view.locator('.connector-email-attachments > summary');
    await view.getByText(/To reader@example.invalid · 5 attachments/).waitFor();
    await view.locator('.email-notice-excerpt').click();
    await disclosure.waitFor();
    assert.equal(await view.locator('.email-file-row:visible').count(), 0);
    await disclosure.click();
    await view.getByText('PDF · 140 KB',{exact:true}).waitFor();
    assert.equal(await view.locator('.email-file-row:visible').count(), 5);
    assert.doesNotMatch(await view.textContent(), /UNDISPLAYABLE_ID|PRIVATE_CONTENT/);
    assert.equal(await view.locator('.is-flagged').count(), 2);
    const folder = process.env.KINDRED_TEST_ARTIFACTS;
    if (folder) await view.screenshot({ path: path.join(folder,'files-open.png') });
    await page.setViewportSize({ width: 344, height: 840 });
    await page.evaluate(() => {
      document.documentElement.style.setProperty('--text-scale','1.35');
      document.documentElement.dataset.theme='light';
    });
    await page.waitForTimeout(300);
    assert(await view.locator('.connector-email-attachments').evaluate(n=>n.scrollWidth<=n.clientWidth+1));
    if (folder) await view.screenshot({ path: path.join(folder,'files-narrow.png') });
    await view.getByRole('button',{name:'Remove possible signatures'}).click();
    await view.getByText('3 attachments',{exact:true}).waitFor();
    await view.getByRole('button',{name:'Remove Attached file 2'}).click();
    await view.getByText('2 attachments',{exact:true}).waitFor();
    assert.deepEqual(actions, [
      {action:'remove_selected_attachments',revision:7,indices:[1,2]},
      {action:'remove_selected_attachments',revision:8,indices:[1]},
    ]);
    assert.equal(card.status,'pending');
    assert.equal(await view.locator('.email-file-row:visible').count(),2);
    await view.getByText('Project overview.pdf',{exact:true}).waitFor();
    await view.locator('.email-notice-title').click();
    await disclosure.waitFor({state:'hidden'});

    // A long thread should not require scrolling past every signature to remove them.
    const extras = Array.from({length:15}, (_,i)=>({filename:'signature-'+i+'.png',suspected_inline:true}));
    card.email.attachments = [files[0],...extras];
    card.input.attachments = [...card.email.attachments];
    card.attachment_review = true;
    card.revision++;
    await page.reload();
    await view.locator('.email-notice-excerpt').click();
    await disclosure.click();
    const removeBatch = view.getByRole('button',{name:'Remove possible signatures'});
    assert(await removeBatch.evaluate(n=>n.getBoundingClientRect().bottom<=n.closest('details').querySelector('ul').getBoundingClientRect().top));
    await removeBatch.click();
    await view.getByText('1 attachment',{exact:true}).waitFor();
    assert.deepEqual(actions[2].indices,Array.from({length:15},(_,i)=>i+1));
    assert.deepEqual(card.input.attachments,[files[0]]);
    assert.equal(card.status,'pending');

    // The same list renders in a received message without mutating its source.
    await page.evaluate(async () => {
      const { connectorCard } = await import('/connector-cards.js');
      const node = tag => document.createElement(tag);
      const receipt = connectorCard({
        id:'received', kind:'email', connector:'outlook', title:'Mail', tool:'read_message',
        read_only:true, status:'completed', records:[{title:'Mail',fields:{},email:{
          body:{key:'body',text:'Message'},attachments:[{name:'inline.png',isInline:true,size:123}]
        }}]
      },{inline:true, button:()=>node('button'), heading:()=>node('span')});
      const dialog = node("dialog"); dialog.append(receipt); document.body.append(dialog); dialog.showModal();
    });
    const received = page.locator('[data-connector-artifact="received"]');
    await received.locator('.connector-email-attachments > summary').click();
    await received.getByText('inline.png').waitFor();
    assert.match(await received.innerText(),/Inline · 123 B/);
    assert.equal(await received.locator('.connector-email-attachments button').count(),0);
    assert.deepEqual(errors,[]);
    console.log('Email file disclosure, selected removal, revision, sizing and read-only receipts passed');
  } finally {
    await browser.close();
    server.close();
  }
})().catch(error => {console.error(error);process.exitCode=1;});
