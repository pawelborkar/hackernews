import { For, Show } from 'solid-js';
import { useApp } from '../context';
import type { Story } from '../types';
import { ArrowIcon, BookmarkIcon } from './Icons';

export function UpvoteButton(props: {
  id: number;
  label: string;
  size?: number;
  class?: string;
}) {
  const app = useApp();
  return (
    <button
      type="button"
      class={`upvote-btn text-gray-400 hover:text-hn cursor-pointer ${props.class || ''}`}
      classList={{
        'text-hn': app.upvotes().has(props.id),
        upvoted: app.upvotes().has(props.id),
      }}
      aria-label={props.label}
      aria-pressed={app.upvotes().has(props.id)}
      onClick={() => app.toggleUp(props.id)}
    >
      <ArrowIcon size={props.size || 14} />
    </button>
  );
}
export function SaveButton(props: { story: Story; large?: boolean }) {
  const app = useApp();
  const saved = () => app.saved().some((story) => story.id === props.story.id);
  return (
    <button
      type="button"
      class={`save-btn hover:underline flex items-center ${props.large ? 'gap-1.5 transition-colors' : 'gap-1'}`}
      classList={{ 'text-hn': saved(), saved: saved() }}
      aria-label={saved() ? 'Remove from saved' : 'Save story'}
      aria-pressed={saved()}
      onClick={() => app.toggleSave(props.story)}
    >
      <BookmarkIcon
        class={props.large ? 'w-4 h-4 save-icon' : 'w-3.5 h-3.5 save-icon'}
      />
      <span>{saved() ? 'saved' : 'save'}</span>
    </button>
  );
}
export function Notice(props: { message: string; retry?: () => void }) {
  return (
    <Show when={props.message}>
      <div
        data-fetch-notice=""
        class="py-4 text-sm text-gray-500"
        role="status"
      >
        {props.message}{' '}
        <Show when={props.retry}>
          <button
            type="button"
            class="text-hn hover:underline font-semibold"
            onClick={() => props.retry?.()}
          >
            Retry
          </button>
        </Show>
      </div>
    </Show>
  );
}
export function FeedSkeleton() {
  return (
    <For each={Array.from({ length: 6 })}>
      {() => (
        <div class="flex items-start gap-2 py-3 animate-pulse opacity-70">
          <div class="w-5 h-4 bg-gray-200 dark:bg-gray-800 rounded mt-0.5" />
          <div class="flex-1 space-y-2">
            <div class="h-5 bg-gray-200 dark:bg-gray-800 rounded w-4/5" />
            <div class="h-3.5 bg-gray-200 dark:bg-gray-800 rounded w-2/5" />
          </div>
        </div>
      )}
    </For>
  );
}
export function ThreadSkeleton() {
  return (
    <div class="animate-pulse h-7 bg-gray-200 dark:bg-gray-800 rounded w-3/4" />
  );
}
