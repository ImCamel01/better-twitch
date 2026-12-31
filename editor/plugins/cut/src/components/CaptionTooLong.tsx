/**
 * Said under a caption's words when nobody could read them on the picture: they came out much smaller than the size
 * picked, over too many lines, or are gone too soon. One press makes several captions of it, over the same time.
 */
import { btCaptions, CAPTION_LIB, cuePlain, cuesAlone, type Vtt } from '@openfilm/film/page';

/* eslint-disable @typescript-eslint/no-explicit-any */
const B = btCaptions as any, LIB = CAPTION_LIB as any;
const SHRUNK = 0.75, LINES = 4, FAST = 25, SHORT = 40, EACH = 42, LEAST = 0.4;

export function CaptionTooLong({ vtt, cue, onSplit }: { vtt: Vtt; cue: Vtt['cues'][number]; onSplit: (n: number) => void }) {
  const words = cuePlain(cue.text), long = [...words].length, lasts = Math.max(0.01, cue.end - cue.start);
  const value = B.lookOfVtt(cuesAlone(vtt, new Set([cue.id]))), look = value && B.captionLook(value);
  const fit = look ? B.captionFit(look, value.size || 1, B.wordsOf(cue, LIB), { W: 1080, H: 1920 }) : { shrink: 1, lines: 1 };
  const big = fit.shrink < SHRUNK || fit.lines > LINES, fast = long > SHORT && long / lasts > FAST;
  if (!big && !fast) return null;
  const n = Math.min(Math.ceil(long / EACH), Math.floor(lasts / LEAST));
  return (
    <div role="alert" data-caption-too-long="" className="mt-2 flex flex-col items-start gap-1.5 rounded-[6px] bg-[color-mix(in_srgb,var(--warn)_14%,transparent)] px-2.5 py-2 text-[12px] leading-snug text-[var(--text)]">
      <span>{big ? 'Too long to read on the picture.' : `Too fast to read: ${long} letters in ${lasts.toFixed(1)} s.`}{n > 1 ? '' : ' Shorten it, or make this caption last longer.'}</span>
      {n > 1 ? <button type="button" data-caption-split-into="" onClick={() => onSplit(n)} className="rounded-[6px] bg-[var(--bg-field)] px-2 py-1 font-medium hover:bg-[var(--bg-hover)]">Split into {n} captions</button> : null}
    </div>
  );
}
