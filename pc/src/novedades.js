'use strict';
// Avisos de episodios nuevos de Crunchyroll. La extensión consulta Crunchyroll con la sesión del
// navegador (ver crNovedades en biblioteca.js); aquí se guarda qué episodios ya se conocían para
// avisar solo de los nuevos, y se guardan los avisos hasta que el teléfono los recibe.

const CADA = 2 * 3600 * 1000;

class Novedades {
  // pedir(kind) → Promise<resultado de la extensión>; avisar(aviso) → lo manda al teléfono.
  constructor(store, { pedir, avisar, cambio }) {
    this.store = store;
    this.pedir = pedir;
    this.avisar = avisar;
    this.cambio = cambio;
    const c = store.setting('crConocidos');
    this.primera = !Array.isArray(c); // la primera vez solo se aprende lo que hay, sin avisar
    this.conocidos = new Set(Array.isArray(c) ? c : []);
    this.datos = store.setting('crNovedades') || null; // { items, proximos, siguiendo, at }
    this.busy = false;
    this.timer = setInterval(() => this.revisar(), CADA);
  }

  // Se llama al conectarse la extensión: revisa si hace rato que no se miraba.
  alConectarExt() {
    if (!this.datos || Date.now() - (this.datos.at || 0) > CADA) setTimeout(() => this.revisar(), 90000);
  }

  async revisar(forzar = false) {
    if (this.busy) return this.datos;
    if (!forzar && this.datos && Date.now() - (this.datos.at || 0) < 10 * 60000) return this.datos;
    this.busy = true;
    try {
      const r = await this.pedir('cr.novedades');
      if (!r || r.error) return this.datos;
      const items = (r.items || []).slice(0, 40);
      this.datos = { items, proximos: r.proximos || [], siguiendo: r.siguiendo || 0, at: Date.now() };
      this.store.setting('crNovedades', this.datos);
      const nuevos = items.filter((x) => x.id && !this.conocidos.has(x.id));
      for (const x of items) if (x.id) this.conocidos.add(x.id);
      this.store.setting('crConocidos', [...this.conocidos].slice(-400));
      // Solo los estrenados hace poco (si el PC estuvo apagado una semana, no avisa de todo de golpe).
      if (!this.primera) {
        for (const ep of nuevos.filter((x) => Date.now() - x.fecha < 2 * 86400000).slice(0, 4)) {
          this.avisar({
            id: 'cr:' + ep.id, tipo: 'episodio',
            titulo: 'Nuevo episodio de ' + (ep.serie || ep.channel || 'tu serie'),
            texto: [ep.meta, ep.title].filter(Boolean).join(' · '),
            url: ep.url, thumb: ep.thumb || '',
          });
        }
      }
      this.primera = false;
      this.cambio(this.datos);
      return this.datos;
    } catch { return this.datos; } finally { this.busy = false; }
  }

  stop() { clearInterval(this.timer); }
}

module.exports = { Novedades };
