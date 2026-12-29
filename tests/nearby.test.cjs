// Обновлённые unit-тесты модуля «Рядом» (nearby-api.js и nearby.js)
// Запуск: npm test (или node tests/nearby.test.cjs [путь к nearby-api.js] [путь к nearby.js])
// Автор тестов: Александр (ветка qa/nearby-tests)
const fs = require('fs'), vm = require('vm'), path = require('path'), assert = require('assert');
const API_SRC = fs.readFileSync(process.argv[2] || path.join(__dirname, '../public/js/modules/nearby-api.js'), 'utf8');
const UI_SRC = fs.readFileSync(process.argv[3] || path.join(__dirname, '../public/js/modules/nearby.js'), 'utf8');
const HOME = { lat: 48.9325, lon: 9.4980 };
const off = (dLatM, dLonM) => ({
  lat: HOME.lat + dLatM / 111320,
  lon: HOME.lon + dLonM / (111320 * Math.cos(HOME.lat * Math.PI / 180))
});

function load({ nominatim, overpass }) {
  const calls = [], pauses = [];
  const fetch = async (url, opts) => {
    calls.push(String(url));
    if (/nominatim/.test(url)) {
      if (nominatim === 'fail') return { ok: false, status: 429, json: async () => ({}) };
      return { ok: true, json: async () => nominatim(url) };
    }
    if (/overpass/.test(url)) {
      if (overpass === 'fail') return { ok: false, status: 504 };
      return { ok: true, json: async () => overpass(decodeURIComponent(String(opts.body).slice(5))) };
    }
    throw new Error('unexpected ' + url);
  };
  const window = {
    STNearbyText: k => ({
      nearStreet: 'рядом с',
      addressMissing: 'Адрес не указан',
      placesError: 'Ошибка загрузки мест',
      routeError: 'Ошибка сервера маршрутов',
      routeNotFound: 'Маршрут не найден',
      parkingSingle: 'Парковка'
    }[k] || k)
  };
  const ctx = {
    window,
    fetch,
    getLang: () => 'ru',
    AbortController,
    setTimeout: (f, ms) => { if (ms === 1100) pauses.push(ms); return setTimeout(f, 0); },
    clearTimeout,
    console,
    URL,
    document: {}
  };
  vm.createContext(ctx);
  vm.runInContext(API_SRC, ctx);
  return { api: window.NearbyAPI, calls, pauses };
}

const osm = (id, p, tags, type = 'node') => ({
  type,
  id,
  lat: type === 'node' ? p.lat : undefined,
  lon: type === 'node' ? p.lon : undefined,
  center: type !== 'node' ? p : undefined,
  tags: Object.assign({ amenity: 'parking' }, tags)
});
const nom = (id, p, extratags, extra) => Object.assign({
  osm_type: 'node',
  osm_id: id,
  lat: String(p.lat),
  lon: String(p.lon),
  category: 'amenity',
  type: 'parking',
  name: '',
  address: {},
  extratags
}, extra || {});

const results = [];
async function t(name, fn) {
  try { await fn(); results.push(['PASS', name]); }
  catch (e) { results.push(['FAIL', name, e.message.split('\n')[0]]); }
}

(async () => {
  // 1. Overpass: лимит увеличен до 1000 и сортировка идёт по расстоянию
  await t('Overpass: ближайшая парковка не теряется при большом числе объектов', async () => {
    const far = Array.from({ length: 250 }, (_, i) => osm(1000 + i, off(3000 + i * 10, 0), {}));
    const near = osm(1, off(100, 0), { name: 'Ближняя' });
    const { api } = load({
      nominatim: 'fail',
      overpass: q => {
        assert.match(q, /out center 1000/);
        return { elements: [...far, near] };
      }
    });
    const list = await api.fetchPlaces(HOME.lat, HOME.lon, 'parking', 5000);
    assert.equal(list[0]?.name, 'Ближняя');
  });

  // 2. Nominatim: при радиусе > 500 м выполняется внутренний запрос 500 м для ближайших объектов
  await t('Nominatim: ближайшая парковка находится благодаря запросу малого радиуса 500 м', async () => {
    const { api, calls } = load({
      nominatim: url => {
        const u = new URL(url);
        const [w, , e] = u.searchParams.get('viewbox').split(',').map(Number);
        const isInner = (e - w) < 0.02;
        if (isInner) return [nom(1, off(120, 0), {}, { name: 'Ближняя 120м' })];
        return Array.from({ length: 40 }, (_, i) => nom(2000 + i, off(1500 + i * 5, 0)));
      },
      overpass: 'fail'
    });
    const list = await api.fetchPlaces(HOME.lat, HOME.lon, 'parking', 2000);
    assert.equal(calls.filter(u => /nominatim/.test(u)).length, 2);
    assert.equal(list[0]?.name, 'Ближняя 120м');
  });

  // 3. Фильтрация закрытых и заброшенных мест всех категорий
  for (const [label, tags] of [
    ['access=no', { amenity: 'parking', access: 'no' }],
    ['disused=yes', { amenity: 'fuel', disused: 'yes' }],
    ['disused:amenity=cafe', { 'disused:amenity': 'cafe' }],
    ['abandoned=yes', { amenity: 'parking', abandoned: 'yes' }],
    ['opening_hours=closed', { amenity: 'cafe', opening_hours: 'closed' }],
    ['operational_status=closed', { amenity: 'charging_station', operational_status: 'closed' }],
    ['end_date в прошлом', { amenity: 'parking', end_date: '2020-01-01' }]
  ]) {
    await t(`Фильтрация недействующих объектов: ${label}`, async () => {
      const { api } = load({
        nominatim: 'fail',
        overpass: () => ({ elements: [osm(1, off(100, 0), tags), osm(2, off(300, 0), { amenity: 'parking', name: 'Рабочая' })] })
      });
      const list = await api.fetchPlaces(HOME.lat, HOME.lon, 'all', 2000);
      assert.deepEqual(list.map(p => p.name), ['Рабочая']);
    });
  }

  // 4. Обочина (parking=street_side) не скрывается, а получает parkingType='street_side' для пометки «уличная»
  await t('Обочина (parking=street_side) сохраняется с признаком street_side', async () => {
    const { api } = load({
      nominatim: 'fail',
      overpass: () => ({ elements: [osm(1, off(100, 0), { name: 'Парковка у дороги', parking: 'street_side' })] })
    });
    const [p] = await api.fetchPlaces(HOME.lat, HOME.lon, 'parking', 2000);
    assert.equal(p?.parkingType, 'street_side');
  });

  // 5. Подставленная Nominatim улица помечается как «рядом с ...», а не как точный адрес
  await t('Nominatim: подставленная улица отображается с префиксом «рядом с»', async () => {
    const { api } = load({
      nominatim: () => [nom(5, off(450, 0), {}, { address: { road: 'Lutzenbergstraße', village: 'Hohnweiler' } })],
      overpass: 'fail'
    });
    const [p] = await api.fetchPlaces(HOME.lat, HOME.lon, 'parking', 2000);
    assert.equal(p.address, 'рядом с Lutzenbergstraße');
  });

  // 6. Дедупликация: точка + контур одного объекта ближе 50 м объединяются
  await t('Дубли: точка и контур заправки Aral ближе 50 м объединяются в один элемент', async () => {
    const { api } = load({
      nominatim: 'fail',
      overpass: () => ({
        elements: [
          osm(11, off(300, 0), { amenity: 'fuel', name: 'Aral', brand: 'Aral' }, 'node'),
          osm(12, off(318, 5), { amenity: 'fuel', name: 'Aral', brand: 'Aral', building: 'roof' }, 'way')
        ]
      })
    });
    const list = await api.fetchPlaces(HOME.lat, HOME.lon, 'fuel', 2000);
    assert.equal(list.length, 1);
  });

  // 7. Частичный сбой Nominatim добирается из Overpass
  await t('Частичный сбой Nominatim: упавшая категория добирается из Overpass', async () => {
    const { api } = load({
      nominatim: url => {
        if (/mall/.test(url)) throw new Error('429');
        return [];
      },
      overpass: () => ({ elements: [osm(9, off(150, 0), { shop: 'mall', name: 'ТЦ из Overpass' })] })
    });
    const list = await api.fetchPlaces(HOME.lat, HOME.lon, 'shop', 2000);
    assert.ok(list.some(p => p.name === 'ТЦ из Overpass'));
  });

  // 8. Overpass: ответ HTTP 200 с полем error считается ошибкой, а не пустым списком
  await t('Overpass: ответ 200 с полем error отклоняется и вызывает ошибку загрузки', async () => {
    const { api } = load({
      nominatim: 'fail',
      overpass: () => ({ error: 'Your queries are permanently banned from overpass-api.de.' })
    });
    await assert.rejects(() => api.fetchPlaces(HOME.lat, HOME.lon, 'parking', 2000), /Ошибка загрузки мест/);
  });

  // 9. fetchRoute распознаёт HTTP-ошибки сервера маршрутов
  await t('fetchRoute: HTTP 429 распознаётся как ошибка сервера маршрутов', async () => {
    const window = { STNearbyText: k => (k === 'routeError' ? 'Ошибка сервера маршрутов' : k) };
    const ctx = {
      window,
      fetch: async () => ({ ok: false, status: 429, json: async () => ({}) }),
      getLang: () => 'ru',
      AbortController,
      setTimeout,
      clearTimeout,
      console,
      document: {}
    };
    vm.createContext(ctx);
    vm.runInContext(API_SRC, ctx);
    await assert.rejects(() => window.NearbyAPI.fetchRoute(1, 1, 2, 2), /Ошибка сервера маршрутов \(429\)/);
  });

  // 10. Статус «Открыто / Закрыто» (parseOpenStatus)
  await t('parseOpenStatus: корректно определяет открыто/закрыто и ночные смены', async () => {
    const { api } = load({ nominatim: () => [], overpass: 'fail' });
    // Среда 10:30
    const wedMorning = new Date('2026-12-16T10:30:00');
    // Среда 21:00
    const wedEvening = new Date('2026-12-16T21:00:00');
    // Воскресенье 12:00
    const sunNoon = new Date('2026-12-20T12:00:00');

    assert.equal(api.parseOpenStatus('24/7', sunNoon), true);
    assert.equal(api.parseOpenStatus('Mo-Fr 08:00-18:00', wedMorning), true);
    assert.equal(api.parseOpenStatus('Mo-Fr 08:00-18:00', wedEvening), false);
    assert.equal(api.parseOpenStatus('Mo-Fr 08:00-18:00', sunNoon), false);
    assert.equal(api.parseOpenStatus('Mo-Su 20:00-02:00', wedEvening), true);
    assert.equal(api.parseOpenStatus('PH off; sunrise-sunset', wedMorning), null);
  });

  // 11. Подпись категории в единственном числе в UI
  await t('UI: карточка места использует подпись категории в единственном числе', async () => {
    const keys = eval(UI_SRC.match(/const NEAR_KEYS = (\[[\s\S]*?\]);/)[1]);
    const ru = eval('(' + UI_SRC.match(/const NEAR_TEXT = (\{[\s\S]*?\n  \});/)[1] + ')').ru.split('|');
assert.equal(ru[keys.indexOf('parkingSingle')], 'Парковка');
assert.equal(ru[keys.indexOf('fuelSingle')], 'Заправка');
assert.equal(ru[keys.indexOf('shopSingle')], 'Магазин');
assert.equal(ru[keys.indexOf('streetSide')], 'уличная');
assert.equal(ru[keys.indexOf('openNow')], 'Открыто');
assert.equal(ru[keys.indexOf('closedNow')], 'Закрыто');
});
for (const r of results) console.log(r[0], '—', r[1] + (r[2] ? '\n      ' + r[2] : ''));
const failed = results.filter(r => r[0] === 'FAIL').length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
})();