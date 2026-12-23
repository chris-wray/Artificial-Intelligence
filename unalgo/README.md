# UnAlgo

A browser extension that takes the algorithm out of your social feeds.

- **Newest first.** Can open a site's home page on its newest-first or following feed instead of the ranked one.
- **Top of the hour, day, week, month, year or all time.** Straight from Reddit for Reddit, and from all of YouTube for YouTube, or the most viewed videos about any topic. For other sites, a list of what the accounts you follow posted, ranked by likes or views. Also New, Rising and Most discussed.

**Mostly not yet confirmed on the live sites.** YouTube collecting was checked on a public channel page on 23 December 2026, signed out, so not on a real Subscriptions feed. Reddit and the rest haven't been. X is rolling out a rebuilt website that UnAlgo can't read yet.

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

Reddit only shows old Reddit to signed-in members. On 30 September 2026 it said access will soon be limited to moderators and people who have used old Reddit in the past six months, so sign in and open it now and then to keep yours. If old Reddit goes, so does this.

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
| YouTube | Subscriptions, without the "Most relevant" shelf | All of YouTube or any topic, by views. Your subscriptions: collected |
| Instagram | Following, newest first | Collected |
| Threads | Following | Collected |
| TikTok | Following (TikTok still picks the order) | Collected as you scroll |
| Bluesky | Left alone, already newest first | Collected |
| Facebook | Feeds, newest first | None, its posts can't be read |

Change where each home page opens in the sidebar of the UnAlgo page. For LinkedIn, use its own setting instead: Settings → Account preferences → Preferred feed view → Most recent.

## Where Top lists come from

Reddit will tell you its top posts of the week. YouTube nearly will: its search can sort by views within a time range, but only for a search. So for **All of YouTube**, UnAlgo makes 17 broad searches (32 for the past day), signed out, and merges them by view count. Tested on 23 December 2026 against 20 to 30 other searches, that list had 23 of the 25 most viewed videos found for the past week, 24 of 25 for the month and all 25 for the day. The searches are in [`extension/lib/youtube.js`](extension/lib/youtube.js). It leaves out Shorts. YouTube turns searches down if too many come at once, and its terms restrict automated use, so UnAlgo asks slowly, stops when refused, and only asks when you open that list.

Instagram offers nothing like that to the public. Its official tools rank posts only within a hashtag or for one named professional account, and need a business or creator account. For everything else, UnAlgo keeps a copy of each post your browser loads and ranks them itself. So a list is only as complete as what has been loaded, and the sidebar says how far back each site goes.

**Collect** fills the gaps: it opens the site and scrolls back to the start of the time range. It pauses if you leave that tab, and says how far back it got if it couldn't reach the start. Shorts, live and upcoming YouTube videos aren't included. For a week or longer on X it asks for posts above a like count first, and lowers it if it finds few. It pauses between scrolls and stops if the site says there have been too many requests. Sites generally don't like automated scrolling and some forbid it in their terms, so it only ever runs when you press the button.

## How posts are ordered

All of it is in [`extension/lib/rank.js`](extension/lib/rank.js).

- **Top**: most likes, points or (YouTube) views.
- **New**: latest first.
- **Rising**: votes per hour, posts from the last 24 hours.
- **Most discussed**: most replies.

When several sites share a list, each post is placed by how it did against others from its own site, so YouTube view counts don't bury everything else. Ads are always dropped. Suggested posts show only under "Everything seen". Vote counts are from when your browser last loaded the post.

## Privacy

Posts stay in this browser. There is no server, account or tracking. The only requests UnAlgo makes itself are to Reddit and YouTube for their top lists, and for the thumbnails in your lists.

## Known limits

- **It has hardly been run against the live sites** (see the top). Tests use local stand-ins built from the response formats that yt-dlp, gallery-dl and youtubei.js read, and for the phone script from Reddit's published source code, which is from 2017. Addresses for Threads, Facebook and TikTok are the least certain.
- YouTube dates and counts are read from English text ("3 days ago" or "3d ago"), so YouTube must be set to English.
- Reddit needs you signed in, and is limiting who can use old Reddit (see above).
- X allows about 50 searches in 15 minutes, so collecting from many accounts stops early, and trying again starts from the newest post.
- When a site changes, `extension/sites.js` holds the addresses and `extension/lib/parse.js` the response formats.

## Develop

No build step and no dependencies.

    npm test                       # parsing, ranking, address rules
    npm run test:browser           # real Chromium against local stand-in sites (needs playwright and openssl)
    SHOTS=1 npm run test:browser   # also saves screenshots to test/out
    npm run zip                    # dist/unalgo.zip
