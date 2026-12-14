const { test, expect } = require('@playwright/test');
const { openApp, createTrip, deleteTrip } = require('./helpers');
const path = require('path');

const BERLIN = { lat: 52.52, lon: 13.405 };
async function stubMaps(page, centers) {
  const dist = path.dirname(require.resolve('leaflet/dist/leaflet.js'));
  await page.route(/unpkg\.com\/leaflet@1\.9\.4\/dist\/leaflet\.(js|css)/, r => r.fulfill({ path: path.join(dist, r.request().url().endsWith('.css') ? 'leaflet.css' : 'leaflet.js') }));
  await page.route(/tile\.openstreetmap\.org/, r => r.fulfill({ status: 204, body: '' }));
  await page.route(/photon\.komoot\.io/, r => r.fulfill({ json: { features: [] } }));
  await page.route(/nominatim\.openstreetmap\.org\/search/, r => {
    const u = new URL(r.request().url()); const [w, n, e, s] = u.searchParams.get('viewbox').split(',').map(Number);
    centers.push({ lat: (n + s) / 2, lon: (w + e) / 2, q: u.searchParams.get('q') });
    return r.fulfill({ json: [] });
  });
}

test.describe('«Рядом»: второй проход', () => {
  let trip;
  test.afterEach(async ({ baseURL }) => { await deleteTrip(trip, baseURL); trip = null; });

  test('нет GPS и нет места поездки: модуль не ищет молча вокруг Берлина', async ({ page }) => {
    const centers = []; await stubMaps(page, centers);
    await openApp(page);
    trip = await createTrip(page, { name: 'nearbyberlin', members: ['Борис'] });
    await page.getByRole('button', { name: 'Главная' }).first().click();
    await page.getByRole('button', { name: 'Рядом' }).first().click();
    await expect.poll(() => centers.length, { timeout: 15000 }).toBeGreaterThan(0);
    const c = centers[0];
    expect(Math.abs(c.lat - BERLIN.lat) > 0.05 || Math.abs(c.lon - BERLIN.lon) > 0.05,
      `поиск идёт вокруг ${c.lat.toFixed(3)}, ${c.lon.toFixed(3)} — это Берлин по умолчанию, хотя пользователь может быть где угодно`).toBeTruthy();
  });

  test('нажатие «Парковки» во время загрузки экрана не теряется', async ({ page }) => {
    const centers = []; await stubMaps(page, centers);
    await openApp(page);
    trip = await createTrip(page, { name: 'nearbyclick', members: ['Борис'] });
    await page.getByRole('button', { name: 'Главная' }).first().click();
    await page.getByRole('button', { name: 'Рядом' }).first().click();
    await page.locator('[data-t="parking"]').click(); // экран ещё ждёт GPS и карту
    await expect.poll(() => centers.length, { timeout: 15000 }).toBeGreaterThan(0);
    await page.waitForTimeout(500);
    await expect(page.locator('[data-t="parking"]'), 'кнопка «Парковки» не выбрана — нажатие во время загрузки потерялось').not.toHaveClass(/st-btn-g/);
    await expect(page.locator('#nb-pacc')).toBeVisible();
  });

  test('контроль: нажатие «Парковки» после загрузки работает', async ({ page }) => {
    const centers = []; await stubMaps(page, centers);
    await openApp(page);
    trip = await createTrip(page, { name: 'nearbyctl', members: ['Борис'] });
    await page.getByRole('button', { name: 'Главная' }).first().click();
    await page.getByRole('button', { name: 'Рядом' }).first().click();
    await expect.poll(() => centers.length, { timeout: 15000 }).toBeGreaterThan(0);
    await page.locator('[data-t="parking"]').click();
    await expect(page.locator('[data-t="parking"]')).not.toHaveClass(/st-btn-g/);
  });
});
