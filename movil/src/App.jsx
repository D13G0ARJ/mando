import { useEffect, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import { MonitorPlay, ListVideo, MousePointer2, Compass, SlidersHorizontal, Power } from 'lucide-react';
import { useMando, connect, reconnectNow, send, onToast, toast, getState, on } from './conexion';
import { teclasVolumen, alPulsarVolumen, toque, compartidoPendiente, alCompartir, servicioControles, encenderPc, abrirEnTelefono, abrirPendiente, alAbrirAviso, programarEncendidos, vozPendiente, alPedirVoz } from './nativo';
import { HojaCola, useToasts } from './componentes';
import { alNavegar, alAbrirHoja } from './navegar';
import { BotonVoz, HojaVoz, escuchar } from './voz';
import { HojaQueVer } from './quever';
import Conectar from './pantallas/Conectar';
import Control from './pantallas/Control';
import Cola from './pantallas/Cola';
import Touchpad from './pantallas/Touchpad';
import Explorar, { atrasExplorar } from './pantallas/Explorar';
import Mas from './pantallas/Mas';

const TABS = [
  { id: 'control', label: 'Control', Icon: MonitorPlay },
  { id: 'cola', label: 'Cola', Icon: ListVideo },
  { id: 'touchpad', label: 'Touchpad', Icon: MousePointer2 },
  { id: 'explorar', label: 'Explorar', Icon: Compass },
  { id: 'mas', label: 'Más', Icon: SlidersHorizontal },
];

export function useAjuste(clave, inicial) {
  const k = 'mando.' + clave;
  const [v, setV] = useState(() => {
    const s = localStorage.getItem(k);
    return s === null ? inicial : JSON.parse(s);
  });
  const guardar = (nv) => { setV(nv); localStorage.setItem(k, JSON.stringify(nv)); window.dispatchEvent(new Event('mando-ajustes')); };
  useEffect(() => {
    const f = () => { const s = localStorage.getItem(k); if (s !== null) setV(JSON.parse(s)); };
    window.addEventListener('mando-ajustes', f);
    return () => window.removeEventListener('mando-ajustes', f);
  }, [k]);
  return [v, guardar];
}

export default function App() {
  const { pc, status, queue, rutinas } = useMando();
  const [porAbrir, setPorAbrir] = useState(null); // aviso tocado: se pone en la TV al conectar
  const [tab, setTabRaw] = useState('control');
  const [nav, setNav] = useState(null); // { sitio, vista, k } para abrir Explorar en un lugar concreto
  const setTab = (t, destino) => { setTabRaw(t); setNav(destino ? { ...destino, k: Date.now() } : null); };
  const [volTeclas] = useAjuste('teclasVolumen', true);
  const [bloqueo] = useAjuste('controlesBloqueo', true);
  const [compartido, setCompartido] = useState(null);
  const toasts = useToasts(onToast);
  const [hoja, setHoja] = useState(null); // { cual: 'voz' | 'quever', datos, k }
  useEffect(() => { const a = alNavegar(setTab), b = alAbrirHoja(setHoja); return () => { a(); b(); }; }, []);
  // El micrófono del widget abre la app escuchando.
  useEffect(() => {
    vozPendiente().then((v) => v && escuchar());
    return alPedirVoz(() => escuchar());
  }, []);

  useEffect(() => { connect(); }, [pc?.token]);

  // Al volver a la app, reconecta al instante.
  useEffect(() => {
    const h = CapApp.addListener('appStateChange', ({ isActive }) => { if (isActive) reconnectNow(); });
    const b = CapApp.addListener('backButton', () => {
      // Primero cierra lo que esté encima; en Explorar vuelve a la lista anterior.
      if (document.querySelector('.velo[data-escape]')) { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); return; }
      if (tab === 'explorar' && atrasExplorar()) return;
      if (tab !== 'control') setTab('control'); else CapApp.minimizeApp();
    });
    return () => { h.then((x) => x.remove()); b.then((x) => x.remove()); };
  }, [tab]);

  // Botones físicos de volumen → volumen del PC (con la app abierta).
  useEffect(() => {
    const activo = !!pc && volTeclas && status === 'online';
    teclasVolumen(activo);
    if (!activo) return;
    const off = alPulsarVolumen((dir) => { toque(); send({ t: 'volume', step: dir === 'up' ? 4 : -4 }); });
    return () => { off(); teclasVolumen(false); };
  }, [pc, volTeclas, status]);

  // Controles en la notificación y la pantalla de bloqueo.
  const pcKey = pc ? pc.host + pc.token + pc.name : '';
  useEffect(() => {
    if (!pc || !bloqueo) { servicioControles(pc, false); return; }
    if (status === 'online') servicioControles(pc, true, volTeclas);
  }, [pcKey, bloqueo, volTeclas, status === 'online']);

  // "Compartir → Mando" desde otras apps.
  useEffect(() => {
    compartidoPendiente().then((s) => s && setCompartido(s));
    return alCompartir((s) => setCompartido(s));
  }, []);

  // "Seguir en el teléfono": el PC pausa la TV y manda el enlace con el segundo exacto.
  useEffect(() => on('handoff.abrir', async (m) => {
    if (!(await abrirEnTelefono(m.url))) toast('No se pudo abrir en el teléfono');
  }), []);

  // Aviso de episodio nuevo tocado: se pone en la TV.
  useEffect(() => {
    abrirPendiente().then((u) => u && setPorAbrir(u));
    return alAbrirAviso((u) => setPorAbrir(u));
  }, []);
  useEffect(() => {
    if (!porAbrir || status !== 'online') return;
    send({ t: 'open', url: porAbrir });
    toast('Poniéndolo en la TV');
    setPorAbrir(null);
    setTab('control');
  }, [porAbrir, status]);

  // Rutinas que encienden el PC: el teléfono programa la señal de encendido.
  const claveRutinas = JSON.stringify((rutinas || []).filter((r) => r.activa && r.encender).map((r) => [r.hora, r.dias]));
  useEffect(() => {
    if (pc && pc.wake && pc.wake.length) programarEncendidos(rutinas || [], pc.wake);
  }, [claveRutinas, pc?.wake?.length]);

  if (!pc) return <Conectar />;

  const urlCompartida = compartido && (compartido.text.match(/https?:\/\/\S+/) || [])[0];

  return (
    <div className="app">
      <Barra />
      <main className="contenido">
        {tab === 'control' && <Control irA={setTab} />}
        {tab === 'cola' && <Cola irA={setTab} />}
        {tab === 'touchpad' && <Touchpad />}
        {tab === 'explorar' && <Explorar key={nav?.k || 'explorar'} irA={setTab} nav={nav} />}
        {tab === 'mas' && <Mas />}
      </main>
      <nav className="tabs">
        {TABS.map(({ id, label, Icon }) => (
          <button key={id} className={tab === id ? 'on' : ''} onClick={() => { toque(); setTab(id, id === 'explorar' && tab === 'explorar' ? { raiz: true } : undefined); }}>
            <span className="tab-ico">
              <Icon size={22} strokeWidth={tab === id ? 2.2 : 1.8} />
              {id === 'cola' && queue.length > 0 && <i className="insignia">{queue.length > 99 ? '99+' : queue.length}</i>}
            </span>
            <span>{label}</span>
          </button>
        ))}
      </nav>

      <div className="toasts">{toasts.map((t) => <div key={t.id} className="toast">{t.text}</div>)}</div>

      {hoja?.cual === 'voz' && <HojaVoz key={hoja.k} texto={hoja.datos?.texto} cerrar={() => setHoja(null)} />}
      {hoja?.cual === 'quever' && <HojaQueVer key={hoja.k} minutos={hoja.datos?.minutos} cerrar={() => setHoja(null)} />}

      {compartido && (urlCompartida ? (
        <HojaCola
          item={{ url: urlCompartida, title: compartido.subject || 'Enlace compartido', channel: hostDe(urlCompartida) }}
          cerrar={() => setCompartido(null)}
          alReproducir={() => setTab('control')}
        />
      ) : (
        <div className="velo" onClick={() => setCompartido(null)}>
          <div className="dialogo" onClick={(e) => e.stopPropagation()}>
            <h3>Eso no es un enlace</h3>
            <p>Comparte un video desde YouTube, Crunchyroll o el navegador.</p>
            <div className="dialogo-botones"><span /><button className="boton primario" onClick={() => setCompartido(null)}>Entendido</button></div>
          </div>
        </div>
      ))}
    </div>
  );
}

function hostDe(u) { try { return new URL(u).hostname.replace(/^www\.|^m\./, ''); } catch { return ''; } }

function Barra() {
  const { pc, status } = useMando();
  const [intentos, setIntentos] = useState(0);
  const txt = status === 'online' ? 'Conectado' : status === 'offline' ? 'Sin conexión' : 'Conectando…';
  const puedeEncender = status === 'offline' && pc.wake && pc.wake.length > 0;
  return (
    <header className="barra">
      <div className="pc">
        <span className={'punto ' + status} />
        <div>
          <b>{pc.name}</b>
          <small>{txt}</small>
        </div>
      </div>
      <div className="barra-der">
      {puedeEncender ? (
        <button className="chip encender" onClick={async () => {
          toque(true);
          const ok = await encenderPc(getState().pc.wake);
          toast(ok ? 'Señal enviada. El PC tarda unos segundos en despertar.' : 'No se pudo enviar la señal');
          setIntentos(intentos + 1);
          setTimeout(reconnectNow, 4000);
        }}><Power size={15} />Encender PC</button>
      ) : status !== 'online' && <button className="chip" onClick={reconnectNow}>Reintentar</button>}
      <BotonVoz />
      </div>
    </header>
  );
}
