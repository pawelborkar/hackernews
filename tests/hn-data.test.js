'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createClient } = require('../hn-data');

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
  const api = client(async () => { requests++; return response({ hits: [hit(2)] }); });
  const [a, b] = await Promise.all([api.feed('top'), api.feed('top')]);
  assert.strictEqual(a, b);
  assert.strictEqual(await api.feed('top'), a);
  assert.equal(requests, 1);
});

test('reload restores cached feed and thread without a network request', async () => {
  const disk = storage();
  const api = client(async url => response(url.includes('/items/') ? item(3) : { hits: [hit(3)] }), { storage: disk });
  await api.feed('top');
  await api.thread(3);
  const reloaded = client(() => { throw new Error('network must not run'); }, { storage: disk });
  assert.equal(reloaded.peekFeed('top')[0].id, 3);
  assert.deepEqual((await reloaded.thread(3)).children, []);
  assert.equal((await reloaded.feed('top'))[0].id, 3);
});

test('stale content is available synchronously and survives failed revalidation', async () => {
  let time = 1000;
  let fail = false;
  const api = client(async () => {
    if (fail) throw new Error('offline');
    return response({ hits: [hit(4)] });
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
  const api = client(async () => { requests++; return response({ hits: [hit(requests)] }); }, { now: () => time });
  await api.feed('top');
  assert.equal((await api.feed('top', 0, { force: true }))[0].id, 2);
  time += 86400001;
  assert.equal(api.peekFeed('top'), undefined);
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
  await assert.rejects(api.feed('top'));
  assert.equal(api.peekFeed('top'), undefined);
});

test('empty feeds and zero-comment threads are complete cached results', async () => {
  let requests = 0;
  const api = client(async url => { requests++; return response(url.includes('/items/') ? item(12) : { hits: [] }); });
  assert.deepEqual(await api.feed('top'), []);
  assert.deepEqual((await api.thread(12)).children, []);
  await api.feed('top');
  await api.thread(12);
  assert.equal(requests, 2);
});

test('speculation is limited to two requests and does not block foreground work', async () => {
  const finish = [];
  const api = client(url => new Promise(resolve => finish.push(() => resolve(response(item(Number(url.split('/').at(-1))))))));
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
  const api = client(async url => response(item(Number(url.split('/').at(-1)))), { storage: disk });
  for (let id = 20; id < 40; id++) await api.thread(id);
  assert.equal(disk.length, 13);
  assert.equal(disk.getItem('saved'), '[{"id":99}]');
});

test('normalization preserves comment order, deleted parents, and deep trees', async () => {
  const deep = { id: 101, text: 'root', children: [] };
  let node = deep;
  for (let i = 0; i < 5000; i++) {
    const child = { id: 102 + i, text: 'child', children: [] };
    node.children.push(child);
    node = child;
  }
  const api = client(async () => response({ id: 100, children: [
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
  await assert.rejects(api.feed('top', -1), /Invalid feed/);
});
