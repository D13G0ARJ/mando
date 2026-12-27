// Más → Atajos: órdenes de voz, widget de la pantalla de inicio y botón de ajustes rápidos.
import { Mic, LayoutGrid, SquarePlay, ChevronRight } from 'lucide-react';
import { anadirBotonRapido, anadirWidget, nativo, toque } from './nativo';
import { abrirHoja } from './navegar';
import { toast } from './conexion';

const Fila = ({ Icon, titulo, detalle, onClick }) => (
  <button className="fila-atajo" onClick={() => { toque(); onClick(); }}>
    <Icon size={20} /><span className="grow"><b>{titulo}</b><small>{detalle}</small></span><ChevronRight size={18} />
  </button>
);

export function TarjetaAtajos() {
  return (
    <section className="tarjeta atajos-tel">
      <h3>Atajos</h3>
      <Fila Icon={Mic} titulo="Órdenes de voz" detalle="El micrófono de arriba: «pon One Piece episodio 5»" onClick={() => abrirHoja('voz', { texto: '' })} />
      {nativo && <Fila Icon={LayoutGrid} titulo="Widget para la pantalla de inicio" detalle="Pausa, ±10 s, siguiente, volumen y voz" onClick={async () => {
        if (!(await anadirWidget())) toast('Mantén pulsada la pantalla de inicio → Widgets → Mando');
      }} />}
      {nativo && <Fila Icon={SquarePlay} titulo="Botón de ajustes rápidos" detalle="Pausa la TV deslizando desde arriba" onClick={async () => {
        const r = await anadirBotonRapido();
        if (r.ya) toast('Ya lo tienes en los ajustes rápidos');
        else if (!r.ok) toast('Desliza desde arriba, toca Editar y arrastra «Mando»');
      }} />}
    </section>
  );
}
