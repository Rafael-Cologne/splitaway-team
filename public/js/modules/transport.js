// ============================================================
// Модуль «Транспорт» (id: 'transport')
// Ответственный: Rafael
// ------------------------------------------------------------
// Откуда → Куда → как добраться:
//   • общественный транспорт прямо в приложении — Transitous (api.transitous.org):
//     бесплатный открытый планировщик, весь мир, без ключа. Условия: некоммерческий
//     open-source проект, бережная нагрузка (~720 запросов в день на всё приложение),
//     ссылка на transitous.org/sources и © OpenStreetMap — внизу экрана;
//   • такси: сервисы, которые работают в стране маршрута (js/ride-providers.js: Uber, Bolt, FREENOW,
//     Lyft, Grab, DiDi, Cabify, inDrive, Yango, Careem, Yandex Go и местные). Uber открывается с уже
//     заданным маршрутом, остальные — приложение или сайт, адрес назначения копируется;
//   • запасной вариант — «Открыть в Google Maps» (общественный транспорт) и «Такси рядом на карте».
// Точки: моё местоположение (GPS), места из «Гида» (мой план), поиск адреса (Nominatim).
// ============================================================
(function () {
  'use strict';
  if (!window.STHub) return;

  const ID = 'transport';
  const API = 'https://api.transitous.org/api/v5/plan';
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const icons = el => { if (typeof initializeIcons === 'function') initializeIcons(el); };
  const pad = n => String(n).padStart(2, '0');
  const hm = iso => { const d = new Date(iso); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
  const dur = s => { const m = Math.max(1, Math.round(s / 60)); return m < 60 ? m + ' мин' : Math.floor(m / 60) + ' ч' + (m % 60 ? ' ' + (m % 60) + ' мин' : ''); };
  const km = m => m < 1000 ? Math.round(m / 10) * 10 + ' м' : (m / 1000).toFixed(1).replace('.', ',') + ' км';
  const plural = (n, a, b, c) => { const t = n % 10, h = n % 100; return t === 1 && h !== 11 ? a : t >= 2 && t <= 4 && (h < 12 || h > 14) ? b : c; };

  // Виды транспорта (MOTIS / Transitous)
  const MODES = {
    WALK: ['footprints', 'Пешком'], BIKE: ['bike', 'Велосипед'], CAR: ['car', 'Авто'],
    BUS: ['bus', 'Автобус'], COACH: ['bus', 'Междугородний автобус'], TRAM: ['tram-front', 'Трамвай'],
    SUBWAY: ['train-front-tunnel', 'Метро'], METRO: ['train-front-tunnel', 'Метро'],
    RAIL: ['train-front', 'Поезд'], REGIONAL_RAIL: ['train-front', 'Электричка'], REGIONAL_FAST_RAIL: ['train-front', 'Региональный экспресс'],
    HIGHSPEED_RAIL: ['train-front', 'Скоростной поезд'], LONG_DISTANCE: ['train-front', 'Поезд дальнего следования'], NIGHT_RAIL: ['train-front', 'Ночной поезд'],
    SUBURBAN: ['train-front', 'Городская электричка'], FERRY: ['ship', 'Паром'], AIRPLANE: ['plane', 'Самолёт'],
    CABLE_CAR: ['cable-car', 'Канатная дорога'], FUNICULAR: ['cable-car', 'Фуникулёр'], AERIAL_LIFT: ['cable-car', 'Подъёмник'], ODM: ['car', 'Транспорт по запросу']
  };
  const modeOf = m => MODES[m] || ['route', 'Транспорт'];
  const colorOf = l => (l.routeColor && /^[0-9a-f]{6}$/i.test(l.routeColor)) ? '#' + l.routeColor : '#6a4df4';
  const textOf = l => (l.routeTextColor && /^[0-9a-f]{6}$/i.test(l.routeTextColor)) ? '#' + l.routeTextColor : '#fff';
  const lineOf = l => l.routeShortName || l.displayName || l.tripShortName || '';

  STHub.addStyles(ID, `
    .tr-od{position:relative;padding:6px 52px 6px 14px;border-radius:22px;background:var(--hub-card);border:1px solid var(--hub-card-b);box-shadow:var(--hub-shadow)}
    .tr-pt{display:flex;align-items:center;gap:12px;width:100%;border:0;background:none;font:inherit;color:var(--text);text-align:left;padding:12px 0;cursor:pointer;min-height:54px}
    .tr-ptw{display:flex;align-items:center;gap:6px}
    .tr-ptw+.tr-ptw{border-top:1px solid var(--hub-card-b)}
    .tr-x{flex-shrink:0;width:30px;height:30px;border-radius:50%;border:0;background:rgba(127,127,127,.14);color:var(--t2);display:flex;align-items:center;justify-content:center;cursor:pointer;padding:0}
    .tr-x svg{width:16px;height:16px}
    .tr-sec{font-size:.72rem;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:var(--t2);padding:12px 6px 4px}
    .tr-dot{width:12px;height:12px;border-radius:50%;flex-shrink:0;border:3px solid #6a4df4;background:var(--hub-card)}
    .tr-dot.to{border-color:#E5484D;border-radius:4px}
    .tr-pt span{flex:1;min-width:0}
    .tr-pt small{display:block;font-size:.74rem;color:var(--t2);margin-bottom:1px}
    .tr-pt b{display:block;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .tr-pt b.ph{color:var(--t2);font-weight:500}
    .tr-swap{position:absolute;right:10px;top:50%;transform:translateY(-50%);width:38px;height:38px;border-radius:50%;border:1px solid var(--hub-card-b);background:var(--hub-card);color:var(--text);display:flex;align-items:center;justify-content:center;cursor:pointer}
    .tr-swap svg{width:18px;height:18px}
    .tr-when{display:flex;gap:8px;overflow-x:auto;scrollbar-width:none;margin:12px 0 2px}
    .tr-chip{flex-shrink:0;border:1px solid var(--hub-card-b);background:var(--hub-card);color:var(--text);border-radius:999px;padding:8px 14px;font:600 .82rem inherit;font-family:inherit;cursor:pointer}
    .tr-chip.on{background:#6a4df4;border-color:#6a4df4;color:#fff}
    .tr-time{margin-top:8px}
    .tr-h{display:flex;align-items:center;gap:8px;font-size:.98rem;font-weight:800;margin:20px 2px 10px}
    .tr-h svg{width:18px;height:18px;color:#6a4df4}
    .tr-it{display:block;width:100%;text-align:left;font:inherit;color:var(--text);cursor:pointer;padding:14px;border-radius:18px;background:var(--hub-card);border:1px solid var(--hub-card-b);box-shadow:var(--hub-shadow);margin-bottom:10px}
    .tr-it-top{display:flex;align-items:baseline;justify-content:space-between;gap:10px}
    .tr-it-top b{font-size:1.08rem;font-weight:800}
    .tr-it-top span{font-size:.98rem;font-weight:700;color:#6a4df4;white-space:nowrap}
    .tr-legs{display:flex;align-items:center;flex-wrap:wrap;gap:4px;margin:10px 0 6px}
    .tr-legs .sep{color:var(--t2);display:flex}
    .tr-legs .sep svg{width:14px;height:14px}
    .tr-badge{display:inline-flex;align-items:center;gap:4px;border-radius:8px;padding:3px 7px;font-size:.78rem;font-weight:700;line-height:1.2}
    .tr-badge svg{width:14px;height:14px}
    .tr-walk{display:inline-flex;align-items:center;gap:2px;color:var(--t2);font-size:.78rem;font-weight:600}
    .tr-walk svg{width:14px;height:14px}
    .tr-sub{font-size:.8rem;color:var(--t2)}
    .tr-opt{display:flex;align-items:center;gap:12px;width:100%;text-align:left;font:inherit;color:var(--text);cursor:pointer;padding:12px 14px;border-radius:18px;background:var(--hub-card);border:1px solid var(--hub-card-b);box-shadow:var(--hub-shadow);margin-bottom:10px;text-decoration:none}
    .tr-logo{width:44px;height:44px;border-radius:13px;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:.86rem;flex-shrink:0}
    .tr-logo svg{width:22px;height:22px}
    .tr-opt>span:not(.tr-logo){flex:1;min-width:0}
    .tr-opt b{display:block;font-weight:700}
    .tr-opt small{display:block;font-size:.78rem;color:var(--t2);margin-top:1px}
    .tr-opt>svg{width:18px;height:18px;color:var(--t2);flex-shrink:0}
    .tr-wait{display:flex;align-items:center;gap:10px;padding:16px;color:var(--t2);font-size:.88rem}
    .tr-spin{width:18px;height:18px;border-radius:50%;border:2.5px solid rgba(106,77,244,.25);border-top-color:#6a4df4;animation:trsp 0.8s linear infinite}
    @keyframes trsp{to{transform:rotate(360deg)}}
    .tr-note{font-size:.74rem;color:var(--t2);text-align:center;margin:18px 4px 4px;line-height:1.5}
    .tr-note a{color:inherit}
    .tr-map{height:230px;border-radius:20px;overflow:hidden;border:1px solid var(--hub-card-b);background:var(--hub-card);margin-bottom:14px}
    .tr-mapw{position:relative}.tr-me{position:absolute;right:10px;bottom:24px;z-index:500;width:40px;height:40px;border-radius:12px;border:0;background:#fff;color:#15803D;box-shadow:0 2px 10px rgba(0,0,0,.25);display:none;align-items:center;justify-content:center;cursor:pointer}
    .tr-me svg{width:20px;height:20px}.tr-me.on{display:flex}
    .tr-tl{position:relative;padding-left:34px}
    .tr-st{position:relative;padding:4px 0 10px}
    .tr-st::before{content:"";position:absolute;left:-26px;top:9px;width:12px;height:12px;border-radius:50%;background:var(--hub-card);border:3px solid var(--c,#6a4df4)}
    .tr-st b{font-weight:700}
    .tr-st .t{float:right;font-weight:700;font-size:.92rem}
    .tr-seg{position:relative;padding:4px 0 14px;font-size:.86rem;color:var(--t2)}
    .tr-seg::before{content:"";position:absolute;left:-21px;top:-6px;bottom:-6px;width:4px;border-radius:2px;background:var(--c,#6a4df4)}
    .tr-seg.walk::before{background:repeating-linear-gradient(to bottom,var(--t2) 0 4px,transparent 4px 9px);width:3px;left:-20.5px;opacity:.7}
    .tr-seg .tr-badge{margin-right:6px}
    .tr-seg details{margin-top:4px}
    .tr-seg summary{cursor:pointer;color:#6a4df4;font-weight:600}
    .tr-seg ol{margin:6px 0 0;padding-left:18px}
    .tr-pick{display:flex;align-items:center;gap:12px;width:100%;border:0;border-bottom:1px solid var(--hub-card-b);background:none;font:inherit;color:var(--text);text-align:left;padding:12px 4px;cursor:pointer}
    .tr-pick svg{width:20px;height:20px;color:#6a4df4;flex-shrink:0}
    .tr-pick span{flex:1;min-width:0}
    .tr-pick small{display:block;font-size:.76rem;color:var(--t2);margin-top:1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .tr-list{max-height:min(55vh,460px);overflow-y:auto;margin:0 -4px}
    #tr-sheet .tr-list{height:min(55vh,460px);max-height:none}
  `);

  // ---------- нижняя панель (как в других модулях) ----------
  function sheet(title, html, bind) {
    document.getElementById('tr-sheet')?.remove();
    const ov = document.createElement('div'); ov.className = 'ov open'; ov.id = 'tr-sheet';
    ov.innerHTML = `<div class="mdl"><div class="mdl-handle"></div><div class="mdl-title">${esc(title)}</div>${html}</div>`;
    let done = false;
    const close = () => { if (done) return; done = true; ov.remove(); document.body.style.overflow = ''; };
    ov.addEventListener('click', e => { if (e.target === ov) close(); });
    (document.getElementById('pg-module') || document.body).appendChild(ov);
    document.body.style.overflow = 'hidden'; icons(ov);
    bind(ov.firstChild, close);
  }

  // ---------- Leaflet (как в «Гиде» и «Дневнике») ----------
  let leafletP = null;
  function leaflet() {
    if (window.L) return Promise.resolve(window.L);
    return leafletP || (leafletP = new Promise((ok, no) => {
      if (!document.getElementById('st-leaflet-css')) { const l = document.createElement('link'); l.id = 'st-leaflet-css'; l.rel = 'stylesheet'; l.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css'; document.head.appendChild(l); }
      const s = document.createElement('script'); s.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
      s.onload = () => ok(window.L); s.onerror = () => { leafletP = null; no(new Error('map')); }; document.head.appendChild(s);
    }));
  }
  // Google polyline (Transitous: точность 6 знаков)
  function decode(str, prec) {
    const f = Math.pow(10, prec || 6), out = []; let i = 0, lat = 0, lon = 0;
    while (i < str.length) {
      for (const k of [0, 1]) {
        let b, sh = 0, r = 0; do { b = str.charCodeAt(i++) - 63; r |= (b & 31) << sh; sh += 5; } while (b >= 32);
        const d = r & 1 ? ~(r >> 1) : r >> 1; if (k) lon += d; else lat += d;
      }
      out.push([lat / f, lon / f]);
    }
    return out;
  }

  // ---------- геолокация и поиск адреса ----------
  function gps() {
    return new Promise((ok, no) => {
      if (!navigator.geolocation) return no(new Error('Геолокация недоступна на этом устройстве'));
      navigator.geolocation.getCurrentPosition(p => ok({ lat: p.coords.latitude, lon: p.coords.longitude }),
        e => { const er = new Error(e && e.code === 1 ? 'Нет доступа к геолокации — разрешите его в настройках браузера и устройства (Windows, Android, iPhone).'
            : e && e.code === 3 ? 'Телефон слишком долго определяет место.' : 'Не получилось определить место — на этом устройстве геолокация выключена или недоступна.');
          er.gps = true; no(er); }, { timeout: 12000, maximumAge: 60000 });
    });
  }
  async function getJSON(url, ms) {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), ms || 15000);
    try { const r = await fetch(url, { signal: ctl.signal }); if (!r.ok) throw new Error('http ' + r.status); return await r.json(); }
    finally { clearTimeout(t); }
  }

  // Подпись места из ответа Nominatim: для домов — «улица дом» (или «дом улица» там, где так принято)
  const NUM_FIRST = new Set(['us', 'ca', 'gb', 'ie', 'au', 'nz', 'fr', 'lu', 'in', 'za', 'sg', 'my', 'ph', 'il']);
  function placeLabel(r) {
    const a = r.address || {}, road = a.road || a.pedestrian || a.footway || a.square || a.path || '';
    let name = r.name || '';
    if (a.house_number && road && (!name || name === a.house_number || name === road))
      name = NUM_FIRST.has(a.country_code) ? a.house_number + ' ' + road : road + ' ' + a.house_number;
    else if (!name) name = road || r.display_name.split(',')[0];
    const city = a.city || a.town || a.village || a.municipality || '';
    const area = a.suburb || a.city_district || a.neighbourhood || '';
    const street = a.house_number && road && !name.includes(road) ? (NUM_FIRST.has(a.country_code) ? a.house_number + ' ' + road : road + ' ' + a.house_number) : '';
    let sub = [street, area, city].filter(Boolean).filter((x, i, l) => l.indexOf(x) === i && x !== name).join(', ');
    if (!sub) sub = r.display_name.split(',').map(x => x.trim()).filter(x => x && x !== name && x !== a.house_number && x !== road).slice(0, 3).join(', ');
    return { name, sub };
  }

  // Поиск адресов: публичный Nominatim иногда отвечает отказом (лимит 1 запрос/с) — одна повторная попытка
  async function geoSearch(q, extra) {
    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=10&addressdetails=1&accept-language=xx${extra || ''}&q=${encodeURIComponent(q)}`;
    try { return await getJSON(url, 10000); }
    catch (_) { await new Promise(r => setTimeout(r, 1300)); return await getJSON(url, 12000); }
  }
  const pause = ms => new Promise(r => setTimeout(r, ms));
  const normTxt = x => String(x || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss')
    .replace(/\bstr\.?(?=\s|$)/g, 'strasse').replace(/strasse\b/g, 'str').replace(/[.\-]/g, ' ').replace(/\s+/g, ' ').trim();
  // Город точки (для поиска недописанных составных названий: «Vogelsber» → «Vogelsbergstraße»)
  const cityCache = {};
  async function cityOf(c) {
    const k = c.lat.toFixed(2) + ',' + c.lon.toFixed(2);
    if (k in cityCache) return cityCache[k];
    try {
      const j = await getJSON(`https://photon.komoot.io/reverse?lat=${c.lat.toFixed(4)}&lon=${c.lon.toFixed(4)}&lang=default`, 6000);
      const p = (j.features && j.features[0] && j.features[0].properties) || {};
      return (cityCache[k] = { city: p.city || p.town || p.village || p.county || '', cc: String(p.countrycode || '').toLowerCase() });
    } catch (_) { return { city: '', cc: '' }; }
  }
  // Сербия: улицы на карте записаны кириллицей, а люди часто пишут латиницей («Knez Mihailova» → «Кнез Михаилова»)
  const SR = { lj:'љ', nj:'њ', 'dž':'џ', a:'а', b:'б', c:'ц', 'č':'ч', 'ć':'ћ', d:'д', 'đ':'ђ', dj:'ђ', e:'е', f:'ф', g:'г', h:'х', i:'и', j:'ј', k:'к', l:'л', m:'м', n:'н', o:'о', p:'п', r:'р', s:'с', 'š':'ш', t:'т', u:'у', v:'в', z:'з', 'ž':'ж' };
  const toSerbianCyr = t => String(t).replace(/lj|nj|dž|dj|[a-zčćđšž]/gi, m => { const c = SR[m.toLowerCase()]; return !c ? m : m[0] === m[0].toUpperCase() ? c[0].toUpperCase() + c.slice(1) : c; });
  // Photon (komoot, бесплатно, без ключа): ищет по началу слова и поднимает ближайшее к точке
  async function photon(q, near) {
    const j = await getJSON(`https://photon.komoot.io/api/?limit=8&lang=default&q=${encodeURIComponent(q)}${near ? `&lat=${near.lat.toFixed(4)}&lon=${near.lon.toFixed(4)}` : ''}`, 8000);
    return (j.features || []).map(f => { const p = f.properties || {}, g = f.geometry && f.geometry.coordinates || [];
      const isStreet = p.osm_key === 'highway' || p.type === 'street';
      return { lat: g[1], lon: g[0], class: p.osm_key, name: isStreet ? '' : (p.name || ''),
        display_name: [p.name, p.street && p.street + (p.housenumber ? ' ' + p.housenumber : ''), p.district || p.locality, p.city, p.country].filter(Boolean).join(', '),
        address: { road: p.street || (isStreet ? p.name : ''), house_number: p.housenumber || '', suburb: p.district || p.locality || '',
          city: p.city || p.town || p.village || '', country_code: String(p.countrycode || '').toLowerCase() } };
    }).filter(r => r.lat != null && (r.address.road || r.name));
  }
  function distKm(a, b) {
    const R = 6371, rad = x => x * Math.PI / 180, dLa = rad(b.lat - a.lat), dLo = rad(b.lon - a.lon);
    const h = Math.sin(dLa / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLo / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  // расстояние: «км/м» по-русски, «km/m» на остальных языках
  const kmText = d => { const ru = (typeof getLang === 'function' ? getLang() : 'ru') === 'ru', dot = typeof getLang === 'function' && getLang() === 'en';
    return d < 1 ? Math.round(d * 100) * 10 + (ru ? ' м' : ' m') : (d < 10 ? d.toFixed(1).replace('.', dot ? '.' : ',') : Math.round(d)) + (ru ? ' км' : ' km'); };

  // ---------- разбор строки «улица + номер дома» ----------
  // Номер дома — только число в КОНЦЕ, после названия улицы: «Taepperweg 2», «Hauptstr. 12a», «ул. Ленина, д. 5к1», «Тверская 7/2».
  // Числа внутри названия не трогаем: «улица 30 Октября», «8 Марта», «1-я Тверская», «Avenida 9 de Julio».
  // В англо- и франкоязычных адресах номер стоит перед улицей: «10 Downing Street», «5 Rue de Rivoli».
  const HOUSE = String.raw`\d{1,4}(?:\s?[a-zа-яёα-ω])?(?:\s?[\/-]\s?\d{1,4}[a-zа-яёα-ω]?)?(?:\s?(?:к|корп\.?|стр\.?)\s?\d{1,3})?`;
  const HOUSE_PREFIX = String.raw`(?:д\.|дом|nr\.?|no\.?|№|n°|hausnr\.?)?\s*`;
  const RE_HOUSE_ONLY = new RegExp('^' + HOUSE_PREFIX + '(' + HOUSE + ')$', 'iu');
  const RE_HOUSE_END = new RegExp('^(.*[\\p{L}.].*?)[\\s,]+' + HOUSE_PREFIX + '(' + HOUSE + ')$', 'iu');   // любой алфавит: латиница, кириллица, греческий
  const RE_HOUSE_START = /^(\d{1,5}[a-z]?)\s+(.*\b(?:street|st|road|rd|avenue|ave|boulevard|blvd|lane|ln|drive|dr|way|place|pl|court|ct|terrace|crescent|close|row|rue|bd|chemin|allée|allee|impasse|quai|cours|square)\b.*)$/i;
  // номер — часть названия дороги, а не дом: «Route 66», «Highway 1», «Linie 9»
  const ROAD_NUM = /(?:^|\s)(?:route|highway|hwy|interstate|linie|line|autobahn|bundesstraße|bundesstrasse|трасса|шоссе\s+[мр]-?)$/i;
  function parseAddr(text) {
    const t = String(text || '').replace(/\s+/g, ' ').trim();
    const parts = t.split(',').map(x => x.trim()).filter(Boolean);
    let street = '', house = '', numFirst = false; const place = [];
    for (const p of parts) {
      if (!house && street && RE_HOUSE_ONLY.test(p)) { house = p.match(RE_HOUSE_ONLY)[1]; continue; }   // «Ленина, д. 5»
      if (!street) {
        let m = p.match(RE_HOUSE_START);
        if (m) { street = m[2]; house = m[1]; numFirst = true; continue; }
        m = p.match(RE_HOUSE_END);
        if (m && !ROAD_NUM.test(m[1].trim())) { street = m[1].trim(); house = m[2]; continue; }
        if (/\p{L}/u.test(p) && !RE_HOUSE_ONLY.test(p)) { street = p; continue; }
      }
      place.push(p);                                                                                    // город / посёлок после запятой
    }
    // «Köln, Taepperweg 2» — город перед улицей
    if (place.length && !house && parts.length > 1) {
      const m = parts[parts.length - 1].match(RE_HOUSE_END);
      if (m && !ROAD_NUM.test(m[1].trim())) { place.unshift(street); street = m[1].trim(); house = m[2]; place.pop(); }
    }
    house = house.replace(/\s+/g, '');
    return { street, house, numFirst, place: place.join(', ') };
  }

  STHub.registerService(ID, ctx => {
    const trip = ctx.trip || {};
    const st = ctx.store.get('route', {}) || {};
    // точки, сохранённые старой версией, где вместо адреса остался только номер дома («2» + «Taepperweg, Seeberg»)
    const fixOld = p => { if (!p || p.gps || !/^\d+[a-zA-Z]?$/.test(String(p.name || '').trim()) || !p.sub) return p;
      const parts = String(p.sub).split(',').map(x => x.trim()).filter(Boolean);
      return Object.assign({}, p, { name: parts[0] + ' ' + String(p.name).trim(), sub: parts.slice(1).join(', ') }); };
    st.from = fixOld(st.from); st.to = fixOld(st.to);
    const S = {
      from: st.from || { gps: true, name: 'Моё местоположение' },
      to: st.to || null,
      when: 'now',                // now | dep | arr
      time: '',
      res: null, err: '', busy: false
    };
    const keep = () => ctx.store.set('route', { from: S.from, to: S.to });
    const cache = {};

    // точка с координатами (для GPS — спросить телефон)
    async function coords(p) {
      if (!p) return null;
      if (p.gps) { const g = await gps(); return Object.assign({}, p, g); }
      return p.lat != null ? p : null;
    }

    // Где искать по умолчанию: рядом с «Откуда» (для «Куда»), иначе рядом с пользователем (GPS),
    // иначе последнее известное место, иначе место поездки. Город через запятую — ищем там, где сказано.
    const LAST_POS = 'st_tr_lastpos';
    // последние выбранные места (8 штук, новые сверху) — показываем под «Моё местоположение»
    const RECENT = 'st_tr_recent';
    const getRecent = () => { try { const l = JSON.parse(localStorage.getItem(RECENT) || '[]'); return Array.isArray(l) ? l.filter(p => p && p.name && p.lat != null) : []; } catch (_) { return []; } };
    function addRecent(p) {
      if (!p || p.gps || p.lat == null) return;
      const same = r => r.name === p.name && Math.abs(r.lat - p.lat) < 0.0005 && Math.abs(r.lon - p.lon) < 0.0005;
      const list = [{ name: p.name, sub: p.sub || '', lat: +p.lat, lon: +p.lon }].concat(getRecent().filter(r => !same(r))).slice(0, 8);
      try { localStorage.setItem(RECENT, JSON.stringify(list)); } catch (_) {}
    }
    let destP = null;
    function destCenter() {
      const q = trip.dest || trip.name || '';
      if (!q) return Promise.resolve(null);
      const c = ctx.store.get('destLL', null);
      if (c && c.q === q) return Promise.resolve({ lat: c.lat, lon: c.lon, label: q, kind: 'trip' });
      return destP || (destP = geoSearch(q, '&limit=1').then(j => {
        if (!j[0]) return null;
        ctx.store.set('destLL', { q, lat: +j[0].lat, lon: +j[0].lon });
        return { lat: +j[0].lat, lon: +j[0].lon, label: q, kind: 'trip' };
      }).catch(() => { destP = null; return null; }));
    }
    async function searchCenter(which) {
      const other = which === 'to' ? S.from : null;
      if (other && !other.gps && other.lat != null) return { lat: +other.lat, lon: +other.lon, label: other.name, kind: 'from' };
      try {
        const g = await new Promise((ok, no) => navigator.geolocation
          ? navigator.geolocation.getCurrentPosition(p => ok({ lat: p.coords.latitude, lon: p.coords.longitude }), no, { timeout: 6000, maximumAge: 600000 })
          : no());
        try { localStorage.setItem(LAST_POS, JSON.stringify(Object.assign({ t: Date.now() }, g))); } catch (_) {}
        return Object.assign(g, { kind: 'me' });
      } catch (_) {}
      try { const l = JSON.parse(localStorage.getItem(LAST_POS) || 'null'); if (l && Date.now() - l.t < 6 * 3600e3) return { lat: l.lat, lon: l.lon, kind: 'last' }; } catch (_) {}
      return destCenter();
    }
    // подсказка — готовыми фразами (их переводит словарь модулей), название места не переводим
    const centerHint = c => !c ? '<span>Не знаю, где вы, — ищу везде. Добавьте город через запятую.</span>'
      : c.kind === 'me' ? '<span>Сначала ищу рядом с вами. Другой город — через запятую.</span>'
      : c.kind === 'last' ? '<span>Сначала ищу рядом с вашим последним местом. Другой город — через запятую.</span>'
      : c.kind === 'from' ? '<span>Сначала ищу рядом с точкой «Откуда». Другой город — через запятую.</span>'
      : '<span>Местоположение недоступно — сначала ищу в месте поездки:</span> <b translate="no">' + esc(c.label) + '</b>. <span>Другой город — через запятую.</span>';

    function pointSheet(which, done) {
      let saved = []; try { saved = JSON.parse(localStorage.getItem('st_mod_guide_' + trip.id + '_saved') || '[]'); } catch (_) {}
      saved = saved.filter(p => p && p.lat != null && p.lon != null);
      const recent = getRecent();
      sheet(which === 'from' ? 'Откуда' : 'Куда', `
        <input class="st-input" id="tr-q" placeholder="Улица и номер дома, станция, место" autocomplete="off" style="margin:6px 0 4px">
        <div class="st-muted" id="tr-hint" style="font-size:.76rem;margin:0 4px 8px;min-height:1.1em">Определяю, где вы…</div>
        <div class="tr-list" id="tr-pl">
          <button class="tr-pick" type="button" data-a="gps"><i data-lucide="navigation"></i><span>Моё местоположение<small>По GPS телефона</small></span></button>
          ${recent.length ? '<div class="tr-sec">Недавние</div>' + recent.map((p, k) => `<button class="tr-pick" type="button" data-rc="${k}"><i data-lucide="history"></i><span>${esc(p.name)}<small>${esc(p.sub || '')}</small></span></button>`).join('') : ''}
          ${saved.length ? saved.slice(0, 30).map((p, k) => `<button class="tr-pick" type="button" data-s="${k}"><i data-lucide="bookmark"></i><span>${esc(p.name)}<small>Из «Гида» · мой план</small></span></button>`).join('')
            : '<div class="st-muted" style="padding:10px 4px">Места, сохранённые в «Гиде» (мой план), появятся здесь.</div>'}
        </div>`, (root, close) => {
        const pick = p => { addRecent(p); close(); done(p); };
        root.querySelectorAll('[data-rc]').forEach(b => b.addEventListener('click', () => { const p = recent[+b.dataset.rc]; pick({ name: p.name, sub: p.sub, lat: +p.lat, lon: +p.lon }); }));
        root.querySelector('[data-a="gps"]').addEventListener('click', () => pick({ gps: true, name: 'Моё местоположение' }));
        root.querySelectorAll('[data-s]').forEach(b => b.addEventListener('click', () => { const p = saved[+b.dataset.s]; pick({ name: p.name, lat: +p.lat, lon: +p.lon, sub: 'Из «Гида»' }); }));
        const q = root.querySelector('#tr-q'), pl = root.querySelector('#tr-pl'), hint = root.querySelector('#tr-hint'); let timer = null, seq = 0;
        const startList = [...pl.childNodes];   // «Моё местоположение», недавние и места из «Гида» — вернуть, если строку стёрли
        let center; const centerP = searchCenter(which).then(c => { center = c || null; hint.innerHTML = centerHint(center); if (window.STModuleUI) STModuleUI.localize(hint); return center; });

        async function find(text, alive) {
          const a = parseAddr(text), c = await centerP;
          const line = a.house ? (a.numFirst ? a.house + ' ' + a.street : a.street + ' ' + a.house) : a.street;
          const local = c && !a.place;           // город не указан — ищем рядом с пользователем
          // Photon — умеет «ближе к точке» и поиск по началу слова; Nominatim — понимает кириллицу и опечатки.
          const where = local ? await cityOf(c) : { city: '', cc: '' }, city = where.city;
          const srLatin = where.cc === 'rs' && /[a-z]/i.test(line) && !/[а-яё]/i.test(line);
          const nmP = geoSearch(a.place ? text : line, local ? `&viewbox=${c.lon - 0.5},${c.lat + 0.3},${c.lon + 0.5},${c.lat - 0.3}` : '').catch(() => null);
          const [ph, ph2, ph3] = await Promise.all([
            photon(a.place ? text : line, local ? c : null).catch(() => []),
            // недописанное слово + город: «Vogelsber» сам по себе находит только «Vogelsberg», а с «Köln» — «Vogelsbergstraße»
            city && !normTxt(line).includes(normTxt(city)) ? photon(line + ' ' + city, c).catch(() => []) : Promise.resolve([]),
            srLatin ? photon(toSerbianCyr(line), c).catch(() => []) : Promise.resolve([])
          ]);
          // Photon ответил — Nominatim ждём не дольше 2,5 с (он медленнее и с лимитом запросов)
          const nm = await (ph.length || ph2.length || ph3.length ? Promise.race([nmP, pause(2500).then(() => [])]) : nmP);
          if (!alive()) return { a, c, j: [] };
          if (!ph.length && nm === null) throw new Error('offline');
          // город указан — Nominatim точнее понимает «улица, город»; иначе сначала Photon (ближе к пользователю)
          let j = a.place ? (nm || []).concat(ph) : ph2.concat(ph3, ph, nm || []);
          // дом рядом не найден — добавляем саму улицу рядом (например, «Aachener Str 100» в Кёльне)
          if (a.house && local && alive() && !j.some(r => r.address && r.address.house_number && normTxt(r.address.road).startsWith(normTxt(a.street)) && distKm(c, r) < 20)) {
            const st = await photon(a.street, c).catch(() => []);
            j = j.concat(st.filter(r => r.class === 'highway' && distKm(c, r) < 20));
          }
          // дом не нашёлся — показываем саму улицу, а не случайные места
          if (a.house && !j.some(r => r.address && r.address.house_number)) {
            const streets = j.filter(r => r.class === 'highway' || (r.address && r.address.road && !r.name));
            if (streets.length) j = streets;
          }
          const want = normTxt(a.street);
          // Порядок: ближе — выше, но с поправкой на точность совпадения.
          // 0 — название совпало целиком, 1 — название начинается с введённого, 2 — заведение на этой улице, 3 — остальное.
          // Указан дом: точный номер ×0,35 (выше улицы без номера), чужой номер ×8, улица без номера ×1,2.
          const wants = [want].concat(srLatin ? [normTxt(toSerbianCyr(a.street))] : []);   // «Terazije» = «Теразије»
          const tier = r => { const ad = r.address || {}, road = normTxt(ad.road || ''), nm = normTxt(r.name || '');
            if (!want) return 1;
            let best = 3;
            for (const w of wants) {
              const t = nm === w || (!nm && road === w) ? 0 : nm.startsWith(w) || (!nm && road.startsWith(w)) ? 1 : road === w || road.startsWith(w) ? 2 : 3;
              best = Math.min(best, t);
            }
            return best; };
          const W = [1, 1.6, 3, 5];
          const score = r => { const ad = r.address || {};
            const f = !a.house ? 1 : !ad.house_number ? 1.2 : normTxt(ad.house_number) === normTxt(a.house) ? 0.35 : 8;
            return (distKm(c, r) + 0.5) * W[tier(r)] * f; };
          if (local) {
            // есть совпадения по названию — случайные места рядом (просто «дом 2» на другой улице) не показываем,
            // даже если совпадение далеко: «Taepperweg 2» найдётся в Кёльне, а не превратится в «Ηπείρου 2» в Афинах
            if (j.some(r => tier(r) <= 1)) j = j.filter(r => tier(r) <= 2);
            j.sort((x, y) => score(x) - score(y));
            // совпадение есть рядом — одноимённые улицы в других странах не показываем
            if (j.some(r => tier(r) <= 1 && distKm(c, r) < 60)) j = j.filter(r => distKm(c, r) < 300);
          }
          return { a, c, j, far: local && j.length && distKm(c, j[0]) > 150 };
        }

        const onInput = () => {
          clearTimeout(timer); const s = q.value.trim();
          if (!s) { seq++; pl.replaceChildren(...startList); return; }
          if (s.length < 3) return;
          timer = setTimeout(async () => {
            const my = ++seq;
            pl.innerHTML = '<div class="tr-wait"><div class="tr-spin"></div>Ищу…</div>';
            try {
              let { a, c, j, far } = await find(s, () => my === seq);
              if (my !== seq) return;
              const seen = new Set();
              j = j.filter(r => { const n = normTxt(placeLabel(r).name), ad = r.address || {};
                const k1 = n + '|' + (+r.lat).toFixed(3) + '|' + (+r.lon).toFixed(3), k2 = n + '|' + normTxt(ad.suburb || ad.city_district || '') + '|' + (ad.house_number || '');
                if (seen.has(k1) || (k2.split('|')[1] && seen.has(k2))) return false; seen.add(k1); seen.add(k2); return true; }).slice(0, 10);
              const lb = j.map(r => {
                const l = placeLabel(r), ad = r.address || {};
                // пользователь указал дом, а на карте его нет — честно говорим, что точка — улица
                if (a.house && !ad.house_number && (r.class === 'highway' || !r.name)) l.noHouse = true;   // только у самой улицы, не у магазинов
                if (c && !a.place) l.sub = kmText(distKm(c, { lat: +r.lat, lon: +r.lon })) + (l.sub ? ' · ' + l.sub : '');
                return l;
              });
              const note = far ? `<div class="st-muted" style="padding:6px 4px 10px;font-size:.78rem">Рядом не нашлось — показываю другие города. Уточните город через запятую.</div>` : '';
              pl.innerHTML = j.length ? note + j.map((r, k) => `<button class="tr-pick" type="button" data-r="${k}"><i data-lucide="map-pin"></i><span>${esc(lb[k].name)}<small>${lb[k].noHouse ? '<span>Номер дома не найден — точка на улице</span> · ' : ''}${esc(lb[k].sub)}</small></span></button>`).join('')
                : '<div class="st-muted" style="padding:12px 4px">Ничего не найдено. Проверьте написание или добавьте город через запятую.</div>';
              icons(pl); if (window.STModuleUI) STModuleUI.localize(pl);
              pl.querySelectorAll('[data-r]').forEach(b => b.addEventListener('click', () => { const k = +b.dataset.r, r = j[k];
                pick({ name: lb[k].name, sub: placeLabel(r).sub, lat: +r.lat, lon: +r.lon }); }));
            } catch (_) { if (my === seq) pl.innerHTML = `<div class="st-muted" style="padding:12px 4px">${navigator.onLine === false ? 'Нет интернета — поиск адресов недоступен.' : 'Поиск адресов сейчас перегружен. Подождите пару секунд и допишите или сотрите букву.'}</div>`; }
          }, 700);
        };
        q.addEventListener('input', onInput);
        q.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); onInput(); } });
        setTimeout(() => q.focus(), 200);
      });
    }

    // ---------- поиск маршрута ----------
    async function search(screen) {
      if (!S.to) { pointSheet('to', p => { S.to = p; keep(); search(screen); }); return; }
      S.busy = true; S.err = ''; S.gpsErr = false; S.res = null; screen.refresh();
      try {
        const [a, b] = await Promise.all([coords(S.from), coords(S.to)]);
        if (!a || !b) throw new Error('У точки нет координат — выберите её из списка');
        S.a = a; S.b = b;
        let url = `${API}?fromPlace=${a.lat.toFixed(6)},${a.lon.toFixed(6)}&toPlace=${b.lat.toFixed(6)},${b.lon.toFixed(6)}&numItineraries=5&directModes=WALK`;
        if (S.when !== 'now' && S.time) url += `&time=${encodeURIComponent(new Date(S.time).toISOString())}&arriveBy=${S.when === 'arr'}`;
        const k = url + '|' + (S.when === 'now' ? Math.floor(Date.now() / 120000) : '');
        const j = cache[k] || (cache[k] = await getJSON(url, 25000));
        S.res = { list: (j.itineraries || []).filter(it => it.legs && it.legs.some(l => l.mode !== 'WALK')), direct: (j.direct || []).find(d => d.legs && d.legs.every(l => l.mode === 'WALK')) || null };
      } catch (e) {
        S.gpsErr = !!(e && e.gps);
        S.err = e && e.name === 'AbortError' ? 'Сервис расписаний долго не отвечает. Попробуйте ещё раз или откройте Google Maps.'
          : (e && /геолокац|GPS|координат/i.test(e.message)) ? e.message : 'Не удалось загрузить маршруты. Проверьте интернет или откройте Google Maps.';
      }
      S.busy = false; screen.refresh();
    }

    // ---------- ссылки на внешние приложения ----------
    const ll = p => p && p.lat != null ? `${(+p.lat).toFixed(6)},${(+p.lon).toFixed(6)}` : '';
    function gmaps(mode) {
      const o = S.from && S.from.gps ? '' : (ll(S.from) || (S.from && S.from.name) || '');
      const d = ll(S.to) || (S.to && S.to.name) || '';
      return 'https://www.google.com/maps/dir/?api=1' + (o ? '&origin=' + encodeURIComponent(o) : '') + '&destination=' + encodeURIComponent(d) + '&travelmode=' + (mode || 'transit');
    }
    // ---------- такси: «Откуда» и «Куда» передаём в приложение, чтобы не вводить заново ----------
    // Новый сервис такси = одна запись в js/ride-providers.js (страны, цвет, сайт или приложение).
    const addrOf = p => p ? [p.name, p.sub].filter(Boolean).join(', ') : '';
    const ptOf = p => p && !p.gps && p.lat != null ? { lat: +p.lat, lon: +p.lon, name: p.name || '', address: addrOf(p) } : null;
    const route = () => ({ from: ptOf(S.from), to: ptOf(S.to) });        // from = null → «моё местоположение» в самом приложении
    const isPhone = () => /android|iphone|ipad|ipod/i.test(navigator.userAgent) || !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
    const isAndroid = () => /android/i.test(navigator.userAgent);
    const tr = t => (window.STModuleUI ? STModuleUI.translate(t) : t);
    const enc = encodeURIComponent;
    // Адрес «Куда» в буфер обмена — для сервисов, которые не принимают маршрут ссылкой (и для Uber на компьютере)
    function copyTo(r) {
      const text = r.to ? r.to.address : '';
      if (text && navigator.clipboard) navigator.clipboard.writeText(text).then(() => ctx.toast(tr('Адрес скопирован — вставьте его в поле «Куда»'))).catch(() => {});
    }
    const openUrl = url => window.open(url, '_blank', 'noopener');
    // Uber: официальная ссылка m.uber.com/ul/ — на телефоне откроет приложение с «Откуда» и «Куда»
    // (или страницу установки). На компьютере — веб-версия m.uber.com/go с теми же точками
    // (формат её адреса не документирован; Uber «притягивает» точку к ближайшему известному ему адресу).
    function uberLink(r) {
      const q = ['action=setPickup'];
      if (r.from) q.push(`pickup[latitude]=${r.from.lat}`, `pickup[longitude]=${r.from.lon}`, `pickup[nickname]=${enc(r.from.name)}`, `pickup[formatted_address]=${enc(r.from.address)}`);
      else q.push('pickup=my_location');
      if (r.to) q.push(`dropoff[latitude]=${r.to.lat}`, `dropoff[longitude]=${r.to.lon}`, `dropoff[nickname]=${enc(r.to.name)}`, `dropoff[formatted_address]=${enc(r.to.address)}`);
      return 'https://m.uber.com/ul/?' + q.join('&');
    }
    function uberWeb(r) {
      const pt = p => JSON.stringify({ addressLine1: p.name, addressLine2: p.address.slice(p.name.length).replace(/^,\s*/, ''), id: '', source: 'SEARCH', latitude: p.lat, longitude: p.lon, provider: 'uber_places' });
      const q = [];
      if (r.from) q.push('pickup=' + enc(pt(r.from)));          // «Моё местоположение» — Uber спросит сам
      if (r.to) q.push('drop%5B0%5D=' + enc(pt(r.to)));
      return 'https://m.uber.com/go/' + (r.to ? 'product-selection' : 'home') + (q.length ? '?' + q.join('&') : '');
    }
    // Bolt не публикует ссылку с маршрутом: копируем адрес и открываем приложение
    // (Android — само приложение или Google Play, iPhone — App Store, компьютер — сайт).
    function boltUrl() {
      const ua = navigator.userAgent, store = 'https://play.google.com/store/apps/details?id=ee.mtakso.client';
      return isAndroid() ? `intent://#Intent;package=ee.mtakso.client;S.browser_fallback_url=${enc(store)};end`
        : /iphone|ipad|ipod/i.test(ua) ? 'https://apps.apple.com/app/id675033630' : 'https://bolt.eu/';
    }
    // Такси и сервисы поездок, которые работают в стране маршрута (данные — js/ride-providers.js)
    const appLink = p => isAndroid() && p.android ? `intent://#Intent;package=${p.android};S.browser_fallback_url=${enc('https://play.google.com/store/apps/details?id=' + p.android)};end`
      : /iphone|ipad|ipod/i.test(navigator.userAgent) && p.ios ? p.ios
      : p.site || (isAndroid() ? 'https://play.google.com/store/search?c=apps&q=' + enc(p.name) : 'https://www.google.com/search?q=' + enc(p.name + ' taxi app'));
    const DEFAULT_RIDES = ['uber', 'bolt'];
    function rideApps() {
      const all = window.STRides ? STRides.PROVIDERS : [];
      const here = window.STRides && rideCC ? STRides.forCountry(rideCC) : null;
      const list = here && here.length ? here : all.filter(p => DEFAULT_RIDES.includes(p.id));
      return list.map(p => p.id === 'uber'
        ? { id: p.id, name: p.name, bg: p.bg, fg: p.fg, sub: () => 'Откроется с маршрутом — цена в приложении', open: r => openUrl(isPhone() ? uberLink(r) : uberWeb(r)) }
        : { id: p.id, name: p.name, bg: p.bg, fg: p.fg, sub: () => 'Адрес скопируется — вставьте его в поле «Куда»',
            open: r => { copyTo(r); openUrl(p.id === 'bolt' ? boltUrl() : appLink(p)); } });
    }
    // Страна маршрута: по точке «Куда» (или «Откуда»), иначе страна поездки, которую уже нашли «Экстренно» или «Переводчик»
    const ccStored = () => {
      for (const m of ['emergency', 'translator']) {
        try { const v = JSON.parse(localStorage.getItem('st_mod_' + m + '_' + trip.id + '_ccTrip') || 'null'); if (v && v.cc) return String(v.cc).toUpperCase(); } catch (_) {}
      }
      return '';
    };
    let rideCC = ccStored(), rideFor = '';
    function updateRideCC(screen) {
      const p = S.to && S.to.lat != null ? S.to : (S.from && !S.from.gps && S.from.lat != null ? S.from : null);
      const key = p ? (+p.lat).toFixed(2) + ',' + (+p.lon).toFixed(2) : 'trip';
      if (key === rideFor) return;
      rideFor = key;
      if (!p) { rideCC = ccStored(); return; }
      cityOf({ lat: +p.lat, lon: +p.lon }).then(w => { const cc = String(w.cc || '').toUpperCase() || ccStored(); if (cc !== rideCC) { rideCC = cc; screen.refresh(); } });
    }
    const countryName = cc => { try { return new Intl.DisplayNames([window.STModuleUI?.locale() || 'ru'], { type: 'region' }).of(cc); } catch (_) { return cc; } };
    // такси рядом с точкой «Куда» на карте — там, где нет ни одного сервиса из списка, и как запасной вариант
    const taxiMap = () => { const p = ptOf(S.to) || ptOf(S.from); return 'https://www.google.com/maps/search/taxi/' + (p ? `@${p.lat},${p.lon},14z` : ''); };

    // ---------- карточка маршрута ----------
    function legsRow(it) {
      const parts = [];
      it.legs.forEach((l, i) => {
        if (l.mode === 'WALK') { if (l.duration >= 60) parts.push(`<span class="tr-walk"><i data-lucide="footprints"></i>${Math.round(l.duration / 60)}</span>`); }
        else { const [ic] = modeOf(l.mode); const n = lineOf(l); parts.push(`<span class="tr-badge" style="background:${colorOf(l)};color:${textOf(l)}"><i data-lucide="${ic}"></i>${esc(n)}</span>`); }
      });
      return parts.join('<span class="sep"><i data-lucide="chevron-right"></i></span>');
    }
    function itCard(it, k) {
      const first = it.legs.find(l => l.mode !== 'WALK');
      const walk = it.legs.filter(l => l.mode === 'WALK').reduce((s, l) => s + (l.duration || 0), 0);
      const tr = it.transfers || 0;
      return `<button class="tr-it" type="button" data-it="${k}">
        <div class="tr-it-top"><b>${hm(it.startTime)} – ${hm(it.endTime)}</b><span>${dur(it.duration)}</span></div>
        <div class="tr-legs">${legsRow(it)}</div>
        <div class="tr-sub">${first ? 'от «' + esc(first.from.name) + '» в ' + hm(first.startTime) + ' · ' : ''}${tr ? tr + ' ' + plural(tr, 'пересадка', 'пересадки', 'пересадок') : 'без пересадок'}${walk >= 60 ? ' · пешком ' + dur(walk) : ''}</div>
      </button>`;
    }

    // слежение за местоположением на экране маршрута — выключаем при выходе с экрана
    function stopWatch() { if (S.watch != null) { try { navigator.geolocation.clearWatch(S.watch); } catch (_) {} S.watch = null; } }
    function openDetail(it) {
      ctx.openScreen({
        title: hm(it.startTime) + ' – ' + hm(it.endTime),
        onBack: () => { stopWatch(); main(); },
        render(body) {
          stopWatch();
          const tl = [];
          it.legs.forEach((l, i) => {
            const c = l.mode === 'WALK' ? 'var(--t2)' : colorOf(l);
            if (i === 0) tl.push(`<div class="tr-st" style="--c:${c}"><span class="t">${hm(l.startTime)}</span><b>${esc(l.from.name === 'START' ? (S.from.name || 'Старт') : l.from.name)}</b></div>`);
            if (l.mode === 'WALK') {
              tl.push(`<div class="tr-seg walk"><span class="tr-walk"><i data-lucide="footprints"></i></span> <span>Пешком</span> ${dur(l.duration)}${l.distance ? ' · ' + km(l.distance) : ''}</div>`);
            } else {
              const [ic, name] = modeOf(l.mode); const stops = l.intermediateStops || [];
              tl.push(`<div class="tr-seg" style="--c:${c}"><span class="tr-badge" style="background:${c};color:${textOf(l)}"><i data-lucide="${ic}"></i>${esc(lineOf(l))}</span><span>${esc(name)}</span>${l.headsign ? ' → ' + esc(l.headsign) : ''}
                <div>${dur(l.duration)}${stops.length ? ' · ' + (stops.length + 1) + ' ' + plural(stops.length + 1, 'остановка', 'остановки', 'остановок') : ''}${l.from.track ? ' · путь/платформа ' + esc(l.from.track) : ''}${l.agencyName ? ' · ' + esc(l.agencyName) : ''}</div>
                ${stops.length ? `<details><summary>Остановки</summary><ol>${stops.map(s => `<li>${esc(s.name)}${s.arrival ? ' · ' + hm(s.arrival) : ''}</li>`).join('')}</ol></details>` : ''}</div>`);
            }
            const last = i === it.legs.length - 1;
            tl.push(`<div class="tr-st" style="--c:${last ? '#E5484D' : (it.legs[i + 1] && it.legs[i + 1].mode !== 'WALK' ? colorOf(it.legs[i + 1]) : c)}"><span class="t">${hm(l.endTime)}</span><b>${esc(l.to.name === 'END' ? (S.to.name || 'Финиш') : l.to.name)}</b></div>`);
          });
          body.innerHTML = `<div class="tr-mapw"><div class="tr-map" id="tr-map"></div><button class="tr-me" type="button" data-a="me" aria-label="Вы здесь"><i data-lucide="locate-fixed"></i></button></div>
            <div class="st-card" style="margin-bottom:12px"><b style="font-size:1.05rem">${dur(it.duration)}</b>
              <div class="st-muted">${it.transfers ? it.transfers + ' <span>' + plural(it.transfers, 'пересадка', 'пересадки', 'пересадок') + '</span>' : '<span>без пересадок</span>'} · <span>${esc(S.from.name)}</span> → <span>${esc(S.to.name)}</span></div></div>
            <div class="tr-tl">${tl.join('')}</div>
            <a class="tr-opt" href="${esc(gmaps('transit'))}" target="_blank" rel="noopener" style="margin-top:8px"><span class="tr-logo" style="background:#e8f0fe;color:#1a73e8"><i data-lucide="map"></i></span><span><b>Открыть в Google Maps</b><small>Навигация по этому маршруту</small></span><i data-lucide="external-link"></i></a>
            <div class="tr-note">Расписание: <a href="https://transitous.org/sources/" target="_blank" rel="noopener">Transitous</a> · карта © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a></div>`;
          icons(body);
          leaflet().then(L => {
            const el = body.querySelector('#tr-map'); if (!el || !el.isConnected) return;
            const map = L.map(el, { zoomControl: false, attributionControl: false });
            L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 }).addTo(map);
            const all = [];
            it.legs.forEach(l => {
              const g = l.legGeometry; if (!g || !g.points) return;
              const pts = decode(g.points, g.precision || 6); all.push(...pts);
              L.polyline(pts, l.mode === 'WALK' ? { color: '#6b7280', weight: 4, dashArray: '4 8' } : { color: colorOf(l), weight: 6, opacity: .9 }).addTo(map);
            });
            if (all.length) {
              L.circleMarker(all[0], { radius: 7, color: '#6a4df4', fillColor: '#fff', fillOpacity: 1, weight: 4 }).addTo(map);
              L.circleMarker(all[all.length - 1], { radius: 7, color: '#E5484D', fillColor: '#fff', fillOpacity: 1, weight: 4 }).addTo(map);
              map.fitBounds(L.latLngBounds(all), { padding: [24, 24] });
            }
            // «Вы здесь»: синяя точка, движется вместе с вами, пока открыт маршрут
            if (!('geolocation' in navigator)) return;
            const meBtn = body.querySelector('[data-a="me"]');
            let me = null, halo = null, ring = null, first = true;
            const onPos = p => {
              if (!el.isConnected) { stopWatch(); return; }
              const ll = [p.coords.latitude, p.coords.longitude], acc = Math.min(p.coords.accuracy || 0, 500);
              if (!me) {
                // зелёная точка «Вы здесь»: отличается от синих линий и точек маршрута;
                // белое кольцо с тёмной обводкой — видна и на зелёных участках карты (парки, лес)
                ring = L.circle(ll, { radius: acc, color: '#15803D', weight: 1, opacity: .6, fillColor: '#22C55E', fillOpacity: .12, interactive: false }).addTo(map);
                halo = L.circleMarker(ll, { radius: 11, color: '#0F172A', weight: 1.5, opacity: .7, fillColor: '#fff', fillOpacity: 1, interactive: false }).addTo(map);
                me = L.circleMarker(ll, { radius: 7, color: '#14532D', weight: 1, fillColor: '#16A34A', fillOpacity: 1 }).addTo(map);
                me.bindTooltip(window.STModuleUI ? STModuleUI.translate('Вы здесь') : 'Вы здесь');
                if (meBtn) meBtn.classList.add('on');
              } else { me.setLatLng(ll); halo.setLatLng(ll); ring.setLatLng(ll).setRadius(acc); }
              halo.bringToFront(); me.bringToFront();
              // первая точка: если вы вне видимой части маршрута — показать и маршрут, и вас
              if (first) { first = false; if (!all.length || !map.getBounds().contains(ll)) map.fitBounds(L.latLngBounds(all.length ? all.concat([ll]) : [ll]), { padding: [24, 24], maxZoom: 16 }); }
            };
            if (meBtn) meBtn.addEventListener('click', () => { if (me) map.setView(me.getLatLng(), Math.max(map.getZoom(), 16), { animate: true }); });
            try { S.watch = navigator.geolocation.watchPosition(onPos, () => {}, { enableHighAccuracy: true, maximumAge: 10000, timeout: 30000 }); } catch (_) {}
          }).catch(() => { const el = body.querySelector('#tr-map'); if (el) el.style.display = 'none'; });
        }
      });
    }

    // ---------- главный экран ----------
    function main() {
      stopWatch();
      ctx.openScreen({
        title: ctx.title,
        render(body, screen) {
          const ptBtn = (w, p) => `<div class="tr-ptw"><button class="tr-pt" type="button" data-pt="${w}"><i class="tr-dot${w === 'to' ? ' to' : ''}"></i><span><small>${w === 'from' ? 'Откуда' : 'Куда'}</small>${p ? `<b>${esc(p.name)}</b>` : '<b class="ph">Выберите место</b>'}</span></button>${p && !p.gps ? `<button class="tr-x" type="button" data-x="${w}" aria-label="Очистить поле" title="Очистить поле"><i data-lucide="x"></i></button>` : ''}</div>`;
          const local = () => { const d = new Date(Date.now() + 15 * 60000); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
          let res = '';
          if (S.busy) res = '<div class="tr-wait"><div class="tr-spin"></div>Ищу маршруты…</div>';
          else if (S.err) res = `<div class="st-card"><div class="st-muted">${esc(S.err)}</div>${S.gpsErr ? `<div class="st-muted" style="margin-top:6px">Укажите, откуда едете, — маршрут построится от этого адреса.</div>
              <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><button class="st-btn" type="button" data-a="pickfrom"><i data-lucide="map-pin"></i>Указать «Откуда»</button><button class="st-btn st-btn-g" type="button" data-a="retry"><i data-lucide="rotate-cw"></i>Ещё раз</button></div>` : ''}</div>`;
          else if (S.res) {
            res = S.res.list.length ? S.res.list.map(itCard).join('')
              : '<div class="st-card"><div class="st-muted">Общественный транспорт между этими точками не найден в этот час. Попробуйте другое время или откройте Google Maps.</div></div>';
            if (S.res.direct && S.res.direct.duration <= 75 * 60) res += `<div class="tr-opt" style="cursor:default"><span class="tr-logo" style="background:rgba(106,77,244,.12);color:#6a4df4"><i data-lucide="footprints"></i></span><span><b>Пешком ${dur(S.res.direct.duration)}</b><small>${S.res.direct.legs[0] && S.res.direct.legs[0].distance ? km(S.res.direct.legs.reduce((s, l) => s + (l.distance || 0), 0)) : ''}</small></span></div>`;
          }
          const ready = !!S.to;
          body.innerHTML = `
            <div class="tr-od">${ptBtn('from', S.from)}${ptBtn('to', S.to)}
              <button class="tr-swap" type="button" data-a="swap" aria-label="Поменять местами"><i data-lucide="arrow-up-down"></i></button></div>
            <div class="tr-when">
              <button class="tr-chip${S.when === 'now' ? ' on' : ''}" type="button" data-w="now">Сейчас</button>
              <button class="tr-chip${S.when === 'dep' ? ' on' : ''}" type="button" data-w="dep">Отправление в…</button>
              <button class="tr-chip${S.when === 'arr' ? ' on' : ''}" type="button" data-w="arr">Прибыть к…</button>
            </div>
            ${S.when !== 'now' ? `<input class="st-input tr-time" type="datetime-local" id="tr-time" value="${esc(S.time || local())}">` : ''}
            <button class="st-btn st-btn-fw" type="button" data-a="go" style="margin-top:12px"><i data-lucide="search"></i>Как добраться</button>
            ${S.res || S.busy || S.err ? `<div class="tr-h"><i data-lucide="tram-front"></i>Общественный транспорт</div>${res}` : ''}
            ${ready ? `
              <div class="tr-h"><i data-lucide="car-taxi-front"></i>Такси</div>
              <div class="tr-note" style="margin:-4px 2px 8px">${rideCC && window.STRides && STRides.forCountry(rideCC).length ? esc(tr('Работают в стране')) + ': ' + esc(countryName(rideCC)) : esc(tr('Страна не определена — показаны международные сервисы'))}</div>
              ${rideApps().map(x => `<button class="tr-opt" type="button" data-ride="${x.id}"><span class="tr-logo" style="background:${x.bg};color:${x.fg}">${esc(x.name)}</span><span><b>${esc(x.name)}</b><small>${x.sub()}</small></span><i data-lucide="external-link"></i></button>`).join('')}
              <div class="tr-h"><i data-lucide="map"></i>В других приложениях</div>
              <a class="tr-opt" href="${esc(gmaps('transit'))}" target="_blank" rel="noopener"><span class="tr-logo" style="background:#e8f0fe;color:#1a73e8"><i data-lucide="map"></i></span><span><b>Google Maps</b><small>Общественный транспорт</small></span><i data-lucide="external-link"></i></a>
              <a class="tr-opt" href="${esc(taxiMap())}" target="_blank" rel="noopener"><span class="tr-logo" style="background:#fff4d6;color:#b26a00"><i data-lucide="car-taxi-front"></i></span><span><b>Такси рядом на карте</b><small>Google Maps</small></span><i data-lucide="external-link"></i></a>` : ''}
            ${S.res ? '<div class="tr-note">Расписание: <a href="https://transitous.org/sources/" target="_blank" rel="noopener">Transitous</a> (открытые данные перевозчиков) · © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a></div>' : ''}`;
          icons(body);
          body.querySelectorAll('[data-pt]').forEach(b => b.addEventListener('click', () => pointSheet(b.dataset.pt, p => { S[b.dataset.pt] = p; S.res = null; S.err = ''; keep(); screen.refresh(); if (S.from && S.to) search(screen); })));
          // × у поля: «Куда» — очистить, «Откуда» — вернуть «Моё местоположение»
          body.querySelectorAll('[data-x]').forEach(b => b.addEventListener('click', () => {
            if (b.dataset.x === 'to') S.to = null; else S.from = { gps: true, name: 'Моё местоположение' };
            S.res = null; S.err = ''; S.gpsErr = false; keep(); screen.refresh(); }));
          body.querySelector('[data-a="swap"]').addEventListener('click', () => { const f = S.from; S.from = S.to || { gps: true, name: 'Моё местоположение' }; S.to = f && !f.gps ? f : null; S.res = null; keep(); screen.refresh(); if (S.to) search(screen); });
          body.querySelectorAll('[data-w]').forEach(b => b.addEventListener('click', () => { S.when = b.dataset.w; if (S.when !== 'now' && !S.time) S.time = local(); screen.refresh(); }));
          body.querySelector('#tr-time')?.addEventListener('change', e => { S.time = e.target.value; });
          body.querySelector('[data-a="go"]').addEventListener('click', () => search(screen));
          body.querySelector('[data-a="retry"]')?.addEventListener('click', () => search(screen));
          body.querySelector('[data-a="pickfrom"]')?.addEventListener('click', () => pointSheet('from', p => { S.from = p; S.res = null; S.err = ''; keep(); screen.refresh(); if (S.to) search(screen); }));
          body.querySelectorAll('[data-ride]').forEach(b => b.addEventListener('click', () => { const x = rideApps().find(a => a.id === b.dataset.ride); if (x) x.open(route()); }));
          if (ready) updateRideCC(screen);
          body.querySelectorAll('[data-it]').forEach(b => b.addEventListener('click', () => openDetail(S.res.list[+b.dataset.it])));
        }
      });
    }
    main();
  });
})();
