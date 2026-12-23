import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { launch, until, now, DAY, SAMPLE, SHOTS } from './harness.js';

let u, tab;
before(async () => { u = await launch(); ({ tab } = u); });
after(() => u.close());
const summary = (re) => until(async () => re.test(await tab.locator('#summary').textContent()), re);
const anyPosts = () => until(() => tab.locator('#posts li').count(), 'posts');

test('first run explains itself, and says when Reddit won’t answer', async () => {
  await tab.goto(u.feed());
  await tab.locator('#warning').waitFor();
  assert.match(await tab.locator('#summary').textContent(), /Nothing here yet/);
  assert.match(await tab.locator('#warning').textContent(), /Sign in at old\.reddit\.com/);
  await u.shot('first-run');
});

test('posts you scroll past on every site land in one list', async () => {
  await u.signInToReddit();
  for (const url of ['https://x.com/home', 'https://www.youtube.com/', 'https://www.instagram.com/', 'https://www.threads.com/', 'https://bsky.app/']) {
    await tab.goto(url).catch(() => {});
    await tab.waitForTimeout(900);
  }
  await tab.goto(u.feed('?sort=top&t=week'));
  await until(async () => /Reddit · /.test(await tab.locator('#posts').textContent()), 'Reddit');
  const meta = (await tab.locator('#posts .meta').allTextContents()).join('\n');
  for (const s of ['Reddit', 'X', 'YouTube', 'Instagram', 'Threads', 'Bluesky']) assert.match(meta, new RegExp(`^${s} · `, 'm'), s);
  assert.doesNotMatch((await u.titles()).join(), /SPONSORED|SUGGESTED/);
});

test('images that block embedding still show', async () => {
  await tab.goto(u.feed('?site=instagram&sort=top&t=week'));
  await until(() => tab.locator('.thumb img').first().evaluate((i) => i.complete && i.naturalWidth > 0 && i.src.startsWith('blob:')).catch(() => false), 'image');
});

test('Top of all YouTube merges its searches, and drops what’s too old', async () => {
  u.requests.length = 0;
  await tab.goto(u.feed('?site=youtube&sort=top&t=week'));
  await tab.getByRole('link', { name: 'All of YouTube' }).click();
  await summary(/^3 videos, most views first\. Merged from 17 YouTube searches/);
  assert.deepEqual(await u.titles(), ['I rebuilt a city out of cardboard', 'Paper Boats, music video', 'The Long Tide, official trailer']);
  const searches = u.requests.filter((r) => r.includes('youtube.com/results'));
  assert.equal(searches.length, 17);
  assert.ok(searches.every((r) => new URL(r).searchParams.get('sp') === 'CAMSBAgDEAE='));
  await u.shot('youtube-all');
  await tab.reload();
  await summary(/^3 videos, most views first/);
  assert.equal(u.requests.filter((r) => r.includes('youtube.com/results')).length, 17, 'a reload doesn’t ask again');
});

test('Top of YouTube about a topic, and back', async () => {
  await tab.fill('#about', 'woodworking');
  await tab.keyboard.press('Enter');
  await summary(/^2 videos about “woodworking”, most views first/);
  assert.deepEqual(await u.titles(), ['Three legs are better than four', 'Steam-bending a whole canoe']);
  await u.shot('youtube-topic');
  await tab.click('#windows >> text=past month');
  await until(() => u.requests.some((r) => /woodworking/.test(r) && r.includes('CAMSBAgEEAE')), 'the same topic for a month');
  await tab.click('text=All topics');
  await summary(/^\d videos, most views first/);
});

test('says so when YouTube refuses to search', async () => {
  u.flags.searchRefused = true;
  u.requests.length = 0;
  await tab.goto(u.feed('?site=youtube&sort=top&t=day&from=everything'));
  await until(async () => /YouTube turned the searches down/.test(await tab.locator('#warning').textContent()), 'warning');
  assert.ok(u.requests.filter((r) => r.includes('youtube.com/results')).length <= 3, 'stops asking at once');
  assert.equal(await tab.locator('#summary').textContent(), '');
  u.flags.searchRefused = false;
  await tab.click('#scopes >> text=My subscriptions');
  await tab.locator('#warning').waitFor({ state: 'hidden' });
});

test('Top is in order of votes, for each time range', async () => {
  for (const [t, span] of [['day', DAY], ['week', 7 * DAY], ['all', Infinity]]) {
    await tab.goto(u.feed(`?site=reddit&sort=top&t=${t}`));
    await anyPosts();
    const expected = SAMPLE.reddit.filter((p) => now - p.at < span).sort((a, b) => b.score - a.score).map((p) => p.title);
    assert.deepEqual(await u.titles(), expected, t);
  }
});

test('links change the view, and Back undoes it', async () => {
  await tab.goto(u.feed('?sort=top&t=week'));
  await tab.click('#sorts >> text=New');
  await summary(/newest first/);
  assert.equal(await tab.locator('#windows a').count(), 0);
  await tab.goBack();
  await summary(/others from the same site/);
  assert.equal(await tab.locator('#windows a[aria-current]').textContent(), 'past week');
  await tab.click('#scopes >> text=Everything seen');
  await until(async () => { const t = (await u.titles()).join(); return /SUGGESTED/.test(t) && /r\/all pick/.test(t); }, 'unfollowed posts');
});

test('screenshots', { skip: !SHOTS }, async () => {
  await tab.goto(u.feed('?sort=top&t=week'));
  await tab.waitForTimeout(1000);
  await u.shot('top-week');
  await tab.emulateMedia({ colorScheme: 'dark' });
  await tab.goto(u.feed('?sort=rising'));
  await tab.waitForTimeout(1000);
  await u.shot('rising-dark');
  await tab.emulateMedia({ colorScheme: 'light' });
  await tab.setViewportSize({ width: 390, height: 844 });
  await tab.goto(u.feed('?sort=top&t=week'));
  await tab.waitForTimeout(1000);
  await u.shot('narrow');
});

test('delete removes everything saved', async () => {
  await u.context.clearCookies();
  await tab.goto(u.feed('?site=x&sort=top&t=all'));
  await anyPosts();
  tab.once('dialog', (d) => d.accept());
  await tab.click('#delete');
  await summary(/Nothing here yet/);
});

test('no errors along the way', () => assert.deepEqual(u.errors, []));
