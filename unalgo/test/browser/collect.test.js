// Each of these waits on slow, human-paced scrolling, so each gets its own
// browser and they run side by side.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { launch, until } from './harness.js';

async function collecting(t, label, run, { site = 'X', flags = {} } = {}) {
  const u = await launch();
  Object.assign(u.flags, flags);
  try {
    await u.tab.goto(u.feed(`?sort=top&t=${t}`));
    const opened = u.context.waitForEvent('page');
    await u.tab.locator('#sites li', { hasText: 'Collect' }).filter({ has: u.tab.locator('.site a', { hasText: new RegExp(`^${site}$`) }) })
      .getByRole('button', { name: label }).click();
    const p = await opened;
    await p.waitForURL(site === 'X' ? /x\.com/ : /youtube\.com/);
    const says = (re, ms) => until(async () => {
      const text = (await (await u.bar(p).catch(() => null))?.text().catch(() => '')) ?? '';
      return re.test(text) && text;
    }, re, ms);
    await run({ ...u, p, says });
    assert.deepEqual(u.errors, []);
  } finally {
    await u.close();
  }
}

const youtube = (flags) => ({ site: 'YouTube', flags: { youtube: flags } });

describe('collecting', { concurrency: 4 }, () => {
  test('scrolls X back a day, stops there, then shows Top', () =>
    collecting('day', 'Collect past 24 hours', async ({ p, says, bar, shot }) => {
      await says(/Collecting past 24 hours from X: \d+ posts, back to/);
      await shot('collecting', p);
      const text = await says(/^Done\. Collected \d+ posts/, 45000);
      const total = Number(/Collected (\d+)/.exec(text)[1]);
      assert.ok(total >= 160 && total < 400, `${total} posts: a day is about 160, the whole feed is 800`);
      await (await bar(p)).click('See Top, past 24 hours');
      await p.waitForURL(/chrome-extension.*site=x.*t=day/);
      await until(() => p.locator('#posts li').count(), 'posts');
      const scores = (await p.locator('.score b').allTextContents()).map(Number);
      assert.deepEqual(scores, scores.toSorted((a, b) => b - a));
      await until(async () => /Every post since .*Collected/.test(await p.locator('#sites').textContent()), 'coverage');
    }));

  test('scrolls YouTube back a week, reading its short dates', () =>
    collecting('week', 'Collect past week', async ({ p, says, bar, shot }) => {
      await says(/Collecting past week from YouTube: \d+ posts, back to/);
      const text = await says(/^Done\. Collected \d+ posts from YouTube/, 30000);
      const total = Number(/Collected (\d+)/.exec(text)[1]);
      assert.ok(total >= 120 && total <= 180, `${total} videos: a week is about 120, the whole feed is 240`);
      await (await bar(p)).click('See Top, past week');
      await p.waitForURL(/site=youtube.*t=week/);
      await until(() => p.locator('#posts li').count(), 'videos');
      const scores = (await p.locator('.score b').allTextContents()).map(parseFloat);
      assert.ok(scores[0] > 80);
      assert.deepEqual(scores, scores.toSorted((a, b) => b - a));
      assert.match(await p.locator('.meta').first().textContent(), /YouTube · Channel \d+ · \d (day|hour)s? ago/);
      await shot('youtube-week', p);
    }, youtube({})));

  test('leaving the tab pauses YouTube instead of cutting the list short', () =>
    collecting('week', 'Collect past week', async ({ tab, p, says, coverTab }) => {
      await says(/\d+ posts, back to/);
      await tab.bringToFront();
      await coverTab(p, true);
      await tab.waitForTimeout(14000); // longer than it waits before giving up
      await p.bringToFront();
      await coverTab(p, false);
      const total = Number(/Collected (\d+)/.exec(await says(/^Done\./, 30000))[1]);
      assert.ok(total >= 120, `${total} videos`);
    }, youtube({})));

  test('says so when it can’t read YouTube’s dates, and offers to try again', () =>
    collecting('week', 'Collect past week', async ({ flags, p, says, bar, shot, tab, feed }) => {
      const text = await says(/couldn’t read the dates on most of YouTube’s posts/, 25000);
      assert.doesNotMatch(text, /See Top/);
      await shot('youtube-unreadable', p);
      await tab.goto(feed('?site=youtube&t=week'));
      await until(async () => /couldn’t read the dates on most of YouTube’s posts/.test(await tab.locator('#sites').textContent()), 'reason');
      await p.bringToFront();
      flags.youtube = {};
      await (await bar(p)).click('Try again');
      await says(/Collecting past week from YouTube: \d+ posts, back to/);
    }, youtube({ undated: true })));

  test('going elsewhere stops it, keeps what it found, and never restarts by itself', () =>
    collecting('week', 'Collect past week', async ({ p, says, bar, tab, feed }) => {
      await says(/\d+ posts, back to/);
      await p.evaluate(() => document.getElementById('logo').click());
      await says(/^Stopped\. Kept \d+ posts, back to/);
      await p.goto('https://www.youtube.com/feed/subscriptions');
      await until(async () => /UnAlgo.*Newest/.test(await (await bar(p))?.text() ?? ''), 'the usual bar');

      // Again, but leaving for another site altogether.
      await (await bar(p)).click('Week');
      await p.waitForURL(/site=youtube/);
      const opened = p.context().waitForEvent('page');
      await p.getByRole('button', { name: 'Collect past week' }).nth(1).click();
      const q = await opened;
      await until(async () => /\d+ posts, back/.test(await (await bar(q).catch(() => null))?.text().catch(() => '') ?? ''), 'second run');
      await q.goto('https://x.com/search?q=filter%3Afollows&f=live');
      await until(async () => /UnAlgo.*Newest/.test(await (await bar(q).catch(() => null))?.text().catch(() => '') ?? ''), 'X’s usual bar');
      await tab.goto(feed('?site=youtube&t=week'));
      await until(async () => /back to .*where it stopped/.test(await tab.locator('#sites').textContent()), 'the first run’s record');
    }, youtube({})));

  test('waits for a slow reply, then reports an error as an error', () =>
    collecting('week', 'Collect past week', async ({ flags, says, requests }) => {
      await until(() => requests.some((r) => r.includes('/browse')), 'a slow request');
      await says(/Collecting past week from YouTube: 40 posts/, 20000);
      flags.youtube = { broken: true };
      await says(/^YouTube answered with an error, so this stopped early\. Kept \d+ posts, back to/, 40000);
    }, youtube({ slow: 13500 })));

  test('says so when you’re signed out of YouTube', () =>
    collecting('week', 'Collect past week', async ({ says }) => {
      await says(/^You’re signed out of YouTube\. Sign in, then try again\./, 25000);
    }, youtube({ signedOut: true })));

  test('tries a lower like count when a high one finds little', () =>
    collecting('month', 'Collect past month', async ({ p, says, bar, requests }) => {
      await until(() => requests.some((r) => /SearchTimeline.*min_faves:50\b/.test(decodeURIComponent(r))), 'second floor', 40000);
      await says(/back to/);
      await (await bar(p)).click('Stop');
      await says(/^Stopped\. Kept/);
    }));

  test('backs off when X says too many requests', async () => {
    await collecting('day', 'Collect past 24 hours', async ({ flags, says }) => {
      flags.xLimited = true;
      await says(/X stopped sending posts\. Kept \d+ posts.*Wait 15 minutes/, 20000);
    });
  });
});
