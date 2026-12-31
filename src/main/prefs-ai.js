// Which AI does the work, and its model. See prefs.js for how a setting is written, and ai.js for what uses these.
const section = 'AI', AIS = [['claude', 'Claude'], ['gpt', 'GPT']], words = 'ai claude gpt chatgpt openai anthropic model usage plan';
const gpt = (id) => (s) => s[id] === 'gpt', claude = (id) => (s) => s[id] !== 'gpt';
module.exports = [
  { id: 'aiAuto', section, name: 'Use for Auto Clipper', type: 'choice', default: 'claude', options: AIS, help: 'It uses some of your own plan for every clip.', words },
  { id: 'autoModel', section, name: 'Claude model for Auto Clipper', type: 'choice', default: 'opus', options: [['opus', 'Opus, the best edits'], ['sonnet', 'Sonnet, uses less of your plan'], ['haiku', 'Haiku, the quickest and lightest']], when: claude('aiAuto'), words },
  { id: 'gptAutoModel', section, name: 'GPT model for Auto Clipper', type: 'text', default: '', max: 100, models: true, when: gpt('aiAuto'), words },
  { id: 'aiChat', section, name: 'Use for Editor chat', type: 'choice', default: 'claude', options: AIS, words: `${words} assistant` },
  { id: 'editorChatModel', section, name: 'Claude model for Editor chat', type: 'choice', default: 'sonnet', options: [['haiku', 'Haiku (lightest)'], ['sonnet', 'Sonnet'], ['opus', 'Opus (uses the most)']], when: claude('aiChat'), words: `${words} assistant` },
  { id: 'gptChatModel', section, name: 'GPT model for Editor chat', type: 'text', default: '', max: 100, models: true, when: gpt('aiChat'), words: `${words} assistant` },
  { id: 'autoClaudePath', section, name: 'Where Claude Code is', type: 'text', default: '', max: 1000, help: 'Leave empty. Only needed if the app says it cannot find Claude Code.', advanced: true, words: 'ai path install' },
];
