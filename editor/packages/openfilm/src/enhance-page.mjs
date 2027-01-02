/**
 * AI enhance in a browser out of sight (enhance.mjs): the frames asked of the host one after another, each drawn sharper
 * on the graphics chip and given back. BGRA, 1920x1080, as they came.
 */
import * as ort from './__film/vision/ort-1.31.1/ort.webgpu.bundle.min.mjs';
import { enhanceModel } from './enhance-model.mjs';
ort.env.wasm.wasmPaths = new URL('./__film/vision/ort-1.31.1/', import.meta.url).href;
ort.env.logLevel = 'error';

const PIXELS = 1920 * 1080;
const UNPACK = `@group(0) @binding(0) var<storage, read> a: array<u32>; @group(0) @binding(1) var<storage, read_write> b: array<f32>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) p: vec3u) { let i = p.y * 1920u + p.x; let c = unpack4x8unorm(a[i]);
  b[i] = c.z; b[i + ${PIXELS}u] = c.y; b[i + ${2 * PIXELS}u] = c.x; }`;
const PACK = `@group(0) @binding(0) var<storage, read> a: array<f32>; @group(0) @binding(1) var<storage, read_write> b: array<u32>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) p: vec3u) { let i = p.y * 1920u + p.x;
  b[i] = pack4x8unorm(vec4f(a[i + ${2 * PIXELS}u], a[i + ${PIXELS}u], a[i], 1.0)); }`;

/** The model ready on this computer's graphics chip: what it is run with, or null where there is none. */
async function engine(h) {
  const adapter = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter || adapter.info?.isFallbackAdapter || adapter.isFallbackAdapter) return null;
  const half = adapter.features.has('shader-f16'), weights = new Uint8Array(await (await fetch('weights.bin')).arrayBuffer());
  ort.env.webgpu.adapter = adapter;
  const make = (sixteen) => ort.InferenceSession.create(enhanceModel(weights, h, sixteen), { executionProviders: ['webgpu'], preferredOutputLocation: 'gpu-buffer', logSeverityLevel: 3 });
  const session = half ? await make(true).catch(() => make(false)) : await make(false);
  const device = await ort.env.webgpu.device;
  let lost = null;
  void device.lost.then((why) => { lost = new Error(`The graphics chip stopped: ${why.message}`); });
  const pipe = (code) => device.createComputePipeline({ layout: 'auto', compute: { module: device.createShaderModule({ code }), entryPoint: 'main' } });
  const unpack = pipe(UNPACK), pack = pipe(PACK), U = GPUBufferUsage;
  const raw = device.createBuffer({ size: PIXELS * 4, usage: U.STORAGE | U.COPY_DST }), planes = device.createBuffer({ size: PIXELS * 12, usage: U.STORAGE | U.COPY_SRC | U.COPY_DST });
  const packed = device.createBuffer({ size: PIXELS * 4, usage: U.STORAGE | U.COPY_SRC }), back = device.createBuffer({ size: PIXELS * 4, usage: U.MAP_READ | U.COPY_DST });
  const x = ort.Tensor.fromGpuBuffer(planes, { dataType: 'float32', dims: [1, 3, 1080, 1920] });
  const pass = (encoder, p, from, to) => {
    const run = encoder.beginComputePass();
    run.setPipeline(p);
    run.setBindGroup(0, device.createBindGroup({ layout: p.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: from } }, { binding: 1, resource: { buffer: to } }] }));
    run.dispatchWorkgroups(240, 135);
    run.end();
  };
  return async (frame) => {
    if (lost) throw lost;
    device.queue.writeBuffer(raw, 0, frame);
    let encoder = device.createCommandEncoder();
    pass(encoder, unpack, raw, planes);
    device.queue.submit([encoder.finish()]);
    const { y } = await session.run({ x });
    encoder = device.createCommandEncoder();
    pass(encoder, pack, y.gpuBuffer, packed);
    encoder.copyBufferToBuffer(packed, 0, back, 0, PIXELS * 4);
    device.queue.submit([encoder.finish()]);
    await back.mapAsync(GPUMapMode.READ);
    const out = back.getMappedRange().slice(0);
    back.unmap();
    y.dispose();
    return out;
  };
}

/** Every frame the host has, until it has no more. Says `no-chip` where no graphics chip can run the model. */
export async function enhanceAll(h) {
  const sharpen = await engine(h);
  if (!sharpen) return 'no-chip';
  await sharpen(new ArrayBuffer(PIXELS * 4));
  await fetch('ready', { method: 'POST' });
  const next = async () => { const r = await fetch('in'); return r.status === 200 ? r.arrayBuffer() : null; };
  let coming = next(), given = Promise.resolve();
  for (;;) {
    const frame = await coming;
    if (!frame) break;
    coming = next();
    coming.catch(() => {});
    const out = await sharpen(frame);
    await given;
    given = fetch('out', { method: 'POST', body: out }).then((r) => { if (!r.ok) throw new Error('The host stopped listening.'); });
    given.catch(() => {});
  }
  await given;
  return 'done';
}
