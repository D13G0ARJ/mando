chrome.storage.session.get('connected').then(({ connected }) => {
  document.getElementById('state').classList.toggle('on', !!connected);
  document.getElementById('label').textContent = connected ? 'Conectada a Mando' : 'Sin conexión con Mando';
  document.getElementById('hint').textContent = connected
    ? 'Abre YouTube o Crunchyroll y contrólalos desde el teléfono.'
    : 'Abre la app Mando en este PC. La extensión se conecta sola.';
});
