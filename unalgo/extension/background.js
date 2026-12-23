import './sites.js';
import { parse, parseJson } from './lib/parse.js';
import { savePosts } from './lib/store.js';

const { SITES, windowStart } = globalThis.UNALGO;
const siteById = (id) => SITES.find((s) => s.id === id);

// A job waits this long for its page to open, for instance behind a sign-in.
const JOB_WAITS = 5 * 60e3;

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
    // A job is for one opening of one page. Whatever you open in that tab
    // afterwards is yours, and must not start scrolling by itself.
    let job = (await session.get(jobKey(tabId))) ?? null;
    if (job) {
      const mine = job.site === site && !job.begun && Date.now() - job.at < JOB_WAITS;
      if (mine) await session.set(jobKey(tabId), { ...job, begun: true });
      else {
        await session.remove(jobKey(tabId));
        job = null;
      }
    }
    return {
      mode: start[site] ?? siteById(site).startDefault ?? 'off',
      barHidden,
      original: (await session.get(originalKey(tabId, site))) ?? false,
      job,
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
  async response({ site, url, text, following, now, after }) {
    const ctx = { following: following || /\/HomeLatestTimeline\b/.test(url), requestUrl: url, now, after };
    const posts = parse(site, parseJson(text), ctx);
    await savePosts(posts);
    // Reposts can be of anything from any year, so only people's own posts say
    // how far back a feed has got.
    const own = posts.filter((p) => p.followed && !p.via);
    return {
      count: posts.length,
      undated: ctx.undated,
      newest: own.length ? Math.max(...own.map((p) => p.at)) : null,
    };
  },

  // Open a tab and scroll the site back in time. again: reuse the tab asking.
  async collect({ site, window: win, again }, tabId) {
    const now = Date.now();
    const steps = siteById(site).collect(win, now);
    const id = again ? tabId : (await chrome.tabs.create({ url: 'about:blank', active: true })).id;
    await session.set(jobKey(id), {
      site, window: win, since: windowStart(win, now), steps, step: 0, count: 0, at: now,
    });
    await chrome.tabs.update(id, { url: steps[0].url });
  },

  // The page finished one step. outcome: 'reached' the start of the window,
  // 'far-enough', 'ended' (nothing more loaded), 'limited', 'error',
  // 'unreadable', 'stopped', or, having found nothing, 'signed-out' or 'empty'.
  async 'step-done'({ outcome, count, reached }, tabId) {
    const job = await session.get(jobKey(tabId));
    if (!job) return { next: null, total: count, outcome };
    const total = job.count + count;
    if (['ended', 'empty'].includes(outcome) && total < ENOUGH && job.step + 1 < job.steps.length) {
      const next = { ...job, step: job.step + 1, count: total, begun: false, at: Date.now() };
      await session.set(jobKey(tabId), next);
      await chrome.tabs.update(tabId, { url: next.steps[next.step].url });
      return { next: true };
    }
    await session.remove(jobKey(tabId));
    if (outcome === 'empty' && total) outcome = 'ended'; // an earlier step found some
    const { collected = {} } = await chrome.storage.local.get('collected');
    const key = `${job.site}:${job.window}`;
    // Finding nothing doesn't undo what an earlier run found.
    collected[key] = reached
      ? { at: Date.now(), outcome, reached, since: job.since, floor: job.steps[job.step].floor }
      : { ...collected[key], failed: outcome, failedAt: Date.now() };
    await chrome.storage.local.set({ collected });
    return { next: null, total, outcome };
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
