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

let last = null;
function render(s) {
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
window.mando.getSettings().then((s) => { $('autostart').checked = s.autostart; $('ver').textContent = 'v' + s.version; });
setInterval(() => last && render(last), 30000);
