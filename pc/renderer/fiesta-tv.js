// Tarjeta del modo fiesta en la TV: QR para unirse, quién está y qué viene.
// Grande al empezar y cuando pasa algo; a los 20 s se encoge a un QR pequeño en la esquina.
const $ = (id) => document.getElementById(id);
let tMini = 0, tAviso = 0, antes = null, primera = true;

function expandir(ms = 20000) {
  $('card').classList.remove('mini');
  clearTimeout(tMini);
  tMini = setTimeout(() => $('card').classList.add('mini'), ms);
}

function aviso(texto) {
  $('aviso').textContent = texto;
  $('aviso').classList.add('on');
  clearTimeout(tAviso);
  tAviso = setTimeout(() => $('aviso').classList.remove('on'), 6000);
  expandir(9000);
}

const imgOk = (u) => /^https:\/\/i\.ytimg\.com\//.test(u || '');

window.fiesta.on((e) => {
  if (!e || !e.activa) return;
  $('qr').innerHTML = e.qr || '';
  $('url').textContent = (e.url || '').replace(/^https?:\/\//, '');
  const n = (e.invitados || []).length;
  $('gente').textContent = n ? (n === 1 ? '1 persona: ' : n + ' personas: ') + e.invitados.slice(0, 3).join(', ') + (n > 3 ? '…' : '') : 'Nadie conectado aún';
  const sig = (e.cola || [])[0];
  $('sigue').style.display = sig ? '' : 'none';
  if (sig) {
    $('sigueT').textContent = sig.title || '';
    $('sigueP').textContent = sig.por ? 'de ' + sig.por : sig.channel || '';
    $('sigueArte').outerHTML = imgOk(sig.thumb) ? `<img id="sigueArte" src="${sig.thumb}" alt="">` : '<div id="sigueArte" class="ph"></div>';
  }
  if (primera) { primera = false; $('card').classList.remove('oculta'); expandir(); }
  else if (antes) {
    // Avisos de lo que pasó desde la última vez.
    const nuevos = (e.invitados || []).filter((x) => !antes.invitados.includes(x));
    const viejos = new Set(antes.cola.map((x) => x.qid));
    const puesto = (e.cola || []).find((x) => !viejos.has(x.qid) && x.por);
    if (puesto) aviso(`${puesto.por} añadió: ${puesto.title}`);
    else if (nuevos.length) aviso(`${nuevos[0]} se unió a la fiesta`);
  }
  antes = { invitados: e.invitados || [], cola: e.cola || [] };
});
