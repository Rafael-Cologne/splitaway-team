const { test, expect } = require('@playwright/test');
const { openApp, deleteTrip } = require('./helpers');

// «Экстренно» без интернета: при создании поездки с местом приложение заранее сохраняет
// страну (номера), больницы/аптеки/полицию вокруг города и посольства. Внешние сервисы
// (OpenStreetMap, Wikidata) подменены — тест не зависит от их доступности.
const BELGRADE = { lat: 44.8178, lon: 20.4569 };
async function stubPlaces(page) {
  await page.route(/nominatim\.openstreetmap\.org\/search/, r => r.fulfill({ json: [
    { lat: String(BELGRADE.lat), lon: String(BELGRADE.lon), addresstype: 'city', type: 'city', name: 'Белград',
      address: { city: 'Белград', country: 'Сербия', country_code: 'rs' } }] }));
  await page.route(/overpass/, r => r.fulfill({ json: { elements: [
    { type: 'node', lat: 44.7985, lon: 20.4577, tags: { amenity: 'hospital', name: 'Клинички центар Србије', emergency: 'yes', phone: '+381 11 3663 333' } },
    { type: 'node', lat: 44.8125, lon: 20.4612, tags: { amenity: 'hospital', name: 'КБЦ Звездара' } },
    { type: 'node', lat: 44.8150, lon: 20.4600, tags: { amenity: 'pharmacy', name: 'Апотека Прима 1', opening_hours: '24/7' } },
    { type: 'node', lat: 44.8160, lon: 20.4590, tags: { amenity: 'pharmacy', name: 'Апотека Београд' } },
    { type: 'node', lat: 44.8100, lon: 20.4650, tags: { amenity: 'police', name: 'Полицијска станица Стари град' } } ] } }));
  await page.route(/query\.wikidata\.org/, r => r.fulfill({ json: { results: { bindings: [
    { e: { value: 'Q1' }, eLabel: { value: 'Посольство России в Сербии' }, home: { value: 'RU' }, phone: { value: '+381 11 3646 126' }, coord: { value: 'Point(20.4686 44.8034)' } },
    { e: { value: 'Q2' }, eLabel: { value: 'Посольство Германии в Сербии' }, home: { value: 'DE' } } ] } } }));
}

test.describe('«Экстренно» без интернета', () => {
  let trip;
  test.afterEach(async ({ baseURL }) => { await deleteTrip(trip, baseURL); trip = null; });

  test('поездка в Белград: номера, больницы, аптеки и посольство видны без сети', async ({ page, context }) => {
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation({ latitude: 44.8160, longitude: 20.4600 });
    await stubPlaces(page);
    await openApp(page);
    await page.evaluate(() => localStorage.setItem('st_emergency_me', JSON.stringify({ citizen: ['RU'] })));
    // создание поездки с местом
    await page.getByRole('button', { name: /Создать поездку/ }).first().click();
    const name = `TEST E2E emergency ${Date.now().toString(36)}`;
    await page.locator('#ct-name').fill(name);
    await expect(page.locator('#ct-dest-hint')).toBeVisible();
    await page.locator('#ct-dest').fill('Белград');
    await expect(page.locator('#ct-dest-hint')).toBeHidden();
    await page.locator('#ct-admin').fill('Аня');
    await page.locator('#ct-currency').selectOption('EUR');
    await page.getByRole('button', { name: 'Создать поездку', exact: true }).last().click();
    await expect(page.getByRole('button', { name: 'Добавить расход' })).toBeVisible();
    trip = await page.evaluate(() => ({ id: S.trip.id, invite: S.inviteToken, admin: S.adminToken }));
    // набор сохранился сразу после создания поездки
    await expect.poll(() => page.evaluate(id => { const p = JSON.parse(localStorage.getItem(`st_mod_emergency_${id}_pack`) || 'null'); return p && p.cc + ':' + p.near.hospital.length + ':' + p.emb.length; }, trip.id)).toBe('RS:2:2');

    // интернет пропал
    await context.setOffline(true);
    await page.getByRole('button', { name: 'Главная' }).first().click();
    await page.getByRole('button', { name: 'Экстренно' }).first().click();
    await expect(page.getByText('Сохранено для работы без интернета')).toBeVisible();
    await expect(page.locator('.em-saved')).toContainText('Белград');
    await expect(page.locator('.em-sos')).toContainText('194');

    await page.locator('[data-go="numbers"]').click();
    await expect(page.locator('.em-list')).toContainText('192');
    await expect(page.locator('.em-list')).toContainText('193');
    await page.getByRole('button', { name: /Назад|назад/ }).first().click().catch(() => page.goBack());

    await page.locator('[data-go="near"]').click();
    await expect(page.getByText('Клинички центар Србије')).toBeVisible();
    await expect(page.getByText('Апотека Прима 1')).toBeVisible();
    await expect(page.getByText(/24\/7/).first()).toBeVisible();
    await expect(page.getByText('Сохранено для работы без интернета')).toBeVisible();
    await page.getByRole('button', { name: /Назад|назад/ }).first().click().catch(() => page.goBack());

    await page.locator('[data-go="embassy"]').click();
    await expect(page.getByText('Посольство России в Сербии')).toBeVisible();
    await expect(page.getByText('Посольство Германии в Сербии')).toHaveCount(0);
    await context.setOffline(false);
  });

  test('поездка без места: подсказка в форме и совет после создания', async ({ page }) => {
    await openApp(page);
    await page.getByRole('button', { name: /Создать поездку/ }).first().click();
    await expect(page.locator('#ct-dest-hint')).toContainText('Экстренно');
    await page.locator('#ct-name').fill(`TEST E2E noplace ${Date.now().toString(36)}`);
    await page.locator('#ct-admin').fill('Аня');
    await page.locator('#ct-currency').selectOption('EUR');
    await page.getByRole('button', { name: 'Создать поездку', exact: true }).last().click();
    await expect(page.getByRole('button', { name: 'Добавить расход' })).toBeVisible();
    trip = await page.evaluate(() => ({ id: S.trip.id, invite: S.inviteToken, admin: S.adminToken }));
    await expect(page.getByText(/добавьте город или страну в настройках поездки/)).toBeVisible();
  });
});
