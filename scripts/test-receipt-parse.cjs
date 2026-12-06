// Тесты разбора чеков: node scripts/test-receipt-parse.cjs
const fs = require('fs'), path = require('path');
global.window = {}; global.document = {};
eval(fs.readFileSync(path.join(__dirname, '../public/js/receipt-ocr.js'), 'utf8'));
const P = window.SplitawayReceipt.parseReceiptOcr;
let fail = 0;
const sum = r => r.items.reduce((s, i) => s + Math.round(i.totalPrice * 100), 0) / 100;
function check(name, r, exp) {
  const errs = [];
  for (const [k, v] of Object.entries(exp)) { const got = typeof v === 'function' ? v(r) : k.split('.').reduce((a, x) => a == null ? a : a[x], r); if (typeof v === 'function' ? !got : JSON.stringify(got) !== JSON.stringify(v)) errs.push(k + ': ' + JSON.stringify(typeof v === 'function' ? 'условие' : v) + ' ≠ ' + JSON.stringify(got)); }
  console.log((errs.length ? '✗ ' : '✓ ') + name); errs.forEach(e => console.log('    ' + e)); if (errs.length) fail++;
}
const dir = path.join(__dirname, 'receipt-samples');
// Сербский ресторан, чек на русском: колонки «Кол-во / Сумма», скидка 10 %, сумма в динарах
const rus = P(fs.readFileSync(path.join(dir, 'rs-de-ru-guest-check.rus.txt'), 'utf8'));
check('Гостевой счёт (rus-модель): 8 позиций, сходится, скидка 10 %', rus, {
  'items.length': 8, reconciled: true, total: 18045, subtotal: 20050, 'discount.percent': 10, sum: r => sum(r) === 18045,
  'items.1.quantity': 2, 'items.1.fullPrice': 400, 'items.4.fullPrice': 4550, 'items.5.fullPrice': 3000, 'items.2.name': 'Boršč Moskovski', 'items.7.name': 'Volkovskoe pivo' });
const deu = P(fs.readFileSync(path.join(dir, 'rs-de-ru-guest-check.deu.txt'), 'utf8'));
check('Тот же чек немецкой моделью: суммы чека не становятся позициями', deu, {
  total: 18045, subtotal: 20050, reconciled: false, noTotals: r => !r.items.some(i => i.totalPrice >= 18000) });
check('Простой чек (DE)', P('Kaffee 2,40\nBrot 1,20\nSumme 3,60'), { 'items.length': 2, total: 3.6, reconciled: true });
check('Количество в названии', P('2 x Bier 4,00\nWasser 1,50\nGesamt 5,50'), { 'items.0.quantity': 2, 'items.0.name': 'Bier', reconciled: true });
check('Колонки + скидка на чек', P('Pizza   1   12,50\nCola   2   6,00\nRabatt 10%   -1,85\nSumme   16,65 EUR'),
  { 'items.0.totalPrice': 11.25, 'items.1.totalPrice': 5.4, 'items.1.quantity': 2, total: 16.65, currency: 'EUR' });
check('«2 400,00» без колонок: количество 2 и 400', P('Cola 0.33 1 200,00\nCola ZERO 2 400,00\nUkupno 600,00 din'),
  { 'items.1.totalPrice': 400, 'items.1.quantity': 2, reconciled: true, currency: 'RSD' });
console.log(fail ? `\n${fail} тест(ов) не прошли` : '\nВсе тесты прошли'); process.exit(fail ? 1 : 0);
