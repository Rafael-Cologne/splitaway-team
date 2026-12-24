const { test, expect } = require('@playwright/test');
const { openApp, createTrip, deleteTrip } = require('./helpers');
const fs = require('fs');

// Как реальный пользователь: создаю поездку в Белград и по очереди открываю каждую плитку на главной.
// Для каждой плитки фиксируем: ошибки JavaScript, выход контента за ширину экрана, пустой экран, скриншот.
const TILES = ['Расходы', 'Маршрут', 'Календарь', 'Бронирования', 'Гид', 'Переводчик', 'Валюты', 'Погода', 'Чек-лист', 'Транспорт', 'Рядом', 'Статистика', 'Экстренно', 'Офлайн', 'Дневник', 'KI Ассистент'];

test('все плитки открываются без ошибок и без горизонтальной прокрутки', async ({ page }, testInfo) => {
  test.setTimeout(240_000);
  const errs = []; let tile = 'старт';
  page.on('pageerror', e => errs.push({ tile, kind: 'js', msg: e.message.slice(0, 200) }));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::ERR|403|ERR_TUNNEL|CORS|blocked/i.test(m.text())) errs.push({ tile, kind: 'console', msg: m.text().slice(0, 200) }); });
  await openApp(page);
  const trip = await createTrip(page, { name: 'tiles', members: ['Борис', 'Вера'] });
  const report = [];
  try {
    await page.evaluate(() => { S.trip.dest = 'Белград, Сербия'; save(); });
    for (const name of TILES) {
      tile = name;
      await page.evaluate(() => window.STHub && STHub.show());
      await page.waitForTimeout(400);
      const btn = page.getByRole('button', { name, exact: true }).filter({ visible: true }).first();
      if (!(await btn.isVisible({ timeout: 2000 }).catch(() => false))) { report.push({ tile: name, opened: false, note: 'плитки нет на главной' }); continue; }
      await btn.click();
      await page.waitForTimeout(2500);
      const m = await page.evaluate(() => {
        const vis = [...document.querySelectorAll('body *')].filter(e => { const r = e.getBoundingClientRect(); return r.width && r.height && r.right > 0 && r.left < innerWidth && r.bottom > 0 && r.top < innerHeight && getComputedStyle(e).visibility !== 'hidden'; });
        const wide = vis.filter(e => { const r = e.getBoundingClientRect(); return r.right > innerWidth + 2 && !e.closest('.leaflet-container,[style*="overflow"]'); }).slice(0, 3).map(e => (e.className && String(e.className).slice(0, 40)) || e.tagName);
        const text = document.body.innerText;
        return { overflowX: document.documentElement.scrollWidth - innerWidth, wide, hasSpinnerOnly: /Загрузка|Loading/.test(text) && text.length < 200, title: (document.querySelector('h1, h2, .st-title, .scr-title')?.innerText || '').slice(0, 40), stuck: /В разработке|не найден|undefined|NaN|\[object Object\]/.test(text) ? (text.match(/.{0,30}(В разработке|не найден|undefined|NaN|\[object Object\]).{0,30}/) || [''])[0] : '' };
      });
      await page.screenshot({ path: testInfo.outputPath(`tile-${TILES.indexOf(name) + 1}.png`) });
      report.push({ tile: name, opened: true, ...m });
      
    }
  } finally {
    fs.writeFileSync(testInfo.outputPath('tiles-report.json'), JSON.stringify({ report, errs }, null, 1));
    await deleteTrip(trip, testInfo.project.use.baseURL);
  }
  expect(errs, 'ошибки JavaScript при открытии плиток').toEqual([]);
  const bad = report.filter(r => !r.opened || r.overflowX > 1 || r.stuck).map(r => r.tile + ': ' + (r.note || (r.overflowX > 1 ? 'шире экрана на ' + r.overflowX + ' px' : '«' + r.stuck + '»')));
  expect(bad, 'плитки не открылись, шире экрана или показывают undefined/NaN').toEqual([]);
});
