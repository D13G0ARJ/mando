'use strict';
// «¿Qué veo hoy?»: elige tres cosas distintas entre lo que tienes a medias, los estrenos de tus
// series y tu YouTube, según el tiempo que tengas y lo que sueles ver.

const BASE = { nuevo: 3.2, medias: 2.8, toca: 2.2, tarde: 1.7, subs: 1.4, inicio: 1 };

// '24:53' / '1:02:10' → minutos. Sin duración (en vivo, listas) → null.
function minutos(d) {
  const p = String(d || '').split(':').map(Number);
  if (p.length < 2 || p.some((x) => !Number.isFinite(x))) return null;
  return p.reduce((a, b) => a * 60 + b, 0) / 60;
}

// Videos de una lista de YouTube como candidatos (sin directos ni clips de menos de un minuto).
function deYoutube(r, tipo) {
  return ((r && r.items) || []).filter((v) => v.kind === 'video').slice(0, 40)
    .map((v) => ({ ...v, tipo, mins: minutos(v.duration) })).filter((v) => v.mins && v.mins > 1);
}

function motivo(v, horas) {
  const quedan = Math.max(1, Math.round(v.resta));
  const horasTxt = horas >= 1 ? ` · llevas ${Math.round(horas)} h` : '';
  if (v.tipo === 'nuevo') return 'Episodio nuevo de una serie que sigues';
  if (v.tipo === 'medias') return `Lo dejaste a medias · quedan ${quedan} min`;
  if (v.tipo === 'toca') return 'Es el que te toca ver' + horasTxt;
  if (v.tipo === 'tarde') return 'Lo guardaste para ver más tarde';
  if (v.tipo === 'subs') return horas >= 1 ? `De tus canales más vistos${horasTxt}` : 'De un canal al que estás suscrito';
  return horas >= 1 ? `De tus canales más vistos${horasTxt}` : 'YouTube te lo recomienda';
}

function sugerir({ candidatos, gustos = { horas: {}, sitios: {} }, minutos: tiempo = null, excluir = [], ahora = null, azar = Math.random }) {
  const fuera = new Set([...excluir, ahora].filter(Boolean));
  const vistos = new Set();
  const lista = [];
  for (const v of candidatos) {
    if (!v.url || fuera.has(v.url) || vistos.has(v.url)) continue;
    vistos.add(v.url);
    const resta = v.mins ? v.mins * (1 - (v.progress || 0)) : null;
    if (tiempo && (!resta || resta > tiempo * 1.1)) continue;
    const quien = String(v.serie || v.channel || '');
    const horas = gustos.horas[quien.toLowerCase()] || 0;
    const site = /crunchyroll/.test(v.url) ? 'crunchyroll' : 'youtube';
    let p = BASE[v.tipo] || 1;
    p += Math.min(2, Math.log2(1 + horas) * 0.7);           // lo que más ves
    p += (gustos.sitios[site] || 0) * 1.2;                   // lo que sueles ver a esta hora
    if (tiempo) p += Math.min(1, resta / tiempo) * 1.3;      // aprovecha el tiempo que tienes
    p += azar() * 0.8;
    lista.push({ v: { ...v, resta }, quien, p, horas });
  }
  // De una en una, castigando repetir tipo o canal: tres opciones de verdad distintas.
  const out = [];
  while (out.length < 3 && lista.length) {
    for (const x of lista) {
      x.q = x.p - out.filter((o) => o.v.tipo === x.v.tipo).length * 1.6 - (x.quien && out.some((o) => o.quien === x.quien) ? 4 : 0);
    }
    lista.sort((a, b) => b.q - a.q);
    out.push(lista.shift());
  }
  return out.map(({ v, horas }) => ({
    kind: 'video', url: v.url, id: v.id, title: v.title, channel: v.serie || v.channel || '', chId: v.chId,
    thumb: v.thumb, duration: v.duration || '', meta: v.meta || '', progress: v.progress || 0,
    minutos: v.resta ? Math.max(1, Math.round(v.resta)) : null, tipo: v.tipo, motivo: motivo(v, horas),
  }));
}

module.exports = { sugerir, deYoutube, minutos };
