import { render } from 'solid-js/web';
import { ErrorBoundary } from 'solid-js';
import App from './App';
import '../input.css';

const root = document.getElementById('root');
if (!root) throw new Error('Application mount point is missing');
render(
  () => (
    <ErrorBoundary
      fallback={() => (
        <main class="p-6">
          <h1 class="text-xl font-bold">Could not display Hacker News</h1>
          <button
            type="button"
            class="mt-4 text-hn hover:underline"
            onClick={() => location.reload()}
          >
            Reload
          </button>
        </main>
      )}
    >
      <App />
    </ErrorBoundary>
  ),
  root,
);
