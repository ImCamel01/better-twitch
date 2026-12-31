// The user's own caption presets and favorite styles. They live in the settings, so every caption picker has the same ones.
const crypto = require('crypto');
const { CAPTION_STYLES, tidyPreset } = require('./caption-presets');

function captionsApi(core) {
  const mine = () => core.settings.captionPresets || [], favs = () => core.settings.captionFavs || [];
  const keep = (patch) => { Object.assign(core.settings, patch); core.save(); core.captionsChanged?.(); };
  return {
    // preset: { name, look }, or null to delete the one called id.
    captionPreset: (id, preset) => {
      if (preset) { if (mine().length >= 60) throw new Error('That is 60 caption presets. Delete one you no longer use first.'); keep({ captionPresets: [...mine(), tidyPreset({ ...preset, id: `my-${crypto.randomUUID().slice(0, 8)}` })] }); }
      else keep({ captionPresets: mine().filter((p) => p.id !== id), captionFavs: favs().filter((x) => x !== id) });
      return mine();
    },
    captionFav: (id, on) => { if (on && !CAPTION_STYLES[id] && !mine().some((p) => p.id === id)) return favs(); keep({ captionFavs: [...favs().filter((x) => x !== id), ...(on ? [id] : [])] }); return favs(); },
  };
}
// What the Editor's own page is told, and how it asks: it opens an address that never loads (clip-editor.js).
const ASK = 'http://127.0.0.1/harvest/captions?';
const tell = (core, plain) => `window.__btPlain = ${JSON.stringify(plain)}; window.__btCaptions = ${JSON.stringify({ mine: core.settings.captionPresets || [], favs: core.settings.captionFavs || [] })}; window.dispatchEvent(new Event('bt-captions'))`;
function asked(core, url) {
  if (!url.startsWith(ASK)) return false;
  try {
    const { save, drop, fav, on, make } = JSON.parse(decodeURIComponent(url.slice(ASK.length)));
    if (save) core.api.captionPreset(null, save); else if (drop) core.api.captionPreset(String(drop), null); else if (fav) core.api.captionFav(String(fav), !!on);
    if (make) return { make };
  } catch (e) { console.error('caption preset', e.message); }
  return true;
}
module.exports = { captionsApi, asked, tell };
