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
