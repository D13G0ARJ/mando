// Rutinas: "a las 7:00 de lunes a viernes, enciende el PC, abre YouTube Music y pon el volumen al 30".
// El PC las ejecuta a su hora; si hay que encenderlo, el teléfono envía la señal dos minutos antes.
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { AlarmClock, Plus, X, Sunrise, Popcorn, MoonStar, Music, Power, Play, Trash2 } from 'lucide-react';
import { useMando, send, toast } from '../conexion';
import { toque, nativo } from '../nativo';

const DIAS = [{ d: 1, l: 'L' }, { d: 2, l: 'M' }, { d: 3, l: 'X' }, { d: 4, l: 'J' }, { d: 5, l: 'V' }, { d: 6, l: 'S' }, { d: 0, l: 'D' }];
const ICONOS = { sol: Sunrise, anime: Popcorn, luna: MoonStar, musica: Music };
const FIN = [{ id: '', l: 'Nada' }, { id: 'pausar', l: 'Pausar' }, { id: 'suspender', l: 'Suspender el PC' }, { id: 'apagar', l: 'Apagar el PC' }];

const PLANTILLAS = [
  { nombre: 'Buenos días', icono: 'sol', hora: '07:00', dias: [1, 2, 3, 4, 5], encender: true, abrir: 'ytmusic_megusta', volumen: 30, fin: '' },
  { nombre: 'Noche de anime', icono: 'anime', hora: '21:00', dias: [5, 6], encender: true, abrir: 'crunchyroll_seguir', volumen: null, fin: '' },
  { nombre: 'A dormir', icono: 'luna', hora: '00:30', dias: [0, 1, 2, 3, 4, 5, 6], encender: false, abrir: '', volumen: null, fin: 'suspender' },
];

function textoDias(dias) {
  const s = [...dias].sort().join(',');
  if (s === '0,1,2,3,4,5,6') return 'Todos los días';
  if (s === '1,2,3,4,5') return 'Lunes a viernes';
  if (s === '0,6') return 'Fines de semana';
  return DIAS.filter((x) => dias.includes(x.d)).map((x) => x.l).join(' ');
}

function resumenAcciones(r, destinos) {
  const p = [];
  if (r.encender) p.push('enciende el PC');
  if (r.abrir === 'url') p.push('abre ' + (r.urlNombre || 'un enlace'));
  else if (r.abrir) p.push('abre ' + (destinos.find((d) => d.id === r.abrir)?.nombre || r.abrir));
  if (typeof r.volumen === 'number') p.push(`volumen ${r.volumen}`);
  if (r.fin) p.push(FIN.find((f) => f.id === r.fin)?.l.toLowerCase());
  return p.length ? p.join(' · ') : 'Sin acciones';
}

export function TarjetaRutinas() {
  const { rutinas, destinos, pc } = useMando();
  const [editar, setEditar] = useState(null);
  const puedeEncender = nativo && pc?.wake?.length > 0;
  return (
    <section className="tarjeta">
      <h3><AlarmClock size={16} />Rutinas</h3>
      {rutinas.length === 0 ? (
        <>
          <p className="rutinas-intro">Que la TV haga cosas sola a su hora. Empieza con una:</p>
          <div className="plantillas">
            {PLANTILLAS.map((p) => {
              const Icono = ICONOS[p.icono];
              return (
                <button key={p.nombre} className="plantilla" onClick={() => { toque(); setEditar({ ...p, encender: p.encender && puedeEncender }); }}>
                  <Icono size={20} />
                  <b>{p.nombre}</b>
                  <small>{p.hora} · {textoDias(p.dias)}</small>
                </button>
              );
            })}
          </div>
        </>
      ) : (
        <div className="rutinas">
          {rutinas.map((r) => {
            const Icono = ICONOS[r.icono] || AlarmClock;
            return (
              <div key={r.id} className={'rutina' + (r.activa ? '' : ' apagada')}>
                <button className="rutina-cuerpo" onClick={() => { toque(); setEditar(r); }}>
                  <span className="rutina-ico"><Icono size={18} /></span>
                  <span className="grow">
                    <span className="rutina-hora">{r.hora}<small>{textoDias(r.dias)}</small></span>
                    <b>{r.nombre}</b>
                    <small>{resumenAcciones(r, destinos)}</small>
                  </span>
                </button>
                <label className="switch" aria-label={'Activar ' + r.nombre}>
                  <input type="checkbox" checked={r.activa} onChange={(e) => { toque(); send({ t: 'rutina.poner', rutina: { ...r, activa: e.target.checked } }); }} /><span />
                </label>
              </div>
            );
          })}
        </div>
      )}
      <button className="boton sutil rutinas-nueva" onClick={() => { toque(); setEditar({ nombre: '', icono: 'sol', hora: '08:00', dias: [1, 2, 3, 4, 5], encender: false, abrir: '', volumen: null, fin: '' }); }}>
        <Plus size={16} />Nueva rutina
      </button>
      {editar && createPortal(<Editor inicial={editar} puedeEncender={puedeEncender} cerrar={() => setEditar(null)} />, document.body)}
    </section>
  );
}

function Editor({ inicial, puedeEncender, cerrar }) {
  const { destinos, np } = useMando();
  const [r, setR] = useState({ ...inicial });
  const cambiar = (k, v) => setR((x) => ({ ...x, [k]: v }));
  const nuevo = !inicial.id;
  const diaOn = (d) => r.dias.includes(d);

  function guardar() {
    if (!r.dias.length) { toast('Elige al menos un día'); return; }
    toque(true);
    send({ t: 'rutina.poner', rutina: { ...r, nombre: r.nombre.trim() || 'Rutina', activa: r.activa !== false } });
    toast(nuevo ? 'Rutina creada' : 'Rutina guardada');
    cerrar();
  }

  return (
    <div className="velo" onClick={cerrar}>
      <div className="hoja rutina-editor" onClick={(e) => e.stopPropagation()}>
        <div className="hoja-cab">
          <div className="grow"><b>{nuevo ? 'Nueva rutina' : 'Editar rutina'}</b><small>Se hace sola a la hora elegida</small></div>
          <button className="hoja-x" onClick={cerrar} aria-label="Cerrar"><X size={20} /></button>
        </div>
        <div className="editor-cuerpo">
          <div className="editor-fila">
            <input className="campo" value={r.nombre} maxLength={40} placeholder="Nombre (p. ej. Buenos días)" onChange={(e) => cambiar('nombre', e.target.value)} />
            <input className="campo hora" type="time" value={r.hora} onChange={(e) => e.target.value && cambiar('hora', e.target.value)} aria-label="Hora" />
          </div>
          <div className="dias" role="group" aria-label="Días">
            {DIAS.map(({ d, l }) => (
              <button key={d} type="button" className={diaOn(d) ? 'on' : ''} aria-pressed={diaOn(d)}
                onClick={() => { toque(); cambiar('dias', diaOn(d) ? r.dias.filter((x) => x !== d) : [...r.dias, d]); }}>{l}</button>
            ))}
          </div>

          <label className={'ajuste' + (puedeEncender ? '' : ' deshabilitado')}>
            <div><b><Power size={14} /> Encender el PC</b><small>{puedeEncender ? 'Tu teléfono envía la señal 2 min antes. Tiene que estar en el Wi-Fi de casa.' : 'Activa antes el encendido por red del PC (aparece “Encender PC” cuando está apagado).'}</small></div>
            <span className="switch"><input type="checkbox" disabled={!puedeEncender} checked={!!r.encender} onChange={(e) => { toque(); cambiar('encender', e.target.checked); }} /><span /></span>
          </label>

          <div className="editor-grupo">
            <b>Abrir</b>
            <div className="opciones">
              <button type="button" className={!r.abrir ? 'on' : ''} onClick={() => cambiar('abrir', '')}>Nada</button>
              {destinos.map((d) => (
                <button key={d.id} type="button" className={r.abrir === d.id ? 'on' : ''} onClick={() => { toque(); cambiar('abrir', d.id); }}>{d.nombre}</button>
              ))}
              {(np?.url || r.abrir === 'url') && (
                <button type="button" className={r.abrir === 'url' ? 'on' : ''} onClick={() => { toque(); setR((x) => (np?.url ? { ...x, abrir: 'url', url: np.url, urlNombre: np.title } : { ...x, abrir: 'url' })); }}>
                  {r.abrir === 'url' ? (r.urlNombre || 'Enlace guardado') : 'Lo que suena ahora'}
                </button>
              )}
            </div>
          </div>

          <label className="ajuste">
            <div><b>Volumen del PC</b><small>{typeof r.volumen === 'number' ? `Lo pone en ${r.volumen}` : 'No lo cambia'}</small></div>
            <span className="switch"><input type="checkbox" checked={typeof r.volumen === 'number'} onChange={(e) => { toque(); cambiar('volumen', e.target.checked ? 30 : null); }} /><span /></span>
          </label>
          {typeof r.volumen === 'number' && (
            <input type="range" min="0" max="100" step="5" value={r.volumen} style={{ '--pct': r.volumen + '%' }} onChange={(e) => cambiar('volumen', Number(e.target.value))} aria-label="Volumen" className="editor-vol" />
          )}

          <div className="editor-grupo">
            <b>Y después</b>
            <div className="opciones">
              {FIN.map((f) => <button key={f.id} type="button" className={r.fin === f.id ? 'on' : ''} onClick={() => { toque(); cambiar('fin', f.id); }}>{f.l}</button>)}
            </div>
          </div>
        </div>
        <div className="editor-botones">
          {!nuevo && <button className="boton sutil" onClick={() => { toque(); send({ t: 'rutina.quitar', id: r.id }); cerrar(); }} aria-label="Borrar"><Trash2 size={16} /></button>}
          {!nuevo && <button className="boton sutil" onClick={() => { toque(true); send({ t: 'rutina.probar', id: r.id }); toast('Probando la rutina en el PC'); }}><Play size={15} />Probar</button>}
          <button className="boton primario grow" onClick={guardar}>Guardar</button>
        </div>
      </div>
    </div>
  );
}
