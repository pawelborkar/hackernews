# Hacker News

A SolidJS + TypeScript client for Hacker News, built with Vite and Tailwind CSS.
The existing layout, hash links, keyboard navigation, browser preferences, and
saved stories are preserved. Feeds automatically load another page at 60% scroll
or within 200 pixels of the bottom. The More button remains available for retries.

Core feeds (`top`, `new`, `best`, `ask`, `show`, `jobs`), item threads,
and user profiles are loaded directly via the official Hacker News Firebase API
(`https://hacker-news.firebaseio.com/v0/`), with recursive concurrent resolution
of comment trees. Algolia is retained for full-text search, user activity by tag,
and past date filtering (`points > 100`). Story summaries use batched lookups with
automatic official API fallback. Pagination uses explicit continuation metadata.

## Local development

Use Node.js 24 (specified in `.node-version`), then:

```sh
npm ci
npm run dev
```

## Production build

```sh
npm run build
npm run preview
```

The complete static site is written to `dist/`. Only this directory should be
published. Vite fingerprints the JavaScript and CSS assets; the Pages headers in
`public/_headers` allow those assets to be cached immutably.

## Cloudflare Pages

Connect this repository through Cloudflare Pages Git integration and use:

| Setting                | Value                                    |
| ---------------------- | ---------------------------------------- |
| Framework preset       | None (Vite builds the Solid application) |
| Build command          | `npm run build`                          |
| Build output directory | `dist`                                   |
| Root directory         | Repository root                          |
| Node version           | `24` (or set `NODE_VERSION=24` in Pages) |

Choose `feature/0-solidjs-cloudflare-pages` for a preview of the migration. Keep
`main` as the production branch until the migration is reviewed and merged.

The app is a static SPA and calls the public Hacker News APIs from the browser.
It requires no Pages Functions, Workers bindings, secrets, or server adapter.
Existing `#/top`, `#/item/123`, and `#/user/name` bookmarks continue to work.
Cloudflare Pages' default SPA fallback also serves the entry document when no
matching static file exists; no top-level `404.html` is generated.

`wrangler.jsonc` records the Pages output directory for optional Wrangler usage.
Its project name defaults to `hackernews`; change it if your existing Pages
project uses a different name. This migration does not publish a deployment.

## Checks

```sh
npm run typecheck
npm test
npm run test:browser
npm run test:browser:dev
```

The production browser suite builds and serves `dist/`. The dev browser suite
runs the same checks against Vite directly, including native ES module imports.
Both use headless Google Chrome. Install Chrome, or install Playwright Chromium with
`npx playwright install chromium` and set `PLAYWRIGHT_CHANNEL=chromium`.

## Source structure

- `src/model.ts`: reactive view state, request lifetimes, persistence and pagination.
- `src/components/`: Solid components for the header, feeds, comments, profiles and dialogs.
- `src/keyboard.ts`: keyboard navigation and focus handling.
- `src/lib/`: API adapter, route parsing, storage, formatting and HTML sanitization.
- `hn-data.mjs`: shared, tested request/cache client, usable by the browser and Node tests.

Thread and profile components load on demand. Comments render in small batches
between frames. User-supplied HTML is sanitized with DOMPurify before insertion.
Upvotes, comments, accounts and bio edits are browser-local features; they do not
submit changes to Hacker News.

[Solid on Cloudflare Pages](https://docs.solidjs.com/guides/deployment-options/cloudflare)
· [Cloudflare Pages build settings](https://developers.cloudflare.com/pages/configuration/build-configuration/)
