// ============================================================
// Модуль «Гид и места» (id: 'guide')
// Ответственный: Здислав
// Источники: Nominatim (OSM), Wikipedia (места рядом), Overpass API (OSM, дополнительно), Leaflet + OSM
// ============================================================
(function () {
  'use strict';
  if (!window.STHub) return;

  const ID = 'guide';
  const SUPPORTED_LANGS = ['ru', 'en', 'de', 'fr', 'it', 'es', 'pt', 'pl', 'el', 'tr'];
  const PHOTON_LANGS = ['en', 'de', 'fr', 'it'];
  const FOOD_TERMS_BY_LANG = {
    ru: 'ресторан', de: 'Restaurant', fr: 'boulangerie', it: 'trattoria',
    es: 'restaurante', pt: 'restaurante', pl: 'restauracja', el: 'ταβέρνα', tr: 'lokanta'
  };
  const resolveLang = raw => {
    const code = String(raw || (typeof getLang === 'function' ? getLang() : 'ru')).trim().toLowerCase().slice(0, 2);
    return SUPPORTED_LANGS.includes(code) ? code : 'en';
  };
  const photonLang = lang => (PHOTON_LANGS.includes(lang) ? lang : 'default');
  const cityCacheKey = (lang, city) => `${resolveLang(lang)}:${String(city || '').trim().toLowerCase()}`;
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ui = value => window.STModuleUI?.translate(value) || value;
  const safeUrl = url => (/^https?:\/\//i.test(String(url || '').trim()) ? String(url).trim() : '');

  const FILTERS = [
    { id: 'all',    label: 'Все',        icon: 'sparkles' },
    { id: 'free',   label: 'Бесплатно',  icon: 'ticket' },
    { id: 'sights', label: 'Топ-места',  icon: 'landmark' },
    { id: 'museum', label: 'Музеи',      icon: 'building-2' },
    { id: 'park',   label: 'Парки',      icon: 'trees' },
    { id: 'food',   label: 'Еда и кофе', icon: 'utensils' }
  ];

  const TAG_LABELS = {
    attraction: 'Достопримечательность',
    museum: 'Музей',
    gallery: 'Галерея',
    viewpoint: 'Смотровая',
    artwork: 'Арт-объект',
    zoo: 'Зоопарк',
    theme_park: 'Парк аттракционов',
    monument: 'Памятник',
    castle: 'Замок',
    ruins: 'Руины',
    memorial: 'Мемориал',
    park: 'Парк',
    garden: 'Сад',
    cafe: 'Кафе',
    restaurant: 'Ресторан',
    bakery: 'Пекарня',
    fast_food: 'Быстрое питание',
    bar: 'Бар',
    fast_food: 'Быстрое питание',
    theatre: 'Театр'
  };

  STHub.addStyles(ID, `
    .st-guide-tabs{display:flex;gap:7px;flex-wrap:wrap}
    .st-guide-filters{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px}
    @media (max-width:340px){.st-guide-filters{grid-template-columns:repeat(2,minmax(0,1fr))}}
    .st-guide-chip{display:inline-flex;align-items:center;gap:6px;padding:8px 12px;border-radius:999px;border:1px solid var(--hub-card-b);background:var(--hub-card);color:var(--text);font:inherit;font-size:.8rem;font-weight:600;cursor:pointer;transition:all .15s}
    .st-guide-filters .st-guide-chip{width:100%;min-width:0;min-height:38px;padding:7px 8px;justify-content:center;text-align:center;white-space:normal;line-height:1.2;overflow-wrap:anywhere}
    .st-guide-chip svg{width:14px;height:14px;flex-shrink:0}
    .st-guide-chip.on{background:var(--accent);border-color:var(--accent);color:#fff}
    .st-guide-chip.free-on{background:#16a34a;border-color:#16a34a;color:#fff}
    .st-guide-facts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:10px}
    @media (max-width:380px){.st-guide-facts{grid-template-columns:1fr}}
    .st-guide-fact{padding:10px 12px;border-radius:14px;background:var(--hub-soft);display:flex;flex-direction:column;gap:3px;min-width:0}
    .st-guide-fact-l{font-size:.7rem;color:var(--t2);font-weight:600;display:flex;align-items:center;gap:5px}
    .st-guide-fact-l svg{width:13px;height:13px;color:var(--accent);flex-shrink:0}
    .st-guide-fact-v{font-size:.85rem;font-weight:700;color:var(--text);word-break:break-word}
    .st-guide-plugs{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:2px}
    .st-guide-plug-ico{display:inline-flex;align-items:center;gap:4px;padding:3px 7px;border-radius:8px;background:var(--hub-card);border:1px solid var(--hub-card-b);font-size:.75rem;font-weight:700}
    .st-guide-plug-ico svg{width:18px;height:18px;flex-shrink:0}
    .st-guide-search{display:flex;gap:8px;align-items:center}
    .st-guide-search .st-input{flex:1;min-width:0}
    .st-guide-map-wrap{position:relative;border-radius:18px;overflow:hidden;border:1px solid var(--hub-card-b);background:var(--hub-card);box-shadow:var(--hub-shadow)}
    .st-guide-map{width:100%;height:245px;background:var(--hub-soft);z-index:1}
    .st-guide-map-bar{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 12px;font-size:.76rem;color:var(--t2);border-top:1px solid var(--hub-card-b)}
    .st-guide-city-hd{display:flex;align-items:flex-start;justify-content:space-between;gap:10px}
    .st-guide-city-wiki{font-size:.82rem;color:var(--t2);line-height:1.4;margin-top:6px}
    .st-guide-place{display:flex;flex-direction:column;gap:8px}
    .st-guide-place.highlight{border-color:var(--accent);box-shadow:0 0 0 2px var(--hub-soft)}
    .st-guide-place-hd{display:flex;gap:12px;align-items:flex-start}
    .st-guide-thumb{width:74px;height:74px;border-radius:12px;object-fit:cover;flex-shrink:0;background:var(--hub-soft)}
    .st-guide-thumb-ph{width:74px;height:74px;border-radius:12px;flex-shrink:0;background:var(--hub-soft);color:var(--accent);display:flex;align-items:center;justify-content:center}
    .st-guide-thumb-ph svg{width:24px;height:24px;opacity:.7}
    .st-guide-badges{display:flex;gap:6px;flex-wrap:wrap;margin-top:4px}
    .st-guide-badge{display:inline-flex;align-items:center;gap:4px;padding:2px 8px;border-radius:8px;background:var(--hub-soft);color:var(--accent);font-size:.72rem;font-weight:700}
    .st-guide-badge.free{background:rgba(34,197,94,.14);color:var(--green,#16a34a)}
    .st-guide-badge.dist{background:transparent;border:1px solid var(--hub-card-b);color:var(--t2);font-weight:600}
    .st-guide-meta{display:flex;flex-direction:column;gap:4px;font-size:.8rem;color:var(--t2)}
    .st-guide-meta-row{display:flex;align-items:center;gap:6px}
    .st-guide-meta-row svg{width:13px;height:13px;flex-shrink:0;opacity:.8}
    .st-guide-actions{display:flex;gap:7px;flex-wrap:wrap;margin-top:2px}
    .st-guide-actions .st-btn{min-height:34px;padding:0 11px;font-size:.78rem;border-radius:11px;text-decoration:none}
    .st-guide-more-txt{background:none;border:0;padding:0;margin-left:4px;color:var(--accent);font:inherit;font-size:.8rem;font-weight:700;cursor:pointer}
    .st-guide-hours-link{color:var(--accent);text-decoration:none;font-weight:600}
    .st-guide-hours-link:hover{text-decoration:underline}
    .st-guide-done{opacity:.68}
    .st-guide-done .st-card-title{text-decoration:line-through}
    .st-guide-progress{height:6px;border-radius:99px;background:var(--hub-soft);overflow:hidden;margin-top:8px}
    .st-guide-progress > div{height:100%;background:var(--accent);transition:width .25s}
    .st-guide-route-hint{display:flex;align-items:center;gap:10px;padding:12px 14px;border-radius:16px;background:var(--hub-soft);color:var(--text);font-size:.82rem;line-height:1.35}
    .st-guide-route-hint svg{width:20px;height:20px;color:var(--accent);flex-shrink:0}
    .leaflet-popup-content{margin:10px 12px;font-family:inherit;font-size:13px;line-height:1.35}
    .st-guide-pop-btn{margin-top:7px;width:100%;padding:6px 10px;border:0;border-radius:8px;background:#5B4BEA;color:#fff;font:inherit;font-size:12px;font-weight:700;cursor:pointer}
    .st-guide-pop-btn.saved{background:#16a34a}
  `);

  const cityCache = new Map();
  const wikiCache = new Map();
  let leafletPromise = null;

  function loadLeaflet() {
    if (window.L) return Promise.resolve(window.L);
    if (leafletPromise) return leafletPromise;
    leafletPromise = new Promise((resolve, reject) => {
      if (!document.getElementById('st-leaflet-css')) {
        const link = document.createElement('link');
        link.id = 'st-leaflet-css';
        link.rel = 'stylesheet';
        link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
        document.head.appendChild(link);
      }
      const script = document.createElement('script');
      script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
      script.async = true;
      script.onload = () => (window.L ? resolve(window.L) : reject(new Error('Leaflet не загрузился')));
      script.onerror = () => {
        leafletPromise = null;
        reject(new Error('Не удалось загрузить карту'));
      };
      document.head.appendChild(script);
    });
    return leafletPromise;
  }

  function haversineKm(lat1, lon1, lat2, lon2) {
    const R = 6371;
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a = Math.sin(dLat / 2) ** 2 +
      Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLon / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function formatDist(km) {
    if (km == null || !Number.isFinite(km)) return '';
    const ru = typeof getLang !== 'function' || getLang() === 'ru';
    return km < 1 ? `${Math.round(km * 1000)} ${ru ? 'м' : 'm'}` : `${km.toFixed(1)} ${ru ? 'км' : 'km'}`;
  }

  function classifyPlace(tags) {
    const t = tags.tourism || '';
    const l = tags.leisure || '';
    const a = tags.amenity || '';
    if (t === 'museum' || t === 'gallery' || a === 'theatre') return 'museum';
    if (l === 'park' || l === 'garden' || t === 'zoo') return 'park';
    if (['cafe', 'restaurant', 'bakery', 'bar', 'fast_food', 'ice_cream', 'pub'].includes(a) || tags.shop === 'bakery') return 'food';
    return 'sights';
  }

  function placeTypeLabel(tags) {
    const key = tags.tourism || tags.leisure || tags.historic || tags.amenity || tags.shop || '';
    return TAG_LABELS[key] || 'Интересное место';
  }

  function formatAddress(tags) {
    return [tags['addr:street'], tags['addr:housenumber']].filter(Boolean).join(' ');
  }

  function placeInCity(data, lat, lon) {
    const bounds = data.searchBounds;
    const distance = haversineKm(data.lat, data.lon, lat, lon);
    if (distance > 35) return false;
    if (!Array.isArray(bounds) || bounds.length !== 4 || bounds.some(v => !Number.isFinite(v))) return distance <= 20;
    // Небольшой запас для объектов у административной границы города.
    return lat >= bounds[0] - 0.02 && lat <= bounds[1] + 0.02 &&
      lon >= bounds[2] - 0.02 && lon <= bounds[3] + 0.02;
  }

  function googleMapsUrl(p, city) {
    const q = p.name ? `${p.name}${city ? ', ' + city : ''}` : `${p.lat},${p.lon}`;
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
  }

  function wikiUrlFromTag(wikiTag, fallbackLang = 'ru') {
    if (!wikiTag) return '';
    const idx = wikiTag.indexOf(':');
    const lang = idx > 0 ? wikiTag.slice(0, idx) : resolveLang(fallbackLang);
    const title = idx > 0 ? wikiTag.slice(idx + 1) : wikiTag;
    if (!title) return '';
    return `https://${encodeURIComponent(lang)}.wikipedia.org/wiki/${encodeURIComponent(title.replace(/\s+/g, '_'))}`;
  }

  function wikiSnippet(text, maxLen = 280) {
    const clean = String(text || '').trim();
    if (!clean || clean.length <= maxLen) return { short: clean, full: clean, truncated: false };
    const slice = clean.slice(0, maxLen);
    const sentEnd = Math.max(slice.lastIndexOf('. '), slice.lastIndexOf('! '), slice.lastIndexOf('? '));
    if (sentEnd >= 90) return { short: slice.slice(0, sentEnd + 1), full: clean, truncated: true };
    const wordEnd = slice.lastIndexOf(' ');
    return { short: (wordEnd > 80 ? slice.slice(0, wordEnd) : slice) + '…', full: clean, truncated: true };
  }

  // ---------- Загрузка мест города ----------
  // Overpass (OSM) часто перегружен и отвечает 40–90 секунд или ошибкой. Поэтому:
  //  1) главные достопримечательности — из Wikidata (по числу языковых версий статьи, как рейтинг известности);
  //  2) места рядом из Википедии (geosearch, ~0,5 с, сразу с фото и описанием);
  //  3) Overpass — дополнительно (кафе, часы работы, «бесплатно»), несколько зеркал, ждём не дольше 7 с;
  //  4) результат хранится на устройстве 7 дней — повторный поиск мгновенный.
  const CITY_TTL = 7 * 86400000;
  const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://z.overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
  const lsKey = key => 'st_guide_city10_' + key;
  const lsRead = key => { try { const v = JSON.parse(localStorage.getItem(lsKey(key)) || 'null'); if (!v || Date.now() - v.t >= CITY_TTL || !v.data) return null; delete v.data.ovPromise; v.data.osmPending = false; return v.data; } catch (_) { return null; } };
  // ovPromise — живое обещание, в хранилище превращается в {} и ломает «.then» при следующем открытии
  const lsWrite = (key, data) => { try { const d = Object.assign({}, data); delete d.ovPromise; d.osmPending = false; localStorage.setItem(lsKey(key), JSON.stringify({ t: Date.now(), data: d })); } catch (_) {} };

  const PLUG_MAP = [
    [/europlug|type\s*c\b/i, 'C'],
    [/schuko|type\s*f\b/i, 'F'],
    [/type\s*e\b|french/i, 'E'],
    [/nema\s*1-15|type\s*a\b/i, 'A'],
    [/nema\s*5-15|type\s*b\b/i, 'B'],
    [/bs\s*1363|type\s*g\b/i, 'G'],
    [/as\/nzs|type\s*i\b/i, 'I'],
    [/sev\s*1011|type\s*j\b/i, 'J'],
    [/cei\s*23-50|type\s*l\b/i, 'L'],
    [/type\s*d\b/i, 'D'],
    [/type\s*h\b/i, 'H'],
    [/type\s*k\b/i, 'K'],
    [/type\s*m\b/i, 'M'],
    [/type\s*n\b/i, 'N']
  ];

  function parsePlugTypes(raw) {
    const out = [];
    for (const part of String(raw || '').split(',')) {
      const s = part.trim();
      if (!s) continue;
      let letter = '';
      for (const [re, code] of PLUG_MAP) {
        if (re.test(s)) { letter = code; break; }
      }
      if (!letter) {
        const m = s.match(/\b([A-O])\b/);
        if (m) letter = m[1];
      }
      if (letter && !out.includes(letter)) out.push(letter);
    }
    return out;
  }

  function plugSvg(letter) {
    let holes = '<circle cx="8.5" cy="12" r="1.4" fill="currentColor"/><circle cx="15.5" cy="12" r="1.4" fill="currentColor"/>';
    if (letter === 'A' || letter === 'B') {
      holes = '<rect x="7.5" y="9" width="2" height="5" rx=".5" fill="currentColor"/><rect x="14.5" y="9" width="2" height="5" rx=".5" fill="currentColor"/>' +
        (letter === 'B' ? '<circle cx="12" cy="16.5" r="1.3" fill="currentColor"/>' : '');
    } else if (letter === 'G') {
      holes = '<rect x="11" y="6.5" width="2" height="3.5" fill="currentColor"/><rect x="7" y="13" width="3.5" height="2" fill="currentColor"/><rect x="13.5" y="13" width="3.5" height="2" fill="currentColor"/>';
    } else if (letter === 'I') {
      holes = '<rect x="7.5" y="8.5" width="1.8" height="4.5" transform="rotate(-25 8.4 10.7)" fill="currentColor"/><rect x="14.7" y="8.5" width="1.8" height="4.5" transform="rotate(25 15.6 10.7)" fill="currentColor"/><rect x="11.1" y="14.5" width="1.8" height="3.5" fill="currentColor"/>';
    } else if (letter === 'F') {
      holes += '<rect x="11" y="4" width="2" height="2.3" fill="currentColor"/><rect x="11" y="17.7" width="2" height="2.3" fill="currentColor"/>';
    } else if (letter === 'E' || letter === 'J' || letter === 'L') {
      holes += '<circle cx="12" cy="8" r="1.2" fill="currentColor"/>';
    }
    return `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="9.5" stroke="currentColor" stroke-width="1.6"/>${holes}</svg>`;
  }

  function isFreeByDefault(text, cat) {
    const d = String(text || '').toLowerCase();
    if (/зоопарк|аквапарк|аттракцион|музей|галере|театр|опер|казино|аквариум|zoo|aquarium|theme_park|museum|gallery|theatre|tierpark|tiergarten|galerie|galería|galleria|muzeum|μουσείο|müze|teatro|teatr|opéra|ópera|freizeitpark|akwarium/.test(d)) return false;
    if (cat === 'park') return true;
    return /парк\b|сад\b|сады|смотров|памятник|монумент|площадь|бульвар|набережн|руины|мемориал|мост\b|фонтан|ворота|арка|monument|memorial|square|plaza|park|garden|viewpoint|bridge|fountain|garten|gärten|jardin|jardín|giardino|ogród|denkmal|mahnmal|platz|brücke|brunnen|aussicht|ruine|promenade|pont\b|fontaine|piazza|ponte\b|fontana|puente|fuente|mirador|pomnik|rynek|most\b|fontanna|πλατεία|μνημείο|γέφυρα|πάρκο|meydan|anıt|köprü|çeşme/.test(d);
  }

  async function fetchJSON(url, opts, ms) {
    const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), ms || 10000);
    try {
      const r = await fetch(url, Object.assign({}, opts || {}, { signal: ctl.signal }));
      if (!r.ok) throw new Error('http ' + r.status);
      return await r.json();
    } finally { clearTimeout(timer); }
  }

  // Места из OSM (Overpass): первое ответившее зеркало
  function overpassPlaces(lat, lon, cityShort, ms, lang = 'ru') {
    const query = `
      [out:json][timeout:25];
      (
        node["tourism"~"attraction|museum|gallery|viewpoint|artwork|zoo|theme_park"]["name"](around:6500,${lat},${lon});
        way["tourism"~"attraction|museum|gallery|viewpoint|zoo|theme_park"]["name"](around:6500,${lat},${lon});
        relation["tourism"~"attraction|museum|zoo|theme_park"]["name"](around:6500,${lat},${lon});
        node["historic"~"monument|castle|ruins|memorial"]["name"](around:6500,${lat},${lon});
        way["historic"~"monument|castle|ruins|memorial"]["name"](around:6500,${lat},${lon});
        node["leisure"~"park|garden"]["name"](around:6500,${lat},${lon});
        way["leisure"~"park|garden"]["name"](around:6500,${lat},${lon});
        node["amenity"~"cafe|restaurant|bakery|theatre"]["name"](around:3500,${lat},${lon});
      );
      out center 160;
    `.trim();
    const body = 'data=' + encodeURIComponent(query);
    const opts = { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' }, body };
    return Promise.any(OVERPASS.map(u => fetchJSON(u, opts, ms))).then(ov => osmElementsToPlaces(ov.elements, lat, lon, cityShort, lang));
  }

  // Ищем по части названия, включая кафе и рестораны вне стартовой подборки.
  function osmSearchPlaces(query, data, lang = 'ru') {
    const l = resolveLang(lang);
    const words = query.trim().split(/[^\p{L}\p{N}]+/u).filter(w => w.length >= 3);
    const term = words.slice(0, 2).sort((a, b) => b.length - a.length)[0];
    if (!term) return Promise.resolve([]);
    const pattern = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const q = `[out:json][timeout:20];(nwr["name"~"${pattern}",i](around:12000,${data.lat},${data.lon});nwr["name:${l}"~"${pattern}",i](around:12000,${data.lat},${data.lon}););out center 80;`;
    const opts = { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' }, body: 'data=' + encodeURIComponent(q) };
    return Promise.any(OVERPASS.map(u => fetchJSON(u, opts, 8000))).then(ov =>
      osmElementsToPlaces(ov.elements, data.lat, data.lon, data.displayName.split(',')[0].trim(), l)
        .filter(p => matchesPlaceQuery(p, query) && placeInCity(data, p.lat, p.lon)));
  }

  // Photon индексирует названия заведений OSM и поддерживает поиск по части слова.
  async function photonSearchPlaces(query, data, lang = 'ru') {
    const city = data.displayName.split(',')[0].trim();
    const pLang = photonLang(resolveLang(lang));
    const fetchMatches = async text => {
      const url = 'https://photon.komoot.io/api/?q=' + encodeURIComponent(text) +
        `&lat=${data.lat}&lon=${data.lon}&limit=50&lang=${encodeURIComponent(pLang)}`;
      const j = await fetchJSON(url, null, 10000);
      return (j.features || []).map(f => {
      const p = f.properties || {};
      const [lon, lat] = f.geometry?.coordinates || [];
      if (!p.name || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
      const tags = { [p.osm_key || 'amenity']: p.osm_value || '' };
      if (p.osm_key === 'shop' && p.osm_value === 'bakery') tags.amenity = 'bakery';
      const cat = classifyPlace(tags);
      return {
        id: `photon-${p.osm_type || 'place'}-${p.osm_id || p.name}`,
        name: p.name, city: p.city || data.displayName.split(',')[0].trim(), cat,
        typeLabel: placeTypeLabel(tags), addr: [p.street, p.housenumber].filter(Boolean).join(' '),
        hours: '', website: '', cuisine: '', free: false, wikiTag: '', thumb: '',
        distKm: haversineKm(data.lat, data.lon, lat, lon), score: 5, lat, lon
      };
      }).filter(p => p && placeInCity(data, p.lat, p.lon) && matchesPlaceQuery(p, query));
    };
    // Короткое слово без города Photon ранжирует по всему миру.
    const local = await fetchMatches(query + ' ' + city);
    return local.length ? local : fetchMatches(query);
  }

  function osmElementsToPlaces(elements, lat, lon, cityShort, lang = 'ru') {
      const l = resolveLang(lang);
      const out = [];
      for (const el of elements || []) {
        const tags = el.tags || {};
        const name = (tags['name:' + l] || tags.name || '').trim();
        const pLat = el.lat ?? el.center?.lat, pLon = el.lon ?? el.center?.lon;
        if (!name || pLat == null || pLon == null) continue;
        const latNum = Number(pLat), lonNum = Number(pLon);
        const wikiTag = tags['wikipedia:' + l] || tags.wikipedia || '';
        const hasWiki = Boolean(wikiTag);
        const cat = classifyPlace(tags);
        const freeOsm = tags.fee === 'no' || (tags.fee !== 'yes' && (
          tags.leisure === 'park' || tags.leisure === 'garden' ||
          tags.tourism === 'viewpoint' || tags.tourism === 'artwork' ||
          tags.historic === 'monument' || tags.historic === 'memorial' || tags.historic === 'ruins' ||
          tags.place === 'square'
        ));
        out.push({
          id: `${el.type}-${el.id}`, name, city: cityShort,
          cat, typeLabel: placeTypeLabel(tags), addr: formatAddress(tags),
          hours: tags.opening_hours || '', website: safeUrl(tags.website || tags['contact:website'] || ''),
          cuisine: tags.cuisine ? tags.cuisine.replace(/;/g, ', ') : '', free: freeOsm,
          wikiTag,
          distKm: haversineKm(lat, lon, latNum, lonNum),
          score: (hasWiki ? 3 : 0) + (tags.website ? 1 : 0) + (tags.opening_hours ? 1 : 0) + (tags['name:' + l] ? 1 : 0),
          lat: latNum, lon: lonNum
        });
      }
      return out;
  }

  // Дополнительная подборка заведений: бесплатный поиск Photon по OSM.
  async function photonFoodPlaces(data, lang = 'ru') {
    const l = resolveLang(lang);
    const pLang = photonLang(l);
    const city = data.displayName.split(',')[0].trim();
    const rawTerms = ['restaurant', 'cafe', 'bakery'];
    if (FOOD_TERMS_BY_LANG[l]) rawTerms.push(FOOD_TERMS_BY_LANG[l]);
    const seenTerms = new Set();
    const terms = rawTerms.filter(t => {
      const k = t.toLowerCase();
      if (seenTerms.has(k)) return false;
      seenTerms.add(k);
      return true;
    });
    const results = await Promise.allSettled(terms.map(async term => {
      const url = 'https://photon.komoot.io/api/?q=' + encodeURIComponent(term + ' ' + city) +
        `&lat=${data.lat}&lon=${data.lon}&limit=50&lang=${encodeURIComponent(pLang)}`;
      const json = await fetchJSON(url, null, 10000);
      return (json.features || []).map(f => {
        const props = f.properties || {};
        const [lon, lat] = f.geometry?.coordinates || [];
        if (!props.name || !Number.isFinite(lat) || !Number.isFinite(lon) ||
          haversineKm(data.lat, data.lon, lat, lon) > 20) return null;
        const tags = { [props.osm_key || 'amenity']: props.osm_value || '' };
        if (classifyPlace(tags) !== 'food') return null;
        return {
          id: `photon-${props.osm_type || 'place'}-${props.osm_id || props.name}`,
          name: props.name, city: props.city || city, cat: 'food', typeLabel: placeTypeLabel(tags),
          addr: [props.street, props.housenumber].filter(Boolean).join(' '),
          hours: '', website: '', cuisine: '', free: false, wikiTag: '', thumb: '',
          distKm: haversineKm(data.lat, data.lon, lat, lon), score: 4, lat, lon
        };
      }).filter(Boolean);
    }));
    if (results.every(r => r.status === 'rejected')) throw new Error('food search unavailable');
    return results.flatMap(r => r.status === 'fulfilled' ? r.value : []);
  }

  // Запасной источник заведений «Еда и кофе» через Overpass (OSM), если Photon не ответил или вернул мало результатов.
  function overpassFoodPlaces(data, lang = 'ru') {
    const query = `
      [out:json][timeout:18];
      (
        node["amenity"~"restaurant|cafe|bakery|bar|pub|fast_food"]["name"](around:3500,${data.lat},${data.lon});
        way["amenity"~"restaurant|cafe|bakery|bar|pub"]["name"](around:3500,${data.lat},${data.lon});
      );
      out center 80;
    `.trim();
    const opts = { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' }, body: 'data=' + encodeURIComponent(query) };
    return Promise.any(OVERPASS.map(u => fetchJSON(u, opts, 12000)))
      .then(ov => osmElementsToPlaces(ov.elements, data.lat, data.lon, data.displayName.split(',')[0].trim(), lang).filter(p => p.cat === 'food'));
  }

  // Места из Википедии рядом с центром города (запасной источник для малых городов)
  const WIKI_SKIP = /несохранивш|снесён|станци|метрополитен|линия|вокзал|аэропорт|район|округ|квартал|улиц|площадь в|переулок|школ|гимнази|университет|больниц|кладбищ|компани|предприяти|производител|завод|министерств|правительств|посольств|партия|профсоюз|издательств|газет|радиостанц|телеканал|футбольн|хоккейн|клуб|команд|ипподром|отель|гостиниц|город в|бывший город|муниципалитет|провинци|коммуна|община|деревн|село|диалект|язык|олимпийск|евровидени|eurovision|фестивал|чемпионат|турнир|конкурс|выставк|ярмарк|матч|концерт|municipality|province|university|dialect|manufacturer|radio station|hockey|trade fair|city district|racecourse|bahnhof|u-bahn|s-bahn|flughafen|stadtteil|bezirk|straße|schule|universität|krankenhaus|friedhof|unternehmen|ministerium|botschaft|zeitung|fußball|gemeinde|gare|métro|aéroport|quartier|arrondissement|école|université|hôpital|cimetière|commune|estación|aeropuerto|barrio|universidad|hospital|cementerio|municipio|stazione|aeroporto|università|ospedale|cimitero|comune|dworzec|lotnisko|dzielnica|uniwersytet|szpital|cmentarz|gmina|σταθμός|αεροδρόμιο|πανεπιστήμιο|νοσοκομείο|ξενοδοχείο|istasyon|havalimanı|üniversite|hastane|mezarlık|belediye/i;

  function guessPlaceCat(text) {
    const d = String(text || '').toLowerCase();
    if (/музе|галере|театр|опер|концерт|филармон|museum|gallery|theatre|galerie|galería|galleria|muzeum|μουσείο|müze|oper\b|opéra|ópera|teatro|teatr|θέατρο|tiyatro|philharmonie|konzerthaus|kunsthalle/.test(d)) return 'museum';
    if (/парк|сад\b|сады|ботаническ|зоопарк|лес\b|озеро|park|garden|zoo|garten|gärten|jardin|jardín|giardino|ogród|botanisch|botanique|botánico|botanico|tierpark|tiergarten|parco|parque|πάρκο|κήπος|bahçe|orman/.test(d)) return 'park';
    return 'sights';
  }

  function cleanWikiMarkup(str) {
    return String(str || '')
      .replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, '')
      .replace(/<[^>]+>/g, '')
      .replace(/\[\[[^|\]]+\|([^\]]+)\]\]/g, '$1')
      .replace(/\[\[([^\]]+)\]\]/g, '$1')
      .replace(/'''?/g, '')
      .replace(/\{\{[^}]+\}\}/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  // Главный источник: путеводитель Wikivoyage на языке приложения
  async function wikivoyagePlaces(cityName, cityShort, lat, lon, lang = 'ru') {
    const l = resolveLang(lang);
    const titles = [...new Set([cityShort, cityName].filter(Boolean))];
    let wt = '';
    for (const t of titles) {
      const url = `https://${encodeURIComponent(l)}.wikivoyage.org/w/api.php?action=parse&page=${encodeURIComponent(t)}&prop=wikitext&redirects=1&format=json&origin=*`;
      const j = await fetchJSON(url, null, 7000).catch(() => null);
      if (j?.parse?.wikitext?.['*']) { wt = j.parse.wikitext['*']; break; }
    }
    if (!wt) return [];

    const out = [];
    const seen = new Set();
    // Парсим шаблоны {{listing|...}} и {{see|...}} / {{do|...}} / {{eat|...}} / {{drink|...}}
    const re = /\{\{(listing|see|do|eat|drink)\b([\s\S]*?)\}\}/gi;
    let m;
    let idx = 0;
    while ((m = re.exec(wt)) !== null) {
      const tpl = m[1].toLowerCase();
      const body = m[2];
      const fields = {};
      // Разбираем параметры вида | key = value (учитывая возможные вложенные [[...|...]])
      const parts = body.replace(/\[\[([^\]]+)\]\]/g, s => s.replace(/\|/g, '§§')).split('|');
      for (const part of parts) {
        const eq = part.indexOf('=');
        if (eq <= 0) continue;
        const k = part.slice(0, eq).trim().toLowerCase();
        const v = part.slice(eq + 1).replace(/§§/g, '|').trim();
        if (k && v) fields[k] = v;
      }
      const type = (fields.type || (tpl === 'listing' ? '' : tpl)).toLowerCase();
      if (!['see', 'do', 'eat', 'drink'].includes(type)) continue;

      const name = cleanWikiMarkup(fields.name || '');
      const pLat = Number(fields.lat);
      const pLon = Number(fields.long || fields.lon);
      if (!name || !Number.isFinite(pLat) || !Number.isFinite(pLon)) continue;
      const distKm = haversineKm(lat, lon, pLat, pLon);
      if (distKm > 25) continue;

      const norm = name.toLowerCase();
      if (seen.has(norm)) continue;
      seen.add(norm);

      const desc = cleanWikiMarkup(fields.description || fields.content || '');
      const price = cleanWikiMarkup(fields.price || '');
      const isFood = type === 'eat' || type === 'drink';
      const cat = isFood ? 'food' : guessPlaceCat(name + ' ' + desc);
      const typeLabel = isFood
        ? (type === 'drink' ? 'Бар / напитки' : 'Ресторан / кафе')
        : (cat === 'museum' ? 'Музей / культура' : cat === 'park' ? 'Парк / природа' : 'Достопримечательность');
      const free = !isFood && (/бесплат|free|gratis|kostenlos|gratuit|gratuito|bezpłat|δωρεάν|ücretsiz|^0\s*[€$₽£]?$/i.test(price) || isFreeByDefault(name + ' ' + desc, cat));
      const imgFile = (fields.image || '').replace(/^File:/i, '').trim();
      const thumb = imgFile ? `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(imgFile)}?width=240` : '';

      out.push({
        id: 'wv-' + (fields.wdid || idx),
        name,
        city: cityShort,
        cat,
        typeLabel,
        addr: cleanWikiMarkup(fields.address || ''),
        hours: cleanWikiMarkup(fields.hours || ''),
        website: safeUrl(fields.url || ''),
        cuisine: '',
        free,
        isTop: !isFood && idx < 30,
        wikiTag: '',
        wikiExtract: desc,
        wikiChecked: false,
        thumb,
        distKm,
        score: isFood ? 45 : (40 + (thumb ? 18 : 0) + (desc.length > 80 ? 8 : 0) + Math.max(0, 14 - Math.floor(idx / 2))),
        lat: pLat,
        lon: pLon
      });
      idx++;
    }
    return out;
  }

  // Топ-достопримечательности из Wikidata по СТРОГОМУ белому списку туристических типов (P31)
  async function wikidataTopPlaces(lat, lon, cityName, cityShort, lang = 'ru') {
    const l = resolveLang(lang);
    const labelLangs = l === 'en' ? 'en' : `${l},en`;
    const sparql = `
      SELECT ?item ?itemLabel ?desc ?lat ?lon ?links (SAMPLE(?img) AS ?photo) WHERE {
        SERVICE wikibase:around {
          ?item wdt:P625 ?loc .
          bd:serviceParam wikibase:center "Point(${lon} ${lat})"^^geo:wktLiteral .
          bd:serviceParam wikibase:radius "10" .
        }
        ?item wikibase:sitelinks ?links .
        FILTER(?links >= 10)
        VALUES ?type {
          wd:Q570116 wd:Q33506 wd:Q207694 wd:Q16735822
          wd:Q16970 wd:Q2977 wd:Q56242215 wd:Q120560 wd:Q32815
          wd:Q23413 wd:Q16560 wd:Q22698 wd:Q167346 wd:Q43501
          wd:Q4989906 wd:Q12280 wd:Q174782 wd:Q24354 wd:Q153562
        }
        ?item wdt:P31 ?type .
        FILTER NOT EXISTS { ?item wdt:P585 [] }
        FILTER NOT EXISTS { ?item wdt:P580 [] }
        BIND(geof:latitude(?loc) AS ?lat)
        BIND(geof:longitude(?loc) AS ?lon)
        OPTIONAL { ?item wdt:P18 ?img . }
        SERVICE wikibase:label { bd:serviceParam wikibase:language "${labelLangs}" . ?item rdfs:label ?itemLabel . ?item schema:description ?desc . }
      }
      GROUP BY ?item ?itemLabel ?desc ?lat ?lon ?links
      ORDER BY DESC(?links)
      LIMIT 40
    `.trim();
    const url = 'https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(sparql);
    const j = await fetchJSON(url, { headers: { Accept: 'application/sparql-results+json' } }, 14000);
    const cityN = String(cityName || '').toLowerCase();
    const out = [];
    for (const b of j?.results?.bindings || []) {
      const name = (b.itemLabel?.value || '').trim();
      const desc = (b.desc?.value || '').trim();
      const pLat = Number(b.lat?.value), pLon = Number(b.lon?.value);
      const links = Number(b.links?.value || 0);
      if (!name || !Number.isFinite(pLat) || !Number.isFinite(pLon)) continue;
      if (/^Q\d+$/.test(name) || name.toLowerCase() === cityN || WIKI_SKIP.test(desc + ' ' + name)) continue;
      const rawImg = b.photo?.value || '';
      const thumb = rawImg ? rawImg.replace(/^http:\/\//i, 'https://') + '?width=240' : '';
      const qid = (b.item?.value || '').split('/').pop() || name;
      const cat = guessPlaceCat(desc + ' ' + name);
      const labelLang = resolveLang(b.itemLabel?.['xml:lang'] || l);
      out.push({
        id: 'wd-' + qid,
        name: name.replace(/\s*\([^)]*\)\s*$/, ''),
        city: cityShort,
        cat,
        typeLabel: desc ? desc.charAt(0).toUpperCase() + desc.slice(1) : 'Достопримечательность',
        addr: '', hours: '', website: '', cuisine: '', free: isFreeByDefault(desc + ' ' + name, cat),
        isTop: links >= 15,
        wikiTag: `${labelLang}:${name}`,
        thumb,
        distKm: haversineKm(lat, lon, pLat, pLon),
        score: 25 + Math.min(85, links * 2) + (thumb ? 12 : 0),
        lat: pLat, lon: pLon
      });
    }
    return out;
  }

  const TOURIST_WHITELIST_RE = /музе|галере|собор|церков|храм|базилик|костёл|мечет|синагог|замок|крепост|дворец|парк|сад\b|сады|зоопарк|мост\b|башн|курант|площадь|памятник|монумент|театр|опер|филармон|ратуш|фонтан|ворота|арка|смотров|набережн|руины|монастыр|аббатств|достопримечательн|museum|gallery|cathedral|church|basilica|mosque|synagogue|castle|fortress|palace|park|garden|zoo|bridge|tower|square|plaza|monument|theatre|opera|town hall|fountain|gate|arch|abbey|monastery|dom\b|kirche|kathedrale|kapelle|kloster|schloss|burg\b|palais|palast|rathaus|turm\b|brücke|brunnen|denkmal|platz|garten|tierpark|galerie|oper\b|église|cathédrale|basilique|château|jardin|pont\b|tour\b|fontaine|opéra|théâtre|abbaye|monastère|catedral|iglesia|castillo|palacio|parque|jardín|puente|torre|fuente|teatro|monasterio|chiesa|cattedrale|castello|palazzo|parco|giardino|ponte\b|piazza|fontana|abbazia|kościół|katedra|zamek|pałac|ogród|most\b|wieża|rynek|pomnik|fontanna|teatr|klasztor|ναός|εκκλησία|καθεδρικός|κάστρο|παλάτι|πάρκο|μουσείο|γέφυρα|πύργος|πλατεία|μνημείο|θέατρο|μονή|cami|kilise|katedral|kale\b|saray|müze|köprü|kule\b|meydan|anıt|tiyatro|manastır/i;

  async function fetchWikiPlacesForEdition(lat, lon, cityName, cityShort, wikiLang, timeoutMs = 15000) {
    const url = `https://${encodeURIComponent(wikiLang)}.wikipedia.org/w/api.php?action=query&format=json&origin=*&generator=geosearch` +
      `&ggscoord=${lat}|${lon}&ggsradius=8000&ggslimit=100&prop=coordinates|pageimages|description&colimit=max&pilimit=max&pithumbsize=240`;
    const j = await fetchJSON(url, null, timeoutMs);
    const pages = Object.values(j?.query?.pages || {});
    const cityN = String(cityName || '').toLowerCase();
    return pages.filter(p => {
      if (!p.coordinates || !p.coordinates[0] || !p.title) return false;
      if (p.title.toLowerCase() === cityN) return false;
      const text = (p.description || '') + ' ' + p.title;
      if (WIKI_SKIP.test(text)) return false;
      return TOURIST_WHITELIST_RE.test(text);
    }).map(p => {
      const c = p.coordinates[0];
      const text = (p.description || '') + ' ' + p.title;
      const cat = guessPlaceCat(text);
      const hasThumb = Boolean(p.thumbnail?.source);
      return {
        id: 'wiki-' + p.pageid, name: p.title.replace(/\s*\([^)]*\)\s*$/, ''), city: cityShort,
        cat,
        typeLabel: p.description ? p.description.charAt(0).toUpperCase() + p.description.slice(1) : 'Достопримечательность',
        addr: '', hours: '', website: '', cuisine: '', free: isFreeByDefault(text, cat),
        isTop: hasThumb && cat !== 'food',
        wikiTag: `${wikiLang}:${p.title}`, thumb: p.thumbnail?.source || '',
        distKm: haversineKm(lat, lon, c.lat, c.lon),
        score: 30 + (hasThumb ? 22 : 0) + (p.description ? 8 : 0) + (cat === 'museum' ? 6 : 0),
        lat: c.lat, lon: c.lon
      };
    });
  }

  // Пакетный перевод мест из английского fallback на язык приложения через langlinks + Wikidata.
  async function localizeEnglishWikiPlaces(places, targetLang) {
    const l = resolveLang(targetLang);
    if (!places.length || l === 'en') return places;
    const enPlaces = places.filter(p => p.wikiTag && p.wikiTag.startsWith('en:'));
    if (!enPlaces.length) return places;

    for (let i = 0; i < enPlaces.length; i += 50) {
      const chunk = enPlaces.slice(i, i + 50);
      const byTitle = new Map();
      for (const p of chunk) {
        const t = p.wikiTag.slice(3);
        if (t) byTitle.set(t, p);
      }
      const titles = [...byTitle.keys()];
      if (!titles.length) continue;

      try {
        const llUrl = 'https://en.wikipedia.org/w/api.php?action=query&format=json&origin=*' +
          `&titles=${encodeURIComponent(titles.join('|'))}&prop=langlinks|pageprops&lllang=${encodeURIComponent(l)}&lllimit=max&ppprop=wikibase_item`;
        const llRes = await fetchJSON(llUrl, null, 10000).catch(() => null);
        const normMap = new Map();
        for (const n of llRes?.query?.normalized || []) normMap.set(n.to, n.from);
        const qidToPlaces = new Map();

        for (const page of Object.values(llRes?.query?.pages || {})) {
          const place = byTitle.get(page.title) || byTitle.get(normMap.get(page.title));
          if (!place) continue;
          const localTitle = page.langlinks?.[0]?.['*'] || '';
          if (localTitle) {
            place.name = localTitle.replace(/\s*\([^)]*\)\s*$/, '');
            place.wikiTag = `${l}:${localTitle}`;
          }
          const qid = page.pageprops?.wikibase_item || '';
          if (qid) {
            if (!qidToPlaces.has(qid)) qidToPlaces.set(qid, []);
            qidToPlaces.get(qid).push(place);
          }
        }

        const qids = [...qidToPlaces.keys()];
        if (qids.length) {
          const wdUrl = 'https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&origin=*' +
            `&ids=${encodeURIComponent(qids.join('|'))}&props=labels|descriptions&languages=${encodeURIComponent(l)}`;
          const wdRes = await fetchJSON(wdUrl, null, 10000).catch(() => null);
          for (const [qid, list] of qidToPlaces.entries()) {
            const ent = wdRes?.entities?.[qid];
            if (!ent) continue;
            const wdLabel = ent.labels?.[l]?.value || '';
            const wdDesc = ent.descriptions?.[l]?.value || '';
            for (const place of list) {
              if (wdLabel && place.wikiTag.startsWith('en:')) {
                place.name = wdLabel.replace(/\s*\([^)]*\)\s*$/, '');
              }
              if (wdDesc) {
                place.typeLabel = wdDesc.charAt(0).toUpperCase() + wdDesc.slice(1);
              }
            }
          }
        }
      } catch (_) { /* оставляем английский, если пакетный перевод не удался */ }
    }
    return places;
  }

  async function wikiPlaces(lat, lon, cityName, cityShort, lang = 'ru') {
    const l = resolveLang(lang);
    let primary = null;
    try {
      primary = await fetchWikiPlacesForEdition(lat, lon, cityName, cityShort, l, 15000);
    } catch (_) {
      // Одна повторная попытка на языке приложения при медленной мобильной сети.
      await new Promise(res => setTimeout(res, 600));
      primary = await fetchWikiPlacesForEdition(lat, lon, cityName, cityShort, l, 15000).catch(() => null);
    }
    if (Array.isArray(primary) && (primary.length >= 3 || l === 'en')) {
      return { places: primary, usedFallback: false };
    }
    if (l === 'en') return { places: [], usedFallback: false };
    const fallbackRaw = await fetchWikiPlacesForEdition(lat, lon, cityName, cityShort, 'en', 12000).catch(() => []);
    const fallback = await localizeEnglishWikiPlaces(fallbackRaw, l);
    const merged = Array.isArray(primary) && primary.length ? mergePlaces(primary, fallback) : fallback;
    return { places: merged, usedFallback: fallback.length > 0 || primary === null };
  }

  const RELIGIOUS_RE = /собор|церков|храм|базилик|костёл|кирх|часовн|аббатств|монастыр|мечет|синагог|church|cathedral|basilica|mosque|synagogue|chapel|abbey|monastery|dom\b|kirche|kathedrale|kapelle|kloster|moschee|synagoge|église|cathédrale|chapelle|mosquée|iglesia|catedral|capilla|mezquita|sinagoga|monasterio|chiesa|cattedrale|cappella|moschea|abbazia|kościół|katedra|kaplica|klasztor|meczet|synagoga|εκκλησία|καθεδρικός|ναός|μονή|τζαμί|kilise|katedral|cami|manastır|sinagog/i;
  const isReligiousPlace = p => RELIGIOUS_RE.test(`${p.name || ''} ${p.typeLabel || ''}`);

  function isOpen247(p) {
    if (!p || p.cat === 'food' || p.cat === 'museum') return false;
    const d = `${p.name || ''} ${p.typeLabel || ''}`.toLowerCase();
    if (/зоопарк|аквапарк|аттракцион|музей|галере|театр|опер|собор|церков|храм|мечет|синагог|замок|дворец|башня|zoo|museum|church|cathedral|castle|palace|tower|kirche|dom\b|kathedrale|schloss|burg\b|palast|turm\b|église|château|palais|iglesia|castillo|palacio|chiesa|castello|palazzo|kościół|zamek|pałac|κάστρο|παλάτι|εκκλησία|kale\b|saray|cami|kilise/.test(d)) return false;
    return /площадь|мост\b|памятник|монумент|мемориал|бульвар|набережн|фонтан|ворота|арка|смотров|парк\b|сад\b|сады|square|plaza|bridge|monument|memorial|park|garden|viewpoint|fountain|platz|brücke|denkmal|mahnmal|promenade|brunnen|garten|pont\b|fontaine|jardin|piazza|ponte\b|fontana|giardino|puente|fuente|jardín|rynek|most\b|pomnik|ogród|πλατεία|γέφυρα|μνημείο|πάρκο|meydan|köprü|anıt|bahçe/.test(d);
  }

  function formatOpeningHours(raw, lang = 'ru') {
    const s = String(raw || '').trim();
    if (!s) return '';
    const l = resolveLang(lang);
    if (/^24\s*\/\s*7$/i.test(s)) return l === 'ru' ? 'Круглосуточно (24/7)' : '24/7';
    if (l !== 'ru') return s;
    return s
      .replace(/\bMo\b/g, 'Пн').replace(/\bTu\b/g, 'Вт').replace(/\bWe\b/g, 'Ср')
      .replace(/\bTh\b/g, 'Чт').replace(/\bFr\b/g, 'Пт').replace(/\bSa\b/g, 'Сб')
      .replace(/\bSu\b/g, 'Вс').replace(/\bPH\b/g, 'праздн.').replace(/\boff\b/gi, 'выходной');
  }

  // Поиск по названию за пределами начальной подборки мест.
  async function wikiSearchPlaces(query, data, lang = 'ru') {
    const l = resolveLang(lang);
    const cityShort = data.displayName.split(',')[0].trim();
    const runSearch = async wikiLang => {
      const url = `https://${encodeURIComponent(wikiLang)}.wikipedia.org/w/api.php?action=query&format=json&origin=*&generator=search` +
        `&gsrsearch=${encodeURIComponent(query + ' ' + cityShort)}&gsrlimit=12` +
        '&prop=coordinates|pageimages|description&colimit=max&pilimit=max&pithumbsize=240';
      const j = await fetchJSON(url, null, 10000);
      return Object.values(j?.query?.pages || {}).filter(p => {
        const c = p.coordinates?.[0];
        return c && p.title && Number.isFinite(c.lat) && Number.isFinite(c.lon) &&
          placeInCity(data, c.lat, c.lon) &&
          matchesPlaceQuery({ name: p.title, typeLabel: p.description || '', addr: '' }, query);
      }).map(p => {
        const c = p.coordinates[0];
        const cat = guessPlaceCat((p.description || '') + ' ' + p.title);
        return {
          id: 'wiki-' + p.pageid, name: p.title.replace(/\s*\([^)]*\)\s*$/, ''), city: cityShort,
          cat, typeLabel: p.description ? p.description.charAt(0).toUpperCase() + p.description.slice(1) : 'Достопримечательность',
          addr: '', hours: '', website: '', cuisine: '', free: isFreeByDefault((p.description || '') + ' ' + p.title, cat),
          wikiTag: `${wikiLang}:${p.title}`, thumb: p.thumbnail?.source || '',
          distKm: haversineKm(data.lat, data.lon, c.lat, c.lon), score: 15,
          lat: c.lat, lon: c.lon
        };
      });
    };
    const primary = await runSearch(l).catch(() => []);
    if (primary.length || l === 'en') return primary;
    return runSearch('en').catch(() => []);
  }

  function matchesPlaceQuery(place, query) {
    const cyrillic = {
      а:'a', б:'b', в:'v', г:'g', д:'d', е:'e', ё:'e', ж:'zh', з:'z', и:'i', й:'y', к:'k', л:'l', м:'m',
      н:'n', о:'o', п:'p', р:'r', с:'s', т:'t', у:'u', ф:'f', х:'h', ц:'ts', ч:'ch', ш:'sh', щ:'sh',
      ы:'y', э:'e', ю:'yu', я:'ya', ј:'j', ћ:'c', ђ:'dj', љ:'lj', њ:'nj', џ:'dz'
    };
    const words = text => String(text || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[а-яёјћђљњџ]/g, c => cyrillic[c] || c)
      .split(/[^a-z0-9]+/).filter(Boolean)
      .map(w => /^(muze|muse)/.test(w) ? 'muse' : w.length >= 5 ? w.slice(0, 4) : w);
    const wanted = words(query);
    const available = words(place.name);
    if (wanted.length > 0 && wanted.every(word => available.some(item => item.startsWith(word)))) return true;
    // В запросе может быть дописан город: «Princess Puff Belgrade».
    const name = words(place.name);
    return name.length >= 2 && name.every(word => wanted.some(item => word.startsWith(item) || item.startsWith(word)));
  }

  // Объединить: одно и то же место из Викигида, Wikidata, Википедии и OSM — один раз, и разнообразить топ
  function mergePlaces(a, b) {
    const out = a.slice();
    const norm = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ё/g, 'е').replace(/[^\p{L}\p{N}]+/gu, '');
    for (const p of b) {
      const n = norm(p.name);
      const dup = out.find(x => haversineKm(x.lat, x.lon, p.lat, p.lon) < 0.08 &&
        (norm(x.name) === n || norm(x.name).includes(n) || n.includes(norm(x.name)) ||
          (x.cat === p.cat && matchesPlaceQuery(x, p.name) && matchesPlaceQuery(p, x.name))));
      if (dup) { // берём лучшее из обоих: описание и фото из Викигида/Википедии, часы и сайт из OSM
        ['hours', 'website', 'cuisine', 'addr', 'wikiExtract'].forEach(k => { if (!dup[k] && p[k]) dup[k] = p[k]; });
        if (p.free) dup.free = true;
        if (p.isTop) dup.isTop = true;
        if (!dup.thumb && p.thumb) dup.thumb = p.thumb;
        // Если место нашлось сразу в двух источниках (напр. Викигид + Wikidata) — повышаем приоритет
        dup.score = Math.max(dup.score, p.score) + 12;
      } else out.push(p);
    }
    out.sort((x, y) => y.score - x.score || x.distKm - y.distKm);

    // Разнообразие топа: в первых 12 позициях оставляем не больше 2 главных храмов/церквей,
    // чтобы известные музеи, мосты, парки и зоопарки шли в начале списка, а остальные церкви — ниже
    const head = [];
    const deferredChurches = [];
    const tail = [];
    let relInTop = 0;
    for (const p of out) {
      if (head.length < 12) {
        if (isReligiousPlace(p)) {
          if (relInTop < 2) {
            relInTop++;
            head.push(p);
          } else {
            deferredChurches.push(p);
          }
        } else {
          head.push(p);
        }
      } else {
        tail.push(p);
      }
    }
    return [...head, ...deferredChurches, ...tail];
  }

  async function fetchCountryFacts(qid, lang = 'ru') {
    if (!qid || !/^Q\d+$/.test(qid)) return null;
    const l = resolveLang(lang);
    const labelClause = (entity, outVar) => l === 'en'
      ? `OPTIONAL { ${entity} rdfs:label ${outVar} . FILTER(LANG(${outVar}) = "en") }`
      : `OPTIONAL { ${entity} rdfs:label ${outVar}L . FILTER(LANG(${outVar}L) = "${l}") } OPTIONAL { ${entity} rdfs:label ${outVar}E . FILTER(LANG(${outVar}E) = "en") } BIND(COALESCE(${outVar}L, ${outVar}E) AS ${outVar})`;
    const factsQ = `
      SELECT
        (GROUP_CONCAT(DISTINCT ?capLabel; separator=", ") AS ?capitals)
        (SAMPLE(?pop) AS ?population)
        (SAMPLE(?area) AS ?areaKm2)
        (GROUP_CONCAT(DISTINCT ?langLabel; separator=", ") AS ?langs)
        (GROUP_CONCAT(DISTINCT ?curLabel; separator=", ") AS ?currencies)
        (GROUP_CONCAT(DISTINCT ?tzLabel; separator=", ") AS ?timezones)
        (GROUP_CONCAT(DISTINCT ?phone; separator=", ") AS ?phones)
        (GROUP_CONCAT(DISTINCT ?sideLabel; separator=", ") AS ?driveSide)
        (GROUP_CONCAT(DISTINCT ?plugLabel; separator=", ") AS ?plugs)
        (GROUP_CONCAT(DISTINCT ?volt; separator=", ") AS ?volts)
        (SAMPLE(?highLabel) AS ?highestName)
        (SAMPLE(?highElev) AS ?highestElev)
      WHERE {
        BIND(wd:${qid} AS ?c)
        OPTIONAL { ?c wdt:P36 ?cap . ${labelClause('?cap', '?capLabel')} }
        OPTIONAL { ?c wdt:P1082 ?pop . }
        OPTIONAL { ?c wdt:P2046 ?area . }
        OPTIONAL { ?c wdt:P37 ?lang . ${labelClause('?lang', '?langLabel')} }
        OPTIONAL { ?c wdt:P38 ?cur . ${labelClause('?cur', '?curLabel')} }
        OPTIONAL { ?c wdt:P421 ?tz . ?tz rdfs:label ?tzLabel . FILTER(LANG(?tzLabel) = "en") }
        OPTIONAL { ?c wdt:P474 ?phone . }
        OPTIONAL { ?c wdt:P1622 ?side . ${labelClause('?side', '?sideLabel')} }
        OPTIONAL { ?c wdt:P2853 ?plug . ?plug rdfs:label ?plugLabel . FILTER(LANG(?plugLabel) = "en") }
        OPTIONAL { ?c wdt:P2884 ?volt . }
        OPTIONAL { ?c wdt:P610 ?high . ${labelClause('?high', '?highLabel')} OPTIONAL { ?high wdt:P2044 ?highElev . } }
      }
    `.trim();
    const unescoQ = `SELECT (COUNT(DISTINCT ?h) AS ?unesco) WHERE { ?h wdt:P17 wd:${qid} ; wdt:P1435 wd:Q9259 . }`;
    const headers = { Accept: 'application/sparql-results+json' };
    const [fRes, uRes] = await Promise.all([
      fetchJSON('https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(factsQ), { headers }, 9000).catch(() => null),
      fetchJSON('https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(unescoQ), { headers }, 9000).catch(() => null)
    ]);
    const b = fRes?.results?.bindings?.[0];
    if (!b) return null;
    const popNum = Number(b.population?.value);
    const areaNum = Number(b.areaKm2?.value);
    const elevNum = Number(b.highestElev?.value);
    const unescoNum = Number(uRes?.results?.bindings?.[0]?.unesco?.value);
    const tzList = (b.timezones?.value || '').split(',').map(s => s.trim()).filter(s => /^UTC/i.test(s));
    const plugTypes = parsePlugTypes(b.plugs?.value || '');
    const voltList = [...new Set((b.volts?.value || '').split(',').map(s => s.trim()).filter(Boolean))];
    const locale = window.STModuleUI?.locale() || (l === 'ru' ? 'ru-RU' : l);
    return {
      capital: b.capitals?.value || '',
      population: Number.isFinite(popNum) && popNum > 0 ? popNum.toLocaleString(locale) : '',
      area: Number.isFinite(areaNum) && areaNum > 0 ? `${Math.round(areaNum).toLocaleString(locale)} ${l === 'ru' ? 'км²' : 'km²'}` : '',
      langs: b.langs?.value || '',
      currencies: b.currencies?.value || '',
      timezones: tzList.length ? [...new Set(tzList)].slice(0, 3).join(', ') : (b.timezones?.value || '').split(',').slice(0, 2).join(', '),
      phone: b.phones?.value || '',
      driveSide: b.driveSide?.value || '',
      plugTypes,
      plugsRaw: b.plugs?.value || '',
      volts: voltList.length ? `${voltList.join(' / ')} ${l === 'ru' ? 'В' : 'V'}` : '',
      highest: b.highestName?.value ? `${b.highestName.value}${Number.isFinite(elevNum) && elevNum > 0 ? ` (${Math.round(elevNum).toLocaleString(locale)} ${l === 'ru' ? 'м' : 'm'})` : ''}` : '',
      unesco: Number.isFinite(unescoNum) && unescoNum > 0 ? String(unescoNum) : ''
    };
  }

  async function fetchWikiSummary(title, lang) {
    const l = resolveLang(lang);
    const load = async wikiLang => {
      const s = await fetchJSON(`https://${encodeURIComponent(wikiLang)}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`, null, 8000).catch(() => null);
      if (s && s.extract && s.type !== 'disambiguation') {
        return {
          title: s.title,
          extract: s.extract,
          url: safeUrl(s.content_urls?.mobile?.page || s.content_urls?.desktop?.page || wikiUrlFromTag(`${wikiLang}:${s.title || title}`, wikiLang))
        };
      }
      return null;
    };
    const primary = await load(l);
    if (primary || l === 'en') return primary;
    return load('en');
  }

  async function fetchCityData(city, expectedDestination = '', lang = 'ru') {
    const l = resolveLang(lang);
    const key = cityCacheKey(l, city);
    const matchesTrip = data => !expectedDestination ||
      (/^(city|town|village|municipality|hamlet|suburb|quarter|borough|neighbourhood|locality)$/.test(data.geoType || '') &&
        (data.geoFullName || '').toLocaleLowerCase().includes(expectedDestination.toLocaleLowerCase()));
    const notFound = () => new Error(`Место «${city}» не найдено`);
    if (cityCache.has(key)) {
      const cached = cityCache.get(key);
      if (!expectedDestination || cached.geoType) {
        if (!matchesTrip(cached)) throw notFound();
        return cached;
      }
    }
    const saved = lsRead(key);
    if (saved && (!expectedDestination || saved.geoType)) {
      if (!matchesTrip(saved)) throw notFound();
      cityCache.set(key, saved); return saved;
    }

    let nomJson;
    try {
      nomJson = await fetchJSON(`https://nominatim.openstreetmap.org/search?format=json&limit=1&extratags=1&accept-language=${encodeURIComponent(l)}&q=${encodeURIComponent(city)}`, null, 10000);
    } catch (_) { throw new Error('Нет связи с сервисом поиска. Проверьте интернет и попробуйте ещё раз'); }
    if (!nomJson.length) throw notFound();

    const geo = nomJson[0];
    const geoType = geo.addresstype || geo.type || '';
    const geoFullName = geo.display_name || '';
    if (!matchesTrip({ geoType, geoFullName })) throw notFound();
    const lat = Number(geo.lat), lon = Number(geo.lon);
    const searchBounds = (geo.boundingbox || []).map(Number);
    const cityShort = geo.display_name.split(',')[0].trim();
    const wikiP = fetchWikiSummary(cityShort, l);

    // Если в поездке указана только страна — показываем факты о стране вместо поиска мест
    if (geo.addresstype === 'country' || geo.type === 'country') {
      const qid = geo.extratags?.wikidata || '';
      const [wiki, facts] = await Promise.all([wikiP, fetchCountryFacts(qid, l)]);
      const result = {
        isCountry: true,
        lang: l,
        city,
        displayName: cityShort,
        geoType, geoFullName,
        lat, lon, searchBounds,
        wiki,
        facts,
        places: []
      };
      cityCache.set(key, result);
      lsWrite(key, result);
      return result;
    }

    const wvP = wikivoyagePlaces(city, cityShort, lat, lon, l).catch(() => []);
    const wpP = wikiPlaces(lat, lon, city, cityShort, l).catch(() => ({ places: [], usedFallback: false }));
    const ovFull = overpassPlaces(lat, lon, cityShort, 30000, l);
    // Викигид (~0.6с) + отфильтрованный белый список Википедии (~1.5с): быстро и без 502 от Wikidata SPARQL
    const curatedP = Promise.all([wvP, wpP]).then(([wv, wp]) => ({
      places: mergePlaces(wv, wp.places || []),
      usedLangFallback: Boolean(wp.usedFallback)
    }));
    const ovQuick = curatedP.then(cur => Promise.race([ovFull, new Promise(res => setTimeout(() => res(null), cur.places.length >= 12 ? 2500 : 7000))])).catch(() => null);

    const [wiki, curated, ov] = await Promise.all([wikiP, curatedP, ovQuick]);
    const places = mergePlaces(curated.places, ov || []);
    if (!places.length) throw new Error('Не удалось загрузить места: сервисы карт перегружены. Попробуйте ещё раз через минуту');

    const usedLangFallback = Boolean(curated.usedLangFallback);
    const result = {
      isCountry: false,
      lang: l,
      usedLangFallback,
      city,
      displayName: (geo.display_name || city).split(',').slice(0, 2).join(', '),
      geoType, geoFullName,
      lat, lon, searchBounds,
      wiki,
      places,
      osmPending: !ov
    };
    cityCache.set(key, result);
    // Не кэшируем на 7 дней результат из английского fallback, чтобы при следующем открытии повторился запрос на языке приложения.
    if (ov && !usedLangFallback) lsWrite(key, result);
    // OSM ответил позже — дополним места и обновим кэш
    if (!ov) {
      result.ovPromise = ovFull.then(list => {
        result.osmPending = false;
        if (list && list.length) result.places = mergePlaces(result.places, list);
        if (!usedLangFallback) lsWrite(key, Object.assign({}, result, { ovPromise: undefined, osmPending: false }));
        return true;
      }).catch(() => {
        result.osmPending = false;
        if (!usedLangFallback) lsWrite(key, Object.assign({}, result, { ovPromise: undefined, osmPending: false }));
        return false;
      });
    }
    return result;
  }

  async function enrichPlaceWiki(place, lang = 'ru') {
    const l = resolveLang(lang);
    const cacheId = `${l}:${place.id}`;
    if (wikiCache.has(cacheId)) return wikiCache.get(cacheId);
    let info = null;
    try {
      let origLang = '';
      let origTitle = '';

      if (place.wikiTag) {
        const idx = place.wikiTag.indexOf(':');
        if (idx > 0) {
          origLang = place.wikiTag.slice(0, idx);
          origTitle = place.wikiTag.slice(idx + 1);
        } else {
          origLang = l;
          origTitle = place.wikiTag;
        }
      }

      const tryEdition = async targetLang => {
        let title = origLang === targetLang ? origTitle : '';

        if (!title && origLang && origTitle) {
          const llUrl = `https://${encodeURIComponent(origLang)}.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(origTitle)}&prop=langlinks&lllang=${encodeURIComponent(targetLang)}&format=json&origin=*`;
          const llRes = await fetch(llUrl).then(r => (r.ok ? r.json() : null));
          const pages = llRes?.query?.pages ? Object.values(llRes.query.pages) : [];
          title = pages[0]?.langlinks?.[0]?.['*'] || '';
        }

        if (title) {
          const sUrl = `https://${encodeURIComponent(targetLang)}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`;
          const sRes = await fetch(sUrl).then(r => (r.ok ? r.json() : null));
          if (sRes && sRes.extract && sRes.type !== 'disambiguation') {
            return {
              extract: sRes.extract,
              thumb: sRes.thumbnail?.source || '',
              wikiUrl: safeUrl(sRes.content_urls?.mobile?.page || sRes.content_urls?.desktop?.page || wikiUrlFromTag(`${targetLang}:${title}`, targetLang))
            };
          }
        }

        // Если по точному названию статьи нет или это страница значений — ищем реальную статью рядом по координатам
        const gUrl = `https://${encodeURIComponent(targetLang)}.wikipedia.org/w/api.php?action=query&list=geosearch&gscoord=${place.lat}|${place.lon}&gsradius=250&gslimit=3&format=json&origin=*`;
        const gRes = await fetch(gUrl).then(r => (r.ok ? r.json() : null));
        const candidates = gRes?.query?.geosearch || [];
        const matched = candidates.find(g => g.title && matchesPlaceQuery({ name: g.title }, place.name)) || candidates[0];
        const geoTitle = matched?.title || '';
        if (geoTitle && geoTitle !== title) {
          const sUrl2 = `https://${encodeURIComponent(targetLang)}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(geoTitle)}`;
          const sRes2 = await fetch(sUrl2).then(r => (r.ok ? r.json() : null));
          if (sRes2 && sRes2.extract && sRes2.type !== 'disambiguation') {
            return {
              extract: sRes2.extract,
              thumb: sRes2.thumbnail?.source || '',
              wikiUrl: safeUrl(sRes2.content_urls?.mobile?.page || sRes2.content_urls?.desktop?.page || wikiUrlFromTag(`${targetLang}:${geoTitle}`, targetLang))
            };
          }
        }
        return null;
      };

      info = await tryEdition(l);
      if (!info && l !== 'en') info = await tryEdition('en');

      if (!info && origLang && origTitle) {
        const oUrl = `https://${encodeURIComponent(origLang)}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(origTitle)}`;
        const oRes = await fetch(oUrl).then(r => (r.ok ? r.json() : null));
        if (oRes?.thumbnail?.source || oRes?.content_urls) {
          info = {
            extract: '',
            thumb: oRes?.thumbnail?.source || '',
            wikiUrl: safeUrl(oRes?.content_urls?.mobile?.page || oRes?.content_urls?.desktop?.page || wikiUrlFromTag(place.wikiTag, origLang))
          };
        }
      }
    } catch (_) { /* игнорируем ошибки Wikipedia */ }
    wikiCache.set(cacheId, info);
    return info;
  }

  STHub.registerService(ID, ctx => {
    const lang = resolveLang(ctx.lang);
    const savedCity = ctx.store.get('lastCity', '').trim();
    const tripName = (ctx.trip?.name || '').trim();
    const tripDest = (ctx.trip?.dest || '').trim();
    // В текущей поездке название может быть городом, а место — страной.
    // Уточняем город страной и не даём прошлому поиску заслонить место поездки.
    const tripPlace = tripName && tripDest && tripName.toLocaleLowerCase() !== tripDest.toLocaleLowerCase()
      ? `${tripName}, ${tripDest}` : tripName || tripDest;
    const initialCity = tripPlace || savedCity;
    const fallbackCity = tripPlace && tripDest && tripPlace !== tripDest ? tripDest : savedCity;

    const state = {
      tab: 'explore', // 'explore' | 'plan'
      city: initialCity,
      filter: 'all',
      query: '',
      searchPending: false,
      limit: 20,
      loading: false,
      osmLoading: false,
      foodLoading: false,
      error: '',
      data: null,
      selectedId: null,
      map: null,
      markersLayer: null,
      markersById: new Map(),
      alive: true
    };

    const getSaved = () => ctx.store.get('saved', []);
    const setSaved = list => ctx.store.set('saved', list);
    const searchAttempts = new Set();
    let searchTimer = null;

    function destroyMap() {
      if (state.map) {
        try { state.map.remove(); } catch (_) {}
        state.map = null;
        state.markersLayer = null;
        state.markersById.clear();
      }
    }

    function filteredPlaces() {
      const all = state.data?.places || [];
      const q = state.query.trim();
      const topIds = new Set(all.filter(p => p.isTop).map(p => p.id));
      if (topIds.size < 15) {
        for (const p of all) {
          if (topIds.size >= 20) break;
          if (p.cat !== 'food') topIds.add(p.id);
        }
      }
      return all.filter(p => {
        const okCat = state.filter === 'all' ? true
          : state.filter === 'free' ? p.free
          : state.filter === 'sights' ? topIds.has(p.id)
          : p.cat === state.filter;
        const okQ = !q || matchesPlaceQuery(p, q);
        return okCat && okQ;
      });
    }

    async function searchBeyondLoaded(screen, body, query, data) {
      const key = data.city + '|' + query.toLowerCase();
      if (searchAttempts.has(key)) return;
      searchAttempts.add(key);
      state.searchPending = true;
      const box = body.querySelector('#st-guide-list');
      if (box && !filteredPlaces().length) box.innerHTML = '<div class="st-empty"><i data-lucide="loader-circle"></i><div>Ищу место в городе…</div></div>';
      try {
        let found = await photonSearchPlaces(query, data, lang).catch(() => []);
        if (!found.length) {
          const results = await Promise.allSettled([wikiSearchPlaces(query, data, lang), osmSearchPlaces(query, data, lang)]);
          found = results.flatMap(r => r.status === 'fulfilled' ? r.value : []);
          if (results.every(r => r.status === 'rejected')) throw new Error('place search failed');
        }
        if (state.alive && state.data === data && found.length) data.places = mergePlaces(data.places, found);
      } catch (_) {
        searchAttempts.delete(key); // после ошибки сети разрешаем повторный поиск
      }
      if (state.alive && state.data === data && state.query.trim() === query) {
        state.searchPending = false;
        const input = body.querySelector('#st-guide-q');
        const focused = document.activeElement === input;
        const cursor = focused ? input.selectionStart : null;
        screen.refresh();
        if (focused) {
          const next = body.querySelector('#st-guide-q');
          next?.focus();
          if (cursor != null) next?.setSelectionRange(cursor, cursor);
        }
      }
    }

    async function loadFoodPlaces(screen) {
      const data = state.data;
      if (!data || data.isCountry || data.foodLoaded || state.foodLoading) return;
      state.foodLoading = true;
      screen.refresh();
      try {
        let found = await photonFoodPlaces(data, lang).catch(() => []);
        if (found.length < 5) {
          const osmFood = await overpassFoodPlaces(data, lang).catch(() => []);
          if (osmFood.length) found = mergePlaces(found, osmFood);
        }
        if (!state.alive || state.data !== data) return;
        if (found.length) {
          data.places = mergePlaces(data.places, found);
          data.foodLoaded = true;
          if (!data.usedLangFallback) lsWrite(cityCacheKey(lang, data.city), data);
        }
      } catch (_) {
        // При сетевой ошибке можно повторить загрузку, вновь выбрав фильтр.
      } finally {
        if (state.alive && state.data === data) {
          state.foodLoading = false;
          screen.refresh();
        }
      }
    }

    function toggleSave(place) {
      const list = getSaved();
      const idx = list.findIndex(x => x.id === place.id);
      let added = false;
      if (idx >= 0) {
        list.splice(idx, 1);
        ctx.toast('Удалено из плана');
      } else {
        list.push({
          id: place.id,
          name: place.name,
          city: place.city || state.city,
          cat: place.cat,
          typeLabel: place.typeLabel,
          addr: place.addr || '',
          hours: place.hours || '',
          website: safeUrl(place.website),
          cuisine: place.cuisine || '',
          free: Boolean(place.free),
          lat: place.lat,
          lon: place.lon,
          thumb: place.thumb || '',
          wikiExtract: place.wikiExtract || '',
          wikiUrl: safeUrl(place.wikiUrl || wikiUrlFromTag(place.wikiTag, lang)),
          visited: false
        });
        added = true;
        ctx.toast('Добавлено в план');
      }
      setSaved(list);
      return added;
    }

    function toggleVisited(id) {
      setSaved(getSaved().map(x => (x.id === id ? { ...x, visited: !x.visited } : x)));
    }

    function placeCardHtml(p, savedList, isPlanTab) {
      const savedItem = savedList.find(x => x.id === p.id);
      const isSaved = Boolean(savedItem);
      const isVisited = Boolean(savedItem?.visited);
      const gMap = googleMapsUrl(p, p.city || state.city);
      const web = safeUrl(p.website);
      const wikiLink = safeUrl(p.wikiUrl || (p.id && String(p.id).startsWith('wiki-') ? wikiUrlFromTag(p.wikiTag, lang) : ''));
      const distText = p.distKm != null ? `${formatDist(p.distKm)} ${window.STModuleUI ? STModuleUI.translate('от центра') : 'от центра'}` : '';
      const snip = wikiSnippet(p.wikiExtract, 280);

      return `
        <div class="st-card st-guide-place${isPlanTab && isVisited ? ' st-guide-done' : ''}${!isPlanTab && state.selectedId === p.id ? ' highlight' : ''}" data-place-id="${esc(p.id)}">
          <div class="st-guide-place-hd">
            ${p.thumb
              ? `<img class="st-guide-thumb" src="${esc(p.thumb)}" alt="${esc(p.name)}">`
              : `<div class="st-guide-thumb-ph"><i data-lucide="map-pin"></i></div>`}
            <div style="flex:1;min-width:0">
              <div class="st-card-title">${esc(p.name)}</div>
              <div class="st-guide-badges">
                <span class="st-guide-badge">${esc(ui(p.typeLabel))}</span>
                ${p.free ? `<span class="st-guide-badge free">${esc(ui('Бесплатно'))}</span>` : ''}
                ${distText ? `<span class="st-guide-badge dist">${esc(distText)}</span>` : ''}
              </div>
            </div>
          </div>
          ${p.wikiExtract
            ? `<div class="st-muted" data-wiki-txt>${esc(snip.short)}${snip.truncated ? `<button class="st-guide-more-txt" type="button" data-wiki-expand="${esc(p.id)}">Читать полностью</button>` : ''}</div>`
            : '<div class="st-muted" data-wiki-txt style="display:none"></div>'}
          <div class="st-guide-meta">
            <div class="st-guide-meta-row"><i data-lucide="clock"></i><span data-hours-txt>${p.hours
              ? esc(formatOpeningHours(p.hours, lang))
              : (isOpen247(p)
                ? 'Круглосуточно (открытое пространство)'
                : `<a class="st-guide-hours-link" href="${gMap}" target="_blank" rel="noopener noreferrer">Часы работы → в Google Картах</a>`)}</span></div>
            ${p.addr ? `<div class="st-guide-meta-row"><i data-lucide="map-pin"></i><span>${esc(p.addr)}</span></div>` : ''}
            ${p.cuisine ? `<div class="st-guide-meta-row"><i data-lucide="utensils"></i><span>${esc(p.cuisine)}</span></div>` : ''}
          </div>
          <div class="st-guide-actions">
            ${isPlanTab
              ? `<button class="st-btn ${isVisited ? 'st-btn-g' : ''}" type="button" data-guide-visit="${esc(p.id)}">
                   <i data-lucide="${isVisited ? 'rotate-ccw' : 'check'}"></i>${isVisited ? 'Не посещено' : 'Посещено'}
                 </button>`
              : `<button class="st-btn st-btn-g" type="button" data-guide-focus="${esc(p.id)}">
                   <i data-lucide="locate-fixed"></i>На карте
                 </button>`}
            <button class="st-btn ${isSaved || isPlanTab ? 'st-btn-g' : ''}" type="button" data-guide-save="${esc(p.id)}">
              ${isPlanTab
                ? '<i data-lucide="trash-2"></i>Удалить'
                : `<i data-lucide="${isSaved ? 'bookmark-check' : 'bookmark'}"></i>${isSaved ? 'В плане' : 'В план'}`}
            </button>
            <a class="st-btn st-btn-g" href="${gMap}" target="_blank" rel="noopener noreferrer">
              <i data-lucide="map-pinned"></i>Карты
            </a>
            ${wikiLink ? `<a class="st-btn st-btn-g" data-wiki-link href="${esc(wikiLink)}" target="_blank" rel="noopener noreferrer"><i data-lucide="book-open"></i>Википедия</a>` : ''}
            ${web ? `<a class="st-btn st-btn-g" href="${esc(web)}" target="_blank" rel="noopener noreferrer"><i data-lucide="globe"></i>Сайт</a>` : ''}
          </div>
        </div>
      `;
    }

    async function loadCity(cityName, screen, fallback = '', expectedDestination = '') {
      const clean = cityName.trim();
      if (!clean) return;
      state.city = clean;
      state.loading = true;
      state.error = '';
      state.limit = 20;
      state.selectedId = null;
      state.searchPending = false;
      clearTimeout(searchTimer);
      destroyMap();
      screen.refresh();

      try {
        const data = await fetchCityData(clean, expectedDestination, lang);
        if (!state.alive) return;
        state.data = data;
        state.loading = false;
        state.osmLoading = Boolean(data.osmPending);
        ctx.store.set('lastCity', clean);
        screen.refresh();
        if (data.ovPromise && typeof data.ovPromise.then === 'function') {
          data.ovPromise.then(() => {
            if (!state.alive || state.data !== data) return;
            state.osmLoading = false;
            if (state.tab === 'explore') screen.refresh();
          });
        }
      } catch (err) {
        if (!state.alive) return;
        if (fallback && fallback !== clean && /^Место «/.test(err?.message || '')) {
          return loadCity(fallback, screen);
        }
        state.loading = false;
        state.osmLoading = false;
        state.error = err?.message || 'Ошибка загрузки города';
        screen.refresh();
      }
    }

    function detectByGeolocation(screen, silent, onFail) {
      const fail = () => { if (typeof onFail === 'function') { const f = onFail; onFail = null; f(); } };
      if (!('geolocation' in navigator)) {
        if (!silent) ctx.toast('Геолокация недоступна');
        fail(); return;
      }
      if (!silent) {
        state.loading = true;
        state.error = '';
        screen.refresh();
      }
      navigator.geolocation.getCurrentPosition(async pos => {
        if (!state.alive) return;
        state.me = { lat: pos.coords.latitude, lon: pos.coords.longitude };
        try {
          const r = await fetchJSON(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${pos.coords.latitude}&lon=${pos.coords.longitude}&accept-language=${encodeURIComponent(lang)}`, null, 8000);
          const a = r?.address || {};
          const city = (a.city || a.town || a.village || a.municipality || a.state || '').trim();
          if (city) {
            onFail = null;
            loadCity(city, screen);
          } else {
            state.loading = false;
            if (!silent) ctx.toast('Не удалось определить город');
            screen.refresh(); fail();
          }
        } catch (_) {
          state.loading = false;
          if (!silent) ctx.toast('Не удалось определить город');
          screen.refresh(); fail();
        }
      }, () => {
        state.loading = false;
        if (!silent) {
          ctx.toast('Нет доступа к геолокации');
          screen.refresh();
        }
        fail();
      }, { timeout: 8000, maximumAge: 300000, enableHighAccuracy: false });
    }

    function enrichVisibleHours(places, body) {
      const need = places.filter(p => !p.hours && !p.hoursChecked && !isOpen247(p) && Number.isFinite(p.lat) && Number.isFinite(p.lon)).slice(0, 12);
      if (!need.length) return;
      need.forEach(p => { p.hoursChecked = true; });
      const parts = need.map(p => `nwr["opening_hours"](around:250,${p.lat.toFixed(5)},${p.lon.toFixed(5)});`).join('');
      const q = `[out:json][timeout:12];(${parts});out center tags 80;`;
      const opts = { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' }, body: 'data=' + encodeURIComponent(q) };
      Promise.any(OVERPASS.map(u => fetchJSON(u, opts, 10000))).then(ov => {
        if (!state.alive) return;
        const els = ov?.elements || [];
        for (const p of need) {
          let best = null;
          let bestD = Infinity;
          for (const el of els) {
            const tags = el.tags || {};
            if (!tags.opening_hours) continue;
            const eLat = el.lat ?? el.center?.lat, eLon = el.lon ?? el.center?.lon;
            if (eLat == null || eLon == null) continue;
            const d = haversineKm(p.lat, p.lon, Number(eLat), Number(eLon));
            if (d > 0.25) continue;
            const eName = (tags['name:' + lang] || tags.name || '').trim();
            const nameHit = eName && matchesPlaceQuery({ name: eName }, p.name);
            const rank = nameHit ? d * 0.1 : d;
            if (rank < bestD) { bestD = rank; best = tags; }
          }
          if (best?.opening_hours) {
            p.hours = best.opening_hours;
            const card = body.querySelector(`[data-place-id="${CSS.escape(p.id)}"]`);
            const elTxt = card?.querySelector('[data-hours-txt]');
            if (elTxt) elTxt.textContent = formatOpeningHours(p.hours, lang);
          }
        }
      }).catch(() => {});
    }

    function enrichVisibleCards(places, body) {
      enrichVisibleHours(places, body);
      const toLoad = places.filter(p => !p.wikiChecked).slice(0, 12);
      if (!toLoad.length) return;
      toLoad.forEach(p => {
        p.wikiChecked = true;
        enrichPlaceWiki(p, lang).then(w => {
          if (!state.alive || !w) return;
          p.wikiExtract = w.extract || '';
          p.thumb = w.thumb || p.thumb || '';
          if (w.wikiUrl) p.wikiUrl = w.wikiUrl;
          const card = body.querySelector(`[data-place-id="${CSS.escape(p.id)}"]`);
          if (!card) return;
          if (p.thumb) {
            const ph = card.querySelector('.st-guide-thumb-ph');
            if (ph) {
              const img = document.createElement('img');
              img.className = 'st-guide-thumb';
              img.src = p.thumb;
              img.alt = p.name;
              ph.replaceWith(img);
            }
          }
          if (p.wikiExtract) {
            const txt = card.querySelector('[data-wiki-txt]');
            if (txt) {
              const snip = wikiSnippet(p.wikiExtract, 280);
              txt.style.display = '';
              txt.innerHTML = `${esc(snip.short)}${snip.truncated ? `<button class="st-guide-more-txt" type="button" data-wiki-expand="${esc(p.id)}">Читать полностью</button>` : ''}`;
              txt.querySelector('[data-wiki-expand]')?.addEventListener('click', () => {
                const expanded = txt.dataset.expanded === '1';
                txt.dataset.expanded = expanded ? '0' : '1';
                txt.firstChild.textContent = expanded ? snip.short : snip.full;
                const b = txt.querySelector('[data-wiki-expand]');
                if (b) b.textContent = expanded ? 'Читать полностью' : 'Свернуть';
              });
            }
          }
          if (p.wikiUrl && !card.querySelector('[data-wiki-link]')) {
            const actions = card.querySelector('.st-guide-actions');
            if (actions) {
              const a = document.createElement('a');
              a.className = 'st-btn st-btn-g';
              a.setAttribute('data-wiki-link', '');
              a.href = p.wikiUrl;
              a.target = '_blank';
              a.rel = 'noopener noreferrer';
              a.innerHTML = '<i data-lucide="book-open"></i>Википедия';
              actions.appendChild(a);
              if (typeof initializeIcons === 'function') initializeIcons(a);
            }
          }
        });
      });
    }

    function updateMapMarkers(body, screen) {
      if (!state.map || !state.markersLayer || !window.L) return;
      const L = window.L;
      state.markersLayer.clearLayers();
      state.markersById.clear();

      const savedIds = new Set(getSaved().map(x => x.id));
      const list = filteredPlaces().slice(0, 60);

      list.forEach(p => {
        const isSaved = savedIds.has(p.id);
        const marker = L.circleMarker([p.lat, p.lon], {
          radius: state.selectedId === p.id ? 9 : 7,
          color: '#ffffff',
          weight: 2,
          fillColor: isSaved ? '#16a34a' : '#5B4BEA',
          fillOpacity: 0.95
        });

        const wrap = document.createElement('div');
        const title = document.createElement('strong');
        title.textContent = p.name;
        const sub = document.createElement('div');
        sub.style.cssText = 'color:#666;font-size:12px;margin-top:2px';
        sub.textContent = ui(p.typeLabel) + (p.free ? ' • ' + ui('Бесплатно') : '');
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'st-guide-pop-btn' + (isSaved ? ' saved' : '');
        btn.textContent = isSaved ? '✓ В плане (убрать)' : '+ В план';
        btn.addEventListener('click', () => {
          const added = toggleSave(p);
          btn.className = 'st-guide-pop-btn' + (added ? ' saved' : '');
          btn.textContent = added ? '✓ В плане (убрать)' : '+ В план';
          marker.setStyle({ fillColor: added ? '#16a34a' : '#5B4BEA' });
          updatePlanTabCount(body);
          updateCardSaveBtn(body, p.id, added);
        });
        wrap.append(title, sub, btn);
        marker.bindPopup(wrap);

        marker.on('click', () => {
          state.selectedId = p.id;
          body.querySelectorAll('.st-guide-place.highlight').forEach(el => el.classList.remove('highlight'));
          const card = body.querySelector(`[data-place-id="${CSS.escape(p.id)}"]`);
          if (card) card.classList.add('highlight');
        });

        marker.addTo(state.markersLayer);
        state.markersById.set(p.id, marker);
      });

      // «Вы здесь» — синяя точка; если вы в этом городе, карта открывается на вашем месте
      if (state.me) {
        L.circleMarker([state.me.lat, state.me.lon], { radius: 9, color: '#fff', weight: 3, fillColor: '#2563EB', fillOpacity: 1 }).addTo(state.markersLayer).bindTooltip(ui('Вы здесь'));
      }
      const meNear = state.me && state.data && Math.abs(state.me.lat - state.data.lat) < 0.35 && Math.abs(state.me.lon - state.data.lon) < 0.5;
      if (meNear) {
        state.map.setView([state.me.lat, state.me.lon], 15);
      } else if (list.length > 0 && state.markersById.size > 0) {
        const bounds = L.latLngBounds(list.map(p => [p.lat, p.lon]));
        state.map.fitBounds(bounds, { padding: [24, 24], maxZoom: 14 });
      } else if (state.data) {
        state.map.setView([state.data.lat, state.data.lon], 13);
      }

      const info = body.querySelector('#st-guide-map-info');
      if (info) info.textContent = `На карте: ${list.length} мест`;
    }

    function initMap(body, screen) {
      const el = body.querySelector('#st-guide-map');
      if (!el || !state.data) return;
      destroyMap();
      loadLeaflet().then(L => {
        if (!state.alive || !document.body.contains(el)) return;
        const map = L.map(el, { zoomControl: true }).setView([state.data.lat, state.data.lon], 13);
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          attribution: '© OpenStreetMap',
          maxZoom: 19
        }).addTo(map);
        state.map = map;
        state.markersLayer = L.layerGroup().addTo(map);
        updateMapMarkers(body, screen);
        setTimeout(() => { try { map.invalidateSize(); } catch (_) {} }, 80);
      }).catch(() => {
        const info = body.querySelector('#st-guide-map-info');
        if (info) info.textContent = 'Карта недоступна (проверьте интернет)';
      });
    }

    function updatePlanTabCount(body) {
      const tabBtn = body.querySelector('[data-guide-tab="plan"]');
      if (tabBtn) {
        const count = getSaved().length;
        tabBtn.innerHTML = `<i data-lucide="bookmark"></i>${esc(ui('Мой план'))} (${count})`;
        if (typeof initializeIcons === 'function') initializeIcons(tabBtn);
      }
    }

    function updateCardSaveBtn(body, placeId, isSaved) {
      const btn = body.querySelector(`[data-guide-save="${CSS.escape(placeId)}"]`);
      if (!btn) return;
      btn.className = `st-btn ${isSaved ? 'st-btn-g' : ''}`;
      btn.innerHTML = `<i data-lucide="${isSaved ? 'bookmark-check' : 'bookmark'}"></i>${isSaved ? 'В плане' : 'В план'}`;
      if (typeof initializeIcons === 'function') initializeIcons(btn);
    }

    function bindListEvents(container, body, screen) {
      container.querySelectorAll('[data-guide-save]').forEach(btn => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.guideSave;
          const place = (state.data?.places || []).find(x => x.id === id) || getSaved().find(x => x.id === id);
          if (!place) return;
          const added = toggleSave(place);
          if (state.tab === 'plan') {
            screen.refresh();
          } else {
            updateCardSaveBtn(body, id, added);
            updatePlanTabCount(body);
            const marker = state.markersById.get(id);
            if (marker) marker.setStyle({ fillColor: added ? '#16a34a' : '#5B4BEA' });
          }
        });
      });

      container.querySelectorAll('[data-guide-focus]').forEach(btn => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.guideFocus;
          state.selectedId = id;
          const marker = state.markersById.get(id);
          if (marker && state.map) {
            const mapEl = body.querySelector('#st-guide-map');
            if (mapEl) mapEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
            state.map.setView(marker.getLatLng(), Math.max(state.map.getZoom(), 15), { animate: true });
            marker.openPopup();
          }
          body.querySelectorAll('.st-guide-place.highlight').forEach(el => el.classList.remove('highlight'));
          body.querySelector(`[data-place-id="${CSS.escape(id)}"]`)?.classList.add('highlight');
        });
      });

      container.querySelectorAll('[data-guide-visit]').forEach(btn => {
        btn.addEventListener('click', () => {
          toggleVisited(btn.dataset.guideVisit);
          screen.refresh();
        });
      });

      container.querySelectorAll('[data-wiki-expand]').forEach(btn => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.wikiExpand;
          const txt = btn.closest('[data-wiki-txt]');
          const place = (state.data?.places || []).find(x => x.id === id) || getSaved().find(x => x.id === id);
          if (!txt || !place?.wikiExtract) return;
          const snip = wikiSnippet(place.wikiExtract, 280);
          const expanded = txt.dataset.expanded === '1';
          txt.dataset.expanded = expanded ? '0' : '1';
          txt.firstChild.textContent = expanded ? snip.short : snip.full;
          btn.textContent = expanded ? 'Читать полностью' : 'Свернуть';
        });
      });
    }

    const screenApi = ctx.openScreen({
      title: ctx.title,
      action: {
        icon: 'rotate-ccw',
        label: 'Сбросить',
        onClick: screen => {
          state.tab = 'explore';
          state.data = null;
          state.city = '';
          state.query = '';
          state.filter = 'all';
          state.error = '';
          state.osmLoading = false;
          ctx.store.set('lastCity', '');
          destroyMap();
          screen.refresh();
        }
      },
      render(body, screen) {
        const saved = getSaved();
        const tabsHtml = `
          <div class="st-guide-tabs">
            <button class="st-guide-chip${state.tab === 'explore' ? ' on' : ''}" type="button" data-guide-tab="explore">
              <i data-lucide="map"></i>${esc(ui('Поиск и карта'))}
            </button>
            <button class="st-guide-chip${state.tab === 'plan' ? ' on' : ''}" type="button" data-guide-tab="plan">
              <i data-lucide="bookmark"></i>${esc(ui('Мой план'))} (${saved.length})
            </button>
          </div>
        `;

        if (state.tab === 'plan') {
          destroyMap();
          const visitedCount = saved.filter(x => x.visited).length;
          const pct = saved.length ? Math.round((visitedCount / saved.length) * 100) : 0;
          const headerCard = saved.length ? `
            <div class="st-card">
              <div class="st-guide-city-hd">
                <div>
                  <div class="st-card-title">Прогресс плана</div>
                  <div class="st-muted">Посещено ${visitedCount} из ${saved.length} мест</div>
                </div>
                <button class="st-btn st-btn-g" type="button" id="st-guide-clear-plan" style="min-height:32px;padding:0 10px;font-size:.76rem;border-radius:10px">
                  <i data-lucide="trash-2"></i>Очистить
                </button>
              </div>
              <div class="st-guide-progress"><div style="width:${pct}%"></div></div>
            </div>
            <div class="st-guide-route-hint">
              <i data-lucide="route"></i>
              <div>Эти места уже доступны в модуле <strong>«Маршрут»</strong> — откройте его на главной, чтобы выстроить путь на карте.</div>
            </div>
          ` : '';
          const listHtml = saved.length
            ? saved.map(p => placeCardHtml(p, saved, true)).join('')
            : '<div class="st-empty"><i data-lucide="bookmark"></i><div>План пока пуст. Отметьте места на карте или в списке, чтобы потом построить маршрут.</div></div>';
          body.innerHTML = tabsHtml + headerCard + listHtml;
          bindListEvents(body, body, screen);
          body.querySelector('#st-guide-clear-plan')?.addEventListener('click', () => {
            setSaved([]);
            ctx.toast('План очищен');
            screen.refresh();
          });

        } else {
          const searchBarHtml = `
            <form class="st-guide-search" id="st-guide-city-form">
              <input class="st-input" id="st-guide-city-inp" value="${esc(state.city)}" placeholder="Город, например: Дюссельдорф или Аликанте">
              <button class="st-btn st-btn-g" type="button" id="st-guide-geo" aria-label="Моё местоположение" title="Определить по геолокации"><i data-lucide="locate-fixed"></i></button>
              <button class="st-btn" type="submit"><i data-lucide="search"></i>Найти</button>
            </form>
          `;

          if (state.loading) {
            body.innerHTML = tabsHtml + searchBarHtml + '<div class="st-empty"><i data-lucide="loader-circle"></i><div>Загружаю данные…</div></div>';
          } else if (state.error) {
            body.innerHTML = tabsHtml + searchBarHtml + `<div class="st-empty"><i data-lucide="alert-circle"></i><div>${esc(state.error)}</div></div>`;
          } else if (!state.data) {
            body.innerHTML = tabsHtml + searchBarHtml + '<div class="st-empty"><i data-lucide="compass"></i><div>Введите город или нажмите на иконку геолокации, чтобы увидеть места на карте.</div></div>';
          } else if (state.data.isCountry) {
            destroyMap();
            const f = state.data.facts || {};
            const factItems = [
              f.capital && { icon: 'landmark', label: 'Столица', val: f.capital },
              f.population && { icon: 'users', label: 'Население', val: f.population },
              f.area && { icon: 'maximize-2', label: 'Площадь', val: f.area },
              f.langs && { icon: 'languages', label: 'Официальный язык', val: f.langs },
              f.currencies && { icon: 'coins', label: 'Валюта', val: f.currencies },
              f.timezones && { icon: 'clock', label: 'Часовой пояс', val: f.timezones },
              f.phone && { icon: 'phone', label: 'Телефонный код', val: f.phone },
              f.driveSide && { icon: 'car', label: 'Движение', val: f.driveSide },
              f.highest && { icon: 'mountain', label: 'Высшая точка', val: f.highest },
              f.unesco && { icon: 'award', label: 'Объектов ЮНЕСКО', val: f.unesco }
            ].filter(Boolean);

            const plugTypes = f.plugTypes || [];
            const plugLabel = plugTypes.length ? `Тип ${plugTypes.join(', ')}${f.volts ? ' · ' + f.volts : ''}` : (f.volts || '');

            body.innerHTML = `
              ${tabsHtml}
              ${searchBarHtml}
              <div class="st-card">
                <div class="st-guide-city-hd">
                  <div>
                    <div class="st-card-title">${esc(state.data.displayName)}</div>
                    <div class="st-muted">Факты о стране (Wikidata и Википедия)</div>
                  </div>
                  ${state.data.wiki?.url ? `<a class="st-btn st-btn-g" style="min-height:32px;padding:0 10px;font-size:.76rem;border-radius:10px;text-decoration:none" href="${esc(state.data.wiki.url)}" target="_blank" rel="noopener noreferrer"><i data-lucide="book-open"></i>Википедия</a>` : ''}
                </div>
                ${state.data.wiki?.extract ? (() => {
                  const cs = wikiSnippet(state.data.wiki.extract, 320);
                  return `<div class="st-guide-city-wiki" data-city-wiki>${esc(cs.short)}${cs.truncated ? '<button class="st-guide-more-txt" type="button" id="st-guide-city-more">Читать полностью</button>' : ''}</div>`;
                })() : ''}
                ${(factItems.length || plugLabel) ? `
                  <div class="st-guide-facts">
                    ${factItems.map(it => `
                      <div class="st-guide-fact">
                        <div class="st-guide-fact-l"><i data-lucide="${it.icon}"></i>${esc(it.label)}</div>
                        <div class="st-guide-fact-v">${esc(it.val)}</div>
                      </div>
                    `).join('')}
                    ${plugLabel ? `
                      <div class="st-guide-fact" style="grid-column:1 / -1">
                        <div class="st-guide-fact-l"><i data-lucide="plug"></i>Розетки и напряжение</div>
                        <div class="st-guide-fact-v">${esc(plugLabel)}</div>
                        ${plugTypes.length ? `<div class="st-guide-plugs">${plugTypes.map(t => `<span class="st-guide-plug-ico">${plugSvg(t)}<span>Тип ${esc(t)}</span></span>`).join('')}</div>` : ''}
                      </div>
                    ` : ''}
                  </div>
                ` : ''}
              </div>
              <div class="st-card">
                <div class="st-card-title" style="margin-bottom:8px">Выберите город</div>
                <div class="st-muted" style="margin-bottom:10px">В поездке указана страна — введите конкретный город, чтобы увидеть карту и достопримечательности.</div>
                <form class="st-guide-search" id="st-guide-country-city-form">
                  <input class="st-input" id="st-guide-country-city-inp" placeholder="Например: Аликанте, Барселона, Мадрид…">
                  <button class="st-btn" type="submit"><i data-lucide="arrow-right"></i>Места</button>
                </form>
              </div>
            `;
          } else {
            const list = filteredPlaces();
            const visible = list.slice(0, state.limit);
            const emptyMsg = state.searchPending
              ? '<div class="st-empty"><i data-lucide="loader-circle"></i><div>Ищу место в городе…</div></div>'
              : state.filter === 'food' && state.foodLoading
              ? '<div class="st-empty"><i data-lucide="loader-circle"></i><div>Ищу рестораны и кафе…</div></div>'
              : state.filter === 'free' && state.osmLoading
              ? '<div class="st-empty"><i data-lucide="loader-circle"></i><div>Данные о входе загружаются…</div></div>'
              : '<div class="st-empty"><i data-lucide="search-x"></i><div>Ничего не найдено по этому фильтру</div></div>';

            body.innerHTML = `
              ${tabsHtml}
              ${searchBarHtml}
              <div class="st-card">
                <div class="st-guide-city-hd">
                  <div>
                    <div class="st-card-title">${esc(state.data.displayName)}</div>
                    <div class="st-muted"><span>Найдено мест:</span> ${state.data.places.length}</div>
                  </div>
                  ${state.data.wiki?.url ? `<a class="st-btn st-btn-g" style="min-height:32px;padding:0 10px;font-size:.76rem;border-radius:10px;text-decoration:none" href="${esc(state.data.wiki.url)}" target="_blank" rel="noopener noreferrer"><i data-lucide="book-open"></i>Википедия</a>` : ''}
                </div>
                ${state.data.wiki?.extract ? (() => {
                  const cs = wikiSnippet(state.data.wiki.extract, 280);
                  return `<div class="st-guide-city-wiki" data-city-wiki>${esc(cs.short)}${cs.truncated ? '<button class="st-guide-more-txt" type="button" id="st-guide-city-more">Читать полностью</button>' : ''}</div>`;
                })() : ''}
              </div>
              <div class="st-guide-map-wrap">
                <div class="st-guide-map" id="st-guide-map"></div>
                <div class="st-guide-map-bar">
                  <span id="st-guide-map-info">Загрузка карты…</span>
                  <span>Нажмите на точку на карте</span>
                </div>
              </div>
              <div class="st-guide-filters">
                ${FILTERS.map(f => {
                  const active = state.filter === f.id;
                  const cls = active ? (f.id === 'free' ? ' free-on' : ' on') : '';
                  return `<button class="st-guide-chip${cls}" type="button" data-cat-filter="${f.id}"><i data-lucide="${f.icon}"></i><span>${esc(f.label)}</span></button>`;
                }).join('')}
              </div>
              ${state.filter === 'food' && state.foodLoading && visible.length
                ? '<div class="st-muted" style="text-align:center;font-size:.78rem">Ищу ещё рестораны и кафе…</div>' : ''}
              <input class="st-input" id="st-guide-q" value="${esc(state.query)}" placeholder="Поиск места по названию…">
              <a id="st-guide-google-search" class="st-btn st-btn-g" style="display:${state.query.trim() ? 'inline-flex' : 'none'};align-self:flex-start;text-decoration:none" href="${esc(googleMapsUrl({ name: state.query.trim() }, state.data.displayName))}" target="_blank" rel="noopener noreferrer"><i data-lucide="external-link"></i>Все результаты в Google Maps</a>
              <div id="st-guide-list" style="display:flex;flex-direction:column;gap:12px">
                ${visible.length
                  ? visible.map(p => placeCardHtml(p, saved, false)).join('')
                  : emptyMsg}
              </div>
              ${state.filter === 'free' && state.osmLoading && visible.length
                ? '<div class="st-muted" style="text-align:center;font-size:.78rem">Данные о входе из OpenStreetMap ещё догружаются…</div>'
                : ''}
              ${list.length > state.limit
                ? `<button class="st-btn st-btn-g st-btn-fw" type="button" id="st-guide-more">Показать ещё (${list.length - state.limit})</button>`
                : ''}
            `;

            initMap(body, screen);
            enrichVisibleCards(visible, body);
            bindListEvents(body, body, screen);
          }
        }

        body.querySelectorAll('[data-guide-tab]').forEach(btn => {
          btn.addEventListener('click', () => {
            state.tab = btn.dataset.guideTab;
            screen.refresh();
          });
        });

        body.querySelector('#st-guide-city-form')?.addEventListener('submit', e => {
          e.preventDefault();
          const val = body.querySelector('#st-guide-city-inp')?.value || '';
          loadCity(val, screen);
        });

        body.querySelector('#st-guide-country-city-form')?.addEventListener('submit', e => {
          e.preventDefault();
          const val = body.querySelector('#st-guide-country-city-inp')?.value || '';
          loadCity(val, screen);
        });

        body.querySelector('#st-guide-geo')?.addEventListener('click', () => {
          detectByGeolocation(screen, false);
        });

        body.querySelectorAll('[data-cat-filter]').forEach(btn => {
          btn.addEventListener('click', () => {
            state.filter = btn.dataset.catFilter;
            state.limit = 20;
            screen.refresh();
            if (state.filter === 'food') loadFoodPlaces(screen);
          });
        });

        body.querySelector('#st-guide-q')?.addEventListener('input', e => {
          clearTimeout(searchTimer);
          state.query = e.target.value;
          state.searchPending = false;
          state.limit = 20;
          const box = body.querySelector('#st-guide-list');
          if (!box || !state.data) return;
          const list = filteredPlaces();
          const visible = list.slice(0, state.limit);
          const savedNow = getSaved();
          const query = state.query.trim();
          const data = state.data;
          const googleLink = body.querySelector('#st-guide-google-search');
          if (googleLink) {
            googleLink.style.display = query ? 'inline-flex' : 'none';
            googleLink.href = googleMapsUrl({ name: query }, data.displayName);
          }
          const willSearch = query.length >= 3 && !data.isCountry &&
            !searchAttempts.has(data.city + '|' + query.toLowerCase());
          state.searchPending = willSearch;
          box.innerHTML = visible.length
            ? visible.map(p => placeCardHtml(p, savedNow, false)).join('')
            : (willSearch
              ? '<div class="st-empty"><i data-lucide="loader-circle"></i><div>Ищу место в городе…</div></div>'
              : state.filter === 'free' && state.osmLoading
              ? '<div class="st-empty"><i data-lucide="loader-circle"></i><div>Данные о входе загружаются…</div></div>'
              : '<div class="st-empty"><i data-lucide="search-x"></i><div>Ничего не найдено</div></div>');
          if (typeof initializeIcons === 'function') initializeIcons(box);
          bindListEvents(box, body, screen);
          enrichVisibleCards(visible, body);
          updateMapMarkers(body, screen);
          if (willSearch) {
            searchTimer = setTimeout(() => {
              if (state.data === data && state.query.trim() === query) searchBeyondLoaded(screen, body, query, data);
            }, 450);
          }
        });

        body.querySelector('#st-guide-more')?.addEventListener('click', () => {
          state.limit += 20;
          screen.refresh();
        });

        body.querySelector('#st-guide-city-more')?.addEventListener('click', e => {
          const box = body.querySelector('[data-city-wiki]');
          if (!box || !state.data?.wiki?.extract) return;
          const cs = wikiSnippet(state.data.wiki.extract, 280);
          const expanded = box.dataset.expanded === '1';
          box.dataset.expanded = expanded ? '0' : '1';
          box.firstChild.textContent = expanded ? cs.short : cs.full;
          e.currentTarget.textContent = expanded ? 'Читать полностью' : 'Свернуть';
        });
      }
    });

    // Сначала место текущей поездки, затем сохранённый поиск или геолокация.
    // Сначала ваше местоположение (город, где вы сейчас); нет доступа к геолокации — место поездки или прошлый поиск.
    if (!state.data) {
      state.loading = true; screenApi.refresh();
      detectByGeolocation(screenApi, true, () => {
        if (!state.alive || state.data) return;
        if (initialCity) loadCity(initialCity, screenApi, fallbackCity, tripPlace !== tripDest ? tripDest : '');
        else { state.loading = false; screenApi.refresh(); }
      });
    }
  });
})();
