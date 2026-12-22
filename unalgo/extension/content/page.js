// Runs alongside each supported site: sends the home page to the feed you
// chose, shows the sort bar, and passes timeline data to the background.
(() => {
  const { siteFor, startUrl, WINDOWS } = globalThis.UNALGO;
  const site = siteFor(location);
  if (!site) return;

  const here = () => new URL(location.href);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  let state = { mode: 'off', barHidden: false, original: false, job: null };
  let refused = false; // the site sent us back to its own feed
  let timer;

  // Resolves to null once the extension has been reloaded or removed.
  async function ask(message) {
    try {
      return await chrome.runtime.sendMessage(message);
    } catch {
      clearInterval(timer);
      bar.remove();
      return null;
    }
  }

  // ------------------------------------------------------------ Redirect

  const cover = document.createElement('style');
  cover.textContent = 'html { visibility: hidden !important }';

  // Times this tab was sent away from home in the last ten seconds.
  const recentSends = () =>
    JSON.parse(sessionStorage.getItem('unalgo-sent') ?? '[]').filter((t) => Date.now() - t < 10_000);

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
        // rather than loop. Once could just be you clicking Home.
        if (recentSends().length < 2) return go(target);
        refused = true;
      }
    }
    cover.remove();
    drawBar();
  }

  // ------------------------------------------------------------ Timeline data

  const progress = { count: 0, newest: null, answered: 0, limited: false };

  async function forward(url, status, text) {
    if (status === 429) progress.limited = true;
    if (status !== 200) return;
    const following = site.isNewest(here());
    const got = await ask({ type: 'response', site: site.id, url, text, following });
    if (!got?.count) return;
    progress.count += got.count;
    progress.answered = Date.now();
    if (got.newest) progress.newest = Math.min(progress.newest ?? Infinity, got.newest);
  }

  window.addEventListener('message', (e) => {
    if (e.source !== window || e.data?.unalgo !== 'response') return;
    forward(e.data.url, e.data.status, e.data.text);
  });

  // The first screenful often arrives inside the page rather than as a request.
  function readInline() {
    for (const script of document.scripts) {
      const text = script.textContent;
      if (site.id === 'youtube') {
        const data = /ytInitialData\s*=\s*(\{[\s\S]*\})\s*;?\s*$/.exec(text)?.[1];
        if (data) forward(location.href, 200, data);
      } else if (script.type === 'application/json' && text.includes('"taken_at"')) {
        forward(location.href, 200, text);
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
  let stopped = false;

  async function collect(job) {
    const { since, steps, step } = job;
    if (here().pathname !== new URL(steps[step].url).pathname) return finish('stopped');
    progress.answered = Date.now();
    for (let i = 0; i < MAX_SCROLLS; i++) {
      drawBar();
      await sleep(1100 + Math.random() * 700);
      if (stopped) return finish('stopped');
      if (progress.limited) return finish('limited');
      if (progress.newest !== null && progress.newest <= since) return finish('reached');
      if (Date.now() - progress.answered > GIVE_UP_AFTER) return finish('ended');
      window.scrollTo(0, document.documentElement.scrollHeight);
    }
    return finish('limited');
  }

  async function finish(outcome) {
    const { count, newest } = progress;
    const answer = await ask({ type: 'step-done', outcome, count, reached: newest });
    if (!answer || answer.next) return;
    state.finished = { ...state.job, outcome, total: answer.total };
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
    const back = progress.newest
      ? `, back to ${new Date(progress.newest).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`
      : '';
    return [
      el('p', {}, `Collecting ${windowLabel(win)} from ${site.name}: ${total} posts${back}. Keep this tab in front.`),
      button('Stop', () => { stopped = true; }),
    ];
  }

  function finishedBar({ window: win, outcome, total }) {
    const said = {
      reached: `Done. Collected ${total.toLocaleString()} posts from ${site.name}.`,
      ended: `${site.name} had nothing older to show. Collected ${total.toLocaleString()} posts.`,
      limited: `${site.name} stopped sending posts. Kept ${total.toLocaleString()}; try again in 15 minutes for more.`,
      stopped: `Stopped. Kept ${total.toLocaleString()} posts.`,
    }[outcome];
    return [
      el('p', {}, said),
      button(`See Top, ${windowLabel(win)}`, () => openUnalgo({ site: site.id, sort: 'top', t: win })),
    ];
  }

  function sortBar(url) {
    const items = [button('UnAlgo', () => openUnalgo({}), { className: 'name', title: 'All your sites in one list' })];
    if (refused) items.push(el('p', {}, `${site.name} went back to its own feed.`));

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
    state.barHidden = barHidden;
    chrome.storage.local.set({ barHidden });
    drawBar();
  }

  function drawBar() {
    const url = here();
    const busy = state.job || state.finished;
    if (!busy && !site.isListing(url)) return bar.remove();

    const contents = state.job ? collectingBar(state.job)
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
