// Motion graphics on a timeline. The page of each is graphics/<name>/index.html in the project, so it can be changed later; what
// lies on the timeline is the video drawn from it, assets/graphic-<name>-<stamp>.webm. Older ones stay, for Undo.
const fs = require('fs');
const path = require('path');
const A = require('./editor-actions');
const { guide } = require('./graphics-guide');

const NAME = /^[a-z0-9][a-z0-9-]{0,39}$/;
const ALONE = `There is no video in this project, only graphics
- What the person asks for is an animation of its own, so it needs no clip: never ask for one. Empty space comes out black, so give the page a full background that suits it, unless the person wants it see-through or plain. The background stays from the first frame to the last; only what is on it comes in and goes. Use the whole frame, not a corner.
- It starts at 0 unless asked otherwise, and the length of the video is where the last graphic ends. Several scenes can be one page, or several graphics right after each other.

`;
const filmed = (doc) => A.clipsOf(doc).some((c) => !A.isGraphic(c));
const guideFor = (doc) => (filmed(doc) ? '' : ALONE) + guide({ w: doc.stage.w, h: doc.stage.h, secs: 4 });

// The action { type: 'graphic' } with its page drawn, ready for editor-actions.js. say: tells how far a download is.
async function made(editor, id, a, { signal, step = () => () => {}, say = () => {} } = {}) {
  const { core } = editor, engine = core.graphics, name = String(a.name || '');
  if (!NAME.test(name)) throw new Error('A motion graphic needs a name of small letters, digits and -, like sub-counter.');
  if (a.remove) return { type: 'graphic', name, remove: true };
  const from = path.join(editor.dir(id), 'graphics', name);
  if (!fs.existsSync(path.join(from, 'index.html'))) throw new Error(`There is no page yet. Write graphics/${name}/index.html first, as .bt-assistant/graphics.md says.`);
  if (!engine.ready) await fetched(core, signal, step, say);
  const { fps } = await editor.exportPlan(id), src = `assets/graphic-${name}-${Date.now().toString(36)}.webm`;
  const done = step('Drawing the motion graphic');
  try {
    const r = await engine.draw({ from, out: path.join(editor.dir(id), src), fps, blink: a.blink === true, signal });
    done(true);
    return { type: 'graphic', name, src, secs: r.secs, ...(a.at === undefined ? {} : { at: a.at }), notes: r.notes };
  } catch (e) { done(false); throw e; }
}

async function fetched(core, signal, step, say) {
  const text = 'Downloading the motion graphics tool, one time only', done = step(text);
  const tell = ({ type, data }) => { if (type === 'graphics' && data.state === 'download' && data.percent) say(`${text}, ${Math.round(data.percent)}%`); };
  const stop = () => core.graphics.stop();
  core.on('event', tell); signal?.addEventListener('abort', stop, { once: true });
  try { await core.graphics.install(); say(text); done(true); } catch (e) { say(text); done(false); throw e; } finally { core.off('event', tell); signal?.removeEventListener('abort', stop); }
}

// What the Motion graphics panel lists: [{ name, label, at, secs }], in the order they come.
const listed = (doc) => A.clipsOf(doc).filter(A.graphicName).map((c) => { const s = A.span(c, () => 0); return { name: A.graphicName(c), label: A.graphicName(c).replace(/-/g, ' '), at: s.at, secs: s.len }; }).sort((x, y) => x.at - y.at);

module.exports = { made, guideFor, listed, NAME };
