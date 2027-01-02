// Looks a finished video over before it is saved: that it plays, is as long as it should be, and isn't black or silent all the way.
// What to look for follows ffmpeg-skill's check (c) 2026 kajisho5, MIT (src/contentcheck.rs, src/emit.rs at 79cd9ec0). Only the key
// pictures are decoded, so it takes a second or so.
const { tools, run } = require('./tools');

const SILENT = -50; // dB at the loudest moment
let on = true;
const setCheck = (x) => { on = x !== false; };

// secs: how long it should be, when that is known. sound: whether it should have any.
// { broken: why it can't be used | null, black, silent }
async function lookOver(file, { secs = 0, sound = false, signal, exec = run } = {}) {
  const fine = { broken: null, black: false, silent: false };
  if (!on) return fine;
  let about;
  try { about = JSON.parse((await exec(tools.ffprobe, ['-v', 'error', '-show_entries', 'stream=codec_type,duration:format=duration', '-of', 'json', file], { signal })).stdout); } catch (e) { if (signal?.aborted) throw e; return { ...fine, broken: 'it cannot be opened' }; }
  const of = (type) => about.streams?.find((s) => s.codec_type === type), v = of('video'), a = of('audio'), long = (s) => Number(s?.duration) || Number(about.format?.duration) || 0;
  if (!v) return { ...fine, broken: 'it has no picture' };
  if (sound && !a) return { ...fine, broken: 'it has no sound' };
  const short = Math.max(0.5, secs * 0.01);
  if (secs && long(v) < secs - short) return { ...fine, broken: `the picture stops after ${long(v).toFixed(1)} of ${secs.toFixed(1)} seconds` };
  if (secs && sound && long(a) < secs - short) return { ...fine, broken: `the sound stops after ${long(a).toFixed(1)} of ${secs.toFixed(1)} seconds` };
  const { stderr } = await exec(tools.ffmpeg, ['-hide_banner', '-nostdin', '-nostats', '-skip_frame', 'nokey', '-i', file, '-map', '0:v:0', ...(a ? ['-map', '0:a:0', '-af', 'volumedetect'] : []), '-vf', 'scale=160:-2,blackframe=amount=98:threshold=24', '-fps_mode', 'passthrough', '-f', 'null', '-'], { okCodes: [0, 1, 69], signal });
  const seen = Number([...stderr.matchAll(/frame=\s*(\d+)/g)].at(-1)?.[1]) || 0, dark = (stderr.match(/\bpblack:/g) || []).length, loud = Number(/max_volume: (-?[\d.]+) dB/.exec(stderr)?.[1] ?? 0);
  if (!seen || /Invalid data found|error while decoding|corrupt decoded frame/i.test(stderr)) return { ...fine, broken: 'parts of it cannot be played' };
  // A short one may have a single key picture, the black one it fades in from, so all of it is looked at before it is called black.
  let black = dark >= seen;
  if (black) { const all = (await exec(tools.ffmpeg, ['-hide_banner', '-nostdin', '-nostats', '-i', file, '-map', '0:v:0', '-vf', 'fps=4,scale=160:-2,blackframe=amount=98:threshold=24', '-f', 'null', '-'], { okCodes: [0, 1, 69], signal })).stderr; black = (all.match(/\bpblack:/g) || []).length >= (Number([...all.matchAll(/frame=\s*(\d+)/g)].at(-1)?.[1]) || 0); }
  return { broken: null, black, silent: !!a && sound && loud < SILENT };
}
const damaged = (why) => new Error(`The finished video came out damaged (${why}), so it was not saved. Try again.`);
const notesOf = (x) => [x.black && 'The picture is black the whole way.', x.silent && 'No sound can be heard in it.'].filter(Boolean);

module.exports = { lookOver, notesOf, damaged, setCheck };
