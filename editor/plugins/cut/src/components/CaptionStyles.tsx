/**
 * Harvest's caption styles on the captions' inspector: the app's own picker (src/ui/caption-grid.js, in
 * plugins/film/lib/bt-captions.mjs), saying the caption's own words. One press puts a style on
 * every caption, or on `only` those (one piece of the timeline).
 */
import React from 'react';
import { btCaptions, CAPTION_LIB, captionStyleOf, changeAllCues, changeCues, cuesAlone, setCueRule, type Vtt } from '@openfilm/film/page';
import { fieldStyles } from './inspector-fields';

/* eslint-disable @typescript-eslint/no-explicit-any */
const B = btCaptions as any, LIB = CAPTION_LIB as any;
const told = () => (window as any).__btCaptions ?? { mine: [], favs: [] };
/* the app around the editor hears an address that never loads (src/main/captions-api.js) */
const ask = (what: unknown) => { window.open(`http://127.0.0.1/harvest/captions?${encodeURIComponent(JSON.stringify(what))}`); };

/* the captions' fonts, as the picture has them */
const FILES = '/api/library/pages/text/text/files/';
let fonts: Promise<void> | null = null;
const loadFaces = () => (fonts ??= fetch(`${FILES}fonts/bt-fonts.css`).then((r) => r.text()).then((css) => {
  const style = document.createElement('style');
  style.textContent = css.replaceAll('url(fonts/', `url(${FILES}fonts/`);
  document.head.append(style);
}).catch(() => { fonts = null; }));

export function CaptionStyles({ vtt: file, only, cueId, onPick, onTry }: { vtt: Vtt; only?: ReadonlySet<string> | null; /** the caption picked: its key word can be clicked */ cueId?: string; onPick: (next: Vtt) => void; onTry: (next: Vtt) => void }) {
  const host = React.useRef<HTMLDivElement>(null), grid = React.useRef<any>(null), [, again] = React.useReducer((n: number) => n + 1, 0);
  React.useEffect(() => { window.addEventListener('bt-captions', again); return () => window.removeEventListener('bt-captions', again); }, []);
  const vtt = only ? cuesAlone(file, only) : file;
  const on = (change: (v: Vtt) => Vtt, whole = false) => (only ? changeCues(file, only, change) : changeAllCues(file, change, whole));
  const { mine, favs } = told(), value = B.lookOfVtt(vtt), cue = vtt.cues.find((c) => c.id === cueId), said = cue ?? vtt.cues.find((c) => B.wordsOf(c, LIB).length > 1);
  const auto = ['key', 'stack'].includes(B.CAPTION_STYLES[value?.style]?.mark);
  const changed = (patch: Record<string, unknown>) => (vtt: Vtt): Vtt => {
    const next = { ...value, ...patch }, look = B.captionLook(next), set: Record<string, string | null> = {};
    if ('words' in patch) return B.regroup(vtt, patch.words, LIB);
    if ('y' in patch) { const moved = vtt.cues.map((c) => ({ ...c, settings: c.settings.replace(/\bline:\S+/, `line:${Math.round(Number(patch.y) * 100)}%`) })); return { ...vtt, cues: moved, regions: vtt.regions.map((r, i) => (i ? r : r.replace(/viewportanchor:\S+/, `viewportanchor:50%,${Math.round(Number(patch.y) * 100)}%`))) }; }
    if ('text' in patch) set['--color'] = look.text;
    if ('color' in patch) set['--wfx-color'] = look.tint;
    if ('font' in patch || 'size' in patch) { const size = String(Math.round((look.size * next.size * 1000) / 10.8) / 1000); Object.assign(set, { '--size': `${size}cqmin` }, 'font' in patch ? { '--bt-card': size, '--font': look.font, '--weight': String(look.weight) } : {}); }
    return setCueRule(vtt, '::cue', set);
  };
  const o = {
    value: value && { ...value }, choice: value ? undefined : captionStyleOf(vtt) ?? '', mine, favs, fonts: loadFaces(),
    words: said ? B.wordsOf(said, LIB).slice(0, 4).map((w: { text: string }) => w.text) : [],
    line: value && cue ? { words: B.wordsOf(cue, LIB).map(({ text, key }: any) => ({ text, key })), auto, toggle: (n: number) => onPick(B.withKey(file, cue.id, n, auto, LIB)) } : null,
    pick: (id: string) => onPick(on((v) => B.pickVtt(v, id, LIB, mine), true)),
    change: (patch: Record<string, unknown>, done: boolean) => (done ? onPick : 'words' in patch ? () => {} : onTry)(on(changed(patch))),
    save: (name: string, look: unknown) => ask({ save: { name, look } }),
    drop: (id: string) => ask({ drop: id }),
    fav: (id: string, on: boolean) => ask({ fav: id, on }),
  };
  React.useEffect(() => { grid.current = B.captionGrid(host.current, o); return () => grid.current.destroy(); }, []);
  React.useEffect(() => { grid.current?.update(o); });
  return <div className={fieldStyles.gallery} data-caption-styles="" ref={host} />;
}
