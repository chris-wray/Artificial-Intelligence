import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { launch, until } from './harness.js';

let u, tab;
before(async () => { u = await launch(); ({ tab } = u); });
after(() => u.close());
const bar = () => until(() => u.bar(tab), 'bar');

for (const [name, from, to] of [
  ['YouTube', 'https://www.youtube.com/', 'https://www.youtube.com/feed/subscriptions'],
  ['Instagram', 'https://www.instagram.com/', 'https://www.instagram.com/?variant=following'],
  ['Threads', 'https://www.threads.com/', 'https://www.threads.com/following'],
  ['TikTok', 'https://www.tiktok.com/foryou', 'https://www.tiktok.com/following'],
  ['Reddit', 'https://www.reddit.com/', 'https://old.reddit.com/top/?sort=top&t=day'],
  ['X', 'https://x.com/home', /^https:\/\/x\.com\/search\?q=filter%3Afollows/],
]) {
  test(`${name}: home opens on your chosen feed`, async () => {
    await tab.goto(from).catch(() => {}); // replaced mid-load
    await tab.waitForURL(to);
  });
}

test('X: bar works under strict page security', async () => {
  const b = await bar();
  assert.equal(await b.text(), 'UnAlgoNewestTopHour24hWeekMonthYearAllX’s feedHide');
  assert.equal(await b.current(), 'Newest');
  assert.equal(await b.styled(), true);
  await u.shot('bar');
});

test('X: clicking Home right after arriving is caught too', async () => {
  await tab.click('#home');
  await tab.waitForURL(/\/search\?q=filter/);
});

test('X: its own feed is one click away, and one click back', async () => {
  await (await bar()).click('X’s feed');
  await tab.waitForURL('https://x.com/home');
  await tab.waitForTimeout(700);
  await tab.reload();
  await tab.waitForTimeout(700);
  assert.equal(tab.url(), 'https://x.com/home', 'stays put while its own feed is on');
  assert.equal(await tab.locator('h1').isVisible(), true);
  await (await bar()).click('Newest');
  await tab.waitForURL(/\/search\?q=filter/);
});

test('YouTube: hides the ranked shelf, keeps the others', async () => {
  await tab.goto('https://www.youtube.com/feed/subscriptions');
  await until(async () => (await tab.locator('ytd-rich-section-renderer:visible').count()) === 1, 'shelf to go');
  assert.deepEqual(await tab.locator('ytd-rich-section-renderer:visible').allTextContents(), ['Shorts']);
});

test('Facebook: a refused redirect doesn’t loop', async () => {
  u.requests.length = 0;
  await tab.goto('https://www.facebook.com/').catch(() => {});
  await until(async () => /went back to its own feed/.test((await (await u.bar(tab).catch(() => null))?.text().catch(() => '')) ?? ''), 'notice');
  await tab.waitForTimeout(1200);
  const visits = u.requests.filter((r) => r.startsWith('https://www.facebook.com/') && !r.includes('favicon'));
  assert.equal(visits.length, 5, 'home, then two tries that each bounce');
  assert.equal(await tab.locator('h1').isVisible(), true);
});

test('Instagram: a slow refusal doesn’t loop either', async () => {
  u.flags.slowBounce = true;
  const p = await u.context.newPage();
  await p.goto('https://www.instagram.com/').catch(() => {});
  await until(async () => /went back to its own feed/.test((await (await u.bar(p).catch(() => null))?.text().catch(() => '')) ?? ''), 'notice', 20000);
  await p.close();
  u.flags.slowBounce = false;
});

test('Reddit: bar marks the current sort and changes it', async () => {
  await tab.goto('https://old.reddit.com/top/?sort=top&t=day');
  assert.equal(await (await bar()).current(), '24h');
  await (await bar()).click('Week');
  await tab.waitForURL('https://old.reddit.com/top/?sort=top&t=week');
});

test('a site can be left alone', async () => {
  await tab.goto(u.feed());
  await tab.locator('#sites li', { hasText: 'YouTube' }).locator('select').selectOption('off');
  await tab.goto('https://www.youtube.com/');
  await tab.waitForTimeout(700);
  assert.equal(tab.url(), 'https://www.youtube.com/');
  assert.equal(await tab.locator('h1').isVisible(), true);
});

test('no errors along the way', () => assert.deepEqual(u.errors, []));
