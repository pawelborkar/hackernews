import { For, Show } from 'solid-js';
import { useApp } from '../context';
import { FeedSkeleton, Notice } from './Common';
import { BookmarkIcon } from './Icons';
import { StoryCard } from './StoryCard';

export function FeedView() {
  const app = useApp();
  const retry = () => {
    void app.refresh(true);
  };
  return (
    <div
      id="view-feed"
      class="flex flex-col gap-1"
      classList={{ hidden: app.route().kind !== 'feed' }}
    >
      <div
        id="feed-items"
        class="flex flex-col gap-1"
        aria-busy={app.feedLoading()}
      >
        <Show
          when={app.stories().length > 0}
          fallback={
            <Show
              when={app.feedLoading()}
              fallback={
                <Show when={!app.feedError()}>
                  <Show
                    when={app.activeFeed() === 'saved'}
                    fallback={
                      <div class="py-12 text-center text-gray-500">
                        No stories found.
                      </div>
                    }
                  >
                    <div class="py-16 text-center text-gray-500 dark:text-gray-400">
                      <BookmarkIcon class="w-12 h-12 mx-auto mb-3 text-gray-400 opacity-60" />
                      <h3 class="text-base font-semibold text-gray-800 dark:text-gray-200">
                        No saved stories yet
                      </h3>
                      <p class="text-sm mt-1">
                        Click the "save" button under any story to bookmark it
                        here.
                      </p>
                    </div>
                  </Show>
                </Show>
              }
            >
              <FeedSkeleton />
            </Show>
          }
        >
          <For each={app.stories()}>
            {(story, index) => <StoryCard story={story} rank={index() + 1} />}
          </For>
        </Show>
      </div>
      <div
        id="more-container"
        class="pl-8 py-4 mt-4 text-gray-700 dark:text-gray-300 font-medium"
        classList={{ hidden: !app.hasMore() || app.activeFeed() === 'saved' }}
      >
        <button
          id="btn-more"
          type="button"
          class="hover:text-hn transition-colors flex items-center gap-2 font-medium"
          aria-label="Load more stories"
          disabled={app.feedLoading()}
          onClick={() => {
            void app.loadMoreStories();
          }}
        >
          <span>{app.feedLoading() ? 'Loading...' : 'More...'}</span>
        </button>
      </div>
      <Notice
        message={app.feedError()}
        retry={app.feedError().includes('Try More') ? undefined : retry}
      />
    </div>
  );
}
