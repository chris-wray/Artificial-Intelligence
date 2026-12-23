// Stand-in sites served locally under the real host names, and a Chromium with
// the extension loaded that sees them. Nothing leaves the machine.
// Set SHOTS=1 to save screenshots to test/out.
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import https from 'node:https';
import * as f from '../fixtures.js';
import { SAMPLE } from './sample.js';

const { chromium, devices } = createRequire(import.meta.url)('playwright');
const here = import.meta.dirname;
const out = path.join(here, '..', 'out');
export const SHOTS = Boolean(process.env.SHOTS);
if (SHOTS) mkdirSync(out, { recursive: true });

export { SAMPLE, devices, out };

export const HOUR = 3600e3;
export const DAY = 24 * HOUR;
export const now = Date.now();

// ---------------------------------------------------------------- Stand-in sites

export const work = mkdtempSync(path.join(tmpdir(), 'unalgo-'));
execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=localhost',
  '-keyout', `${work}/key.pem`, '-out', `${work}/cert.pem`], { stdio: 'ignore' });

export const page = (body) => `<!doctype html><meta charset="utf-8"><body style="font:16px sans-serif;margin:0;background:#f6f7f9">${body}</body>`;

// 40 pages of 20 posts, 3 hours apart per page: 5 days of feed.
const X_PAGES = 40;
const xPages = Array.from({ length: X_PAGES }, (_, n) =>
  Array.from({ length: 20 }, (_, i) => f.xEntry(f.tweet({
    at: now - n * 3 * HOUR - i * 9 * 60e3, author: `person${i}`, text: `Post ${n}-${i}`, likes: (n * 37 + i * 11) % 500, replies: i,
  }))));

const xSearchPage = page(`<h1>Search</h1><div id="feed"></div><a id="home" href="/home">Home</a><script nonce="ok">
  let n = 0, busy = false;
  async function more() {
    if (busy) return; busy = true;
    const r = await fetch('/i/api/graphql/abc/SearchTimeline?page=' + n++ + '&q=' + new URLSearchParams(location.search).get('q'));
    if (r.ok) for (const e of (await r.json()).data.search_by_raw_query.search_timeline.timeline.instructions[0].entries) {
      const d = document.createElement('p'); d.style.cssText = 'height:60px;margin:0;padding:12px;border-bottom:1px solid #ccc';
      d.textContent = e.content.itemContent.tweet_results.result.legacy.full_text; feed.append(d);
    }
    busy = false;
  }
  addEventListener('scroll', () => { if (innerHeight + scrollY > document.body.scrollHeight - 600) more(); });
  more();
  home.onclick = (e) => { e.preventDefault(); history.pushState(null, '', '/home'); };
</script>`);

const PIXEL = Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=', 'base64');

// flags: switches a test can flip while it runs.
const makeRoutes = (flags) => ({
  'x.com': (url, req) => {
    if (url.pathname === '/') return { redirect: '/home' };
    if (url.pathname === '/home') return { html: page('<h1>For you</h1>') };
    if (url.pathname === '/search') return { html: xSearchPage, csp: "default-src 'self'; script-src 'nonce-ok'; style-src 'self'" };
    if (url.pathname.includes('SearchTimeline')) {
      if (flags.xLimited) return { status: 429, json: {} };
      const q = url.searchParams.get('q');
      const floor = Number(/min_faves:(\d+)/.exec(q)?.[1] ?? 0);
      if (!q.includes('since:')) return { json: f.xSearchResponse(url.searchParams.get('page') === '0' ? SAMPLE.x : []) };
      const entries = (xPages[url.searchParams.get('page')] ?? [])
        .filter((e) => e.content.itemContent.tweet_results.result.legacy.favorite_count >= floor);
      return { json: f.xSearchResponse(entries) };
    }
  },
  'www.youtube.com': (url) => {
    if (url.pathname === '/') return { html: page('<h1>Recommended</h1>') };
    if (url.pathname === '/feed/subscriptions') {
      return { html: page(`<ytd-rich-section-renderer><span id="title">Most relevant</span></ytd-rich-section-renderer>
        <ytd-rich-section-renderer><span id="title">Shorts</span></ytd-rich-section-renderer><h1>Latest</h1>
        <script>var ytInitialData = ${JSON.stringify(f.ytBrowse(SAMPLE.youtube))};</script>`) };
    }
  },
  'www.instagram.com': (url) => {
    if (url.pathname === '/graphql/query') return { json: f.igTimeline(SAMPLE.instagram) };
    if (url.pathname === '/') {
      return { html: page(`<h1>${url.searchParams.get('variant') ?? 'ranked'}</h1><script>
        const x = new XMLHttpRequest(); x.open('POST', '/graphql/query'); x.send('');</script>`) };
    }
  },
  'www.threads.com': () => ({ html: page(`<h1>Threads</h1><script type="application/json" data-sjs>${JSON.stringify(f.threadsThread(SAMPLE.threads))}</script>`) }),
  // Facebook here refuses the newest-first address and bounces home.
  'www.facebook.com': (url) => (url.searchParams.has('sk') ? { redirect: '/' } : { html: page('<h1>Facebook</h1>') }),
  'www.tiktok.com': () => ({ html: page('<h1>TikTok</h1>') }),
  'bsky.app': () => ({ html: page(`<h1>Bluesky</h1><script>fetch('https://pds.example/xrpc/app.bsky.feed.getTimeline?limit=30')</script>`) }),
  'pds.example': () => ({ json: f.bskyFeed(SAMPLE.bluesky), cors: true }),
  'www.reddit.com': () => ({ html: page('<h1>For You</h1>') }),
  'old.reddit.com': (url, req) => {
    if (!url.pathname.endsWith('.json')) return { html: page(`<h1>old reddit ${url.pathname}${url.search}</h1>`) };
    if (!/reddit_session=1/.test(req.headers.cookie ?? '')) return { status: 403, json: {} };
    return { json: f.redditListing(url.pathname.startsWith('/r/all') ? SAMPLE.redditAll : SAMPLE.reddit) };
  },
  'scontent.cdninstagram.com': () => ({ image: true, corp: true }),
  'i.ytimg.com': () => ({ image: true }),
});

const pictures = new Map();
function picture(key) {
  if (!pictures.has(key)) {
    const hue = (pictures.size * 67 + 200) % 360;
    pictures.set(key, `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="hsl(${hue} 45% 62%)"/><path d="M0 180 L110 70 L180 135 L240 90 L320 180Z" fill="hsl(${hue} 45% 38%)"/><circle cx="250" cy="45" r="18" fill="hsl(${(hue + 40) % 360} 80% 85%)"/></svg>`);
  }
  return pictures.get(key);
}

process.on('exit', () => rmSync(work, { recursive: true, force: true }));

export async function until(check, what, ms = 15000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await check();
    if (v) return v;
    if (Date.now() > end) throw new Error(`Timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 100));
  }
}

// Answers for every host in routes over HTTPS, noting each address in requests.
export async function serve(routes, requests) {
  const server = https.createServer({ key: readFileSync(`${work}/key.pem`), cert: readFileSync(`${work}/cert.pem`) }, (req, res) => {
    const url = new URL(req.url, `https://${req.headers.host}`);
    requests.push(url.href);
    const a = routes[url.hostname]?.(url, req) ?? { status: 404, html: 'none' };
    if (a.redirect) return res.writeHead(302, { location: a.redirect }).end();
    const headers = {
      'content-type': a.json ? 'application/json' : a.image ? 'image/svg+xml' : a.css ? 'text/css' : 'text/html; charset=utf-8',
      ...(a.csp && { 'content-security-policy': a.csp }),
      ...(a.corp && { 'cross-origin-resource-policy': 'same-origin' }),
      ...(a.cors && { 'access-control-allow-origin': '*' }),
    };
    res.writeHead(a.status ?? 200, headers).end(a.json ? JSON.stringify(a.json) : a.image ? picture(url.href) : a.css ?? a.html);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return server;
}

export const open = (extension, server, options) => chromium.launchPersistentContext(mkdtempSync(path.join(work, 'profile-')), {
  channel: 'chromium',
  headless: true,
  ignoreHTTPSErrors: true,
  args: [
    `--disable-extensions-except=${extension}`, `--load-extension=${extension}`,
    `--host-resolver-rules=MAP * 127.0.0.1:${server.address().port}`, '--ignore-certificate-errors', '--no-proxy-server',
  ],
  ...options,
});

export async function launch() {
  const requests = [];
  const flags = { xLimited: false };
  const server = await serve(makeRoutes(flags), requests);
  const context = await open(path.join(here, '..', '..', 'extension'), server, {
    viewport: { width: 1280, height: 860 },
    deviceScaleFactor: SHOTS ? 2 : 1,
  });
  context.setDefaultTimeout(8000);
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  const extId = new URL(worker.url()).host;
  const errors = [];
  worker.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  context.on('page', (p) => p.on('pageerror', (e) => errors.push(`${p.url()}: ${e.message}`)));

  const tab = await context.newPage();
  const feed = (q = '') => `chrome-extension://${extId}/feed/index.html${q}`;
  const titles = (p = tab) => p.locator('#posts .title').allTextContents();
  // The bar's shadow root is closed to pages, so look through the debugger.
  async function bar(p) {
    const cdp = await context.newCDPSession(p);
    const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
    const find = (n) => (n.localName === 'unalgo-bar' ? n : [...(n.children ?? []), ...(n.shadowRoots ?? [])].map(find).find(Boolean));
    const node = find(root);
    const call = async (fn, ...args) => {
      const { object } = await cdp.send('DOM.resolveNode', { nodeId: node.shadowRoots[0].nodeId });
      const r = await cdp.send('Runtime.callFunctionOn', {
        objectId: object.objectId, functionDeclaration: fn.toString(), arguments: args.map((value) => ({ value })), returnByValue: true,
      });
      if (r.exceptionDetails) throw new Error(`bar: ${r.exceptionDetails.exception.description}`);
      return r.result.value;
    };
    return node && {
      text: () => call(function () { return this.querySelector('div').textContent; }),
      current: () => call(function () { return this.querySelector('[aria-current]')?.textContent ?? null; }),
      click: (label) => call(function (l) { [...this.querySelectorAll('button')].find((b) => b.textContent === l).click(); }, label),
      styled: () => call(function () { return getComputedStyle(this.querySelector('div')).display === 'flex'; }),
    };
  }

  return {
    context, tab, feed, titles, bar, requests, flags, errors,
    shot: (name, p = tab) => SHOTS && p.screenshot({ path: `${out}/${name}.png` }),
    signInToReddit: () => context.addCookies([{
      name: 'reddit_session', value: '1', domain: '.reddit.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax',
    }]),
    async close() {
      await context.close();
      server.close();
    },
  };
}
