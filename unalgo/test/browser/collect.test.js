// Each of these waits on slow, human-paced scrolling, so each gets its own
// browser and they run side by side.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { launch, until } from './harness.js';

async function collecting(t, label, run) {
  const u = await launch();
  try {
    await u.tab.goto(u.feed(`?sort=top&t=${t}`));
    const opened = u.context.waitForEvent('page');
    await u.tab.locator('#sites li', { hasText: 'Collect' }).filter({ has: u.tab.locator('.site a', { hasText: /^X$/ }) })
      .getByRole('button', { name: label }).click();
    const p = await opened;
    await p.waitForURL(/x\.com/);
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

describe('collecting', { concurrency: 3 }, () => {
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
      await says(/X stopped sending posts\. Kept \d+; try again in 15 minutes/, 20000);
    });
  });
});
