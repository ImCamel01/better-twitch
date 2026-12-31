const { contextBridge, ipcRenderer, webUtils } = require('electron');
const listeners = new Set();
ipcRenderer.on('event', (_e, m) => listeners.forEach((fn) => fn(m)));
contextBridge.exposeInMainWorld('app', {
  call: async (name, ...args) => {
    const r = await ipcRenderer.invoke('call', name, args);
    if (r.error) throw new Error(r.error);
    return r.value;
  },
  on: (fn) => { const h = (m) => fn(m); listeners.add(h); return () => { listeners.delete(h); }; },
  drag: (ids) => ipcRenderer.send('drag', ids),
  // Where a dropped file is on this computer. Empty for something that isn't a file here.
  pathOf: (file) => { try { return webUtils.getPathForFile(file); } catch { return ''; } },
  platform: process.platform,
});
