// Vertical exports, one after another. Lives outside any screen, so it keeps going while you do something else.
import { useSyncExternalStore } from 'react';
import { setSwears, tidy, tighten } from '../main/short-model.js';
import { drawAll } from './short-draw.js';

const call = window.app.call;
let jobs = [], n = 0, busy = false;
const subs = new Set();
const set = (id, patch) => { jobs = jobs.map((j) => (j.id === id ? { ...j, ...patch } : j)); subs.forEach((f) => f()); };
const find = (id) => jobs.find((j) => j.id === id);
export const useJobs = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => jobs);
export const RUNNING = ['waiting', 'model', 'listening', 'drawing', 'rendering'];
export const active = (j) => RUNNING.includes(j.state);

window.app.on(({ type, data }) => {
  if (type === 'short') { const j = jobs.find((x) => x.job === data.job); if (j && j.state === 'rendering') set(j.id, { percent: data.percent }); }
  if (type === 'speech' && ['download', 'unpack'].includes(data.state)) { const j = jobs.find((x) => ['listening', 'model'].includes(x.state)); if (j) set(j.id, { state: 'model', percent: data.percent || 0 }); }
  if (type === 'voices') { const j = jobs.find((x) => x.state === 'rendering'), getting = ['download', 'unpack'].includes(data.state); if (j && !!j.getting !== getting) set(j.id, { getting }); }
  if (type === 'short-listen') { const j = jobs.find((x) => x.clip === data.id && ['listening', 'model'].includes(x.state)); if (j) set(j.id, { state: 'listening', percent: data.percent }); }
});

// { clip: id, title, edit?, words?, auto? } uses exactly that edit; auto is the Auto Clipper card it comes from. Without one, the clip's own saved edit is used,
// or a fresh one with `look` (null means the streamer's last look), with captions and hook on or off.
export function addShorts(list) {
  const add = list.map((x) => ({ ...x, id: ++n, state: 'waiting', percent: 0 }));
  jobs = [...jobs.filter(active), ...jobs.filter((j) => !active(j)).slice(-20), ...add];
  subs.forEach((f) => f());
  work();
  return add.map((j) => j.id);
}
export function stopShort(id) {
  const j = find(id);
  if (!j || !active(j)) return;
  set(id, { state: 'stopped' });
  if (j.job) call('shortCancel', j.job).catch(() => {});
}

async function work() {
  if (busy) return;
  busy = true;
  for (let j; (j = jobs.find((x) => x.state === 'waiting'));) {
    const { id } = j, stopped = () => find(id)?.state === 'stopped' || !find(id);
    let job;
    try {
      const s = await call('shortGet', j.clip);
      setSwears(s.prefs);
      let edit = j.edit || s.edit, words = j.words || s.words;
      if (!j.edit && s.fresh) edit = tidy({ ...edit, ...j.look, tag: j.look ? { ...j.look.tag, text: j.look.tag.text || edit.tag.text } : edit.tag, captions: { ...(j.look || edit).captions, on: !!j.captions }, hook: { ...(j.look || edit).hook, on: !!j.hook } }, s.clip.duration);
      const needs = (edit.captions.on || edit.audio.bleep !== 'off' || (!j.edit && s.fresh && s.prefs.autoCut)) && !words;
      if (needs) { set(id, { state: 'listening' }); words = await call('shortListen', j.clip).catch((e) => { if (/no sound/.test(e.message)) return []; throw e; }); }
      if (!j.edit && s.fresh && s.prefs.autoCut && words?.length) edit = tidy({ ...edit, parts: tighten(edit.parts, words, s.prefs.gap, 0.15, await call('shortQuiet', j.clip).catch(() => null)) }, s.clip.duration);
      if (stopped()) continue;
      job = await call('shortBegin');
      if (stopped()) { await call('shortCancel', job); continue; }
      set(id, { state: 'drawing', percent: 0, job });
      const texts = await drawAll(edit, words || [], s.fps, s.clip, (k, bytes) => call('shortText', job, k, bytes), { stopped, onPercent: (percent) => set(id, { percent }) });
      if (stopped()) continue;
      set(id, { state: 'rendering', percent: 0 });
      const { file, id: vertical, notes } = await call('shortRender', { job, id: j.clip, edit, words: words || [], texts, title: j.edit ? j.title : undefined });
      if (j.auto) await call('autoSaved', j.auto, vertical).catch(() => {});
      if (!stopped()) set(id, { state: 'done', percent: 100, file, vertical, notes });
    } catch (e) { if (!stopped()) { if (job) call('shortCancel', job).catch(() => {}); set(id, { state: 'failed', error: e.message }); } }
  }
  busy = false;
}
