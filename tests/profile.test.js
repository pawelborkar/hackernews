'use strict';
const { test, before } = require('node:test');
const assert = require('node:assert/strict');
let createClient;
before(async () => { ({ createClient } = await import('../hn-data.mjs')); });

const response = data => ({ ok: true, json: async () => data });

test('user profile fetches from Firebase first and normalizes profile fields', async () => {
  let requestedUrl = '';
  const api = createClient({
    fetch: async url => {
      requestedUrl = url;
      return response({
        id: 'pg',
        karma: 157316,
        about: 'Bug fixer.',
        created: 1160418092,
        submitted: [1, 2, 3]
      });
    },
    storage: null,
    defer: fn => fn()
  });

  const user = await api.user('pg');
  assert.equal(user.id, 'pg');
  assert.equal(user.karma, 157316);
  assert.equal(user.about, 'Bug fixer.');
  assert.equal(user.created, 1160418092);
  assert.equal(user.submittedCount, 3);
  assert.ok(requestedUrl.includes('firebaseio.com/v0/user/pg.json'));
});

test('user profile caches lookups in memory and avoids duplicate network requests', async () => {
  let requests = 0;
  const api = createClient({
    fetch: async () => {
      requests++;
      return response({ id: 'sama', karma: 42000, about: 'investor', created: 1200000000 });
    },
    storage: null,
    defer: fn => fn()
  });

  const first = await api.user('sama');
  const second = await api.user('sama');
  assert.strictEqual(first, second);
  assert.equal(requests, 1);
  assert.equal(api.peekUser('sama')?.karma, 42000);
});

test('user activity fetches stories and comments with normalized structure', async () => {
  const api = createClient({
    fetch: async url => {
      const decoded = decodeURIComponent(url);
      if (decoded.includes('story,author_pg')) {
        return response({
          hits: [{ objectID: '100', title: 'Bel Language', points: 500, num_comments: 120, author: 'pg' }]
        });
      }
      if (decoded.includes('comment,author_pg')) {
        return response({
          hits: [{ objectID: '200', comment_text: 'Hello world', story_id: 100, story_title: 'Bel Language', author: 'pg' }]
        });
      }
      throw new Error('Unexpected URL: ' + url);
    },
    storage: null,
    defer: fn => fn()
  });

  const stories = await api.userActivity('pg', 'story', 0);
  assert.equal(stories.length, 1);
  assert.equal(stories[0].title, 'Bel Language');
  assert.equal(stories[0].type, 'story');

  const comments = await api.userActivity('pg', 'comment', 0);
  assert.equal(comments.length, 1);
  assert.equal(comments[0].story_title, 'Bel Language');
  assert.equal(comments[0].type, 'comment');
  assert.equal(comments[0].story_id, 100);
});
