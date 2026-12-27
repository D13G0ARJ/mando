// Mando — puente entre la app del PC (ws://127.0.0.1:8787) y las pestañas con video.
importScripts('biblioteca.js');

const URL_WS = 'ws://127.0.0.1:8787/ws/ext';
let ws = null;
let backoff = 1000;
let reconnectTimer = null;
let pingTimer = null;

// tabId -> { frames: Map(frameId -> video), page, updated, lastPlay, site, url, lastNp }
const tabs = new Map();
let currentTab = null;
let lastSent = '';
let lastSentAt = 0;
const endedSent = new Set(); // "tabId|url" ya avisados

function setBadge(on) {
  chrome.action.setBadgeText({ text: on ? '' : '!' });
  chrome.action.setBadgeBackgroundColor({ color: '#FF7A45' });
  chrome.storage.session.set({ connected: on }).catch(() => {});
}

function connect() {
  clearTimeout(reconnectTimer);
  if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;
  try { ws = new WebSocket(URL_WS); } catch { return scheduleReconnect(); }
  ws.onopen = () => {
    backoff = 1000;
    setBadge(true);
    lastSent = '';
    send({ t: 'ext.hello', version: chrome.runtime.getManifest().version, browser: navigator.userAgent.includes('OPR/') ? 'Opera' : navigator.userAgent.includes('Edg/') ? 'Edge' : navigator.brave ? 'Brave' : 'Chrome' });
    pushState(true);
    clearInterval(pingTimer);
    // Mantiene vivo el service worker mientras haya conexión.
    pingTimer = setInterval(() => { if (ws && ws.readyState === 1) ws.send('{"t":"keepalive"}'); }, 20000);
  };
  ws.onmessage = (e) => {
    let m; try { m = JSON.parse(e.data); } catch { return; }
    onServer(m).catch(() => {});
  };
  ws.onclose = () => { clearInterval(pingTimer); setBadge(false); ws = null; scheduleReconnect(); };
  ws.onerror = () => {};
}
function scheduleReconnect() {
  clearTimeout(reconnectTimer);
  reconnectTimer = setTimeout(connect, backoff);
  backoff = Math.min(backoff * 2, 15000);
}

chrome.alarms.create('mando-keepalive', { periodInMinutes: 0.5 });
chrome.alarms.onAlarm.addListener(() => connect());
chrome.runtime.onStartup.addListener(connect);
chrome.runtime.onInstalled.addListener(async () => {
  connect();
  // Inyecta el script en las pestañas que ya estaban abiertas.
  const list = await chrome.tabs.query({ url: ['http://*/*', 'https://*/*'] });
  for (const t of list) {
    chrome.scripting.executeScript({ target: { tabId: t.id, allFrames: true }, files: ['content.js'] }).catch(() => {});
  }
});
connect();

function send(obj) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj)); }

// ---------- Estado de las pestañas ----------
const SITE_NAMES = {
  youtube: 'YouTube', ytmusic: 'YouTube Music', crunchyroll: 'Crunchyroll', netflix: 'Netflix', twitch: 'Twitch',
  disney: 'Disney+', prime: 'Prime Video', max: 'Max', vix: 'ViX', star: 'Star+', web: 'Web',
};
function siteOf(url) {
  try {
    const h = new URL(url).hostname;
    if (h === 'music.youtube.com') return 'ytmusic';
    if (h.endsWith('youtube.com')) return 'youtube';
    if (h.endsWith('crunchyroll.com')) return 'crunchyroll';
    if (h.endsWith('netflix.com')) return 'netflix';
    if (h.endsWith('twitch.tv')) return 'twitch';
    if (h.endsWith('disneyplus.com')) return 'disney';
    if (h.endsWith('primevideo.com') || (h.includes('amazon.') && url.includes('/gp/video'))) return 'prime';
    if (h.endsWith('max.com') || h.endsWith('hbomax.com')) return 'max';
    if (h.endsWith('vix.com')) return 'vix';
    return 'web';
  } catch { return null; }
}
function hostOf(url) { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } }

function bestVideo(entry) {
  let best = null;
  for (const v of entry.frames.values()) if (!best || v.area > best.area) best = v;
  return best;
}

function pickCurrent() {
  let playing = null, recent = null;
  for (const [id, e] of tabs) {
    if (e.dormant) continue; // se abrió otra cosa desde el teléfono: esta pestaña ya no manda
    const v = bestVideo(e);
    if (!v) continue;
    // Si hay varios sonando, manda el último que empezó (no el último que informó: eso hacía saltar el control).
    if (v.playing && (!playing || (e.startedAt || 0) > (tabs.get(playing).startedAt || 0))) playing = id;
    if (!recent || e.lastPlay > tabs.get(recent).lastPlay) recent = id;
  }
  if (playing) return playing;
  if (currentTab && tabs.has(currentTab) && !tabs.get(currentTab).dormant && bestVideo(tabs.get(currentTab))) return currentTab;
  return recent;
}

function buildNowPlaying() {
  currentTab = pickCurrent();
  if (!currentTab) return null;
  const e = tabs.get(currentTab);
  const v = bestVideo(e);
  const p = e.page || {};
  const meta = v.meta || {};
  return {
    site: e.site,
    siteName: e.site === 'web' ? hostOf(e.url) : SITE_NAMES[e.site],
    tabId: currentTab,
    url: p.url || e.url || '',
    title: meta.title || p.title || 'Video',
    subtitle: meta.artist || p.subtitle || '',
    artwork: p.image || meta.artwork || '',
    playing: v.playing,
    time: v.time,
    duration: v.duration,
    live: v.live,
    rate: v.rate,
    ad: !!(v.ad || p.ad),
    skip: v.skip || p.skip || null,
    hasNext: !!(p.hasNext || v.hasNext),
    hasPrev: !!(p.hasPrev || v.hasPrev),
    captions: p.captions ?? v.captions ?? null,
    quality: qualityOf(e),
    tracks: e.site === 'crunchyroll' ? (e.crTracks || { audio: [], subs: [] }) : null,
    seriesUrl: p.seriesUrl || null,
    volume: typeof v.vol === 'number' ? { level: v.vol, muted: !!v.mute } : null,
    at: Date.now(),
  };
}

function pushState(force) {
  const np = buildNowPlaying();
  if (np) { const e = tabs.get(np.tabId); if (e) e.lastNp = np; }
  const key = np ? JSON.stringify({ ...np, time: Math.round(np.time / 5), at: 0 }) : 'null';
  const now = Date.now();
  if (!force && key === lastSent && now - lastSentAt < 4000) return;
  lastSent = key; lastSentAt = now;
  send({ t: 'np', np });
}

// to = adónde pasó la pestaña sola (p. ej. la reproducción automática de Crunchyroll).
function sendEnded(tabId, url, to) {
  const k = tabId + '|' + url;
  if (endedSent.has(k)) return;
  endedSent.add(k);
  if (endedSent.size > 50) endedSent.delete(endedSent.values().next().value);
  if (tabId === currentTab || !currentTab) send({ t: 'ended', url, to: to || null });
}

// Solo un video a la vez: al empezar uno, se pausan los demás.
function pauseOthers(tabId) {
  for (const [id, t] of tabs) {
    if (id === tabId) continue;
    const v = bestVideo(t);
    if (v && v.playing) {
      chrome.tabs.sendMessage(id, { mando: true, cmd: 'pause' }).catch(() => {});
      v.playing = false;
    }
  }
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (!msg || !msg.mando) return;
  // Peticiones de los content scripts que necesitan al service worker.
  if (msg.type === 'sb') { sponsorSegments(msg.videoId).then(reply); return true; }
  if (msg.type === 'netflixSeek') {
    chrome.scripting.executeScript({ target: { tabId: sender.tab.id }, world: 'MAIN', func: netflixSeek, args: [msg.ms, msg.relative] }).catch(() => {});
    return;
  }
  const tab = sender.tab;
  if (!tab) return;
  const site = siteOf(tab.url || '');
  if (!site) return;
  let e = tabs.get(tab.id);
  if (!e) { e = { frames: new Map(), page: null, updated: 0, lastPlay: 0, site, url: tab.url }; tabs.set(tab.id, e); }
  e.site = site; e.url = tab.url;
  if (msg.type === 'video') {
    const antes = e.frames.get(sender.frameId);
    if (msg.video) e.frames.set(sender.frameId, msg.video); else e.frames.delete(sender.frameId);
    if (msg.video && msg.video.playing && e.dormant && (!antes || !antes.playing)) {
      // Una pestaña que se dejó atrás volvió a sonar. Si fue a mano en la página, vuelve a mandar;
      // si arrancó sola (los directos de Kick o Twitch se reanudan solos), se vuelve a pausar.
      if (msg.video.act) e.dormant = false;
      else {
        chrome.tabs.sendMessage(tab.id, { mando: true, cmd: 'pause' }, { frameId: sender.frameId }).catch(() => {});
        msg.video.playing = false;
      }
    }
    if (msg.video && msg.video.playing) {
      e.lastPlay = Date.now();
      if (!antes || !antes.playing) {
        e.startedAt = Date.now();
        // En webs genéricas, un video mudo (vista previa, fondo animado) no le quita el turno a nadie.
        // YouTube y compañía a veces arrancan "mudos" un instante, así que ahí siempre cuenta.
        if (site !== 'web' || !msg.video.muted) pauseOthers(tab.id);
      }
    }
  } else if (msg.type === 'page') {
    e.page = msg.page;
  } else if (msg.type === 'ended') {
    // Solo cuenta el video principal de la pestaña (no un anuncio en otro marco, p. ej. en Crunchyroll).
    const v = e.frames.get(sender.frameId);
    if (v && v === bestVideo(e) && !v.ad && !(v.duration > 0 && v.duration < 45)) sendEnded(tab.id, tab.url);
    return;
  } else if (msg.type === 'crTracks') {
    e.crTracks = { audio: msg.audio || [], subs: msg.subs || [] };
    pushState(true);
    return;
  } else if (msg.type === 'crQuality') {
    e.crQ = { list: msg.list, cur: msg.cur };
    pushState(true);
    return;
  } else if (msg.type === 'skipped') {
    send({ t: 'skipped', text: msg.text });
    return;
  }
  e.updated = Date.now();
  pushState(!!msg.important);
  if (msg.type === 'video' && msg.video) qualityWatch(tab.id, e, sender.frameId, msg);
});

// Si el usuario vuelve a una pestaña que se había dejado atrás, vuelve a contar.
chrome.tabs.onActivated.addListener(({ tabId }) => {
  const e = tabs.get(tabId);
  if (e && e.dormant) { e.dormant = false; pushState(true); }
});
chrome.tabs.onRemoved.addListener((id) => { if (tabs.delete(id)) pushState(true); });
chrome.tabs.onUpdated.addListener((id, info) => {
  if (!info.url || !tabs.has(id)) return;
  const e = tabs.get(id);
  // Cambió de episodio sin que el video "terminara" (p. ej. Crunchyroll al saltar créditos).
  const np = e.lastNp;
  if (np && np.duration > 60 && np.time / np.duration > 0.9 && np.url && np.url !== info.url) sendEnded(id, np.url, info.url);
  e.frames.clear(); e.page = null; e.lastNp = null; e.quality = null; e.crQ = null; e.crTracks = null;
  e.dormant = false; // se navegó en esa pestaña: lo que ponga ahora vuelve a contar
  if (!siteOf(info.url)) tabs.delete(id);
  pushState(true);
});

// ---------- Netflix: su reproductor no acepta cambiar currentTime directamente ----------
function netflixSeek(ms, relative) {
  try {
    const vp = window.netflix.appContext.state.playerApp.getAPI().videoPlayer;
    const p = vp.getVideoPlayerBySessionId(vp.getAllPlayerSessionIds().find((s) => s.startsWith('watch')) || vp.getAllPlayerSessionIds()[0]);
    p.seek(relative ? p.getCurrentTime() + ms : ms);
  } catch {}
}

// ---------- SponsorBlock (consulta por prefijo del hash: no revela qué video ves) ----------
const sbCache = new Map();
async function sponsorSegments(videoId) {
  if (!videoId) return [];
  if (sbCache.has(videoId)) return sbCache.get(videoId);
  try {
    const { settings } = await chrome.storage.local.get('settings');
    const cats = (settings && settings.sbCategories) || ['sponsor', 'selfpromo', 'interaction', 'intro', 'outro'];
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(videoId))))
      .map((b) => b.toString(16).padStart(2, '0')).join('');
    const url = `https://sponsor.ajay.app/api/skipSegments/${hash.slice(0, 4)}?categories=${encodeURIComponent(JSON.stringify(cats))}&actionTypes=${encodeURIComponent('["skip"]')}`;
    const r = await fetch(url);
    const list = r.status === 404 ? [] : await r.json();
    const v = (list.find((x) => x.videoID === videoId) || { segments: [] }).segments.map((s) => ({ start: s.segment[0], end: s.segment[1], category: s.category }));
    sbCache.set(videoId, v);
    if (sbCache.size > 200) sbCache.delete(sbCache.keys().next().value);
    return v;
  } catch { return []; }
}

// ---------- Biblioteca ----------
// Las peticiones se hacen desde una pestaña del propio sitio si existe (sesión garantizada);
// si no, desde aquí con las cookies del navegador.
async function fetchVia(siteMatch, url, opts = {}) {
  const [tab] = await chrome.tabs.query({ url: siteMatch });
  if (tab) {
    try {
      const r = await chrome.tabs.sendMessage(tab.id, { mando: true, cmd: 'fetch', url, opts }, { frameId: 0 });
      if (r && !r.error) return r.data;
    } catch {}
  }
  const res = await fetch(url, { credentials: 'include', method: opts.method || 'GET', headers: opts.headers, body: opts.body });
  return opts.text ? res.text() : res.json();
}
const ytFetch = (url) => fetchVia('*://www.youtube.com/*', url, { text: true });
const crFetch = (url, opts = {}) => fetchVia('*://www.crunchyroll.com/*', url, opts);

// Firma que pide la API interna de YouTube para responder con la sesión del usuario
// (la misma que calcula youtube.com: SHA-1 de "hora cookie origen").
async function ytAuth() {
  const ts = Math.floor(Date.now() / 1000), origen = 'https://www.youtube.com';
  const sha1 = async (v) => [...new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(`${ts} ${v} ${origen}`)))]
    .map((x) => x.toString(16).padStart(2, '0')).join('');
  const partes = [];
  for (const [cookie, nombre] of [['SAPISID', 'SAPISIDHASH'], ['__Secure-1PAPISID', 'SAPISID1PHASH'], ['__Secure-3PAPISID', 'SAPISID3PHASH']]) {
    const c = await chrome.cookies.get({ url: origen, name: cookie }).catch(() => null);
    if (c?.value) partes.push(`${nombre} ${ts}_${await sha1(c.value)}`);
  }
  return partes.join(' ');
}
async function ytPost(url, cur, body) {
  const auth = await ytAuth();
  const headers = {
    'content-type': 'application/json', 'x-youtube-client-name': '1', 'x-youtube-client-version': cur.v,
    'x-goog-authuser': cur.au || '0', 'x-origin': 'https://www.youtube.com', 'x-goog-visitor-id': cur.vd,
    ...(auth ? { authorization: auth } : {}),
  };
  const j = await fetchVia('*://www.youtube.com/*', url, { method: 'POST', headers, body: JSON.stringify(body) });
  if (!j || j.error) throw new Error('youtube');
  return j;
}

// Sesión de YouTube (datos del cliente web) para llamar a su API: se lee de una página y dura media hora.
let ytSes = null;
async function ytApi(ruta, extra) {
  if (!ytSes || Date.now() - ytSes.at > 1800000) {
    const html = await ytFetch('https://www.youtube.com/feed/playlists');
    const c = ytCfg(html);
    if (!c.v) throw new Error('youtube');
    if (!/"LOGGED_IN":true/.test(html)) throw new Error('login');
    ytSes = { ...c, at: Date.now() };
  }
  try {
    return await ytPost(`https://www.youtube.com/youtubei/v1/${ruta}?prettyPrint=false`, ytSes, {
      context: { client: { clientName: 'WEB', clientVersion: ytSes.v, hl: ytSes.hl, gl: ytSes.gl, visitorData: ytSes.vd } }, ...extra,
    });
  } catch (e) { ytSes = null; throw e; }
}

const esVideo = (v) => /^[\w-]{11}$/.test(String(v || ''));
const esCanal = (v) => /^UC[\w-]{22}$/.test(String(v || ''));

// Me gusta, guardar en listas y suscribirse. Solo se llama cuando el usuario toca el botón en el teléfono.
async function ytAccion({ a, on, video, canal, lista } = {}) {
  if (a === 'like' && esVideo(video)) await ytApi(on ? 'like/like' : 'like/removelike', { target: { videoId: video } });
  else if (a === 'lista' && esVideo(video) && /^[\w-]{2,64}$/.test(String(lista || ''))) {
    const r = await ytApi('browse/edit_playlist', {
      playlistId: lista,
      actions: [on ? { action: 'ACTION_ADD_VIDEO', addedVideoId: video } : { action: 'ACTION_REMOVE_VIDEO_BY_VIDEO_ID', removedVideoId: video }],
    });
    if (r.status && r.status !== 'STATUS_SUCCEEDED') throw new Error('youtube');
  } else if (a === 'suscribir' && esCanal(canal)) await ytApi(on ? 'subscription/subscribe' : 'subscription/unsubscribe', { channelIds: [canal] });
  else throw new Error('orden');
  return { items: [], ok: true };
}

// cursor: la marca de la página anterior para traer la siguiente (null = primera página).
async function library(kind, arg, cursor) {
  const cur = cursor ? leerCursor(cursor) : null;
  if (cursor && !cur) return { items: [], error: 'cursor' };
  if (cur?.s === 'yt') {
    try {
      const r = await ytMas(ytPost, cur);
      return { items: r.items.filter((x) => x.title && (kind !== 'yt.playlist' || x.kind === 'video')), next: r.next };
    } catch { return { items: [], error: 'youtube' }; }
  }
  if (YT_FEEDS[kind]) {
    const r = ytParse(await ytFetch(YT_FEEDS[kind].url));
    if (r.loggedOut) return { items: [], error: 'login' };
    return { items: r.items.filter((x) => x.title), title: YT_FEEDS[kind].title, next: r.next };
  }
  if (kind === 'yt.playlist') {
    const r = ytParse(await ytFetch('https://www.youtube.com/playlist?list=' + encodeURIComponent(arg)));
    return { items: r.items.filter((x) => x.kind === 'video'), title: r.title || 'Lista', next: r.next };
  }
  if (kind === 'yt.canal') {
    let id = arg?.id;
    const tab = YT_TABS.includes(arg?.tab) ? arg.tab : 'videos';
    try {
      if (!esCanal(id) && esVideo(arg?.video)) id = ytEstado(arg.video, await ytApi('next', { videoId: arg.video })).canal?.id;
      if (!esCanal(id)) return { items: [], error: 'youtube' };
      return ytCanal(await ytFetch(`https://www.youtube.com/channel/${id}/${tab}`), tab) || { items: [], error: 'youtube' };
    } catch (e) { return { items: [], error: e.message === 'login' ? 'login' : 'youtube' }; }
  }
  if (kind === 'yt.estado' || kind === 'yt.accion') {
    try {
      if (kind === 'yt.accion') return await ytAccion(arg);
      if (!esVideo(arg?.video)) return { items: [], error: 'novideo' };
      const [n, l, wl] = await Promise.all([
        ytApi('next', { videoId: arg.video }),
        ytApi('playlist/get_add_to_playlist', { videoIds: [arg.video], excludeWatchLater: false }),
        ytFetch(YT_FEEDS['yt.later'].url).catch(() => ''),
      ]);
      const estado = ytEstado(arg.video, n, l);
      // YouTube no dice bien si está en «Ver más tarde»: se mira en la propia lista.
      const later = estado.listas.find((x) => x.id === 'WL');
      if (later) later.dentro = ytParse(wl).items.some((x) => x.id === arg.video);
      return { items: [], estado };
    } catch (e) { return { items: [], error: e.message === 'login' ? 'login' : 'youtube' }; }
  }
  if (kind === 'yt.related') {
    const np = currentTab && tabs.get(currentTab)?.lastNp;
    const id = arg || (np && np.site === 'youtube' && new URL(np.url).searchParams.get('v'));
    if (!id) return { items: [], error: 'novideo' };
    const r = ytParse(await ytFetch('https://www.youtube.com/watch?v=' + id), { related: true });
    return { items: r.items.filter((x) => x.kind === 'video'), title: 'Relacionados' };
  }
  try {
    if (kind === 'cr.continue') return await crContinue(crFetch, cur);
    if (kind === 'cr.watchlist') return await crWatchlist(crFetch, cur);
    if (kind === 'cr.novedades') return await crNovedades(crFetch);
    if (kind === 'cr.search') return await crSearch(crFetch, String(arg || '').slice(0, 100), cur);
    if (kind === 'cr.browse') return await crBrowse(crFetch, arg, cur);
    if (kind === 'cr.categorias') return await crCategorias(crFetch);
    if (kind === 'cr.find') return await crFind(crFetch, arg);
    if (kind === 'cr.pendientes') return await crPendientes(crFetch);
    if (kind === 'cr.episodes') {
      let { seriesId, seasonId } = arg || {};
      if (!seriesId) {
        const np = currentTab && tabs.get(currentTab)?.lastNp;
        const ep = np && np.site === 'crunchyroll' && (np.url.match(/\/watch\/([A-Z0-9]+)/i) || [])[1];
        if (!ep) return { items: [], error: 'novideo' };
        ({ seriesId, seasonId } = await crSeriesOfEpisode(crFetch, ep));
      }
      return await crEpisodes(crFetch, seriesId, seasonId);
    }
  } catch (e) {
    crAuth = null;
    return { items: [], error: String(e.message || e).includes('login') ? 'login' : 'crunchyroll' };
  }
  return { items: [], error: 'kind' };
}

// ---------- Órdenes desde el PC ----------
async function focusTab(tabId) {
  const t = await chrome.tabs.get(tabId);
  await chrome.windows.update(t.windowId, { focused: true });
  await chrome.tabs.update(tabId, { active: true });
}

async function onServer(m) {
  if (m.t === 'ext.reload') {
    // Vuelve a leer la extensión desde su carpeta (si el instalador del PC la actualizó, carga la nueva).
    chrome.runtime.reload();
  } else if (m.t === 'settings') {
    await chrome.storage.local.set({ settings: m.settings });
  } else if (m.t === 'cmd') {
    const id = currentTab || pickCurrent();
    if (!id) return;
    if (m.a === 'quality') return setQuality(id, String(m.v || 'auto'));
    if (m.a === 'vol') return setVolume(id, m.v || {});
    chrome.tabs.sendMessage(id, { mando: true, cmd: m.a, v: m.v }).catch(() => {});
    setTimeout(() => pushState(true), 400);
  } else if (m.t === 'focus') {
    const id = currentTab || pickCurrent();
    if (!id) return;
    await focusTab(id).catch(() => {});
    chrome.tabs.sendMessage(id, { mando: true, cmd: 'focusPlayer' }).catch(() => {});
  } else if (m.t === 'fullscreen') {
    const id = currentTab || pickCurrent();
    if (!id) return;
    if (m.gesto) { if (!(await fullscreenConGesto(id))) send({ t: 'toast', text: FS_FALLO }); return; }
    await fullscreen(id);
  } else if (m.t === 'win.bounds') {
    // Dónde está la ventana del navegador: ahí se muestra la pantalla del teléfono.
    try {
      const w = await chrome.windows.getLastFocused({ windowTypes: ['normal'] });
      send({ t: 'win.bounds', bounds: { left: w.left, top: w.top, width: w.width, height: w.height, state: w.state } });
    } catch { send({ t: 'win.bounds', bounds: null }); }
  } else if (m.t === 'lib') {
    let r;
    try { r = await library(m.kind, m.arg, m.cursor); } catch (e) { r = { items: [], error: 'fail' }; }
    send({ t: 'lib.result', id: m.id, ...r });
  } else if (m.t === 'open') {
    const site = siteOf(m.url);
    let target = null;
    if (site && site !== 'web') {
      if (currentTab && tabs.get(currentTab)?.site === site) target = currentTab;
      else {
        const host = new URL(m.url).hostname.split('.').slice(-2).join('.');
        const list = (await chrome.tabs.query({ url: `*://*.${host}/*` })).filter((t) => siteOf(t.url) === site);
        target = list.length ? list[list.length - 1].id : null;
      }
    }
    // Lo que se estaba viendo en otras pestañas se pausa y deja de mandar en el teléfono.
    for (const [id, e] of tabs) {
      if (id === target) continue;
      e.dormant = true;
      const v = bestVideo(e);
      if (v && v.playing) { chrome.tabs.sendMessage(id, { mando: true, cmd: 'pause' }).catch(() => {}); v.playing = false; }
    }
    if (target) { const e = tabs.get(target); if (e) e.dormant = false; }
    pushState(true);
    if (target) {
      await chrome.tabs.update(target, { url: m.url, active: true });
      await focusTab(target).catch(() => {});
    } else {
      const wins = await chrome.windows.getAll({ windowTypes: ['normal'] });
      if (wins.length) {
        const t = await chrome.tabs.create({ url: m.url, active: true, windowId: wins[0].id });
        await focusTab(t.id).catch(() => {});
      } else {
        await chrome.windows.create({ url: m.url, focused: true, state: 'maximized' });
      }
    }
  }
}

// ---------- Pantalla completa ----------
// El navegador solo deja entrar en pantalla completa tras un gesto real del usuario.
// 1) En YouTube, si la pestaña queda con el foco de Windows, el PC pulsa F (el atajo de YouTube).
// 2) Si no (Windows no dejó pasar el navegador al frente) o en otros sitios, se usa la API de
//    depuración con "gesto de usuario" sobre la propia página: no depende del foco y nunca escribe
//    una F en otro programa. Mientras dura (un instante) el navegador muestra un aviso de depuración.
function fullscreenMain() {
  if (document.fullscreenElement) { document.exitFullscreen(); return 'salir'; }
  if (/(^|\.)youtube\.com$/.test(location.hostname) && location.hostname !== 'music.youtube.com') {
    const b = document.querySelector('#movie_player .ytp-fullscreen-button');
    if (b) { b.click(); return 'youtube'; }
  }
  // El video más grande y, alrededor, el contenedor del reproductor (mismo tamaño: incluye sus controles).
  let v = null, area = 0;
  for (const x of document.querySelectorAll('video')) {
    const r = x.getBoundingClientRect();
    if (r.width * r.height > area) { v = x; area = r.width * r.height; }
  }
  let box = v;
  if (v) {
    const vr = v.getBoundingClientRect();
    for (let p = v.parentElement; p && p !== document.body; p = p.parentElement) {
      const r = p.getBoundingClientRect();
      if (r.width > vr.width * 1.15 || r.height > vr.height * 1.3) break;
      box = p;
    }
  } else {
    // El reproductor está en un marco de otro dominio: pantalla completa al marco.
    let best = 0;
    for (const f of document.querySelectorAll('iframe')) {
      const r = f.getBoundingClientRect();
      if (r.width * r.height > best && r.width > 300) { box = f; best = r.width * r.height; }
    }
  }
  if (!box) return 'nada';
  box.requestFullscreen().catch(() => {});
  return 'video';
}

async function fullscreenConGesto(tabId) {
  const t = { tabId };
  try {
    await chrome.debugger.attach(t, '1.3');
  } catch { return false; } // DevTools abiertas en esa pestaña, u otro depurador
  try {
    const r = await chrome.debugger.sendCommand(t, 'Runtime.evaluate', {
      expression: '(' + fullscreenMain.toString() + ')()', userGesture: true, returnByValue: true,
    });
    return r?.result?.value && r.result.value !== 'nada';
  } catch { return false; } finally {
    setTimeout(() => chrome.debugger.detach(t).catch(() => {}), 300);
  }
}

const FS_FALLO = 'No se pudo poner en pantalla completa. Cierra las herramientas de desarrollador de esa pestaña o pulsa F en el touchpad.';

// En YouTube primero se intenta su atajo F: la pestaña pide el foco y el PC comprueba que el navegador
// esté de verdad al frente antes de pulsarla (si no, vuelve aquí con gesto: true).
async function fullscreen(tabId) {
  const e = tabs.get(tabId);
  await focusTab(tabId).catch(() => {});
  if (e && e.site === 'youtube') {
    let r = null;
    try { r = await chrome.tabs.sendMessage(tabId, { mando: true, cmd: 'focusPlayer' }, { frameId: 0 }); } catch {}
    if (r && r.focused) { send({ t: 'key', k: 'f' }); return; }
  }
  if (await fullscreenConGesto(tabId)) return;
  send({ t: 'toast', text: FS_FALLO });
}

// ---------- Volumen del reproductor ----------
// YouTube y YouTube Music: con la API de su reproductor (así su barra de volumen se mueve y lo recuerda).
// El resto: directamente en el elemento de video.
function ytVolumeMain(v) {
  try {
    const p = document.getElementById('movie_player');
    if (!p || !p.setVolume) return null;
    if (typeof v.level === 'number') {
      p.setVolume(Math.max(0, Math.min(100, Math.round(v.level))));
      if (v.level > 0 && typeof v.muted !== 'boolean' && p.isMuted()) p.unMute();
    }
    if (typeof v.muted === 'boolean') { if (v.muted) p.mute(); else p.unMute(); }
    return { level: p.getVolume(), muted: p.isMuted() };
  } catch { return null; }
}

async function setVolume(tabId, v) {
  const e = tabs.get(tabId);
  if (!e) return;
  let hecho = null;
  if (e.site === 'youtube' || e.site === 'ytmusic') {
    try {
      const [r] = await chrome.scripting.executeScript({ target: { tabId }, world: 'MAIN', func: ytVolumeMain, args: [v] });
      hecho = r && r.result;
    } catch {}
  }
  if (!hecho) chrome.tabs.sendMessage(tabId, { mando: true, cmd: 'vol', v }).catch(() => {});
  setTimeout(() => pushState(true), 250);
}

// ---------- Calidad de video ----------
// YouTube: API interna del reproductor (mundo MAIN). Crunchyroll: el content script usa el menú de ajustes.
// La calidad elegida se recuerda por sitio y se aplica sola a cada video nuevo ("auto" = la decide el sitio).
const YT_RANK = ['hd2160', 'hd1440', 'hd1080', 'hd720', 'large', 'medium', 'small', 'tiny'];
const YT_NAMES = { hd2160: '2160p', hd1440: '1440p', hd1080: '1080p', hd720: '720p', large: '480p', medium: '360p', small: '240p', tiny: '144p' };
const CR_DEFAULT = [{ id: 'alta', label: 'Más alta disponible' }, { id: 'moderada', label: 'Moderada' }, { id: 'ahorro', label: 'Ahorro de datos' }];
let qPref = {};
chrome.storage.local.get('quality').then((r) => { qPref = r.quality || {}; }).catch(() => {});

function ytQualityMain(set) {
  try {
    const p = document.getElementById('movie_player');
    if (!p || !p.getAvailableQualityLevels) return null;
    if (set) p.setPlaybackQualityRange(set, set);
    const labels = {};
    for (const d of (p.getAvailableQualityData ? p.getAvailableQualityData() : [])) labels[d.quality] = d.qualityLabel;
    return { cur: p.getPlaybackQuality(), levels: p.getAvailableQualityLevels(), labels };
  } catch { return null; }
}

async function ytQuality(tabId, set) {
  let q = null;
  try {
    const [r] = await chrome.scripting.executeScript({ target: { tabId }, world: 'MAIN', func: ytQualityMain, args: [set || ''] });
    q = r && r.result;
  } catch {}
  const e = tabs.get(tabId);
  if (!e) return null;
  const levels = q ? q.levels.filter((l) => l !== 'auto') : [];
  e.quality = levels.length ? {
    cur: YT_NAMES[q.cur] ? q.cur : null,
    list: levels.map((l) => ({ id: l, label: String(q.labels[l] || YT_NAMES[l] || l).replace(/\s*premium.*$/i, '') })),
  } : null;
  return e.quality;
}

// La mejor calidad disponible que no supere la preferida.
function ytPick(pref, list) {
  const ids = list.map((x) => x.id);
  if (ids.includes(pref)) return pref;
  const r = YT_RANK.indexOf(pref);
  return YT_RANK.slice(r + 1).find((x) => ids.includes(x)) || null;
}

function qualityOf(e) {
  if (e.site === 'youtube' && e.quality) {
    const q = e.quality;
    return { pref: qPref.youtube || 'auto', cur: q.cur, curLabel: q.list.find((x) => x.id === q.cur)?.label || null, list: q.list };
  }
  if (e.site === 'crunchyroll') {
    // Crunchyroll recuerda la opción por su cuenta; aquí se muestra la que tiene marcada su reproductor.
    const list = e.crQ?.list?.length ? e.crQ.list : CR_DEFAULT;
    const cur = e.crQ?.cur || null;
    return { auto: false, pref: cur || qPref.crunchyroll || 'alta', cur, curLabel: null, list };
  }
  return null;
}

function videoKey(url) {
  try { const u = new URL(url); return u.searchParams.get('v') || u.pathname; } catch { return url; }
}

function qualityWatch(tabId, e, frameId, msg) {
  const now = Date.now();
  if (e.site === 'youtube' && frameId === 0) {
    if (e.qBusy || (!msg.important && now - (e.qAt || 0) < 15000)) return;
    e.qBusy = true; e.qAt = now;
    ytQuality(tabId).then(async (q) => {
      const pref = qPref.youtube || 'auto';
      const key = videoKey(e.url);
      // Aplica la preferida una vez por video, cuando ya cargó y no hay anuncio.
      if (q && pref !== 'auto' && e.qApplied !== key && !msg.video.ad) {
        e.qApplied = key;
        const want = ytPick(pref, q.list);
        if (want && want !== q.cur) await ytQuality(tabId, want);
      }
      pushState(false);
    }).finally(() => { e.qBusy = false; });
  }
}

async function setQuality(tabId, q) {
  const e = tabs.get(tabId);
  if (!e || (e.site !== 'youtube' && e.site !== 'crunchyroll')) return;
  qPref[e.site] = q;
  chrome.storage.local.set({ quality: qPref }).catch(() => {});
  e.qApplied = videoKey(e.url);
  if (e.site === 'youtube') {
    await ytQuality(tabId, q === 'auto' ? 'auto' : ytPick(q, e.quality?.list || []) || q);
    setTimeout(() => ytQuality(tabId).then(() => pushState(true)), 1500);
  } else {
    chrome.tabs.sendMessage(tabId, { mando: true, cmd: 'crQuality', v: q }).catch(() => {});
  }
  pushState(true);
}
