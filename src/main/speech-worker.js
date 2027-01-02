// Turns speech into timed words. Runs as its own process so a long clip can't hold up recording or the window.
// Started by speech.js with the model folder and a file of 16 kHz mono float samples.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { OfflineRecognizer } = require('sherpa-onnx-node');
const { wordsFrom, chunks } = require('./speech-words');

const [dir, pcm, kind] = process.argv.slice(2);
const RATE = 16000;
const file = (end) => path.join(dir, fs.readdirSync(dir).find((f) => f.endsWith(end)) || end);
const config = path.join(dir, 'ort.config');

const recognizer = new OfflineRecognizer({
  featConfig: { sampleRate: RATE, featureDim: 80 },
  modelConfig: {
    ...(kind === 'other' ? { omnilingual: { model: file('model.int8.onnx') } } : { transducer: { encoder: file('encoder.int8.onnx'), decoder: file('decoder.int8.onnx'), joiner: file('joiner.int8.onnx') }, modelType: 'nemo_transducer' }),
    tokens: file('tokens.txt'), debug: 0,
    numThreads: Math.max(1, Math.min(4, os.cpus().length - 2)), provider: fs.existsSync(config) ? `cpu:${config}` : 'cpu',
  },
});

const b = fs.readFileSync(pcm);
const samples = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + (b.length & ~3)));
const words = [], parts = chunks(samples, RATE);
for (const [i, [from, to]] of parts.entries()) {
  const stream = recognizer.createStream();
  stream.acceptWaveform({ sampleRate: RATE, samples: samples.slice(from, to) });
  recognizer.decode(stream);
  words.push(...wordsFrom(recognizer.getResult(stream), from / RATE, to / RATE));
  process.send({ percent: ((i + 1) / parts.length) * 100 });
}
process.send({ words }, () => process.exit(0));
