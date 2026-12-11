// "Seguir en el teléfono": la TV se pausa y el video sigue en la app de YouTube / Crunchyroll del
// teléfono, en el mismo segundo. Al volver, "Seguir en la TV" lo retoma por donde vas.
import { useEffect, useState } from 'react';
import { Smartphone, Tv, X } from 'lucide-react';
import { useMando, send } from './conexion';
import { toque } from './nativo';
import { fmt } from './pantallas/Control';

export function BannerHandoff() {
  const { handoff } = useMando();
  const [, tick] = useState(0);
  useEffect(() => {
    if (!handoff) return;
    const t = setInterval(() => tick((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, [handoff]);
  if (!handoff) return null;
  const pasado = (Date.now() - handoff.at) / 1000;
  const cr = handoff.site === 'crunchyroll';
  const estimado = handoff.live ? null : Math.min(handoff.time + pasado, handoff.duration || Infinity);
  const minutos = Math.floor(pasado / 60);
  return (
    <section className="handoff" aria-live="polite">
      <div className="handoff-cab">
        <span className="handoff-ico"><Smartphone size={18} /></span>
        <div className="grow">
          <b>Lo sigues en el teléfono</b>
          <small>{minutos < 1 ? 'Hace un momento' : `Hace ${minutos} min`} · la TV está en pausa</small>
        </div>
        <button className="hoja-x" onClick={() => { toque(); send({ t: 'handoff.cerrar' }); }} aria-label="Olvidar"><X size={18} /></button>
      </div>
      <div className="handoff-video">
        {handoff.artwork && <span className="handoff-mini" style={{ backgroundImage: `url("${handoff.artwork}")` }} />}
        <div className="grow">
          <b>{handoff.title}</b>
          {handoff.subtitle && <small>{handoff.subtitle}</small>}
        </div>
      </div>
      <button className="boton primario handoff-volver" onClick={() => { toque(true); send({ t: 'handoff.volver', modo: 'estimado' }); }}>
        <Tv size={18} />Seguir en la TV{cr ? '' : estimado != null ? ` · ${fmt(estimado)}` : ''}
      </button>
      {cr ? (
        <p className="handoff-nota">Crunchyroll recuerda por dónde ibas en el teléfono y sigue desde ahí.</p>
      ) : !handoff.live && (
        <button className="handoff-alt" onClick={() => { toque(); send({ t: 'handoff.volver', modo: 'tv' }); }}>
          Desde donde quedó en la TV ({fmt(handoff.time)})
        </button>
      )}
    </section>
  );
}
