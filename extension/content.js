// Mando — se ejecuta en cada marco de cada página.
// Si hay un video, informa de su estado (metadatos, botones de saltar/siguiente) y ejecuta las órdenes.
(() => {
  // Si ya hay una copia viva, no se duplica. Una copia de antes de recargar la extensión queda
  // "huérfana" (sin chrome.runtime.id): en ese caso esta la reemplaza.
  if (window.__mandoVivo && window.__mandoVivo()) return;
  window.__mandoVivo = () => { try { return !!chrome.runtime?.id; } catch { return false; } };

  const HOST = location.hostname;
  const SITE =
    HOST === 'music.youtube.com' ? 'ytmusic' :
    HOST.endsWith('youtube.com') ? 'youtube' :
    HOST.endsWith('crunchyroll.com') ? 'crunchyroll' :
    HOST.endsWith('netflix.com') ? 'netflix' :
    HOST.endsWith('twitch.tv') ? 'twitch' :
    HOST.endsWith('disneyplus.com') ? 'disney' : 'web';
  const IS_TOP = window === window.top;

  let alive = true;
  function post(msg) {
    if (!alive) return;
    try { chrome.runtime.sendMessage({ mando: true, ...msg }).catch(() => {}); }
    catch { alive = false; } // la extensión se recargó: este script queda huérfano
  }

  let settings = { autoSkip: false, sponsorBlock: true };
  chrome.storage.local.get('settings').then((r) => { if (r.settings) settings = r.settings; }).catch(() => {});
  chrome.storage.onChanged.addListener((c) => { if (c.settings) settings = c.settings.newValue || settings; });

  const clean = (s) => (s || '').replace(/\s+/g, ' ').trim();

  function visible(el) {
    if (!el || !el.isConnected) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0.05;
  }

  // ---------- Encontrar el video principal ----------
  function findVideo() {
    let list;
    if (SITE === 'youtube') list = [...document.querySelectorAll('#movie_player video, #shorts-player video, ytd-reel-video-renderer[is-active] video')];
    else list = [...document.querySelectorAll('video')];
    let best = null, bestArea = 0;
    for (const v of list) {
      if (!(v.duration > 0) && v.readyState === 0) continue;
      // Las vistas previas de YouTube (al pasar el ratón por una miniatura) no son "lo que se está viendo".
      if (SITE === 'youtube' && v.closest('ytd-video-preview, #video-preview, #inline-preview-player, ytd-thumbnail, ytd-rich-grid-media')) continue;
      const r = v.getBoundingClientRect();
      const area = r.width * r.height;
      if (area > bestArea) { best = v; bestArea = area; }
    }
    // En sitios genéricos ignora videos pequeños (anuncios, vistas previas).
    if (best && SITE === 'web' && bestArea < 60000) return null;
    return best ? { v: best, area: bestArea } : null;
  }

  // ---------- Botones según el sitio ----------
  const SKIP_RE = /^(skip|saltar|omitir|pular|ignorer|passer)\b/i;
  const NEXT_RE = /^(next episode|siguiente episodio|próximo episodio|episodio siguiente|pr[oó]ximo ep)/i;
  const PREV_RE = /^(previous episode|episodio anterior|ep(isodio)? anterior)/i;
  const SITE_SKIP = {
    netflix: '[data-uia="player-skip-intro"], [data-uia="player-skip-recap"], [data-uia="player-skip-preplay"]',
    disney: 'button.skip__button, [data-testid="skip-intro-button"], [data-testid="skip-recap-button"]',
  };

  function findSkip() {
    if (SITE === 'youtube') {
      const b = document.querySelector('.ytp-skip-ad-button, .ytp-ad-skip-button, .ytp-ad-skip-button-modern, .ytp-ad-skip-button-container button');
      return visible(b) ? { el: b, label: 'Saltar anuncio' } : null;
    }
    if (SITE_SKIP[SITE]) {
      const b = document.querySelector(SITE_SKIP[SITE]);
      if (visible(b)) return { el: b, label: clean(b.innerText) || 'Saltar intro' };
    }
    const cands = document.querySelectorAll('[data-testid*="skip" i], button, [role="button"]');
    for (const el of cands) {
      const t = clean(el.innerText || el.getAttribute('aria-label'));
      if (!t || t.length > 40) continue;
      if ((SKIP_RE.test(t) || /skip/i.test(el.dataset.testid || '')) && !/anuncio|ad\b/i.test(t) && visible(el)) {
        return { el, label: t.charAt(0).toUpperCase() + t.slice(1).toLowerCase() };
      }
    }
    return null;
  }

  function findByText(re) {
    const nodes = document.querySelectorAll('a[href*="/watch/"], button, [role="button"], [data-t*="episode" i]');
    for (const el of nodes) {
      const label = clean(el.getAttribute('aria-label') || el.getAttribute('title') || el.innerText).slice(0, 80);
      if (re.test(label)) return el.closest('a[href]') || el.querySelector('a[href*="/watch/"]') || el;
    }
    const heads = document.querySelectorAll('h2, h3, h4, h5, span, p, div');
    for (const h of heads) {
      if (h.children.length > 2) continue;
      if (!re.test(clean(h.textContent))) continue;
      let box = h;
      for (let i = 0; i < 5 && box; i++, box = box.parentElement) {
        const a = box.querySelector('a[href*="/watch/"]');
        if (a) return a;
      }
    }
    return null;
  }

  function findNext() {
    if (SITE === 'youtube') {
      const b = document.querySelector('#movie_player .ytp-next-button');
      return b && b.getAttribute('aria-disabled') !== 'true' && b.style.display !== 'none' ? b : null;
    }
    if (SITE === 'ytmusic') return document.querySelector('ytmusic-player-bar .next-button');
    if (SITE === 'netflix') return document.querySelector('[data-uia="next-episode-seamless-button"], [data-uia="next-episode-seamless-button-draining"], button[data-uia="control-next"]');
    if (SITE === 'crunchyroll') {
      if (!IS_TOP) {
        return [...document.querySelectorAll('[data-testid*="next" i], button[aria-label], [role="button"][aria-label]')]
          .find((el) => NEXT_RE.test(clean(el.getAttribute('aria-label') || el.innerText)) && visible(el)) || null;
      }
      return document.querySelector('a[data-t="next-episode"], [data-t="next-episode"] a') || findByText(NEXT_RE);
    }
    return null;
  }
  function findPrev() {
    if (SITE === 'youtube') {
      const b = document.querySelector('#movie_player .ytp-prev-button');
      return b && b.style.display !== 'none' && visible(b) ? b : null;
    }
    if (SITE === 'ytmusic') return document.querySelector('ytmusic-player-bar .previous-button');
    if (SITE === 'crunchyroll' && IS_TOP) return document.querySelector('a[data-t="prev-episode"], [data-t="prev-episode"] a') || findByText(PREV_RE);
    return null;
  }

  // ---------- Metadatos ----------
  function mediaMeta() {
    try {
      const md = navigator.mediaSession && navigator.mediaSession.metadata;
      if (!md) return null;
      let art = '', size = 0;
      for (const a of md.artwork || []) {
        const s = parseInt((a.sizes || '0').split('x')[0], 10) || 1;
        if (s >= size) { size = s; art = a.src; }
      }
      return { title: md.title || '', artist: md.artist || '', artwork: art };
    } catch { return null; }
  }

  function ytVideoId() {
    const u = new URL(location.href);
    return u.searchParams.get('v') || (u.pathname.startsWith('/shorts/') ? u.pathname.split('/')[2] : '');
  }

  function pageInfo() {
    const url = location.href;
    const og = (p) => document.querySelector(`meta[property="${p}"]`)?.content || '';
    if (SITE === 'youtube') {
      const id = ytVideoId();
      const title = clean(document.querySelector('ytd-watch-metadata h1, #title h1')?.textContent) || document.title.replace(/ - YouTube$/, '');
      const channel = clean(document.querySelector('ytd-watch-metadata ytd-channel-name a, #owner #channel-name a')?.textContent);
      const ccBtn = document.querySelector('#movie_player .ytp-subtitles-button');
      return {
        url, title, subtitle: channel,
        image: id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : '',
        hasNext: !!findNext(), hasPrev: !!findPrev(),
        ad: !!document.querySelector('#movie_player.ad-showing'),
        captions: ccBtn && visible(ccBtn) ? ccBtn.getAttribute('aria-pressed') === 'true' : null,
      };
    }
    if (SITE === 'ytmusic') {
      // Las etiquetas og: no cambian al pasar de canción; mediaSession y ?v= sí.
      const md = mediaMeta() || {};
      const id = ytVideoId();
      return {
        url,
        title: md.title || document.title.replace(/ - YouTube Music$/, ''),
        subtitle: md.artist || '',
        image: md.artwork || (id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : ''),
        hasNext: !!findNext(), hasPrev: !!findPrev(),
      };
    }
    if (SITE === 'crunchyroll') {
      const epTitle = clean(document.querySelector('h1.title, h1')?.textContent);
      const showLink = document.querySelector('[data-t="show-title-link"], a.show-title-link, .show-title-link, a[href*="/series/"]');
      return {
        url,
        title: epTitle || document.title.replace(/\s*-\s*(Mira|Watch|Ver).*$/i, '').replace(/ - Crunchyroll$/, ''),
        subtitle: clean(showLink?.textContent),
        seriesUrl: showLink?.closest('a')?.href || null,
        image: og('og:image'),
        hasNext: !!findNext(), hasPrev: !!findPrev(),
      };
    }
    return {
      url,
      title: clean(og('og:title')) || document.title,
      subtitle: '',
      image: og('og:image'),
      hasNext: !!findNext(), hasPrev: false,
    };
  }

  // ---------- SponsorBlock (YouTube) ----------
  let sb = { id: '', segs: [] };
  async function loadSegments() {
    const id = ytVideoId();
    if (!id || id === sb.id) return;
    sb = { id, segs: [] };
    try {
      const segs = await chrome.runtime.sendMessage({ mando: true, type: 'sb', videoId: id });
      if (sb.id === id) sb.segs = segs || [];
    } catch {}
  }
  const SB_NAMES = { sponsor: 'Patrocinio', selfpromo: 'Autopromoción', interaction: 'Recordatorio de suscribirse', intro: 'Intro', outro: 'Cierre' };
  let lastT = 0;
  function checkSponsor(v) {
    if (SITE !== 'youtube' || !settings.sponsorBlock || !sb.segs.length || document.querySelector('#movie_player.ad-showing')) { lastT = v.currentTime; return; }
    const t = v.currentTime;
    for (const s of sb.segs) {
      // Un tramo que llega hasta el final (pantallas finales) no se salta: saltarlo terminaría el video
      // y YouTube pasaría solo al siguiente.
      if (v.duration > 0 && s.end >= v.duration - 2) continue;
      // Solo al "entrar" reproduciendo en el tramo: si el usuario salta adentro a propósito, se respeta.
      if (t >= s.start && t < s.end - 0.3 && lastT < s.start + 0.6 && lastT <= t && t - lastT < 2) {
        v.currentTime = s.end;
        post({ type: 'skipped', text: `${SB_NAMES[s.category] || 'Tramo'} saltado` });
        break;
      }
    }
    lastT = v.currentTime;
  }

  // ---------- Saltar intro automático ----------
  let lastAutoSkip = 0;
  function autoSkip(skip) {
    if (!settings.autoSkip || !skip || Date.now() - lastAutoSkip < 4000) return;
    lastAutoSkip = Date.now();
    setTimeout(() => {
      if (skip.el.isConnected && visible(skip.el)) { click(skip.el); post({ type: 'skipped', text: skip.label + ' ✓' }); }
    }, 700);
  }

  // ---------- Informe periódico ----------
  let current = null;
  let lastPageKey = '';

  // Volumen del reproductor (0-100). YouTube guarda el de su barra: el del video va escalado por su "volumen estable".
  function volumen(v) {
    // La barra de volumen del propio reproductor dice el nivel que ve el usuario.
    const barra = SITE === 'youtube' ? document.querySelector('#movie_player .ytp-volume-panel')
      : SITE === 'ytmusic' ? document.querySelector('ytmusic-player-bar #volume-slider') : null;
    if (barra) {
      const n = Number(barra.getAttribute('aria-valuenow') ?? barra.getAttribute('value'));
      if (barra.hasAttribute('aria-valuenow') || barra.hasAttribute('value')) if (Number.isFinite(n)) return { vol: Math.round(n), mute: v.muted };
    }
    if (SITE === 'youtube' || SITE === 'ytmusic') {
      try {
        const d = JSON.parse(JSON.parse(localStorage.getItem('yt-player-volume')).data);
        if (typeof d.volume === 'number') return { vol: Math.round(d.volume), mute: !!d.muted || v.muted };
      } catch {}
    }
    return { vol: Math.round(v.volume * 100), mute: v.muted };
  }

  function videoState(found) {
    const v = found.v;
    const skip = findSkip();
    autoSkip(skip);
    const live = v.duration === Infinity || (SITE === 'youtube' && !!document.querySelector('#movie_player .ytp-live')) || (SITE === 'twitch' && !/\/videos\//.test(location.pathname));
    return {
      area: found.area,
      playing: !v.paused && !v.ended,
      time: Number.isFinite(v.currentTime) ? v.currentTime : 0,
      duration: Number.isFinite(v.duration) ? v.duration : 0,
      live,
      rate: v.playbackRate,
      muted: v.muted || v.volume === 0,
      ...volumen(v),
      // Si el video arrancó por un clic o una tecla en la página (no solo, ni por un script).
      act: !!navigator.userActivation?.isActive,
      meta: mediaMeta(),
      skip: skip ? skip.label : null,
      hasNext: !IS_TOP && SITE === 'crunchyroll' ? !!findNext() : false,
      ad: SITE === 'youtube' && !!document.querySelector('#movie_player.ad-showing'),
    };
  }

  function report(important) {
    const found = findVideo();
    if (found) {
      if (current !== found.v) attach(found.v);
      if (SITE === 'youtube') loadSegments();
      post({ type: 'video', video: videoState(found), important });
    } else if (current) {
      current = null;
      post({ type: 'video', video: null, important: true });
    }
    if (IS_TOP && (found || SITE === 'youtube' || SITE === 'crunchyroll')) {
      const p = pageInfo();
      const key = JSON.stringify(p);
      if (key !== lastPageKey || important) { lastPageKey = key; post({ type: 'page', page: p, important: true }); }
    }
  }

  const EVENTS = ['play', 'pause', 'seeked', 'ratechange', 'loadedmetadata', 'emptied', 'volumechange'];
  const onEvt = () => report(true);
  const onEnded = () => {
    // Un anuncio de YouTube que termina no cuenta.
    if (SITE === 'youtube' && document.querySelector('#movie_player.ad-showing')) return;
    // Un video corto que termina (anuncios de otros sitios, vistas previas) tampoco.
    if (current && current.duration > 0 && current.duration < 45) return;
    report(true);
    post({ type: 'ended' });
  };
  const onTime = () => { if (current) checkSponsor(current); };
  function attach(v) {
    if (current) {
      EVENTS.forEach((e) => current.removeEventListener(e, onEvt));
      current.removeEventListener('ended', onEnded);
      current.removeEventListener('timeupdate', onTime);
    }
    current = v;
    lastT = v.currentTime;
    EVENTS.forEach((e) => v.addEventListener(e, onEvt));
    v.addEventListener('ended', onEnded);
    v.addEventListener('timeupdate', onTime);
  }

  // En páginas sin video se revisa con menos frecuencia (los videos pueden aparecer después).
  let ticks = 0;
  setInterval(() => {
    if (!alive) return;
    ticks++;
    if (current || SITE !== 'web' || ticks % 3 === 0) report(false);
  }, 1000);
  report(true);
  window.addEventListener('yt-navigate-finish', () => setTimeout(() => report(true), 300));

  // ---------- Órdenes ----------
  function click(el) {
    if (!el) return false;
    const opts = { bubbles: true, cancelable: true, view: window };
    el.dispatchEvent(new PointerEvent('pointerdown', opts));
    el.dispatchEvent(new MouseEvent('mousedown', opts));
    el.dispatchEvent(new PointerEvent('pointerup', opts));
    el.dispatchEvent(new MouseEvent('mouseup', opts));
    el.click();
    return true;
  }

  function seek(v, to, relative) {
    if (!v) return;
    if (SITE === 'netflix') {
      post({ type: 'netflixSeek', ms: Math.round(to * 1000), relative });
      return;
    }
    if (!Number.isFinite(v.duration)) return;
    const target = relative ? v.currentTime + to : to;
    v.currentTime = Math.max(0, Math.min(v.duration - 0.5, target));
  }

  // ---------- Calidad en Crunchyroll (no tiene API: se usa el menú de ajustes del reproductor) ----------
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const label = (el) => clean(el.getAttribute('aria-label') || el.innerText || el.textContent);
  const shown = (el) => { if (!el || !el.isConnected) return false; const r = el.getBoundingClientRect(); return r.width > 1 && r.height > 1; };
  async function waitFor(fn, ms = 2000) {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) { const r = fn(); if (r) return r; await sleep(80); }
    return null;
  }
  function wakeControls(v) {
    const r = v.getBoundingClientRect();
    const o = { bubbles: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
    for (const el of [v, v.parentElement, document.body]) {
      if (!el) continue;
      el.dispatchEvent(new PointerEvent('pointermove', o));
      el.dispatchEvent(new MouseEvent('mousemove', o));
    }
  }
  const SETTINGS_RE = /settings|configuraci|ajustes|config/i;
  const QUALITY_RE = /^(calidad|quality|qualidade|qualit[ée]|resoluci[oó]n|resolution)/i;
  const RES_RE = /^(auto|autom[aá]tic[oa]|\d{3,4}p)\b/i;
  function findSettingsBtn() {
    return [...document.querySelectorAll('[data-testid*="settings" i], button, [role="button"]')].find((el) =>
      shown(el) && SETTINGS_RE.test(`${el.dataset.testid || ''} ${el.getAttribute('aria-label') || ''} ${el.title || ''}`)) || null;
  }
  // Elementos "hoja" (sin hijos con el mismo texto) cuyo texto cumple el patrón.
  function leaves(re) {
    const out = [];
    for (const el of document.querySelectorAll('[role="menuitem"], [role="menuitemradio"], [role="option"], [role="radio"], li, button, [data-testid], div, span')) {
      if (!shown(el)) continue;
      const t = label(el);
      if (!t || t.length > 40 || !re.test(t)) continue;
      if ([...el.children].some((c) => re.test(label(c)))) continue;
      out.push(el);
    }
    return out;
  }
  const clickable = (el) => el.closest('[role="menuitem"], [role="menuitemradio"], [role="option"], [role="radio"], button, li, [tabindex]') || el;
  const resName = (t) => (/^auto/i.test(t) ? 'auto' : (t.match(/\d{3,4}p/i) || [t])[0].toLowerCase());
  const isSelected = (el) => {
    for (let n = el, i = 0; n && i < 4; n = n.parentElement, i++) {
      if (n.getAttribute('aria-checked') === 'true' || n.getAttribute('aria-selected') === 'true' || /\b(selected|active|checked)\b/i.test(n.className?.baseVal ?? n.className ?? '')) return true;
    }
    return false;
  };
  // El reproductor actual ofrece "Más alta disponible / Moderada / Ahorro de datos" (sin resoluciones);
  // si algún día vuelve a mostrar 1080p/720p, también se reconocen.
  const CR_NIVELES = [
    { id: 'alta', re: /alta|highest|high|m[aá]xima|best/i },
    { id: 'moderada', re: /moderad|medium|balanced|media/i },
    { id: 'ahorro', re: /ahorro|saver|low|baja|data/i },
  ];
  const nivelDe = (t) => (t.match(/\d{3,4}p/i) || [])[0]?.toLowerCase() || CR_NIVELES.find((n) => n.re.test(t))?.id || null;
  function crRadios() {
    const r = [...document.querySelectorAll('[role="menuitemradio"]')].filter(shown).filter((el) => nivelDe(label(el)));
    if (r.length > 1) return r;
    const l = leaves(RES_RE);
    return l.length > 1 ? l.map(clickable) : null;
  }
  let crBusy = false;
  async function crQuality(target) {
    const v = findVideo()?.v;
    if (!v || crBusy) return;
    crBusy = true;
    let btn = null, abierto = false;
    try {
      let radios = crRadios();
      if (!radios) {
        wakeControls(v);
        btn = await waitFor(findSettingsBtn, 1500);
        if (!btn) { post({ type: 'skipped', text: 'No encontré los ajustes del reproductor' }); return; }
        click(btn); abierto = true;
        radios = await waitFor(crRadios, 1200);
        if (!radios) {
          // Menús antiguos: la calidad está en un submenú.
          const item = leaves(QUALITY_RE).find((el) => !el.querySelector('[role="menuitemradio"]'));
          if (item) { click(clickable(item)); radios = await waitFor(crRadios, 1200); }
        }
      }
      if (!radios) { post({ type: 'skipped', text: 'Este reproductor no deja cambiar la calidad' }); return; }
      const list = [];
      for (const r of radios) { const id = nivelDe(label(r)); if (id && !list.some((x) => x.id === id)) list.push({ id, label: label(r) }); }
      const marcado = radios.find(isSelected);
      let cur = marcado ? nivelDe(label(marcado)) : null;
      if (target) {
        const pick = radios.find((r) => nivelDe(label(r)) === target);
        if (pick) { click(pick); cur = target; }
      }
      post({ type: 'crQuality', list, cur });
    } catch (e) {
      post({ type: 'skipped', text: 'No se pudo cambiar la calidad' });
      console.warn('Mando calidad', e);
    } finally {
      crBusy = false;
      // Cierra el menú si lo abrimos nosotros y sigue abierto.
      if (abierto) setTimeout(() => { if (crRadios()) { const b = findSettingsBtn(); if (b) click(b); } }, 300);
    }
  }

  // ---------- Audio y subtítulos en Crunchyroll (menú "Opciones de idioma de audio y subtítulos") ----------
  const AUDIO_RE = /audio/i;
  const SUBS_RE = /subt[ií]tulo|subtitle|legenda|cc/i;
  function trackMenus() {
    const menus = [...document.querySelectorAll('[role="menu"]')].filter((m) => shown(m) && m.querySelector('[role="menuitemradio"]'));
    const pick = (re) => menus.find((m) => re.test(m.getAttribute('aria-label') || '')) || menus.find((m) => re.test(label(m.querySelector('[role="separator"]') || m)));
    const audio = pick(AUDIO_RE), subs = pick(SUBS_RE);
    return audio || subs ? { audio, subs: subs !== audio ? subs : null } : null;
  }
  const radiosDe = (m) => (m ? [...m.querySelectorAll('[role="menuitemradio"]')].filter(shown) : []);
  let tracksBusy = false;
  async function crTracks(target) {
    const v = findVideo()?.v;
    if (!v || tracksBusy) return;
    tracksBusy = true;
    let btn = null, abierto = false;
    const findBtn = () => document.querySelector('[data-testid="track-selection-button"]') ||
      [...document.querySelectorAll('button[aria-label]')].find((b) => /audio/i.test(b.getAttribute('aria-label')) && shown(b));
    try {
      let menus = trackMenus();
      if (!menus) {
        wakeControls(v);
        btn = await waitFor(findBtn, 1500);
        if (!btn) { post({ type: 'skipped', text: 'Este video no tiene opciones de idioma' }); return; }
        click(btn); abierto = true;
        menus = await waitFor(trackMenus, 1500);
      }
      if (!menus) { post({ type: 'skipped', text: 'No encontré el menú de idiomas' }); return; }
      if (target && target.valor) {
        const r = radiosDe(target.tipo === 'subs' ? menus.subs : menus.audio).find((x) => label(x) === target.valor);
        if (r) {
          click(r);
          post({ type: 'skipped', text: (target.tipo === 'subs' ? 'Subtítulos: ' : 'Audio: ') + target.valor });
          await sleep(900);
          menus = trackMenus() || menus;
        }
      }
      const leer = (m) => radiosDe(m).map((x) => ({ id: label(x), label: label(x), on: x.getAttribute('aria-checked') === 'true' }));
      post({ type: 'crTracks', audio: leer(menus.audio), subs: leer(menus.subs) });
    } catch (e) {
      console.warn('Mando idiomas', e);
    } finally {
      tracksBusy = false;
      if (abierto) setTimeout(() => { if (trackMenus()) { const b = findBtn(); if (b) click(b); } }, 300);
    }
  }

  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    if (!msg || !msg.mando) return;
    if (msg.cmd === 'fetch') {
      if (!IS_TOP) return;
      const o = msg.opts || {};
      fetch(msg.url, { credentials: 'include', method: o.method || 'GET', headers: o.headers, body: o.body })
        .then((r) => (o.text ? r.text() : r.json()))
        .then((data) => reply({ data }))
        .catch((e) => reply({ error: String(e) }));
      return true;
    }
    const found = findVideo();
    const v = found && found.v;
    switch (msg.cmd) {
      case 'toggle': if (v) (v.paused ? v.play() : v.pause())?.catch?.(() => {}); break;
      case 'play': if (v) v.play().catch(() => {}); break;
      case 'pause': if (v) v.pause(); break;
      case 'seek': seek(v, Number(msg.v || 0), true); break;
      case 'seekTo': seek(v, Number(msg.v || 0), false); break;
      case 'vol': {
        if (!v || !msg.v) break;
        if (typeof msg.v.level === 'number') {
          v.volume = Math.max(0, Math.min(100, msg.v.level)) / 100;
          if (msg.v.level > 0 && typeof msg.v.muted !== 'boolean') v.muted = false;
        }
        if (typeof msg.v.muted === 'boolean') v.muted = msg.v.muted;
        break;
      }
      case 'rate': if (v) v.playbackRate = Math.max(0.25, Math.min(3, Number(msg.v) || 1)); break;
      case 'skip': { const s = findSkip(); if (s) click(s.el); break; }
      case 'next': {
        const n = findNext();
        if (n) click(n);
        else if (SITE === 'youtube' && IS_TOP && v) v.currentTime = v.duration;
        break;
      }
      case 'prev': {
        const p = findPrev();
        if (p) click(p);
        else if (IS_TOP && v) seek(v, 0, false);
        break;
      }
      case 'crTracks': if (SITE === 'crunchyroll' && v) crTracks(msg.v); break;
      case 'crQuality': if (SITE === 'crunchyroll' && v) crQuality(msg.v); break;
      case 'captions': if (SITE === 'youtube') click(document.querySelector('#movie_player .ytp-subtitles-button')); break;
      case 'focusPlayer':
        // Responde si la página tiene el foco de Windows: solo así una tecla simulada llega aquí.
        if (IS_TOP) setTimeout(() => reply({ focused: document.hasFocus() }), 150);
        if (v) {
          const box = SITE === 'youtube' ? document.querySelector('#movie_player') : v;
          box.setAttribute('tabindex', box.getAttribute('tabindex') || '-1');
          box.focus({ preventScroll: true });
        } else if (IS_TOP) {
          const f = document.querySelector('iframe[src*="crunchyroll"], iframe[src*="vilos"], iframe[allowfullscreen]');
          if (f) f.focus();
        }
        break;
    }
    setTimeout(() => report(true), 250);
    if (msg.cmd === 'focusPlayer' && IS_TOP) return true; // la respuesta llega después
  });
})();
