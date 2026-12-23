// Reddit can already answer "top of the week", so ask it directly instead of
// waiting for you to scroll past things. Uses your signed-in session: Reddit
// stopped answering signed-out requests in 2026.
import { parse } from './parse.js';

const FRESH_FOR = 10 * 60e3;
const fetched = new Map();

// Returns posts, or throws if Reddit wouldn't answer.
export async function fetchReddit({ sort, window: win, scope }) {
  const listing = sort === 'new' ? 'new' : sort === 'rising' ? 'rising' : 'top';
  // r/all only exists on old Reddit now.
  const path = scope === 'everything' ? `/r/all/${listing}.json` : `/${listing}.json`;
  const query = new URLSearchParams({ limit: 100, raw_json: 1 });
  if (listing === 'top') query.set('t', win);
  const url = `${path}?${query}`;

  if (Date.now() - fetched.get(url) < FRESH_FOR) return [];
  // Reddit is closing old Reddit to some accounts, so try the main site next.
  let res;
  for (const host of ['old.reddit.com', 'www.reddit.com']) {
    res = await fetch(`https://${host}${url}`, { credentials: 'include' });
    if (res.ok) break;
  }
  if (!res.ok) throw new Error(`Reddit answered ${res.status}`);
  const posts = parse('reddit', await res.json(), { following: scope !== 'everything' });
  fetched.set(url, Date.now());
  return posts;
}
