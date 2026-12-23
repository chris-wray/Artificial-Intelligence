import '../sites.js';
import { SORTS, rank } from '../lib/rank.js';
import { deleteEverything, loadPosts, savePosts } from '../lib/store.js';
import { fetchReddit } from '../lib/reddit.js';
import { fetchYouTube } from '../lib/youtube.js';

const { SITES, WINDOWS, startModes, windowStart } = globalThis.UNALGO;
const PAGE = 50;
const $ = (id) => document.getElementById(id);

const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter((c) => c !== null));
  return node;
};

// ------------------------------------------------------------ What to show

// The address bar holds the whole view, so back, bookmarks and new tabs work.
function readView() {
  const q = new URLSearchParams(location.search);
  const pick = (value, allowed, otherwise) => (allowed.includes(value) ? value : otherwise);
  return {
    sort: pick(q.get('sort'), Object.keys(SORTS), 'top'),
    window: pick(q.get('t'), WINDOWS.map((w) => w.id), 'day'),
    site: pick(q.get('site'), SITES.map((s) => s.id), 'all'),
    scope: pick(q.get('from'), ['following', 'everything'], 'following'),
    topic: (q.get('about') ?? '').trim(),
  };
}

let view = readView();
let posts = []; // what the list is drawn from
let saved = []; // what this browser has kept, for the counts beside each site
let shown = PAGE;
let settings = { start: {}, collected: {} };
let siteError = null;
let asking = false;
let youtube = null; // the last answer from all of YouTube: { posts, asked, answered }
const youtubeAsks = new Map(); // under way
const YOUTUBE_FRESH_FOR = 30 * 60e3;

// Top of all of YouTube is asked for, rather than built from what you've seen.
const isAllOfYouTube = (v) => v.site === 'youtube' && v.scope === 'everything' && v.sort === 'top';

const linkTo = (change) => {
  const v = { ...view, ...change };
  const q = new URLSearchParams({ site: v.site, sort: v.sort, t: v.window, from: v.scope });
  if (v.topic && isAllOfYouTube(v)) q.set('about', v.topic);
  return `?${q}`;
};

function viewLink(label, change) {
  const a = el('a', { href: linkTo(change) }, label);
  if (Object.entries(change).every(([k, v]) => view[k] === v)) a.setAttribute('aria-current', 'true');
  return a;
}

// ------------------------------------------------------------ Words

const siteById = (id) => SITES.find((s) => s.id === id);
const windowLabel = (id) => WINDOWS.find((w) => w.id === id).label;
const compact = new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 });
const relative = new Intl.RelativeTimeFormat(undefined, { numeric: 'always' });
const day = (ms) => new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

function ago(ms) {
  const minutes = (Date.now() - ms) / 60e3;
  for (const [unit, size] of [['year', 525600], ['month', 43800], ['week', 10080], ['day', 1440], ['hour', 60]]) {
    if (minutes >= size) return relative.format(-Math.floor(minutes / size), unit);
  }
  return relative.format(-Math.max(1, Math.floor(minutes)), 'minute');
}

function coverage(site) {
  if (site.unreadable) return site.note;
  if (site.id === 'reddit') return 'Asks Reddit directly for its top 100.';
  const c = settings.collected[`${site.id}:${view.window}`];
  if (!c) return site.note ?? 'Only has what you’ve scrolled past.';
  return [failure(site, c), reach(site, c)].filter(Boolean).join(' ');
}

function failure(site, c) {
  if (!c.failed) return null;
  const why = {
    'signed-out': `you were signed out of ${site.name}`,
    unreadable: `UnAlgo couldn’t read the dates on most of ${site.name}’s posts`,
    empty: `${site.name} showed no posts`,
    error: `${site.name} answered with an error`,
    limited: `${site.name} asked it to slow down`,
  }[c.failed] ?? 'it was stopped early';
  return `Found nothing ${ago(c.failedAt)}: ${why}.`;
}

// What the last collection that found anything covers.
function reach(site, c) {
  if (!c.reached) return null;
  const kind = c.floor ? `Posts with ${c.floor.toLocaleString()}+ likes` : site.every ?? 'Every post';
  const complete = c.outcome === 'reached';
  const span = complete
    ? c.since ? `since ${day(c.since)}` : 'the site would show'
    : `back to ${day(c.reached)}, where it stopped`;
  return `${kind} ${span}. Collected ${ago(c.at)}.`;
}

// Says so when a site's list doesn't go back as far as its time range.
function gap() {
  const c = settings.collected[`${view.site}:${view.window}`];
  if (view.scope === 'everything' || !c?.reached || c.outcome === 'reached' || !SORTS[view.sort].windowed) return '';
  return ` Only goes back to ${day(c.reached)}, not the whole ${windowLabel(view.window)}.`;
}

function summary(rows) {
  const mixed = view.site === 'all' && new Set(rows.map((p) => p.site)).size > 1;
  const count = `${rows.length.toLocaleString()} ${rows.length === 1 ? 'post' : 'posts'}`;
  const unit = view.site === 'all' ? null : siteById(view.site).unit;
  const how = {
    new: 'newest first.',
    top: mixed
      ? 'each placed by how it did against others from the same site.'
      : `most ${unit ?? 'votes'} first.`,
    rising: `from the past 24 hours, most ${mixed ? 'votes' : unit ?? 'votes'} per hour first${mixed ? ', compared within each site' : ''}.`,
    discussed: `most replies first${mixed ? ', compared within each site' : ''}.`,
  }[view.sort];
  if (isAllOfYouTube(view) && youtube) {
    const { asked, answered } = youtube;
    const about = view.topic ? ` about “${view.topic}”` : '';
    const count = `${rows.length.toLocaleString()} videos${about}, most views first.`;
    return answered < asked
      ? `${count} YouTube only answered ${answered} of ${asked} searches, so this list has gaps. Try again in an hour or so. No Shorts.`
      : `${count} Merged from ${asked} YouTube searches sorted by views, so a big one can occasionally be missing. No Shorts.`;
  }
  return `${count}, ${how}${gap()}`;
}

// ------------------------------------------------------------ Drawing

function drawControls() {
  $('sorts').replaceChildren(...Object.entries(SORTS).map(([id, s]) => viewLink(s.label, { sort: id })));
  $('windows').replaceChildren(
    ...(SORTS[view.sort].windowed ? WINDOWS.map((w) => viewLink(w.label, { window: w.id })) : []),
  );
  const [mine, everyone] = (view.site !== 'all' && siteById(view.site).scopes) || ['Accounts I follow', 'Everything seen'];
  $('scopes').replaceChildren(viewLink(mine, { scope: 'following' }), viewLink(everyone, { scope: 'everything' }));
  $('topic').hidden = !isAllOfYouTube(view);
  $('about').value = view.topic;
  $('any-topic').hidden = !view.topic;
  $('any-topic').href = linkTo({ topic: '' });
}

// Instagram and Threads won't let other pages embed their images, but the
// extension may fetch them.
async function retryImage(img) {
  img.onerror = () => img.parentElement.remove();
  try {
    const res = await fetch(img.src);
    if (!res.ok) throw new Error();
    const blobUrl = URL.createObjectURL(await res.blob());
    img.onload = () => URL.revokeObjectURL(blobUrl);
    img.src = blobUrl;
  } catch {
    img.parentElement?.remove();
  }
}

function drawPost(p, i) {
  const site = siteById(p.site);
  let thumb = null;
  if (p.image?.startsWith('https://')) {
    const img = el('img', { src: p.image, alt: '', loading: 'lazy', referrerPolicy: 'no-referrer' });
    img.onerror = () => retryImage(img);
    thumb = el('div', { className: 'thumb' }, img);
  }
  const when = el('time', {
    dateTime: new Date(p.at).toISOString(),
    title: p.err ? 'Approximate: YouTube only gives rough dates' : new Date(p.at).toLocaleString(),
  }, ago(p.at));
  const replies = p.replies === null ? null : ` · ${p.replies.toLocaleString()} ${p.replies === 1 ? 'reply' : 'replies'}`;
  return el('li', {},
    el('div', { className: 'rank' }, String(i + 1)),
    el('div', { className: 'score', title: `Counted ${ago(p.seen ?? Date.now())}` },
      ...(p.score === null ? ['hidden'] : [el('b', {}, compact.format(p.score)), site.unit])),
    el('div', {},
      el('a', { className: 'title', href: p.url }, p.text.trim() || `Post by ${p.author}`),
      el('p', { className: 'meta' },
        `${site.name} · ${p.author}${p.where ? ` in ${p.where}` : ''} · `, when, replies,
        p.via ? ` · reposted by ${p.via}` : null)),
    thumb);
}

function drawPosts() {
  const rows = rank(posts, { ...view, now: Date.now() });
  $('posts').replaceChildren(...rows.slice(0, shown).map(drawPost));
  $('more').hidden = rows.length <= shown;
  $('summary').textContent = asking ? `Asking YouTube for its most viewed videos… ${rows.length ? `${rows.length} so far.` : ''}`
    : rows.length ? summary(rows)
    : isAllOfYouTube(view) ? (siteError ? '' : 'YouTube found nothing for this. Try a longer time range.')
    : posts.length
      ? `Nothing saved matches this view. Try a longer time range${view.scope === 'following' ? ', or Everything seen' : ''}, or collect from one of your sites.`
      : 'Nothing here yet. Open one of your sites and scroll, or press Collect.';
  $('warning').hidden = !siteError;
  $('warning').textContent = siteError ?? '';
}

function drawSites() {
  const collectable = SORTS[view.sort].windowed ? view.window : 'day';
  $('sites').replaceChildren(...SITES.map((site) => {
    const count = saved.filter((p) => p.site === site.id).length;
    const only = view.site === site.id;
    const name = site.unreadable
      ? el('div', { className: 'site' }, site.name)
      : el('div', { className: 'site' },
        only ? viewLink(site.name, { site: site.id }) : el('a', { href: linkTo({ site: site.id }) }, site.name),
        el('span', {}, only ? el('a', { href: linkTo({ site: 'all' }) }, 'Show all sites') : count.toLocaleString()));

    const start = site.startDefault
      ? el('label', {}, 'Home opens on',
        el('select', { onchange: (e) => saveStart(site.id, e.target.value) },
          ...startModes(site).map((m) => el('option', {
            value: m.id,
            selected: m.id === (settings.start[site.id] ?? site.startDefault),
          }, m.label))))
      : null;

    const collect = site.collect
      ? el('button', {
        type: 'button',
        className: 'link',
        title: `Opens ${site.name} and scrolls it for you. Keep that tab in front.`,
        onclick: () => chrome.runtime.sendMessage({ type: 'collect', site: site.id, window: collectable }),
      }, `Collect ${windowLabel(collectable)}`)
      : null;

    return el('li', {}, name, el('p', {}, coverage(site), ' ', collect), start);
  }));
}

async function saveStart(site, mode) {
  settings.start = { ...settings.start, [site]: mode };
  await chrome.storage.local.set({ start: settings.start });
}

// ------------------------------------------------------------ Loading

async function askReddit() {
  if (view.site !== 'all' && view.site !== 'reddit') return;
  try {
    await savePosts(await fetchReddit(view));
  } catch {
    siteError = 'Reddit didn’t answer, so its posts may be missing or old. Sign in at old.reddit.com, then reload this page.';
  }
}

// Answers are kept for half an hour, so going back and forth or reloading
// doesn't ask YouTube the same thing again.
async function askYouTube({ window: win, topic }, onProgress) {
  const key = `youtube:${win}:${topic}`;
  const known = (await chrome.storage.session.get(key))[key];
  if (known && Date.now() - known.at < YOUTUBE_FRESH_FOR) return known;
  if (!youtubeAsks.has(key)) {
    const ask = fetchYouTube({ window: win, topic }, onProgress)
      .then(async (answer) => {
        await chrome.storage.session.set({ [key]: { ...answer, at: Date.now() } });
        return answer;
      })
      .finally(() => youtubeAsks.delete(key));
    youtubeAsks.set(key, ask);
  }
  return youtubeAsks.get(key);
}

async function loadAllOfYouTube(current) {
  posts = [];
  youtube = null;
  asking = true;
  drawPosts();
  loadPosts(windowStart(view.window)).then((found) => {
    if (current !== view) return;
    saved = found;
    drawSites();
  });
  let answer;
  try {
    answer = await askYouTube(current, (soFar) => {
      if (current !== view) return;
      posts = soFar;
      drawPosts();
    });
  } catch {
    if (current === view) siteError = 'YouTube turned the searches down, which it does when it gets a lot at once from one place. Try again in an hour or so.';
  }
  if (current !== view) return; // moved on while this was loading
  asking = false;
  youtube = answer ?? null;
  posts = answer?.posts ?? [];
  drawPosts();
}

async function load() {
  const current = view;
  const { start = {}, collected = {} } = await chrome.storage.local.get(['start', 'collected']);
  if (current !== view) return;
  settings = { start, collected };
  siteError = null;
  asking = false;
  const refresh = async () => {
    const { windowed, within } = SORTS[view.sort];
    const found = await loadPosts(windowed ? windowStart(view.window) : within ? windowStart(within) : 0);
    if (current !== view) return; // moved on while this was loading
    posts = saved = found;
    drawPosts();
    drawSites();
  };
  drawControls();
  if (isAllOfYouTube(view)) return loadAllOfYouTube(current);
  await refresh();
  await askReddit();
  await refresh();
}

function show() {
  view = readView();
  shown = PAGE;
  document.title = view.topic && isAllOfYouTube(view) ? `Top: ${view.topic}` : view.site === 'all' ? 'UnAlgo' : `${siteById(view.site).name} on UnAlgo`;
  scrollTo(0, 0);
  load();
}

document.addEventListener('click', (e) => {
  const a = e.target.closest('a');
  if (!a?.getAttribute('href')?.startsWith('?') || e.ctrlKey || e.metaKey || e.shiftKey) return;
  e.preventDefault();
  history.pushState(null, '', a.href);
  show();
});
addEventListener('popstate', show);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) load();
});
$('topic').onsubmit = (e) => {
  e.preventDefault();
  history.pushState(null, '', linkTo({ topic: $('about').value.trim() }));
  show();
};
$('more').onclick = () => {
  shown += PAGE;
  drawPosts();
};
$('delete').onclick = async () => {
  if (!confirm('Delete every post UnAlgo has saved in this browser?')) return;
  await deleteEverything();
  await chrome.storage.local.remove('collected');
  location.reload(); // also forgets which Reddit lists it has just fetched
};

show();
