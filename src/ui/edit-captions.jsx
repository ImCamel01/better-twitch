// The caption picker in the edits made before the Editor had its timeline (editor.jsx).
import { autoKey, clickKey } from '../main/caption-presets.js';
import { CaptionPicker, sampleWords } from './caption-picker.jsx';

export function EditCaptions({ doc, change, words, page, partAt }) {
  const c = doc.captions, auto = autoKey(c.style), clip = page && partAt(page.from + 0.001).clip, list = clip && (doc.words[clip] || words[clip] || []);
  // look 2: drawn as everywhere else. An edit from before keeps how it was drawn until its captions are changed here.
  const set = (p, key) => change({ captions: { ...c, ...p, ...(Object.keys(p).some((k) => !['size', 'y', 'words', 'color'].includes(k)) ? { look: 2 } : {}) } }, key);
  return <CaptionPicker value={c} words={sampleWords(list)} pick={(_, look) => set(look)} change={(p, done) => set(p, done ? undefined : `c${Object.keys(p)[0]}`)}
    line={list && c.look === 2 ? { words: page.words, auto, toggle: (n) => change({ words: { ...doc.words, [clip]: clickKey(list, page.words, n, auto) } }) } : null} />;
}
