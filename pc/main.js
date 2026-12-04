'use strict';
const { app, BrowserWindow, Tray, Menu, ipcMain, shell, nativeImage, screen, desktopCapturer } = require('electron');
const path = require('path');
const os = require('os');
const Store = require('./src/store');
const { MandoServer } = require('./src/server');

if (!app.requestSingleInstanceLock()) { app.quit(); return; }
app.setAppUserModelId('io.github.d13g0arj.mando');

const ASSETS = path.join(__dirname, 'assets');
const EXT_DIR = app.isPackaged ? path.join(process.resourcesPath, 'extension') : path.join(__dirname, '..', 'extension');
const startHidden = process.argv.includes('--hidden');

let store, server, tray, win = null, pairWin = null, quitting = false;

function prettyName() {
  const h = os.hostname();
  return h.charAt(0).toUpperCase() + h.slice(1).toLowerCase();
}

function createWindow() {
  if (win) { win.show(); win.focus(); return; }
  win = new BrowserWindow({
    width: 940, height: 640, minWidth: 820, minHeight: 560,
    show: false, backgroundColor: '#0E0F13', title: 'Mando',
    icon: path.join(ASSETS, 'icon.png'),
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#0E0F13', symbolColor: '#9A9CA8', height: 40 },
    webPreferences: { preload: path.join(__dirname, 'preload.js'), sandbox: true },
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.once('ready-to-show', () => win.show());
  win.on('close', (e) => { if (!quitting) { e.preventDefault(); win.hide(); } });
  win.on('closed', () => { win = null; });
}

function showPairWindow(req) {
  if (pairWin) pairWin.close();
  const d = screen.getPrimaryDisplay().workArea;
  const w = 720, h = 420;
  pairWin = new BrowserWindow({
    width: w, height: h, x: Math.round(d.x + (d.width - w) / 2), y: Math.round(d.y + (d.height - h) / 2),
    frame: false, transparent: true, resizable: false, alwaysOnTop: true, skipTaskbar: true, show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), sandbox: true },
  });
  pairWin.setAlwaysOnTop(true, 'screen-saver');
  pairWin.loadFile(path.join(__dirname, 'renderer', 'pair.html'), { query: { id: req.id, code: req.code, device: req.device, expires: String(req.expires) } });
  pairWin.once('ready-to-show', () => pairWin.showInactive());
  pairWin.on('closed', () => { pairWin = null; });
}

// Miniatura de la pantalla principal para la vista previa del touchpad.
async function captureScreen() {
  const primary = screen.getPrimaryDisplay();
  const w = 640, h = Math.round(640 * primary.size.height / primary.size.width);
  const list = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: w, height: h } });
  const src = list.find((x) => String(x.display_id) === String(primary.id)) || list[0];
  if (!src || src.thumbnail.isEmpty()) return null;
  return 'data:image/jpeg;base64,' + src.thumbnail.toJPEG(55).toString('base64');
}

function buildTray() {
  tray = new Tray(nativeImage.createFromPath(path.join(ASSETS, 'tray.png')));
  tray.setToolTip('Mando');
  tray.on('click', createWindow);
  updateTray();
}
function updateTray() {
  if (!tray) return;
  const s = server.status();
  const phones = s.phones.length ? `Teléfono: ${s.phones.join(', ')}` : 'Ningún teléfono conectado';
  tray.setToolTip(`Mando — ${phones}`);
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Mando', enabled: false },
    { label: phones, enabled: false },
    { label: s.extension ? 'Extensión conectada' : 'Extensión sin conectar', enabled: false },
    { type: 'separator' },
    { label: 'Abrir Mando', click: createWindow },
    { label: 'Salir', click: () => { quitting = true; app.quit(); } },
  ]));
}

function send(channel, data) {
  for (const w of [win, pairWin]) if (w && !w.isDestroyed()) w.webContents.send(channel, data);
}

app.whenReady().then(() => {
  store = new Store(app.getPath('userData'));
  if (store.setting('autostart') === undefined) {
    store.setting('autostart', true);
    if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: true, args: ['--hidden'] });
  }
  server = new MandoServer(store, {
    name: store.setting('name') || prettyName(),
    openExternal: (u) => shell.openExternal(u),
    captureScreen,
  });
  server.on('status', (s) => { send('status', s); updateTray(); });
  server.on('pair-request', (req) => showPairWindow(req));
  server.on('paired', () => { if (pairWin) pairWin.webContents.send('paired'); });
  server.on('error', (e) => {
    console.error(e);
    if (e.code === 'EADDRINUSE') send('fatal', 'El puerto 8787 está ocupado. ¿Hay otra copia de Mando abierta?');
  });
  server.start();

  ipcMain.handle('status', () => server.status());
  ipcMain.handle('extDir', () => EXT_DIR);
  ipcMain.handle('openExtDir', () => shell.openPath(EXT_DIR));
  ipcMain.handle('copy', (_e, text) => require('electron').clipboard.writeText(String(text)));
  ipcMain.handle('revoke', (_e, id) => server.revoke(id));
  ipcMain.handle('cancelPair', (_e, id) => { server.cancelPairing(id); if (pairWin) pairWin.close(); });
  ipcMain.handle('closePair', () => { if (pairWin) pairWin.close(); });
  ipcMain.handle('getSettings', () => ({ autostart: !!store.setting('autostart'), name: server.name, version: app.getVersion(), packaged: app.isPackaged }));
  ipcMain.handle('setAutostart', (_e, on) => {
    store.setting('autostart', !!on);
    app.setLoginItemSettings({ openAtLogin: !!on, args: ['--hidden'] });
    return !!on;
  });
  ipcMain.handle('setName', (_e, name) => {
    name = String(name || '').trim().slice(0, 32) || prettyName();
    store.setting('name', name);
    server.name = name;
    server.changed();
    return name;
  });

  buildTray();
  if (!startHidden) createWindow();
});

app.on('second-instance', createWindow);
app.on('before-quit', () => { quitting = true; if (server) server.stop(); });
app.on('window-all-closed', () => { /* sigue en la bandeja */ });
