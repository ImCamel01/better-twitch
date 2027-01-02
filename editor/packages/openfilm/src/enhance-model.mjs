// @ts-check
/**
 * AI enhance's model as an ONNX file, written here from its weights alone (enhance/weights.bin: Real-ESRGAN's
 * realesr-general-x4v3, three parts of it to one of its gentler sibling, 16-bit floats in the order of its layers), for
 * the computers that run it in a browser (enhance-page.mjs). A Mac runs the same steps as a Core ML model
 * (enhance/mac-*.mlmodelc). A 1920x1080 picture in and out (planar RGB, 0–1):
 *
 *   made smaller (to `h` lines), sharpened four times as large by the net, halved, brought back to 1080 lines, its edges
 *   made crisper, then given back the original's finest texture and its light and tint.
 */
const W = 1920, H = 1080, FEATURES = 64, LAYERS = 32, EDGES = 1.5, DARK = -0.35, TEXTURE = 0.5, LIGHT = 24;
export const WEIGHT_BYTES = 2 * (3 * FEATURES * 9 + FEATURES + LAYERS * (FEATURES * FEATURES * 9 + FEATURES) + (LAYERS + 1) * FEATURES + FEATURES * 48 * 9 + 48);

/* ── protobuf ── */
const varint = (/** @type {number} */ n) => { const out = []; while (n > 127) { out.push((n % 128) | 128); n = Math.floor(n / 128); } out.push(n); return Uint8Array.from(out); };
const join = (/** @type {Uint8Array[]} */ parts) => {
  const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { all.set(p, at); at += p.length; }
  return all;
};
const whole = (/** @type {number} */ field, /** @type {number} */ n) => join([varint(field * 8), varint(n)]);
const bytes = (/** @type {number} */ field, /** @type {Uint8Array | string} */ v) => { const b = typeof v === 'string' ? new TextEncoder().encode(v) : v; return join([varint(field * 8 + 2), varint(b.length), b]); };
const real = (/** @type {number} */ field, /** @type {number} */ v) => join([varint(field * 8 + 5), new Uint8Array(Float32Array.of(v).buffer)]);

const FLOAT = 1, INT64 = 7, HALF = 10;

/**
 * @param {Uint8Array} weights enhance/weights.bin @param {number} h how many lines the net sees @param {boolean} half worked out in 16-bit floats
 * @returns {Uint8Array}
 */
export function enhanceModel(weights, h, half) {
  if (weights.length !== WEIGHT_BYTES) throw new Error('The enhance model is incomplete.');
  const w = (h * 16) / 9, kind = half ? HALF : FLOAT;
  /** @type {Uint8Array[]} */
  const nodes = [], held = [];
  let n = 0;
  const attribute = (/** @type {string} */ name, /** @type {number | string | number[] | { real: number }} */ v) => bytes(5, join([bytes(1, name),
    ...(typeof v === 'number' ? [whole(3, v), whole(20, 2)] : typeof v === 'string' ? [bytes(4, v), whole(20, 3)]
      : Array.isArray(v) ? [...v.map((x) => whole(8, x)), whole(20, 7)] : [real(2, v.real), whole(20, 1)])]));
  const op = (/** @type {string} */ type, /** @type {string[]} */ inputs, /** @type {Record<string, any>} */ attributes = {}, out = `t${n++}`) => {
    nodes.push(bytes(1, join([...inputs.map((i) => bytes(1, i)), bytes(2, out), bytes(4, type), ...Object.entries(attributes).map(([k, v]) => attribute(k, v))])));
    return out;
  };
  const tensor = (/** @type {number[]} */ dims, /** @type {number} */ type, /** @type {Uint8Array} */ raw) => {
    const name = `c${n++}`;
    held.push(bytes(5, join([...dims.map((d) => whole(1, d)), whole(2, type), bytes(8, name), bytes(9, raw)])));
    return name;
  };
  const cast = (/** @type {string} */ x, out = `t${n++}`) => op('Cast', [x], { to: out === 'y' ? FLOAT : kind }, out);
  const floats = (/** @type {number[]} */ dims, /** @type {number[]} */ v) => { const c = tensor(dims, FLOAT, new Uint8Array(Float32Array.from(v).buffer)); return half ? cast(c) : c; };
  const whole64 = (/** @type {number[]} */ v) => tensor([v.length], INT64, new Uint8Array(BigInt64Array.from(v.map(BigInt)).buffer));
  let at = 0;
  const weight = (/** @type {number[]} */ dims) => {
    const size = 2 * dims.reduce((a, b) => a * b, 1), c = tensor(dims, HALF, weights.slice(at, at += size));
    return half ? c : cast(c);
  };
  const add = (/** @type {string} */ a, /** @type {string} */ b) => op('Add', [a, b]), less = (/** @type {string} */ a, /** @type {string} */ b) => op('Sub', [a, b]);
  const times = (/** @type {string} */ a, /** @type {number} */ k) => op('Mul', [a, floats([1], [k])]);
  const none = '';
  const resize = (/** @type {string} */ x, /** @type {number} */ c, /** @type {number} */ hh, /** @type {number} */ ww) => op('Resize', [x, none, none, whole64([1, c, hh, ww])], { mode: 'linear', coordinate_transformation_mode: 'half_pixel' });
  const blur = (/** @type {string} */ x, /** @type {number} */ s, /** @type {number} */ r) => {
    const g = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / 2 / s ** 2)), sum = g.reduce((a, b) => a + b, 0), k = [0, 1, 2].flatMap(() => g.map((v) => v / sum));
    const p = op('Pad', [x, whole64([0, 0, r, r, 0, 0, r, r])], { mode: 'reflect' });
    return op('Conv', [op('Conv', [p, floats([3, 1, 2 * r + 1, 1], k)], { group: 3 }), floats([3, 1, 1, 2 * r + 1], k)], { group: 3 });
  };
  const conv = (/** @type {string} */ x, /** @type {number} */ from, /** @type {number} */ to) => op('Conv', [x, weight([to, from, 3, 3]), weight([to])], { pads: [1, 1, 1, 1] });
  /* PReLU said in two ReLUs, which every browser's graphics chip runs */
  const prelu = (/** @type {string} */ x) => less(op('Relu', [x]), op('Mul', [op('Relu', [op('Neg', [x])]), weight([FEATURES, 1, 1])]));
  const pool = (/** @type {string} */ x, /** @type {number} */ k) => op('AveragePool', [x], { kernel_shape: [k, k], strides: [k, k] });

  const X = half ? cast('x') : 'x';
  const soft = blur(X, 1, 3), small = resize(soft, 3, h, w);
  let t = prelu(conv(small, 3, FEATURES));
  for (let i = 0; i < LAYERS; i++) t = prelu(conv(t, FEATURES, FEATURES));
  t = pool(op('DepthToSpace', [conv(t, FEATURES, 48)], { blocksize: 4, mode: 'CRD' }), 2);
  t = add(t, op('Resize', [small, none, none, whole64([1, 3, 2 * h, 2 * w])], { mode: 'nearest', coordinate_transformation_mode: 'asymmetric', nearest_mode: 'floor' }));
  t = resize(t, 3, H, W);
  /* crisper, and the dark side of an edge never falls to black */
  t = add(t, op('Max', [times(less(t, blur(t, 1.2, 5)), EDGES), times(t, DARK)]));
  t = add(t, times(less(X, soft), TEXTURE));
  t = add(t, resize(less(pool(X, LIGHT), pool(t, LIGHT)), 3, H, W));
  t = op('Clip', [t, half ? cast(tensor([], FLOAT, new Uint8Array(4))) : tensor([], FLOAT, new Uint8Array(4)), half ? cast(tensor([], FLOAT, new Uint8Array(Float32Array.of(1).buffer))) : tensor([], FLOAT, new Uint8Array(Float32Array.of(1).buffer))]);
  cast(t, 'y');

  const value = (/** @type {number} */ field, /** @type {string} */ name) => bytes(field, join([bytes(1, name), bytes(2, bytes(1, join([whole(1, FLOAT),
    bytes(2, join([1, 3, H, W].map((d) => bytes(1, whole(1, d)))))])))]));
  const graph = join([...nodes, bytes(2, 'enhance'), ...held, value(11, 'x'), value(12, 'y')]);
  return join([whole(1, 8), bytes(7, graph), bytes(8, whole(2, 17))]);
}
