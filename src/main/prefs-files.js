// See prefs.js for how a setting is written.
const { fill, EXAMPLE } = require('./naming');

const named = (id, name, value) => ({ id, section: 'Files and folders', name: `Folder name for ${name}`, type: 'text', default: value, max: 40, advanced: true, words: 'rename folder', clean: (v) => v.replace(/[\\/:*?"<>|\x00-\x1f{}]/g, ' ').replace(/\s+/g, ' ').replace(/^[. ]+|[. ]+$/g, '').slice(0, 40).trim() });
const pattern = (id, name, help, value, parts) => ({ id, section: 'Files and folders', name, help, type: 'text', default: value, max: 120, parts, words: 'rename template pattern filename',
  example: (v, s) => `${fill(v, id === 'streamName' ? { ...EXAMPLE, title: EXAMPLE.stream } : EXAMPLE, s.dateStyle) || 'Untitled'}.mp4` });

module.exports = [
  { id: 'folderOrder', section: 'Files and folders', name: 'Sort by', help: 'Which folders you see first.', type: 'choice', default: 'streamer', options: [['streamer', 'Streamer, then clips, streams and so on'], ['kind', 'Clips, streams and so on, then streamer']], words: 'organize layout tree' },
  { id: 'clipFolders', section: 'Files and folders', name: 'Inside Clips, make a folder for', type: 'choice', default: 'stream', options: [['stream', 'Each stream'], ['day', 'Each day'], ['month', 'Each month'], ['none', 'Nothing, keep clips together']], words: 'organize layout' },
  pattern('clipName', 'Name clips like this', 'For your clips, vertical clips and clips from Twitch, Kick and YouTube.', '{title}', ['title', 'streamer', 'stream', 'game', 'date', 'time']),
  pattern('streamName', 'Name past streams like this', 'For whole streams and parts of them. A part also gets its start and end time.', '{date} {title}', ['title', 'streamer', 'game', 'date', 'time']),
  { id: 'dateStyle', section: 'Files and folders', name: 'Write dates as', type: 'choice', default: 'ymd', options: [['ymd', '2026-12-25 (sorts in order)'], ['mdy', '12-25-2026'], ['dmy', '25-12-2026']], words: 'format' },
  named('folderClip', 'clips', 'Clips'), named('folderVertical', 'vertical clips', 'Vertical clips'), named('folderTwitchClip', 'clips from Twitch', 'Clips from Twitch'),
  named('folderKickClip', 'clips from Kick', 'Clips from Kick'), named('folderYoutube', 'videos from YouTube', 'Videos from YouTube'),
  named('folderScreenshot', 'screenshots', 'Screenshots'), named('folderStream', 'full streams', 'Full streams'), named('folderPart', 'stream parts', 'Stream parts'),
  named('folderProject', 'Editor projects', 'Projects'),
];
