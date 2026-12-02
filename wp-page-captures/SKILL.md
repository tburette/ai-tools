---
name: wp-page-captures
description: Batch-screenshot all pages of any WordPress (wp-env multisite, single site via wp-cli, or plain URL list) with headless Chromium and generate a self-contained HTML gallery plus a JSON report. Use when you need a visual review of many pages at fixed viewport sizes, full-page or above-the-fold only.
---

# WP Page Captures

`scripts/capture-pages.mjs` discovers WordPress pages through WP-CLI, screenshots each
one with Playwright/Chromium, and writes the PNGs, a `page-captures.json` report, and a
`page-captures.html` gallery (rewritten after each capture; reload an open tab) into the
output directory. It also works without WordPress at all when given explicit
`--url`/`--urls-file` targets.

All commands are run from the skill directory or by absolute path:

```bash
node /path/to/ai-tools/wp-page-captures/scripts/capture-pages.mjs [options] [ID ...]
```

## Prerequisites

- Node.js 18+.
- Playwright with Chromium **already installed** somewhere; the script never installs
  anything. It resolves `PLAYWRIGHT_PACKAGE`, then `playwright` from the current
  project/`NODE_PATH`, then global and npx cache locations. Set `PLAYWRIGHT_PACKAGE` if
  none is found.
- WordPress access, auto-detected:
  - a **running wp-env** — either pass `--wp-env DIR`, or run from a directory
    containing `.wp-env.json` (or any subdirectory: the nearest parent with that
    file is used) with the environment up (Docker running); the pages are read
    through one `docker compose exec cli wp eval` call per run. If a config is
    found but `wp-env` is missing or the environment is not running, the script
    stops with an actionable error instead of falling back silently;
  - or **wp-cli** (`wp` on `PATH`) that can resolve a WordPress installation from
    the current directory or its own configuration. If it cannot, the error says
    to pass `--wp-env DIR` or run from the install directory;
  - `--url` / `--urls-file` mode needs no WordPress access at all.
- Local `.test` / `.localhost` / `localhost` hosts are mapped to 127.0.0.1
  automatically; add `--map HOST=IP` for anything else.

## How page discovery works

One WP-CLI `eval` loops over the sites (`get_sites()` + `switch_to_blog()` on multisite,
the current site otherwise), reads pages with `get_posts(post_type=page, ...)` — which
excludes revisions and trash by construction — and returns JSON with site URL, ID,
title, slug, status, template (`_wp_page_template`), permalink (drafts/private get a
preview link), and the real login URL from `wp_login_url()` used to authenticate
previews (correct even when WordPress core lives in a subdirectory). No args = all
sites; `--site SUBDOMAIN|network|URL` = one site; bare
IDs = main site. `--published-only` limits to published pages. `--list` prints the
selection without launching a browser.

## Usage

```bash
# All published pages of a wp-env multisite, above-the-fold, desktop width:
node scripts/capture-pages.mjs --wp-env ~/my-project --published-only --above-the-fold --viewport 1440x900 --out captures/desktop

# Same set on a phone-sized viewport with a touch context:
node scripts/capture-pages.mjs --wp-env ~/my-project --published-only --above-the-fold --mobile --viewport 390x844 --out captures/mobile

# One full-page PNG per page (add --hover for a normal/hover pair):
node scripts/capture-pages.mjs --wp-env ~/my-project --site paris --viewport 1440x1100 --out captures/full
node scripts/capture-pages.mjs --wp-env ~/my-project --site paris --hover --viewport 1440x1100 --out captures/hover

# Single-site WordPress via wp-cli (run from the WP directory or with --path in wp config):
node scripts/capture-pages.mjs --published-only --out captures

# No WordPress involved:
node scripts/capture-pages.mjs --url https://example.com/ --url https://example.com/about --out shots
node scripts/capture-pages.mjs --urls-file urls.txt --above-the-fold --out shots
```

Key options: `--viewport LxH` (default `1440x1100`), `--out DIR` (default: cwd),
`--hover` (add a second PNG per page with all `--button-selector` elements forced into
`:hover`; off by default), `--above-the-fold` (viewport-only PNGs, page never scrolled,
waits for fonts + visible images + a bounded `networkidle`; combines with `--hover`),
`--mobile` (`isMobile` + `hasTouch`; `deviceScaleFactor` is always 1 so PNG pixels equal
CSS pixels), `--published-only`, `--site`, `--map HOST=IP`, `--button-selector` (default
`.wp-block-button, .wp-block-button__link`, used only with `--hover`), `--title`,
`--no-html`, `--list`, `--help`.

## Outputs (in `--out`)

- `<host>[-<id>]-<slug>-<urlhash>-<normal|hover>.png` — one `normal` PNG per page, plus a
  `hover` PNG only with `--hover`; `fullPage` unless `--above-the-fold`. The hash of the
  full URL keeps filenames unique when different paths or query strings share the same slug.
- `page-captures.json` — report: viewport, mode, `hover` flag, per-page files/errors/warnings,
  button and missing-image counts, `complete` flag (rewritten after every page).
- `page-captures.html` — gallery of the successful captures; a page counts as complete
  when all requested states have a PNG (just `normal`, or both with `--hover`).

The HTML file is rewritten after each finished page, but an already-open browser tab
does not reload itself — refresh it to see new captures. Do not commit the generated
PNGs/JSON/HTML — they are review artifacts.

## Behavior notes, security, limitations

- Draft/private previews log in at the URL returned by `wp_login_url()`
  using `WP_CAPTURE_USER` / `WP_CAPTURE_PASSWORD` (default `admin` / `password` — only
  ever use that on throwaway local environments).
- the admin bar is removed so the layout matches a logged-out visitor.
- Full-page mode scrolls through the page once to trigger lazy content
  `--above-the-fold` never scrolls, preserving the arrival state.
- With `--hover`, hover is forced simultaneously on all elements matching
  `--button-selector` via CDP `CSS.forcePseudoState`; focus/active states are not simulated.
- Failures (HTTP error, timeout, wrong page) are recorded per page and set a non-zero
  exit code; missing images are warnings only.
- Discovery is page-based (post type `page`); posts, custom post types, archives, and
  sitemap crawling are not covered — use `--url`/`--urls-file` for those.
