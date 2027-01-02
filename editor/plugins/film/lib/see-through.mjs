// @ts-check
// A see-through video over footage (a motion graphic: VP9 in a webm, its alpha beside it) on the Mac's compositor. Its
// decoder reads none of those, and the browser shows a handful of its frames a second. ffmpeg unpacks the frames a part
// shows, and the compositor lays them down as the pictures it knows already, photos.
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ffmpeg } from 'openfilm/kernel/media-tools';
import { metalLook } from './metal-look.mjs';

/** @typedef {{ num: number, den: number, frames: number, size: [number, number] }} SeeThrough Its rate, and how many frames it has. */

/** A picture of it as the browser shows one: its matrix undone, its curve left alone (a see-through video's the browser
 * takes for sRGB, unlike any other's). The PNG has to say so, or the Mac reads it by the video's curve, and darker. */
const PICTURE = 'scale=in_color_matrix=bt709:in_range=tv:out_range=pc:flags=accurate_rnd+full_chroma_int+bilinear,format=rgba,'
  + 'setparams=color_primaries=bt709:color_trc=iec61966-2-1:colorspace=gbr:range=pc';

/** What a part's frames of it need, null for a video whose frames or colors the browser may show in a way of its own.
 * @param {string} file @param {AbortSignal} [signal] @returns {Promise<SeeThrough | null>} */
export async function seeThrough(file, signal) {
  if (process.platform !== 'darwin' || !/\.webm$/i.test(file)) return null;
  const out = await new Promise((done) => execFile('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries',
    'stream=codec_name,pix_fmt,width,height,start_time,avg_frame_rate,r_frame_rate,sample_aspect_ratio,color_range,color_space,color_primaries,color_transfer:stream_tags=alpha_mode:format=start_time,duration', '-of', 'json', file],
  { signal, timeout: 30_000 }, (error, stdout) => done(error ? '' : stdout)));
  signal?.throwIfAborted();
  try {
    const { streams: [s], format } = JSON.parse(out), [num, den] = s.avg_frame_rate.split('/').map(Number);
    const tags = Object.fromEntries(Object.entries(s.tags ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
    const frames = Math.round(Number(format.duration) * num / den);
    return s.codec_name === 'vp9' && s.pix_fmt === 'yuv420p' && tags.alpha_mode === '1' && s.color_range === 'tv'
      && [s.color_space, s.color_primaries, s.color_transfer].every((c) => c === 'bt709') && (s.sample_aspect_ratio ?? '1:1') === '1:1'
      && s.avg_frame_rate === s.r_frame_rate && num / den >= 1 && num / den <= 120 && frames > 0
      && Number(s.start_time) === 0 && Number(format.start_time) === 0 && Math.max(s.width, s.height) <= 4096
      ? { num, den, frames, size: [s.width, s.height] } : null;
  } catch { return null; }
}

/** The frame shown at `time` (microseconds). A webm's clock counts milliseconds: a frame may begin half of one before its time.
 * @param {SeeThrough} of @param {number} time */
export const frameAt = ({ num, den, frames }, time) => Math.min(frames - 1, Math.max(0, Math.floor((time / 1e6 + 0.0005) * num / den)));

/** A folder for a part's pictures. */
export const pictureFolder = () => mkdtemp(join(tmpdir(), 'openfilm-pictures-'));

/** The frames `from` to `to` of `file` as PNGs in `dir`, each named by its number.
 * @param {string} file @param {SeeThrough} of @param {string} dir @param {number} from @param {number} to @param {AbortSignal} [signal] */
export async function unpack(file, { num, den }, dir, from, to, signal) {
  await mkdir(dir, { recursive: true });
  await ffmpeg(['-c:v', 'libvpx-vp9', ...(from ? ['-ss', String((from - 0.5) * den / num)] : []), '-i', file, '-map', '0:v:0', '-frames:v', String(to - from + 1),
    '-vf', PICTURE,
    '-fps_mode', 'passthrough', '-compression_level', '1', '-pred', 'none', '-start_number', String(from), join(dir, '%d.png')], { signal }).done;
}

/**
 * A part with its pages (`ink`) under the see-through videos instead of over everything: subtitles a graphic covers.
 * They become pictures like the others, before the first of them on each frame.
 * @template {{ frames: any[][], stills?: { file: string, size: [number, number] }[], looks?: number[][], width: number, height: number }} T
 * @param {T} plan @param {import('./metal-pages.mjs').Overlay} ink @param {string} dir the folder of the part's pictures @returns {Promise<T>}
 */
export async function pagesUnder(plan, { overlay, overlays, overlayIndices }, dir) {
  const pages = overlays ?? (overlay ? [overlay] : []);
  if (!pages.length) return plan;
  const { width, height } = plan, stills = plan.stills ?? [], looks = plan.looks ?? [];
  const whole = metalLook(/** @type {any} */ ({ still: true, natural: [width, height], box: [width, height], matrix: [1, 0, 0, 1, 0, 0], fit: 'fill',
    position: '50% 50%', opacity: 1, blend: 'normal', filter: 'none' }), 1, [width, height]);
  if (!whole) throw new Error('unsupported pages');
  const files = await Promise.all(pages.map(async (png, i) => {
    const file = join(dir, `page-${i}.png`);
    await writeFile(file, Buffer.from(png, 'base64'));
    return file;
  }));
  const all = [...stills, ...files.map((file) => ({ file, size: /** @type {[number, number]} */ ([width, height]) }))];
  const frames = plan.frames.map((frame, f) => {
    const page = overlays ? /** @type {number[]} */ (overlayIndices)[f] : 0;
    if (page < 0) return frame;
    const first = frame.findIndex((layer) => layer.still !== undefined && stills[layer.still].file.startsWith(dir)), at = first < 0 ? frame.length : first;
    return [...frame.slice(0, at), { still: stills.length + page, look: looks.length }, ...frame.slice(at)];
  });
  return { ...plan, ...inTurn(frames, all), looks: [...looks, whole] };
}

/** The pictures in the order the frames come to them: the compositor opens the next few after the last one shown.
 * @param {any[][]} frames @param {{ file: string, size: [number, number] }[]} stills */
function inTurn(frames, stills) {
  /** @type {Map<number, number>} */
  const turn = new Map();
  for (const frame of frames) for (const { still } of frame) if (still !== undefined && !turn.has(still)) turn.set(still, turn.size);
  return { frames: frames.map((frame) => frame.map((layer) => (layer.still === undefined ? layer : { ...layer, still: turn.get(layer.still) }))),
    stills: [...turn.keys()].map((i) => stills[i]) };
}
