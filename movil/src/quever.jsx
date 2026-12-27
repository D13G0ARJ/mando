// «¿Qué veo hoy?»: tres propuestas según el tiempo que tengas y lo que sueles ver. Las elige el PC.
import { useEffect, useRef, useState } from 'react';
import { X, Dices, Play, Sparkles, ChevronRight } from 'lucide-react';
import { request, send, useMando } from './conexion';
import { toque } from './nativo';
import { abrirHoja, navegar } from './navegar';
import { useEscape } from './youtube';
import { HojaCola } from './componentes';

const TIEMPOS = [[0, 'Sin prisa'], [20, '20 min'], [45, '45 min'], [90, '1 h 30']];
const ERR = {
  noext: 'Falta la extensión de Mando en el navegador del PC.', offline: 'Sin conexión con el PC.',
  vacio: 'No encontré nada. Revisa que tengas la sesión iniciada en YouTube o Crunchyroll en el PC.',
};

export function BotonQueVer() {
  const { ext, status } = useMando();
  if (!ext || status !== 'online') return null;
  return (
    <button className="fila-atajo" onClick={() => { toque(); abrirHoja('quever'); }}>
      <Dices size={20} />
      <span className="grow"><b>¿Qué veo hoy?</b><small>Tres ideas según tu tiempo y lo que sueles ver</small></span>
      <ChevronRight size={18} />
    </button>
  );
}

export function HojaQueVer({ minutos: inicial = 0, cerrar }) {
  const [min, setMin] = useState(inicial || 0);
  const [r, setR] = useState(null); // null = cargando
  const [mas, setMas] = useState(null);
  const vistas = useRef([]);
  const pedido = useRef(0);
  useEscape(cerrar);
  const tiempos = inicial && !TIEMPOS.some(([m]) => m === inicial) ? [...TIEMPOS, [inicial, inicial + ' min']] : TIEMPOS;

  async function pedir(m, otras) {
    const n = ++pedido.current;
    if (!otras) vistas.current = [];
    setR(null);
    let x = await request('sugerir', { minutos: m || undefined, excluir: vistas.current }, 'sugerencias', 45000).catch((e) => ({ items: [], error: e.message }));
    // Se acabaron las ideas nuevas: se vuelve a empezar.
    if (otras && !x.error && !x.items.length) {
      vistas.current = [];
      x = await request('sugerir', { minutos: m || undefined, excluir: [] }, 'sugerencias', 45000).catch((e) => ({ items: [], error: e.message }));
    }
    if (n !== pedido.current) return;
    vistas.current.push(...(x.items || []).map((v) => v.url));
    setR(x);
  }
  useEffect(() => { pedir(min); }, [min]);
  const poner = (v) => { toque(true); send({ t: 'open', url: v.url }); cerrar(); navegar('control'); };

  return (
    <div className="velo" data-escape onClick={cerrar}>
      <div className="hoja quever" role="dialog" aria-label="¿Qué veo hoy?" onClick={(e) => e.stopPropagation()}>
        <div className="hoja-cab">
          <div className="grow"><b>¿Qué veo hoy?</b><small>¿Cuánto tiempo tienes?</small></div>
          <button className="hoja-x" onClick={cerrar} aria-label="Cerrar"><X size={20} /></button>
        </div>
        <div className="filtros">
          {tiempos.map(([m, t]) => <button key={m} className={m === min ? 'on' : ''} aria-pressed={m === min} onClick={() => { toque(); setMin(m); }}>{t}</button>)}
        </div>
        <div className="quever-lista" aria-busy={!r}>
          {!r && [0, 1, 2].map((i) => <div key={i} className="quever-item esqueleto"><div className="mini" /><div className="grow"><i /><i /></div></div>)}
          {r && !r.items?.length && <p className="act-texto">{ERR[r.error] || (min ? 'Nada que quepa en ese tiempo. Prueba con más.' : 'No se pudo cargar. Inténtalo de nuevo.')}</p>}
          {r?.items?.map((v) => (
            <div key={v.url} className="quever-item">
              <button className="quever-ver" onClick={() => poner(v)}>
                <div className="mini" style={{ backgroundImage: v.thumb ? `url("${v.thumb}")` : undefined }}>
                  <span className="quever-play"><Play size={18} fill="currentColor" strokeWidth={0} /></span>
                  {v.minutos && <span className="dur">{v.minutos} min</span>}
                  {v.progress > 0.02 && <span className="avance" style={{ transform: `scaleX(${v.progress})` }} />}
                </div>
                <div className="grow">
                  <b>{v.tipo === 'inicio' || v.tipo === 'subs' || v.tipo === 'tarde' ? v.title : v.channel || v.title}</b>
                  <small>{v.tipo === 'inicio' || v.tipo === 'subs' || v.tipo === 'tarde' ? v.channel : [v.meta, v.title].filter(Boolean).join(' · ')}</small>
                  <em><Sparkles size={12} />{v.motivo}</em>
                </div>
              </button>
              <button className="res-mas" onClick={() => { toque(); setMas(v); }} aria-label="Opciones"><span /><span /><span /></button>
            </div>
          ))}
        </div>
        <button className="boton sutil quever-otras" disabled={!r} onClick={() => { toque(); pedir(min, true); }}><Dices size={17} />Otras tres</button>
      </div>
      {mas && <div onClick={(e) => e.stopPropagation()}><HojaCola item={mas} cerrar={() => setMas(null)} alReproducir={() => { cerrar(); navegar('control'); }} /></div>}
    </div>
  );
}
