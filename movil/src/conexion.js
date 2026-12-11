// Conexión con la app del PC: emparejar, WebSocket con reconexión y estado compartido.
import { useSyncExternalStore } from 'react';
import { descubrir, nombreDispositivo } from './nativo';

const KEY = 'mando.pc';
const PORT = 8787;

function cargarPc() { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } }
function guardarPc(pc) { if (pc) localStorage.setItem(KEY, JSON.stringify(pc)); else localStorage.removeItem(KEY); }

function deviceId() {
  let id = localStorage.getItem('mando.deviceId');
  if (!id) { id = crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2) + Date.now(); localStorage.setItem('mando.deviceId', id); }
  return id;
}

// ---------- Estado ----------
let state = {
  pc: cargarPc(),          // { name, id, host, port, token }
  status: 'idle',          // idle | connecting | online | offline
  ext: false,
  np: null,
  volume: null,            // { level, muted }
  timer: null,
  queue: [],
  settings: { autoSkip: false, sponsorBlock: true },
  versions: null,          // { pc, ext, browser, extReloadFailed, update } que informa el PC
  handoff: null,           // lo que se sigue viendo en el teléfono
  rutinas: [], destinos: [],
  fiesta: { activa: false },
  novedades: null,         // { items, proximos, siguiendo, at } de Crunchyroll
};
const subs = new Set();
function set(patch) { state = { ...state, ...patch }; subs.forEach((f) => f()); }
export function useMando() { return useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => state); }
export const getState = () => state;

// ---------- Mensajes ----------
const handlers = new Map(); // tipo -> Set(fn)
export function on(type, fn) {
  if (!handlers.has(type)) handlers.set(type, new Set());
  handlers.get(type).add(fn);
  return () => handlers.get(type).delete(fn);
}

let ws = null;
let retry = 0;
let retryTimer = null;
let manualClose = false;

function url(pc) { return `ws://${pc.host}:${pc.port || PORT}/ws/phone?token=${encodeURIComponent(pc.token)}`; }

export function connect() {
  const pc = state.pc;
  if (!pc || !pc.token) return;
  if (ws && (ws.readyState === 0 || ws.readyState === 1)) return;
  clearTimeout(retryTimer);
  manualClose = false;
  set({ status: state.status === 'online' ? 'connecting' : state.status === 'idle' ? 'connecting' : state.status });
  let sock;
  try { sock = new WebSocket(url(pc)); } catch { return scheduleRetry(); }
  ws = sock;
  const openTimeout = setTimeout(() => { if (sock.readyState === 0) sock.close(); }, 4000);
  sock.onopen = () => { clearTimeout(openTimeout); retry = 0; set({ status: 'online' }); };
  sock.onmessage = (e) => {
    let m; try { m = JSON.parse(e.data); } catch { return; }
    switch (m.t) {
      case 'hello': {
        const upd = { ...state.pc, name: m.name, wake: m.wake || state.pc.wake || null };
        guardarPc(upd);
        set({ pc: upd, ext: m.ext, settings: m.settings || state.settings });
        break;
      }
      case 'queue': set({ queue: m.items || [] }); break;
      case 'settings': set({ settings: m.settings }); break;
      case 'np': set({ np: m.np ? { ...m.np, recv: Date.now() } : null }); break;
      case 'ext': set({ ext: m.ext }); break;
      case 'versions': { const { t, ...v } = m; set({ versions: v }); break; }
      case 'volume': set({ volume: { level: m.level, muted: m.muted, src: m.src || 'pc', app: m.app || '' } }); break;
      case 'timer': set({ timer: m.timer }); break;
      case 'handoff': set({ handoff: m.handoff }); break;
      case 'rutinas': set({ rutinas: m.rutinas || [], destinos: m.destinos || state.destinos }); break;
      case 'fiesta': set({ fiesta: m.fiesta || { activa: false } }); break;
      case 'novedades': if (m.novedades) set({ novedades: m.novedades }); break;
    }
    handlers.get(m.t)?.forEach((f) => f(m));
  };
  sock.onclose = (e) => {
    clearTimeout(openTimeout);
    if (ws === sock) ws = null;
    if (e.code === 4001) { olvidarPc(); return; } // el PC quitó este teléfono
    if (manualClose) return;
    set({ status: 'offline' });
    scheduleRetry();
  };
  sock.onerror = () => {};
}

async function scheduleRetry() {
  clearTimeout(retryTimer);
  retry++;
  // Cada pocos intentos, busca el PC por si cambió de IP.
  if (retry % 3 === 0 && state.pc) {
    const pcs = await descubrir(1200);
    const mismo = pcs.find((p) => p.id === state.pc.id);
    if (mismo && mismo.host !== state.pc.host) {
      const upd = { ...state.pc, host: mismo.host, port: mismo.port };
      guardarPc(upd); set({ pc: upd });
    }
  }
  retryTimer = setTimeout(connect, Math.min(800 * retry, 5000));
}

export function reconnectNow() {
  retry = 0;
  if (ws && ws.readyState === 1) return;
  if (ws) { try { ws.close(); } catch {} ws = null; }
  connect();
}

export function send(obj) {
  if (ws && ws.readyState === 1) { ws.send(JSON.stringify(obj)); return true; }
  return false;
}

// Peticiones con respuesta (búsqueda, sugerencias).
let reqId = 0;
export function request(type, payload, replyType, timeout = 12000) {
  return new Promise((resolve, reject) => {
    const id = ++reqId;
    const off = on(replyType, (m) => { if (m.id === id) { off(); clearTimeout(t); resolve(m); } });
    const t = setTimeout(() => { off(); reject(new Error('timeout')); }, timeout);
    if (!send({ t: type, id, ...payload })) { off(); clearTimeout(t); reject(new Error('offline')); }
  });
}

// ---------- Emparejar ----------
async function http(host, port, path, body) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 5000);
  try {
    const res = await fetch(`http://${host}:${port}${path}`, {
      method: body ? 'POST' : 'GET',
      headers: body ? { 'content-type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
    });
    return await res.json();
  } finally { clearTimeout(t); }
}

export async function probarHost(host) {
  const [h, p] = host.trim().split(':');
  const port = Number(p) || PORT;
  const r = await http(h, port, '/api/hello');
  if (!r || !r.mando) throw new Error('No es un PC con Mando');
  return { name: r.name, id: r.id, host: h, port };
}

export async function pedirCodigo(pc) {
  const r = await http(pc.host, pc.port, '/api/pair', { device: await nombreDispositivo(), deviceId: deviceId() });
  return r.requestId;
}

export async function confirmarCodigo(pc, requestId, code) {
  const r = await http(pc.host, pc.port, '/api/pair/confirm', { requestId, code });
  if (r.token) {
    const nuevo = { name: r.name, id: r.id, host: pc.host, port: pc.port, token: r.token };
    guardarPc(nuevo);
    set({ pc: nuevo, status: 'connecting' });
    connect();
    return { ok: true };
  }
  return { ok: false, error: r.error, left: r.left };
}

export function olvidarPc() {
  manualClose = true;
  clearTimeout(retryTimer);
  if (ws) { try { ws.close(); } catch {} ws = null; }
  guardarPc(null);
  set({ pc: null, status: 'idle', np: null, volume: null, timer: null, ext: false, queue: [], versions: null, handoff: null, rutinas: [], fiesta: { activa: false }, novedades: null });
}

export { descubrir };

// Avisos breves (toasts) para toda la app.
const toastSubs = new Set();
export function onToast(fn) { toastSubs.add(fn); return () => toastSubs.delete(fn); }
export function toast(text) { toastSubs.forEach((f) => f(text)); }
on('toast', (m) => toast(m.text));

export function enCola(item, mode = 'end') { return send({ t: 'queue.add', item, mode }); }
