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
  return { kind: 'video', id: l.contentId, url: `https://www.youtube.com/watch?v=${l.contentId}`, title, channel: parts[0] || '', meta: parts.slice(1).join(' · '), duration: badge, thumb: thumb || ytThumb(l.contentId) };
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
        duration: dur, thumb: ytThumb(v.videoId),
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
  return { items: out, next: ytCursor(ytNextToken(root), cur) };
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

// Serie como tarjeta (póster vertical para las cuadrículas).
function crSeries(p) {
  const sm = p.series_metadata || {};
  return {
    kind: 'series', id: p.id, url: `${CR}/series/${p.id}/${p.slug_title || ''}`,
    title: p.title || '', channel: '',
    meta: [sm.season_count > 1 ? sm.season_count + ' temporadas' : '', sm.episode_count ? sm.episode_count + ' episodios' : ''].filter(Boolean).join(' · '),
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

// Catálogo: populares, recién añadidos o la temporada actual (simulcast).
async function crBrowse(fetcher, modo, cur) {
  let q = 'type=series&sort_by=' + (modo === 'nuevos' ? 'newly_added' : 'popularity');
  let title = modo === 'nuevos' ? 'Recién añadidos' : 'Populares';
  if (cur?.q) ({ q, title } = cur);
  else if (modo === 'temporada') {
    const tags = (await crApi(fetcher, '/content/v2/discover/seasonal_tags')).data || [];
    const t = tags[0];
    if (t) { q = 'type=series&sort_by=popularity&seasonal_tag=' + encodeURIComponent(t.id); title = t.localization?.title || 'Temporada actual'; }
  }
  const start = cur?.start || 0;
  const j = await crApi(fetcher, '/content/v2/discover/browse?n=36&start=' + start + '&' + q);
  const next = crHayMas(j, start, 36) ? crCursor({ start: start + 36, q, title }) : null;
  return { items: (j.data || []).filter((p) => p.type === 'series').map(crSeries), title, next };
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
