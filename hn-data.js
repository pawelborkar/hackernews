/* Shared, bounded data cache. No DOM or UI state belongs in this client. */
'use strict';

(function (root) {
  const API = 'https://hn.algolia.com/api/v1';
  const PREFIX = 'hn:data:v1:';
  const MAX_AGE = 24 * 60 * 60 * 1000;
  const TTL = { feed: 60000, item: 120000 };

  function createClient(options = {}) {
    const request = options.fetch || root.fetch.bind(root);
    const now = options.now || Date.now;
    const timeoutMs = options.timeoutMs ?? 4000;
    const defer = options.defer || (fn => root.requestIdleCallback
      ? root.requestIdleCallback(fn, { timeout: 1500 }) : setTimeout(fn, 0));
    let storage = options.storage;
    if (storage === undefined) {
      try { storage = root.localStorage; } catch { storage = null; }
    }
    const memory = new Map();
    const pending = new Map();
    const speculative = new Set();
    const failedPrefetches = new Map();

    function remember(key, entry) {
      memory.delete(key);
      memory.set(key, entry);
      if (memory.size > 80) memory.delete(memory.keys().next().value);
      return entry;
    }

    function valid(key, data) {
      if (key.startsWith('feed_')) {
        return Array.isArray(data) && data.every(item => item && Number.isSafeInteger(item.id)
          && item.id > 0 && typeof item.title === 'string');
      }
      return data && data.id === Number(key.slice(5)) && typeof data.title === 'string'
        && Array.isArray(data.children);
    }

    function peek(key) {
      let entry = memory.get(key);
      if (!entry && storage) {
        try {
          const disk = JSON.parse(storage.getItem(PREFIX + key));
          if (disk && valid(key, disk.data)) entry = remember(key, disk);
        } catch {}
      }
      if (!entry || !Number.isFinite(entry.timestamp) || now() - entry.timestamp > MAX_AGE
        || entry.timestamp > now()) {
        memory.delete(key);
        return undefined;
      }
      return remember(key, entry);
    }

    function save(key, data) {
      const entry = remember(key, { timestamp: now(), data });
      // JSON encoding and storage writes run after the first paint, never on the response path.
      defer(() => {
        if (!storage || memory.get(key) !== entry) return;
        try {
          if (data.num_comments > 1000) return;
          const json = JSON.stringify(entry);
          if (json.length > 250000) return;
          const keys = [];
          for (let i = 0; i < storage.length; i++) {
            const name = storage.key(i);
            if (name?.startsWith(PREFIX) && name !== PREFIX + key) keys.push(name);
          }
          // Each tab's writes are bounded; never remove preferences or saved stories.
          while (keys.length >= 12) storage.removeItem(keys.shift());
          storage.setItem(PREFIX + key, json);
        } catch {} // Full/disabled storage must never break a successful network response.
      });
      return data;
    }

    async function json(url, validate, priority) {
      for (let attempt = 0; attempt < 2; attempt++) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        try {
          const response = await request(url, { signal: controller.signal, priority });
          if (!response.ok) {
            const error = new Error(`HTTP ${response.status}`);
            error.permanent = response.status >= 400 && response.status < 500;
            throw error;
          }
          const data = await response.json();
          if (!validate(data)) throw new Error('Invalid API response');
          return data;
        } catch (error) {
          if (attempt || error.permanent || root.navigator?.onLine === false) throw error;
        } finally {
          // The deadline covers reading the body as well as receiving the headers.
          clearTimeout(timer);
        }
      }
    }

    function get(key, url, validate, normalize, { force = false, priority = 'high' } = {}) {
      // Hover, keyboard focus, idle prefetch and navigation share one request.
      if (pending.has(key)) return pending.get(key);
      const entry = peek(key);
      const ttl = key.startsWith('feed_') ? TTL.feed : TTL.item;
      if (!force && entry && now() - entry.timestamp < ttl) return Promise.resolve(entry.data);
      const promise = json(url, validate, priority).then(data => save(key, normalize(data)))
        .finally(() => pending.delete(key));
      pending.set(key, promise);
      return promise;
    }

    function feedKey(feed, page = 0) { return `feed_${feed}_${page}`; }
    function itemKey(id) { return `item_${id}`; }
    function feed(feed = 'top', page = 0, settings) {
      const feeds = {
        top: ['search', 'front_page'], new: ['search_by_date', 'story'],
        past: ['search', 'story'], ask: ['search', 'ask_hn'],
        show: ['search', 'show_hn'], comments: ['search_by_date', 'comment']
      };
      if (!feeds[feed] || !Number.isSafeInteger(page) || page < 0) {
        return Promise.reject(new Error('Invalid feed'));
      }
      const [endpoint, tags] = feeds[feed];
      const params = new URLSearchParams({ tags, hitsPerPage: '30', page: String(page) });
      if (feed === 'past') params.set('numericFilters', 'points>100');
      return get(feedKey(feed, page), `${API}/${endpoint}?${params}`,
        data => Array.isArray(data?.hits) && data.hits.every(hit => hit
          && Number.isSafeInteger(Number(hit.objectID)) && Number(hit.objectID) > 0),
        data => data.hits.map(hit => {
          const id = Number(hit.objectID);
          const isComment = hit._tags?.includes('comment') || Boolean(hit.comment_text);
          const snippet = plainText(hit.comment_text).slice(0, 100);
          return {
            id, objectID: String(id),
            title: hit.title || hit.story_title || (snippet ? `“${snippet}${snippet.length >= 100 ? '...' : ''}”` : 'Untitled'),
            url: hit.url || hit.story_url || '', author: hit.author || 'anonymous',
            points: hit.points || 0, num_comments: hit.num_comments || 0,
            created_at_i: timestamp(hit), text: hit.story_text || hit.comment_text || '',
            type: isComment ? 'comment' : 'story', parent: hit.story_id || hit.parent_id
          };
        }), settings);
    }

    function thread(id, settings) {
      const numId = Number(id);
      if (!Number.isSafeInteger(numId) || numId <= 0) return Promise.reject(new Error('Invalid item ID'));
      return get(itemKey(numId), `${API}/items/${numId}`,
        data => {
          if (!data || Number(data.id) !== numId || !Array.isArray(data.children)) return false;
          const stack = [...data.children];
          while (stack.length) {
            const node = stack.pop();
            if (!node || !Number.isSafeInteger(Number(node.id)) || Number(node.id) <= 0
              || (node.children !== undefined && !Array.isArray(node.children))) return false;
            if (node.children) for (const child of node.children) stack.push(child);
          }
          return true;
        },
        data => {
          const children = [];
          const stack = [{ source: data.children, target: children }];
          let count = 0;
          while (stack.length) {
            const group = stack.pop();
            for (const comment of group.source) {
              if (!comment || (!comment.text && !comment.children?.length)) continue;
              const node = {
                id: Number(comment.id), author: comment.author || '[deleted]',
                created_at_i: timestamp(comment), text: comment.text || '', children: []
              };
              group.target.push(node);
              count++;
              if (Array.isArray(comment.children)) stack.push({ source: comment.children, target: node.children });
            }
          }
          return {
            id: numId, objectID: String(numId),
            title: data.title || (data.type === 'comment' ? `Comment by ${data.author || 'anonymous'}` : 'Untitled Discussion'),
            url: data.url || '', author: data.author || 'anonymous', points: data.points || 0,
            num_comments: count, created_at_i: timestamp(data), text: data.text || '', children
          };
        }, settings);
    }

    function prefetch(key, load) {
      if (pending.has(key) || speculative.size >= 2 || root.navigator?.connection?.saveData
        || /(^|-)2g$/.test(root.navigator?.connection?.effectiveType || '')
        || root.navigator?.onLine === false) return;
      const failed = failedPrefetches.get(key);
      if (failed !== undefined && now() - failed < 30000) return;
      speculative.add(key);
      load().catch(() => {
        failedPrefetches.set(key, now());
        if (failedPrefetches.size > 80) failedPrefetches.delete(failedPrefetches.keys().next().value);
      }).finally(() => speculative.delete(key));
    }

    return {
      feed, thread,
      peekFeed: (feed, page = 0) => peek(feedKey(feed, page))?.data,
      peekThread: id => peek(itemKey(Number(id)))?.data,
      prefetchThread: id => prefetch(itemKey(Number(id)), () => thread(id, { priority: 'low' })),
      prefetchFeed: (name, page) => prefetch(feedKey(name, page), () => feed(name, page, { priority: 'low' }))
    };
  }

  function timestamp(item) {
    return item.created_at_i || Math.floor(Date.parse(item.created_at) / 1000) || 0;
  }

  function plainText(html) {
    return String(html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = { createClient };
  else root.HNData = { createClient };
})(globalThis);
