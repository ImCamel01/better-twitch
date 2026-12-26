// What a chat line tells us about the moment it reacts to. Plain functions, no state.
const BOTS = new Set(['nightbot', 'streamelements', 'streamlabs', 'moobot', 'fossabot', 'wizebot', 'sery_bot', 'soundalerts', 'botrixoficial', 'kofistreambot', 'blerp', 'pokemoncommunitygame', 'own3d', 'streamstickers', 'tangiabot', 'frostytoolsdotcom', 'botisimo', 'coebot', 'commanderroot', 'supibot', 'potatbotat', 'dinu', 'phantombot']);

// Emote names carry a channel prefix (stableLUL) or a suffix (KEKWait), so emotes are matched by their loud middle part.
const KINDS = {
  funny: { emote: /^omE|KEK|LUL|LAUGH|OMEGA|ICANT|xdd|pepeLaugh|Laugh|HAHA|LMAO|ROFL|GIGGLE|DuckerZ/, word: /^(l+m+f*a+o+|l+o+l+|l+u+l+|r+o+f+l+|x+d+|(h+a+){2,}h*|(a*h+a+){2,}h*|j+a+j+a+(j+a+)*|k{4,}|[ахпзв]*(ах|ха){2,}[ахпзв]*|ome\d*|ㅋ{2,}.*|草+|i'?m (dead|weak|dying|crying)|kekw?|icant)$/, emoji: /😂|🤣|💀|😭|☠/ },
  hype: { emote: /^W+$|POG|Pog|HYPE|Hype|LETSGO|LETSGO+|Clap|GIGACHAD|Cheer|EZ$|PartyHat|catJAM|CatJAM/, word: /^(p+o+g+(gers|champ)?|w|l+e+t+s*g+o+|goat(ed)?|hype+|insane|cracked|clean|clutch|ez+|g+g+|gz+|gratz|grats|huge|sheesh+)$/, emoji: /🔥|🐐|🎉|🏆/ },
  shock: { emote: /monka|Monka|WutFace|D:|WTF|AINTNOWAY|Aintnoway|HUH|Huh|NOWAY|Jebaited|GASP|DansGame|EWW|cmonBruh|CmonBruh|CaughtIn4K|Susge/, word: /^(w+t+f+|o+m+g+|wh?a+t+|h+u+h+|n+a+h+|b+r+u+h+|yo+|pardon|wait|damn+|holy|excuse|sus)$/, emoji: /😳|😱|😨|👀|🤨|😮|🫢/ },
  fail: { emote: /BabyRage|FailFish|NotLikeThis|Cooked|COOKED|FeelsBad/, word: /^(l+|ff+|cooked|washed|choke+d?|throw(ing)?|unlucky|rip|oof+)$/, emoji: /🤡|🗑/ },
  sad: { emote: /Sadge|BibleThump|PepeHands|peepoSad|Smoge|widepeepoSad/, word: /^(sadge|aw+|sad|sorry)$/, emoji: /😢|💔|🥺/ },
};
const PHRASES = [['funny', /\b(im|i'm) (dead|weak|crying|dying|screaming)\b/], ['hype', /\blet'?s+ go+\b/], ['shock', /\b(no way|no shot|what the|oh my|ain'?t no way|he did not|she did not|did (he|she) just|excuse me|holy (shit|fuck|moly))\b/], ['fail', /\b(he'?s|she'?s|we'?re) cooked\b/]];
const CLIP = /\b(clip (it|that|this|dat|dis|him|her)|(that'?s|thats) (a|the) clip|someone clip|clipped( it| that)?|need(s)? (a|that) clip)\b|clips\.twitch\.tv\/|twitch\.tv\/\w+\/clip\//;
const TYPES = Object.keys(KINDS);

// { words, kinds, clip, vote } or null for lines that say nothing about the stream: commands and bots.
// prefs.words are the person's own triggers, prefs.ignore are chatters or words that should never count.
// emotes: the channel's own emote names, so a wall of one emote isn't taken for a giveaway word.
function read(m, prefs, emotes) {
  if (m.system && !m.text) return null;
  const text = (m.text || '').replace(/[\u034f\u200b-\u200f\u2060-\u206f\u{e0000}-\u{e007f}]/gu, '').trim();
  if (/^[!$?][a-z]/i.test(text) || BOTS.has(m.login) || prefs?.ignore?.has(m.login)) return null;
  const raw = text.split(/\s+/).filter(Boolean), words = [...new Set(raw)].filter((w) => !prefs?.ignore?.has(w.toLowerCase())).slice(0, 30), low = text.toLowerCase();
  const kinds = new Set();
  for (const w of words) {
    const l = w.toLowerCase().replace(/[.,!?…"]+$/g, '');
    if (/(^|[^\x00-\x7f])[wｗ]{2,}$/.test(w)) kinds.add('funny'); // Japanese laughter; English cheering is a capital W
    for (const k of TYPES) if (KINDS[k].word.test(l) || (w.length < 40 && !/^https?:/.test(w) && KINDS[k].emote.test(w)) || KINDS[k].emoji.test(w)) kinds.add(k);
  }
  for (const [k, re] of PHRASES) if (re.test(low)) kinds.add(k);
  const clip = CLIP.test(low) || (raw.length <= 2 && /^clip+$/.test(low.replace(/[!. ]+$/, '')));
  if (!words.length) return null;
  const mine = !!prefs?.words?.length && prefs.words.some((w) => (/\s/.test(w) ? low.includes(w) : words.some((x) => x.toLowerCase().replace(/[.,!?]+$/, '') === w)));
  const named = m.emotes?.length ? new Set(m.emotes.map((e) => e.name)) : null, art = words.filter((w) => named?.has(w) || (emotes && Object.hasOwn(emotes, w)) || /\p{Extended_Pictographic}/u.test(w));
  return { words, kinds, clip, mine, art, vote: raw.length === 1 && /^([0-9]|[ab]|y|n|yes|no)$/i.test(text.trim()) };
}

// Everything known about one stretch of chat, counted in people instead of lines so one spammer can't make a moment.
function sum(lines, span, over = 8000) {
  const users = new Set(), votes = new Set(), clip = new Set(), mine = new Set(), kinds = Object.fromEntries(TYPES.map((k) => [k, new Set()])), said = new Map();
  for (const { who, s } of lines) {
    users.add(who);
    if (s.vote) votes.add(who);
    if (s.clip) clip.add(who);
    if (s.mine) mine.add(who);
    for (const k of s.kinds) kinds[k].add(who);
    for (const x of s.words) { const w = x.length < 26 ? x : ''; if (w.length > 1 && w.length < 26 && !w.startsWith('@') && !/^https?:/.test(w)) { const k = w.toLowerCase(); if (!said.has(k)) said.set(k, { w, by: new Set() }); said.get(k).by.add(who); } }
  }
  let word = '', most = 0;
  for (const [k, { w, by }] of said) if (by.size > most && !COMMON.has(k)) { word = w; most = by.size; }
  const key = word.toLowerCase(), alone = lines.filter((l) => l.s.words.length === 1 && l.s.words[0].toLowerCase() === key), solo = new Set(alone.map((l) => l.who)).size;
  // Half the chat typing one plain word means the streamer asked for it: a giveaway, an order, a vote.
  const asked = solo >= 4 && solo / users.size > 0.45 && !alone.some((l) => l.s.kinds.size || l.s.art.length || l.s.clip || l.s.mine);
  // A page of a past stream can be shorter than the window, so counts are brought to the same length.
  const k = over / Math.max(span, 1000);
  return { n: lines.length * k, users: users.size * k, votes: votes.size * k, clip: clip.size, mine: mine.size * k, word: most >= 3 ? word : '', same: users.size ? most / users.size : 0, most,
    alone: alone.length > most / 2, asked,
    ...Object.fromEntries(TYPES.map((t) => [t, kinds[t].size * k])) };
}
const COMMON = new Set('the a an i you he she it we they is are was to of in on and or for that this so my your his her its be do not with at as im just but what how why like have has u me no yes if can get got all out up there here'.split(' '));

module.exports = { read, sum, TYPES, BOTS };
