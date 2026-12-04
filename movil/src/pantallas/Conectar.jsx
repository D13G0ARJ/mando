import { useEffect, useRef, useState } from 'react';
import { Monitor, ChevronRight, Keyboard, ArrowLeft, Delete, Wifi } from 'lucide-react';
import { descubrir, probarHost, pedirCodigo, confirmarCodigo } from '../conexion';
import { nativo, toque } from '../nativo';

export default function Conectar() {
  const [paso, setPaso] = useState('buscar'); // buscar | manual | codigo
  const [pc, setPc] = useState(null);
  const [req, setReq] = useState(null);
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);

  async function elegir(p) {
    setError(''); setOcupado(true);
    try {
      const id = await pedirCodigo(p);
      setPc(p); setReq(id); setPaso('codigo');
    } catch {
      setError(`No se pudo contactar a ${p.name || p.host}. ¿Está abierta la app Mando en el PC?`);
    } finally { setOcupado(false); }
  }

  if (paso === 'codigo') {
    return <Codigo pc={pc} req={req} volver={() => setPaso('buscar')} reintentar={() => elegir(pc)} />;
  }

  return (
    <div className="conectar">
      <div className="conectar-top">
        <img src="/icon.svg" alt="" className="logo" />
        <h1>Mando</h1>
        <p>Controla YouTube y Crunchyroll de tu PC desde aquí.</p>
      </div>
      {paso === 'buscar'
        ? <Buscar elegir={elegir} ocupado={ocupado} manual={() => { setError(''); setPaso('manual'); }} />
        : <Manual elegir={elegir} ocupado={ocupado} volver={() => setPaso('buscar')} setError={setError} />}
      {error && <p className="error">{error}</p>}
    </div>
  );
}

function Buscar({ elegir, manual, ocupado }) {
  const [pcs, setPcs] = useState([]);
  const [buscando, setBuscando] = useState(true);

  useEffect(() => {
    let vivo = true;
    async function ronda() {
      setBuscando(true);
      const r = await descubrir(1600);
      if (!vivo) return;
      setPcs((prev) => {
        const m = new Map(prev.map((p) => [p.id, p]));
        r.forEach((p) => m.set(p.id, p));
        return [...m.values()];
      });
      setBuscando(false);
    }
    ronda();
    const t = setInterval(ronda, 4000);
    return () => { vivo = false; clearInterval(t); };
  }, []);

  return (
    <div className="panel">
      <div className="panel-tit">
        <span>PCs en tu red</span>
        {buscando && <span className="radar" aria-label="Buscando" />}
      </div>
      {pcs.length === 0 && (
        <div className="vacio-lista">
          <Wifi size={22} />
          <p>{nativo ? 'Buscando… Abre la app Mando en el PC y usa la misma red WiFi.' : 'En el navegador no se puede buscar. Escribe la dirección del PC.'}</p>
        </div>
      )}
      {pcs.map((p) => (
        <button key={p.id} className="fila-pc" disabled={ocupado} onClick={() => { toque(); elegir(p); }}>
          <span className="ico"><Monitor size={20} /></span>
          <span className="grow"><b>{p.name}</b><small>{p.host}</small></span>
          <ChevronRight size={18} />
        </button>
      ))}
      <button className="fila-pc sutil" onClick={manual}>
        <span className="ico"><Keyboard size={20} /></span>
        <span className="grow"><b>Escribir la dirección</b><small>Aparece en la app del PC</small></span>
        <ChevronRight size={18} />
      </button>
    </div>
  );
}

function Manual({ elegir, volver, ocupado, setError }) {
  const [host, setHost] = useState(localStorage.getItem('mando.ultimoHost') || '192.168.1.');
  async function ir(e) {
    e.preventDefault();
    setError('');
    try {
      const p = await probarHost(host);
      localStorage.setItem('mando.ultimoHost', host);
      elegir(p);
    } catch {
      setError('No hay respuesta en esa dirección. Revisa que el PC y el teléfono estén en la misma red.');
    }
  }
  return (
    <form className="panel" onSubmit={ir}>
      <div className="panel-tit"><button type="button" className="atras" onClick={volver}><ArrowLeft size={18} /></button><span>Dirección del PC</span></div>
      <input className="campo grande" value={host} onChange={(e) => setHost(e.target.value)} inputMode="decimal" autoFocus spellCheck={false} />
      <button className="boton primario" disabled={ocupado}>{ocupado ? 'Conectando…' : 'Conectar'}</button>
    </form>
  );
}

function Codigo({ pc, req, volver, reintentar }) {
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState('');
  const [mal, setMal] = useState(false);
  const enviando = useRef(false);

  async function enviar(c) {
    if (enviando.current) return;
    enviando.current = true;
    try {
      const r = await confirmarCodigo(pc, req, c);
      if (r.ok) { toque(true); return; }
      toque(true);
      setMal(true); setTimeout(() => setMal(false), 450);
      setCode('');
      if (r.error === 'expired') setMsg('El código caducó. Pide uno nuevo.');
      else setMsg(`Código incorrecto. Te quedan ${r.left} intentos.`);
    } catch {
      setMsg('Se perdió la conexión con el PC.');
    } finally { enviando.current = false; }
  }

  function tecla(d) {
    toque();
    setMsg('');
    if (d === 'del') return setCode((c) => c.slice(0, -1));
    setCode((c) => {
      if (c.length >= 4) return c;
      const n = c + d;
      if (n.length === 4) enviar(n);
      return n;
    });
  }

  return (
    <div className="conectar codigo">
      <div className="panel-tit"><button className="atras" onClick={volver}><ArrowLeft size={18} /></button><span>{pc.name}</span></div>
      <div className="codigo-cuerpo">
        <h2>Escribe el código<br />que ves en la pantalla</h2>
        <div className={'casillas' + (mal ? ' mal' : '')}>
          {[0, 1, 2, 3].map((i) => <span key={i} className={i < code.length ? 'llena' : i === code.length ? 'actual' : ''}>{code[i] || ''}</span>)}
        </div>
        <p className="aviso">{msg || ' '}</p>
        {msg.includes('caducó') && <button className="boton" onClick={reintentar}>Pedir otro código</button>}
      </div>
      <div className="teclado-num">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'].map((d, i) => d === ''
          ? <span key={i} />
          : <button key={i} onClick={() => tecla(d)} aria-label={d === 'del' ? 'Borrar' : d}>{d === 'del' ? <Delete size={24} /> : d}</button>)}
      </div>
    </div>
  );
}
