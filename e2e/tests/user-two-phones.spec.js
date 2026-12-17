const { test, expect, devices } = require('@playwright/test');
const { openApp, createTrip, deleteTrip, addExpense, loadTripFromDb } = require('./helpers');
const eur = v => new RegExp(v.replace(/[+]/g, '\\+') + '\\s?€');

// Два настоящих телефона в одной поездке: Аня (создатель) и Борис (вошёл по ссылке).
async function boris(browser, link) {
  const ctx = await browser.newContext({ ...devices['Pixel 7'], locale: 'ru-RU', serviceWorkers: 'block' });
  const q = await ctx.newPage();
  q.__log = []; q.on('console', m => { const t = m.text(); if (/\[RT\]|\[SB\]|signal/i.test(t)) q.__log.push(new Date().toISOString().slice(11, 19) + ' ' + t.slice(0, 140)); });
  await q.addLocatorHandler(q.getByText('Ваш личный кабинет создан'), async () => { await q.locator('.pk-ov').getByRole('button', { name: 'Готово' }).click(); });
  await q.route(/frankfurter|\/api\/fx\/rate|functions\/fx-rate/, r => r.fulfill({ status: 503, json: {} }));
  if (process.env.LOCAL_BUILD) { // та же подмена файлов, что в openApp (проверка ветки до деплоя)
    const fs = require('fs'), path = require('path'), origin = new URL(link).origin;
    await q.route(u => u.origin === origin, async route => {
      const u = new URL(route.request().url()); const f = path.join(process.env.LOCAL_BUILD, u.pathname === '/' ? 'index.html' : u.pathname.slice(1));
      if (fs.existsSync(f) && fs.statSync(f).isFile()) return route.fulfill({ path: f, contentType: /\.html$/.test(f) ? 'text/html' : 'application/javascript' });
      return route.fallback();
    });
  }
  await q.goto(link);
  await q.getByRole('button', { name: /^Б Борис/ }).click();
  await expect(q.getByRole('button', { name: 'Добавить расход' })).toBeVisible();
  return { ctx, q };
}

test.describe('Два телефона в одной поездке', () => {
  let trip;
  test.afterEach(async ({ baseURL }) => { await deleteTrip(trip, baseURL); trip = null; });

  test('расход Бориса появляется у Ани без перезагрузки, долг Ани виден Борису', async ({ page, browser }) => {
    test.setTimeout(120_000);
    await openApp(page);
    trip = await createTrip(page, { name: 'twophones' });
    const link = await page.evaluate(() => tripURL());
    const { ctx, q } = await boris(browser, link);
    await addExpense(q, { title: 'Такси', amount: 60, payer: 'Борис' });
    // Аня ничего не нажимает: расход должен прийти сам (realtime)
    await expect(page.getByText('Такси').first(), 'расход Бориса не появился у Ани за 20 с без перезагрузки').toBeVisible({ timeout: 20_000 });
    await expect(page.locator('#d-mybal-summary')).toHaveText(eur('-20,00'));
    // Аня отмечает, что отдала Борису 20 €
    await page.getByRole('button', { name: 'Балансы' }).click();
    await page.locator('#pg-bal').getByRole('button', { name: 'Оплачено' }).first().click();
    await page.locator('#m-debt-detail').getByRole('button', { name: 'Оплачено', exact: true }).click();
    await expect(page.locator('#d-mybal-summary')).toHaveText(/OK|0,00/);
    // у Бориса остаётся только долг Веры (20 €)
    // в базе оплата есть?
    await expect.poll(async () => ((await loadTripFromDb(page, trip)).treasury?.settled_debts || []).length, { timeout: 15_000, message: 'оплата Ани не сохранилась в базе' }).toBe(1);
    const mark = new Date().toISOString().slice(11, 19); console.log('ОПЛАТА СОХРАНЕНА В', mark);
    const borisBefore = await q.locator('#d-mybal-summary').innerText();
    await q.waitForTimeout(20_000);
    const borisAfter20s = await q.locator('#d-mybal-summary').innerText();
    await q.reload(); await q.evaluate(() => window.STHub && STHub.openExpenses && STHub.openExpenses());
    await expect(q.locator('#d-mybal-summary')).toBeVisible({ timeout: 15_000 });
    const borisAfterReload = await q.locator('#d-mybal-summary').innerText();
    console.log(q.__log.join('\n'));
    console.log('БОРИС: сразу', borisBefore, '| через 20 с', borisAfter20s, '| после перезагрузки', borisAfterReload);
    expect(borisAfter20s, 'оплата Ани не дошла до Бориса за 20 с без перезагрузки (в базе она есть)').toMatch(eur('+20,00'));
    await ctx.close();
  });

  test('Борис без интернета добавляет расход — после появления сети он сохраняется и виден Ане', async ({ page, browser }) => {
    test.setTimeout(120_000);
    await openApp(page);
    trip = await createTrip(page, { name: 'offline' });
    const link = await page.evaluate(() => tripURL());
    const { ctx, q } = await boris(browser, link);
    await ctx.setOffline(true);
    await addExpense(q, { title: 'Кофе офлайн', amount: 9, payer: 'Борис' });
    await expect(q.getByText('Кофе офлайн').first()).toBeVisible();
    await q.waitForTimeout(2000);
    await ctx.setOffline(false);
    await q.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect.poll(async () => (await loadTripFromDb(page, trip)).expenses?.map(e => e.name).join(','), { timeout: 30_000, message: 'расход, добавленный без сети, не попал в базу за 30 с после появления сети' }).toContain('Кофе офлайн');
    await expect(page.getByText('Кофе офлайн').first()).toBeVisible({ timeout: 20_000 });
    await ctx.close();
  });
});
