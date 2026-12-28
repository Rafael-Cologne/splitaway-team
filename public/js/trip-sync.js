// ============================================================
// Синхронизация данных плиток с сервером (Supabase, миграция 035)
// ------------------------------------------------------------
// Календарь, дневник, чек-лист, «Мои места» и маршрут по-прежнему работают с локальной копией
// (st_mod_<плитка>_<поездка>_<ключ> в localStorage) — без сети ничего не ломается.
// Этот файл сам замечает изменения этих ключей, отправляет их в базу и подтягивает данные
// при запуске, при открытии плитки, раз в минуту и при появлении сети. Поэтому после смены
// телефона или повторного входа в поездку всё появляется снова, а события календаря видят все.
//
// Что общее, а что личное, решает сервер (_sa_module_scope в 035): события календаря — общие,
// остальное — личное для участника на любом его устройстве.
// Модули менять не нужно: список ключей — в SPECS ниже.
// ============================================================
(function (root) {
  'use strict';

  // items — список объектов с id (каждый элемент — строка в базе); value — одно значение целиком
  const SPECS = [
    { module: 'calendar', key: 'events', mode: 'items' },
    { module: 'diary', key: 'entries', mode: 'items', media: true },
    // нетронутый стартовый список (на новом телефоне чек-лист создаёт его сам) уступает серверному
    { module: 'checklist', key: 'sections', mode: 'items',
      pristine: list => Array.isArray(list) && list.every(s => s && !s.custom && (s.items || []).every(i => i && !i.custom && !i.done)) },
    { module: 'guide', key: 'saved', mode: 'items' },
    { module: 'route', key: 'orderIds', mode: 'value' },
    { module: 'route', key: 'mode', mode: 'value' },
    { module: 'route', key: 'useMyLoc', mode: 'value' }
  ];
  const MODULES = [...new Set(SPECS.map(s => s.module))];
  const MAX_FILE = 8 * 1048576;

  // ---------- Чистая логика слияния (проверяется тестом tests/trip-sync.test.cjs) ----------
  const stable = v => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x)
    ? Object.keys(x).sort().reduce((o, key) => { o[key] = x[key]; return o; }, {}) : x));
  const itemId = item => (item && item.id != null ? String(item.id).slice(0, 64) : null);

  // Что отправить: изменённые и новые элементы, удалённые (были в базе, а здесь их нет)
  // shadow[id] = { h: содержимое, p: позиция } — версия, которая уже есть в базе
  function diffItems(list, shadow) {
    const rows = [], seen = new Set();
    (Array.isArray(list) ? list : []).forEach((item, pos) => {
      const id = itemId(item); if (!id || seen.has(id)) return;
      seen.add(id);
      const h = stable(item), s = shadow[id];
      if (!s || s.h !== h || s.p !== pos) rows.push({ id, pos, data: item, h });
    });
    Object.keys(shadow).forEach(id => { if (!seen.has(id)) rows.push({ id, deleted: true }); });
    return rows;
  }

  // Слить локальный список с серверным. Правила:
  //   элемент не меняли здесь после синхронизации → берём серверную версию (или удаляем, если удалён там);
  //   меняли здесь → оставляем местную (она уйдёт в базу при отправке);
  //   новый на сервере → добавляем; удалён здесь, но ещё не отправлено → не возвращаем.
  // Возвращает { list, shadow, changed }.
  function mergeItems(local, rows, shadowIn, opts) {
    local = Array.isArray(local) ? local : [];
    // первая синхронизация на этом устройстве: свой стартовый список не смешиваем с настоящим
    if (opts && opts.dropLocal && (rows || []).some(r => !r.deleted)) local = [];
    const shadow = Object.assign({}, shadowIn);
    const server = new Map();
    (rows || []).forEach(r => server.set(String(r.id), r));
    let changed = false, orderSame = true;
    const out = [];
    local.forEach((item, i) => {
      const id = itemId(item);
      if (!id) { out.push({ item, pos: i, local: true }); return; }
      const r = server.get(id), lh = stable(item), s = shadow[id];
      if (s && s.p !== i) orderSame = false;
      if (!r) {
        if (s) delete shadow[id]; // в базе строки нет (база очищена) — отправим заново
        out.push({ item, pos: i, local: true }); return;
      }
      if (r.deleted) {
        if (s && s.h === lh) { delete shadow[id]; changed = true; return; } // удалили на другом устройстве
        out.push({ item, pos: i, local: true }); return;                    // здесь изменили — восстановится
      }
      const sh = stable(r.data);
      if (sh === lh) { shadow[id] = { h: sh, p: r.pos }; out.push({ item, pos: r.pos, server: true }); return; }
      if (!s || s.h === lh) { shadow[id] = { h: sh, p: r.pos }; out.push({ item: r.data, pos: r.pos, server: true }); changed = true; return; }
      out.push({ item, pos: i, local: true });
    });
    const have = new Set(local.map(itemId).filter(Boolean));
    (rows || []).forEach(r => {
      const id = String(r.id);
      if (r.deleted || have.has(id)) return;
      if (shadow[id]) return; // удалили здесь, удаление ещё не отправлено
      shadow[id] = { h: stable(r.data), p: r.pos };
      out.push({ item: r.data, pos: r.pos, server: true, added: true });
      changed = true;
    });
    // порядок: если здесь порядок не меняли — как на сервере; иначе местный, новые — по их месту на сервере
    let list;
    if (orderSame) {
      const before = stable(out.map(x => itemId(x.item)));
      out.sort((a, b) => (a.server ? a.pos : 1e9 + a.pos) - (b.server ? b.pos : 1e9 + b.pos));
      if (stable(out.map(x => itemId(x.item))) !== before) changed = true;
      list = out.map(x => x.item);
    } else {
      const kept = out.filter(x => !x.added).map(x => x.item);
      out.filter(x => x.added).sort((a, b) => a.pos - b.pos).forEach(x => kept.splice(Math.min(x.pos, kept.length), 0, x.item));
      list = kept;
    }
    return { list, shadow, changed };
  }

  // Одно значение: не меняли здесь → берём серверное
  function mergeValue(localRaw, row, shadowH) {
    if (!row || row.deleted || !row.data || !('v' in row.data)) return { changed: false, shadowH };
    const sh = stable(row.data.v);
    if (localRaw == null) return { changed: true, value: row.data.v, shadowH: sh };
    let lv; try { lv = JSON.parse(localRaw); } catch (_) { lv = undefined; }
    const lh = stable(lv);
    if (lh === sh) return { changed: false, shadowH: sh };
    if (shadowH == null || shadowH === lh) return { changed: true, value: row.data.v, shadowH: sh };
    return { changed: false, shadowH };
  }

  // файлы записи дневника в IndexedDB 'st_diary_media': m_<id> (фото/видео), t_<id> (миниатюра), a_<id> (звук)
  function diaryFileKeys(entries) {
    const keys = [];
    (Array.isArray(entries) ? entries : []).forEach(e => {
      (e && Array.isArray(e.photos) ? e.photos : []).forEach(p => { if (p && p.id) { keys.push('m_' + p.id); if (p.type !== 'video') keys.push('t_' + p.id); } });
      (e && Array.isArray(e.audio) ? e.audio : []).forEach(a => { if (a && a.id) keys.push('a_' + a.id); });
    });
    return keys;
  }

  const pure = { SPECS, MODULES, stable, diffItems, mergeItems, mergeValue, diaryFileKeys };
  if (typeof module !== 'undefined' && module.exports) { module.exports = pure; return; }

  // ---------- Браузер ----------
  const ls = root.localStorage;
  const setItemOrig = root.Storage.prototype.setItem;
  const tripNow = () => { try { return typeof S !== 'undefined' && S && S.trip && S.trip.id ? S : null; } catch (_) { return null; } };
  const ready = () => {
    const st = tripNow();
    if (!st || !st.inviteToken) return null;
    try { if (typeof USE_SUPABASE !== 'undefined' && !USE_SUPABASE) return null; } catch (_) {}
    try { if (typeof isDemoTrip === 'function' && isDemoTrip(st.trip.id)) return null; } catch (_) {}
    return st;
  };
  const lsKey = (tripId, spec) => 'st_mod_' + spec.module + '_' + tripId + '_' + spec.key;
  const metaKey = tripId => 'st_sync_' + tripId;
  const readMeta = tripId => { try { return Object.assign({ shadow: {}, values: {}, files: [], pulled: {} }, JSON.parse(ls.getItem(metaKey(tripId)) || '{}')); } catch (_) { return { shadow: {}, values: {}, files: [], pulled: {} }; } };
  const writeMeta = (tripId, m) => { try { setItemOrig.call(ls, metaKey(tripId), JSON.stringify(m)); } catch (_) {} };
  const specKey = s => s.module + '|' + s.key;
  const readJSON = key => { try { const v = ls.getItem(key); return v == null ? undefined : JSON.parse(v); } catch (_) { return undefined; } };

  let off = false, busy = Promise.resolve(), timer = 0, lastTrip = null, opened = null;

  async function rpc(fn, args) {
    try {
      const st = ready(); if (!st) return { error: 'offline' };
      if (root.navigator && root.navigator.onLine === false) return { error: 'offline' };
      const sb = typeof getSupabase === 'function' ? await getSupabase() : null; /* global getSupabase, getMemberKey */
      if (!sb) return { error: 'connection' };
      const { data, error } = await sb.rpc(fn, Object.assign({ p_invite_token: st.inviteToken, p_admin_token: st.adminToken || null,
        p_member_key: typeof getMemberKey === 'function' ? getMemberKey() : null }, args || {}));
      if (error) return { error: /PGRST202|Could not find|does not exist/i.test((error.code || '') + ' ' + (error.message || '')) ? 'no_migration' : 'connection' };
      return data || {};
    } catch (_) { return { error: 'connection' }; }
  }

  // ----- IndexedDB дневника (та же база, что в modules/diary.js) -----
  let idbP = null;
  const idb = () => idbP || (idbP = new Promise((res, rej) => {
    const r = root.indexedDB.open('st_diary_media', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('files');
    r.onsuccess = () => res(r.result);
    r.onerror = () => { idbP = null; rej(r.error); };
  }));
  const idbRun = (mode, fn) => idb().then(db => new Promise((res, rej) => {
    const t = db.transaction('files', mode); const q = fn(t.objectStore('files'));
    t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
  }));
  const idbGet = id => idbRun('readonly', s => s.get(id)).catch(() => null);
  const idbPut = (id, blob) => idbRun('readwrite', s => s.put(blob, id)).catch(() => null);
  const toB64 = blob => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = rej; r.readAsDataURL(blob); });
  const fromB64 = (b64, mime) => { const bin = atob(b64), a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return new Blob([a], { type: mime || '' }); };

  // ----- Отправка -----
  async function push() {
    if (off) return;
    const st = ready(); if (!st) return;
    const tripId = st.trip.id, meta = readMeta(tripId);
    const rows = [];
    for (const spec of SPECS) {
      // пока данные плитки ни разу не загружены с сервера, не отправляем: иначе пустой новый телефон затрёт базу
      if (!meta.pulled[spec.module]) continue;
      const key = lsKey(tripId, spec), sk = specKey(spec);
      if (spec.mode === 'items') {
        const list = readJSON(key);
        // нет локальной копии (не открывали или поездку убрали с телефона) — в базе ничего не удаляем
        if (!Array.isArray(list)) continue;
        diffItems(list, meta.shadow[sk] || {}).forEach(r => rows.push(Object.assign({ module: spec.module, key: spec.key, spec: sk }, r)));
      } else {
        const raw = ls.getItem(key); if (raw == null) continue;
        let v; try { v = JSON.parse(raw); } catch (_) { continue; }
        const h = stable(v);
        if (meta.values[sk] !== h) rows.push({ module: spec.module, key: spec.key, spec: sk, id: '_', pos: 0, data: { v }, h, value: true });
      }
    }
    for (let i = 0; i < rows.length; i += 100) {
      const part = rows.slice(i, i + 100);
      const r = await rpc('save_trip_module_data', { p_rows: part.map(x => ({ module: x.module, key: x.key, id: x.id, pos: x.pos || 0, data: x.data, deleted: !!x.deleted })) });
      if (r.error || !r.ok) { if (r.error === 'no_migration') off = true; return; }
      const m = readMeta(tripId);
      part.forEach(x => {
        if (x.value) { m.values[x.spec] = x.h; return; }
        const sh = m.shadow[x.spec] || (m.shadow[x.spec] = {});
        if (x.deleted) delete sh[x.id]; else sh[x.id] = { h: x.h, p: x.pos };
      });
      writeMeta(tripId, m);
    }
    await pushFiles(tripId);
  }

  async function pushFiles(tripId) {
    if (!readMeta(tripId).pulled.diary) return;
    const entries = readJSON(lsKey(tripId, SPECS.find(s => s.media)));
    if (!Array.isArray(entries)) return;
    const want = diaryFileKeys(entries), m = readMeta(tripId), up = new Set(m.files);
    for (const id of want) {
      if (up.has(id)) continue;
      const blob = await idbGet(id); if (!blob) continue;
      if (blob.size > MAX_FILE) { up.add(id); continue; } // большое видео остаётся только на этом устройстве
      const r = await rpc('put_trip_module_file', { p_module: 'diary', p_id: id, p_mime: blob.type || '', p_data_b64: await toB64(blob) });
      if (r.error === 'quota' || r.error === 'too_large') { up.add(id); continue; }
      if (r.error || !r.ok) break;
      up.add(id);
      const mm = readMeta(tripId); mm.files = [...up]; writeMeta(tripId, mm);
    }
    const live = new Set(want);
    for (const id of [...up]) if (!live.has(id)) {
      const r = await rpc('delete_trip_module_file', { p_module: 'diary', p_id: id });
      if (r.error) break;
      up.delete(id);
    }
    const mm = readMeta(tripId); mm.files = [...up]; writeMeta(tripId, mm);
  }

  // ----- Загрузка -----
  // modules — какие плитки обновить; открытую сейчас плитку не трогаем (кроме force), чтобы не сбить ввод
  async function pull(modules, force) {
    if (off) return false;
    const st = ready(); if (!st) return false;
    const tripId = st.trip.id;
    const list = (modules || MODULES).filter(m => MODULES.includes(m) && (force || m !== openNow()));
    if (!list.length) return false;
    const r = await rpc('list_trip_module_data', { p_modules: list });
    if (r.error || !r.ok) { if (r.error === 'no_migration') off = true; return false; }
    if (!ready() || ready().trip.id !== tripId) return false;
    const meta = readMeta(tripId);
    let any = false;
    for (const spec of SPECS) {
      if (!list.includes(spec.module)) continue;
      const rows = (r.rows || []).filter(x => x.module === spec.module && x.key === spec.key);
      const key = lsKey(tripId, spec), sk = specKey(spec);
      if (spec.mode === 'items') {
        const local = readJSON(key);
        if (!rows.length && !Array.isArray(local)) continue;
        const first = !meta.pulled[spec.module] && !Object.keys(meta.shadow[sk] || {}).length;
        const res = mergeItems(local, rows, meta.shadow[sk] || {}, { dropLocal: first && !!spec.pristine && spec.pristine(local) });
        meta.shadow[sk] = res.shadow;
        if (res.changed || !Array.isArray(local)) { setItemOrig.call(ls, key, JSON.stringify(res.list)); any = true; }
      } else {
        const res = mergeValue(ls.getItem(key), rows.find(x => x.id === '_'), meta.values[sk]);
        if (res.shadowH != null) meta.values[sk] = res.shadowH;
        if (res.changed) { setItemOrig.call(ls, key, JSON.stringify(res.value)); any = true; }
      }
    }
    list.forEach(m => { meta.pulled[m] = true; });
    if (list.includes('diary')) meta.files = [...new Set(meta.files.concat((r.files || []).map(f => f.id)))];
    writeMeta(tripId, meta);
    return any;
  }

  // фото/звук дневника, которого нет на этом телефоне (новый телефон) — скачать из базы
  const fetching = new Map();
  function media(module, id) {
    if (module !== 'diary' || !id) return Promise.resolve(null);
    if (fetching.has(id)) return fetching.get(id);
    const p = (async () => {
      const r = await rpc('get_trip_module_file', { p_module: 'diary', p_id: id });
      if (r.error || !r.ok || !r.data) return null;
      const blob = fromB64(r.data, r.mime);
      await idbPut(id, blob);
      return blob;
    })().finally(() => fetching.delete(id));
    fetching.set(id, p);
    return p;
  }

  // ----- Когда синхронизировать -----
  const openNow = () => {
    const layer = root.document && root.document.getElementById('pg-module');
    return layer && layer.style.display !== 'none' ? opened : null;
  };
  const run = fn => (busy = busy.then(fn).catch(() => {}));
  const schedulePush = (ms = 1500) => { clearTimeout(timer); timer = setTimeout(() => run(push), ms); };
  const cycle = () => run(async () => { await push(); await pull(); });

  // любая запись в ключи плиток (модули пишут через localStorage) → отправить чуть позже
  root.Storage.prototype.setItem = function (key, value) {
    setItemOrig.call(this, key, value);
    if (this !== ls || off || typeof key !== 'string' || !key.startsWith('st_mod_')) return;
    const st = tripNow(); if (!st) return;
    if (SPECS.some(s => key === lsKey(st.trip.id, s))) schedulePush();
  };

  // перед открытием плитки — свежие данные (не дольше 2,5 с, потом открываем то, что есть)
  function beforeOpen(moduleId) {
    if (!MODULES.includes(moduleId) || !ready() || off) return Promise.resolve();
    opened = moduleId;
    const p = run(async () => { await push(); await pull([moduleId], true); });
    return Promise.race([p, new Promise(res => setTimeout(res, 2500))]);
  }

  // новая поездка на устройстве (запуск, вход по ссылке, переключение) → сразу забрать всё
  setInterval(() => {
    const st = ready(), id = st ? st.trip.id : null;
    if (id && id !== lastTrip) { lastTrip = id; cycle(); }
    else if (!id) lastTrip = null;
  }, 3000);
  setInterval(() => { if (!root.document.hidden) cycle(); }, 60000);
  root.addEventListener('online', () => setTimeout(cycle, 2000));
  root.document.addEventListener('visibilitychange', () => { if (!root.document.hidden) cycle(); });

  root.STSync = Object.assign({ beforeOpen, media, syncNow: cycle, modules: MODULES.slice() }, pure);
})(typeof window !== 'undefined' ? window : globalThis);
