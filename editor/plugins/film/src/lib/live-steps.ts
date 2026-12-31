/**
 * The assistant's write of a film, played out: the films between the one shown and the one written, one for each thing
 * that changed, so the person sees the cuts close up, then the captions, then the rest. Only what is shown: the folder
 * has the written film all along, and the last step is always followed by that film itself. What a step says is read from
 * what differs, so it never says a thing that was not done. Pure: films in, films out.
 */
import { alike } from '../../lib/film-diff.mjs';
import type { Clip, Film } from './records.ts';

/** One film on the way. `at`: the second the playhead goes to. `lit`: the clips it is about; `out`: those about to go. */
export type LiveStep = { film: Film; label: string; at: number; lit: string[]; out?: boolean; captions?: boolean };

/** At most this many steps; past it, neighbours go together. */
export const MOST_STEPS = 28;
/** All of one write is played in about this long, however many steps it has. */
export const PLAY_MS = 12000;
export const stepMs = (steps: number) => Math.round(Math.max(180, Math.min(750, PLAY_MS / Math.max(1, steps))));

type Span = { at: number; from: number; to: number; speed: number; end: number };
type Range = [number, number];
const EDGE = 0.03;
const round = (x: number) => Math.round(x * 1000) / 1000;
const near = (a: number, b: number, by = 0.06) => Math.abs(a - b) <= by;
const PICTURE = /\.(html?|png|jpe?g|webp|gif|svg|avif)$/i;
const VIDEO = /\.(mp4|mov|webm|mkv|m4v)$/i;
const SOUND = /\.(m4a|mp3|wav|aac|ogg|flac|opus)$/i;
const bare = (src: string) => src.split(/[?#]/)[0]!;

const clipsOf = (film: Film): Clip[] => film.tracks.flatMap((t) => (t.captions ? [] : t.clips));
export const clock = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;

/** Where a clip is on the film and which seconds of its file it plays. */
function spanOf(clip: Clip, lengthOf: (src: string) => number | undefined): Span {
  const at = clip.at ?? 0, from = clip.time?.[0] ?? 0, speed = clip.speed || 1;
  const to = clip.time?.[1] ?? lengthOf(clip.src) ?? from + 5;
  return { at, from, to, speed, end: at + (to - from) / speed };
}

/** The stretches taken out of the film with what follows closing up, in seconds of the film before; none when the
    clips did anything else than that (moved about, sped up): those are told clip by clip. */
export function cutsBetween(before: Film, after: Film, lengthOf: (src: string) => number | undefined): Range[] {
  const videos = (film: Film) => film.tracks.filter((t) => !t.captions).map((t) => t.clips.filter((c) => VIDEO.test(bare(c.src)))).filter((l) => l.length);
  const long = (l: Clip[]) => l.reduce((n, c) => { const s = spanOf(c, lengthOf); return n + s.end - s.at; }, 0);
  const main = videos(before).sort((a, b) => long(b) - long(a))[0];
  if (!main) return [];
  const pool = clipsOf(after).filter((c) => VIDEO.test(bare(c.src)));
  /* what is still there of each clip, as seconds of the film before, and where it is now */
  const kept: { a: number; b: number; now: number }[] = [];
  let end = 0;
  for (const clip of main) {
    const s = spanOf(clip, lengthOf);
    end = Math.max(end, s.end);
    if (clip.reverse || clip.speedCurve) return [];
    for (const c of pool) {
      if (c.src !== clip.src) continue;
      const n = spanOf(c, lengthOf);
      if (!near(n.speed, s.speed, 0.001) || n.from < s.from - EDGE || n.to > s.to + EDGE) continue;
      const a = s.at + (n.from - s.from) / s.speed;
      kept.push({ a, b: a + (n.end - n.at), now: n.at });
    }
  }
  if (!kept.length) return [];
  kept.sort((x, y) => x.a - y.a);
  const first = Math.min(...main.map((c) => c.at ?? 0)), cuts: Range[] = [];
  let reached = first, gone = 0;
  const holes: Range[] = [];
  /* room that was empty before is not a cut */
  const covered = main.map((c) => spanOf(c, lengthOf)).sort((x, y) => x.at - y.at);
  for (const k of [...kept, { a: end, b: end, now: NaN }]) {
    if (k.a < reached - EDGE) return []; /* the same stretch twice: not a plain cut */
    if (k.a > reached + EDGE) holes.push([reached, k.a]);
    for (const hole of holes.splice(0)) for (const s of covered) {
      const a = Math.max(hole[0], s.at), b = Math.min(hole[1], s.end);
      if (b - a > EDGE) { cuts.push([round(a), round(b)]); gone += b - a; }
    }
    if (!Number.isNaN(k.now) && !near(k.now, k.a - gone, 0.12)) return [];
    reached = Math.max(reached, k.b);
  }
  return cuts;
}

/** `film` split at both ends of a stretch: what is in it has ids of its own (`doomed`), to be shown before it goes. */
function splitAt(film: Film, [a, b]: Range, lengthOf: (src: string) => number | undefined, name: (clip: Clip, from: number) => string, n: number): { film: Film; doomed: string[] } {
  const doomed: string[] = [];
  const tracks = film.tracks.map((track) => (track.captions ? track : { ...track, clips: track.clips.flatMap((clip) => {
    const s = spanOf(clip, lengthOf);
    if (s.end <= a + EDGE || s.at >= b - EDGE) return [clip];
    if (s.at >= a - EDGE && s.end <= b + EDGE) { doomed.push(clip.id); return [clip]; }
    /* a page, a picture or a sound is one thing: it is not cut in pieces here, it follows the last film */
    if (!VIDEO.test(bare(clip.src))) return [clip];
    const file = (t: number) => round(s.from + (t - s.at) * s.speed);
    const out: Clip[] = [];
    if (s.at < a - EDGE) out.push({ ...clip, time: [s.from, file(a)] });
    const mid = { ...clip, id: `${clip.id}-cut-${n}`, at: round(Math.max(a, s.at)), time: [file(Math.max(a, s.at)), file(Math.min(b, s.end))] as [number, number] };
    doomed.push(mid.id);
    out.push(mid);
    if (s.end > b + EDGE) out.push({ ...clip, id: name(clip, file(b)), at: round(b), time: [file(b), s.to] });
    return out;
  }) }));
  return { film: { ...film, tracks }, doomed };
}

/** The stretch taken out and what follows moved up. */
function closeUp(film: Film, [a, b]: Range, doomed: Set<string>, lengthOf: (src: string) => number | undefined): Film {
  const tracks = film.tracks.map((track) => (track.captions ? track : { ...track, clips: track.clips.flatMap((clip) => {
    if (doomed.has(clip.id)) return [];
    const at = clip.at ?? 0;
    if (at >= b - EDGE) return [{ ...clip, at: round(at - (b - a)) }];
    if (at >= a) return [{ ...clip, at: round(a) }];
    const s = spanOf(clip, lengthOf);
    if (s.end > b && PICTURE.test(bare(clip.src))) return [{ ...clip, time: [s.from, round(Math.max(s.from + 0.1, s.to - (b - a) * s.speed))] as [number, number] }];
    return [clip];
  }) })).filter((track) => track.captions || track.clips.length);
  return { ...film, tracks };
}

const kindOf = (clip: Clip, film?: Film): string => {
  if (film?.tracks.some((t) => t.attrs?.['data-kind'] === 'text' && t.clips.some((c) => c.id === clip.id)) && !/sticker/i.test(clip.id)) return 'text';
  const src = bare(clip.src), name = `${clip.id} ${src}`;
  if (/(^|\/)beep/i.test(src)) return 'bleep';
  if (SOUND.test(src)) return 'sound';
  if (/sticker/i.test(name)) return 'sticker';
  if (/\.html?$/i.test(src)) return /text|title|caption/i.test(name) ? 'text' : 'graphic';
  if (PICTURE.test(src)) return 'picture';
  return 'clip';
};
const ADDING: Record<string, string> = { bleep: 'Bleeping a word', sound: 'Adding a sound', sticker: 'Adding a sticker', text: 'Adding text', graphic: 'Adding a graphic', picture: 'Adding a picture', clip: 'Adding a clip' };
const REMOVING: Record<string, string> = { bleep: 'Removing a bleep', sound: 'Removing a sound', sticker: 'Removing a sticker', text: 'Removing text', graphic: 'Removing a graphic', picture: 'Removing a picture', clip: 'Removing a clip' };

const motionOf = (film: Film, id: string) => Object.entries(film.keyframes ?? {}).filter(([name]) => name.startsWith(`${id}--`));
/** What a changed clip is said to be going through, or null when it is as it was. */
function changeOf(was: Clip, is: Clip, before: Film, after: Film): string | null {
  const keys = [...new Set([...Object.keys(was), ...Object.keys(is)])] as (keyof Clip)[];
  const plain: Partial<Record<string, unknown>> = { at: 0, volume: 1, speed: 1 };
  const changed = new Set<string>(keys.filter((k) => !alike(was[k] ?? plain[k as string], is[k] ?? plain[k as string])) as string[]);
  if (!alike(motionOf(before, was.id), motionOf(after, is.id))) changed.add('motion');
  if (!changed.size) return null;
  if (changed.has('speed') || changed.has('speedCurve')) return 'Changing the speed';
  if (changed.has('motion')) return 'Adding movement';
  if (changed.has('time')) return 'Trimming a clip';
  if (changed.has('at')) return 'Moving a clip';
  if ([...changed].every((k) => /^volume/.test(k))) return 'Setting the volume';
  return kindOf(is, after) === 'text' ? 'Changing the text' : 'Adjusting the picture';
}

/** `list` in at most `most` runs of neighbours. */
function runs<T>(list: T[], most: number): T[][] {
  const size = Math.max(1, Math.ceil(list.length / Math.max(1, most))), out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/** The films from `before` to `after`, in the order they are shown. The last one looks as `after` does. */
export function liveSteps(before: Film, after: Film, lengthOf: (src: string) => number | undefined): LiveStep[] {
  const steps: LiveStep[] = [];
  let now = before;

  const cuts = cutsBetween(before, after, lengthOf);
  if (cuts.length) {
    /* each piece takes the id it has in the end, so it is one clip all the way */
    const taken = new Set(clipsOf(before).map((c) => c.id));
    const name = (clip: Clip, from: number) => {
      const own = clipsOf(after).find((c) => c.src === clip.src && !taken.has(c.id) && near(c.time?.[0] ?? 0, from));
      const id = own?.id ?? `${clip.id}-from-${Math.round(from * 1000)}`;
      taken.add(id);
      return id;
    };
    let gone = 0, n = 0;
    for (const run of runs(cuts, MOST_STEPS / 2)) {
      const from = run[0]![0], doomed: string[] = [], here = run.map(([a, b]): Range => [round(a - gone), round(b - gone)]);
      for (const range of here) { const split = splitAt(now, range, lengthOf, name, n++); now = split.film; doomed.push(...split.doomed); }
      const secs = run.reduce((s, [a, b]) => s + b - a, 0);
      const label = run.length > 1 ? `Cutting ${run.length} parts from ${clock(from)}` : `Cutting ${secs < 9.95 ? secs.toFixed(1) : Math.round(secs)} s at ${clock(from)}`;
      steps.push({ film: now, label, at: here[0]![0], lit: doomed, out: true });
      let back = 0;
      for (const [a, b] of here) { now = closeUp(now, [round(a - back), round(b - back)], new Set(doomed), lengthOf); back += b - a; }
      gone += secs;
      steps.push({ film: now, label, at: here[0]![0], lit: [] });
    }
  }

  /* What is left, one clip after another. The film on the way is the written one, with the clips not yet come to as
     they were, or not there. */
  const was = new Map(clipsOf(now).map((c) => [c.id, c])), is = new Map(clipsOf(after).map((c) => [c.id, c]));
  const sameStage = alike(now.stage, after.stage);
  const captionsOf = (film: Film) => film.tracks.filter((t) => t.captions);
  const captionsChanged = !alike(captionsOf(now), captionsOf(after));
  const done = new Set<string>();
  let captioned = !captionsChanged, shaped = sameStage;
  const between = (): Film => {
    const tracks = after.tracks.flatMap((track) => {
      if (track.captions) return captioned ? [track] : captionsOf(now).filter((t) => t.captions!.src === track.captions!.src);
      const clips = track.clips.flatMap((c) => (done.has(c.id) ? [c] : was.has(c.id) ? [was.get(c.id)!] : []));
      return clips.length ? [{ ...track, clips }] : [];
    });
    return { ...after, stage: shaped ? after.stage : now.stage, keyframes: { ...now.keyframes, ...after.keyframes }, tracks } as Film;
  };

  const left = [...was.values()].filter((c) => !is.has(c.id));
  const changed = [...is.values()].flatMap((c) => { const old = was.get(c.id), label = old && changeOf(old, c, now, after); return label ? [{ clip: c, label }] : []; });
  /* where a cut left a clip within a hair of where it is: no step of its own */
  const settled = changed.filter(({ clip, label }) => {
    if (!cuts.length || !/^(Trimming|Moving)/.test(label)) return false;
    const a = spanOf(was.get(clip.id)!, lengthOf), b = spanOf(clip, lengthOf);
    return near(a.at, b.at, 0.12) && near(a.end, b.end, 0.12);
  });
  for (const { clip } of settled) done.add(clip.id);
  /* a clip split in place, for a part of it to be zoomed or sped up: its pieces are one step, about the piece that differs */
  const pieces = new Map<string, Clip[]>();
  for (const c of is.values()) {
    if (was.has(c.id) || !VIDEO.test(bare(c.src))) continue;
    const s = spanOf(c, lengthOf);
    const whole = [...was.values()].find((p) => { const o = spanOf(p, lengthOf); return p.src === c.src && is.has(p.id) && s.from >= o.from - EDGE && s.to <= o.to + EDGE; });
    if (whole) pieces.set(whole.id, [...(pieces.get(whole.id) ?? []), c]);
  }
  const told = changed.filter((c) => !settled.includes(c) || pieces.has(c.clip.id)).map(({ clip, label }) => {
    const own = pieces.get(clip.id);
    if (!own) return { clip, label, with: [clip] };
    const old = was.get(clip.id)!, rest = (c: Clip) => ({ ...c, id: '', at: 0, time: null });
    const differs = [clip, ...own].filter((c) => !alike(rest(c), rest(old)) || !alike(motionOf(now, old.id).length, motionOf(after, c.id).length));
    const about = differs[0], wide = (c: Clip) => Number(c.box?.w) || 0;
    return { clip: about ?? clip, with: [clip, ...own], label: !about ? 'Splitting a clip' : (about.speed ?? 1) !== (old.speed ?? 1) || about.speedCurve ? 'Changing the speed' : wide(about) > wide(old) || motionOf(after, about.id).length ? 'Zooming in' : 'Adjusting the picture' };
  });
  const split = new Set([...pieces.values()].flat().map((c) => c.id));
  const added = [...is.values()].filter((c) => !was.has(c.id) && !split.has(c.id)).sort((a, b) => (a.at ?? 0) - (b.at ?? 0));

  if (left.length) {
    const label = left.length > 1 ? `Removing ${left.length} things` : REMOVING[kindOf(left[0]!, now)]!;
    steps.push({ film: now, label, at: left[0]!.at ?? 0, lit: left.map((c) => c.id), out: true });
    steps.push({ film: between(), label, at: left[0]!.at ?? 0, lit: [] });
  }
  if (!sameStage) {
    shaped = true;
    for (const t of told) for (const c of t.with) done.add(c.id);
    steps.push({ film: between(), label: 'Changing the shape', at: 0, lit: told.map(({ clip }) => clip.id) });
  }
  if (captionsChanged) {
    captioned = true;
    const has = captionsOf(after).length > 0;
    steps.push({ film: between(), label: !has ? 'Taking the captions off' : captionsOf(now).length ? 'Changing the captions' : 'Adding captions', at: 0, lit: [], captions: has });
  }
  const room = () => Math.max(4, MOST_STEPS - steps.length);
  const together = (list: { clip: Clip; label: string; with?: Clip[] }[], most: number) => {
    for (const run of runs(list, most)) {
      for (const t of run) for (const c of t.with ?? [t.clip]) done.add(c.id);
      const same = run.every((x) => x.label === run[0]!.label);
      steps.push({ film: between(), label: run.length === 1 ? run[0]!.label : same ? `${run[0]!.label}, ${run.length} places` : `${run.length} changes`, at: run[0]!.clip.at ?? 0, lit: run.map((x) => x.clip.id) });
    }
  };
  if (sameStage && told.length) together(told, Math.ceil(room() / 2));
  if (added.length) together(added.map((clip) => ({ clip, label: ADDING[kindOf(clip, after)]! })), room());
  return steps;
}
