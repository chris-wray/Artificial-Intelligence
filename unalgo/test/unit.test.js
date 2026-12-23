import test from 'node:test';
import assert from 'node:assert/strict';
import '../extension/sites.js';
import { parse, parseAgo, parseCount, parseJson } from '../extension/lib/parse.js';
import { rank } from '../extension/lib/rank.js';
import { merge, toPrune } from '../extension/lib/store.js';
import { searchFilter, searchesFor } from '../extension/lib/youtube.js';
import * as f from './fixtures.js';

const { SITES, siteFor, startUrl } = globalThis.UNALGO;
const now = Date.UTC(2026, 11, 22, 12);
const HOUR = 3600e3;
const DAY = 24 * HOUR;
const site = (id) => SITES.find((s) => s.id === id);

test('X: reads tweets, skips ads and replies, credits reposts to the original', () => {
  const plain = f.tweet({ at: now - HOUR, author: 'ada', text: 'Q&amp;A at noon https://t.co/abc', likes: 12, replies: 3 });
  const ad = f.tweet({ at: now, author: 'brand', text: 'buy', likes: 1 });
  const reply = f.tweet({ at: now, author: 'ada', text: 'yes', likes: 1, extra: { in_reply_to_status_id_str: '1', in_reply_to_screen_name: 'bob' } });
  const thread = f.tweet({ at: now, author: 'ada', text: '2/2', likes: 1, extra: { in_reply_to_status_id_str: '1', in_reply_to_screen_name: 'ada' } });
  const original = f.tweet({ at: now - 400 * DAY, author: 'old', text: 'classic', likes: 900, following: false });
  const repost = f.tweet({ at: now, author: 'ada', text: 'RT', likes: 0, extra: { retweeted_status_result: { result: { __typename: 'TweetWithVisibilityResults', tweet: original } } } });
  const quoting = { ...f.tweet({ at: now, author: 'cy', text: 'look', likes: 5 }), quoted_status_result: { result: f.tweet({ at: now, author: 'quoted', text: 'no', likes: 5 }) } };

  const posts = parse('x', f.xSearchResponse([
    f.xEntry(plain), f.xEntry(ad, { promotedMetadata: {} }), f.xEntry(reply), f.xEntry(thread), f.xEntry(repost), f.xEntry(quoting),
  ]), { now });

  assert.deepEqual(posts.map((p) => p.text), ['Q&A at noon', '2/2', 'classic', 'look']);
  assert.equal(posts[0].at, now - HOUR, 'time comes from the tweet id');
  assert.deepEqual([posts[0].score, posts[0].replies, posts[0].followed], [12, 3, true]);
  assert.deepEqual([posts[2].author, posts[2].via, posts[2].followed], ['@old', 'ada', true]);
});

test('X: also reads the newer counts/details layout', () => {
  const t = f.tweet({ at: now, author: 'ada', text: 'hi', likes: 7 });
  const { favorite_count, full_text, ...rest } = t.legacy;
  const moved = { ...t, legacy: undefined, counts: { favorite_count }, details: { full_text, ...rest } };
  const [p] = parse('x', f.xSearchResponse([f.xEntry(moved)]), { now });
  assert.deepEqual([p.text, p.score], ['hi', 7]);
});

test('YouTube: reads rough counts and dates, and keeps the order given', () => {
  const posts = parse('youtube', f.ytBrowse([
    f.ytVideo({ id: 'aaaaaaaaaaa', title: 'One', channel: 'Chan', views: '1.2M views', ago: '3 days ago' }),
    f.ytVideo({ id: 'bbbbbbbbbbb', title: 'Two', channel: 'Chan', views: 'No views', ago: 'Streamed 3 days ago' }),
    f.ytVideo({ id: 'ccccccccccc', title: 'Later', channel: 'Chan', views: '12 waiting', ago: 'Scheduled for 1/2/27' }),
  ]), { now, following: true });
  assert.deepEqual(posts.map((p) => [p.text, p.author, p.score]), [['One', 'Chan', 1_200_000], ['Two', 'Chan', 0]]);
  assert.ok(posts[0].at > posts[1].at);
  assert.equal(posts[0].err, DAY / 2);
});

test('YouTube: reads shortened counts and dates', () => {
  const v = (id, views, ago, label) => f.ytVideo({ id: id.repeat(11), title: id, channel: '1984', views, ago, label });
  const ctx = { now, following: true };
  const posts = parse('youtube', f.ytBrowse([
    v('a', '12K', '3d ago', '3 days ago'), v('b', '1.2M', '14h ago'), v('c', '345', '2w ago'), v('d', '9', '5mo ago', '5 months ago'),
    v('e', '7', 'vor 3 Tagen'),
  ]), ctx);
  assert.deepEqual(posts.map((p) => [p.text, p.author, p.score]), [['a', '1984', 12_000], ['b', '1984', 1_200_000], ['c', '1984', 345], ['d', '1984', 9]]);
  assert.deepEqual(posts.map((p) => p.err), [DAY / 2, HOUR / 2, 3.5 * DAY, 15.2 * DAY]);
  assert.equal(ctx.undated, 1);
});

test('YouTube: videos stay in order from one batch to the next', () => {
  const batch = (names) => f.ytBrowse(names.map((n) => f.ytVideo({ id: n.repeat(11), title: n, channel: 'C', views: '1K', ago: '3d ago' })));
  const first = parse('youtube', batch(['a', 'b']), { now });
  const second = parse('youtube', batch(['c', 'd']), { now, after: 2 });
  assert.deepEqual([...second, ...first].sort((x, y) => y.at - x.at).map((p) => p.text), ['a', 'b', 'c', 'd']);
});

test('YouTube: reads the older videoRenderer layout', () => {
  const [p] = parse('youtube', { x: [{ videoRenderer: {
    videoId: 'ddddddddddd', title: { runs: [{ text: 'Old' }] }, ownerText: { runs: [{ text: 'Chan' }] },
    viewCountText: { simpleText: '1,234 views' }, publishedTimeText: { simpleText: '2 weeks ago' },
  } }] }, { now });
  assert.deepEqual([p.text, p.author, p.score], ['Old', 'Chan', 1234]);
});

test('counts and ages', () => {
  assert.equal(parseCount('987K views'), 987_000);
  assert.equal(parseCount(''), null);
  assert.equal(parseCount('1.2 million views'), 1_200_000);
  assert.equal(parseCount('12 thousand views'), 12_000);
  assert.equal(parseAgo('1 hour ago', now).at, now - 1.5 * HOUR);
  assert.equal(parseAgo('Premieres tomorrow', now), null);
  for (const [short, long] of [['5m ago', '5 minutes ago'], ['5 min ago', '5 minutes ago'], ['5mo ago', '5 months ago'], ['3w ago', '3 weeks ago'], ['8 yr ago', '8 years ago'], ['Streamed 3d ago', '3 days ago']]) {
    assert.deepEqual(parseAgo(short, now), parseAgo(long, now), short);
  }
});

test('Instagram: skips ads, marks suggestions as not followed, picks a small image', () => {
  const m = (code, extra) => f.igMedia({ code, at: now - HOUR, user: 'cat', text: code, likes: 40, image: 'https://a/b.jpg', ...extra });
  const posts = parse('instagram', f.igTimeline([
    { media: m('AAA') },
    { ad: { items: [m('ADD')] } },
    { media: m('SPON', { extra: { ad_id: '9' } }) },
    { explore_story: { media: m('SUG') } },
    { media: m('HID', { extra: { like_and_view_counts_disabled: true } }) },
  ]), { now, following: true });
  assert.deepEqual(posts.map((p) => [p.text, p.followed, p.score]), [['AAA', true, 40], ['SUG', false, 40], ['HID', true, null]]);
});

test('Threads: drops replies to others, credits reposts', () => {
  const p = (code, info = {}) => f.igMedia({ code, at: now, user: 'dee', text: code, likes: 4, extra: { text_post_app_info: { direct_reply_count: 2, ...info } } });
  const posts = parse('threads', f.threadsThread([
    p('ONE'), p('REPLY', { reply_to_author: { username: 'eve' } }), p('RP', { share_info: { reposted_post: { ...p('ORIG'), user: { username: 'fay' } } } }),
  ]), { now });
  assert.deepEqual(posts.map((x) => [x.text, x.author, x.via, x.replies]), [['ONE', '@dee', null, 2], ['ORIG', '@fay', '@dee', 2]]);
});

test('Bluesky: drops replies to others, never trusts a future date', () => {
  const feed = f.bskyFeed([
    { rkey: 'a1', at: now - HOUR, handle: 'gil.example', text: 'hello', likes: 3 },
    { rkey: 'a2', at: now, handle: 'gil.example', text: 'reply', likes: 3, reply: { parent: { author: { handle: 'other.example' } } } },
    { rkey: 'a3', at: now - DAY, handle: 'far.example', text: 'shared', likes: 3, reason: { by: { handle: 'gil.example' } } },
  ]);
  feed.feed[0].post.record.createdAt = '2099-01-01T00:00:00Z';
  const posts = parse('bluesky', feed, { now, requestUrl: 'https://pds/xrpc/app.bsky.feed.getTimeline' });
  assert.deepEqual(posts.map((p) => [p.text, p.via, p.followed, p.at]), [['hello', null, true, now - HOUR], ['shared', '@gil.example', true, now - DAY]]);
});

test('TikTok and Reddit', () => {
  const [t] = parse('tiktok', { itemList: [
    { id: '7', createTime: now / 1000, desc: 'dance', author: { uniqueId: 'hal' }, stats: { diggCount: 5, commentCount: 1 }, statsV2: { diggCount: '50' } },
    { id: '8', createTime: now / 1000, isAd: true, author: { uniqueId: 'ad' } },
  ] }, { now, following: true });
  assert.deepEqual([t.url, t.score, t.replies], ['https://www.tiktok.com/@hal/video/7', 50, 1]);

  const posts = parse('reddit', f.redditListing([
    { title: 'Pinned', author: 'm', sub: 'a', at: now, score: 1, extra: { stickied: true } },
    { title: 'Good', author: 'n', sub: 'a', at: now - HOUR, score: 5000, comments: 300 },
  ]), { now, following: true });
  assert.deepEqual(posts.map((p) => [p.text, p.where, p.score, p.replies]), [['Good', 'r/a', 5000, 300]]);
});

test('junk in, nothing out', () => {
  for (const s of SITES.filter((x) => !x.unreadable)) {
    for (const junk of [null, [], {}, 'text', { data: null, feed: [{}], itemList: [null] }]) {
      assert.deepEqual(parse(s.id, junk, { now }), [], `${s.id} ${JSON.stringify(junk)}`);
    }
  }
});

test('JSON that Meta prefixes or streams line by line', () => {
  assert.deepEqual(parseJson('for (;;);{"a":1}'), { a: 1 });
  assert.deepEqual(parseJson('{"a":1}\n{"b":2}\n'), [{ a: 1 }, { b: 2 }]);
});

const p = (id, siteId, score, hoursOld, more = {}) =>
  ({ id, site: siteId, score, at: now - hoursOld * HOUR, err: 0, replies: null, followed: true, ...more });
const order = (posts, opts) => rank(posts, { now, scope: 'following', window: 'all', sort: 'top', ...opts }).map((x) => x.id);

test('Top: strictly by votes, only inside the window', () => {
  const posts = [p('low', 'x', 5, 1), p('high', 'x', 50, 20), p('old', 'x', 999, 30), p('ancient', 'x', 5000, 24 * 500)];
  assert.deepEqual(order(posts, { window: 'day' }), ['high', 'low']);
  assert.deepEqual(order(posts, { window: 'week' }), ['old', 'high', 'low']);
  assert.deepEqual(order(posts, { window: 'all' }), ['ancient', 'old', 'high', 'low']);
});

test('Top across sites: compared within each site, so big sites don’t drown small ones', () => {
  const posts = [
    p('yt1', 'youtube', 1e6, 1), p('yt2', 'youtube', 5e5, 1), p('yt3', 'youtube', 1e5, 1), p('yt4', 'youtube', 1e4, 1),
    p('bs1', 'bluesky', 40, 2), p('bs2', 'bluesky', 3, 2),
  ];
  assert.deepEqual(order(posts), ['yt1', 'bs1', 'yt2', 'yt3', 'bs2', 'yt4']);
  assert.deepEqual(order(posts, { site: 'bluesky' }), ['bs1', 'bs2']);
});

test('New, Rising, Most discussed, and following only', () => {
  const posts = [
    p('fast', 'x', 90, 2, { replies: 1 }), p('slow', 'x', 100, 20, { replies: 80 }), p('stale', 'x', 1e6, 40, { replies: 2 }),
    p('suggested', 'x', 1e6, 1, { followed: false }), p('hidden', 'x', null, 1),
  ];
  assert.deepEqual(order(posts, { sort: 'new' }), ['hidden', 'fast', 'slow', 'stale']);
  assert.deepEqual(order(posts, { sort: 'rising' }), ['fast', 'slow']);
  assert.deepEqual(order(posts, { sort: 'discussed' }), ['slow', 'stale', 'fast']);
  assert.equal(order(posts, { scope: 'everything' })[0], 'suggested');
});

test('seeing a post again: fresh counts, sharpest date', () => {
  const first = p('a', 'youtube', 10, 3, { err: HOUR / 2, followed: true, replies: 4 });
  const later = p('a', 'youtube', 500, 60, { err: DAY / 2, followed: false, replies: null });
  const m = merge(first, later);
  assert.deepEqual([m.score, m.at, m.err, m.followed, m.replies], [500, first.at, HOUR / 2, true, 4]);
});

test('trimming drops low scorers from the past, never recent posts', () => {
  const posts = [p('recent', 'x', 0, 1), p('oldgood', 'x', 900, 24 * 60), p('oldbad', 'x', 1, 24 * 60)];
  assert.deepEqual(toPrune(posts, 2, now), ['oldbad']);
  assert.deepEqual(toPrune(posts, 3, now), []);
});

test('home pages go where they should, and nowhere else does', () => {
  const goes = (href, mode) => {
    const url = new URL(href);
    const s = siteFor(url);
    return s.isHome(url) ? startUrl(s, mode ?? s.startDefault, url) : null;
  };
  assert.match(goes('https://x.com/home'), /filter%3Afollows.*f=live/);
  assert.equal(goes('https://www.youtube.com/'), 'https://www.youtube.com/feed/subscriptions');
  assert.equal(goes('https://www.instagram.com/'), 'https://www.instagram.com/?variant=following');
  assert.equal(goes('https://www.reddit.com/'), 'https://old.reddit.com/top/?sort=top&t=day');
  assert.equal(goes('https://www.reddit.com/', 'top-year'), 'https://old.reddit.com/top/?sort=top&t=year');
  assert.equal(goes('https://www.reddit.com/', 'off'), null);
  for (const s of SITES) {
    if (!s.startDefault) continue;
    const target = new URL(startUrl(s, s.startDefault, new URL(`https://${s.hosts[0]}/`)));
    assert.equal(s.isHome(target), false, `${s.name} would loop`);
  }
  for (const deep of ['https://x.com/ada/status/1', 'https://www.youtube.com/watch?v=a', 'https://www.instagram.com/p/A/', 'https://www.reddit.com/r/aww/']) {
    assert.equal(goes(deep), null, deep);
  }
});

test('Reddit sorting stays inside the subreddit you are in', () => {
  const r = site('reddit');
  assert.equal(r.top(new URL('https://www.reddit.com/r/aww/hot/'), 'week'), 'https://www.reddit.com/r/aww/top/?sort=top&t=week');
  assert.equal(r.isListing(new URL('https://www.reddit.com/r/aww/comments/1/x/')), false);
});

test('collecting from X asks for popular posts first over long windows', () => {
  const steps = site('x').collect('month', now).map((s) => [s.floor, new URL(s.url).searchParams.get('q')]);
  assert.deepEqual(steps[0], [500, 'filter:follows -filter:replies since:2026-11-22 min_faves:500']);
  assert.deepEqual(steps.at(-1), [0, 'filter:follows -filter:replies since:2026-11-22']);
});

test('YouTube search filters match the ones YouTube makes itself', () => {
  assert.equal(searchFilter('day'), 'CAMSBAgCEAE=');
  assert.equal(searchFilter('week'), 'CAMSBAgDEAE=');
  assert.equal(searchFilter('month'), 'CAMSBAgEEAE=');
  assert.equal(searchFilter('year'), 'CAMSBAgFEAE=');
  assert.equal(searchFilter('all'), 'CAMSAhAB');
  assert.equal(new Set(searchesFor('day')).size, 32);
  assert.deepEqual(searchesFor('week', 'owls')[0], 'owls');
});
