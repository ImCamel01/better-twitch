// @ts-check
/**
 * A filter of the library as CSS: its grade as one SVG filter in a data URL, which says which filter it is and how
 * strong (`data-look='filters/teal-orange 0.8'`). One module, so a filter the person puts in (the page, src/lib/grade.ts)
 * and one an agent is told of (the server, server/using.mjs) are written alike and read back the same.
 */

/** @typedef {{ mix?: number[], sat?: number, all?: number[], r?: number[], g?: number[], b?: number[], other?: { mix: number[], r: number[], g: number[], b: number[] }, split?: number[] }} Grade a grade, as the library writes it (openfilm/studio Grade) */

/** The SVG filter's id. */
export const LOOK_FILTER_ID = 'openfilm-look';

const SAMPLES = 17;
const IDENTITY_MIX = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
const round = (/** @type {number} */ n) => Math.round(n * 1000) / 1000;
const clamp = (/** @type {number} */ n) => Math.min(1, Math.max(0, n));
const lerp = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ k) => a + (b - a) * k;

/** A curve's value at x (0–1), straight between its points. @param {readonly number[] | undefined} table @param {number} x */
function at(table, x) {
  if (!table?.length) return x;
  if (table.length === 1) return table[0];
  const p = clamp(x) * (table.length - 1);
  const i = Math.min(table.length - 2, Math.floor(p));
  return lerp(table[i], table[i + 1], p - i);
}

/** One channel's whole curve (every channel's, then its own), taken `amount` of the way from straight. @param {Grade} grade @param {readonly number[] | undefined} own @param {number} amount */
function channel(grade, own, amount) {
  return Array.from({ length: SAMPLES }, (_, i) => {
    const x = i / (SAMPLES - 1);
    return round(clamp(lerp(x, at(own, at(grade.all, x)), amount)));
  });
}

const svgData = (/** @type {string} */ svg) => `data:image/svg+xml,${svg.replace(/[%#<>"]/g, (c) => encodeURIComponent(c))}`;

/**
 * The library's filters that make a picture crisper as well, by their names: how wide the blur is that it is set against
 * (px of a stage 1920 long), and how much of the difference is added. A clip wears such a filter as a table of colors
 * (openfilm/color filterCtf), which cannot hold this: finish.mjs draws it beside the table, by the file's name.
 */
const CRISP = /** @type {Record<string, { reach: number, gain: number }>} */ ({ '4k': { reach: 0.8, gain: 1.8 } });
const WORN = /(?:^|\/)filter-([\w-]+)-(\d{1,3})\.ctf$/;
/** What the library calls a filter, of its id, or of that as a file's name has it: `community/v1/filter/4k-v1-<revision>`, `filter/4k`. @param {string} id */
const nameOf = (id) => id.replace(/^(?:.*[-/])?filters?[-/]/, '').replace(/-v\d+-[0-9a-f]{64}$/, '');

/** How crisp the filter among a clip's `files` makes it (`strong`, 0-1: in place of how strong its file is); null: none that does.
 * @param {readonly string[]} files @param {number} [strong] @returns {{ reach: number, gain: number } | null} */
export function crispOf(files, strong) {
  for (const file of files) {
    const m = WORN.exec(file.split(/[?#]/)[0]), name = m ? nameOf(m[1]) : '', how = Object.hasOwn(CRISP, name) ? CRISP[name] : null;
    const k = how ? clamp(strong ?? Number(m?.[2]) / 100) : 0;
    if (how && k > 0) return { reach: how.reach, gain: round(how.gain * k) };
  }
  return null;
}

/** The steps that make `from` crisper: how it differs from itself blurred, added to it. Both made whole first, so that the
 * picture's own edge gets no rim, and that edge put back after. @param {string} from @param {{ reach: number, gain: number }} how @param {string} out */
export const crispSteps = (from, { reach, gain }, out) => {
  const whole = (/** @type {string} */ a, /** @type {string} */ b) => `<feColorMatrix in='${a}' values='1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 0 1' result='${b}'/>`;
  return `<feGaussianBlur in='${from}' stdDeviation='${round(reach)}' result='${out}b'/>${whole(`${out}b`, `${out}c`)}${whole(from, `${out}w`)}`
    + `<feComposite in='${out}w' in2='${out}c' operator='arithmetic' k1='0' k2='${round(1 + gain)}' k3='${-gain}' k4='0' result='${out}s'/>`
    + `<feComposite in='${out}s' in2='SourceAlpha' operator='in' result='${out}'/>`;
};

/** A grade of two parts, as far as its strength goes: each part's mix and curves, the second laid over the first as much
 * as the color's split says, and that over the picture. @param {Grade} grade @param {number} k @returns {string[]} */
function split(grade, k) {
  const { other, split: [r, g, b, off] = [0, 0, 0, 0] } = grade;
  const part = (/** @type {Grade} */ p, /** @type {string} */ out) => {
    const m = p.mix ?? IDENTITY_MIX, rows = [0, 1, 2].map((i) => `${m.slice(i * 4, i * 4 + 3).join(' ')} 0 ${m[i * 4 + 3]}`);
    const fn = (/** @type {string} */ c, /** @type {number[] | undefined} */ own) => `<feFunc${c} type='table' tableValues='${(own ?? [0, 1]).join(' ')}'/>`;
    return `<feColorMatrix in='SourceGraphic' values='${rows.join(' ')} 0 0 0 1 0'/><feComponentTransfer result='${out}'>${fn('R', p.r)}${fn('G', p.g)}${fn('B', p.b)}</feComponentTransfer>`;
  };
  const up = (/** @type {string} */ c) => `<feFunc${c} type='gamma' exponent='0.45'/>`;
  const eased = Array.from({ length: SAMPLES * 2 - 1 }, (_, i) => { const t = i / (SAMPLES * 2 - 2); return round(t * t * (3 - 2 * t)); });
  return [part(grade, 'one'), part(other ?? {}, 'two'),
    `<feComponentTransfer in='SourceGraphic'>${up('R')}${up('G')}${up('B')}</feComponentTransfer><feColorMatrix values='0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 ${r} ${g} ${b} 0 ${off}'/>`,
    `<feComponentTransfer result='much'><feFuncA type='table' tableValues='${eased.join(' ')}'/></feComponentTransfer>`,
    `<feComposite in='two' in2='much' operator='in' result='some'/><feComposite in='some' in2='one' operator='over' result='both'/>`,
    `<feComposite in='both' in2='SourceGraphic' operator='arithmetic' k1='0' k2='${round(k)}' k3='${round(1 - k)}' k4='0' result='look'/>`];
}

/** The filter function a grade is at `amount` (0–1), named by the library's id. @param {string} id @param {Grade} grade @param {number} [amount] */
export function gradeFilter(id, grade, amount = 1) {
  const k = clamp(amount);
  /** @type {string[]} */
  const parts = [], crisp = crispOf([`filter-${nameOf(id)}-${Math.round(k * 100)}.ctf`], k);
  if (grade.other) parts.push(...split(grade, k));
  else if (grade.mix?.length === 12) {
    const m = grade.mix.map((v, i) => round(lerp(IDENTITY_MIX[i], v, k)));
    const rows = [0, 1, 2].map((r) => `${m.slice(r * 4, r * 4 + 3).join(' ')} 0 ${m[r * 4 + 3]}`);
    parts.push(`<feColorMatrix type='matrix' values='${rows.join(' ')} 0 0 0 1 0'/>`);
  }
  if (grade.sat != null && grade.sat !== 1) parts.push(`<feColorMatrix type='saturate' values='${round(lerp(1, grade.sat, k))}'/>`);
  if (!grade.other && (grade.all || grade.r || grade.g || grade.b)) {
    const fn = (/** @type {'R' | 'G' | 'B'} */ c, /** @type {number[] | undefined} */ own) => `<feFunc${c} type='table' tableValues='${channel(grade, own, k).join(' ')}'/>`;
    parts.push(`<feComponentTransfer>${fn('R', grade.r)}${fn('G', grade.g)}${fn('B', grade.b)}</feComponentTransfer>`);
  }
  if (crisp) parts.push(crispSteps('look', crisp, 'crisp'));
  const svg = `<svg xmlns='http://www.w3.org/2000/svg'><filter id='${LOOK_FILTER_ID}' x='0' y='0' width='1' height='1' color-interpolation-filters='sRGB' data-look='${id} ${round(k)}'${crisp ? ` data-crisp='${crisp.reach} ${crisp.gain}'` : ''}>${parts.join('')}</filter></svg>`;
  return `url("${svgData(svg)}#${LOOK_FILTER_ID}")`;
}
