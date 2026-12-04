// Avisos de versión nueva: app del teléfono, app del PC y extensión del navegador.
// La última versión se consulta en GitHub (desde el PC, o desde el teléfono si el PC es antiguo).
import { useEffect, useState } from 'react';
import { ArrowUpCircle, Smartphone, Monitor, Puzzle, X, Download, RotateCw, ChevronRight } from 'lucide-react';
import { useMando, send } from './conexion';
import { abrirEnlace, toque } from './nativo';

export const VERSION_APP = __APP_VERSION__;
const REPO = 'D13G0ARJ/mando';
const CACHE = 'mando.ultimaVersion';

export function cmpV(a, b) {
  const pa = String(a || '0').split('.').map((x) => parseInt(x, 10) || 0);
  const pb = String(b || '0').split('.').map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  return 0;
}

function enlaces(latest) {
  const base = `https://github.com/${REPO}/releases`;
  return { latest, page: `${base}/tag/v${latest}`, apk: `${base}/download/v${latest}/Mando.apk`, exe: `${base}/download/v${latest}/Mando-Setup.exe` };
}

// Consulta propia a GitHub, como mucho cada 6 horas.
function useUltimaGithub() {
  const [u, setU] = useState(() => { try { return JSON.parse(localStorage.getItem(CACHE)); } catch { return null; } });
  useEffect(() => {
    if (u && Date.now() - u.checked < 6 * 3600 * 1000) return;
    fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' } })
      .then((r) => (r.ok ? r.json() : null))
      .then((r) => {
        const latest = String(r?.tag_name || '').replace(/^v/, '');
        if (!/^\d+\.\d+\.\d+$/.test(latest)) return;
        const nu = { ...enlaces(latest), checked: Date.now() };
        localStorage.setItem(CACHE, JSON.stringify(nu));
        setU(nu);
      })
      .catch(() => {});
  }, []);
  return u;
}

// Qué hay que actualizar ahora mismo.
export function usePendientes() {
  const { versions: v, ext } = useMando();
  const propia = useUltimaGithub();
  let u = v?.update || null;
  if (propia && (!u || cmpV(propia.latest, u.latest) > 0)) u = propia;
  const out = [];
  if (u && cmpV(VERSION_APP, u.latest) < 0) out.push({ id: 'tel', u });
  if (u && v?.pc && cmpV(v.pc, u.latest) < 0) out.push({ id: 'pc', u, actual: v.pc });
  else if (ext && v?.pc && v.ext && cmpV(v.ext, v.pc) < 0) out.push({ id: 'ext', actual: v.ext, pc: v.pc, fallo: v.extReloadFailed, browser: v.browser });
  return { pendientes: out, ultima: u?.latest || null };
}

const PAGINAS = { Brave: 'brave://extensions', Chrome: 'chrome://extensions', Edge: 'edge://extensions', Opera: 'opera://extensions' };

// Franja compacta que abre la hoja con los pasos.
export function AvisoActualizacion() {
  const { pendientes, ultima } = usePendientes();
  const [abierta, setAbierta] = useState(false);
  if (!pendientes.length) return null;
  const solo = pendientes.length === 1 ? pendientes[0].id : null;
  const texto = solo === 'ext' ? 'Recarga la extensión del navegador'
    : solo === 'tel' ? `Mando ${ultima} disponible para el teléfono`
    : solo === 'pc' ? `Mando ${ultima} disponible para el PC`
    : `Mando ${ultima} disponible`;
  return (
    <>
      <button className="aviso-version" onClick={() => { toque(); setAbierta(true); }}>
        <ArrowUpCircle size={20} />
        <span className="grow"><b>{texto}</b><small>Toca para ver cómo actualizar</small></span>
        <ChevronRight size={18} />
      </button>
      {abierta && <HojaActualizar pendientes={pendientes} ultima={ultima} cerrar={() => setAbierta(false)} />}
    </>
  );
}

function HojaActualizar({ pendientes, ultima, cerrar }) {
  const [recargando, setRecargando] = useState(false);
  return (
    <div className="velo" onClick={cerrar}>
      <div className="hoja hoja-act" onClick={(e) => e.stopPropagation()}>
        <div className="hoja-cab">
          <div className="grow">
            <b>{pendientes.some((p) => p.id !== 'ext') ? `Actualizar a Mando ${ultima}` : 'Actualizar la extensión'}</b>
            <small>No pierdes el emparejamiento ni la cola</small>
          </div>
          <button className="hoja-x" onClick={cerrar} aria-label="Cerrar"><X size={20} /></button>
        </div>

        {pendientes.map((p) => p.id === 'tel' ? (
          <section key="tel" className="act-bloque">
            <h4><Smartphone size={17} />Este teléfono <small>{VERSION_APP} → {ultima}</small></h4>
            <ol className="act-pasos">
              <li>Toca <b>Descargar</b>. Se abre el navegador y baja <i>Mando.apk</i>.</li>
              <li>Abre el archivo descargado (desde la notificación o la carpeta Descargas) y pulsa <b>Actualizar</b>.</li>
              <li>Si Android pide permiso para instalar apps desde el navegador, actívalo y vuelve atrás.</li>
            </ol>
            <button className="boton" onClick={() => { toque(true); abrirEnlace(p.u.apk); }}><Download size={18} />Descargar Mando.apk</button>
          </section>
        ) : p.id === 'pc' ? (
          <section key="pc" className="act-bloque">
            <h4><Monitor size={17} />El PC <small>{p.actual} → {ultima}</small></h4>
            <ol className="act-pasos">
              <li>Toca <b>Descargar en el PC</b>: el PC abre la descarga de <i>Mando-Setup.exe</i> y muestra la ventana de Mando.</li>
              <li>En el PC, abre el archivo e instálalo encima. Si Windows avisa, pulsa <b>Más información → Ejecutar de todas formas</b>.</li>
              <li>Al terminar, Mando se abre solo y el teléfono se reconecta.</li>
            </ol>
            <button className="boton" onClick={() => { toque(true); send({ t: 'pc.update' }); cerrar(); }}><Download size={18} />Descargar en el PC</button>
          </section>
        ) : (
          <section key="ext" className="act-bloque">
            <h4><Puzzle size={17} />Extensión del navegador <small>{p.actual === '0' ? 'antigua' : p.actual} → {p.pc}</small></h4>
            {p.actual === '0' ? (
              <ol className="act-pasos">
                <li>Esta vez hay que hacerlo a mano en el PC; las próximas veces bastará con un botón aquí.</li>
                <li>Abre <code>{PAGINAS[p.browser] || 'brave://extensions'}</code> en el navegador donde ves los videos.</li>
                <li>En la tarjeta de <b>Mando</b> pulsa el botón <b>⟳</b> (recargar).</li>
              </ol>
            ) : p.fallo ? (
              <ol className="act-pasos">
                <li>El navegador la carga desde otra carpeta, por eso no se actualizó. Hay que cambiarla una sola vez, en el PC:</li>
                <li>Abre <code>{PAGINAS[p.browser] || 'brave://extensions'}</code> y en <b>Mando</b> pulsa <b>Quitar</b>.</li>
                <li>Pulsa <b>Cargar descomprimida</b> y elige la carpeta que abre el botón <b>Abrir carpeta de la extensión</b> de la ventana de Mando en el PC.</li>
                <li>Desde entonces se actualiza sola con el instalador del PC.</li>
              </ol>
            ) : (
              <>
                <p className="act-texto">Toca el botón y la extensión se recarga sola con la versión nueva. A mano: en el PC abre <code>{PAGINAS[p.browser] || 'brave://extensions'}</code> y pulsa ⟳ en la tarjeta de Mando.</p>
                <button className="boton" disabled={recargando} onClick={() => { toque(true); setRecargando(true); send({ t: 'ext.reload' }); setTimeout(() => setRecargando(false), 6000); }}>
                  <RotateCw size={18} className={recargando ? 'gira' : ''} />{recargando ? 'Recargando…' : 'Recargar extensión'}
                </button>
              </>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}
