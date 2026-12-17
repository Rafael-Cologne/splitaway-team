const { test, expect } = require('@playwright/test');
const { openApp, createTrip, deleteTrip, addExpense } = require('./helpers');
test('после сохранения расхода экран не считается «занятым»', async ({ page, baseURL }) => {
  await openApp(page);
  const trip = await createTrip(page, { name: 'protect' });
  try {
    await addExpense(page, { title: 'Такси', amount: 60, payer: 'Аня' });
    const st = await page.evaluate(() => ({ name: document.getElementById('ae-name').value, amtFieldExists: !!document.getElementById('ae-amount'), protected: hasProtectedActiveUi() }));
    console.log('STATE', JSON.stringify(st));
    expect(st.protected, `форма закрыта, но в поле «Название» осталось «${st.name}» → hasProtectedActiveUi() = true, обновления от других участников не показываются`).toBe(false);
  } finally { await deleteTrip(trip, baseURL); }
});
