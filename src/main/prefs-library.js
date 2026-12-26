// Settings for the clip library. See prefs.js for how a setting is written.
module.exports = [
  { id: 'cardSize', section: 'Library', name: 'Clip pictures', help: 'Bigger pictures, or more clips on the screen.', type: 'choice', default: 'normal', options: [['small', 'Small'], ['normal', 'Normal'], ['large', 'Large']], words: 'thumbnail size grid' },
  { id: 'autoplayClips', section: 'Library', name: 'Play a clip as soon as I open it', type: 'switch', default: true, words: 'autoplay' },
  { id: 'showPassed', section: 'Library', name: 'Keep showing clips I passed on', help: 'Off tucks them away under Passed on the left.', type: 'switch', default: false, words: 'hide rejected' },
  { id: 'sameMoment', section: 'Library', name: 'Call two clips the same moment when they share', help: 'Used for the repeat warnings in the library. It goes by the shorter of the two clips.', type: 'choice', default: 50, options: [[25, 'A quarter'], [50, 'Half'], [75, 'Three quarters'], [90, 'Nearly everything']], advanced: true, words: 'duplicate overlap repeat' },
];
