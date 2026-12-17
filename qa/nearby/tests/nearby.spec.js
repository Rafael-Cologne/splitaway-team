const { test, expect } = require('@playwright/test');
const path = require('path');

const APP_URL = process.env.APP_URL || 'http://localhost:3000';
const DACHAU = { lat: 48.2599, lon: 11.4342 };

async function openDemo(page) {
  await page.goto(APP_URL);
  const nextBtn = page.getByRole('button', { name: 'Далее' });
  if (await nextBtn.isVisible({ timeout: 1500 }).catch(() => false)) {
    await nextBtn.click();
  }
}

async function stubMaps(page, { routeFrom = [], searchCenters = [], geoBehavior = 'deny' } = {}) {
     await page.route(/unpkg\.com\/leaflet@1\.9\.4\/dist\/leaflet\.css/, r =>
    r.fulfill({ contentType: 'text/css', body: '' })
  );
  await page.route(/unpkg\.com\/leaflet@1\.9\.4\/dist\/leaflet\.js/, r =>
    r.fulfill({
      contentType: 'application/javascript',
      body: `window.L = {
        map: () => ({ setView(){ return this; }, invalidateSize(){}, removeLayer(){}, fitBounds(){}, flyTo(){}, on(){} }),
        tileLayer: () => ({ addTo(){ return this; } }),
        layerGroup: () => ({ addTo(){ return this; }, clearLayers(){} }),
        circle: () => ({ addTo(){ return this; }, getBounds(){ return {}; } }),
        circleMarker: () => ({ addTo(){ return this; }, bindPopup(){ return this; } }),
        divIcon: () => ({}),
        marker: () => ({ bindPopup(){ return this; }, addTo(){ return this; }, on(){ return this; }, openPopup(){} }),
        polyline: () => ({ addTo(){ return this; }, getBounds(){ return {}; } })
      };`
    })
  );

  await page.route(/tile\.openstreetmap\.org/, r => r.fulfill({ status: 204, body: '' }));
  await page.route(/photon\.komoot\.io/, r =>
    r.fulfill({ json: { features: [{ geometry: { coordinates: [DACHAU.lon, DACHAU.lat] } }] } })
  );
  await page.route(/nominatim\.openstreetmap\.org\/search/, r => {
    const u = new URL(r.request().url());
    const [w, n, e, s] = u.searchParams.get('viewbox').split(',').map(Number);
    searchCenters.push({ lat: (n + s) / 2, lon: (w + e) / 2, q: u.searchParams.get('q') });
    return r.fulfill({
      json: /parking/.test(u.searchParams.get('q'))
        ? [{
            osm_type: 'node',
            osm_id: 1,
            lat: String((n + s) / 2 + 0.002),
            lon: String((w + e) / 2),
            category: 'amenity',
            type: 'parking',
            name: 'Тестовая парковка',
            address: {},
            extratags: { fee: 'no' }
          }]
        : []
    });
  });
  await page.route(/overpass-api\.de|overpass\.private\.coffee/, r =>
    r.fulfill({ json: { elements: [] } })
  );
  await page.route(/router\.project-osrm\.org/, r => {
    const m = r.request().url().match(/driving\/([-\d.]+),([-\d.]+);/);
    routeFrom.push({ lon: +m[1], lat: +m[2] });
    return r.fulfill({
      json: {
        routes: [{
          distance: 500,
          duration: 120,
          geometry: { coordinates: [[+m[1], +m[2]], [+m[1], +m[2] + 0.002]] }
        }]
      }
    });
  });

  await page.addInitScript(({ mode, tripDest }) => {
    localStorage.setItem('sw_lang', 'ru');
    window.__geoCalls = [];
    if (tripDest) {
      // Перехватываем регистрацию сервиса nearby и подставляем ctx.trip.dest = tripDest
      const origWait = setInterval(() => {
        if (window.STHub && window.STHub.registerService && !window.STHub.__patched) {
          window.STHub.__patched = true;
          const origReg = window.STHub.registerService.bind(window.STHub);
          window.STHub.registerService = (id, fn) => {
            if (id === 'nearby') {
              return origReg(id, ctx => {
                ctx.trip = Object.assign({}, ctx.trip, { dest: tripDest });
                return fn(ctx);
              });
            }
            return origReg(id, fn);
          };
          clearInterval(origWait);
        }
      }, 10);
    }
    navigator.geolocation.getCurrentPosition = (_ok, err, opts) => {
      window.__geoCalls.push(opts);
      if (mode === 'slow') {
        setTimeout(() => err && err({ code: 3, message: 'Timeout' }), 600);
      } else {
        err && err({ code: 1, message: 'Denied' });
      }
    };
  }, { mode: geoBehavior, tripDest: arguments[1]?.tripDest || '' });

}

test.describe('«Рядом»: геолокация, таймаут GPS, маршруты и фильтры', () => {
  test('без GPS и без места поездки модуль не ищет вокруг Берлина, а просит выбрать точку', async ({ page }) => {
    const searchCenters = [];
    await stubMaps(page, { searchCenters, geoBehavior: 'deny' });
    await openDemo(page);
    await page.evaluate(() => { if (window.S?.trip) S.trip.dest = ''; });
    await page.getByRole('button', { name: 'Рядом' }).first().click();

    await expect(page.getByText('Включите геолокацию или нажмите на карту')).toBeVisible();
    expect(searchCenters.length).toBe(0);
  });

    test('без GPS поиск идёт от города поездки и плашка явно сообщает об этом', async ({ page }) => {
    await stubMaps(page, { geoBehavior: 'deny', tripDest: 'Dachau' });
    await openDemo(page);
    await page.getByRole('button', { name: 'Рядом' }).first().click();
    await page.locator('[data-t="parking"]').click();

    await expect(page.getByText('Тестовая парковка').first()).toBeVisible();
    await expect(page.locator('#nb-origin')).toContainText('Поиск от города поездки: Dachau');
  });

  test('маршрут не строится от города поездки при отсутствии GPS', async ({ page }) => {
    const routeFrom = [];
    await stubMaps(page, { routeFrom, geoBehavior: 'deny', tripDest: 'Dachau' });
    await openDemo(page);
    await page.getByRole('button', { name: 'Рядом' }).first().click();
    await page.locator('[data-t="parking"]').click();
    await page.locator('.nb-go').first().click();

    await expect(page.getByText('Для построения маршрута включите геолокацию')).toBeVisible();
    expect(routeFrom.length).toBe(0);
  });

  

  test('выбор времени ожидания GPS (20 с) передаётся в getCurrentPosition', async ({ page }) => {
    await stubMaps(page, { geoBehavior: 'deny' });
    await openDemo(page);

    await page.getByRole('button', { name: 'Рядом' }).first().click();

    await page.locator('#nb-gpst').selectOption('20000');
    await page.getByRole('button', { name: 'Найти меня' }).click();

    const lastTimeout = await page.evaluate(() => window.__geoCalls.at(-1)?.timeout);
    expect(lastTimeout).toBe(20000);
  });
});
