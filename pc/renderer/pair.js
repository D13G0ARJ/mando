const q = new URLSearchParams(location.search);
const id = q.get('id');
const expires = Number(q.get('expires'));
document.getElementById('title').textContent = `${q.get('device') || 'Un teléfono'} quiere conectarse`;
document.getElementById('code').innerHTML = (q.get('code') || '').split('').map((d) => `<span>${d}</span>`).join('');

function tick() {
  const s = Math.max(0, Math.round((expires - Date.now()) / 1000));
  document.getElementById('left').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  if (s <= 0) window.mando.closePair();
}
tick();
setInterval(tick, 1000);

document.getElementById('cancel').addEventListener('click', () => window.mando.cancelPair(id));
window.mando.on('paired', () => {
  document.getElementById('title').innerHTML = '<span class="ok">¡Conectado!</span>';
  document.getElementById('hint').textContent = 'Ya puedes usar el teléfono como control.';
  document.getElementById('cancel').remove();
  setTimeout(() => window.mando.closePair(), 1800);
});
