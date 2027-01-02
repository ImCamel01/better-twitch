// Auto Clipper styles: how clips are cut, as something with a name. Made from example clips (style-study.js), by hand, or ready-made.
// Runs in the engine and in the window, so no Node modules here.
//
// { id, name, set, find,        <- the choices on the Auto Clipper page that go with it (all a preset from before styles has)
//   guide,                      <- how to edit, see tidyGuide. A preset from before has none
//   from: [{ title, site, duration, cuts, thumb }], cannot }   <- the examples it was made from, and what they do that Harvest can't
//
// What a style learned from saves, skips and fixes is kept apart (style-taste.js), so it can be thrown away without touching the style.
const { PRESETS, CAPTION_STYLES } = require('./caption-presets');

const WORDS = [['opening', 'Opening'], ['zooms', 'Zooms'], ['hook', 'Text on top'], ['moments', 'Moments'], ['ending', 'Ending']];
const num = (x, a, b, step = 0.1) => (x === null || x === undefined || x === '' || !Number.isFinite(Number(x)) ? null : Math.round(Math.min(b, Math.max(a, Number(x))) / step) * step);
const tidyNum = (...a) => { const n = num(...a); return n === null ? null : Number(n.toFixed(2)); };
const line = (s, n = 200) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);

// opening, zooms, hook, moments, ending: a sentence each, or '' for the AI to decide.
// every: seconds between cuts, 0 for hardly any, null to decide. pause: the longest silence that stays, or null.
// length: [from, to] in seconds, or null. zoom, text: false when the style has none. graphics: true when its clips may get a motion graphic. captions: { style, words, y }, style 'auto' or 'off' too.
function tidyGuide(g) {
  if (!g || typeof g !== 'object') return null;
  const from = tidyNum(g.length?.[0], 3, 175, 1), to = tidyNum(g.length?.[1], 5, 180, 1), c = g.captions || {};
  return {
    ...Object.fromEntries(WORDS.map(([k]) => [k, line(g[k])])), every: tidyNum(g.every, 0, 30, 0.5), pause: tidyNum(g.pause, 0.2, 3), length: from !== null && to !== null ? [Math.min(from, to), Math.max(Math.min(from, to) + 2, from, to)] : null,
    zoom: g.zoom !== false, text: g.text !== false, graphics: g.graphics === true,
    captions: { style: c.style === 'off' || CAPTION_STYLES[c.style] ? c.style : 'auto', words: tidyNum(c.words, 1, 8, 1), y: tidyNum(c.y, 0.05, 0.95, 0.01) },
  };
}

const ready = (id, name, about, guide) => ({ id: `ready-${id}`, name, about, ready: true, set: {}, find: '', guide: tidyGuide(guide), from: [], cannot: '' });
const READY = [
  ready('fast', 'Fast and punchy', 'Cuts every 2 to 3s, big captions', { opening: 'Starts in the middle of the action, with no hello and no build-up', every: 2.5, pause: 0.3, length: [15, 35], zooms: 'Punches in on every punchline and big reaction', hook: 'A short, bold line that makes you want the answer', moments: 'Loud reactions, fails, surprises and quick jokes', ending: 'Stops right after the reaction', captions: { style: 'punch', words: 2, y: 0.62 } }),
  ready('story', 'Full story', 'Setup, build and payoff, up to 90s', { opening: 'Starts on the sentence that sets up the story', every: 6, pause: 0.7, length: [45, 90], zooms: 'One slow punch-in, on the payoff', hook: 'Says what the story is about without giving away the end', moments: 'Complete stories with a clear beginning and a clear end', ending: 'Lets the last reaction play out before it stops', captions: { style: 'pop', words: 3, y: 0.68 } }),
  ready('talk', 'Clean talk', 'Few cuts, small calm captions', { opening: 'Starts on the question or the claim', every: 15, pause: 0.8, length: [30, 75], zoom: false, zooms: 'No zooms', hook: 'The claim itself, in plain words', moments: 'One clear opinion, answer or piece of advice', ending: 'Ends when the thought is finished', captions: { style: 'clean', words: 5, y: 0.76 } }),
];

const listOf = (settings) => [...(settings.autoPresets || []), ...READY];
const find = (settings, id) => (id ? listOf(settings).find((s) => s.id === id) || null : null);
const nice = (n) => String(Number(Number(n).toFixed(1)));

// One line under its name.
function about(s) {
  if (s.about) return s.about;
  const g = s.guide;
  if (!g) return 'Your saved choices';
  return [g.every ? `Cuts every ${nice(g.every)}s` : g.every === 0 ? 'Hardly any cuts' : '', g.length ? `${g.length[0]} to ${g.length[1]}s long` : ''].filter(Boolean).join(', ') || 'Your own style';
}

// How long each shot is, to draw a style's rhythm: from its examples, or made up from its pace, as 30 seconds of it, the same every time.
function rhythm(s) {
  const e = s.from?.find((x) => x.cuts?.length);
  if (e) return shots(e);
  const every = s.guide?.every, n = every ? Math.min(15, Math.max(2, Math.round(30 / every))) : 1;
  return Array.from({ length: n }, (_, i) => 1 + 0.35 * Math.sin(i * 2.4 + 1));
}
const shots = ({ cuts = [], duration }) => [0, ...cuts].map((t, i, all) => Math.max(0.05, (all[i + 1] ?? duration) - t));

// The settings a style brings to a run. What was picked on the page itself wins, and so does a switch turned off in Settings.
function applied(style, options, settings) {
  const g = style?.guide, out = {};
  if (!g) return out;
  if (g.length && options.autoLength === 'auto') out.autoLength = `${g.length[0]}-${g.length[1]}`;
  if (g.pause !== null) out.silenceGap = g.pause;
  if (!g.zoom) out.autoZoom = false;
  if (!g.text) out.autoHook = false;
  if (options.autoCaptionStyle === 'auto' && g.captions.style !== 'auto' && !(settings.brands || []).some((b) => b.id === options.autoBrand)) Object.assign(out, captionsOf(g));
  return out;
}
// The style's captions, as the Auto Clipper's own caption settings.
function captionsOf(g) {
  const { style, words, y } = g.captions;
  return { autoCaptionStyle: style, autoCaptionTweak: style === 'off' ? '' : JSON.stringify({ style, ...(words ? { words } : {}), ...(y ? { y } : {}) }) };
}

// What the AI is told. taste: the lines learned from this person's choices.
function brief(style, taste = []) {
  const g = style?.guide;
  if (!g && !taste.length) return '';
  const lines = !g ? [] : [
    g.opening && `Opening: ${g.opening}`,
    g.every ? `Pace: something changes about every ${nice(g.every)} seconds. Get there by leaving out dull stretches between sentences${g.zoom ? ', and by starting a new part with a different zoom at a new sentence or a big beat' : ''}. Where the talking runs on, let it run on.` : g.every === 0 ? 'Pace: hardly any cuts. Keep each stretch whole.' : '',
    g.zoom ? g.zooms && `Zooms: ${g.zooms}` : 'Zooms: none',
    g.text ? g.hook && `Text on the video ("hook"): ${g.hook}` : '',
    g.moments && `Moments to pick: ${g.moments}`,
    g.ending && `Ending: ${g.ending}`,
  ].filter(Boolean);
  return [
    lines.length ? `\nThe style to edit in:\n${lines.map((l) => `- ${l}`).join('\n')}` : '',
    taste.length ? `\nWhat this editor's own choices showed so far. Where it differs from the style, follow this:\n${taste.map((l) => `- ${l}`).join('\n')}` : '',
    '\nThe style decides how you edit, never whether the rules hold: whole sentences, nothing invented, only moments that are good. Leave out whatever part of it the footage has nothing for.',
  ].filter(Boolean).join('\n');
}

module.exports = { WORDS, READY, PRESETS, tidyGuide, listOf, find, about, rhythm, shots, applied, captionsOf, brief, line };
