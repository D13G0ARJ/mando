// Modo fiesta (en la pantalla Cola): los invitados escanean el QR de la TV y ponen música desde
// el navegador de su teléfono, sin instalar nada. Aquí el anfitrión la empieza, la ve y la termina.
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { PartyPopper, QrCode, Users, Square } from 'lucide-react';
import { useMando, send } from './conexion';
import { toque } from './nativo';

export function TarjetaFiesta() {
  const { fiesta, status } = useMando();
  const [verQr, setVerQr] = useState(false);
  const [confirmar, setConfirmar] = useState(false);
  const online = status === 'online';

  if (!fiesta?.activa) {
    return (
      <section className="fiesta">
        <div className="fiesta-cab">
          <span className="fiesta-ico"><PartyPopper size={20} /></span>
          <div className="grow">
            <b>Modo fiesta</b>
            <small>Tus amigos escanean un QR en la TV y ponen música desde su teléfono, sin instalar nada. Votan qué suena antes.</small>
          </div>
        </div>
        <button className="boton primario fiesta-boton" disabled={!online} onClick={() => { toque(true); send({ t: 'fiesta.iniciar' }); }}>
          <PartyPopper size={18} />Empezar la fiesta
        </button>
      </section>
    );
  }

  const gente = fiesta.invitados || [];
  return (
    <section className="fiesta activa">
      <div className="fiesta-cab">
        <span className="fiesta-ico"><PartyPopper size={20} /></span>
        <div className="grow">
          <b><span className="punto-vivo" />Fiesta en marcha</b>
          <small>El QR está en una esquina de la TV. Lo que pongan entra en esta cola.</small>
        </div>
      </div>
      <div className="fiesta-gente">
        <Users size={15} />
        {gente.length ? gente.map((n) => <span key={n} className="fiesta-chip">{n}</span>) : <span className="fiesta-nadie">Aún no se ha unido nadie</span>}
      </div>
      {verQr && (
        <div className="fiesta-qr">
          {/* El SVG lo genera el propio PC (librería qrcode): no viene de terceros. */}
          <div className="fiesta-qr-img" dangerouslySetInnerHTML={{ __html: fiesta.qr || '' }} />
          <small>{(fiesta.url || '').replace(/^https?:\/\//, '')}</small>
          <small>Tienen que estar en tu mismo Wi-Fi.</small>
        </div>
      )}
      <div className="fiesta-botones">
        <button className="boton sutil" onClick={() => { toque(); setVerQr(!verQr); }}><QrCode size={16} />{verQr ? 'Ocultar QR' : 'Mostrar QR aquí'}</button>
        <button className="boton sutil" onClick={() => { toque(); setConfirmar(true); }}><Square size={14} />Terminar</button>
      </div>
      {confirmar && createPortal(
        <div className="velo" onClick={() => setConfirmar(false)}>
          <div className="dialogo" onClick={(e) => e.stopPropagation()}>
            <h3>¿Terminar la fiesta?</h3>
            <p>Los invitados ya no podrán poner nada y el QR desaparece de la TV. Lo que pusieron sigue en la cola.</p>
            <div className="dialogo-botones">
              <button className="boton" onClick={() => setConfirmar(false)}>Seguir</button>
              <button className="boton primario" onClick={() => { toque(true); send({ t: 'fiesta.terminar' }); setConfirmar(false); }}>Terminar</button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </section>
  );
}
