// Saves an edit as a new clip. Lives outside the screen, so it carries on if you leave the editor.
import { useSyncExternalStore } from 'react';
import { frame } from '../main/editor-model.js';
import { loadFonts } from './short-draw.js';
import { drawAll } from './editor-draw.js';

const call = window.app.call;
let now = null; // { id, job, state: 'drawing'|'rendering', percent }
const subs = new Set();
const set = (x) => { now = x; subs.forEach((f) => f()); };
export const useExport = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => now);
window.app.on(({ type, data }) => { if (type === 'edit' && now?.job === data.job) set({ ...now, percent: 15 + data.percent * 0.85 }); });

export const stopExport = () => { if (now?.job) call('editCancel', now.job).catch(() => {}); set(null); };

// clean leaves text and captions out. Resolves with the new library clip.
export async function exportEdit({ id, doc, words, first, settings, clean }) {
  if (now) throw new Error('An edit is already being saved. Give it a moment.');
  set({ id, state: 'drawing', percent: 0 });
  let job;
  try {
    job = await call('editBegin');
    set({ id, job, state: 'drawing', percent: 0 });
    let texts = [];
    if (!clean) {
      await loadFonts();
      texts = await drawAll(doc, words, frame(first, settings), (n, bytes) => call('editText', job, n, bytes), { stopped: () => now?.job !== job, onPercent: (p) => now?.job === job && set({ ...now, percent: p * 0.15 }) });
    }
    if (now?.job !== job) throw new Error('Stopped.');
    set({ id, job, state: 'rendering', percent: 15 });
    return await call('editRender', { job, id, texts });
  } catch (e) { if (job) call('editCancel', job).catch(() => {}); throw e; } finally { if (!job || now?.job === job) set(null); }
}
