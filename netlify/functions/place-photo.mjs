// Фото конкретного отеля / места для заставки брони. Бесплатно и без ключей:
// 1) OpenStreetMap (Overpass): объект с таким названием рядом с координатами брони;
// 2) его фото из тегов wikimedia_commons / image;
// 3) иначе — главное фото с официального сайта (og:image), как превью ссылки в мессенджере.
// Запрос содержит только название места и координаты — без данных поездки и участников.
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
const UA = 'Useaway/1.0 (travel app; https://useaway-team.netlify.app)';
const GENERIC = new Set(['hotel', 'hotels', 'the', 'and', 'und', 'der', 'die', 'das', 'de', 'la', 'le', 'du', 'des', 'by', 'of', 'am', 'an', 'im', 'in',
  'resort', 'spa', 'apartments', 'apartment', 'hostel', 'city', 'centre', 'center', 'boutique', 'design', 'suites', 'suite', 'house', 'inn', 'garni']);
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss').replace(/[^a-z0-9а-яё]+/g, ' ').trim();
const tokens = s => [...new Set(norm(s).split(' ').filter(w => w.length >= 2))];
const keyTokens = s => { const t = tokens(s); const k = t.filter(w => !GENERIC.has(w)); return k.length ? k : t; };
function score(want, name) {
  const have = new Set(tokens(name)); if (!want.length) return 0;
  return want.filter(w => have.has(w)).length / want.length;
}
function safeHttpUrl(u, base) {
  try {
    const x = new URL(u, base);
    if (!/^https?:$/.test(x.protocol)) return null;
    if (/^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|\[|0\.)/i.test(x.hostname) || !x.hostname.includes('.')) return null;
    return x;
  } catch (_) { return null; }
}
async function fetchText(url, signal, max = 1500000) {
  const r = await fetch(url, { signal, redirect: 'follow', headers: { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml' } });
  if (!r.ok || !/html/i.test(r.headers.get('content-type') || 'text/html')) return '';
  const reader = r.body.getReader(); let size = 0; const parts = [];
  while (true) { const { done, value } = await reader.read(); if (done) break; size += value.length; parts.push(value); if (size > max) { try { reader.cancel(); } catch (_) {} break; } }
  const all = new Uint8Array(size); let off = 0; for (const p of parts) { all.set(p.subarray(0, Math.min(p.length, size - off)), off); off += p.length; if (off >= size) break; }
  return new TextDecoder().decode(all);
}
function ogImage(html, base) {
  const metas = html.match(/<meta\b[^>]*>/gi) || [];
  const attr = (tag, a) => { const m = tag.match(new RegExp('\\b' + a + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s>]+))', 'i')); return m ? (m[1] ?? m[2] ?? m[3]) : ''; };
  for (const key of ['og:image:secure_url', 'og:image', 'og:image:url', 'twitter:image', 'twitter:image:src']) {
    const tag = metas.find(t => (attr(t, 'property') || attr(t, 'name')).toLowerCase() === key);
    const c = tag && attr(tag, 'content');
    const u = c && safeHttpUrl(c.replace(/&amp;/g, '&'), base);
    if (u && !/logo|favicon|icon|placeholder|default[-_]?share/i.test(u.pathname)) return u.href;
  }
  return null;
}
const commons = f => 'https://commons.wikimedia.org/wiki/Special:FilePath/' + encodeURIComponent(String(f).replace(/^File:/i, '')) + '?width=1200';
const headers = ok => ({ 'Cache-Control': ok ? 'public, max-age=604800' : 'public, max-age=86400', 'Access-Control-Allow-Origin': '*' });

export default async function handler(request) {
  if (request.method !== 'GET') return Response.json({ error: 'method_not_allowed' }, { status: 405 });
  const q = new URL(request.url).searchParams;
  const name = (q.get('name') || '').trim().slice(0, 120), lat = +q.get('lat'), lon = +q.get('lon');
  if (name.length < 3 || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    return Response.json({ error: 'bad_request' }, { status: 400, headers: { 'Access-Control-Allow-Origin': '*' } });
  }
  const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 9000);
  const out = (url, source) => Response.json({ url, source }, { headers: headers(!!url) });
  try {
    const query = `[out:json][timeout:8];nwr(around:800,${lat.toFixed(5)},${lon.toFixed(5)})["name"]["tourism"];out tags center 80;`;
    let els = null;
    for (const ep of OVERPASS) {
      try {
        const r = await fetch(ep, { method: 'POST', signal: ctl.signal, headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' }, body: 'data=' + encodeURIComponent(query) });
        if (r.ok) { els = (await r.json()).elements || []; break; }
      } catch (_) { if (ctl.signal.aborted) break; }
    }
    if (!els) return Response.json({ url: null, source: 'osm_unavailable' }, { headers: { 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' } });
    const want = keyTokens(name);
    const best = els.map(e => {
      const t = e.tags || {}; const names = [t.name, t['name:en'], t['name:de'], t['name:ru'], t['name:sr-Latn'], t['name:sr'], t.alt_name, t.brand].filter(Boolean);
      return { t, s: Math.max(0, ...names.map(n => score(want, n))) };
    }).filter(x => x.s >= 0.75).sort((a, b) => b.s - a.s)[0];
    if (!best) return out(null, 'not_found:' + els.length);
    const t = best.t;
    if (t.wikimedia_commons && /^File:/i.test(t.wikimedia_commons)) return out(commons(t.wikimedia_commons), 'osm_commons');
    const img = t.image && safeHttpUrl(t.image);
    if (img && /\.(jpe?g|png|webp)(\?|$)/i.test(img.pathname + img.search)) return out(img.href, 'osm_image');
    const site = safeHttpUrl(t.website || t['contact:website'] || t.url || '');
    if (site) {
      const html = await fetchText(site.href, ctl.signal).catch(() => '');
      const og = html && ogImage(html, site.href);
      if (og) return out(og, 'website');
    }
    return out(null, 'no_photo');
  } catch (_) {
    return Response.json({ url: null, source: 'error' }, { headers: { 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' } });
  } finally { clearTimeout(timer); }
}
