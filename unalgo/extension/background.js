import './sites.js';
import { parse, parseJson } from './lib/parse.js';
import { savePosts } from './lib/store.js';

const { SITES, windowStart } = globalThis.UNALGO;
const siteById = (id) => SITES.find((s) => s.id === id);

// Fewer posts than this from one like-count floor, and the next lower one is tried.
const ENOUGH = 100;

// The worker can be shut down at any moment, so running jobs live in session storage.
const session = {
  get: async (key) => (await chrome.storage.session.get(key))[key],
  set: (key, value) => chrome.storage.session.set({ [key]: value }),
  remove: (key) => chrome.storage.session.remove(key),
};
const jobKey = (tabId) => `job:${tabId}`;
const originalKey = (tabId, site) => `original:${tabId}:${site}`;

const feedUrl = (params) =>
  `${chrome.runtime.getURL('feed/index.html')}?${new URLSearchParams(params)}`;

chrome.action.onClicked.addListener(() => chrome.tabs.create({ url: feedUrl({}) }));

chrome.tabs.onRemoved.addListener((tabId) => {
  session.remove([jobKey(tabId), ...SITES.map((s) => originalKey(tabId, s.id))]);
});

const handlers = {
  // A page asks how it should behave.
  async hello({ site }, tabId) {
    const { start = {}, barHidden = false } = await chrome.storage.local.get(['start', 'barHidden']);
    return {
      mode: start[site] ?? siteById(site).startDefault ?? 'off',
      barHidden,
      original: (await session.get(originalKey(tabId, site))) ?? false,
      job: (await session.get(jobKey(tabId))) ?? null,
    };
  },

  // "Show me the site's own feed", for this tab only.
  async original({ site, on }, tabId) {
    if (on) await session.set(originalKey(tabId, site), true);
    else await session.remove(originalKey(tabId, site));
  },

  async open({ params }, tabId) {
    await chrome.tabs.update(tabId, { url: feedUrl(params) });
  },

  // Timeline data copied from a page.
  async response({ site, url, text, following }) {
    const posts = parse(site, parseJson(text), {
      following: following || /\/HomeLatestTimeline\b/.test(url),
      requestUrl: url,
    });
    await savePosts(posts);
    // Reposts can be of anything from any year, so only people's own posts say
    // how far back a feed has got.
    const own = posts.filter((p) => p.followed && !p.via);
    return { count: posts.length, newest: own.length ? Math.max(...own.map((p) => p.at)) : null };
  },

  // Sent by the UnAlgo page: open a tab and scroll the site back in time.
  async collect({ site, window: win }) {
    const now = Date.now();
    const steps = siteById(site).collect(win, now);
    const tab = await chrome.tabs.create({ url: 'about:blank', active: true });
    await session.set(jobKey(tab.id), {
      site, window: win, since: windowStart(win, now), steps, step: 0, count: 0,
    });
    await chrome.tabs.update(tab.id, { url: steps[0].url });
  },

  // The page finished one step. outcome: 'reached' the start of the window,
  // 'ended' (nothing more to load), 'limited' or 'stopped'.
  async 'step-done'({ outcome, count, reached }, tabId) {
    const job = await session.get(jobKey(tabId));
    if (!job) return { next: null };
    const total = job.count + count;
    if (outcome === 'ended' && total < ENOUGH && job.step + 1 < job.steps.length) {
      const next = { ...job, step: job.step + 1, count: total };
      await session.set(jobKey(tabId), next);
      await chrome.tabs.update(tabId, { url: next.steps[next.step].url });
      return { next: true };
    }
    await session.remove(jobKey(tabId));
    const { collected = {} } = await chrome.storage.local.get('collected');
    collected[`${job.site}:${job.window}`] = {
      at: Date.now(), outcome, reached, since: job.since, floor: job.steps[job.step].floor,
    };
    await chrome.storage.local.set({ collected });
    return { next: null, total };
  },
};

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  handlers[message.type](message, sender.tab?.id).then(
    (value) => reply(value ?? null),
    (error) => {
      console.error('UnAlgo:', message.type, error);
      reply(null);
    },
  );
  return true;
});
