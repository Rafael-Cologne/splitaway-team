(function () {
  'use strict';

  const OVERPASS = [
    'https://overpass-api.de' + '/api/interpreter',
    'https://overpass-api.de' + '/api/interpreter',
    'https://private.coffee' + '/api/interpreter'
  ];


  const NOMINATIM_Q = {
    cafe: ['cafe'],
    shop: ['supermarket', 'convenience store', 'mall'],
    fuel: ['fuel'],
    ev: ['charging station'],
    parking: ['parking']
  };
  const lang = () => typeof getLang === 'function' ? getLang() : 'ru';
  const label = key => window.STNearbyText?.(key) || key;

  function ensureLeaflet() {
    if (window.L) return Promise.resolve();
    return new Promise((resolve, reject) => {
      if (!document.getElementById('st-leaflet-css')) {
        const link = document.createElement('link');
        link.id = 'st-leaflet-css';
        link.rel = 'stylesheet';
        link.href = 'https://' + ['unpkg', 'com'].join('.') + '/leaflet@1.9.4/dist/leaflet.css';
        document.head.appendChild(link);
      }
      const script = document.createElement('script');
      script.src = 'https://' + ['unpkg', 'com'].join('.') + '/leaflet@1.9.4/dist/leaflet.js';
      script.onload = resolve;
      script.onerror = () => reject(new Error(label('mapLoad')));
      document.head.appendChild(script);
    });
  }

  function fmtDist(m) {
    if (!m && m !== 0) return '';
    return m < 1000 ? Math.round(m) + ' ' + label('m') : (m / 1000).toFixed(1) + ' ' + label('km');
  }

  async function geocodeCity(cityName) {
    try {
      const host = ['photon', 'komoot', 'io'].join('.');
      const res = await fetch(`https://${host}/api/?q=${encodeURIComponent(cityName)}&limit=1`);
      const data = await res.json();
      const feat = data.features && data.features.at(0);
      if (feat) return { lat: feat.geometry.coordinates.at(1), lon: feat.geometry.coordinates.at(0) };
    } catch (_) {}
    return null;
  }

  function distM(lat1, lon1, lat2, lon2) {
    const r = Math.PI / 180, x = (lat2 - lat1) * r, y = (lon2 - lon1) * r;
    const h = Math.sin(x / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(y / 2) ** 2;
    return 12742000 * Math.asin(Math.sqrt(h));
  }

  async function getJSON(url, opts, ms) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), ms || 12000);
    try {
      const r = await fetch(url, Object.assign({ signal: ctl.signal }, opts || {}));
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.json();
    } finally {
      clearTimeout(t);
    }
  }
  
  const pause = ms => new Promise(r => setTimeout(r, ms));

  function isClosedOrInactive(t) {
    //Фильтрация закрытых/заброшенных мест 
    if (!t) return false;
    if (/^no$/i.test(t.access || '')) return true;
    if (/^(yes|1|true)$/i.test(t.disused || '') || /^(yes|1|true)$/i.test(t.abandoned || '') || /^(yes|1|true)$/i.test(t.demolished || '')) return true;
    if (Object.keys(t).some(k => /^(disused|abandoned|demolished):/.test(k))) return true;
    if (/^(closed|off)$/i.test((t.opening_hours || '').trim())) return true;
    if (/^(closed|out_of_order|broken|inactive)$/i.test((t.operational_status || '').trim())) return true;
    if (t.end_date) {
      const endTs = Date.parse(t.end_date);
      if (!Number.isNaN(endTs) && endTs < Date.now()) return true;
    }
    return false;
  }
 
  function parseOpenStatus(hoursStr, now = new Date()) {
    //определение статуса «Открыто / Закрыто»
    if (!hoursStr || typeof hoursStr !== 'string') return null;
    const raw = hoursStr.trim();
    if (!raw) return null;
    if (raw === '24/7') return true;
    if (/^(closed|off)$/i.test(raw)) return false;

    const DAY_MAP = { su: 0, mo: 1, tu: 2, we: 3, th: 4, fr: 5, sa: 6 };
    const curDay = now.getDay();
    const prevDay = (curDay + 6) % 7;
    const curMins = now.getHours() * 60 + now.getMinutes();

    const expandDays = dayExpr => {
      const set = new Set();
      for (const part of dayExpr.toLowerCase().split(',')) {
        const p = part.trim();
        if (!p) continue;
        const mRange = p.match(/^(su|mo|tu|we|th|fr|sa)\s*-\s*(su|mo|tu|we|th|fr|sa)$/);
        if (mRange) {
          let d = DAY_MAP[mRange[1]];
          const end = DAY_MAP[mRange[2]];
          for (let i = 0; i < 7; i++) {
            set.add(d);
            if (d === end) break;
            d = (d + 1) % 7;
          }
          continue;
        }
        if (p in DAY_MAP) { set.add(DAY_MAP[p]); continue; }
        return null;
      }
      return set.size ? set : null;
    };


    const parseTimeRanges = timeExpr => {
      const ranges = [];
      for (const part of timeExpr.split(',')) {
        const m = part.trim().match(/^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})$/);
        if (!m) return null;
        ranges.push([+m[1] * 60 + +m[2], +m[3] * 60 + +m[4]]);
      }
      return ranges.length ? ranges : null;
    };

    let matched = false, status = null;
    for (const ruleRaw of raw.split(';')) {
      const rule = ruleRaw.trim();
      if (!rule) continue;
      if (rule === '24/7') { matched = true; status = true; continue; }
      const mClosed = rule.match(/^([a-z,\s-]+?)\s+(off|closed)$/i);
      if (mClosed) {
        const days = expandDays(mClosed[1]);
        if (!days) return null;
        matched = true;
        if (days.has(curDay)) status = false;
        continue;
    }

    const mDayTime = rule.match(/^([a-z,\s-]+?)\s+(\d{1,2}:\d{2}\s*-\s*\d{1,2}:\d{2}(?:\s*,\s*\d{1,2}:\d{2}\s*-\s*\d{1,2}:\d{2})*)$/i);
    const mTimeOnly = !mDayTime && rule.match(/^(\d{1,2}:\d{2}\s*-\s*\d{1,2}:\d{2}(?:\s*,\s*\d{1,2}:\d{2}\s*-\s*\d{1,2}:\d{2})*)$/);
    if (!mDayTime && !mTimeOnly) return null;

    const days = mDayTime ? expandDays(mDayTime[1]) : new Set([0, 1, 2, 3, 4, 5, 6]);
      if (!days) return null;
      const ranges = parseTimeRanges(mDayTime ? mDayTime[2] : mTimeOnly[1]);
      if (!ranges) return null;

      matched = true;
      let ruleOpen = false;
      for (const [start, end] of ranges) {
        if (end >= start) {
          if (days.has(curDay) && curMins >= start && curMins < end) ruleOpen = true;
        } else if ((days.has(curDay) && curMins >= start) || (days.has(prevDay) && curMins < end)) {
          ruleOpen = true;
        }
      }
      if (ruleOpen) {
        status = true;
      } else if (days.has(curDay) && status === null) {
        status = false;
      }
    }
    // Nominatim: поиск по типу места внутри квадрата вокруг точки
    return matched ? (status === null ? false : status) : null;
  }

  async function nominatimQueryBox(lat, lon, q, radius, needPause) {
    if (needPause) await pause(1100);
    const dLat = radius / 111320;
    const dLon = radius / (111320 * Math.cos(lat * Math.PI / 180));
    const box = [lon - dLon, lat + dLat, lon + dLon, lat - dLat].map(v => v.toFixed(5)).join(',');
    const url = `https://openstreetmap.org{encodeURIComponent(lang())}&limit=40&bounded=1&viewbox=${box}&q=${encodeURIComponent(q)}`;
    const list = await getJSON(url, null, 10000);
    if (!Array.isArray(list)) throw new Error('nominatim_bad_response');

    const out = [];
    list.forEach(p => {
      const cat = p.category, typ = p.type;
      if (!((cat === 'amenity' && (typ === 'cafe' || typ === 'fuel' || typ === 'charging_station' || typ === 'parking')) ||
            (cat === 'shop' && /^(supermarket|convenience|mall)$/.test(typ)))) return;
      const a = p.address || {};
      const xt = p.extratags || {};
      const hasOwnStreet = Boolean(xt['addr:street'] || a.house_number);
      out.push({
        id: (p.osm_type || 'n') + '-' + p.osm_id,
        lat: +p.lat,
        lon: +p.lon,
        tags: Object.assign({}, xt, {
          amenity: cat === 'amenity' ? typ : undefined,
          shop: cat === 'shop' ? typ : undefined,
          name: p.name || xt.name,
          'addr:street': hasOwnStreet ? (xt['addr:street'] || a.road) : undefined,
          'addr:housenumber': a.house_number,
          _nearRoad: !hasOwnStreet && a.road ? a.road : undefined
        })
      });
    });
    return out;
  }

    async function nominatimQueryBox(lat, lon, q, radius, needPause) {
    if (needPause) await pause(1100);
    const dLat = radius / 111320, dLon = radius / (111320 * Math.cos(lat * Math.PI / 180));
    const box = [lon - dLon, lat + dLat, lon + dLon, lat - dLat].map(v => v.toFixed(5)).join(',');
    const nomHost = ['nominatim', 'openstreetmap', 'org'].join('.');
    const url = `https://${nomHost}/search?format=jsonv2&addressdetails=1&extratags=1&accept-language=${encodeURIComponent(lang())}&limit=40&bounded=1&viewbox=${box}&q=${encodeURIComponent(q)}`;
    const list = await getJSON(url, null, 10000);
    if (!Array.isArray(list)) throw new Error('nominatim_bad');
    const out = [];
    list.forEach(p => {
      const cat = p.category, typ = p.type;
      if (!((cat === 'amenity' && (typ === 'cafe' || typ === 'fuel' || typ === 'charging_station' || typ === 'parking')) || (cat === 'shop' && /^(supermarket|convenience|mall)$/.test(typ)))) return;
      const a = p.address || {}, xt = p.extratags || {};
      const hasOwnStreet = Boolean(xt['addr:street'] || a.house_number);
      out.push({
        id: (p.osm_type || 'n') + '-' + p.osm_id,
        lat: +p.lat,
        lon: +p.lon,
        tags: Object.assign({}, xt, {
          amenity: cat === 'amenity' ? typ : undefined,
          shop: cat === 'shop' ? typ : undefined,
          name: p.name || xt.name,
          'addr:street': hasOwnStreet ? (xt['addr:street'] || a.road) : undefined,
          'addr:housenumber': a.house_number,
          _nearRoad: !hasOwnStreet && a.road ? a.road : undefined
        })
      });
    });
    return out;
  }

    async function nominatimPlaces(lat, lon, type, radius) {
    const kinds = type === 'all' ? ['cafe', 'shop', 'fuel', 'ev', 'parking'] : [type];
    const out = [], failedKinds = [];
    let reqCount = 0, okCount = 0;
    for (const k of kinds) {
      const qs = NOMINATIM_Q[k] || [];
      let anyFailed = false;
      for (const q of qs) {
        try {
          if (radius > 500 && kinds.length === 1) {
            out.push(...await nominatimQueryBox(lat, lon, q, 500, reqCount++ > 0));
          }
          out.push(...await nominatimQueryBox(lat, lon, q, radius, reqCount++ > 0));
          okCount++;
        } catch (_) { anyFailed = true; }
      }
      if (anyFailed) failedKinds.push(k);
    }
    if (!okCount) throw new Error('nominatim');
    return { items: out, failedKinds };
  }
  



  async function overpassPlaces(lat, lon, type, radius) {
    const kinds = Array.isArray(type) ? type : (type === 'all' ? ['cafe', 'shop', 'fuel', 'ev', 'parking'] : [type]);
    const around = `(around:${radius},${lat},${lon})`;
    const filter = '[!"disused"][!"abandoned"][!"demolished"]["access"!="no"]';
    const parts = [];
    if (kinds.includes('cafe')) parts.push(`nwr["amenity"="cafe"]${filter}${around};`);
    if (kinds.includes('shop')) parts.push(`nwr["shop"~"^(supermarket|convenience|mall)$"]${filter}${around};`);
    if (kinds.includes('fuel')) parts.push(`nwr["amenity"="fuel"]${filter}${around};`);
    if (kinds.includes('ev')) parts.push(`nwr["amenity"="charging_station"]${filter}${around};`);
    if (kinds.includes('parking')) parts.push(`nwr["amenity"="parking"]${filter}${around};`);
    const query = `[out:json][timeout:20];(${parts.join('')});out center 1000;`;
    const opts = { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' }, body: 'data=' + encodeURIComponent(query) };
    const data = await Promise.any(OVERPASS.map(async u => {
      const json = await getJSON(u, opts, 30000);
      if (!json || json.error || !Array.isArray(json.elements)) throw new Error(json?.error || 'overpass_error');
      return json;
    }));
    return data.elements.map(el => ({ id: el.type + '-' + el.id, lat: el.lat ?? (el.center && el.center.lat), lon: el.lon ?? (el.center && el.center.lon), tags: el.tags || {} }))
      .filter(p => p.lat != null && p.lon != null);
  }
  


function deduplicatePlaces(places) {
const unique = [];
for (const p of places) {
const normName = (p.name || '').trim().toLowerCase();
const normBrand = (p.brand || '').trim().toLowerCase();
const isDup = unique.some(u => {
if (u.id === p.id) return true;
if (u.category !== p.category) return false;
if (distM(u.lat, u.lon, p.lat, p.lon) > 50) return false;
if (normBrand && u.brand && normBrand === u.brand.trim().toLowerCase()) return true;
if (normName && u.name && normName === u.name.trim().toLowerCase()) return true;
return false;
});
if (!isDup) unique.push(p);
}
return unique;
}

  const memo = {};
  async function fetchPlaces(lat, lon, type, radius) {
    const key = [lang(), type, radius, lat.toFixed(3), lon.toFixed(3)].join('|');
    if (memo[key] && Date.now() - memo[key].t < 600000) return memo[key].list;

    let raw = [];
    if (type === 'all') {
      try { raw = await overpassPlaces(lat, lon, 'all', radius); }
      catch (_) {
        try { raw = (await nominatimPlaces(lat, lon, 'all', radius)).items; }
        catch (__) { throw new Error(label('placesError')); }
      }
    } else {
      try {
        const nomRes = await nominatimPlaces(lat, lon, type, radius);
        raw = nomRes.items;
        if (nomRes.failedKinds.length) {
          try { raw.push(...await overpassPlaces(lat, lon, nomRes.failedKinds, radius)); } catch (_) {}
        }
      } catch (_) {
        try { raw = await overpassPlaces(lat, lon, type, radius); }
        catch (__) { throw new Error(label('placesError')); }
      }
    }


    const now = new Date();
    const mapped = raw.filter(p => !isClosedOrInactive(p.tags)).map(p => {
      const t = p.tags || {};
      const category = t.amenity === 'cafe' ? 'Кафе'
        : t.amenity === 'fuel' ? 'Заправка'
        : t.amenity === 'charging_station' ? 'Электрозаправка'
        : t.amenity === 'parking' ? 'Парковка'
        : 'Магазин';
      const singleKey = { 'Кафе': 'cafeSingle', 'Заправка': 'fuelSingle', 'Электрозаправка': 'evSingle', 'Парковка': 'parkingSingle' }[category] || 'shopSingle';
      const address = t['addr:street']
        ? `${t['addr:street']} ${t['addr:housenumber'] || ''}`.trim()
        : t._nearRoad ? `${label('nearStreet')} ${t._nearRoad}` : label('addressMissing');
      const hours = t.opening_hours || '';
      return {
        id: p.id, lat: p.lat, lon: p.lon,
        name: t['name:' + lang()] || t.name || t.brand || label(singleKey),
        brand: t.brand || '',
        category,
        access: t.access || '',
        fee: t.fee || '',
        parkingType: t.parking || '',
        hours,
        isOpen: parseOpenStatus(hours, now),
        address,
        distance: distM(lat, lon, p.lat, p.lon)
      };
    }).filter(p => p.distance <= radius).sort((a, b) => a.distance - b.distance);

    const list = [];
    for (const p of mapped) {
      const nName = (p.name || '').trim().toLowerCase();
      const nBrand = (p.brand || '').trim().toLowerCase();
      const dup = list.some(u => u.id === p.id || (u.category === p.category && distM(u.lat, u.lon, p.lat, p.lon) <= 50 && ((nBrand && u.brand && nBrand === u.brand.trim().toLowerCase()) || (nName && u.name && nName === u.name.trim().toLowerCase()))));
      if (!dup) list.push(p);
      if (list.length >= 60) break;
    }

    memo[key] = { t: Date.now(), list };
    return list;
  }

  async function fetchRoute(fromLat, fromLon, toLat, toLon) {
    const host = ['router', 'project-osrm', 'org'].join('.');
    const res = await fetch(`https://${host}/route/v1/driving/${fromLon},${fromLat};${toLon},${toLat}?overview=full&geometries=geojson`);
    if (!res.ok) throw new Error(label('routeError') + ` (${res.status})`);
    const data = await res.json();
    const route = data.routes && data.routes.at(0);
    if (!route) throw new Error(label('routeNotFound'));
    return {
      coords: route.geometry.coordinates.map(c => new Array(c.at(1), c.at(0))),
      distance: route.distance,
      mins: Math.max(1, Math.round(route.duration / 60))
    };
  }

  window.NearbyAPI = { ensureLeaflet, fmtDist, geocodeCity, fetchPlaces, fetchRoute, parseOpenStatus };
})();
