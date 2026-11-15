import { batch, createMemo, createSignal } from 'solid-js';
import { api } from './lib/api';
import { escapeHTML, reducedMotion } from './lib/format';
import { parseRoute } from './lib/route';
import { read, readString, write, writeString } from './lib/storage';
import type {
  Feed,
  HNComment,
  ProfileTab,
  Route,
  Story,
  UserProfile,
} from './types';

export function createAppModel() {
  const [route, setRoute] = createSignal<Route>({ kind: 'feed', feed: 'top' });
  const [stories, setStories] = createSignal<Story[]>([]);
  const [feedLoading, setFeedLoading] = createSignal(false);
  const [feedError, setFeedError] = createSignal('');
  const [page, setPage] = createSignal(0);
  const [hasMore, setHasMore] = createSignal(false);
  const [thread, setThread] = createSignal<Story>();
  const [threadLoading, setThreadLoading] = createSignal(false);
  const [threadError, setThreadError] = createSignal('');
  const [profile, setProfile] = createSignal<UserProfile>();
  const [profileItems, setProfileItems] = createSignal<Story[]>([]);
  const [profileLoading, setProfileLoading] = createSignal(false);
  const [profileError, setProfileError] = createSignal('');
  const [profileMore, setProfileMore] = createSignal(false);
  const [profilePage, setProfilePage] = createSignal(0);
  const [upvotes, setUpvotes] = createSignal(
    new Set(read<number[]>('ups', [])),
  );
  const [saved, setSaved] = createSignal(read<Story[]>('saved', []));
  const [hidden, setHidden] = createSignal(
    new Set(read<number[]>('hidden', [])),
  );
  const [undoable, setUndoable] = createSignal(new Set<number>());
  const [lastHidden, setLastHidden] = createSignal<number>();
  const [collapsed, setCollapsed] = createSignal(new Set<number>());
  const [localComments, setLocalComments] = createSignal<
    Record<string, HNComment[]>
  >({});
  const [username, setUsernameSignal] = createSignal(
    read<string>('hn_username', 'you'),
  );
  const [density, setDensitySignal] = createSignal(
    readString('hn_density', 'comfortable'),
  );
  const [help, setHelp] = createSignal(false);
  const [shortcutsDismissed, setShortcutsDismissed] = createSignal(
    readString('hn_dismiss_shortcuts_chip', '') === 'true',
  );
  const [announcement, announce] = createSignal('');
  const summaries = new Map<number, Story>();
  const undoTimers = new Map<number, ReturnType<typeof setTimeout>>();
  let version = 0;
  let routed = 0;
  let autoPaused = false;
  let scrollFrame = 0;
  let disposed = false;
  let idleHandle: number | undefined;
  const activeFeed = createMemo(() => {
    const value = route();
    return value.kind === 'feed' ? value.feed : '';
  });
  const profileTab = createMemo(() => {
    const value = route();
    return value.kind === 'profile' ? value.tab : 'submissions';
  });
  const isOwnProfile = createMemo(
    () =>
      !!profile() &&
      (profile()!.isLocal ||
        profile()!.id.toLowerCase() === username().toLowerCase()),
  );
  const feedStories = createMemo(() =>
    activeFeed() === 'saved' ? saved() : stories(),
  );

  function remember(items: Story[]) {
    for (const story of items) {
      const previous = summaries.get(story.id);
      summaries.delete(story.id);
      summaries.set(
        story.id,
        previous?.children && !story.children
          ? { ...previous, ...story, children: previous.children }
          : story,
      );
      if (summaries.size > 600)
        summaries.delete(summaries.keys().next().value!);
    }
  }
  function getStory(id: number) {
    return (
      api.peekThread(id) ||
      summaries.get(id) ||
      saved().find((story) => story.id === id)
    );
  }
  function prefetchThread(id: number | string) {
    api.prefetchThread(id);
  }
  function schedulePrefetch(items: Story[], expected: number) {
    const run = () => {
      if (disposed || expected !== version || document.hidden) return;
      const candidate = items.find(
        (story) => story.num_comments > 0 && story.num_comments <= 150,
      );
      if (candidate) prefetchThread(candidate.id);
    };
    if ('requestIdleCallback' in window)
      idleHandle = requestIdleCallback(run, { timeout: 1500 });
    else setTimeout(run, 150);
  }
  function queueProgress() {
    if (disposed || scrollFrame) return;
    scrollFrame = requestAnimationFrame(() => {
      scrollFrame = 0;
      const current = route();
      if (
        disposed ||
        current.kind !== 'feed' ||
        current.feed === 'saved' ||
        !hasMore() ||
        autoPaused ||
        feedLoading() ||
        document.hidden
      )
        return;
      const range = Math.max(
        0,
        document.documentElement.scrollHeight - innerHeight,
      );
      if ((range > 0 && scrollY >= range * 0.6) || range - scrollY <= 200)
        void loadMoreStories(true);
    });
  }
  function begin(next: Route) {
    const token = ++version;
    routed++;
    batch(() => {
      setRoute(next);
      setCollapsed(new Set<number>());
      setFeedLoading(false);
      setThreadLoading(false);
      setProfileLoading(false);
      setFeedError('');
      setThreadError('');
      setProfileError('');
    });
    document.querySelector('.vim-focused')?.classList.remove('vim-focused');
    scrollTo({ top: 0, behavior: reducedMotion() ? 'auto' : 'smooth' });
    return token;
  }
  async function navigateToFeed(
    feed: Feed = 'top',
    initialPage = 0,
    force = false,
  ) {
    const token = begin({ kind: 'feed', feed });
    setPage(initialPage);
    autoPaused = false;
    document.title =
      feed === 'top'
        ? 'Hacker News'
        : `${feed[0].toUpperCase()}${feed.slice(1)} | Hacker News`;
    if (feed === 'saved') {
      setHasMore(false);
      return;
    }
    const cached = api.peekFeedPage(feed, initialPage);
    batch(() => {
      setStories(cached?.stories || []);
      setHasMore(cached?.hasMore || false);
      setFeedLoading(true);
    });
    if (cached) remember(cached.stories);
    try {
      const result = await api.feedPage(feed, initialPage, { force });
      if (token !== version || disposed) return;
      remember(result.stories);
      batch(() => {
        setStories(result.stories);
        setHasMore(result.hasMore);
      });
      schedulePrefetch(result.stories, token);
    } catch {
      if (token !== version || disposed) return;
      autoPaused = true;
      setFeedError(
        cached
          ? 'Showing saved stories. Could not refresh.'
          : 'Could not load stories. Check your connection.',
      );
    } finally {
      if (token === version && !disposed) {
        setFeedLoading(false);
        queueProgress();
      }
    }
  }
  async function loadMoreStories(automatic = false) {
    const current = route();
    if (
      current.kind !== 'feed' ||
      current.feed === 'saved' ||
      feedLoading() ||
      !hasMore() ||
      (automatic && autoPaused)
    )
      return;
    const token = version;
    const nextPage = page() + 1;
    setFeedLoading(true);
    autoPaused = false;
    try {
      const result = await api.feedPage(current.feed, nextPage);
      if (token !== version || disposed) return;
      const seen = new Set(stories().map((story) => story.id));
      const unique = result.stories.filter(
        (story) => !seen.has(story.id) && !!seen.add(story.id),
      );
      remember(unique);
      batch(() => {
        setStories((previous) => [...previous, ...unique]);
        setPage(nextPage);
        setHasMore(result.hasMore);
        setFeedError('');
      });
      autoPaused = unique.length === 0;
      schedulePrefetch(result.stories, token);
    } catch {
      if (token === version && !disposed) {
        autoPaused = true;
        setFeedError('Could not load more stories. Try More again.');
      }
    } finally {
      if (token === version && !disposed) {
        setFeedLoading(false);
        queueProgress();
      }
    }
  }
  async function showThreadView(id: number, force = false, anchor?: string) {
    const token = begin({ kind: 'item', id, anchor });
    const fullCached = api.peekThread(id);
    const summary = getStory(id);
    batch(() => {
      setThread(summary);
      setThreadLoading(true);
      setLocalComments((previous) => ({
        ...previous,
        [id]: read<HNComment[]>('local_comments_' + id, []),
      }));
    });
    document.title = summary
      ? `${summary.title} | Hacker News`
      : 'Discussion | Hacker News';
    try {
      const result = await api.thread(id, { force });
      if (token !== version || disposed) return;
      remember([result]);
      setThread(result);
      document.title = `${result.title} | Hacker News`;
    } catch {
      if (token === version && !disposed)
        setThreadError(
          fullCached
            ? 'Showing saved comments. Could not refresh.'
            : 'Could not load comments. Check your connection.',
        );
    } finally {
      if (token === version && !disposed) setThreadLoading(false);
    }
  }
  function localKarma() {
    return Math.max(
      1,
      1 +
        read<HNComment[]>('user_local_comments', []).length * 5 +
        upvotes().size * 2 +
        saved().length,
    );
  }
  async function showProfileView(
    name: string,
    tab: ProfileTab = 'submissions',
    force = false,
  ) {
    const token = begin({ kind: 'profile', username: name, tab });
    document.title = `${name} | Hacker News`;
    batch(() => {
      setProfile(api.peekUser(name));
      setProfileItems([]);
      setProfileLoading(true);
      setProfileMore(false);
      setProfilePage(0);
    });
    try {
      let user: UserProfile;
      if (name === 'you') {
        user = {
          id: name,
          created: read<number>(
            'user_created_' + name,
            Math.floor(Date.now() / 1000) - 86400 * 30,
          ),
          karma: localKarma(),
          about: read<string>('user_about_' + name, 'Local Hacker News user.'),
          submittedCount: null,
          isLocal: true,
        };
      } else {
        user = await api.user(name, { force });
        if (name.toLowerCase() === username().toLowerCase())
          user = {
            ...user,
            about: read<string>('user_about_' + name, user.about),
          };
      }
      if (token !== version || disposed) return;
      setProfile(user);
      await loadProfilePage(0, token, force);
    } catch {
      if (token === version && !disposed)
        setProfileError('Could not load profile. Check your connection.');
    } finally {
      if (token === version && !disposed) setProfileLoading(false);
    }
  }
  async function loadProfilePage(cursor: number, token: number, force = false) {
    const current = route();
    if (current.kind !== 'profile') return;
    const { username: name, tab } = current;
    let result: Story[];
    let more = false;
    if (tab === 'saved') result = saved();
    else if (tab === 'upvoted')
      result = [...upvotes()].map(
        (id) =>
          getStory(id) || {
            id,
            title: `Story #${id}`,
            points: 0,
            num_comments: 0,
            author: 'someone',
          },
      );
    else {
      result = await api.userActivity(
        name,
        tab === 'comments' ? 'comment' : 'story',
        cursor,
        { force },
      );
      more = result.length === 30;
      if (tab === 'comments' && cursor === 0 && isOwnProfile())
        result = [...read<Story[]>('user_local_comments', []), ...result];
    }
    if (token !== version || disposed) return;
    remember(result);
    const seen = new Set((cursor ? profileItems() : []).map((item) => item.id));
    const unique = result.filter(
      (item) => !seen.has(item.id) && !!seen.add(item.id),
    );
    batch(() => {
      setProfileItems((previous) =>
        cursor ? [...previous, ...unique] : unique,
      );
      setProfilePage(cursor);
      setProfileMore(more);
      setProfileError('');
    });
  }
  async function loadMoreProfileItems() {
    if (profileLoading() || !profileMore() || route().kind !== 'profile')
      return;
    const token = version;
    setProfileLoading(true);
    try {
      await loadProfilePage(profilePage() + 1, token);
    } catch {
      if (token === version && !disposed)
        setProfileError('Could not load more items. Try More again.');
    } finally {
      if (token === version && !disposed) setProfileLoading(false);
    }
  }
  function switchProfileTab(tab: ProfileTab) {
    const current = route();
    if (current.kind === 'profile')
      go(`#/user/${encodeURIComponent(current.username)}?tab=${tab}`);
  }
  function refresh(force = false) {
    const target = parseRoute(location.hash, username());
    if (target.kind === 'feed') return navigateToFeed(target.feed, 0, force);
    if (target.kind === 'item')
      return showThreadView(target.id, force, target.anchor);
    return showProfileView(target.username, target.tab, force);
  }
  function go(hash: string) {
    if (location.hash === hash) void refresh();
    else location.hash = hash;
  }
  function goBack() {
    if (routed > 1) history.back();
    else go('#/top');
  }
  function toggleUp(id: number) {
    const next = new Set(upvotes());
    next.has(id) ? next.delete(id) : next.add(id);
    const limited = [...next].slice(-2000);
    setUpvotes(new Set(limited));
    write('ups', limited);
  }
  function toggleSave(story: Story) {
    const next = saved().some((item) => item.id === story.id)
      ? saved().filter((item) => item.id !== story.id)
      : [{ ...story, children: undefined }, ...saved()];
    setSaved(next);
    write('saved', next);
    if (route().kind === 'profile' && profileTab() === 'saved')
      setProfileItems(next);
  }
  function hideStory(id: number) {
    const next = new Set(hidden());
    next.add(id);
    setHidden(next);
    write('hidden', [...next].slice(-500));
    setUndoable((previous) => new Set([...previous, id]));
    setLastHidden(id);
    clearTimeout(undoTimers.get(id));
    undoTimers.set(
      id,
      setTimeout(() => {
        setUndoable((previous) => {
          const next = new Set(previous);
          next.delete(id);
          return next;
        });
        if (lastHidden() === id) setLastHidden(undefined);
        undoTimers.delete(id);
        queueProgress();
      }, 5000),
    );
  }
  function undoHide(id = lastHidden()) {
    if (id === undefined) return;
    clearTimeout(undoTimers.get(id));
    undoTimers.delete(id);
    const next = new Set(hidden());
    next.delete(id);
    setHidden(next);
    write('hidden', [...next]);
    setUndoable((previous) => {
      const value = new Set(previous);
      value.delete(id);
      return value;
    });
    setLastHidden(undefined);
  }
  function toggleComment(id: number) {
    setCollapsed((previous) => {
      const value = new Set(previous);
      value.has(id) ? value.delete(id) : value.add(id);
      return value;
    });
  }
  function submitComment(text: string) {
    const story = thread();
    if (!story || !text.trim()) return;
    const comment: HNComment = {
      id: Date.now(),
      author: username(),
      created_at_i: Math.floor(Date.now() / 1000),
      text: `<p>${escapeHTML(text.trim())}</p>`,
      children: [],
    };
    const next = [comment, ...(localComments()[story.id] || [])];
    setLocalComments((previous) => ({ ...previous, [story.id]: next }));
    write('local_comments_' + story.id, next);
    write('user_local_comments', [
      { ...comment, story_id: story.id, story_title: story.title },
      ...read<Story[]>('user_local_comments', []),
    ]);
    announce('Comment added locally.');
  }
  function setDensity(value: string) {
    const next = value === 'compact' ? value : 'comfortable';
    setDensitySignal(next);
    writeString('hn_density', next);
  }
  function setUsername(value: string) {
    const next = value.trim() || 'you';
    setUsernameSignal(next);
    write('hn_username', next);
  }
  function dismissShortcuts() {
    setShortcutsDismissed(true);
    writeString('hn_dismiss_shortcuts_chip', 'true');
  }
  function saveBio(value: string) {
    if (!isOwnProfile() || !profile()) return;
    write('user_about_' + profile()!.id, value.trim());
    setProfile((previous) => previous && { ...previous, about: value.trim() });
    announce('Bio updated.');
  }
  function openAccount() {
    (
      document.getElementById('login-dialog') as HTMLDialogElement | null
    )?.showModal();
  }
  function closeAccount() {
    (
      document.getElementById('login-dialog') as HTMLDialogElement | null
    )?.close();
  }
  function toggleHelp(value = !help()) {
    setHelp(value);
    if (value)
      queueMicrotask(() =>
        document.querySelector<HTMLButtonElement>('[data-help-close]')?.focus(),
      );
  }
  function mount() {
    const hash = () => {
      void refresh();
    };
    const intent = (event: Event) => {
      const target =
        event.target instanceof Element
          ? event.target.closest('a[href^="#/item/"]')
          : null;
      const match = target?.getAttribute('href')?.match(/^#\/item\/(\d+)/);
      if (match) prefetchThread(match[1]);
    };
    window.addEventListener('hashchange', hash);
    window.addEventListener('scroll', queueProgress, { passive: true });
    window.addEventListener('resize', queueProgress, { passive: true });
    document.addEventListener('pointerover', intent, { passive: true });
    document.addEventListener('pointerdown', intent, { passive: true });
    document.addEventListener('focusin', intent);
    void refresh();
    return () => {
      disposed = true;
      version++;
      window.removeEventListener('hashchange', hash);
      window.removeEventListener('scroll', queueProgress);
      window.removeEventListener('resize', queueProgress);
      document.removeEventListener('pointerover', intent);
      document.removeEventListener('pointerdown', intent);
      document.removeEventListener('focusin', intent);
      cancelAnimationFrame(scrollFrame);
      if (idleHandle !== undefined && 'cancelIdleCallback' in window)
        cancelIdleCallback(idleHandle);
      undoTimers.forEach(clearTimeout);
    };
  }
  return {
    route,
    activeFeed,
    stories: feedStories,
    feedLoading,
    feedError,
    page,
    hasMore,
    thread,
    threadLoading,
    threadError,
    profile,
    profileItems,
    profileLoading,
    profileError,
    profileMore,
    profileTab,
    isOwnProfile,
    upvotes,
    saved,
    hidden,
    undoable,
    collapsed,
    localComments,
    username,
    density,
    help,
    shortcutsDismissed,
    announcement,
    navigateToFeed,
    loadMoreStories,
    showThreadView,
    showProfileView,
    loadMoreProfileItems,
    switchProfileTab,
    refresh,
    go,
    goBack,
    toggleUp,
    toggleSave,
    hideStory,
    undoHide,
    toggleComment,
    submitComment,
    setDensity,
    setUsername,
    dismissShortcuts,
    saveBio,
    openAccount,
    closeAccount,
    toggleHelp,
    prefetchThread,
    getStory,
    mount,
  };
}
export type AppModel = ReturnType<typeof createAppModel>;
