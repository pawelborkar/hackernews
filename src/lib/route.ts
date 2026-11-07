import { FEEDS, type Feed, type ProfileTab, type Route } from '../types';
const profileTabs = new Set(['submissions', 'comments', 'saved', 'upvoted']);
export function parseRoute(hash: string, username: string): Route {
  const path = (hash || '#/top').replace(/^#/, '');
  const [resource, anchor] = path.split('#');
  const [pathname, query = ''] = resource.split('?');
  const params = new URLSearchParams(query);
  if (pathname.startsWith('/item')) {
    const id = Number(
      pathname.startsWith('/item/') ? pathname.slice(6) : params.get('id'),
    );
    return {
      kind: 'item',
      id: Number.isSafeInteger(id) && id > 0 ? id : 0,
      anchor,
    };
  }
  if (
    pathname === '/user' ||
    pathname.startsWith('/user/') ||
    pathname === '/profile'
  ) {
    let name = params.get('id') || username;
    if (pathname.startsWith('/user/')) {
      try {
        name = decodeURIComponent(pathname.slice(6)) || username;
      } catch {
        name = username;
      }
    }
    const tab = params.get('tab') || 'submissions';
    return {
      kind: 'profile',
      username: name,
      tab: profileTabs.has(tab) ? (tab as ProfileTab) : 'submissions',
    };
  }
  const feed = pathname.slice(1);
  return {
    kind: 'feed',
    feed: FEEDS.includes(feed as Feed) ? (feed as Feed) : 'top',
  };
}
