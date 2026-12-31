// @ts-check
/**
 * The caption styles the Editor had before it shared the app's (bt-captions.mjs): files made then still have them, so they
 * are told apart here, and keep their own drawing. A new pick is one of the shared styles.
 * Each was a whole look and how its words come as they are said. Each is only the STYLE of the track's WebVTT file, so the picture in the editor and the saved video draw it the
 * same way (timeline.mjs drawCaptions). The app's own process and the caption inspector both read this file.
 *
 * Plain JavaScript with no page: `:past` is a word said, `NOW` the one being said, `AHEAD` one not said yet (also in the
 * single frame that lands exactly on its time, when WebVTT calls it neither past nor future).
 */
import { cssRules, cueEscape, cueNodes, cuePlain, readVtt, timedText, vttTime, writeVtt } from './captions.mjs';
import { CAPTION_STYLES as SHARED, EDITOR_WAS, pickVtt } from './bt-captions.mjs';

const PAST = '::cue(:past)', NOW = '::cue(:past:not(:has(~ :past)))', DONE = '::cue(:past:has(~ :past))', AHEAD = '::cue([data-t]:not(:past))';
const C = 'var(--wfx-color)';
/* a word that moves is a box of its own, its space after it kept */
const BOX = 'display: inline-block; white-space: pre; ';
const SANS = 'ui-sans-serif, system-ui, -apple-system, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Helvetica Neue", Arial, sans-serif';
const look = (/** @type {Record<string, string>} */ vars) => Object.entries({
  '--weight': '400', '--color': '#ffffff', '--box': 'transparent', '--stroke-color': '#000000', '--shadow': '0em 0.05em 0.2em rgba(0,0,0,0.6)', '--wfx-color': '#ffd54a', 'line-height': '1.2', ...vars,
}).map(([k, v]) => `${k}: ${v}; `).join('');

/** @typedef {{ id: string, name: string, words: string, font?: string, rules: [string, string][] }} CaptionStyle */
/** @type {readonly CaptionStyle[]} */
const WAS = [
  { id: 'clean', name: 'Clean', words: 'plain white, words light up', rules: [
    ['::cue', `font: 500 7cqmin/1.45 ${SANS}; color: #ffffff; background: none; -webkit-text-stroke: 0.055em rgba(0,0,0,0.84); paint-order: stroke fill; text-shadow: 0em 0.05em 0.22em rgba(0,0,0,0.72); letter-spacing: 0.04em; `],
    [PAST, 'color: #ffd54a; '],
  ] },
  { id: 'pop', name: 'Pop', words: 'chunky, each word pops in', font: 'Luckiest Guy', rules: [
    ['::cue', look({ '--font': `"Luckiest Guy", ${SANS}`, '--size': '7.5cqmin', '--stroke': '0.16em', '--spacing': '0.02em' })],
    [AHEAD, 'opacity: 0; '],
    [PAST, `${BOX}animation: bt-pop 0.28s cubic-bezier(.3, 1.6, .5, 1) both; `],
    [NOW, `color: ${C}; `],
    ['@keyframes bt-pop', 'from { opacity: 0; transform: scale(0.4) } to { opacity: 1; transform: none }'],
  ] },
  { id: 'karaoke', name: 'Karaoke box', words: 'a box jumps to the word being said', rules: [
    ['::cue', look({ '--font': SANS, '--weight': '800', '--size': '6.5cqmin', '--stroke': '0.1em', '--spacing': '0em', 'word-spacing': '0.12em', 'line-height': '1.35' })],
    [AHEAD, BOX],
    [PAST, BOX],
    /* a word's space is inside it: the box stops short of its end, as far from the next word as from the one before */
    [NOW, `color: #17130a; background: ${C}; clip-path: inset(0.07em 0.2em 0.07em 0 round 0.14em); -webkit-text-stroke: 0; text-shadow: none; padding-left: 0.18em; margin-left: -0.18em; `],
    ['::cue(:past:last-child)', 'clip-path: inset(0.07em 0 0.07em 0 round 0.14em); padding-right: 0.18em; margin-right: -0.18em; '],
  ] },
  { id: 'bounce', name: 'Bounce', words: 'the word being said hops', font: 'Bangers', rules: [
    ['::cue', look({ '--font': `Bangers, ${SANS}`, '--size': '8.5cqmin', '--stroke': '0.13em', '--spacing': '0.04em' })],
    [PAST, `${BOX}animation: bt-bounce 0.4s ease-out both; `],
    [NOW, `color: ${C}; `],
    ['@keyframes bt-bounce', '0% { transform: none } 35% { transform: translateY(-0.28em) scale(1.1) } 65% { transform: translateY(0.05em) } 100% { transform: none }'],
  ] },
  { id: 'marker', name: 'Marker', words: 'a marker runs over the words', rules: [
    ['::cue', look({ '--font': SANS, '--weight': '800', '--size': '6.5cqmin', '--stroke': '0.1em', '--spacing': '0em', 'line-height': '1.35' })],
    [PAST, `background: linear-gradient(${C}, ${C}) 0 55% / 100% 86% no-repeat; -webkit-text-stroke: 0; text-shadow: none; animation: bt-marker 0.25s ease-out both; `],
    ['@keyframes bt-marker', 'from { background-size: 0% 86%; color: #ffffff } to { background-size: 100% 86%; color: #17130a }'],
  ] },
  { id: 'big', name: 'Big one-word', words: 'one huge word at a time', font: 'Anton', rules: [
    ['::cue', look({ '--font': `Anton, ${SANS}`, '--size': '14cqmin', '--stroke': '0.09em', '--spacing': '0.01em', 'line-height': '1.15', 'text-transform': 'uppercase' })],
    [AHEAD, 'display: none; '],
    [PAST, `${BOX}animation: bt-big 0.18s ease-out both; `],
    [DONE, 'display: none; '],
    ['@keyframes bt-big', '0% { transform: scale(0.7) } 60% { transform: scale(1.07) } 100% { transform: none }'],
  ] },
];

const norm = (/** @type {string} */ s) => s.trim().replace(/\s+/g, ' ');
const rulesOf = (/** @type {import('./webvtt.mjs').Vtt} */ vtt) => cssRules(vtt.styles.join('\n'));
/** What bt-captions.mjs needs to read and write a caption file. */
export const CAPTION_LIB = { cssRules, cueEscape, cueNodes, cuePlain, readVtt, timedText, vttTime, writeVtt };

/** One of the old styles, by how its words come and its font. @param {import('./webvtt.mjs').Vtt} vtt */
function wasStyle(vtt) {
  const rules = rulesOf(vtt), has = (/** @type {string} */ p) => rules.some((r) => norm(r.prelude) === p);
  const body = (/** @type {string} */ b) => norm(b).replace(/;$/, '');
  for (const s of WAS) if (s.id !== 'clean') {
    if (s.rules.slice(1).every(([p, b]) => rules.some((r) => norm(r.prelude) === p && body(r.block) === body(b))) && rules.some((r) => norm(r.prelude) === '::cue' && (!s.font || r.block.includes(s.font)))) return s;
  }
  const base = rules.find((r) => norm(r.prelude) === '::cue')?.block ?? '', past = rules.find((r) => norm(r.prelude) === PAST)?.block ?? '';
  return /500 [\d.]+cqmin\/1\.45/.test(base) && !has('::cue(:future)') && !/animation|background/.test(past) ? WAS[0] : null;
}

/** The shared style a track has, or the one that took the place of its old one; null: a look of its own. @param {import('./webvtt.mjs').Vtt} vtt */
export function captionStyleOf(vtt) {
  const css = vtt.styles.join('\n'), id = /--bt-preset: ([\w-]+)/.exec(css)?.[1];
  if (id) return SHARED[id] ? id : null;
  /* an auto clip's captions from before */
  if (/--bt-card/.test(css)) { const font = /--font: ([^;]+)/.exec(css)?.[1]; return /clip-path/.test(css) ? 'box' : ['pop', 'punch', 'comic', 'loud', 'clean'].find((s) => SHARED[s].font === font) ?? null; }
  const was = wasStyle(vtt);
  return was ? EDITOR_WAS[was.id] : null;
}

/** The size (cqmin) an old style was drawn for, which small, medium and large go by; null: the plain look, or its own. @param {string} text */
export function ownSizeOf(text) {
  const was = wasStyle(readVtt(text));
  return was && was.id !== 'clean' ? Number(/--size: ([\d.]+)cqmin/.exec(was.rules[0][1])?.[1]) || null : null;
}

/** A caption file's text with a shared style on it, its place kept. @param {string} text @param {string} id @param {any} [mine] */
export const styledText = (text, id, mine) => writeVtt(pickVtt(readVtt(text), id, CAPTION_LIB, mine));
