# UnAlgo

A browser extension that takes the algorithm out of your social feeds.

- **Newest first.** Open a site's home page and you land on its chronological feed instead of the ranked one.
- **Top of the hour, day, week, month, year or all time.** One list across your sites, sorted by votes, the way old Reddit did it. Also New, Rising and Most discussed.

## Reddit on your phone

Phone apps don't allow add-ons, so this replaces the Reddit app with Reddit in your phone's browser. It opens old Reddit, rebuilt to fit a phone, with one bar at the bottom: New, or Top by hour, day, week, month, year or all time. It remembers your last choice, drops the ads, and follows your phone's dark mode.

It's one script, [`phone/unalgo-reddit.user.js`](phone/unalgo-reddit.user.js), run by a free add-on. Install link:
https://raw.githubusercontent.com/chris-wray/Artificial-Intelligence/claude/dazzling-meitner-efdd9o/unalgo/phone/unalgo-reddit.user.js

**iPhone** (iOS 17.2 or later)

1. Install [Userscripts](https://apps.apple.com/us/app/userscripts/id1463298887) from the App Store and open it once.
2. Settings → Apps → Safari → Extensions → Userscripts: turn it on and allow it on all websites, or at least reddit.com and githubusercontent.com.
3. Open the install link in Safari, tap the button beside the address, tap Userscripts, then install.
4. Go to reddit.com and sign in.
5. Share → Add to Home Screen, and turn **off** "Open as Web App". Web apps can't run Safari extensions.

**Android**

1. Install Firefox, then add Tampermonkey or Violentmonkey from its Extensions menu.
2. Open the install link in Firefox and tap Install.
3. Go to reddit.com and sign in, then menu → Add to Home screen.

Reddit only shows old Reddit to signed-in members, and has said it plans changes to it. If old Reddit goes, so does this.

## Install on a computer

Chrome, Edge, Brave (version 121 or later):

1. Download this folder.
2. Go to `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose `unalgo/extension`.
4. Sign in to your sites as usual, then click the UnAlgo icon.

Firefox 140 or later: `about:debugging` → This Firefox → Load Temporary Add-on → pick `extension/manifest.json`. Firefox forgets it on restart unless it's signed by Mozilla.

## What it does on each site

| Site | Home opens on | Top list |
|---|---|---|
| Reddit | Top, past 24 hours, on old Reddit | Straight from Reddit: your subs, or r/all |
| X | People you follow, newest first (a search, because the Following tab is now ranked) | Collected |
| YouTube | Subscriptions, without the "Most relevant" shelf | Collected, by views |
| Instagram | Following, newest first | Collected |
| Threads | Following | Collected |
| TikTok | Following (TikTok still picks the order) | Collected as you scroll |
| Bluesky | Left alone, already newest first | Collected |
| Facebook | Feeds, newest first | None, its posts can't be read |

Change where each home page opens in the sidebar of the UnAlgo page. For LinkedIn, use its own setting instead: Settings → Account preferences → Preferred feed view → Most recent.

## Where Top lists come from

Only Reddit will tell you its top posts of the week. For everything else, UnAlgo keeps a copy of each post your browser loads and ranks them itself. So a list is only as complete as what has been loaded, and the sidebar says how far back each site goes.

**Collect** fills the gaps: it opens the site and scrolls back to the start of the time range. Keep that tab in front while it runs. For a week or longer on X it asks for posts above a like count first, and lowers it if it finds few. It pauses between scrolls and stops if the site says there have been too many requests. Sites generally don't like automated scrolling and some forbid it in their terms, so it only ever runs when you press the button.

## How posts are ordered

All of it is in [`extension/lib/rank.js`](extension/lib/rank.js).

- **Top**: most likes, points or (YouTube) views.
- **New**: latest first.
- **Rising**: votes per hour, posts from the last 24 hours.
- **Most discussed**: most replies.

When several sites share a list, each post is placed by how it did against others from its own site, so YouTube view counts don't bury everything else. Ads are always dropped. Suggested posts show only under "Everything seen". Vote counts are from when your browser last loaded the post.

## Privacy

Posts stay in this browser. There is no server, account or tracking. The only requests UnAlgo makes itself are to Reddit for its top lists, and to Instagram and Threads for thumbnails.

## Known limits

- **It hasn't been run against the live sites yet.** Tests use local stand-ins built from the response formats that yt-dlp, gallery-dl and youtubei.js read, and for the phone script from Reddit's published source code, which is from 2017. Addresses for Threads, Facebook and TikTok are the least certain.
- YouTube dates and counts are read from English text ("3 days ago"), so YouTube must be set to English.
- Reddit needs you signed in. It has said it plans changes to old Reddit and to its public data, which could end this.
- When a site changes, `extension/sites.js` holds the addresses and `extension/lib/parse.js` the response formats.

## Develop

No build step and no dependencies.

    npm test                       # parsing, ranking, address rules
    npm run test:browser           # real Chromium against local stand-in sites (needs playwright and openssl)
    SHOTS=1 npm run test:browser   # also saves screenshots to test/out
    npm run zip                    # dist/unalgo.zip
