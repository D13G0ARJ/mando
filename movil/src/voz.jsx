// Órdenes de voz: escucha, muestra qué entendió y lo hace. Si no lo entiende, se puede corregir escribiendo.
import { useEffect, useRef, useState } from 'react';
import { Mic, X, Send, Search, Check, CircleAlert } from 'lucide-react';
import { request, send, enCola, toast, getState, reconnectNow } from './conexion';
import { dictar, encenderPc, nativo, toque } from './nativo';
import { abrirHoja, navegar } from './navegar';
import { interpretar } from './ordenes';
import { accionYT, idDeVideo, useEscape } from './youtube';
import { FilaVideo } from './componentes';

const SITIO_URL = {
  youtube: 'https://www.youtube.com/', ytmusic: 'https://music.youtube.com/', crunchyroll: 'https://www.crunchyroll.com/',
  netflix: 'https://www.netflix.com/browse', disney: 'https://www.disneyplus.com/home',
};
const NOMBRE = { youtube: 'YouTube', ytmusic: 'YouTube Music', crunchyroll: 'Crunchyroll', netflix: 'Netflix', disney: 'Disney+' };
export const EJEMPLOS = [
  'Pon One Piece episodio 5', 'Pon música de Shakira', 'Sube el volumen', 'Adelanta 30 segundos',
  'Apaga la PC en 30 minutos', '¿Qué puedo ver en media hora?', 'Guárdalo para ver más tarde', 'Salta la intro',
];

const lib = (kind, arg, ms = 30000) => request('lib', { kind, arg }, 'lib.result', ms);
const buscarYT = async (q) => ((await request('yt.search', { q }, 'yt.results', 15000)).items || []).filter((v) => v.duration);

// Ejecuta una orden. Devuelve { ok: texto } | { mal: texto, q?, opciones? }; `paso` va contando lo que hace.
async function ejecutar(o, paso) {
  const st = getState();
  if (o.t === 'encender') {
    if (st.status === 'online') return { ok: 'El PC ya está encendido' };
    const ok = await encenderPc(st.pc?.wake);
    setTimeout(reconnectNow, 4000);
    return ok ? { ok: 'Señal enviada. El PC tarda unos segundos en despertar.' } : { mal: 'No se pudo enviar la señal para encenderlo' };
  }
  if (st.status !== 'online') return { mal: 'Sin conexión con el PC' };
  switch (o.t) {
    case 'player':
      if (!st.np && o.a !== 'play') return { mal: 'Ahora no hay nada reproduciéndose' };
      send({ t: 'player', a: o.a, v: o.v });
      return { ok: o.dice };
    case 'volumen': { const { t, dice, ...v } = o; send({ t: 'volume', ...v }); return { ok: dice }; }
    case 'power': send({ t: 'power', a: o.a, minutes: o.minutes }); return { ok: o.dice };
    case 'handoff':
      if (!st.np) return { mal: 'Ahora no hay nada reproduciéndose' };
      send({ t: 'handoff' }); return { ok: o.dice };
    case 'cola.vaciar': send({ t: 'queue.clear' }); return { ok: o.dice };
    case 'quever': abrirHoja('quever', { minutos: o.minutos }); return { cambio: true };
    case 'abrir': send({ t: 'open', url: SITIO_URL[o.sitio] }); navegar('explorar', { sitio: o.sitio }); return { ok: 'Abriendo ' + NOMBRE[o.sitio] + ' en la TV' };
    case 'accion': {
      const video = st.np?.site === 'youtube' ? idDeVideo(st.np.url) : null;
      if (!video) return { mal: 'Eso funciona cuando hay un video de YouTube en la TV' };
      let canal;
      if (o.a === 'suscribir') {
        paso('Buscando el canal…');
        canal = (await lib('yt.estado', { video })).estado?.canal?.id;
        if (!canal) return { mal: 'No pude encontrar el canal' };
      }
      return (await accionYT({ a: o.a, on: true, lista: o.lista, video: canal ? undefined : video, canal })) ? { ok: o.dice } : { mal: 'YouTube no lo guardó' };
    }
    case 'buscar': {
      if (o.sitio === 'netflix') { send({ t: 'open', url: 'https://www.netflix.com/search?q=' + encodeURIComponent(o.q) }); return { ok: 'Búsqueda abierta en Netflix' }; }
      if (o.sitio === 'disney') { send({ t: 'open', url: 'https://www.disneyplus.com/search' }); return { ok: 'Disney+ abierto: escribe la búsqueda con el Touchpad' }; }
      if (o.sitio === 'crunchyroll') navegar('explorar', { sitio: 'crunchyroll', vista: { kind: 'cr.search', arg: o.q, label: o.q } });
      else navegar('explorar', { sitio: o.sitio || 'youtube', buscar: o.q });
      return { ok: null };
    }
    case 'anime': {
      const nombre = o.ep ? `${o.q}, episodio ${o.ep}` : o.q;
      paso(`Buscando ${nombre} en Crunchyroll…`);
      const r = await lib('cr.find', { q: o.q, ep: o.ep, temporada: o.temporada, doblado: o.doblado }, 40000);
      if (r.items?.length && !r.error) return poner(r.items[0], o.cola);
      if (r.error === 'noep') return { mal: `No encontré ese episodio de ${r.title || o.q}`, q: o.q, sitio: 'crunchyroll' };
      if (r.error === 'login') return { mal: 'Inicia sesión en Crunchyroll en el navegador del PC' };
      if (r.error !== 'nada') return { mal: 'Crunchyroll no respondió. Inténtalo de nuevo.' };
      return { mal: r.items?.length ? `No encontré «${o.q}» exacto. ¿Es una de estas?` : `No encontré «${o.q}» en Crunchyroll`, opciones: r.items, orden: o, q: o.q + (o.ep ? ' episodio ' + o.ep : '') };
    }
    case 'poner': {
      paso(`Buscando ${o.q}…`);
      const [cr, yt] = await Promise.all([o.sitio ? null : lib('cr.find', { q: o.q }, 20000).catch(() => null), buscarYT(o.q).catch(() => [])]);
      if (cr?.exacto && cr.items?.length) return poner(cr.items[0], o.cola);
      if (!yt.length) return { mal: `No encontré «${o.q}»`, q: o.q };
      const v = yt[0];
      return poner({ ...v, url: (o.sitio === 'ytmusic' ? 'https://music.youtube.com/watch?v=' : 'https://www.youtube.com/watch?v=') + v.id }, o.cola);
    }
  }
  return { mal: 'No sé hacer eso todavía' };
}

function poner(v, cola) {
  const nombre = /crunchyroll/.test(v.url) ? [v.channel, v.meta].filter(Boolean).join(' · ') : v.title;
  if (cola) { enCola(v, 'end'); return { ok: 'A la cola: ' + nombre }; }
  send({ t: 'open', url: v.url });
  navegar('control');
  return { ok: 'Poniendo ' + nombre };
}

// Toca el micrófono: escucha y ejecuta. Lo rápido (pausa, volumen…) solo muestra un aviso breve.
export async function escuchar() {
  toque(true);
  const texto = nativo ? await dictar('Dime qué hago: «pon One Piece episodio 5»') : '';
  if (texto === null) return;          // se cerró sin decir nada
  if (texto === undefined || texto === '') { abrirHoja('voz', { texto: '' }); return; }
  const o = interpretar(texto);
  if (o && !o.confirmar && ['player', 'volumen', 'abrir', 'buscar', 'quever', 'handoff', 'encender'].includes(o.t)) {
    const r = await ejecutar(o, () => {}).catch(() => ({ mal: 'No se pudo hacer. Inténtalo de nuevo.' }));
    if (r.ok || r.mal) toast(r.ok || r.mal);
    return;
  }
  abrirHoja('voz', { texto });
}

export function BotonVoz() {
  return <button className="chip mic-barra" onClick={escuchar} aria-label="Orden de voz"><Mic size={18} /></button>;
}

export function HojaVoz({ texto: inicial = '', cerrar }) {
  const [texto, setTexto] = useState(inicial);
  const [st, setSt] = useState({ fase: 'libre' }); // libre | haciendo | confirmar | ok | mal
  const turno = useRef(0);
  const input = useRef(null);
  useEscape(cerrar);
  useEffect(() => { if (inicial) hacer(inicial); else setTimeout(() => input.current?.focus(), 250); return () => { turno.current++; }; }, []);

  async function hacer(t, orden) {
    const o = orden || interpretar(t);
    const n = ++turno.current;
    if (!o) { setSt({ fase: 'mal', msg: 'No entendí esa orden', q: t.trim() }); return; }
    if (o.confirmar && !orden) { setSt({ fase: 'confirmar', msg: o.confirmar, orden: o }); return; }
    setSt({ fase: 'haciendo', msg: 'Un momento…' });
    let r;
    try { r = await ejecutar(o, (msg) => n === turno.current && setSt({ fase: 'haciendo', msg })); } catch { r = { mal: 'No se pudo hacer. Inténtalo de nuevo.' }; }
    if (n !== turno.current || r.cambio) return;
    if (r.mal) { setSt({ fase: 'mal', msg: r.mal, ...r }); return; }
    if (r.ok) toast(r.ok);
    cerrar();
  }
  async function otra() {
    toque(true);
    if (!nativo) { input.current?.focus(); return; }
    const t = await dictar('Dime qué hago');
    if (t) { setTexto(t); hacer(t); }
  }
  const enviar = (e) => { e.preventDefault(); if (texto.trim()) { toque(); input.current?.blur(); hacer(texto); } };

  return (
    <div className="velo" data-escape onClick={cerrar}>
      <div className="hoja hoja-voz" role="dialog" aria-label="Orden de voz" onClick={(e) => e.stopPropagation()}>
        <div className="hoja-cab">
          <div className="grow"><b>Dime qué hago</b><small>Habla o escribe la orden</small></div>
          <button className="hoja-x" onClick={cerrar} aria-label="Cerrar"><X size={20} /></button>
        </div>
        <form className="buscador" onSubmit={enviar}>
          <input ref={input} value={texto} placeholder="Pon One Piece episodio 5" enterKeyHint="go" autoCorrect="off" spellCheck={false}
            onChange={(e) => { setTexto(e.target.value); if (st.fase !== 'haciendo') setSt({ fase: 'libre' }); }} aria-label="Orden" />
          {texto && <button type="submit" aria-label="Hacer"><Send size={18} /></button>}
          {nativo && <button type="button" className="mic" onClick={otra} aria-label="Hablar"><Mic size={19} /></button>}
        </form>
        <div aria-live="polite">
          {st.fase === 'haciendo' && <p className="voz-estado"><span className="voz-ondas"><i /><i /><i /></span>{st.msg}</p>}
          {st.fase === 'mal' && <p className="voz-estado mal"><CircleAlert size={17} />{st.msg}</p>}
        </div>
        {st.fase === 'confirmar' && (
          <>
            <p className="voz-estado">{st.msg}</p>
            <div className="voz-botones">
              <button className="boton sutil" onClick={cerrar}>No</button>
              <button className="boton primario" onClick={() => { toque(true); hacer(texto, st.orden); }}><Check size={17} />Sí</button>
            </div>
          </>
        )}
        {st.fase === 'mal' && st.opciones?.length > 0 && (
          <div className="resultados">
            {st.opciones.map((v) => <FilaVideo key={v.id} v={v} onClick={() => { toque(); hacer(texto, { ...st.orden, q: v.title }); }} />)}
          </div>
        )}
        {st.fase === 'mal' && st.q && (st.sitio ? [st.sitio] : ['crunchyroll', 'youtube']).map((sitio) => (
          <button key={sitio} className="hoja-op" onClick={() => {
            toque(); cerrar();
            if (sitio === 'crunchyroll') navegar('explorar', { sitio: 'crunchyroll', vista: { kind: 'cr.search', arg: st.q, label: st.q } });
            else navegar('explorar', { sitio: 'youtube', buscar: st.q });
          }}><Search size={20} /><span>Buscar «{st.q}» en {NOMBRE[sitio]}</span></button>
        ))}
        {(st.fase === 'libre' || (st.fase === 'mal' && !st.opciones?.length)) && (
          <>
            <h4 className="hoja-sec">Prueba con</h4>
            <div className="voz-ejemplos">
              {EJEMPLOS.map((e) => <button key={e} onClick={() => { toque(); setTexto(e); setSt({ fase: 'libre' }); }}>{e}</button>)}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
