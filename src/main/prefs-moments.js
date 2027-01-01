// See prefs.js for how a setting is written.
const M = (p) => ({ section: 'Moment finder', ...p });
const secs = (list) => list.map((n) => [n, `${n} seconds`]);
const WEIGH = [[0, 'Ignore'], [1, 'Normal'], [1.6, 'Counts more']];

module.exports = [
  M({ id: 'momentLevel', name: 'How many moments to pick', type: 'choice', default: 'normal', options: [['few', 'Only the biggest'], ['normal', 'Balanced'], ['many', 'Anything promising']], words: 'sensitivity score threshold' }),
  M({ id: 'momentWords', name: 'Your trigger words and emotes', help: 'When several people type one of these, it counts strongly. Separate them with commas.', type: 'text', default: '', max: 2000, words: 'keywords' }),
  M({ id: 'momentIgnore', name: 'Never count these words or chatters', help: 'For bots, or words a chat repeats all day. Separate them with commas.', type: 'text', default: '', max: 2000, words: 'block bots' }),
  M({ id: 'momentAlerts', name: 'Tell me about big moments', help: 'A desktop alert when a moment scores high enough.', type: 'switch', default: true, words: 'notification' }),
  M({ id: 'momentAlertScore', name: 'Score needed for an alert', type: 'choice', default: 65, options: [40, 50, 65, 75, 85, 95].map((n) => [n, String(n)]), when: (s) => s.momentAlerts }),
  M({ id: 'momentAutoClip', name: 'Save big moments as clips by itself', help: 'The suggested clip goes straight to your Library, without asking.', type: 'choice', default: 0, options: [[0, 'Never'], ...[50, 65, 75, 85, 95].map((n) => [n, `When the score reaches ${n}`])], words: 'auto automatic' }),
  M({ id: 'momentLead', name: 'Start the clip before it happens', help: 'The start moves a little to land on a pause in the talking.', type: 'choice', default: 14, options: secs([5, 8, 10, 14, 20, 30, 45]), other: { min: 0, max: 120, unit: 'seconds' }, words: 'padding run-up' }),
  M({ id: 'momentEnding', name: 'Keep the clip going after it, at least', type: 'choice', default: 9, options: secs([3, 6, 9, 15, 20, 30]), other: { min: 0, max: 120, unit: 'seconds' }, words: 'padding ending' }),
  M({ id: 'momentMin', name: 'Shortest suggested clip', type: 'choice', default: 15, options: secs([5, 10, 15, 20, 30, 45, 60]), other: { min: 3, max: 180, unit: 'seconds' } }),
  M({ id: 'momentMax', name: 'Longest suggested clip', type: 'choice', default: 60, options: secs([20, 30, 45, 60, 90, 120]), other: { min: 5, max: 180, unit: 'seconds' } }),
  M({ id: 'momentStreams', name: 'Streamers to watch at once, at most', help: 'Each one uses little internet until something happens.', type: 'number', default: 20, min: 1, max: 50, words: 'limit bandwidth' }),
  M({ id: 'momentGB', name: 'Space for saved moments', help: 'When it is full, skipped, old and weak moments are cleared first. Clips you saved are never touched.', type: 'choice', default: 10, options: [2, 5, 10, 25, 50, 100, 250].map((n) => [n, `${n} GB`]), other: { min: 1, max: 2000, unit: 'GB' }, words: 'disk storage' }),
  M({ id: 'momentHide', name: 'Kinds of moments to keep', type: 'rows', default: [], options: [['funny', 'Funny'], ['hype', 'Hype'], ['shock', 'Shock'], ['fail', 'Fail'], ['sad', 'Sad'], ['clip', 'Clip requests'], ['loud', 'Loud'], ['chat', 'Busy chat']], advanced: true }),
  M({ id: 'momentPeople', name: 'More people typing than usual', help: 'How much this counts toward the score.', type: 'choice', default: 1, options: WEIGH, advanced: true, words: 'weight' }),
  M({ id: 'momentReactions', name: 'Laughs, hype, shock and other reactions', help: 'How much this counts toward the score.', type: 'choice', default: 1, options: WEIGH, advanced: true, words: 'weight emotes' }),
  M({ id: 'momentAsks', name: 'People asking for a clip', help: 'How much this counts toward the score.', type: 'choice', default: 1, options: WEIGH, advanced: true, words: 'weight clip it' }),
  M({ id: 'momentLoud', name: 'The stream getting loud', help: 'How much this counts toward the score.', type: 'choice', default: 1, options: WEIGH, advanced: true, words: 'weight audio sound' }),
  M({ id: 'momentQuality', name: 'Video quality of moments', help: 'Lower quality downloads faster and takes less space.', type: 'choice', default: 0, options: [[0, 'Best there is'], [1080, 'Up to 1080p'], [720, 'Up to 720p'], [480, 'Up to 480p']], advanced: true, words: 'resolution' }),
  M({ id: 'momentSpare', name: 'Spare video on both sides', help: 'Room to make the clip longer when you review it.', type: 'choice', default: 15, options: secs([0, 5, 10, 15, 30, 60]), other: { min: 0, max: 90, unit: 'seconds' }, advanced: true, words: 'padding' }),
  M({ id: 'momentDays', name: 'Keep moments you have not saved for', type: 'number', default: 0, min: 0, max: 365, unit: 'days', zero: 'Until space runs out', advanced: true, words: 'delete old' }),
  M({ id: 'momentEveryone', name: 'Use Moment finder on every stream I open', help: 'Off: only on streamers you turned it on for. On: any stream you open too, which fills the space for saved moments much faster.', type: 'switch', default: false, words: 'automatic watched storage' }),
];
