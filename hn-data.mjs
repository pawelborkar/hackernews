/* Shared, bounded data cache. No DOM or UI state belongs in this client. */
const root = globalThis;

const API = 'https://hn.algolia.com/api/v1';
const FIREBASE = 'https://hacker-news.firebaseio.com/v0';
const PREFIX = 'hn:data:v1:';
const MAX_AGE = 24 * 60 * 60 * 1000;
const TTL = { feed: 60000, item: 120000 };

const FIREBASE_FEEDS = {
  top: 'topstories',
  new: 'newstories',
  best: 'beststories',
  ask: 'askstories',
  show: 'showstories',
  jobs: 'jobstories',
};

export function createClient(options = {}) {
  const request = options.fetch || root.fetch.bind(root);
  const now = options.now || Date.now;
  const timeoutMs = options.timeoutMs ?? 4000;
  const defer =
    options.defer ||
    ((fn) =>
      root.requestIdleCallback
        ? root.requestIdleCallback(fn, { timeout: 1500 })
        : setTimeout(fn, 0));
  let storage = options.storage;
  if (storage === undefined) {
    try {
      storage = root.localStorage;
    } catch {
      storage = null;
    }
  }
  const memory = new Map();
  const pending = new Map();
  const speculative = new Set();
  const failedPrefetches = new Map();
  const feedSnapshots = new Map();

  function remember(key, entry) {
    memory.delete(key);
    memory.set(key, entry);
    if (memory.size > 80) memory.delete(memory.keys().next().value);
    return entry;
  }

  function valid(key, data) {
    if (key.startsWith('ranking_')) {
      return (
        data &&
        typeof data.version === 'string' &&
        Array.isArray(data.ids) &&
        data.ids.every((id) => Number.isSafeInteger(id) && id > 0)
      );
    }
    if (key.startsWith('feed_')) {
      return (
        data &&
        typeof data.hasMore === 'boolean' &&
        Array.isArray(data.stories) &&
        data.stories.every(
          (item) =>
            item &&
            Number.isSafeInteger(item.id) &&
            item.id > 0 &&
            typeof item.title === 'string',
        )
      );
    }
    if (key.startsWith('user_act_')) {
      return Array.isArray(data);
    }
    if (key.startsWith('user_')) {
      return data && typeof data.id === 'string';
    }
    return (
      data &&
      data.id === Number(key.slice(5)) &&
      typeof data.title === 'string' &&
      Array.isArray(data.children)
    );
  }

  function peek(key) {
    let entry = memory.get(key);
    if (!entry && storage) {
      try {
        const disk = JSON.parse(storage.getItem(PREFIX + key));
        if (disk && valid(key, disk.data)) entry = remember(key, disk);
      } catch {}
    }
    if (
      !entry ||
      !Number.isFinite(entry.timestamp) ||
      now() - entry.timestamp > MAX_AGE ||
      entry.timestamp > now()
    ) {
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
          if (name?.startsWith(PREFIX) && name !== PREFIX + key)
            keys.push(name);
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
        const response = await request(url, {
          signal: controller.signal,
          priority,
        });
        if (!response.ok) {
          const error = new Error(`HTTP ${response.status}`);
          error.permanent = response.status >= 400 && response.status < 500;
          throw error;
        }
        const data = await response.json();
        if (!validate(data)) throw new Error('Invalid API response');
        return data;
      } catch (error) {
        if (attempt || error.permanent || root.navigator?.onLine === false)
          throw error;
      } finally {
        // The deadline covers reading the body as well as receiving the headers.
        clearTimeout(timer);
      }
    }
  }

  function cachedRequest(key, load, { force = false } = {}) {
    if (pending.has(key)) return pending.get(key);
    const entry = peek(key);
    const ttl =
      key.startsWith('feed_') || key === 'ranking_top_v2' ? TTL.feed : TTL.item;
    if (!force && entry && now() - entry.timestamp < ttl)
      return Promise.resolve(entry.data);
    const promise = load()
      .then((data) => save(key, data))
      .finally(() => pending.delete(key));
    pending.set(key, promise);
    return promise;
  }

  function get(key, url, validate, normalize, settings = {}) {
    return cachedRequest(
      key,
      () => json(url, validate, settings.priority || 'high').then(normalize),
      settings,
    );
  }

  function feedKey(
    feed,
    page = 0,
    ranking = feedSnapshots.get(feed) || peek(`ranking_${feed}_v2`)?.data,
  ) {
    return feed === 'top' || feed === 'new' || feed === 'show'
      ? `feed_v2_${feed}_${ranking?.version || 'empty'}_${page}`
      : `feed_v2_${feed}_${page}`;
  }
  function itemKey(id) {
    return `item_${id}`;
  }
  function userKey(username) {
    return `user_${String(username).toLowerCase()}`;
  }
  function userActivityKey(username, type, page = 0) {
    return `user_act_${String(username).toLowerCase()}_${type}_${page}`;
  }

  function validHits(data) {
    return (
      Array.isArray(data?.hits) &&
      data.hits.every(
        (hit) =>
          hit &&
          Number.isSafeInteger(Number(hit.objectID)) &&
          Number(hit.objectID) > 0,
      )
    );
  }

  function normalizeHit(hit) {
    const id = Number(hit.objectID);
    const isComment =
      hit._tags?.includes('comment') || Boolean(hit.comment_text);
    const snippet = plainText(hit.comment_text).slice(0, 100);
    return {
      id,
      objectID: String(id),
      title:
        hit.title ||
        hit.story_title ||
        (snippet
          ? `“${snippet}${snippet.length >= 100 ? '...' : ''}”`
          : 'Untitled'),
      url: hit.url || hit.story_url || '',
      author: hit.author || 'anonymous',
      points: hit.points || 0,
      num_comments: hit.num_comments || 0,
      created_at_i: timestamp(hit),
      text: hit.story_text || hit.comment_text || '',
      type: isComment ? 'comment' : 'story',
      parent: hit.story_id || hit.parent_id,
    };
  }

  function normalizeFirebaseStory(item) {
    if (!item || item.deleted || item.dead) return null;
    const id = Number(item.id);
    const isComment = item.type === 'comment';
    const snippet = plainText(item.text).slice(0, 100);
    return {
      id,
      objectID: String(id),
      title:
        item.title ||
        (snippet
          ? `“${snippet}${snippet.length >= 100 ? '...' : ''}”`
          : isComment
            ? `Comment by ${item.by || 'anonymous'}`
            : 'Untitled'),
      url: item.url || '',
      author: item.by || 'anonymous',
      points: Number(item.score) || 0,
      num_comments:
        item.descendants !== undefined
          ? Number(item.descendants)
          : Array.isArray(item.kids)
            ? item.kids.length
            : 0,
      created_at_i: item.time || 0,
      text: item.text || '',
      type: item.type || (isComment ? 'comment' : 'story'),
      parent: item.parent,
      kids: Array.isArray(item.kids) ? item.kids : [],
    };
  }

  async function rankedFeedPage(feed, page = 0, settings = {}) {
    const endpoint = FIREBASE_FEEDS[feed];
    const rankingKey = `ranking_${feed}_v2`;

    // Keep one ranking snapshot while paging so changing live ranks cannot skip stories.
    if (page === 0 || !feedSnapshots.has(feed) || settings.force) {
      const ranking = await get(
        rankingKey,
        `${FIREBASE}/${endpoint}.json`,
        (data) =>
          (Array.isArray(data) &&
            data.every((id) => Number.isSafeInteger(id) && id > 0)) ||
          validHits(data),
        (data) => {
          if (validHits(data)) return data;
          return {
            ids: [...new Set(data)],
            version:
              root.crypto && root.crypto.randomUUID
                ? root.crypto.randomUUID()
                : String(Math.random()),
          };
        },
        settings,
      );
      feedSnapshots.set(feed, ranking);
    }
    const ranking = feedSnapshots.get(feed);

    return cachedRequest(
      feedKey(feed, page, ranking),
      async () => {
        if (ranking && validHits(ranking)) {
          return {
            stories: ranking.hits.map(normalizeHit),
            hasMore: Number.isInteger(ranking.nbPages)
              ? page + 1 < ranking.nbPages
              : ranking.hits.length === 30,
          };
        }
        const ids = ranking.ids.slice(page * 30, (page + 1) * 30);
        const hasMore = (page + 1) * 30 < ranking.ids.length;
        if (!ids.length) return { stories: [], hasMore: false };

        const tag =
          feed === 'ask'
            ? 'ask_hn'
            : feed === 'show'
              ? 'show_hn'
              : 'story';
        const tagsParam =
          feed === 'top' || feed === 'new' || feed === 'show'
            ? `story,(${ids.map((id) => `story_${id}`).join(',')})`
            : tag;
        const params = new URLSearchParams({
          tags: tagsParam,
          hitsPerPage: String(ids.length),
          // The ID filter already selects this ranking page; paginate that
          // filtered result from zero rather than skipping its only page.
          page: String(feed === 'top' || feed === 'new' || feed === 'show' ? 0 : page),
        });
        let hits = [];
        let searchError = null;
        try {
          hits = (
            await json(
              `${API}/search?${params}`,
              validHits,
              settings.priority || 'high',
            )
          ).hits;
        } catch (err) {
          searchError = err;
        }
        if (feed !== 'top' && feed !== 'new' && feed !== 'show') {
          if (searchError && searchError.message?.startsWith('HTTP')) {
            throw searchError;
          }
          if (hits.length > 0) {
            return {
              stories: hits.map(normalizeHit),
              hasMore: hits.length === 30,
            };
          }
        }
        const found = new Map(
          hits.map((hit) => [Number(hit.objectID), normalizeHit(hit)]),
        );
        const missing = ids.filter((id) => !found.has(id));
        let cursor = 0;
        await Promise.all(
          Array.from({ length: Math.min(6, missing.length) }, async () => {
            while (cursor < missing.length) {
              const id = missing[cursor++];
              const cached = peek(itemKey(id))?.data;
              if (cached && (cached.title || cached.text)) {
                found.set(id, cached);
                continue;
              }
              const item = await json(
                `${FIREBASE}/item/${id}.json`,
                (data) =>
                  data === null ||
                  (data && (Number(data.id) === id || data.id === undefined)),
                settings.priority || 'high',
              );
              if (item && !item.deleted && !item.dead && item.title) {
                found.set(
                  id,
                  normalizeHit({
                    objectID: String(id),
                    title: item.title,
                    url: item.url,
                    author: item.by,
                    points: item.score,
                    num_comments: item.descendants,
                    created_at_i: item.time,
                    story_text: item.text,
                  }),
                );
              }
            }
          }),
        );
        const stories = ids.map((id) => found.get(id)).filter(Boolean);
        const finalStories = stories.length ? stories : feed === 'new' || feed === 'show' ? [] : hits.map(normalizeHit);
        if (!finalStories.length && searchError) throw searchError;
        return {
          stories: finalStories,
          hasMore: feed === 'top' || feed === 'new' || feed === 'show' ? hasMore : finalStories.length === 30,
        };
      },
      settings,
    );
  }

  function feedPage(feed = 'top', page = 0, settings) {
    const algoliaFeeds = {
      past: ['search', 'story'],
      comments: ['search_by_date', 'comment'],
    };
    if (
      (!FIREBASE_FEEDS[feed] && !algoliaFeeds[feed]) ||
      !Number.isSafeInteger(page) ||
      page < 0
    ) {
      return Promise.reject(new Error('Invalid feed'));
    }
    if (FIREBASE_FEEDS[feed]) return rankedFeedPage(feed, page, settings);
    const [endpoint, tags] = algoliaFeeds[feed];
    const params = new URLSearchParams({
      tags,
      hitsPerPage: '30',
      page: String(page),
    });
    if (feed === 'past') params.set('numericFilters', 'points>100');
    return get(
      feedKey(feed, page),
      `${API}/${endpoint}?${params}`,
      validHits,
      (data) => ({
        stories: data.hits.map(normalizeHit),
        hasMore: Number.isInteger(data.nbPages)
          ? page + 1 < data.nbPages
          : data.hits.length === 30,
      }),
      settings,
    );
  }

  function feed(name = 'top', page = 0, settings) {
    return feedPage(name, page, settings).then((result) => result.stories);
  }

  function normalizeThreadChildren(data) {
    const children = [];
    const stack = [{ source: data.children || [], target: children }];
    let count = 0;
    while (stack.length) {
      const group = stack.pop();
      for (const comment of group.source) {
        if (!comment || (!comment.text && !comment.children?.length))
          continue;
        const node = {
          id: Number(comment.id),
          author: comment.author || (comment.by ? comment.by : '[deleted]'),
          created_at_i: timestamp(comment),
          text: comment.text || '',
          children: [],
        };
        group.target.push(node);
        count++;
        if (Array.isArray(comment.children))
          stack.push({ source: comment.children, target: node.children });
      }
    }
    return { children, count };
  }

  async function fetchFirebaseCommentTree(kids, priority = 'high') {
    if (!Array.isArray(kids) || !kids.length) {
      return { children: [], count: 0 };
    }
    const commentsById = new Map();
    const queue = [...kids];
    let cursor = 0;
    const workerCount = Math.min(6, kids.length);

    await Promise.all(
      Array.from({ length: workerCount }, async () => {
        while (cursor < queue.length) {
          const id = queue[cursor++];
          try {
            const comment = await json(
              `${FIREBASE}/item/${id}.json`,
              (d) => d === null || (d && (d.id === id || Number(d.id) === id)),
              priority,
            );
            if (comment && comment.id) {
              commentsById.set(id, comment);
              if (Array.isArray(comment.kids) && comment.kids.length > 0) {
                queue.push(...comment.kids);
              }
            }
          } catch {
            // Individual comment error doesn't abort whole thread
          }
        }
      }),
    );

    let count = 0;
    function buildNode(id) {
      const comment = commentsById.get(id);
      if (!comment) return null;
      const isDeleted = Boolean(comment.deleted || comment.dead);
      const childNodes = [];
      if (Array.isArray(comment.kids)) {
        for (const kidId of comment.kids) {
          const child = buildNode(kidId);
          if (child) childNodes.push(child);
        }
      }
      if (isDeleted && !comment.text && childNodes.length === 0) {
        return null;
      }
      count++;
      return {
        id: Number(comment.id),
        author: isDeleted ? '[deleted]' : (comment.by || comment.author || 'anonymous'),
        created_at_i: comment.time || timestamp(comment),
        text: isDeleted ? '' : (comment.text || ''),
        children: childNodes,
      };
    }

    const children = [];
    for (const kidId of kids) {
      const node = buildNode(kidId);
      if (node) children.push(node);
    }
    return { children, count };
  }

  function thread(id, settings = {}) {
    const numId = Number(id);
    if (!Number.isSafeInteger(numId) || numId <= 0)
      return Promise.reject(new Error('Invalid item ID'));

    return cachedRequest(
      itemKey(numId),
      async () => {
        const data = await json(
          `${FIREBASE}/item/${numId}.json`,
          (d) =>
            Boolean(
              d &&
                Number(d.id) === numId &&
                (typeof d.title === 'string' || typeof d.text === 'string'),
            ),
          settings.priority || 'high',
        );

        if (Array.isArray(data.children)) {
          const { children, count } = normalizeThreadChildren(data);
          const isComment = data.type === 'comment';
          return {
            id: numId,
            objectID: String(numId),
            title:
              data.title ||
              (isComment
                ? `Comment by ${data.author || data.by || 'anonymous'}`
                : 'Untitled Discussion'),
            url: data.url || '',
            author: data.author || data.by || 'anonymous',
            points: Number(data.points || data.score) || 0,
            num_comments: count,
            created_at_i: timestamp(data),
            text: data.text || data.story_text || '',
            type: data.type || (isComment ? 'comment' : 'story'),
            parent: data.parent || data.story_id || data.parent_id,
            children,
          };
        }

        const kids = Array.isArray(data.kids) ? data.kids : [];
        const { children, count } = await fetchFirebaseCommentTree(
          kids,
          settings.priority || 'high',
        );

        const isComment = data.type === 'comment';
        return {
          id: numId,
          objectID: String(numId),
          title:
            data.title ||
            (isComment
              ? `Comment by ${data.by || data.author || 'anonymous'}`
              : 'Untitled Discussion'),
          url: data.url || '',
          author: data.by || data.author || 'anonymous',
          points: Number(data.score || data.points) || 0,
          num_comments:
            data.descendants !== undefined ? Number(data.descendants) : count,
          created_at_i: data.time || timestamp(data),
          text: data.text || '',
          type: data.type || (isComment ? 'comment' : 'story'),
          parent: data.parent,
          children,
        };
      },
      settings,
    );
  }

  async function user(username, settings) {
    const cleanName = String(username || '').trim();
    if (!cleanName) return Promise.reject(new Error('Invalid username'));
    const key = userKey(cleanName);
    if (!settings?.force) {
      const cached = peek(key);
      if (cached && now() - cached.timestamp < TTL.item) return cached.data;
    }

    // Try Firebase user endpoint first (contains created date, karma, about, submitted)
    try {
      const data = await json(
        `https://hacker-news.firebaseio.com/v0/user/${encodeURIComponent(cleanName)}.json`,
        (d) => d === null || (d && typeof d === 'object'),
        settings?.priority,
      );
      if (data && data.id) {
        const normalized = {
          id: data.id,
          username: data.id,
          created: data.created || null,
          karma: Number(data.karma) || 0,
          about: data.about || '',
          submittedCount: Array.isArray(data.submitted)
            ? data.submitted.length
            : null,
        };
        return save(key, normalized);
      }
    } catch (err) {
      console.warn(
        `Firebase user lookup failed for ${cleanName}, trying Algolia:`,
        err,
      );
    }

    // Algolia fallback for user
    return get(
      key,
      `${API}/users/${encodeURIComponent(cleanName)}`,
      (d) => d && typeof d === 'object',
      (d) => ({
        id: d.username || cleanName,
        username: d.username || cleanName,
        created:
          d.created_at_i ||
          (d.created_at ? Math.floor(Date.parse(d.created_at) / 1000) : null),
        karma: Number(d.karma) || 0,
        about: d.about || '',
        submittedCount: null,
      }),
      settings,
    );
  }

  function userActivity(username, type = 'story', page = 0, settings) {
    const cleanName = String(username || '').trim();
    if (!cleanName) return Promise.reject(new Error('Invalid username'));
    const key = userActivityKey(cleanName, type, page);
    const isComment = type === 'comment';
    const tag = isComment ? 'comment' : 'story';
    const params = new URLSearchParams({
      tags: `${tag},author_${cleanName}`,
      hitsPerPage: '30',
      page: String(page),
    });
    return get(
      key,
      `${API}/search_by_date?${params}`,
      (data) => Array.isArray(data?.hits),
      (data) =>
        data.hits.map((hit) => {
          const id = Number(hit.objectID);
          const snippet = plainText(hit.comment_text).slice(0, 100);
          return {
            id,
            objectID: String(id),
            story_id: hit.story_id || hit.parent_id || id,
            story_title:
              hit.story_title ||
              (isComment ? 'Discussion' : hit.title || 'Untitled'),
            story_url: hit.story_url || hit.url || '',
            title:
              hit.title ||
              hit.story_title ||
              (snippet
                ? `“${snippet}${snippet.length >= 100 ? '...' : ''}”`
                : 'Untitled'),
            url: hit.url || hit.story_url || '',
            author: hit.author || cleanName,
            points: hit.points || 0,
            num_comments: hit.num_comments || 0,
            created_at_i: timestamp(hit),
            text: hit.story_text || hit.comment_text || '',
            comment_text: hit.comment_text || '',
            type: isComment ? 'comment' : 'story',
            parent: hit.story_id || hit.parent_id,
            parent_id: hit.parent_id,
          };
        }),
      settings,
    );
  }

  function prefetch(key, load) {
    if (
      pending.has(key) ||
      speculative.size >= 2 ||
      root.navigator?.connection?.saveData ||
      /(^|-)2g$/.test(root.navigator?.connection?.effectiveType || '') ||
      root.navigator?.onLine === false
    )
      return;
    const failed = failedPrefetches.get(key);
    if (failed !== undefined && now() - failed < 30000) return;
    speculative.add(key);
    load()
      .catch(() => {
        failedPrefetches.set(key, now());
        if (failedPrefetches.size > 80)
          failedPrefetches.delete(failedPrefetches.keys().next().value);
      })
      .finally(() => speculative.delete(key));
  }

  return {
    feed,
    feedPage,
    thread,
    user,
    userActivity,
    peekFeed: (feed, page = 0) => peek(feedKey(feed, page))?.data.stories,
    peekFeedPage: (feed, page = 0) => peek(feedKey(feed, page))?.data,
    peekThread: (id) => peek(itemKey(Number(id)))?.data,
    peekUser: (username) => peek(userKey(username))?.data,
    prefetchThread: (id) =>
      prefetch(itemKey(Number(id)), () => thread(id, { priority: 'low' })),
    prefetchFeed: (name, page) =>
      prefetch(feedKey(name, page), () =>
        feed(name, page, { priority: 'low' }),
      ),
  };
}

function timestamp(item) {
  return (
    item.created_at_i || Math.floor(Date.parse(item.created_at) / 1000) || 0
  );
}

function plainText(html) {
  return String(html || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
