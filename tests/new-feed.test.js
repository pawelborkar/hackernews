'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');

test('new feed uses the official ordering and fills indexing gaps', async () => {
  const { createClient } = await import('../hn-data.mjs');
  const ids = Array.from({ length: 31 }, (_, index) => 5000 - index);
  const requests = [];
  const fetch = async (url) => {
    requests.push(url);
    let data;
    if (url.endsWith('/newstories.json')) data = ids;
    else if (url.includes('/search?')) {
      const tags = new URL(url).searchParams.get('tags');
      assert.match(tags, /story_5000/);
      data = { hits: [4998, 5000].map(id => ({ objectID: String(id), title: `Story ${id}` })) };
    } else {
      const id = Number(url.match(/\/item\/(\d+)\.json/)[1]);
      data = id === 4999 ? { id, deleted: true } : { id, title: `Story ${id}`, type: 'story' };
    }
    return { ok: true, json: async () => data };
  };
  const api = createClient({ fetch, storage: null });
  const first = await api.feedPage('new');
  assert.deepEqual(first.stories.map(story => story.id), ids.slice(0, 30).filter(id => id !== 4999));
  assert.equal(first.hasMore, true);
  assert.ok(requests.some(url => url.endsWith('/item/4999.json')));
});

test('show feed preserves the API order even when search results differ', async () => {
  const { createClient } = await import('../hn-data.mjs');
  const fetch = async url => {
    let data;
    if (url.endsWith('/showstories.json')) data = [20, 19, 18];
    else if (url.includes('/search?')) {
      assert.match(new URL(url).searchParams.get('tags'), /story_20/);
      data = { hits: [18, 20, 99].map(id => ({ objectID: String(id), title: `Show HN: ${id}` })) };
    } else data = { id: 19, type: 'story', title: 'Show HN: 19' };
    return { ok: true, json: async () => data };
  };
  const api = createClient({ fetch, storage: null });
  const page = await api.feedPage('show');
  assert.deepEqual(page.stories.map(story => story.id), [20, 19, 18]);
  assert.equal(page.hasMore, false);
});

test('show feed searches the first result page for each slice of ranked IDs', async () => {
  const { createClient } = await import('../hn-data.mjs');
  const ids = Array.from({ length: 60 }, (_, index) => 1000 - index);
  const fetch = async url => {
    if (url.endsWith('/showstories.json')) {
      return { ok: true, json: async () => ids };
    }
    assert.ok(url.includes('/search?'), `unexpected fallback request: ${url}`);
    const params = new URL(url).searchParams;
    assert.equal(params.get('page'), '0');
    const matches = [...params.get('tags').matchAll(/story_(\d+)/g)];
    return {
      ok: true,
      json: async () => ({ hits: matches.reverse().map(([, id]) => ({ objectID: id, title: `Show HN: ${id}` })) }),
    };
  };
  const api = createClient({ fetch, storage: null });
  await api.feedPage('show');
  const second = await api.feedPage('show', 1);
  assert.deepEqual(second.stories.map(story => story.id), ids.slice(30));
  assert.equal(second.hasMore, false);
});
