import React from 'react';
import { createPortal } from 'react-dom';
import { ChevronRight, MoveHorizontal, Pause, Play, Sparkles } from 'lucide-react';
import { filmApi, type EnhanceResult, type EnhanceWay, type TimelineBlock } from '@openfilm/film/page';
import { useT } from 'openfilm/studio/react';
import { Card, CardActions, CardButton } from 'openfilm/studio/ui';
import type { Look } from '../lib/look';
import { MIXED, Note, Progress, Section } from './inspector-fields';
import type { ProcessedStatus } from './PictureQualitySection';

/** AI enhance (SPEC.md --of-enhance): its row in a clip's inspector, and the window where a way is chosen and tried. */
const WAYS = ['better', 'faster'] as const;
type T = (key: string) => string;
const text = (t: T, key: string, fill: Record<string, string | number> = {}) =>
  Object.entries(fill).reduce((said, [name, value]) => said.replace(`{${name}}`, String(value)), t(`plugin.cut.enhance.${key}`));
/** A rough time, no finer than it is known. */
function roughly(t: T, seconds: number): string {
  if (seconds < 55) return text(t, 'seconds', { n: Math.max(5, Math.ceil(seconds / 5) * 5) });
  const half = Math.round(seconds / 30) / 2;
  return text(t, 'minutes', { n: half < 5 ? half : Math.round(half) });
}

/** A clip's video and the part of it the clip plays (source seconds). */
export interface EnhancePart { block: TimelineBlock; from: number; to: number }
/** What the inspector asks of the editor: the window opened for a part of a video (source seconds), a copy no longer wanted stopped. */
export interface EnhanceHost {
  open(parts: readonly EnhancePart[], way: EnhanceWay | null, apply: (way: EnhanceWay | null) => void): void;
  stop(parts: readonly EnhancePart[], but?: EnhanceWay): Promise<void>;
  /** One that failed, tried again. */
  again(clipId: string): void;
}
export const enhanceOf = (read: (prop: string) => string | null | undefined): EnhanceWay | null => { const way = read('--of-enhance')?.trim(); return way === 'better' || way === 'faster' ? way : null; };

const SMALL = 'self-start rounded-md px-2 py-1 text-[11.5px] ring-1 ring-inset ring-[var(--border-strong)] hover:bg-[var(--bg-hover)]';
/** How long is left, by how fast it went since it was first seen here; null until that says something. */
function useLeft(progress: number | null): number | null {
  const seen = React.useRef<{ at: number; progress: number } | null>(null);
  if (progress == null) { seen.current = null; return null; }
  if (!seen.current || progress < seen.current.progress) seen.current = { at: Date.now(), progress };
  const gone = (Date.now() - seen.current.at) / 1000, done = progress - seen.current.progress;
  return gone > 3 && done > 0.03 ? ((1 - progress) * gone) / done : null;
}

export function EnhanceSection({ look, parts, status, host }: {
  look: Look; /** each clip it is set on */ parts: readonly EnhancePart[]; status: ProcessedStatus; host: EnhanceHost;
}) {
  const t = useT();
  const said = look.common(enhanceOf), mixed = said === MIXED, way = said === MIXED ? null : said, any = mixed || way !== null;
  const making = any && status?.phase === 'making', progress = making ? status.progress ?? null : null, left = useLeft(progress);
  const apply = (next: EnhanceWay | null) => {
    if (!mixed && next === way) return;
    void host.stop(parts, next ?? undefined);
    look.commit(() => ({ '--of-enhance': next }));
  };
  const open = () => host.open(parts, way, apply);
  return (
    <Section id="enhance" title={text(t, 'title')} bare>
      <button type="button" data-enhance-open="" onClick={open}
        className="flex w-full items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg-field)] px-2.5 py-2 text-left hover:bg-[var(--bg-hover)]">
        <Sparkles size={16} className="shrink-0 text-[var(--accent)]" />
        <span className="min-w-0 flex-1">
          <span className="block text-xs font-medium">{text(t, 'title')}{way ? ` · ${text(t, way)}` : mixed ? ` · ${text(t, 'mixed')}` : ''}</span>
          <span className="mt-0.5 block text-[11px] text-[var(--text-muted)]">{text(t, !any ? 'summary' : making ? 'background' : status?.phase === 'ready' ? 'on' : 'change')}</span>
        </span>
        <ChevronRight size={14} className="shrink-0 text-[var(--text-muted)]" />
      </button>
      {any ? (
        <div data-enhance-state={status?.phase ?? ''} className="flex flex-col gap-1.5">
          {making ? <>
            <Note role="status">{progress == null || progress < 0.005 ? text(t, 'waiting') : `${Math.round(progress * 100)}%${left != null ? ` · ${text(t, 'left', { time: roughly(t, left) })}` : ''}`}</Note>
            <Progress label={text(t, 'title')} value={progress} />
          </> : null}
          {status?.phase === 'failed' ? <Note role="status" bad>{text(t, 'failed')}</Note> : null}
          <div className="flex gap-1.5">
            {status?.phase === 'failed' ? <button type="button" data-enhance-again="" className={SMALL}
              onClick={() => { void host.stop(parts).then(() => { for (const one of parts) host.again(one.block.clipId!); }); }}>{text(t, 'again')}</button> : null}
            <button type="button" data-enhance-off="" onClick={() => apply(null)} className={SMALL}>{text(t, making ? 'stop' : 'off')}</button>
          </div>
        </div>
      ) : null}
    </Section>
  );
}

/** One video that holds the picture before and after side by side, drawn as one with a line between them to drag. */
function Compare({ src }: { src: string }) {
  const t = useT();
  const video = React.useRef<HTMLVideoElement>(null), canvas = React.useRef<HTMLCanvasElement>(null), box = React.useRef<HTMLDivElement>(null);
  const [split, setSplit] = React.useState(0.5), [playing, setPlaying] = React.useState(true), [failed, setFailed] = React.useState(false);
  const at = React.useRef(split);
  at.current = split;
  const draw = React.useCallback(() => {
    const v = video.current, c = canvas.current;
    if (!v || !c || v.readyState < 2) return;
    const w = v.videoWidth / 2, h = v.videoHeight, cut = Math.round(w * at.current);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const ctx = c.getContext('2d')!;
    if (cut > 0) ctx.drawImage(v, 0, 0, cut, h, 0, 0, cut, h);
    if (cut < w) ctx.drawImage(v, w + cut, 0, w - cut, h, cut, 0, w - cut, h);
  }, []);
  React.useEffect(draw, [split, draw]);
  React.useEffect(() => {
    let request = requestAnimationFrame(function again() { draw(); request = requestAnimationFrame(again); });
    return () => cancelAnimationFrame(request);
  }, [draw]);
  const move = (x: number) => { const r = box.current!.getBoundingClientRect(); setSplit(Math.max(0, Math.min(1, (x - r.left) / Math.max(1, r.width)))); };
  const tag = 'pointer-events-none absolute top-2 rounded bg-black/60 px-1.5 py-0.5 text-[11px] text-white';
  if (failed) return <p role="alert" className="text-xs text-white/80">{t('plugin.cut.media.cannotPreview')}</p>;
  return (
    <div ref={box} data-enhance-compare="" className="relative max-h-full max-w-full cursor-ew-resize touch-none select-none"
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); move(e.clientX); }}
      onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) move(e.clientX); }}>
      <video ref={video} src={src} muted loop autoPlay playsInline preload="auto" className="pointer-events-none absolute h-px w-px opacity-0" onError={() => setFailed(true)} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onLoadedData={draw} />
      <canvas ref={canvas} className="block max-h-[min(48vh,388px)] max-w-full" />
      {split > 0.12 ? <span className={`${tag} left-2`}>{text(t, 'before')}</span> : null}
      {split < 0.88 ? <span className={`${tag} right-2`}>{text(t, 'after')}</span> : null}
      <span role="slider" tabIndex={0} aria-label={text(t, 'compare')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(split * 100)}
        onKeyDown={(e) => { const by = e.key === 'ArrowLeft' ? -0.05 : e.key === 'ArrowRight' ? 0.05 : 0; if (by) { e.preventDefault(); setSplit((s) => Math.max(0, Math.min(1, s + by))); } }}
        className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-white shadow-[0_0_0_1px_rgba(0,0,0,.4)]" style={{ left: `${split * 100}%` }}>
        <span className="absolute left-1/2 top-1/2 grid h-7 w-7 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-white text-black shadow"><MoveHorizontal size={14} /></span>
      </span>
      <button type="button" data-enhance-play="" aria-label={t(playing ? 'plugin.cut.assetDrawer.pause' : 'plugin.cut.assetDrawer.play')}
        onPointerDown={(e) => e.stopPropagation()} onClick={() => { const v = video.current; if (v) { if (v.paused) void v.play(); else v.pause(); } }}
        className="absolute bottom-2 left-2 grid h-7 w-7 place-items-center rounded-full bg-black/60 text-white">{playing ? <Pause size={14} /> : <Play size={14} />}</button>
    </div>
  );
}

export type EnhanceSelection = { /** each clip's video (from the project's folder), and the part it plays */ parts: readonly { src: string; from: number; to: number }[]; /** the second of the first to try */ at: number; way: EnhanceWay | null; apply: (way: EnhanceWay | null) => void };
/** How long the tried part is, s. */
const TRIED = 3;

export function EnhanceDialog({ selection, projectId, url: urlOf, onClose }: { selection: EnhanceSelection; projectId: string; /** a video's own address */ url: (src: string) => string; onClose: () => void }) {
  const t = useT();
  const { parts, way: was } = selection, box = React.useRef<HTMLDivElement>(null);
  /* the first that can be enhanced: the one tried */
  const [first, setFirst] = React.useState(0);
  const { src, ...part } = parts[first]!, url = urlOf(src);
  const [way, setWay] = React.useState<EnhanceWay>(was ?? 'better');
  const [told, setTold] = React.useState<EnhanceResult | null>(null);
  const [tried, setTried] = React.useState<Partial<Record<EnhanceWay, string>>>({});
  const [busy, setBusy] = React.useState<{ way: EnhanceWay; progress: number } | null>(null);
  const [problem, setProblem] = React.useState('');
  const token = React.useRef<string | undefined>(undefined), run = React.useRef(0);
  const stop = React.useCallback(() => {
    run.current++;
    if (token.current) void filmApi.enhance(projectId, { action: 'cancel', token: token.current }).catch(() => {});
    token.current = undefined;
    setBusy(null);
  }, [projectId]);
  React.useEffect(() => stop, [stop]);
  React.useEffect(() => {
    let gone = false;
    void (async () => {
      const all: EnhanceResult[] = [];
      for (const one of parts) { if (gone) return; all.push(await filmApi.enhance(projectId, { action: 'estimate', ...one }).catch((): EnhanceResult => ({}))); }
      if (gone) return;
      const can = all.filter((one) => !one.problem), sum = (way: EnhanceWay) => (can.every((one) => one.seconds?.[way]) ? can.reduce((s, one) => s + one.seconds![way]!, 0) : null);
      if (can.length) setFirst(all.findIndex((one) => !one.problem));
      setTold(can.length ? { seconds: { better: sum('better'), faster: sum('faster') } } : all[0]!);
    })();
    box.current?.focus();
    return () => { gone = true; };
  }, [projectId]); // eslint-disable-line react-hooks/exhaustive-deps
  async function preview() {
    stop();
    const mine = run.current, from = Math.max(part.from, Math.min(first ? part.from : selection.at, part.to - TRIED)), to = Math.min(part.to, from + TRIED);
    setProblem(''); setBusy({ way, progress: 0 });
    try {
      let said = await filmApi.enhance(projectId, { action: 'preview', src, from, to, way });
      if (mine !== run.current) { if (said.token) void filmApi.enhance(projectId, { action: 'cancel', token: said.token }).catch(() => {}); return; }
      token.current = said.token;
      while (said.running) {
        setBusy({ way, progress: said.progress ?? 0 });
        await new Promise((done) => window.setTimeout(done, 300));
        if (mine !== run.current) return;
        said = await filmApi.enhance(projectId, { action: 'status', token: said.token! });
        if (mine !== run.current) return;
      }
      token.current = undefined;
      if (!said.key) throw new Error(said.error);
      setTried((all) => ({ ...all, [way]: said.key! }));
      setBusy(null);
    } catch { if (mine === run.current) { token.current = undefined; setBusy(null); setProblem(text(t, 'previewFailed')); } }
  }
  const cannot = told?.problem, key = tried[way];
  const use = (next: EnhanceWay | null) => { stop(); selection.apply(next); onClose(); };
  return createPortal(
    <div data-popover-panel="" className="fixed inset-0 z-[10100] flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]">
      <div role="dialog" aria-modal="true" aria-label={text(t, 'title')} data-enhance-dialog="" ref={box} tabIndex={-1} className="max-h-full w-full max-w-[720px] overflow-auto text-[var(--text)] outline-none"
        onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') onClose(); }}>
        <Card title={text(t, 'title')} body={text(t, 'hint')} onClose={onClose}>
          {cannot ? <p role="alert" data-enhance-problem={cannot} className="mt-3 text-xs">{text(t, `cannot_${cannot}`)}</p> : <>
            <div role="radiogroup" aria-label={text(t, 'title')} className="mt-3 grid grid-cols-2 gap-2">
              {WAYS.map((one) => {
                const seconds = told?.seconds?.[one];
                return (
                  <button key={one} type="button" role="radio" aria-checked={way === one} data-enhance-way={one} onClick={() => { if (one !== way) { stop(); setProblem(''); setWay(one); } }}
                    className="rounded-lg border border-[var(--border)] bg-[var(--bg-field)] px-3 py-2 text-left hover:bg-[var(--bg-hover)] aria-checked:border-[var(--accent)] aria-checked:ring-1 aria-checked:ring-[var(--accent)]">
                    <span className="block text-xs font-medium">{text(t, one)}</span>
                    <span className="mt-0.5 block text-[11px] text-[var(--text-muted)]">{text(t, `${one}Hint`)}</span>
                    <span data-enhance-time="" className="mt-1 block text-[11.5px] tabular-nums">{told === null ? text(t, 'estimating') : seconds ? text(t, 'about', { time: roughly(t, seconds) }) : ' '}</span>
                  </button>
                );
              })}
            </div>
            <div className="mt-3 flex h-[min(48vh,388px)] items-center justify-center overflow-hidden rounded-lg bg-black">
              {busy ? (
                <div className="flex w-56 flex-col items-center gap-2 text-xs text-white/80">
                  <span role="status">{text(t, 'previewing')}{busy.progress ? ` ${Math.round(busy.progress * 100)}%` : ''}</span>
                  <div className="w-full"><Progress label={text(t, 'previewing')} value={busy.progress || null} /></div>
                  <button type="button" onClick={stop} className="rounded px-2 py-1 underline">{text(t, 'stop')}</button>
                </div>
              ) : key ? <Compare key={key} src={`${url.split('?')[0]}?of-grade=${key}`} />
                : <button type="button" data-enhance-preview="" onClick={() => void preview()} className="flex items-center gap-2 rounded-lg bg-white/10 px-3 py-2 text-xs text-white hover:bg-white/20"><Play size={14} />{text(t, 'preview')}</button>}
            </div>
            {problem ? <p role="alert" className="mt-2 text-xs text-[var(--err)]">{problem}</p> : null}
            <p className="mt-2 text-[11px] text-[var(--text-muted)]">{text(t, 'keeps')}</p>
          </>}
          <CardActions>
            {was ? <CardButton weight="secondary" data-enhance-remove="" className="mr-auto" onClick={() => use(null)}>{text(t, 'off')}</CardButton> : null}
            <CardButton weight="quiet" onClick={onClose}>{t('plugin.cut.confirm.cancel')}</CardButton>
            {cannot ? null : <CardButton weight="primary" data-enhance-apply="" disabled={told === null || way === was} onClick={() => use(way)}>{text(t, parts.length > 1 ? 'applyAll' : 'apply')}</CardButton>}
          </CardActions>
        </Card>
      </div>
    </div>, document.body);
}
