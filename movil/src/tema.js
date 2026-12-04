// Temas visuales. Se guardan en el teléfono y se aplican antes de dibujar la app.
import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core';

const CLAVE = 'mando.tema';

// muestra: [fondo, tarjeta, acento, texto]; vidrio = superficies translúcidas.
export const TEMAS = [
  { id: 'original', nombre: 'Carbón', desc: 'Oscuro con coral', color: '#0b0c0f', muestra: ['#0b0c0f', '#1d2027', '#ff7a45', '#f0f0f4'] },
  { id: 'cristal', nombre: 'Cristal', desc: 'Vidrio sobre aurora', vidrio: true, color: '#0d0b2b',
    muestra: ['radial-gradient(80% 70% at 0% 0%, #7c4dff, transparent 70%), radial-gradient(70% 60% at 100% 60%, #00c2ff, transparent 70%), radial-gradient(70% 60% at 30% 110%, #ff3d9a, transparent 70%), #0d0b2b', 'rgba(255,255,255,0.16)', '#7cf3ff', '#f5f6ff'] },
  { id: 'neon', nombre: 'Neón', desc: 'Synthwave con brillo', color: '#0b0219',
    muestra: ['radial-gradient(100% 60% at 50% 110%, rgba(255,43,214,0.55), transparent 70%), #0b0219', '#200d45', '#ff2bd6', '#2de2e6'] },
  { id: 'atardecer', nombre: 'Atardecer', desc: 'Vidrio cálido', vidrio: true, color: '#1c0a2c',
    muestra: ['radial-gradient(80% 60% at 0% 0%, #7b2ff7, transparent 70%), radial-gradient(80% 60% at 100% 70%, #ff2f6d, transparent 70%), radial-gradient(100% 70% at 40% 120%, #ff8030, transparent 70%), #1c0a2c', 'rgba(255,236,225,0.18)', '#ffc56b', '#fff5ee'] },
  { id: 'abismo', nombre: 'Abismo', desc: 'Azul profundo y aguamarina', color: '#02101c',
    muestra: ['radial-gradient(100% 60% at 50% -10%, rgba(19,125,168,0.7), transparent 70%), #02101c', '#0b2740', '#2ef2c4', '#e8f7ff'] },
  { id: 'oro', nombre: 'Oro', desc: 'Negro y dorado', color: '#0b0a07',
    muestra: ['radial-gradient(100% 50% at 50% -10%, rgba(232,176,74,0.3), transparent 70%), #0b0a07', '#1f1c15', 'linear-gradient(160deg, #f6d48b, #d69a2f)', '#f6f0e4'] },
  { id: 'sakura', nombre: 'Sakura', desc: 'Claro, para ver con luz', claro: true, color: '#fff4f7',
    muestra: ['radial-gradient(90% 60% at 100% 0%, rgba(255,158,190,0.7), transparent 70%), #fff4f7', '#ffffff', '#d02a69', '#2b1220'] },
];

export function temaGuardado() {
  const id = localStorage.getItem(CLAVE);
  return TEMAS.some((t) => t.id === id) ? id : 'original';
}

export function aplicarTema(id) {
  const t = TEMAS.find((x) => x.id === id) || TEMAS[0];
  const html = document.documentElement;
  if (t.id === 'original') delete html.dataset.tema; else html.dataset.tema = t.id;
  if (t.vidrio) html.dataset.vidrio = ''; else delete html.dataset.vidrio;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t.color);
  if (Capacitor.isNativePlatform()) {
    try { Promise.resolve(SystemBars.setStyle({ style: t.claro ? SystemBarsStyle.Light : SystemBarsStyle.Dark })).catch(() => {}); } catch {}
  }
  return t.id;
}

export function cambiarTema(id) {
  localStorage.setItem(CLAVE, id);
  return aplicarTema(id);
}
