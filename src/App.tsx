import {
  createEffect,
  lazy,
  onCleanup,
  onMount,
  Show,
  Suspense,
} from 'solid-js';
import { AppContext } from './context';
import { createAppModel } from './model';
import { installKeyboard } from './keyboard';
import { Header } from './components/Header';
import { FeedView } from './components/FeedView';
import { AccountDialog, HelpDialog } from './components/Dialogs';
import type { Feed } from './types';

declare global {
  interface Window {
    HNApp?: {
      navigateToFeed: (feed: Feed, page?: number) => Promise<void>;
      loadMoreStories: () => Promise<void>;
      openThread: (id: number) => void;
      openProfile: (username?: string) => void;
      goBack: () => void;
      setDensity: (value: string) => void;
      toggleShortcutsModal: (value?: boolean) => void;
      openLoginModal: () => void;
      closeLoginModal: () => void;
    };
  }
}
const ThreadView = lazy(() => import('./components/ThreadView'));
const ProfileView = lazy(() => import('./components/ProfileView'));

export default function App() {
  const app = createAppModel();
  createEffect(() => document.body.setAttribute('data-density', app.density()));
  onMount(() => {
    const dispose = app.mount();
    const disposeKeyboard = installKeyboard(app);
    const bridge = {
      navigateToFeed: app.navigateToFeed,
      loadMoreStories: app.loadMoreStories,
      openThread: (id: number) => app.go('#/item/' + id),
      openProfile: (name = app.username()) =>
        app.go('#/user/' + encodeURIComponent(name)),
      goBack: app.goBack,
      setDensity: app.setDensity,
      toggleShortcutsModal: app.toggleHelp,
      openLoginModal: app.openAccount,
      closeLoginModal: app.closeAccount,
    };
    window.HNApp = bridge;
    onCleanup(() => {
      dispose();
      disposeKeyboard();
      if (window.HNApp === bridge) delete window.HNApp;
    });
  });
  return (
    <AppContext.Provider value={app}>
      <a href="#app" class="skip-link visually-hidden">
        Skip to main content
      </a>
      <div
        id="a11y-announcer"
        class="visually-hidden"
        aria-live="polite"
        aria-atomic="true"
      >
        {app.announcement()}
      </div>
      <Header />
      <main
        id="app"
        class="flex-grow w-full max-w-5xl mx-auto p-2 sm:p-4 pb-20"
      >
        <FeedView />
        <Suspense
          fallback={
            <div class="py-12 text-center text-gray-500" role="status">
              Loading...
            </div>
          }
        >
          <Show when={app.route().kind === 'item'}>
            <ThreadView />
          </Show>
          <Show when={app.route().kind === 'profile'}>
            <ProfileView />
          </Show>
        </Suspense>
        <button
          id="floating-back"
          type="button"
          class="fixed bottom-6 right-6 md:bottom-10 md:right-10 bg-gray-900 dark:bg-gray-100 text-white dark:text-black rounded-full p-3.5 shadow-xl hover:bg-hn dark:hover:bg-hn hover:scale-105 active:scale-95 transition-all z-50 group"
          classList={{ hidden: app.route().kind === 'feed' }}
          aria-label="Go Back"
          onClick={app.goBack}
        >
          <svg
            class="w-6 h-6 transform group-hover:-translate-x-1 transition-transform"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              stroke-width="2.5"
              d="M10 19l-7-7m0 0l7-7m-7 7h18"
            />
          </svg>
        </button>
      </main>
      <HelpDialog />
      <AccountDialog />
    </AppContext.Provider>
  );
}
