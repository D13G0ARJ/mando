import { useEffect, useRef, useState } from 'react';
import {
  Search, X, Clock, ArrowUpLeft, Mic, ArrowLeft, Rss, Clock3, History, ThumbsUp, ListVideo,
  Sparkles, Clapperboard, ListPlus, Home, RefreshCw, ChevronRight, Tv, Bookmark, Film, Flame, MonitorPlay, Music, Compass, Library, Heart,
} from 'lucide-react';
import { request, send, useMando, enCola, toast } from '../conexion';
import { toque, dictar, nativo } from '../nativo';
import { FilaVideo, HojaCola, maraton } from '../componentes';
import { EstaSemana } from '../novedades';

const RECIENTES = 'mando.recientes';
const leerRecientes = () => { try { return JSON.parse(localStorage.getItem(RECIENTES)) || []; } catch { return []; } };

const YT = [
  { kind: 'yt.home', label: 'Inicio', Icon: Home },
  { kind: 'yt.subs', label: 'Suscripciones', Icon: Rss },
  { kind: 'yt.later', label: 'Ver más tarde', Icon: Clock3 },
  { kind: 'yt.history', label: 'Historial', Icon: History },
  { kind: 'yt.liked', label: 'Me gusta', Icon: ThumbsUp },
  { kind: 'yt.playlists', label: 'Tus listas', Icon: ListVideo },
];
// Netflix y Disney+ no tienen catálogo propio aquí: se abren en la TV y se controlan igual.
const STREAMING = {
  ytmusic: {
    nombre: 'YouTube Music',
    musica: true,
    nota: 'Busca arriba y toca una canción: suena en YouTube Music en la TV. Desde Control pausas y pasas a la siguiente o a la anterior.',
    buscar: (q) => 'https://music.youtube.com/search?q=' + encodeURIComponent(q),
    enlaces: [
      { label: 'Inicio', Icon: Home, url: 'https://music.youtube.com/' },
      { label: 'Explorar', Icon: Compass, url: 'https://music.youtube.com/explore' },
      { label: 'Biblioteca', Icon: Library, url: 'https://music.youtube.com/library' },
      { label: 'Me gusta', Icon: Heart, url: 'https://music.youtube.com/playlist?list=LM' },
      { label: 'Historial', Icon: History, url: 'https://music.youtube.com/history' },
    ],
  },
  netflix: {
    nombre: 'Netflix',
    buscar: (q) => 'https://www.netflix.com/search?q=' + encodeURIComponent(q),
    enlaces: [
      { label: 'Inicio', Icon: Home, url: 'https://www.netflix.com/browse' },
      { label: 'Mi lista', Icon: Bookmark, url: 'https://www.netflix.com/browse/my-list' },
      { label: 'Series', Icon: MonitorPlay, url: 'https://www.netflix.com/browse/genre/83' },
      { label: 'Películas', Icon: Film, url: 'https://www.netflix.com/browse/genre/34399' },
      { label: 'Nuevo y popular', Icon: Flame, url: 'https://www.netflix.com/latest' },
    ],
  },
  disney: {
    nombre: 'Disney+',
    enlaces: [
      { label: 'Inicio', Icon: Home, url: 'https://www.disneyplus.com/home' },
      { label: 'Mi lista', Icon: Bookmark, url: 'https://www.disneyplus.com/watchlist' },
      { label: 'Buscar en la TV', Icon: Search, url: 'https://www.disneyplus.com/search' },
    ],
  },
};
const SITIOS_EXPLORAR = ['youtube', 'ytmusic', 'crunchyroll', 'netflix', 'disney'];

const MAX_VACIAS = 6; // páginas seguidas sin nada nuevo antes de dar la lista por terminada

const ERRORES = {
  noext: 'Falta la extensión de Mando en el navegador del PC.',
  login: 'Inicia sesión en ese sitio en Brave y vuelve a intentarlo.',
  timeout: 'El sitio tardó demasiado en responder.',
  crunchyroll: 'Crunchyroll no respondió. Abre crunchyroll.com en Brave e inténtalo de nuevo.',
  novideo: 'Primero reproduce algo de ese sitio en el PC.',
  offline: 'Sin conexión con el PC.',
};

export default function Explorar({ irA, nav }) {
  const { np } = useMando();
  const [sitio, setSitioRaw] = useState(() => {
    const g = nav?.sitio || localStorage.getItem('mando.explorar') || np?.site;
    return SITIOS_EXPLORAR.includes(g) ? g : 'youtube';
  });
  const setSitio = (s) => { toque(); setSitioRaw(s); localStorage.setItem('mando.explorar', s); };
  const [vista, setVista] = useState(nav?.vista || null); // { kind, arg, title }
  const [hoja, setHoja] = useState(null);

  const abrirAhora = (v) => { toque(true); send({ t: 'open', url: v.url }); irA('control'); };
  // Una página (inicio, biblioteca…) no reproduce nada todavía: se abre en la TV y seguimos aquí.
  const abrirPagina = (url, nombre) => { toque(true); send({ t: 'open', url }); toast(nombre + ' abierto en la TV'); };

  return (
    <div className="pantalla explorar">
      {vista ? (
        <Lista vista={vista} setVista={setVista} abrirAhora={abrirAhora} setHoja={setHoja} />
      ) : (
        <>
        <div className="segmento sitios">
          <button className={sitio === 'youtube' ? 'on youtube' : ''} onClick={() => setSitio('youtube')}>YouTube</button>
          <button className={sitio === 'ytmusic' ? 'on ytmusic' : ''} onClick={() => setSitio('ytmusic')}>YouTube Music</button>
          <button className={sitio === 'crunchyroll' ? 'on crunchyroll' : ''} onClick={() => setSitio('crunchyroll')}>Crunchyroll</button>
          <button className={sitio === 'netflix' ? 'on netflix' : ''} onClick={() => setSitio('netflix')}>Netflix</button>
          <button className={sitio === 'disney' ? 'on disney' : ''} onClick={() => setSitio('disney')}>Disney+</button>
        </div>
        {STREAMING[sitio] ? <Streaming key={sitio} id={sitio} abrirAhora={abrirAhora} abrirPagina={abrirPagina} setHoja={setHoja} /> : sitio === 'crunchyroll' ? <Anime setVista={setVista} abrirAhora={abrirAhora} /> : (
        <Buscador abrirAhora={abrirAhora} setHoja={setHoja} inicio={(
          <div className="biblioteca">
            <h3>YouTube</h3>
            <div className="rejilla">
              {YT.map((s) => <Tarjeta key={s.kind} s={s} sitio="youtube" onClick={() => setVista(s)} />)}
              {np?.site === 'youtube' && <Tarjeta s={{ label: 'Relacionados', Icon: Sparkles }} sitio="youtube" onClick={() => setVista({ kind: 'yt.related', label: 'Relacionados' })} />}
            </div>
            <h3>Abrir en la TV</h3>
            <div className="rejilla">
              <Tarjeta s={{ label: 'YouTube en la TV', Icon: Tv }} sitio="youtube" onClick={() => abrirPagina('https://www.youtube.com/', 'YouTube')} />
            </div>
          </div>
        )} />
        )}
        </>
      )}
      <HojaCola item={hoja} cerrar={() => setHoja(null)} alReproducir={() => irA('control')} />
    </div>
  );
}

// ---------- Crunchyroll: buscar anime, seguir viendo, mi lista y catálogo ----------
function Anime({ setVista, abrirAhora }) {
  const { np } = useMando();
  const [q, setQ] = useState('');
  const input = useRef(null);
  const tocar = (v) => {
    if (v.kind === 'series') setVista({ kind: 'cr.episodes', arg: { seriesId: v.id }, label: v.title });
    else abrirAhora(v);
  };
  const verTodo = (kind, arg) => (titulo) => setVista({ kind, arg, label: titulo });
  function buscar(e) {
    e.preventDefault();
    const t = q.trim();
    if (!t) return;
    toque(); input.current?.blur();
    setVista({ kind: 'cr.search', arg: t, label: t });
  }
  async function voz() {
    toque();
    const t = await dictar();
    if (t) setVista({ kind: 'cr.search', arg: t, label: t });
  }
  return (
    <div className="anime">
      <form className="buscador" onSubmit={buscar}>
        <Search size={19} />
        <input ref={input} value={q} placeholder="Buscar anime" enterKeyHint="search" onChange={(e) => setQ(e.target.value)} autoCorrect="off" spellCheck={false} />
        {q ? <button type="button" onClick={() => setQ('')} aria-label="Borrar"><X size={18} /></button>
          : nativo && <button type="button" className="mic" onClick={voz} aria-label="Buscar por voz"><Mic size={19} /></button>}
      </form>

      {np?.site === 'crunchyroll' && (
        <button className="fila-atajo" onClick={() => { toque(); setVista({ kind: 'cr.episodes', label: 'Episodios' }); }}>
          <Clapperboard size={20} />
          <span className="grow"><b>Episodios de la serie</b><small>{np.subtitle || np.title}</small></span>
          <ChevronRight size={18} />
        </button>
      )}

      <EstaSemana alTocar={tocar} />
      <Carrusel kind="cr.continue" titulo="Seguir viendo" forma="ancho" alTocar={tocar} verTodo={verTodo('cr.continue')} />
      <Carrusel kind="cr.watchlist" titulo="Mi lista" forma="ancho" alTocar={tocar} verTodo={verTodo('cr.watchlist')} />
      <Carrusel kind="cr.browse" arg="temporada" titulo="Temporada actual" forma="poster" alTocar={tocar} verTodo={verTodo('cr.browse', 'temporada')} />
      <Carrusel kind="cr.browse" arg="populares" titulo="Populares" forma="poster" alTocar={tocar} verTodo={verTodo('cr.browse', 'populares')} />
      <Carrusel kind="cr.browse" arg="nuevos" titulo="Recién añadidos" forma="poster" alTocar={tocar} verTodo={verTodo('cr.browse', 'nuevos')} />

      <button className="fila-atajo" onClick={() => abrirAhora({ url: 'https://www.crunchyroll.com/' })}>
        <Home size={20} />
        <span className="grow"><b>Abrir Crunchyroll en la TV</b><small>La página de inicio, para elegir con el touchpad</small></span>
        <ChevronRight size={18} />
      </button>
    </div>
  );
}

// Fila deslizable de una lista de la biblioteca (se guarda 5 minutos para no recargar en cada visita).
const cacheListas = new Map();
export function Carrusel({ kind, arg, titulo, forma = 'ancho', alTocar, verTodo }) {
  const { status } = useMando();
  const clave = kind + '|' + JSON.stringify(arg ?? null);
  const [datos, setDatos] = useState(() => cacheListas.get(clave)?.m || null);
  const [error, setError] = useState('');
  useEffect(() => {
    const c = cacheListas.get(clave);
    if (c && Date.now() - c.t < 300000) return;
    if (status !== 'online') return;
    let vivo = true;
    setError('');
    request('lib', { kind, arg }, 'lib.result', 45000)
      .then((m) => {
        if (!vivo) return;
        if (m.error && !(m.items || []).length) { setError(m.error); return; }
        cacheListas.set(clave, { m, t: Date.now() });
        setDatos(m);
      })
      .catch((e) => { if (vivo) setError(e.message || 'timeout'); });
    return () => { vivo = false; };
  }, [clave, status]);

  if (error === 'kind') return null;               // extensión antigua: aún no conoce esta lista
  if (datos && !(datos.items || []).length) return null;
  const nombre = kind === 'cr.browse' && datos?.title ? datos.title : titulo;
  return (
    <section className="carrusel">
      <div className="carrusel-cab">
        <h3>{nombre}</h3>
        {datos && verTodo && <button onClick={() => { toque(); verTodo(nombre); }}>Ver todo</button>}
      </div>
      {error ? <p className="carrusel-error">{ERRORES[error] || 'No se pudo cargar.'}</p> : (
        <div className={'carrusel-fila ' + forma}>
          {!datos ? [0, 1, 2, 3].map((i) => <div key={i} className="c-item esq"><div className="c-img" /><i /></div>)
            : datos.items.slice(0, 20).map((v) => (
              <button key={v.kind + v.id} className="c-item" onClick={() => { toque(); alTocar(v); }}>
                <div className="c-img" style={{ backgroundImage: `url("${forma === 'poster' ? (v.poster || v.thumb) : v.thumb}")` }}>
                  {v.progress > 0 && <span className="avance" style={{ transform: `scaleX(${v.progress})` }} />}
                  {forma !== 'poster' && v.meta && <span className="c-meta">{v.meta}</span>}
                </div>
                <b>{forma === 'poster' ? v.title : (v.channel || v.title)}</b>
                {forma !== 'poster' && v.channel && <small>{v.title}</small>}
              </button>
            ))}
          {verTodo && datos && (datos.next || datos.items.length > 20) && (
            <button className="c-item c-todo" onClick={() => { toque(); verTodo(nombre); }}>
              <div className="c-img"><ChevronRight size={26} /><span>Ver más</span></div>
            </button>
          )}
        </div>
      )}
    </section>
  );
}

function Streaming({ id, abrirAhora, abrirPagina, setHoja }) {
  const s = STREAMING[id];
  const [q, setQ] = useState('');
  const buscar = (ev) => { ev.preventDefault(); if (q.trim() && s.buscar) abrirPagina(s.buscar(q.trim()), 'La búsqueda'); };
  const accesos = (
    <>
      <div className="biblioteca">
        <h3>Abrir en la TV</h3>
        <div className="rejilla">
          {s.enlaces.map((e) => <Tarjeta key={e.label} s={e} sitio={id} onClick={() => abrirPagina(e.url, s.nombre + ' · ' + e.label)} />)}
        </div>
      </div>
      <p className="nota streaming-nota">{s.nota || `Con ${s.nombre} en la TV, la pestaña Control pausa, adelanta ±10 s, salta intros y pasa al siguiente episodio.` + (s.buscar ? ' La búsqueda se abre en la TV; elige con el Touchpad.' : ' Para buscar, abre «Buscar en la TV» y escribe con el teclado del Touchpad.')}</p>
    </>
  );
  // YouTube Music: las canciones son videos de YouTube, así que se buscan y eligen desde el teléfono.
  if (s.musica) {
    return <Buscador abrirAhora={abrirAhora} setHoja={setHoja} base="https://music.youtube.com/watch?v=" placeholder="Buscar canciones o artistas" inicio={<div className="streaming">{accesos}</div>} />;
  }
  return (
    <div className="streaming">
      {s.buscar && <form className="buscador" onSubmit={buscar}>
        <Search size={19} />
        <input value={q} onChange={(ev) => setQ(ev.target.value)} placeholder={'Buscar en ' + s.nombre} enterKeyHint="search" />
        {q && <button type="button" onClick={() => setQ('')} aria-label="Borrar"><X size={18} /></button>}
      </form>}
      {accesos}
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
function Buscador({ abrirAhora, setHoja, inicio, base = 'https://www.youtube.com/watch?v=', placeholder = 'Buscar en YouTube' }) {
  const { status } = useMando();
  const [q, setQ] = useState('');
  const [sug, setSug] = useState([]);
  const [res, setRes] = useState(null);
  const [next, setNext] = useState(null);
  const busqueda = useRef({ n: 0, q: '', vacias: 0 });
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
    const n = busqueda.current.n + 1;
    busqueda.current = { n, q: texto, vacias: 0 };
    setCargando(true); setError(''); setNext(null);
    try {
      const m = await request('yt.search', { q: texto }, 'yt.results', 15000);
      if (n !== busqueda.current.n) return;
      setRes(juntar([], m.items || [], claveDe('')));
      setNext(m.next || null);
      if (m.error) setError('YouTube no respondió. Intenta de nuevo.');
    } catch {
      if (n === busqueda.current.n) setError(status === 'online' ? 'La búsqueda tardó demasiado.' : ERRORES.offline);
    } finally { if (n === busqueda.current.n) setCargando(false); }
  }

  async function cargarMas(cursor) {
    const b = busqueda.current;
    const m = await request('yt.search', { q: b.q, cursor }, 'yt.results', 15000);
    if (b !== busqueda.current) return;
    if (m.error) throw new Error('yt');
    const lista = juntar(res || [], m.items || [], claveDe(''));
    b.vacias = lista === res ? b.vacias + 1 : 0;
    setRes(lista);
    setNext(b.vacias < MAX_VACIAS ? m.next || null : null);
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
          ref={input} value={q} placeholder={placeholder} enterKeyHint="search"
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
            <FilaVideo key={v.id} v={{ ...v, url: base + v.id }}
              onClick={() => abrirAhora({ url: base + v.id })}
              onMas={() => { toque(); setHoja({ ...v, url: base + v.id }); }} />
          ))}
          {!cargando && res?.length > 0 && <MasAlBajar key={busqueda.current.n} next={next} cargar={cargarMas} />}
        </div>
      )}
    </>
  );
}

// ---------- Cargar más al llegar abajo ----------
const claveDe = (kind) => (v) => (kind === 'cr.continue' && v.seriesId) || (v.kind || '') + v.id;

// Junta una página nueva con lo que ya se ve, sin repetidos.
function juntar(antes, nuevos, clave) {
  const vistos = new Set(antes.map(clave));
  const mas = nuevos.filter((v) => { const k = clave(v); if (vistos.has(k)) return false; vistos.add(k); return true; });
  return mas.length ? [...antes, ...mas] : antes;
}

// Va al final de la lista: poco antes de que se vea, pide la página siguiente.
// cargar(next) la trae y la añade; al cambiar `next` se vuelve a vigilar el final.
function MasAlBajar({ next, cargar }) {
  const [error, setError] = useState(false);
  const [vuelta, setVuelta] = useState(0); // sube al terminar cada carga: vuelve a mirar si el final sigue a la vista
  const fin = useRef(null);
  const pedir = useRef(null);
  const ocupado = useRef(false);
  pedir.current = async () => {
    if (ocupado.current) return;
    ocupado.current = true;
    setError(false);
    try { await cargar(next); } catch { setError(true); } finally { ocupado.current = false; setVuelta((x) => x + 1); }
  };
  useEffect(() => {
    if (!next || error || !fin.current) return;
    const ob = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) pedir.current(); },
      { root: fin.current.closest('.contenido'), rootMargin: '0px 0px 900px 0px' });
    ob.observe(fin.current);
    return () => ob.disconnect();
  }, [next, error, vuelta]);
  if (!next) return null;
  return (
    <div ref={fin} className="mas-abajo" role="status">
      {error
        ? <><span>No se pudo cargar más.</span><button className="boton sutil" onClick={() => { toque(); pedir.current(); }}><RefreshCw size={15} />Reintentar</button></>
        : <><RefreshCw size={15} className="gira" /><span>Cargando más…</span></>}
    </div>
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
  const pagina = useRef({ vacias: 0 }); // objeto nuevo en cada lista: lo que llegue tarde de otra se descarta

  useEffect(() => {
    let vivo = true;
    pagina.current = { vacias: 0 };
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

  async function cargarMas(cursor) {
    const p = pagina.current;
    const m = await request('lib', { kind: vista.kind, arg: vista.arg, cursor }, 'lib.result', 45000);
    if (p !== pagina.current) return;
    if (m.error) throw new Error(m.error);
    const lista = juntar(datos.items || [], m.items || [], claveDe(vista.kind));
    p.vacias = lista === datos.items ? p.vacias + 1 : 0;
    setDatos({ ...datos, items: lista, next: p.vacias < MAX_VACIAS ? m.next || null : null });
  }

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

      {videos.length > 1 && !error && (vista.kind === 'cr.episodes' ? (
        <div className="botones-lista">
          <button className="boton primario sutil" onClick={() => { toque(true); maraton(videos); }}><Tv size={16} />Maratón de la temporada</button>
          <button className="boton sutil" onClick={todoACola}><ListPlus size={16} />A la cola</button>
        </div>
      ) : (
        <button className="boton sutil todo-cola" onClick={todoACola}><ListPlus size={16} />Añadir los {videos.length} a la cola</button>
      ))}

      <div className="resultados">
        {!datos && !error && <Esqueleto />}
        {error && <p className="error">{error}</p>}
        {datos && !error && items.length === 0 && <p className="muted centro">No hay nada aquí todavía.</p>}
        {items.map((v) => (
          <FilaVideo key={v.kind + v.id} v={v} onClick={() => tocar(v)}
            onMas={v.kind === 'video' ? () => {
              toque();
              const i = videos.indexOf(v);
              setHoja(vista.kind === 'cr.episodes' ? { ...v, siguientes: videos.slice(i + 1) } : v);
            } : undefined} />
        ))}
        {!error && items.length > 0 && <MasAlBajar next={datos.next} cargar={cargarMas} />}
      </div>
    </>
  );
}
