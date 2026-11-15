import { Show } from 'solid-js';
import { useApp } from '../context';
import { domain, plainText, safeURL, timeAgo } from '../lib/format';
import type { Story } from '../types';
import { SaveButton, UpvoteButton } from './Common';
import { CommentIcon } from './Icons';

export function StoryCard(props: {
  story: Story;
  rank: number;
  profile?: boolean;
}) {
  const app = useApp();
  const story = () => props.story;
  const url = () => safeURL(story().url);
  const hostname = () => story().domain || domain(url());
  const isHidden = () => !props.profile && app.hidden().has(story().id);
  const undoable = () => app.undoable().has(story().id);
  const titleHref = () =>
    url() ||
    `#/item/${story().type === 'comment' && story().parent ? story().parent : story().id}`;
  const hide = () => {
    app.hideStory(story().id);
    queueMicrotask(() =>
      document
        .querySelector<HTMLButtonElement>(
          `article[data-id="${story().id}"] .undo-btn`,
        )
        ?.focus(),
    );
  };
  return (
    <Show when={!isHidden() || undoable()}>
      <article
        class="focusable-item flex items-start gap-2 py-2 group transition-all duration-200"
        data-id={story().id}
        data-rank={props.rank}
      >
        <div
          class="story-content flex items-start gap-2 w-full"
          classList={{ hidden: isHidden() }}
        >
          <div class="text-gray-500 dark:text-gray-400 font-medium min-w-[1.5rem] text-right mt-0.5">
            {props.rank}.
          </div>
          <UpvoteButton
            id={story().id}
            label={`Upvote story: ${story().title}`}
            class="p-1.5 -ml-1"
          />
          <div class="flex-1 min-w-0 flex flex-col justify-between">
            <div class="flex justify-between items-start gap-3 w-full">
              <div>
                {' '}
                <h2 class="text-lg font-semibold leading-snug inline">
                  {' '}
                  <a
                    href={titleHref()}
                    target={url() ? '_blank' : undefined}
                    rel={url() ? 'noopener noreferrer' : undefined}
                    class="story-link text-gray-900 dark:text-gray-100 hover:underline decoration-gray-300 dark:decoration-gray-600 underline-offset-2"
                  >
                    {story().title}
                  </a>{' '}
                </h2>{' '}
                <Show when={hostname()}>
                  <a
                    href={url()}
                    target="_blank"
                    rel="noopener noreferrer"
                    class="inline-block ml-1 text-sm text-gray-500 dark:text-gray-400 hover:underline truncate align-bottom"
                  >
                    ({hostname()})
                  </a>
                </Show>
              </div>
              <Show when={!props.profile && app.activeFeed() !== 'saved'}>
                <button
                  type="button"
                  class="hide-btn flex-shrink-0 text-gray-500 bg-gray-100 hover:bg-gray-200 hover:text-gray-900 border border-gray-200 dark:bg-gray-800/50 dark:hover:bg-gray-700 dark:border-gray-700 dark:text-gray-400 dark:hover:text-gray-100 transition-colors text-xs font-medium px-2.5 py-1 rounded shadow-sm mt-0.5"
                  aria-label={`Hide story: ${story().title}`}
                  title="Hide Story"
                  onClick={hide}
                >
                  hide
                </button>
              </Show>
            </div>
            <Show when={!props.profile && story().text}>
              <div
                class="mt-1 text-sm text-gray-600 dark:text-gray-400 break-words"
                style={{
                  display: '-webkit-box',
                  '-webkit-line-clamp': 2,
                  '-webkit-box-orient': 'vertical',
                  overflow: 'hidden',
                }}
              >
                {plainText(story().text)}
              </div>
            </Show>
            <div class="flex justify-between items-center w-full mt-1 sm:mt-0.5">
              <div class="text-sm text-gray-500 dark:text-gray-400 flex flex-wrap gap-x-2 gap-y-1 items-center">
                <span class="font-medium text-hn dark:text-hn story-points">
                  {(story().points || 0) +
                    (app.upvotes().has(story().id) ? 1 : 0)}{' '}
                  points
                </span>
                <span class="hidden sm:inline px-1 text-gray-300 dark:text-gray-700">
                  |
                </span>
                <a href={`#/item/${story().id}`} class="hover:underline">
                  {timeAgo(story().created_at_i)}
                </a>
                <span class="hidden sm:inline px-1 text-gray-300 dark:text-gray-700">
                  |
                </span>
                <SaveButton story={story()} />
                <span class="hidden sm:inline px-1 text-gray-300 dark:text-gray-700">
                  |
                </span>
                <a
                  href={`#/item/${story().id}`}
                  class="hover:underline font-medium text-gray-700 dark:text-gray-300 flex items-center gap-1"
                  aria-label={`${story().num_comments} comments on ${story().title}`}
                >
                  <CommentIcon />
                  {story().num_comments} comments
                </a>
              </div>
              <span class="text-gray-500 dark:text-gray-400 text-sm flex-shrink-0 ml-2">
                by{' '}
                <a
                  href={`#/user/${encodeURIComponent(story().author || 'anonymous')}`}
                  class="hover:underline font-medium text-gray-700 dark:text-gray-300"
                >
                  {story().author || 'anonymous'}
                </a>
              </span>
            </div>
          </div>
        </div>
        <Show when={isHidden() && undoable()}>
          <div
            class="undo-banner py-3 px-4 text-sm text-gray-600 dark:text-gray-400 bg-gray-100 dark:bg-gray-800/50 rounded-md flex justify-between items-center w-full animate-pulse border border-gray-200 dark:border-gray-700"
            role="status"
          >
            <span>Story hidden from feed.</span>
            <button
              type="button"
              class="undo-btn font-bold text-hn hover:underline px-2 py-1"
              onClick={() => app.undoHide(story().id)}
            >
              Undo
            </button>
          </div>
        </Show>
      </article>
    </Show>
  );
}
