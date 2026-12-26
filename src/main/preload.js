const { contextBridge, ipcRenderer } = require('electron');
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
  platform: process.platform,
});
