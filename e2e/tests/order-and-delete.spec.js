const { test, expect } = require('@playwright/test');
const { openApp, createTrip, deleteTrip, addExpense, loadTripFromDb } = require('./helpers');
const eur = v => new RegExp(v.replace(/[+]/g, '\\+') + '\\s?€');

test.describe('Мой заказ и удаление расхода', () => {
  let trip;
  test.afterEach(async ({ baseURL }) => { await deleteTrip(trip, baseURL); trip = null; });

  test('«Мой заказ»: текст разбирается на позиции, позиции делятся по людям', async ({ page }) => {
    await openApp(page);
    trip = await createTrip(page, { name: 'order' });
    await page.getByRole('button', { name: 'Расходы' }).last().click();
    await page.getByRole('button', { name: 'Мой заказ' }).click();
    const mo = page.locator('#m-my-order');
    await mo.locator('#mo-txt').fill('2 пива по 4€\nсалат 7,50\n3 воды - 1.5€');
    await mo.getByRole('button', { name: 'Разобрать текст' }).click();
    const names = mo.locator('[data-mo-edit="name"]'), prices = mo.locator('[data-mo-edit="price"]');
    await expect(names).toHaveCount(3);
    expect(await prices.evaluateAll(els => els.map(e => e.value))).toEqual(['8,00', '7,50', '4,50']);
    // Салат — Борису (вместо Ани), воду делят Аня и Вера
    await mo.locator('[data-idx="1"][data-mo-assignee="Борис"]').click();
    await mo.locator('[data-idx="1"][data-mo-assignee="Аня"]').click();
    await mo.locator('[data-idx="2"][data-mo-assignee="Вера"]').click();
    await mo.locator('[data-mo-payer="Аня"]').click();
    await mo.locator('#mo-exp-name').fill('Бар');
    await mo.locator('#mo-save-btn').click();
    await expect(mo).not.toHaveClass(/\bopen\b/);
    // Аня заплатила 20 €, её доля 8 + 2,25 = 10,25 → ей должны 9,75 € (Борис 7,50 + Вера 2,25)
    await expect(page.locator('#d-mybal-summary')).toHaveText(eur('+9,75'));
  });

  test('удаление расхода после подтверждения обнуляет балансы', async ({ page }) => {
    await openApp(page);
    trip = await createTrip(page, { name: 'delete' });
    await addExpense(page, { title: 'Ужин', amount: 90, payer: 'Аня' });
    await expect(page.locator('#d-mybal-summary')).toHaveText(eur('+60,00'));
    await expect.poll(async () => (await loadTripFromDb(page, trip)).expenses?.length).toBe(1);
    await page.getByRole('button', { name: 'Расходы' }).last().click();
    await page.locator('#pg-exp').getByText('Ужин').click();
    page.once('dialog', d => { expect(d.message()).toContain('Ужин'); d.accept(); });
    await page.locator('#m-exp-detail').getByRole('button', { name: 'Удалить расход' }).click();
    await expect(page.locator('#pg-exp').getByText('Ужин')).toHaveCount(0);
    expect(await page.evaluate(() => S.expenses.length)).toBe(0);
    // и в базе тоже (это увидят остальные участники)
    await expect.poll(async () => (await loadTripFromDb(page, trip)).expenses?.length).toBe(0);
  });
});
