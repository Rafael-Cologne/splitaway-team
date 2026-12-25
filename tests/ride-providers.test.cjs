// Такси по странам (public/js/ride-providers.js): коды стран настоящие, ключевые страны — правильные сервисы
const assert = require('node:assert/strict');
const { PROVIDERS, forCountry } = require('../public/js/ride-providers.js');
const names = new Intl.DisplayNames(['en'], { type: 'region' });
const ids = new Set();
for (const p of PROVIDERS) {
  assert.ok(!ids.has(p.id), 'повтор id ' + p.id); ids.add(p.id);
  assert.ok(p.name && p.bg && p.fg, p.id + ': имя и цвета');
  assert.ok(!p.site || /^https:\/\//.test(p.site), p.id + ': сайт только https');
  assert.equal(new Set(p.countries).size, p.countries.length, p.id + ': страна дважды');
  for (const c of p.countries) assert.ok(/^[A-Z]{2}$/.test(c) && names.of(c) !== c, `${p.id}: неизвестный код страны ${c}`);
}
const has = (cc, list) => list.forEach(id => assert.ok(forCountry(cc).some(p => p.id === id), `${cc}: нет ${id}`));
const not = (cc, list) => list.forEach(id => assert.ok(!forCountry(cc).some(p => p.id === id), `${cc}: лишний ${id}`));
has('DE', ['uber', 'bolt', 'freenow']);
has('US', ['uber', 'lyft']); not('US', ['bolt', 'freenow']);
has('RS', ['yandexgo', 'cargo']); not('RS', ['uber']);
has('TH', ['grab', 'bolt']); not('TH', ['uber']);
has('CN', ['didi']); not('CN', ['uber']);
has('ES', ['uber', 'cabify', 'freenow']);
has('AE', ['uber', 'careem', 'bolt', 'yango']);
not('TZ', ['uber']); has('TZ', ['bolt']); // Uber ушёл из Танзании в январе 2026
assert.equal(forCountry('de').length, forCountry('DE').length, 'регистр кода не важен');
assert.deepEqual(forCountry(''), []); assert.deepEqual(forCountry('XX'), []);
console.log('ok: такси по странам —', PROVIDERS.length, 'сервисов,', new Set(PROVIDERS.flatMap(p => p.countries)).size, 'стран');
