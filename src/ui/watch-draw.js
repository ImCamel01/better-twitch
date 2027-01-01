// Draws the text layer for the pictures the AI looks at when it watches an auto clip back (src/main/watch-back.js). Same drawing as
// the export. Loaded with the app's own window, so it works on every page.
import { boxes, dims, layoutOf, pages, setSwears, state, timing, partAtOut, prefsOf } from '../main/short-model.js';
import { drawText, loadFonts, loadLogo } from './short-draw.js';

const call = (...a) => window.app.call(...a);
async function draw({ id, edit, words, times, fps, size }) {
  await Promise.all([loadFonts(), loadLogo(edit.brand).catch(() => {})]);
  setSwears(prefsOf((await call('boot')).settings));
  const tm = timing(edit, fps), pgs = edit.captions.on ? pages(edit, words, tm) : [], canvas = new OffscreenCanvas(...dims(edit)), ctx = canvas.getContext('2d');
  for (const [n, t] of times.entries()) {
    const part = partAtOut(tm, t);
    ctx.reset();
    // The size only matters for the edge around a small facecam, which has the source's shape.
    drawText(ctx, edit, state(edit, tm, pgs, t), layoutOf(edit, part) === 'pip' ? boxes(edit, part, ...size).items.find((x) => x.edge)?.dst : null);
    await call('watchDrawn', id, n, new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer()));
  }
}
window.app.on(({ type, data }) => { if (type === 'watch-draw') draw(data).then(() => call('watchDone', data.id), (e) => call('watchDone', data.id, e.message)); });
call('watchReady').catch(() => {});
