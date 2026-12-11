// "Tu resumen": cuánto viste, qué, cuándo y tu racha, con una tarjeta para compartir en historias.
// Los datos los cuenta el PC (solo el tiempo en que algo suena de verdad, sin anuncios).
import { useEffect, useState } from 'react';
import { Sparkles, Flame, X, Share2, Clock, CalendarDays, Trophy, ChevronRight } from 'lucide-react';
import { useMando, request } from '../conexion';
import { toque, compartirImagen } from '../nativo';

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const COLOR = { youtube: '#ff3b3b', ytmusic: '#ff5c8a', crunchyroll: '#ff8a3d', netflix: '#e50914', disney: '#3d7bff', twitch: '#9b5cff', web: '#8a8d9a' };
const TIPO = { serie: 'Serie', canal: 'Canal', artista: 'Artista', titulo: 'Título', sitio: 'Sitio' };

export function horas(s) {
  const h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60);
  if (h === 0) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
}
const horaTxt = (h) => (h == null ? '—' : `${h}:00`);
const nombrePeriodo = (p) => (p === 'anio' ? 'este año' : MESES[new Date().getMonth()]);

function useResumen(periodo) {
  const { status } = useMando();
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (status !== 'online') return;
    let vivo = true;
    setError(false);
    request('stats', { periodo }, 'stats', 10000)
      .then((m) => { if (vivo) setDatos(m.stats); })
      .catch(() => { if (vivo) setError(true); });
    return () => { vivo = false; };
  }, [periodo, status]);
  return { datos, error };
}

// Tarjeta en la pantalla Más.
export function TarjetaResumen() {
  const { datos } = useResumen('mes');
  const [abierto, setAbierto] = useState(false);
  const top = datos?.top?.[0];
  return (
    <>
      <button className="tarjeta resumen-tarjeta" onClick={() => { toque(); setAbierto(true); }}>
        <span className="resumen-brillo" aria-hidden="true" />
        <span className="resumen-eyebrow"><Sparkles size={14} />Tu resumen de {MESES[new Date().getMonth()]}</span>
        <span className="resumen-grande">{datos ? horas(datos.segundos) : '…'}</span>
        <span className="resumen-linea">
          {datos && datos.segundos > 0
            ? <>{top ? <>Lo que más viste: <b>{top.nombre}</b></> : 'Empieza a contar desde hoy'}{datos.racha > 1 && <> · <Flame size={13} /> {datos.racha} días seguidos</>}</>
            : 'Aquí verás cuánto ves, qué y cuándo.'}
        </span>
        <span className="resumen-ver">Ver tu resumen<ChevronRight size={16} /></span>
      </button>
      {abierto && <PantallaResumen cerrar={() => setAbierto(false)} />}
    </>
  );
}

function PantallaResumen({ cerrar }) {
  const [periodo, setPeriodo] = useState('mes');
  const { datos, error } = useResumen(periodo);
  const [compartiendo, setCompartiendo] = useState(false);
  useEffect(() => {
    const f = (e) => { if (e.key === 'Escape') cerrar(); };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, []);

  async function compartir() {
    if (!datos) return;
    toque(true);
    setCompartiendo(true);
    try {
      const url = await dibujarTarjeta(datos, periodo);
      await compartirImagen(url, `Mi resumen de ${nombrePeriodo(periodo)} en Mando`);
    } finally { setCompartiendo(false); }
  }

  const max = datos?.top?.[0]?.s || 1;
  const totalSitios = (datos?.sitios || []).reduce((a, b) => a + b.s, 0) || 1;
  return (
    <div className="resumen-pantalla" role="dialog" aria-label="Tu resumen">
      <div className="resumen-barra">
        <div className="segmento">
          <button className={periodo === 'mes' ? 'on' : ''} onClick={() => { toque(); setPeriodo('mes'); }}>Este mes</button>
          <button className={periodo === 'anio' ? 'on' : ''} onClick={() => { toque(); setPeriodo('anio'); }}>Este año</button>
        </div>
        <button className="hoja-x" onClick={cerrar} aria-label="Cerrar"><X size={22} /></button>
      </div>

      {error && <p className="resumen-vacio">No se pudo leer el resumen del PC.</p>}
      {!datos && !error && <p className="resumen-vacio">Cargando…</p>}
      {datos && datos.segundos < 60 && (
        <div className="resumen-vacio">
          <Sparkles size={28} />
          <p>Todavía no hay nada que contar {periodo === 'anio' ? 'este año' : 'este mes'}.</p>
          <small>Mando cuenta el tiempo que algo suena en la TV (sin anuncios). Vuelve después de ver algo.</small>
        </div>
      )}
      {datos && datos.segundos >= 60 && (
        <>
          <section className="resumen-hero">
            <small>{periodo === 'anio' ? `En ${new Date().getFullYear()} viste` : `En ${MESES[new Date().getMonth()]} viste`}</small>
            <b>{horas(datos.segundos)}</b>
            <span>de {datos.distintos} {datos.distintos === 1 ? 'cosa distinta' : 'series, canales y artistas distintos'}, en {datos.diasViendo} {datos.diasViendo === 1 ? 'día' : 'días'}</span>
          </section>

          <div className="resumen-datos">
            <div className="dato"><Flame size={18} /><b>{datos.racha}</b><small>{datos.racha === 1 ? 'día seguido' : 'días seguidos'}{datos.rachaMax > datos.racha ? ` · récord ${datos.rachaMax}` : ''}</small></div>
            <div className="dato"><Clock size={18} /><b>{horaTxt(datos.horaPico)}</b><small>tu hora favorita</small></div>
            <div className="dato"><CalendarDays size={18} /><b>{datos.diaSemana == null ? '—' : DIAS[datos.diaSemana][0].toUpperCase() + DIAS[datos.diaSemana].slice(1)}</b><small>el día que más ves</small></div>
            {datos.mejorDia && (
              <div className="dato"><Trophy size={18} /><b>{horas(datos.mejorDia.s)}</b><small>tu récord en un día ({Number(datos.mejorDia.dia.slice(8))} de {MESES[Number(datos.mejorDia.dia.slice(5, 7)) - 1]})</small></div>
            )}
          </div>

          <section className="resumen-bloque">
            <h3>Lo que más viste</h3>
            <ol className="resumen-top">
              {datos.top.slice(0, 6).map((x, i) => (
                <li key={x.site + x.nombre}>
                  <span className="pos">{i + 1}</span>
                  <div className="grow">
                    <div className="top-fila"><b>{x.nombre}</b><span>{horas(x.s)}</span></div>
                    <div className="top-barra"><i style={{ width: Math.max(4, (x.s / max) * 100) + '%', background: COLOR[x.site] || COLOR.web }} /></div>
                    <small>{TIPO[x.tipo] || ''} · {x.dias} {x.dias === 1 ? 'día' : 'días'}</small>
                  </div>
                </li>
              ))}
            </ol>
          </section>

          <section className="resumen-bloque">
            <h3>Dónde</h3>
            <div className="sitios-barra">
              {datos.sitios.map((x) => <i key={x.site} style={{ flex: x.s, background: COLOR[x.site] || COLOR.web }} title={x.nombre} />)}
            </div>
            <ul className="sitios-lista">
              {datos.sitios.map((x) => (
                <li key={x.site}><span className="punto" style={{ background: COLOR[x.site] || COLOR.web }} />{x.nombre}<span className="grow" /><b>{Math.round((x.s / totalSitios) * 100)}%</b></li>
              ))}
            </ul>
          </section>

          <button className="boton primario resumen-compartir" disabled={compartiendo} onClick={compartir}>
            <Share2 size={18} />{compartiendo ? 'Preparando…' : 'Compartir mi resumen'}
          </button>
          <p className="resumen-nota">Se cuenta desde {new Date(datos.desde).toLocaleDateString('es', { day: 'numeric', month: 'long' })}. Los datos se quedan en tu PC.</p>
        </>
      )}
    </div>
  );
}

// ---------- Tarjeta para historias (1080 × 1920) ----------
export async function dibujarTarjeta(d, periodo) {
  try { await document.fonts.ready; } catch {}
  const W = 1080, H = 1920;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const fuente = getComputedStyle(document.body).fontFamily || 'system-ui, sans-serif';
  const f = (peso, px) => `${peso} ${px}px ${fuente}`;

  // Fondo: noche con dos luces (coral y rosa).
  g.fillStyle = '#0c0c11'; g.fillRect(0, 0, W, H);
  const luz = (x, y, r, col) => { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(12,12,17,0)'); g.fillStyle = gr; g.fillRect(0, 0, W, H); };
  luz(180, 260, 820, 'rgba(255,122,69,0.42)');
  luz(980, 1150, 900, 'rgba(255,77,141,0.30)');
  luz(300, 1800, 700, 'rgba(110,80,255,0.18)');

  const izq = 96;
  g.fillStyle = 'rgba(255,255,255,0.72)'; g.font = f(650, 40);
  g.fillText('MI RESUMEN · ' + (periodo === 'anio' ? String(new Date().getFullYear()) : MESES[new Date().getMonth()].toUpperCase()), izq, 230);

  g.fillStyle = '#ffffff'; g.font = f(800, 200);
  const h = Math.floor(d.segundos / 3600), m = Math.round((d.segundos % 3600) / 60);
  g.fillText(h > 0 ? String(h) : String(m), izq - 8, 470);
  const ancho = g.measureText(h > 0 ? String(h) : String(m)).width;
  g.font = f(700, 72); g.fillStyle = '#ff9a6b';
  g.fillText(h > 0 ? (h === 1 ? 'hora' : 'horas') : 'minutos', izq + ancho + 24, 470);
  g.fillStyle = 'rgba(255,255,255,0.75)'; g.font = f(500, 40);
  g.fillText(`viendo series, videos y música en la TV`, izq, 548);

  // Racha y hora favorita.
  const caja = (x, y, w, titulo, valor) => {
    g.fillStyle = 'rgba(255,255,255,0.08)'; redondo(g, x, y, w, 190, 36); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.62)'; g.font = f(600, 32); g.fillText(titulo, x + 36, y + 66);
    g.fillStyle = '#ffffff'; g.font = f(800, 64); g.fillText(valor, x + 36, y + 148);
  };
  caja(izq, 640, 420, 'Racha', `${d.racha} ${d.racha === 1 ? 'día' : 'días'}`);
  caja(izq + 468, 640, 420, 'Hora favorita', horaTxt(d.horaPico));

  // Top 5.
  g.fillStyle = 'rgba(255,255,255,0.62)'; g.font = f(650, 36); g.fillText('LO QUE MÁS VI', izq, 960);
  const top = d.top.slice(0, 5), max = top[0]?.s || 1;
  top.forEach((x, i) => {
    const y = 1030 + i * 150;
    g.fillStyle = i === 0 ? '#ff9a6b' : 'rgba(255,255,255,0.45)'; g.font = f(800, 56); g.fillText(String(i + 1), izq, y + 44);
    g.fillStyle = '#ffffff'; g.font = f(700, 46); g.fillText(recortar(g, x.nombre, 700), izq + 80, y + 30);
    g.fillStyle = 'rgba(255,255,255,0.12)'; redondo(g, izq + 80, y + 60, 790, 16, 8); g.fill();
    g.fillStyle = COLOR[x.site] || COLOR.web; redondo(g, izq + 80, y + 60, Math.max(30, 790 * (x.s / max)), 16, 8); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.6)'; g.font = f(500, 30); g.fillText(horas(x.s), izq + 80, y + 116);
  });

  g.fillStyle = 'rgba(255,255,255,0.55)'; g.font = f(600, 34);
  g.fillText('Mando · control remoto para tu PC', izq, H - 110);
  return c.toDataURL('image/png');
}

function redondo(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
function recortar(g, t, max) {
  if (g.measureText(t).width <= max) return t;
  while (t.length > 1 && g.measureText(t + '…').width > max) t = t.slice(0, -1);
  return t + '…';
}
