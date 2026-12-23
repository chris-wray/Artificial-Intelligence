// The most viewed videos on all of YouTube. YouTube's own search can sort by
// views within a time range, but only for a search, so this makes many broad
// ones and merges them. Signed out, so it's the same list for everyone and
// stays out of your YouTube history.
import { parse } from './parse.js';

// Chosen by measuring: of about 85 searches made on 23 December 2026, these
// found nearly all of the 50 most viewed videos the whole lot turned up. A
// day's videos are more scattered than a week's and need the second list too.
const BROAD = ['full episode', 'official trailer', 'video', 'ep', 'a', 'I', 'song', 'my', 'official', 'game', 'to', 'world',
  'la', 'में', 'в', 'và'];
const FOR_A_DAY = ['live', 'food', 'new', 'is', 'part', 'this', 'teaser', 'in', 'episode', 'day', 'de', 'roblox', 'first', 'vlog', 'car'];

// Within one topic a few differently worded searches reach past the first 20.
const aboutTopic = (topic) => [topic, `${topic} video`, `${topic} new`, `${topic} best`];

// The numbers YouTube's search filters use. It has no "past hour".
const UPLOADED = { hour: 2, day: 2, week: 3, month: 4, year: 5 };
const AT_ONCE = 2;
const PAUSE = 250; // ms

// The "sp" part of a YouTube search address: sort by views, videos only, and
// the upload date if there is one.
export function searchFilter(win) {
  const date = UPLOADED[win];
  const filters = [...(date ? [0x08, date] : []), 0x10, 1];
  return btoa(String.fromCharCode(0x08, 3, 0x12, filters.length, ...filters));
}

export const searchUrl = (query, win) =>
  `https://www.youtube.com/results?${new URLSearchParams({ search_query: query, sp: searchFilter(win), hl: 'en' })}`;

export function searchesFor(win, topic) {
  if (topic) return aboutTopic(topic);
  const year = String(new Date().getFullYear());
  return [...BROAD, year, ...(win === 'hour' || win === 'day' ? FOR_A_DAY : [])];
}

async function search(query, win) {
  const res = await fetch(searchUrl(query, win), { credentials: 'omit' });
  if (!res.ok) throw new Error(`YouTube answered ${res.status}`);
  const data = /ytInitialData\s*=\s*(\{[\s\S]*?\});<\/script>/.exec(await res.text())?.[1];
  if (!data) throw new Error('YouTube sent a page without results');
  return parse('youtube', JSON.parse(data));
}

// Asks gently: two at a time with a pause between, and gives up as soon as
// YouTube turns two down in a row, which it does to anyone asking too fast.
// onProgress gets the posts found so far. Returns { posts, asked, answered },
// or throws if YouTube answered nothing.
export async function fetchYouTube({ window: win, topic }, onProgress = () => {}) {
  const waiting = searchesFor(win, topic);
  const asked = waiting.length;
  const found = new Map();
  let answered = 0;
  let refusals = 0;
  let problem;
  const work = async () => {
    while (waiting.length && refusals < 2) {
      try {
        for (const p of await search(waiting.shift(), win)) found.set(p.id, p);
        answered++;
        refusals = 0;
        onProgress([...found.values()]);
      } catch (e) {
        problem = e;
        refusals++;
      }
      await new Promise((r) => setTimeout(r, PAUSE));
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, work));
  if (!answered) throw problem;
  return { posts: [...found.values()], asked, answered };
}
