/* Splitaway — receipt reading in the browser (web version) and a shared receipt-text parser.
 * Free and unlimited: text recognition (Tesseract, open source) runs on the user's own phone/computer.
 * Nothing is sent to a server. The APK keeps using Google ML Kit (native) and the same parser as a fallback. */
(function () {
  'use strict';
  const BASE = '/vendor/tesseract/';
  const LANG_MAP = { ru: 'rus+eng', de: 'deu+eng', el: 'ell+eng', tr: 'tur+eng', it: 'ita+eng', es: 'spa+eng',
    fr: 'fra+eng', pt: 'por+eng', pl: 'pol+eng', en: 'eng' };

  // ── parser ──────────────────────────────────────────────────────────────
  // Чек читается построчно. Колонки «Название   Кол-во   Сумма» разделены 2+ пробелами (Tesseract с preserve_interword_spaces):
  // так количество не склеивается с суммой («2   400,00» — это 2 шт. на 400, а не 2400).
  // Потом позиции сверяются с суммой чека («Полная сумма» / «Итого»): шум OCR в копейках, «4 §50» и т. п. исправляются,
  // скидка на весь чек («Скидка 10%») раскладывается на позиции пропорционально.
  const PRICE = '(-?\\d{1,5}(?:[ .\\u00a0]\\d{3})*[.,]\\d{2})';
  const CUR = '(?:€|eur|euro|руб\\.?|р\\.|₽|tl|₺|zł|pln|£|\\$|chf|kč|lei|ft|din\\.?|дин\\.?|rsd|kn|km)?';
  const TAIL = '(?:\\s*[*#]?\\s*[a-dA-D0-9]?\\s*[*]?)?';           // VAT code after the price: "1,29 B", "4,00 *", "2,50 A1"
  const reItem = new RegExp('^(.{1,60}?)[\\s.:_…]+' + CUR + '\\s*' + PRICE + '\\s*' + CUR + TAIL + '$', 'i');
  const rePriceCell = new RegExp('^' + CUR + '\\s*' + PRICE + '\\s*' + CUR + TAIL + '$', 'i');
  const reQtyLine = new RegExp('^\\s*(\\d{1,3})(?:[,.]0+)?\\s*(?:stk\\.?|шт\\.?|pz\\.?|kom\\.?|x|х|×|\\*)\\s*(?:x|х|×|\\*)?\\s*' + PRICE + '(?:\\s*' + CUR + ')?\\s*$', 'i');
  const reQtyInName = /^(\d{1,3})\s*(?:x|х|×|\*)?\s+(\S.*)$/i;
  const reQtyCell = /^(\d{1,3}|al|l|i|\||[iI1]l)(?:[,.]0+)?\s*(?:шт\.?|stk\.?|kom\.?|pz\.?|x|х)?$/i;
  // промежуточная сумма (до скидки) — проверяется раньше «итого», т. к. «Полная сумма» содержит «сумма»
  const reSubtotal = /(полная сумма|подытог|сумма без скидки|без скидки|zwischensumme|subtotal|sub-total|sub total|zwischen|međuzbir|medjuzbir|bez popusta|subtotale|sous-total|subtotaal|suma częściowa|ara toplam|\S+\s+cymma)/iu;  // «cyMMa» — «сумма», прочитанная латинской моделью
  const reTotal = /^(?:[^\p{L}]*)(summe|gesamt(betrag)?|zu zahlen|endbetrag|total|totale|totaal|amount due|итог[оа]?|всего|к оплате|сумма|σύνολο|toplam|razem|suma|do zapłaty|montant|à payer|importe|total a pagar|totale complessivo|ukupno|za uplatu|za pla[cć]anje|iznos|naplata|plaćeno|placeno|\S*toro\b|k onnate|onnate|ohnate)(?=$|[^\p{L}])/iu;
  const reDiscount = /(скидк|rabatt|discount|popust|sconto|descuento|remise|desconto|rabat\b|indirim|έκπτωση|nachlass|aktion|cunaka|ckuaka|cknaka|ckwaka|ckmaka|ckmdka)/iu;
  const reSkip = /(?:^|[^\p{L}])(mwst|ust\b|vat\b|tax|steuer|netto|brutto|ндс|без ндс|в т\.ч|φπα|kdv|iva\b|tva\b|ptu\b|pdv\b|rückgeld|wechselgeld|сдача|change\b|resto\b|reste|bar\b|cash|наличн|безнал|карт|card|karte|ec-cash|girocard|visa|master|maestro|kreditkarte|payment|bezahlt|gegeben|geg\.|datum|date|uhrzeit|time\b|kasse|bon\b|beleg|чек\b|кассир|смена|инн|рн ккт|фн\b|фд\b|фп\b|tel\.?|telefon|www\.|http|uid|st\.?-?nr|steuernr|tisch\b|table\b|стол\b|заказ|открыт|официант|зал\b|bed\.|bediener|trinkgeld|tip\b|rabatt gesamt|danke|thank|спасибо|grazie|gracias|merci|obrigado|teşekkür|ευχαριστ|dziękujemy|hvala|iban|bic|terminal|trace|auth|tse|signatur|seriennr|transaktion|pib\b|račun|racun)(?=$|[^\p{L}])/iu;
  const num = s => parseFloat(String(s).replace(/[  ]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
  const cents = v => Math.round(v * 100);

  // Кириллица, похожая на латиницу (rus-модель читает «Coca» как «Соса», «renom» как «гепот»):
  // слово только из таких букв в строке с латиницей переводим в латиницу
  const LOOK = { 'А':'A','В':'B','Е':'E','К':'K','М':'M','Н':'H','О':'O','Р':'P','С':'C','Т':'T','Х':'X','У':'Y','а':'a','е':'e','о':'o','р':'p','с':'c','х':'x','у':'y','к':'k','м':'m','т':'m','г':'r','п':'n','і':'i','ј':'j','ѕ':'s' };
  function fixScripts(name) {
    const words = name.split(/(\s+)/);
    const latin = (name.match(/[A-Za-zÀ-ž]/g) || []).length, cyr = (name.match(/[А-Яа-яЁё]/g) || []).length;
    if (!latin || latin < cyr / 3) return name;
    return words.map(w => /^[А-Яа-яЁё]+$/.test(w) && [...w].every(ch => LOOK[ch]) ? [...w].map(ch => LOOK[ch]).join('') : w).join('');
  }
  function cleanName(s) {
    // объём «@.33», «©.5» → «0.33», «0.5»
    return String(s).replace(/(^|\s)[@©Oo]\.(\d{1,2})(?!\d)/g, '$10.$2').replace(/(?<=\p{L})\$(?=\p{L}|¢)/gu, 'š').replace(/(?<=\p{L}|š)¢/gu, 'č').replace(/[|_~^`"“”«»<>{}\[\]\\=$§]/g, ' ').replace(/\s{2,}/g, ' ').replace(/^[\s.:,*\-–—]+|[\s.:,*\-–—]+$/g, '').trim();
  }
  function letterRatio(s) {
    const t = s.replace(/\s/g, ''); if (!t) return 0;
    return (t.match(/[A-Za-zÀ-žА-Яа-яЁёΑ-Ωα-ωάέήίόύώ]/g) || []).length / t.length;
  }
  // типичный шум OCR в числах: «200 , 00» → «200,00», «4 §50» → «4 550», «4O0» → «400»
  const DIGIT = { H: '4', h: '4', O: '0', o: '0', D: '0', Q: '0', I: '1', l: '1', '|': '1', S: '5', s: '5', '§': '5', B: '8', Z: '2', z: '2', G: '6', b: '6' };
  function fixNumbers(line) {
    return line
      .replace(/‚/g, ',')
      // сумма в колонке, прочитанная буквами: «Hoo , 00» → «400,00» (только последняя колонка перед копейками)
      .replace(/(\s{2,})([0-9HhOoDQIl|SsZzGb§ ]{2,9}?)\s*([.,])\s*(\d{2})\s*$/, (m, sp, n, sep, c) => /[0-9]/.test(n) || /^[HhOoDQIlSsZzGb§]{2,5}$/.test(n) ? sp + n.replace(/[^0-9 ]/g, ch => DIGIT[ch] || ch) + sep + c : m)
      .replace(/(\d)\s*([.,])\s+(\d{2})(?!\d)/g, '$1$2$3').replace(/(\d)\s+([.,])\s*(\d{2})(?!\d)/g, '$1$2$3')
      .replace(/(\d)[§](?=\d)|(?<=\d\s?)§(?=\d)/g, (m, d) => (d || '') + '5').replace(/§(?=\d{2}[.,]\d{2})/g, '5')
      .replace(/(?<=\d)[Oo](?=\d)|(?<=\d)[Oo](?=[.,]\d{2})/g, '0');
  }
  const SYMS = [[/€|\beur\b|euro/i, 'EUR'], [/\bdin\b|\bdin\.|дин\b|\brsd\b/i, 'RSD'], [/₽|\bруб|\brub\b/i, 'RUB'], [/\bkn\b|\bhrk\b/i, 'HRK'], [/zł|\bpln\b/i, 'PLN'],
    [/₺|\btl\b|\btry\b/i, 'TRY'], [/kč|\bczk\b/i, 'CZK'], [/\bft\b|\bhuf\b/i, 'HUF'], [/\bchf\b/i, 'CHF'], [/£|\bgbp\b/i, 'GBP'], [/\$\s?\d|\d\s?\$|\busd\b/i, 'USD'], [/\bkm\b|\bbam\b/i, 'BAM'], [/\blei\b|\bron\b/i, 'RON']];

  function readLine(raw) {
    const fixed = fixNumbers(raw);
    const cols = fixed.split(/\s{2,}|\t/).map(c => c.trim()).filter(Boolean);
    const edge = l => l.replace(/^[\s|'’‘"`_:;~•·.,=+*#\-–—]+/, '').replace(/[\s|'’‘"`_:;~•·\-–—]+$/, '').replace(/(\d[.,]\d{2}\s*[A-Da-d]?)\.$/, '$1');
    const line = edge(fixed.replace(/\s+/g, ' ').trim());
    // колонки: последняя — сумма, перед ней (если число) — количество
    if (cols.length >= 2) {
      const pm = edge(cols[cols.length - 1]).match(rePriceCell);
      if (pm) {
        let nameCols = cols.slice(0, -1), qty = 1;
        if (nameCols.length >= 2) { const q = nameCols[nameCols.length - 1].match(reQtyCell); if (q) { qty = /^\d+$/.test(q[1]) ? parseInt(q[1], 10) || 1 : 1; nameCols = nameCols.slice(0, -1); } }
        return { line, name: nameCols.join(' '), priceStr: pm[1], qty, colQty: qty > 1 || nameCols.length < cols.length - 1 };
      }
    }
    const m = line.match(reItem);
    if (!m) return { line };
    return { line, name: m[1], priceStr: m[2], qty: null };
  }

  function parseReceiptOcr(text) {
    const lines = String(text || '').split(/\r?\n/).map(l => l.replace(/ /g, ' ').trim()).filter(Boolean);
    const items = []; const discounts = []; let total = null, subtotal = null, pendingQty = null, afterTotal = false, pct = null;
    const allCents = [];
    for (const raw of lines) {
      const L = readLine(raw);
      const q = L.line.match(reQtyLine);
      if (q) { pendingQty = { qty: parseInt(q[1], 10), unit: num(q[2]) }; continue; }
      if (!L.priceStr) continue;
      let name = cleanName(L.name); const price = num(L.priceStr);
      if (!isFinite(price)) continue;
      allCents.push(Math.abs(cents(price)) % 100);
      const pm = L.line.match(/(-?\d{1,2})\s*%/);
      if (reSubtotal.test(name)) { if (price > 0) subtotal = price; continue; }
      if (reDiscount.test(name) || (price < 0 && /%/.test(L.line))) {
        if (pm) pct = Math.abs(parseInt(pm[1], 10));
        discounts.push({ amount: -Math.abs(price), afterItems: true }); continue;
      }
      if (reTotal.test(name)) { if (price > 0 && (total == null || !afterTotal)) total = price; afterTotal = true; continue; }
      if (afterTotal) continue;                    // everything below the total line is payment/tax info
      if (reSkip.test(name)) continue;
      if (Math.abs(price) >= 1000000) continue;
      // нераспознанная строка суммы («floniiaa cyMMa» вместо «Полная сумма»): цена = сумме всех позиций выше
      const sumNow = items.reduce((s, it) => s + cents(it.totalPrice), 0);
      if (price > 0 && items.length >= 2 && subtotal == null && Math.abs(cents(price) - sumNow) <= Math.max(2, sumNow * 0.01)) { subtotal = price; continue; }
      if (subtotal != null && price < 0) { discounts.push({ amount: price }); continue; }
      if (subtotal != null && price > 0 && cents(price) === cents(subtotal) + discounts.reduce((s, d) => s + cents(d.amount), 0) && discounts.length) { total = price; afterTotal = true; continue; }
      if (price < 0) {                              // скидка на одну позицию — строкой ниже неё
        if (items.length) items[items.length - 1].totalPrice = Math.round((items[items.length - 1].totalPrice + price) * 100) / 100;
        continue;
      }
      if (price === 0) continue;
      let qty = L.qty || 1;
      if (L.qty == null) {
        const qn = name.match(reQtyInName);
        if (qn && letterRatio(qn[2]) > 0.5) { qty = parseInt(qn[1], 10) || 1; name = cleanName(qn[2]); }
      }
      if (pendingQty && Math.abs(pendingQty.qty * pendingQty.unit - price) < 0.011) qty = pendingQty.qty;
      pendingQty = null;
      name = fixScripts(name);
      if (name.length < 2 || letterRatio(name) < 0.45) continue;
      // «2 400,00» без колонок: может быть «2 шт. · 400,00» — запомним второй вариант для сверки с суммой чека
      let alt = null;
      const sp = L.priceStr.match(/^(\d{1,3})[  ](\d{3}[.,]\d{2})$/);
      if (sp && L.qty == null) alt = { price: num(sp[2]), qty: parseInt(sp[1], 10) };
      const doubtful = name.length < 3 || letterRatio(name) < 0.7 || /[^\p{L}\p{N}\s.,%/&'+()\-]/u.test(name);
      items.push({ name: name.charAt(0).toUpperCase() + name.slice(1), totalPrice: Math.round(price * 100) / 100, quantity: qty,
        needsReview: doubtful, confidence: doubtful ? 0.5 : 0.85, _alt: alt });
    }
    // строка «итого», распознанная как позиция: последняя позиция = сумме остальных
    if (total == null && subtotal == null && items.length > 2) {
      const last = items[items.length - 1]; const rest = items.slice(0, -1).reduce((s, it) => s + cents(it.totalPrice), 0);
      if (rest === cents(last.totalPrice)) { items.pop(); total = last.totalPrice; }
    }
    // ── сверка с суммой чека ──
    const disc = discounts.reduce((s, d) => s + cents(d.amount), 0);
    // «Итого» и скидка читаются надёжнее, чем «Полная сумма» (20 060 вместо 20 050): если они не сходятся — верим итогу
    let target = subtotal != null ? cents(subtotal) : (total != null ? cents(total) - disc : null);
    if (subtotal != null && total != null && disc && cents(subtotal) + disc !== cents(total)) target = cents(total) - disc;
    const sum = () => items.reduce((s, it) => s + cents(it.totalPrice), 0);
    let reconciled = target != null && sum() === target;
    if (target != null && !reconciled && items.length) {
      // 1) копейки: на чеке почти все суммы «,00» — «200,06» / «400,90» это шум
      const zero = allCents.filter(c => c === 0).length;
      if (zero >= allCents.length * 0.6) items.forEach(it => { if (cents(it.totalPrice) % 100) { it.totalPrice = Math.floor(it.totalPrice); it.needsReview = true; } });
      reconciled = sum() === target;
      // 2) «2 400,00»: количество + сумма вместо тысяч
      const alts = items.filter(it => it._alt);
      if (!reconciled && alts.length && alts.length <= 12) {
        for (let mask = 1; mask < (1 << alts.length) && !reconciled; mask++) {
          const s = sum() + alts.reduce((a, it, i) => a + (mask & (1 << i) ? cents(it._alt.price) - cents(it.totalPrice) : 0), 0);
          if (s === target) { alts.forEach((it, i) => { if (mask & (1 << i)) { it.totalPrice = it._alt.price; it.quantity = it._alt.qty; } }); reconciled = true; }
        }
      }
      // 3) одна неверно прочитанная цифра («3 006» вместо «3 000», «4 650» вместо «4 550»): ровно один вариант — исправляем
      if (!reconciled) {
        const diff = sum() - target, hits = [];
        items.forEach(it => {
          const want = cents(it.totalPrice) - diff; if (want <= 0) return;
          const a = String(cents(it.totalPrice)), b = String(want);
          if (a.length === b.length && [...a].filter((ch, i) => ch !== b[i]).length === 1) hits.push([it, want]);
        });
        if (hits.length === 1) { hits[0][0].totalPrice = hits[0][1] / 100; hits[0][0].needsReview = true; reconciled = true; }
      }
    }
    // ── скидка на весь чек: раскладываем на позиции пропорционально (копейка в копейку) ──
    let discountInfo = null;
    const finalTotal = total != null ? cents(total) : (target != null ? target + disc : null);
    if (reconciled && finalTotal != null && finalTotal < sum() && items.length) {
      const before = sum(), shares = items.map(it => cents(it.totalPrice) * finalTotal / before);
      const floor = shares.map(Math.floor); let rest = finalTotal - floor.reduce((a, b) => a + b, 0);
      shares.map((v, i) => [v - floor[i], i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (rest > 0) { floor[i]++; rest--; } });
      items.forEach((it, i) => { it.fullPrice = it.totalPrice; it.totalPrice = floor[i] / 100; });
      discountInfo = { percent: pct, amount: (before - finalTotal) / 100, before: before / 100 };
    }
    items.forEach(it => delete it._alt);
    let currency = null;
    for (const [re, code] of SYMS) if (re.test(text)) { currency = code; break; }
    return { items, total: finalTotal != null ? finalTotal / 100 : total, subtotal, discount: discountInfo, reconciled, currency, provider: 'web-tesseract' };
  }

  // ── image → text (Tesseract in the browser) ─────────────────────────────
  let _loader = null;
  function loadTesseract() {
    if (window.Tesseract) return Promise.resolve(window.Tesseract);
    if (_loader) return _loader;
    _loader = new Promise((resolve, reject) => {
      const s = document.createElement('script'); s.src = BASE + 'tesseract.min.js';
      s.onload = () => window.Tesseract ? resolve(window.Tesseract) : reject(new Error('tesseract_missing'));
      s.onerror = () => { _loader = null; reject(new Error('tesseract_load_failed')); };
      document.head.appendChild(s);
    });
    return _loader;
  }
  async function prepareImage(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      await new Promise((ok, no) => { img.onload = ok; img.onerror = no; img.src = url; });
      const maxSide = 2200; const k = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
      const g = c.getContext('2d'); g.drawImage(img, 0, 0, c.width, c.height);
      // grayscale + contrast stretch: thermal receipts are often pale
      const d = g.getImageData(0, 0, c.width, c.height); const a = d.data; let lo = 255, hi = 0;
      for (let i = 0; i < a.length; i += 4) { const v = (a[i] * 299 + a[i + 1] * 587 + a[i + 2] * 114) / 1000; a[i] = v; if (v < lo) lo = v; if (v > hi) hi = v; }
      const span = Math.max(40, hi - lo);
      for (let i = 0; i < a.length; i += 4) { const v = Math.max(0, Math.min(255, (a[i] - lo) * 255 / span)); a[i] = a[i + 1] = a[i + 2] = v; }
      g.putImageData(d, 0, 0);
      return c;
    } finally { URL.revokeObjectURL(url); }
  }
  async function readReceiptImage(file, lang, onProgress) {
    const T = await loadTesseract();
    const langs = LANG_MAP[(lang || 'en').slice(0, 2)] || 'eng';
    const worker = await T.createWorker(langs, 1, {
      workerPath: BASE + 'worker.min.js', corePath: BASE, langPath: BASE + 'lang', gzip: true,
      workerBlobURL: false,
      logger: m => { if (onProgress && m && typeof m.progress === 'number') onProgress(m.status, m.progress); }
    });
    try {
      await worker.setParameters({ tessedit_pageseg_mode: '6', preserve_interword_spaces: '1' });
      const canvas = await prepareImage(file);
      const { data } = await worker.recognize(canvas);
      return data.text || '';
    } finally { try { await worker.terminate(); } catch (_) {} }
  }
  // pick an image: camera or gallery (the phone offers both)
  function pickImage() {
    return new Promise(resolve => {
      const input = document.createElement('input'); input.type = 'file'; input.accept = 'image/*';
      input.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0.01';
      document.body.appendChild(input);
      let done = false; const finish = f => { if (done) return; done = true; input.remove(); resolve(f); };
      input.addEventListener('change', () => finish(input.files && input.files[0] || null), { once: true });
      input.addEventListener('cancel', () => finish(null), { once: true });
      input.click();
    });
  }
  async function scanReceiptWeb(lang, onProgress, file) {
    const f = file || await pickImage();
    if (!f) { const e = new Error('cancelled'); e.code = 'USER_CANCELLED'; throw e; }
    if (!/^image\//.test(f.type || 'image/')) { const e = new Error('not_image'); e.code = 'NOT_IMAGE'; throw e; }
    // Первый проход — на языке приложения. Если позиции не сходятся с суммой чека (часто: чек на кириллице,
    // а приложение на немецком — «FOCTEBON CHET»), читаем ещё раз русской моделью и берём лучший результат.
    const l0 = (lang || 'en').slice(0, 2);
    const half = (a, b) => (s, p) => onProgress && onProgress(s, a + (b - a) * (p || 0));
    let text = await readReceiptImage(f, lang, l0 === 'ru' ? onProgress : half(0, 0.5));
    let result = parseReceiptOcr(text);
    if (!result.reconciled && l0 !== 'ru') {
      try {
        const text2 = await readReceiptImage(f, 'ru', half(0.5, 1));
        const r2 = parseReceiptOcr(text2);
        if ((r2.reconciled && !result.reconciled) || (!result.reconciled && r2.total != null && result.total == null) ||
            (r2.reconciled === result.reconciled && r2.items.length > result.items.length)) {
          // цены — из сошедшегося прохода, а латинские названия — из первого, если строки совпадают по порядку
          // («Bor Moskovski» лучше, чем «Вог&& Mosikovski»; кириллическое «XpeHoByxa» из латинской модели не берём)
          const cyr = n => /[А-Яа-яЁё]/.test(n), garbled = n => /[a-z][A-Z][a-z]/.test(n);
          if (r2.items.length === result.items.length) r2.items.forEach((it, i) => { const n1 = result.items[i].name; if (cyr(it.name) && !cyr(n1) && !garbled(n1)) it.name = n1; });
          result = r2; text = text2;
        }
      } catch (_) {}
    }
    return { success: true, parsedResult: result, rawText: text };
  }
  window.SplitawayReceipt = { parseReceiptOcr, scanReceiptWeb, readReceiptImage };
})();
