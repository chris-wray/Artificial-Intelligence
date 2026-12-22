// The whole ranking. There is no other file that decides order.
import '../sites.js';

const { windowStart } = globalThis.UNALGO;
const HOUR = 3600e3;

export const SORTS = {
  top: { label: 'Top', value: (p) => p.score, windowed: true },
  new: { label: 'New', value: (p) => p.at },
  rising: {
    label: 'Rising',
    // Votes per hour over the last day. Under an hour old counts as an hour,
    // so three likes in the first minute doesn't win.
    value: (p, now) => (p.score === null ? null : p.score / Math.max((now - p.at) / HOUR, 1)),
    within: 'day',
  },
  discussed: { label: 'Most discussed', value: (p) => p.replies, windowed: true },
};

// posts → the same posts, filtered and in order.
// site: an id, or 'all'. scope: 'following' or 'everything'.
export function rank(posts, { sort, window: win, site = 'all', scope = 'following', now = Date.now() }) {
  const { value, windowed, within } = SORTS[sort];
  const since = windowed ? windowStart(win, now) : within ? windowStart(within, now) : 0;

  const rows = [];
  for (const post of posts) {
    if (post.at < since || (site !== 'all' && post.site !== site)) continue;
    if (scope === 'following' && !post.followed) continue;
    const v = value(post, now);
    if (v !== null && v !== undefined) rows.push({ post, v });
  }
  rows.sort((a, b) => b.v - a.v || b.post.at - a.post.at);

  // A thousand YouTube views and a thousand Bluesky likes are not the same
  // thing. With several sites in one list, a post is placed by how it did
  // against others from its own site: top 1% before top 5%.
  if (sort !== 'new' && new Set(rows.map((r) => r.post.site)).size > 1) {
    const bySite = Map.groupBy(rows, (r) => r.post.site);
    for (const group of bySite.values()) {
      let tie = 0;
      group.forEach((r, i) => {
        if (r.v !== group[tie].v) tie = i;
        r.place = (tie + 0.5) / group.length;
      });
    }
    rows.sort((a, b) => a.place - b.place || b.post.at - a.post.at);
  }
  return rows.map((r) => r.post);
}
