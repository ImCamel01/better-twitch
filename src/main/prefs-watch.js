// Preferences for the watch screen: how it looks, how it moves, and what the clip buttons do.
// No DOM or files in here; the engine takes the defaults and the settings page draws the rest.
const ROWS = { cuts: 'Your clips and marks', clips: 'Clips others made', messages: 'Chat messages', chatters: 'People chatting', funny: 'Laughing', hype: 'Hype', shock: 'Shock', loudness: 'Loudness', viewers: 'Viewers', subs: 'Subs', raids: 'Raids', category: 'Category', ads: 'Ads', muted: 'Muted parts' };
const sec = (n) => `${n} second${n === 1 ? '' : 's'}`;
const of = (list, name = sec) => list.map((v) => [v, name(v)]);

const WATCH = [
  { id: 'quickSeconds', section: 'Clipping', name: 'The big clip button grabs the last', help: 'How far back "Clip last" reaches before the trimmer opens.', type: 'choice', default: 30, options: of([10, 15, 20, 30, 45, 60, 90, 120, 180, 300]), other: { min: 5, max: 600, unit: 'seconds' } },
  { id: 'clipLengths', section: 'Clipping', name: 'One-press lengths, in seconds', help: 'The six buttons that save straight away, and the first five in the trimmer.', type: 'numbers', default: [15, 30, 45, 60, 90, 120], min: 5, max: 600 },
  { id: 'exact', section: 'Clipping', name: 'Cut on the exact frame', help: 'Off is quicker and keeps the original quality, but a clip can start a few seconds early.', type: 'switch', default: false },
  { id: 'afterSave', section: 'Clipping', name: 'After saving a clip', help: 'Where the video goes when the trimmer closes.', type: 'choice', default: 'back', options: [['back', 'Back to where I was watching'], ['stay', 'Stay where the clip ended']] },
  { id: 'warnShort', section: 'Clipping', name: 'Warn when a clip is shorter than', help: 'Many campaigns only take clips of 30 seconds or longer.', type: 'choice', default: 30, options: [[0, 'Never warn'], ...of([5, 10, 15, 20, 30, 45, 60])], other: { min: 0, max: 600, unit: 'seconds' } },
  { id: 'warnRepeat', section: 'Clipping', name: 'Warn when I already clipped this moment', help: 'Campaigns count two cuts of the same moment as one clip.', type: 'switch', default: true },
  { id: 'nudgeSeconds', section: 'Clipping', name: 'Big nudge in the trimmer', help: 'What the plus and minus buttons beside the frame buttons move by.', type: 'choice', default: 1, options: of([0.25, 0.5, 1, 2, 5]), advanced: true },
  { id: 'trimMargin', section: 'Clipping', name: 'Show around a cut when trimming', help: 'How much of the stream you see on each side of the gold ends.', type: 'choice', default: 20, options: of([5, 10, 20, 40, 60]), advanced: true },
  { id: 'replaySeconds', section: 'Clipping', name: 'Instant replay length', help: 'How much the replay picture loops.', type: 'choice', default: 15, options: of([5, 10, 15, 20, 30, 60]), other: { min: 3, max: 120, unit: 'seconds' } },
  { id: 'replaySpeed', section: 'Clipping', name: 'Instant replay starts at', help: 'You can still change the speed on the replay itself.', type: 'choice', default: 1, options: [[0.25, 'Quarter speed'], [0.5, 'Half speed'], [1, 'Normal speed']], advanced: true },
  { id: 'seekShort', section: 'Watching', name: 'Arrow keys skip', help: 'Left and right on the keyboard.', type: 'choice', default: 5, options: of([1, 2, 3, 5, 10, 15, 30]), other: { min: 1, max: 120, unit: 'seconds' } },
  { id: 'seekLong', section: 'Watching', name: 'Skip buttons move', help: 'The back and forward buttons under the video, and J and L.', type: 'choice', default: 10, options: of([5, 10, 15, 30, 60]), other: { min: 1, max: 600, unit: 'seconds' } },
  { id: 'clipSide', section: 'Layout', name: 'Clip panel', help: 'Which side of the video the clip buttons sit on.', type: 'choice', default: 'right', options: [['right', 'Right of the video'], ['left', 'Left of the video']] },
  { id: 'chatSide', section: 'Layout', name: 'Chat', help: 'Which side of the window chat sits on.', type: 'choice', default: 'right', options: [['right', 'Right side'], ['left', 'Left side']] },
  { id: 'benchFirst', section: 'Layout', name: 'Open under the video first', help: 'What shows under the video when you open a stream.', type: 'choice', default: 'activity', options: [['activity', 'Activity timeline'], ['moments', 'Moment finder clips'], ['clips', 'Twitch clips']] },
  { id: 'hiddenRows', section: 'Layout', name: 'Rows on the activity timeline', help: 'Switch off the ones you never look at. A row only shows when Twitch has data for it.', type: 'rows', default: [], options: Object.entries(ROWS) },
  { id: 'showHints', section: 'Layout', name: 'Show tips under tools', help: 'The short lines that explain how to use something.', type: 'switch', default: true },
  { id: 'homeMissed', section: 'Layout', name: 'Moments you missed', help: 'On the Browse page: the best parts the Moment finder saved while you were away.', type: 'switch', default: true, words: 'home browse moment finder' },
  { id: 'lastFilm', section: 'Layout', name: 'Last two minutes under the video', help: 'Small pictures of what just happened, with the part "Clip last" takes in gold.', type: 'switch', default: true, words: 'filmstrip strip rewind clip' },
  { id: 'softColor', section: 'Layout', name: 'Soft color behind the window', help: 'A faint glow around the page, taken from the video you are looking at.', type: 'switch', default: true, words: 'ambient glow background theme' },
  { id: 'textSize', section: 'Layout', name: 'Size of everything', help: 'Makes text and buttons smaller or bigger.', type: 'choice', default: 1, options: [[0.8, 'Smaller'], [0.9, 'Small'], [1, 'Normal'], [1.1, 'Big'], [1.25, 'Bigger']] },
];

module.exports = { WATCH, WATCH_DEFAULTS: Object.fromEntries(WATCH.map((p) => [p.id, p.default])) };
