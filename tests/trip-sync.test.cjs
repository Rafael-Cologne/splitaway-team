// Синхронизация данных плиток (public/js/trip-sync.js, миграция 035):
// слияние локальной копии и базы без потерь, удаления доходят, новый телефон получает всё.
const assert = require('node:assert/strict');
const { diffItems, mergeItems, mergeValue, diaryFileKeys, SPECS, stable } = require('../public/js/trip-sync.js');

const ids = list => list.map(x => x.id);
const row = (id, pos, data, deleted) => ({ id, pos, data: deleted ? {} : data, deleted: !!deleted });
const shadowOf = list => Object.fromEntries(list.map((x, p) => [x.id, { h: stable(x), p }]));

// 1. Новый телефон: локально пусто — всё из базы, по порядку
{
  const r = mergeItems(undefined, [row('b', 1, { id: 'b' }), row('a', 0, { id: 'a' }), row('x', 2, {}, true)], {});
  assert.deepEqual(ids(r.list), ['a', 'b'], 'новый телефон получает записи в порядке базы, удалённые — нет');
  assert.equal(r.changed, true);
}

// 2. Здесь не меняли, на другом устройстве изменили → берём из базы
{
  const local = [{ id: 'a', t: 'старое' }];
  const r = mergeItems(local, [row('a', 0, { id: 'a', t: 'новое' })], shadowOf(local));
  assert.equal(r.list[0].t, 'новое');
}

// 3. Здесь изменили после синхронизации → остаётся своё (уйдёт в базу)
{
  const synced = [{ id: 'a', t: 'было' }];
  const r = mergeItems([{ id: 'a', t: 'моё' }], [row('a', 0, { id: 'a', t: 'чужое' })], shadowOf(synced));
  assert.equal(r.list[0].t, 'моё');
  assert.equal(diffItems(r.list, r.shadow).length, 1, 'своя правка отправится');
}

// 4. Удалили на другом устройстве, здесь не меняли → исчезает; здесь меняли → остаётся
{
  const local = [{ id: 'a' }, { id: 'b', t: 1 }];
  const sh = shadowOf(local);
  const r = mergeItems([{ id: 'a' }, { id: 'b', t: 2 }], [row('a', 0, {}, true), row('b', 1, {}, true)], sh);
  assert.deepEqual(ids(r.list), ['b']);
}

// 5. Удалили здесь, удаление ещё не отправлено → из базы не возвращается, и отправится удаление
{
  const synced = [{ id: 'a' }, { id: 'b' }];
  const r = mergeItems([{ id: 'a' }], [row('a', 0, { id: 'a' }), row('b', 1, { id: 'b' })], shadowOf(synced));
  assert.deepEqual(ids(r.list), ['a']);
  assert.deepEqual(diffItems(r.list, r.shadow).filter(x => x.deleted).map(x => x.id), ['b']);
}

// 6. Отправка: новое, изменённое, перестановка, удалённое
{
  const synced = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const now = [{ id: 'b' }, { id: 'a', t: 1 }, { id: 'n' }];
  const rows = diffItems(now, shadowOf(synced));
  assert.deepEqual(rows.map(r => r.id + (r.deleted ? '-' : '')).sort(), ['a', 'b', 'c-', 'n']);
  assert.deepEqual(diffItems(synced, shadowOf(synced)), [], 'без изменений — ничего не отправляем');
}

// 7. Одно значение (маршрут: пешком/на машине)
{
  assert.deepEqual(mergeValue(null, row('_', 0, { v: 'car' }), null).value, 'car', 'новый телефон берёт из базы');
  assert.equal(mergeValue('"foot"', row('_', 0, { v: 'car' }), null).changed, true, 'первая синхронизация — значение из базы');
  assert.equal(mergeValue('"foot"', row('_', 0, { v: 'car' }), stable('car')).changed, false, 'здесь изменили — остаётся своё');
  assert.equal(mergeValue('"foot"', row('_', 0, { v: 'car' }), stable('foot')).value, 'car', 'здесь не меняли — из базы');
}

// 8. Новый телефон: стартовый чек-лист не смешивается с настоящим
{
  const spec = SPECS.find(s => s.module === 'checklist');
  const starter = [{ id: 's1', name: 'Документы', items: [{ id: 'i1', text: 'Паспорт', done: false }] }];
  const real = [row('r1', 0, { id: 'r1', name: 'Мой раздел', custom: true, items: [] })];
  assert.equal(spec.pristine(starter), true);
  const r = mergeItems(starter, real, {}, { dropLocal: spec.pristine(starter) });
  assert.deepEqual(ids(r.list), ['r1']);
  const touched = [{ id: 's1', name: 'Документы', items: [{ id: 'i1', text: 'Паспорт', done: true }] }];
  assert.equal(spec.pristine(touched), false, 'отмеченный пункт — уже не стартовый список');
}

// 9. Файлы дневника: фото (большое и миниатюра), видео (без миниатюры), звук
assert.deepEqual(diaryFileKeys([{ photos: [{ id: 'p', type: 'photo' }, { id: 'v', type: 'video' }], audio: [{ id: 'z' }] }]), ['m_p', 't_p', 'm_v', 'a_z']);

// 10. Два телефона правят по очереди и синхронизируются — в итоге одинаковые списки, ничего не теряется
{
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let run = 0; run < 300; run++) {
    const db = new Map(); // id → {pos,data,deleted}
    const dev = () => ({ list: [], shadow: {} });
    const A = dev(), B = dev();
    let n = 0;
    const pushTo = d => {
      for (const r of diffItems(d.list, d.shadow)) {
        if (r.deleted) { db.set(r.id, { pos: 0, data: {}, deleted: true }); delete d.shadow[r.id]; }
        else { db.set(r.id, { pos: r.pos, data: JSON.parse(JSON.stringify(r.data)), deleted: false }); d.shadow[r.id] = { h: r.h, p: r.pos }; }
      }
    };
    const pullFrom = d => {
      const rows = [...db].map(([id, v]) => ({ id, pos: v.pos, data: v.data, deleted: v.deleted }));
      const r = mergeItems(d.list, rows, d.shadow); d.list = JSON.parse(JSON.stringify(r.list)); d.shadow = r.shadow;
    };
    const edit = d => {
      const k = rnd();
      if (k < 0.4 || !d.list.length) d.list.push({ id: 'e' + (++n) + '_' + run, t: n });
      else if (k < 0.7) d.list[Math.floor(rnd() * d.list.length)].t = 'изм' + (++n);
      else if (k < 0.85) d.list.splice(Math.floor(rnd() * d.list.length), 1);
      else d.list.reverse();
    };
    for (let step = 0; step < 12; step++) {
      const d = rnd() < 0.5 ? A : B;
      pullFrom(d); edit(d); if (rnd() < 0.8) pushTo(d);
    }
    for (const d of [A, B, A, B]) { pullFrom(d); pushTo(d); }
    assert.deepEqual(A.list, B.list, `прогон ${run}: телефоны разошлись`);
    const live = [...db].filter(([, v]) => !v.deleted).map(([id]) => id).sort();
    assert.deepEqual(ids(A.list).slice().sort(), live, `прогон ${run}: в базе и на телефоне разные записи`);
  }
}

console.log('ok: синхронизация плиток — слияние, удаления, новый телефон, 300 прогонов двух телефонов');
