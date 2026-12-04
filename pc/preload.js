const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('mando', {
  status: () => ipcRenderer.invoke('status'),
  extDir: () => ipcRenderer.invoke('extDir'),
  reloadExt: () => ipcRenderer.invoke('reloadExt'),
  checkUpdates: () => ipcRenderer.invoke('checkUpdates'),
  openRelease: (u) => ipcRenderer.invoke('openRelease', u),
  openExtDir: () => ipcRenderer.invoke('openExtDir'),
  copy: (t) => ipcRenderer.invoke('copy', t),
  revoke: (id) => ipcRenderer.invoke('revoke', id),
  cancelPair: (id) => ipcRenderer.invoke('cancelPair', id),
  closePair: () => ipcRenderer.invoke('closePair'),
  getSettings: () => ipcRenderer.invoke('getSettings'),
  setAutostart: (on) => ipcRenderer.invoke('setAutostart', on),
  setName: (n) => ipcRenderer.invoke('setName', n),
  setNavegador: (n) => ipcRenderer.invoke('setNavegador', n),
  on: (channel, cb) => {
    const ok = ['status', 'paired', 'fatal'];
    if (!ok.includes(channel)) return;
    ipcRenderer.on(channel, (_e, data) => cb(data));
  },
});
