// The Auto Clipper's captions: on its page, and under Settings.
import { useState } from 'react';
import { CAPTION_STYLES, autoLook } from '../main/caption-presets.js';
import { captionsOf, find } from '../main/styles.js';
import { prefsOf } from '../main/short-model.js';
import { SPOTS, picked } from '../main/framing.js';
import { CaptionPicker } from './caption-picker.jsx';
import { useApp } from './lib.jsx';

export const SPOT_NAMES = [['auto', 'Auto'], ['top', 'Top'], ['middle', 'Middle'], ['bottom', 'Bottom']];

// value: the captions as they will be, or null when off. Also while a slider is still being dragged.
export function useAutoCaptions() {
  const { settings, setSettings } = useApp(), [tried, setTried] = useState(null), choice = settings.autoCaptionStyle, brand = (settings.brands || []).find((b) => b.id === settings.autoBrand), base = prefsOf(settings).look.captions;
  const given = { brand: brand?.captions, mine: settings.captionPresets, tweak: settings.autoCaptionTweak }, style = find(settings, settings.autoStyle), guide = !brand && style?.guide?.captions.style !== 'auto' ? style?.guide : null;
  // On 'auto' they come from the brand, or else the Auto Clipper style, or else the usual look.
  const from = guide && captionsOf(guide), styled = from && (from.autoCaptionStyle === 'off' ? null : autoLook(from.autoCaptionStyle, base, { ...given, tweak: from.autoCaptionTweak }));
  const usual = from ? styled : autoLook('auto', base, given), start = choice === 'auto' ? usual : choice === 'off' ? null : autoLook(choice, base, given), at = settings.autoCaptionSpot || 'auto', set = picked({ ...settings, ...(choice === 'auto' && from) }, { brand }), y = set ?? 0.68, value = start && { ...start, y, ...tried };
  const was = () => { try { const t = JSON.parse(settings.autoCaptionTweak || 'null'); return t?.style === choice ? t : null; } catch { return null; } };
  const change = (patch, done) => {
    if (!done) return setTried(patch);
    setTried(null);
    // Changing the usual look here changes it for these clips only, so it becomes a pick of its own style.
    if (choice === 'auto') { const { style, font, text, color, size, words: n } = { ...value, ...patch }, y = patch.y ?? (SPOTS[at] || at === 'always' ? undefined : set ?? undefined); return setSettings({ autoCaptionStyle: style, autoCaptionTweak: JSON.stringify({ style, font, text, color, size, y, words: n }), ...moved(patch) }); }
    setSettings({ autoCaptionTweak: JSON.stringify({ ...was(), ...patch, style: choice }), ...moved(patch) });
  };
  // Dragged to a place by hand: that place counts from then on. A button takes the place over again.
  const moved = (patch) => (patch.y === undefined ? {} : { autoCaptionSpot: 'auto' });
  const setSpot = (k) => { const { y: gone, ...rest } = was() || {}; setTried(null); setSettings({ autoCaptionSpot: k === 'auto' ? 'always' : k, ...(was() ? { autoCaptionTweak: JSON.stringify(rest) } : {}) }); };
  const spot = SPOTS[at] ? at : set === null ? 'auto' : 'own', hand = was()?.y, spotHint = spot === 'auto' ? 'Keeps off faces and text in the video' : spot === 'own' ? `Now ${Math.round(set * 100)}% down, ${hand ? 'set by hand' : brand && choice === 'auto' ? 'from your brand' : choice === 'auto' && from?.autoCaptionTweak?.includes('"y"') ? 'from your style' : 'from your own settings'}` : 'The same in every clip';
  const extras = [{ id: 'auto', name: brand ? 'From brand' : from ? (styled ? 'From style' : 'From style: off') : 'Your usual', look: styled || { ...base, ...brand?.captions }, hint: from ? `The captions of ${style.name}` : brand ? `The captions of ${brand.name}` : 'The style from your vertical clip settings' }];
  const name = choice === 'auto' ? (brand ? `${brand.name}'s` : from ? `${style.name}'s` : 'your usual') : (settings.captionPresets || []).find((p) => p.id === choice)?.name || CAPTION_STYLES[choice]?.name || '';
  return { value, choice, extras, name, change, spot, spotHint, setSpot, pick: (id) => { setTried(null); setSettings({ autoCaptionStyle: id, autoCaptionTweak: '' }); } };
}

export function AutoCaptions({ words, caps }) {
  const own = useAutoCaptions(), { value, choice, extras, pick, change } = caps || own;
  return <CaptionPicker off value={value} choice={choice} words={words} extras={extras} pick={pick} change={change} />;
}
