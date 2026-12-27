// node movil/src/ordenes.test.mjs
import { interpretar } from './ordenes.js';
const C = [
  ['Pon One Piece episodio 5', { t: 'anime', q: 'one piece', ep: 5 }],
  ['pon el episodio cinco de one piece', { t: 'anime', q: 'one piece', ep: 5 }],
  ['pon el capítulo 3 de la segunda temporada de My Hero Academia', { t: 'anime', q: 'my hero academia', ep: 3, temporada: 2 }],
  ['ponme Solo Leveling capítulo 2 doblado', { t: 'anime', q: 'solo leveling', ep: 2, doblado: true }],
  ['reproduce naruto en crunchyroll', { t: 'anime', q: 'naruto' }],
  ['pon Alerta Aeropuerto', { t: 'poner', q: 'alerta aeropuerto' }],
  ['pon lofi hip hop en youtube', { t: 'poner', q: 'lofi hip hop', sitio: 'youtube' }],
  ['pon música de Bad Bunny', { t: 'poner', q: 'bad bunny', sitio: 'ytmusic' }],
  ['añade despacito a la cola', { t: 'poner', q: 'despacito', cola: true }],
  ['busca documentales de aviones', { t: 'buscar', q: 'documentales de aviones', sitio: null }],
  ['busca romance en crunchyroll', { t: 'buscar', q: 'romance', sitio: 'crunchyroll' }],
  ['pon stranger things en netflix', { t: 'buscar', q: 'stranger things', sitio: 'netflix' }],
  ['sube el volumen', { t: 'volumen', step: 10 }], ['bájale', { t: 'volumen', step: -10 }], ['baja el volumen 20', { t: 'volumen', step: -20 }],
  ['volumen al 40', { t: 'volumen', level: 40 }], ['pon el volumen en treinta y cinco', { t: 'volumen', level: 35 }], ['silencio', { t: 'volumen', muted: true }],
  ['pausa', { t: 'player', a: 'pause' }], ['ponle pausa', { t: 'player', a: 'pause' }], ['pausa el video', { t: 'player', a: 'pause' }], ['continúa', { t: 'player', a: 'play' }], ['dale play', { t: 'player', a: 'play' }],
  ['siguiente episodio', { t: 'player', a: 'next' }], ['pon el siguiente', { t: 'player', a: 'next' }], ['anterior', { t: 'player', a: 'prev' }],
  ['salta la intro', { t: 'player', a: 'skip' }], ['adelanta 30 segundos', { t: 'player', a: 'seek', v: 30 }], ['retrocede un minuto', { t: 'player', a: 'seek', v: -60 }],
  ['adelanta', { t: 'player', a: 'seek', v: 10 }], ['ve al minuto 12', { t: 'player', a: 'seekTo', v: 720 }], ['vuelve al principio', { t: 'player', a: 'seekTo', v: 0 }],
  ['pantalla completa', { t: 'player', a: 'fullscreen' }], ['quita los subtítulos', { t: 'player', a: 'captions' }], ['velocidad 1.5', { t: 'player', a: 'rate', v: 1.5 }], ['velocidad normal', { t: 'player', a: 'rate', v: 1 }],
  ['apaga la PC en 30 minutos', { t: 'power', a: 'shutdown', minutes: 30 }], ['apaga la compu en una hora y media', { t: 'power', a: 'shutdown', minutes: 90 }], ['suspende el pc en media hora', { t: 'power', a: 'sleep', minutes: 30 }],
  ['apaga la pc cuando termine', { t: 'power', a: 'shutdown', minutes: 'end' }], ['apaga el PC después de dos episodios', { t: 'power', a: 'shutdown', minutes: 'ep2' }],
  ['apaga la PC', { t: 'power', a: 'shutdown', minutes: 0 }], ['apaga la pantalla', { t: 'power', a: 'monitorOff' }], ['cancela el apagado', { t: 'power', a: 'cancel' }], ['enciende la pc', { t: 'encender' }],
  ['me gusta', { t: 'accion', a: 'like' }], ['guárdalo para ver más tarde', { t: 'accion', a: 'lista', lista: 'WL' }], ['suscríbete', { t: 'accion', a: 'suscribir' }],
  ['¿Qué veo hoy?', { t: 'quever' }], ['qué puedo ver en media hora', { t: 'quever', minutos: 30 }], ['pon algo', { t: 'quever' }], ['recomiéndame algo', { t: 'quever' }],
  ['abre Netflix', { t: 'abrir', sitio: 'netflix' }], ['abre youtube music', { t: 'abrir', sitio: 'ytmusic' }], ['abre YouTube', { t: 'abrir', sitio: 'youtube' }],
  ['sigue en el teléfono', { t: 'handoff' }], ['Oye mando, pausa por favor', { t: 'player', a: 'pause' }],
  ['pon para siempre de kany garcia', { t: 'poner', q: 'para siempre de kany garcia' }], ['apaga', { t: 'power', a: 'shutdown', minutes: 0 }],
  ['apagá las luces', null], ['hola qué tal', null], ['', null],
];
let mal = 0;
for (const [d, e] of C) {
  const r = interpretar(d);
  if (r) { delete r.dice; delete r.confirmar; for (const k in r) if (r[k] === undefined) delete r[k]; }
  const o = (x) => JSON.stringify(x && Object.fromEntries(Object.entries(x).sort()));
  if (o(r) !== o(e)) { mal++; console.log('MAL', d, '\n   dio     ', JSON.stringify(r), '\n   esperaba', JSON.stringify(e)); }
}
console.log(`${C.length - mal}/${C.length} bien`);
process.exit(mal ? 1 : 0);
