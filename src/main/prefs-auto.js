// Auto Clipper's settings. See prefs.js for how a setting is written.
const { PRESETS } = require('./caption-presets');
const section = 'Auto Clipper';
module.exports = [
  // The choices on the Auto Clipper page. It remembers the last ones here.
  { id: 'autoLength', section, name: 'Clip length', type: 'choice', default: 'auto', options: [['auto', 'Auto'], ['0-30', 'Under 30s'], ['30-60', '30-60s'], ['60-90', '60-90s'], ['90-180', '90s-3m']], help: 'The Auto Clipper page remembers your last choices, and they are the same as the ones here.', words: 'ai duration seconds' },
  { id: 'autoCount', section, name: 'Number of clips', type: 'choice', default: 0, options: [[0, 'Auto'], [3, 'Up to 3'], [5, 'Up to 5'], [8, 'Up to 8'], [12, 'Up to 12']], other: { min: 1, max: 20, unit: 'at most' }, help: 'From one source clip. You get fewer when fewer moments are good.', words: 'ai shorts videos how many' },
  { id: 'autoFormat', section, name: 'Format', type: 'choice', default: '9:16', options: [['9:16', '9:16'], ['1:1', '1:1'], ['16:9', '16:9']], words: 'ai shape vertical square wide aspect' },
  { id: 'autoCaptionStyle', section, name: 'Captions', type: 'choice', default: 'auto', options: [['auto', 'Auto'], ...PRESETS.map((p) => [p.id, p.name]), ['off', 'Off']], also: (v) => /^my-[0-9a-f]{8}$/.test(v), captions: true, help: 'Auto uses the style from your vertical clip settings.', words: 'ai subtitles' },
  // What was changed on that style after picking it, as { style, ... }. Drawn by the caption picker.
  { id: 'autoCaptionTweak', section, name: 'Changed captions', type: 'text', default: '', max: 300, when: () => false },
  { id: 'autoStream', section, name: 'Type of stream', type: 'choice', default: 'auto', options: [['auto', 'Auto'], ['gaming', 'Gaming'], ['chatting', 'Just chatting'], ['irl', 'IRL'], ['reactions', 'Reactions'], ['podcast', 'Podcast / interview'], ['comedy', 'Comedy'], ['roleplay', 'Roleplay'], ['esports', 'Esports'], ['tutorial', 'Tutorial']], help: 'Tells the AI what a good moment looks like.', words: 'ai genre category' },
  // The brand's id, or nothing. Picked on the page, from the user's own list, so it isn't drawn on the Settings page.
  { id: 'autoBrand', section, name: 'Brand', type: 'text', default: '', max: 60, when: () => false },
  { id: 'autoDeadAir', section, name: 'Cut out dead air', type: 'switch', default: true, help: 'Removes the stretches where nobody talks. "Counts as silence after" under Vertical clips sets how long.', words: 'ai silence gaps jump cut' },
  { id: 'autoLayout', section, name: 'The AI picks the layout and finds the facecam', type: 'switch', default: true, help: 'Turn it off to keep the layout from your vertical clip settings.', words: 'ai crop 9:16' },
  { id: 'autoFollow', section, name: 'Follow the person', type: 'switch', default: true, help: 'For 9:16 and 1:1. When the video fills the screen, the crop moves with whoever is in it.', words: 'ai auto reframe track face crop 9:16' },
  { id: 'followPace', section, name: 'How closely it follows', type: 'choice', default: 'normal', options: [['calm', 'Calm, moves less'], ['normal', 'Normal'], ['tight', 'Tight, moves more']], help: 'Also for "Follow the person" under Layout in the Editor.', words: 'ai auto reframe track speed smooth' },
  { id: 'autoZoom', section, name: 'Zoom in on big moments', type: 'switch', default: true, words: 'ai punch in' },
  { id: 'autoHook', section, name: 'Write a hook on the video', type: 'switch', default: true, words: 'ai title' },
  { id: 'autoNotes', section, name: 'Always tell the AI', type: 'text', default: '', max: 2000, help: 'Your own instructions for every clip, like "keep swearing out of hooks" or "she is called Mia".', words: 'ai prompt' },
];
