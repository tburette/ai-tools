#!/usr/bin/env node
// Batch-screenshot the pages of any WordPress (or plain URLs) and generate an HTML gallery.
// WordPress access is auto-detected: a running wp-env (see --wp-env) or wp-cli (wp) on PATH.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const options = {
  wpEnv: null, out: process.cwd(), site: null, viewport: { width: 1440, height: 1100 },
  ids: [], urls: [], urlsFile: null, maps: [], buttonSelector: '.wp-block-button, .wp-block-button__link',
  title: 'Page captures', html: true, publishedOnly: false, aboveTheFold: false, hover: false, mobile: false, list: false,
};
const help = `Usage: node capture-pages.mjs [options] [ID ...]

Discovers WordPress pages through WP-CLI and screenshots them with headless Chromium.
Without ID/--site/--url: every page of every site (multisite) or of the current site.
With --site: pages of the chosen site (subdomain, "network", or exact site URL).
With IDs and no --site: pages of the main/current site. With --url/--urls-file: no
WordPress access needed, the given URLs are captured as-is.

Outputs (in --out, default: current directory): one PNG per page per state, a
page-captures.json report, and a page-captures.html gallery. Both files are
rewritten after each capture; reload an open gallery tab to see new captures.
By default one full-page PNG is taken per page. --hover adds a second PNG with
buttons forced into :hover; --above-the-fold takes viewport-only PNGs instead
of full-page ones and never scrolls the page.

With --hover, the second PNG forces :hover via Chromium's DevTools protocol on
every element matching --button-selector (default: Gutenberg button blocks and
links), so normal and hover states can be compared without moving the mouse;
focus and active states are not simulated. --button-selector accepts any CSS
selector, useful when a site uses different buttons. --mobile uses a
touch-enabled mobile context for the chosen --viewport (pair it with a narrow
viewport); it does not change how hover is forced. --above-the-fold can be
combined with --hover to compare the two states above the fold.

  --wp-env DIR         Use the wp-env environment in DIR (must be running). Default: a
                       running wp-env is auto-detected from the nearest .wp-env.json
                       in the current directory or a parent, otherwise wp-cli (wp)
                       on PATH is used.
  --out DIR            Output directory (default: current directory)
  --url URL            Capture this URL (repeatable); skips page discovery
  --urls-file FILE     Capture URLs listed in FILE (one per line, # comments)
  --site SITE          Subdomain, "network", or exact site URL to restrict discovery to
  --viewport LxH       Viewport in CSS pixels (default: 1440x1100)
  --published-only     Restrict discovery to published pages
  --above-the-fold     Viewport-only screenshots, never scrolled (one PNG per page,
                       or two with --hover)
  --hover              Add a second PNG per page with all --button-selector elements
                       forced into :hover (off by default)
  --mobile             Touch/mobile context (isMobile + hasTouch) for narrow viewports
  --map HOST=IP        Resolve HOST to IP in the screenshot browser only
                       (repeatable); it does not change DNS or the WordPress
                       connection. Local .test/.localhost/localhost hosts are
                       already mapped to 127.0.0.1 automatically. Use this for
                       other hosts, e.g. a staging domain served locally.
  --button-selector S  Selector whose :hover is forced with --hover (default: Gutenberg
                       button blocks and links)
  --title TEXT         Gallery title
  --no-html            Do not write/update the HTML gallery
  --list               Print the page selection as JSON, do not launch a browser
  --help               Show this help

Prerequisites: Node.js, Playwright + Chromium already installed (PLAYWRIGHT_PACKAGE
may point to an existing install), and WordPress access via a running wp-env
(--wp-env DIR, Docker up) or wp-cli on PATH. Non-public page previews log in with
WP_CAPTURE_USER / WP_CAPTURE_PASSWORD (default: admin / password, local dev only).
Captures are read-only: service workers are blocked and every non-GET/HEAD request
is aborted in the browser context, except the single login-form submission needed
for non-public previews. Local .test/.localhost hosts are mapped to 127.0.0.1
automatically. A failed capture sets a non-zero exit code; a missing image is only
a warning.

Examples:
  node capture-pages.mjs --wp-env ~/project --published-only --above-the-fold --viewport 1440x900 --out captures/desktop
  node capture-pages.mjs --published-only --above-the-fold --mobile --viewport 390x844 --out captures/mobile
  node capture-pages.mjs --site paris --viewport 1440x1100 5 12
  node capture-pages.mjs --hover --site paris --viewport 1440x1100 5 12
  node capture-pages.mjs --url https://example.com/ --url https://example.com/about --out shots
`;

function parseArgs() {
  const args = process.argv.slice(2);
  const needValue = new Set(['--wp-env', '--out', '--url', '--urls-file', '--site', '--viewport', '--map', '--button-selector', '--title']);
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--help' || arg === '-h') { console.log(help); process.exit(0); }
    if (arg === '--published-only') options.publishedOnly = true;
    else if (arg === '--above-the-fold') options.aboveTheFold = true;
    else if (arg === '--hover') options.hover = true;
    else if (arg === '--mobile') options.mobile = true;
    else if (arg === '--no-html') options.html = false;
    else if (arg === '--list') options.list = true;
    else if (needValue.has(arg)) {
      const value = args[++i];
      if (!value || value.startsWith('--')) throw new Error(`Missing value for ${arg}`);
      if (arg === '--wp-env') options.wpEnv = value;
      else if (arg === '--out') options.out = path.resolve(value);
      else if (arg === '--url') options.urls.push(value);
      else if (arg === '--urls-file') options.urlsFile = value;
      else if (arg === '--site') options.site = value;
      else if (arg === '--map') {
        const eq = value.indexOf('=');
        if (eq < 1) throw new Error('Format expected: --map HOST=IP');
        options.maps.push([value.slice(0, eq), value.slice(eq + 1)]);
      }
      else if (arg === '--button-selector') options.buttonSelector = value;
      else if (arg === '--title') options.title = value;
      else if (arg === '--viewport') {
        const match = /^(\d+)x(\d+)$/.exec(value);
        if (!match || Number(match[1]) < 1 || Number(match[2]) < 1) throw new Error('Format expected: --viewport 1440x1100');
        options.viewport = { width: Number(match[1]), height: Number(match[2]) };
      }
    } else if (/^[1-9]\d*$/.test(arg) && Number.isSafeInteger(Number(arg))) options.ids.push(Number(arg));
    else throw new Error(`Unknown argument: ${arg}`);
  }
  options.ids = [...new Set(options.ids)];
  options.urls = [...new Set(options.urls)];
}

function command(executable, args, cwd = process.cwd()) {
  try {
    return execFileSync(executable, args, { cwd, encoding: 'utf8', timeout: 60000, maxBuffer: 16 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (error) {
    throw new Error(error.stderr?.trim() || `${executable}: ${error.code || 'failed'}`);
  }
}

function hasCommand(name) {
  try { execFileSync('which', [name], { stdio: 'ignore' }); return true; } catch { return false; }
}

function findWpEnvDir() {
  let dir = process.cwd();
  for (;;) {
    if (fs.existsSync(path.join(dir, '.wp-env.json'))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

function wpEnvStatus(dir) {
  if (!hasCommand('wp-env')) throw new Error('wp-env is not on PATH. Install @wordpress/env or add its bin directory to PATH: both --wp-env DIR and auto-detection need it.');
  return JSON.parse(command('wp-env', ['status', '--json'], dir));
}

function requireRunningWpEnv(status, dir) {
  if (status.status !== 'running' || status.runtime !== 'docker') throw new Error(`The wp-env environment in ${dir} is not running with Docker (status: ${status.status}, runtime: ${status.runtime}). Start it with wp-env start.`);
}

function detectWpAccess() {
  const cwd = process.cwd();
  if (options.wpEnv) {
    const dir = path.resolve(options.wpEnv);
    const status = wpEnvStatus(dir);
    requireRunningWpEnv(status, dir);
    return { kind: 'wp-env', dir, status };
  }
  const envDir = findWpEnvDir();
  if (envDir) {
    const status = wpEnvStatus(envDir);
    requireRunningWpEnv(status, envDir);
    return { kind: 'wp-env', dir: envDir, status };
  }
  if (hasCommand('wp')) {
    // A global wp-cli on PATH is not enough: verify it can actually resolve an install
    // from here, otherwise the raw WP-CLI error hides what the user should do next.
    try { command('wp', ['--quiet', '--skip-plugins', '--skip-themes', 'eval', 'echo 1;']); }
    catch (error) { throw new Error(`wp-cli is on PATH but cannot find a WordPress installation from ${cwd} (${error.message.split('\n')[0]}). Pass --wp-env DIR for a wp-env project (requires wp-env on PATH), or run from the WordPress install directory.`); }
    return { kind: 'cli' };
  }
  throw new Error('No WordPress access found. Run from a directory containing .wp-env.json, pass --wp-env DIR to a running wp-env (requires wp-env on PATH), or put wp-cli (wp) on PATH pointed at the WordPress install.');
}

function runWp(access, php) {
  if (access.kind === 'wp-env') {
    const status = access.status || wpEnvStatus(access.dir);
    if (status.status !== 'running' || status.runtime !== 'docker') throw new Error(`The wp-env environment in ${access.dir} is not running.`);
    return command('docker', ['compose', '--file', path.join(status.installPath, 'docker-compose.yml'),
      'exec', '-T', 'cli', 'wp', '--quiet', '--skip-plugins', '--skip-themes', 'eval', php], access.dir);
  }
  return command('wp', ['--quiet', '--skip-plugins', '--skip-themes', 'eval', php]);
}

function getPages(access) {
  const request = Buffer.from(JSON.stringify(options)).toString('base64');
  // Read the saved posts directly: no revisions, autosaves, REST pagination. Double quotes
  // only inside PHP because the code travels as a single argv element.
  const php = `
    $request = json_decode(base64_decode('${request}'), true);
    // switch_to_blog/restore_current_blog are only loaded on multisite.
    $multisite = is_multisite();
    $sites = $multisite ? get_sites(array("number" => 0)) : array((object) array("blog_id" => get_current_blog_id()));
    $main_id = $multisite ? get_main_site_id() : (int) get_current_blog_id();
    $result = array(); $matched = false;
    foreach ($sites as $site) {
      if ($multisite) switch_to_blog((int) $site->blog_id);
      $url = home_url("/"); $host = wp_parse_url($url, PHP_URL_HOST); $loginUrl = wp_login_url();
      $choice = $request["site"];
      $selected = $choice === null ? (!$request["ids"] || (int) $site->blog_id === $main_id)
        : ($choice === "network" ? (int) $site->blog_id === $main_id
        : (str_contains($choice, "://") ? untrailingslashit($choice) === untrailingslashit($url)
        : explode(".", $host)[0] === $choice));
      if (!$selected) { if ($multisite) restore_current_blog(); continue; }
      $matched = true;
      $statuses = !empty($request["publishedOnly"]) ? array("publish") : array("publish", "draft", "pending", "private", "future");
      $posts = get_posts(array("post_type" => "page", "post_status" => $statuses, "posts_per_page" => -1,
        "orderby" => "ID", "order" => "ASC", "post__in" => $request["ids"]));
      if ($request["ids"] && count($posts) !== count($request["ids"])) WP_CLI::error("ID absent, out of selection, or not a page on " . $url);
      foreach ($posts as $post) {
        $preview = $post->post_status !== "publish";
        $tpl = get_post_meta($post->ID, "_wp_page_template", true);
        $result[] = array("site" => $url, "id" => $post->ID, "title" => $post->post_title,
          "slug" => $post->post_name, "status" => $post->post_status, "template" => $tpl === "" ? "default" : $tpl,
          "preview" => $preview, "url" => $preview ? get_preview_post_link($post) : get_permalink($post),
          "loginUrl" => $loginUrl);
      }
      if ($multisite) restore_current_blog();
    }
    if (!$matched) WP_CLI::error("Unknown site. Use network, a subdomain, or the exact site URL.");
    echo wp_json_encode($result, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
  `;
  return JSON.parse(runWp(access, php));
}

function urlItems() {
  const urls = [...options.urls];
  if (options.urlsFile) {
    for (const line of fs.readFileSync(options.urlsFile, 'utf8').split('\n')) {
      const trimmed = line.trim();
      if (trimmed && !trimmed.startsWith('#')) urls.push(trimmed);
    }
  }
  const seen = new Set();
  const items = [];
  for (const value of urls) {
    const parsed = new URL(value);
    if (seen.has(parsed.href)) continue;
    seen.add(parsed.href);
    const segment = parsed.pathname.replace(/\/+$/, '').split('/').filter(Boolean).pop() || 'home';
    items.push({ site: parsed.origin + '/', id: null, title: null, slug: segment, status: 'publish', preview: false, url: parsed.href });
  }
  return items;
}

function printCaptureTarget(pages, access) {
  const sites = [...new Set(pages.map(page => page.site.replace(/\/$/, '')))];
  console.log('Capture target:');
  console.log(`  WordPress access : ${access ? `${access.kind}${access.dir ? ` (${access.dir})` : ''}` : 'none (explicit URLs)'}`);
  console.log(`  Output directory : ${options.out}`);
  console.log(`  Site(s)          : ${sites.join(', ') || options.site || 'none'}`);
  console.log(`  Pages            : ${options.urls.length || options.urlsFile ? `${pages.length} URL(s)` : options.ids.length ? `IDs ${options.ids.join(', ')}` : `all (${pages.length})`}`);
}

function resolvePlaywright() {
  // Resolution order: explicit PLAYWRIGHT_PACKAGE, then the captured project's own
  // playwright, then the skill's own — shared caches only afterwards, so a cache can
  // never take precedence over a real project/skill install.
  const requires = [path.join(process.cwd(), 'package.json'), path.join(scriptDir, 'package.json')].map(base => createRequire(base));
  const tryRequire = candidate => {
    for (const require of requires) {
      try { return require(candidate); } catch { /* Try the next base. */ }
    }
    return null;
  };
  if (process.env.PLAYWRIGHT_PACKAGE) {
    const found = tryRequire(process.env.PLAYWRIGHT_PACKAGE);
    if (found) return found;
  }
  const own = tryRequire('playwright');
  if (own) return own;
  const fallbacks = [
    ...String(process.env.NODE_PATH || '').split(path.delimiter).filter(Boolean).map(root => path.join(root, 'playwright')),
    path.resolve(process.execPath, '../../lib/node_modules/playwright'),
  ];
  // Reuse existing runtime caches; never install anything during a capture.
  for (const [root, suffix] of [
    [path.join(os.homedir(), '.cache/codex-runtimes'), 'dependencies/node/node_modules/playwright'],
    [path.join(os.homedir(), '.npm/_npx'), 'node_modules/playwright'],
  ]) {
    if (fs.existsSync(root)) for (const name of fs.readdirSync(root)) fallbacks.push(path.join(root, name, suffix));
  }
  for (const candidate of fallbacks) {
    const found = tryRequire(candidate);
    if (found) return found;
  }
  throw new Error('Playwright not found. Set PLAYWRIGHT_PACKAGE to an existing installation, or have playwright installed in the project you run from.');
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

function writeGallery(report) {
  if (!options.html) return;
  // A normal/hover pair is captured only when explicitly requested with --hover.
  const states = options.hover ? ['normal', 'hover'] : ['normal'];
  const labels = { normal: options.aboveTheFold ? 'Above the fold' : 'Normal', hover: 'Hover' };
  const completed = report.pages.filter(page => states.every(state => page.files[state]));
  const cards = completed.map(page => `
    <section class="page">
      <h2>${escapeHtml(page.title || '(Untitled)')}</h2>
      <p class="page-info">${escapeHtml(page.site)} · ${page.id != null ? `ID ${page.id}${page.template ? ` · template ${escapeHtml(page.template)}` : ''}` : 'URL'} · <a href="${escapeHtml(page.url)}">${escapeHtml(page.url)}</a></p>
      <div class="pair pair-${states.length}">
        ${states.map(state => `
          <figure>
            <figcaption>${labels[state]}<br><code>${escapeHtml(page.files[state])}</code></figcaption>
            <img src="${escapeHtml(page.files[state])}" alt="${escapeHtml(page.title || 'Page')} — ${labels[state]}">
          </figure>`).join('')}
      </div>
    </section>`).join('\n');
  const unit = states.length > 1 ? 'capture pair(s)' : 'capture(s)';
  const viewportInfo = `${options.viewport.width}x${options.viewport.height}${options.mobile ? ' touch' : ''}`;
  const progress = report.complete
    ? `${completed.length} ${unit} done at ${viewportInfo}.`
    : `${report.completed} / ${report.totalPages} page(s) processed at ${viewportInfo} — reload this page to see new captures.`;
  const empty = report.complete ? `No ${states.length > 1 ? 'capture pair' : 'capture'} succeeded.` : 'The first captures will appear here.';
  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(options.title)}</title>
  <style>
    body { margin: 1.5rem; color: #222; font: 16px/1.45 system-ui, sans-serif; }
    h1 { margin-bottom: .25rem; }
    .progress, .page-info { color: #555; }
    .page { margin-block: 2rem; padding-top: 1rem; border-top: 1px solid #ccc; }
    .page h2 { margin-bottom: 0; }
    .pair { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1rem; align-items: start; }
    .pair-1 { grid-template-columns: minmax(0, 1fr); }
    figure { min-width: 0; margin: 0; }
    figcaption { margin-bottom: .5rem; overflow-wrap: anywhere; }
    img { display: block; width: 100%; height: auto; border: 1px solid #ddd; }
    @media (max-width: 600px) { body { margin: .75rem; } .pair { gap: .5rem; } }
  </style>
</head>
<body>
  <h1>${escapeHtml(options.title)}</h1>
  <p class="progress">${escapeHtml(progress)}</p>
  ${cards || `<p>${empty}</p>`}
</body>
</html>
`;
  fs.writeFileSync(path.join(options.out, 'page-captures.html'), html);
}

async function settlePage(page, aboveTheFold) {
  // Full-page screenshots alone do not load images below the viewport. In above-the-fold
  // mode the page is never scrolled, so the capture keeps the exact arrival state
  // (scrolling down and back up could trigger sticky-header behavior a visitor never sees).
  await page.evaluate(async (aboveTheFold) => {
    const waitForImages = images => Promise.race([
      Promise.all(images.map(image => image.decode().catch(() => {}))),
      new Promise(resolve => setTimeout(resolve, 15000)),
    ]);
    document.querySelectorAll('img[loading="lazy"]').forEach(image => { image.loading = 'eager'; });
    await Promise.race([document.fonts.ready, new Promise(resolve => setTimeout(resolve, 10000))]);
    if (aboveTheFold) {
      // Only images intersecting the first viewport can appear in the capture.
      const visible = [...document.images].filter(image => {
        const rect = image.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < window.innerHeight;
      });
      await waitForImages(visible);
    } else {
      await waitForImages([...document.images]);
      // Scroll through once for IntersectionObserver-based content, with a finite limit.
      for (let y = 0; y < document.documentElement.scrollHeight && y < 100000; y += window.innerHeight) {
        window.scrollTo(0, y);
        await new Promise(resolve => setTimeout(resolve, 30));
      }
      window.scrollTo(0, 0);
      await waitForImages([...document.images]);
    }
  }, aboveTheFold);
  if (aboveTheFold) {
    // CSS background heroes are not <img> elements: give the network a bounded chance to settle.
    await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
  }
  await page.waitForTimeout(300);
  await page.evaluate(async () => {
    // Pause videos for comparable captures.
    document.querySelectorAll('video, audio').forEach(media => media.pause());
  });
}

function installReadOnlyGuard(context, loginState) {
  // Context-level routing also covers popups; service workers are blocked on the
  // context so their requests cannot bypass this filter.
  return context.route('**/*', route => {
    const request = route.request();
    const method = request.method();
    if (method === 'GET' || method === 'HEAD') return route.continue();
    // The only allowed write is the login form submission that creates the session
    // used for non-public previews; it is armed only around that click.
    if (loginState && method === 'POST' && loginState.url && request.url() === loginState.url) return route.continue();
    return route.abort();
  });
}

async function capture(pages, chromium) {
  const hosts = [...new Set(pages.map(item => new URL(item.site).hostname))];
  const autoLocal = hosts.filter(host => host === 'localhost' || host.endsWith('.test') || host.endsWith('.localhost'));
  const resolverRules = [...autoLocal.map(host => `MAP ${host} 127.0.0.1`), ...options.maps.map(([host, ip]) => `MAP ${host} ${ip}`)];
  const args = resolverRules.length ? [`--host-resolver-rules=${resolverRules.join(', ')}`] : [];
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', ...args] });
  const report = { viewport: options.viewport, mode: options.aboveTheFold ? 'above-the-fold' : 'full-page', hover: options.hover, mobile: options.mobile, title: options.title, pages: [] };
  const signedIn = new Set();
  const usedFiles = new Set();
  let failed = false;
  // The viewport is set on the context before any navigation, so responsive images,
  // text wrapping and navigation all initialize at the intended width.
  // deviceScaleFactor 1 keeps PNG pixel dimensions exactly equal to the CSS viewport.
  const contextOptions = { viewport: options.viewport, reducedMotion: 'reduce', deviceScaleFactor: 1,
    serviceWorkers: 'block',
    ...(options.mobile ? { isMobile: true, hasTouch: true } : {}) };
  const publicContext = await browser.newContext(contextOptions);
  const previewContext = await browser.newContext(contextOptions);
  const previewLogin = { url: null };
  await installReadOnlyGuard(publicContext, null);
  await installReadOnlyGuard(previewContext, previewLogin);
  report.totalPages = pages.length;
  report.completed = 0;
  report.complete = false;
  writeGallery(report);
  const writeReport = () => fs.writeFileSync(path.join(options.out, 'page-captures.json'), JSON.stringify(report, null, 2) + '\n');
  try {
    for (const item of pages) {
      const context = item.preview ? previewContext : publicContext;
      const page = await context.newPage();
      page.setDefaultTimeout(30000);
      const result = { ...item, files: {}, errors: [], warnings: [] };
      report.pages.push(result);
      try {
        if (item.preview && !signedIn.has(item.site)) {
          const loginUrl = item.loginUrl || new URL('wp-login.php', item.site).href;
          await page.goto(loginUrl, { waitUntil: 'domcontentloaded' });
          // Avoid WordPress's delayed autofocus moving characters between fields.
          await page.evaluate(({ user, password }) => {
            document.querySelector('#user_login').value = user;
            document.querySelector('#user_pass').value = password;
          }, { user: process.env.WP_CAPTURE_USER || 'admin', password: process.env.WP_CAPTURE_PASSWORD || 'password' });
          const loginPath = new URL(loginUrl).pathname;
          const action = await page.locator('#loginform').getAttribute('action');
          previewLogin.url = action ? new URL(action, page.url()).href : loginUrl;
          try {
            await Promise.all([
              page.waitForURL(url => url.pathname !== loginPath, { waitUntil: 'domcontentloaded' }),
              page.locator('#wp-submit').click(),
            ]);
          } finally {
            previewLogin.url = null;
          }
          signedIn.add(item.site);
        }
        page.on('pageerror', error => result.warnings.push(String(error)));
        page.on('console', message => { if (message.type() === 'error') result.warnings.push(message.text()); });
        page.on('requestfailed', request => result.warnings.push(`${request.failure()?.errorText} ${request.url()}`));
        page.on('response', response => { if (response.status() >= 400) result.warnings.push(`${response.status()} ${response.url()}`); });
        // The context-level guard installed before navigation keeps captures read-only;
        // no page-level route is needed (and popups/service workers would bypass it).
        const response = await page.goto(item.url, { waitUntil: 'load' });
        if (!response?.ok()) throw new Error(`HTTP ${response?.status()}: ${item.url}`);
        if (new URL(page.url()).pathname.endsWith('/wp-login.php')) throw new Error('Login required for this preview.');
        if (item.id != null && !await page.locator(`body.page-id-${item.id}`).count()) throw new Error(`The response is not page ${item.id}.`);
        result.finalUrl = page.url();
        if (!item.title) item.title = result.title = await page.title();
        // Match the visitor layout for authenticated draft/private previews.
        await page.evaluate(() => {
          if (document.querySelector('#wpadminbar')) {
            document.querySelector('#wpadminbar').remove();
            document.documentElement.style.setProperty('margin-top', '0', 'important');
          }
        });
        await settlePage(page, options.aboveTheFold);
        await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; caret-color: transparent !important; }' });
        await page.mouse.move(-1, -1);
        await page.evaluate(() => document.activeElement?.blur());
        // Truncate the readable part first, then append the full hash: the hash must
        // survive truncation so distinct URLs cannot collide on long slugs, and the
        // readable slug keeps filenames unique across paths/query strings sharing a segment.
        const urlHash = createHash('sha1').update(item.url).digest('hex').slice(0, 8);
        const readable = `${new URL(item.site).host}${item.id != null ? `-${item.id}` : ''}-${item.slug || item.title || 'page'}`.normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9._-]+/g, '-').slice(0, 160);
        const prefix = `${readable}-${urlHash}`;
        const states = options.hover ? ['normal', 'hover'] : ['normal'];
        for (const state of states) {
          if (state === 'hover') {
            const cdp = await context.newCDPSession(page);
            await cdp.send('DOM.enable');
            await cdp.send('CSS.enable');
            const { root } = await cdp.send('DOM.getDocument');
            const { nodeIds } = await cdp.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: options.buttonSelector });
            // Count successful forcings: a CDP-forced :hover drives style computation but is
            // not reflected by element.matches(':hover'), so matches() cannot verify it.
            let forced = 0;
            for (const nodeId of nodeIds) {
              try { await cdp.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: ['hover'] }); forced++; } catch { /* leave this node unforced */ }
            }
            const total = await page.locator(options.buttonSelector).count();
            result.hoveredButtons = forced;
            if (forced !== total || total !== nodeIds.length) throw new Error('Some buttons could not be forced into hover state.');
          }
          const filename = `${prefix}-${state}.png`;
          if (usedFiles.has(filename)) throw new Error(`Filename collision: ${filename} is already used by another page.`);
          usedFiles.add(filename);
          await page.screenshot({ path: path.join(options.out, filename), fullPage: !options.aboveTheFold });
          result.files[state] = filename;
        }
        result.buttons = await page.locator(options.buttonSelector).count();
        result.missingImages = await page.locator('img').evaluateAll(images => images.filter(image => !image.complete || image.naturalWidth === 0).map(image => image.currentSrc || image.src));
        if (result.missingImages.length) result.warnings.push(`${result.missingImages.length} missing image(s).`);
        console.log(`${item.site} ${item.id != null ? item.id : item.url} — ${item.title} : ${result.buttons} button(s), ${states.length} PNG`);
      } catch (error) {
        failed = true;
        result.errors.push(error.message);
        console.error(`${item.site} ${item.id != null ? item.id : item.url} : ${error.message}`);
      } finally {
        await page.close();
        report.completed += 1;
        writeReport();
        writeGallery(report);
      }
    }
    report.complete = true;
    writeReport();
    writeGallery(report);
  } finally { await browser.close(); }
  if (failed) process.exitCode = 1;
}

try {
  parseArgs();
  fs.mkdirSync(options.out, { recursive: true });
  const urlMode = options.urls.length > 0 || options.urlsFile;
  const access = urlMode ? null : detectWpAccess();
  const pages = urlMode ? urlItems() : getPages(access);
  if (options.list) console.log(JSON.stringify(pages, null, 2));
  else {
    printCaptureTarget(pages, access);
    if (!pages.length) {
      console.log('No pages in this selection.');
      const report = { viewport: options.viewport, pages: [], totalPages: 0, completed: 0, complete: true };
      fs.writeFileSync(path.join(options.out, 'page-captures.json'), JSON.stringify(report, null, 2) + '\n');
      writeGallery(report);
    } else await capture(pages, resolvePlaywright().chromium);
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
