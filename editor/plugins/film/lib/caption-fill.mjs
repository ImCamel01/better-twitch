// @ts-check
/**
 * Harvest: captions made when they are asked for, of the whole film or of some stretches of it (a piece of the
 * timeline): what is said there and has no caption gets one, or all of them there are made again. Every caption outside
 * those stretches, and every one the person made or changed inside them, stays as it is. Plain, for Node (the app asks,
 * caption-tracks.mjs) and for the editor (one step of its undo).
 */
import { SAID_NOTE, SPEECH_NOTE, SUBTITLE_LAYOUT_NOTE, cssRules } from './captions.mjs';

/** @typedef {import('./captions.mjs').Vtt} Vtt @typedef {import('./captions.mjs').VttCue} VttCue */
/** Stretches of the film in seconds; null: all of it. @typedef {readonly (readonly [number, number])[] | null} Ranges */

/** How much (s) of a line may be under a caption that is there and the line still have none. */
const SLACK = 0.08;

/** Whether a caption is in the stretches: its middle is. @param {VttCue} c @param {Ranges} [ranges] */
export const cueIn = (c, ranges) => !ranges || ranges.some(([a, b]) => { const mid = (c.start + c.end) / 2; return mid >= a && mid < b; });

/** What is said in the stretches with no caption over it. @param {readonly VttCue[]} cues @param {readonly VttCue[]} said @param {Ranges} [ranges] @returns {VttCue[]} */
export const uncaptioned = (cues, said, ranges) => said.filter((s) => cueIn(s, ranges) && !cues.some((c) => Math.min(c.end, s.end) - Math.max(c.start, s.start) > SLACK));

const ownId = (/** @type {{ prelude: string }} */ r) => /^::cue\(#([^)\s]+)\)$/.exec(r.prelude.replace(/\s+/g, ''))?.[1] ?? null;
/**
 * The file's STYLE with the own looks of captions `gone` taken out, and those of `copies` (new id → the caption whose
 * look it takes) put in. A rule for one caption is `::cue(#id)`; any other is left as it is.
 * @param {readonly string[]} styles @param {ReadonlySet<string>} gone @param {readonly [string, string][]} copies
 */
export function restyled(styles, gone, copies) {
  if (!gone.size && !copies.length) return [...styles];
  const rules = cssRules(styles.join('\n'));
  const kept = rules.filter((r) => { const id = ownId(r); return id === null || !gone.has(id); });
  for (const [id, from] of copies) for (const r of rules) if (ownId(r) === from) kept.push({ prelude: `::cue(#${id})`, block: r.block });
  const css = kept.map((r) => `${r.prelude.replace(/\s+/g, ' ').trim()} {${r.block.includes('\n') ? r.block : ` ${r.block.trim()} `}}`).join('\n');
  return css.trim() ? [css] : [];
}
/** Whether some of the captions have a look of their own (one piece styled apart from the rest). @param {Vtt} vtt */
export const ownLooks = (vtt) => cssRules(vtt.styles.join('\n')).some((r) => ownId(r) !== null);

/** The caption of `list` nearest in time to `c`. @param {VttCue} c @param {readonly VttCue[]} list @returns {VttCue | null} */
export function nearestCue(c, list) {
  let best = null, least = Infinity;
  for (const x of list) { const away = Math.max(x.start - c.end, c.start - x.end); if (away < least) { least = away; best = x; } }
  return best;
}

/**
 * The file `was` with what is said (`said`, as caption-tracks.mjs speechVtt writes it) captioned in `ranges`. `again`:
 * the captions there are taken off first. New ones take the look and the place of the captions there were in their
 * stretch, else of the file's.
 * @param {Vtt} was @param {Vtt} said @param {{ ranges?: Ranges, again?: boolean }} [o] @returns {Vtt}
 */
export function fillSpeech(was, said, { ranges = null, again = false } = {}) {
  const off = again ? was.cues.filter((c) => cueIn(c, ranges)) : [];
  const kept = was.cues.filter((c) => !off.includes(c));
  const add = uncaptioned(kept, said.cues, ranges);
  if (!add.length) return was;
  const region = /\bid:(\S+)/.exec(was.regions[0] ?? '')?.[1];
  const taken = new Set(was.cues.map((c) => c.id));
  /* a stretch's own captions show how new ones there look, before any others do */
  const model = (/** @type {VttCue} */ c) => {
    const range = ranges?.filter((r) => cueIn(c, [r])) ?? null;
    return nearestCue(c, was.cues.filter((x) => cueIn(x, range)));
  };
  let n = 0;
  /** @type {[string, string][]} */
  const copies = [];
  const made = add.map((c) => {
    do n += 1; while (taken.has(`c${n}`));
    const id = `c${n}`, like = model(c), place = like ?? was.cues[0];
    taken.add(id);
    if (like?.id) copies.push([id, like.id]);
    return { ...c, id, settings: place ? place.settings : region ? `region:${region} align:center` : c.settings };
  });
  return {
    ...was,
    notes: [...said.notes.filter((t) => t.startsWith(SPEECH_NOTE)), ...was.notes.filter((t) => ![SPEECH_NOTE, SAID_NOTE, SUBTITLE_LAYOUT_NOTE].some((k) => t.startsWith(k))), ...said.notes.filter((t) => t.startsWith(SAID_NOTE))],
    styles: restyled(was.styles, new Set(off.map((c) => c.id).filter(Boolean)), copies),
    cues: [...kept, ...made].sort((a, b) => a.start - b.start || a.end - b.end),
  };
}
