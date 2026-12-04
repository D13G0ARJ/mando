import { useEffect, useRef, useState } from 'react';
import { Keyboard, ArrowLeft, ArrowRight, ArrowUp, ArrowDown, CornerDownLeft, Delete, X, Undo2, Eye, EyeOff } from 'lucide-react';
import { send, on, useMando } from '../conexion';
import { toque, pantallaEncendida } from '../nativo';
import { useAjuste } from '../App';

export default function Touchpad() {
  const [sens] = useAjuste('sensibilidad', 1.6);
  const [despierta] = useAjuste('pantallaEncendida', true);
  const [teclado, setTeclado] = useState(false);
  const [verPantalla, setVerPantalla] = useAjuste('verPantalla', false);
  const [imagen, setImagen] = useState(null);
  const { status } = useMando();
  const pad = useRef(null);

  // Vista previa de la pantalla del PC (≈1 imagen por segundo, solo mientras esta pestaña está abierta).
  useEffect(() => {
    if (!verPantalla || status !== 'online') { setImagen(null); return; }
    send({ t: 'screen', on: true });
    const off = on('screen', (m) => setImagen(m.img));
    return () => { off(); send({ t: 'screen', on: false }); };
  }, [verPantalla, status]);

  useEffect(() => {
    if (!despierta) return;
    pantallaEncendida(true);
    return () => pantallaEncendida(false);
  }, [despierta]);

  useGestos(pad, sens);

  return (
    <div className="pantalla touchpad">
      <div className={'pad' + (imagen ? ' con-pantalla' : '')} ref={pad}>
        {imagen && <img className="pad-pantalla" src={imagen} alt="" draggable={false} />}
        <button className="pad-ojo" onTouchStart={(e) => e.stopPropagation()} onClick={() => { toque(); setVerPantalla(!verPantalla); }}
          aria-label={verPantalla ? 'Ocultar la pantalla del PC' : 'Ver la pantalla del PC'}>
          {verPantalla ? <EyeOff size={17} /> : <Eye size={17} />}
        </button>
        <div className="pad-ayuda">
          <span>Toca para clic</span><span>Dos dedos: clic derecho y desplazar</span><span>Mantén para arrastrar</span>
        </div>
      </div>
      <div className="clics">
        <button onPointerDown={() => { toque(); send({ t: 'click', b: 'left' }); }}>Izquierdo</button>
        <button onPointerDown={() => { toque(); send({ t: 'click', b: 'right' }); }}>Derecho</button>
      </div>
      {teclado ? <Teclado cerrar={() => setTeclado(false)} /> : (
        <div className="teclas">
          <button className="ancho" onClick={() => { toque(); setTeclado(true); }}><Keyboard size={19} />Teclado</button>
          <Tecla k="browserback" etiqueta={<Undo2 size={19} />} aria="Atrás" />
          <Tecla k="esc" etiqueta="Esc" />
          <Tecla k="f" etiqueta="F" aria="Pantalla completa" />
          <Tecla k="space" etiqueta="␣" aria="Espacio" />
        </div>
      )}
    </div>
  );
}

function Tecla({ k, etiqueta, aria, mods }) {
  return <button aria-label={aria} onClick={() => { toque(); send({ t: 'key', k, mods }); }}>{etiqueta}</button>;
}

function Teclado({ cerrar }) {
  const [txt, setTxt] = useState('');
  const prev = useRef('');
  const input = useRef(null);
  useEffect(() => { input.current?.focus(); }, []);

  function cambio(v) {
    const p = prev.current;
    // Envía solo la diferencia: lo que se añadió o cuántos caracteres se borraron.
    let i = 0;
    while (i < p.length && i < v.length && p[i] === v[i]) i++;
    const borrar = p.length - i;
    for (let b = 0; b < borrar; b++) send({ t: 'key', k: 'backspace' });
    const nuevo = v.slice(i);
    if (nuevo) send({ t: 'text', s: nuevo });
    prev.current = v;
    setTxt(v);
  }

  return (
    <div className="teclado">
      <div className="teclado-fila">
        <input
          ref={input} className="campo" value={txt} placeholder="Escribe y se escribe en el PC"
          autoCapitalize="off" autoCorrect="off" spellCheck={false} enterKeyHint="send"
          onChange={(e) => cambio(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') { e.preventDefault(); send({ t: 'key', k: 'enter' }); prev.current = ''; setTxt(''); }
            else if (e.key === 'Backspace' && !txt) send({ t: 'key', k: 'backspace' });
          }}
        />
        <button className="cerrar" onClick={cerrar} aria-label="Cerrar teclado"><X size={20} /></button>
      </div>
      <div className="teclas">
        <Tecla k="esc" etiqueta="Esc" />
        <Tecla k="tab" etiqueta="Tab" />
        <Tecla k="left" etiqueta={<ArrowLeft size={18} />} aria="Izquierda" />
        <Tecla k="up" etiqueta={<ArrowUp size={18} />} aria="Arriba" />
        <Tecla k="down" etiqueta={<ArrowDown size={18} />} aria="Abajo" />
        <Tecla k="right" etiqueta={<ArrowRight size={18} />} aria="Derecha" />
        <Tecla k="backspace" etiqueta={<Delete size={18} />} aria="Borrar" />
        <Tecla k="enter" etiqueta={<CornerDownLeft size={18} />} aria="Enter" />
      </div>
    </div>
  );
}

// ---------- Gestos ----------
function useGestos(ref, sens) {
  const sensRef = useRef(sens);
  sensRef.current = sens;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let g = null;            // gesto en curso
    let acc = { dx: 0, dy: 0, sy: 0, sx: 0 };
    let raf = 0;

    function flush() {
      raf = 0;
      if (acc.dx || acc.dy) {
        const dx = Math.trunc(acc.dx), dy = Math.trunc(acc.dy);
        if (dx || dy) { send({ t: 'move', dx, dy }); acc.dx -= dx; acc.dy -= dy; }
      }
      if (Math.abs(acc.sy) >= 1 || Math.abs(acc.sx) >= 1) {
        const sy = Math.trunc(acc.sy), sx = Math.trunc(acc.sx);
        send({ t: 'scroll', dy: sy, dx: sx }); acc.sy -= sy; acc.sx -= sx;
      }
    }
    const programar = () => { if (!raf) raf = requestAnimationFrame(flush); };

    const centro = (ts) => {
      let x = 0, y = 0;
      for (const t of ts) { x += t.clientX; y += t.clientY; }
      return { x: x / ts.length, y: y / ts.length };
    };

    const esBoton = (e) => e.target && e.target.closest && e.target.closest('.pad-ojo');

    function start(e) {
      if (esBoton(e)) return;
      e.preventDefault();
      const c = centro(e.touches);
      if (!g) {
        g = { t0: performance.now(), max: e.touches.length, movido: 0, last: c, lastT: performance.now(), arrastre: false };
        g.largo = setTimeout(() => {
          if (g && g.max === 1 && g.movido < 8) { g.arrastre = true; toque(true); send({ t: 'button', b: 'left', down: true }); el.classList.add('arrastrando'); }
        }, 420);
      } else {
        g.max = Math.max(g.max, e.touches.length);
        g.last = c;
      }
      el.classList.add('tocando');
    }

    function move(e) {
      if (esBoton(e)) return;
      e.preventDefault();
      if (!g) return;
      const c = centro(e.touches);
      const now = performance.now();
      const dx = c.x - g.last.x, dy = c.y - g.last.y;
      const dt = Math.max(1, now - g.lastT);
      g.last = c; g.lastT = now;
      g.movido += Math.abs(dx) + Math.abs(dy);
      if (e.touches.length >= 2) {
        acc.sy += -dy * 2.2; acc.sx += -dx * 2.2; // desplazamiento "natural", como en el móvil
      } else {
        const vel = Math.hypot(dx, dy) / dt; // px/ms
        const ganancia = sensRef.current * (1 + Math.min(vel, 2.5) * 0.9);
        acc.dx += dx * ganancia; acc.dy += dy * ganancia;
      }
      programar();
    }

    function end(e) {
      if (esBoton(e)) return;
      e.preventDefault();
      if (!g || e.touches.length > 0) { if (g && e.touches.length) g.last = centro(e.touches); return; }
      clearTimeout(g.largo);
      const dur = performance.now() - g.t0;
      if (g.arrastre) send({ t: 'button', b: 'left', down: false });
      else if (g.movido < 10 && dur < 280) {
        toque();
        send({ t: 'click', b: g.max >= 2 ? 'right' : 'left' });
      }
      g = null;
      el.classList.remove('tocando', 'arrastrando');
    }

    el.addEventListener('touchstart', start, { passive: false });
    el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', end, { passive: false });
    el.addEventListener('touchcancel', end, { passive: false });

    // Ratón (para probar en el navegador del PC).
    let md = null;
    const mdown = (e) => { if (esBoton(e)) return; md = { x: e.clientX, y: e.clientY, m: 0 }; };
    const mmove = (e) => { if (!md) return; const dx = e.clientX - md.x, dy = e.clientY - md.y; md.x = e.clientX; md.y = e.clientY; md.m += Math.abs(dx) + Math.abs(dy); acc.dx += dx * sensRef.current; acc.dy += dy * sensRef.current; programar(); };
    const mup = () => { if (md && md.m < 4) send({ t: 'click', b: 'left' }); md = null; };
    el.addEventListener('mousedown', mdown);
    window.addEventListener('mousemove', mmove);
    window.addEventListener('mouseup', mup);

    return () => {
      el.removeEventListener('touchstart', start);
      el.removeEventListener('touchmove', move);
      el.removeEventListener('touchend', end);
      el.removeEventListener('touchcancel', end);
      el.removeEventListener('mousedown', mdown);
      window.removeEventListener('mousemove', mmove);
      window.removeEventListener('mouseup', mup);
      if (g) clearTimeout(g.largo);
      cancelAnimationFrame(raf);
    };
  }, [ref]);
}
