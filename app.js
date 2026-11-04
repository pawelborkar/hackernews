/**
 * Hacker News Redesign - Production Application Logic
 * Zero-dependency, accessible, high-performance vanilla JS client
 */

(function() {
  'use strict';

  // --- Initial Fallback Mock Data ---
  // Ensures instant load and offline resilience matching original prototype
  const FALLBACK_STORIES = [
    {
      id: 'mock-1',
      objectID: 'mock-1',
      title: 'Show HN: I redesigned Hacker News',
      url: '',
      author: 'elite_ux',
      points: 845,
      num_comments: 342,
      created_at_i: Math.floor(Date.now() / 1000) - 3 * 3600,
      domain: 'github.com/designer',
      text: 'This is a complete redesign of Hacker News focused on typography, responsive tap targets, and keyboard navigation. Keeping the spirit of the orange bar while modernizing the reading experience.'
    },
    {
      id: 'mock-2',
      objectID: 'mock-2',
      title: 'Llama 4: Open Foundation Models',
      url: 'https://meta.com',
      author: 'zuck',
      points: 612,
      num_comments: 210,
      created_at_i: Math.floor(Date.now() / 1000) - 5 * 3600,
      domain: 'meta.com'
    },
    {
      id: 'mock-3',
      objectID: 'mock-3',
      title: 'The architecture of a modern fast web app',
      url: 'https://fast.dev',
      author: 'webperf',
      points: 430,
      num_comments: 105,
      created_at_i: Math.floor(Date.now() / 1000) - 7 * 3600,
      domain: 'fast.dev'
    }
  ];

  const FALLBACK_THREAD = {
    id: 'mock-1',
    title: 'Show HN: I redesigned Hacker News',
    author: 'elite_ux',
    points: 845,
    num_comments: 342,
    created_at_i: Math.floor(Date.now() / 1000) - 3 * 3600,
    text: 'This is a complete redesign of Hacker News focused on typography, responsive tap targets, and keyboard navigation. Keeping the spirit of the orange bar while modernizing the reading experience.',
    children: [
      {
        id: 'mock-c1',
        author: 'pg',
        created_at_i: Math.floor(Date.now() / 1000) - 2 * 3600,
        text: "<p>This is precisely the direction web design needs to move. We've spent the last 15 years layering abstractions and heavy DOM trees just to render text on a screen.</p>",
        children: []
      },
      {
        id: 'mock-c2',
        author: 'tech_lead',
        created_at_i: Math.floor(Date.now() / 1000) - 3 * 3600,
        text: '<p>Finally, click targets that I can actually hit on my phone without zooming in! 👏</p>',
        children: [
          {
            id: 'mock-c3',
            author: 'mobile_dev',
            created_at_i: Math.floor(Date.now() / 1000) - 1 * 3600,
            text: "<p>Exactly. The tap targets on the original HN are so small that it's practically a minigame just to collapse a thread on iOS.</p>",
            children: []
          }
        ]
      }
    ]
  };

  // --- State Management ---
  const state = {
    activeView: 'feed', // 'feed' | 'thread'
    currentFeed: 'top', // 'top' | 'new' | 'past' | 'comments' | 'ask' | 'show' | 'saved'
    page: 0,
    stories: [],
    currentItem: null,
    density: 'comfortable',
    activeVimIndex: -1,
    focusableItems: [],
    isLoading: false,
    upvotes: new Set(),
    savedStories: new Map(),
    hiddenIds: new Set(),
    localComments: new Map(), // itemId -> array of comment objects
    cache: new Map() // key -> { timestamp, data }
  };

  // --- Persistence Helpers ---
  function loadStoredState() {
    try {
      const storedDensity = localStorage.getItem('hn_density');
      if (storedDensity === 'compact' || storedDensity === 'comfortable') {
        state.density = storedDensity;
      }

      const storedUpvotes = localStorage.getItem('hn_upvotes');
      if (storedUpvotes) {
        state.upvotes = new Set(JSON.parse(storedUpvotes));
      }

      const storedSaved = localStorage.getItem('hn_saved_stories');
      if (storedSaved) {
        const parsed = JSON.parse(storedSaved);
        state.savedStories = new Map(Object.entries(parsed));
      }

      const storedHidden = localStorage.getItem('hn_hidden_stories');
      if (storedHidden) {
        state.hiddenIds = new Set(JSON.parse(storedHidden));
      }

      const storedComments = localStorage.getItem('hn_local_comments');
      if (storedComments) {
        const parsed = JSON.parse(storedComments);
        state.localComments = new Map(Object.entries(parsed));
      }
    } catch (e) {
      console.warn('Storage read failed or cookies blocked:', e);
    }
  }

  function saveStorage(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {
      console.warn('Storage write failed:', e);
    }
  }

  function persistUpvotes() {
    saveStorage('hn_upvotes', Array.from(state.upvotes));
  }

  function persistSaved() {
    const obj = {};
    state.savedStories.forEach((val, key) => { obj[key] = val; });
    saveStorage('hn_saved_stories', obj);
  }

  function persistHidden() {
    saveStorage('hn_hidden_stories', Array.from(state.hiddenIds));
  }

  function persistLocalComments() {
    const obj = {};
    state.localComments.forEach((val, key) => { obj[key] = val; });
    saveStorage('hn_local_comments', obj);
  }

  // --- A11y Live Region Announcements ---
  function announce(message) {
    const region = document.getElementById('a11y-announcer');
    if (region) {
      region.textContent = '';
      setTimeout(() => { region.textContent = message; }, 50);
    }
  }

  // --- HTML Sanitization (Modern Web Guidance Compliant) ---
  function sanitizeHTML(dirty) {
    if (!dirty) return '';

    // If native Sanitizer API is available, use it
    if ('setHTML' in Element.prototype && typeof Sanitizer === 'function') {
      try {
        const temp = document.createElement('div');
        temp.setHTML(dirty, {
          sanitizer: new Sanitizer({
            elements: ['p', 'b', 'i', 'strong', 'em', 'a', 'code', 'pre', 'blockquote', 'br', 'ul', 'ol', 'li', 'span'],
            attributes: ['href', 'title', 'class']
          })
        });
        // Enforce safe link attributes
        temp.querySelectorAll('a').forEach(a => {
          a.setAttribute('target', '_blank');
          a.setAttribute('rel', 'noopener noreferrer');
          a.classList.add('text-hn', 'hover:underline', 'break-all');
        });
        return temp.innerHTML;
      } catch (err) {
        // Fallback below
      }
    }

    // High performance DOMParser fallback
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(dirty, 'text/html');
      const ALLOWED_TAGS = new Set(['P', 'B', 'I', 'STRONG', 'EM', 'A', 'CODE', 'PRE', 'BLOCKQUOTE', 'BR', 'UL', 'OL', 'LI', 'SPAN']);
      const ALLOWED_ATTRS = { 'A': ['href', 'title'] };

      function clean(node) {
        const children = Array.from(node.childNodes);
        for (const child of children) {
          if (child.nodeType === Node.ELEMENT_NODE) {
            const tag = child.tagName;
            if (!ALLOWED_TAGS.has(tag)) {
              const fragment = doc.createDocumentFragment();
              while (child.firstChild) {
                fragment.appendChild(child.firstChild);
              }
              child.replaceWith(fragment);
              clean(fragment);
              continue;
            }

            // Remove non-allowed attributes
            const allowed = ALLOWED_ATTRS[tag] || [];
            for (const attr of Array.from(child.attributes)) {
              const name = attr.name.toLowerCase();
              if (!allowed.includes(name)) {
                child.removeAttribute(attr.name);
              } else if (name === 'href') {
                const val = attr.value.trim().toLowerCase();
                if (val.startsWith('javascript:') || val.startsWith('data:') || val.startsWith('vbscript:')) {
                  child.removeAttribute('href');
                }
              }
            }

            if (tag === 'A') {
              child.setAttribute('target', '_blank');
              child.setAttribute('rel', 'noopener noreferrer');
              child.classList.add('text-hn', 'hover:underline', 'break-all');
            }

            clean(child);
          } else if (child.nodeType === Node.COMMENT_NODE) {
            child.remove();
          }
        }
      }

      clean(doc.body);
      return doc.body.innerHTML;
    } catch (e) {
      // Fallback escape
      const div = document.createElement('div');
      div.textContent = dirty;
      return div.innerHTML;
    }
  }

  // --- Utility Functions ---
  function extractDomain(url) {
    if (!url) return '';
    try {
      const parsed = new URL(url);
      return parsed.hostname.replace(/^www\./, '');
    } catch {
      return '';
    }
  }

  function formatTimeAgo(timestamp) {
    if (!timestamp) return 'recently';
    const now = Math.floor(Date.now() / 1000);
    const diff = Math.max(0, now - timestamp);

    if (diff < 60) return 'just now';
    const mins = Math.floor(diff / 60);
    if (mins < 60) return `${mins} minute${mins === 1 ? '' : 's'} ago`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
    const days = Math.floor(hours / 24);
    if (days < 30) return `${days} day${days === 1 ? '' : 's'} ago`;
    const months = Math.floor(days / 30);
    if (months < 12) return `${months} month${months === 1 ? '' : 's'} ago`;
    const years = Math.floor(days / 365);
    return `${years} year${years === 1 ? '' : 's'} ago`;
  }

  // --- API Client ---
  async function fetchFeedStories(feedType, page = 0) {
    const cacheKey = `feed_${feedType}_${page}`;
    const cached = state.cache.get(cacheKey);
    if (cached && (Date.now() - cached.timestamp < 120000)) {
      return cached.data;
    }

    // Top stories page > 0 uses Firebase topstories so rank 31..60 matches official HN
    if (feedType === 'top' && page > 0) {
      try {
        const stories = await fetchFirebaseFallback('top', page);
        if (stories && stories.length > 0) {
          state.cache.set(cacheKey, { timestamp: Date.now(), data: stories });
          return stories;
        }
      } catch (err) {
        console.warn('Firebase top stories page failed, falling back to Algolia story search:', err);
      }
    }

    let url = '';
    const hitsPerPage = 30;

    switch (feedType) {
      case 'new':
        url = `https://hn.algolia.com/api/v1/search_by_date?tags=story&hitsPerPage=${hitsPerPage}&page=${page}`;
        break;
      case 'past':
        url = `https://hn.algolia.com/api/v1/search?tags=story&numericFilters=points>120&hitsPerPage=${hitsPerPage}&page=${page}`;
        break;
      case 'ask':
        url = `https://hn.algolia.com/api/v1/search?tags=ask_hn&hitsPerPage=${hitsPerPage}&page=${page}`;
        break;
      case 'show':
        url = `https://hn.algolia.com/api/v1/search?tags=show_hn&hitsPerPage=${hitsPerPage}&page=${page}`;
        break;
      case 'comments':
        url = `https://hn.algolia.com/api/v1/search_by_date?tags=comment&hitsPerPage=${hitsPerPage}&page=${page}`;
        break;
      case 'top':
      default:
        url = `https://hn.algolia.com/api/v1/search?tags=front_page&hitsPerPage=${hitsPerPage}&page=${page}`;
        break;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);

    try {
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timeout);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      
      const stories = (data.hits || []).map(hit => {
        const id = String(hit.objectID || hit.story_id || '');
        return {
          id: id,
          objectID: id,
          title: hit.title || hit.story_title || 'Comment by ' + (hit.author || 'unknown'),
          url: hit.url || hit.story_url || '',
          author: hit.author || 'anonymous',
          points: hit.points || 0,
          num_comments: hit.num_comments || 0,
          created_at_i: hit.created_at_i || Math.floor(new Date(hit.created_at).getTime() / 1000),
          domain: extractDomain(hit.url || hit.story_url),
          text: hit.story_text || hit.comment_text || ''
        };
      });

      state.cache.set(cacheKey, { timestamp: Date.now(), data: stories });
      return stories;
    } catch (err) {
      clearTimeout(timeout);
      console.warn('Algolia feed fetch failed, attempting Firebase fallback:', err);
      return await fetchFirebaseFallback(feedType, page);
    }
  }

  async function fetchFirebaseFallback(feedType, page = 0) {
    try {
      let endpoint = 'topstories';
      if (feedType === 'new') endpoint = 'newstories';
      if (feedType === 'ask') endpoint = 'askstories';
      if (feedType === 'show') endpoint = 'showstories';
      if (feedType === 'past') endpoint = 'beststories';

      const res = await fetch(`https://hacker-news.firebaseio.com/v0/${endpoint}.json`);
      if (!res.ok) throw new Error(`Firebase ${res.status}`);
      const ids = await res.json();
      const start = page * 30;
      const slice = (ids || []).slice(start, start + 30);

      const items = await Promise.all(slice.map(async (id) => {
        try {
          const itemRes = await fetch(`https://hacker-news.firebaseio.com/v0/item/${id}.json`);
          const item = await itemRes.json();
          if (!item) return null;
          return {
            id: String(item.id),
            objectID: String(item.id),
            title: item.title || '',
            url: item.url || '',
            author: item.by || 'anonymous',
            points: item.score || 0,
            num_comments: item.descendants || 0,
            created_at_i: item.time,
            domain: extractDomain(item.url),
            text: item.text || ''
          };
        } catch {
          return null;
        }
      }));

      return items.filter(Boolean);
    } catch (fbErr) {
      console.warn('Firebase fallback also failed, using cached/mock fallback:', fbErr);
      return page === 0 ? FALLBACK_STORIES : [];
    }
  }

  async function fetchItemThread(id) {
    const cacheKey = `item_${id}`;
    const cached = state.cache.get(cacheKey);
    if (cached && (Date.now() - cached.timestamp < 300000)) {
      return cached.data;
    }

    if (id === 'mock-1') {
      return FALLBACK_THREAD;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);

    try {
      const res = await fetch(`https://hn.algolia.com/api/v1/items/${id}`, { signal: controller.signal });
      clearTimeout(timeout);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();

      const normalized = {
        id: String(data.id || id),
        title: data.title || 'Untitled Discussion',
        url: data.url || '',
        author: data.author || 'anonymous',
        points: data.points || 0,
        num_comments: (data.children || []).length,
        created_at_i: data.created_at_i || Math.floor(new Date(data.created_at).getTime() / 1000),
        domain: extractDomain(data.url),
        text: data.text || '',
        children: normalizeChildren(data.children || [])
      };

      state.cache.set(cacheKey, { timestamp: Date.now(), data: normalized });
      return normalized;
    } catch (err) {
      clearTimeout(timeout);
      console.warn('Algolia item fetch failed, falling back to Firebase:', err);
      return await fetchFirebaseItemFallback(id);
    }
  }

  function normalizeChildren(children) {
    return (children || []).filter(c => c && (c.text || (c.children && c.children.length > 0))).map(c => ({
      id: String(c.id),
      author: c.author || '[deleted]',
      created_at_i: c.created_at_i || Math.floor(new Date(c.created_at).getTime() / 1000),
      text: c.text || '',
      children: normalizeChildren(c.children || [])
    }));
  }

  async function fetchFirebaseItemFallback(id) {
    try {
      const res = await fetch(`https://hacker-news.firebaseio.com/v0/item/${id}.json`);
      if (!res.ok) throw new Error(`Firebase ${res.status}`);
      const item = await res.json();
      if (!item) throw new Error('Not found');

      // Fetch top level kids concurrently (up to 15)
      const kids = await Promise.all((item.kids || []).slice(0, 15).map(async kidId => {
        try {
          const kidRes = await fetch(`https://hacker-news.firebaseio.com/v0/item/${kidId}.json`);
          const kid = await kidRes.json();
          if (!kid || kid.deleted || kid.dead) return null;
          return {
            id: String(kid.id),
            author: kid.by || '[deleted]',
            created_at_i: kid.time,
            text: kid.text || '',
            children: []
          };
        } catch {
          return null;
        }
      }));

      return {
        id: String(item.id),
        title: item.title || '',
        url: item.url || '',
        author: item.by || 'anonymous',
        points: item.score || 0,
        num_comments: item.descendants || 0,
        created_at_i: item.time,
        domain: extractDomain(item.url),
        text: item.text || '',
        children: kids.filter(Boolean)
      };
    } catch (fbErr) {
      console.warn('Firebase item fetch failed, returning mock fallback if available:', fbErr);
      return FALLBACK_THREAD;
    }
  }

  // --- Rendering: Feed View ---
  function renderFeed(stories, append = false) {
    const feedContainer = document.getElementById('feed-items');
    if (!feedContainer) return;

    if (!append) {
      feedContainer.innerHTML = '';
      if (stories.length === 0) {
        if (state.currentFeed === 'saved') {
          feedContainer.innerHTML = `
            <div class="py-16 text-center text-gray-500 dark:text-gray-400">
              <svg class="w-12 h-12 mx-auto mb-3 text-gray-400 opacity-60" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z"/>
              </svg>
              <h3 class="text-base font-semibold text-gray-800 dark:text-gray-200">No saved stories yet</h3>
              <p class="text-sm mt-1">Click the "save" button under any story to bookmark it here.</p>
              <button onclick="navigateToFeed('top')" class="mt-4 px-4 py-1.5 bg-hn text-black font-semibold rounded text-sm hover:opacity-90 transition-opacity">
                Browse Top Stories
              </button>
            </div>
          `;
          document.getElementById('more-container').classList.add('hidden');
          return;
        } else {
          feedContainer.innerHTML = `
            <div class="py-12 text-center text-gray-500 dark:text-gray-400">
              <p>No stories found. Check your connection or try again.</p>
              <button onclick="loadStories(state.currentFeed, 0)" class="mt-3 px-3 py-1 bg-hn text-black font-medium rounded text-sm">Retry</button>
            </div>
          `;
          return;
        }
      }
    }

    const startIndex = append ? feedContainer.querySelectorAll('article').length : 0;
    const fragment = document.createDocumentFragment();

    stories.forEach((story, idx) => {
      const rank = startIndex + idx + 1;
      const isUpvoted = state.upvotes.has(story.id);
      const isSaved = state.savedStories.has(story.id);
      const isHidden = state.hiddenIds.has(story.id);
      const domain = story.domain || extractDomain(story.url);
      const timeAgo = formatTimeAgo(story.created_at_i);
      const hasUrl = Boolean(story.url);

      const article = document.createElement('article');
      article.className = 'focusable-item flex items-start gap-2 py-2 group transition-all duration-200';
      article.dataset.id = story.id;
      article.dataset.type = 'story';

      if (isHidden) {
        // Hidden banner
        article.innerHTML = `
          <div class="undo-banner py-3 px-4 text-sm text-gray-600 dark:text-gray-400 bg-gray-100 dark:bg-gray-800/50 rounded-md flex justify-between items-center w-full animate-pulse border border-gray-200 dark:border-gray-700">
            <span>Story hidden from feed.</span> 
            <button class="font-bold text-hn hover:underline px-2 py-1" onclick="window.HNApp.undoHide(this, '${story.id}')">Undo</button>
          </div>
        `;
      } else {
        const titleHref = hasUrl ? story.url : `#/item?id=${story.id}`;
        const targetAttrs = hasUrl ? 'target="_blank" rel="noopener noreferrer"' : `onclick="window.HNApp.openThread('${story.id}'); return false;"`;

        article.innerHTML = `
          <div class="story-content flex items-start gap-2 w-full">
            <div class="text-gray-500 dark:text-gray-400 font-medium min-w-[1.5rem] text-right mt-0.5">${rank}.</div>
            <button class="upvote-btn p-1.5 -ml-1 text-gray-400 hover:text-hn cursor-pointer ${isUpvoted ? 'text-hn upvoted' : ''}" 
                    aria-label="Upvote story: ${escapeAttr(story.title)}" 
                    aria-pressed="${isUpvoted}"
                    onclick="window.HNApp.toggleUpvote('${story.id}', this, event)">
              <svg width="14" height="14" viewBox="0 0 24 24" class="upvote-icon"><polygon points="12,3 22,20 2,20" stroke-linejoin="round"/></svg>
            </button>
            <div class="flex-1 min-w-0 flex flex-col justify-between">
              <div class="flex justify-between items-start gap-3 w-full">
                <div>
                  <h2 class="text-lg font-semibold leading-snug inline">
                    <a href="${titleHref}" ${targetAttrs} class="story-link text-gray-900 dark:text-gray-100 hover:underline decoration-gray-300 dark:decoration-gray-600 underline-offset-2">${escapeText(story.title)}</a>
                  </h2>
                  ${domain ? `<a href="${story.url}" target="_blank" rel="noopener noreferrer" class="inline-block ml-1 text-sm text-gray-500 dark:text-gray-400 hover:underline truncate align-bottom">(${escapeText(domain)})</a>` : ''}
                </div>
                <button onclick="window.HNApp.hideStory(this, '${story.id}'); return false;" 
                        class="flex-shrink-0 text-gray-500 bg-gray-100 hover:bg-gray-200 hover:text-gray-900 border border-gray-200 dark:bg-gray-800/50 dark:hover:bg-gray-700 dark:border-gray-700 dark:text-gray-400 dark:hover:text-gray-100 transition-colors text-xs font-medium px-2.5 py-1 rounded shadow-sm mt-0.5" 
                        aria-label="Hide story: ${escapeAttr(story.title)}" 
                        title="Hide Story">
                  hide
                </button>
              </div>
              <div class="flex justify-between items-center w-full mt-1 sm:mt-0.5">
                <div class="text-sm text-gray-500 dark:text-gray-400 flex flex-wrap gap-x-2 gap-y-1 items-center">
                  <span class="font-medium text-hn dark:text-hn story-points">${story.points + (isUpvoted ? 1 : 0)} points</span>
                  <span class="hidden sm:inline px-1 text-gray-300 dark:text-gray-700">|</span>
                  <a href="#/item?id=${story.id}" onclick="window.HNApp.openThread('${story.id}'); return false;" class="hover:underline">${timeAgo}</a>
                  <span class="hidden sm:inline px-1 text-gray-300 dark:text-gray-700">|</span>
                  <button class="save-btn hover:underline flex items-center gap-1 transition-colors ${isSaved ? 'text-hn saved' : ''}" 
                          aria-label="${isSaved ? 'Remove from saved' : 'Save story'}" 
                          aria-pressed="${isSaved}"
                          onclick="window.HNApp.toggleSave('${story.id}', this, event)">
                    <svg class="w-3 h-3 save-icon" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z"></path></svg>
                    <span>${isSaved ? 'saved' : 'save'}</span>
                  </button>
                  <span class="hidden sm:inline px-1 text-gray-300 dark:text-gray-700">|</span>
                  <a href="#/item?id=${story.id}" onclick="window.HNApp.openThread('${story.id}'); return false;" class="hover:underline font-medium text-gray-700 dark:text-gray-300 flex items-center gap-1" aria-label="${story.num_comments} comments on ${escapeAttr(story.title)}">
                    <svg class="w-3 h-3" fill="currentColor" viewBox="0 0 20 20"><path fill-rule="evenodd" d="M18 10c0 3.866-3.582 7-8 7a8.841 8.841 0 01-4.083-.98L2 17l1.338-3.123C2.493 12.767 2 11.434 2 10c0-3.866 3.582-7 8-7s8 3.134 8 7zM7 9H5v2h2V9zM9 9h2v2H9V9z" clip-rule="evenodd"></path></svg>
                    ${story.num_comments} comments
                  </a>
                </div>
                <span class="text-gray-500 dark:text-gray-400 text-sm flex-shrink-0 ml-2">by <a href="https://news.ycombinator.com/user?id=${encodeURIComponent(story.author)}" target="_blank" rel="noopener noreferrer" class="hover:underline font-medium text-gray-700 dark:text-gray-300">${escapeText(story.author)}</a></span>
              </div>
            </div>
          </div>
        `;
      }

      fragment.appendChild(article);
    });

    feedContainer.appendChild(fragment);

    const moreContainer = document.getElementById('more-container');
    if (moreContainer) {
      if (state.currentFeed === 'saved') {
        moreContainer.classList.add('hidden');
      } else {
        moreContainer.classList.remove('hidden');
      }
    }

    updateFocusables();
  }

  // --- Rendering: Feed Skeletons ---
  function renderFeedSkeletons() {
    const feedContainer = document.getElementById('feed-items');
    if (!feedContainer) return;

    let html = '';
    for (let i = 1; i <= 6; i++) {
      html += `
        <div class="focusable-item flex items-start gap-2 py-3 animate-pulse opacity-70">
          <div class="w-5 h-4 bg-gray-200 dark:bg-gray-800 rounded mt-0.5"></div>
          <div class="w-4 h-4 bg-gray-200 dark:bg-gray-800 rounded mt-0.5"></div>
          <div class="flex-1 space-y-2">
            <div class="h-5 bg-gray-200 dark:bg-gray-800 rounded w-4/5 sm:w-3/5"></div>
            <div class="h-3.5 bg-gray-200 dark:bg-gray-800 rounded w-2/5"></div>
          </div>
        </div>
      `;
    }
    feedContainer.innerHTML = html;
  }

  // --- Rendering: Thread View ---
  function renderThread(story) {
    state.currentItem = story;
    const isUpvoted = state.upvotes.has(story.id);
    const isSaved = state.savedStories.has(story.id);
    const domain = story.domain || extractDomain(story.url);
    const timeAgo = formatTimeAgo(story.created_at_i);
    const hasUrl = Boolean(story.url);

    // Update Story Header Block
    const storyHeader = document.getElementById('thread-story-header');
    if (storyHeader) {
      storyHeader.innerHTML = `
        <div class="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5">
          <!-- Row 1: Upvote & Title -->
          <div class="pt-0.5">
            <button class="upvote-btn p-1 text-gray-400 hover:text-hn cursor-pointer ${isUpvoted ? 'text-hn upvoted' : ''}" 
                    aria-label="Upvote story: ${escapeAttr(story.title)}"
                    aria-pressed="${isUpvoted}"
                    onclick="window.HNApp.toggleUpvote('${story.id}', this, event)">
              <svg width="22" height="22" viewBox="0 0 24 24" class="upvote-icon"><polygon points="12,3 22,20 2,20" stroke-linejoin="round"/></svg>
            </button>
          </div>
          <div class="pb-3 border-b border-gray-200 dark:border-gray-800/80">
            <h1 class="text-xl sm:text-2xl font-bold leading-tight text-gray-900 dark:text-gray-100">
              <a href="${hasUrl ? story.url : '#'}" ${hasUrl ? 'target="_blank" rel="noopener noreferrer"' : ''} class="hover:underline">${escapeText(story.title)}</a>
            </h1>
            ${domain ? `<a href="${story.url}" target="_blank" rel="noopener noreferrer" class="inline-block mt-1 text-sm text-gray-500 dark:text-gray-400 hover:underline">(${escapeText(domain)})</a>` : ''}
          </div>
          
          <!-- Row 2: Empty & Metadata -->
          <div></div>
          <div class="text-[15px] text-gray-500 dark:text-gray-400 flex flex-wrap gap-x-4 gap-y-2 items-center">
            <span class="font-medium text-hn dark:text-hn story-points">${story.points + (isUpvoted ? 1 : 0)} points</span>
            <span>by <a href="https://news.ycombinator.com/user?id=${encodeURIComponent(story.author)}" target="_blank" rel="noopener noreferrer" class="hover:underline font-medium text-gray-800 dark:text-gray-200">${escapeText(story.author)}</a></span>
            <span>${timeAgo}</span>
            <button class="save-btn hover:underline flex items-center gap-1.5 transition-colors ${isSaved ? 'text-hn saved' : ''}" 
                    aria-label="${isSaved ? 'Remove from saved' : 'Save story'}"
                    aria-pressed="${isSaved}"
                    onclick="window.HNApp.toggleSave('${story.id}', this, event)">
              <svg class="w-4 h-4 save-icon" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z"></path></svg>
              <span>${isSaved ? 'saved' : 'save'}</span>
            </button>
            <span id="thread-comment-count">${story.children ? countTotalComments(story.children) : story.num_comments} comments</span>
          </div>
        </div>

        ${story.text ? `
          <div class="mt-4 ml-11 text-gray-800 dark:text-gray-200 leading-relaxed text-sm sm:text-base comment-text break-words border-t border-gray-100 dark:border-gray-800/40 pt-4">
            ${sanitizeHTML(story.text)}
          </div>
        ` : ''}
      `;
    }

    // Merge API comments with any user local comments
    const localUserComments = state.localComments.get(story.id) || [];
    const allComments = [...localUserComments, ...(story.children || [])];

    // Render Comment Tree
    const treeContainer = document.getElementById('comment-tree');
    if (treeContainer) {
      if (allComments.length === 0) {
        treeContainer.innerHTML = `
          <div class="py-12 text-center text-gray-500 dark:text-gray-400 bg-white dark:bg-darksurface rounded-lg border border-gray-200 dark:border-gray-800 p-6">
            <p>No comments on this story yet. Be the first to share your thoughts!</p>
          </div>
        `;
      } else {
        treeContainer.innerHTML = renderCommentNodes(allComments, true);
      }
    }

    updateFocusables();
  }

  function countTotalComments(children) {
    let count = 0;
    for (const c of children) {
      count++;
      if (c.children && c.children.length > 0) {
        count += countTotalComments(c.children);
      }
    }
    return count;
  }

  function renderCommentNodes(comments, isRoot = false) {
    if (!comments || comments.length === 0) return '';

    return comments.map((comment, idx) => {
      const isUpvoted = state.upvotes.has(comment.id);
      const timeAgo = formatTimeAgo(comment.created_at_i);
      const sanitized = sanitizeHTML(comment.text);
      const childCount = (comment.children || []).length;
      const hasChildren = childCount > 0;

      // Class variation matching original prototype:
      // First root comment: "focusable-item text-base text-gray-800 dark:text-gray-200 p-1"
      // Subsequent root: "focusable-item text-base text-gray-800 dark:text-gray-200 mt-6 pt-4 border-t border-gray-200 dark:border-gray-800/60 p-1"
      // Child comments: "focusable-item text-base text-gray-800 dark:text-gray-200 mt-3 pt-3 p-1"
      let itemClasses = 'focusable-item text-base text-gray-800 dark:text-gray-200 p-1';
      if (isRoot) {
        if (idx > 0) {
          itemClasses += ' mt-6 pt-4 border-t border-gray-200 dark:border-gray-800/60';
        }
      } else {
        itemClasses += ' mt-3 pt-3';
      }

      const childHtml = hasChildren ? renderCommentNodes(comment.children, false) : '';

      return `
        <div class="${itemClasses}" data-id="${comment.id}" data-type="comment">
          <div class="comment-header flex items-center gap-2 cursor-pointer py-1.5 select-none hover:bg-gray-100 dark:hover:bg-gray-800/50 rounded px-2 -ml-2 transition-colors" 
               onclick="window.HNApp.toggleComment(this)"
               onkeydown="if(event.key === 'Enter' || event.key === ' ') { event.preventDefault(); window.HNApp.toggleComment(this); }"
               role="button" 
               tabindex="0" 
               aria-expanded="true" 
               aria-label="Comment by ${escapeAttr(comment.author)}, click to collapse">
            <button class="upvote-btn text-gray-400 hover:text-hn p-1 -ml-1 ${isUpvoted ? 'text-hn upvoted' : ''}" 
                    aria-label="Upvote comment by ${escapeAttr(comment.author)}" 
                    aria-pressed="${isUpvoted}"
                    onclick="window.HNApp.toggleUpvote('${comment.id}', this, event)">
              <svg width="12" height="12" viewBox="0 0 24 24" class="upvote-icon"><polygon points="12,3 22,20 2,20" stroke-linejoin="round"/></svg>
            </button>
            <a href="https://news.ycombinator.com/user?id=${encodeURIComponent(comment.author)}" target="_blank" rel="noopener noreferrer" class="font-semibold hover:underline text-gray-900 dark:text-gray-100" onclick="event.stopPropagation()">${escapeText(comment.author)}</a>
            <span class="text-xs text-gray-500">${timeAgo}</span>
            ${!isRoot ? `
              <span class="text-xs text-gray-400 dark:text-gray-500 mx-1">|</span>
              <button class="text-xs text-gray-500 hover:text-hn hover:underline transition-colors" onclick="event.stopPropagation(); window.HNApp.jumpToParent(this);" aria-label="Jump to parent comment">parent</button>
            ` : ''}
            <span class="text-xs text-gray-400 font-mono toggle-indicator ml-auto sm:ml-2">[-]</span>
          </div>
          
          <div class="comment-body thread-line pl-4 sm:pl-6 ml-[13px] mt-1 space-y-4">
            <div class="leading-relaxed space-y-3 pr-2 comment-text break-words">
              ${sanitized}
            </div>
            ${childHtml}
          </div>
        </div>
      `;
    }).join('');
  }

  function renderThreadSkeleton() {
    const storyHeader = document.getElementById('thread-story-header');
    if (storyHeader) {
      storyHeader.innerHTML = `
        <div class="animate-pulse space-y-4">
          <div class="h-7 bg-gray-200 dark:bg-gray-800 rounded w-3/4"></div>
          <div class="h-4 bg-gray-200 dark:bg-gray-800 rounded w-1/3"></div>
        </div>
      `;
    }
    const treeContainer = document.getElementById('comment-tree');
    if (treeContainer) {
      treeContainer.innerHTML = `
        <div class="space-y-6 animate-pulse opacity-75">
          <div class="h-16 bg-gray-200 dark:bg-gray-800 rounded"></div>
          <div class="h-20 bg-gray-200 dark:bg-gray-800 rounded ml-4"></div>
          <div class="h-16 bg-gray-200 dark:bg-gray-800 rounded"></div>
        </div>
      `;
    }
  }

  // --- HTML Escaping for Safety ---
  function escapeText(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function escapeAttr(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  // --- Interaction: Density Controls ---
  function setDensity(level) {
    if (level !== 'compact' && level !== 'comfortable') level = 'comfortable';
    state.density = level;
    document.body.setAttribute('data-density', level);
    localStorage.setItem('hn_density', level);

    document.querySelectorAll('.density-btn').forEach(btn => {
      btn.classList.remove('bg-white', 'text-black', 'shadow-sm');
      btn.classList.add('text-black/70');
      btn.setAttribute('aria-pressed', 'false');
    });

    const activeBtn = document.getElementById('btn-' + level);
    if (activeBtn) {
      activeBtn.classList.remove('text-black/70');
      activeBtn.classList.add('bg-white', 'text-black', 'shadow-sm');
      activeBtn.setAttribute('aria-pressed', 'true');
    }

    updateFocusables();
  }

  // --- Interaction: Upvoting ---
  function toggleUpvote(id, btnElement, event) {
    if (event) {
      event.preventDefault();
      event.stopPropagation();
    }

    const isNowUpvoted = !state.upvotes.has(id);
    if (isNowUpvoted) {
      state.upvotes.add(id);
      announce('Upvoted');
    } else {
      state.upvotes.delete(id);
      announce('Upvote removed');
    }
    persistUpvotes();

    // Toggle button UI
    if (btnElement) {
      btnElement.classList.toggle('text-hn', isNowUpvoted);
      btnElement.classList.toggle('text-gray-400', !isNowUpvoted);
      btnElement.classList.toggle('upvoted', isNowUpvoted);
      btnElement.setAttribute('aria-pressed', isNowUpvoted ? 'true' : 'false');

      // Update story score if present in same container
      const parentArticle = btnElement.closest('article, #thread-story-header');
      if (parentArticle) {
        const pointsSpan = parentArticle.querySelector('.story-points');
        if (pointsSpan) {
          const currentText = pointsSpan.textContent;
          const match = currentText.match(/(\d+)/);
          if (match) {
            const currentPoints = parseInt(match[1], 10);
            const newPoints = isNowUpvoted ? currentPoints + 1 : Math.max(0, currentPoints - 1);
            pointsSpan.textContent = `${newPoints} points`;
          }
        }
      }
    }
  }

  // --- Interaction: Saving Stories ---
  function toggleSave(id, btnElement, event) {
    if (event) {
      event.preventDefault();
      event.stopPropagation();
    }

    const isNowSaved = !state.savedStories.has(id);
    let story = state.stories.find(s => s.id === id) || (state.currentItem && state.currentItem.id === id ? state.currentItem : null);

    if (isNowSaved) {
      if (story) {
        state.savedStories.set(id, {
          id: story.id,
          objectID: story.id,
          title: story.title,
          url: story.url,
          author: story.author,
          points: story.points,
          num_comments: story.num_comments,
          created_at_i: story.created_at_i,
          domain: story.domain || extractDomain(story.url),
          text: story.text || ''
        });
      } else {
        state.savedStories.set(id, { id, title: 'Saved Story ' + id, points: 0, num_comments: 0 });
      }
      announce('Story saved');
    } else {
      state.savedStories.delete(id);
      announce('Story removed from saved');
      if (state.currentFeed === 'saved') {
        renderFeed(Array.from(state.savedStories.values()), false);
      }
    }
    persistSaved();

    if (btnElement) {
      btnElement.classList.toggle('text-hn', isNowSaved);
      btnElement.classList.toggle('saved', isNowSaved);
      btnElement.setAttribute('aria-pressed', isNowSaved ? 'true' : 'false');
      const textSpan = btnElement.querySelector('span');
      if (textSpan) {
        textSpan.textContent = isNowSaved ? 'saved' : 'save';
      }
    }
  }

  // --- Interaction: Hide / Undo Story ---
  function hideStory(btn, storyId) {
    const article = btn.closest('article');
    if (!article) return;
    const content = article.querySelector('.story-content');
    if (content) content.classList.add('hidden');

    state.hiddenIds.add(storyId);
    persistHidden();

    // Check if banner already exists
    let undoBanner = article.querySelector('.undo-banner');
    if (!undoBanner) {
      undoBanner = document.createElement('div');
      undoBanner.className = 'undo-banner py-3 px-4 text-sm text-gray-600 dark:text-gray-400 bg-gray-100 dark:bg-gray-800/50 rounded-md flex justify-between items-center w-full animate-pulse border border-gray-200 dark:border-gray-700';
      undoBanner.innerHTML = `
        <span>Story hidden from feed.</span> 
        <button class="font-bold text-hn hover:underline px-2 py-1" onclick="window.HNApp.undoHide(this, '${storyId}')">Undo</button>
      `;
      article.appendChild(undoBanner);
    }
    undoBanner.classList.remove('hidden');

    announce('Story hidden');
    updateFocusables();
  }

  function undoHide(btn, storyId) {
    const article = btn.closest('article');
    if (!article) return;
    const banner = article.querySelector('.undo-banner');
    if (banner) banner.remove();

    const content = article.querySelector('.story-content');
    if (content) content.classList.remove('hidden');

    state.hiddenIds.delete(storyId);
    persistHidden();

    announce('Story restored');
    updateFocusables();
  }

  // --- Interaction: Comment Collapse Toggle ---
  function toggleComment(headerElement) {
    const bodyElement = headerElement.nextElementSibling;
    if (!bodyElement) return;
    const indicator = headerElement.querySelector('.toggle-indicator');
    const isCurrentlyCollapsed = bodyElement.classList.contains('collapsed-content');

    if (isCurrentlyCollapsed) {
      bodyElement.classList.remove('collapsed-content');
      if (indicator) indicator.textContent = '[-]';
      headerElement.classList.remove('opacity-75');
      headerElement.setAttribute('aria-expanded', 'true');
    } else {
      bodyElement.classList.add('collapsed-content');
      if (indicator) indicator.textContent = '[+]';
      headerElement.classList.add('opacity-75');
      headerElement.setAttribute('aria-expanded', 'false');
    }

    updateFocusables();
  }

  // --- Interaction: Jump to Parent Comment ---
  function jumpToParent(btn) {
    const currentComment = btn.closest('.focusable-item');
    if (!currentComment) return;
    const parentThreadContainer = currentComment.parentElement;

    if (parentThreadContainer && parentThreadContainer.classList.contains('comment-body')) {
      const parentHeader = parentThreadContainer.previousElementSibling;
      if (parentHeader) {
        parentHeader.scrollIntoView({ behavior: 'smooth', block: 'center' });
        parentHeader.classList.remove('highlight-flash');
        void parentHeader.offsetWidth; // trigger reflow
        parentHeader.classList.add('highlight-flash');
      }
    }
  }

  // --- Interaction: Add Comment ---
  function submitComment() {
    const textarea = document.getElementById('new-comment-text');
    if (!textarea) return;
    const text = textarea.value.trim();
    if (!text) {
      textarea.focus();
      return;
    }

    if (!state.currentItem) return;

    const newComment = {
      id: 'local-' + Date.now(),
      author: 'you',
      created_at_i: Math.floor(Date.now() / 1000),
      text: `<p>${escapeText(text)}</p>`,
      children: []
    };

    // Store in local comments
    const itemId = state.currentItem.id;
    const existing = state.localComments.get(itemId) || [];
    existing.unshift(newComment);
    state.localComments.set(itemId, existing);
    persistLocalComments();

    textarea.value = '';
    announce('Comment added');

    // Re-render comments
    renderThread(state.currentItem);
  }

  // --- Keyboard & Vim Navigation (j/k/o/a/s/c/h/?) ---
  function updateFocusables() {
    state.focusableItems = Array.from(document.querySelectorAll('.focusable-item')).filter(item => {
      const isViewVisible = !item.closest('#view-feed.hidden') && !item.closest('#view-thread.hidden');
      const isContentVisible = !item.querySelector('.story-content.hidden') && !item.closest('.collapsed-content');
      return isViewVisible && isContentVisible;
    });

    // Remove stale focus rings if item no longer valid
    if (state.activeVimIndex >= state.focusableItems.length) {
      state.activeVimIndex = -1;
    }
    document.querySelectorAll('.vim-focused').forEach(el => el.classList.remove('vim-focused'));
  }

  function setupKeyboardNavigation() {
    document.addEventListener('keydown', (e) => {
      // Ignore keystrokes inside text inputs or textareas
      const tag = e.target.tagName;
      if (tag === 'TEXTAREA' || tag === 'INPUT' || e.target.isContentEditable) {
        return;
      }

      if (e.key === 'j' || e.key === 'k') {
        e.preventDefault();
        if (state.focusableItems.length === 0) return;

        if (state.activeVimIndex >= 0 && state.focusableItems[state.activeVimIndex]) {
          state.focusableItems[state.activeVimIndex].classList.remove('vim-focused');
        }

        if (e.key === 'j') {
          state.activeVimIndex = Math.min(state.activeVimIndex + 1, state.focusableItems.length - 1);
        } else if (e.key === 'k') {
          state.activeVimIndex = Math.max(state.activeVimIndex - 1, 0);
        }

        const activeItem = state.focusableItems[state.activeVimIndex];
        if (activeItem) {
          activeItem.classList.add('vim-focused');
          activeItem.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      } else if (e.key === 'o' || e.key === 'Enter') {
        const activeItem = state.focusableItems[state.activeVimIndex];
        if (activeItem) {
          e.preventDefault();
          const storyLink = activeItem.querySelector('.story-link');
          const commentHeader = activeItem.querySelector('.comment-header');
          if (storyLink) {
            storyLink.click();
          } else if (commentHeader) {
            toggleComment(commentHeader);
          }
        }
      } else if (e.key === 'a') {
        // Upvote focused item
        const activeItem = state.focusableItems[state.activeVimIndex];
        if (activeItem) {
          const upvoteBtn = activeItem.querySelector('.upvote-btn');
          if (upvoteBtn) {
            e.preventDefault();
            upvoteBtn.click();
          }
        }
      } else if (e.key === 's') {
        // Save focused item
        const activeItem = state.focusableItems[state.activeVimIndex];
        if (activeItem) {
          const saveBtn = activeItem.querySelector('.save-btn');
          if (saveBtn) {
            e.preventDefault();
            saveBtn.click();
          }
        }
      } else if (e.key === 'c') {
        // Collapse/expand focused comment
        const activeItem = state.focusableItems[state.activeVimIndex];
        if (activeItem) {
          const commentHeader = activeItem.querySelector('.comment-header');
          if (commentHeader) {
            e.preventDefault();
            toggleComment(commentHeader);
          }
        }
      } else if (e.key === 'h') {
        // Hide focused story
        const activeItem = state.focusableItems[state.activeVimIndex];
        if (activeItem && activeItem.dataset.type === 'story') {
          const hideBtn = activeItem.querySelector('button[title="Hide Story"]');
          if (hideBtn) {
            e.preventDefault();
            hideBtn.click();
          }
        }
      } else if (e.key === '?') {
        // Toggle Shortcuts Modal
        e.preventDefault();
        toggleShortcutsModal();
      }
    });
  }

  function toggleShortcutsModal(forceState) {
    const dialog = document.getElementById('shortcuts-dialog');
    if (!dialog) return;
    const shouldOpen = forceState !== undefined ? forceState : !dialog.open;
    if (shouldOpen) {
      if (typeof dialog.showModal === 'function') {
        dialog.showModal();
      } else {
        dialog.setAttribute('open', '');
      }
    } else {
      if (typeof dialog.close === 'function') {
        dialog.close();
      } else {
        dialog.removeAttribute('open');
      }
    }
  }

  // --- Routing & Navigation ---
  function updateNavStyles(activeTab) {
    document.querySelectorAll('.hn-nav-link').forEach(link => {
      const tab = link.getAttribute('data-tab');
      if (tab === activeTab) {
        link.classList.remove('text-black/80');
        link.classList.add('text-black', 'font-bold');
        link.setAttribute('aria-current', 'page');
      } else {
        link.classList.add('text-black/80');
        link.classList.remove('text-black', 'font-bold');
        link.removeAttribute('aria-current');
      }
    });

    const savedTab = document.getElementById('nav-saved');
    if (savedTab) {
      if (activeTab === 'saved') {
        savedTab.classList.remove('text-black/80');
        savedTab.classList.add('text-black', 'font-bold');
        savedTab.setAttribute('aria-current', 'page');
      } else {
        savedTab.classList.add('text-black/80');
        savedTab.classList.remove('text-black', 'font-bold');
        savedTab.removeAttribute('aria-current');
      }
    }
  }

  async function navigateToFeed(feedName = 'top', page = 0) {
    state.activeView = 'feed';
    state.currentFeed = feedName;
    state.page = page;

    const feedView = document.getElementById('view-feed');
    const threadView = document.getElementById('view-thread');
    const floatingBack = document.getElementById('floating-back');

    feedView.classList.remove('hidden');
    threadView.classList.add('hidden');
    floatingBack.classList.add('hidden');

    updateNavStyles(feedName);
    document.title = `${feedName === 'top' ? 'Hacker News' : feedName.charAt(0).toUpperCase() + feedName.slice(1) + ' | Hacker News'}`;

    window.scrollTo({ top: 0, behavior: 'smooth' });

    if (feedName === 'saved') {
      const savedList = Array.from(state.savedStories.values());
      state.stories = savedList;
      renderFeed(savedList, false);
      return;
    }

    renderFeedSkeletons();
    state.isLoading = true;

    try {
      const stories = await fetchFeedStories(feedName, page);
      state.stories = stories;
      renderFeed(stories, false);
      announce(`Loaded ${stories.length} stories for ${feedName}`);
    } catch (err) {
      console.error('Failed to load feed:', err);
      renderFeed(FALLBACK_STORIES, false);
    } finally {
      state.isLoading = false;
    }
  }

  async function loadMoreStories() {
    if (state.isLoading || state.currentFeed === 'saved') return;
    state.isLoading = true;
    const moreBtn = document.getElementById('btn-more');
    if (moreBtn) {
      moreBtn.innerHTML = `
        <svg class="animate-spin -ml-1 mr-2 h-4 w-4 text-hn" fill="none" viewBox="0 0 24 24">
          <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
          <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
        </svg>
        <span>Loading...</span>
      `;
    }

    state.page += 1;
    try {
      const nextStories = await fetchFeedStories(state.currentFeed, state.page);
      state.stories.push(...nextStories);
      renderFeed(nextStories, true);
      announce(`Loaded page ${state.page + 1}`);
    } catch (err) {
      console.error('Failed to load more stories:', err);
    } finally {
      state.isLoading = false;
      if (moreBtn) {
        moreBtn.innerHTML = `<span>More...</span>`;
      }
    }
  }

  async function openThread(id) {
    window.location.hash = `#/item?id=${id}`;
  }

  async function showThreadView(id) {
    state.activeView = 'thread';
    const feedView = document.getElementById('view-feed');
    const threadView = document.getElementById('view-thread');
    const floatingBack = document.getElementById('floating-back');

    feedView.classList.add('hidden');
    threadView.classList.remove('hidden');
    floatingBack.classList.remove('hidden');

    window.scrollTo({ top: 0, behavior: 'smooth' });
    renderThreadSkeleton();

    // Check if we already have the story summary in state
    let story = state.stories.find(s => s.id === id) || state.savedStories.get(id);

    try {
      const fullItem = await fetchItemThread(id);
      renderThread(fullItem);
      document.title = `${fullItem.title} | Hacker News`;
      announce(`Loaded discussion for ${fullItem.title}`);
    } catch (err) {
      console.error('Failed to load thread:', err);
      if (story) {
        renderThread({ ...story, children: [] });
      } else {
        renderThread(FALLBACK_THREAD);
      }
    }
  }

  function handleRoute() {
    const hash = window.location.hash || '#/';
    if (hash.startsWith('#/item')) {
      const urlParams = new URLSearchParams(hash.split('?')[1]);
      const id = urlParams.get('id');
      if (id) {
        showThreadView(id);
        return;
      }
    }

    const feedMap = {
      '#/': 'top',
      '#/top': 'top',
      '#/new': 'new',
      '#/past': 'past',
      '#/comments': 'comments',
      '#/ask': 'ask',
      '#/show': 'show',
      '#/saved': 'saved'
    };

    const feed = feedMap[hash] || 'top';
    navigateToFeed(feed, 0);
  }

  function goBack() {
    if (window.history.length > 1) {
      window.history.back();
    } else {
      window.location.hash = '#/';
    }
  }

  // --- Login / Profile Modal ---
  function openLoginModal() {
    const dialog = document.getElementById('login-dialog');
    if (dialog && typeof dialog.showModal === 'function') {
      dialog.showModal();
    }
  }

  function closeLoginModal() {
    const dialog = document.getElementById('login-dialog');
    if (dialog && typeof dialog.close === 'function') {
      dialog.close();
    }
  }

  // --- Global Public API ---
  window.HNApp = {
    setDensity,
    navigateToFeed,
    loadMoreStories,
    openThread,
    goBack,
    toggleUpvote,
    toggleSave,
    hideStory,
    undoHide,
    toggleComment,
    jumpToParent,
    submitComment,
    toggleShortcutsModal,
    openLoginModal,
    closeLoginModal
  };

  // --- Initializer ---
  window.addEventListener('DOMContentLoaded', () => {
    loadStoredState();
    setDensity(state.density);
    setupKeyboardNavigation();

    window.addEventListener('hashchange', handleRoute);
    handleRoute();

    // Comment submission button listener
    const addCommentBtn = document.getElementById('btn-add-comment');
    if (addCommentBtn) {
      addCommentBtn.addEventListener('click', submitComment);
    }
  });

})();
