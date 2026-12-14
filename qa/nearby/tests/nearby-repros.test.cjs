// QA Bug Hunter — «Рядом» (nearby-api.js, develop 2714900). Каждый тест ПАДАЕТ, пока ошибка есть.
// Запуск: node nearby-repros.test.cjs [путь к nearby-api.js]
const fs = require('fs'), vm = require('vm'), path = require('path'), assert = require('assert');
const SRC = fs.readFileSync(process.argv[2] || path.join(__dirname, 'nearby-api.js'), 'utf8');
const HOME = { lat: 48.9325, lon: 9.4980 }; // условная точка поиска (не адрес пользователя)
const off = (dLatM, dLonM) => ({ lat: HOME.lat + dLatM / 111320, lon: HOME.lon + dLonM / (111320 * Math.cos(HOME.lat * Math.PI / 180)) });

function load({ nominatim, overpass }) {
  const calls = [];
  const fetch = async (url, opts) => {
    calls.push(String(url));
    if (/nominatim/.test(url)) { if (nominatim === 'fail') return { ok: false, status: 429, json: async () => ({}) }; return { ok: true, json: async () => nominatim(url) }; }
    if (/overpass/.test(url)) { if (overpass === 'fail') return { ok: false, status: 504 }; return { ok: true, json: async () => overpass(decodeURIComponent(String(opts.body).slice(5))) }; }
    throw new Error('unexpected ' + url);
  };
  const window = { STNearbyText: k => k };
  const ctx = { window, fetch, getLang: () => 'ru', AbortController, setTimeout: (f, ms) => setTimeout(f, Math.min(ms, 1)), clearTimeout, console, URL, document: {} };
  vm.createContext(ctx); vm.runInContext(SRC, ctx);
  return { api: window.NearbyAPI, calls };
}
const osm = (id, p, tags) => ({ type: 'node', id, lat: p.lat, lon: p.lon, tags: Object.assign({ amenity: 'parking' }, tags) });
const nom = (id, p, extratags, extra) => Object.assign({ osm_type: 'node', osm_id: id, lat: String(p.lat), lon: String(p.lon), category: 'amenity', type: 'parking', name: '', address: {}, extratags }, extra || {});

const results = [];
async function t(name, fn) { try { await fn(); results.push(['PASS', name]); } catch (e) { results.push(['FAIL', name, e.message.split('\n')[0]]); } }

(async () => {
  // 1. Overpass: «out center 200» обрезает ответ ДО сортировки по расстоянию → ближайшая парковка теряется
  await t('Overpass: ближайшая парковка не теряется, когда вокруг больше 200 объектов', async () => {
    const far = Array.from({ length: 250 }, (_, i) => osm(1000 + i, off(3000 + i * 10, 0), {}));
    const near = osm(1, off(100, 0), { name: 'Ближняя' });
    const { api } = load({ nominatim: 'fail', overpass: q => { assert.match(q, /out center 200/); return { elements: [...far, near].slice(0, 200) }; } });
    const list = await api.fetchPlaces(HOME.lat, HOME.lon, 'parking', 5000);
    assert.equal(list[0] && list[0].name, 'Ближняя', 'первой должна быть парковка в 100 м, а пришла: ' + (list[0] && Math.round(list[0].distance) + ' м'));
  });

  // 2. Nominatim: limit=40 по «важности», не по расстоянию → ближайшая может не попасть
  await t('Nominatim: ближайшая парковка не теряется при limit=40', async () => {
    const { api, calls } = load({ nominatim: url => { assert.match(url, /limit=40/); const items = Array.from({ length: 40 }, (_, i) => nom(2000 + i, off(1500 + i * 5, 0))); return items; }, overpass: 'fail' });
    const list = await api.fetchPlaces(HOME.lat, HOME.lon, 'parking', 2000);
    // реальной парковки в 120 м нет в ответе Nominatim (41-я по важности) — модуль не может её показать
    assert.ok(list.some(p => p.distance < 200), 'ближайшая в списке — ' + Math.round(list[0].distance) + ' м; объекты дальше 40-го по важности не запрашиваются');
  });

  // 3. Закрытые / заброшенные объекты показываются как действующие
  for (const [label, tags] of [['access=no', { access: 'no' }], ['disused=yes', { disused: 'yes' }], ['abandoned=yes', { abandoned: 'yes' }],
    ['opening_hours=closed', { opening_hours: 'closed' }], ['end_date в прошлом', { end_date: '2020-01-01' }], ['parking=street_side (обочина, не площадка)', { parking: 'street_side' }]]) {
    await t(`Overpass: не показывать парковку с ${label} в «Все парковки»`, async () => {
      const { api } = load({ nominatim: 'fail', overpass: () => ({ elements: [osm(1, off(100, 0), tags), osm(2, off(300, 0), { name: 'Обычная' })] }) });
      const list = await api.fetchPlaces(HOME.lat, HOME.lon, 'parking', 2000);
      assert.deepEqual(list.map(p => p.name), ['Обычная'], 'показано: ' + JSON.stringify(list.map(p => p.name)));
    });
  }

  // 4. «Адрес» парковки = ближайшая улица из Nominatim, хотя у объекта нет addr:street
  await t('Nominatim: улица, подставленная поиском, не выдаётся за адрес парковки', async () => {
    const { api } = load({ nominatim: () => [nom(5, off(450, 0), {}, { address: { road: 'Lutzenbergstraße', village: 'Hohnweiler' } })], overpass: 'fail' });
    const [p] = await api.fetchPlaces(HOME.lat, HOME.lon, 'parking', 2000);
    assert.notEqual(p.address, 'Lutzenbergstraße', 'показан адрес «' + p.address + '», хотя у парковки нет своего адреса (это ближайшая улица по расчёту Nominatim)');
  });

  // 5. Один и тот же объект → разный результат в зависимости от источника (частная парковка)
  await t('Источник не меняет набор: частная парковка одинаково видна/скрыта через Nominatim и Overpass', async () => {
    const P = off(200, 0);
    const a = load({ nominatim: () => [nom(7, P, {}), nom(8, off(300, 0), {})], overpass: 'fail' });
    const b = load({ nominatim: 'fail', overpass: () => ({ elements: [osm(7, P, { access: 'private' }), osm(8, off(300, 0), {})] }) });
    const la = await a.api.fetchPlaces(HOME.lat, HOME.lon, 'parking', 2000), lb = await b.api.fetchPlaces(HOME.lat, HOME.lon, 'parking', 2000);
    // Nominatim отдаёт в extratags не все теги: access может не прийти → частная парковка попадает в «общественные»
    assert.equal(la.find(p => p.id === 'node-7').access, lb.find(p => p.id === 'node-7').access, 'access по Nominatim: «' + la.find(p => p.id === 'node-7').access + '», по Overpass: «private»');
  });

  // 6. Сбой одного запроса Nominatim не должен незаметно урезать список (режим «Все»)
  await t('«Все»: если часть запросов Nominatim упала, недостающие категории добираются из Overpass', async () => {
    let n = 0;
    const { api } = load({ nominatim: url => { n++; if (/q=parking/.test(url)) throw new Error('429'); return []; },
      overpass: () => ({ elements: [osm(9, off(150, 0), { name: 'Парковка из Overpass' })] }) });
    const list = await api.fetchPlaces(HOME.lat, HOME.lon, 'all', 2000);
    assert.ok(list.some(p => p.name === 'Парковка из Overpass'), 'парковок в списке нет: запрос «parking» упал, но остальные прошли — Overpass не спрашивается');
  });

  // 7. Маршрут: ошибка сервера маршрутов превращается в «маршрут не найден», а не в понятную ошибку сети
  await t('fetchRoute: HTTP-ошибка сервера маршрутов распознаётся', async () => {
    const window = { STNearbyText: k => k };
    const ctx = { window, fetch: async () => ({ ok: false, status: 429, json: async () => ({ message: 'Too Many Requests' }) }), getLang: () => 'ru', AbortController, setTimeout, clearTimeout, console, document: {} };
    vm.createContext(ctx); vm.runInContext(SRC, ctx);
    await assert.rejects(() => window.NearbyAPI.fetchRoute(1, 1, 2, 2), e => e.message !== 'routeNotFound', 'HTTP 429 показан как «маршрут не найден»');
  });

  for (const r of results) console.log(r[0], '—', r[1] + (r[2] ? '\n      ' + r[2] : ''));
  const failed = results.filter(r => r[0] === 'FAIL').length;
  console.log(`\n${results.length - failed} passed, ${failed} failed`);
  process.exitCode = failed ? 1 : 0;
})();
