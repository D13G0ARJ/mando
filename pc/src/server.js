'use strict';
// Servidor local: HTTP (emparejar) + WebSocket (teléfono y extensión) + UDP (descubrimiento en la red).

const http = require('http');
const dgram = require('dgram');
const os = require('os');
const crypto = require('crypto');
const { EventEmitter } = require('events');
const { WebSocketServer } = require('ws');
const win = require('./win');
const yt = require('./youtube');
const Queue = require('./queue');

const PORT = 8787;
const DISCOVERY_PORT = 8788;
const VERSION = 2;
const VIRTUAL = /vEthernet|VirtualBox|VMware|ExpressVPN|WSL|Loopback|Tailscale|ZeroTier|Hamachi|Radmin/i;

function lanInterfaces() {
  const out = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    if (VIRTUAL.test(name)) continue;
    for (const a of list || []) {
      if (a.family === 'IPv4' && !a.internal) out.push({ name, address: a.address, mac: a.mac, netmask: a.netmask });
    }
  }
  return out;
}
const lanAddresses = () => lanInterfaces().map((i) => i.address);

// Compara "1.4.2" con "1.5.0": negativo si a es más vieja.
function cmpVersion(a, b) {
  const pa = String(a || '0').replace(/^v/, '').split('.').map((x) => parseInt(x, 10) || 0);
  const pb = String(b || '0').replace(/^v/, '').split('.').map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  return 0;
}

function broadcastAddr(i) {
  const ip = i.address.split('.').map(Number), m = i.netmask.split('.').map(Number);
  return ip.map((b, k) => (b | (~m[k] & 255))).join('.');
}

function isLoopback(addr) { return addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1'; }

const DEFAULT_SETTINGS = { appVolume: true, autoSkip: false, sponsorBlock: true, sbCategories: ['sponsor', 'selfpromo', 'interaction', 'intro', 'outro'] };

class MandoServer extends EventEmitter {
  constructor(store, opts = {}) {
    super();
    this.store = store;
    this.name = opts.name || os.hostname();
    this.openExternal = opts.openExternal || (() => {});
    this.captureScreen = opts.captureScreen || null;
    this.appVersion = opts.appVersion || null;
    this.phones = new Set();
    this.ext = null;
    this.extInfo = null;      // { version, browser } que informa la extensión
    this.extReloadAt = 0;     // cuándo se le pidió recargarse (para saber si siguió vieja)
    this.update = null;       // { latest, page, exe, apk, zip } desde GitHub
    this.nowPlaying = null;
    this.pending = new Map(); // requestId -> { code, device, deviceId, tries, expires }
    this.timer = null; // { action, at, handle } | { action, atEnd: true }
    this.lastVolume = null;
    this.libRequests = new Map(); // id -> { ws, phoneId, t }
    this.queue = new Queue(store, () => this.broadcast({ t: 'queue', ...this.queue.state() }));
    this.screenWatchers = new Set();
    this.screenBusy = false;
  }

  get settings() { return { ...DEFAULT_SETTINGS, ...(this.store.setting('playback') || {}) }; }

  // ---------- Arranque ----------
  start() {
    this.http = http.createServer((req, res) => this.onHttp(req, res));
    this.wssPhone = new WebSocketServer({ noServer: true, perMessageDeflate: false, maxPayload: 1 << 20 });
    this.wssExt = new WebSocketServer({ noServer: true, perMessageDeflate: false, maxPayload: 8 << 20 });
    this.wssEspejo = new WebSocketServer({ noServer: true, perMessageDeflate: false, maxPayload: 16 << 20 });
    this.espejo = null;       // WebSocket del teléfono que transmite su pantalla
    this.ventanaPend = null;  // resolver de la pregunta a la extensión por su ventana
    this.http.on('upgrade', (req, socket, head) => this.onUpgrade(req, socket, head));
    this.http.on('error', (e) => this.emit('error', e));
    this.http.listen(PORT, '0.0.0.0');

    this.udp = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    this.udp.on('message', (msg, rinfo) => {
      if (msg.toString() !== 'MANDO?') return;
      const reply = Buffer.from(JSON.stringify({ mando: VERSION, name: this.name, id: this.store.pcId, port: PORT }));
      this.udp.send(reply, rinfo.port, rinfo.address);
    });
    this.udp.on('error', (e) => this.emit('error', e));
    this.udp.bind(DISCOVERY_PORT);

    this.volTimer = setInterval(() => this.pollVolume(), 1500);
    this.screenTimer = setInterval(() => this.pushScreen(), 900);
    this.pingTimer = setInterval(() => {
      for (const ws of [...this.phones, this.ext].filter(Boolean)) {
        if (ws.isAlive === false) { ws.terminate(); continue; }
        ws.isAlive = false;
        try { ws.ping(); } catch {}
      }
    }, 15000);
  }

  stop() {
    clearInterval(this.volTimer); clearInterval(this.pingTimer); clearInterval(this.screenTimer);
    try { this.http.close(); this.udp.close(); } catch {}
  }

  status() {
    return {
      name: this.name,
      addresses: lanAddresses(),
      port: PORT,
      phones: [...new Set([...this.phones].map((ws) => ws.device.name))],
      extension: !!this.ext,
      versions: this.versions(),
      nowPlaying: this.nowPlaying,
      devices: this.store.devices.map(({ token, ...d }) => d),
      pending: [...this.pending.entries()].map(([id, p]) => ({ id, code: p.code, device: p.device, expires: p.expires })),
      timer: this.timerState(),
      queue: this.queue.items.length,
    };
  }
  changed() { this.emit('status', this.status()); }

  // Versiones de las tres piezas y la última publicada, para avisar qué hay que actualizar.
  versions() {
    return {
      pc: this.appVersion || null,
      ext: this.ext ? (this.extInfo?.version || '0') : null, // '0' = extensión antigua que no informa su versión
      browser: this.extInfo?.browser || null,
      extReloadFailed: !!(this.extReloadAt && this.ext && this.extInfo && cmpVersion(this.extInfo.version, this.appVersion) < 0 && Date.now() - this.extReloadAt < 600000),
      update: this.update,
    };
  }
  setUpdate(u) {
    this.update = u;
    this.broadcast({ t: 'versions', ...this.versions() });
    this.changed();
  }
  reloadExtension() {
    this.extReloadAt = Date.now();
    return this.toExt({ t: 'ext.reload' });
  }

  // Datos que el teléfono necesita para encender el PC con Wake-on-LAN.
  wakeInfo() {
    return lanInterfaces().filter((i) => i.mac && i.mac !== '00:00:00:00:00:00')
      .map((i) => ({ mac: i.mac, broadcast: broadcastAddr(i), address: i.address }));
  }

  // ---------- HTTP: hola y emparejamiento ----------
  onHttp(req, res) {
    const send = (code, obj) => {
      res.writeHead(code, { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type' });
      res.end(JSON.stringify(obj));
    };
    if (req.method === 'OPTIONS') return send(204, {});
    const url = new URL(req.url, 'http://x');
    if (req.method === 'GET' && url.pathname === '/api/hello') {
      return send(200, { mando: VERSION, name: this.name, id: this.store.pcId, port: PORT });
    }
    if (req.method === 'POST' && (url.pathname === '/api/pair' || url.pathname === '/api/pair/confirm')) {
      let body = '';
      req.on('data', (c) => { body += c; if (body.length > 4096) req.destroy(); });
      req.on('end', () => {
        let data = {};
        try { data = JSON.parse(body || '{}'); } catch { return send(400, { error: 'json' }); }
        if (url.pathname === '/api/pair') return send(200, this.startPairing(data));
        const r = this.confirmPairing(data);
        return send(r.error ? 403 : 200, r);
      });
      return;
    }
    send(404, { error: 'not found' });
  }

  startPairing({ device, deviceId }) {
    for (const [id, p] of this.pending) if (p.deviceId === deviceId) this.pending.delete(id);
    const id = crypto.randomUUID();
    const code = String(crypto.randomInt(0, 10000)).padStart(4, '0');
    const p = { code, device: String(device || 'Teléfono').slice(0, 40), deviceId: String(deviceId || id), tries: 0, expires: Date.now() + 120000 };
    this.pending.set(id, p);
    setTimeout(() => { if (this.pending.delete(id)) this.changed(); }, 120000);
    this.emit('pair-request', { id, ...p });
    this.changed();
    return { requestId: id, name: this.name, id: this.store.pcId };
  }

  confirmPairing({ requestId, code }) {
    const p = this.pending.get(requestId);
    if (!p || p.expires < Date.now()) return { error: 'expired' };
    if (String(code) !== p.code) {
      p.tries++;
      if (p.tries >= 5) { this.pending.delete(requestId); this.changed(); return { error: 'expired' }; }
      return { error: 'wrong', left: 5 - p.tries };
    }
    this.pending.delete(requestId);
    const dev = this.store.addDevice(p.device, p.deviceId);
    this.emit('paired', dev);
    this.changed();
    return { token: dev.token, name: this.name, id: this.store.pcId };
  }

  cancelPairing(id) { if (this.pending.delete(id)) this.changed(); }

  revoke(id) {
    this.store.removeDevice(id);
    for (const ws of this.phones) if (ws.device.id === id) ws.close(4001, 'revoked');
    this.changed();
  }

  // ---------- WebSocket ----------
  onUpgrade(req, socket, head) {
    const url = new URL(req.url, 'http://x');
    const remote = req.socket.remoteAddress;
    if (url.pathname === '/ws/phone') {
      const dev = this.store.byToken(url.searchParams.get('token'));
      if (!dev) { socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n'); return socket.destroy(); }
      const kind = url.searchParams.get('kind') === 'service' ? 'service' : 'app';
      this.wssPhone.handleUpgrade(req, socket, head, (ws) => this.onPhone(ws, dev, kind));
      return;
    }
    if (url.pathname === '/ws/espejo') {
      const dev = this.store.byToken(url.searchParams.get('token'));
      if (!dev) { socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n'); return socket.destroy(); }
      this.wssEspejo.handleUpgrade(req, socket, head, (ws) => this.onEspejo(ws, dev));
      return;
    }
    if (url.pathname === '/ws/ext') {
      const origin = req.headers.origin || '';
      // Solo la extensión instalada en este mismo PC, nunca una página web.
      if (!isLoopback(remote) || !/^(chrome|moz)-extension:\/\//.test(origin)) {
        socket.write('HTTP/1.1 403 Forbidden\r\n\r\n'); return socket.destroy();
      }
      this.wssExt.handleUpgrade(req, socket, head, (ws) => this.onExt(ws));
      return;
    }
    socket.destroy();
  }

  send(ws, obj) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj)); }
  broadcast(obj) { const s = JSON.stringify(obj); for (const ws of this.phones) if (ws.readyState === 1) ws.send(s); }

  onPhone(ws, dev, kind) {
    ws.device = dev;
    ws.kind = kind;
    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });
    this.phones.add(ws);
    this.store.touch(dev);
    this.send(ws, { t: 'hello', name: this.name, id: this.store.pcId, ext: !!this.ext, version: VERSION, wake: this.wakeInfo(), settings: this.settings });
    this.send(ws, { t: 'versions', ...this.versions() });
    this.send(ws, { t: 'np', np: this.nowPlaying });
    this.send(ws, { t: 'timer', timer: this.timerState() });
    this.send(ws, { t: 'queue', ...this.queue.state() });
    const v = this.volumeState();
    if (v) { this.lastVolKey = JSON.stringify(v); this.send(ws, { t: 'volume', ...v }); }
    ws.on('message', (raw) => {
      let m;
      try { m = JSON.parse(raw); } catch { return; }
      ws.isAlive = true;
      try { this.onPhoneMessage(ws, m); } catch (e) { this.emit('error', e); }
    });
    ws.on('close', () => { this.phones.delete(ws); this.screenWatchers.delete(ws); this.changed(); });
    this.changed();
  }

  onExt(ws) {
    if (this.ext) try { this.ext.close(); } catch {}
    this.ext = ws;
    this.extInfo = null;
    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });
    this.send(ws, { t: 'settings', settings: this.settings });
    ws.on('message', (raw) => {
      let m;
      try { m = JSON.parse(raw); } catch { return; }
      ws.isAlive = true;
      try { this.onExtMessage(m); } catch (e) { this.emit('error', e); }
    });
    ws.on('close', () => {
      if (this.ext === ws) { this.ext = null; this.extInfo = null; this.nowPlaying = null; this.broadcast({ t: 'np', np: null }); }
      this.broadcast({ t: 'ext', ext: false });
      this.broadcast({ t: 'versions', ...this.versions() });
      this.changed();
    });
    this.broadcast({ t: 'ext', ext: true });
    this.broadcast({ t: 'versions', ...this.versions() });
    this.changed();
  }

  // ---------- Pantalla del teléfono en la TV ----------
  onEspejo(ws, dev) {
    if (this.espejo) { try { this.espejo.close(1000, 'otro'); } catch {} }
    this.espejo = ws;
    ws.on('message', (data, isBinary) => {
      if (this.espejo !== ws) return;
      if (isBinary) { this.emit('espejo-datos', data); return; }
      let m; try { m = JSON.parse(String(data)); } catch { return; }
      if (m.t === 'hola') this.emit('espejo-inicio', { w: m.w, h: m.h, audio: !!m.audio, telefono: String(m.name || dev.name || 'Teléfono').slice(0, 40) });
      else if (m.t === 'tam') this.emit('espejo-tam', { w: m.w, h: m.h });
    });
    ws.on('close', () => { if (this.espejo === ws) { this.espejo = null; this.emit('espejo-fin'); } });
    ws.on('error', () => {});
  }

  espejoEnviar(obj) { if (this.espejo && this.espejo.readyState === 1) this.espejo.send(JSON.stringify(obj)); }
  espejoCortar() { if (this.espejo) { this.espejoEnviar({ t: 'fin' }); try { this.espejo.close(1000, 'fin'); } catch {} } }

  // Pregunta a la extensión dónde está la ventana del navegador (para mostrar el espejo en esa pantalla).
  ventanaNavegador(ms = 1200) {
    return new Promise((res) => {
      if (!this.toExt({ t: 'win.bounds' })) return res(null);
      const t = setTimeout(() => { this.ventanaPend = null; res(null); }, ms);
      this.ventanaPend = (b) => { clearTimeout(t); this.ventanaPend = null; res(b); };
    });
  }

  onExtMessage(m) {
    switch (m.t) {
      case 'win.bounds':
        if (this.ventanaPend) this.ventanaPend(m.bounds || null);
        return;
      case 'ext.hello':
        this.extInfo = { version: String(m.version || '0').slice(0, 20), browser: String(m.browser || '').slice(0, 20) || null };
        // Se recuerda el navegador de la extensión para abrir los videos ahí aunque esté cerrado.
        if (this.extInfo.browser && this.store.setting('browser') !== this.extInfo.browser) this.store.setting('browser', this.extInfo.browser);
        this.broadcast({ t: 'versions', ...this.versions() });
        this.changed();
        return;
      case 'np': {
        const prev = this.nowPlaying;
        this.nowPlaying = m.np || null;
        // Justo después de cambiar el volumen desde el teléfono, el video aún puede informar el valor anterior.
        if (this.nowPlaying && this.appVolHold && Date.now() < this.appVolHold.until && prev && prev.tabId === this.nowPlaying.tabId) {
          this.nowPlaying.volume = this.appVolHold.v;
        }
        this.broadcast({ t: 'np', np: this.nowPlaying });
        this.emit('np', this.nowPlaying);
        // Si lo que suena es el primero de la cola (se abrió a mano o desde otra app), sale de la cola.
        if (this.nowPlaying && (!prev || prev.url !== this.nowPlaying.url)) this.queue.markPlaying(this.nowPlaying.url);
        this.pushVolume();
        break;
      }
      case 'ended': return this.onEnded(m);
      case 'skipped': return this.broadcast({ t: 'toast', text: m.text });
      case 'lib.result': {
        const r = this.libRequests.get(m.id);
        if (!r) return;
        this.libRequests.delete(m.id);
        this.send(r.ws, {
          t: 'lib.result', id: r.phoneId, items: m.items || [], error: m.error || null, title: m.title || null,
          seasons: m.seasons || null, seasonId: m.seasonId || null, seriesId: m.seriesId || null,
        });
        return;
      }
    }
  }

  // El video actual terminó: primero el temporizador, luego la cola.
  onEnded(m = {}) {
    const t = this.timer;
    if (t && t.episodes > 1) {
      t.episodes--;
      this.broadcast({ t: 'timer', timer: this.timerState() });
      this.changed();
    } else if (t && (t.atEnd || t.episodes === 1)) {
      const action = this.timer.action;
      this.timer = null;
      this.broadcast({ t: 'timer', timer: null });
      this.toExt({ t: 'cmd', a: 'pause' });
      this.broadcast({ t: 'toast', text: action === 'sleep' ? 'Suspendiendo el PC…' : 'Apagando el PC…' });
      setTimeout(() => (action === 'sleep' ? win.sleep() : win.shutdown()), 2500);
      return;
    }
    const first = this.queue.items[0];
    // Crunchyroll ya pasó solo a ese episodio (reproducción automática): no se vuelve a abrir.
    if (first && m.to && Queue.normalize(m.to)?.key === first.key) {
      this.queue.shift();
      this.broadcast({ t: 'toast', text: 'Sigue: ' + first.title });
      return;
    }
    const next = this.queue.shift();
    if (next) {
      this.open(next.url);
      this.broadcast({ t: 'toast', text: 'Sigue: ' + next.title });
    }
  }

  // Maratón: el primero empieza ya y el resto va al principio de la cola, en orden.
  async marathon(list) {
    const its = (await Promise.all((Array.isArray(list) ? list : []).slice(0, 300).map((x) => this.queue.resolve(x)))).filter(Boolean);
    if (!its.length) return;
    const [first, ...rest] = its;
    if (rest.length) this.queue.prepend(rest);
    this.open(first.url);
    this.broadcast({ t: 'toast', text: rest.length ? `Maratón: ${its.length} episodios seguidos` : 'Reproduciendo' });
  }

  toExt(obj) {
    if (!this.ext || this.ext.readyState !== 1) return false;
    this.ext.send(JSON.stringify(obj));
    return true;
  }

  // ---------- Órdenes del teléfono ----------
  onPhoneMessage(ws, m) {
    switch (m.t) {
      case 'ping': return this.send(ws, { t: 'pong', id: m.id });
      case 'ext.reload': return this.reloadExtension();
      case 'pc.update': return this.emit('show-update', this.update);
      case 'move': return win.mouseMove(m.dx, m.dy);
      case 'click': return win.mouseClick(m.b, !!m.double);
      case 'button': return win.mouseButton(m.b, !!m.down);
      case 'scroll': return win.mouseScroll(m.dy || 0, m.dx || 0);
      case 'key': return win.keyTap(m.k, Array.isArray(m.mods) ? m.mods : []);
      case 'text': return win.typeText(String(m.s || '').slice(0, 500));
      case 'volume': {
        const app = this.appVolume();
        if (app) {
          // Volumen del reproductor (YouTube, Crunchyroll…), no el de Windows.
          let level = typeof m.level === 'number' ? m.level : m.step ? app.level + m.step : null;
          let muted = typeof m.muted === 'boolean' ? m.muted : null;
          if (level !== null) { level = Math.max(0, Math.min(100, Math.round(level))); if (level > 0 && muted === null) muted = false; }
          const nuevo = { level: level ?? app.level, muted: muted ?? app.muted };
          this.toExt({ t: 'cmd', a: 'vol', v: { ...(level !== null ? { level } : {}), ...(typeof m.muted === 'boolean' ? { muted: m.muted } : {}) } });
          this.nowPlaying.volume = nuevo;
          this.appVolHold = { v: nuevo, until: Date.now() + 1200 };
          this.pushVolume();
          return;
        }
        let v;
        if (typeof m.level === 'number') v = win.setVolume(m.level);
        else if (typeof m.muted === 'boolean') v = win.setMute(m.muted);
        else if (m.step) {
          const cur = win.getVolume();
          v = cur ? win.setVolume(cur.level + m.step) : (win.keyTap(m.step > 0 ? 'volup' : 'voldown'), null);
        }
        if (v) this.pushVolume(v);
        return;
      }
      case 'player': return this.player(m.a, m.v);
      case 'open': return this.open(m.url);
      case 'yt.search':
        return yt.search(String(m.q || '')).then((items) => this.send(ws, { t: 'yt.results', id: m.id, q: m.q, items }))
          .catch(() => this.send(ws, { t: 'yt.results', id: m.id, q: m.q, items: [], error: true }));
      case 'yt.suggest':
        return yt.suggest(String(m.q || '')).then((items) => this.send(ws, { t: 'yt.suggest', id: m.id, items }))
          .catch(() => this.send(ws, { t: 'yt.suggest', id: m.id, items: [] }));
      case 'power': return this.power(m.a, m.minutes);

      // Cola
      case 'queue.add': return this.queueAdd(m.item || { url: m.url }, m.mode);
      case 'marathon': return this.marathon(m.items);
      case 'queue.remove': return this.queue.remove(m.qid);
      case 'queue.move': return this.queue.move(m.qid, m.to);
      case 'queue.clear': return this.queue.clear();
      case 'queue.play': {
        const it = this.queue.take(m.qid);
        if (it) this.open(it.url);
        return;
      }
      case 'queue.next': {
        const it = this.queue.shift();
        if (it) this.open(it.url);
        return;
      }

      // Ajustes de reproducción
      case 'settings': {
        const s = { ...this.settings };
        for (const k of Object.keys(DEFAULT_SETTINGS)) if (k in (m.settings || {})) s[k] = m.settings[k];
        this.store.setting('playback', s);
        this.toExt({ t: 'settings', settings: s });
        this.broadcast({ t: 'settings', settings: s });
        this.pushVolume();
        return;
      }

      // Biblioteca (la extensión usa la sesión iniciada en el navegador)
      case 'lib': {
        const id = crypto.randomUUID();
        if (!this.toExt({ t: 'lib', id, kind: m.kind, arg: m.arg })) {
          return this.send(ws, { t: 'lib.result', id: m.id, items: [], error: 'noext' });
        }
        this.libRequests.set(id, { ws, phoneId: m.id, t: Date.now() });
        setTimeout(() => {
          if (this.libRequests.delete(id)) this.send(ws, { t: 'lib.result', id: m.id, items: [], error: 'timeout' });
        }, 40000);
        return;
      }

      // Salida de audio
      case 'audio.list': return this.send(ws, { t: 'audio.list', id: m.id, items: this.outputs() });
      case 'audio.set': {
        win.setOutput(String(m.deviceId || ''));
        setTimeout(() => {
          this.pushVolume();
          this.broadcast({ t: 'audio.changed', items: this.outputs() });
        }, 300);
        return;
      }

      // Vista previa de la pantalla
      case 'screen': if (m.on) this.screenWatchers.add(ws); else this.screenWatchers.delete(ws); return;
    }
  }

  outputs() {
    // Las salidas "virtuales" de Steam y similares solo confunden.
    return win.listOutputs().filter((d) => !/Steam Streaming|Virtual|VB-Audio|CABLE/i.test(d.name))
      .map((d) => ({ ...d, name: d.name.replace(/^\d+\s*-\s*/, '') }));
  }

  async queueAdd(item, mode = 'end') {
    const it = await this.queue.resolve(item);
    if (!it) return;
    if (mode === 'now') { this.open(it.url); return; }
    this.queue.add(it, mode === 'next' ? 'next' : 'end');
    this.broadcast({ t: 'toast', text: mode === 'next' ? 'Se reproduce a continuación' : 'Añadido a la cola' });
  }

  player(a, v) {
    if (a === 'fullscreen') {
      // Pantalla completa necesita un gesto "real": enfocamos la pestaña y pulsamos F de verdad.
      if (this.toExt({ t: 'focus' })) setTimeout(() => win.keyTap('f'), 350);
      else win.keyTap('f');
      return;
    }
    if (a === 'next' && this.queue.items.length) {
      const it = this.queue.shift();
      return this.open(it.url);
    }
    if (this.toExt({ t: 'cmd', a, v })) return;
    const fallback = { toggle: 'playpause', next: 'next', prev: 'prev' }[a];
    if (fallback) win.keyTap(fallback);
    else if (a === 'seek') win.keyTap(v < 0 ? 'left' : 'right');
  }

  open(url) {
    try {
      const u = new URL(String(url));
      if (u.protocol !== 'https:' && u.protocol !== 'http:') return;
      if (!this.toExt({ t: 'open', url: u.href })) this.openExternal(u.href);
    } catch {}
  }

  // ---------- Energía ----------
  timerState() {
    if (!this.timer) return null;
    if (this.timer.episodes) return { action: this.timer.action, episodes: this.timer.episodes };
    return this.timer.atEnd ? { action: this.timer.action, atEnd: true } : { action: this.timer.action, at: this.timer.at };
  }
  power(a, minutes) {
    if (a === 'monitorOff') return setTimeout(() => win.monitorOff(), 600);
    if (a === 'cancel') { if (this.timer && this.timer.handle) clearTimeout(this.timer.handle); this.timer = null; }
    else if (a === 'sleep' || a === 'shutdown') {
      if (this.timer && this.timer.handle) clearTimeout(this.timer.handle);
      if (minutes === 'end') {
        this.timer = { action: a, atEnd: true };
      } else if (/^ep\d+$/.test(String(minutes))) {
        // Después de N episodios (o videos) contando el actual.
        this.timer = { action: a, episodes: Math.max(1, Math.min(20, parseInt(String(minutes).slice(2), 10))) };
      } else {
        const mins = Math.max(0, Math.min(600, Number(minutes) || 0));
        const run = () => {
          this.timer = null;
          this.broadcast({ t: 'timer', timer: null });
          this.toExt({ t: 'cmd', a: 'pause' });
          setTimeout(() => (a === 'sleep' ? win.sleep() : win.shutdown()), 1500);
        };
        if (mins === 0) { this.timer = null; run(); return; }
        this.timer = { action: a, at: Date.now() + mins * 60000, handle: setTimeout(run, mins * 60000) };
      }
    }
    this.broadcast({ t: 'timer', timer: this.timerState() });
    this.changed();
  }

  // Con algo sonando en el navegador, el volumen es el del reproductor; si no, el de Windows.
  appVolume() {
    const np = this.nowPlaying;
    if (this.settings.appVolume === false || !this.ext || this.ext.readyState !== 1 || !np || !np.volume) return null;
    return np.volume;
  }

  volumeState(sys) {
    const app = this.appVolume();
    if (app) return { level: app.level, muted: app.muted, src: 'app', app: this.nowPlaying.siteName || '' };
    const v = sys || win.getVolume();
    return v ? { level: v.level, muted: v.muted, src: 'pc' } : null;
  }

  pushVolume(sys) {
    if (!this.phones.size) return;
    const v = this.volumeState(sys);
    if (!v) return;
    const k = JSON.stringify(v);
    if (k === this.lastVolKey) return;
    this.lastVolKey = k;
    this.broadcast({ t: 'volume', ...v });
  }

  pollVolume() { if (!this.appVolume()) this.pushVolume(); }

  async pushScreen() {
    if (!this.screenWatchers.size || !this.captureScreen || this.screenBusy) return;
    this.screenBusy = true;
    try {
      const img = await this.captureScreen();
      if (img) for (const ws of this.screenWatchers) this.send(ws, { t: 'screen', img });
    } catch {} finally { this.screenBusy = false; }
  }
}

module.exports = { MandoServer, PORT, DISCOVERY_PORT, lanAddresses, cmpVersion };
