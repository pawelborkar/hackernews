import { useApp } from '../context';

export function Header() {
  const app = useApp();
  return (
    <header class="sticky top-0 z-50 bg-hn text-black shadow-md">
      <div class="max-w-5xl mx-auto px-4 py-1 flex items-center justify-between">
        <div class="flex items-center gap-3">
          <button
            onClick={() => app.go('#/top')}
            class="flex items-center justify-center w-6 h-6 border-2 border-black font-bold text-black hover:bg-black hover:text-hn transition-colors flex-shrink-0"
            aria-label="Hacker News Home"
          >
            Y
          </button>
          <nav
            class="hidden md:flex items-center gap-4 text-sm font-semibold text-black/80"
            aria-label="Primary Navigation"
          >
            <a
              href="#/top"
              class="hn-nav-link hover:text-white transition-colors"
              data-tab="top"
              classList={{
                'text-black': app.activeFeed() === 'top',
                'font-bold': app.activeFeed() === 'top',
                'text-black/80': app.activeFeed() !== 'top',
              }}
              aria-current={app.activeFeed() === 'top' ? 'page' : undefined}
            >
              Hacker News
            </a>
            <a
              href="#/new"
              class="hn-nav-link hover:text-white transition-colors"
              data-tab="new"
              classList={{
                'text-black': app.activeFeed() === 'new',
                'font-bold': app.activeFeed() === 'new',
                'text-black/80': app.activeFeed() !== 'new',
              }}
              aria-current={app.activeFeed() === 'new' ? 'page' : undefined}
            >
              new
            </a>
            <a
              href="#/past"
              class="hn-nav-link hover:text-white transition-colors"
              data-tab="past"
              classList={{
                'text-black': app.activeFeed() === 'past',
                'font-bold': app.activeFeed() === 'past',
                'text-black/80': app.activeFeed() !== 'past',
              }}
              aria-current={app.activeFeed() === 'past' ? 'page' : undefined}
            >
              past
            </a>
            <a
              href="#/comments"
              class="hn-nav-link hover:text-white transition-colors"
              data-tab="comments"
              classList={{
                'text-black': app.activeFeed() === 'comments',
                'font-bold': app.activeFeed() === 'comments',
                'text-black/80': app.activeFeed() !== 'comments',
              }}
              aria-current={
                app.activeFeed() === 'comments' ? 'page' : undefined
              }
            >
              comments
            </a>
            <a
              href="#/ask"
              class="hn-nav-link hover:text-white transition-colors"
              data-tab="ask"
              classList={{
                'text-black': app.activeFeed() === 'ask',
                'font-bold': app.activeFeed() === 'ask',
                'text-black/80': app.activeFeed() !== 'ask',
              }}
              aria-current={app.activeFeed() === 'ask' ? 'page' : undefined}
            >
              ask
            </a>
            <a
              href="#/show"
              class="hn-nav-link hover:text-white transition-colors"
              data-tab="show"
              classList={{
                'text-black': app.activeFeed() === 'show',
                'font-bold': app.activeFeed() === 'show',
                'text-black/80': app.activeFeed() !== 'show',
              }}
              aria-current={app.activeFeed() === 'show' ? 'page' : undefined}
            >
              show
            </a>
          </nav>
          <a
            href="#/top"
            class="md:hidden font-bold cursor-pointer text-black hover:opacity-80 transition-opacity"
          >
            Hacker News
          </a>
        </div>

        <div class="flex items-center gap-4">
          <a
            href="#/saved"
            id="nav-saved"
            class="hidden md:flex items-center gap-1 text-sm font-semibold hover:text-white transition-colors"
            data-tab="saved"
            aria-label="Saved Stories"
            classList={{
              'text-black': app.activeFeed() === 'saved',
              'font-bold': app.activeFeed() === 'saved',
              'text-black/80': app.activeFeed() !== 'saved',
            }}
            aria-current={app.activeFeed() === 'saved' ? 'page' : undefined}
          >
            <svg
              class="w-4 h-4"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                stroke-width="2"
                d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z"
              ></path>
            </svg>
            saved
          </a>

          <div
            class="hidden md:flex items-center bg-black/10 rounded-full p-0.5 text-xs font-semibold"
            aria-label="Layout Density"
          >
            <button
              onClick={() => app.setDensity('compact')}
              id="btn-compact"
              class="density-btn p-1.5 rounded-full hover:text-black transition-all"
              title="Compact Layout"
              aria-label="Compact Layout"
              aria-pressed={app.density() === 'compact'}
              classList={{
                'bg-white': app.density() === 'compact',
                'text-black': app.density() === 'compact',
                'shadow-sm': app.density() === 'compact',
                'text-black/70': app.density() !== 'compact',
              }}
            >
              <svg
                class="w-4 h-4"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  stroke-width="2"
                  d="M4 6h16M4 10h16M4 14h16M4 18h16"
                ></path>
              </svg>
            </button>
            <button
              onClick={() => app.setDensity('comfortable')}
              id="btn-comfortable"
              class="density-btn p-1.5 rounded-full hover:text-black transition-all"
              title="Comfortable Layout"
              aria-label="Comfortable Layout"
              aria-pressed={app.density() === 'comfortable'}
              classList={{
                'bg-white': app.density() === 'comfortable',
                'text-black': app.density() === 'comfortable',
                'shadow-sm': app.density() === 'comfortable',
                'text-black/70': app.density() !== 'comfortable',
              }}
            >
              <svg
                class="w-4 h-4"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  stroke-width="2"
                  d="M4 7h16M4 12h16M4 17h16"
                ></path>
              </svg>
            </button>
          </div>

          <div class="text-sm font-semibold text-black/80 flex items-center gap-3">
            <div
              id="shortcuts-chip"
              class="hidden lg:inline-block align-middle"
              classList={{ '!hidden': app.shortcutsDismissed() }}
            >
              <div class="flex items-center gap-1.5 text-xs bg-black/10 hover:bg-black/15 pl-2.5 pr-1 py-0.5 rounded-full text-black font-medium transition-all group">
                <button
                  type="button"
                  onClick={() => app.toggleHelp(true)}
                  class="hover:underline flex items-center cursor-pointer text-left focus:outline-none"
                  title="View Keyboard Shortcuts"
                >
                  <span>Press 'j' / 'k' to navigate, '?' for all keys</span>
                </button>
                <button
                  type="button"
                  onClick={() => app.dismissShortcuts()}
                  class="p-0.5 text-black/60 hover:text-black hover:bg-black/15 rounded-full transition-colors flex items-center justify-center cursor-pointer focus:outline-none"
                  aria-label="Dismiss keyboard shortcuts tip"
                  title="Dismiss"
                >
                  <svg
                    class="w-3.5 h-3.5"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      stroke-width="2.5"
                      d="M6 18L18 6M6 6l12 12"
                    ></path>
                  </svg>
                </button>
              </div>
            </div>
            <button
              type="button"
              onClick={app.openAccount}
              class="hover:text-white transition-colors ml-2 font-semibold"
            >
              login
            </button>
          </div>
        </div>
      </div>

      <div
        class="md:hidden flex items-center gap-3 px-4 py-1.5 text-xs font-semibold overflow-x-auto border-t border-black/10 text-black/80"
        aria-label="Mobile Navigation"
      >
        <a
          href="#/top"
          class="hn-nav-link whitespace-nowrap"
          data-tab="top"
          classList={{
            'text-black': app.activeFeed() === 'top',
            'font-bold': app.activeFeed() === 'top',
            'text-black/80': app.activeFeed() !== 'top',
          }}
          aria-current={app.activeFeed() === 'top' ? 'page' : undefined}
        >
          top
        </a>
        <a
          href="#/new"
          class="hn-nav-link whitespace-nowrap hover:text-white"
          data-tab="new"
          classList={{
            'text-black': app.activeFeed() === 'new',
            'font-bold': app.activeFeed() === 'new',
            'text-black/80': app.activeFeed() !== 'new',
          }}
          aria-current={app.activeFeed() === 'new' ? 'page' : undefined}
        >
          new
        </a>
        <a
          href="#/past"
          class="hn-nav-link whitespace-nowrap hover:text-white"
          data-tab="past"
          classList={{
            'text-black': app.activeFeed() === 'past',
            'font-bold': app.activeFeed() === 'past',
            'text-black/80': app.activeFeed() !== 'past',
          }}
          aria-current={app.activeFeed() === 'past' ? 'page' : undefined}
        >
          past
        </a>
        <a
          href="#/comments"
          class="hn-nav-link whitespace-nowrap hover:text-white"
          data-tab="comments"
          classList={{
            'text-black': app.activeFeed() === 'comments',
            'font-bold': app.activeFeed() === 'comments',
            'text-black/80': app.activeFeed() !== 'comments',
          }}
          aria-current={app.activeFeed() === 'comments' ? 'page' : undefined}
        >
          comments
        </a>
        <a
          href="#/ask"
          class="hn-nav-link whitespace-nowrap hover:text-white"
          data-tab="ask"
          classList={{
            'text-black': app.activeFeed() === 'ask',
            'font-bold': app.activeFeed() === 'ask',
            'text-black/80': app.activeFeed() !== 'ask',
          }}
          aria-current={app.activeFeed() === 'ask' ? 'page' : undefined}
        >
          ask
        </a>
        <a
          href="#/show"
          class="hn-nav-link whitespace-nowrap hover:text-white"
          data-tab="show"
          classList={{
            'text-black': app.activeFeed() === 'show',
            'font-bold': app.activeFeed() === 'show',
            'text-black/80': app.activeFeed() !== 'show',
          }}
          aria-current={app.activeFeed() === 'show' ? 'page' : undefined}
        >
          show
        </a>
        <a
          href="#/saved"
          class="hn-nav-link whitespace-nowrap hover:text-white ml-auto flex items-center gap-1"
          data-tab="saved"
          classList={{
            'text-black': app.activeFeed() === 'saved',
            'font-bold': app.activeFeed() === 'saved',
            'text-black/80': app.activeFeed() !== 'saved',
          }}
          aria-current={app.activeFeed() === 'saved' ? 'page' : undefined}
        >
          <svg
            class="w-3.5 h-3.5"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              stroke-width="2"
              d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z"
            ></path>
          </svg>
          saved
        </a>
      </div>
    </header>
  );
}
