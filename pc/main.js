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

// ---------- Actualizaciones: consulta la última versión publicada en GitHub ----------
const REPO = 'D13G0ARJ/mando';
function checkUpdates() {
  return new Promise((resolve) => {
    const req = require('https').get(`https://api.github.com/repos/${REPO}/releases/latest`, {
      headers: { 'User-Agent': 'Mando-app', Accept: 'application/vnd.github+json' }, timeout: 15000,
    }, (res) => {
      let body = '';
      res.on('data', (d) => { body += d; if (body.length > 2e6) req.destroy(); });
      res.on('end', () => {
        try {
          const r = JSON.parse(body);
          const latest = String(r.tag_name || '').replace(/^v/, '');
          if (!/^\d+\.\d+\.\d+$/.test(latest)) return resolve(null);
          const asset = (n) => `https://github.com/${REPO}/releases/download/v${latest}/${n}`;
          const u = { latest, page: `https://github.com/${REPO}/releases/tag/v${latest}`, exe: asset('Mando-Setup.exe'), apk: asset('Mando.apk'), zip: asset('Mando-Extension.zip'), checked: Date.now() };
          if (server) server.setUpdate(u);
          resolve(u);
        } catch { resolve(null); }
      });
    });
    req.on('error', () => resolve(null));
    req.on('timeout', () => req.destroy());
  });
}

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

// ---------- Pantalla del teléfono en la TV ----------
// Se muestra a pantalla completa en el monitor donde está el navegador (normalmente, la TV).
let espejoWin = null, espejoInfo = null;
async function abrirEspejo(info) {
  espejoInfo = info;
  if (espejoWin && !espejoWin.isDestroyed()) { espejoWin.webContents.send('espejo-inicio', info); return; }
  const b = await server.ventanaNavegador();
  let d = screen.getPrimaryDisplay();
  if (b && b.width) d = screen.getDisplayNearestPoint({ x: Math.round(b.left + b.width / 2), y: Math.round(b.top + b.height / 2) });
  espejoWin = new BrowserWindow({
    x: d.bounds.x, y: d.bounds.y, width: d.bounds.width, height: d.bounds.height,
    frame: false, show: false, backgroundColor: '#000000', title: 'Mando · pantalla del teléfono',
    icon: path.join(ASSETS, 'icon.png'), autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'espejo-preload.js'), sandbox: true, autoplayPolicy: 'no-user-gesture-required', backgroundThrottling: false },
  });
  espejoWin.setAlwaysOnTop(true, 'screen-saver');
  espejoWin.loadFile(path.join(__dirname, 'renderer', 'espejo.html'));
  espejoWin.webContents.once('did-finish-load', () => { if (espejoWin) espejoWin.webContents.send('espejo-inicio', espejoInfo); });
  espejoWin.once('ready-to-show', () => { if (!espejoWin) return; espejoWin.setFullScreen(true); espejoWin.show(); espejoWin.focus(); });
  espejoWin.on('closed', () => { espejoWin = null; server.espejoCortar(); });
}
const aEspejo = (canal, dato) => { if (espejoWin && !espejoWin.isDestroyed()) espejoWin.webContents.send(canal, dato); };

// ---------- Modo fiesta: tarjeta con el QR en una esquina de la TV ----------
// No recibe clics ni el foco: queda encima del video sin molestar.
let fiestaWin = null, fiestaDato = null;
async function mostrarFiesta(e) {
  fiestaDato = e;
  if (!e || !e.activa) { if (fiestaWin && !fiestaWin.isDestroyed()) fiestaWin.close(); return; }
  if (fiestaWin && !fiestaWin.isDestroyed()) { fiestaWin.webContents.send('fiesta', e); return; }
  const b = await server.ventanaNavegador();
  let d = screen.getPrimaryDisplay();
  if (b && b.width) d = screen.getDisplayNearestPoint({ x: Math.round(b.left + b.width / 2), y: Math.round(b.top + b.height / 2) });
  const w = 400, h = 660, margen = 36;
  fiestaWin = new BrowserWindow({
    x: d.bounds.x + d.bounds.width - w - margen, y: d.bounds.y + d.bounds.height - h - margen, width: w, height: h,
    frame: false, transparent: true, resizable: false, movable: false, focusable: false, skipTaskbar: true, show: false,
    hasShadow: false, title: 'Mando · fiesta',
    webPreferences: { preload: path.join(__dirname, 'fiesta-preload.js'), sandbox: true, backgroundThrottling: false },
  });
  fiestaWin.setAlwaysOnTop(true, 'screen-saver');
  fiestaWin.setIgnoreMouseEvents(true);
  fiestaWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  fiestaWin.loadFile(path.join(__dirname, 'renderer', 'fiesta-tv.html'));
  fiestaWin.webContents.once('did-finish-load', () => { if (fiestaWin && fiestaDato) fiestaWin.webContents.send('fiesta', fiestaDato); });
  fiestaWin.once('ready-to-show', () => { if (fiestaWin) fiestaWin.showInactive(); });
  fiestaWin.on('closed', () => { fiestaWin = null; });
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

// Abre una dirección en el navegador donde está la extensión (no en el predeterminado de Windows),
// para que el teléfono pueda controlar lo que se abra aunque ese navegador estuviera cerrado.
const NAVEGADORES = {
  Brave: ['BraveSoftware/Brave-Browser/Application/brave.exe'],
  Chrome: ['Google/Chrome/Application/chrome.exe'],
  Edge: ['Microsoft/Edge/Application/msedge.exe'],
  Opera: ['Programs/Opera/opera.exe', 'Opera/opera.exe', 'Programs/Opera GX/opera.exe'],
  'Opera GX': ['Programs/Opera GX/opera.exe'],
  Vivaldi: ['Vivaldi/Application/vivaldi.exe'],
};
const navegadoresInstalados = () => Object.keys(NAVEGADORES).filter((n) => rutaNavegador(n));
// 'auto' = el navegador donde está conectada la extensión (o el último que se conectó).
const navegadorAuto = () => server?.extInfo?.browser || store?.setting('browser') || 'Brave';
function rutaNavegador(nombre) {
  const fs = require('fs');
  const bases = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].filter(Boolean);
  for (const rel of NAVEGADORES[nombre] || []) {
    for (const b of bases) { const p = path.join(b, rel); if (fs.existsSync(p)) return p; }
  }
  return null;
}
function abrirEnNavegador(url) {
  const elegido = store?.setting('navegador');
  const nombre = elegido && elegido !== 'auto' ? elegido : navegadorAuto();
  const exe = rutaNavegador(nombre);
  if (!exe) return shell.openExternal(url);
  try {
    require('child_process').spawn(exe, [url], { detached: true, stdio: 'ignore', windowsHide: false }).unref();
  } catch { shell.openExternal(url); }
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
    openExternal: abrirEnNavegador,
    captureScreen,
    appVersion: app.getVersion(),
  });
  server.on('status', (s) => { send('status', s); updateTray(); });
  server.on('pair-request', (req) => showPairWindow(req));
  // Desde el teléfono: muestra la ventana (con el aviso y los pasos) y abre la descarga del instalador.
  server.on('show-update', (u) => {
    createWindow();
    if (u && u.exe) shell.openExternal(u.exe);
  });
  server.on('paired', () => { if (pairWin) pairWin.webContents.send('paired'); });
  server.on('espejo-inicio', (info) => { abrirEspejo(info).catch((e) => console.error(e)); });
  server.on('espejo-datos', (buf) => aEspejo('espejo-datos', buf));
  server.on('espejo-tam', (t) => aEspejo('espejo-tam', t));
  server.on('fiesta', (e) => { mostrarFiesta(e).catch((err) => console.error(err)); });
  server.on('espejo-fin', () => { if (espejoWin && !espejoWin.isDestroyed()) espejoWin.close(); });
  ipcMain.on('espejo-clave', () => server.espejoEnviar({ t: 'clave' }));
  ipcMain.on('espejo-cerrar', () => { if (espejoWin && !espejoWin.isDestroyed()) espejoWin.close(); });
  server.on('error', (e) => {
    console.error(e);
    if (e.code === 'EADDRINUSE') send('fatal', 'El puerto 8787 está ocupado. ¿Hay otra copia de Mando abierta?');
  });
  server.start();
  checkUpdates();
  setInterval(checkUpdates, 6 * 3600 * 1000);

  ipcMain.handle('status', () => server.status());
  ipcMain.handle('extDir', () => EXT_DIR);
  ipcMain.handle('reloadExt', () => server.reloadExtension());
  ipcMain.handle('checkUpdates', () => checkUpdates());
  // Solo se abren las descargas y la página de este proyecto.
  ipcMain.handle('openRelease', (_e, url) => { if (/^https:\/\/github\.com\/D13G0ARJ\/mando\//.test(String(url))) shell.openExternal(String(url)); });
  ipcMain.handle('openExtDir', () => shell.openPath(EXT_DIR));
  ipcMain.handle('copy', (_e, text) => require('electron').clipboard.writeText(String(text)));
  ipcMain.handle('revoke', (_e, id) => server.revoke(id));
  ipcMain.handle('cancelPair', (_e, id) => { server.cancelPairing(id); if (pairWin) pairWin.close(); });
  ipcMain.handle('closePair', () => { if (pairWin) pairWin.close(); });
  ipcMain.handle('setNavegador', (_e, n) => { n = String(n); if (n === 'auto' || NAVEGADORES[n]) store.setting('navegador', n); });
  ipcMain.handle('getSettings', () => ({ navegador: store.setting('navegador') || 'auto', navegadores: navegadoresInstalados(), navegadorAuto: navegadorAuto(), autostart: !!store.setting('autostart'), name: server.name, version: app.getVersion(), packaged: app.isPackaged }));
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
