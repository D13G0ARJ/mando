'use strict';
// Cola de reproducción de Mando: vive en el PC y se guarda en disco.

const crypto = require('crypto');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36';

// Convierte cualquier enlace compartido en una URL canónica (o null si no es un video).
function normalize(raw) {
  if (!raw) return null;
  const m = String(raw).match(/https?:\/\/[^\s<>"]+/i);
  if (!m) return null;
  let u;
  try { u = new URL(m[0]); } catch { return null; }
  const h = u.hostname.replace(/^(www|m|music)\./, '');
  if (h === 'youtu.be') {
    const id = u.pathname.slice(1).split('/')[0];
    return id ? { site: 'youtube', key: id, url: `https://www.youtube.com/watch?v=${id}` + (u.searchParams.get('t') ? `&t=${u.searchParams.get('t')}` : '') } : null;
  }
  if (h === 'youtube.com') {
    let id = u.searchParams.get('v');
    const p = u.pathname.split('/');
    if (!id && (p[1] === 'shorts' || p[1] === 'live' || p[1] === 'embed')) id = p[2];
    if (id) return { site: 'youtube', key: id, url: `https://www.youtube.com/watch?v=${id}` + (u.searchParams.get('t') ? `&t=${u.searchParams.get('t')}` : '') };
    const list = u.searchParams.get('list');
    if (list) return { site: 'youtube', key: 'list:' + list, url: `https://www.youtube.com/playlist?list=${list}` };
    return { site: 'youtube', key: u.pathname + u.search, url: u.href };
  }
  if (h.endsWith('crunchyroll.com')) {
    const w = u.pathname.match(/\/watch\/([A-Z0-9]+)/i);
    if (w) return { site: 'crunchyroll', key: 'w:' + w[1], url: `https://www.crunchyroll.com${u.pathname}` };
    return { site: 'crunchyroll', key: u.pathname, url: u.href };
  }
  return { site: 'web', key: u.href, url: u.href };
}

function keyOf(url) { const n = normalize(url); return n ? n.key : null; }

class Queue {
  constructor(store, onChange) {
    this.store = store;
    this.onChange = onChange;
    this.items = Array.isArray(store.setting('queue')) ? store.setting('queue') : [];
  }
  state() { return { items: this.items }; }
  save() { this.store.setting('queue', this.items); this.onChange(); }

  async resolve(item) {
    const n = normalize(item && item.url);
    if (!n) return null;
    const it = {
      qid: crypto.randomUUID(),
      url: n.url, site: n.site, key: n.key,
      title: item.title || '', channel: item.channel || '', thumb: item.thumb || '', duration: item.duration || '',
    };
    if (!it.title) await this.fillMeta(it);
    return it;
  }

  async fillMeta(it) {
    try {
      if (it.site === 'youtube' && !it.key.startsWith('list:')) {
        const r = await fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent(it.url), { signal: AbortSignal.timeout(6000) });
        if (r.ok) {
          const j = await r.json();
          it.title = j.title || ''; it.channel = j.author_name || '';
        }
        it.thumb = it.thumb || `https://i.ytimg.com/vi/${it.key}/mqdefault.jpg`;
      } else {
        const r = await fetch(it.url, { headers: { 'user-agent': UA, 'accept-language': 'es-419,es;q=0.9' }, signal: AbortSignal.timeout(6000) });
        const html = r.ok ? await r.text() : '';
        const og = (p) => (html.match(new RegExp(`<meta[^>]+property="${p}"[^>]+content="([^"]*)"`, 'i')) || [])[1] || '';
        it.title = decode(og('og:title')).replace(/\s*-\s*(Mira|Watch|Ver) en Crunchyroll.*$/i, '');
        it.thumb = it.thumb || og('og:image');
      }
    } catch {}
    if (!it.title) it.title = it.site === 'crunchyroll' ? 'Episodio de Crunchyroll' : it.site === 'youtube' ? 'Video de YouTube' : new URL(it.url).hostname;
  }

  add(it, where = 'end') {
    // Sin duplicados: si ya estaba, se mueve a la nueva posición.
    this.items = this.items.filter((x) => x.key !== it.key);
    if (where === 'next') this.items.unshift(it); else this.items.push(it);
    this.save();
  }
  // Varios al principio, en orden (modo maratón).
  prepend(list) {
    const keys = new Set(list.map((x) => x.key));
    this.items = [...list, ...this.items.filter((x) => !keys.has(x.key))];
    this.save();
  }
  remove(qid) { this.items = this.items.filter((x) => x.qid !== qid); this.save(); }
  clear() { this.items = []; this.save(); }
  move(qid, to) {
    const i = this.items.findIndex((x) => x.qid === qid);
    if (i < 0) return;
    const [it] = this.items.splice(i, 1);
    this.items.splice(Math.max(0, Math.min(this.items.length, Number(to) || 0)), 0, it);
    this.save();
  }
  shift() { const it = this.items.shift(); if (it) this.save(); return it || null; }
  take(qid) {
    const i = this.items.findIndex((x) => x.qid === qid);
    if (i < 0) return null;
    const [it] = this.items.splice(i, 1);
    this.save();
    return it;
  }
  markPlaying(url) {
    const k = keyOf(url);
    if (!k) return;
    const before = this.items.length;
    this.items = this.items.filter((x) => x.key !== k);
    if (this.items.length !== before) this.save();
  }
}

function decode(s) {
  return s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
}

Queue.normalize = normalize;
module.exports = Queue;
