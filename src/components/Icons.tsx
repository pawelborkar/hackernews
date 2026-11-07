export function CommentIcon(props: { class?: string }) {
  return (
    <svg
      class={props.class || 'w-3.5 h-3.5'}
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
    >
      <path
        stroke-linecap="round"
        stroke-linejoin="round"
        stroke-width="2"
        d="M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"
      />
    </svg>
  );
}
export function BookmarkIcon(props: { class?: string }) {
  return (
    <svg
      class={props.class || 'w-3.5 h-3.5 save-icon'}
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
      viewBox="0 0 24 24"
    >
      <path
        stroke-linecap="round"
        stroke-linejoin="round"
        d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z"
      />
    </svg>
  );
}
export function ArrowIcon(props: { size: number; class?: string }) {
  return (
    <svg
      width={props.size}
      height={props.size}
      viewBox="0 0 24 24"
      class={props.class || 'upvote-icon'}
    >
      <polygon points="12,3 22,20 2,20" stroke-linejoin="round" />
    </svg>
  );
}
export function ExternalIcon(props: { class?: string }) {
  return (
    <svg
      class={props.class || 'w-3 h-3'}
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
    >
      <path
        stroke-linecap="round"
        stroke-linejoin="round"
        stroke-width="2"
        d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"
      />
    </svg>
  );
}
