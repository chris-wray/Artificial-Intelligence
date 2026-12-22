// Runs inside the page itself. Copies the timeline responses the site has
// already asked for and hands them to page.js. It never makes a request.
(() => {
  const TIMELINES = {
    'x.com': /\/graphql\/[^/]+\/(HomeTimeline|HomeLatestTimeline|SearchTimeline|ListLatestTweetsTimeline|UserTweets)\b/,
    'www.youtube.com': /\/youtubei\/v1\/browse\b/,
    'www.instagram.com': /\/graphql\/query|\/api\/v1\/feed\//,
    'www.threads.com': /\/graphql\/query|\/api\/graphql/,
    'www.tiktok.com': /\/api\/[\w/]*item_list\b/,
    'bsky.app': /\/xrpc\/app\.bsky\.feed\.(getTimeline|getFeed|getListFeed|getAuthorFeed)\b/,
  };
  const wanted = TIMELINES[location.hostname];
  if (!wanted) return;

  const send = (url, status, text) =>
    window.postMessage({ unalgo: 'response', url, status, text }, location.origin);

  const nativeFetch = window.fetch;
  window.fetch = function (...args) {
    const pending = nativeFetch.apply(this, args);
    pending
      .then((res) => {
        if (!wanted.test(res.url)) return;
        return res.clone().text().then((text) => send(res.url, res.status, text));
      })
      .catch(() => {});
    return pending;
  };

  const nativeOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    const full = new URL(url, location.href).href;
    if (wanted.test(full)) {
      this.addEventListener('load', () => {
        try {
          const type = this.responseType;
          const text =
            type === '' || type === 'text' ? this.responseText
            : type === 'json' ? JSON.stringify(this.response)
            : null;
          if (text) send(full, this.status, text);
        } catch {}
      });
    }
    return nativeOpen.call(this, method, url, ...rest);
  };
})();
