const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const ICON = {
  phone: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="6" y="2.5" width="12" height="19" rx="3"/><path d="M11 18.5h2"/></svg>',
  tv: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="4" width="19" height="13" rx="2.5"/><path d="M8 21h8"/></svg>',
};

function fmt(t) {
  t = Math.max(0, Math.floor(t || 0));
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0');
}
function ago(ts) {
  const d = Math.round((Date.now() - ts) / 60000);
  if (d < 1) return 'hace un momento';
  if (d < 60) return `hace ${d} min`;
  if (d < 1440) return `hace ${Math.round(d / 60)} h`;
  return `hace ${Math.round(d / 1440)} d`;
}

// ---------- Avisos de actualización ----------
function cmpV(a, b) {
  const pa = String(a || '0').split('.').map((x) => parseInt(x, 10) || 0);
  const pb = String(b || '0').split('.').map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  return 0;
}
const EXT_PAGE = { Brave: 'brave://extensions', Chrome: 'chrome://extensions', Edge: 'edge://extensions', Opera: 'opera://extensions' };

function renderUpdate(v) {
  const card = $('updCard');
  if (!v || !v.pc) { card.classList.add('hidden'); return; }
  const u = v.update;
  const pagina = EXT_PAGE[v.browser] || 'brave://extensions';
  let html = '';
  if (u && cmpV(v.pc, u.latest) < 0) {
    html = `
      <div class="aviso-cab"><span class="aviso-ico">↑</span><div><h3>Hay una versión nueva: Mando ${esc(u.latest)}</h3>
        <p>Tienes la ${esc(v.pc)}. Actualizar no borra los teléfonos emparejados ni la cola.</p></div>
        <button class="btn" data-open="${esc(u.page)}">Ver novedades</button></div>
      <ol class="steps">
        <li><div>Descarga el instalador nuevo<small><button class="btn primary" data-open="${esc(u.exe)}" style="margin-top:8px">Descargar Mando-Setup.exe</button></small></div></li>
        <li><div>Ábrelo e instálalo encima de la versión actual<small>Si Windows muestra “Windows protegió su PC”, pulsa <b>Más información → Ejecutar de todas formas</b>. Al final deja marcada la casilla para abrir Mando.</small></div></li>
        <li><div>Actualiza la app del teléfono<small>El teléfono mostrará un aviso con el botón para descargarla. Se instala encima y sigue emparejado.</small></div></li>
        <li><div>Recarga la extensión del navegador<small>Cuando Mando se abra de nuevo, aquí aparecerá el botón para hacerlo.</small></div></li>
      </ol>`;
  } else if (v.ext && cmpV(v.ext, v.pc) < 0) {
    const vieja = v.ext === '0' ? 'una versión antigua' : 'la versión ' + esc(v.ext);
    html = v.ext === '0' ? `
      <div class="aviso-cab"><span class="aviso-ico">⟳</span><div><h3>Recarga la extensión del navegador</h3>
        <p>La extensión tiene ${vieja} y Mando la ${esc(v.pc)}. Esta vez hay que recargarla a mano; las próximas veces bastará un botón.</p></div></div>
      <ol class="steps">
        <li><div>Abre <code>${pagina}</code><small>Escríbelo en la barra de direcciones del navegador donde ves los videos. En Chrome es <code>chrome://extensions</code>, en Edge <code>edge://extensions</code> y en Opera <code>opera://extensions</code>.</small></div></li>
        <li><div>En la tarjeta de <b>Mando</b> pulsa el botón ⟳ (recargar)<small>Si cargaste la extensión desde el .zip, antes descomprime el zip nuevo encima de esa carpeta.</small></div></li>
      </ol>` : v.extReloadFailed ? `
      <div class="aviso-cab"><span class="aviso-ico">!</span><div><h3>La extensión sigue sin actualizarse</h3>
        <p>El navegador la está cargando desde otra carpeta (por ejemplo, la del .zip), así que recargarla no basta. Cámbiala una vez a la carpeta de Mando y desde entonces se actualizará con el instalador:</p></div></div>
      <ol class="steps">
        <li><div>Abre <code>${pagina}</code><small>Escríbelo en la barra de direcciones del navegador donde ves los videos.</small></div></li>
        <li><div>En la tarjeta de <b>Mando</b> pulsa <b>Quitar</b></div></li>
        <li><div>Pulsa <b>Cargar descomprimida</b> y elige la carpeta de Mando<small><button class="btn" id="updOpenExt" style="margin-top:8px">Abrir carpeta de la extensión</button></small></div></li>
      </ol>` : `
      <div class="aviso-cab"><span class="aviso-ico">⟳</span><div><h3>Recarga la extensión del navegador</h3>
        <p>La extensión tiene ${vieja} y Mando la ${esc(v.pc)}. Recárgala para usar las funciones nuevas.</p></div>
        <button class="btn primary" id="updReload">Recargar extensión</button></div>
      <p class="aviso-nota">Si prefieres hacerlo a mano: abre <code>${pagina}</code> y pulsa ⟳ en la tarjeta de Mando.</p>`;
  }
  // Solo se redibuja si cambió (el estado llega varias veces por segundo mientras hay video).
  if (card.dataset.html !== html) { card.dataset.html = html; card.innerHTML = html; }
  card.classList.toggle('hidden', !html);
}

$('updCard').addEventListener('click', (e) => {
  const open = e.target.closest('[data-open]')?.dataset.open;
  if (open) window.mando.openRelease(open);
  if (e.target.closest('#updReload')) {
    e.target.textContent = 'Recargando…';
    e.target.disabled = true;
    window.mando.reloadExt();
  }
  if (e.target.closest('#updOpenExt')) window.mando.openExtDir();
});

let last = null;
function render(s) {
  renderUpdate(s.versions);
  last = s;
  $('pcName').textContent = s.name;
  $('stepName').textContent = s.name;
  if (document.activeElement !== $('name')) $('name').value = s.name;
  $('addr').textContent = s.addresses.length ? s.addresses[0] : 'Sin red';

  const phoneOn = s.phones.length > 0;
  $('pillPhone').classList.toggle('on', phoneOn);
  $('pillPhone').lastElementChild.textContent = phoneOn ? s.phones[0] : 'Sin teléfono';
  $('pillExt').classList.toggle('on', s.extension);
  $('pillExt').lastElementChild.textContent = s.extension ? 'Navegador conectado' : 'Navegador sin conectar';
  $('heroSub').textContent = phoneOn ? 'Todo listo. Ya puedes usar el teléfono como control.' : 'Controla YouTube y Crunchyroll desde el sofá.';

  $('extLead').textContent = s.extension
    ? 'Conectada. Si la desinstalas o cambias de navegador, repite estos pasos.'
    : 'Con ella el teléfono ve qué se reproduce y puede saltar intros, cambiar de episodio y adelantar al segundo.';
  $('extSteps').classList.toggle('hidden', s.extension);

  // Reproduciendo
  const np = s.nowPlaying;
  if (np) {
    const pct = np.duration ? Math.min(100, (np.time / np.duration) * 100) : 0;
    $('np').innerHTML = `
      <div class="np">
        <div class="art" style="background-image:url('${esc(np.artwork)}')"></div>
        <div>
          <div class="title">${esc(np.title)}</div>
          <div class="sub">${esc(np.subtitle)}</div>
          <div class="meta"><span class="site ${esc(np.site)}">${np.site === 'youtube' ? 'YouTube' : 'Crunchyroll'}</span>
            <span>${np.live ? 'En vivo' : fmt(np.time) + ' / ' + fmt(np.duration)}</span><span>${np.playing ? 'Reproduciendo' : 'En pausa'}</span></div>
          <div class="bar"><i style="transform:scaleX(${pct / 100})"></i></div>
        </div>
      </div>`;
  } else {
    $('np').innerHTML = `<div class="empty"><div class="ico">${ICON.tv}</div><div>Nada por ahora.<br><span class="muted">${s.extension ? 'Abre un video en YouTube o Crunchyroll.' : 'Instala la extensión para ver aquí lo que se reproduce.'}</span></div></div>`;
  }

  // Teléfonos
  const online = new Set(s.phones);
  $('devices').innerHTML = s.devices.length ? s.devices.map((d) => `
    <div class="row">
      <div class="ico">${ICON.phone}</div>
      <div class="grow"><div class="name">${esc(d.name)}</div>
        <div class="info">${online.has(d.name) ? '<span class="live">Conectado ahora</span>' : 'Visto ' + ago(d.lastSeen)}</div></div>
      <button class="btn ghost" data-revoke="${esc(d.id)}">Quitar</button>
    </div>`).join('') : '<p class="muted" style="margin:6px 0 0">Aún no has emparejado ningún teléfono.</p>';
}

$('devices').addEventListener('click', (e) => {
  const id = e.target.closest('[data-revoke]')?.dataset.revoke;
  if (id) window.mando.revoke(id);
});
$('copyAddr').addEventListener('click', () => {
  window.mando.copy($('addr').textContent);
  $('copyAddr').textContent = 'Copiado';
  setTimeout(() => ($('copyAddr').textContent = 'Copiar'), 1400);
});
$('openExt').addEventListener('click', () => window.mando.openExtDir());
$('name').addEventListener('change', async () => { $('name').value = await window.mando.setName($('name').value); });
$('name').addEventListener('keydown', (e) => { if (e.key === 'Enter') e.target.blur(); });
$('autostart').addEventListener('change', (e) => window.mando.setAutostart(e.target.checked));

window.mando.on('status', render);
window.mando.on('fatal', (msg) => { $('fatal').textContent = msg; $('fatal').classList.add('show'); });
window.mando.status().then(render);
window.mando.getSettings().then((s) => {
  $('autostart').checked = s.autostart; $('ver').textContent = 'v' + s.version;
  const sel = $('navegador');
  const opts = [['auto', 'Automático (' + s.navegadorAuto + ')'], ...s.navegadores.map((n) => [n, n])];
  if (s.navegador !== 'auto' && !s.navegadores.includes(s.navegador)) opts.push([s.navegador, s.navegador + ' (no encontrado)']);
  sel.innerHTML = '';
  for (const [v, t] of opts) { const o = document.createElement('option'); o.value = v; o.textContent = t; sel.appendChild(o); }
  sel.value = s.navegador;
});
$('navegador').addEventListener('change', (e) => window.mando.setNavegador(e.target.value));
setInterval(() => last && render(last), 30000);
