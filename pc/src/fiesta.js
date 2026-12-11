'use strict';
// Modo fiesta: los invitados escanean un QR en la TV y, desde el navegador de su teléfono
// (sin instalar nada ni emparejar), buscan videos de YouTube, los ponen en la cola y votan.
// Solo pueden hacer eso: el resto de Mando sigue reservado a los teléfonos emparejados.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const QRCode = require('qrcode');
const yt = require('./youtube');

const MAX_POR_INVITADO = 3;   // canciones/videos pendientes a la vez por invitado
const MAX_COLA_FIESTA = 40;

class Fiesta {
  // server: MandoServer (cola, abrir, avisos). urlBase(): 'http://IP:8787'.
  constructor(server, urlBase) {
    this.server = server;
    this.urlBase = urlBase;
    this.activa = false;
    this.clave = '';
    this.qr = '';
    this.invitados = new Map(); // ws -> { id, nombre }
    this.votos = new Map();     // qid -> Set(id de invitado)
    this.pagina = path.join(__dirname, '..', 'renderer', 'fiesta.html');
  }

  url() { return this.activa ? `${this.urlBase()}/fiesta?k=${this.clave}` : ''; }

  async iniciar() {
    if (!this.activa) {
      this.activa = true;
      this.clave = crypto.randomBytes(4).toString('base64url').replace(/[-_]/g, 'x').slice(0, 6);
      this.votos.clear();
    }
    try { this.qr = await QRCode.toString(this.url(), { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#0b0b0f', light: '#ffffff' } }); } catch { this.qr = ''; }
    this.cambio();
  }

  terminar() {
    if (!this.activa) return;
    this.activa = false;
    for (const ws of this.invitados.keys()) { try { ws.close(4000, 'fin'); } catch {} }
    this.invitados.clear();
    this.votos.clear();
    this.clave = '';
    this.qr = '';
    this.cambio();
  }

  estado() {
    return {
      activa: this.activa, url: this.url(), qr: this.qr,
      invitados: [...new Set([...this.invitados.values()].map((g) => g.nombre))],
    };
  }

  // Avisa al teléfono del anfitrión, a la TV y a los invitados.
  cambio() {
    this.server.broadcast({ t: 'fiesta', fiesta: this.estado() });
    this.server.emit('fiesta', { ...this.estado(), cola: this.colaPublica(), sonando: this.sonando() });
    this.difundir();
  }

  // ---------- HTTP y WebSocket de los invitados ----------
  servirPagina(req, res, url) {
    if (url.searchParams.get('k') !== this.clave || !this.activa) {
      res.writeHead(410, { 'content-type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><meta name="viewport" content="width=device-width"><body style="font:18px system-ui;background:#0e0f13;color:#eee;display:grid;place-content:center;height:90vh;text-align:center">La fiesta terminó o el código ya no vale.<br><small style="color:#999">Escanea el QR de la TV otra vez.</small></body>');
      return;
    }
    fs.readFile(this.pagina, (err, buf) => {
      if (err) { res.writeHead(500); res.end(); return; }
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-frame-options': 'DENY' });
      res.end(buf);
    });
  }

  aceptar(url) { return this.activa && url.searchParams.get('k') === this.clave; }

  onInvitado(ws, url) {
    const id = String(url.searchParams.get('id') || '').replace(/[^\w-]/g, '').slice(0, 40) || crypto.randomUUID();
    const nombre = limpiarNombre(url.searchParams.get('n')) || 'Invitado';
    this.invitados.set(ws, { id, nombre });
    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });
    let ultimaBusqueda = 0;
    ws.on('message', async (raw) => {
      let m; try { m = JSON.parse(raw); } catch { return; }
      const g = this.invitados.get(ws);
      if (!g || !this.activa) return;
      if (m.t === 'nombre') { g.nombre = limpiarNombre(m.nombre) || g.nombre; this.cambio(); return; }
      if (m.t === 'buscar') {
        if (Date.now() - ultimaBusqueda < 700) return;
        ultimaBusqueda = Date.now();
        try {
          const items = (await yt.search(String(m.q || '').slice(0, 100))).filter((x) => x.kind !== 'channel').slice(0, 20);
          this.enviar(ws, { t: 'resultados', id: m.id, items });
        } catch { this.enviar(ws, { t: 'resultados', id: m.id, items: [], error: true }); }
        return;
      }
      if (m.t === 'poner') return this.poner(ws, g, m.item);
      if (m.t === 'votar') return this.votar(g, String(m.qid || ''));
    });
    ws.on('close', () => { this.invitados.delete(ws); this.cambio(); });
    this.cambio();
  }

  enviar(ws, obj) { if (ws.readyState === 1) ws.send(JSON.stringify(obj)); }

  async poner(ws, g, item) {
    if (!item || !/^[\w-]{6,20}$/.test(String(item.id || ''))) return;
    const cola = this.server.queue.items;
    const mios = cola.filter((x) => x.porId === g.id).length;
    if (mios >= MAX_POR_INVITADO) return this.enviar(ws, { t: 'aviso', texto: `Ya tienes ${MAX_POR_INVITADO} en la cola. Espera a que suene alguno.` });
    if (cola.length >= MAX_COLA_FIESTA) return this.enviar(ws, { t: 'aviso', texto: 'La cola está llena. Prueba en un rato.' });
    if (cola.some((x) => x.key === item.id)) return this.enviar(ws, { t: 'aviso', texto: 'Ese ya está en la cola. ¡Vótalo para que suene antes!' });
    const it = await this.server.queue.resolve({
      url: 'https://www.youtube.com/watch?v=' + item.id,
      title: String(item.title || '').slice(0, 200), channel: String(item.channel || '').slice(0, 100),
      thumb: `https://i.ytimg.com/vi/${item.id}/mqdefault.jpg`, duration: String(item.duration || '').slice(0, 12),
    });
    if (!it) return;
    it.por = g.nombre; it.porId = g.id; it.votos = 0;
    const np = this.server.nowPlaying;
    // Si no suena nada, empieza ya.
    if (!np || !np.playing) {
      this.server.porSonando = { key: it.key, por: g.nombre };
      this.server.open(it.url);
      this.server.broadcast({ t: 'toast', text: `${g.nombre} puso: ${it.title}` });
    } else {
      this.server.queue.add(it, 'end');
      this.server.broadcast({ t: 'toast', text: `${g.nombre} añadió: ${it.title}` });
    }
    this.enviar(ws, { t: 'aviso', texto: '¡Listo! Está en la cola.', ok: true });
    this.cambio();
  }

  votar(g, qid) {
    const cola = this.server.queue.items;
    const i = cola.findIndex((x) => x.qid === qid);
    if (i < 0) return;
    const set = this.votos.get(qid) || new Set();
    if (set.has(g.id)) set.delete(g.id); else set.add(g.id); // tocar otra vez quita el voto
    this.votos.set(qid, set);
    cola[i].votos = set.size;
    // Sube mientras tenga más votos que el de delante.
    let to = i;
    while (to > 0 && (cola[to - 1].votos || 0) < cola[i].votos) to--;
    if (to !== i) this.server.queue.move(qid, to); else this.server.queue.save();
    this.cambio();
  }

  sonando() {
    const np = this.server.nowPlaying;
    if (!np) return null;
    const por = this.server.porSonando;
    const key = (np.url.match(/[?&]v=([\w-]+)/) || [])[1];
    return { title: np.title, subtitle: np.subtitle, artwork: np.artwork, playing: np.playing, por: por && por.key === key ? por.por : null };
  }

  colaPublica() {
    return this.server.queue.items.slice(0, 30).map((x) => ({
      qid: x.qid, title: x.title, channel: x.channel, thumb: x.thumb, por: x.por || null, votos: x.votos || 0, porId: x.porId || null,
    }));
  }

  difundir() {
    if (!this.invitados.size) return;
    const cola = this.colaPublica();
    const sonando = this.sonando();
    for (const [ws, g] of this.invitados) {
      this.enviar(ws, {
        t: 'estado', nombre: g.nombre, anfitrion: this.server.name, invitados: this.invitados.size, sonando,
        cola: cola.map(({ porId, ...x }) => ({ ...x, mio: porId === g.id, votado: !!this.votos.get(x.qid)?.has(g.id) })),
      });
    }
  }

  ping() {
    for (const ws of this.invitados.keys()) {
      if (ws.isAlive === false) { ws.terminate(); continue; }
      ws.isAlive = false;
      try { ws.ping(); } catch {}
    }
  }
}

function limpiarNombre(s) { return String(s || '').replace(/[<>"'`\u0000-\u001f]/g, '').trim().slice(0, 24); }

module.exports = { Fiesta };
