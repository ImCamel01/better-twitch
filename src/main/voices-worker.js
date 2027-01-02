// The listening behind voices.js, in its own process so a long clip can't hold up the window or a recording.
//   who <segmentation model> <voice print model> <16 kHz samples>     -> { turns: [[from, to, person]] }
//   only <voice model> <48 kHz samples> <out>                         writes the same samples with only the voices
const fs = require('fs');
const os = require('os');
const { OfflineSpeakerDiarization, OfflineSpeechDenoiser } = require('sherpa-onnx-node');
const { chunks } = require('./speech-words');

const [what, ...rest] = process.argv.slice(2), numThreads = Math.max(1, Math.min(4, os.cpus().length - 2));
const say = (m) => process.send(m, () => process.exit(0));
if (what === 'who') {
  const [segmentation, model, pcm] = rest, b = fs.readFileSync(pcm), samples = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + (b.length & ~3)));
  // 0.5: at 0.6 and up two people in a 20 second clip came out as one. It can take one person for two in a longer talk, and never did with one alone.
  const d = new OfflineSpeakerDiarization({ segmentation: { pyannote: { model: segmentation }, numThreads }, embedding: { model, numThreads }, clustering: { numClusters: -1, threshold: 0.5 }, minDurationOn: 0.2, minDurationOff: 0.5 });
  say({ done: true, turns: d.process(samples).map((x) => [x.start, x.end, x.speaker]) });
} else {
  const [model, pcm, out] = rest, RATE = 48000, LOOK = 38 * RATE, d = new OfflineSpeechDenoiser({ model: { dpdfnet: { model }, numThreads } });
  const f = fs.openSync(pcm), to = fs.openSync(out, 'w'), total = Math.floor(fs.fstatSync(f).size / 4);
  // A piece at a time, each ending at a quiet moment, so a long video doesn't have to fit in memory.
  for (let at = 0; at < total;) {
    const look = new Float32Array(Math.min(LOOK + RATE, total - at));
    fs.readSync(f, Buffer.from(look.buffer), 0, look.length * 4, at * 4);
    const piece = look.slice(0, chunks(look, RATE)[0][1]), clean = d.run({ samples: piece, sampleRate: RATE, enableExternalBuffer: false }).samples, whole = new Float32Array(piece.length);
    whole.set(clean.subarray(0, piece.length));
    fs.writeSync(to, Buffer.from(whole.buffer));
    at += piece.length;
    process.send({ percent: (at / total) * 100 });
  }
  say({ done: true });
}
