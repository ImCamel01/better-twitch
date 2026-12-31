// Settings for the Editor. See prefs.js for how a setting is written.
module.exports = [
  { id: 'editorShape', section: 'Editor', name: 'Shape of a new project', type: 'choice', default: 'clip', options: [['clip', 'Same as the clip'], ['vertical', '9:16 for phones']], words: 'vertical aspect canvas tiktok shorts reels' },
  { id: 'editorReopen', section: 'Editor', name: 'Editing the same clip again', type: 'choice', default: 'continue', options: [['continue', 'Carries on where you left off'], ['fresh', 'Starts over']], words: 'resume project' },
  { id: 'editorPanel', section: 'Editor', name: 'Always open with the library showing', help: 'Off opens it the way you left it.', type: 'switch', default: true, words: 'library sidebar sounds stickers filters transitions text' },
  { id: 'editorCaptionWords', section: 'Editor', name: 'Words in each caption', type: 'number', default: 3, min: 1, max: 8, step: 1, words: 'captions subtitles' },
  // The last brand put on an edit. Picked in the Editor.
  { id: 'editorBrand', section: 'Editor', name: 'Brand', type: 'text', default: '', max: 60, when: () => false },
  { id: 'editorChatApply', section: 'Editor', name: 'Chat edits without asking first', type: 'choice', default: 'small', options: [['small', 'Simple ones'], ['all', 'Everything'], ['none', 'Nothing']], words: 'ai assistant claude apply confirm' },
  { id: 'editorLive', section: 'Editor', name: 'Show the assistant editing step by step', help: 'Its cuts, captions and sounds land on the timeline one by one. Off shows them all at once.', type: 'switch', default: true, words: 'ai live playback animation timeline watch claude gpt agent' },
  { id: 'editorCaptionSize', section: 'Editor', name: 'Caption size', type: 'choice', default: 'large', options: [['small', 'Small'], ['medium', 'Medium'], ['large', 'Large']], words: 'captions subtitles big text' },
  { id: 'editorCaptionLight', section: 'Editor', name: 'Light up each word as it is said', type: 'switch', default: true, words: 'captions karaoke word by word highlight' },
  { id: 'editorSize', section: 'Editor', name: 'Size of saved edits', type: 'choice', default: 'source', options: [['source', 'Same as the first clip'], ['1080', '1080p'], ['720', '720p']], words: 'resolution export' },
  { id: 'editorFps', section: 'Editor', name: 'Frames per second of saved edits', type: 'choice', default: 0, options: [[0, 'Same as the first clip'], [30, '30'], [60, '60']], words: 'fps export smooth' },
  { id: 'editorLevel', section: 'Editor', name: 'Even out the volume on new edits', help: 'Brings the whole video to the loudness social apps play at.', type: 'switch', default: false, words: 'loudness normalize sound' },
  { id: 'editorFade', section: 'Editor', name: 'Fade in and out (older edits only)', type: 'number', default: 0, min: 0, max: 3, step: 0.5, unit: 'seconds', zero: 'No fade', words: 'transition' },
  { id: 'editorMusicVolume', section: 'Editor', name: 'Music volume (older edits only)', type: 'number', default: 25, min: 0, max: 100, step: 5, unit: '%', words: 'sound background' },
];
