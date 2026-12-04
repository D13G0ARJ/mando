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

module.exports = { search, suggest };
