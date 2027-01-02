// @ts-check
// A filter of the library on a track of its own (look-filter.mjs gradeFilter, in its clip's backdrop-filter), worked out
// as the browser would, for a compositor that grades by tables: what its SVG makes of each color, and how crisp it is.
// An SVG that says anything else throws, and the browser draws it.

const START = /^url\(["']?data:image\/svg\+xml,(.*)#openfilm-look["']?\)$/s;
const clamp = (/** @type {number} */ v) => (v > 0 ? (v < 1 ? v : 1) : 0);
const numbers = (/** @type {string | undefined} */ s) => (s ?? '').trim().split(/\s+/).map(Number);
const unknown = (/** @type {string} */ what) => new Error(`unsupported filter: ${what}`);

/** A color through the function of one channel. @param {Record<string, string> | undefined} fn */
function curve(fn) {
  if (!fn) return (/** @type {number} */ x) => x;
  if (fn.type === 'gamma') return (/** @type {number} */ x) => clamp(x ** Number(fn.exponent));
  const table = numbers(fn.tableValues), last = table.length - 1;
  if (fn.type !== 'table' || last < 1 || !table.every(Number.isFinite)) throw unknown('curve');
  return (/** @type {number} */ x) => { const p = clamp(x) * last, i = Math.min(last - 1, Math.floor(p)); return clamp(table[i] + (table[i + 1] - table[i]) * (p - i)); };
}

/**
 * What a filter layer's `backdrop-filter` does: `color` of a color (0–1 each), and how `crisp` it makes the picture after.
 * @param {string} css as the browser computes it
 * @returns {{ color: (v: number[]) => number[], crisp: { reach: number, gain: number } | null }}
 */
export function filterLook(css) {
  const svg = decodeURIComponent(START.exec(css.trim())?.[1] ?? '');
  const inside = /<filter\b([^>]*)>(.*)<\/filter><\/svg>$/s.exec(svg);
  if (!inside || !/color-interpolation-filters='sRGB'/.test(inside[1])) throw unknown('not one of the library');
  const sharp = /data-crisp='([\d.]+) ([\d.]+)'/.exec(inside[1]), crisp = sharp ? { reach: Number(sharp[1]), gain: Number(sharp[2]) } : null;
  /** @type {((of: Map<string, number[]>) => void)[]} every color with how much of it there is, not multiplied by that */
  const steps = [];
  /** @type {{ attrs: Record<string, string>, fns: Record<string, Record<string, string>> } | null} */
  let open = null;
  let blurred = false;
  const transfer = (/** @type {NonNullable<typeof open>} */ { attrs, fns }) => {
    const all = ['R', 'G', 'B', 'A'].map((c) => curve(fns[c]));
    steps.push((of) => { const v = from(of, attrs.in); put(of, attrs.result, v.map((x, i) => all[i](x))); });
  };
  const from = (/** @type {Map<string, number[]>} */ of, /** @type {string | undefined} */ name) => {
    const v = of.get(name ?? '');
    if (!v) throw unknown(`in ${name}`);
    return v;
  };
  const put = (/** @type {Map<string, number[]>} */ of, /** @type {string | undefined} */ name, /** @type {number[]} */ v) => { of.set('', v); if (name) of.set(name, v); };
  for (const [, close, tag, said] of inside[2].matchAll(/<(\/?)(\w+)([^>]*)>/g)) {
    const attrs = Object.fromEntries([...said.matchAll(/([\w-]+)='([^']*)'/g)].map(([, k, v]) => [k, v]));
    /* what makes it crisp comes last, after the colors */
    if (tag === 'feGaussianBlur') { if (!crisp) throw unknown('blur'); blurred = true; break; }
    if (close) { if (tag !== 'feComponentTransfer' || !open) throw unknown(tag); transfer(open); open = null; continue; }
    if (open) { if (!/^feFunc[RGBA]$/.test(tag)) throw unknown(tag); open.fns[tag.slice(-1)] = attrs; continue; }
    if (tag === 'feComponentTransfer') { open = { attrs, fns: {} }; continue; }
    if (tag === 'feColorMatrix') {
      const s = Number(attrs.values), m = attrs.type === 'saturate'
        ? [.213 + .787 * s, .715 - .715 * s, .072 - .072 * s, 0, 0, .213 - .213 * s, .715 + .285 * s, .072 - .072 * s, 0, 0, .213 - .213 * s, .715 - .715 * s, .072 + .928 * s, 0, 0, 0, 0, 0, 1, 0]
        : numbers(attrs.values);
      if (m.length !== 20 || !m.every(Number.isFinite)) throw unknown('matrix');
      steps.push((of) => {
        const v = from(of, attrs.in);
        put(of, attrs.result, [0, 1, 2, 3].map((r) => clamp(m[r * 5] * v[0] + m[r * 5 + 1] * v[1] + m[r * 5 + 2] * v[2] + m[r * 5 + 3] * v[3] + m[r * 5 + 4])));
      });
      continue;
    }
    if (tag === 'feComposite') {
      const k = ['k1', 'k2', 'k3', 'k4'].map((n) => Number(attrs[n] ?? 0)), { operator } = attrs;
      if (!['in', 'over', 'arithmetic'].includes(operator) || !k.every(Number.isFinite)) throw unknown('composite');
      steps.push((of) => {
        const a = from(of, attrs.in), b = from(of, attrs.in2), laid = (/** @type {number[]} */ v, /** @type {number} */ i) => (i < 3 ? v[i] * v[3] : v[3]);
        const out = [0, 1, 2, 3].map((i) => {
          const x = laid(a, i), y = laid(b, i);
          return clamp(operator === 'in' ? x * b[3] : operator === 'over' ? x + y * (1 - a[3]) : k[0] * x * y + k[1] * x + k[2] * y + k[3]);
        });
        put(of, attrs.result, out.map((x, i) => (i < 3 ? (out[3] > 0 ? clamp(x / out[3]) : 0) : x)));
      });
      continue;
    }
    throw unknown(tag);
  }
  if (open || !!crisp !== blurred) throw unknown('unfinished');
  const color = (/** @type {number[]} */ v) => {
    const of = new Map([['SourceGraphic', [...v, 1]], ['', [...v, 1]]]);
    for (const step of steps) step(of);
    return from(of, '').slice(0, 3);
  };
  color([0.5, 0.5, 0.5]); // what it takes from a step that is not there is found now
  return { color, crisp };
}

/** Those colors as a .cube file's text, red fastest. @param {(v: number[]) => number[]} color @param {number} [size] */
export function cubeOf(color, size = 33) {
  const rows = [`LUT_3D_SIZE ${size}`], at = (/** @type {number} */ i) => i / (size - 1);
  for (let b = 0; b < size; b++) for (let g = 0; g < size; g++) for (let r = 0; r < size; r++) rows.push(color([at(r), at(g), at(b)]).map((v) => v.toFixed(6)).join(' '));
  return rows.join('\n') + '\n';
}
