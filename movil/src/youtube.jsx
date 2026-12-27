// Acciones de YouTube con tu cuenta (la del navegador del PC): me gusta, ver más tarde, listas,
// suscribirse y la página del canal.
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ThumbsUp, Clock3, ListPlus, SquareUser, Check, X, Bell } from 'lucide-react';
import { request, toast } from './conexion';
import { toque } from './nativo';
import { irACanal } from './navegar';

export function idDeVideo(url) {
  try {
    const u = new URL(url), h = u.hostname.replace(/^(www|m|music)\./, '');
    const v = h === 'youtu.be' ? u.pathname.slice(1) : h === 'youtube.com' ? u.searchParams.get('v') || (u.pathname.match(/^\/(?:shorts|live)\/([\w-]+)/) || [])[1] : null;
    return /^[\w-]{11}$/.test(v || '') ? v : null;
  } catch { return null; }
}

const ERR = { login: 'Inicia sesión en YouTube en el navegador del PC', noext: 'Falta la extensión de Mando en el PC', kind: 'Actualiza la extensión de Mando en el PC' };
const cache = new Map(); // video → { estado, t }

export async function accionYT(arg) {
  const r = await request('lib', { kind: 'yt.accion', arg }, 'lib.result', 20000).catch(() => ({ error: 'timeout' }));
  if (!r.ok) { toast(ERR[r.error] || 'YouTube no lo guardó. Inténtalo de nuevo.'); return false; }
  return true;
}

// Estado de un video. Se pide con un pequeño retraso para no consultar al pasar rápido entre videos.
export function useEstadoYT(video) {
  const [estado, setEstado] = useState(() => cache.get(video)?.estado || null);
  const [error, setError] = useState(null);
  useEffect(() => {
    const c = cache.get(video);
    setEstado(c?.estado || null); setError(null);
    if (!video || (c && Date.now() - c.t < 180000)) return;
    let vivo = true;
    const t = setTimeout(() => {
      request('lib', { kind: 'yt.estado', arg: { video } }, 'lib.result', 25000).then((m) => {
        if (!m.estado) { if (vivo) setError(m.error || 'fail'); return; }
        cache.set(video, { estado: m.estado, t: Date.now() });
        if (vivo) setEstado(m.estado);
      }).catch(() => vivo && setError('timeout'));
    }, 500);
    return () => { vivo = false; clearTimeout(t); };
  }, [video]);
  const cambiar = (e) => { cache.set(video, { estado: e, t: Date.now() }); setEstado(e); };
  return { estado, error, cambiar };
}

// Fila de botones: Me gusta · Más tarde · Guardar · Canal. El cambio se ve al instante y se deshace si falla.
export function AccionesYT({ url, chId, alIr }) {
  const video = idDeVideo(url);
  const { estado, error, cambiar } = useEstadoYT(video);
  const [hoja, setHoja] = useState(false);
  if (!video) return null;
  const listas = estado?.listas || [];
  const tarde = listas.find((l) => l.id === 'WL');
  const falta = () => toast(error ? ERR[error] || 'YouTube no respondió' : 'Un momento, consultando YouTube…');
  const conLista = (id, dentro) => ({ ...estado, listas: listas.map((l) => (l.id === id ? { ...l, dentro } : l)) });

  async function like() {
    toque(true);
    if (!estado) return falta();
    const on = !estado.like, antes = estado;
    cambiar({ ...estado, like: on });
    if (!(await accionYT({ a: 'like', on, video }))) cambiar(antes);
  }
  async function enLista(l) {
    toque(true);
    if (!estado) return falta();
    const on = !l.dentro, antes = estado;
    cambiar(conLista(l.id, on));
    if (await accionYT({ a: 'lista', lista: l.id, on, video })) toast(on ? 'Guardado en ' + l.title : 'Quitado de ' + l.title);
    else cambiar(antes);
  }
  const boton = (on, Icon, texto, onClick) => (
    <button className={on ? 'activo' : ''} aria-pressed={on} onClick={onClick}><Icon size={20} fill={on && Icon === ThumbsUp ? 'currentColor' : 'none'} /><span>{texto}</span></button>
  );
  return (
    <>
      <div className={'acciones acciones-yt' + (!estado && !error ? ' cargando' : '')}>
        {boton(!!estado?.like, ThumbsUp, 'Me gusta', like)}
        {boton(!!tarde?.dentro, tarde?.dentro ? Check : Clock3, 'Más tarde', () => (tarde ? enLista(tarde) : falta()))}
        {boton(listas.some((l) => l.id !== 'WL' && l.dentro), ListPlus, 'Guardar', () => { toque(); if (estado) setHoja(true); else falta(); })}
        {boton(false, SquareUser, 'Canal', () => { toque(); alIr?.(); const id = chId || estado?.canal?.id; irACanal(id ? { id } : { video }, estado?.canal?.name); })}
      </div>
      {hoja && createPortal(<HojaListas listas={listas.filter((l) => l.id !== 'WL')} alternar={enLista} cerrar={() => setHoja(false)} />, document.body)}
    </>
  );
}

function HojaListas({ listas, alternar, cerrar }) {
  useEscape(cerrar);
  return (
    <div className="velo" data-escape onClick={(e) => { e.stopPropagation(); cerrar(); }}>
      <div className="hoja" onClick={(e) => e.stopPropagation()}>
        <div className="hoja-cab">
          <div className="grow"><b>Guardar en una lista</b><small>Se guarda en tu cuenta de YouTube</small></div>
          <button className="hoja-x" onClick={cerrar} aria-label="Cerrar"><X size={20} /></button>
        </div>
        <div className="calidades">
          {!listas.length && <p className="act-texto" style={{ padding: '8px 14px' }}>Todavía no tienes listas. Crea una en YouTube y aparecerá aquí.</p>}
          {listas.map((l) => (
            <button key={l.id} className={'hoja-op calidad' + (l.dentro ? ' sel' : '')} aria-pressed={l.dentro} onClick={() => alternar(l)}>
              <span className="grow">{l.title}</span>{l.dentro && <Check size={20} />}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function useEscape(cerrar) {
  useEffect(() => {
    const f = (e) => { if (e.key === 'Escape') cerrar(); };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, [cerrar]);
}

// Cabecera de la página de un canal.
const TABS = { videos: 'Videos', streams: 'En vivo', playlists: 'Listas' };
export function CabeceraCanal({ canal, tab, elegir }) {
  const [sus, setSus] = useState(canal.suscrito);
  useEffect(() => setSus(canal.suscrito), [canal.id, canal.suscrito]);
  async function alternar() {
    toque(true);
    const on = !sus;
    setSus(on);
    if (await accionYT({ a: 'suscribir', on, canal: canal.id })) { canal.suscrito = on; toast(on ? 'Suscrito a ' + canal.name : 'Suscripción cancelada'); } else setSus(!on);
  }
  return (
    <>
      <div className="canal-cab">
        {/* Google rechaza esta imagen si la petición dice venir de localhost (la dirección interna de la app). */}
        <div className="canal-foto">{canal.avatar && <img src={canal.avatar.replace(/=s\d+/, '=s176')} alt="" referrerPolicy="no-referrer" />}</div>
        <div className="grow"><b>{canal.name}</b>{canal.texto && <small>{canal.texto.split(/ y | · /)[0]}</small>}</div>
        {sus !== null && (
          <button className={'boton canal-sus ' + (sus ? 'sutil' : 'primario')} aria-pressed={sus} onClick={alternar}>
            {sus ? <Check size={15} /> : <Bell size={15} />}{sus ? 'Suscrito' : 'Suscribirme'}
          </button>
        )}
      </div>
      {canal.tabs?.length > 1 && (
        <div className="filtros">
          {canal.tabs.map((t) => <button key={t} className={t === tab ? 'on' : ''} aria-pressed={t === tab} onClick={() => { toque(); elegir(t); }}>{TABS[t]}</button>)}
        </div>
      )}
    </>
  );
}
