/**
 * The assistant at work in this editor, as the app around it says (`window.__btLive`, src/main/clip-editor.js): while it
 * is, the editor takes no press, key or drop of the person's and what edits is blurred, and what it writes is played on
 * the timeline one thing after another (live-steps.ts). Scrolling the timeline stays the person's.
 */
import { liveSteps, stepMs, type LiveStep } from './live-steps.ts';
import type { Film } from './records.ts';

type Said = { on: boolean; play: boolean };
type Player = { caughtUp: () => boolean; check: () => void };
const EVENTS = ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'auxclick', 'dblclick', 'contextmenu', 'touchstart', 'keydown', 'keypress', 'keyup', 'beforeinput', 'paste', 'cut', 'dragstart', 'dragenter', 'dragover', 'drop'];
const FINISH_MS = 40000;
const page = typeof window === 'undefined' ? null : window as unknown as { __btLive?: unknown; __btLiveWant?: Said };

let said: Said = { on: false, play: false };
let skipped = false;
let playing = 0;
let sheet: HTMLStyleElement | null = null;
let pill: HTMLDivElement | null = null;
let placing = 0;
let leaving: ReturnType<typeof setTimeout> | undefined;
const IDLE = 'Editing is locked while the assistant works';
const players = new Set<Player>();
const heard = new Set<() => void>();
const tell = () => { for (const fn of heard) fn(); };
const pause = (ms: number) => new Promise<void>((done) => { setTimeout(done, ms); });

export const liveOn = () => said.on;
export const livePlaying = () => playing > 0;
export const onLive = (fn: () => void) => { heard.add(fn); return () => { heard.delete(fn); }; };
export const joinLive = (player: Player) => { players.add(player); return () => { players.delete(player); }; };

const css = (rules: string) => { if (sheet) sheet.textContent = rules; };
/** The line over the timeline's own buttons, which are not for use meanwhile. */
function place() {
  const bar = document.querySelector('[data-timeline] > div')?.getBoundingClientRect();
  if (!pill) return;
  const there = bar && bar.width > 0;
  pill.style.left = `${there ? bar.left + bar.width / 2 : window.innerWidth / 2}px`;
  pill.style.top = `${there ? bar.top + bar.height / 2 : window.innerHeight - 30}px`;
}
function words(text: string, count = '') {
  if (!pill) return;
  pill.querySelector('b')!.textContent = text;
  pill.querySelector('em')!.textContent = count;
}
function lock() {
  clearTimeout(leaving);
  cancelAnimationFrame(placing);
  pill?.remove();
  (document.activeElement as HTMLElement | null)?.blur?.();
  document.documentElement.dataset.btLive = '';
  sheet = document.head.appendChild(document.createElement('style'));
  pill = document.createElement('div');
  pill.className = 'bt-live-pill';
  pill.setAttribute('role', 'status');
  pill.append(document.createElement('i'), document.createElement('b'), document.createElement('em'));
  document.body.append(pill);
  words(IDLE);
  const follow = () => { place(); placing = requestAnimationFrame(follow); };
  follow();
}
function unlock() {
  skipped = true;
  delete document.documentElement.dataset.btLive;
  sheet?.remove();
  sheet = null;
  words('Done. You can edit again');
  pill?.classList.add('done');
  leaving = setTimeout(() => { cancelAnimationFrame(placing); pill?.remove(); pill = null; }, 1800);
}

if (page) {
  for (const name of EVENTS) window.addEventListener(name, (e) => { if (said.on && e.isTrusted) { e.preventDefault(); e.stopImmediatePropagation(); } }, { capture: true, passive: false });
  const set = (next: Said) => {
    const was = said;
    said = { on: Boolean(next?.on), play: Boolean(next?.play) };
    if (said.on && !was.on) { skipped = false; lock(); } else if (!said.on && was.on) unlock();
    tell();
  };
  page.__btLive = {
    set,
    skip: () => { skipped = true; },
    /** Resolves once what the folder holds is what the timeline shows, all of it played. */
    finish: async () => {
      for (const p of players) p.check();
      const until = Date.now() + FINISH_MS;
      await pause(50);
      while (Date.now() < until && (playing || [...players].some((p) => !p.caughtUp()))) await pause(80);
    },
  };
  if (page.__btLiveWant) set(page.__btLiveWant);
}

const blocks = () => [...document.querySelectorAll<HTMLElement>('[data-timeline] [data-clip-id]')];
const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Clips slide from where they were to where `show` puts them. */
function slide(show: () => void, ms: number, fade: boolean) {
  if (still()) { show(); return; }
  const was = new Map(blocks().map((el) => [el.dataset.clipId!, el.getBoundingClientRect().left]));
  show();
  for (const el of blocks()) {
    const from = was.get(el.dataset.clipId!);
    if (from == null) { if (fade) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ms }); continue; }
    const by = from - el.getBoundingClientRect().left;
    if (Math.abs(by) > 1) el.animate([{ translate: `${by}px 0` }, { translate: '0 0' }], { duration: ms, easing: 'cubic-bezier(.2,.7,.2,1)' });
  }
}
const rule = (step: LiveStep) => {
  const lit = step.lit.map((id) => `[data-timeline] [data-clip-id="${CSS.escape(id)}"]::after`).join(',');
  return lit ? `${lit}{content:'';position:absolute;inset:0;z-index:30;pointer-events:none;border:2px solid ${step.out ? '#f26d6d' : '#fff'};border-radius:4px;${step.out ? 'background:rgb(242 109 109 / .35)' : ''}}` : '';
};
const CAPTIONS = '[data-timeline] [data-block-kind="caption"]';
/** The captions come in along the timeline, from the first to the last. */
async function captionsIn(ms: number) {
  for (let n = 0; n < 10 && !document.querySelector(CAPTIONS); n++) await pause(80);
  const list = [...document.querySelectorAll<HTMLElement>(CAPTIONS)];
  css('');
  if (still()) return;
  list.forEach((el, i) => el.animate([{ opacity: 0, translate: '0 6px' }, { opacity: 1, translate: '0 0' }], { duration: 160, delay: (i / list.length) * ms, fill: 'backwards' }));
  await pause(ms);
}

/**
 * Plays the films from `before` to `after`. `show(film, picture)` puts one on the timeline (and in the picture) at once,
 * `seek` moves the playhead there. Ends early when the person stops the assistant, the page is not looked at, or `gone`.
 */
export async function playLive(before: Film, after: Film, { lengthOf, show, seek, gone }: { lengthOf: (src: string) => number | undefined; show: (film: Film, picture: boolean) => void; seek: (seconds: number) => void; gone: () => boolean }): Promise<void> {
  const over = () => skipped || !said.on || !said.play || gone() || document.visibilityState !== 'visible';
  if (over()) return;
  const steps = liveSteps(before, after, lengthOf);
  if (!steps.length) return;
  playing += 1;
  tell();
  const ms = stepMs(steps.length);
  /* a stretch lit and then gone is one thing done */
  const all = steps.filter((s) => !s.out).length;
  let n = 1;
  try {
    for (const step of steps) {
      if (over()) return;
      words(step.label, all > 1 ? `${n} of ${all}` : '');
      css(step.captions ? `${CAPTIONS}{opacity:0}` : rule(step));
      slide(() => show(step.film, !step.out), Math.min(320, ms), !step.out);
      if (!step.out) n += 1;
      seek(step.at);
      if (step.captions) await captionsIn(Math.max(ms, 700)); else await pause(ms);
    }
  } finally {
    playing -= 1;
    css('');
    words(IDLE);
    tell();
  }
}
