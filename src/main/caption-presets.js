// Every caption style, once. The Auto Clipper, the vertical editor, the Editor's captions, Brands and Settings all read this
// list, and short-draw.js / caption-draw.js draw it on a canvas everywhere: in the picker, in the previews, in the saved
// video and on the Editor's timeline. scripts/build-captions.mjs puts this file and the drawing into the Editor
// (editor/plugins/film/lib/bt-captions.mjs); test/caption-styles.test.js fails when that copy is an old one.
// Runs in the engine and in pages, so no Node modules here.
//
// Sizes are pixels of a picture 1080 on its short side (10.8 of them a cqmin). Lengths in a style are in letter sizes (em).
//   text, color    the words, and what stands out (the word being said, the key word, or the box)
//   outline, ink   how wide the letters' edge is and its color        shadow  [x, y, blur, color], one or more
//   mark           what stands out: color | box (the word being said) | said (all words said) | run (a marker over them) | sing
//                  (words to come are faint) | key (one key word) | stack (the key word big on its own line) | glow | none
//   enter          how words come: page (all pop in) | word | hop | one (one at a time) | type | none
//   box            { color ('tint' is `color`), x, y, r, one (one box around all lines) }
//   words, y       how many words at once and where, 0-1 down the picture, when the style is picked
const M = "'Montserrat Variable', sans-serif", A = "'Archivo Variable', sans-serif";
const SANS = 'ui-sans-serif, system-ui, -apple-system, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Helvetica Neue", Arial, sans-serif';
// base: the size that fills as much as 88 does in Montserrat. nudge: how far (em) a page would set the letters above where the canvas does.
const FONTS = {
  montserrat: { name: 'Montserrat', font: M, base: 88 },
  archivo: { name: 'Archivo', font: A, base: 88 },
  anton: { name: 'Anton', font: "'Anton'", base: 112, weight: 400, nudge: -0.074 },
  luckiest: { name: 'Luckiest Guy', font: "'Luckiest Guy'", base: 96, weight: 400, nudge: 0.147 },
  bangers: { name: 'Bangers', font: "'Bangers'", base: 116, weight: 400 },
  poppins: { name: 'Poppins', font: "'Poppins'", base: 84, weight: 600 },
  bowlby: { name: 'Bowlby One', font: "'Bowlby One'", base: 76, weight: 400 },
  russo: { name: 'Russo One', font: "'Russo One'", base: 90, weight: 400 },
  fredoka: { name: 'Fredoka', font: "'Fredoka'", base: 94, weight: 600 },
  neon: { name: 'Tilt Neon', font: "'Tilt Neon'", base: 96, weight: 400 },
  courier: { name: 'Courier Prime', font: "'Courier Prime'", base: 88, weight: 700 },
  system: { name: "This computer's font", font: SANS, base: 88 },
};
const FACES = Object.fromEntries(Object.values(FONTS).map((f) => [f.font, f]));
const YELLOW = '#ffe14a', SOFT = [[0, 0.04, 0.22, 'rgba(0,0,0,0.85)']], NONE = [];
const GROUPS = ['Popular', 'Clean', 'Bold', 'Boxed', 'Fun'];

const PRESETS = [
  { id: 'key', name: 'Key word', group: 'Bold', popular: true, words: 4, font: M, weight: 900, size: 84, upper: true, outline: 0.2, color: '#ffd60a', mark: 'key', enter: 'page', find: 'yellow red orange highlight white' },
  { id: 'pop', name: 'Pop', group: 'Bold', popular: true, font: M, weight: 900, size: 88, upper: true, outline: 0.2, mark: 'color', enter: 'page', find: 'karaoke yellow' },
  { id: 'bubble', name: 'Bubble pop', group: 'Fun', popular: true, font: FONTS.luckiest.font, weight: 400, size: 84, outline: 0.16, color: '#ffd54a', shadow: [[0, 0.05, 0.2, 'rgba(0,0,0,0.6)']], mark: 'color', enter: 'word', find: 'word pop chunky each word' },
  { id: 'glass', name: 'Glass box', group: 'Boxed', popular: true, words: 5, font: A, weight: 650, size: 60, line: 1.26, box: { color: 'rgba(10,12,18,0.62)', x: 0.45, y: 0.24, r: 0.36, one: true }, mark: 'none', enter: 'none', find: 'see through dark subtitle' },
  { id: 'sing', name: 'Sing along', group: 'Clean', popular: true, words: 5, font: M, weight: 800, size: 74, outline: 0.12, color: '#4dffa1', mark: 'sing', enter: 'none', find: 'karaoke lyrics color' },
  { id: 'stack', name: 'Stacked', group: 'Bold', popular: true, words: 5, y: 0.6, font: M, weight: 800, size: 62, upper: true, outline: 0.14, color: '#ff8a1f', bigFont: FONTS.anton.font, mark: 'stack', enter: 'page', find: 'big key word orange two sizes' },
  { id: 'clean', name: 'Clean', group: 'Clean', font: A, weight: 650, size: 68, shadow: SOFT, mark: 'none', enter: 'none', find: 'simple shadow' },
  { id: 'plain', name: 'Plain', group: 'Clean', font: SANS, weight: 500, size: 76, outline: 0.055, ink: 'rgba(0,0,0,0.84)', spacing: 0.04, line: 1.45, color: '#ffd54a', shadow: [[0, 0.05, 0.22, 'rgba(0,0,0,0.72)']], mark: 'said', enter: 'none', find: 'system words light up' },
  { id: 'fine', name: 'Fine line', group: 'Clean', words: 4, font: FONTS.poppins.font, weight: 600, size: 66, outline: 0.09, mark: 'none', enter: 'none', find: 'thin outline' },
  { id: 'lower', name: 'Lower third', group: 'Clean', words: 6, y: 0.82, font: A, weight: 600, size: 46, line: 1.3, shadow: [[0, 0.03, 0.25, 'rgba(0,0,0,0.9)']], left: true, mark: 'none', enter: 'none', find: 'small minimal bar news' },
  { id: 'punch', name: 'Punch', group: 'Bold', font: FONTS.anton.font, weight: 400, size: 112, upper: true, outline: 0.14, mark: 'color', enter: 'page', find: 'tall' },
  { id: 'big', name: 'Big one-word', group: 'Bold', font: FONTS.anton.font, weight: 400, size: 151, upper: true, outline: 0.09, spacing: 0.01, line: 1.15, shadow: [[0, 0.05, 0.2, 'rgba(0,0,0,0.6)']], mark: 'none', enter: 'one', find: 'one word at a time huge' },
  { id: 'center', name: 'Center block', group: 'Bold', words: 4, y: 0.5, font: FONTS.bowlby.font, weight: 400, size: 104, upper: true, line: 1.02, width: 780, outline: 0.1, shadow: [[0.05, 0.07, 0, '#000000']], mark: 'none', enter: 'page', find: 'heavy middle fat' },
  { id: 'loud', name: 'Loud', group: 'Bold', font: FONTS.bangers.font, weight: 400, size: 116, upper: true, outline: 0.16, mark: 'color', enter: 'page', find: 'comic' },
  { id: 'box', name: 'Box', group: 'Boxed', popular: true, font: M, weight: 800, size: 78, outline: 0.12, mark: 'box', enter: 'page', find: 'moving highlight behind word' },
  { id: 'karaoke', name: 'Karaoke box', group: 'Boxed', font: SANS, weight: 800, size: 70, outline: 0.1, line: 1.35, color: '#ffd54a', shadow: [[0, 0.05, 0.2, 'rgba(0,0,0,0.6)']], mark: 'box', pad: 0.11, enter: 'none', find: 'moving jumps' },
  { id: 'marker', name: 'Marker', group: 'Boxed', font: SANS, weight: 800, size: 70, outline: 0.1, line: 1.35, color: '#ffd54a', shadow: [[0, 0.05, 0.2, 'rgba(0,0,0,0.6)']], mark: 'run', enter: 'none', find: 'highlighter pen' },
  { id: 'block', name: 'Color block', group: 'Boxed', words: 4, font: M, weight: 850, size: 66, upper: true, line: 1.34, box: { color: 'tint', x: 0.34, y: 0, r: 0.14 }, mark: 'none', enter: 'page', find: 'solid yellow label' },
  { id: 'comic', name: 'Comic', group: 'Fun', font: FONTS.luckiest.font, weight: 400, size: 96, upper: true, outline: 0.2, mark: 'color', enter: 'page', find: 'cartoon' },
  { id: 'bounce', name: 'Bounce', group: 'Fun', font: FONTS.bangers.font, weight: 400, size: 92, outline: 0.13, spacing: 0.04, color: '#ffd54a', shadow: [[0, 0.05, 0.2, 'rgba(0,0,0,0.6)']], mark: 'color', enter: 'hop', find: 'hop jump' },
  { id: 'gaming', name: 'Game over', group: 'Fun', popular: true, font: FONTS.russo.font, weight: 400, size: 92, upper: true, lean: 0.2, outline: 0.14, color: '#5dffe0', shadow: [[0.09, 0.1, 0, '#7a2cff']], mark: 'color', enter: 'page', find: 'gaming italic slanted heavy' },
  { id: 'neon', name: 'Neon', group: 'Fun', font: FONTS.neon.font, weight: 400, size: 92, color: '#ff4fd8', mark: 'glow', enter: 'none', find: 'glow light sign' },
  { id: 'pastel', name: 'Soft pastel', group: 'Fun', words: 4, font: FONTS.fredoka.font, weight: 600, size: 72, line: 1.4, text: '#54405f', color: '#e0418f', box: { color: '#ffe0ef', x: 0.42, y: 0, r: 0.6 }, mark: 'color', enter: 'page', find: 'rounded cute pink' },
  { id: 'type', name: 'Typewriter', group: 'Fun', words: 5, font: FONTS.courier.font, weight: 700, size: 70, line: 1.25, outline: 0.12, color: '#ffffff', left: true, mark: 'none', enter: 'type', find: 'typing letters mono' },
].map((p) => ({ text: '#ffffff', color: YELLOW, outline: 0, ink: '#000000', shadow: NONE, box: null, spacing: 0, line: 1.2, lean: 0, width: 900, words: 3, y: 0.66, ...p, nudge: FACES[p.font].nudge }));
const CAPTION_STYLES = Object.fromEntries(PRESETS.map((p) => [p.id, p]));
// The Auto Clipper's styles from before 0.16: they keep the colors, size and place set beside them.
const FIRST = ['pop', 'box', 'punch', 'comic', 'loud', 'clean'];
// The Editor's own styles from before 0.16, by the names their files are known by.
const EDITOR_WAS = { clean: 'plain', pop: 'bubble', karaoke: 'karaoke', bounce: 'bounce', marker: 'marker', big: 'big' };

const MAX = 900; // the widest a line gets
const HEX = /^#[0-9a-f]{6}$/i;
const COLORS = ['#ffe14a', '#ff8a1f', '#ff5a5a', '#ff7bd5', '#4ad8ff', '#3dff7f', '#ffffff'];
// The color of someone else's words when people are told apart: who 0 has the style's own, then these in turn.
const PEOPLE = ['#4ad8ff', '#ff9bdc', '#7dff9e', '#ffb14a'];
const inkOf = (who, own) => (who > 0 ? PEOPLE[(who - 1) % PEOPLE.length] : own);
const inkOn = (c) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)); return r * 0.299 + g * 0.587 + b * 0.114 > 140 ? '#111111' : '#ffffff'; }; // black or white, whichever reads on this color

// A caption's style with what was changed on it: { style, font, text, color }. Another font keeps how big it looks.
function captionLook(c) {
  const s = CAPTION_STYLES[c.style] || CAPTION_STYLES.pop, font = FONTS[c.font]?.font, look = { ...s, text: HEX.test(c.text || '') ? c.text : s.text, tint: HEX.test(c.color || '') ? c.color : s.color };
  if (!font || font === s.font) return look;
  const f = FACES[font];
  return { ...look, font, bigFont: undefined, weight: f.weight || (s.weight === 400 ? 900 : s.weight), size: Math.round((s.size * f.base) / FACES[s.font].base), nudge: f.nudge };
}

// ---------- picking ----------

// What picking a style sets. `was`: the captions as they are; a place, size or number of words changed by hand stays.
function pickLook(id, was, mine = []) {
  const own = mine.find((p) => p.id === id);
  if (own) return { font: undefined, text: undefined, ...own.look };
  const s = CAPTION_STYLES[id], from = CAPTION_STYLES[was?.style] || CAPTION_STYLES.pop, kept = (k, usual) => (was?.[k] != null && was[k] !== usual ? was[k] : null);
  return s && { style: id, font: undefined, text: undefined, color: s.color, size: kept('size', 1) ?? 1, words: kept('words', from.words) ?? s.words, y: kept('y', from.y) ?? s.y };
}
// The Auto Clipper's captions for a choice on its page: 'auto', 'off', a style or one of the user's own. base: the usual ones
// (Settings, Vertical clips). tweak: what was changed after picking, as text { style, ... }.
function autoLook(choice, base, { brand, mine = [], tweak } = {}) {
  const auto = { ...base, ...brand };
  if (!choice || choice === 'auto' || choice === 'off') return auto;
  let changed = null; try { changed = JSON.parse(tweak || 'null'); } catch { /* not one */ }
  const { style: of, ...more } = changed || {}, over = of === choice ? more : {};
  if (FIRST.includes(choice)) return { ...auto, font: undefined, style: choice, ...over };
  const look = pickLook(choice, { ...base, size: base.size }, mine);
  return look ? { ...base, ...look, ...over } : auto;
}
// A brand's captions on others. own: a style picked for this one stays, with its colors when it is one of the newer ones.
const brandLook = (was, brand, own) => (!own ? { ...was, font: undefined, text: undefined, ...brand } : FIRST.includes(was.style) ? { ...was, ...brand, style: was.style, font: undefined } : { ...was });
const LOOK_KEYS = { style: (v) => (CAPTION_STYLES[v] ? v : 'pop'), font: (v) => (FONTS[v] ? v : undefined), text: (v) => (HEX.test(v || '') ? v : undefined), color: (v) => (HEX.test(v || '') ? v : undefined),
  size: (v) => (v > 0 ? Math.min(2, Math.max(0.5, v)) : undefined), y: (v) => (v > 0 ? Math.min(0.97, Math.max(0.03, v)) : undefined), words: (v) => (v > 0 ? Math.min(8, Math.max(1, Math.round(v))) : undefined) };
const tidyPreset = (p) => ({ id: p.id, name: String(p.name || '').trim().slice(0, 40) || 'My captions', look: Object.fromEntries(Object.entries(LOOK_KEYS).map(([k, f]) => [k, f(p.look?.[k])]).filter(([, v]) => v !== undefined)) });

// ---------- the key word ----------

const SMALL = new Set(("a an the and or but so if of to in on at by for from with as is am are was were be been being it its it's this that these those there here i i'm i'll i've i'd you you're your yours he he's his him she she's her hers we we're our us they they're their them my mine me do does did done doing don't didn't doesn't have has had having not no yes yeah yep nah just like really very well oh uh um uhm hey ok okay what when where who why how which than then too also can can't could would should will won't gonna wanna gotta got get go going goes went say said says know think mean see look let let's some any all one thing things out up down over into about because cause 'cause right now still even ever only more most much many lot").split(' '));
const HOT = new Set('never always insane crazy wild best worst biggest money free win won lost lose dead die died kill killed secret truth lie lied love hate huge million billion thousand first last literally actually everything nothing nobody everyone impossible perfect wrong broke banned scared fire clutch cooked goat unbelievable'.split(' '));
const bareWord = (w) => String(w).replace(/^[^\p{L}\p{N}$€£]+|[^\p{L}\p{N}%]+$/gu, '');
// Which of these words carries the most weight, or -1: a number, a loud word, else the longest that is not a filler.
function pickKey(texts) {
  let best = -1, most = 0;
  texts.forEach((raw, i) => {
    const w = bareWord(raw), low = w.toLowerCase().replace(/’/g, "'");
    if (!w || (SMALL.has(low) && !/\d/.test(w))) return;
    const loud = w.length > 2 && w === w.toUpperCase() && w !== w.toLowerCase() && texts.some((t) => t !== t.toUpperCase());
    const score = Math.min(12, [...w].length) + (/\d/.test(w) ? 9 : 0) + (HOT.has(low) ? 6 : 0) + (loud ? 4 : 0) + (/!/.test(raw) ? 1 : 0);
    if (score >= most) { most = score; best = i; }
  });
  return best;
}
// The words of a caption that stand out: the ones clicked by hand (key: true or false on any of them), else the one picked here.
const keysOf = (words, auto) => (words.some((w) => w.key !== undefined) ? words.flatMap((w, i) => (w.key ? [i] : [])) : auto ? [pickKey(words.map((w) => w.text))].filter((i) => i >= 0) : []);

// ---------- time ----------

const POP = 5; // steps of 1/30 s the whole caption pops in by
const BEATS = { word: 8, hop: 12, one: 6, type: 14 };
const beatsOf = (look) => BEATS[look.enter] || (look.mark === 'run' ? 8 : 0); // how many steps a word moves for once it is said
const steps = (t, from, most) => Math.max(0, Math.min(most, Math.floor((t - from) * 30 + 1e-3)));
// Every second a caption's picture can change at, as caption-draw.js stateOf() counts them. ids: the styles it may have.
function changesAt(ids, from, words) {
  const looks = ids.map((id) => CAPTION_STYLES[id]).filter(Boolean), beats = Math.max(0, ...looks.map(beatsOf)), pop = looks.some((l) => l.enter === 'page') ? POP : 0;
  const run = (t, n) => Array.from({ length: n }, (_, k) => t + (k + 1 - 1e-3) / 30);
  return [...run(from, pop), ...[from, ...words].flatMap((t) => [t - 1e-6, ...run(t, beats)])];
}

// ---------- lines ----------

// Breaks words into lines the way every picture of them does: as many as fit in `room`, the type made smaller when a single
// word is too wide, and the last line not left with one stray word (even). A line break typed by hand is kept (br).
// wide(text, px): how wide it is. Used by the cards, the title pages and the editor's captions, so they all break alike.
const SHRINK = 0.6;
const signs = (text) => (typeof Intl === 'object' && Intl.Segmenter ? [...new Intl.Segmenter().segment(text)].map((x) => x.segment) : [...text]);
function pieces(w, room, wide) {
  if (wide(w.text) <= room) return [w];
  const out = [''];
  for (const s of signs(w.text)) { if (out.at(-1) && wide(out.at(-1) + s) > room) out.push(''); out[out.length - 1] += s; }
  return out.map((text, i) => ({ ...w, text, br: i ? true : w.br }));
}
function wrap(words, px, room, wide, even) {
  const widest = Math.max(...words.map((w) => wide(w.text, px)));
  // A word wider than the line makes the caption smaller, to a point. Past that it goes over several lines instead.
  if (widest > room) {
    px = Math.max(Math.floor((px * room) / widest), even ? Math.floor(px * SHRINK) : 0);
    if (even && words.some((w) => wide(w.text, px) > room)) words = words.flatMap((w) => pieces(w, room, (t) => wide(t, px)));
  }
  const space = wide(' ', px), sizes = words.map((w) => wide(w.text, px));
  const fill = (max) => {
    const rows = [{ words: [], width: 0 }];
    words.forEach((w, i) => {
      let l = rows[rows.length - 1];
      if (l.words.length && (w.br || l.width + space + sizes[i] > max)) rows.push(l = { words: [], width: 0 });
      const x = l.words.length ? l.width + space : 0;
      l.words.push({ ...w, x, width: sizes[i] }); l.width = x + sizes[i];
    });
    return rows;
  };
  let best = { rows: fill(room), px, room };
  if (!even || best.rows.length < 2 || words.some((w) => w.br)) return best;
  const most = best.rows.length;
  for (let m = room - 60; m > room * 0.5; m -= 40) { if (Math.max(...sizes) > m) break; const rows = fill(m); if (rows.length > most) break; best = { rows, px, room: m }; }
  return best;
}

// ---------- as an Editor caption file ----------

const r = (x) => Math.round(x * 1000) / 1000, unit = (px) => r(px / 10.8);
const hex = (c, d) => (HEX.test(c || '') ? c : d);
const shadowCss = (list) => list.map(([x, y, b, c]) => `${x}em ${y}em ${b}em ${c}`).join(', ') || 'none';
// What a style says in the Editor's own fields, so its font, size, colors and edge can be changed there like any other's.
function varsFor(s) {
  return { '--color': s.text, '--stroke': `${s.outline}em`, '--stroke-color': s.ink, '--shadow': shadowCss(s.shadow), '--box': 'transparent', '--box-pad': '0', '--box-radius': '0', '--spacing': `${s.spacing}em`, '--italic': 'normal', '--weight': String(s.weight), '--font': s.font, 'text-transform': s.upper ? 'uppercase' : 'none' };
}
// The CSS of a caption track in one of the styles. The timeline draws it with caption-draw.js, told by --bt-preset; the rest
// lays the words out for picking and moving, and is what is left when a word effect takes the style's place.
function captionRules(c) {
  const s = captionLook(c), size = unit(s.size * (c.size || 1)), { 'text-transform': upper, ...vars } = varsFor(s);
  const mid = `translateY(calc(50% - 25cqh + var(--bt-shift, ${s.nudge || 0}em)))`;
  return `::cue { ${Object.entries(vars).map(([k, v]) => `${k}: ${v}`).join('; ')}; --size: ${size}cqmin; --bt-card: ${size}; --bt-preset: ${s.id}; --bt-words: ${c.words || s.words};${s.bigFont ? ` --bt-font2: ${s.bigFont};` : ''} --wfx-color: ${s.tint}; line-height: 1.2; max-width: ${unit(MAX)}cqmin; text-wrap: balance; overflow-wrap: normal; transform: ${mid}; text-transform: ${upper}; }`;
}
const norm = (s) => s.trim().replace(/\s+/g, ' ').replace(/\s*;$/, '');
const COLOR = '(rgba?\\([^)]*\\)|#[0-9a-f]{3,8}|[a-z]+)';
// The same style read back from the page: get(name) is what its CSS says now. Null when it says what only the page can draw.
function lookFromCss(get) {
  const s = CAPTION_STYLES[norm(get('--bt-preset') || '')];
  if (!s || !/^(none)?$/.test(norm(get('--fill') || ''))) return null;
  const was = varsFor(s), now = (k) => { const v = norm(get(k) || ''); return v && v !== norm(was[k]) ? v : null; }, em = (v, d) => { const n = parseFloat(v); return Number.isFinite(n) ? n : d; };
  const out = { ...s, tint: norm(get('--wfx-color') || '') || s.color };
  if (now('--color')) out.text = now('--color');
  if (now('--stroke')) out.outline = em(now('--stroke'), s.outline);
  if (now('--stroke-color')) out.ink = now('--stroke-color');
  if (now('--shadow')) out.shadow = [...now('--shadow').matchAll(new RegExp(`(-?[\\d.]+)(?:em)? (-?[\\d.]+)(?:em)? ([\\d.]+)(?:em)? ${COLOR}`, 'gi'))].map((m) => [+m[1], +m[2], +m[3], m[4]]);
  if (now('--box')) out.box = { ...(s.box || { x: 0.35, y: 0.1, r: em(now('--box-radius'), 0), one: true }), color: now('--box') };
  if (now('--spacing')) out.spacing = em(now('--spacing'), 0);
  if (now('--italic')) out.italic = /italic/.test(now('--italic'));
  if (now('--weight')) out.weight = now('--weight') === 'bold' ? 700 : Number(now('--weight')) || s.weight;
  const font = norm(get('--font') || '');
  if (font && font !== norm(s.font)) { out.font = font; out.bigFont = undefined; }
  if (now('text-transform')) { out.upper = now('text-transform') === 'uppercase'; out.lower = now('text-transform') === 'lowercase'; }
  return out;
}
const ours = (prelude) => /^::cue(\(:|\(\[|$)/.test(prelude) || /^@keyframes (wfx|bt)-/.test(prelude);
// What a caption file has now, as an Auto Clipper's captions are written: { style, font, text, color, size, y, words }, or null.
function lookOfVtt(vtt) {
  const css = vtt.styles.join('\n'), id = /--bt-preset: ([\w-]+)/.exec(css)?.[1], s = CAPTION_STYLES[id], at = Number(/viewportanchor:[\d.]+%,([\d.]+)%/.exec(vtt.regions[0] || '')?.[1]), one = (k) => new RegExp(`${k}: ([^;}]+)`).exec(css)?.[1]?.trim();
  if (!s) return null;
  const font = Object.entries(FONTS).find(([, f]) => f.font === one('--font')), own = font && font[1].font !== s.font ? font[0] : undefined, base = captionLook({ style: id, font: own }).size;
  return { style: id, ...(own ? { font: own } : {}), ...(one('[^-]--color') !== s.text ? { text: hex(one('[^-]--color'), undefined) } : {}), color: hex(one('--wfx-color'), s.color), size: Math.round(((parseFloat(one('--size')) * 10.8) / base) * 100) / 100 || 1, y: at / 100 || s.y, words: Number(one('--bt-words')) || s.words };
}
// A caption file (read) in a style. lib: the editor's captions.mjs. c.y: the middle of the words, 0-1 of the picture's height.
function cardVtt(vtt, c, lib) {
  const id = /\bid:(\S+)/.exec(vtt.regions[0] || '')?.[1] || 'main', kept = lib.cssRules(vtt.styles.join('\n')).filter((x) => !ours(norm(x.prelude))).map((x) => `${norm(x.prelude)} {${x.block}}`);
  return { ...vtt, regions: [`id:${id}\nwidth:100%\nlines:8\nregionanchor:50%,50%\nviewportanchor:50%,${r(c.y * 100)}%`, ...vtt.regions.slice(1)], styles: [[captionRules(c), ...kept].join('\n')],
    cues: vtt.cues.map((q) => ({ ...q, ...(/\b(region|line):/.test(q.settings || '') ? {} : { settings: `${q.settings || ''} region:${id}`.trim() }), ...(/<\d+:\d{2}/.test(q.text) ? {} : { text: lib.timedText(lib.cuePlain(q.text), q.start, q.end) }) })) };
}
const cardText = (text, c, lib) => lib.writeVtt(cardVtt(lib.readVtt(text), c, lib));
// Picks a style for a caption file (read): its place stays, unless the style has its own.
function pickVtt(vtt, id, lib, mine) {
  const was = lookOfVtt(vtt), line = Number(/viewportanchor:[\d.]+%,([\d.]+)%/.exec(vtt.regions[0] || '')?.[1]), look = pickLook(id, was, mine);
  if (!look) return vtt;
  const card = /--bt-card/.test(vtt.styles.join('\n')), own = mine?.some((p) => p.id === id) && look.y, y = own || (was || look.y !== 0.66 ? look.y : line ? (card ? line / 100 : Math.max(0.1, line / 100 - 0.06)) : look.y);
  const next = cardVtt(vtt, { ...look, y }, lib);
  return was || own ? regroup(next, look.words || CAPTION_STYLES[look.style].words, lib) : next;
}
// A caption's words, each with its time and whether it stands out: [{ text, from, key }].
function wordsOf(cue, lib) {
  const out = [];
  const walk = (nodes, t, key, who) => nodes.forEach((n) => { const at = n.t ?? t, k = n.type === 'tag' && n.classes.includes('key') ? true : n.type === 'tag' && n.classes.includes('nokey') ? false : key, p = (n.type === 'tag' && Number(n.classes.find((c) => /^who\d+$/.test(c))?.slice(3))) || who; if (n.type === 'tag') return walk(n.children, at, k, p);
    n.text.split(/(\s+)/).forEach((s) => { if (/\n/.test(s) && out.length) out.br = true; if (s.trim()) { out.push({ text: s, from: at, ...(k === undefined ? {} : { key: k }), ...(p ? { who: p } : {}), ...(out.br ? { br: true } : {}) }); out.br = false; } }); });
  walk(lib.cueNodes(cue.text), cue.start, undefined);
  delete out.br;
  return out;
}
const classOf = (w) => [...(w.key === undefined ? [] : [w.key ? 'key' : 'nokey']), ...(w.who ? [`who${w.who}`] : [])].join('.');
const cueText = (words, lib) => words.map((w, i) => `${w.br ? '\n' : i ? ' ' : ''}<${lib.vttTime(w.from)}>${classOf(w) ? `<c.${classOf(w)}>${lib.cueEscape(w.text)}</c>` : lib.cueEscape(w.text)}`).join('');
// The word `n` of a caption made to stand out, or not anymore. The first one clicked takes the place of the one picked here.
function toggleKey(words, n, auto) {
  const on = keysOf(words, auto), picked = words.some((w) => w.key !== undefined);
  return words.map((w, i) => ({ ...w, key: i === n ? !on.includes(i) : picked && on.includes(i) }));
}
// The same on a clip's word list; page: the words of one caption, each with its place (i) in that list.
function clickKey(list, page, n, auto) {
  const set = new Map(toggleKey(page, n, auto).map((w) => [w.i, w.key]));
  return list.map((w, i) => (set.has(i) ? { ...w, key: set.get(i) } : w));
}
const autoKey = (style) => ['key', 'stack'].includes(CAPTION_STYLES[style]?.mark); // a look that picks its own key word
const withKey = (vtt, cueId, n, auto, lib) => ({ ...vtt, cues: vtt.cues.map((q) => (q.id === cueId ? { ...q, text: cueText(toggleKey(wordsOf(q, lib), n, auto), lib) } : q)) });
// The words clicked by hand, and who says them, put back on captions that were written again: found by the word and the ones beside it.
const near = (list, i) => { const [a, w, b] = [list[i - 1]?.text, list[i].text, list[i + 1]?.text]; return [`${a} ${w} ${b}`, `${a} ${w} `, ` ${w} ${b}`]; }; // beside a cut one neighbour is another one
function keepKeys(vtt, marks, lib) {
  if (!marks.some((m) => m.key !== undefined || m.who)) return vtt;
  const want = new Map(marks.flatMap((m, i) => near(marks, i).map((k) => [k, m])).reverse()), cues = vtt.cues.map((q) => wordsOf(q, lib)), all = cues.flat();
  let n = 0;
  return { ...vtt, cues: vtt.cues.map((q, k) => { const words = cues[k].map((w) => { const m = near(all, n++).map((k) => want.get(k)).find(Boolean); return { ...w, ...(m?.key === undefined ? {} : { key: m.key }), ...(m?.who ? { who: m.who } : {}) }; }); return words.some((w) => w.key !== undefined || w.who) ? { ...q, text: cueText(words, lib) } : q; }) };
}
// Who says each caption word, from the clip's own words in order; what the captions said about it before is dropped.
function sayWho(vtt, said, lib) {
  const want = new Map(said.flatMap((m, i) => near(said, i).map((k) => [k, i])).reverse()), cues = vtt.cues.map((q) => wordsOf(q, lib)), all = cues.flat();
  let n = 0, at = 0;
  // The next few words first, so a line two people both say is told apart; after a cut, by the words beside it.
  const find = (i) => { for (let k = at; k < Math.min(said.length, at + 3); k++) if (said[k].text === all[i].text) return k; return near(all, i).map((k) => want.get(k)).find((k) => k !== undefined); };
  return { ...vtt, cues: vtt.cues.map((q, k) => { const words = cues[k].map(({ who, ...w }) => { const m = find(n++); if (m !== undefined) at = m + 1; return { ...w, ...(said[m]?.who ? { who: said[m].who } : {}) }; }); return words.some((w) => w.key !== undefined || w.who) || cues[k].some((w) => w.who) ? { ...q, text: cueText(words, lib) } : q; }) };
}
// The same captions, this many words at a time. A pause, the end of a sentence and a caption placed by hand still end one.
function regroup(vtt, size, lib) {
  const css = vtt.styles.join('\n').replace(/--bt-words: \d+/, `--bt-words: ${size}`), used = new Set(vtt.cues.map((q) => q.id)), out = [];
  let run = null;
  const flush = () => {
    if (!run) return;
    const { words, first } = run;
    for (let i = 0; i < words.length; i += size) {
      const part = words.slice(i, i + size), last = part.at(-1), next = words[i + size];
      let id = part[0].id; if (!id || out.some((q) => q.id === id)) { let n = out.length + 1; while (used.has(`c${n}`)) n++; id = `c${n}`; used.add(id); }
      out.push({ ...first, id, start: part[0].from, end: Math.min(next?.from ?? Infinity, last.end), text: cueText(part.map((w) => ({ ...w, br: false })), lib) });
    }
    run = null;
  };
  for (const q of [...vtt.cues].sort((a, b) => a.start - b.start)) {
    const words = wordsOf(q, lib).map((w, i, all) => ({ ...w, from: i ? w.from : q.start, end: all[i + 1]?.from ?? q.end, ...(i ? {} : { id: q.id }) })), before = run?.words.at(-1);
    if (!words.length) continue;
    if (run && (q.start - before.end > 0.35 || q.settings !== run.first.settings || (words[0].who || 0) !== (before.who || 0) || /[.!?…]["')]?$/.test(before.text))) flush();
    if (run) run.words.push(...words); else run = { first: q, words };
  }
  flush();
  return { ...vtt, styles: [css], cues: out };
}
// The size a card's captions were drawn for, or null when the file has another look.
const cardSize = (text) => Number(/--bt-card: ([\d.]+)/.exec(text)?.[1]) || null;

module.exports = { sayWho, PRESETS, GROUPS, CAPTION_STYLES, FIRST, EDITOR_WAS, FONTS, FACES, COLORS, MAX, POP, inkOn, inkOf, wrap, pieces, captionLook, pickLook, autoLook, brandLook, tidyPreset, pickKey, keysOf, toggleKey, clickKey, autoKey, beatsOf, steps, changesAt, captionRules, lookFromCss, lookOfVtt, cardVtt, cardText, cardSize, pickVtt, wordsOf, withKey, keepKeys, regroup };
