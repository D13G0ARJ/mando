import { useEffect, useRef, useState } from 'react';
import {
  Play, Pause, SkipBack, SkipForward, RotateCcw, RotateCw, Maximize, Captions, Gauge,
  Volume2, VolumeX, Minus, Plus, FastForward, MonitorPlay, Puzzle, ListVideo, ChevronRight, Settings2, Check, X, Clapperboard, Sparkles, Languages, Smartphone,
} from 'lucide-react';
import { BannerHandoff } from '../handoff';
import { useMando, send, toast } from '../conexion';
import { toque } from '../nativo';
import { AvisoActualizacion } from '../actualizacion';
import { Carrusel } from './Explorar';
import { FilaEspejo } from '../espejo';
import { AccionesYT, idDeVideo } from '../youtube';
import { irACanal } from '../navegar';
import { BotonQueVer } from '../quever';

export function fmt(t) {
  t = Math.max(0, Math.floor(t || 0));
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0');
}

// Tiempo estimado entre informes del PC (el video avanza aunque no llegue nada).
function useTiempo(np) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!np || !np.playing) return;
    const t = setInterval(() => tick((x) => x + 1), 250);
    return () => clearInterval(t);
  }, [np]);
  if (!np) return 0;
  if (!np.playing) return np.time;
  const t = np.time + ((Date.now() - np.recv) / 1000) * (np.rate || 1);
  return np.duration ? Math.min(t, np.duration) : t;
}

const SITIOS = {
  youtube: { nombre: 'YouTube', url: 'https://www.youtube.com/' },
  crunchyroll: { nombre: 'Crunchyroll', url: 'https://www.crunchyroll.com/' },
  ytmusic: { nombre: 'YouTube Music', url: 'https://music.youtube.com/' },
  netflix: { nombre: 'Netflix', url: 'https://www.netflix.com/browse' },
  disney: { nombre: 'Disney+', url: 'https://www.disneyplus.com/home' },
};
const ATAJOS = ['youtube', 'ytmusic', 'crunchyroll', 'netflix', 'disney'];
// Abre el servicio en la TV y lleva al teléfono a Explorar, para elegir qué ver.
function abrirServicio(id, irA) {
  toque(true);
  send({ t: 'open', url: SITIOS[id].url });
  toast('Abriendo ' + SITIOS[id].nombre + ' en la TV');
  irA('explorar', id === 'youtube' ? { sitio: 'youtube', vista: { kind: 'yt.home', label: 'Inicio' } } : { sitio: id });
}
const VELOCIDADES = [1, 1.25, 1.5, 2, 0.75];

const player = (a, v) => { toque(); send({ t: 'player', a, v }); };

export default function Control({ irA }) {
  const { np, ext, status, queue } = useMando();
  return (
    <div className="pantalla control">
      <AvisoActualizacion />
      <BannerHandoff />
      {np ? <Reproductor np={np} /> : <Vacio ext={ext} online={status === 'online'} irA={irA} />}
      {np?.site === 'crunchyroll' && (
        <button className="fila-atajo" onClick={() => { toque(); irA('explorar', { sitio: 'crunchyroll', vista: { kind: 'cr.episodes', label: 'Episodios' } }); }}>
          <Clapperboard size={20} />
          <span className="grow"><b>Episodios de la serie</b><small>Elige cualquier capítulo o temporada</small></span>
          <ChevronRight size={18} />
        </button>
      )}
      {np?.site === 'youtube' && (
        <button className="fila-atajo" onClick={() => { toque(); irA('explorar', { sitio: 'youtube', vista: { kind: 'yt.related', label: 'Relacionados' } }); }}>
          <Sparkles size={20} />
          <span className="grow"><b>Videos relacionados</b><small>Para elegir lo siguiente</small></span>
          <ChevronRight size={18} />
        </button>
      )}
      {np && queue.length > 0 && (
        <button className="siguiente-cola" onClick={() => { toque(); irA('cola'); }}>
          <div className="mini" style={{ backgroundImage: queue[0].thumb ? `url("${queue[0].thumb}")` : undefined }} />
          <div className="grow"><small><ListVideo size={13} />A continuación{queue.length > 1 ? ` · ${queue.length} en cola` : ''}</small><b>{queue[0].title}</b></div>
          <ChevronRight size={18} />
        </button>
      )}
      <Volumen />
    </div>
  );
}

// Gestos sobre la portada: doble toque a un lado = ±10 s; deslizar = adelantar/retroceder.
function usePortada(np) {
  const [aviso, setAviso] = useState(null); // { lado, texto }
  const g = useRef(null);
  const ultimoToque = useRef({ t: 0, lado: null });
  const avisoT = useRef(0);
  const mostrar = (lado, texto) => { setAviso({ lado, texto, k: Date.now() }); clearTimeout(avisoT.current); avisoT.current = setTimeout(() => setAviso(null), 700); };

  const handlers = {
    onPointerDown: (e) => { g.current = { x: e.clientX, y: e.clientY, w: e.currentTarget.clientWidth, dx: 0, left: e.clientX - e.currentTarget.getBoundingClientRect().left }; },
    onPointerMove: (e) => {
      if (!g.current || np.live || !np.duration) return;
      g.current.dx = e.clientX - g.current.x;
      if (Math.abs(g.current.dx) > 24) {
        const seg = Math.round((g.current.dx / g.current.w) * 120);
        mostrar(seg < 0 ? 'izq' : 'der', (seg > 0 ? '+' : '−') + Math.abs(seg) + ' s');
      }
    },
    onPointerUp: () => {
      const s = g.current; g.current = null;
      if (!s) return;
      if (Math.abs(s.dx) > 24 && !np.live && np.duration) {
        const seg = Math.round((s.dx / s.w) * 120);
        toque(); send({ t: 'player', a: 'seek', v: seg });
        return;
      }
      const lado = s.left < s.w / 2 ? 'izq' : 'der';
      const ahora = Date.now();
      if (ahora - ultimoToque.current.t < 320 && ultimoToque.current.lado === lado) {
        toque(); send({ t: 'player', a: 'seek', v: lado === 'izq' ? -10 : 10 });
        mostrar(lado, lado === 'izq' ? '−10 s' : '+10 s');
        ultimoToque.current = { t: 0, lado: null };
      } else ultimoToque.current = { t: ahora, lado };
    },
    onPointerCancel: () => { g.current = null; },
  };
  return { handlers, aviso };
}

function Reproductor({ np }) {
  const tiempo = useTiempo(np);
  const [arrastre, setArrastre] = useState(null);
  const [optimista, setOptimista] = useState(null); // play/pausa inmediato mientras responde el PC
  useEffect(() => setOptimista(null), [np.playing, np.at]);
  const playing = optimista ?? np.playing;
  const sitio = { nombre: np.siteName || SITIOS[np.site]?.nombre || np.site };
  const { handlers, aviso } = usePortada(np);
  const mostrado = arrastre ?? tiempo;
  const pct = np.duration ? (mostrado / np.duration) * 100 : 0;
  const rate = np.rate || 1;
  const [hojaCalidad, setHojaCalidad] = useState(false);
  const [hojaIdioma, setHojaIdioma] = useState(false);
  const q = np.quality;

  return (
    <>
      <div className="portada" {...handlers} style={{ backgroundImage: np.artwork ? `url("${np.artwork}")` : undefined }}>
        {aviso && <span key={aviso.k} className={'portada-aviso ' + aviso.lado}>{aviso.texto}</span>}
        <span className={'sitio ' + np.site}>{sitio.nombre}</span>
        {np.ad && <span className="anuncio">Anuncio</span>}
      </div>

      <div className="info">
        <h2>{np.title}</h2>
        {np.subtitle && (np.site === 'youtube' && idDeVideo(np.url)
          ? <button className="info-canal" onClick={() => { toque(); irACanal({ video: idDeVideo(np.url) }, np.subtitle); }}><span>{np.subtitle}</span><ChevronRight size={16} /></button>
          : <p>{np.subtitle}</p>)}
      </div>

      {np.live ? (
        <div className="envivo"><span className="punto-vivo" />En vivo</div>
      ) : (
        <div className="progreso">
          <input
            type="range" min="0" max={np.duration || 1} step="1" value={mostrado}
            style={{ '--pct': pct + '%' }}
            onChange={(e) => setArrastre(Number(e.target.value))}
            onPointerUp={(e) => { toque(); send({ t: 'player', a: 'seekTo', v: Number(e.target.value) }); setTimeout(() => setArrastre(null), 600); }}
            onTouchEnd={(e) => { if (arrastre !== null) { send({ t: 'player', a: 'seekTo', v: arrastre }); setTimeout(() => setArrastre(null), 600); } }}
            aria-label="Posición"
          />
          <div className="tiempos"><span>{fmt(mostrado)}</span><span>-{fmt((np.duration || 0) - mostrado)}</span></div>
        </div>
      )}

      <div className="transporte">
        <button className="t-sec" onClick={() => player('prev')} aria-label="Anterior"><SkipBack size={24} fill="currentColor" /></button>
        <button className="t-sec" onClick={() => player('seek', -10)} aria-label="Atrás 10 segundos"><RotateCcw size={26} /><i>10</i></button>
        <button className="t-play" onClick={() => { setOptimista(!playing); player('toggle'); }} aria-label={playing ? 'Pausa' : 'Reproducir'}>
          {playing ? <Pause size={34} fill="currentColor" strokeWidth={0} /> : <Play size={34} fill="currentColor" strokeWidth={0} style={{ marginLeft: 4 }} />}
        </button>
        <button className="t-sec" onClick={() => player('seek', 10)} aria-label="Adelante 10 segundos"><RotateCw size={26} /><i>10</i></button>
        <button className="t-sec" onClick={() => player('next')} aria-label="Siguiente"><SkipForward size={24} fill="currentColor" /></button>
      </div>

      {np.skip && (
        <button className="saltar" onClick={() => player('skip')}><FastForward size={20} fill="currentColor" />{np.skip}</button>
      )}

      <div className="acciones">
        <button onClick={() => player('fullscreen')}><Maximize size={20} /><span>Completa</span></button>
        {np.site === 'youtube' && (
          <button className={np.captions ? 'activo' : ''} onClick={() => player('captions')}><Captions size={20} /><span>Subtítulos</span></button>
        )}
        <button onClick={() => {
          const i = VELOCIDADES.indexOf(rate);
          player('rate', VELOCIDADES[(i + 1) % VELOCIDADES.length]);
        }}><Gauge size={20} /><span>{rate === 1 ? 'Velocidad' : rate + '×'}</span></button>
        {q && (
          <button className={q.auto !== false && q.pref !== 'auto' ? 'activo' : ''} onClick={() => { toque(); setHojaCalidad(true); }}>
            <Settings2 size={20} /><span>{q.auto !== false && q.pref !== 'auto' ? (q.list.find((x) => x.id === q.pref)?.label || q.pref) : 'Calidad'}</span>
          </button>
        )}
        {np.site === 'crunchyroll' && (
          <button onClick={() => { toque(); setHojaIdioma(true); }}><Languages size={20} /><span>Idioma</span></button>
        )}
        <button onClick={() => player('seek', 85)}><FastForward size={20} /><span>+85 s</span></button>
      </div>
      {np.site === 'youtube' && <AccionesYT url={np.url} />}
      {['youtube', 'ytmusic', 'crunchyroll'].includes(np.site) && (
        <button className="fila-atajo seguir-tel" onClick={() => { toque(true); send({ t: 'handoff' }); }}>
          <Smartphone size={20} />
          <span className="grow"><b>Seguir en el teléfono</b><small>Pausa la TV y sigue en la app de {sitio.nombre}, en el mismo segundo</small></span>
          <ChevronRight size={18} />
        </button>
      )}
      {hojaIdioma && <HojaIdioma tracks={np.tracks} cerrar={() => setHojaIdioma(false)} />}
      {hojaCalidad && q && <HojaCalidad q={q} sitio={sitio.nombre} cerrar={() => setHojaCalidad(false)} />}
    </>
  );
}

// Audio y subtítulos de Crunchyroll: al abrir se leen del reproductor (su menú se abre un instante en la TV).
function HojaIdioma({ tracks, cerrar }) {
  const [esperando, setEsperando] = useState(true);
  useEffect(() => {
    send({ t: 'player', a: 'crTracks' });
    const t = setTimeout(() => setEsperando(false), 4000);
    const f = (e) => { if (e.key === 'Escape') cerrar(); };
    window.addEventListener('keydown', f);
    return () => { clearTimeout(t); window.removeEventListener('keydown', f); };
  }, []);
  const audio = tracks?.audio || [], subs = tracks?.subs || [];
  useEffect(() => { if (audio.length) setEsperando(false); }, [audio.length]);
  const elegir = (tipo, valor) => {
    toque(true);
    send({ t: 'player', a: 'crTracks', v: { tipo, valor } });
    // Cambiar el audio carga otra versión del episodio: se vuelven a leer las opciones.
    if (tipo === 'audio') setTimeout(() => send({ t: 'player', a: 'crTracks' }), 3500);
  };
  const lista = (tipo, items) => items.map((x) => (
    <button key={tipo + x.id} className={'hoja-op calidad' + (x.on ? ' sel' : '')} onClick={() => elegir(tipo, x.id)}>
      <span className="grow">{x.label}</span>{x.on && <Check size={20} />}
    </button>
  ));
  return (
    <div className="velo" data-escape onClick={cerrar}>
      <div className="hoja hoja-act" onClick={(e) => e.stopPropagation()}>
        <div className="hoja-cab">
          <div className="grow"><b>Audio y subtítulos</b><small>Los subtítulos dependen del audio elegido</small></div>
          <button className="hoja-x" onClick={cerrar} aria-label="Cerrar"><X size={20} /></button>
        </div>
        {!audio.length ? (
          <p className="act-texto" style={{ padding: '8px 14px' }}>{esperando ? 'Leyendo las opciones del reproductor…' : 'No se pudieron leer los idiomas. Comprueba que el episodio esté abierto en el PC.'}</p>
        ) : (
          <>
            <h4 className="hoja-sec">Audio</h4>
            {lista('audio', audio)}
            {subs.length > 0 && <><h4 className="hoja-sec">Subtítulos</h4>{lista('subs', subs)}</>}
          </>
        )}
      </div>
    </div>
  );
}

const CR_DESC = { alta: 'La mejor que permita tu conexión', moderada: 'Menos datos, buena calidad', ahorro: 'La más baja, para conexiones lentas' };

// Calidad del video: la elegida se recuerda y se aplica a los siguientes videos del mismo sitio.
function HojaCalidad({ q, sitio, cerrar }) {
  useEffect(() => {
    const f = (e) => { if (e.key === 'Escape') cerrar(); };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, [cerrar]);
  const elegir = (id) => { toque(true); send({ t: 'player', a: 'quality', v: id }); cerrar(); };
  const op = (id, texto, sub) => (
    <button key={id} className={'hoja-op calidad' + (q.pref === id ? ' sel' : '')} onClick={() => elegir(id)}>
      <span className="grow">{texto}{sub && <small>{sub}</small>}</span>
      {q.pref === id && <Check size={20} />}
    </button>
  );
  return (
    <div className="velo" data-escape onClick={cerrar}>
      <div className="hoja" onClick={(e) => e.stopPropagation()}>
        <div className="hoja-cab">
          <div className="grow">
            <b>Calidad del video</b>
            <small>{q.curLabel ? `Ahora: ${q.curLabel} · ` : ''}{q.auto === false ? `${sitio} la recuerda para los próximos episodios` : `se recuerda para ${sitio}`}</small>
          </div>
          <button className="hoja-x" onClick={cerrar} aria-label="Cerrar"><X size={20} /></button>
        </div>
        <div className="calidades">
          {q.auto !== false && op('auto', 'Automática', 'La elige ' + sitio + ' según tu conexión')}
          {q.list.map((x) => op(x.id, x.label, CR_DESC[x.id]))}
        </div>
      </div>
    </div>
  );
}

function Vacio({ ext, online, irA }) {
  return (
    <div className="vacio">
      <div className="vacio-ico"><MonitorPlay size={30} /></div>
      <h2>Nada reproduciéndose</h2>
      {online && !ext ? (
        <p><Puzzle size={14} style={{ verticalAlign: -2 }} /> Falta la extensión del navegador en el PC. Sin ella solo funcionan pausa, volumen y touchpad.</p>
      ) : (
        <p>Elige dónde ver: se abre en la TV y aquí eliges qué poner.</p>
      )}
      <div className="atajos">
        {ATAJOS.map((id) => (
          <button key={id} className={'atajo ' + id} onClick={() => abrirServicio(id, irA)}><span>{SITIOS[id].nombre}</span></button>
        ))}
      </div>
      <BotonQueVer />
      <FilaEspejo />
      {ext && online && (
        <div className="vacio-carrusel">
          <Carrusel kind="cr.continue" titulo="Seguir viendo en Crunchyroll" forma="ancho"
            alTocar={(v) => { toque(true); if (v.kind === 'video') send({ t: 'open', url: v.url }); }}
            verTodo={() => irA('explorar', { sitio: 'crunchyroll' })} />
        </div>
      )}
      <div className="transporte mini">
        <button className="t-sec" onClick={() => { toque(); send({ t: 'key', k: 'prev' }); }} aria-label="Anterior"><SkipBack size={22} /></button>
        <button className="t-sec" onClick={() => { toque(); send({ t: 'key', k: 'playpause' }); }} aria-label="Play/Pausa"><Play size={22} /></button>
        <button className="t-sec" onClick={() => { toque(); send({ t: 'key', k: 'next' }); }} aria-label="Siguiente"><SkipForward size={22} /></button>
      </div>
    </div>
  );
}

function Volumen() {
  const { volume } = useMando();
  const [local, setLocal] = useState(null);
  const ultimo = useRef(0);
  const nivel = local ?? volume?.level ?? 0;
  const mudo = !!volume?.muted;

  function mover(v) {
    setLocal(v);
    const ahora = Date.now();
    if (ahora - ultimo.current > 60) { ultimo.current = ahora; send({ t: 'volume', level: v }); }
  }
  function soltar() { if (local !== null) send({ t: 'volume', level: local }); setTimeout(() => setLocal(null), 500); }

  if (!volume) return null;
  return (
    <div className="volumen">
      <span className="v-fuente">{volume.src === 'app' ? 'Volumen de ' + (volume.app || 'el video') : 'Volumen del PC'}</span>
      <button className="v-mudo" onClick={() => { toque(); send({ t: 'volume', muted: !mudo }); }} aria-label={mudo ? 'Activar sonido' : 'Silenciar'}>
        {mudo ? <VolumeX size={20} /> : <Volume2 size={20} />}
      </button>
      <button className="v-paso" onClick={() => { toque(); send({ t: 'volume', step: -5 }); }} aria-label="Bajar volumen"><Minus size={18} /></button>
      <input
        type="range" min="0" max="100" value={nivel} className={mudo ? 'mudo' : ''}
        style={{ '--pct': nivel + '%' }}
        onChange={(e) => mover(Number(e.target.value))}
        onPointerUp={soltar} onTouchEnd={soltar}
        aria-label={volume.src === 'app' ? 'Volumen de ' + (volume.app || 'el video') : 'Volumen del PC'}
      />
      <button className="v-paso" onClick={() => { toque(); send({ t: 'volume', step: 5 }); }} aria-label="Subir volumen"><Plus size={18} /></button>
      <span className="v-num">{mudo ? '—' : nivel}</span>
    </div>
  );
}
