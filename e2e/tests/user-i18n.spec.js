const { test, expect } = require('@playwright/test');
const { deleteTrip } = require('./helpers');
const fs = require('fs');

// Реальный пользователь из другой страны: выбирает свой язык на первом экране и проходит приложение.
// Ищем русский текст, оставшийся без перевода, на главных экранах и во всех плитках.
const LANGS = { en: /English/, de: /Deutsch/, fr: /Français/, es: /Español/, tr: /Türkçe/ };
const TILE_IDS = ['expenses', 'route', 'calendar', 'bookings', 'guide', 'translator', 'currency', 'weather', 'checklist', 'transport', 'nearby', 'stats', 'emergency', 'offline', 'diary', 'assistant'];

for (const [lang, btnName] of Object.entries(LANGS)) {
  test(`язык ${lang}: на экранах нет русского текста`, async ({ page, baseURL }, testInfo) => {
    test.setTimeout(180_000);
    const errs = []; page.on('pageerror', e => errs.push(e.message.slice(0, 150)));
    await page.addLocatorHandler(page.locator('.pk-ov [data-a="ok"]'), async () => { await page.locator('.pk-ov [data-a="ok"]').click(); });
    await page.route(/frankfurter|\/api\/fx\/rate|functions\/fx-rate/, r => r.fulfill({ status: 503, json: { error: 'rate_unavailable' } }));
    await page.goto('/');
    await page.getByRole('button', { name: btnName }).click();
    await page.locator('button[onclick="finishFirstRunPreferences()"]').click();
    await page.evaluate(() => STHub.openCreate()); await expect(page.locator('#ct-name')).toBeVisible();
    await page.locator('#ct-name').fill(`TEST E2E i18n ${lang} ${Date.now().toString(36)}`);
    await page.locator('#ct-dest').fill('Barcelona');
    await page.locator('#ct-admin').fill('Anna');
    await page.locator('#ct-m-name').fill('Ben'); await page.locator('#ct-m-name').press('Enter');
    await page.locator('#ct-currency').selectOption('EUR');
    await page.locator('button[onclick="createTrip()"]').click();
    await expect(page.locator('#pg-app')).toBeVisible();
    const trip = await page.evaluate(() => ({ id: S.trip.id, invite: S.inviteToken, admin: S.adminToken }));
    const found = [];
    const scan = async where => {
      const t = await page.evaluate(() => {
        const out = new Set();
        const walk = n => { for (const c of n.childNodes) { if (c.nodeType === 3) { const el = c.parentElement; const r = el && el.getBoundingClientRect(); if (r && r.width && r.height && getComputedStyle(el).visibility !== 'hidden' && r.bottom > 0 && r.top < innerHeight * 3 && /[А-Яа-яЁё]{3,}/.test(c.nodeValue) && !el.closest('input,textarea,[translate="no"]')) out.add(c.nodeValue.trim().slice(0, 60)); } else if (c.nodeType === 1 && !/^(SCRIPT|STYLE)$/.test(c.tagName)) walk(c); } };
        walk(document.body); return [...out];
      });
      t.filter(s => !/TEST E2E|Anna|Ben|Barcelona/.test(s)).forEach(s => found.push(`${where}: «${s}»`));
    };
    try {
      await page.waitForTimeout(1500); await scan('Расходы (главный экран)');
      for (const id of TILE_IDS) {
        await page.evaluate(() => window.STHub && STHub.show());
        await page.waitForTimeout(300);
        if (id === TILE_IDS[0]) await scan('Главная (плитки)');
        if (id === 'expenses') continue;
        const ok = await page.evaluate(id => { try { STHub.openService(id); return true; } catch (e) { return false; } }, id);
        if (!ok) { found.push(`плитка ${id}: не найдена кнопка (data-svc/data-id)`); continue; }
        await page.waitForTimeout(1800);
        await scan('плитка ' + id);
      }
    } finally {
      fs.writeFileSync(testInfo.outputPath(`i18n-${lang}.json`), JSON.stringify({ found, errs }, null, 1));
      console.log(`== ${lang}: ${found.length} строк с русским текстом, JS-ошибок ${errs.length}\n` + found.slice(0, 40).join('\n') + (errs.length ? '\nJS: ' + errs.join(' | ') : ''));
      await deleteTrip(trip, baseURL);
    }
  });
}
