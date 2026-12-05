// Muestra la pantalla del teléfono: decodifica H.264 con WebCodecs y reproduce el sonido PCM.
// Mensajes binarios: [tipo 1 byte][tiempo 8 bytes, µs][datos]. 2 = cuadro clave, 3 = cuadro, 4 = sonido.
const $ = (id) => document.getElementById(id);
const lienzo = $('lienzo');
const ctx = lienzo.getContext('2d', { alpha: false, desynchronized: true });

let dec = null;
let codecActual = '';
let rehacer = false;
let esperaClave = true;
let hayImagen = false;

function codecDe(bytes) {
  // Busca el SPS (NAL 7) para saber perfil y nivel: avc1.PPCCLL
  for (let i = 0; i + 6 < bytes.length; i++) {
    if (bytes[i] === 0 && bytes[i + 1] === 0 && bytes[i + 2] === 1 && (bytes[i + 3] & 0x1f) === 7) {
      return 'avc1.' + [bytes[i + 4], bytes[i + 5], bytes[i + 6]].map((x) => x.toString(16).padStart(2, '0')).join('');
    }
  }
  return null;
}

function pedirClave() { esperaClave = true; window.espejo.clave(); }

function crearDecodificador(codec) {
  if (dec && dec.state !== 'closed') { try { dec.close(); } catch {} }
  dec = new VideoDecoder({
    output: dibujar,
    error: (e) => { console.error('decodificador', e); dec = null; codecActual = ''; pedirClave(); },
  });
  dec.configure({ codec, optimizeForLatency: true, hardwareAcceleration: 'no-preference' });
  codecActual = codec;
}

function dibujar(cuadro) {
  if (lienzo.width !== cuadro.displayWidth || lienzo.height !== cuadro.displayHeight) {
    lienzo.width = cuadro.displayWidth; lienzo.height = cuadro.displayHeight;
  }
  ctx.drawImage(cuadro, 0, 0);
  cuadro.close();
  if (!hayImagen) { hayImagen = true; $('estado').classList.add('fuera'); mostrarAyuda(); }
}

function video(tipo, tiempo, datos) {
  if (tipo === 2) {
    const codec = codecDe(datos);
    if (!codec) return;
    if (!dec || dec.state === 'closed' || codec !== codecActual || rehacer) { crearDecodificador(codec); rehacer = false; }
    esperaClave = false;
    dec.decode(new EncodedVideoChunk({ type: 'key', timestamp: tiempo, data: datos }));
    return;
  }
  if (!dec || esperaClave || dec.state !== 'configured') return;
  // Si el decodificador se atrasa, se salta hasta el próximo cuadro clave para no acumular retraso.
  if (dec.decodeQueueSize > 6) { pedirClave(); return; }
  dec.decode(new EncodedVideoChunk({ type: 'delta', timestamp: tiempo, data: datos }));
}

// ---------- Sonido ----------
let ac = null;
let siguiente = 0;
function sonido(datos) {
  if (!ac) ac = new AudioContext({ sampleRate: 48000, latencyHint: 'interactive' });
  if (ac.state === 'suspended') ac.resume();
  const pcm = new Int16Array(datos.buffer.slice(datos.byteOffset, datos.byteOffset + (datos.byteLength & ~3)));
  const n = pcm.length >> 1;
  if (!n) return;
  const buf = ac.createBuffer(2, n, 48000);
  const l = buf.getChannelData(0), r = buf.getChannelData(1);
  for (let i = 0; i < n; i++) { l[i] = pcm[2 * i] / 32768; r[i] = pcm[2 * i + 1] / 32768; }
  const src = ac.createBufferSource();
  src.buffer = buf;
  src.connect(ac.destination);
  const ahora = ac.currentTime;
  // Colchón de ~80 ms; si se desfasa demasiado, se reajusta.
  if (siguiente < ahora + 0.02 || siguiente > ahora + 0.3) siguiente = ahora + 0.08;
  src.start(siguiente);
  siguiente += buf.duration;
}

window.espejo.on('espejo-datos', (u8) => {
  if (!(u8 instanceof Uint8Array) || u8.length < 10) return;
  const tipo = u8[0];
  const tiempo = Number(new DataView(u8.buffer, u8.byteOffset + 1, 8).getBigUint64(0));
  const datos = u8.subarray(9);
  if (tipo === 4) sonido(datos);
  else if (tipo === 2 || tipo === 3) video(tipo, tiempo, datos);
});

window.espejo.on('espejo-inicio', (info) => {
  $('titulo').textContent = 'Conectando con ' + (info?.telefono || 'el teléfono') + '…';
  hayImagen = false;
  $('estado').classList.remove('fuera');
  rehacer = true;
  pedirClave();
});

window.espejo.on('espejo-tam', () => { rehacer = true; });

// ---------- Salir y ayuda ----------
let tAyuda = 0, tCursor = 0;
function mostrarAyuda() {
  $('ayuda').classList.remove('fuera');
  clearTimeout(tAyuda);
  tAyuda = setTimeout(() => $('ayuda').classList.add('fuera'), 4000);
}
addEventListener('keydown', (e) => { if (e.key === 'Escape') window.espejo.cerrar(); });
addEventListener('dblclick', () => window.espejo.cerrar());
addEventListener('mousemove', () => {
  document.body.classList.remove('quieto');
  clearTimeout(tCursor);
  tCursor = setTimeout(() => document.body.classList.add('quieto'), 2000);
  if (hayImagen) mostrarAyuda();
});
mostrarAyuda();
