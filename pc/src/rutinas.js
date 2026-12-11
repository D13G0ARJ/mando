'use strict';
// Rutinas: "a las 7:00 de lunes a viernes, abre YouTube Music y pon el volumen al 30".
// El PC las ejecuta a su hora. Encender el PC no puede hacerlo él mismo (está apagado o dormido):
// eso lo hace el teléfono con Wake-on-LAN un par de minutos antes (ver MandoAlarmas.java).

const crypto = require('crypto');

// Lo que se puede abrir. 'cola' = lo primero de la cola de Mando.
const DESTINOS = {
  ytmusic_megusta: { nombre: 'YouTube Music · Me gusta', url: 'https://music.youtube.com/playlist?list=LM' },
  ytmusic_inicio: { nombre: 'YouTube Music · Inicio', url: 'https://music.youtube.com/' },
  youtube_inicio: { nombre: 'YouTube · Inicio', url: 'https://www.youtube.com/' },
  youtube_suscripciones: { nombre: 'YouTube · Suscripciones', url: 'https://www.youtube.com/feed/subscriptions' },
  crunchyroll_lista: { nombre: 'Crunchyroll · Mi lista', url: 'https://www.crunchyroll.com/watchlist' },
  crunchyroll_seguir: { nombre: 'Crunchyroll · Seguir viendo', url: 'https://www.crunchyroll.com/history' },
  cola: { nombre: 'Lo primero de la cola', url: null },
};

const ACCIONES_FIN = ['', 'pausar', 'suspender', 'apagar'];

function limpiar(r) {
  const hora = /^([01]\d|2[0-3]):[0-5]\d$/.test(r.hora) ? r.hora : '07:00';
  const dias = [...new Set((Array.isArray(r.dias) ? r.dias : []).map(Number).filter((d) => d >= 0 && d <= 6))].sort();
  const abrir = r.abrir && (DESTINOS[r.abrir] || r.abrir === 'url') ? r.abrir : '';
  const url = abrir === 'url' && /^https:\/\//.test(String(r.url || '')) ? String(r.url).slice(0, 500) : '';
  return {
    id: r.id || crypto.randomUUID(),
    nombre: String(r.nombre || 'Rutina').slice(0, 40),
    icono: String(r.icono || 'sol').slice(0, 12),
    hora, dias: dias.length ? dias : [0, 1, 2, 3, 4, 5, 6],
    activa: r.activa !== false,
    encender: !!r.encender,
    abrir: abrir === 'url' && !url ? '' : abrir,
    url, urlNombre: String(r.urlNombre || '').slice(0, 80),
    volumen: Number.isFinite(r.volumen) && r.volumen >= 0 && r.volumen <= 100 ? Math.round(r.volumen) : null,
    fin: ACCIONES_FIN.includes(r.fin) ? r.fin : '',
    ultima: r.ultima || '',
  };
}

function diaDe(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }

class Rutinas {
  // ejecutar(r) hace las acciones; aviso(texto) avisa al teléfono; cambio() difunde la lista.
  constructor(store, { ejecutar, cambio }) {
    this.store = store;
    this.ejecutar = ejecutar;
    this.cambio = cambio;
    this.lista = (store.setting('rutinas') || []).map(limpiar);
    this.timer = setInterval(() => this.revisar(), 15000);
    // Al arrancar (el PC se acaba de encender por la rutina), recupera la que tocaba hace un momento.
    setTimeout(() => this.revisar(12), 4000);
  }

  guardar() { this.store.setting('rutinas', this.lista); this.cambio(this.lista); }

  todas() { return this.lista; }

  poner(r) {
    const n = limpiar(r);
    const i = this.lista.findIndex((x) => x.id === n.id);
    if (i >= 0) { n.ultima = this.lista[i].ultima; this.lista[i] = n; } else this.lista.push(n);
    if (this.lista.length > 30) this.lista = this.lista.slice(-30);
    this.guardar();
    return n;
  }
  quitar(id) { this.lista = this.lista.filter((x) => x.id !== id); this.guardar(); }

  // margen = minutos hacia atrás en los que todavía se acepta una rutina "atrasada".
  revisar(margen = 2) {
    const ahora = new Date();
    for (const r of this.lista) {
      if (!r.activa) continue;
      const [h, m] = r.hora.split(':').map(Number);
      const cuando = new Date(ahora); cuando.setHours(h, m, 0, 0);
      if (!r.dias.includes(cuando.getDay())) continue;
      const atraso = (ahora - cuando) / 60000;
      if (atraso < 0 || atraso > margen) continue;
      const hoy = diaDe(cuando);
      if (r.ultima === hoy) continue;
      r.ultima = hoy;
      this.guardar();
      this.correr(r);
    }
  }

  correr(r) {
    try { this.ejecutar(r, r.abrir === 'url' ? { nombre: r.urlNombre || 'Enlace', url: r.url } : DESTINOS[r.abrir] || null); } catch {}
  }

  probar(id) { const r = this.lista.find((x) => x.id === id); if (r) this.correr(r); }

  stop() { clearInterval(this.timer); }
}

module.exports = { Rutinas, DESTINOS };
