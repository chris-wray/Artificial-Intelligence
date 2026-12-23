// Runs inside the page itself. Copies the timeline responses the site has
// already asked for and hands them to page.js, and says when one is on its
// way. It never makes a request.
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

  const asked = () => window.postMessage({ unalgo: 'request' }, location.origin);
  // Status 0 means it failed or couldn't be read.
  // page: where you were when the site asked, not when the answer came.
  const send = (page, url, status, text) =>
    window.postMessage({ unalgo: 'response', page, url, status, text }, location.origin);

  const nativeFetch = window.fetch;
  window.fetch = function (...args) {
    const pending = nativeFetch.apply(this, args);
    const url = String(args[0]?.url ?? args[0]);
    if (wanted.test(url)) {
      const page = location.href;
      asked();
      pending
        .then((res) => res.clone().text().then((text) => send(page, url, res.status, text)))
        .catch(() => send(page, url, 0, ''));
    }
    return pending;
  };

  const nativeOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    const full = new URL(url, location.href).href;
    if (wanted.test(full)) {
      const page = location.href;
      this.addEventListener('loadstart', asked, { once: true });
      this.addEventListener('loadend', () => {
        const type = this.responseType;
        const text =
          type === '' || type === 'text' ? this.responseText
          : type === 'json' ? JSON.stringify(this.response)
          : null;
        send(page, full, text ? this.status : 0, text ?? '');
      }, { once: true });
    }
    return nativeOpen.call(this, method, url, ...rest);
  };
})();
