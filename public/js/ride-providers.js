// ============================================================
// Такси и сервисы поездок по странам — для плитки «Транспорт»
// ------------------------------------------------------------
// Коды стран — ISO 3166-1 alpha-2. Данные сверены в декабре 2026:
//   Uber, Bolt, Grab, DiDi, Cabify, inDrive, Yango, Careem, Yandex Go и местные сервисы — по справочнику
//   bento.travel/apps/* (страницы сервисов, декабрь 2026); FREENOW by Lyft — 9 стран (lyft.com, TechCrunch),
//   Lyft — США и Канада; Bolt в Германии, Испании, Канаде и Непале — по новостям компании.
// Проверять раз в полгода: сервисы приходят и уходят (например, Uber ушёл из Танзании в январе 2026).
// ============================================================
(function (root) {
  'use strict';
  const C = s => s.split(' ');
  // site — официальный сайт; android — пакет приложения в Google Play (если известен точно)
  const PROVIDERS = [
    { id: 'uber', name: 'Uber', bg: '#000', fg: '#fff', site: 'https://www.uber.com/',
      countries: C('US CA MX PR AR BO BR CL CO CR DO EC GT JM PA PY PE UY BB AT BE HR CZ DK EE FI FR DE GR HU IE IT LT MT NL NO PL PT RO SK SI ES SE CH GB UA TR KZ BH EG JO MA QA SA AE GH KE NG ZA IN BD LK NP HK MO JP KR TW AU NZ') },
    { id: 'bolt', name: 'Bolt', bg: '#34d186', fg: '#fff', site: 'https://bolt.eu/', android: 'ee.mtakso.client', ios: 'https://apps.apple.com/app/id675033630',
      countries: C('AT BE HR CZ DK EE FI FR DE GR HU IE LV LT MT NL NO PL PT RO SK ES SE CH GB UA GE PY CA SA AE MA GH KE NG TZ ZA MY TH TW NP NZ') },
    { id: 'freenow', name: 'FREENOW', bg: '#c8102e', fg: '#fff', site: 'https://www.free-now.com/',
      countries: C('AT FR DE GR IE IT PL ES GB') },
    { id: 'lyft', name: 'Lyft', bg: '#ff00bf', fg: '#fff', site: 'https://www.lyft.com/', countries: C('US CA') },
    { id: 'grab', name: 'Grab', bg: '#00b14f', fg: '#fff', site: 'https://www.grab.com/', countries: C('KH ID MY MM PH SG TH VN') },
    { id: 'gojek', name: 'Gojek', bg: '#00aa13', fg: '#fff', site: 'https://www.gojek.com/', countries: C('ID SG') },
    { id: 'didi', name: 'DiDi', bg: '#ff7d41', fg: '#fff', site: 'https://web.didiglobal.com/', countries: C('CN MX AR CL CO CR DO EC PA PE EG AU NZ') },
    { id: 'cabify', name: 'Cabify', bg: '#7350ff', fg: '#fff', site: 'https://cabify.com/', countries: C('ES AR CL CO PE UY') },
    { id: 'indrive', name: 'inDrive', bg: '#c1f11d', fg: '#141414', site: 'https://indrive.com/', countries: C('BD BO CO DO EC EG GH GT IN ID KZ KE KG MA NP NG PK PE PH') },
    { id: 'yango', name: 'Yango', bg: '#ff2d1a', fg: '#fff', site: 'https://yango.com/', countries: C('BO ET GH GT IL NP OM PK AE') },
    { id: 'careem', name: 'Careem', bg: '#00e784', fg: '#003a26', site: 'https://www.careem.com/', countries: C('BH EG JO MA SA AE') },
    { id: 'yandexgo', name: 'Yandex Go', bg: '#fc3', fg: '#000', site: 'https://go.yandex/', countries: C('RU BY GE KZ KG RS UZ') },
    // местные сервисы, которые советуют там, где Uber нет (bento.travel, декабрь 2026)
    { id: 'cargo', name: 'CAR:GO', bg: '#1d1d1b', fg: '#ffd400', countries: C('RS') },
    { id: 'gett', name: 'Gett', bg: '#ffcf00', fg: '#000', site: 'https://gett.com/', countries: C('IL') },
    { id: 'pathao', name: 'Pathao', bg: '#e8202a', fg: '#fff', site: 'https://pathao.com/', countries: C('BD NP') },
    { id: 'angkas', name: 'Angkas', bg: '#00a4e4', fg: '#fff', site: 'https://angkas.com/', countries: C('PH') },
    { id: 'passapp', name: 'PassApp', bg: '#f7b500', fg: '#000', countries: C('KH') },
    { id: 'xanhsm', name: 'Xanh SM', bg: '#00b2a9', fg: '#fff', countries: C('VN LA') },
    { id: 'be', name: 'Be', bg: '#fbc02d', fg: '#000', countries: C('VN') },
    { id: 'mytaxi', name: 'MyTaxi', bg: '#ffd500', fg: '#000', countries: C('UZ') },
    { id: 'hreyfill', name: 'Hreyfill', bg: '#ffcc00', fg: '#000', site: 'https://hreyfill.is/', countries: C('IS') },
    { id: 'bykea', name: 'Bykea', bg: '#00b050', fg: '#fff', countries: C('PK') }
  ];
  // где нет ни одного сервиса из списка — подсказка искать такси на карте
  function forCountry(cc) {
    const c = String(cc || '').toUpperCase();
    return c ? PROVIDERS.filter(p => p.countries.includes(c)) : [];
  }
  const api = { PROVIDERS, forCountry };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.STRides = api;
})(typeof window !== 'undefined' ? window : globalThis);
