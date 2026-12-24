// #127: смена основной валюты поездки не создаёт «копеечных» долгов.
// Рассчитанная поездка остаётся рассчитанной; баланс каждого = прежний баланс по курсу (±0 копеек, сумма 0).
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');
const html = fs.readFileSync('public/index.html', 'utf8');
const slice = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b); assert.ok(i > 0 && j > i, a); return html.slice(i, j); };
const ctx = { S: null };
vm.createContext(ctx);
vm.runInContext(slice('function pairRepEntryForExp(', 'function calcExpenseShares('), ctx);
vm.runInContext(slice('function calcBal(', 'function balCents('), ctx);
vm.runInContext(slice('function _cvRound(', 'function _cvRateText('), ctx);

const cents = bal => Object.fromEntries(Object.entries(bal).map(([k, v]) => [k, Math.round(v * 100)]));
function convert(S, rate, from = 'EUR', to = 'RSD') {
  ctx.S = S;
  const c = ctx.convertTripCurrency(from, to, { rate, asOf: '2026-12-17', source: 'test' });
  return { ...S, expenses: c.expenses, settledDebts: c.settledDebts, treasury: c.treasury };
}
function balances(S) { ctx.S = S; return cents(ctx.calcBal()); }
function settleAll(S) {
  const b = balances(S), cr = [], dt = [];
  Object.entries(b).forEach(([p, c]) => { if (c > 0) cr.push({ p, c }); else if (c < 0) dt.push({ p, c: -c }); });
  let i = 0, j = 0, n = 0;
  while (i < cr.length && j < dt.length) {
    const a = Math.min(cr[i].c, dt[j].c);
    S.settledDebts.push({ id: 's' + (++n), from: dt[j].p, to: cr[i].p, amount: a / 100 });
    cr[i].c -= a; dt[j].c -= a; if (!cr[i].c) i++; if (!dt[j].c) j++;
  }
}
const base = names => ({ members: names.map(name => ({ name })), groups: [], expenses: [], settledDebts: [],
  treasury: { total: 0, spent: 0, contributions: [] } });

// 1. Пример из задачи: 10 € на троих, A и C вернули B свои доли, EUR → RSD
{
  const S = base(['A', 'B', 'C']);
  S.expenses.push({ id: 'e1', amount: 10, paidBy: 'B', participants: ['A', 'B', 'C'] });
  settleAll(S);
  assert.deepEqual(balances(S), { A: 0, B: 0, C: 0 });
  const T = convert(S, 117.1234);
  assert.deepEqual(balances(T), { A: 0, B: 0, C: 0 }, 'EUR→RSD');
  assert.equal(T.expenses[0].amount, 1171.23, 'сумма расхода не меняется из-за коррекции');
  const back = convert(T, 1 / 117.1234, 'RSD', 'EUR');
  assert.deepEqual(balances(back), { A: 0, B: 0, C: 0 }, 'RSD→EUR');
}

// 2. Случайные поездки: обычные расходы, заказ со splits, пара с представителем, расход из кассы
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const pick = a => a[Math.floor(rnd() * a.length)];
for (let trip = 0; trip < 400; trip++) {
  const names = ['Аня', 'Борис', 'Вера', 'Глеб', 'Даша'].slice(0, 2 + Math.floor(rnd() * 4));
  const S = base(names);
  const nExp = 1 + Math.floor(rnd() * 8);
  for (let i = 0; i < nExp; i++) {
    const parts = names.filter(() => rnd() < 0.7); if (!parts.length) parts.push(pick(names));
    const amount = Math.round((1 + rnd() * 300) * 100) / 100;
    const e = { id: 'e' + i, amount, paidBy: pick(names), participants: parts };
    const kind = rnd();
    if (kind < 0.2 && parts.length > 1) { // заказ: точные доли
      let left = Math.round(amount * 100); e.splits = {};
      parts.forEach((p, k) => { const c = k === parts.length - 1 ? left : Math.floor(left * rnd()); e.splits[p] = c / 100; left -= c; });
    } else if (kind < 0.35 && parts.length > 1 && names.length > 2) { // пара как одна доля
      e.pairReps = { [names[0] + '\x1f' + names[1]]: names[0] };
    } else if (kind < 0.45) { e.fromTreasury = true; e.paidBy = '_treasury'; }
    S.expenses.push(e);
  }
  const partly = rnd() < 0.5;
  settleAll(S);
  if (partly) S.settledDebts = S.settledDebts.filter(() => rnd() < 0.5); // часть долгов осталась
  const before = balances(S);
  const rate = pick([117.1234, 0.008538, 1.0857, 24.9, 395.12, 0.6667, 3]);
  const T = convert(S, rate);
  const after = balances(T);
  // ожидаемо: нулевой баланс остаётся нулём; остальные — прежний баланс × курс с точностью до копейки; сумма 0
  Object.keys(before).forEach(p => {
    const b = before[p] || 0, a = after[p] || 0;
    if (!b) assert.equal(a, 0, `поездка ${trip}, ${p}: был рассчитан, курс ${rate}`);
    else assert.ok(Math.abs(a - b * rate) <= 1, `поездка ${trip}, ${p}: было ${b}, стало ${a}, курс ${rate}`);
  });
  assert.equal(Object.values(after).reduce((x, y) => x + y, 0), 0, `поездка ${trip}: сумма балансов`);
  T.expenses.forEach((e, i) => {
    const sh = ctx.expenseSharesCents(e), sum = Object.values(sh).reduce((a, b) => a + b, 0);
    if (!e.fromTreasury) assert.equal(sum, Math.round(e.amount * 100), `поездка ${trip}: доли расхода ${i} = его сумме`);
    Object.values(sh).forEach(c => assert.ok(c >= 0, `поездка ${trip}: отрицательная доля`));
  });
}
console.log('ok: смена валюты сохраняет балансы (1 пример + 400 случайных поездок)');
