'use strict';
// "Tu resumen": cuánto se ve, qué y cuándo. Se cuenta solo el tiempo en que algo suena de verdad
// (sin anuncios) y se guarda agrupado por día y por mes, nunca el historial completo.

const SITIOS = { youtube: 'YouTube', ytmusic: 'YouTube Music', crunchyroll: 'Crunchyroll', netflix: 'Netflix', disney: 'Disney+', twitch: 'Twitch' };
const MAX_PASO = 20; // segundos: si pasó más entre dos avisos, no se cuenta (PC dormido, cuelgue…)

function dia(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function mes(d) { return dia(d).slice(0, 7); }

// Qué cuenta como "lo mismo": la serie en Crunchyroll, el canal en YouTube, el artista en Music.
function claveDe(np) {
  const site = np.site || 'web';
  const quien = String(np.subtitle || '').trim();
  if (site === 'crunchyroll') return { site, nombre: quien || np.title || 'Crunchyroll', tipo: 'serie' };
  if (site === 'youtube') return { site, nombre: quien || 'YouTube', tipo: 'canal' };
  if (site === 'ytmusic') return { site, nombre: quien.split(/\s*[•·]\s*/)[0] || 'YouTube Music', tipo: 'artista' };
  if (SITIOS[site]) return { site, nombre: np.title || SITIOS[site], tipo: 'titulo' };
  return { site: 'web', nombre: np.siteName || 'Web', tipo: 'sitio' };
}

class Stats {
  constructor(store) {
    this.store = store;
    const d = store.setting('stats') || {};
    this.d = { dias: d.dias || {}, meses: d.meses || {}, desde: d.desde || Date.now() };
    this.ultimo = null; // { t, clave } del último momento en que algo sonaba
    this.sucio = false;
    this.guardado = setInterval(() => this.guardar(), 60000);
  }

  guardar() {
    if (!this.sucio) return;
    this.sucio = false;
    this.store.setting('stats', this.d);
  }

  // Se llama con cada estado nuevo de reproducción y cada pocos segundos.
  tick(np) {
    const ahora = Date.now();
    const sonando = np && np.playing && !np.ad && np.site;
    if (this.ultimo && sonando) {
      const seg = (ahora - this.ultimo.t) / 1000;
      if (seg > 0 && seg <= MAX_PASO) this.sumar(this.ultimo.clave, seg, new Date(this.ultimo.t));
    }
    this.ultimo = sonando ? { t: ahora, clave: claveDe(np) } : null;
  }

  sumar(c, seg, cuando) {
    const k = dia(cuando), m = mes(cuando);
    const D = (this.d.dias[k] ||= { s: 0, h: {} });
    D.s += seg;
    const hora = cuando.getHours();
    D.h[hora] = (D.h[hora] || 0) + seg;
    const M = (this.d.meses[m] ||= { s: 0, sitios: {}, items: {} });
    M.s += seg;
    M.sitios[c.site] = (M.sitios[c.site] || 0) + seg;
    const H = ((M.hs ||= {})[hora] ||= {}); // qué servicio se ve a cada hora (para «¿Qué veo hoy?»)
    H[c.site] = (H[c.site] || 0) + seg;
    const ik = c.site + '|' + c.nombre;
    const it = (M.items[ik] ||= { site: c.site, nombre: c.nombre, tipo: c.tipo, s: 0, dias: 0, ult: '' });
    it.s += seg;
    if (it.ult !== k) { it.ult = k; it.dias++; }
    this.sucio = true;
    // Los días sueltos solo hacen falta para la racha y las horas: se guardan 400.
    const claves = Object.keys(this.d.dias);
    if (claves.length > 400) for (const x of claves.sort().slice(0, claves.length - 400)) delete this.d.dias[x];
  }

  // Lo que más ves (últimos 3 meses) y qué servicio sueles usar a esta hora (±1 h).
  gustos(cuando = new Date()) {
    const horas = {}, sitios = {};
    const h = cuando.getHours();
    for (const m of Object.keys(this.d.meses).sort().slice(-3)) {
      const M = this.d.meses[m];
      for (const it of Object.values(M.items)) {
        const k = it.nombre.toLowerCase();
        horas[k] = (horas[k] || 0) + it.s / 3600;
      }
      for (const x of [h - 1, h, h + 1]) for (const [s, v] of Object.entries((M.hs || {})[(x + 24) % 24] || {})) sitios[s] = (sitios[s] || 0) + v;
    }
    const total = Object.values(sitios).reduce((a, b) => a + b, 0);
    for (const s of Object.keys(sitios)) sitios[s] /= total;
    // Con menos de una hora apuntada todavía no dice nada.
    return { horas, sitios: total >= 3600 ? sitios : {} };
  }

  // Resumen de un periodo: 'mes' (el actual), 'anio' (el actual) o 'YYYY-MM'.
  resumen(periodo = 'mes') {
    const hoy = new Date();
    let meses;
    if (periodo === 'anio') meses = Object.keys(this.d.meses).filter((m) => m.startsWith(String(hoy.getFullYear())));
    else if (/^\d{4}-\d{2}$/.test(periodo)) meses = [periodo];
    else meses = [mes(hoy)];
    const total = { s: 0, sitios: {}, items: {} };
    for (const m of meses) {
      const M = this.d.meses[m];
      if (!M) continue;
      total.s += M.s;
      for (const [k, v] of Object.entries(M.sitios)) total.sitios[k] = (total.sitios[k] || 0) + v;
      for (const [k, v] of Object.entries(M.items)) {
        const t = (total.items[k] ||= { site: v.site, nombre: v.nombre, tipo: v.tipo, s: 0, dias: 0 });
        t.s += v.s; t.dias += v.dias;
      }
    }
    // Días y horas del periodo.
    const pref = periodo === 'anio' ? String(hoy.getFullYear()) : meses[0];
    const porDia = Object.entries(this.d.dias).filter(([k]) => k.startsWith(pref));
    const horas = new Array(24).fill(0), semana = new Array(7).fill(0);
    let mejorDia = null;
    for (const [k, v] of porDia) {
      for (const [h, s] of Object.entries(v.h || {})) horas[h] += s;
      const [y, mo, da] = k.split('-').map(Number);
      semana[new Date(y, mo - 1, da).getDay()] += v.s;
      if (!mejorDia || v.s > mejorDia.s) mejorDia = { dia: k, s: Math.round(v.s) };
    }
    const top = Object.values(total.items).sort((a, b) => b.s - a.s);
    return {
      periodo, meses,
      segundos: Math.round(total.s),
      diasViendo: porDia.filter(([, v]) => v.s >= 60).length,
      sitios: Object.entries(total.sitios).map(([site, s]) => ({ site, nombre: SITIOS[site] || 'Web', s: Math.round(s) })).sort((a, b) => b.s - a.s),
      top: top.slice(0, 8).map((x) => ({ ...x, s: Math.round(x.s) })),
      distintos: top.length,
      horaPico: horas.some((x) => x > 0) ? horas.indexOf(Math.max(...horas)) : null,
      diaSemana: semana.some((x) => x > 0) ? semana.indexOf(Math.max(...semana)) : null,
      mejorDia,
      racha: this.racha(),
      rachaMax: this.rachaMax(),
      desde: this.d.desde,
    };
  }

  // Días seguidos (hasta hoy o ayer) con al menos 5 minutos vistos.
  racha() {
    let n = 0;
    const d = new Date();
    if (!((this.d.dias[dia(d)]?.s || 0) >= 300)) d.setDate(d.getDate() - 1); // hoy aún puede llegar
    while ((this.d.dias[dia(d)]?.s || 0) >= 300) { n++; d.setDate(d.getDate() - 1); }
    return n;
  }
  rachaMax() {
    const ks = Object.keys(this.d.dias).filter((k) => this.d.dias[k].s >= 300).sort();
    let max = 0, cur = 0, prev = null;
    for (const k of ks) {
      const t = new Date(k + 'T12:00:00').getTime();
      cur = prev && Math.round((t - prev) / 86400000) === 1 ? cur + 1 : 1;
      if (cur > max) max = cur;
      prev = t;
    }
    return max;
  }

  stop() { clearInterval(this.guardado); this.guardar(); }
}

module.exports = { Stats };
