const { expect } = require('@playwright/test');

// Первый запуск: язык → «Далее». Окно «Ваш личный кабинет создан» появляется само через ~2,5 с — закрываем его, когда мешает.
async function openApp(page) {
  await page.addLocatorHandler(page.getByText('Ваш личный кабинет создан'), async () => {
    await page.locator('.pk-ov').getByRole('button', { name: 'Готово' }).click();
  });
  // Курс валют — внешний сервис: в тестах отвечаем «нет курса», курс вводится вручную (детерминированно).
  await page.route(/frankfurter|\/api\/fx\/rate|functions\/fx-rate/, r => r.fulfill({ status: 503, body: '{"error":"rate_unavailable"}', contentType: 'application/json' }));
  // LOCAL_BUILD=папка: подменить файлы приложения на собранные локально (проверка ветки до деплоя)
  if (process.env.LOCAL_BUILD) {
    const fs = require('fs'), path = require('path');
    await page.route(u => u.origin === new URL(page.url() === 'about:blank' ? process.env.BASE_URL || 'https://deploy-preview-128--useaway-team.netlify.app' : page.url()).origin, async route => {
      const u = new URL(route.request().url());
      const rel = u.pathname === '/' ? 'index.html' : u.pathname.replace(/^\//, '');
      const f = path.join(process.env.LOCAL_BUILD, rel);
      if (fs.existsSync(f) && fs.statSync(f).isFile()) return route.fulfill({ path: f, contentType: /\.html$/.test(f) ? 'text/html' : /\.css$/.test(f) ? 'text/css' : 'application/javascript' });
      return route.fallback();
    });
  }
  await page.goto('/');
  await page.getByRole('button', { name: /Русский/ }).click();
  await page.getByRole('button', { name: 'Далее' }).click();
}

async function createTrip(page, { name, admin = 'Аня', members = ['Борис', 'Вера'], currency = 'EUR', secondary = null } = {}) {
  const tripName = `TEST E2E ${name} ${Date.now().toString(36)}`;
  await page.getByRole('button', { name: /Создать поездку/ }).first().click();
  await page.locator('#ct-name').fill(tripName);
  await page.locator('#ct-admin').fill(admin);
  for (const m of members) { await page.locator('#ct-m-name').fill(m); await page.locator('#ct-m-name').press('Enter'); }
  await page.locator('#ct-currency').selectOption(currency);
  if (secondary) await page.locator('#ct-secondary-currency').selectOption(secondary);
  await page.getByRole('button', { name: 'Создать поездку', exact: true }).last().click();
  await expect(page.getByRole('button', { name: 'Добавить расход' })).toBeVisible();
  const trip = await page.evaluate(() => ({ id: S.trip.id, invite: S.inviteToken, admin: S.adminToken }));
  expect(trip.invite, 'поездка создана в базе').toBeTruthy();
  return { ...trip, name: tripName };
}

// Удаление идёт напрямую через REST (публичный ключ приложения), чтобы сработать даже если страница упала.
const SB_URL = 'https://zuuaniwpvnlsjmyajesn.supabase.co';
let SB_KEY = null;
async function sbKey(baseURL) {
  if (SB_KEY) return SB_KEY;
  const js = await (await fetch(new URL('/js/sb-config.js', baseURL))).text();
  SB_KEY = js.match(/SUPABASE_ANON_KEY\s*=\s*'([^']+)'/)[1];
  return SB_KEY;
}
async function deleteTrip(trip, baseURL) {
  if (!trip?.invite) return;
  const key = await sbKey(baseURL);
  const r = await fetch(`${SB_URL}/rest/v1/rpc/admin_delete_trip`, {
    method: 'POST', headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_invite_token: trip.invite, p_admin_token: trip.admin }) });
  expect(r.ok, `удаление тестовой поездки ${trip.id}: HTTP ${r.status}`).toBeTruthy();
}

async function addExpense(page, { title, amount, payer, participants = 'all', currency, rate }) {
  await page.getByRole('button', { name: 'Добавить расход' }).click();
  const dlg = page.locator('#m-add-exp');
  await dlg.locator('#ae-name').fill(title);
  await dlg.locator('#ae-amt').fill(String(amount));
  if (currency) await dlg.locator(`#ae-currency-controls [data-exp-code="${currency}"]`).click();
  if (rate) { await dlg.locator('[data-exp-manual]').check(); await dlg.locator('[data-exp-rate]').fill(String(rate)); }
  if (payer) await dlg.locator(`#ae-payer [data-payer="${payer}"]`).click();
  if (participants === 'all') await dlg.locator('#ae-part-wrap').getByRole('button', { name: 'Все' }).click();
  else for (const n of participants) await dlg.locator(`.ae-check[value="${n}"]`).check();
  await dlg.locator('#ae-save-btn').click();
  await expect(dlg).not.toHaveClass(/\bopen\b/);
}

// Данные поездки прямо из базы (как их увидит другой телефон), по ключу участника из этого браузера.
async function loadTripFromDb(page, trip, member = 'Аня') {
  const mkey = await page.evaluate(([id, m]) => localStorage.getItem(`sw_mkey_${id}_${m}`), [trip.id, member]);
  const key = await sbKey(page.url());
  const r = await fetch(`${SB_URL}/rest/v1/rpc/load_member_trip_data`, {
    method: 'POST', headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_trip_id: trip.id, p_member_name: member, p_member_key: mkey }) });
  return r.json();
}

module.exports = { openApp, createTrip, deleteTrip, addExpense, loadTripFromDb };
