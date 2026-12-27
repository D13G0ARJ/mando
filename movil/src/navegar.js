// Ir a otra pantalla desde cualquier sitio (hojas, órdenes de voz) sin pasar props por todos lados.
let ir = null, abrir = null;
export function alNavegar(f) { ir = f; return () => { if (ir === f) ir = null; }; }
export const navegar = (tab, destino) => ir?.(tab, destino);
// Hojas que viven en App: 'voz' (con texto opcional) y 'quever' (con minutos opcional).
export function alAbrirHoja(f) { abrir = f; return () => { if (abrir === f) abrir = null; }; }
export const abrirHoja = (cual, datos) => abrir?.({ cual, datos, k: Date.now() });
export const irACanal = (arg, label) => navegar('explorar', { sitio: 'youtube', vista: { kind: 'yt.canal', arg, label: label || 'Canal' } });
