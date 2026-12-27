// Mando — biblioteca: lee YouTube y Crunchyroll con la sesión ya iniciada en el navegador.
// Se carga en el service worker con importScripts().

/* ---------------- YouTube ---------------- */

function ytText(t) {
  if (!t) return '';
  if (typeof t === 'string') return t;
  if (t.simpleText) return t.simpleText;
  if (t.content) return t.content;
  if (Array.isArray(t.runs)) return t.runs.map((r) => r.text).join('');
  return '';
}

function ytThumb(id) { return `https://i.ytimg.com/vi/${id}/mqdefault.jpg`; }

// Id del canal (UC…) que aparece en el enlace del autor.
function ytChId(o, d = 0) {
  if (!o || typeof o !== 'object' || d > 25) return undefined;
  if (typeof o.browseId === 'string' && o.browseId.startsWith('UC')) return o.browseId;
  for (const k in o) { const r = ytChId(o[k], d + 1); if (r) return r; }
  return undefined;
}

function fromLockup(l) {
  const md = l.metadata?.lockupMetadataViewModel;
  const title = ytText(md?.title);
  const rows = md?.metadata?.contentMetadataViewModel?.metadataRows || [];
  const parts = rows.flatMap((r) => (r.metadataParts || []).map((p) => ytText(p.text))).filter(Boolean);
  const img = l.contentImage?.thumbnailViewModel || l.contentImage?.collectionThumbnailViewModel?.primaryThumbnail?.thumbnailViewModel;
  const srcs = img?.image?.sources || [];
  const thumb = srcs.length ? srcs[srcs.length - 1].url : '';
  let badge = '';
  const walk = (o, d = 0) => {
    if (!o || typeof o !== 'object' || badge || d > 12) return;
    if (o.thumbnailBadgeViewModel?.text) { badge = o.thumbnailBadgeViewModel.text; return; }
    for (const k in o) walk(o[k], d + 1);
  };
  walk(l.contentImage);
  if (l.contentType === 'LOCKUP_CONTENT_TYPE_PLAYLIST') {
    return { kind: 'playlist', id: l.contentId, url: `https://www.youtube.com/playlist?list=${l.contentId}`, title, channel: parts.find((p) => !/^(lista|playlist|mix)/i.test(p)) || '', meta: badge, thumb };
  }
  if (l.contentType && l.contentType !== 'LOCKUP_CONTENT_TYPE_VIDEO') return null;
  return { kind: 'video', id: l.contentId, url: `https://www.youtube.com/watch?v=${l.contentId}`, title, channel: parts[0] || '', meta: parts.slice(1).join(' · '), duration: badge, thumb: thumb || ytThumb(l.contentId), chId: ytChId(l.metadata) };
}

function ytCollect(node, out, seen, depth = 0) {
  if (!node || typeof node !== 'object' || depth > 60 || out.length >= 500) return;
  if (Array.isArray(node)) { for (const n of node) ytCollect(n, out, seen, depth + 1); return; }
  const v = node.videoRenderer || node.gridVideoRenderer || node.compactVideoRenderer || node.playlistVideoRenderer || node.playlistPanelVideoRenderer;
  if (v && v.videoId) {
    if (!seen.has(v.videoId)) {
      seen.add(v.videoId);
      const dur = ytText(v.lengthText) || (v.thumbnailOverlays || []).map((o) => ytText(o.thumbnailOverlayTimeStatusRenderer?.text)).find(Boolean) || '';
      out.push({
        kind: 'video', id: v.videoId, url: `https://www.youtube.com/watch?v=${v.videoId}`,
        title: ytText(v.title), channel: ytText(v.ownerText || v.shortBylineText || v.longBylineText),
        meta: [ytText(v.shortViewCountText || v.viewCountText), ytText(v.publishedTimeText)].filter(Boolean).join(' · '),
        duration: dur, thumb: ytThumb(v.videoId), chId: ytChId(v.ownerText || v.shortBylineText || v.longBylineText),
      });
    }
    return;
  }
  const pl = node.gridPlaylistRenderer || node.playlistRenderer;
  if (pl && pl.playlistId) {
    if (!seen.has('pl' + pl.playlistId)) {
      seen.add('pl' + pl.playlistId);
      const t = pl.thumbnail?.thumbnails || pl.thumbnails?.[0]?.thumbnails || [];
      out.push({ kind: 'playlist', id: pl.playlistId, url: `https://www.youtube.com/playlist?list=${pl.playlistId}`, title: ytText(pl.title), channel: '', meta: ytText(pl.videoCountShortText || pl.videoCountText), thumb: t.length ? t[t.length - 1].url : '' });
    }
    return;
  }
  if (node.lockupViewModel && node.lockupViewModel.contentId) {
    const it = fromLockup(node.lockupViewModel);
    const key = it && (it.kind === 'playlist' ? 'pl' : '') + it.id;
    if (it && !seen.has(key)) { seen.add(key); out.push(it); }
    return;
  }
  if (node.reelItemRenderer || node.shortsLockupViewModel) return; // Shorts fuera
  for (const k of Object.keys(node)) ytCollect(node[k], out, seen, depth + 1);
}

function ytInitialData(html) {
  const m = html.match(/var ytInitialData\s*=\s*(\{[\s\S]*?\});\s*<\/script>/) || html.match(/window\["ytInitialData"\]\s*=\s*(\{[\s\S]*?\});/);
  if (!m) return null;
  try { return JSON.parse(m[1]); } catch { return null; }
}

// Marca para pedir la página siguiente: está en el último elemento de la lista con más videos
// (continuationItemRenderer en el formato clásico, continuationItemViewModel en el nuevo).
function ytContToken(el) {
  const c = el && (el.continuationItemRenderer || el.continuationItemViewModel);
  if (!c) return null;
  const find = (o, d = 0) => {
    if (!o || typeof o !== 'object' || d > 12) return null;
    if (o.continuationCommand?.token) return o.continuationCommand.token;
    for (const k in o) { const r = find(o[k], d + 1); if (r) return r; }
    return null;
  };
  return find(c);
}
const ytEsItem = (x) => x && (x.videoRenderer || x.playlistVideoRenderer || x.richItemRenderer || x.lockupViewModel || x.gridVideoRenderer
  || x.playlistVideoListRenderer || x.itemSectionRenderer || x.gridPlaylistRenderer || x.compactVideoRenderer || x.playlistRenderer);
function ytNextToken(root) {
  let best = null;
  const walk = (o, d = 0) => {
    if (!o || typeof o !== 'object' || d > 80) return;
    if (Array.isArray(o)) {
      const t = ytContToken(o[o.length - 1]);
      if (t) { const n = o.filter(ytEsItem).length; if (!best || n > best.n) best = { n, t }; }
      for (const x of o) walk(x, d + 1);
      return;
    }
    for (const k in o) walk(o[k], d + 1);
  };
  walk(root);
  return best ? best.t : null;
}

// Datos del cliente web que hacen falta para pedir más páginas a la API interna de YouTube.
function ytCfg(html) {
  const g = (k) => (html.match(new RegExp('"' + k + '":"([^"]+)"')) || [])[1] || '';
  return { v: g('INNERTUBE_CLIENT_VERSION'), vd: g('VISITOR_DATA'), hl: g('INNERTUBE_CONTEXT_HL') || 'es-419', gl: g('INNERTUBE_CONTEXT_GL') || 'US', au: g('SESSION_INDEX') || '0' };
}
// El cursor viaja al teléfono y vuelve tal cual: token + datos del cliente, en base64.
const ytCursor = (t, cfg) => (t && cfg.v ? btoa(JSON.stringify({ ...cfg, s: 'yt', t })) : null);
function leerCursor(c) { try { return JSON.parse(atob(String(c))); } catch { return null; } }

function ytParse(html, opts = {}) {
  const data = ytInitialData(html);
  if (!data) return { items: [], loggedOut: /accounts\.google\.com\/ServiceLogin/.test(html) };
  let root = data;
  if (opts.related) root = data?.contents?.twoColumnWatchNextResults?.secondaryResults || data;
  const out = [];
  ytCollect(root, out, new Set());
  const title = ytText(data?.header?.playlistHeaderRenderer?.title) || ytText(data?.header?.pageHeaderRenderer?.pageTitle) || null;
  const next = opts.related ? null : ytCursor(ytNextToken(data.contents), ytCfg(html));
  return { items: out, title, next, loggedOut: false };
}

// Página siguiente de un feed o lista (con la sesión del navegador: auth la da background.js).
async function ytMas(fetchJson, cur) {
  const j = await fetchJson('https://www.youtube.com/youtubei/v1/browse?prettyPrint=false', cur, {
    context: { client: { clientName: 'WEB', clientVersion: cur.v, hl: cur.hl, gl: cur.gl, visitorData: cur.vd } },
    continuation: cur.t,
  });
  const root = j.onResponseReceivedActions || j.onResponseReceivedEndpoints || j.onResponseReceivedCommands || j.continuationContents || {};
  const out = [];
  ytCollect(root, out, new Set());
  if (cur.ch) out.forEach((v) => ytDelCanal(v, cur.ch));
  return { items: out, next: ytCursor(ytNextToken(root), cur) };
}

// En la página de un canal los videos no traen el nombre del canal (y el formato nuevo pone ahí las vistas).
function ytDelCanal(v, ch) {
  if (v.kind !== 'video' || v.chId) return v;
  v.meta = [v.channel, v.meta].filter((x) => x && x !== ch.name).join(' · ');
  v.channel = ch.name; v.chId = ch.id;
  return v;
}

// Página de un canal: 'videos', 'streams' (en vivo) o 'playlists'.
const YT_TABS = ['videos', 'streams', 'playlists'];
function ytCanal(html, tab) {
  const data = ytInitialData(html);
  const md = data?.metadata?.channelMetadataRenderer;
  if (!md) return null;
  const th = md.avatar?.thumbnails || [];
  const subs = html.match(/"subscriptionStateEntity":\{[^}]*"subscribed":(true|false)/);
  let texto = '';
  const filas = data?.header?.pageHeaderRenderer?.content?.pageHeaderViewModel?.metadata?.contentMetadataViewModel?.metadataRows || [];
  for (const f of filas) for (const p of f.metadataParts || []) { const t = p.accessibilityLabel || ytText(p.text); if (/\d/.test(t) && !t.startsWith('@')) texto = [texto, t].filter(Boolean).join(' · '); }
  const canal = { id: md.externalId, name: md.title || '', avatar: th.length ? th[th.length - 1].url : '', texto, suscrito: subs ? subs[1] === 'true' : null };
  // Si el canal no tiene esa pestaña, YouTube muestra otra: esa lista no vale.
  const tabs = (data?.contents?.twoColumnBrowseResultsRenderer?.tabs || []).map((t) => t.tabRenderer).filter(Boolean);
  const de = (t) => String(t.endpoint?.commandMetadata?.webCommandMetadata?.url || '').split('/').pop();
  canal.tabs = YT_TABS.filter((t) => tabs.some((x) => de(x) === t));
  const sel = tabs.find((t) => t.selected);
  if (!sel || de(sel) !== tab) return { items: [], canal, title: canal.name, next: null };
  const ch = { id: canal.id, name: canal.name };
  const out = [];
  ytCollect(sel.content, out, new Set());
  return { items: out.map((v) => ytDelCanal(v, ch)), canal, title: canal.name, next: ytCursor(ytNextToken(sel.content), { ...ytCfg(html), ch }) };
}

// Estado de un video para el usuario: me gusta, canal y suscripción, y en qué listas suyas está.
function ytEstado(video, next, listas) {
  let like = null, suscrito = null, owner = null;
  const lists = [];
  const walk = (o, d = 0) => {
    if (!o || typeof o !== 'object' || d > 60) return;
    if (typeof o.likeStatus === 'string' && like === null) like = o.likeStatus;
    if (o.subscriptionStateEntity && suscrito === null) suscrito = !!o.subscriptionStateEntity.subscribed;
    if (o.videoOwnerRenderer && !owner) owner = o.videoOwnerRenderer;
    const l = o.playlistAddToOptionRenderer;
    if (l) lists.push({ id: l.playlistId, title: l.playlistId === 'WL' ? 'Ver más tarde' : ytText(l.title), dentro: l.containsSelectedVideos === 'ALL' });
    for (const k in o) walk(o[k], d + 1);
  };
  walk(next); walk(listas);
  const th = owner?.thumbnail?.thumbnails || [];
  return {
    video, like: like === 'LIKE', suscrito, listas: lists,
    canal: owner ? { id: ytChId(owner.title), name: ytText(owner.title), avatar: th.length ? th[th.length - 1].url : '' } : null,
  };
}

const YT_FEEDS = {
  'yt.home': { url: 'https://www.youtube.com/', title: 'Inicio' },
  'yt.subs': { url: 'https://www.youtube.com/feed/subscriptions', title: 'Suscripciones' },
  'yt.later': { url: 'https://www.youtube.com/playlist?list=WL', title: 'Ver más tarde' },
  'yt.history': { url: 'https://www.youtube.com/feed/history', title: 'Historial' },
  'yt.playlists': { url: 'https://www.youtube.com/feed/playlists', title: 'Tus listas' },
  'yt.liked': { url: 'https://www.youtube.com/playlist?list=LL', title: 'Me gusta' },
};

/* ---------------- Crunchyroll ---------------- */
// Usa la misma API que la web de Crunchyroll, con la sesión del navegador.

const CR = 'https://www.crunchyroll.com';
let crAuth = null; // { token, account, exp }

async function crClientId(fetcher) {
  const html = await fetcher(CR + '/', { text: true });
  const m = html.match(/"accountAuthClientId"\s*:\s*"([^"]+)"/) || html.match(/accountAuthClientId\\?"\s*:\s*\\?"([^"\\]+)/);
  if (!m) throw new Error('crunchyroll-config');
  return m[1];
}

async function crToken(fetcher) {
  if (crAuth && crAuth.exp > Date.now() + 30000) return crAuth;
  const id = await crClientId(fetcher);
  const j = await fetcher(CR + '/auth/v1/token', {
    method: 'POST',
    headers: { authorization: 'Basic ' + btoa(id + ':'), 'content-type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=etp_rt_cookie&device_id=' + crypto.randomUUID() + '&device_type=Mando',
  });
  if (!j || !j.access_token) throw new Error('crunchyroll-login');
  crAuth = { token: j.access_token, account: j.account_id, exp: Date.now() + (j.expires_in || 300) * 1000 };
  return crAuth;
}

async function crApi(fetcher, path) {
  const a = await crToken(fetcher);
  const sep = path.includes('?') ? '&' : '?';
  return fetcher(CR + path.replace('{account}', a.account) + sep + 'locale=es-419&preferred_audio_language=ja-JP', { headers: { authorization: 'Bearer ' + a.token } });
}

function crImg(images, kind = 'thumbnail') {
  const set = images?.[kind]?.[0] || images?.poster_wide?.[0] || images?.poster_tall?.[0] || [];
  const pick = set.find((x) => x.width >= 320) || set[set.length - 1];
  return pick ? pick.source : '';
}

function crEpisode(p, extra = {}) {
  const em = p.episode_metadata || {};
  const mins = em.duration_ms ? Math.round(em.duration_ms / 60000) : 0;
  return {
    kind: 'video', id: p.id, url: `${CR}/watch/${p.id}/${p.slug_title || ''}`,
    title: p.title || '', channel: em.series_title || '',
    meta: [em.season_number ? `T${em.season_number}` : '', em.episode_number != null ? `E${em.episode_number}` : (em.episode || '')].filter(Boolean).join(' · '),
    duration: mins ? mins + ' min' : '', thumb: crImg(p.images), ...extra,
  };
}

// btoa solo admite Latin-1: lo demás (títulos en japonés, por ejemplo) va escapado.
const crCursor = (o) => btoa(JSON.stringify({ s: 'cr', ...o }).replace(/[\u0080-\uffff]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')));
// ¿Hay más? Si la API da el total se usa; si no, una página llena indica que puede haber otra.
const crHayMas = (j, desde, pedidos) => (typeof j.total === 'number' ? desde + pedidos < j.total : (j.data || []).length >= pedidos);

async function crContinue(fetcher, cur) {
  const page = cur?.p || 1;
  const j = await crApi(fetcher, '/content/v2/discover/{account}/history?page_size=40&page=' + page);
  const seen = new Set(), out = [];
  for (const d of j.data || []) {
    const p = d.panel || d;
    const sid = p.episode_metadata?.series_id;
    if (!p.id || (sid && seen.has(sid))) continue;
    if (sid) seen.add(sid);
    const dur = p.episode_metadata?.duration_ms || 0;
    out.push(crEpisode(p, { progress: dur && d.playhead ? Math.min(1, (d.playhead * 1000) / dur) : 0, seriesId: sid }));
  }
  const mas = (j.data || []).length >= 40 && page < 25;
  return { items: out, title: 'Seguir viendo', next: mas ? crCursor({ p: page + 1 }) : null };
}

async function crWatchlist(fetcher, cur) {
  const start = cur?.start || 0;
  const j = await crApi(fetcher, '/content/v2/discover/{account}/watchlist?order=desc&n=60&start=' + start);
  const out = [];
  for (const d of j.data || []) {
    const p = d.panel || d;
    if (p.type === 'episode') { out.push(crEpisode(p, { seriesId: p.episode_metadata?.series_id })); continue; }
    const sid = p.id;
    out.push({ kind: 'series', id: sid, url: `${CR}/series/${sid}/${p.slug_title || ''}`, title: p.title, channel: '', meta: p.series_metadata?.episode_count ? p.series_metadata.episode_count + ' episodios' : '', thumb: crImg(p.images, 'poster_wide'), seriesId: sid });
  }
  return { items: out, title: 'Mi lista', next: crHayMas(j, start, 60) ? crCursor({ start: start + 60 }) : null };
}

async function crEpisodes(fetcher, seriesId, seasonId) {
  const seasons = (await crApi(fetcher, `/content/v2/cms/series/${seriesId}/seasons`)).data || [];
  if (!seasons.length) return { items: [], title: 'Episodios' };
  const season = seasons.find((s) => s.id === seasonId) || seasons[0];
  const eps = (await crApi(fetcher, `/content/v2/cms/seasons/${season.id}/episodes`)).data || [];
  const items = eps.map((e) => crEpisode({ ...e, episode_metadata: { ...e, series_title: e.series_title } }));
  return {
    items,
    title: season.title || 'Episodios',
    seasons: seasons.map((s) => ({ id: s.id, title: s.title, number: s.season_number })),
    seasonId: season.id, seriesId,
  };
}

const crDoblada = (p) => (p.series_metadata?.audio_locales || []).some((a) => a.startsWith('es'));
// Serie como tarjeta (póster vertical para las cuadrículas).
function crSeries(p) {
  const sm = p.series_metadata || {};
  return {
    kind: 'series', id: p.id, url: `${CR}/series/${p.id}/${p.slug_title || ''}`,
    title: p.title || '', channel: '',
    meta: [crDoblada(p) ? 'Doblada' : '', sm.season_count > 1 ? sm.season_count + ' temporadas' : '', sm.episode_count ? sm.episode_count + ' episodios' : ''].filter(Boolean).join(' · '),
    thumb: crImg(p.images, 'poster_wide'), poster: crImg(p.images, 'poster_tall'), seriesId: p.id,
  };
}

async function crSearch(fetcher, q, cur) {
  const start = cur?.start || 0;
  const j = await crApi(fetcher, '/content/v2/discover/search?q=' + encodeURIComponent(q) + '&n=30&type=series&start=' + start);
  const grupo = (j.data || []).find((g) => g.type === 'series') || (j.data || [])[0] || {};
  const items = grupo.items || [];
  const mas = typeof grupo.count === 'number' ? start + 30 < grupo.count : items.length >= 30;
  return { items: items.filter((p) => p.type === 'series').map(crSeries), title: q, next: mas ? crCursor({ start: start + 30 }) : null };
}

// Catálogo: populares, recién añadidos o la temporada actual (simulcast). También por género y doblado:
// modo puede ser un texto ('populares') o { orden, cat, audio: 'es' }.
async function crBrowse(fetcher, modo, cur) {
  const f = modo && typeof modo === 'object' ? modo : { orden: String(modo || 'populares') };
  let q = 'type=series&sort_by=' + (f.orden === 'nuevos' ? 'newly_added' : 'popularity');
  let title = f.orden === 'nuevos' ? 'Recién añadidos' : 'Populares';
  if (cur?.q) ({ q, title } = cur);
  else {
    if (f.orden === 'temporada') {
      const tags = (await crApi(fetcher, '/content/v2/discover/seasonal_tags')).data || [];
      const t = tags[0];
      if (t) { q += '&seasonal_tag=' + encodeURIComponent(t.id); title = t.localization?.title || 'Temporada actual'; }
    }
    if (f.cat) q += '&categories=' + encodeURIComponent(String(f.cat).slice(0, 40));
    if (f.audio === 'es') q += '&is_dubbed=true';
  }
  // is_dubbed vale para cualquier idioma: aquí se dejan solo las dobladas al español (y se miran
  // varias páginas si hace falta para no devolver una casi vacía).
  const items = [];
  let start = cur?.start || 0, mas = true;
  for (let i = 0; i < 4 && mas && items.length < 12; i++) {
    const j = await crApi(fetcher, '/content/v2/discover/browse?n=36&start=' + start + '&' + q);
    items.push(...(j.data || []).filter((p) => p.type === 'series' && (f.audio !== 'es' || crDoblada(p))));
    mas = crHayMas(j, start, 36);
    start += 36;
  }
  return { items: items.map(crSeries), title, next: mas ? crCursor({ start, q, title }) : null };
}

async function crCategorias(fetcher) {
  const j = await crApi(fetcher, '/content/v2/discover/categories');
  return { items: [], cats: (j.data || []).map((c) => ({ id: c.id, title: c.localization?.title || c.id })) };
}

/* ---------- Encontrar un episodio por su nombre (órdenes de voz) ---------- */
const crNorm = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
// Nombres con los que mucha gente conoce series que en Crunchyroll se llaman de otra forma.
const CR_ALIAS = {
  'boku no hero': 'my hero academia', 'boku no hero academia': 'my hero academia', 'shingeki no kyojin': 'ataque a los titanes',
  'attack on titan': 'ataque a los titanes', 'guardianes de la noche': 'demon slayer kimetsu no yaiba', 'demon slayer': 'demon slayer kimetsu no yaiba',
  'kimetsu no yaiba': 'demon slayer kimetsu no yaiba', 'sousou no frieren': 'frieren', 'ore dake level up na ken': 'solo leveling',
  'tensei shitara slime datta ken': 'that time i got reincarnated as a slime', 'kusuriya no hitorigoto': 'los diarios de la boticaria',
};
const CR_VACIAS = new Set(['el', 'la', 'los', 'las', 'de', 'del', 'a', 'no', 'the', 'of', 'y', 'en']);
function crParecido(a, b) {
  a = crNorm(a); b = crNorm(b);
  if (!a || !b) return 0;
  if (a === b || a.replace(/ /g, '') === b.replace(/ /g, '')) return 1;
  if (b.startsWith(a + ' ') || a.startsWith(b + ' ')) return 0.85;
  const sig = (t) => { const l = t.split(' '), f = l.filter((x) => !CR_VACIAS.has(x)); return new Set(f.length ? f : l); };
  const A = sig(a), B = sig(b);
  const c = [...A].filter((x) => B.has(x)).length;
  return (c / A.size) * 0.75;
}

// arg: { q, ep, temporada, doblado }. Sin número: el que te toca ver (o el primero).
async function crFind(fetcher, arg) {
  let q = String(arg?.q || '').slice(0, 100);
  q = CR_ALIAS[crNorm(q)] || q;
  const j = await crApi(fetcher, '/content/v2/discover/search?q=' + encodeURIComponent(q) + '&n=10&type=series');
  const grupo = (j.data || []).find((g) => g.type === 'series') || {};
  let mejor = null, punt = 0;
  for (const s of grupo.items || []) { const p = crParecido(q, s.title); if (p > punt) { mejor = s; punt = p; } }
  if (!mejor || punt < 0.5) {
    // Nada claro: se ofrecen las que el buscador vea parecidas.
    return { items: (grupo.items || []).filter((s) => (s.search_metadata?.score || 0) > 140).slice(0, 4).map(crSeries), error: 'nada' };
  }
  const info = { title: mejor.title, exacto: punt === 1 };
  const dar = (e) => {
    const it = crEpisode(e.episode_metadata ? e : { ...e, episode_metadata: { ...e, series_title: e.series_title } }, { seriesId: mejor.id });
    // Cada idioma de audio es otro episodio: el doblado se abre directamente.
    const v = arg.doblado && (e.versions || e.episode_metadata?.versions || []).find((x) => String(x.audio_locale).startsWith('es'));
    if (v?.guid) { it.id = v.guid; it.url = `${CR}/watch/${v.guid}`; }
    return { items: [it], ...info };
  };
  const ep = Number(arg.ep) || 0, temp = Number(arg.temporada) || 0;
  if (!ep && !temp) {
    const u = await crApi(fetcher, '/content/v2/discover/up_next/' + mejor.id).catch(() => null);
    const p = u?.data?.[0]?.panel;
    if (p?.id) return dar(p);
  }
  const todas = (await crApi(fetcher, `/content/v2/cms/series/${mejor.id}/seasons`)).data || [];
  const orig = todas.filter((s) => (s.audio_locales || [s.audio_locale]).includes('ja-JP'));
  let temps = orig.length ? orig : todas;
  if (temp) {
    const f = temps.filter((s) => s.season_number === temp);
    temps = f.length ? f : temps.slice(temp - 1, temp);
  }
  for (let i = 0; i < temps.length; i += 4) {
    const res = await Promise.all(temps.slice(i, i + 4).map((s) => crApi(fetcher, `/content/v2/cms/seasons/${s.id}/episodes`).then((r) => r.data || [], () => [])));
    for (const eps of res) {
      const e = eps.find((x) => x.episode_number === (ep || 1)) || (temp && eps.filter((x) => Number.isInteger(x.episode_number))[(ep || 1) - 1]) || (!ep && eps[0]);
      if (e) return dar(e);
    }
  }
  return { items: [], error: 'noep', ...info };
}

/* ---------- ¿Qué veo hoy?: lo que tienes a medias o te toca ---------- */
async function crPendientes(fetcher) {
  const [wl, hist] = await Promise.all([
    crApi(fetcher, '/content/v2/discover/{account}/watchlist?order=desc&n=30').catch(() => ({ data: [] })),
    crApi(fetcher, '/content/v2/discover/{account}/history?page_size=40').catch(() => ({ data: [] })),
  ]);
  const vistos = new Set(), out = [], terminados = [];
  const poner = (d) => {
    const p = d.panel || {}, em = p.episode_metadata || {};
    if (p.type !== 'episode' || !p.id || !em.series_id || vistos.has(em.series_id)) return;
    vistos.add(em.series_id);
    if (d.fully_watched) { if (terminados.length < 8) terminados.push(em.series_id); return; }
    const dur = em.duration_ms || 0;
    out.push(crEpisode(p, { seriesId: em.series_id, mins: dur / 60000, progress: dur && d.playhead ? Math.min(1, (d.playhead * 1000) / dur) : 0 }));
  };
  (hist.data || []).forEach(poner);
  (wl.data || []).forEach(poner);
  const sig = await Promise.all(terminados.map((id) => crApi(fetcher, '/content/v2/discover/up_next/' + id).catch(() => null)));
  for (const u of sig) {
    const d = u?.data?.[0], p = d?.panel;
    if (!p?.id || d.fully_watched) continue;
    out.push(crEpisode(p, { seriesId: p.episode_metadata?.series_id, mins: (p.episode_metadata?.duration_ms || 0) / 60000, progress: 0 }));
  }
  return { items: out };
}

async function crSeriesOfEpisode(fetcher, episodeId) {
  const j = await crApi(fetcher, `/content/v2/cms/objects/${episodeId}`);
  const o = (j.data || [])[0] || {};
  return { seriesId: o.episode_metadata?.series_id, seasonId: o.episode_metadata?.season_id };
}

/* ---------- Novedades: episodios nuevos de las series que sigues ---------- */
// "Que sigues" = tu lista de Crunchyroll + lo que viste en los últimos 45 días.
// Por cada serie se mira su temporada más reciente: lo estrenado en los últimos 8 días y,
// si sigue en emisión, cuándo sale el próximo (la fecha exacta si Crunchyroll ya la publica,
// o una semana después del último, marcada como estimada).
const crNovCache = new Map(); // seriesId -> { t, datos }
const DIA_MS = 86400000;

function crFechaEp(e) {
  const f = e.premium_available_date || e.availability_starts || e.episode_air_date;
  const t = f ? Date.parse(f) : NaN;
  return Number.isFinite(t) && t < Date.parse('9000-01-01') ? t : null;
}

async function crUltimaTemporada(fetcher, sid) {
  const seasons = (await crApi(fetcher, `/content/v2/cms/series/${sid}/seasons`)).data || [];
  if (!seasons.length) return null;
  // Las versiones dobladas salen como temporadas aparte: se prefiere la original.
  const orig = seasons.filter((s) => !s.is_dubbed || s.audio_locale === 'ja-JP');
  const lista = orig.length ? orig : seasons;
  return lista.reduce((a, b) => ((b.season_sequence_number || b.season_number || 0) >= (a.season_sequence_number || a.season_number || 0) ? b : a));
}

async function crSerieNovedades(fetcher, sid) {
  const c = crNovCache.get(sid);
  if (c && Date.now() - c.t < 30 * 60000) return c.datos;
  const season = await crUltimaTemporada(fetcher, sid);
  let datos = { recientes: [], proximo: null };
  if (season) {
    const eps = (await crApi(fetcher, `/content/v2/cms/seasons/${season.id}/episodes`)).data || [];
    const ahora = Date.now();
    const conFecha = eps.map((e) => ({ e, t: crFechaEp(e) })).filter((x) => x.t);
    const salidos = conFecha.filter((x) => x.t <= ahora).sort((a, b) => b.t - a.t);
    const futuros = conFecha.filter((x) => x.t > ahora).sort((a, b) => a.t - b.t);
    const serie = eps[0]?.series_title || season.title || '';
    datos.recientes = salidos.filter((x) => ahora - x.t < 8 * DIA_MS).map((x) => ({
      ...crEpisode({ ...x.e, episode_metadata: { ...x.e, series_title: serie } }, { seriesId: sid }),
      fecha: x.t, serie,
    }));
    const ult = salidos[0];
    if (futuros[0]) {
      const f = futuros[0];
      datos.proximo = { serie, seriesId: sid, episodio: f.e.episode_number ?? null, fecha: f.t, estimado: false, thumb: crImg(f.e.images) || '' };
    } else if (ult && ahora - ult.t < 9 * DIA_MS) {
      // Sigue en emisión: normalmente sale uno por semana, el mismo día y a la misma hora.
      datos.proximo = { serie, seriesId: sid, episodio: ult.e.episode_number != null ? ult.e.episode_number + 1 : null, fecha: ult.t + 7 * DIA_MS, estimado: true, thumb: crImg(ult.e.images) || '' };
    }
  }
  crNovCache.set(sid, { t: Date.now(), datos });
  return datos;
}

async function crNovedades(fetcher) {
  const [wl, hist] = await Promise.all([
    crApi(fetcher, '/content/v2/discover/{account}/watchlist?order=desc&n=100').catch(() => ({ data: [] })),
    crApi(fetcher, '/content/v2/discover/{account}/history?page_size=100').catch(() => ({ data: [] })),
  ]);
  const series = new Set();
  for (const d of wl.data || []) {
    const p = d.panel || d;
    const sid = p.type === 'series' ? p.id : p.episode_metadata?.series_id;
    if (sid) series.add(sid);
  }
  for (const d of hist.data || []) {
    const p = d.panel || d;
    const visto = Date.parse(d.date_played || '') || 0;
    const sid = p.episode_metadata?.series_id;
    if (sid && (!visto || Date.now() - visto < 45 * DIA_MS)) series.add(sid);
  }
  const ids = [...series].slice(0, 30);
  const recientes = [], proximos = [];
  // De a 4 a la vez, para no saturar a Crunchyroll.
  for (let i = 0; i < ids.length; i += 4) {
    const res = await Promise.all(ids.slice(i, i + 4).map((sid) => crSerieNovedades(fetcher, sid).catch(() => null)));
    for (const r of res) {
      if (!r) continue;
      recientes.push(...r.recientes);
      if (r.proximo) proximos.push(r.proximo);
    }
  }
  recientes.sort((a, b) => b.fecha - a.fecha);
  proximos.sort((a, b) => a.fecha - b.fecha);
  return { items: recientes, proximos: proximos.filter((p) => p.fecha - Date.now() < 8 * DIA_MS), siguiendo: ids.length, title: 'Esta semana' };
}
