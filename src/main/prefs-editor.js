// Settings for the Editor. See prefs.js for how a setting is written.
module.exports = [
  { id: 'editorShape', section: 'Editor', name: 'Shape of a new project', type: 'choice', default: 'clip', options: [['clip', 'Same as the clip'], ['vertical', '9:16 for phones']], words: 'vertical aspect canvas tiktok shorts reels' },
  { id: 'editorReopen', section: 'Editor', name: 'Editing the same clip again', type: 'choice', default: 'continue', options: [['continue', 'Carries on where you left off'], ['fresh', 'Starts over']], words: 'resume project' },
  { id: 'editorPanel', section: 'Editor', name: 'Always open with the library showing', help: 'Off opens it the way you left it.', type: 'switch', default: true, words: 'library sidebar sounds stickers filters transitions text' },
  { id: 'editorCaptionWords', section: 'Editor', name: 'Words in each caption', type: 'number', default: 3, min: 1, max: 8, step: 1, words: 'captions subtitles' },
  // Auto reframe, under Layout. The screen remembers the last choices here. How closely it follows is followPace (prefs-auto.js).
  { id: 'layoutPick', section: 'Editor', name: 'Look at the clip and suggest a layout', help: 'Checks where the person is, so an old facecam box is not used on the wrong spot.', type: 'switch', default: true, words: 'vertical facecam crop 9:16 auto detect' },
  { id: 'followClose', section: 'Editor', name: 'How close auto reframe gets', type: 'choice', default: 1, options: [[1, 'Wide'], [1.2, 'Closer'], [1.4, 'Closest']], help: 'The Layout screen remembers your last choice, and it is the same as the one here.', words: 'follow the person zoom crop 9:16' },
  { id: 'followBoth', section: 'Editor', name: 'Auto reframe keeps two people in the picture', help: 'When they sit close together. Off stays on one person.', type: 'switch', default: true, words: 'follow the person guest duo podcast crop 9:16' },
  // The last brand put on an edit. Picked in the Editor.
  { id: 'editorBrand', section: 'Editor', name: 'Brand', type: 'text', default: '', max: 60, when: () => false },
  { id: 'editorChatApply', section: 'Editor', name: 'Chat edits without asking first', type: 'choice', default: 'small', options: [['small', 'Simple ones'], ['all', 'Everything'], ['none', 'Nothing']], words: 'ai assistant claude apply confirm' },
  { id: 'editorReach', risky: 'all', section: 'Editor', name: 'What the assistant can reach', type: 'choice', default: 'all', options: [['project', 'This project only'], ['links', 'Links and your Library'], ['all', 'Everything']],
    help: 'Exporting and posting always stay with you.', each: {
      project: 'It works with this project, the files you attach and what is installed with the app. It can search the web, but not open links or download.',
      links: 'It can also open web pages, download videos, pictures and sounds from links, and use clips from your Library. It can\'t touch other files. The sites it visits can see what it looks for.',
      all: 'It can also read, change and delete any file on this computer, run programs and use the internet freely. A bad web page could trick it into sharing or deleting your files.',
    }, words: 'ai assistant access permission internet download files computer safe sandbox privacy library' },
  { id: 'graphicsMode', section: 'Editor', name: 'When the assistant makes motion graphics', type: 'choice', default: 'suggest', options: [['ask', 'Only when I ask'], ['suggest', 'It suggests them'], ['auto', 'On its own']],
    help: 'Animated name tags, counters, intros and the like.', each: {
      ask: 'It makes one when you ask, and never brings it up.',
      suggest: 'It tells you when one would help, and only makes it after you say yes.',
      auto: 'It adds them while it edits, and tells you so. You can take one off again.',
    }, words: 'ai animation animated intro lower third counter overlay titles hyperframes suggest automatic' },
  { id: 'editorLive', section: 'Editor', name: 'Show the assistant editing step by step', help: 'Its cuts, captions and sounds land on the timeline one by one. Off shows them all at once.', type: 'switch', default: true, words: 'ai live playback animation timeline watch claude gpt agent' },
  { id: 'editorCaptionSize', section: 'Editor', name: 'Caption size', type: 'choice', default: 'large', options: [['small', 'Small'], ['medium', 'Medium'], ['large', 'Large']], words: 'captions subtitles big text' },
  { id: 'editorCaptionLight', section: 'Editor', name: 'Light up each word as it is said', type: 'switch', default: true, words: 'captions karaoke word by word highlight' },
  { id: 'editorSize', section: 'Editor', name: 'Size of saved edits', type: 'choice', default: 'source', options: [['source', 'Same as the first clip'], ['1080', '1080p'], ['720', '720p']], words: 'resolution export' },
  { id: 'editorFps', section: 'Editor', name: 'Frames per second of saved edits', type: 'choice', default: 0, options: [[0, 'Same as the first clip'], [30, '30'], [60, '60']], words: 'fps export smooth' },
  { id: 'editorLevel', section: 'Editor', name: 'Even out the volume on new edits', help: 'Brings the whole video to the loudness social apps play at.', type: 'switch', default: false, words: 'loudness normalize sound' },
  { id: 'editorFade', section: 'Editor', name: 'Fade in and out (older edits only)', type: 'number', default: 0, min: 0, max: 3, step: 0.5, unit: 'seconds', zero: 'No fade', words: 'transition' },
  { id: 'editorMusicVolume', section: 'Editor', name: 'Music volume (older edits only)', type: 'number', default: 25, min: 0, max: 100, step: 5, unit: '%', words: 'sound background' },
];
