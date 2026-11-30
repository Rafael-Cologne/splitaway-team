/* Выбор валюты с поиском (Настройки → Валюта и Дополнительная валюта).
 * Обычный <select> остаётся в разметке и по-прежнему вызывает свой onchange,
 * но скрыт: вместо него кнопка-поле, которая открывает окно с поиском.
 * Наверху окна — быстрый выбор: валюта страны поездки и исходные валюты поездки. */
(function () {
  'use strict';
  const TXT = {
    ru: { none: 'без дополнительной валюты', search: 'Поиск: код, валюта или страна', quick: 'Быстрый выбор', all: 'Все валюты', nothing: 'Ничего не найдено', country: 'страна поездки', start: 'исходная валюта поездки', close: 'Закрыть' },
    en: { none: 'no secondary currency', search: 'Search: code, currency or country', quick: 'Quick pick', all: 'All currencies', nothing: 'Nothing found', country: 'trip country', start: 'original trip currency', close: 'Close' },
    de: { none: 'keine Zweitwährung', search: 'Suche: Code, Währung oder Land', quick: 'Schnellauswahl', all: 'Alle Währungen', nothing: 'Nichts gefunden', country: 'Reiseland', start: 'ursprüngliche Reisewährung', close: 'Schließen' },
    es: { none: 'sin moneda secundaria', search: 'Buscar: código, moneda o país', quick: 'Selección rápida', all: 'Todas las monedas', nothing: 'No se encontró nada', country: 'país del viaje', start: 'moneda original del viaje', close: 'Cerrar' },
    fr: { none: 'pas de devise secondaire', search: 'Rechercher : code, devise ou pays', quick: 'Choix rapide', all: 'Toutes les devises', nothing: 'Aucun résultat', country: 'pays du voyage', start: 'devise d’origine du voyage', close: 'Fermer' },
    pt: { none: 'sem moeda secundária', search: 'Pesquisar: código, moeda ou país', quick: 'Escolha rápida', all: 'Todas as moedas', nothing: 'Nada encontrado', country: 'país da viagem', start: 'moeda original da viagem', close: 'Fechar' },
    it: { none: 'nessuna valuta secondaria', search: 'Cerca: codice, valuta o paese', quick: 'Scelta rapida', all: 'Tutte le valute', nothing: 'Nessun risultato', country: 'paese del viaggio', start: 'valuta originale del viaggio', close: 'Chiudi' },
    pl: { none: 'bez drugiej waluty', search: 'Szukaj: kod, waluta lub kraj', quick: 'Szybki wybór', all: 'Wszystkie waluty', nothing: 'Nic nie znaleziono', country: 'kraj podróży', start: 'pierwotna waluta podróży', close: 'Zamknij' },
    el: { none: 'χωρίς δεύτερο νόμισμα', search: 'Αναζήτηση: κωδικός, νόμισμα ή χώρα', quick: 'Γρήγορη επιλογή', all: 'Όλα τα νομίσματα', nothing: 'Δεν βρέθηκε τίποτα', country: 'χώρα ταξιδιού', start: 'αρχικό νόμισμα ταξιδιού', close: 'Κλείσιμο' },
    tr: { none: 'ikinci para birimi yok', search: 'Ara: kod, para birimi veya ülke', quick: 'Hızlı seçim', all: 'Tüm para birimleri', nothing: 'Sonuç bulunamadı', country: 'gezi ülkesi', start: 'gezinin ilk para birimi', close: 'Kapat' }
  };
  const tx = key => (TXT[typeof getLang === 'function' ? getLang() : 'ru'] || TXT.en)[key];
  const norm = v => String(v || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase();
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  let current = null; // открытый <select>

  // ---------- поиск по началу слов ----------
  // Каждое введённое слово должно быть началом какого-нибудь слова в описании валюты:
  // «дол амер» → USD, «фун брит» → GBP, «евр» → EUR. Описание = подпись + код + названия валюты
  // и страны на 10 языках (Intl) + разговорные синонимы.
  const LANGS = ['ru', 'en', 'de', 'fr', 'es', 'it', 'pt', 'pl', 'el', 'tr'];
  const ALIASES = {
    USD: 'америка американский американские сша штаты бакс баксы america american us usa dollar',
    EUR: 'европа европейский евросоюз ес europe european eu euro',
    GBP: 'британия британский англия английский великобритания стерлинг стерлингов britain british england uk pound sterling',
    RUB: 'россия российский рф рубль рубли russia russian',
    UAH: 'украина украинский гривна гривны ukraine',
    CHF: 'швейцария швейцарский франк swiss switzerland',
    CNY: 'китай китайский юань жэньминьби china chinese yuan rmb',
    JPY: 'япония японский иена йена japan japanese yen',
    TRY: 'турция турецкий лира turkey turkish',
    AED: 'эмираты оаэ дубай арабские uae emirates dubai',
    KZT: 'казахстан казахстанский тенге kazakhstan',
    THB: 'таиланд тайланд тайский бат thailand thai baht',
    CZK: 'чехия чешский крона czech',
    PLN: 'польша польский злотый poland polish zloty',
    HUF: 'венгрия венгерский форинт hungary hungarian forint',
    ILS: 'израиль израильский шекель israel shekel',
    GEL: 'грузия грузинский лари georgia',
    AMD: 'армения армянский драм armenia',
    EGP: 'египет египетский фунт egypt'
  };
  const POPULAR = ['USD', 'EUR', 'GBP', 'CHF', 'TRY', 'AED', 'CNY', 'JPY', 'THB', 'CAD', 'AUD', 'RUB', 'UAH', 'KZT', 'PLN', 'CZK', 'HUF'];
  const hayCache = new Map();
  function haystack(code, label) {
    const key = code + '|' + label;
    if (hayCache.has(key)) return hayCache.get(key);
    const parts = [label, code, ALIASES[code] || ''];
    if (code && typeof Intl !== 'undefined' && Intl.DisplayNames) {
      for (const l of LANGS) {
        try { parts.push(new Intl.DisplayNames([l], { type: 'currency' }).of(code)); } catch (_) {}
        try { const r = code.slice(0, 2); if (/^[A-Z]{2}$/.test(r)) parts.push(new Intl.DisplayNames([l], { type: 'region' }).of(r)); } catch (_) {}
      }
    }
    const words = norm(parts.join(' ')).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    hayCache.set(key, words);
    return words;
  }
  function matches(code, label, query) {
    const q = norm(query).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    if (!q.length) return true;
    const words = haystack(code, label);
    return q.every(part => words.some(w => w.startsWith(part)));
  }

  function styles() {
    if (document.getElementById('cur-pick-css')) return;
    const st = document.createElement('style'); st.id = 'cur-pick-css';
    st.textContent = `
      .cur-pick-btn{width:100%;display:flex;align-items:center;justify-content:space-between;gap:8px;text-align:left;cursor:pointer;color:var(--text)}
      .cur-pick-btn span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .cur-pick-btn:disabled{opacity:.6;cursor:default}
      .cur-pick-btn svg{width:16px;height:16px;flex-shrink:0;color:var(--t2)}
      #m-cur-pick .mdl{display:flex;flex-direction:column;max-height:86vh}
      .cur-pick-hd{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px}
      .cur-pick-list{overflow-y:auto;flex:1;margin-top:10px;display:flex;flex-direction:column;gap:4px}
      .cur-pick-sec{font-size:.72rem;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:var(--t2);margin:8px 2px 2px}
      .cur-pick-it{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;text-align:left;padding:10px 12px;border-radius:var(--rsm);border:1px solid var(--b1);background:var(--s1);color:var(--text);font:inherit;font-size:.88rem;cursor:pointer}
      .cur-pick-it.on{border-color:var(--accent);background:var(--aglow)}
      .cur-pick-it:disabled{opacity:.45;cursor:default}
      .cur-pick-it small{display:block;font-size:.72rem;color:var(--accent);margin-top:2px}
      .cur-pick-empty{padding:14px 4px;color:var(--t2);font-size:.85rem}`;
    document.head.appendChild(st);
  }

  function labelOf(select) {
    const o = select.options[select.selectedIndex];
    return !o ? '' : o.value === '' && !o.hidden ? '— ' + tx('none') : o.textContent;
  }

  // select остаётся источником правды; кнопка только показывает выбранное и открывает поиск
  function enhance(select, opts) {
    if (!select) return;
    styles();
    select._curPins = (opts && opts.pins) || [];
    let btn = select._curBtn;
    if (!btn) {
      btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'inp cur-pick-btn';
      btn.innerHTML = '<span></span><i data-lucide="search"></i>';
      btn.addEventListener('click', () => open(select));
      select.after(btn);
      select.style.display = 'none';
      select.addEventListener('change', () => refresh(select));
      select._curBtn = btn;
      const lbl = select.id && document.querySelector(`label[for="${select.id}"]`);
      if (lbl) lbl.addEventListener('click', e => { e.preventDefault(); if (!select.disabled) open(select); });
      if (typeof initializeIcons === 'function') initializeIcons();
    }
    refresh(select);
  }
  function refresh(select) {
    const btn = select._curBtn; if (!btn) return;
    btn.querySelector('span').textContent = labelOf(select);
    btn.disabled = select.disabled;
    btn.setAttribute('aria-label', labelOf(select));
  }

  function overlay() {
    let ov = document.getElementById('m-cur-pick');
    if (!ov) {
      ov = document.createElement('div'); ov.className = 'ov'; ov.id = 'm-cur-pick';
      ov.innerHTML = '<div class="mdl"><div class="mdl-handle"></div>' +
        '<div class="cur-pick-hd"><input class="inp" type="search" id="cur-pick-q" autocomplete="off" style="flex:1">' +
        '<button type="button" class="btn btn-g btn-sm btn-ic" data-cur-close><i data-lucide="x" style="width:15px;height:15px"></i></button></div>' +
        '<div class="cur-pick-list" id="cur-pick-list"></div></div>';
      document.body.appendChild(ov);
      ov.addEventListener('click', e => {
        if (e.target === ov || e.target.closest('[data-cur-close]')) { close(); return; }
        const it = e.target.closest('[data-cur-code]');
        if (it && !it.disabled) choose(it.dataset.curCode);
      });
      ov.querySelector('#cur-pick-q').addEventListener('input', draw);
    }
    return ov;
  }

  function open(select) {
    if (select.disabled) return;
    current = select;
    const ov = overlay();
    const q = ov.querySelector('#cur-pick-q');
    q.value = ''; q.placeholder = tx('search');
    ov.querySelector('[data-cur-close]').setAttribute('aria-label', tx('close'));
    draw();
    if (typeof openModal === 'function') openModal('m-cur-pick'); else ov.classList.add('open');
    if (typeof initializeIcons === 'function') initializeIcons();
    setTimeout(() => q.focus(), 60);
  }
  function close() {
    if (typeof closeModal === 'function') closeModal('m-cur-pick');
    else document.getElementById('m-cur-pick')?.classList.remove('open');
    current = null;
  }
  function choose(code) {
    const select = current; close();
    if (!select || select.value === code) return;
    select.value = code;
    select.dispatchEvent(new Event('change', { bubbles: true }));
    refresh(select);
  }

  function draw() {
    const select = current; if (!select) return;
    const list = document.getElementById('cur-pick-list');
    const q = document.getElementById('cur-pick-q').value;
    const options = [...select.options].filter(o => !o.hidden);
    const byCode = new Map(options.map(o => [o.value, o]));
    // пустое значение — «без дополнительной валюты»
    const text = o => o.value === '' ? '— ' + tx('none') : o.textContent;
    const match = o => matches(o.value, text(o), q);
    const item = (o, tag) => `<button type="button" class="cur-pick-it${o.value === select.value ? ' on' : ''}" data-cur-code="${esc(o.value)}"${o.disabled ? ' disabled' : ''}>` +
      `<span>${esc(text(o))}${tag ? `<small>${esc(tag)}</small>` : ''}</span>${o.value === select.value ? '<i data-lucide="check" style="width:16px;height:16px"></i>' : ''}</button>`;
    // быстрый выбор: страна поездки и исходные валюты — только существующие, без повторов
    const seen = new Set();
    const pins = (select._curPins || []).filter(p => p && p.code && byCode.has(p.code) && !seen.has(p.code) && seen.add(p.code));
    let html = '';
    const quick = pins.filter(p => match(byCode.get(p.code)));
    if (quick.length) html += `<div class="cur-pick-sec">${esc(tx('quick'))}</div>` + quick.map(p => item(byCode.get(p.code), tx(p.tag))).join('');
    let rest = options.filter(o => !seen.has(o.value) && match(o));
    // при поиске: точное совпадение кода, затем самые частые валюты путешественников, затем остальные по алфавиту
    if (q.trim()) {
      const code = q.trim().toUpperCase();
      const rank = o => o.value === code ? -1 : (POPULAR.indexOf(o.value) + 1 || 100);
      rest = rest.map((o, i) => [o, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map(x => x[0]);
    }
    if (rest.length) html += (quick.length ? `<div class="cur-pick-sec">${esc(tx('all'))}</div>` : '') + rest.map(o => item(o)).join('');
    list.innerHTML = html || `<div class="cur-pick-empty">${esc(tx('nothing'))}</div>`;
    if (typeof initializeIcons === 'function') initializeIcons();
  }

  window.STCurrencyPicker = { enhance, open };
})();
