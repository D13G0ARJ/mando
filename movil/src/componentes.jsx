// Piezas compartidas: hoja de acciones para la cola y miniaturas de video.
import { useEffect, useState } from 'react';
import { Play, ListStart, ListEnd, X, Tv } from 'lucide-react';
import { send, enCola } from './conexion';
import { toque } from './nativo';
import { AccionesYT, idDeVideo } from './youtube';

// Maratón: el primero empieza ya y los demás quedan en la cola, en orden.
export function maraton(lista) {
  const items = lista.map(({ url, title, channel, thumb, duration }) => ({ url, title, channel, thumb, duration }));
  send({ t: 'marathon', items });
}

// Hoja inferior para decidir qué hacer con un video.
export function HojaCola({ item, cerrar, alReproducir }) {
  useEffect(() => {
    const f = (e) => { if (e.key === 'Escape') cerrar(); };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, [cerrar]);
  if (!item) return null;
  const hacer = (mode) => {
    toque(true);
    if (mode === 'now') { send({ t: 'open', url: item.url }); alReproducir?.(); }
    else enCola(item, mode);
    cerrar();
  };
  return (
    <div className="velo" data-escape onClick={cerrar}>
      <div className="hoja" onClick={(e) => e.stopPropagation()}>
        <div className="hoja-cab">
          {item.thumb && <div className="hoja-mini" style={{ backgroundImage: `url("${item.thumb}")` }} />}
          <div className="grow">
            <b>{item.title || 'Video'}</b>
            {item.channel && <small>{item.channel}</small>}
          </div>
          <button className="hoja-x" onClick={cerrar} aria-label="Cerrar"><X size={20} /></button>
        </div>
        <button className="hoja-op" onClick={() => hacer('now')}><Play size={20} /><span>Reproducir ahora</span></button>
        {item.siguientes?.length > 0 && (
          <button className="hoja-op" onClick={() => { toque(true); maraton([item, ...item.siguientes]); alReproducir?.(); cerrar(); }}>
            <Tv size={20} /><span>Maratón desde aquí<small className="hoja-sub">Este y los {item.siguientes.length} siguientes, uno tras otro</small></span>
          </button>
        )}
        <button className="hoja-op" onClick={() => hacer('next')}><ListStart size={20} /><span>Reproducir a continuación</span></button>
        <button className="hoja-op" onClick={() => hacer('end')}><ListEnd size={20} /><span>Añadir al final de la cola</span></button>
        {idDeVideo(item.url) && <AccionesYT url={item.url} chId={item.chId} alIr={cerrar} />}
      </div>
    </div>
  );
}

// Fila de video reutilizable (búsqueda, biblioteca, cola).
export function FilaVideo({ v, onClick, onMas, extra }) {
  return (
    <div className="res">
      <button className="res-cuerpo" onClick={onClick}>
        <div className="mini" style={{ backgroundImage: v.thumb ? `url("${v.thumb}")` : undefined }}>
          {v.duration && <span className={/VIVO|LIVE/i.test(v.duration) ? 'dur vivo' : 'dur'}>{v.duration}</span>}
          {v.progress > 0 && <span className="avance" style={{ transform: `scaleX(${v.progress})` }} />}
        </div>
        <div className="grow">
          <b>{v.title}</b>
          {v.channel && <small>{v.channel}</small>}
          {(v.meta || v.views || v.age) && <small>{v.meta || [v.views, v.age].filter(Boolean).join(' · ')}</small>}
        </div>
      </button>
      {extra}
      {onMas && <button className="res-mas" onClick={onMas} aria-label="Opciones"><span /><span /><span /></button>}
    </div>
  );
}

// Aviso breve que aparece abajo.
export function useToasts(onToast) {
  const [lista, setLista] = useState([]);
  useEffect(() => onToast((text) => {
    const id = Math.random();
    setLista((l) => [...l.slice(-2), { id, text }]);
    setTimeout(() => setLista((l) => l.filter((x) => x.id !== id)), 2600);
  }), [onToast]);
  return lista;
}
