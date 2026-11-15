import { sanitizeHTML } from '../lib/sanitize';
import { createSignal, For, Show } from 'solid-js';
import { useApp } from '../context';
import { timeAgo } from '../lib/format';
import type { ProfileTab, Story, UserProfile } from '../types';
import { Notice, ThreadSkeleton } from './Common';
import { ExternalIcon } from './Icons';
import { StoryCard } from './StoryCard';

function ProfileCard(props: { user: UserProfile }) {
  const app = useApp();
  const [editing, setEditing] = createSignal(false);
  const [bio, setBio] = createSignal('');
  const karma = () => Number(props.user.karma || 0).toLocaleString();
  const edit = () => {
    setBio(props.user.about);
    setEditing(true);
    queueMicrotask(() => document.getElementById('profile-bio-input')?.focus());
  };
  const save = () => {
    app.saveBio(bio());
    setEditing(false);
  };
  return (
    <>
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-gray-100 dark:border-gray-800">
        <div class="flex items-center gap-4">
          <div class="w-14 h-14 rounded-full bg-gradient-to-tr from-hn to-amber-500 flex items-center justify-center text-white font-bold text-xl shadow-md flex-shrink-0 select-none">
            {(props.user.id.slice(0, 2) || 'HN').toUpperCase()}
          </div>
          <div>
            <div class="flex items-center gap-2 flex-wrap">
              <h1 class="text-2xl font-bold text-gray-900 dark:text-gray-100 leading-none">
                {props.user.id}
              </h1>
              <Show when={app.isOwnProfile()}>
                <span class="bg-hn/15 text-hn border border-hn/30 text-xs px-2 py-0.5 rounded-full font-semibold">
                  You (Local)
                </span>
              </Show>
            </div>
            <div class="text-sm text-gray-500 dark:text-gray-400 flex items-center gap-3 mt-1.5 flex-wrap">
              <span class="flex items-center gap-1 font-medium text-hn dark:text-hn">
                <svg class="w-4 h-4 text-hn fill-current" viewBox="0 0 24 24">
                  <polygon points="12,2 15.09,8.26 22,9.27 17,14.14 18.18,21.02 12,17.77 5.82,21.02 7,14.14 2,9.27 8.91,8.26" />
                </svg>
                {karma()} karma
              </span>
              <Show when={props.user.created}>
                <span class="text-gray-300 dark:text-gray-700">•</span>
                <span
                  title={`Joined ${new Date((props.user.created || 0) * 1000).toLocaleDateString()}`}
                >
                  Joined {timeAgo(props.user.created)}
                </span>
              </Show>
            </div>
          </div>
        </div>
        <div class="flex items-center gap-2 self-start sm:self-center">
          <a
            href={`https://news.ycombinator.com/user?id=${encodeURIComponent(props.user.id)}`}
            target="_blank"
            rel="noopener noreferrer"
            class="text-xs text-gray-600 hover:text-hn dark:text-gray-400 dark:hover:text-hn border border-gray-200 dark:border-gray-700 hover:border-hn rounded-lg px-3 py-1.5 transition-colors flex items-center gap-1 font-medium"
            title="View official Hacker News profile"
          >
            <span>HN Profile</span>
            <ExternalIcon />
          </a>
          <Show when={app.isOwnProfile()}>
            <button
              type="button"
              onClick={app.openAccount}
              class="text-xs bg-gray-100 hover:bg-gray-200 dark:bg-gray-800 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-1.5 transition-colors font-medium"
            >
              Account
            </button>
          </Show>
        </div>
      </div>
      <div class="mt-4">
        <div class="flex items-center justify-between mb-1.5">
          <h2 class="text-xs uppercase tracking-wider font-semibold text-gray-400 dark:text-gray-500">
            About
          </h2>
          <Show when={app.isOwnProfile() && !editing()}>
            <button
              type="button"
              id="btn-toggle-edit-bio"
              onClick={edit}
              class="text-xs text-hn hover:underline font-medium cursor-pointer"
            >
              Edit bio
            </button>
          </Show>
        </div>
        <div
          id="profile-bio-display"
          class="comment-text text-sm sm:text-base text-gray-700 dark:text-gray-300 leading-relaxed break-words"
          classList={{ hidden: editing() }}
          innerHTML={
            props.user.about
              ? sanitizeHTML(props.user.about)
              : '<p class="text-gray-400 dark:text-gray-500 italic text-sm">No bio provided.</p>'
          }
        />
        <Show when={app.isOwnProfile()}>
          <div
            id="profile-bio-editor"
            class="mt-2"
            classList={{ hidden: !editing() }}
          >
            <textarea
              id="profile-bio-input"
              rows={4}
              value={bio()}
              onInput={(event) => setBio(event.currentTarget.value)}
              class="w-full bg-gray-50 dark:bg-gray-800 border border-gray-300 dark:border-gray-700 rounded p-2.5 text-sm text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-hn transition-all"
              placeholder="Tell the Hacker News community about yourself..."
            />
            <div class="mt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditing(false)}
                class="px-3 py-1 text-sm text-gray-600 dark:text-gray-400 hover:text-gray-900"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={save}
                class="px-3.5 py-1 bg-hn text-black font-semibold rounded text-sm hover:opacity-90 transition-opacity"
              >
                Save Bio
              </button>
            </div>
          </div>
        </Show>
      </div>
      <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-5 pt-4 border-t border-gray-100 dark:border-gray-800 text-center">
        <For each={['Karma', 'Submissions', 'Saved', 'Upvoted']}>
          {(label, index) => (
            <div class="bg-gray-50 dark:bg-gray-800/40 rounded-lg p-2.5 border border-gray-100 dark:border-gray-800/80">
              <div class="text-lg font-bold text-gray-900 dark:text-gray-100">
                {
                  [
                    karma(),
                    props.user.submittedCount === null
                      ? '—'
                      : Number(props.user.submittedCount).toLocaleString(),
                    app.isOwnProfile() ? app.saved().length : '—',
                    app.isOwnProfile() ? app.upvotes().size : '—',
                  ][index()]
                }
              </div>
              <div class="text-xs text-gray-500 uppercase tracking-wide font-medium mt-0.5">
                {label}
              </div>
            </div>
          )}
        </For>
      </div>
    </>
  );
}
function ProfileComment(props: { comment: Story }) {
  const comment = () => props.comment;
  const storyId = () => comment().story_id || comment().parent || comment().id;
  return (
    <div
      class="focusable-item bg-white dark:bg-darksurface p-3 sm:p-4 rounded-lg border border-gray-200 dark:border-gray-800 text-sm flex flex-col gap-2 transition-all"
      data-id={comment().id}
      data-story-id={storyId()}
    >
      <div class="flex items-center justify-between text-xs text-gray-500 dark:text-gray-400 border-b border-gray-100 dark:border-gray-800/60 pb-2">
        <div class="flex items-center gap-1.5 flex-wrap min-w-0">
          <span>on:</span>
          <a
            href={`#/item/${storyId()}`}
            class="story-link font-medium text-gray-900 dark:text-gray-100 hover:text-hn dark:hover:text-hn hover:underline truncate max-w-xs sm:max-w-md"
          >
            {comment().story_title || 'HN Discussion'}
          </a>
        </div>
        <div class="flex items-center gap-2 flex-shrink-0">
          <span>{timeAgo(comment().created_at_i)}</span>
          <Show when={comment().parent_id}>
            <span>•</span>
            <a
              href={`#/item/${storyId()}#c${comment().parent_id}`}
              class="hover:underline hover:text-hn"
            >
              parent
            </a>
          </Show>
          <span>•</span>
          <a
            href={`#/item/${storyId()}#c${comment().id}`}
            class="hover:underline hover:text-hn"
          >
            context
          </a>
        </div>
      </div>
      <div
        class="comment-text text-gray-800 dark:text-gray-200 leading-relaxed break-words pt-1"
        innerHTML={sanitizeHTML(comment().text || comment().comment_text)}
      />
    </div>
  );
}
export function ProfileView() {
  const app = useApp();
  const tabs: ProfileTab[] = ['submissions', 'comments', 'saved', 'upvoted'];
  const items = () =>
    app.profileTab() === 'saved' ? app.saved() : app.profileItems();
  return (
    <div
      id="view-profile"
      class="flex flex-col gap-6"
      classList={{ hidden: app.route().kind !== 'profile' }}
    >
      <div
        id="profile-card"
        class="bg-white dark:bg-darksurface rounded-lg p-5 sm:p-6 shadow-sm border border-gray-200 dark:border-gray-800"
      >
        <Show
          when={app.profile()}
          fallback={
            <Show when={app.profileLoading()} fallback="Profile unavailable">
              <ThreadSkeleton />
            </Show>
          }
        >
          {(user) => <ProfileCard user={user()} />}
        </Show>
      </div>
      <div
        class="border-b border-gray-200 dark:border-gray-800 flex items-center gap-1 sm:gap-2 text-sm font-semibold overflow-x-auto pb-px"
        role="tablist"
        aria-label="User Activity Tabs"
      >
        <For each={tabs}>
          {(tab) => (
            <button
              type="button"
              id={`tab-btn-${tab}`}
              onClick={() => app.switchProfileTab(tab)}
              role="tab"
              aria-selected={app.profileTab() === tab}
              aria-controls="profile-tabpanel"
              class={`profile-tab py-2 px-3 sm:px-4 transition-all cursor-pointer ${app.profileTab() === tab ? 'text-hn border-b-2 border-hn font-bold' : 'text-gray-500 hover:text-gray-900 dark:hover:text-gray-200 border-b-2 border-transparent'}`}
              classList={{
                hidden:
                  !app.isOwnProfile() && (tab === 'saved' || tab === 'upvoted'),
              }}
            >
              {tab[0].toUpperCase() + tab.slice(1)}
            </button>
          )}
        </For>
      </div>
      <div
        id="profile-tabpanel"
        role="tabpanel"
        aria-labelledby={`tab-btn-${app.profileTab()}`}
        class="flex flex-col gap-2"
      >
        <div
          id="profile-items"
          class="flex flex-col gap-1"
          aria-busy={app.profileLoading()}
        >
          <Show
            when={items().length}
            fallback={
              <Show
                when={app.profileLoading()}
                fallback={
                  <Show when={!app.profileError()}>
                    <div class="py-12 text-center text-gray-500">
                      {app.profileTab() === 'comments'
                        ? 'No comments found.'
                        : app.profileTab() === 'upvoted'
                          ? 'No upvoted stories yet.'
                          : 'No stories found.'}
                    </div>
                  </Show>
                }
              >
                <div class="py-12 text-center text-gray-400 animate-pulse">
                  Loading {app.profileTab()}...
                </div>
              </Show>
            }
          >
            <For each={items()}>
              {(item, index) => (
                <Show
                  when={app.profileTab() === 'comments'}
                  fallback={
                    <StoryCard story={item} rank={index() + 1} profile />
                  }
                >
                  <ProfileComment comment={item} />
                </Show>
              )}
            </For>
          </Show>
        </div>
        <div
          id="profile-more-container"
          class="pl-8 py-4 mt-2 text-gray-700 dark:text-gray-300 font-medium"
          classList={{ hidden: !app.profileMore() }}
        >
          <button
            id="btn-profile-more"
            type="button"
            disabled={app.profileLoading()}
            onClick={() => {
              void app.loadMoreProfileItems();
            }}
            class="hover:text-hn transition-colors flex items-center gap-2 font-medium"
            aria-label="Load more items"
          >
            <span>{app.profileLoading() ? 'Loading...' : 'More...'}</span>
          </button>
        </div>
      </div>
      <Notice
        message={app.profileError()}
        retry={
          app.profileError().includes('Try More')
            ? undefined
            : () => {
                void app.refresh(true);
              }
        }
      />
    </div>
  );
}

export default ProfileView;
