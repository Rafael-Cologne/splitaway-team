// QA Bug Hunter — «Рядом», второй проход (develop 2714900). Каждый тест ПАДАЕТ, пока ошибка есть.
// Запуск: node nearby-repros-2.test.cjs [путь к nearby-api.js] [путь к nearby.js]
const fs = require('fs'), vm = require('vm'), path = require('path'), assert = require('assert');
const API = fs.readFileSync(process.argv[2] || path.join(__dirname, 'nearby-api.js'), 'utf8');
const UI = fs.readFileSync(process.argv[3] || path.join(__dirname, 'nearby.js'), 'utf8');
const HOME = { lat: 48.9325, lon: 9.4980 };
const off = (dLatM, dLonM) => ({ lat: HOME.lat + dLatM / 111320, lon: HOME.lon + dLonM / (111320 * Math.cos(HOME.lat * Math.PI / 180)) });

function load({ nominatim, overpass }) {
  const calls = [], pauses = [];
  const fetch = async (url, opts) => {
    calls.push(String(url));
    if (/nominatim/.test(url)) { if (nominatim === 'fail') return { ok: false, status: 429 }; return { ok: true, json: async () => nominatim(url) }; }
    if (/overpass/.test(url)) { if (overpass === 'fail') return { ok: false, status: 504 }; return { ok: true, json: async () => overpass(decodeURIComponent(String(opts.body).slice(5))) }; }
    throw new Error('unexpected ' + url);
  };
  const window = { STNearbyText: k => k };
  const ctx = { window, fetch, getLang: () => 'ru', AbortController, setTimeout: (f, ms) => { if (ms === 1100) pauses.push(ms); return setTimeout(f, 0); }, clearTimeout, console, document: {} };
  vm.createContext(ctx); vm.runInContext(API, ctx);
  return { api: window.NearbyAPI, calls, pauses };
}
const el = (type, id, p, tags) => ({ type, id, lat: type === 'node' ? p.lat : undefined, lon: type === 'node' ? p.lon : undefined, center: type !== 'node' ? p : undefined, tags });

const results = [];
async function t(name, fn) { try { await fn(); results.push(['PASS', name]); } catch (e) { results.push(['FAIL', name, e.message.split('\n')[0]]); } }

(async () => {
  // N1. Одно место, отмеченное в OSM дважды (точка + контур здания/площадки) → два одинаковых пункта в списке
  await t('Дубли: заправка, отмеченная точкой и контуром в 20 м друг от друга, показана один раз', async () => {
    const { api } = load({ nominatim: 'fail', overpass: () => ({ elements: [
      el('node', 11, off(300, 0), { amenity: 'fuel', name: 'Aral', brand: 'Aral' }),
      el('way', 12, off(318, 5), { amenity: 'fuel', name: 'Aral', brand: 'Aral', building: 'roof' }) ] }) });
    const list = await api.fetchPlaces(HOME.lat, HOME.lon, 'fuel', 2000);
    assert.equal(list.length, 1, 'в списке ' + list.length + ' заправки «Aral» в 20 м друг от друга: ' + JSON.stringify(list.map(p => p.id)));
  });

  // N2. Закрытые места других категорий (не только парковки): кафе/заправка «closed», «disused:amenity»
  for (const [label, tags] of [['кафе с opening_hours=closed', { amenity: 'cafe', name: 'Закрытое кафе', opening_hours: 'closed' }],
    ['заправка с disused=yes', { amenity: 'fuel', name: 'Старая заправка', disused: 'yes' }],
    ['зарядка с operational_status=closed', { amenity: 'charging_station', name: 'Сломанная зарядка', operational_status: 'closed' }]]) {
    await t('Не показывать ' + label, async () => {
      const { api } = load({ nominatim: 'fail', overpass: () => ({ elements: [el('node', 21, off(100, 0), tags), el('node', 22, off(400, 0), { amenity: tags.amenity, name: 'Рабочее' })] }) });
      const list = await api.fetchPlaces(HOME.lat, HOME.lon, 'all', 2000);
      assert.deepEqual(list.map(p => p.name), ['Рабочее'], 'показано: ' + JSON.stringify(list.map(p => p.name)));
    });
  }

  // N3. Нерабочее время: кафе, закрытое прямо сейчас, ничем не отличается от открытого
  await t('Часы работы: место, закрытое сейчас, помечено «закрыто» (а не только сырой строкой OSM)', async () => {
    const { api } = load({ nominatim: 'fail', overpass: () => ({ elements: [el('node', 31, off(100, 0), { amenity: 'cafe', name: 'Кафе', opening_hours: 'Mo-Fr 08:00-09:00' })] }) });
    const [p] = await api.fetchPlaces(HOME.lat, HOME.lon, 'cafe', 2000);
    assert.ok('openNow' in p || 'isOpen' in p, 'у места есть только строка часов «' + p.hours + '»: открыто ли оно сейчас, модуль не определяет');
  });

  // N4. Режим «Все» через Nominatim: 6 последовательных запросов с паузой 1,1 с → список не раньше чем через ~5,5 с
  await t('«Все»: список появляется без 5+ секунд обязательного ожидания', async () => {
    const { api, pauses, calls } = load({ nominatim: () => [], overpass: 'fail' });
    await api.fetchPlaces(HOME.lat, HOME.lon, 'all', 2000);
    const wait = pauses.length * 1.1;
    assert.ok(wait < 3, `запросов к Nominatim: ${calls.filter(u => /nominatim/.test(u)).length}, обязательные паузы: ${wait.toFixed(1)} с (плюс время ответов)`);
  });

  // N5. Подпись категории у одного места во множественном числе («Парковки • Бесплатная»)
  await t('Подпись категории у одного места — в единственном числе', async () => {
    const keys = eval(UI.match(/const NEAR_KEYS = (\[[^\]]*\])/)[1]);
    const ru = eval('(' + UI.match(/const NEAR_TEXT = (\{[\s\S]*?\n  \});/)[1] + ')').ru.split('|');
    const usesButtonLabel = /p\.category === 'Парковка' \? \{ c: '#34495e', e: '🅿️', label: ntxt\('parking'\) \}/.test(UI);
    assert.ok(!usesButtonLabel, `карточка места берёт подпись кнопки фильтра: «${ru[keys.indexOf('parking')]}», «${ru[keys.indexOf('fuel')]}», «${ru[keys.indexOf('shops')]}» — для одного места должно быть «Парковка», «Заправка», «Магазин»`);
  });

  // N7. Overpass отвечает 200 с {"error": "...banned..."} (так сейчас отвечают overpass-api.de и z.overpass-api.de
  //     для IP, попавшего в бан) → модуль показывает «Ничего не найдено» вместо ошибки
  await t('Overpass: ответ 200 с полем error — это ошибка, а не «мест нет»', async () => {
    const { api } = load({ nominatim: 'fail', overpass: () => ({ error: 'Your queries are permanently banned from overpass-api.de.' }) });
    let list = null, err = null;
    try { list = await api.fetchPlaces(HOME.lat, HOME.lon, 'parking', 2000); } catch (e) { err = e; }
    assert.ok(err, 'вместо ошибки вернулся пустой список (' + JSON.stringify(list) + ') — пользователь видит «Ничего не найдено»');
  });

  for (const r of results) console.log(r[0], '—', r[1] + (r[2] ? '\n      ' + r[2] : ''));
  const failed = results.filter(r => r[0] === 'FAIL').length;
  console.log(`\n${results.length - failed} passed, ${failed} failed`);
  process.exitCode = failed ? 1 : 0;
})();
