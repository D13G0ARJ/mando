'use strict';
// Búsqueda de YouTube sin clave de API: lee el JSON que la propia página trae incrustado.

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36';

function text(t) {
  if (!t) return '';
  if (typeof t === 'string') return t;
  if (t.simpleText) return t.simpleText;
  if (Array.isArray(t.runs)) return t.runs.map((r) => r.text).join('');
  return '';
}

// Id del canal (UC…) del enlace del autor.
function chId(t) {
  const m = t && JSON.stringify(t).match(/"browseId":"(UC[\w-]{22})"/);
  return m ? m[1] : undefined;
}

function collect(node, out, depth = 0) {
  if (!node || typeof node !== 'object' || depth > 40 || out.length >= 40) return;
  if (Array.isArray(node)) { for (const n of node) collect(n, out, depth + 1); return; }
  const v = node.videoRenderer;
  if (v && v.videoId) {
    const live = (v.badges || []).some((b) => /LIVE/.test(JSON.stringify(b))) || !v.lengthText;
    out.push({
      id: v.videoId,
      title: text(v.title),
      channel: text(v.ownerText || v.longBylineText),
      duration: live ? 'EN VIVO' : text(v.lengthText),
      views: text(v.shortViewCountText || v.viewCountText),
      age: text(v.publishedTimeText),
      thumb: `https://i.ytimg.com/vi/${v.videoId}/mqdefault.jpg`,
      chId: chId(v.ownerText || v.longBylineText),
    });
    return;
  }
  for (const k of Object.keys(node)) collect(node[k], out, depth + 1);
}

async function search(q) {
  const url = 'https://www.youtube.com/results?hl=es&gl=VE&sp=EgIQAQ%253D%253D&search_query=' + encodeURIComponent(q);
  const res = await fetch(url, { headers: { 'user-agent': UA, 'accept-language': 'es-419,es;q=0.9' }, signal: AbortSignal.timeout(10000) });
  const html = await res.text();
  const m = html.match(/var ytInitialData\s*=\s*(\{[\s\S]*?\});\s*<\/script>/);
  if (!m) return [];
  const out = [];
  collect(JSON.parse(m[1]), out);
  return out.slice(0, 30);
}

// Marca de la página siguiente: en la lista con más vídeos, el último elemento es el "continuar".
function nextToken(root) {
  let best = null, bestN = 0;
  const walk = (o, d) => {
    if (!o || typeof o !== 'object' || d > 30) return;
    if (Array.isArray(o)) {
      const last = o[o.length - 1];
      const c = last && (last.continuationItemRenderer || last.continuationItemViewModel);
      if (c) {
        const n = o.filter((x) => x && (x.videoRenderer || x.itemSectionRenderer || x.richItemRenderer)).length;
        const t = JSON.stringify(c).match(/"token":"([^"]+)"/);
        if (t && n >= bestN) { best = t[1]; bestN = n; }
      }
      for (const x of o) walk(x, d + 1);
      return;
    }
    for (const k of Object.keys(o)) walk(o[k], d + 1);
  };
  walk(root, 0);
  return best;
}
const cfgFrom = (html) => ({
  key: (html.match(/"INNERTUBE_API_KEY":"([^"]+)"/) || [])[1],
  v: (html.match(/"INNERTUBE_CLIENT_VERSION":"([^"]+)"/) || [])[1],
  vd: (html.match(/"VISITOR_DATA":"([^"]+)"/) || [])[1],
});
const cursorOf = (t, cfg) => (t && cfg.v ? Buffer.from(JSON.stringify({ ...cfg, t })).toString('base64') : null);

// Una página de resultados: sin cursor, la primera; con cursor, la siguiente.
async function searchPage(q, cursor) {
  if (!cursor) {
    const url = 'https://www.youtube.com/results?hl=es&gl=VE&sp=EgIQAQ%253D%253D&search_query=' + encodeURIComponent(q);
    const res = await fetch(url, { headers: { 'user-agent': UA, 'accept-language': 'es-419,es;q=0.9' }, signal: AbortSignal.timeout(10000) });
    const html = await res.text();
    const m = html.match(/var ytInitialData\s*=\s*(\{[\s\S]*?\});\s*<\/script>/);
    if (!m) return { items: [], next: null };
    const data = JSON.parse(m[1]);
    const out = [];
    collect(data, out);
    return { items: out, next: cursorOf(nextToken(data), cfgFrom(html)) };
  }
  let cur;
  try { cur = JSON.parse(Buffer.from(String(cursor), 'base64').toString('utf8')); } catch { return { items: [], next: null }; }
  if (!cur || !cur.t || !cur.v) return { items: [], next: null };
  const res = await fetch('https://www.youtube.com/youtubei/v1/search?prettyPrint=false' + (cur.key ? '&key=' + encodeURIComponent(cur.key) : ''), {
    method: 'POST',
    headers: { 'user-agent': UA, 'content-type': 'application/json', 'accept-language': 'es-419,es;q=0.9' },
    body: JSON.stringify({ context: { client: { clientName: 'WEB', clientVersion: cur.v, hl: 'es-419', gl: 'VE', visitorData: cur.vd } }, continuation: cur.t }),
    signal: AbortSignal.timeout(10000),
  });
  const j = await res.json();
  const root = j.onResponseReceivedCommands || j.onResponseReceivedActions || j.onResponseReceivedEndpoints || {};
  const out = [];
  collect(root, out);
  return { items: out, next: cursorOf(nextToken(root), cur) };
}

async function suggest(q) {
  if (!q.trim()) return [];
  const url = 'https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&hl=es&q=' + encodeURIComponent(q);
  const res = await fetch(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(4000) });
  const buf = Buffer.from(await res.arrayBuffer());
  // Google devuelve latin1 en esta API si no hay charset; probamos utf8 primero.
  let s = buf.toString('utf8');
  if (s.includes('�')) s = buf.toString('latin1');
  const data = JSON.parse(s);
  return (data[1] || []).slice(0, 8);
}

module.exports = { search, searchPage, suggest };
