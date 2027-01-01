// Names the sounds in a file. Its own process, so a long clip can't hold up the window or a recording. Started by sounds.js with the
// model folder and a file of 16 kHz mono float samples, which is read a piece at a time.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { AudioTagging } = require('sherpa-onnx-node');
const { WINDOW, HOP } = require('./sound-names');

const [dir, pcm] = process.argv.slice(2), RATE = 16000;
const tagger = new AudioTagging({ model: { ced: path.join(dir, 'model.int8.onnx'), numThreads: Math.max(1, Math.min(2, os.cpus().length - 2)), debug: 0, provider: 'cpu' }, labels: path.join(dir, 'class_labels_indices.csv'), topK: 12 });
const f = fs.openSync(pcm), total = Math.floor(fs.fstatSync(f).size / 4), size = WINDOW * RATE, looks = [];
for (let at = 0; at === 0 || at + size / 2 <= total; at += HOP * RATE) {
  const samples = new Float32Array(size);
  fs.readSync(f, Buffer.from(samples.buffer), 0, size * 4, at * 4);
  // The model makes up a name for silence.
  if (samples.every((x) => Math.abs(x) < 0.003)) { looks.push([]); continue; }
  const stream = tagger.createStream();
  stream.acceptWaveform({ sampleRate: RATE, samples });
  looks.push(tagger.compute(stream).map((e) => [e.name, e.prob]));
}
process.send({ looks }, () => process.exit(0));
