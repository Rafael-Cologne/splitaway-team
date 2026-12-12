const { test, expect, devices } = require('@playwright/test');
const { openApp, createTrip, deleteTrip, addExpense } = require('./helpers');

// Деньги в интерфейсе: «30,00 €» (пробел может быть неразрывным)
const eur = v => new RegExp(v.replace('.', ',').replace(/[+]/g, '\\+') + '\\s?€');

test.describe('Расходы, балансы и долги', () => {
  let trip;
  test.afterEach(async ({ baseURL }) => { await deleteTrip(trip, baseURL); trip = null; });

  test('создание поездки: 3 участника и код в окне приглашения', async ({ page }) => {
    await openApp(page);
    trip = await createTrip(page, { name: 'create' });
    await expect(page.getByRole('button', { name: '3 участника' })).toBeVisible();
    await page.locator('#qr-btn').click();
    await expect(page.locator('#m-qr')).toContainText(trip.id);
  });

  test('общий расход 90 € на троих: Борис и Вера должны Ане по 30 €', async ({ page }) => {
    await openApp(page);
    trip = await createTrip(page, { name: 'split' });
    await addExpense(page, { title: 'Ужин', amount: 90, payer: 'Аня' });
    await expect(page.locator('#d-mybal-summary')).toHaveText(eur('+60,00'));
    await page.getByRole('button', { name: 'Балансы' }).click();
    const bal = page.locator('#pg-bal');
    await expect(bal.getByText(/Борис\s*→\s*Аня/)).toBeVisible();
    await expect(bal.getByText(/Вера\s*→\s*Аня/)).toBeVisible();
    await expect(bal).toContainText(eur('30,00'));
  });

  test('расход во второй валюте: 2340 RSD по курсу 117 = 20 € в основной валюте', async ({ page }) => {
    await openApp(page);
    trip = await createTrip(page, { name: 'fx', secondary: 'RSD' });
    await page.getByRole('button', { name: 'Добавить расход' }).click();
    const dlg = page.locator('#m-add-exp');
    await dlg.locator('#ae-name').fill('Такси');
    await dlg.locator('#ae-amt').fill('2340');
    await dlg.locator('#ae-currency-controls [data-exp-code="RSD"]').click();
    // ждём, пока приложение попробует получить курс (в тестах сервис курсов отвечает «нет курса»)
    await expect(dlg.locator('[data-exp-info]')).toHaveText(/Курс недоступен/);
    await dlg.locator('[data-exp-manual]').check();
    await dlg.locator('[data-exp-rate]').fill('117');
    await expect(dlg.locator('[data-exp-result]')).toContainText('20,00');
    await dlg.locator('#ae-payer [data-payer="Борис"]').click();
    await dlg.locator('#ae-part-wrap').getByRole('button', { name: 'Все' }).click();
    await dlg.locator('#ae-save-btn').click();
    await expect(dlg).not.toHaveClass(/\bopen\b/);
    // Аня должна Борису треть: 6,67 €
    await expect(page.locator('#d-mybal-summary')).toHaveText(eur('-6,67'));
    const saved = await page.evaluate(() => S.expenses.map(e => ({ a: e.amount, oc: e.originalCurrency, oa: e.originalAmount })));
    expect(saved).toEqual([{ a: 20, oc: 'RSD', oa: 2340 }]);
  });

  test('второй участник входит по ссылке, выбирает имя и видит свой долг', async ({ page, browser }) => {
    await openApp(page);
    trip = await createTrip(page, { name: 'join' });
    await addExpense(page, { title: 'Ужин', amount: 90, payer: 'Аня' });
    const link = await page.evaluate(() => tripURL());
    const ctx = await browser.newContext({ ...devices['Pixel 7'], locale: 'ru-RU' });
    const q = await ctx.newPage();
    await q.addLocatorHandler(q.getByText('Ваш личный кабинет создан'), async () => {
      await q.locator('.pk-ov').getByRole('button', { name: 'Готово' }).click();
    });
    await q.goto(link);
    await expect(q.getByRole('button', { name: /Аня.*имя занято/ })).toBeVisible();
    await q.getByRole('button', { name: /^Б Борис/ }).click();
    await expect(q.getByRole('button', { name: 'Добавить расход' })).toBeVisible();
    await expect(q.locator('#d-mybal-summary')).toHaveText(eur('-30,00'));
    await expect(q.getByText('Ужин').first()).toBeVisible();
    await ctx.close();
  });

  test('долг отмечен оплаченным: строка уходит из «Долгов»', async ({ page }) => {
    await openApp(page);
    trip = await createTrip(page, { name: 'settle' });
    await addExpense(page, { title: 'Ужин', amount: 90, payer: 'Аня' });
    await page.getByRole('button', { name: 'Балансы' }).click();
    const bal = page.locator('#pg-bal');
    await bal.getByRole('button', { name: 'Оплачено' }).first().click();
    await page.getByRole('button', { name: 'Оплачено', exact: true }).last().click();
    await expect(bal.getByText(/Борис\s*→\s*Аня/)).toHaveCount(0);
    await expect(bal.getByText(/Вера\s*→\s*Аня/)).toBeVisible();
    await expect(page.locator('#d-mybal-summary')).toHaveText(eur('+30,00'));
  });

  test('частичная оплата 10 из 30 €: остаётся 20 €', async ({ page }) => {
    await openApp(page);
    trip = await createTrip(page, { name: 'partial', members: ['Борис'] });
    await addExpense(page, { title: 'Ужин', amount: 60, payer: 'Аня' }); // Борис должен 30 €
    await page.getByRole('button', { name: 'Балансы' }).click();
    const bal = page.locator('#pg-bal');
    await bal.getByRole('button', { name: 'Оплачено' }).first().click();
    const sheet = page.locator('#m-debt-detail');
    await sheet.getByRole('textbox', { name: 'Сумма' }).fill('10');
    await sheet.getByRole('button', { name: 'Частично' }).click();
    await expect(sheet).not.toHaveClass(/\bopen\b/);
    await expect(bal.getByText(/Борис\s*→\s*Аня/)).toBeVisible();
    await expect(bal).toContainText(eur('20,00'));
    await expect(page.locator('#d-mybal-summary')).toHaveText(eur('+20,00'));
  });

  // Найдено этими тестами: если отметить «Курс вручную», пока курс ещё загружается,
  // форма навсегда остаётся в состоянии «Загрузка курса…» и расход не сохраняется.
  // test.fail: тест ожидаемо падает, пока ошибка не исправлена; после исправления убрать test.fail.
  test('курс вручную во время загрузки курса: расход всё равно сохраняется', async ({ page }) => {
    test.fail(true, 'Известная ошибка: expense-currency.js — ++s.request при переключении «вручную» оставляет s.loading=true');
    await openApp(page);
    trip = await createTrip(page, { name: 'fxrace', secondary: 'RSD' });
    // сервис курса отвечает медленно (3 с) — как плохая связь в поездке
    await page.route(/frankfurter|\/api\/fx\/rate|functions\/fx-rate/, async r => {
      await new Promise(res => setTimeout(res, 3000));
      await r.fulfill({ status: 503, body: '{}', contentType: 'application/json' });
    });
    await page.getByRole('button', { name: 'Добавить расход' }).click();
    const dlg = page.locator('#m-add-exp');
    await dlg.locator('#ae-name').fill('Такси');
    await dlg.locator('#ae-amt').fill('2340');
    await dlg.locator('#ae-currency-controls [data-exp-code="RSD"]').click();
    await expect(dlg.locator('[data-exp-info]')).toHaveText(/Загрузка курса/);
    await dlg.locator('[data-exp-manual]').check();
    await dlg.locator('[data-exp-rate]').fill('117');
    await dlg.locator('#ae-part-wrap').getByRole('button', { name: 'Все' }).click();
    await page.waitForTimeout(3500); // загрузка курса уже закончилась
    await dlg.locator('#ae-save-btn').click();
    await expect(dlg).not.toHaveClass(/\bopen\b/, { timeout: 5000 });
  });
});
