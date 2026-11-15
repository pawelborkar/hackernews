import { sanitizeHTML } from '../lib/sanitize';
import {
  createEffect,
  createMemo,
  createSignal,
  For,
  onCleanup,
  Show,
} from 'solid-js';
import { useApp } from '../context';
import { domain, safeURL, timeAgo } from '../lib/format';
import type { HNComment, Story } from '../types';
import { Notice, SaveButton, ThreadSkeleton, UpvoteButton } from './Common';
import { CommentIcon } from './Icons';
import { focusItem } from '../keyboard';

function ThreadHeader(props: { story: Story }) {
  const app = useApp();
  const url = () => safeURL(props.story.url);
  const hostname = () => props.story.domain || domain(url());
  return (
    <>
      <div class="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5">
        <div class="pt-0.5">
          <UpvoteButton
            id={props.story.id}
            label={`Upvote story: ${props.story.title}`}
            size={22}
            class="p-1"
          />
        </div>
        <div class="pb-3 border-b border-gray-200 dark:border-gray-800/80">
          <h1 class="text-xl sm:text-2xl font-bold leading-tight text-gray-900 dark:text-gray-100">
            <a
              href={url() || `#/item/${props.story.id}`}
              target={url() ? '_blank' : undefined}
              rel={url() ? 'noopener noreferrer' : undefined}
              class="hover:underline"
            >
              {props.story.title}
            </a>
          </h1>
          <Show when={hostname()}>
            <a
              href={url()}
              target="_blank"
              rel="noopener noreferrer"
              class="inline-block mt-1 text-sm text-gray-500 dark:text-gray-400 hover:underline"
            >
              ({hostname()})
            </a>
          </Show>
        </div>
        <div />
        <div class="text-[15px] text-gray-500 dark:text-gray-400 flex flex-wrap gap-x-4 gap-y-2 items-center">
          <span class="font-medium text-hn dark:text-hn story-points">
            {(props.story.points || 0) +
              (app.upvotes().has(props.story.id) ? 1 : 0)}{' '}
            points
          </span>
          <span>
            by{' '}
            <a
              href={`#/user/${encodeURIComponent(props.story.author || 'anonymous')}`}
              class="hover:underline font-medium text-gray-800 dark:text-gray-200"
            >
              {props.story.author || 'anonymous'}
            </a>
          </span>
          <span>{timeAgo(props.story.created_at_i)}</span>
          <SaveButton story={props.story} large />
          <span id="thread-comment-count" class="flex items-center gap-1.5">
            <CommentIcon class="w-4 h-4" />
            <span>{props.story.num_comments || 0} comments</span>
          </span>
        </div>
      </div>
      <Show when={props.story.text}>
        <div
          class="mt-4 ml-11 text-gray-800 dark:text-gray-200 leading-relaxed text-sm sm:text-base comment-text break-words border-t border-gray-100 dark:border-gray-800/40 pt-4"
          innerHTML={sanitizeHTML(props.story.text)}
        />
      </Show>
    </>
  );
}
function CommentNode(props: {
  comment: HNComment;
  parent?: number;
  root?: boolean;
  index: number;
  positions: Map<number, number>;
  visible: () => number;
}) {
  const app = useApp();
  const folded = () => app.collapsed().has(props.comment.id);
  const toggle = () => app.toggleComment(props.comment.id);
  return (
    <Show
      when={
        (props.positions.get(props.comment.id) ?? Infinity) < props.visible()
      }
    >
      <div
        class="focusable-item text-base text-gray-800 dark:text-gray-200 p-1"
        classList={{
          'mt-6 pt-4 border-t border-gray-200 dark:border-gray-800/60':
            !!props.root && props.index > 0,
          'mt-3 pt-3': !props.root,
        }}
        id={`c${props.comment.id}`}
        data-id={props.comment.id}
        data-root={props.root ? '' : undefined}
      >
        <div
          class="chead flex items-center gap-2 cursor-pointer py-1.5 select-none hover:bg-gray-100 dark:hover:bg-gray-800/50 rounded px-2 -ml-2 transition-colors"
          classList={{ 'opacity-75': folded() }}
          onClick={(event) => {
            if (!(event.target as Element).closest('a,button')) toggle();
          }}
        >
          <UpvoteButton
            id={props.comment.id}
            label={`Upvote comment by ${props.comment.author}`}
            size={12}
            class="p-1 -ml-1"
          />
          <a
            href={`#/user/${encodeURIComponent(props.comment.author)}`}
            class="font-semibold hover:underline text-gray-900 dark:text-gray-100"
          >
            {props.comment.author}
          </a>
          <span class="text-xs text-gray-500">
            {timeAgo(props.comment.created_at_i)}
          </span>
          <Show when={!props.root}>
            <span class="text-xs text-gray-400 dark:text-gray-500 mx-1">|</span>
            <button
              type="button"
              class="parent-btn text-xs text-gray-500 hover:text-hn hover:underline transition-colors"
              data-parent={props.parent}
              aria-label="Jump to parent comment"
              onClick={() =>
                focusItem(document.getElementById(`c${props.parent}`))
              }
            >
              parent
            </button>
          </Show>
          <button
            type="button"
            class="toggle-indicator text-xs text-gray-400 font-mono ml-auto sm:ml-2"
            aria-expanded={!folded()}
            aria-label={folded() ? 'Expand comment' : 'Collapse comment'}
            onClick={toggle}
          >
            {folded() ? '[+]' : '[-]'}
          </button>
        </div>
        <div
          class="comment-body thread-line pl-4 sm:pl-6 ml-[13px] mt-1 space-y-4"
          classList={{ 'collapsed-content': folded() }}
        >
          <div
            class="leading-relaxed space-y-3 pr-2 comment-text break-words"
            innerHTML={sanitizeHTML(props.comment.text)}
          />
          <For each={props.comment.children}>
            {(child, index) => (
              <CommentNode
                comment={child}
                parent={props.comment.id}
                index={index()}
                positions={props.positions}
                visible={props.visible}
              />
            )}
          </For>
        </div>
      </div>
    </Show>
  );
}
function CommentTree(props: { comments: HNComment[] }) {
  const app = useApp();
  const [visible, setVisible] = createSignal(24);
  const positions = createMemo(() => {
    const result = new Map<number, number>();
    const stack = [...props.comments].reverse();
    while (stack.length) {
      const node = stack.pop()!;
      result.set(node.id, result.size);
      for (let i = node.children.length - 1; i >= 0; i--)
        stack.push(node.children[i]);
    }
    return result;
  });
  createEffect(() => {
    const total = positions().size;
    const current = app.route();
    setVisible(24);
    if (current.kind !== 'item') return;
    let frame = 0;
    let rendered = 24;
    let anchored = false;
    const focusAnchor = () => {
      if (anchored || !current.anchor) return;
      const element = document.getElementById(current.anchor);
      if (element) {
        anchored = true;
        focusItem(element);
      }
    };
    queueMicrotask(focusAnchor);
    let timer: ReturnType<typeof setTimeout>;
    const next = () => {
      if (rendered >= total) return;
      frame = requestAnimationFrame(() => {
        timer = setTimeout(() => {
          rendered += 24;
          setVisible(rendered);
          queueMicrotask(focusAnchor);
          next();
        }, 0);
      });
    };
    next();
    onCleanup(() => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    });
  });
  return (
    <For each={props.comments}>
      {(comment, index) => (
        <CommentNode
          comment={comment}
          root
          index={index()}
          positions={positions()}
          visible={visible}
        />
      )}
    </For>
  );
}
export function ThreadView() {
  const app = useApp();
  const [draft, setDraft] = createSignal('');
  const comments = createMemo(() => [
    ...(app.localComments()[app.thread()?.id || 0] || []),
    ...(app.thread()?.children || []),
  ]);
  const pending = () =>
    app.threadLoading() && !app.thread()?.children && comments().length === 0;
  const requestedId = () => {
    const route = app.route();
    return route.kind === 'item' ? route.id : app.thread()?.id;
  };
  const submit = () => {
    if (draft().trim() && app.thread()) {
      app.submitComment(draft());
      setDraft('');
    }
  };
  createEffect(() => {
    requestedId();
    setDraft('');
  });
  return (
    <div
      id="view-thread"
      class="flex flex-col gap-6"
      classList={{ hidden: app.route().kind !== 'item' }}
    >
      <div
        id="thread-story-header"
        data-id={requestedId()}
        class="bg-white dark:bg-darksurface rounded-lg p-4 sm:p-6 shadow-sm border border-gray-200 dark:border-gray-800"
      >
        <Show
          when={app.thread()}
          fallback={
            <Show when={app.threadLoading()} fallback="Discussion unavailable">
              <ThreadSkeleton />
            </Show>
          }
        >
          {(story) => <ThreadHeader story={story()} />}
        </Show>
      </div>
      <div class="bg-white dark:bg-darksurface rounded-lg p-4 sm:p-6 shadow-sm border border-gray-200 dark:border-gray-800 -mt-2">
        <label
          for="new-comment-text"
          class="block text-sm font-semibold text-gray-800 dark:text-gray-200 mb-2"
        >
          Leave a comment
        </label>
        <div class="ml-0 sm:ml-11">
          <textarea
            id="new-comment-text"
            name="comment"
            class="w-full sm:w-3/4 bg-gray-50 dark:bg-gray-800 border border-gray-300 dark:border-gray-700 rounded p-3 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-hn focus:border-transparent transition-all"
            rows={4}
            placeholder="Add a comment..."
            value={draft()}
            onInput={(event) => setDraft(event.currentTarget.value)}
          />
          <div class="mt-2">
            <button
              id="btn-add-comment"
              type="button"
              disabled={!app.thread()}
              class="bg-gray-800 dark:bg-gray-200 hover:bg-hn dark:hover:bg-hn text-white dark:text-black font-semibold py-1.5 px-4 rounded transition-colors text-sm"
              onClick={submit}
            >
              Add Comment
            </button>
          </div>
        </div>
      </div>
      <div id="comment-tree" class="space-y-4" aria-busy={app.threadLoading()}>
        <Show
          when={pending()}
          fallback={
            <Show
              when={comments().length}
              fallback={
                <Show when={app.thread()?.children && !app.threadError()}>
                  <div class="py-12 text-center text-gray-500">
                    No comments yet.
                  </div>
                </Show>
              }
            >
              <CommentTree comments={comments()} />
            </Show>
          }
        >
          <div class="space-y-6 animate-pulse opacity-75">
            <div class="h-16 bg-gray-200 dark:bg-gray-800 rounded" />
            <div class="h-20 bg-gray-200 dark:bg-gray-800 rounded ml-4" />
          </div>
        </Show>
      </div>
      <Notice
        message={app.threadError()}
        retry={() => {
          void app.refresh(true);
        }}
      />
    </div>
  );
}

export default ThreadView;
