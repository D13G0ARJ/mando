import { useRef, useState } from 'react';
import { GripVertical, Trash2, Play, ListVideo, Share2, Compass, SkipForward, Heart } from 'lucide-react';
import { TarjetaFiesta } from '../fiesta';
import { useMando, send } from '../conexion';
import { toque } from '../nativo';

export default function Cola({ irA }) {
  const { queue, np } = useMando();
  const [arrastre, setArrastre] = useState(null); // { qid, from, to, dy }
  const [confirmarVaciar, setConfirmarVaciar] = useState(false);
  const alto = useRef(84);
  const lista = useRef(null);

  function empezar(e, qid, i) {
    e.preventDefault();
    const row = e.currentTarget.closest('.cola-fila');
    alto.current = row ? row.getBoundingClientRect().height + 8 : 84;
    const y0 = e.clientY;
    toque(true);
    setArrastre({ qid, from: i, to: i, dy: 0 });
    const mover = (ev) => {
      const dy = ev.clientY - y0;
      const to = Math.max(0, Math.min(queue.length - 1, i + Math.round(dy / alto.current)));
      setArrastre((a) => (a ? { ...a, dy, to } : a));
    };
    const soltar = () => {
      window.removeEventListener('pointermove', mover);
      window.removeEventListener('pointerup', soltar);
      window.removeEventListener('pointercancel', soltar);
      setArrastre((a) => {
        if (a && a.to !== a.from) { toque(); send({ t: 'queue.move', qid: a.qid, to: a.to }); }
        return null;
      });
    };
    window.addEventListener('pointermove', mover);
    window.addEventListener('pointerup', soltar);
    window.addEventListener('pointercancel', soltar);
  }

  // Desplazamiento visual de las demás filas mientras se arrastra una.
  function desplazamiento(i) {
    if (!arrastre) return 0;
    const { from, to } = arrastre;
    if (i === from) return arrastre.dy;
    if (from < to && i > from && i <= to) return -alto.current;
    if (from > to && i < from && i >= to) return alto.current;
    return 0;
  }

  if (!queue.length) {
    return (
      <div className="pantalla cola">
        <TarjetaFiesta />
        <div className="vacio">
          <div className="vacio-ico"><ListVideo size={30} /></div>
          <h2>La cola está vacía</h2>
          <p>Cuando termine lo que estás viendo, se reproduce lo siguiente de la cola en lugar de lo que elija YouTube.</p>
          <div className="pasos-cola">
            <div><Compass size={18} /><span>En <b>Explorar</b>, toca los tres puntos de un video</span></div>
            <div><Share2 size={18} /><span>En la app de YouTube: <b>Compartir → Mando</b></span></div>
          </div>
          <button className="boton" onClick={() => irA('explorar')}>Ir a Explorar</button>
        </div>
      </div>
    );
  }

  return (
    <div className="pantalla cola">
      <TarjetaFiesta />
      <div className="cola-cab">
        <div>
          <h2>A continuación</h2>
          <small>{queue.length === 1 ? '1 video' : `${queue.length} videos`}{np ? ' · después de lo actual' : ''}</small>
        </div>
        <div className="cola-acciones">
          <button className="chip" onClick={() => { toque(true); send({ t: 'queue.next' }); irA('control'); }}><SkipForward size={15} />Saltar a la cola</button>
          <button className="chip sutil" onClick={() => setConfirmarVaciar(true)}>Vaciar</button>
        </div>
      </div>
      <div className="cola-lista" ref={lista}>
        {queue.map((v, i) => {
          const dy = desplazamiento(i);
          const activo = arrastre && arrastre.qid === v.qid;
          return (
            <div key={v.qid} className={'cola-fila' + (activo ? ' arrastrando' : '')}
              style={{ transform: dy ? `translateY(${dy}px)` : undefined, transition: activo ? 'none' : undefined }}>
              <span className="cola-num">{i + 1}</span>
              <button className="cola-cuerpo" onClick={() => { toque(true); send({ t: 'queue.play', qid: v.qid }); irA('control'); }}>
                <div className="mini" style={{ backgroundImage: v.thumb ? `url("${v.thumb}")` : undefined }}>
                  {!v.thumb && <Play size={18} />}
                  <span className={'punto-sitio ' + v.site} />
                </div>
                <div className="grow">
                  <b>{v.title}</b>
                  <small>
                    {v.por ? <span className="cola-por">de {v.por}</span> : (v.channel || (v.site === 'crunchyroll' ? 'Crunchyroll' : v.site === 'youtube' ? 'YouTube' : ''))}
                    {v.votos > 0 && <span className="cola-votos"><Heart size={11} fill="currentColor" />{v.votos}</span>}
                  </small>
                </div>
              </button>
              <button className="cola-quitar" onClick={() => { toque(); send({ t: 'queue.remove', qid: v.qid }); }} aria-label="Quitar"><Trash2 size={18} /></button>
              <span className="cola-asa" onPointerDown={(e) => empezar(e, v.qid, i)} aria-label="Arrastrar para reordenar"><GripVertical size={20} /></span>
            </div>
          );
        })}
      </div>

      {confirmarVaciar && (
        <div className="velo" onClick={() => setConfirmarVaciar(false)}>
          <div className="dialogo" onClick={(e) => e.stopPropagation()}>
            <h3>¿Vaciar la cola?</h3>
            <p>Se quitarán los {queue.length} videos. Lo que se está reproduciendo sigue igual.</p>
            <div className="dialogo-botones">
              <button className="boton" onClick={() => setConfirmarVaciar(false)}>Cancelar</button>
              <button className="boton primario" onClick={() => { toque(true); send({ t: 'queue.clear' }); setConfirmarVaciar(false); }}>Vaciar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
