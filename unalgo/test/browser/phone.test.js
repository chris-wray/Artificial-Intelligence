import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { devices, open, out, page, serve, SHOTS, until, work } from './harness.js';
import { comments, listing, POSTS, stylesheet, THREAD } from './oldreddit.js';

const DAY = '/top/?sort=top&t=day';
let context, tab, server;
let signedIn = true;
const requests = [];

const routes = {
  'www.reddit.com': (url) => (url.pathname.startsWith('/login') ? { html: page('<h1>Log in</h1>') } : { html: page('<h1>For You</h1>') }),
  'old.reddit.com': (url) => {
    if (url.pathname === '/static/reddit.css') return { css: stylesheet };
    if (url.pathname === '/static/sub.css') return { css: 'body { background: hotpink !important } .side { position: absolute }' };
    if (!signedIn) return { redirect: 'https://www.reddit.com/' };
    if (url.pathname.includes('/comments/')) {
      return { html: comments({ ...POSTS[3], expanded: '<p>Under twenty dollars, used at least weekly. Mine is a <a href="#">magnetic parts tray</a>.</p>' }, THREAD) };
    }
    return { html: listing(POSTS, /^\/r\/([^/]+)/.exec(url.pathname)?.[1] ?? 'reddit.com') };
  },
  'b.thumbs.example': () => ({ image: true }),
};

before(async () => {
  // A userscript manager injects the script at document start, apart from the
  // page's own code. A one-file extension does the same.
  const manager = path.join(work, 'manager');
  mkdirSync(manager);
  copyFileSync(path.join(import.meta.dirname, '..', '..', 'phone', 'unalgo-reddit.user.js'), path.join(manager, 'script.js'));
  writeFileSync(path.join(manager, 'manifest.json'), JSON.stringify({
    manifest_version: 3, name: 'manager', version: '1',
    content_scripts: [{ matches: ['https://www.reddit.com/*', 'https://old.reddit.com/*'], js: ['script.js'], run_at: 'document_start' }],
  }));
  server = await serve(routes, requests);
  const { defaultBrowserType, ...phone } = devices['iPhone 15'];
  context = await open(manager, server, phone);
  context.setDefaultTimeout(8000);
  tab = await context.newPage();
});
after(async () => {
  await context.close();
  server.close();
});

const shot = async (name) => SHOTS && tab.screenshot({ path: `${out}/${name}.png` });
const current = () => tab.locator('#unalgo-bar [aria-current]').textContent();
const visit = async (url) => { await tab.goto(url).catch(() => {}); };
const overflow = () => tab.evaluate(() => document.documentElement.scrollWidth - innerWidth);

test('Reddit’s home opens on Top, past day, first time', async () => {
  await visit('https://www.reddit.com/');
  await tab.waitForURL(`https://old.reddit.com${DAY}`);
  assert.equal(await current(), 'Day');
});

test('the page fits the phone, without ads or subreddit styling', async () => {
  assert.equal(await tab.evaluate(() => innerWidth), 393);
  assert.equal(await overflow(), 0);
  assert.equal(await tab.getByText('SPONSORED').isVisible(), false);
  assert.notEqual(await tab.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(255, 105, 180)');
  await shot('phone-list');
});

test('comments, save and preview share one line under each post', async () => {
  const rows = await tab.locator('.link:not(.promotedlink)').evaluateAll((all) => all.map((post) =>
    [...post.querySelectorAll('.comments, .save-button a, .expando-button')].map((e) => {
      const { top, height } = e.getBoundingClientRect();
      return Math.round(top + height / 2);
    })));
  for (const middles of rows) assert.ok(middles.length === 3 && Math.max(...middles) - Math.min(...middles) <= 2, String(middles));
});

test('everything you tap is big enough, and nothing in the bar is cut off', async () => {
  const boxes = await tab.locator('#unalgo-bar a, .link:not(.promotedlink) .arrow').evaluateAll((all) => all.map((e) => {
    const { width, height, left, right } = e.getBoundingClientRect();
    return { name: e.textContent.trim() || e.className, width, height, left, right };
  }));
  for (const b of boxes) assert.ok(b.width >= 32 && b.height >= 32 && b.left >= 0 && b.right <= 393, JSON.stringify(b));
});

test('one tap changes the time range, and it’s remembered', async () => {
  await tab.click('#unalgo-bar >> text=Week');
  await tab.waitForURL('https://old.reddit.com/top/?sort=top&t=week');
  assert.equal(await current(), 'Week');
  await visit('https://www.reddit.com/');
  await tab.waitForURL('https://old.reddit.com/top/?sort=top&t=week');
});

test('switching to r/all or a subreddit keeps the sort', async () => {
  await tab.click('.sr-list >> text=all');
  await tab.waitForURL('https://old.reddit.com/r/all/top/?sort=top&t=week');
  await tab.click('#unalgo-bar >> text=New');
  await tab.waitForURL('https://old.reddit.com/r/all/new/');
  assert.equal(await current(), 'New');
});

test('comments are readable and keep their nesting', async () => {
  await visit('https://old.reddit.com/r/DIY/comments/a3/x/');
  await tab.locator('.comment').first().waitFor();
  assert.equal(await overflow(), 0);
  assert.equal(await tab.locator('#unalgo-bar').count(), 0);
  const left = (id) => tab.locator(`#thing_t1_${id} > .entry .md`).evaluate((e) => e.getBoundingClientRect().left);
  assert.ok(await left('c1') < await left('c2') && await left('c2') < await left('c3'));
  assert.equal(await tab.locator('#thing_t1_c4 .buttons').isVisible(), false, 'collapsed comments stay small');
  if (SHOTS) await tab.screenshot({ path: `${out}/phone-comments.png`, fullPage: true });
});

test('dark mode follows the phone', async () => {
  await tab.emulateMedia({ colorScheme: 'dark' });
  await visit(`https://old.reddit.com${DAY}`);
  const [bg, ink] = await tab.evaluate(() => [getComputedStyle(document.body).backgroundColor, getComputedStyle(document.body).color]);
  assert.deepEqual([bg, ink], ['rgb(17, 23, 30)', 'rgb(221, 229, 238)']);
  await shot('phone-dark');
  await tab.emulateMedia({ colorScheme: 'light' });
});

test('narrow phones: the bar still fits', async () => {
  await tab.setViewportSize({ width: 360, height: 740 });
  await visit(`https://old.reddit.com${DAY}`);
  assert.equal(await overflow(), 0);
  const { right } = await tab.locator('#unalgo-bar a').last().evaluate((e) => e.getBoundingClientRect().toJSON());
  assert.ok(right <= 360, `bar ends at ${right}`);
  await tab.setViewportSize({ width: 393, height: 659 });
});

test('other pages on the main site are left alone', async () => {
  await visit('https://www.reddit.com/r/DIY/comments/a3/x/');
  await tab.waitForTimeout(700);
  assert.equal(tab.url(), 'https://www.reddit.com/r/DIY/comments/a3/x/');
});

test('a second tab opened while the first is still loading isn’t told to sign in', async () => {
  await visit('https://www.reddit.com/r/DIY/comments/a3/x/');
  await tab.evaluate(() => { document.cookie = 'unalgo_leaving=12345; domain=.reddit.com; path=/; secure'; });
  const second = await context.newPage();
  await second.goto('https://www.reddit.com/').catch(() => {});
  await second.waitForURL(/old\.reddit\.com\/(top|new)/);
  await second.close();
});

test('signed out: asks you to sign in instead of bouncing forever', async () => {
  signedIn = false;
  await tab.waitForTimeout(100);
  requests.length = 0;
  await visit('https://www.reddit.com/');
  await until(() => tab.locator('#unalgo-note').isVisible().catch(() => false), 'note');
  await tab.waitForTimeout(800);
  assert.equal(requests.filter((r) => new URL(r).hostname === 'old.reddit.com').length, 1);
  assert.equal(await tab.locator('#unalgo-note a').getAttribute('href'), 'https://www.reddit.com/login/?dest=https%3A%2F%2Fold.reddit.com%2F');
  signedIn = true;
});
