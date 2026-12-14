const { test, expect } = require('@playwright/test');
const { openApp, createTrip, deleteTrip } = require('./helpers');
const path = require('path');

// «Рядом»: откуда ищем и откуда строим маршрут. Внешние сервисы подменены:
// Leaflet — локальная копия, Photon (город поездки) → Дахау, Overpass/Nominatim → одна парковка, OSRM → запоминаем точку «откуда».
const DACHAU = { lat: 48.2599, lon: 11.4342 };
async function stubMaps(page, routeFrom) {
  const dist = path.dirname(require.resolve('leaflet/dist/leaflet.js'));
  await page.route(/unpkg\.com\/leaflet@1\.9\.4\/dist\/leaflet\.(js|css)/, r => r.fulfill({ path: path.join(dist, r.request().url().endsWith('.css') ? 'leaflet.css' : 'leaflet.js') }));
  await page.route(/tile\.openstreetmap\.org/, r => r.fulfill({ status: 204, body: '' }));
  await page.route(/photon\.komoot\.io/, r => r.fulfill({ json: { features: [{ geometry: { coordinates: [DACHAU.lon, DACHAU.lat] } }] } }));
  await page.route(/nominatim\.openstreetmap\.org\/search/, r => {
    const u = new URL(r.request().url()); const [w, n, e, s] = u.searchParams.get('viewbox').split(',').map(Number);
    return r.fulfill({ json: /parking/.test(u.searchParams.get('q')) ? [{ osm_type: 'node', osm_id: 1, lat: String((n + s) / 2 + 0.002), lon: String((w + e) / 2), category: 'amenity', type: 'parking', name: 'Тестовая парковка', address: {}, extratags: { fee: 'no' } }] : [] });
  });
  await page.route(/router\.project-osrm\.org/, r => {
    const m = r.request().url().match(/driving\/([-\d.]+),([-\d.]+);/); routeFrom.push({ lon: +m[1], lat: +m[2] });
    return r.fulfill({ json: { routes: [{ distance: 500, duration: 120, geometry: { coordinates: [[+m[1], +m[2]], [+m[1], +m[2] + 0.002]] } }] } });
  });
}

test.describe('«Рядом»: точка поиска и маршрут', () => {
  let trip;
  test.afterEach(async ({ baseURL }) => { await deleteTrip(trip, baseURL); trip = null; });

  test('без GPS поиск идёт от города поездки — и экран об этом честно говорит', async ({ page }) => {
    const from = []; await stubMaps(page, from);
    await openApp(page);
    trip = await createTrip(page, { name: 'nearby', members: ['Борис'] });
    await page.evaluate(() => { S.trip.dest = 'Dachau'; });
    await page.getByRole('button', { name: 'Главная' }).first().click();
    await page.getByRole('button', { name: 'Рядом' }).first().click();
    await page.locator('[data-t="parking"]').click();
    await expect(page.getByText('Тестовая парковка').first()).toBeVisible();
    // Пользователь должен видеть в списке/шапке, что расстояния — не от него, а от города поездки
    await expect(page.locator('#nb-ttl, .nb-bar, #nb-list').getByText(/Dachau|город поездки|не от вас/).first(),
      'на экране нет пометки, что поиск идёт от города поездки, а не от GPS').toBeVisible({ timeout: 3000 });
  });

  test('маршрут не строится от города поездки, когда GPS нет', async ({ page }) => {
    const from = []; await stubMaps(page, from);
    await openApp(page);
    trip = await createTrip(page, { name: 'nearbyroute', members: ['Борис'] });
    await page.evaluate(() => { S.trip.dest = 'Dachau'; });
    await page.getByRole('button', { name: 'Главная' }).first().click();
    await page.getByRole('button', { name: 'Рядом' }).first().click();
    await page.locator('[data-t="parking"]').click();
    await page.locator('.nb-go').first().click();
    await expect.poll(() => from.length).toBe(1);
    // Ошибка: маршрут «от меня» начинается в Дахау (центр поиска), хотя местоположение пользователя неизвестно
    expect(Math.abs(from[0].lat - DACHAU.lat) > 0.01 || Math.abs(from[0].lon - DACHAU.lon) > 0.01,
      `маршрут построен из точки ${from[0].lat.toFixed(4)}, ${from[0].lon.toFixed(4)} — это город поездки (Дахау), а не местоположение пользователя`).toBeTruthy();
  });
});
