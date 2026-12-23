import '../sites.js';
import { SORTS, rank } from '../lib/rank.js';
import { deleteEverything, loadPosts, savePosts } from '../lib/store.js';
import { fetchReddit } from '../lib/reddit.js';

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
  };
}

let view = readView();
let posts = [];
let shown = PAGE;
let settings = { start: {}, collected: {} };
let redditError = null;

const linkTo = (change) => {
  const v = { ...view, ...change };
  return `?${new URLSearchParams({ site: v.site, sort: v.sort, t: v.window, from: v.scope })}`;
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
  if (!c?.reached || c.outcome === 'reached' || !SORTS[view.sort].windowed) return '';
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
  return `${count}, ${how}${gap()}`;
}

// ------------------------------------------------------------ Drawing

function drawControls() {
  $('sorts').replaceChildren(...Object.entries(SORTS).map(([id, s]) => viewLink(s.label, { sort: id })));
  $('windows').replaceChildren(
    ...(SORTS[view.sort].windowed ? WINDOWS.map((w) => viewLink(w.label, { window: w.id })) : []),
  );
  $('scopes').replaceChildren(
    viewLink('Accounts I follow', { scope: 'following' }),
    viewLink('Everything seen', { scope: 'everything' }),
  );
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
  $('summary').textContent = rows.length
    ? summary(rows)
    : posts.length
      ? `Nothing saved matches this view. Try a longer time range${view.scope === 'following' ? ', or Everything seen' : ''}, or collect from one of your sites.`
      : 'Nothing here yet. Open one of your sites and scroll, or press Collect.';
  $('warning').hidden = !redditError;
  $('warning').textContent = redditError ?? '';
}

function drawSites() {
  const collectable = SORTS[view.sort].windowed ? view.window : 'day';
  $('sites').replaceChildren(...SITES.map((site) => {
    const count = posts.filter((p) => p.site === site.id).length;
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
  redditError = null;
  if (view.site !== 'all' && view.site !== 'reddit') return;
  try {
    await savePosts(await fetchReddit(view));
  } catch {
    redditError = 'Reddit didn’t answer, so its posts may be missing or old. Sign in at old.reddit.com, then reload this page.';
  }
}

async function load() {
  const current = view;
  const { start = {}, collected = {} } = await chrome.storage.local.get(['start', 'collected']);
  settings = { start, collected };
  const refresh = async () => {
    const { windowed, within } = SORTS[view.sort];
    const found = await loadPosts(windowed ? windowStart(view.window) : within ? windowStart(within) : 0);
    if (current !== view) return; // moved on while this was loading
    posts = found;
    drawPosts();
    drawSites();
  };
  drawControls();
  await refresh();
  await askReddit();
  await refresh();
}

function show() {
  view = readView();
  shown = PAGE;
  document.title = view.site === 'all' ? 'UnAlgo' : `${siteById(view.site).name} on UnAlgo`;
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
