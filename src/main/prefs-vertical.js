// See prefs.js for how a setting is written. short-model.js (prefsOf) turns these into the look a new vertical clip starts with.
const { LAYOUTS } = require('./short-model');
const { PRESETS, FONTS } = require('./caption-presets');
const isColor = (v) => /^#[0-9a-f]{6}$/i.test(v);

const section = 'Vertical clips';
module.exports = [
  { id: 'verticalStart', section, name: 'Start each vertical clip with', type: 'choice', default: 'last', options: [['last', 'What that streamer had last time'], ['mine', 'The choices below']], help: "You can change anything while you edit. The choices below are also used until you've made one.", words: 'template preset look default' },
  { id: 'verticalLayout', section, name: 'Layout', type: 'choice', default: 'split', options: Object.entries(LAYOUTS), help: 'How the video fills a phone screen.', words: 'facecam blur crop 9:16' },
  { id: 'facecamTop', section, name: 'Facecam goes on top', type: 'switch', default: true, help: 'Turn it off to put the gameplay on top.', advanced: true },
  { id: 'verticalTag', section, name: "Show the streamer's name on the video", type: 'switch', default: false, help: 'Adds twitch.tv and their name near the bottom.', words: 'credit watermark' },

  { id: 'verticalCaptions', section, name: 'Captions', type: 'switch', default: true, help: 'The words people say, on screen as they say them.', words: 'subtitles language' },
  { id: 'captionLanguage', section, name: 'Language people speak', type: 'choice', default: 'auto', options: [['auto', 'English and other European languages'], ['other', 'Japanese, Korean, Chinese, Arabic, Hindi and others']], help: 'Used for all captions and by the Auto Clipper. European languages are told apart by themselves. The others make more mistakes, come without commas and full stops, and download a 290 MB speech model the first time. Clips are listened to again after you change this, so words you fixed in them by hand are replaced.', words: 'captions subtitles translate japanese korean chinese arabic hindi vietnamese thai turkish indonesian speech' },
  { id: 'captionSpeakers', section, name: 'A color for each person talking', type: 'switch', default: false, help: 'Tells voices apart and gives everyone but the main talker their own caption color. The Auto Clipper is told who says what too. The first time downloads 37 MB. Everything stays on this computer.', words: 'captions speakers voices who is talking diarization labels color guest friend' },
  { id: 'captionStyle', section, name: 'Caption style', type: 'choice', default: 'pop', options: PRESETS.map((p) => [p.id, p.name]), captions: true, words: 'font subtitles look preset' },
  // Changed in the caption picker, above.
  { id: 'captionFont', section, name: 'Caption font', type: 'choice', default: '', options: [['', "The style's own"], ...Object.entries(FONTS).map(([id, f]) => [id, f.name])], when: () => false },
  { id: 'captionText', section, name: 'Caption color', type: 'text', default: '', max: 7, clean: (v) => (isColor(v) ? v : ''), when: () => false },
  { id: 'captionColor', section, name: 'Color of the word being said', type: 'choice', default: '#ffe14a', options: [['#ffe14a', 'Yellow'], ['#3dff7f', 'Green'], ['#4ad8ff', 'Blue'], ['#ff5a5a', 'Red'], ['#ff7bd5', 'Pink'], ['#ff8a1f', 'Orange'], ['#ffffff', 'White']], also: isColor, when: () => false, words: 'captions highlight' },
  { id: 'captionWords', section, name: 'Words on screen at once', type: 'number', default: 3, min: 1, max: 8, unit: 'words', words: 'captions', when: () => false },
  { id: 'captionSize', section, name: 'Caption size', type: 'number', default: 100, min: 60, max: 160, step: 5, unit: '%', advanced: true, when: () => false },
  { id: 'captionHeight', section, name: 'Where captions sit', type: 'number', default: 66, min: 5, max: 95, unit: '% down the screen', help: 'TikTok covers the bottom fifth with its own text.', advanced: true, words: 'position', when: () => false },
  { id: 'autoCaptions', section, name: 'Start making captions when the editor opens', type: 'switch', default: true, help: 'Off means they wait until you press Make captions.', advanced: true },

  { id: 'hookOn', section, name: 'Hook', type: 'switch', default: true, help: 'The line at the start that makes people stop scrolling.', words: 'title' },
  { id: 'hookStyle', section, name: 'Hook style', type: 'choice', default: 'white', options: [['white', 'White box'], ['dark', 'Dark box'], ['color', 'Color box'], ['outline', 'Outline']], words: 'title' },
  { id: 'hookSecs', section, name: 'Hook stays for', type: 'choice', default: 4, options: [[2, '2 seconds'], [3, '3 seconds'], [4, '4 seconds'], [5, '5 seconds'], [8, '8 seconds'], [0, 'The whole video']], other: { min: 1, max: 60, unit: 'seconds' }, words: 'title' },
  { id: 'hookSize', section, name: 'Hook size', type: 'number', default: 100, min: 60, max: 160, step: 5, unit: '%', advanced: true },
  { id: 'hookHeight', section, name: 'Where the hook sits', type: 'number', default: 20, min: 5, max: 95, unit: '% down the screen', advanced: true, words: 'position title' },

  { id: 'cutSilence', section, name: 'Cut out silence on every new vertical clip', type: 'switch', default: false, help: 'Undo in the editor brings it back.', words: 'gaps dead air jump cut' },
  { id: 'silenceGap', section, name: 'Counts as silence after', type: 'number', default: 0.6, min: 0.2, max: 3, step: 0.1, unit: 'seconds', help: 'How long it is quiet before it gets cut.', advanced: true, words: 'gaps dead air' },
  { id: 'swearing', section, name: 'Swearing', type: 'choice', default: 'off', options: [['off', 'Leave it'], ['mute', 'Mute it'], ['bleep', 'Bleep it']], words: 'censor curse' },
  { id: 'swearStars', section, name: 'Star out swearing in captions', type: 'switch', default: false, words: 'censor curse' },
  { id: 'bleepWords', section, name: 'Also treat as swearing', type: 'text', default: '', max: 4000, help: 'Your own words, separated by commas.', advanced: true, words: 'censor bleep' },
  { id: 'allowWords', section, name: 'Never treat as swearing', type: 'text', default: '', max: 4000, help: 'Words to let through, separated by commas.', advanced: true, words: 'censor bleep' },
  { id: 'gameSound', section, name: 'Game and background sound', type: 'number', default: 100, min: 0, max: 100, step: 5, unit: '%', help: 'Below 100, everything but the voices is turned down. Works for new vertical clips, Auto Clipper videos and Editor projects. Laughs and shouts can get quieter too. The first time downloads 11 MB.', words: 'voice isolate separate music noise remove game audio volume duck' },
  { id: 'levelVolume', section, name: 'Even out the volume', type: 'switch', default: true, help: 'Brings every clip to the loudness TikTok, Shorts and Reels play at.', words: 'loudness normalize audio' },

  { id: 'verticalGoal', section, name: 'Length you aim for', type: 'choice', default: 0, options: [[0, 'Any length'], [15, '15 seconds'], [30, '30 seconds'], [60, '1 minute'], [90, '1 and a half minutes']], other: { min: 5, max: 600, unit: 'seconds' }, help: 'The editor tells you how much is left to cut.' },
  { id: 'verticalSize', section, name: 'Video size', type: 'choice', default: 1080, options: [[1080, '1080 x 1920'], [720, '720 x 1280, smaller file']], words: 'resolution export' },
  { id: 'verticalFps', section, name: 'Frames per second', type: 'choice', default: 0, options: [[0, 'Same as the clip'], [60, '60'], [30, '30']], advanced: true, words: 'fps smoothness export' },
  { id: 'verticalSafe', section, name: 'Show what TikTok covers while editing', type: 'switch', default: false, help: 'Shades the parts of the screen its buttons and text sit on. Never in the finished video.', advanced: true, words: 'safe zone' },
];
