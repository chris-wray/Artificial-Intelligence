// What UnAlgo knows about each site. Loaded both as a content script and as a
// module import, so it hangs off globalThis instead of exporting.
//
// Site changed its URLs? This is the only file to fix.
globalThis.UNALGO = (() => {
  const HOUR = 3600e3;
  const DAY = 24 * HOUR;

  const WINDOWS = [
    { id: 'hour', label: 'past hour', short: 'Hour', ms: HOUR },
    { id: 'day', label: 'past 24 hours', short: '24h', ms: DAY },
    { id: 'week', label: 'past week', short: 'Week', ms: 7 * DAY },
    { id: 'month', label: 'past month', short: 'Month', ms: 30 * DAY },
    { id: 'year', label: 'past year', short: 'Year', ms: 365 * DAY },
    { id: 'all', label: 'all time', short: 'All', ms: Infinity },
  ];

  const windowStart = (id, now = Date.now()) => {
    const w = WINDOWS.find((x) => x.id === id);
    return w && w.ms !== Infinity ? now - w.ms : 0;
  };

  // X has no URL for its Following tab, and since late 2025 that tab is ranked
  // by default. Searching for people you follow, on the Latest tab, is strictly
  // chronological and can be linked to.
  const xSearch = (query) =>
    `https://x.com/search?q=${encodeURIComponent(query)}&src=typed_query&f=live`;
  const X_NEWEST = xSearch('filter:follows include:nativeretweets -filter:replies');

  // Longer windows start with a high like count so a year can be collected in
  // minutes. If that turns up little, the next, lower floor is tried.
  const X_FLOORS = {
    hour: [0],
    day: [0],
    week: [100, 10, 0],
    month: [500, 50, 0],
    year: [2000, 200, 20],
    all: [5000, 500, 50],
  };

  const redditBase = (url) => {
    const sub = url.pathname.match(/^\/r\/[^/]+/);
    // The new Reddit home has been losing sort options; old Reddit still has them.
    return sub ? url.origin + sub[0] : 'https://old.reddit.com';
  };

  const SITES = [
    {
      id: 'reddit',
      name: 'Reddit',
      hosts: ['www.reddit.com', 'old.reddit.com'],
      unit: 'points',
      scopes: ['My subreddits', 'All of Reddit'],
      refused: 'Old Reddit turned you away. Sign in to Reddit to use its sorting.',
      startDefault: 'top-day',
      isHome: (u) => /^\/(best\/?)?$/.test(u.pathname),
      isListing: (u) =>
        /^\/(r\/[^/]+\/?)?((hot|new|top|best|rising|controversial)\/?)?$/.test(u.pathname),
      newest: (u) => `${redditBase(u)}/new/`,
      isNewest: (u) => /\/new\/?$/.test(u.pathname),
      top: (u, win) => `${redditBase(u)}/top/?sort=top&t=${win}`,
      currentTop: (u) => (/\/top\/?$/.test(u.pathname) ? u.searchParams.get('t') || 'day' : null),
    },
    {
      id: 'x',
      name: 'X',
      hosts: ['x.com'],
      unit: 'likes',
      startDefault: 'new',
      isHome: (u) => u.pathname === '/home',
      newest: () => X_NEWEST,
      isNewest: (u) =>
        u.pathname === '/search' &&
        u.searchParams.get('f') === 'live' &&
        (u.searchParams.get('q') || '').includes('filter:follows'),
      collect: (win, now) =>
        X_FLOORS[win].map((floor) => {
          const terms = ['filter:follows', '-filter:replies'];
          const since = windowStart(win, now);
          if (since) terms.push(`since:${new Date(since).toISOString().slice(0, 10)}`);
          if (floor) terms.push(`min_faves:${floor}`);
          return { url: xSearch(terms.join(' ')), floor };
        }),
    },
    {
      id: 'youtube',
      name: 'YouTube',
      hosts: ['www.youtube.com'],
      unit: 'views',
      startDefault: 'new',
      isHome: (u) => u.pathname === '/',
      newest: () => 'https://www.youtube.com/feed/subscriptions',
      isNewest: (u) => u.pathname === '/feed/subscriptions',
      collect: () => [{ url: 'https://www.youtube.com/feed/subscriptions', floor: 0 }],
      scopes: ['My subscriptions', 'All of YouTube'],
      every: 'Every video, not Shorts or live,',
    },
    {
      id: 'instagram',
      name: 'Instagram',
      hosts: ['www.instagram.com'],
      unit: 'likes',
      startDefault: 'new',
      isHome: (u) => u.pathname === '/' && !u.searchParams.has('variant'),
      newest: () => 'https://www.instagram.com/?variant=following',
      isNewest: (u) => u.pathname === '/' && u.searchParams.get('variant') === 'following',
      collect: () => [{ url: 'https://www.instagram.com/?variant=following', floor: 0 }],
    },
    {
      id: 'threads',
      name: 'Threads',
      hosts: ['www.threads.com'],
      unit: 'likes',
      startDefault: 'new',
      isHome: (u) => u.pathname === '/' || u.pathname === '/for_you',
      newest: () => 'https://www.threads.com/following',
      isNewest: (u) => u.pathname === '/following',
      collect: () => [{ url: 'https://www.threads.com/following', floor: 0 }],
    },
    {
      id: 'tiktok',
      name: 'TikTok',
      hosts: ['www.tiktok.com'],
      unit: 'likes',
      startDefault: 'new',
      newestLabel: 'Following only',
      isHome: (u) => /^\/(foryou\/?)?$/.test(u.pathname),
      newest: () => 'https://www.tiktok.com/following',
      isNewest: (u) => u.pathname === '/following',
      note: 'TikTok has no newest-first feed. This opens Following; sort by New here for true order.',
    },
    {
      id: 'bluesky',
      name: 'Bluesky',
      hosts: ['bsky.app'],
      unit: 'likes',
      isHome: (u) => u.pathname === '/',
      newest: () => 'https://bsky.app/',
      isNewest: () => false,
      collect: () => [{ url: 'https://bsky.app/?feed=following', floor: 0 }],
      note: 'Bluesky’s Following tab is already newest first.',
    },
    {
      id: 'facebook',
      name: 'Facebook',
      hosts: ['www.facebook.com'],
      startDefault: 'new',
      isHome: (u) => /^\/(home\.php)?$/.test(u.pathname) && !u.searchParams.has('sk'),
      newest: () => 'https://www.facebook.com/?filter=all&sk=h_chr',
      isNewest: (u) => u.searchParams.get('sk') === 'h_chr',
      unreadable: true,
      note: 'Opens newest first, but UnAlgo can’t read Facebook posts, so there is no Top list.',
    },
  ];

  for (const s of SITES) {
    s.isListing ??= (u) => s.isHome(u) || s.isNewest(u);
  }

  const siteFor = (url) => SITES.find((s) => s.hosts.includes(url.hostname)) || null;

  // Where a site's home page should go. mode: 'off', 'new', or 'top-<window>'.
  const startUrl = (site, mode, url) => {
    if (!mode || mode === 'off') return null;
    if (mode === 'new') return site.newest(url);
    return site.top ? site.top(url, mode.slice('top-'.length)) : null;
  };

  const startModes = (site) => {
    const modes = [{ id: 'off', label: `${site.name}’s own feed` }];
    modes.push({ id: 'new', label: site.newestLabel || 'Newest first' });
    if (site.top) for (const w of WINDOWS) modes.push({ id: `top-${w.id}`, label: `Top, ${w.label}` });
    return modes;
  };

  return { WINDOWS, SITES, siteFor, startUrl, startModes, windowStart };
})();
