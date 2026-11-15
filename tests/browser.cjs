'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { readFile } = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require('playwright');
let browser, server, devServer, origin;
const hit = id => ({ objectID: String(id), title: `Story ${id}`, author: 'alice', points: 10, num_comments: 0 });
const item = (id, children = []) => ({ id, title: `Story ${id}`, author: 'alice', children });
const comment = (id, children = []) => ({ id, author: 'bob', text: `<p>Comment ${id}</p>`, children });
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const gate = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };
const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body), headers: { 'access-control-allow-origin': '*' } });

before(async () => {
  if (process.env.HN_TEST_MODE === 'dev') {
    const { createServer: createDevServer } = await import('vite');
    devServer = await createDevServer({ logLevel: 'error', server: { host: '127.0.0.1', port: 0 } });
    await devServer.listen();
    origin = `http://127.0.0.1:${devServer.httpServer.address().port}`;
  } else {
  const output = path.resolve(__dirname, '../dist');
  server = createServer(async (req, res) => {
    const pathname = new URL(req.url, 'http://localhost').pathname;
    const file = path.resolve(output, '.' + (pathname === '/' ? '/index.html' : pathname));
    if (!file.startsWith(output + path.sep)) { res.writeHead(403).end(); return; }
    try {
      const body = await readFile(file);
      const type = file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : file.endsWith('.svg') ? 'image/svg+xml' : 'text/html';
      res.writeHead(200, { 'content-type': type });
      res.end(body);
    } catch { res.writeHead(404).end(); }

  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
  }
  browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome', headless: true });
});
after(async () => {
  await browser?.close();
  if (devServer) await devServer.close();
  if (server) await new Promise(resolve => server.close(resolve));
});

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
  await page.route('https://hacker-news.firebaseio.com/v0/**', async route => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('stories.json')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(Array.from({ length: 500 }, (_, i) => 1000 + i)),
      });
    }
    if (url.pathname.includes('/user/')) {
      const username = url.pathname.split('/').at(-1).replace('.json', '');
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ id: username, karma: 1, created: 1200000000, about: '' }),
      });
    }
    const wrappedRoute = new Proxy(route, {
      get(target, prop) {
        if (prop === 'fulfill') {
          return async (options) => {
            if (options && options.status && options.status >= 400) return target.fulfill(options);
            try {
              const body = JSON.parse(options.body);
              if (url.pathname.includes('/item/') && body && Array.isArray(body.hits)) {
                const id = Number(url.pathname.split('/').at(-1).replace('.json', ''));
                const hit = body.hits.find(h => Number(h.objectID || h.id) === id) || body.hits[0];
                if (hit) {
                  return target.fulfill({
                    ...options,
                    body: JSON.stringify({
                      id: Number(hit.objectID || hit.id),
                      title: hit.title || hit.story_title,
                      by: hit.author,
                      score: hit.points || 10,
                      descendants: hit.num_comments || 0,
                      time: hit.created_at_i || 1200000000,
                      url: hit.url || '',
                      text: hit.story_text || hit.comment_text || '',
                      type: hit.type || 'story',
                      kids: [],
                    }),
                  });
                }
              }
            } catch {}
            return target.fulfill(options);
          };
        }
        return Reflect.get(target, prop);
      }
    });

    const mappedUrl = new URL(url);
    if (mappedUrl.pathname.includes('/item/')) {
      mappedUrl.pathname = mappedUrl.pathname.replace('/item/', '/items/').replace('.json', '');
    }
    return handler(mappedUrl, wrappedRoute);
  });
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
  await page.goto(origin + '/#/new');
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
    if (url.searchParams.get('tags') === 'story') { started.resolve(); await old.promise; return json(route, { hits: [hit(201)] }); }
    return json(route, { hits: [hit(202)] });
  });
  await page.goto(origin + '/#/new');
  await started.promise;
  await page.evaluate(() => { location.hash = '#/ask'; });
  await feedReady(page, 202);
  const finished = page.waitForResponse(response => new URL(response.url()).searchParams.get('tags') === 'story');
  old.resolve();
  await finished;
  await pause(80);
  assert.equal(await page.locator('#feed-items article').getAttribute('data-id'), '202');
  assert.match(await page.title(), /^Ask/);
});

test('hover, focus, and navigation share one discussion request', async t => {
  let requests = 0;
  const started = gate();
  const finish = gate();
  const page = await setup(t, async (url, route) => {
    if (url.pathname.includes('/items/')) { requests++; started.resolve(); await finish.promise; return json(route, item(301, [comment(302)])); }
    return json(route, { hits: [hit(301)] });
  }, () => Object.defineProperty(navigator, 'connection', { configurable: true, value: { saveData: false } }));
  await page.goto(origin + '/#/new');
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
  const finished = page.waitForResponse(response => response.url().includes('/401'));
  old.resolve();
  await finished;
  await pause(80);
  assert.match(await page.locator('#thread-story-header h1').textContent(), /Story 402/);
  assert.equal(await page.locator('#c403').count(), 0);
});

test('cached feed renders while stale revalidation is pending and survives its failure', async t => {
  const finish = gate();
  const page = await setup(t, async (_url, route) => { await finish.promise; return json(route, {}, 503); }, () => {
    localStorage.setItem('hn:data:v1:feed_v2_new_0', JSON.stringify({ timestamp: Date.now() - 180000, data: { stories: [{ id: 501, title: 'Cached story', points: 5, num_comments: 0 }], hasMore: false } }));
  });
  await page.goto(origin + '/#/new');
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
  await page.goto(origin + '/#/new');
  await feedReady(page, 700);
  // Exercise the manual fallback without scrolling into the automatic trigger.
  await page.evaluate(() => document.getElementById('btn-more').click());
  await page.getByText('Could not load more stories. Try More again.').waitFor();
  fail = false;
  await page.evaluate(() => document.getElementById('btn-more').click());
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
  await page.goto(origin + '/#/new');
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

async function scrollFeed(page, fraction) {
  await page.evaluate(fraction => {
    const range = document.scrollingElement.scrollHeight - innerHeight;
    scrollTo({ top: range * fraction, behavior: 'instant' });
    dispatchEvent(new Event('scroll'));
  }, fraction);
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

test('next page waits for 60% scroll instead of fetching eagerly', async t => {
  const pages = [];
  const page = await setup(t, (url, route) => {
    const cursor = Number(url.searchParams.get('page'));
    pages.push(cursor);
    return json(route, { hits: cursor ? [hit(2030)] : Array.from({ length: 30 }, (_, i) => hit(2000 + i)) });
  }, () => Object.defineProperty(navigator, 'connection', { configurable: true, value: { saveData: false } }));
  await page.setViewportSize({ width: 1000, height: 350 });
  await page.goto(origin + '/#/new');
  await feedReady(page, 2000);
  await pause(200);
  assert.deepEqual(pages, [0]);
  await scrollFeed(page, 0.55);
  await pause(80);
  assert.deepEqual(pages, [0]);
  await scrollFeed(page, 0.61);
  await feedReady(page, 2030);
  assert.deepEqual(pages, [0, 1]);
  assert.equal(await page.locator('#feed-items article').count(), 31);
});

test('scroll bursts and manual loading share one automatic request and stop at the last page', async t => {
  const pages = [];
  const started = gate();
  const finish = gate();
  const page = await setup(t, async (url, route) => {
    const cursor = Number(url.searchParams.get('page'));
    pages.push(cursor);
    if (cursor) { started.resolve(); await finish.promise; }
    return json(route, { hits: cursor ? [hit(2130)] : Array.from({ length: 30 }, (_, i) => hit(2100 + i)) });
  });
  await page.setViewportSize({ width: 1000, height: 350 });
  await page.goto(origin + '/#/new');
  await feedReady(page, 2100);
  await scrollFeed(page, 0.85);
  await started.promise;
  await page.evaluate(() => {
    for (let i = 0; i < 30; i++) dispatchEvent(new Event('scroll'));
    void HNApp.loadMoreStories();
  });
  assert.deepEqual(pages, [0, 1]);
  finish.resolve();
  await feedReady(page, 2130);
  await scrollFeed(page, 1);
  await pause(100);
  assert.deepEqual(pages, [0, 1]);
  assert.ok(await page.locator('#more-container').evaluate(el => el.classList.contains('hidden')));
});

test('a feed shorter than the viewport loads another batch without requiring a scroll', async t => {
  const pages = [];
  const page = await setup(t, (url, route) => {
    const cursor = Number(url.searchParams.get('page'));
    pages.push(cursor);
    return json(route, { hits: cursor ? [hit(2230)] : Array.from({ length: 30 }, (_, i) => hit(2200 + i)) });
  });
  await page.setViewportSize({ width: 1000, height: 5000 });
  await page.goto(origin + '/#/new');
  await feedReady(page, 2230);
  assert.equal(await page.evaluate(() => scrollY), 0);
  assert.deepEqual(pages, [0, 1]);
});

test('automatic failures pause until a manual retry of the same page', async t => {
  let fail = true;
  const pages = [];
  const page = await setup(t, (url, route) => {
    const cursor = Number(url.searchParams.get('page'));
    pages.push(cursor);
    if (!cursor) return json(route, { hits: Array.from({ length: 30 }, (_, i) => hit(2300 + i)) });
    return fail ? json(route, {}, 503) : json(route, { hits: [hit(2330)] });
  });
  await page.setViewportSize({ width: 1000, height: 350 });
  await page.goto(origin + '/#/new');
  await feedReady(page, 2300);
  await scrollFeed(page, 0.85);
  await page.getByText('Could not load more stories. Try More again.').waitFor();
  await scrollFeed(page, 1);
  await page.evaluate(() => { for (let i = 0; i < 30; i++) dispatchEvent(new Event('scroll')); });
  await pause(100);
  assert.deepEqual(pages, [0, 1, 1]);
  fail = false;
  await page.getByRole('button', { name: 'Load more stories' }).click();
  await feedReady(page, 2330);
  assert.deepEqual(pages, [0, 1, 1, 1]);
});

test('automatic pagination cannot append results after navigating to a different feed', async t => {
  const started = gate();
  const finish = gate();
  const page = await setup(t, async (url, route) => {
    if (url.searchParams.get('tags') === 'story') return json(route, { hits: [hit(2500)] });
    if (Number(url.searchParams.get('page'))) { started.resolve(); await finish.promise; return json(route, { hits: [hit(2430)] }); }
    return json(route, { hits: Array.from({ length: 30 }, (_, i) => hit(2400 + i)) });
  });
  await page.setViewportSize({ width: 1000, height: 350 });
  await page.goto(origin + '/#/ask');
  await feedReady(page, 2400);
  await scrollFeed(page, 0.85);
  await started.promise;
  await page.evaluate(() => { location.hash = '#/new'; });
  await feedReady(page, 2500);
  const finished = page.waitForResponse(response => new URL(response.url()).searchParams.get('page') === '1');
  finish.resolve();
  await finished;
  await pause(80);
  assert.equal(await page.locator('#feed-items article').count(), 1);
  assert.equal(await page.locator('#feed-items article[data-id="2430"]').count(), 0);
});

test('overlapping pages cannot cause an automatic fetching loop', async t => {
  const pages = [];
  const page = await setup(t, (url, route) => {
    const cursor = Number(url.searchParams.get('page'));
    pages.push(cursor);
    return json(route, { hits: cursor < 2 ? Array.from({ length: 30 }, (_, i) => hit(2600 + i)) : [hit(2630)] });
  });
  await page.setViewportSize({ width: 1000, height: 5000 });
  const repeatedPage = page.waitForResponse(response => new URL(response.url()).searchParams.get('page') === '1');
  await page.goto(origin + '/#/new');
  await repeatedPage;
  await page.waitForFunction(() => !document.getElementById('btn-more').disabled);
  await pause(100);
  assert.deepEqual(pages, [0, 1]);
  assert.equal(await page.locator('#feed-items article').count(), 30);
  await page.getByRole('button', { name: 'Load more stories' }).click();
  await feedReady(page, 2630);
  assert.deepEqual(pages, [0, 1, 2]);
});

test('score indicators are static and saved stories retain keyboard selection', async t => {
  const page = await setup(t, (_url, route) => json(route, { hits: [hit(3001), hit(3002)] }));
  await page.goto(origin + '/#/new');
  await feedReady(page, 3001);
  await page.keyboard.press('j');
  await page.locator('article[data-id="3001"] .score-indicator').click();
  await page.keyboard.press('Shift+U');
  assert.equal(await page.locator('article[data-id="3001"] .story-points').textContent(), '10 points');
  assert.equal(await page.locator('article[data-id="3001"] .score-indicator').getAttribute('aria-hidden'), 'true');
  assert.equal(await page.locator('.vim-focused').getAttribute('data-id'), '3001');
  await page.keyboard.press('Shift+S');
  assert.equal(await page.locator('article[data-id="3001"] .save-btn').getAttribute('aria-pressed'), 'true');
  await page.keyboard.press('g');
  await page.keyboard.press('b');
  await page.waitForFunction(() => document.getElementById('nav-saved').getAttribute('aria-current') === 'page');
  await feedReady(page, 3001);
  assert.equal(await page.locator('#feed-items article').count(), 1);
  await page.reload();
  await feedReady(page, 3001);
  assert.equal(await page.locator('article[data-id="3001"] .story-points').textContent(), '10 points');
  await page.locator('article[data-id="3001"] .save-btn').click();
  await page.getByText('No saved stories yet').waitFor();
});

test('returning to a feed restores loaded pages and scroll position', async t => {
  const pages = [];
  const page = await setup(t, (url, route) => {
    if (url.pathname.includes('/items/')) return json(route, item(3001));
    const number = Number(url.searchParams.get('page') || 0);
    pages.push(number);
    return json(route, { hits: Array.from({ length: number ? 10 : 30 }, (_, i) => hit(3001 + number * 30 + i)), nbPages: 2 });
  });
  await page.setViewportSize({ width: 1000, height: 500 });
  await page.goto(origin + '/#/new');
  await feedReady(page, 3001);
  await page.getByRole('button', { name: 'Load more stories' }).click();
  await feedReady(page, 3040);
  await scrollFeed(page, 0.4);
  const position = await page.evaluate(() => scrollY);
  await page.evaluate(() => { location.hash = '#/item/3001'; });
  await threadReady(page, 3001);
  await page.goBack();
  await feedReady(page, 3040);
  await page.waitForFunction(y => Math.abs(scrollY - y) < 5, position);
  assert.deepEqual(pages, [0, 1]);
  await scrollFeed(page, 0.8);
  assert.equal(await page.locator('#feed-items article').count(), 40);
  assert.deepEqual(pages, [0, 1]);
});

test('hiding, undo, help, density, and shortcut dismissal retain their behavior', async t => {
  const page = await setup(t, (_url, route) => json(route, { hits: [hit(3101), hit(3102)] }));
  await page.goto(origin + '/#/new');
  await feedReady(page, 3101);
  await page.locator('article[data-id="3101"] .hide-btn').click();
  await page.locator('article[data-id="3101"] .undo-btn').waitFor();
  assert.ok(await page.locator('article[data-id="3101"] .story-content').evaluate(el => el.classList.contains('hidden')));
  await page.keyboard.press('u');
  assert.equal(await page.locator('article[data-id="3101"] .undo-btn').count(), 0);
  await page.keyboard.press('?');
  await page.getByRole('heading', { name: 'Keyboard shortcuts' }).waitFor();
  await page.keyboard.press('Escape');
  assert.ok(await page.locator('#help').evaluate(el => el.classList.contains('hidden')));
  await page.getByRole('button', { name: 'Compact Layout', exact: true }).click();
  assert.equal(await page.locator('body').getAttribute('data-density'), 'compact');
  await page.getByRole('button', { name: 'Dismiss keyboard shortcuts tip' }).click();
  await page.reload();
  await feedReady(page, 3101);
  assert.equal(await page.locator('body').getAttribute('data-density'), 'compact');
  assert.equal(await page.locator('#shortcuts-chip').isVisible(), false);
});

test('read-only comments support folding, parent navigation, and context anchors', async t => {
  const page = await setup(t, (_url, route) => json(route, item(3201, [comment(3202, [comment(3203)])])));
  await page.goto(origin + '/#/item/3201');
  await threadReady(page, 3201);
  await page.locator('#c3203').waitFor();
  await page.locator('#c3203 > .chead .parent-btn').click();
  assert.equal(await page.locator('.vim-focused').getAttribute('data-id'), '3202');
  await page.keyboard.press('z');
  assert.equal(await page.locator('#c3202 > .chead .toggle-indicator').getAttribute('aria-expanded'), 'false');
  assert.equal(await page.locator('#new-comment-text').count(), 0);
  assert.equal(await page.getByRole('button', { name: 'Add Comment' }).count(), 0);
  const commentLink = page.getByRole('link', { name: 'Comment on Hacker News' });
  assert.equal(await commentLink.getAttribute('href'), 'https://news.ycombinator.com/item?id=3201');
  assert.equal(await commentLink.getAttribute('target'), '_blank');
  await page.locator('#c3202 > .chead .score-indicator').click();
  assert.equal(await page.locator('#c3202 > .chead .toggle-indicator').getAttribute('aria-expanded'), 'false');
  await page.reload();
  await threadReady(page, 3201);
  await page.evaluate(() => { location.hash = '#/item/3201#c3203'; });
  await page.waitForFunction(() => document.querySelector('.vim-focused')?.dataset.id === '3203');
});

test('profiles show read-only activity without account controls', async t => {
  const page = await setup(t, (url, route) => {
    const tags = url.searchParams.get('tags') || '';
    if (tags.includes('author_')) return json(route, { hits: tags.startsWith('comment') ? [{ ...hit(3302), comment_text: '<p>A profile comment</p>', story_id: 3301, story_title: 'Profile story' }] : [hit(3301)] });
    return json(route, { hits: [hit(3301)] });
  });
  await page.goto(origin + '/#/user/you');
  await page.getByRole('heading', { name: 'you', exact: true }).waitFor();
  await page.locator('#profile-items article').waitFor();
  await page.getByRole('tab', { name: 'Comments', exact: true }).click();
  await page.getByText('A profile comment', { exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Edit bio' }).count(), 0);
  assert.equal(await page.getByRole('button', { name: 'login' }).count(), 0);
  assert.equal(await page.getByRole('tab', { name: 'Upvoted' }).count(), 0);

});

test('a slow profile tab cannot overwrite a newer tab', async t => {
  const finish = gate();
  const started = gate();
  const page = await setup(t, async (url, route) => {
    if ((url.searchParams.get('tags') || '').startsWith('story,author_')) { started.resolve(); await finish.promise; return json(route, { hits: [hit(3401)] }); }
    return json(route, { hits: [{ ...hit(3402), comment_text: '<p>Newest tab</p>', story_id: 3401 }] });
  });
  await page.goto(origin + '/#/user/you');
  await started.promise;
  await page.getByRole('tab', { name: 'Comments', exact: true }).click();
  await page.getByText('Newest tab', { exact: true }).waitFor();
  const response = page.waitForResponse(response => decodeURIComponent(response.url()).includes('story,author_'));
  finish.resolve();
  await response;
  await pause(80);
  assert.equal(await page.locator('#profile-items article').count(), 0);
  assert.equal(await page.getByRole('tab', { name: 'Comments', exact: true }).getAttribute('aria-selected'), 'true');
});

test('untrusted text, HTML, and story URLs cannot inject script into Solid components', async t => {
  const dangerous = '<svg onload="window.injected=true"></svg><p><a href="javascript:window.injected=true">unsafe</a><a href="https://example.com" onclick="window.injected=true">safe</a></p><script>window.injected=true</script>';
  const page = await setup(t, (url, route) => json(route, url.pathname.includes('/items/')
    ? item(3501, [{ ...comment(3502), text: dangerous }])
    : { hits: [{ ...hit(3501), title: '<img src=x onerror="window.injected=true">', url: 'javascript:window.injected=true' }] }));
  await page.goto(origin + '/#/new');
  await feedReady(page, 3501);
  assert.equal(await page.locator('#feed-items img').count(), 0);
  assert.equal(await page.locator('.story-link').getAttribute('href'), '#/item/3501');
  await page.locator('.story-link').click();
  await threadReady(page, 3501);
  await page.locator('#c3502').waitFor();
  assert.equal(await page.locator('#comment-tree script, #comment-tree svg[onload], #comment-tree [onclick]').count(), 0);
  assert.equal(await page.locator('#c3502 .comment-text a').first().getAttribute('href'), null);
  assert.equal(await page.locator('#c3502 .comment-text a').last().getAttribute('rel'), 'noopener noreferrer');
  assert.equal(await page.evaluate(() => window.injected), undefined);
});

test('clickable controls use pointer cursors and score indicators do not', async t => {
  const page = await setup(t, (_url, route) => json(route, { hits: [hit(3601)] }));
  await page.goto(origin + '/#/new');
  await feedReady(page, 3601);
  assert.equal(await page.locator('.story-link').evaluate(el => getComputedStyle(el).cursor), 'pointer');
  assert.equal(await page.locator('.hide-btn').evaluate(el => getComputedStyle(el).cursor), 'pointer');
  assert.equal(await page.locator('.score-indicator').first().evaluate(el => getComputedStyle(el).cursor), 'default');
});

function batchStoryIDs(url) {
  return [...(url.searchParams.get('tags') || '').matchAll(/story_(\d+)/g)].map(match => Number(match[1]));
}

test('Top loads 30, 60, 90, and the last ranked page at 60% scroll', async t => {
  const ids = Array.from({ length: 95 }, (_, i) => 4000 + i);
  const batches = [];
  let rankings = 0;
  const page = await setup(t, (url, route) => {
    const requested = batchStoryIDs(url);
    batches.push(requested.length);
    return json(route, { hits: requested.reverse().map(hit) });
  });
  await page.route('https://hacker-news.firebaseio.com/v0/topstories.json', route => { rankings++; return json(route, ids); });
  await page.setViewportSize({ width: 1000, height: 350 });
  await page.goto(origin + '/#/top');
  await feedReady(page, 4000);
  assert.equal(await page.locator('#feed-items article').count(), 30);
  for (const last of [4059, 4089, 4094]) {
    await scrollFeed(page, 0.61);
    await feedReady(page, last);
  }
  assert.deepEqual(await page.locator('#feed-items article').evaluateAll(elements => elements.map(el => Number(el.dataset.id))), ids);
  assert.deepEqual(batches, [30, 30, 30, 5]);
  assert.equal(rankings, 1);
  assert.ok(await page.locator('#more-container').evaluate(el => el.classList.contains('hidden')));
});

test('Top continues after a partial page caused by a deleted or unindexed item', async t => {
  const ids = Array.from({ length: 61 }, (_, i) => 5000 + i);
  const page = await setup(t, (url, route) => json(route, { hits: batchStoryIDs(url).filter(id => id !== 5000).map(hit) }));
  await page.route('https://hacker-news.firebaseio.com/v0/topstories.json', route => json(route, ids));
  await page.route('https://hacker-news.firebaseio.com/v0/item/5000.json', route => json(route, { id: 5000, deleted: true }));
  await page.setViewportSize({ width: 1000, height: 350 });
  await page.goto(origin + '/#/top');
  await feedReady(page, 5001);
  assert.equal(await page.locator('#feed-items article').count(), 29);
  assert.equal(await page.locator('#btn-more').isVisible(), true);
  await scrollFeed(page, 0.61);
  await feedReady(page, 5059);
  assert.equal(await page.locator('#feed-items article').count(), 59);
  await scrollFeed(page, 0.61);
  await feedReady(page, 5060);
  assert.equal(await page.locator('#feed-items article').count(), 60);
});
