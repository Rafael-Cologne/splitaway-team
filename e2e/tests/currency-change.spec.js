const { test, expect } = require('@playwright/test');
const { openApp, createTrip, deleteTrip, addExpense, loadTripFromDb } = require('./helpers');

// #127: смена основной валюты рассчитанной поездки не создаёт «копеечных» долгов.
test.describe('Смена основной валюты поездки', () => {
  let trip;
  test.afterEach(async ({ baseURL }) => { await deleteTrip(trip, baseURL); trip = null; });

  test('10 € на троих, все рассчитались → EUR на RSD: долгов по-прежнему нет', async ({ page }) => {
    await openApp(page);
    trip = await createTrip(page, { name: 'currency' });
    await addExpense(page, { title: 'Такси', amount: 10, payer: 'Аня' }); // Борис и Вера должны по 3,33 €
    await page.getByRole('button', { name: 'Балансы' }).click();
    const bal = page.locator('#pg-bal');
    for (const who of ['Борис', 'Вера']) {
      await bal.getByRole('button', { name: 'Оплачено' }).first().click();
      await page.locator('#m-debt-detail').getByRole('button', { name: 'Оплачено полностью' }).click();
      await expect(bal.getByText(new RegExp(who + '\\s*→\\s*Аня'))).toHaveCount(0);
    }
    expect(await page.evaluate(() => Object.values(calcBal()).every(v => v === 0)), 'до смены валюты все рассчитались').toBe(true);

    // курс фиксированный, чтобы тест не зависел от сервиса курсов
    await page.evaluate(() => {
      window.SplitawayFx.requestLatestRate = async () => ({ rate: 117.1234, asOf: '2026-12-17', source: 'test' });
    });
    page.once('dialog', d => d.accept());
    await page.evaluate(() => changeTripCurrency('RSD'));
    await expect.poll(() => page.evaluate(() => S.trip.currency)).toBe('RSD');

    const local = await page.evaluate(() => calcBal());
    expect(local, 'балансы на этом телефоне').toEqual({ 'Аня': 0, 'Борис': 0, 'Вера': 0 });
    await expect(bal.getByText(/→\s*Аня/)).toHaveCount(0);

    // то же, что увидит другой телефон: данные из базы
    const db = await loadTripFromDb(page, trip);
    const expenses = db.expenses || db.data?.expenses || [];
    const exp = expenses.find(e => e.name === 'Такси');
    expect(exp, 'расход в базе').toBeTruthy();
    expect(Number(exp.amount)).toBeCloseTo(1171.23, 2);
  });
});
