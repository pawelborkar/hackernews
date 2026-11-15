import { For } from 'solid-js';
import { useApp } from '../context';
import { HELP } from '../keyboard';

export function HelpDialog() {
  const app = useApp();
  return (
    <div
      id="help"
      class="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50"
      classList={{ hidden: !app.help() }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="help-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) app.toggleHelp(false);
      }}
    >
      <div class="w-full max-w-md max-h-[85vh] overflow-y-auto rounded-lg bg-white dark:bg-darksurface text-gray-900 dark:text-gray-100 shadow-xl border border-gray-200 dark:border-gray-800 p-5">
        <div class="flex items-center justify-between mb-3">
          <h2 id="help-title" class="font-bold text-lg">
            Keyboard shortcuts
          </h2>
          <button
            type="button"
            data-help-close
            onClick={() => app.toggleHelp(false)}
            class="text-sm font-semibold text-gray-500 hover:text-hn"
          >
            Close
          </button>
        </div>
        <dl
          id="help-list"
          class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm items-baseline"
        >
          <For each={HELP}>
            {([key, description]) => (
              <>
                <dt>
                  <kbd class="inline-block px-1.5 py-0.5 rounded bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 font-mono text-xs">
                    {key}
                  </kbd>
                </dt>
                <dd class="text-gray-600 dark:text-gray-400">{description}</dd>
              </>
            )}
          </For>
        </dl>
      </div>
    </div>
  );
}
export function AccountDialog() {
  const app = useApp();
  return (
    <dialog
      id="login-dialog"
      class="backdrop:bg-black/60 bg-white dark:bg-darksurface text-gray-900 dark:text-gray-100 rounded-xl p-6 max-w-sm w-full shadow-2xl border border-gray-200 dark:border-gray-800 m-auto"
    >
      <form
        method="dialog"
        onSubmit={(event) => {
          event.preventDefault();
          const name = (
            document.getElementById('login-username') as HTMLInputElement
          ).value;
          app.setUsername(name);
          app.closeAccount();
          if (app.route().kind === 'profile')
            app.go('#/user/' + encodeURIComponent(app.username()));
        }}
      >
        <div class="flex justify-between items-center mb-4 pb-2 border-b border-gray-200 dark:border-gray-800">
          <h2 class="text-lg font-bold">Hacker News Account</h2>
          <button
            type="button"
            onClick={app.closeAccount}
            class="text-gray-500 hover:text-gray-900 dark:hover:text-white p-1 rounded font-bold text-lg"
            aria-label="Close dialog"
          >
            ✕
          </button>
        </div>
        <div class="space-y-4 text-sm">
          <div>
            <label
              for="login-username"
              class="block font-medium mb-1 text-gray-700 dark:text-gray-300"
            >
              Username
            </label>
            <input
              id="login-username"
              type="text"
              value={app.username()}
              class="w-full bg-gray-50 dark:bg-gray-800 border border-gray-300 dark:border-gray-700 rounded p-2 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-hn"
              placeholder="e.g. you or an HN username"
            />
            <p class="text-xs text-gray-500 dark:text-gray-400 mt-1">
              Change your local display name or mirror an existing HN username.
            </p>
          </div>
          <p class="text-xs text-gray-500 dark:text-gray-400">
            Logged in as a local user. Your upvotes, saved stories, density
            preferences, and comments are persisted securely in your browser's
            local storage.
          </p>
        </div>
        <div class="mt-6 flex justify-between items-center">
          <a
            href={`#/user/${encodeURIComponent(app.username())}`}
            id="dialog-profile-link"
            onClick={app.closeAccount}
            class="text-xs font-semibold text-hn hover:underline"
          >
            View profile →
          </a>
          <div class="flex gap-2">
            <button
              type="button"
              onClick={app.closeAccount}
              class="px-3 py-1.5 text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200 text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              class="px-4 py-1.5 bg-hn text-black font-semibold rounded text-sm hover:opacity-90 transition-opacity"
            >
              Save
            </button>
          </div>
        </div>
      </form>
    </dialog>
  );
}
