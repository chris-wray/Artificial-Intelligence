// A week of invented posts from invented people, used by the browser test and
// for screenshots.
import * as f from '../fixtures.js';

const HOUR = 3600e3;
const h = (hours) => Date.now() - hours * HOUR;
const pic = (n) => `https://scontent.cdninstagram.com/v/${n}.jpg`;

const tw = (hours, author, text, likes, replies, extra = {}) =>
  f.xEntry(f.tweet({ at: h(hours), author, text, likes, replies, ...extra }));
const yt = (id, title, channel, views, ago) => f.ytVideo({ id: id.padEnd(11, '_'), title, channel, views, ago });
const ig = (code, hours, user, text, likes, comments, extra = {}) =>
  f.igMedia({ code, at: h(hours), user, text, likes, comments, image: pic(code), ...extra });
const th = (code, hours, user, text, likes, replies) =>
  f.igMedia({ code, at: h(hours), user, text, likes, extra: { text_post_app_info: { direct_reply_count: replies } } });

export const SAMPLE = {
  x: [
    tw(2, 'harborwx', 'Tide gauge at the north pier just passed the 2019 mark. Still rising. Move your cars off Water Street now.', 8412, 611),
    tw(5, 'lenaprints', 'I set 412 pages of metal type by hand this year. Here is what broke, in order.', 3120, 144),
    tw(9, 'oddtransit', 'The 14 bus has been on time for nine days straight and nobody at the agency can explain it.', 15230, 902),
    tw(30, 'mossandstone', 'Rebuilt a dry stone wall that fell in 1987. Found a lunchbox inside.', 22840, 1310),
    tw(55, 'pocketastro', 'Saturn tonight, 6-inch scope, back garden, one frame.', 1940, 58),
    tw(90, 'dmitri_builds', 'Reminder that you can fix almost any zipper with pliers and forty seconds.', 9671, 402),
    tw(1, 'viralfacts', 'SUGGESTED: you will not believe number seven', 90000, 12, { following: false }),
  ],
  youtube: [
    yt('a1', 'I timed every traffic light in my city', 'Slow Streets', '1.4M views', '2 days ago'),
    yt('a2', 'Restoring a flooded pinball machine, part 3', 'Tilt Workshop', '212K views', '14 hours ago'),
    yt('a3', 'Why bridges hum', 'Practical Loads', '3.1M views', '5 days ago'),
    yt('a4', 'Baking bread at 3,800 metres', 'Thin Air Kitchen', '88K views', '20 hours ago'),
    yt('a5', 'The map error that moved a border', 'Edge Cases', '640K views', '3 days ago'),
  ],
  // from: the broad searches that turn it up. about: the topic it belongs to.
  youtubeSearch: [
    { about: '*', from: ['video', 'game'], id: 'top1_______', title: 'I rebuilt a city out of cardboard', channel: 'Big Budget', views: '68M', ago: '4d ago' },
    { about: '*', from: ['official trailer'], id: 'top2_______', title: 'The Long Tide, official trailer', channel: 'Harbour Films', views: '16M', ago: '2d ago' },
    { about: '*', from: ['song', 'video'], id: 'top3_______', title: 'Paper Boats, music video', channel: 'Lena Prints', views: '31.3M', ago: '6d ago' },
    { about: '*', from: ['song'], id: 'oldhit_____', title: 'Nursery song from years ago', channel: 'Tiny Tunes', views: '184M', ago: '2y ago' },
    { about: 'woodworking', from: [], id: 'wood1______', title: 'Three legs are better than four', channel: 'Dovetail Dan', views: '1.8M', ago: '3d ago' },
    { about: 'woodworking', from: [], id: 'wood2______', title: 'Steam-bending a whole canoe', channel: 'Slow Grain', views: '940K', ago: '5d ago' },
  ],
  instagram: [
    { media: ig('IGA', 6, 'ferngully.pots', 'Kiln opened. Two survivors out of eleven, and I love them both.', 2210, 96) },
    { media: ig('IGB', 28, 'northlight.film', 'Fog came in as we were packing up, so we unpacked.', 18400, 240) },
    { media: ig('IGC', 75, 'tinyporchgarden', 'December tomatoes. I don’t make the rules.', 905, 61) },
    { ad: { items: [ig('IGAD', 1, 'brand', 'SPONSORED shoes', 9, 0)] } },
    { explore_story: { media: ig('IGS', 1, 'stranger', 'SUGGESTED reel', 99999, 0) } },
  ],
  threads: [
    th('THA', 4, 'casually.kim', 'My neighbour’s parrot has learned my ringtone and I have not known peace since Tuesday.', 6120, 233),
    th('THB', 40, 'readbyrail', 'Finished the whole of Middlemarch on a commuter train. Eleven weeks, one missed stop.', 1480, 77),
  ],
  bluesky: [
    { rkey: 'bsa', at: h(3), handle: 'owlsurvey.example', text: 'Night 40 of the owl count: first long-eared pair at the reservoir since 2008.', likes: 890, replies: 41 },
    { rkey: 'bsb', at: h(26), handle: 'kerning.example', text: 'Found the original drawings for the station signage. Every letter was cut twice.', likes: 2304, replies: 88 },
    { rkey: 'bsc', at: h(60), handle: 'saltmarsh.example', text: 'Samples in. The marsh is storing a third more carbon than we modelled.', likes: 415, replies: 19 },
  ],
  reddit: [
    { id: 'ra', title: 'After 14 months, my dad and I finally got the 1962 outboard running', author: 'gullwing_62', sub: 'boatbuilding', at: h(11), score: 18200, comments: 640 },
    { id: 'rb', title: 'TIL one lighthouse keeper logged the weather every hour for 31 years', author: 'fogsignal', sub: 'todayilearned', at: h(45), score: 41900, comments: 1210 },
    { id: 'rc', title: 'What cheap tool do you now refuse to live without?', author: 'halfinchdrive', sub: 'DIY', at: h(70), score: 9800, comments: 4300 },
    { id: 'rd', title: 'My sourdough starter turned ten today', author: 'crumbshot', sub: 'Breadit', at: h(7), score: 6100, comments: 220 },
    { id: 're', title: 'The best thing I ever found in a wall', author: 'plasterdust', sub: 'centuryhomes', at: h(24 * 90), score: 77000, comments: 2900 },
  ],
  redditAll: [
    { id: 'za', title: 'r/all pick: city votes to keep its night buses', author: 'n8bus', sub: 'news', at: h(8), score: 63000, comments: 3100 },
  ],
};
