// Órdenes de voz: convierte lo que se dijo en una orden concreta. Sin red ni estado, para poder probarlo.
// interpretar('pon one piece episodio 5') → { t: 'anime', q: 'one piece', ep: 5 }

const UNI = {
  cero: 0, un: 1, uno: 1, una: 1, primer: 1, primero: 1, primera: 1, dos: 2, segundo: 2, segunda: 2, tres: 3, tercer: 3, tercero: 3, tercera: 3,
  cuatro: 4, cuarta: 4, cuarto: 4, cinco: 5, quinta: 5, quinto: 5, seis: 6, sexta: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12,
  trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19, veinte: 20, veintiuno: 21, veintidos: 22,
  veintitres: 23, veinticuatro: 24, veinticinco: 25, veintiseis: 26, veintisiete: 27, veintiocho: 28, veintinueve: 29,
};
const DEC = { treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90, cien: 100 };
const NUM = `(?:\\d+|(?:${Object.keys(DEC).join('|')})(?: y (?:un|uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve))?|${Object.keys(UNI).sort((a, b) => b.length - a.length).join('|')})`;

export function numero(s) {
  if (s == null) return null;
  s = s.trim();
  if (/^\d+$/.test(s)) return Number(s);
  if (s in UNI) return UNI[s];
  const [d, u] = s.split(' y ');
  return d in DEC ? DEC[d] + (u ? UNI[u] || 0 : 0) : null;
}

const limpiar = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[¿?¡!"“”]/g, ' ').replace(/[,.](?!\d)/g, ' ').replace(/\s+/g, ' ').trim();

// Minutos de «media hora», «una hora y media», «2 horas», «30 minutos»…
function duracion(t) {
  if (/\bmedia hora\b/.test(t) && !/hora y media/.test(t)) return 30;
  const h = t.match(new RegExp(`(${NUM}) horas?( y media)?`)), m = t.match(new RegExp(`(${NUM}) minutos?`));
  if (!h && !m) return null;
  return (h ? numero(h[1]) * 60 + (h[2] ? 30 : 0) : 0) + (m ? numero(m[1]) : 0);
}

const SITIOS = [
  [/\b(?:youtube music|yt music)\b/, 'ytmusic'], [/\byoutube\b/, 'youtube'], [/\b(?:crunchyroll|crunchy roll|crunchy|cranchirol)\b/, 'crunchyroll'],
  [/\bnetflix\b/, 'netflix'], [/\bdisney(?: ?(?:\+|plus))?/, 'disney'],
];

export function interpretar(dicho) {
  let s = limpiar(dicho).replace(/^(?:oye |hey |ok |okay )?(?:mando )?/, '').replace(/^(?:por favor|porfa|quiero que|puedes|podrias) /, '').replace(/ (?:por favor|porfa)$/, '');
  if (!s) return null;
  const es = (re) => re.test(s);

  // --- Energía ---
  if (es(/^(?:cancela|quita|anula)\w* .*(?:apagado|temporizador|suspension)/)) return { t: 'power', a: 'cancel', dice: 'Temporizador cancelado' };
  if (es(/^apaga\w* (?:la )?(?:pantalla|monitor|tele|tv|el monitor)$/)) return { t: 'power', a: 'monitorOff', dice: 'Apagando la pantalla' };
  const pw = s.match(/^(apaga|apagar|apagalo|apagate|suspende|suspender|duerme)(?:\b(?: (?:la |el )?(?:pc|compu(?:tadora)?|ordenador|equipo|computador))?)(.*)$/);
  if (pw) {
    const a = pw[1].startsWith('apag') ? 'shutdown' : 'sleep', r = pw[2].trim();
    const verbo = a === 'sleep' ? 'Se suspenderá' : 'Se apagará';
    if (!r || r === 'ya' || r === 'ahora') return { t: 'power', a, minutes: 0, confirmar: a === 'sleep' ? '¿Suspender el PC ahora?' : '¿Apagar el PC ahora?', dice: a === 'sleep' ? 'Suspendiendo el PC' : 'Apagando el PC' };
    const ep = r.match(new RegExp(`(?:despues de|en|tras) (${NUM}) (?:episodios?|capitulos?|videos?)`));
    if (ep) return { t: 'power', a, minutes: 'ep' + numero(ep[1]), dice: `${verbo} después de ${numero(ep[1])} episodios` };
    if (/(?:termine|acabe|al final|se acabe)/.test(r)) return { t: 'power', a, minutes: 'end', dice: `${verbo} cuando termine el video` };
    const m = duracion(r);
    if (m) return { t: 'power', a, minutes: m, dice: `${verbo} en ${m} minutos` };
    return null;
  }
  if (es(/^(?:enciende|prende|despierta)\w*(?: (?:la |el )?(?:pc|compu(?:tadora)?|ordenador|equipo|computador|tele|tv))?$/)) return { t: 'encender' };

  // --- Volumen ---
  const vol = s.match(new RegExp(`volumen (?:al?|en) (${NUM})`)) || s.match(new RegExp(`^(?:sube|baja|pon)\\w*(?: el| la| lo)? (?:volumen|sonido)? ?(?:al?|en) (${NUM})(?: por ciento|%)?$`));
  if (vol && numero(vol[1]) <= 100) return { t: 'volumen', level: numero(vol[1]), dice: `Volumen al ${numero(vol[1])}` };
  const paso = s.match(new RegExp(`^(sube|subele|mas|baja|bajale|menos)(?: (?:el |de |un poco |al )*(?:volumen|sonido))?(?: un poco| mucho)?(?: (${NUM}))?$`));
  if (paso) {
    const n = numero(paso[2]) || (/mucho/.test(s) ? 25 : 10), up = /^(?:sub|mas)/.test(paso[1]);
    return { t: 'volumen', step: up ? n : -n, dice: up ? 'Subiendo el volumen' : 'Bajando el volumen' };
  }
  if (es(/^(?:silencio|silencia\w*|mutea\w*|mute|sin sonido|quita el (?:sonido|volumen))$/)) return { t: 'volumen', muted: true, dice: 'En silencio' };
  if (es(/^(?:quita el silencio|desmutea\w*|activa el sonido|con sonido|pon el sonido)$/)) return { t: 'volumen', muted: false, dice: 'Con sonido' };

  // --- Reproducción ---
  const pl = (a, v, dice) => ({ t: 'player', a, v, dice });
  if (es(/^(?:pausa\w*|para|parale|deten\w*|stop|pon(?:lo|le)? (?:en )?pausa)(?: (?:el |la )?(?:video|serie|musica|episodio|capitulo|cancion))?$/)) return pl('pause', undefined, 'En pausa');
  if (es(/^(?:play|reanuda\w*|continua\w*|sigue|dale play|dale|reproduce|reproducir|quita la pausa)(?: (?:el |la )?(?:video|serie|musica|episodio|capitulo|cancion|viendo))?$/)) return pl('play', undefined, 'Reproduciendo');
  const quita = '(?:salta\\w*|omite|omitir|quita\\w*)';
  if (es(new RegExp(`^${quita} (?:la |el |los )?(?:intro\\w*|opening|creditos|ending|resumen|anuncio|publicidad)$`))) return pl('skip', undefined, 'Saltando');
  if (es(/^(?:pon |pasa |ve |salta )?(?:al? |el |la )?(?:siguiente|proxim[oa])(?: (?:episodio|capitulo|video|cancion|tema))?$/) || es(/^(?:pasa|salta|cambia)(?: (?:de |el |la |esta |este )*(?:episodio|capitulo|video|cancion|tema))$/)) return pl('next', undefined, 'Siguiente');
  if (es(/^(?:pon |ve |vuelve )?(?:al? |el |la )?(?:episodio |capitulo |video |cancion |tema )?anterior(?: (?:episodio|capitulo|video|cancion))?$/)) return pl('prev', undefined, 'Anterior');
  const sk = s.match(new RegExp(`^(adelanta\\w*|avanza\\w*|salta\\w*|retrocede\\w*|atrasa\\w*|regresa\\w*|devuelve\\w*|vuelve(?: atras)?)(?: (?:el |la )?(?:video|episodio|cancion))?(?: (${NUM}))?(?: (segundos?|minutos?))?$`));
  if (sk && !(/^salta/.test(sk[1]) && !sk[2])) {
    const seg = (numero(sk[2]) ?? 10) * (/^min/.test(sk[3] || '') ? 60 : 1), ade = /^(?:adel|avan|salt)/.test(sk[1]);
    return pl('seek', ade ? seg : -seg, (ade ? 'Adelantando ' : 'Retrocediendo ') + (seg % 60 ? seg + ' s' : seg / 60 + ' min'));
  }
  const ir = s.match(new RegExp(`^(?:ve|ir|salta|pon\\w*|vamos)(?: (?:el )?video)? (?:al?|en el) minuto (${NUM})(?: (?:con |y )?(${NUM})(?: segundos?)?)?$`));
  if (ir) return pl('seekTo', numero(ir[1]) * 60 + (numero(ir[2]) || 0), `Al minuto ${numero(ir[1])}`);
  if (es(/^(?:ve|vuelve|empieza|ponlo|regresa|desde|reinicia)\w*(?: .*)?(?: al? | el | la )?(?:principio|inicio|comienzo)$/) || es(/^(?:reinicia|empieza de nuevo|desde cero)(?: el (?:video|episodio|capitulo))?$/)) return pl('seekTo', 0, 'Desde el principio');
  if (es(/pantalla completa/)) return pl('fullscreen', undefined, 'Pantalla completa');
  if (es(/^(?:pon|quita|activa|desactiva)\w* (?:los )?subtitulos$/)) return pl('captions', undefined, 'Subtítulos');
  const ve = s.match(/velocidad (?:normal|al?|en|por|x)? ?(normal|\d(?:[.,]\d+)?)?/);
  if (ve && (ve[1] || /normal/.test(s))) { const r = /normal/.test(s) ? 1 : Number(ve[1].replace(',', '.')); if (r >= 0.25 && r <= 3) return pl('rate', r, `Velocidad ${r}×`); }

  // --- YouTube: acciones con lo que suena ---
  if (es(/^(?:ponle |dale |dar )?(?:un )?(?:me gusta|like)(?: al? (?:este |el )?video)?$/)) return { t: 'accion', a: 'like', dice: 'Te gusta este video' };
  if (es(/^(?:guarda|anade|agrega|pon)\w* .*(?:ver )?(?:mas tarde|para despues|para luego)$/)) return { t: 'accion', a: 'lista', lista: 'WL', dice: 'Guardado en Ver más tarde' };
  if (es(/^suscribe\w*|^suscribirme/)) return { t: 'accion', a: 'suscribir', dice: 'Suscrito al canal' };

  // --- Otras funciones ---
  if (es(/(?:que (?:puedo ver|veo|vemos|miro)|recomienda\w*|sugiere\w*|(?:pon|ponme|busca\w*) algo(?: para ver| bueno)?$)/)) {
    const m = duracion(s);
    return { t: 'quever', ...(m ? { minutos: m } : {}) };
  }
  if (es(/^(?:sigue|seguir|continua|pasalo|pasa)\w* .*(?:en el|al) (?:telefono|celular|movil|cel)$/)) return { t: 'handoff', dice: 'Siguiendo en el teléfono' };
  if (es(/^(?:vaci|limpi|borr)\w* la cola$/)) return { t: 'cola.vaciar', confirmar: '¿Vaciar toda la cola?', dice: 'Cola vacía' };
  const ab = s.match(/^(?:abre|abrir|ve a|entra a|entra en|pon) (.+)$/);
  if (ab) for (const [re, id] of SITIOS) if (ab[1].replace(re, '').replace(/\b(?:el|la|en|tele|tv)\b/g, '').trim() === '' && re.test(ab[1])) return { t: 'abrir', sitio: id };

  // --- Buscar o poner algo ---
  let sitio = null;
  for (const [re, id] of SITIOS) {
    const r = new RegExp(`(?: en| de| desde)? ${re.source.replace(/^\\b/, '')}$`);
    if (r.test(s)) { sitio = id; s = s.replace(r, '').trim(); break; }
  }
  const bus = s.match(/^(?:busca\w*|encuentra\w*)(?: (?:videos?|el anime|anime|la serie|canciones) (?:de |sobre )?)? ?(.+)$/);
  if (bus) return { t: 'buscar', q: bus[1].trim(), sitio: /^busca\w* (?:el )?anime /.test(s) ? 'crunchyroll' : sitio };
  const cola = /(?: a la cola| en la cola| en cola| despues| a continuacion)$/.test(s);
  const pon = s.match(/^(?:pon\w*|reproduce\w*|reproducir|quiero ver|quiero escuchar|quiero oir|ver|toca|mira|anade|agrega|mete|encola) (.+)$/);
  if (!pon) return null;
  let q = pon[1].replace(/(?: a la cola| en la cola| en cola| despues| a continuacion)$/, '').trim();
  const doblado = /\b(?:doblad[oa]|en espanol|en latino|latino)$/.test(q);
  q = q.replace(/ ?\b(?:doblad[oa](?: al espanol)?|en espanol|en latino|latino|subtitulad[oa])$/, '').trim();
  let ep = null, temporada = null, m;
  const EP = '(?:episodio|capitulo|cap)', TE = 'temporada';
  if ((m = q.match(new RegExp(`${TE} (${NUM})`)))) { temporada = numero(m[1]); q = q.replace(m[0], ' '); }
  else if ((m = q.match(new RegExp(`(?:la )?(${NUM}) ${TE}`)))) { temporada = numero(m[1]); q = q.replace(m[0], ' '); }
  if ((m = q.match(new RegExp(`${EP}(?: numero)? (${NUM})`)))) { ep = numero(m[1]); q = q.replace(m[0], ' '); }
  else if ((m = q.match(new RegExp(`(?:el )?(${NUM}) ${EP}`)))) { ep = numero(m[1]); q = q.replace(m[0], ' '); }
  const musica = /^(?:musica|canciones|la cancion|el tema|una cancion)\b/.test(q) || /^(?:quiero escuchar|quiero oir|toca)/.test(s);
  const anime = /^(?:el |un )?anime /.test(q);
  q = q.replace(/\s+/g, ' ').trim().replace(/^(?:el |un )?anime (?:de )?/, '').replace(/^(?:videos? de|un video de|el video de|la serie|la cancion|el tema|una cancion de|canciones de|musica de) /, '')
    .replace(/^(?:el|la) de (?=\S)/, '').replace(/^de (?=\S)/, '').replace(/(?: de la| de| del| la| el| en)+$/, '').trim();
  if (!q) return null;
  if (!sitio && musica) sitio = 'ytmusic';
  if (sitio === 'netflix' || sitio === 'disney') return { t: 'buscar', q, sitio };
  if (sitio === 'crunchyroll' || (!sitio && (ep || temporada || anime || doblado))) {
    return { t: 'anime', q, ...(ep ? { ep } : {}), ...(temporada ? { temporada } : {}), ...(doblado ? { doblado } : {}), ...(cola ? { cola } : {}) };
  }
  // «pon X» a secas: puede ser un anime o un video; se decide al buscar.
  return { t: 'poner', q: q + (ep ? ' episodio ' + ep : ''), ...(sitio ? { sitio } : {}), ...(cola ? { cola } : {}) };
}
