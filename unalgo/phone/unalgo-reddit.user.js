// ==UserScript==
// @name         UnAlgo for Reddit
// @namespace    https://github.com/chris-wray/Artificial-Intelligence
// @version      0.1.1
// @description  Reddit on your phone, sorted by you: Top of the hour, day, week, month, year or all time, or newest first.
// @match        https://www.reddit.com/*
// @match        https://old.reddit.com/*
// @run-at       document-start
// @inject-into  content
// @grant        none
// @noframes
// @updateURL    https://raw.githubusercontent.com/chris-wray/Artificial-Intelligence/claude/dazzling-meitner-efdd9o/unalgo/phone/unalgo-reddit.user.js
// @downloadURL  https://raw.githubusercontent.com/chris-wray/Artificial-Intelligence/claude/dazzling-meitner-efdd9o/unalgo/phone/unalgo-reddit.user.js
// ==/UserScript==

(() => {
  'use strict';

  const OLD = 'https://old.reddit.com';
  const SORTS = [
    { label: 'New', path: '/new/' },
    { label: 'Hour', path: '/top/?sort=top&t=hour' },
    { label: 'Day', path: '/top/?sort=top&t=day' },
    { label: 'Week', path: '/top/?sort=top&t=week' },
    { label: 'Month', path: '/top/?sort=top&t=month' },
    { label: 'Year', path: '/top/?sort=top&t=year' },
    { label: 'All', path: '/top/?sort=top&t=all' },
  ];
  const DEFAULT_SORT = SORTS[2].path;

  const CSS = `
html.unalgo {
  --page: #fff; --panel: #f3f6fa; --line: #d5dee8; --ink: #17212c; --soft: #55657a;
  --link: #0b45a6; --visited: #6b3fa0; --up: #c2410c; --down: #4f46c8;
  color-scheme: light dark;
  -webkit-text-size-adjust: 100%;

  @media (prefers-color-scheme: dark) {
    --page: #11171e; --panel: #1a232d; --line: #2c3947; --ink: #dde5ee; --soft: #9badc0;
    --link: #8fbcff; --visited: #c3a6ea; --up: #ff9166; --down: #a9a2ff;
  }

  /* Page: one column, sidebar moved below the posts */
  body {
    display: flex; flex-direction: column; min-width: 0; margin: 0;
    padding-bottom: calc(64px + env(safe-area-inset-bottom));
    background: var(--page); color: var(--ink);
    font: 15px/1.45 system-ui, -apple-system, Roboto, sans-serif;
  }
  body > .content { order: 1; margin: 0; padding: 0 12px; min-width: 0 }
  body > .side { order: 2; float: none; width: auto; margin: 24px 0 0; padding: 12px; background: var(--panel); color: var(--ink); overflow-wrap: anywhere }
  body > .footer-parent { order: 3; padding: 0 12px }
  a { color: var(--link) }
  .side img { max-width: 100%; height: auto }
  .side .titlebox, .side .sidecontentbox .content, .side .linkinfo, .side .morelink, .side .md { background: none; color: var(--ink); border-color: var(--line) }
  .side .spacer:empty, .side .login-form-side { display: none }

  /* Ads and things that don't fit or don't matter on a phone */
  .promotedlink, .thing[data-promoted="true"], .organic-listing, .premium-banner-outer, .ad-container, #ad_main, .goldvertisement,
  .listing-chooser, #jumpToContent, #searchexpando, .debuginfo, .footer, .bottommenu, .rank,
  #sr-header-area .srdrop, #sr-more-link, .listing-page .content .menuarea { display: none !important }

  /* Header */
  #header { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; background: var(--panel); border-bottom: 1px solid var(--line) }
  #sr-header-area { grid-column: 1 / -1; height: auto; background: none; border-bottom: 1px solid var(--line); font-size: 14px; line-height: 44px; text-transform: none; min-width: 0 }
  #sr-header-area .width-clip { position: static }
  .sr-list { overflow-x: auto; scrollbar-width: none; padding: 0 4px; white-space: nowrap }
  .sr-list ul, .sr-list li { display: inline }
  .sr-list .separator { display: none }
  .sr-list a { display: inline-block; padding: 0 9px; color: var(--link) }
  #sr-header-area .selected a { color: var(--ink); font-weight: 600 }
  #header-bottom-left { padding: 4px 12px; min-width: 0; font-size: 18px }
  #header-img-a, #header-img, #header .tabmenu { display: none }
  .comments-page #header .tabmenu { display: none }
  .pagename { font-size: 20px; font-variant: normal; margin: 0 }
  .pagename a, .pagename { color: var(--ink) }
  #header-bottom-right { position: static; display: flex; align-items: center; gap: 4px; padding: 0 8px; background: none; font-size: 0; line-height: 44px }
  #header-bottom-right > * { display: none }
  #header-bottom-right > .user { display: block }
  #header-bottom-right > .user a { padding: 0 4px; font-size: 14px }
  #mail { display: block; top: 0; width: auto; height: auto; padding: 0 4px; background: none; text-indent: 0; font-size: 0; color: var(--soft) }
  #mail::before { content: "Inbox"; font-size: 14px }
  #mail.havemail { color: var(--up); font-weight: 600 }
  .message-count { display: inline-block; font-size: 12px; line-height: 18px; padding: 0 5px; border-radius: 9px; background: var(--up); color: var(--page) }
  #header #search { grid-column: 1 / -1; display: flex; gap: 8px; margin: 0; padding: 0 12px 8px }
  #search input[type="text"] { flex: 1; width: auto; min-width: 0; height: 38px; box-sizing: border-box; padding: 0 12px; border: 1px solid var(--line); border-radius: 8px; background: var(--page); color: var(--ink) !important; font-family: system-ui, sans-serif }
  #search input[type="submit"], #search button { position: static; display: none }
  input, textarea, select { font-family: inherit; font-size: 16px !important } /* smaller makes iPhones zoom in */

  /* Posts */
  .linklisting { margin: 0 }
  .linklisting > .clearleft { display: none }
  .link {
    display: grid; grid-template-columns: 46px minmax(0, 1fr) auto; column-gap: 8px; align-items: start;
    margin: 0 -12px; padding: 10px 12px 4px; border-bottom: 1px solid var(--line); background: none;
  }
  .link > .parent, .link > .child, .link > .clearleft { display: none }
  .link .midcol { float: none; width: auto !important; margin: -8px 0 0; text-align: center }
  .link .score { color: var(--soft); font-size: 14px; font-weight: 600; line-height: 1.2 }
  .link .entry { margin: 0; overflow: visible; min-width: 0 }
  /* Title, then who and when, then comments, save and preview on one line */
  .link .entry, .link .top-matter { display: flex; flex-wrap: wrap; align-items: center; column-gap: 16px }
  .link .entry > *, .link .top-matter > * { flex: 0 0 100%; min-width: 0; box-sizing: border-box }
  .link .entry .buttons { order: 1; flex: 0 1 auto }
  .link .entry .expando-button { order: 2; flex: none }
  .link .entry .reportform, .link .entry .expando { order: 3 }
  .link .entry .reportform:empty { display: none }
  .link .thumbnail { order: 1; float: none; width: 76px; margin: 2px 0 0; overflow: hidden; border-radius: 6px; background-color: var(--panel) }
  .link .thumbnail img { display: block; width: 76px; height: 76px; object-fit: cover }
  .link .thumbnail.self, .link .thumbnail.default, .link .thumbnail.nsfw, .link .thumbnail.spoiler, .link .thumbnail.image { display: none }
  .link p.title { margin: 0; font-size: 16px; line-height: 1.35; overflow-wrap: anywhere }
  .link a.title { color: var(--link) }
  .link a.title:visited, .link.visited a.title { color: var(--visited) }
  .link.stickied a.title { color: var(--ink) }
  .link .domain, .link .domain a { color: var(--soft); font-size: 13px }
  .linkflairlabel { display: inline-block; max-width: 100%; margin: 0 4px 0 0; padding: 1px 6px; border: 0; border-radius: 4px; background: var(--panel); color: var(--soft); font-size: 12px }
  .tagline { margin: 4px 0 0; color: var(--soft); font-size: 13px }
  .tagline a { color: var(--soft) }
  .link .tagline .subreddit { color: var(--ink) }

  /* Votes: Reddit's arrow pictures are 15 pixels wide, so draw bigger ones */
  .arrow { width: 44px !important; height: 34px; margin: 0 auto; background: none !important; color: var(--soft); text-align: center; font-size: 17px; line-height: 34px; -webkit-tap-highlight-color: transparent }
  .arrow.up::before, .arrow.upmod::before { content: "\\25B2" }
  .arrow.down::before, .arrow.downmod::before { content: "\\25BC" }
  .arrow.upmod, .score.likes { color: var(--up) }
  .arrow.downmod, .score.dislikes { color: var(--down) }

  /* Buttons under a post */
  .flat-list.buttons { display: flex; flex-wrap: wrap; align-items: center; gap: 0 16px; margin: 0; padding: 0 }
  .entry .buttons li { padding: 0; border: 0; line-height: 40px }
  .entry .buttons li a { padding: 0; color: var(--soft); font-size: 14px; font-weight: 500 }
  .link .buttons .first a { color: var(--ink); font-weight: 600 }
  .listing-page .link .buttons li:not(.first, .save-button, .stamp) { display: none }

  /* Text and pictures that open in place */
  .expando-button { float: none; display: inline-block; width: auto !important; height: 32px !important; margin: 0; padding: 0; background: none !important; color: var(--soft); font-size: 14px; font-weight: 500; line-height: 32px; opacity: 1 }
  .expando-button::before { content: "preview" }
  .expando-button.expanded::before { content: "close" }
  .expando { max-width: 100%; margin: 8px 0 0 }
  .expando img, .expando video, .expando iframe, .expando .media-preview, .expando .media-preview-content { max-width: 100% !important; height: auto }
  .expando iframe { aspect-ratio: 16 / 9 }

  /* Written text */
  .md, .usertext-body .md { max-width: none; color: var(--ink); font-size: 15px; line-height: 1.5; overflow-wrap: anywhere }
  .md p, .md li { font-size: 15px; line-height: 1.5 }
  .md a { color: var(--link) }
  .md blockquote { color: var(--soft); border-left: 2px solid var(--line) }
  .md code, .md pre { background: var(--panel); color: var(--ink); border-color: var(--line) }
  .md pre, .md table { display: block; overflow-x: auto; max-width: 100% }
  .link .usertext .md { background: var(--panel); border: 0; border-radius: 8px; padding: 6px 12px }
  .usertext { font-size: 15px }
  .usertext-edit { width: auto; max-width: none }
  .usertext-edit textarea { width: 100%; box-sizing: border-box; background: var(--page); color: var(--ink); border: 1px solid var(--line); border-radius: 8px }

  /* Comments */
  .commentarea { font-size: 15px; margin-top: 12px }
  .commentarea > .menuarea { margin: 0; padding: 8px 0; border: 0; font-size: 14px; background: none }
  .commentarea .panestack-title { margin: 8px 0 0; padding: 0; border: 0 }
  .commentarea .panestack-title .title { font-size: 15px }
  .dropdown .selected { color: var(--link) }
  .drop-choices { background: var(--page); border-color: var(--line); line-height: 40px }
  .drop-choices a.choice { padding: 0 12px; font-size: 15px; background: none; color: var(--link) }
  .comment { margin: 0; padding: 10px 0 0; background: none !important; border: 0 }
  .nestedlisting > .comment { border-top: 1px solid var(--line) }
  .comment .midcol { width: 34px; margin: 0; float: left }
  .comment .midcol .arrow { width: 34px !important; height: 30px; font-size: 13px; line-height: 30px }
  .comment > .entry { margin: 0 0 0 34px }
  .comment .child { margin: 4px 0 0 4px; padding: 0 0 0 9px; border-left: 2px solid var(--line) }
  .comment .child .sitetable { margin: 0 }
  .comment .tagline { margin: 0; line-height: 30px }
  .comment .tagline .expand { display: inline-block; padding: 0 8px 0 0; font-size: 15px; color: var(--link) }
  .comment .author { font-weight: 600; color: var(--ink) }
  .comment .author.submitter { color: var(--link) }
  .comment.collapsed .midcol { visibility: hidden; height: 20px }
  .comment.collapsed .tagline { opacity: .75 }
  .comment.collapsed > .entry .buttons { display: none }
  .comment .buttons li:not(.first, .reply-button, .save-button) { display: none }
  .morecomments a { display: inline-block; font-size: 14px; line-height: 40px; color: var(--link) }

  /* Next page */
  .nav-buttons { margin: 16px 0 }
  .nextprev { display: flex; gap: 10px; font-size: 0; color: inherit }
  .nextprev .separator { display: none }
  .nextprev a { flex: 1; padding: 0; border: 1px solid var(--line); border-radius: 8px; background: var(--panel); color: var(--link); font-size: 16px; font-weight: 600; line-height: 46px; text-align: center }

  .infobar, .reddit-infobar { margin: 12px 0; padding: 10px 12px; border: 1px solid var(--line); border-radius: 8px; background: var(--panel); color: var(--ink); font-size: 14px }

  /* Sort bar */
  #unalgo-bar {
    position: fixed; z-index: 1000; inset: auto 0 0; display: flex; justify-content: space-between; align-items: center;
    box-sizing: border-box; padding: 4px 6px calc(4px + env(safe-area-inset-bottom));
    background: #16202c; color: #a9b8c8; font: 500 14px/44px system-ui, -apple-system, Roboto, sans-serif;
  }
  #unalgo-bar a { flex: auto; min-width: 34px; padding: 0 3px; border-radius: 8px; color: #e6edf5; text-align: center; text-decoration: none; -webkit-tap-highlight-color: transparent }
  #unalgo-bar a[aria-current] { background: #8fbcff; color: #0d1620; font-weight: 700 }
  #unalgo-bar span { padding: 0 2px 0 8px; margin-left: 4px; border-left: 1px solid #3a4a5c; line-height: 24px }
}
`;

  // Splits a list page's address into the place (home, a subreddit, a multi)
  // and how it's sorted. Anything else, such as a comment page, is null.
  function readList(url) {
    const m = /^(\/r\/[^/]+|\/(?:user\/[^/]+|me)\/m\/[^/]+)?(?:\/(best|hot|new|rising|controversial|top))?\/?$/.exec(url.pathname);
    if (!m) return null;
    const [, place = '', sort = null] = m;
    let current = null;
    if (sort === 'new') current = '/new/';
    if (sort === 'top') current = `/top/?sort=top&t=${url.searchParams.get('t') || 'day'}`;
    return { place, sort, current };
  }

  const here = () => new URL(location.href);

  // Set on leaving for old Reddit, cleared on arriving. Still there back on
  // the main site means old Reddit turned this tab away. The number tells
  // this tab's trip from another tab's.
  const LEAVING = 'unalgo_leaving';
  const setLeaving = (trip, seconds) => {
    document.cookie = `${LEAVING}=${trip}; domain=.reddit.com; path=/; max-age=${seconds}; secure; samesite=lax`;
  };
  const leaving = () => new RegExp(`${LEAVING}=(\\d+)`).exec(document.cookie)?.[1];

  if (location.hostname === 'www.reddit.com') return onNewReddit();
  onOldReddit();

  // ---------------------------------------------------------------- www.reddit.com

  // Reddit's own home feed: leave for old Reddit, which can still be sorted.
  function onNewReddit() {
    const check = () => {
      const list = readList(here());
      if (!list || list.place) return;
      if (leaving() && leaving() === sessionStorage.getItem(LEAVING)) {
        setLeaving(0, 0);
        return askToSignIn();
      }
      if (list.sort && list.sort !== 'best') return;
      const trip = String(Math.floor(Math.random() * 1e9) + 1);
      sessionStorage.setItem(LEAVING, trip);
      setLeaving(trip, 30);
      location.replace(`${OLD}/`);
    };

    check();
    // Tapping the logo changes the address without loading a page.
    let last = location.href;
    setInterval(() => {
      if (location.href === last) return;
      last = location.href;
      check();
    }, 500);
  }

  function askToSignIn() {
    const show = () => {
      if (document.getElementById('unalgo-note')) return;
      const note = document.createElement('div');
      note.id = 'unalgo-note';
      note.style.cssText = 'position:fixed;z-index:2147483647;left:12px;right:12px;bottom:calc(12px + env(safe-area-inset-bottom));padding:14px 16px;border-radius:10px;background:#16202c;color:#e6edf5;font:16px/1.4 system-ui,sans-serif;box-shadow:0 2px 14px rgb(0 0 0/.4)';
      const link = document.createElement('a');
      link.href = `https://www.reddit.com/login/?dest=${encodeURIComponent(`${OLD}/`)}`;
      link.textContent = 'Sign in';
      link.style.cssText = 'color:#8fbcff;font-weight:600';
      note.append('Old Reddit turned you away. It’s only for signed-in members, and Reddit is limiting it to people who’ve used it in the past six months. ', link);
      document.body.append(note);
    };
    if (document.body) show();
    else document.addEventListener('DOMContentLoaded', show);
  }

  // ---------------------------------------------------------------- old.reddit.com

  function onOldReddit() {
    setLeaving(0, 0);
    const SAVED = 'unalgo-sort';
    const list = readList(here());

    // Home with no sort chosen: use the last one you picked.
    if (list && !list.place && (!list.sort || list.sort === 'best')) {
      return location.replace(OLD + (localStorage.getItem(SAVED) || DEFAULT_SORT));
    }
    if (list?.current) localStorage.setItem(SAVED, list.current);

    // On a computer the old layout is already fine.
    if (Math.min(screen.width, screen.height) > 700) return;

    const root = document.documentElement;
    root.classList.add('unalgo');
    const style = document.createElement('style');
    style.textContent = CSS;
    root.append(style);

    // Old Reddit asks phones to pretend they're 1024 pixels wide, and lets
    // subreddits restyle the page. Undo both as they arrive.
    const tidy = () => {
      const viewport = document.querySelector('meta[name="viewport"]');
      const wanted = 'width=device-width, initial-scale=1, viewport-fit=cover';
      if (viewport && viewport.content !== wanted) viewport.content = wanted;
      for (const sheet of document.querySelectorAll('link[title="applied_subreddit_stylesheet"]')) sheet.remove();
    };
    const watcher = new MutationObserver(tidy);
    watcher.observe(root, { childList: true, subtree: true });

    document.addEventListener('DOMContentLoaded', () => {
      watcher.disconnect();
      tidy();
      if (!document.querySelector('meta[name="viewport"]')) {
        const meta = document.createElement('meta');
        meta.name = 'viewport';
        meta.content = 'width=device-width, initial-scale=1, viewport-fit=cover';
        document.head.append(meta);
      }
      document.body.append(style); // last, so it wins ties with Reddit's own styles

      const search = document.querySelector('.side #search');
      if (search) document.getElementById('header')?.append(search);
      keepSort(list?.current);
      if (list) drawBar(list);
    });
  }

  // Moving between your subreddits, r/all and home keeps the sort you're using.
  function keepSort(current) {
    if (!current) return;
    for (const a of document.querySelectorAll('.sr-list a[href]')) {
      const url = new URL(a.href, location.href);
      const target = readList(url);
      if (/(^|\.)reddit\.com$/.test(url.hostname) && target && !target.sort) {
        a.href = OLD + target.place + current;
      }
    }
  }

  function drawBar({ place, current }) {
    const bar = document.createElement('nav');
    bar.id = 'unalgo-bar';
    bar.setAttribute('aria-label', 'Sort');
    for (const { label, path } of SORTS) {
      if (label === 'Hour') {
        const top = document.createElement('span');
        top.textContent = 'Top';
        bar.append(top);
      }
      const a = document.createElement('a');
      a.href = place + path;
      a.textContent = label;
      if (label !== 'New') a.setAttribute('aria-label', `Top, ${label === 'All' ? 'all time' : `past ${label.toLowerCase()}`}`);
      if (path === current) a.setAttribute('aria-current', 'page');
      bar.append(a);
    }
    document.body.append(bar);
  }
})();
