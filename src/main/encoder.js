// Which encoder writes a video. A graphics chip's own is several times as fast as x264 on a long export, so it is used where
// there is one and it works here; x264 is there for every other computer and takes over whenever the chip's fails.
// The Windows makers, their order, trial and options follow the Editor's (editor/packages/openfilm/src/encoders.mjs).
const { tools, run } = require('./tools');

const CHIPS = [
  ['h264_nvenc', (q, top) => ['-preset', 'p5', '-rc', 'vbr', '-cq', q, '-b:v', '0', '-maxrate', top, '-bufsize', top]], // NVIDIA
  ['h264_qsv', (q) => ['-preset', 'medium', '-global_quality', q]], // Intel
  ['h264_amf', (q) => ['-quality', 'quality', '-rc', 'cqp', '-qp_i', q, '-qp_p', q, '-qp_b', q]], // AMD
];
const TOP = { small: '20M', high: '45M', max: '90M' }; // the most a second of NVIDIA's may take
let on = true, found = null;
const setChip = (x) => { on = x !== false; };

// The first maker's encoder that really writes a moment of video on this computer, looked for once. exec: run, or a test's.
const look = async (exec) => {
  for (const [name, options] of CHIPS) {
    try { await exec(tools.ffmpeg, ['-hide_banner', '-nostdin', '-v', 'error', '-f', 'lavfi', '-i', 'color=gray:s=640x360:r=30:d=0.3', '-vf', 'format=yuv420p', '-c:v', name, ...options('20', TOP.high), '-f', 'null', '-'], { signal: AbortSignal.timeout(15000) }); return [name, options]; } catch { /* not here */ }
  }
  return null;
};

// Writes a video with the best encoder there is. write(codec): runs ffmpeg with these options for the picture.
// right(): whether what a chip wrote is a good video; when it isn't, the processor writes it again.
// q: { mac, x264 }, the quality on the Mac chip's scale and on x264's (the Windows makers' scales are close to x264's).
async function encodeWith(write, { mac, x264, quality = 'high', signal, right, platform = process.platform, exec = run }) {
  const tries = [];
  if (on && platform === 'darwin') tries.push(['-c:v', 'h264_videotoolbox', '-q:v', mac, '-allow_sw', '1']);
  if (on && platform === 'win32') {
    const chip = await (found ??= look(exec));
    if (chip) tries.push(['-c:v', chip[0], ...chip[1](x264, TOP[quality] || TOP.high)]);
  }
  for (const codec of tries) {
    try { const r = await write(codec); if (right && !(await right())) throw new Error('what it wrote is not right'); return r; } catch (e) {
      if (signal?.aborted) throw e;
      console.error(`${codec[1]} failed, the processor takes over:`, e.message);
    }
  }
  signal?.throwIfAborted();
  return write(['-c:v', 'libx264', '-preset', 'veryfast', '-crf', x264]);
}

module.exports = { encodeWith, setChip, forget: () => { found = null; } };
