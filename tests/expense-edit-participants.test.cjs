// #114: при изменении участников расхода с готовыми долями (пара как одна доля, точные суммы, заказ/чек)
// доли пересчитываются заново, а не остаются от старого состава.
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');
const html = fs.readFileSync('public/index.html', 'utf8');
const fn = (name, async = false) => {
  const head = (async ? 'async ' : '') + 'function ' + name + '(';
  const s = html.indexOf(head); if (s < 0) throw Error('missing ' + name);
  const e = html.indexOf('\nfunction ', s + 1), e2 = html.indexOf('\nasync function ', s + 1);
  return html.slice(s, Math.min(...[e, e2].filter(x => x > 0)));
};
const checked = new Set();
const ctx = {
  S: { me: 'A', members: ['A', 'B', 'C'].map(name => ({ name })), groups: [{ id: 'p', type: 'couple', members: ['A', 'B'] }],
       expenses: [], settledDebts: [], treasury: { total: 0, spent: 0, contributions: [] } },
  _aeUnitStore: new Map(), isGrpMode: () => true, _expenseAvatarEditDraft: null,
  document: {
    getElementById: id => ({ 'ed-name': { value: 'Ужин' }, 'ed-comment': { value: '' }, 'ed-date': { value: '2026-12-05' } }[id] || null),
    querySelector: () => null,
    querySelectorAll: sel => sel === '.ed-check:checked' ? [...checked].map(value => ({ value })) : []
  },
  window: { SplitawayExpenseCurrency: { resolve: () => ({ amount: 90, metadata: {} }), backendReady: async () => true, words: () => ({}) } },
  canEditExpense: () => true, toast: m => { if (m !== 'toast_expense_updated') throw Error('toast: ' + m); }, t: k => k,
  saveLocal() {}, rememberLocalExpenseAction() {}, renderAll() {}, showExpDetail() {}, queueExpenseAvatarSync() {}, USE_SUPABASE: false
};
vm.createContext(ctx);
for (const n of ['buildUnitSplits', 'pairRepEntryForExp', 'unitsForExp', 'perShare', 'expenseSharesCents', 'calcBal']) vm.runInContext(fn(n), ctx);
vm.runInContext(fn('saveExpEdit', true), ctx);

(async () => {
  // Расход 90 € на A, B (пара) и C; пара считается одной долей → splits A 22,5 · B 22,5 · C 45
  const splits = ctx.buildUnitSplits(90, ['A', 'B', 'C'], {});
  assert.deepEqual({ ...splits }, { A: 22.5, B: 22.5, C: 45 });
  ctx.S.expenses.push({ id: 'e1', name: 'Ужин', amount: 90, paidBy: 'A', participants: ['A', 'B', 'C'], splits, fromTreasury: false });

  // Редактирование: снимаем галочку с C (C не участвовал)
  ['A', 'B'].forEach(n => checked.add(n));
  await ctx.saveExpEdit('e1');
  const e = ctx.S.expenses[0];
  const bal = ctx.calcBal();
  assert.equal(bal.C, 0, 'C снят с расхода — его баланс должен быть 0');
  assert.deepEqual([...e.participants], ['A', 'B']);
  console.log('ok: изменение участников пересчитывает доли');
})().catch(err => { console.error(String(err.stack || err).split('\n').slice(0, 6).join('\n')); process.exitCode = 1; });
