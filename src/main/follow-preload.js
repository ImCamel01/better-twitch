const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('looker', { on: (fn) => ipcRenderer.on('look', (_e, m) => fn(m)), send: (r) => ipcRenderer.send('found', r) });
