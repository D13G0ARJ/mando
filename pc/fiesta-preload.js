'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('fiesta', {
  on: (cb) => ipcRenderer.on('fiesta', (_e, dato) => cb(dato)),
});
