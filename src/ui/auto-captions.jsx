// The Auto Clipper's captions: on its page, and under Settings.
import { useState } from 'react';
import { CAPTION_STYLES, autoLook } from '../main/caption-presets.js';
import { prefsOf } from '../main/short-model.js';
import { CaptionPicker } from './caption-picker.jsx';
import { useApp } from './lib.jsx';

// value: the captions as they will be, or null when off. Also while a slider is still being dragged.
export function useAutoCaptions() {
  const { settings, setSettings } = useApp(), [tried, setTried] = useState(null), choice = settings.autoCaptionStyle, brand = (settings.brands || []).find((b) => b.id === settings.autoBrand), base = prefsOf(settings).look.captions;
  const given = { brand: brand?.captions, mine: settings.captionPresets, tweak: settings.autoCaptionTweak }, value = choice === 'off' ? null : { ...autoLook(choice, base, given), ...tried };
  const was = () => { try { const t = JSON.parse(settings.autoCaptionTweak || 'null'); return t?.style === choice ? t : null; } catch { return null; } };
  const change = (patch, done) => {
    if (!done) return setTried(patch);
    setTried(null);
    // Changing the usual look here changes it for these clips only, so it becomes a pick of its own style.
    if (choice === 'auto') { const { style, font, text, color, size, y, words: n } = { ...value, ...patch }; return setSettings({ autoCaptionStyle: style, autoCaptionTweak: JSON.stringify({ style, font, text, color, size, y, words: n }) }); }
    setSettings({ autoCaptionTweak: JSON.stringify({ ...was(), ...patch, style: choice }) });
  };
  const extras = [{ id: 'auto', name: brand ? 'From brand' : 'Your usual', look: { ...base, ...brand?.captions }, hint: brand ? `The captions of ${brand.name}` : 'The style from your vertical clip settings' }];
  const name = choice === 'auto' ? (brand ? `${brand.name}'s` : 'your usual') : (settings.captionPresets || []).find((p) => p.id === choice)?.name || CAPTION_STYLES[choice]?.name || '';
  return { value, choice, extras, name, change, pick: (id) => { setTried(null); setSettings({ autoCaptionStyle: id, autoCaptionTweak: '' }); } };
}

export function AutoCaptions({ words, caps }) {
  const own = useAutoCaptions(), { value, choice, extras, pick, change } = caps || own;
  return <CaptionPicker off value={value} choice={choice} words={words} extras={extras} pick={pick} change={change} />;
}
