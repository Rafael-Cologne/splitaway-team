const { test, expect } = require('@playwright/test');
const { openApp, createTrip, deleteTrip, addExpense } = require('./helpers');

// Окно «Изменить расход»: выбранный плательщик сразу зелёный — и под курсором, и в фокусе, в любой теме.
// Раньше в светлой теме правила .btn-g:hover/:focus перекрывали .wp.on, и выбор был виден только после клика в другое место.
test.describe('Изменить расход: выбранный плательщик виден сразу', () => {
  let trip;
  test.afterEach(async ({ baseURL }) => { await deleteTrip(trip, baseURL); trip = null; });

  for (const theme of ['light', 'auto-light', 'dark']) {
    test(`тема ${theme}`, async ({ page }) => {
      if (theme === 'auto-light') await page.emulateMedia({ colorScheme: 'light' });
      await openApp(page);
      trip = await createTrip(page, { name: 'payer-' + theme, admin: 'Александр', members: ['Ирина', 'Мария', 'Сергей'] });
      await page.evaluate(th => { if (th === 'auto-light') document.documentElement.removeAttribute('data-theme'); else document.documentElement.setAttribute('data-theme', th); }, theme);
      await addExpense(page, { title: 'Ужин', amount: 40, payer: 'Александр', participants: ['Александр', 'Ирина'] });
      await page.evaluate(() => showExpDetail(S.expenses[0].id));
      await page.locator('#m-exp-detail [data-action="open-exp-edit"]').click();
      const green = await page.locator('#ed-payers').evaluate(() => { const p = document.createElement('div'); p.style.color = 'var(--green)'; document.body.append(p); const c = getComputedStyle(p).color; p.remove(); return c; });
      for (const name of ['Мария', 'Сергей']) {
        const btn = page.locator(`#ed-payers [data-ed-payer="${name}"]`);
        await btn.click(); // курсор остаётся на кнопке, кнопка в фокусе
        await expect(btn).toHaveClass(/\bon\b/);
        await expect(btn).toHaveCSS('color', green);
        await expect(page.locator('#ed-payers .on')).toHaveCount(1);
      }
      // галочка участника не меняет плательщика, а выделение имени следует за галочкой
      const row = name => page.locator('.ed-part', { has: page.locator(`.ed-check[value="${name}"]`) });
      for (const name of ['Мария', 'Ирина', 'Мария']) {
        await page.locator(`.ed-check[value="${name}"]`).click();
        const checked = await page.locator(`.ed-check[value="${name}"]`).isChecked();
        if (checked) await expect(row(name)).toHaveClass(/\bon\b/); else await expect(row(name)).not.toHaveClass(/\bon\b/);
        await expect(page.locator('#ed-payers .on')).toHaveAttribute('data-ed-payer', 'Сергей');
        await expect(page.locator('#ed-payers [data-ed-payer="Сергей"]')).toHaveCSS('color', green);
      }
      // сохранение: плательщик и участники — как выбрано
      const want = await page.evaluate(() => [...document.querySelectorAll('.ed-check:checked')].map(c => c.value).sort().join(','));
      await page.locator('#m-exp-detail .btn-p').click();
      await expect.poll(() => page.evaluate(() => S.expenses[0].paidBy + '|' + S.expenses[0].participants.slice().sort().join(','))).toBe('Сергей|' + want);
    });
  }
});
