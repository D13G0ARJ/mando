import { useEffect, useRef, useState } from 'react';
import {
  Search, X, Clock, ArrowUpLeft, Mic, ArrowLeft, Rss, Clock3, History, ThumbsUp, ListVideo,
  Sparkles, Bookmark, Clapperboard, PlayCircle, ListPlus, Home, RefreshCw,
} from 'lucide-react';
import { request, send, useMando, enCola, toast } from '../conexion';
import { toque, dictar, nativo } from '../nativo';
import { FilaVideo, HojaCola } from '../componentes';

const RECIENTES = 'mando.recientes';
const leerRecientes = () => { try { return JSON.parse(localStorage.getItem(RECIENTES)) || []; } catch { return []; } };

const YT = [
  { kind: 'yt.subs', label: 'Suscripciones', Icon: Rss },
  { kind: 'yt.later', label: 'Ver más tarde', Icon: Clock3 },
  { kind: 'yt.history', label: 'Historial', Icon: History },
  { kind: 'yt.liked', label: 'Me gusta', Icon: ThumbsUp },
  { kind: 'yt.playlists', label: 'Tus listas', Icon: ListVideo },
];
const CR = [
  { kind: 'cr.continue', label: 'Seguir viendo', Icon: PlayCircle },
  { kind: 'cr.watchlist', label: 'Mi lista', Icon: Bookmark },
];
const ERRORES = {
  noext: 'Falta la extensión de Mando en el navegador del PC.',
  login: 'Inicia sesión en ese sitio en Brave y vuelve a intentarlo.',
  timeout: 'El sitio tardó demasiado en responder.',
  crunchyroll: 'Crunchyroll no respondió. Abre crunchyroll.com en Brave e inténtalo de nuevo.',
  novideo: 'Primero reproduce algo de ese sitio en el PC.',
  offline: 'Sin conexión con el PC.',
};

export default function Explorar({ irA }) {
  const { np } = useMando();
  const [vista, setVista] = useState(null); // { kind, arg, title }
  const [hoja, setHoja] = useState(null);

  const abrirAhora = (v) => { toque(true); send({ t: 'open', url: v.url }); irA('control'); };

  return (
    <div className="pantalla explorar">
      {vista ? (
        <Lista vista={vista} setVista={setVista} abrirAhora={abrirAhora} setHoja={setHoja} />
      ) : (
        <Buscador abrirAhora={abrirAhora} setHoja={setHoja} inicio={(
          <div className="biblioteca">
            <h3>YouTube</h3>
            <div className="rejilla">
              {YT.map((s) => <Tarjeta key={s.kind} s={s} sitio="youtube" onClick={() => setVista(s)} />)}
              {np?.site === 'youtube' && <Tarjeta s={{ label: 'Relacionados', Icon: Sparkles }} sitio="youtube" onClick={() => setVista({ kind: 'yt.related', label: 'Relacionados' })} />}
            </div>
            <h3>Crunchyroll</h3>
            <div className="rejilla">
              {CR.map((s) => <Tarjeta key={s.kind} s={s} sitio="crunchyroll" onClick={() => setVista(s)} />)}
              {np?.site === 'crunchyroll' && <Tarjeta s={{ label: 'Episodios de la serie', Icon: Clapperboard }} sitio="crunchyroll" onClick={() => setVista({ kind: 'cr.episodes', label: 'Episodios' })} />}
            </div>
            <h3>Abrir en la TV</h3>
            <div className="rejilla">
              <Tarjeta s={{ label: 'Inicio de YouTube', Icon: Home }} sitio="youtube" onClick={() => abrirAhora({ url: 'https://www.youtube.com/' })} />
              <Tarjeta s={{ label: 'Inicio de Crunchyroll', Icon: Home }} sitio="crunchyroll" onClick={() => abrirAhora({ url: 'https://www.crunchyroll.com/' })} />
            </div>
          </div>
        )} />
      )}
      <HojaCola item={hoja} cerrar={() => setHoja(null)} alReproducir={() => irA('control')} />
    </div>
  );
}

function Tarjeta({ s, sitio, onClick }) {
  return (
    <button className={'tarjeta-lib ' + sitio} onClick={() => { toque(); onClick(); }}>
      <s.Icon size={20} />
      <span>{s.label}</span>
    </button>
  );
}

// ---------- Búsqueda ----------
function Buscador({ abrirAhora, setHoja, inicio }) {
  const { status } = useMando();
  const [q, setQ] = useState('');
  const [sug, setSug] = useState([]);
  const [res, setRes] = useState(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');
  const [recientes, setRecientes] = useState(leerRecientes);
  const [foco, setFoco] = useState(false);
  const input = useRef(null);
  const ultimaSug = useRef(0);

  useEffect(() => {
    if (!q.trim() || !foco) { setSug([]); return; }
    const id = ++ultimaSug.current;
    const t = setTimeout(() => {
      request('yt.suggest', { q }, 'yt.suggest', 5000).then((m) => { if (id === ultimaSug.current) setSug(m.items || []); }).catch(() => {});
    }, 180);
    return () => clearTimeout(t);
  }, [q, foco]);

  async function buscar(texto) {
    texto = (texto ?? q).trim();
    if (!texto) return;
    setQ(texto); setSug([]); setFoco(false); input.current?.blur();
    const r = [texto, ...recientes.filter((x) => x.toLowerCase() !== texto.toLowerCase())].slice(0, 8);
    setRecientes(r); localStorage.setItem(RECIENTES, JSON.stringify(r));
    setCargando(true); setError('');
    try {
      const m = await request('yt.search', { q: texto }, 'yt.results', 15000);
      setRes(m.items || []);
      if (m.error) setError('YouTube no respondió. Intenta de nuevo.');
    } catch {
      setError(status === 'online' ? 'La búsqueda tardó demasiado.' : ERRORES.offline);
    } finally { setCargando(false); }
  }

  async function voz() {
    toque();
    const t = await dictar();
    if (t) buscar(t);
  }

  const mostrarSug = foco && (sug.length > 0 || (!q && recientes.length > 0));

  return (
    <>
      <form className="buscador" onSubmit={(e) => { e.preventDefault(); buscar(); }}>
        <Search size={19} />
        <input
          ref={input} value={q} placeholder="Buscar en YouTube" enterKeyHint="search"
          onChange={(e) => setQ(e.target.value)} onFocus={() => setFoco(true)} onBlur={() => setTimeout(() => setFoco(false), 150)}
          autoCorrect="off" spellCheck={false}
        />
        {q ? <button type="button" onClick={() => { setQ(''); setRes(null); input.current?.focus(); }} aria-label="Borrar"><X size={18} /></button>
          : nativo && <button type="button" className="mic" onClick={voz} aria-label="Buscar por voz"><Mic size={19} /></button>}
      </form>

      {mostrarSug ? (
        <div className="sugerencias">
          {(q ? sug : recientes).map((s) => (
            <div key={s} className="sug">
              <button className="sug-txt" onMouseDown={(e) => e.preventDefault()} onClick={() => buscar(s)}>
                {q ? <Search size={16} /> : <Clock size={16} />}<span>{s}</span>
              </button>
              <button className="sug-usar" onMouseDown={(e) => e.preventDefault()} onClick={() => { setQ(s + ' '); input.current?.focus(); }} aria-label="Completar"><ArrowUpLeft size={16} /></button>
            </div>
          ))}
        </div>
      ) : res === null && !cargando ? inicio : (
        <div className="resultados">
          {cargando && <Esqueleto />}
          {!cargando && error && <p className="error">{error}</p>}
          {!cargando && res && res.length === 0 && !error && <p className="muted centro">Sin resultados.</p>}
          {!cargando && res && res.map((v) => (
            <FilaVideo key={v.id} v={{ ...v, url: 'https://www.youtube.com/watch?v=' + v.id }}
              onClick={() => abrirAhora({ url: 'https://www.youtube.com/watch?v=' + v.id })}
              onMas={() => { toque(); setHoja({ ...v, url: 'https://www.youtube.com/watch?v=' + v.id }); }} />
          ))}
        </div>
      )}
    </>
  );
}

function Esqueleto() {
  return [0, 1, 2, 3, 4].map((i) => <div key={i} className="res esqueleto"><div className="mini" /><div className="grow"><i /><i /></div></div>);
}

// ---------- Listas de la biblioteca ----------
function Lista({ vista, setVista, abrirAhora, setHoja }) {
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState('');
  const [recarga, setRecarga] = useState(0);
  const pila = useRef([]);

  useEffect(() => {
    let vivo = true;
    setDatos(null); setError('');
    request('lib', { kind: vista.kind, arg: vista.arg }, 'lib.result', 45000)
      .then((m) => {
        if (!vivo) return;
        if (m.error && !(m.items || []).length) setError(ERRORES[m.error] || 'No se pudo cargar.');
        setDatos(m);
      })
      .catch((e) => { if (vivo) setError(ERRORES[e.message] || ERRORES.timeout); });
    return () => { vivo = false; };
  }, [vista.kind, JSON.stringify(vista.arg), recarga]);

  const entrar = (nueva) => { pila.current.push(vista); setVista(nueva); };
  const volver = () => setVista(pila.current.pop() || null);
  const items = datos?.items || [];
  const videos = items.filter((x) => x.kind === 'video');

  function tocar(v) {
    if (v.kind === 'playlist') return entrar({ kind: 'yt.playlist', arg: v.id, label: v.title });
    if (v.kind === 'series') return entrar({ kind: 'cr.episodes', arg: { seriesId: v.id }, label: v.title });
    abrirAhora(v);
  }

  function todoACola() {
    toque(true);
    videos.forEach((v) => enCola(v, 'end'));
    toast(`${videos.length} videos añadidos a la cola`);
  }

  return (
    <>
      <div className="lista-cab">
        <button className="atras" onClick={volver} aria-label="Atrás"><ArrowLeft size={18} /></button>
        <h2>{datos?.title || vista.label}</h2>
        <button className="atras" onClick={() => setRecarga((x) => x + 1)} aria-label="Recargar"><RefreshCw size={16} /></button>
      </div>

      {datos?.seasons && datos.seasons.length > 1 && (
        <div className="temporadas">
          {datos.seasons.map((s) => (
            <button key={s.id} className={s.id === datos.seasonId ? 'on' : ''}
              onClick={() => setVista({ ...vista, arg: { seriesId: datos.seriesId, seasonId: s.id } })}>
              {s.number ? `T${s.number}` : s.title}
            </button>
          ))}
        </div>
      )}

      {videos.length > 1 && !error && (
        <button className="boton sutil todo-cola" onClick={todoACola}><ListPlus size={16} />Añadir los {videos.length} a la cola</button>
      )}

      <div className="resultados">
        {!datos && !error && <Esqueleto />}
        {error && <p className="error">{error}</p>}
        {datos && !error && items.length === 0 && <p className="muted centro">No hay nada aquí todavía.</p>}
        {items.map((v) => (
          <FilaVideo key={v.kind + v.id} v={v} onClick={() => tocar(v)}
            onMas={v.kind === 'video' ? () => { toque(); setHoja(v); } : undefined} />
        ))}
      </div>
    </>
  );
}
