'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { readFile } = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require('playwright');
let browser, server, origin;
const hit = id => ({ objectID: String(id), title: `Story ${id}`, author: 'alice', points: 10, num_comments: 0 });
const item = (id, children = []) => ({ id, title: `Story ${id}`, author: 'alice', children });
const comment = (id, children = []) => ({ id, author: 'bob', text: `<p>Comment ${id}</p>`, children });
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const gate = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };
const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body), headers: { 'access-control-allow-origin': '*' } });

before(async () => {
  const files = new Set(['index.html', 'app.js', 'hn-data.js', 'style.css', 'favicon.svg']);
  server = createServer(async (req, res) => {
    const file = new URL(req.url, 'http://localhost').pathname.slice(1) || 'index.html';
    if (!files.has(file)) { res.writeHead(404).end(); return; }
    const type = file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : file.endsWith('.svg') ? 'image/svg+xml' : 'text/html';
    res.writeHead(200, { 'content-type': type });
    res.end(await readFile(path.join(__dirname, '..', file)));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome', headless: true });
});
after(async () => { await browser?.close(); await new Promise(resolve => server?.close(resolve)); });

async function setup(t, handler, init) {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    // Keep tests deterministic; explicit hover/focus prefetch is tested separately.
    Object.defineProperty(navigator, 'connection', { configurable: true, value: { saveData: true } });
  });
  if (init) await page.addInitScript(init);
  await page.route('https://hn.algolia.com/api/v1/**', route => handler(new URL(route.request().url()), route));
  t.after(async () => { await context.close(); assert.deepEqual(errors, [], 'uncaught browser errors'); });
  return page;
}
async function feedReady(page, id) { await page.locator(`#feed-items article[data-id="${id}"]`).waitFor(); }
async function threadReady(page, id) {
  await page.waitForFunction(id => document.querySelector('#thread-story-header h1')?.textContent.includes(`Story ${id}`), id);
  await page.waitForFunction(() => document.querySelector('#comment-tree').getAttribute('aria-busy') === 'false');
}

test('feed failure shows Retry, recovers, and never shows demo stories', async t => {
  let fail = true;
  const page = await setup(t, (_url, route) => json(route, fail ? {} : { hits: [hit(101)] }, fail ? 503 : 200));
  await page.goto(origin);
  await page.getByRole('button', { name: 'Retry', exact: true }).waitFor();
  assert.equal(await page.locator('#feed-items article').count(), 0);
  fail = false;
  await page.getByRole('button', { name: 'Retry', exact: true }).click();
  await feedReady(page, 101);
  assert.equal(await page.locator('[data-fetch-notice]').count(), 0);
});

test('slow older feed cannot overwrite newer navigation', async t => {
  const old = gate();
  const started = gate();
  const page = await setup(t, async (url, route) => {
    if (url.searchParams.get('tags') === 'front_page') { started.resolve(); await old.promise; return json(route, { hits: [hit(201)] }); }
    return json(route, { hits: [hit(202)] });
  });
  await page.goto(origin);
  await started.promise;
  await page.evaluate(() => { location.hash = '#/new'; });
  await feedReady(page, 202);
  const finished = page.waitForResponse(response => response.url().includes('front_page'));
  old.resolve();
  await finished;
  await pause(80);
  assert.equal(await page.locator('#feed-items article').getAttribute('data-id'), '202');
  assert.match(await page.title(), /^New/);
});

test('hover, focus, and navigation share one discussion request', async t => {
  let requests = 0;
  const started = gate();
  const finish = gate();
  const page = await setup(t, async (url, route) => {
    if (url.pathname.includes('/items/')) { requests++; started.resolve(); await finish.promise; return json(route, item(301, [comment(302)])); }
    return json(route, { hits: [hit(301)] });
  }, () => Object.defineProperty(navigator, 'connection', { configurable: true, value: { saveData: false } }));
  await page.goto(origin);
  await feedReady(page, 301);
  const link = page.locator('a[aria-label="0 comments on Story 301"]');
  await link.hover();
  await started.promise;
  await link.focus();
  await link.click();
  finish.resolve();
  await threadReady(page, 301);
  await page.locator('#c302').waitFor();
  assert.equal(requests, 1);
});

test('late discussion response cannot replace a different discussion', async t => {
  const old = gate();
  const started = gate();
  const page = await setup(t, async (url, route) => {
    if (url.pathname.endsWith('/401')) { started.resolve(); await old.promise; return json(route, item(401, [comment(403)])); }
    return json(route, item(402, [comment(404)]));
  });
  await page.goto(origin + '/#/item/401');
  await started.promise;
  await page.evaluate(() => { location.hash = '#/item/402'; });
  await threadReady(page, 402);
  const finished = page.waitForResponse(response => response.url().endsWith('/401'));
  old.resolve();
  await finished;
  await pause(80);
  assert.match(await page.locator('#thread-story-header h1').textContent(), /Story 402/);
  assert.equal(await page.locator('#c403').count(), 0);
});

test('cached feed renders while stale revalidation is pending and survives its failure', async t => {
  const finish = gate();
  const page = await setup(t, async (_url, route) => { await finish.promise; return json(route, {}, 503); }, () => {
    localStorage.setItem('hn:data:v1:feed_top_0', JSON.stringify({ timestamp: Date.now() - 180000, data: [{ id: 501, title: 'Cached story', points: 5, num_comments: 0 }] }));
  });
  await page.goto(origin);
  await feedReady(page, 501);
  assert.equal(await page.locator('#feed-items .animate-pulse').count(), 0);
  finish.resolve();
  await page.getByText('Showing saved stories. Could not refresh.').waitFor();
  assert.equal(await page.locator('#feed-items article').count(), 1);
});

test('reload keeps an empty discussion complete without refetching or skeletons', async t => {
  let requests = 0;
  const page = await setup(t, (_url, route) => { requests++; return json(route, item(601)); });
  await page.goto(origin + '/#/item/601');
  await threadReady(page, 601);
  await page.waitForFunction(() => localStorage.getItem('hn:data:v1:item_601'));
  await page.reload();
  await threadReady(page, 601);
  assert.equal(requests, 1);
  assert.match(await page.locator('#comment-tree').textContent(), /No comments yet/);
  assert.equal(await page.locator('#comment-tree .animate-pulse').count(), 0);
});

test('failed pagination retries the same page and deduplicates overlapping stories', async t => {
  let fail = true;
  const pages = [];
  const page = await setup(t, (url, route) => {
    const page = Number(url.searchParams.get('page'));
    pages.push(page);
    if (!page) return json(route, { hits: Array.from({ length: 30 }, (_, i) => hit(700 + i)) });
    return fail ? json(route, {}, 503) : json(route, { hits: [hit(729), hit(730)] });
  });
  await page.goto(origin);
  await feedReady(page, 700);
  await page.getByRole('button', { name: 'Load more stories' }).click();
  await page.getByText('Could not load more stories. Try More again.').waitFor();
  fail = false;
  await page.getByRole('button', { name: 'Load more stories' }).click();
  await feedReady(page, 730);
  assert.deepEqual(pages, [0, 1, 1, 1]);
  assert.equal(await page.locator('#feed-items article').count(), 31);
  assert.equal(await page.locator('#feed-items article[data-id="729"]').count(), 1);
});

test('large discussions paint progressively, preserve hierarchy, and cancel on navigation', async t => {
  const page = await setup(t, (url, route) => {
    const id = Number(url.pathname.split('/').at(-1));
    if (id === 801) return json(route, item(id, [comment(802, [comment(803)]), ...Array.from({ length: 998 }, (_, i) => comment(900 + i))]));
    return json(route, item(id, [comment(804)]));
  });
  await page.goto(origin + '/#/item/801');
  await page.locator('#c802').waitFor();
  const initial = await page.locator('#comment-tree .focusable-item').count();
  assert.ok(initial > 0 && initial < 1000, `progressive first paint: ${initial}`);
  await page.waitForFunction(() => document.querySelectorAll('#comment-tree .focusable-item').length === 1000);
  assert.equal(await page.locator('#c802 > .comment-body > #c803').count(), 1);
  await page.locator('#c802 > .chead > .toggle-indicator').click();
  assert.ok(await page.locator('#c802 > .comment-body').evaluate(el => el.classList.contains('collapsed-content')));
  await page.evaluate(() => { location.hash = '#/item/805'; });
  await threadReady(page, 805);
  await page.locator('#c804').waitFor();
  assert.equal(await page.locator('#comment-tree .focusable-item').count(), 1);
});

test('disabled browser storage does not prevent feed or comment loading', async t => {
  const page = await setup(t, (url, route) => json(route, url.pathname.includes('/items/') ? item(901) : { hits: [hit(901)] }), () => {
    Object.defineProperty(window, 'localStorage', { get() { throw new Error('storage disabled'); } });
  });
  await page.goto(origin);
  await feedReady(page, 901);
  await page.locator('a[aria-label="0 comments on Story 901"]').click();
  await threadReady(page, 901);
});

test('discussion failures keep the requested identity and Retry recovers', async t => {
  let fail = true;
  const page = await setup(t, (_url, route) => fail ? json(route, {}, 404) : json(route, item(1001, [comment(1002)])));
  await page.goto(origin + '/#/item/1001');
  await page.getByRole('button', { name: 'Retry', exact: true }).waitFor();
  assert.equal(await page.locator('#thread-story-header').getAttribute('data-id'), '1001');
  assert.equal(await page.locator('#comment-tree .focusable-item').count(), 0);
  fail = false;
  await page.getByRole('button', { name: 'Retry', exact: true }).click();
  await threadReady(page, 1001);
  await page.locator('#c1002').waitFor();
});

test('navigation cancels unfinished comment batches', async t => {
  const page = await setup(t, (url, route) => {
    const id = Number(url.pathname.split('/').at(-1));
    return json(route, item(id, id === 1101
      ? Array.from({ length: 2000 }, (_, i) => comment(1200 + i)) : [comment(1103)]));
  });
  await page.goto(origin + '/#/item/1101');
  await page.locator('#c1200').waitFor();
  assert.ok(await page.locator('#comment-tree .focusable-item').count() < 2000);
  await page.evaluate(() => { location.hash = '#/item/1102'; });
  await threadReady(page, 1102);
  await page.locator('#c1103').waitFor();
  await pause(150);
  assert.equal(await page.locator('#comment-tree .focusable-item').count(), 1);
});
