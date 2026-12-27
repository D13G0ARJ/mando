// Puente con el plugin nativo de Android (MandoPlugin.java). En el navegador usa respaldos inofensivos.
import { Capacitor, registerPlugin } from '@capacitor/core';
import { Haptics, ImpactStyle } from '@capacitor/haptics';

const Mando = registerPlugin('Mando');
export const nativo = Capacitor.isNativePlatform();

export async function descubrir(ms = 1600) {
  if (!nativo) return [];
  try { return (await Mando.discover({ timeout: ms })).pcs || []; } catch { return []; }
}

export async function nombreDispositivo() {
  if (!nativo) return 'Navegador';
  try { return (await Mando.deviceName()).name || 'Teléfono'; } catch { return 'Teléfono'; }
}

export async function teclasVolumen(activo) {
  if (!nativo) return;
  try { await Mando.setVolumeKeys({ enabled: !!activo }); } catch {}
}

export function alPulsarVolumen(cb) {
  if (!nativo) return () => {};
  const h = Mando.addListener('volumeKey', (e) => cb(e.dir));
  return () => { h.then((x) => x.remove()); };
}

export async function pantallaEncendida(on) {
  if (!nativo) return;
  try { await Mando.keepAwake({ on: !!on }); } catch {}
}

let vibrar = localStorage.getItem('mando.vibrar') !== '0';
export function setVibrar(v) { vibrar = v; localStorage.setItem('mando.vibrar', v ? '1' : '0'); }
export function getVibrar() { return vibrar; }

export function toque(fuerte = false) {
  if (!vibrar) return;
  if (nativo) Haptics.impact({ style: fuerte ? ImpactStyle.Medium : ImpactStyle.Light }).catch(() => {});
  else if (navigator.vibrate) navigator.vibrate(fuerte ? 18 : 8);
}

// ---------- Compartir → Mando ----------
export async function compartidoPendiente() {
  if (!nativo) return null;
  try { const r = await Mando.getPendingShare(); return r.text ? r : null; } catch { return null; }
}
export function alCompartir(cb) {
  if (!nativo) return () => {};
  const h = Mando.addListener('share', (e) => cb(e));
  return () => { h.then((x) => x.remove()); };
}

// ---------- Controles en notificación / pantalla de bloqueo ----------
export async function servicioControles(pc, activo, volumeKeys) {
  if (!nativo) return;
  try {
    if (activo && pc) await Mando.startService({ host: pc.host, port: pc.port || 8787, token: pc.token, name: pc.name, volumeKeys: !!volumeKeys });
    else await Mando.stopService({ olvidar: !pc });
  } catch {}
}

// ---------- Voz ----------
// Texto dicho, null si se cerró sin hablar, o undefined si el teléfono no tiene reconocimiento de voz.
export async function dictar(aviso = '¿Qué quieres ver?') {
  if (!nativo) return null;
  try { return (await Mando.voice({ prompt: aviso })).text || null; } catch { return undefined; }
}
// Micrófono del widget: la app se abre escuchando.
export async function vozPendiente() {
  if (!nativo) return false;
  try { return !!(await Mando.getPendingVoice()).voice; } catch { return false; }
}
export function alPedirVoz(cb) {
  if (!nativo) return () => {};
  const h = Mando.addListener('voz', () => cb());
  return () => { h.then((x) => x.remove()); };
}

// ---------- Widget y botón de ajustes rápidos ----------
export async function anadirWidget() {
  if (!nativo) return false;
  try { return !!(await Mando.pinWidget()).ok; } catch { return false; }
}
export async function anadirBotonRapido() {
  if (!nativo) return { ok: false };
  try { return await Mando.addTile(); } catch { return { ok: false }; }
}

// ---------- Enlaces externos (descargas de versiones nuevas) ----------
export async function abrirEnlace(url) {
  if (!nativo) { window.open(url, '_blank'); return; }
  try { await Mando.openUrl({ url }); } catch {}
}

// ---------- Wake-on-LAN ----------
export async function encenderPc(wake) {
  if (!nativo || !wake || !wake.length) return false;
  try {
    for (const w of wake) await Mando.wake({ mac: w.mac, broadcast: w.broadcast });
    return true;
  } catch { return false; }
}

// ---------- Pantalla del teléfono en la TV ----------
export async function iniciarEspejo(pc, sonido) {
  if (!nativo) throw new Error('nonativo');
  await Mando.startMirror({ host: pc.host, port: pc.port || 8787, token: pc.token, name: pc.name, audio: !!sonido });
}
export async function detenerEspejo() {
  if (!nativo) return;
  try { await Mando.stopMirror(); } catch {}
}
export async function estadoEspejo() {
  if (!nativo) return { active: false };
  try { return await Mando.mirrorState(); } catch { return { active: false }; }
}
export function alCambiarEspejo(cb) {
  if (!nativo) return () => {};
  const h = Mando.addListener('espejo', (e) => cb(e));
  return () => { h.then((x) => x.remove()); };
}

// ---------- Seguir en el teléfono: abre el video en la app de YouTube / Crunchyroll ----------
export async function abrirEnTelefono(url) {
  if (!nativo) { window.open(url, '_blank'); return true; }
  try { await Mando.openUrl({ url }); return true; } catch { return false; }
}

// ---------- Avisos tocados (episodio nuevo): poner en la TV ----------
export async function abrirPendiente() {
  if (!nativo) return null;
  try { return (await Mando.getPendingOpen()).url || null; } catch { return null; }
}
export function alAbrirAviso(cb) {
  if (!nativo) return () => {};
  const h = Mando.addListener('abrir', (e) => cb(e.url));
  return () => { h.then((x) => x.remove()); };
}

// ---------- Rutinas: el teléfono enciende el PC un par de minutos antes ----------
export async function programarEncendidos(rutinas, wake) {
  if (!nativo) return null;
  try {
    const r = await Mando.scheduleWake({
      rutinas: rutinas.filter((x) => x.activa && x.encender).map((x) => ({ id: x.id, hora: x.hora, dias: x.dias })),
      wake: wake || [],
    });
    return r.next || null;
  } catch { return null; }
}

// ---------- Compartir una imagen (Tu resumen) ----------
export async function compartirImagen(dataUrl, texto) {
  if (!nativo) {
    const a = document.createElement('a'); a.href = dataUrl; a.download = 'mando-resumen.png'; a.click();
    return true;
  }
  try { await Mando.shareImage({ data: dataUrl, text: texto || '' }); return true; } catch { return false; }
}
