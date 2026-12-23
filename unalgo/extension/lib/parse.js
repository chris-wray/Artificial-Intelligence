// Turns each site's timeline JSON into plain posts. Sites reshuffle the
// wrappers around their posts far more often than the posts themselves, so
// these look for post-shaped objects anywhere in the response rather than
// following a fixed path.
//
// Post: { id, site, url, author, text, image, at, err, score, replies, shares,
//         followed, via, where }
//   at      when it was posted, ms
//   err     how far off `at` may be, ms (YouTube only says "3 days ago")
//   score   likes, points or views, depending on the site
//   via     who reposted it, if that is how it reached you

const HOUR = 3600e3;
const DAY = 24 * HOUR;

// Calls visit(object) on every object, depth first. Return true to stop there.
function walk(node, visit) {
  if (Array.isArray(node)) {
    for (const item of node) walk(item, visit);
  } else if (node && typeof node === 'object') {
    if (visit(node)) return;
    for (const key in node) walk(node[key], visit);
  }
}

const num = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

const post = (site, nativeId, fields) => ({
  id: `${site}:${nativeId}`,
  site,
  text: '',
  image: null,
  err: 0,
  score: null,
  replies: null,
  shares: null,
  followed: false,
  via: null,
  where: null,
  ...fields,
});

// ---------------------------------------------------------------- X

const SNOWFLAKE_EPOCH = 1288834974657n;
const snowflakeTime = (id) => Number((BigInt(id) >> 22n) + SNOWFLAKE_EPOCH);
const decode = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

function xTweet(result, ctx) {
  const tweet = result?.tweet ?? result; // TweetWithVisibilityResults wraps it
  if (!tweet?.rest_id || !tweet.core) return null;
  const t = { ...tweet.legacy, ...tweet.counts, ...tweet.details };
  const user = tweet.core.user_results?.result;
  const author = user?.core?.screen_name ?? user?.legacy?.screen_name;
  if (!author) return null;

  if (t.retweeted_status_result) {
    const original = xTweet(t.retweeted_status_result.result, ctx);
    return original && { ...original, via: author, followed: true };
  }
  if (t.in_reply_to_status_id_str && t.in_reply_to_screen_name !== author) return null;

  const media = (t.extended_entities ?? t.entities)?.media?.[0];
  const text = tweet.note_tweet?.note_tweet_results?.result?.text ?? t.full_text ?? '';
  return post('x', tweet.rest_id, {
    url: `https://x.com/${author}/status/${tweet.rest_id}`,
    author: `@${author}`,
    text: decode(text).replace(/\s*https:\/\/t\.co\/\w+$/, ''),
    image: media?.media_url_https ? `${media.media_url_https}?name=small` : null,
    at: snowflakeTime(tweet.rest_id),
    score: num(t.favorite_count),
    replies: num(t.reply_count),
    shares: num(t.retweet_count),
    followed: user.relationship_perspectives?.following ?? user.legacy?.following ?? ctx.following,
  });
}

function parseX(json, ctx) {
  const out = [];
  walk(json, (o) => {
    if (o.promotedMetadata) return true;
    if (!o.tweet_results) return false;
    out.push(xTweet(o.tweet_results.result, ctx));
    return true;
  });
  return out;
}

// ---------------------------------------------------------------- YouTube

const UNITS = {
  second: 1e3, minute: 60e3, hour: HOUR, day: DAY, week: 7 * DAY, month: 30.4 * DAY, year: 365 * DAY,
};

const SHORT_UNITS = {
  s: 'second', sec: 'second', m: 'minute', min: 'minute', h: 'hour', hr: 'hour', d: 'day',
  w: 'week', wk: 'week', mo: 'month', y: 'year', yr: 'year',
};
const UNIT_NAMES = [...Object.keys(UNITS), ...Object.keys(SHORT_UNITS)].sort((a, b) => b.length - a.length);
const AGO = new RegExp(`(\\d+)\\s*(${UNIT_NAMES.join('|')})s?\\.?\\s+ago\\b`, 'i');

// Reads "3 days ago" and the short "3d ago". Three days ago means somewhere
// between 3 and 4 days, so aim for the middle.
export function parseAgo(text, now) {
  const m = AGO.exec(text || '');
  if (!m) return null;
  const name = m[2].toLowerCase();
  const unit = UNITS[SHORT_UNITS[name] ?? name];
  return { at: Math.round(now - (Number(m[1]) + 0.5) * unit), err: unit / 2 };
}

export function parseCount(text) {
  if (/^no views/i.test(text || '')) return 0;
  const m = /([\d.,]+)\s*(K|M|B|thousand|million|billion)?\b/i.exec(text || '');
  if (!m) return null;
  const n = Number(m[1].replace(/,/g, ''));
  if (!Number.isFinite(n)) return null;
  return Math.round(n * ({ K: 1e3, T: 1e3, M: 1e6, B: 1e9 }[(m[2] || '')[0]?.toUpperCase()] ?? 1));
}

const ytText = (t) => t?.simpleText ?? t?.content ?? t?.runs?.map((r) => r.text).join('') ?? '';

function parseYouTube(json, ctx) {
  const out = [];
  const add = (id, title, author, viewsText, agoText) => {
    const when = parseAgo(agoText, ctx.now);
    if (!id || !when) {
      // Live and upcoming videos have no age yet. If nothing has one, YouTube
      // has changed its wording or isn't in English.
      ctx.undated++;
      return;
    }
    out.push(post('youtube', id, {
      url: `https://www.youtube.com/watch?v=${id}`,
      author,
      text: title,
      image: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`,
      // Everything "3 days ago" would tie; a second apart keeps YouTube's order.
      at: when.at - (ctx.after + out.length) * 1000,
      err: when.err,
      score: parseCount(viewsText),
      followed: ctx.following,
    }));
  };
  walk(json, (o) => {
    if (o.adSlotRenderer) return true;
    if (o.lockupViewModel) {
      const v = o.lockupViewModel;
      if (v.contentType !== 'LOCKUP_CONTENT_TYPE_VIDEO') return true;
      const meta = v.metadata?.lockupMetadataViewModel;
      // Rows hold the channel, then views and age. The visible text is cut
      // short ("12K", "3d ago"); the label for screen readers is in full.
      const rows = (meta?.metadata?.contentMetadataViewModel?.metadataRows ?? [])
        .map((row) => (row.metadataParts ?? []).map((p) => ({ text: ytText(p.text), label: p.accessibilityLabel })));
      const ageOf = (p) => [p.label, p.text].find((t) => parseAgo(t, 0));
      const stats = rows.findLast((row) => row.some(ageOf)) ?? [];
      const age = stats.findLast(ageOf);
      const views = stats[stats.indexOf(age) - 1];
      const author = rows.flat().find((p) => p.text && p !== age && p !== views);
      add(v.contentId, ytText(meta?.title), author?.text ?? '', views?.label ?? views?.text, age && ageOf(age));
      return true;
    }
    const v = o.videoRenderer ?? o.gridVideoRenderer;
    if (v) {
      add(
        v.videoId, ytText(v.title), ytText(v.ownerText ?? v.shortBylineText),
        ytText(v.viewCountText ?? v.shortViewCountText), ytText(v.publishedTimeText),
      );
      return true;
    }
    return false;
  });
  return out;
}

// ---------------------------------------------------------------- Instagram and Threads

const metaImage = (m) => {
  const from = m.carousel_media?.[0] ?? m;
  const sizes = from.image_versions2?.candidates ?? [];
  return (sizes.findLast?.((c) => c.width >= 320) ?? sizes[0])?.url ?? null;
};

const metaFollowed = (m, ctx) => m.user?.friendship_status?.following ?? ctx.following;

const isMetaPost = (o) =>
  typeof o.code === 'string' && num(o.taken_at) !== null && typeof o.user?.username === 'string';

function parseInstagram(json, ctx) {
  const out = [];
  const visit = (suggested) => (o) => {
    if (o.ad || o.ad_id || o.is_ad) return true;
    if (o.explore_story) {
      walk(Object.values(o.explore_story), visit(true));
      return true;
    }
    if (!isMetaPost(o)) return false;
    out.push(post('instagram', o.code, {
      url: `https://www.instagram.com/p/${o.code}/`,
      author: `@${o.user.username}`,
      text: o.caption?.text ?? '',
      image: metaImage(o),
      at: o.taken_at * 1000,
      score: o.like_and_view_counts_disabled ? null : num(o.like_count),
      replies: num(o.comment_count),
      followed: suggested ? false : metaFollowed(o, ctx),
    }));
    return true;
  };
  walk(json, visit(false));
  return out;
}

function threadsPost(o, ctx) {
  const info = o.text_post_app_info ?? {};
  const reposted = info.share_info?.reposted_post;
  if (reposted && isMetaPost(reposted)) {
    const original = threadsPost(reposted, ctx);
    return original && { ...original, via: `@${o.user.username}`, followed: true };
  }
  const replyTo = info.reply_to_author?.username;
  if (replyTo && replyTo !== o.user.username) return null;
  return post('threads', o.code, {
    url: `https://www.threads.com/@${o.user.username}/post/${o.code}`,
    author: `@${o.user.username}`,
    text: o.caption?.text ?? '',
    image: metaImage(o),
    at: o.taken_at * 1000,
    score: num(o.like_count),
    replies: num(info.direct_reply_count),
    shares: num(info.repost_count),
    followed: metaFollowed(o, ctx),
  });
}

function parseThreads(json, ctx) {
  const out = [];
  walk(json, (o) => {
    if (o.ad || o.ad_id || o.is_ad) return true;
    if (!isMetaPost(o)) return false;
    out.push(threadsPost(o, ctx));
    return true;
  });
  return out;
}

// ---------------------------------------------------------------- TikTok

function parseTikTok(json, ctx) {
  // Following also loads posts from strangers, by other addresses.
  const following = ctx.following && /\/api\/following\//.test(ctx.requestUrl ?? '');
  const items = Array.isArray(json?.itemList) ? json.itemList : [];
  return items.map((v) => {
    if (!v?.id || !v.author?.uniqueId || v.isAd || v.liveRoomInfo) return null;
    const stats = { ...v.stats, ...v.statsV2 };
    return post('tiktok', v.id, {
      url: `https://www.tiktok.com/@${v.author.uniqueId}/video/${v.id}`,
      author: `@${v.author.uniqueId}`,
      text: v.desc ?? '',
      image: v.video?.cover ?? null,
      at: num(v.createTime) * 1000,
      score: num(stats.diggCount),
      replies: num(stats.commentCount),
      shares: num(stats.shareCount),
      followed: following,
    });
  });
}

// ---------------------------------------------------------------- Bluesky

function parseBluesky(json, ctx) {
  const items = Array.isArray(json?.feed) ? json.feed : [];
  const timeline = /getTimeline/.test(ctx.requestUrl ?? '');
  return items.map(({ post: p, reason, reply }) => {
    const handle = p?.author?.handle;
    const key = /\/app\.bsky\.feed\.post\/(\w+)$/.exec(p?.uri ?? '')?.[1];
    if (!handle || !key) return null;
    const via = reason?.by?.handle ?? null;
    if (!via && reply?.parent?.author && reply.parent.author.handle !== handle) return null;
    const embed = p.embed?.media ?? p.embed;
    // createdAt is whatever the author's app claims; never let it be the future.
    const claimed = Date.parse(p.record?.createdAt);
    const indexed = Date.parse(p.indexedAt);
    return post('bluesky', key, {
      url: `https://bsky.app/profile/${handle}/post/${key}`,
      author: `@${handle}`,
      text: p.record?.text ?? '',
      image: embed?.images?.[0]?.thumb ?? embed?.thumbnail ?? embed?.external?.thumb ?? null,
      at: Math.min(...[claimed, indexed].filter(Number.isFinite)),
      score: num(p.likeCount),
      replies: num(p.replyCount),
      shares: num(p.repostCount),
      followed: Boolean(via || timeline || p.author.viewer?.following),
      via: via && `@${via}`,
    });
  });
}

// ---------------------------------------------------------------- Reddit

function parseReddit(json, ctx) {
  const items = json?.data?.children ?? [];
  return items.map(({ kind, data: d }) => {
    if (kind !== 't3' || d.promoted || d.stickied) return null;
    const image = d.preview?.images?.[0]?.resolutions?.find((r) => r.width >= 216)?.url;
    return post('reddit', d.id, {
      url: `https://www.reddit.com${d.permalink}`,
      author: `u/${d.author}`,
      where: `r/${d.subreddit}`,
      text: d.title,
      image: d.over_18 || d.spoiler ? null : image ?? null,
      at: d.created_utc * 1000,
      score: num(d.score),
      replies: num(d.num_comments),
      followed: ctx.following,
    });
  });
}

// ----------------------------------------------------------------

const PARSERS = {
  x: parseX,
  youtube: parseYouTube,
  instagram: parseInstagram,
  threads: parseThreads,
  tiktok: parseTikTok,
  bluesky: parseBluesky,
  reddit: parseReddit,
};

// ctx: { following: was this the site's own following feed?, now, requestUrl,
//        after: how many posts came before these }
// Adds ctx.undated: posts that were there but had no date it could read.
export function parse(site, json, ctx = {}) {
  ctx.undated = 0;
  ctx.now ??= Date.now();
  ctx.following ??= false;
  ctx.after ??= 0;
  const seen = new Set();
  return PARSERS[site](json, ctx).filter((p) => {
    if (!p || !Number.isFinite(p.at) || seen.has(p.id)) return false;
    seen.add(p.id);
    return true;
  });
}

// Meta prefixes some responses, and streams others as one JSON object per line.
export function parseJson(text) {
  const body = text.replace(/^for\s*\(;;\);/, '');
  try {
    return JSON.parse(body);
  } catch {
    return body.split('\n').flatMap((line) => {
      try {
        return line.trim() ? [JSON.parse(line)] : [];
      } catch {
        return [];
      }
    });
  }
}
