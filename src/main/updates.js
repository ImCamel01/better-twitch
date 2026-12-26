// New versions come from this project's GitHub releases.
// Windows downloads them by itself and installs when the app closes. A Mac app that isn't signed by Apple can't replace
// itself, so there the app only says a new one is out and opens its download.
const REPO = 'ImCamel01/better-twitch';
const HOURS = 4;

const newer = (a, b) => {
  const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
};

function updates({ app, shell, on, send }) {
  const installs = process.platform === 'win32' && app.isPackaged;
  const state = { current: app.getVersion(), installs, found: null, ready: false, checking: false };
  const tell = (more) => { Object.assign(state, more); send({ type: 'update', data: { ...state } }); };
  let updater = null;
  if (installs) {
    updater = require('electron-updater').autoUpdater;
    updater.on('update-available', (i) => tell({ found: i.version }));
    updater.on('update-downloaded', (i) => tell({ found: i.version, ready: true }));
    updater.on('error', (e) => console.error('update', e.message));
  }

  async function check(asked) {
    if (!asked && (!on() || !app.isPackaged)) return { ...state };
    tell({ checking: true });
    try {
      if (updater) { updater.autoDownload = true; await updater.checkForUpdates(); }
      else {
        const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { signal: AbortSignal.timeout(10000) });
        if (!r.ok) throw new Error(`GitHub answered ${r.status}`);
        const v = (await r.json()).tag_name?.replace(/^v/, '');
        if (v && newer(v, state.current)) tell({ found: v });
      }
    } catch (e) {
      if (asked) throw new Error("Couldn't check for a new version. Try again in a bit.");
      console.error('update', e.message);
    } finally { tell({ checking: false }); }
    return { ...state };
  }

  function get() {
    if (state.ready) return updater.quitAndInstall();
    const file = process.platform === 'darwin' ? `BetterTwitch-Mac-${process.arch}.dmg` : 'BetterTwitch-Windows.exe';
    return shell.openExternal(`https://github.com/${REPO}/releases/latest/download/${file}`);
  }

  setTimeout(() => check(), 5000).unref?.();
  setInterval(() => check(), HOURS * 3600e3).unref?.();
  return { state: () => ({ ...state }), check: () => check(true), get };
}

module.exports = { updates, newer };
