// Mostrar la pantalla del teléfono en la TV (duplicar pantalla).
import { useEffect, useState } from 'react';
import { ScreenShare, ScreenShareOff, ChevronRight } from 'lucide-react';
import { useMando, toast } from './conexion';
import { nativo, toque, iniciarEspejo, detenerEspejo, estadoEspejo, alCambiarEspejo } from './nativo';

const CLAVE_SONIDO = 'mando.espejoSonido';

export function useEspejo() {
  const { pc, status } = useMando();
  const [activo, setActivo] = useState(false);
  const [error, setError] = useState('');
  const [pidiendo, setPidiendo] = useState(false);
  const [sonido, setSonidoRaw] = useState(() => localStorage.getItem(CLAVE_SONIDO) !== '0');
  const setSonido = (v) => { setSonidoRaw(v); localStorage.setItem(CLAVE_SONIDO, v ? '1' : '0'); };

  useEffect(() => {
    estadoEspejo().then((e) => setActivo(!!e.active));
    return alCambiarEspejo((e) => {
      setActivo(!!e.active);
      if (e.error) { setError(e.error); toast(e.error); }
    });
  }, []);

  async function empezar() {
    if (!pc || status !== 'online') { toast('Primero conecta con el PC'); return; }
    toque(true); setError(''); setPidiendo(true);
    try { await iniciarEspejo(pc, sonido); }
    catch (e) {
      const m = String(e?.message || e);
      if (!/cancelado/.test(m)) setError('No se pudo empezar a transmitir.');
    } finally { setPidiendo(false); }
  }
  function parar() { toque(true); detenerEspejo(); }

  return { disponible: nativo, activo, error, pidiendo, sonido, setSonido, empezar, parar, online: status === 'online', pc };
}

// Tarjeta completa para la pantalla Más.
export function TarjetaEspejo() {
  const e = useEspejo();
  if (!e.disponible) return null;
  return (
    <section className={'tarjeta espejo' + (e.activo ? ' activo' : '')}>
      <h3><ScreenShare size={16} />Pantalla del teléfono en la TV</h3>
      {e.activo ? (
        <div className="espejo-vivo">
          <span className="punto-vivo" />
          <div className="grow"><b>Tu pantalla se ve en la TV</b><small>Lo que abras en el teléfono aparece allí. También puedes detenerlo desde la notificación.</small></div>
        </div>
      ) : (
        <p className="espejo-texto">Muestra en la TV todo lo que ves en el teléfono: fotos, videos, apps o una presentación. Android te pedirá permiso cada vez.</p>
      )}
      {!e.activo && (
        <label className="ajuste">
          <div><b>Con sonido</b><small>El sonido del teléfono sale por la TV (Android 10 o más nuevo). Algunas apps no lo permiten.</small></div>
          <span className="switch"><input type="checkbox" checked={e.sonido} onChange={(ev) => { toque(); e.setSonido(ev.target.checked); }} /><span /></span>
        </label>
      )}
      {e.activo ? (
        <button className="boton espejo-boton" onClick={e.parar}><ScreenShareOff size={18} />Dejar de mostrar</button>
      ) : (
        <button className="boton primario espejo-boton" disabled={e.pidiendo || !e.online} onClick={e.empezar}>
          <ScreenShare size={18} />{e.pidiendo ? 'Esperando permiso…' : 'Mostrar mi pantalla en la TV'}
        </button>
      )}
      {!e.online && !e.activo && <p className="nota">Hace falta estar conectado con el PC.</p>}
      {e.error && <p className="error">{e.error}</p>}
    </section>
  );
}

// Fila corta para la pantalla de Control (cuando no hay nada reproduciéndose).
export function FilaEspejo() {
  const e = useEspejo();
  if (!e.disponible) return null;
  return e.activo ? (
    <button className="fila-atajo espejo-fila activo" onClick={e.parar}>
      <ScreenShareOff size={20} />
      <span className="grow"><b>Dejar de mostrar la pantalla</b><small>Tu teléfono se está viendo en la TV</small></span>
    </button>
  ) : (
    <button className="fila-atajo espejo-fila" disabled={e.pidiendo} onClick={e.empezar}>
      <ScreenShare size={20} />
      <span className="grow"><b>Mostrar la pantalla del teléfono</b><small>Fotos, videos o cualquier app, en la TV</small></span>
      <ChevronRight size={18} />
    </button>
  );
}
