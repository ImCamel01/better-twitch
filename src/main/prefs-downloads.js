// See prefs.js for how a setting is written.
module.exports = [
  { id: 'downloadLimit', section: 'Downloads', name: 'Speed limit', help: 'The most each download may use, so streams and games keep running smoothly. 0 means no limit.', type: 'number', default: 0, min: 0, max: 1000, step: 0.5, unit: 'MB a second', zero: 'No limit', words: 'bandwidth throttle internet slow fast' },
  { id: 'downloadsAtOnce', section: 'Downloads', name: 'Downloads at the same time', help: 'The rest wait their turn.', type: 'number', default: 3, min: 1, max: 10, words: 'queue parallel' },
  { id: 'downloadQuality', section: 'Downloads', name: 'Quality', help: 'Picked for you each time. You can still choose another one when you download part of a stream.', type: 'choice', default: 'best', options: [['best', 'Best there is'], ['1080', 'Up to 1080p'], ['720', 'Up to 720p'], ['480', 'Up to 480p'], ['360', 'Up to 360p']], words: 'resolution size' },
  { id: 'downloadPieces', section: 'Downloads', name: 'Pieces fetched at once in each download', help: 'More is faster on good internet. Lower it if downloads fail or your computer struggles.', type: 'number', default: 8, min: 1, max: 16, advanced: true, words: 'connections threads fragments' },
];
