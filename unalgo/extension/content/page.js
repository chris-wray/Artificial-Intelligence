// Runs alongside each supported site: sends the home page to the feed you
// chose, shows the sort bar, and passes timeline data to the background.
(() => {
  const { siteFor, startUrl, WINDOWS } = globalThis.UNALGO;
  const site = siteFor(location);
  if (!site) return;

  const here = () => new URL(location.href);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  const loaded = Date.now();
  let state = { mode: 'off', barHidden: false, original: false, job: null };
  let refused = false; // the site sent us back to its own feed
  let timer;

  // Resolves to null once the extension has been reloaded or removed.
  let gone = false;
  async function ask(message) {
    try {
      return await chrome.runtime.sendMessage(message);
    } catch {
      clearInterval(timer);
      gone = true;
      drawBar();
      return null;
    }
  }

  // ------------------------------------------------------------ Redirect

  const cover = document.createElement('style');
  cover.textContent = 'html { visibility: hidden !important }';

  // Times this tab was sent away from home in the last minute without you
  // touching the page in between.
  const recentSends = () =>
    JSON.parse(sessionStorage.getItem('unalgo-sent') ?? '[]').filter((t) => Date.now() - t < 60_000);
  for (const type of ['pointerdown', 'keydown']) {
    window.addEventListener(type, (e) => e.isTrusted && sessionStorage.removeItem('unalgo-sent'), true);
  }

  function go(url) {
    sessionStorage.setItem('unalgo-sent', JSON.stringify([...recentSends(), Date.now()]));
    location.replace(url);
  }

  async function onNavigate() {
    const url = here();
    const home = site.isHome(url);
    if (home && site.startDefault) {
      // Keep the ranked feed off screen for the moment it takes to decide.
      document.documentElement.append(cover);
      setTimeout(() => cover.remove(), 1500);
    }
    state = (await ask({ type: 'hello', site: site.id })) ?? state;

    if (home && !state.original && !state.job) {
      const target = startUrl(site, state.mode, url);
      if (target && target !== url.href) {
        // Back here twice in a row means the site won't have it. Give up
        // rather than loop.
        if (recentSends().length < 2) return go(target);
        refused = true;
      }
    }
    cover.remove();
    drawBar();
  }

  // ------------------------------------------------------------ Timeline data

  // newest: how far back the feed has got, from the newest post in each batch.
  // waiting: when each request the site is still waiting on was made.
  const progress = { count: 0, undated: 0, newest: null, answered: 0, waiting: [], refusal: null, signedOut: false };

  async function forward(page, url, status, text) {
    if (status >= 400) progress.refusal = status;
    if (status !== 200) return;
    progress.refusal = null;
    // More of a feed you've since left isn't from the one you're on now.
    const more = !text.includes('"twoColumnBrowseResultsRenderer"');
    const following = site.isNewest(here()) && (!more || site.isNewest(new URL(page)));
    await started;
    // While collecting, "3 days ago" is counted from one fixed moment, so
    // videos keep their order from one batch to the next.
    const now = state.job ? loaded : Date.now();
    const got = await ask({ type: 'response', site: site.id, url, text, following, now, after: progress.count });
    progress.undated += got?.undated ?? 0;
    if (!got?.count) return;
    progress.count += got.count;
    progress.answered = Date.now();
    if (got.newest) progress.newest = Math.min(progress.newest ?? Infinity, got.newest);
  }

  window.addEventListener('message', (e) => {
    if (e.source !== window) return;
    if (e.data?.unalgo === 'request') progress.waiting.push(Date.now());
    if (e.data?.unalgo !== 'response') return;
    progress.waiting.shift();
    forward(e.data.page, e.data.url, e.data.status, e.data.text);
  });

  // The first screenful often arrives inside the page rather than as a request.
  function readInline() {
    for (const script of document.scripts) {
      const text = script.textContent;
      if (site.id === 'youtube') {
        if (/"LOGGED_IN":\s*false/.test(text)) progress.signedOut = true;
        const data = /ytInitialData(?:"\])?\s*=\s*(\{[\s\S]*\})\s*;?\s*$/.exec(text)?.[1];
        if (data) forward(location.href, location.href, 200, data);
      } else if (script.type === 'application/json' && text.includes('"taken_at"')) {
        forward(location.href, location.href, 200, text);
      }
    }
  }

  // YouTube puts a "Most relevant" shelf above the newest-first list.
  function hideRankedShelf() {
    if (site.id !== 'youtube' || !site.isNewest(here())) return;
    for (const shelf of document.querySelectorAll('ytd-rich-section-renderer')) {
      const title = shelf.querySelector('#title')?.textContent ?? '';
      if (/most relevant/i.test(title)) shelf.style.display = 'none';
    }
  }

  // ------------------------------------------------------------ Collecting

  const MAX_SCROLLS = 400;
  const GIVE_UP_AFTER = 12_000;
  const LONGEST_WAIT = 45_000; // for a request the site has made but not had answered
  let stopped = false;

  async function collect(job) {
    const { since, steps, step } = job;
    const { pathname } = new URL(steps[step].url);
    progress.answered = Date.now();
    for (let i = 0; i < MAX_SCROLLS; i++) {
      drawBar();
      await sleep(1100 + Math.random() * 700);
      // Sites stop loading in a tab you can't see. Wait for you to come back.
      while (document.hidden && !stopped) {
        await sleep(500);
        progress.answered = Date.now();
      }
      if (gone) return;
      if (stopped || here().pathname !== pathname) return finish('stopped'); // you pressed Stop, or left
      if (progress.refusal === 429) return finish('limited');
      if (progress.newest !== null && progress.newest <= since) return finish('reached');
      const now = Date.now();
      progress.waiting = progress.waiting.filter((t) => now - t < LONGEST_WAIT);
      if (!progress.waiting.length && now - progress.answered > GIVE_UP_AFTER) return finish('ended');
      // Already at the bottom and nothing's coming: some sites only notice a
      // scroll that moves, so step back first.
      if (!progress.waiting.length && !progress.refusal && now - progress.answered > 4000) {
        window.scrollBy(0, -300);
        await sleep(80);
      }
      window.scrollTo(0, document.documentElement.scrollHeight);
    }
    return finish('far-enough');
  }

  async function finish(outcome) {
    const { count, newest, undated, signedOut, refusal } = progress;
    if (outcome === 'ended') {
      if (refusal) outcome = 'error';
      else if (undated > count) outcome = 'unreadable';
      else if (!count) outcome = signedOut ? 'signed-out' : 'empty';
    }
    const answer = await ask({ type: 'step-done', outcome, count, reached: newest });
    if (!answer || answer.next) return;
    state.finished = { ...state.job, outcome: answer.outcome, total: answer.total };
    state.job = null;
    drawBar();
  }

  // ------------------------------------------------------------ The bar

  const bar = document.createElement('unalgo-bar');
  const root = bar.attachShadow({ mode: 'closed' });

  const el = (tag, props, ...children) => {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children);
    return node;
  };

  const button = (label, onclick, props = {}) => {
    const node = el('button', { type: 'button', onclick, ...props }, label);
    if (props.current) node.setAttribute('aria-current', 'true');
    return node;
  };

  const shortDay = (ms) => new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const windowLabel = (id) => WINDOWS.find((w) => w.id === id).label;
  const openUnalgo = (params) => ask({ type: 'open', params });

  async function leaveOriginal(then) {
    await ask({ type: 'original', site: site.id, on: false });
    then();
  }

  async function showOriginal() {
    await ask({ type: 'original', site: site.id, on: true });
    // Old Reddit's home is still old Reddit; its own feed lives on the main site.
    location.assign(`https://${site.hosts[0]}/`);
  }

  function collectingBar({ window: win, count }) {
    const total = (count + progress.count).toLocaleString();
    const back = progress.newest ? `, back to ${shortDay(progress.newest)}` : '';
    return [
      el('p', {}, `Collecting ${windowLabel(win)} from ${site.name}: ${total} posts${back}. Stay on this tab; it pauses if you leave.`),
      button('Stop', () => { stopped = true; }),
    ];
  }

  function finishedBar({ window: win, outcome, total }) {
    const kept = `${total.toLocaleString()} posts`;
    const back = progress.newest ? `, back to ${shortDay(progress.newest)}` : '';
    const said = {
      reached: `Done. Collected ${kept} from ${site.name}.`,
      ended: `${site.name} stopped loading older posts. Collected ${kept}${back}.`,
      error: `${site.name} answered with an error, so this stopped early. Kept ${kept}${back}.`,
      'far-enough': `That’s as far back as UnAlgo goes in one run. Collected ${kept}${back}.`,
      limited: `${site.name} stopped sending posts. Kept ${kept}${back}. Wait 15 minutes before trying again.`,
      stopped: `Stopped. Kept ${kept}${back}.`,
      'signed-out': `You’re signed out of ${site.name}. Sign in, then try again.`,
      unreadable: `UnAlgo couldn’t read the dates on most of ${site.name}’s posts, so it skipped them. If ${site.name} isn’t in English, switch it to English and try again. If it is, UnAlgo needs an update.`,
      empty: `UnAlgo found no posts on this page. Check that you’re signed in and that ${site.name} shows posts here, then try again.`,
    }[outcome];
    const items = [el('p', {}, said)];
    if (total) items.push(button(`See Top, ${windowLabel(win)}`, () => openUnalgo({ site: site.id, sort: 'top', t: win })));
    if (!['reached', 'far-enough'].includes(outcome)) items.push(button('Try again', () => ask({ type: 'collect', site: site.id, window: win, again: true })));
    return items;
  }

  function sortBar(url) {
    const items = [button('UnAlgo', () => openUnalgo({}), { className: 'name', title: 'All your sites in one list' })];
    if (refused) items.push(el('p', {}, site.refused ?? `${site.name} went back to its own feed.`));

    if (site.startDefault) {
      items.push(button(site.newestLabel || 'Newest', () => leaveOriginal(() => go(site.newest(url))), {
        current: site.isNewest(url),
      }));
    }

    if (!site.unreadable) {
      const shown = site.currentTop?.(url);
      items.push(el('span', { className: 'label' }, 'Top'));
      for (const w of WINDOWS) {
        const open = site.top
          ? () => leaveOriginal(() => location.assign(site.top(url, w.id)))
          : () => openUnalgo({ site: site.id, sort: 'top', t: w.id });
        items.push(button(w.short, open, { title: `Top, ${w.label}`, current: shown === w.id }));
      }
    }
    if (state.mode !== 'off' && !state.original && !refused) {
      items.push(button(`${site.name}’s feed`, showOriginal, { className: 'quiet', title: 'Show the original feed in this tab' }));
    }
    items.push(button('Hide', () => setHidden(true), { className: 'quiet', title: 'Shrink this bar' }));
    return items;
  }

  function setHidden(barHidden) {
    if (!chrome.runtime?.id) return void ask({}); // the extension has gone
    state.barHidden = barHidden;
    chrome.storage.local.set({ barHidden });
    drawBar();
  }

  function drawBar() {
    const url = here();
    const busy = state.job || state.finished;
    if (!busy && !site.isListing(url)) return bar.remove();

    const contents = gone ? [el('p', {}, 'UnAlgo was updated or turned off. Reload this page to use it here.')]
      : state.job ? collectingBar(state.job)
      : state.finished ? finishedBar(state.finished)
      : state.barHidden ? [button('UnAlgo', () => setHidden(false), { className: 'name', title: 'Show sorting' })]
      : sortBar(url);
    root.replaceChildren(el('style', { textContent: CSS }), el('div', { role: 'toolbar', ariaLabel: 'UnAlgo sorting' }, ...contents));
    if (!bar.isConnected) document.documentElement.append(bar);
  }

  const CSS = `
    :host { all: initial; position: fixed; z-index: 2147483646; inset: auto 0 12px; display: flex; justify-content: center; pointer-events: none }
    div { pointer-events: auto; display: flex; align-items: center; gap: 2px; max-width: calc(100vw - 24px); overflow-x: auto; box-sizing: border-box;
      padding: 4px; border-radius: 8px; background: #16202c; color: #e6edf5; box-shadow: 0 2px 12px rgb(0 0 0 / .35);
      font: 13px/1.3 Verdana, "DejaVu Sans", Geneva, sans-serif; white-space: nowrap }
    button { all: unset; cursor: pointer; padding: 7px 9px; border-radius: 5px }
    button:hover { background: #2a3848 }
    button:focus-visible { outline: 2px solid #8fbcff; outline-offset: -2px }
    button[aria-current] { background: #8fbcff; color: #0d1620 }
    .name { font-weight: bold }
    .label { padding: 0 2px 0 10px; color: #a9b8c8 }
    .quiet { color: #a9b8c8 }
    p { margin: 0; padding: 7px 9px; white-space: normal }
  `;

  // ------------------------------------------------------------ Start

  let last = location.href;
  const started = onNavigate();

  timer = setInterval(() => {
    if (location.href !== last) {
      last = location.href;
      if (!state.job) {
        state.finished = null;
        onNavigate();
      }
    }
    hideRankedShelf();
  }, 400);

  const ready = async () => {
    readInline();
    await started;
    drawBar();
    if (state.job) collect(state.job);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready);
  else ready();
})();
