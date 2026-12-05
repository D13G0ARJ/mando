// Puente de la ventana que muestra la pantalla del teléfono.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('espejo', {
  on: (canal, cb) => {
    if (!['espejo-inicio', 'espejo-datos', 'espejo-tam'].includes(canal)) return;
    ipcRenderer.on(canal, (_e, d) => cb(d));
  },
  clave: () => ipcRenderer.send('espejo-clave'),
  cerrar: () => ipcRenderer.send('espejo-cerrar'),
});
