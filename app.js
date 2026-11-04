/**
 * Hacker News Redesign - Production Application & Vim Keyboard Navigation
 * Zero-dependency, accessible, high-performance vanilla JS client
 */

'use strict';

// --- App Helpers & Storage ---
const RM = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = sel => document.querySelector(sel);
const esc = s => String(s ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

const store = {
  get: (k, d) => {
    try {
      const v = localStorage.getItem(k);
      return v ? JSON.parse(v) : d;
    } catch {
      return d;
    }
  },
  set: (k, v) => {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch {}
  }
};

const ups = () => new Set(store.get('ups', []));
const savedList = () => store.get('saved', []);
const hiddenSet = () => new Set(store.get('hidden', []));
const cache = new Map();

let routed = 0;
let view = 'top';
let lastHidden = null;
let pend = 0;
const UNDO_EXPIRATION_MS = 5000;

const SECTIONS = {
  t: 'top',
  n: 'new',
  p: 'past',
  c: 'comments',
  a: 'ask',
  s: 'show',
  b: 'saved'
};

const HELP = [
  ['j / k', 'Next / previous item'],
  ['gg / G', 'First / last item'],
  ['{ / }', 'Previous / next top-level comment'],
  ['Enter', 'Open comments'],
  ['o', 'Open story link'],
  ['p', 'Jump to parent comment'],
  ['z', 'Fold / unfold comment'],
  ['Shift+U', 'Upvote'],
  ['Shift+S', 'Save'],
  ['Shift+X', 'Hide story'],
  ['u', 'Undo hide'],
  ['Shift+H', 'Back'],
  ['Shift+K', 'Forward'],
  ['g, then t n p c a s b', 'Top, new, past, comments, ask, show, saved'],
  ['r', 'Refresh'],
  ['?', 'Show this help'],
  ['Esc', 'Clear selection or close']
];

// --- Fallback Mock Data ---
const FALLBACK_STORIES = [
  {
    id: 1,
    objectID: '1',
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
    id: 2,
    objectID: '2',
    title: 'Llama 4: Open Foundation Models',
    url: 'https://meta.com',
    author: 'zuck',
    points: 612,
    num_comments: 210,
    created_at_i: Math.floor(Date.now() / 1000) - 5 * 3600,
    domain: 'meta.com'
  },
  {
    id: 3,
    objectID: '3',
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
  id: 1,
  title: 'Show HN: I redesigned Hacker News',
  author: 'elite_ux',
  points: 845,
  num_comments: 342,
  created_at_i: Math.floor(Date.now() / 1000) - 3 * 3600,
  text: 'This is a complete redesign of Hacker News focused on typography, responsive tap targets, and keyboard navigation. Keeping the spirit of the orange bar while modernizing the reading experience.',
  children: [
    {
      id: 2,
      author: 'pg',
      created_at_i: Math.floor(Date.now() / 1000) - 2 * 3600,
      text: "<p>This is precisely the direction web design needs to move. We've spent the last 15 years layering abstractions and heavy DOM trees just to render text on a screen.</p>",
      children: [
        {
          id: 3,
          author: 'mobile_dev',
          created_at_i: Math.floor(Date.now() / 1000) - 1 * 3600,
          text: "<p>Exactly. The tap targets on the original HN are so small that it's practically a minigame just to collapse a thread on iOS.</p>",
          children: []
        }
      ]
    },
    {
      id: 4,
      author: 'tech_lead',
      created_at_i: Math.floor(Date.now() / 1000) - 3 * 3600,
      text: '<p>Finally, click targets that I can actually hit on my phone without zooming in! 👏</p>',
      children: []
    },
    {
      id: 5,
      author: 'dan_abramov',
      created_at_i: Math.floor(Date.now() / 1000) - 4 * 3600,
      text: '<p>Very clean implementation. Instant transitions make a world of difference.</p>',
      children: []
    }
  ]
};

// Seed fallback into cache
FALLBACK_STORIES.forEach(s => cache.set(+s.id, s));
cache.set(1, FALLBACK_THREAD);

// --- DOM Navigation & Selection Helpers ---
const main = document.getElementById('app');
const items = () => [...main.querySelectorAll('.focusable-item')].filter(el => el.offsetParent && !el.querySelector(':scope>.story-content.hidden'));
const current = () => main.querySelector('.vim-focused');

function focusItem(el) {
  if (!el) return;
  current()?.classList.remove('vim-focused');
  el.classList.add('vim-focused');

  const header = document.querySelector('header');
  const headerHeight = header ? header.offsetHeight : 52;
  const topMargin = headerHeight + 12;
  const rect = el.getBoundingClientRect();
  const winHeight = window.innerHeight;

  // If item is already completely visible in viewport, do not scroll down or reposition
  const isFullyVisible = rect.top >= topMargin && rect.bottom <= (winHeight - 16);
  // If top is already positioned near topMargin, avoid micro-adjustments
  const isAlreadyAtTop = rect.top >= topMargin && rect.top <= (topMargin + 32);

  if (!isFullyVisible && !isAlreadyAtTop) {
    // Make the comment/item top visible right below the sticky header (avoid centering)
    const targetY = Math.max(0, window.scrollY + rect.top - topMargin);
    window.scrollTo({
      top: targetY,
      behavior: RM() ? 'auto' : 'smooth'
    });
  }

  if (el.dataset.id && el.dataset.rank) {
    prefetchThread(el.dataset.id);
  }
}

const own = (el, sel) => el && (el.matches('article') ? el.querySelector(sel) : el.querySelector(':scope>.chead ' + sel));
const card = sel => main.querySelector('[data-id]:not(.focusable-item) ' + sel);

// --- Route Navigation ---
const go = h => location.hash === h ? route() : (location.hash = h);
const goBack = () => routed > 1 ? history.back() : (location.hash = '#/top');

// --- Interactive Item Actions (Specification 1:1) ---
function tog(h) {
  const b = h.nextElementSibling;
  if (!b) return;
  const i = h.querySelector('.toggle-indicator');
  const x = b.classList.toggle('collapsed-content');
  if (i) {
    i.textContent = x ? '[+]' : '[-]';
    i.setAttribute('aria-expanded', !x);
    i.setAttribute('aria-label', x ? 'Expand comment' : 'Collapse comment');
  }
  h.classList.toggle('opacity-75', x);
}

function toggleUp(b) {
  const container = b.closest('[data-id]');
  if (!container) return;
  const id = +container.dataset.id;
  const s = ups();
  const on = !s.has(id);
  on ? s.add(id) : s.delete(id);
  store.set('ups', [...s].slice(-2000));
  b.classList.toggle('text-hn', on);
  b.classList.toggle('upvoted', on);
  b.classList.toggle('text-gray-400', !on);
  b.classList.toggle('hover:text-hn', !on);
  b.setAttribute('aria-pressed', on);

  const pts = container.querySelector('.story-points');
  if (pts) {
    const m = pts.textContent.match(/\d+/);
    if (m) {
      const curPts = parseInt(m[0], 10);
      pts.textContent = `${on ? curPts + 1 : Math.max(0, curPts - 1)} points`;
    }
  }
}

function toggleSave(b) {
  const container = b.closest('[data-id]');
  if (!container) return;
  const id = +container.dataset.id;
  const l = savedList();
  const i = l.findIndex(s => +s.id === id);
  if (i >= 0) {
    l.splice(i, 1);
  } else if (cache.has(id)) {
    l.unshift(cache.get(id));
  } else {
    const titleEl = container.querySelector('.story-link');
    l.unshift({ id, title: titleEl ? titleEl.textContent : 'Story ' + id, points: 0, num_comments: 0 });
  }
  store.set('saved', l);
  const on = i < 0;
  b.classList.toggle('text-hn', on);
  b.classList.toggle('saved', on);
  b.setAttribute('aria-pressed', on);
  const span = b.querySelector('span');
  if (span) span.textContent = on ? 'saved' : 'save';
  if (!on && view === 'saved') b.closest('article')?.remove();
}

function hideStory(b, viaKey) {
  const a = b.closest('article');
  if (!a) return;
  const i = items().indexOf(a);
  store.set('hidden', [...hiddenSet(), +a.dataset.id].slice(-500));
  const sc = a.querySelector('.story-content');
  if (sc) sc.classList.add('hidden');
  a.classList.remove('vim-focused');
  a.insertAdjacentHTML('beforeend', '<div class="undo-banner py-3 px-4 text-sm text-gray-600 dark:text-gray-400 bg-gray-100 dark:bg-gray-800/50 rounded-md flex justify-between items-center w-full animate-pulse border border-gray-200 dark:border-gray-700" role="status"><span>Story hidden from feed.</span> <button type="button" class="undo-btn font-bold text-hn hover:underline px-2 py-1">Undo</button></div>');
  lastHidden = a;

  if (a._undoTimer) clearTimeout(a._undoTimer);
  a._undoTimer = setTimeout(() => {
    const banner = a.querySelector('.undo-banner');
    if (banner) {
      if (RM()) {
        a.remove();
        if (lastHidden === a) lastHidden = null;
      } else {
        banner.style.transition = 'opacity 0.25s ease';
        banner.style.opacity = '0';
        setTimeout(() => {
          a.remove();
          if (lastHidden === a) lastHidden = null;
        }, 250);
      }
    }
  }, UNDO_EXPIRATION_MS);

  if (viaKey) {
    const l = items();
    l.length && focusItem(l[Math.min(Math.max(i, 0), l.length - 1)]);
  } else {
    a.querySelector('.undo-btn')?.focus();
  }
}

function undoHide(b, viaKey) {
  const a = b.closest('article');
  if (!a) return;
  if (a._undoTimer) {
    clearTimeout(a._undoTimer);
    a._undoTimer = null;
  }
  const id = +a.dataset.id;
  store.set('hidden', [...hiddenSet()].filter(x => x !== id));
  a.querySelector('.undo-banner')?.remove();
  a.querySelector('.story-content')?.classList.remove('hidden');
  lastHidden = null;
  viaKey ? focusItem(a) : a.querySelector('.story-link')?.focus();
}

function jumpParent(b) {
  const p = document.getElementById('c' + b.dataset.parent);
  if (!p) return;
  focusItem(p);
  const h = p.querySelector('.chead');
  if (h) {
    h.classList.remove('highlight-flash');
    void h.offsetWidth;
    h.classList.add('highlight-flash');
  }
}

// --- Help Overlay ---
function toggleHelp(on) {
  const h = $('#help');
  if (!h) return;
  on ??= h.classList.contains('hidden');
  if (!h.dataset.ready) {
    const list = $('#help-list');
    if (list) {
      list.innerHTML = HELP.map(([k, d]) => `<dt><kbd class="inline-block px-1.5 py-0.5 rounded bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 font-mono text-xs">${esc(k)}</kbd></dt><dd class="text-gray-600 dark:text-gray-400">${esc(d)}</dd>`).join('');
    }
    h.dataset.ready = '1';
  }
  h.classList.toggle('hidden', !on);
  if (on) {
    h.querySelector('button')?.focus();
  } else {
    document.activeElement?.blur?.();
  }
}

// --- Keyboard Event Listener (Section 4 Specification 1:1) ---
window.addEventListener('keydown', e => {
  // 1. If Ctrl, Meta, or Alt is held: return
  if (e.ctrlKey || e.metaKey || e.altKey) return;

  const t = e.target;
  const k = e.key;

  // 2. If event target is INPUT, TEXTAREA, SELECT, or contentEditable: return
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable) return;

  // 3. "Escape": close help, remove "vim-focused" from the current item, cancel any pending "g" sequence; return. Do NOT preventDefault.
  if (k === 'Escape') {
    toggleHelp(false);
    current()?.classList.remove('vim-focused');
    clearTimeout(pend);
    pend = 0;
    return;
  }

  // 4. "?": preventDefault; toggle help; return.
  if (k === '?') {
    e.preventDefault();
    toggleHelp();
    return;
  }

  // 5. If help is open: return (all other keys ignored)
  const helpEl = $('#help');
  if (helpEl && !helpEl.classList.contains('hidden')) return;

  const cur = current();

  // 6. "Enter": ONLY if (the event target is NOT inside an <a> or <button>) AND (the focused item is a story, i.e. has data-rank)
  if (k === 'Enter') {
    if ((t.closest && t.closest('a,button')) || !cur?.dataset.rank) return;
    e.preventDefault();
    location.hash = '#/item/' + cur.dataset.id;
    return;
  }

  // 7. If e.key.length !== 1: return
  if (k.length !== 1) return;

  // 8. If a "g" sequence is pending: clear the timer; then handle g or section or cancel/ignore
  if (pend) {
    clearTimeout(pend);
    pend = 0;
    if (k === 'g') {
      const f = items()[0];
      f && focusItem(f);
    } else if (SECTIONS[k]) {
      go('#/' + SECTIONS[k]);
    } else {
      return;
    }
    e.preventDefault();
    return;
  }

  // 9. Key table handling
  const l = items();
  const i = l.indexOf(cur);
  const to = n => {
    if (l.length) focusItem(l[Math.max(0, Math.min(n, l.length - 1))]);
  };
  const roots = l.filter(el => 'root' in el.dataset);
  const root = cur?.closest('[data-root]');

  switch (k) {
    case 'j':
      to(i + 1);
      break;
    case 'k':
      to(i - 1);
      break;
    case 'g':
      pend = setTimeout(() => { pend = 0; }, 900);
      break;
    case 'G':
      to(l.length - 1);
      break;
    case '}': {
      const n = roots[roots.indexOf(root) + 1];
      n && focusItem(n);
      break;
    }
    case '{': {
      const n = root && root !== cur ? root : roots[roots.indexOf(root) - 1];
      n && focusItem(n);
      break;
    }
    case 'o':
      cur?.querySelector('.story-link')?.click();
      break;
    case 'p': {
      const b = own(cur, '.parent-btn');
      b && jumpParent(b);
      break;
    }
    case 'z': {
      const h = cur?.querySelector(':scope>.chead');
      h && tog(h);
      break;
    }
    case 'u': {
      const b = lastHidden?.isConnected && lastHidden.querySelector('.undo-btn');
      b && undoHide(b, true);
      break;
    }
    case 'r':
      route();
      break;
    case 'U': {
      const b = own(cur, '.upvote-btn') || (!cur && card('.upvote-btn'));
      b && toggleUp(b);
      break;
    }
    case 'S': {
      const b = own(cur, '.save-btn') || (!cur && card('.save-btn'));
      b && toggleSave(b);
      break;
    }
    case 'X': {
      const b = own(cur, '.hide-btn');
      b && hideStory(b, true);
      break;
    }
    case 'H':
      goBack();
      break;
    case 'K':
      history.forward();
      break;
    default:
      return;
  }

  // After ANY handled key in step 9: preventDefault and blur activeElement if not body
  e.preventDefault();
  if (document.activeElement !== document.body) {
    document.activeElement?.blur?.();
  }
});

// --- Unified Document Click Delegation ---
document.addEventListener('click', e => {
  const t = e.target;
  if (t.id === 'help' || t.closest('[data-help-close]')) {
    toggleHelp(false);
    return;
  }
  const undoBtn = t.closest('.undo-btn');
  if (undoBtn) {
    undoHide(undoBtn, false);
    return;
  }
  const hideBtn = t.closest('.hide-btn');
  if (hideBtn) {
    hideStory(hideBtn, false);
    return;
  }
  const upBtn = t.closest('.upvote-btn');
  if (upBtn) {
    toggleUp(upBtn);
    return;
  }
  const saveBtn = t.closest('.save-btn');
  if (saveBtn) {
    toggleSave(saveBtn);
    return;
  }
  const parentBtn = t.closest('.parent-btn');
  if (parentBtn) {
    jumpParent(parentBtn);
    return;
  }
  const toggleBtn = t.closest('.toggle-indicator');
  if (toggleBtn) {
    const chead = toggleBtn.closest('.chead');
    if (chead) tog(chead);
    return;
  }
  const chead = t.closest('.chead');
  if (chead && !t.closest('a,button')) {
    tog(chead);
    return;
  }
});

// --- HTML Sanitization ---
const htmlParser = typeof DOMParser !== 'undefined' ? new DOMParser() : null;
const ALLOWED_TAGS = new Set(['P', 'B', 'I', 'STRONG', 'EM', 'A', 'CODE', 'PRE', 'BLOCKQUOTE', 'BR', 'UL', 'OL', 'LI', 'SPAN']);
const ALLOWED_ATTRS = { 'A': ['href', 'title'] };

function sanitizeHTML(dirty) {
  if (!dirty) return '';
  if (!dirty.includes('<')) {
    return `<p>${esc(dirty)}</p>`;
  }
  try {
    const doc = htmlParser.parseFromString(dirty, 'text/html');

    function clean(node) {
      const children = Array.from(node.childNodes);
      for (const child of children) {
        if (child.nodeType === Node.ELEMENT_NODE) {
          const tag = child.tagName;
          if (!ALLOWED_TAGS.has(tag)) {
            const fragment = doc.createDocumentFragment();
            while (child.firstChild) fragment.appendChild(child.firstChild);
            child.replaceWith(fragment);
            clean(fragment);
            continue;
          }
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
  } catch {
    const div = document.createElement('div');
    div.textContent = dirty;
    return div.innerHTML;
  }
}

function extractDomain(url) {
  if (!url) return '';
  try {
    return new URL(url).hostname.replace(/^www\./, '');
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

function stripHtml(html) {
  if (!html) return '';
  return String(html)
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&#x2F;/g, '/')
    .replace(/\s+/g, ' ')
    .trim();
}

// --- High-Performance Hacker News API Client (Algolia REST API) ---
const ALGOLIA_API = 'https://hn.algolia.com/api/v1';

let currentPage = 0;
let currentStories = [];
let isLoadingFeed = false;

async function fetchFeedStories(feedType, page = 0) {
  const cacheKey = `feed_${feedType}_${page}`;
  const cached = cache.get(cacheKey);
  if (cached && (Date.now() - cached.timestamp < 120000)) {
    return cached.data;
  }

  let url = '';
  const hitsPerPage = 30;
  switch (feedType) {
    case 'new':
      url = `${ALGOLIA_API}/search_by_date?tags=story&hitsPerPage=${hitsPerPage}&page=${page}`;
      break;
    case 'past':
      url = `${ALGOLIA_API}/search?tags=story&numericFilters=points>100&hitsPerPage=${hitsPerPage}&page=${page}`;
      break;
    case 'ask':
      url = `${ALGOLIA_API}/search?tags=ask_hn&hitsPerPage=${hitsPerPage}&page=${page}`;
      break;
    case 'show':
      url = `${ALGOLIA_API}/search?tags=show_hn&hitsPerPage=${hitsPerPage}&page=${page}`;
      break;
    case 'comments':
      url = `${ALGOLIA_API}/search_by_date?tags=comment&hitsPerPage=${hitsPerPage}&page=${page}`;
      break;
    case 'top':
    default:
      url = `${ALGOLIA_API}/search?tags=front_page&hitsPerPage=${hitsPerPage}&page=${page}`;
      break;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);

  try {
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const stories = (data.hits || []).map(hit => {
      const id = +(hit.objectID || hit.story_id || 0);
      const isComment = hit._tags?.includes('comment') || Boolean(hit.comment_text);
      let title = hit.title || hit.story_title || '';
      if (!title && hit.comment_text) {
        const snippet = stripHtml(hit.comment_text).slice(0, 100);
        title = snippet ? `“${snippet}${snippet.length >= 100 ? '...' : ''}”` : `Comment by ${hit.author || 'anonymous'}`;
      }
      if (!title) title = 'Untitled';

      return {
        id,
        objectID: String(id),
        title,
        url: hit.url || hit.story_url || '',
        author: hit.author || 'anonymous',
        points: hit.points || 0,
        num_comments: hit.num_comments || 0,
        created_at_i: hit.created_at_i || (hit.created_at ? Math.floor(new Date(hit.created_at).getTime() / 1000) : Math.floor(Date.now() / 1000)),
        domain: extractDomain(hit.url || hit.story_url),
        text: hit.story_text || hit.comment_text || '',
        type: isComment ? 'comment' : 'story',
        parent: hit.story_id || hit.parent_id
      };
    });

    cache.set(cacheKey, { timestamp: Date.now(), data: stories });
    stories.forEach(s => cache.set(+s.id, s));
    return stories;
  } catch (err) {
    clearTimeout(timer);
    console.warn(`Algolia feed fetch failed for ${feedType}:`, err);
    if (cached) return cached.data;
    return page === 0 ? FALLBACK_STORIES : [];
  }
}

function normalizeAlgoliaComments(children) {
  if (!children || !Array.isArray(children)) return [];
  return children
    .filter(c => c && (c.text || (c.children && c.children.length > 0)))
    .map(c => ({
      id: +c.id,
      author: c.author || '[deleted]',
      created_at_i: c.created_at_i || (c.created_at ? Math.floor(new Date(c.created_at).getTime() / 1000) : Math.floor(Date.now() / 1000)),
      text: c.text || '',
      children: normalizeAlgoliaComments(c.children)
    }));
}

async function fetchItemThread(id) {
  const numId = +id;
  const cacheKey = `item_${numId}`;
  const cached = cache.get(cacheKey);
  if (cached && (Date.now() - cached.timestamp < 300000)) {
    return cached.data;
  }

  if (numId === 1) return FALLBACK_THREAD;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);

  try {
    const res = await fetch(`${ALGOLIA_API}/items/${numId}`, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const normalized = {
      id: numId,
      objectID: String(numId),
      title: data.title || (data.type === 'comment' ? `Comment by ${data.author || 'anonymous'}` : 'Untitled Discussion'),
      url: data.url || '',
      author: data.author || 'anonymous',
      points: data.points || 0,
      num_comments: countTotalComments(data.children || []),
      created_at_i: data.created_at_i || (data.created_at ? Math.floor(new Date(data.created_at).getTime() / 1000) : Math.floor(Date.now() / 1000)),
      domain: extractDomain(data.url),
      text: data.text || '',
      children: normalizeAlgoliaComments(data.children || [])
    };
    cache.set(cacheKey, { timestamp: Date.now(), data: normalized });
    cache.set(numId, normalized);
    return normalized;
  } catch (err) {
    clearTimeout(timer);
    console.warn(`Algolia thread fetch failed for ${id}:`, err);
    if (cached) return cached.data;
    const existing = cache.get(numId);
    if (existing) return { ...existing, children: [] };
    return FALLBACK_THREAD;
  }
}

function prefetchThread(id) {
  const numId = +id;
  if (!numId || numId === 1) return;
  const cached = cache.get(`item_${numId}`);
  if (cached && (Date.now() - cached.timestamp < 300000)) return;
  fetchItemThread(numId).catch(() => {});
}

// --- View Rendering (Fulfills DOM Contract) ---
function renderFeed(stories, append = false) {
  const container = document.getElementById('feed-items');
  if (!container) return;

  if (!append) {
    container.innerHTML = '';
    if (stories.length === 0) {
      if (view === 'saved') {
        container.innerHTML = `
          <div class="py-16 text-center text-gray-500 dark:text-gray-400">
            <svg class="w-12 h-12 mx-auto mb-3 text-gray-400 opacity-60" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z"/></svg>
            <h3 class="text-base font-semibold text-gray-800 dark:text-gray-200">No saved stories yet</h3>
            <p class="text-sm mt-1">Click the "save" button under any story to bookmark it here.</p>
          </div>`;
        document.getElementById('more-container')?.classList.add('hidden');
        return;
      }
      container.innerHTML = '<div class="py-12 text-center text-gray-500">No stories found.</div>';
      return;
    }
  }

  const startIndex = append ? container.querySelectorAll('article').length : 0;
  const fragment = document.createDocumentFragment();

  stories.forEach((story, idx) => {
    cache.set(+story.id, story);
    const rank = startIndex + idx + 1;
    const isUpvoted = ups().has(+story.id);
    const isSaved = savedList().some(s => +s.id === +story.id);
    const isHidden = hiddenSet().has(+story.id);
    const domain = story.domain || extractDomain(story.url);
    const timeAgo = formatTimeAgo(story.created_at_i);
    const hasUrl = Boolean(story.url);

    const article = document.createElement('article');
    article.className = 'focusable-item flex items-start gap-2 py-2 group transition-all duration-200';
    article.dataset.id = story.id;
    article.dataset.rank = rank;

    const titleHref = hasUrl ? story.url : (story.type === 'comment' && story.parent ? `#/item/${story.parent}` : `#/item/${story.id}`);
    const targetAttrs = hasUrl ? 'target="_blank" rel="noopener noreferrer"' : '';

    article.innerHTML = `
      <div class="story-content flex items-start gap-2 w-full ${isHidden ? 'hidden' : ''}">
        <div class="text-gray-500 dark:text-gray-400 font-medium min-w-[1.5rem] text-right mt-0.5">${rank}.</div>
        <button type="button" class="upvote-btn p-1.5 -ml-1 text-gray-400 hover:text-hn cursor-pointer ${isUpvoted ? 'text-hn upvoted' : ''}" 
                aria-label="Upvote story: ${esc(story.title)}" 
                aria-pressed="${isUpvoted}">
          <svg width="14" height="14" viewBox="0 0 24 24" class="upvote-icon"><polygon points="12,3 22,20 2,20" stroke-linejoin="round"/></svg>
        </button>
        <div class="flex-1 min-w-0 flex flex-col justify-between">
          <div class="flex justify-between items-start gap-3 w-full">
            <div>
              <h2 class="text-lg font-semibold leading-snug inline">
                <a href="${titleHref}" ${targetAttrs} class="story-link text-gray-900 dark:text-gray-100 hover:underline decoration-gray-300 dark:decoration-gray-600 underline-offset-2">${esc(story.title)}</a>
              </h2>
              ${domain ? `<a href="${story.url}" target="_blank" rel="noopener noreferrer" class="inline-block ml-1 text-sm text-gray-500 dark:text-gray-400 hover:underline truncate align-bottom">(${esc(domain)})</a>` : ''}
            </div>
            ${view !== 'saved' ? `<button type="button" class="hide-btn flex-shrink-0 text-gray-500 bg-gray-100 hover:bg-gray-200 hover:text-gray-900 border border-gray-200 dark:bg-gray-800/50 dark:hover:bg-gray-700 dark:border-gray-700 dark:text-gray-400 dark:hover:text-gray-100 transition-colors text-xs font-medium px-2.5 py-1 rounded shadow-sm mt-0.5" aria-label="Hide story: ${esc(story.title)}" title="Hide Story">hide</button>` : ''}
          </div>
          ${story.text ? `
            <div class="mt-1 text-sm text-gray-600 dark:text-gray-400 break-words" style="display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;">
              ${esc(stripHtml(story.text))}
            </div>` : ''}
          <div class="flex justify-between items-center w-full mt-1 sm:mt-0.5">
            <div class="text-sm text-gray-500 dark:text-gray-400 flex flex-wrap gap-x-2 gap-y-1 items-center">
              <span class="font-medium text-hn dark:text-hn story-points">${story.points + (isUpvoted ? 1 : 0)} points</span>
              <span class="hidden sm:inline px-1 text-gray-300 dark:text-gray-700">|</span>
              <a href="#/item/${story.id}" class="hover:underline">${timeAgo}</a>
              <span class="hidden sm:inline px-1 text-gray-300 dark:text-gray-700">|</span>
              <button type="button" class="save-btn hover:underline flex items-center gap-1 transition-colors ${isSaved ? 'text-hn saved' : ''}" 
                      aria-label="${isSaved ? 'Remove from saved' : 'Save story'}" 
                      aria-pressed="${isSaved}">
                <svg class="w-3.5 h-3.5 save-icon" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z"></path></svg>
                <span>${isSaved ? 'saved' : 'save'}</span>
              </button>
              <span class="hidden sm:inline px-1 text-gray-300 dark:text-gray-700">|</span>
              <a href="#/item/${story.id}" class="hover:underline font-medium text-gray-700 dark:text-gray-300 flex items-center gap-1" aria-label="${story.num_comments} comments on ${esc(story.title)}">
                <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"></path></svg>
                ${story.num_comments} comments
              </a>
            </div>
            <span class="text-gray-500 dark:text-gray-400 text-sm flex-shrink-0 ml-2">by <a href="https://news.ycombinator.com/user?id=${encodeURIComponent(story.author)}" target="_blank" rel="noopener noreferrer" class="hover:underline font-medium text-gray-700 dark:text-gray-300">${esc(story.author)}</a></span>
          </div>
        </div>
      </div>
      ${isHidden ? '<div class="undo-banner py-3 px-4 text-sm text-gray-600 dark:text-gray-400 bg-gray-100 dark:bg-gray-800/50 rounded-md flex justify-between items-center w-full animate-pulse border border-gray-200 dark:border-gray-700" role="status"><span>Story hidden from feed.</span> <button type="button" class="undo-btn font-bold text-hn hover:underline px-2 py-1">Undo</button></div>' : ''}
    `;

    if (isHidden) {
      article._undoTimer = setTimeout(() => {
        article.remove();
        if (lastHidden === article) lastHidden = null;
      }, UNDO_EXPIRATION_MS);
    }

    fragment.appendChild(article);
  });

  container.appendChild(fragment);

  const moreContainer = document.getElementById('more-container');
  if (moreContainer) {
    if (view === 'saved') {
      moreContainer.classList.add('hidden');
    } else {
      moreContainer.classList.remove('hidden');
    }
  }
}

function renderThread(story) {
  cache.set(+story.id, story);
  const isUpvoted = ups().has(+story.id);
  const isSaved = savedList().some(s => +s.id === +story.id);
  const domain = story.domain || extractDomain(story.url);
  const timeAgo = formatTimeAgo(story.created_at_i);
  const hasUrl = Boolean(story.url);

  const storyHeader = document.getElementById('thread-story-header');
  if (storyHeader) {
    storyHeader.dataset.id = story.id;
    storyHeader.innerHTML = `
      <div class="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5">
        <div class="pt-0.5">
          <button type="button" class="upvote-btn p-1 text-gray-400 hover:text-hn cursor-pointer ${isUpvoted ? 'text-hn upvoted' : ''}" 
                  aria-label="Upvote story: ${esc(story.title)}"
                  aria-pressed="${isUpvoted}">
            <svg width="22" height="22" viewBox="0 0 24 24" class="upvote-icon"><polygon points="12,3 22,20 2,20" stroke-linejoin="round"/></svg>
          </button>
        </div>
        <div class="pb-3 border-b border-gray-200 dark:border-gray-800/80">
          <h1 class="text-xl sm:text-2xl font-bold leading-tight text-gray-900 dark:text-gray-100">
            <a href="${hasUrl ? story.url : '#'}" ${hasUrl ? 'target="_blank" rel="noopener noreferrer"' : ''} class="hover:underline">${esc(story.title)}</a>
          </h1>
          ${domain ? `<a href="${story.url}" target="_blank" rel="noopener noreferrer" class="inline-block mt-1 text-sm text-gray-500 dark:text-gray-400 hover:underline">(${esc(domain)})</a>` : ''}
        </div>
        <div></div>
        <div class="text-[15px] text-gray-500 dark:text-gray-400 flex flex-wrap gap-x-4 gap-y-2 items-center">
          <span class="font-medium text-hn dark:text-hn story-points">${story.points + (isUpvoted ? 1 : 0)} points</span>
          <span>by <a href="https://news.ycombinator.com/user?id=${encodeURIComponent(story.author)}" target="_blank" rel="noopener noreferrer" class="hover:underline font-medium text-gray-800 dark:text-gray-200">${esc(story.author)}</a></span>
          <span>${timeAgo}</span>
          <button type="button" class="save-btn hover:underline flex items-center gap-1.5 transition-colors ${isSaved ? 'text-hn saved' : ''}" 
                  aria-label="${isSaved ? 'Remove from saved' : 'Save story'}"
                  aria-pressed="${isSaved}">
            <svg class="w-4 h-4 save-icon" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z"></path></svg>
            <span>${isSaved ? 'saved' : 'save'}</span>
          </button>
          <span id="thread-comment-count" class="flex items-center gap-1.5">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"></path></svg>
            <span>${story.num_comments !== undefined ? story.num_comments : countTotalComments(story.children || [])} comments</span>
          </span>
        </div>
      </div>
      ${story.text ? `
        <div class="mt-4 ml-11 text-gray-800 dark:text-gray-200 leading-relaxed text-sm sm:text-base comment-text break-words border-t border-gray-100 dark:border-gray-800/40 pt-4">
          ${sanitizeHTML(story.text)}
        </div>` : ''}
    `;
  }

  const localComments = store.get('local_comments_' + story.id, []);
  const allComments = [...localComments, ...(story.children || [])];

  const treeContainer = document.getElementById('comment-tree');
  if (treeContainer) {
    if (allComments.length === 0 && !story.children) {
      treeContainer.innerHTML = `
        <div class="space-y-6 animate-pulse opacity-75">
          <div class="h-16 bg-gray-200 dark:bg-gray-800 rounded"></div>
          <div class="h-20 bg-gray-200 dark:bg-gray-800 rounded ml-4"></div>
        </div>
      `;
    } else if (allComments.length === 0) {
      treeContainer.innerHTML = '<div class="py-12 text-center text-gray-500">No comments yet.</div>';
    } else {
      treeContainer.innerHTML = renderCommentNodes(allComments, true, null);
    }
  }
}

function countTotalComments(children) {
  let count = 0;
  for (const c of children) {
    count++;
    if (c.children && c.children.length > 0) count += countTotalComments(c.children);
  }
  return count;
}

function renderCommentNodes(comments, isRoot = false, parentId = null, upSet = null) {
  if (!comments || comments.length === 0) return '';
  upSet ??= ups();

  return comments.map((comment, idx) => {
    const isUpvoted = upSet.has(+comment.id);
    const timeAgo = formatTimeAgo(comment.created_at_i);
    const sanitized = sanitizeHTML(comment.text);
    const hasChildren = comment.children && comment.children.length > 0;

    let itemClasses = 'focusable-item text-base text-gray-800 dark:text-gray-200 p-1';
    if (isRoot) {
      if (idx > 0) itemClasses += ' mt-6 pt-4 border-t border-gray-200 dark:border-gray-800/60';
    } else {
      itemClasses += ' mt-3 pt-3';
    }

    const childHtml = hasChildren ? renderCommentNodes(comment.children, false, comment.id, upSet) : '';

    return `
      <div class="${itemClasses}" id="c${comment.id}" data-id="${comment.id}" ${isRoot ? 'data-root' : ''}>
        <div class="chead flex items-center gap-2 cursor-pointer py-1.5 select-none hover:bg-gray-100 dark:hover:bg-gray-800/50 rounded px-2 -ml-2 transition-colors">
          <button type="button" class="upvote-btn text-gray-400 hover:text-hn p-1 -ml-1 ${isUpvoted ? 'text-hn upvoted' : ''}" 
                  aria-label="Upvote comment by ${esc(comment.author)}" 
                  aria-pressed="${isUpvoted}">
            <svg width="12" height="12" viewBox="0 0 24 24" class="upvote-icon"><polygon points="12,3 22,20 2,20" stroke-linejoin="round"/></svg>
          </button>
          <a href="https://news.ycombinator.com/user?id=${encodeURIComponent(comment.author)}" target="_blank" rel="noopener noreferrer" class="font-semibold hover:underline text-gray-900 dark:text-gray-100" onclick="event.stopPropagation()">${esc(comment.author)}</a>
          <span class="text-xs text-gray-500">${timeAgo}</span>
          ${!isRoot ? `
            <span class="text-xs text-gray-400 dark:text-gray-500 mx-1">|</span>
            <button type="button" class="parent-btn text-xs text-gray-500 hover:text-hn hover:underline transition-colors" data-parent="${parentId}" aria-label="Jump to parent comment">parent</button>
          ` : ''}
          <button type="button" class="toggle-indicator text-xs text-gray-400 font-mono ml-auto sm:ml-2" aria-expanded="true" aria-label="Collapse comment">[-]</span>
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

// --- Density Layout ---
function setDensity(level) {
  if (level !== 'compact' && level !== 'comfortable') level = 'comfortable';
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
}

// --- Navigation & Routing ---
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
  view = feedName;
  currentPage = page;

  const feedView = document.getElementById('view-feed');
  const threadView = document.getElementById('view-thread');
  const floatingBack = document.getElementById('floating-back');

  feedView?.classList.remove('hidden');
  threadView?.classList.add('hidden');
  floatingBack?.classList.add('hidden');

  updateNavStyles(feedName);
  document.title = `${feedName === 'top' ? 'Hacker News' : feedName.charAt(0).toUpperCase() + feedName.slice(1) + ' | Hacker News'}`;
  window.scrollTo({ top: 0, behavior: RM() ? 'auto' : 'smooth' });

  if (feedName === 'saved') {
    currentStories = savedList();
    renderFeed(currentStories, false);
    return;
  }

  // Skeleton
  const container = document.getElementById('feed-items');
  if (container) {
    container.innerHTML = Array.from({ length: 6 }).map(() => `
      <div class="focusable-item flex items-start gap-2 py-3 animate-pulse opacity-70">
        <div class="w-5 h-4 bg-gray-200 dark:bg-gray-800 rounded mt-0.5"></div>
        <div class="w-4 h-4 bg-gray-200 dark:bg-gray-800 rounded mt-0.5"></div>
        <div class="flex-1 space-y-2">
          <div class="h-5 bg-gray-200 dark:bg-gray-800 rounded w-4/5 sm:w-3/5"></div>
          <div class="h-3.5 bg-gray-200 dark:bg-gray-800 rounded w-2/5"></div>
        </div>
      </div>
    `).join('');
  }

  isLoadingFeed = true;
  try {
    currentStories = await fetchFeedStories(feedName, page);
    renderFeed(currentStories, false);
  } catch {
    renderFeed(FALLBACK_STORIES, false);
  } finally {
    isLoadingFeed = false;
  }
}

async function loadMoreStories() {
  if (isLoadingFeed || view === 'saved') return;
  isLoadingFeed = true;
  const moreBtn = document.getElementById('btn-more');
  if (moreBtn) moreBtn.innerHTML = '<span>Loading...</span>';

  currentPage += 1;
  try {
    const next = await fetchFeedStories(view, currentPage);
    currentStories.push(...next);
    renderFeed(next, true);
  } catch {}
  finally {
    isLoadingFeed = false;
    if (moreBtn) moreBtn.innerHTML = '<span>More...</span>';
  }
}

async function showThreadView(id) {
  view = 'item';
  const feedView = document.getElementById('view-feed');
  const threadView = document.getElementById('view-thread');
  const floatingBack = document.getElementById('floating-back');

  feedView?.classList.add('hidden');
  threadView?.classList.remove('hidden');
  floatingBack?.classList.remove('hidden');

  window.scrollTo({ top: 0, behavior: RM() ? 'auto' : 'smooth' });

  // If story summary or full item is in cache, render immediately!
  const cachedStory = cache.get(+id);
  if (cachedStory) {
    renderThread(cachedStory);
    if (cachedStory.title) document.title = `${cachedStory.title} | Hacker News`;
  } else {
    // Skeleton
    const storyHeader = document.getElementById('thread-story-header');
    if (storyHeader) {
      storyHeader.innerHTML = `
        <div class="animate-pulse space-y-4">
          <div class="h-7 bg-gray-200 dark:bg-gray-800 rounded w-3/4"></div>
          <div class="h-4 bg-gray-200 dark:bg-gray-800 rounded w-1/3"></div>
        </div>
      `;
    }
  }

  const treeContainer = document.getElementById('comment-tree');
  if (treeContainer && (!cachedStory || !cachedStory.children || cachedStory.children.length === 0)) {
    treeContainer.innerHTML = `
      <div class="space-y-6 animate-pulse opacity-75">
        <div class="h-16 bg-gray-200 dark:bg-gray-800 rounded"></div>
        <div class="h-20 bg-gray-200 dark:bg-gray-800 rounded ml-4"></div>
      </div>
    `;
  }

  // If already fully cached with comments, revalidate in background without blocking
  if (cachedStory && cachedStory.children && cachedStory.children.length > 0) {
    fetchItemThread(id).then(fresh => {
      if (fresh) renderThread(fresh);
    }).catch(() => {});
    return;
  }

  try {
    const fullItem = await fetchItemThread(id);
    renderThread(fullItem);
    document.title = `${fullItem.title} | Hacker News`;
  } catch {
    renderThread(FALLBACK_THREAD);
  }
}

// Speculative prefetch on hover or touch
document.addEventListener('pointerover', e => {
  const link = e.target.closest('a[href*="#/item/"]');
  if (link) {
    const href = link.getAttribute('href') || '';
    const m = href.match(/#\/item\/(\d+)/);
    if (m && m[1]) prefetchThread(m[1]);
  }
}, { passive: true });

function route() {
  routed++;
  lastHidden = null;
  current()?.classList.remove('vim-focused');
  clearTimeout(pend);
  pend = 0;

  const hash = location.hash || '#/top';
  if (hash.startsWith('#/item/')) {
    const id = hash.slice(7);
    showThreadView(id);
    return;
  }
  if (hash.startsWith('#/item?')) {
    const params = new URLSearchParams(hash.split('?')[1]);
    const id = params.get('id');
    showThreadView(id);
    return;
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

// --- Comment Submission in Thread ---
function submitComment() {
  const textarea = document.getElementById('new-comment-text');
  if (!textarea) return;
  const text = textarea.value.trim();
  if (!text) {
    textarea.focus();
    return;
  }

  const cardHeader = document.getElementById('thread-story-header');
  const storyId = cardHeader?.dataset.id || '1';
  const newComment = {
    id: Date.now(),
    author: 'you',
    created_at_i: Math.floor(Date.now() / 1000),
    text: `<p>${esc(text)}</p>`,
    children: []
  };

  const localKey = 'local_comments_' + storyId;
  const existing = store.get(localKey, []);
  existing.unshift(newComment);
  store.set(localKey, existing);

  textarea.value = '';
  const currentStory = cache.get(+storyId) || FALLBACK_THREAD;
  renderThread(currentStory);
}

// --- Account / Login Dialog Helpers ---
function openLoginModal() {
  const d = document.getElementById('login-dialog');
  if (d && typeof d.showModal === 'function') d.showModal();
}

function closeLoginModal() {
  const d = document.getElementById('login-dialog');
  if (d && typeof d.close === 'function') d.close();
}

// --- Expose for HTML inline handlers ---
window.go = go;
window.goBack = goBack;
window.setDensity = setDensity;
window.loadMoreStories = loadMoreStories;
window.toggleHelp = toggleHelp;
window.openLoginModal = openLoginModal;
window.closeLoginModal = closeLoginModal;

// Backward-compatible window.HNApp namespace
window.HNApp = {
  navigateToFeed: (feed, page) => navigateToFeed(feed, page),
  loadMoreStories,
  openThread: id => { location.hash = '#/item/' + id; },
  goBack,
  setDensity,
  toggleShortcutsModal: toggleHelp,
  openLoginModal,
  closeLoginModal
};

// --- Initialization ---
window.addEventListener('DOMContentLoaded', () => {
  const storedDensity = localStorage.getItem('hn_density') || 'comfortable';
  setDensity(storedDensity);

  window.addEventListener('hashchange', () => route());
  route();

  document.getElementById('btn-add-comment')?.addEventListener('click', submitComment);
});
