// Made-up posts in each site's real response shape. The shapes follow what
// gallery-dl, yt-dlp and youtubei.js read from these same endpoints.

const EPOCH = 1288834974657n;
let serial = 0n;
export const tweetId = (at) => String(((BigInt(at) - EPOCH) << 22n) + (serial++ % 4096n));

export function tweet({ at, author, text, likes, replies = 0, reposts = 0, following = true, extra = {}, image }) {
  const id = tweetId(at);
  return {
    __typename: 'Tweet',
    rest_id: id,
    core: { user_results: { result: {
      __typename: 'User', rest_id: '1',
      core: { screen_name: author, name: author },
      relationship_perspectives: { following },
    } } },
    legacy: {
      id_str: id, full_text: text, favorite_count: likes, reply_count: replies, retweet_count: reposts,
      entities: image ? { media: [{ media_url_https: image }] } : {}, ...extra,
    },
  };
}

export const xEntry = (result, item = {}) => ({
  entryId: `tweet-${result.rest_id}`,
  content: { itemContent: { itemType: 'TimelineTweet', tweet_results: { result }, ...item } },
});

export const xSearchResponse = (entries) => ({
  data: { search_by_raw_query: { search_timeline: { timeline: {
    instructions: [{ type: 'TimelineAddEntries', entries }],
  } } } },
});

// label: the full wording, which YouTube gives screen readers when the visible text is short.
export const ytVideo = ({ id, title, channel, views, ago, label }) => ({
  richItemRenderer: { content: { lockupViewModel: {
    contentId: id,
    contentType: 'LOCKUP_CONTENT_TYPE_VIDEO',
    metadata: { lockupMetadataViewModel: {
      title: { content: title },
      metadata: { contentMetadataViewModel: { metadataRows: [
        { metadataParts: [{ text: { content: channel } }] },
        { metadataParts: [{ text: { content: views } }, { text: { content: ago }, ...(label && { accessibilityLabel: label }) }] },
      ] } },
    } },
  } } },
});

export const ytBrowse = (items) => ({
  contents: { twoColumnBrowseResultsRenderer: { tabs: [{ tabRenderer: { content: { richGridRenderer: { contents: items } } } }] } },
});

export const igMedia = ({ code, at, user, text, likes, comments = 0, following = true, image, extra = {} }) => ({
  code, taken_at: Math.floor(at / 1000), like_count: likes, comment_count: comments,
  user: { username: user, friendship_status: { following } },
  caption: { text },
  image_versions2: { candidates: image ? [{ url: image, width: 1080 }, { url: image, width: 640 }, { url: image, width: 240 }] : [] },
  ...extra,
});

export const igTimeline = (nodes) => ({
  data: { xdt_api__v1__feed__timeline__connection: { edges: nodes.map((node) => ({
    node: { media: null, ad: null, explore_story: null, ...node },
  })) } },
});

export const threadsThread = (posts) => ({
  data: { feedData: { edges: posts.map((post) => ({ node: { text_post_app_thread: { thread_items: [{ post }] } } })) } },
});

export const redditListing = (posts) => ({
  kind: 'Listing',
  data: { children: posts.map((p, i) => ({ kind: 't3', data: {
    id: p.id ?? `r${i}`, title: p.title, author: p.author, subreddit: p.sub, created_utc: p.at / 1000,
    score: p.score, num_comments: p.comments ?? 0, permalink: `/r/${p.sub}/comments/r${i}/`, ...p.extra,
  } })) },
});

export const bskyFeed = (items) => ({
  cursor: 'x',
  feed: items.map(({ rkey, at, handle, text, likes, replies = 0, reason, reply }) => ({
    post: {
      uri: `at://did:plc:abc/app.bsky.feed.post/${rkey}`,
      author: { handle, viewer: {} },
      record: { text, createdAt: new Date(at).toISOString() },
      indexedAt: new Date(at).toISOString(),
      likeCount: likes, replyCount: replies, repostCount: 0,
    },
    ...(reason && { reason }),
    ...(reply && { reply }),
  })),
});
