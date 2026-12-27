import { useEffect, useState } from 'react';
import { Moon, Palette, Power, MonitorOff, Timer, X, Unlink, Speaker, Headphones, Tv, Check, Zap, Clapperboard } from 'lucide-react';
import { useMando, send, olvidarPc, request, on } from '../conexion';
import { toque, nativo, getVibrar, setVibrar } from '../nativo';
import { useAjuste } from '../App';
import { AvisoActualizacion, VERSION_APP } from '../actualizacion';
import { TEMAS, temaGuardado, cambiarTema } from '../tema';
import { TarjetaEspejo } from '../espejo';
import { TarjetaResumen } from './Resumen';
import { TarjetaAtajos } from '../atajos';
import { TarjetaRutinas } from './Rutinas';

const MINUTOS = [15, 30, 45, 60, 90, 120];

export default function Mas() {
  const { pc, timer, settings, status } = useMando();
  const [accion, setAccion] = useState('sleep');
  const [confirmar, setConfirmar] = useState(null);
  const [volTeclas, setVolTeclas] = useAjuste('teclasVolumen', true);
  const [bloqueo, setBloqueo] = useAjuste('controlesBloqueo', true);
  const [sens, setSens] = useAjuste('sensibilidad', 1.6);
  const [despierta, setDespierta] = useAjuste('pantallaEncendida', true);
  const [vibrar, setVib] = useState(getVibrar());

  const ajustar = (k, v) => send({ t: 'settings', settings: { [k]: v } });

  return (
    <div className="pantalla mas">
      <AvisoActualizacion />
      <TarjetaResumen />
      <TarjetaEspejo />
      <TarjetaRutinas />
      <section className="tarjeta">
        <h3><Timer size={16} />Temporizador</h3>
        {timer ? <Cuenta timer={timer} /> : (
          <>
            <div className="segmento">
              <button className={accion === 'sleep' ? 'on' : ''} onClick={() => setAccion('sleep')}>Suspender</button>
              <button className={accion === 'shutdown' ? 'on' : ''} onClick={() => setAccion('shutdown')}>Apagar</button>
            </div>
            <button className="al-terminar" onClick={() => { toque(true); send({ t: 'power', a: accion, minutes: 'end' }); }}>
              <Clapperboard size={18} /><span><b>Al terminar lo que estoy viendo</b><small>Ideal para dormirse con un episodio</small></span>
            </button>
            <div className="episodios">
              {[2, 3, 4].map((n) => (
                <button key={n} onClick={() => { toque(true); send({ t: 'power', a: accion, minutes: 'ep' + n }); }}>
                  Después de <b>{n}</b> episodios
                </button>
              ))}
            </div>
            <div className="minutos">
              {MINUTOS.map((m) => (
                <button key={m} onClick={() => { toque(true); send({ t: 'power', a: accion, minutes: m }); }}>
                  {m < 60 ? <><b>{m}</b> min</> : <><b>{m / 60}</b> h</>}
                </button>
              ))}
            </div>
            <p className="nota">El video se pausa antes de {accion === 'sleep' ? 'suspender' : 'apagar'} el PC.</p>
          </>
        )}
      </section>

      <section className="tarjeta">
        <h3><Zap size={16} />Reproducción</h3>
        <Interruptor titulo="Volumen solo del video" detalle="Subir y bajar cambia el volumen de YouTube, Crunchyroll o lo que suene, no el de todo el PC. Sin nada sonando, cambia el del PC." valor={settings.appVolume !== false} cambiar={(v) => ajustar('appVolume', v)} />
        <Interruptor titulo="Saltar intros y créditos" detalle="Crunchyroll, Netflix y Disney+: pulsa “Saltar intro” y “Saltar créditos” por ti" valor={settings.autoSkip} cambiar={(v) => ajustar('autoSkip', v)} />
        <Interruptor titulo="Saltar patrocinios en YouTube" detalle="Con SponsorBlock: patrocinios, autopromoción y “suscríbete”" valor={settings.sponsorBlock} cambiar={(v) => ajustar('sponsorBlock', v)} />
      </section>

      {status === 'online' && <SalidaAudio />}

      <section className="tarjeta">
        <h3><Power size={16} />Energía</h3>
        <div className="botonera">
          <button onClick={() => { toque(); send({ t: 'power', a: 'monitorOff' }); }}><MonitorOff size={20} /><span>Apagar pantalla</span></button>
          <button onClick={() => setConfirmar('sleep')}><Moon size={20} /><span>Suspender</span></button>
          <button className="peligro" onClick={() => setConfirmar('shutdown')}><Power size={20} /><span>Apagar</span></button>
        </div>
        {nativo && pc.wake?.length > 0 && (
          <p className="nota">Si el PC está suspendido, aparece <b>Encender PC</b> arriba. Antes hay que activar el encendido por red una vez en el PC.</p>
        )}
      </section>

      <SelectorTema />

      <TarjetaAtajos />

      <section className="tarjeta">
        <h3>Ajustes</h3>
        {nativo && <Interruptor titulo="Controles en la pantalla de bloqueo" detalle="Pausa, ±10 s y siguiente desde la notificación, sin abrir la app" valor={bloqueo} cambiar={setBloqueo} />}
        {nativo && <Interruptor titulo="Botones de volumen" detalle="Suben y bajan el volumen en la TV, incluso con el teléfono bloqueado" valor={volTeclas} cambiar={setVolTeclas} />}
        <Interruptor titulo="Vibración" detalle="Una vibración corta al tocar los botones" valor={vibrar} cambiar={(v) => { setVibrar(v); setVib(v); }} />
        {nativo && <Interruptor titulo="Pantalla encendida" detalle="No se apaga mientras usas el touchpad" valor={despierta} cambiar={setDespierta} />}
        <div className="ajuste">
          <div><b>Velocidad del puntero</b><small>{sens < 1.2 ? 'Precisa' : sens < 2.2 ? 'Normal' : 'Rápida'}</small></div>
          <input type="range" min="0.6" max="3.2" step="0.1" value={sens} style={{ '--pct': ((sens - 0.6) / 2.6) * 100 + '%' }} onChange={(e) => setSens(Number(e.target.value))} aria-label="Velocidad del puntero" />
        </div>
      </section>

      <section className="tarjeta">
        <h3>PC</h3>
        <div className="ajuste">
          <div><b>{pc.name}</b><small>{pc.host}</small></div>
          <button className="boton sutil" onClick={() => setConfirmar('olvidar')}><Unlink size={16} />Cambiar de PC</button>
        </div>
      </section>
      <p className="version">Mando {VERSION_APP}</p>

      {confirmar && (
        <Dialogo
          titulo={{ sleep: '¿Suspender el PC?', shutdown: '¿Apagar el PC?', olvidar: '¿Desvincular este PC?' }[confirmar]}
          texto={{ sleep: 'Podrás despertarlo con “Encender PC” si activaste el encendido por red.', shutdown: 'Se cerrará todo lo que esté abierto.', olvidar: 'Tendrás que volver a escribir el código para conectarte.' }[confirmar]}
          ok={{ sleep: 'Suspender', shutdown: 'Apagar', olvidar: 'Desvincular' }[confirmar]}
          cancelar={() => setConfirmar(null)}
          aceptar={() => {
            toque(true);
            if (confirmar === 'olvidar') olvidarPc(); else send({ t: 'power', a: confirmar, minutes: 0 });
            setConfirmar(null);
          }}
        />
      )}
    </div>
  );
}

function iconoSalida(nombre) {
  if (/tv|hdmi|panasonic|samsung|lg|sony|display|monitor/i.test(nombre)) return Tv;
  if (/aud[ií]fono|headphone|headset|auricular|bluetooth|buds|airpods/i.test(nombre)) return Headphones;
  return Speaker;
}

function SalidaAudio() {
  const [lista, setLista] = useState(null);
  useEffect(() => {
    request('audio.list', {}, 'audio.list', 6000).then((m) => setLista(m.items || [])).catch(() => setLista([]));
    return on('audio.changed', (m) => setLista(m.items || []));
  }, []);
  if (!lista || lista.length < 2) return null;
  return (
    <section className="tarjeta">
      <h3><Speaker size={16} />Sonido sale por</h3>
      <div className="salidas">
        {lista.map((d) => {
          const Icon = iconoSalida(d.name);
          return (
            <button key={d.id} className={d.current ? 'on' : ''} onClick={() => {
              if (d.current) return;
              toque(true);
              setLista(lista.map((x) => ({ ...x, current: x.id === d.id })));
              send({ t: 'audio.set', deviceId: d.id });
            }}>
              <Icon size={19} /><span>{d.name}</span>{d.current && <Check size={18} className="check" />}
            </button>
          );
        })}
      </div>
    </section>
  );
}

function Cuenta({ timer }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 1000); return () => clearInterval(t); }, []);
  const verbo = timer.action === 'sleep' ? 'Se suspende' : 'Se apaga';
  if (timer.episodes) {
    return (
      <div className="cuenta">
        <div><div className="reloj pequeno">{timer.episodes === 1 ? 'Último episodio' : `${timer.episodes} episodios`}</div><small>{verbo} al terminar {timer.episodes === 1 ? 'el actual' : 'el último'}</small></div>
        <button className="boton sutil" onClick={() => { toque(); send({ t: 'power', a: 'cancel' }); }}><X size={16} />Cancelar</button>
      </div>
    );
  }
  if (timer.atEnd) {
    return (
      <div className="cuenta">
        <div><div className="reloj pequeno">Al terminar</div><small>{verbo} cuando acabe el video actual</small></div>
        <button className="boton sutil" onClick={() => { toque(); send({ t: 'power', a: 'cancel' }); }}><X size={16} />Cancelar</button>
      </div>
    );
  }
  const s = Math.max(0, Math.round((timer.at - Date.now()) / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
  const hora = new Date(timer.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return (
    <div className="cuenta">
      <div>
        <div className="reloj">{h ? h + ':' : ''}{String(m).padStart(h ? 2 : 1, '0')}:{String(ss).padStart(2, '0')}</div>
        <small>{verbo} a las {hora}</small>
      </div>
      <button className="boton sutil" onClick={() => { toque(); send({ t: 'power', a: 'cancel' }); }}><X size={16} />Cancelar</button>
    </div>
  );
}

function Interruptor({ titulo, detalle, valor, cambiar }) {
  return (
    <label className="ajuste">
      <div><b>{titulo}</b><small>{detalle}</small></div>
      <span className="switch"><input type="checkbox" checked={!!valor} onChange={(e) => { toque(); cambiar(e.target.checked); }} /><span /></span>
    </label>
  );
}

function Dialogo({ titulo, texto, ok, aceptar, cancelar }) {
  return (
    <div className="velo" onClick={cancelar}>
      <div className="dialogo" onClick={(e) => e.stopPropagation()}>
        <h3>{titulo}</h3>
        <p>{texto}</p>
        <div className="dialogo-botones">
          <button className="boton" onClick={cancelar}>Cancelar</button>
          <button className="boton primario" onClick={aceptar}>{ok}</button>
        </div>
      </div>
    </div>
  );
}

function SelectorTema() {
  const [actual, setActual] = useState(temaGuardado);
  return (
    <section className="tarjeta">
      <h3><Palette size={16} />Tema</h3>
      <div className="temas" role="radiogroup" aria-label="Tema">
        {TEMAS.map((t) => {
          const [fondo, tarjeta, acento, texto] = t.muestra;
          return (
            <button key={t.id} role="radio" aria-checked={actual === t.id} className={'tema' + (actual === t.id ? ' on' : '')}
              onClick={() => { toque(); setActual(cambiarTema(t.id)); }}>
              <span className="tema-muestra" style={{ background: fondo }} aria-hidden="true">
                {actual === t.id && <span className="tema-check"><Check size={13} strokeWidth={3} /></span>}
                <span className="m-tarjeta" style={{ background: tarjeta, backdropFilter: t.vidrio ? 'blur(8px)' : undefined }}>
                  <span className="m-play" style={{ background: acento }} />
                  <span className="m-linea" style={{ background: texto }} />
                </span>
                <span className="m-barra" style={{ background: acento }} />
              </span>
              <span className="tema-nombre"><b>{t.nombre}</b><small>{t.desc}</small></span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
