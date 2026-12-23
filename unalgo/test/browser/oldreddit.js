// Odd-numbered posts are wrapped in .top-matter, which newer pages add.
// Old Reddit pages with the structure from Reddit's published source
// (reddit-archive/reddit, r2/r2/templates), filled with invented posts.
// To check against the real stylesheet too, compile r2/r2/public/static/css/
// reddit.less from that repo and pass its path as OLD_REDDIT_CSS.
import { readFileSync } from 'node:fs';

export const stylesheet = process.env.OLD_REDDIT_CSS
  ? readFileSync(process.env.OLD_REDDIT_CSS, 'utf8')
  : '.midcol,.thumbnail{float:left}.side{float:right;width:300px}#header-bottom-right{position:absolute;right:0}';

const midcol = (score) => `<div class="midcol unvoted">
  <div class="arrow up login-required access-required" role="button" aria-label="upvote" tabindex="0"></div>
  ${score === undefined ? '' : `<div class="score dislikes">${score}</div><div class="score unvoted">${score}</div><div class="score likes">${score}</div>`}
  <div class="arrow down login-required access-required" role="button" aria-label="downvote" tabindex="0"></div></div>`;

const link = ({ id, title, sub, author, score, comments, domain, thumb, ago, self, promoted, expanded }, rank) => `
<div class="thing id-t3_${id} odd link ${self ? 'self' : ''} ${promoted ? 'promotedlink promoted' : ''}" id="thing_t3_${id}" data-fullname="t3_${id}" data-type="link" ${promoted ? 'data-promoted="true"' : ''}>
  <p class="parent"></p><span class="rank">${rank}</span>${midcol(score)}
  ${thumb ? `<a class="thumbnail may-blank" href="https://example.com/${id}"><img src="//b.thumbs.example/${id}.jpg" width="70" height="70" alt=""></a>` : self ? '<a class="thumbnail self may-blank" href="#"></a>' : ''}
  <div class="entry unvoted">${rank % 2 ? '<div class="top-matter">' : ''}<p class="title"><a class="title may-blank" href="https://example.com/${id}" tabindex="1">${title}</a> <span class="domain">(<a href="/domain/${domain}/">${domain}</a>)</span></p>
    ${!expanded && (self || thumb) ? '<div class="expando-button collapsed selftext"></div>' : ''}
    <p class="tagline">submitted <time>${ago}</time> by <a href="https://old.reddit.com/user/${author}" class="author may-blank">${author}</a> to <a href="https://old.reddit.com/r/${sub}/" class="subreddit hover may-blank">r/${sub}</a></p>
    <ul class="flat-list buttons"><li class="first"><a href="https://old.reddit.com/r/${sub}/comments/${id}/x/" class="bylink comments may-blank">${comments} comments</a></li>
      <li class="share"><a class="post-sharing-button" href="#">share</a></li><li class="link-save-button save-button"><a href="#">save</a></li>
      <li><form class="state-button hide-button"><span><a href="#">hide</a></span></form></li><li class="report-button"><a href="#">report</a></li></ul>${rank % 2 ? '</div>' : ''}
    <div class="expando" ${expanded ? '' : 'style="display: none"'}>${expanded ? `<form class="usertext"><div class="usertext-body"><div class="md">${expanded}</div></div></form>` : ''}</div>
  </div><div class="child"></div><div class="clearleft"></div></div><div class="clearleft"></div>`;

const comment = ({ id, author, score, ago, body, replies = [], collapsed }) => `
<div class="thing id-t1_${id} ${collapsed ? 'collapsed' : 'noncollapsed'} comment" id="thing_t1_${id}" data-type="comment">
  <p class="parent"><a name="${id}"></a></p>${midcol()}
  <div class="entry unvoted"><p class="tagline"><a href="#" class="expand">[${collapsed ? '+' : '–'}]</a><a href="#" class="author may-blank">${author}</a> <span class="score unvoted">${score} points</span> <time>${ago}</time> <a href="#" class="numchildren">(${replies.length} children)</a></p>
    <form class="usertext"><div class="usertext-body"><div class="md"><p>${body}</p></div></div></form>
    <ul class="flat-list buttons"><li class="first"><a href="#" class="bylink">permalink</a></li><li><a href="#">embed</a></li><li class="comment-save-button save-button"><a href="#">save</a></li><li class="report-button"><a href="#">report</a></li><li class="reply-button"><a href="#">reply</a></li></ul></div>
  <div class="child">${replies.length ? `<div class="sitetable listing">${replies.map(comment).join('')}</div>` : ''}</div><div class="clearleft"></div></div><div class="clearleft"></div>`;

const frame = ({ kind, name, body }) => `<!doctype html><html lang="en"><head><title>reddit</title>
<meta name="viewport" content="width=1024"><link rel="stylesheet" href="/static/reddit.css">
<link rel="stylesheet" href="/static/sub.css" title="applied_subreddit_stylesheet" type="text/css"></head>
<body class="loggedin ${kind}"><div id="header" role="banner"><a href="#content" id="jumpToContent">jump to content</a>
<div id="sr-header-area"><div class="width-clip"><div class="dropdown srdrop"><span class="selected title">my subreddits</span></div><div class="drop-choices srdrop"></div>
<div class="sr-list"><ul class="flat-list sr-bar hover"><li class="selected"><a href="https://old.reddit.com/" class="choice">home</a></li>${['popular', 'all'].map((s) => `<li><span class="separator">-</span><a href="https://old.reddit.com/r/${s}/" class="choice">${s}</a></li>`).join('')}</ul><span class="separator">&nbsp;|&nbsp;</span>
<ul class="flat-list sr-bar hover" id="sr-bar">${['boatbuilding', 'DIY', 'Breadit', 'centuryhomes', 'homeassistant'].map((s) => `<li><span class="separator">-</span><a href="https://old.reddit.com/r/${s}/" class="choice">${s}</a></li>`).join('')}</ul></div>
<a href="https://old.reddit.com/subreddits/" id="sr-more-link">edit »</a></div></div>
<div id="header-bottom-left"><a href="/" id="header-img" class="default-header">reddit.com</a>&nbsp;<span class="hover pagename redditname"><a href="/">${name}</a></span>
<ul class="tabmenu"><li><a href="#" class="choice">hot</a></li><li><a href="#" class="choice">new</a></li><li class="selected"><a href="#" class="choice">top</a></li></ul></div>
<div id="header-bottom-right"><span class="user"><a href="#">plasterdust</a>&nbsp;(<span class="userkarma">1,204</span>)</span><span class="separator">|</span><a title="new mail!" href="#" class="havemail" id="mail">messages</a><a class="message-count" href="#">2</a><span class="separator">|</span><ul class="flat-list hover"><li><a href="#" class="pref-lang choice">preferences</a></li></ul><span class="separator">|</span><form class="logout hover"><a href="#">logout</a></form></div></div>
<div class="side"><div class="spacer"><form action="https://old.reddit.com/search" id="search" role="search"><input type="text" name="q" placeholder="search" tabindex="20"><input type="submit" value="" tabindex="22"><div id="searchexpando" class="infobar">advanced</div></form></div>
<div class="spacer"><div class="titlebox"><h1 class="hover redditname"><a href="#">${name}</a></h1><div class="usertext-body"><div class="md"><p>About this place, with a very long link: https://example.com/${'averylongpath'.repeat(6)}</p></div></div></div></div></div>
<a name="content"></a><div class="content" role="main">${body}</div></body></html>`;

export const listing = (posts, name) => frame({
  kind: 'listing-page hot-page',
  name,
  body: `<div class="spacer"><div class="menuarea"><span class="dropdown-title">links from:</span> past 24 hours</div></div>
    <div class="spacer"><div id="siteTable" class="sitetable linklisting">${posts.map((p, i) => link(p, i + 1)).join('')}
    <div class="nav-buttons"><span class="nextprev">view more: <a href="?count=25&after=t3_x" rel="nofollow next">next ›</a></span></div></div></div>`,
});

export const comments = (post, thread) => frame({
  kind: 'single-page comments-page',
  name: post.sub,
  body: `<div class="spacer"><div id="siteTable" class="sitetable linklisting">${link(post, '')}</div></div>
    <div class="commentarea"><div class="panestack-title"><span class="title">all ${post.comments} comments</span></div>
    <div class="menuarea"><span class="dropdown-title">sorted by: </span><div class="dropdown lightdrop"><span class="selected">top</span></div></div>
    <div id="siteTable_t3" class="sitetable nestedlisting">${thread.map(comment).join('')}</div></div>`,
});

export const POSTS = [
  { id: 'ad', title: 'SPONSORED mattress', sub: 'ads', author: 'brand', score: '•', comments: 0, domain: 'brand.example', ago: 'now', promoted: true },
  { id: 'a1', title: 'TIL one lighthouse keeper logged the weather every hour for 31 years, and the logbooks still correct modern climate models', sub: 'todayilearned', author: 'fogsignal', score: '41.9k', comments: 1210, domain: 'example.org', thumb: true, ago: '9 hours ago' },
  { id: 'a2', title: 'After 14 months, my dad and I finally got the 1962 outboard running', sub: 'boatbuilding', author: 'gullwing_62', score: '18.2k', comments: 640, domain: 'v.redd.it', thumb: true, ago: '11 hours ago' },
  { id: 'a3', title: 'What cheap tool do you now refuse to live without?', sub: 'DIY', author: 'halfinchdrive', score: '9834', comments: 4300, domain: 'self.DIY', self: true, ago: '16 hours ago' },
  { id: 'a4', title: 'My sourdough starter turned ten today', sub: 'Breadit', author: 'crumbshot', score: '6127', comments: 220, domain: 'i.redd.it', thumb: true, ago: '7 hours ago' },
  { id: 'a5', title: 'Finally got every light in the house off one automation', sub: 'homeassistant', author: 'relayrace', score: '2210', comments: 188, domain: 'self.homeassistant', self: true, ago: '20 hours ago' },
  { id: 'a6', title: 'The best thing I ever found in a wall', sub: 'centuryhomes', author: 'plasterdust', score: '1904', comments: 97, domain: 'i.redd.it', thumb: true, ago: '22 hours ago' },
];

export const THREAD = [
  { id: 'c1', author: 'brasshinge', score: 5210, ago: '15 hours ago', body: 'A headlamp. I own four now and I still can’t find one when I need it.', replies: [
    { id: 'c2', author: 'ohmslaw', score: 2100, ago: '14 hours ago', body: 'The trick is to buy enough that they form a background layer over the house.', replies: [
      { id: 'c3', author: 'brasshinge', score: 940, ago: '14 hours ago', body: 'I have reached the tipping point. There is one in the freezer.' },
    ] },
    { id: 'c4', author: 'quietgrout', score: 15, ago: '13 hours ago', body: 'Hidden.', collapsed: true },
  ] },
  { id: 'c5', author: 'squarecut', score: 3890, ago: '15 hours ago', body: 'Oscillating multi-tool. I put it off for years because it looked like a gimmick, then cut a door casing with it in ten seconds.' },
];
