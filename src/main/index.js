const { app, net, BrowserWindow, ipcMain, shell, dialog, session, Notification, nativeImage, Menu, clipboard, globalShortcut, safeStorage } = require('electron');
const path = require('path');
const fs = require('fs');
const { execFile } = require('child_process');
const { promisify } = require('util');
const { Core } = require('./core');
const { dataIn, videosIn } = require('./places');
const saves = require('./saves');
const capcut = require('./capcut');
const { updates } = require('./updates');
const { ClipEditor } = require('./clip-editor');
const { editorHomeApi } = require('./editor-home');
const { follow, glance, see } = require('./follow');
const { splitDrafts } = require('./split-migrate');

app.setPath('userData', process.env.BT_DATA || dataIn(app.getPath('appData')));
if (!app.requestSingleInstanceLock()) app.quit();

let win, core, updater, pop, popBusy = false;
const TWITCH = 'persist:twitch';

const readToken = async () => (await session.fromPartition(TWITCH).cookies.get({ url: 'https://www.twitch.tv', name: 'auth-token' }))[0]?.value || null;

// Sign-in happens on Twitch's own page in its own window. The app only picks up the resulting session.
function signIn() {
  return new Promise((resolve) => {
    const w = new BrowserWindow({ width: 480, height: 760, parent: win, title: 'Sign in to Twitch', webPreferences: { partition: TWITCH, sandbox: true } });
    w.setMenuBarVisibility(false);
    // "Continue with Amazon" and the like open their own window, which has to stay in the app to report back to Twitch's page.
    w.webContents.setWindowOpenHandler(({ url }) => (url === 'about:blank' || /^https:\/\/([\w-]+\.)*(twitch\.tv|amazon\.com|apple\.com|google\.com)\//.test(url)
      ? { action: 'allow', overrideBrowserWindowOptions: { parent: w, webPreferences: { partition: TWITCH, sandbox: true } } } : { action: 'deny' }));
    const cookies = session.fromPartition(TWITCH).cookies;
    const onChange = (_e, c, _cause, removed) => { if (c.name === 'auth-token' && !removed) setTimeout(() => !w.isDestroyed() && w.close(), 800); };
    cookies.on('changed', onChange);
    w.on('closed', async () => { cookies.off('changed', onChange); const t = await readToken(); if (t) core.account.signedIn(t); resolve(!!t); });
    w.loadURL('https://www.twitch.tv/login');
  });
}

// A clip key that works while another program is in front. Off until someone picks one in Settings.
let globalKey = '';
function setGlobalKey(key) {
  if (globalKey) globalShortcut.unregister(globalKey);
  globalKey = '';
  if (!key) return true;
  let ok = false;
  try { ok = globalShortcut.register(key, () => { if (!win.isDestroyed()) win.webContents.send('event', { type: 'global-clip' }); }); } catch {}
  if (ok) globalKey = key;
  return ok;
}

// Files the window may point at by path: anything in the clips folder, and verticals wherever that folder was when they were made.
const ours = (f) => path.isAbsolute(String(f)) && (path.resolve(f).startsWith(path.resolve(core.settings.clipsDir) + path.sep) || !!core.isVertical?.(path.resolve(f)) || !!core.library.db.prepare("SELECT 1 FROM clips WHERE source = 'file' AND file = ?").get(path.resolve(f)));

const show = (file) => {
  if (!fs.existsSync(file)) throw new Error('That file isn\'t there anymore. It was moved, renamed or deleted outside the app.');
  shell.showItemInFolder(file);
};

const shellApi = {
  updateState: () => updater.state(),
  updateCheck: () => updater.check(),
  updateGet: () => updater.get(),
  globalClip: (key) => {
    if (!setGlobalKey(key)) { setGlobalKey(core.settings.globalClip); throw new Error('Another program already uses that key. Pick a different one.'); }
    core.settings.globalClip = key; core.save();
  },
  // Says so in the corner of the screen when the app itself isn't in front.
  tellOutside: (title, body) => { if (core.settings.notifyClips && !win.isFocused() && Notification.isSupported()) new Notification({ title: String(title), body: String(body || ''), silent: true }).show(); },
  signIn,
  signOut: async () => { await session.fromPartition(TWITCH).clearStorageData(); core.account.signedOut(); },
  reveal: (id) => { const c = core.library.get(id); if (c) show(c.file); },
  revealFile: (file) => { if (ours(file)) show(path.resolve(file)); },
  // Opens the app's folder, or one streamer's: { channel?, kind? } as in saves.js.
  openFolder: async (where) => { const bad = await shell.openPath(saves.openable(core, where || {})); if (bad) throw new Error(bad); },
  // CapCut has no link that opens a local project, so this stops at bringing CapCut up with the new project listed.
  sendToCapCut: async (ids) => {
    if (process.platform !== 'darwin') throw new Error('Sending to CapCut only works on a Mac for now.');
    if (!app.getApplicationNameForProtocol('capcut://')) throw new Error("CapCut isn't installed on this computer.");
    const clips = ids.map((id) => core.library.get(id) || core.vertical?.(id)).filter(Boolean), thumb = path.join(core.thumbDir, `${clips[0]?.id}.jpg`);
    const { name } = await capcut.createProject(clips, { cover: fs.existsSync(thumb) ? thumb : undefined });
    await promisify(execFile)('/usr/bin/open', ['-b', 'com.lemon.lvoverseas']);
    return name;
  },
  openClipsFolder: () => shellApi.openFolder(),
  editPickMusic: async () => {
    const r = await dialog.showOpenDialog(win, { properties: ['openFile'], title: 'Pick a song', filters: [{ name: 'Sound', extensions: ['mp3', 'm4a', 'wav', 'aac', 'ogg', 'flac'] }] });
    if (r.canceled) return null;
    core.musicPicked(r.filePaths[0]);
    return { file: r.filePaths[0], name: path.basename(r.filePaths[0]) };
  },
  // The person's own videos, for the Auto Clipper. They are used where they are.
  importPick: async () => {
    const r = await dialog.showOpenDialog(win, { properties: ['openFile', 'multiSelections'], title: 'Choose videos', buttonLabel: 'Choose', filters: [{ name: 'Videos', extensions: ['mp4', 'mov', 'mkv', 'webm', 'm4v', 'avi', 'ts', 'mts', 'm2ts', 'flv', 'wmv', 'mpg', 'mpeg', '3gp', 'ogv'] }, { name: 'All files', extensions: ['*'] }] });
    return r.canceled ? { clips: [], bad: [] } : core.api.clipImport(r.filePaths);
  },
  // Example clips for an Auto Clipper style. instead: the link one of them stands in for.
  stylePick: async (instead) => {
    const r = await dialog.showOpenDialog(win, { properties: ['openFile', ...(instead ? [] : ['multiSelections'])], title: 'Choose clips to learn from', buttonLabel: 'Choose', filters: [{ name: 'Videos', extensions: ['mp4', 'mov', 'mkv', 'webm', 'm4v', 'avi', 'ts', 'flv', 'wmv'] }] });
    if (!r.canceled) core.api.styleAddFiles(r.filePaths, instead);
  },
  brandPickLogo: async (id) => {
    const r = await dialog.showOpenDialog(win, { properties: ['openFile'], title: 'Pick your logo', filters: [{ name: 'PNG picture', extensions: ['png'] }] });
    return r.canceled ? null : core.brandLogo(id, r.filePaths[0]);
  },
  chooseClipsFolder: async () => {
    const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'], defaultPath: path.dirname(core.settings.clipsDir) });
    if (!r.canceled) { core.settings.clipsDir = saves.rootIn(r.filePaths[0]); core.save(); }
    return core.settings;
  },
  openExternal: (url) => { if (/^https:\/\//.test(url)) return shell.openExternal(url); },
  zoom: (f) => {
    const z = Math.min(1.5, Math.max(0.7, Number(f) || 1));
    win.webContents.setZoomFactor(z);
    // The window's own buttons don't grow with the page, so keep them in the middle of the 44 px bar.
    if (process.platform === 'darwin') win.setWindowButtonPosition({ x: 16, y: Math.round((44 * z - 14) / 2) });
  },
  copy: (text) => clipboard.writeText(String(text)),
  fullscreen: (on) => win.setFullScreen(on),
};

app.whenReady().then(async () => {
  // Before anything opens the database. If it can't be done, everything stays as it was and it is tried again next time.
  try { splitDrafts(app.getPath('userData')); } catch (e) { console.error('moving drafts', e); }
  core = new Core({ dataDir: app.getPath('userData'), clipsDir: videosIn(app.getPath('videos')), trash: (f) => shell.trashItem(f),
    // Kick turns away plain Node requests, so ask the way the window's own browser does. Never with cookies or a sign-in.
    kickFetch: (url, o) => net.fetch(url, { ...o, credentials: 'omit' }),
    // For the ChatGPT sign-in: kept with the computer's own key store, and done in the user's usual browser.
    keys: { canSeal: () => safeStorage.isEncryptionAvailable(), seal: (s) => safeStorage.encryptString(s), open: (b) => safeStorage.decryptString(b), browser: (url) => shell.openExternal(url), openFile: (f) => shell.openPath(f) } });
  core.setToken(await readToken());
  await core.start();
  setGlobalKey(core.settings.globalClip);
  updater = updates({ app, shell, on: () => core.settings.autoUpdate, send: (m) => { if (win && !win.isDestroyed()) win.webContents.send('event', m); } });

  win = new BrowserWindow({
    width: 1480, height: 900, minWidth: 1100, minHeight: 700, backgroundColor: '#161618', title: 'Harvest',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default', trafficLightPosition: { x: 16, y: 17 },
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, webviewTag: true, backgroundThrottling: false },
  });

  // The only embedded page allowed is Twitch's own chat popout.
  win.webContents.on('will-attach-webview', (e, prefs, params) => {
    delete prefs.preload;
    prefs.nodeIntegration = false; prefs.contextIsolation = true;
    if (!/^https:\/\/www\.twitch\.tv\/popout\/[a-z0-9_]+\/chat/.test(params.src) || params.partition !== TWITCH || !core.account.on) e.preventDefault();
  });
  app.on('web-contents-created', (_e, c) => c.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());

  core.on('event', (m) => {
    if (!win.isDestroyed()) win.webContents.send('event', m);
    if (pop && !pop.isDestroyed()) pop.webContents.send('event', m);
    if (m.type === 'alert' && Notification.isSupported() && !win.isFocused()) {
      const n = new Notification({ title: m.data.title, body: m.data.body });
      n.on('click', () => { win.show(); win.webContents.send('event', { type: 'open', data: m.data.route }); });
      n.show();
    }
    if (m.type === 'download' && m.data.state === 'done' && core.settings.notifyDownloads && !win.isFocused() && Notification.isSupported()) {
      const n = new Notification({ title: 'Download finished', body: m.data.title });
      n.on('click', () => { win.show(); win.webContents.send('event', { type: 'open', data: { view: 'downloads' } }); });
      n.show();
    }
    if (m.type === 'went-live' && Notification.isSupported()) {
      const n = new Notification({ title: `${m.data.name} is live`, body: m.data.live.title });
      n.on('click', () => { win.show(); win.webContents.send('event', { type: 'go', data: m.data.login }); });
      n.show();
    }
  });

  core.follow = follow; core.glance = glance; core.see = see;
  editor = new ClipEditor({ core, window: () => win });
  Object.assign(shellApi, editor.api(), editorHomeApi(editor));
  const mine = (e) => e.senderFrame === win.webContents.mainFrame || (!!pop && !pop.isDestroyed() && e.senderFrame === pop.webContents.mainFrame);
  ipcMain.handle('call', async (e, name, args) => {
    if (!mine(e)) return { error: 'Not allowed.' };
    const fn = Object.hasOwn(shellApi, name) ? shellApi[name] : Object.hasOwn(core.api, name) ? core.api[name] : null;
    if (!fn) return { error: `Unknown call: ${name}` };
    try { return { value: await fn(...args) }; } catch (err) { console.error(name, err); return { error: err.message }; }
  });
  ipcMain.on('drag', (e, ids) => {
    if (!mine(e)) return;
    const files = require('./imports').dragFiles(core, ids, ours);
    if (!files.length) return;
    const thumb = nativeImage.createFromPath(path.join(core.thumbDir, `${ids[0]}.jpg`));
    e.sender.startDrag({ files, file: files[0], icon: thumb.isEmpty() ? nativeImage.createEmpty() : thumb.resize({ width: 120 }) });
  });

  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(process.platform === 'darwin' ? [{ role: 'appMenu' }] : []),
    { role: 'editMenu' },
    { label: 'View', submenu: [{ role: 'togglefullscreen' }, { role: 'toggleDevTools' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'resetZoom' }] },
    { role: 'windowMenu' },
  ]));
  for (const [e, on] of [['enter-full-screen', true], ['leave-full-screen', false]]) win.on(e, () => win.webContents.send('event', { type: 'fullscreen', data: on }));
  win.on('closed', () => app.quit());
  win.loadFile(path.join(__dirname, '../../dist/index.html'));
});

let editor;
app.on('second-instance', () => { if (win) { win.show(); win.focus(); } });
app.on('window-all-closed', () => app.quit());
let stopping = false;
app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('before-quit', (e) => {
  if (stopping || !core) return;
  e.preventDefault(); stopping = true; editor?.stop();
  Promise.race([core.stop(), new Promise((r) => setTimeout(r, 4000))]).finally(() => app.quit());
});
