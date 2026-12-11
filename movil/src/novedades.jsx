// "Esta semana" en Crunchyroll: episodios nuevos de las series que sigues y cuándo salen los próximos.
// Los calcula el PC (con la extensión) cada 2 horas; también avisa con una notificación.
import { useEffect, useState } from 'react';
import { CalendarDays, BellRing } from 'lucide-react';
import { useMando, request } from './conexion';
import { toque } from './nativo';

const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];

function haceCuanto(t) {
  const h = (Date.now() - t) / 3600000;
  if (h < 1) return 'Recién salido';
  if (h < 24) return `Hace ${Math.floor(h)} h`;
  const d = Math.floor(h / 24);
  return d === 1 ? 'Ayer' : `Hace ${d} días`;
}

function cuando(t) {
  const f = new Date(t), hoy = new Date();
  const dias = Math.round((new Date(f.getFullYear(), f.getMonth(), f.getDate()) - new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate())) / 86400000);
  const hora = f.toLocaleTimeString('es', { hour: 'numeric', minute: '2-digit' });
  return { dia: dias === 0 ? 'Hoy' : dias === 1 ? 'Mañana' : DIAS[f.getDay()], num: f.getDate(), hora, hoy: dias === 0 };
}

export function EstaSemana({ alTocar }) {
  const { novedades, status, ext } = useMando();
  const [cargando, setCargando] = useState(false);
  useEffect(() => {
    if (status !== 'online' || !ext) return;
    if (novedades && Date.now() - (novedades.at || 0) < 30 * 60000) return;
    setCargando(true);
    request('novedades', {}, 'novedades', 90000).catch(() => {}).finally(() => setCargando(false));
  }, [status, ext]);

  const items = novedades?.items || [];
  const proximos = novedades?.proximos || [];
  if (!novedades) {
    return cargando ? (
      <section className="semana">
        <div className="carrusel-cab"><h3>Esta semana</h3></div>
        <p className="semana-vacia">Buscando episodios nuevos de tus series…</p>
      </section>
    ) : null;
  }
  if (!items.length && !proximos.length) return null;

  return (
    <section className="semana">
      <div className="carrusel-cab">
        <h3>Esta semana</h3>
        <span className="semana-sub"><BellRing size={13} />Te aviso cuando salga</span>
      </div>

      {items.length > 0 && (
        <div className="carrusel-fila ancho">
          {items.slice(0, 12).map((v) => (
            <button key={v.id} className="c-item" onClick={() => { toque(); alTocar(v); }}>
              <div className="c-img" style={{ backgroundImage: `url("${v.thumb}")` }}>
                <span className="c-nuevo">Nuevo</span>
                {v.meta && <span className="c-meta">{v.meta}</span>}
              </div>
              <b>{v.serie || v.channel}</b>
              <small>{haceCuanto(v.fecha)} · {v.title}</small>
            </button>
          ))}
        </div>
      )}

      {proximos.length > 0 && (
        <div className="proximos">
          {proximos.slice(0, 6).map((p) => {
            const c = cuando(p.fecha);
            return (
              <div key={p.seriesId + p.fecha} className={'proximo' + (c.hoy ? ' hoy' : '')}>
                <div className="proximo-dia"><small>{c.dia}</small><b>{c.num}</b></div>
                <div className="grow">
                  <b>{p.serie}</b>
                  <small>{p.episodio != null ? `Episodio ${p.episodio} · ` : ''}{p.estimado ? 'hacia las ' : 'a las '}{c.hora}</small>
                </div>
                {p.estimado && <span className="proximo-aprox" title="Calculado a partir del último episodio">aprox.</span>}
              </div>
            );
          })}
          <p className="semana-pie"><CalendarDays size={13} />Según las series de tu lista y lo que viste hace poco ({novedades.siguiendo || 0}).</p>
        </div>
      )}
    </section>
  );
}
