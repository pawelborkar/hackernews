'use strict';
const { test, before } = require('node:test');
const assert = require('node:assert/strict');
let createClient;
before(async () => { ({ createClient } = await import('../hn-data.mjs')); });

const hit = id => ({ objectID: String(id), title: `Story ${id}`, author: 'alice', points: 10, num_comments: 2 });
const item = id => ({ id, title: `Story ${id}`, children: [] });
const response = data => ({ ok: true, json: async () => data });
const tick = () => new Promise(resolve => setImmediate(resolve));
function storage() {
  const map = new Map();
  return {
    get length() { return map.size; }, key: index => [...map.keys()][index],
    getItem: key => map.get(key) ?? null, setItem: (key, value) => map.set(key, value),
    removeItem: key => map.delete(key)
  };
}
function client(fetch, extra = {}) {
  return createClient({ fetch, storage: null, defer: fn => fn(), ...extra });
}

test('navigation joins a prefetched discussion instead of starting duplicate requests', async () => {
  let requests = 0;
  let finish;
  const api = client(() => { requests++; return new Promise(resolve => { finish = resolve; }); });
  api.prefetchThread(123);
  const first = api.thread(123);
  const second = api.thread('123');
  assert.equal(requests, 1);
  finish(response(item(123)));
  assert.strictEqual(await first, await second);
  await api.thread(123);
  assert.equal(requests, 1);
});

test('feed requests are shared and fresh cache avoids all network work', async () => {
  let requests = 0;
  const api = client(async url => {
    requests++;
    if (url.includes('stories.json')) return response([2]);
    if (url.includes('/search')) return response({ hits: [hit(2)] });
    return response(item(2));
  });
  const [a, b] = await Promise.all([api.feed('new'), api.feed('new')]);
  assert.strictEqual(a, b);
  assert.strictEqual(await api.feed('new'), a);
  assert.equal(requests, 2);
});

test('reload restores cached feed and thread without a network request', async () => {
  const disk = storage();
  const api = client(async url => {
    if (url.includes('stories.json')) return response([3]);
    if (url.includes('/item')) return response(item(3));
    return response({ hits: [hit(3)] });
  }, { storage: disk });
  await api.feed('new');
  await api.thread(3);
  const reloaded = client(() => { throw new Error('network must not run'); }, { storage: disk });
  assert.equal(reloaded.peekFeed('new')[0].id, 3);
  assert.deepEqual((await reloaded.thread(3)).children, []);
  assert.equal((await reloaded.feed('new'))[0].id, 3);
});

test('stale content is available synchronously and survives failed revalidation', async () => {
  let time = 1000;
  let fail = false;
  const api = client(async url => {
    if (fail) throw new Error('offline');
    if (url.includes('stories.json')) return response([4]);
    return response(item(4));
  }, { now: () => time });
  const old = await api.feed('new');
  time += 61000;
  fail = true;
  assert.strictEqual(api.peekFeed('new'), old);
  await assert.rejects(api.feed('new'), /offline/);
  assert.strictEqual(api.peekFeed('new'), old);
});

test('expired content is discarded and a manual refresh bypasses fresh cache', async () => {
  let requests = 0;
  let time = 1000;
  const api = client(async url => {
    requests++;
    if (url.includes('stories.json')) return response([requests]);
    if (url.includes('/search')) return response({ hits: [hit(requests)] });
    const id = Number(url.split('/').at(-1).replace('.json', '')) || requests;
    return response(item(id));
  }, { now: () => time });
  await api.feed('new');
  assert.equal((await api.feed('new', 0, { force: true }))[0].id, 4);
  time += 86400001;
  assert.equal(api.peekFeed('new'), undefined);
});

test('transient errors retry once and successful retry is cached', async () => {
  let requests = 0;
  const api = client(async () => ++requests === 1
    ? { ok: false, status: 503 } : response(item(6)));
  assert.equal((await api.thread(6)).id, 6);
  await api.thread(6);
  assert.equal(requests, 2);
});

test('404 and rate limits do not retry or invent a discussion', async () => {
  for (const status of [404, 429]) {
    let requests = 0;
    const api = client(async () => { requests++; return { ok: false, status }; });
    await assert.rejects(api.thread(7), new RegExp(String(status)));
    assert.equal(requests, 1);
    assert.equal(api.peekThread(7), undefined);
  }
});

test('failed requests leave the in-flight map so Retry can recover', async () => {
  let fail = true;
  const api = client(async () => { if (fail) throw new Error('offline'); return response(item(8)); });
  await assert.rejects(api.thread(8));
  fail = false;
  assert.equal((await api.thread(8)).id, 8);
});

test('a stalled response body is aborted, retried, and then reports a timeout', async () => {
  let aborted = 0;
  const api = client(async (_url, { signal }) => ({
    ok: true,
    json: () => new Promise((_resolve, reject) => signal.addEventListener('abort', () => {
      aborted++;
      reject(new Error('timed out'));
    }, { once: true }))
  }), { timeoutMs: 5 });
  await assert.rejects(api.thread(9), /timed out/);
  assert.equal(aborted, 2);
});

test('malformed JSON, malformed payloads, and mismatched IDs never enter cache', async () => {
  for (const result of [response(null), response({ id: 11, children: [] }), response({ id: 10 }),
    { ok: true, json: async () => { throw new SyntaxError('bad JSON'); } }]) {
    const api = client(async () => result);
    await assert.rejects(api.thread(10));
    assert.equal(api.peekThread(10), undefined);
  }
  const api = client(async () => response({ hits: [{ objectID: 'bad' }] }));
  await assert.rejects(api.feed('new'));
  assert.equal(api.peekFeed('new'), undefined);
});

test('empty feeds and zero-comment threads are complete cached results', async () => {
  let requests = 0;
  const api = client(async url => {
    requests++;
    if (url.includes('stories.json')) return response([]);
    return response(url.includes('/item') ? item(12) : { hits: [] });
  });
  assert.deepEqual(await api.feed('new'), []);
  assert.deepEqual((await api.thread(12)).children, []);
  await api.feed('new');
  await api.thread(12);
  assert.equal(requests, 2);
});

test('speculation is limited to two requests and does not block foreground work', async () => {
  const finish = [];
  const api = client(url => new Promise(resolve => {
    const id = Number(url.split('/').at(-1).replace('.json', ''));
    finish.push(() => resolve(response(item(id))));
  }));
  api.prefetchThread(13);
  api.prefetchThread(14);
  api.prefetchThread(15);
  assert.equal(finish.length, 2);
  const foreground = api.thread(16);
  assert.equal(finish.length, 3);
  finish.forEach(fn => fn());
  assert.equal((await foreground).id, 16);
});

test('prefetch failures are throttled but foreground Retry remains available', async () => {
  let requests = 0;
  const api = client(async () => { requests++; throw new Error('offline'); });
  api.prefetchThread(17);
  await tick();
  api.prefetchThread(17);
  await tick();
  assert.equal(requests, 2);
  await assert.rejects(api.thread(17));
  assert.equal(requests, 4);
});

test('storage quota failures and corrupt stored data never prevent loading', async () => {
  const disk = storage();
  disk.setItem('hn:data:v1:item_18', '{invalid');
  disk.setItem = () => { throw new Error('quota'); };
  const api = client(async () => response(item(18)), { storage: disk });
  assert.equal(api.peekThread(18), undefined);
  assert.equal((await api.thread(18)).id, 18);
});

test('persistent cache is bounded and leaves user data intact', async () => {
  const disk = storage();
  disk.setItem('saved', '[{"id":99}]');
  const api = client(async url => {
    const id = Number(url.split('/').at(-1).replace('.json', ''));
    return response(item(id));
  }, { storage: disk });
  for (let id = 20; id < 40; id++) await api.thread(id);
  assert.equal(disk.length, 13);
  assert.equal(disk.getItem('saved'), '[{"id":99}]');
});

test('normalization preserves comment order, deleted parents, and deep trees', async () => {
  const deep = { id: 101, title: 'Deep', text: 'root', children: [] };
  let node = deep;
  for (let i = 0; i < 5000; i++) {
    const child = { id: 102 + i, text: 'child', children: [] };
    node.children.push(child);
    node = child;
  }
  const api = client(async () => response({ id: 100, title: 'Root Story', children: [
    { id: 99, text: '', children: [{ id: 98, text: 'surviving reply', children: [] }] },
    { id: 97, text: '', children: [] }, deep
  ] }));
  const result = await api.thread(100);
  assert.equal(result.num_comments, 5003);
  assert.deepEqual(result.children.map(node => node.id), [99, 101]);
  assert.equal(result.children[0].author, '[deleted]');
});

test('invalid routes are rejected before any request', async () => {
  const api = client(() => { throw new Error('should not fetch'); });
  for (const id of [0, -1, 'bad', null, 1.5, Number.MAX_SAFE_INTEGER + 1]) await assert.rejects(api.thread(id), /Invalid item ID/);
  await assert.rejects(api.feed('unknown'), /Invalid feed/);
  await assert.rejects(api.feed('new', -1), /Invalid feed/);
});

function rankedIDs(url) {
  return [...(new URL(url).searchParams.get('tags') || '').matchAll(/story_(\d+)/g)].map(match => Number(match[1]));
}

test('Top pages through the full ranked list and preserves order from unordered batch results', async () => {
  const ids = Array.from({ length: 95 }, (_, i) => 7000 + i);
  let rankings = 0;
  let batches = 0;
  const api = client(async url => {
    if (url.endsWith('/topstories.json')) { rankings++; return response(ids); }
    batches++;
    assert.ok(!url.includes('front_page'));
    return response({ hits: rankedIDs(url).reverse().map(hit) });
  });
  for (let page = 0; page < 4; page++) {
    const result = await api.feedPage('top', page);
    assert.deepEqual(result.stories.map(story => story.id), ids.slice(page * 30, (page + 1) * 30));
    assert.equal(result.hasMore, page < 3);
  }
  assert.deepEqual(await api.feedPage('top', 4), { stories: [], hasMore: false });
  assert.equal(rankings, 1);
  assert.equal(batches, 4);
});

test('Top cache survives reload without refetching the ranking or story summaries', async () => {
  const disk = storage();
  let requests = 0;
  const fetch = async url => {
    requests++;
    return response(url.endsWith('/topstories.json') ? [8001, 8002] : { hits: rankedIDs(url).map(hit) });
  };
  const api = client(fetch, { storage: disk });
  await api.feedPage('top');
  const reloaded = client(() => { throw new Error('must not fetch'); }, { storage: disk });
  assert.equal(reloaded.peekFeedPage('top').stories.length, 2);
  assert.equal((await reloaded.feedPage('top')).hasMore, false);
  assert.equal(requests, 2);
});

test('Top resolves index lag with bounded official API requests and does not mistake deleted items for the end', async () => {
  const ids = Array.from({ length: 61 }, (_, i) => 9000 + i);
  let active = 0;
  let maximum = 0;
  const api = client(async url => {
    if (url.endsWith('/topstories.json')) return response(ids);
    if (url.includes('/api/v1/search?')) return response({ hits: rankedIDs(url).filter(id => id % 2).map(hit) });
    active++;
    maximum = Math.max(maximum, active);
    await tick();
    active--;
    const id = Number(url.match(/\/item\/(\d+)\.json/)[1]);
    return response(id === 9000 ? { id, deleted: true } : { id, title: `Story ${id}`, by: 'bob', score: 12, descendants: 3 });
  });
  const first = await api.feedPage('top', 0);
  assert.equal(first.stories.length, 29);
  assert.equal(first.hasMore, true);
  assert.deepEqual(first.stories.map(story => story.id), ids.slice(1, 30));
  assert.ok(maximum <= 6);
  assert.equal((await api.feedPage('top', 1)).stories.length, 30);
  assert.equal((await api.feedPage('top', 2)).hasMore, false);
});

test('Top keeps a stable ranking across pages and invalidates page caches when explicitly refreshed', async () => {
  let ids = Array.from({ length: 60 }, (_, i) => 10000 + i);
  const old = [...ids];
  let rankings = 0;
  let time = 1000;
  const api = client(async url => {
    if (url.endsWith('/topstories.json')) { rankings++; return response(ids); }
    return response({ hits: rankedIDs(url).map(hit) });
  }, { now: () => time });
  await api.feedPage('top', 0);
  ids = Array.from({ length: 60 }, (_, i) => 11000 + i);
  time += 120000;
  assert.deepEqual((await api.feedPage('top', 1)).stories.map(story => story.id), old.slice(30));
  assert.equal(rankings, 1);
  await api.feedPage('top', 0, { force: true });
  assert.deepEqual((await api.feedPage('top', 1)).stories.map(story => story.id), ids.slice(30));
  assert.equal(rankings, 2);
});

test('a failed Top summary lookup can retry without caching an incomplete page', async () => {
  let fail = true;
  const api = client(async url => {
    if (url.endsWith('/topstories.json')) return response([12001, 12002]);
    if (url.includes('/api/v1/search?')) return response({ hits: [hit(12001)] });
    if (fail) throw new Error('item unavailable');
    return response({ id: 12002, title: 'Recovered', by: 'bob' });
  });
  await assert.rejects(api.feedPage('top'), /item unavailable/);
  assert.equal(api.peekFeedPage('top'), undefined);
  fail = false;
  assert.equal((await api.feedPage('top')).stories.length, 2);
});

test('feeds respect API page metadata for partial pages and exact-size final pages', async () => {
  const api = client(async url => {
    const page = Number(new URL(url).searchParams.get('page'));
    return response({ hits: Array.from({ length: page ? 30 : 12 }, (_, i) => hit(13000 + page * 30 + i)), nbPages: 2 });
  });
  assert.equal((await api.feedPage('past', 0)).hasMore, true);
  assert.equal((await api.feedPage('past', 1)).hasMore, false);
});

test('thread recursively resolves Firebase kids tree with bounded concurrency', async () => {
  const api = client(async url => {
    if (url.endsWith('/item/200.json')) {
      return response({ id: 200, title: 'Discussion 200', by: 'alice', score: 25, descendants: 3, kids: [201, 202] });
    }
    if (url.endsWith('/item/201.json')) {
      return response({ id: 201, parent: 200, by: 'bob', text: 'Top comment', kids: [203], time: 1000 });
    }
    if (url.endsWith('/item/202.json')) {
      return response({ id: 202, parent: 200, by: 'charlie', text: 'Another comment', kids: [], time: 1001 });
    }
    if (url.endsWith('/item/203.json')) {
      return response({ id: 203, parent: 201, by: 'dave', text: 'Nested reply', kids: [], time: 1002 });
    }
    throw new Error('Unexpected URL: ' + url);
  });
  const result = await api.thread(200);
  assert.equal(result.id, 200);
  assert.equal(result.title, 'Discussion 200');
  assert.equal(result.children.length, 2);
  assert.equal(result.children[0].id, 201);
  assert.equal(result.children[0].children.length, 1);
  assert.equal(result.children[0].children[0].id, 203);
  assert.equal(result.children[0].children[0].text, 'Nested reply');
  assert.equal(result.children[1].id, 202);
});
