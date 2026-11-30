/* Балансы → Долги: пояснение «с учётом взаимозачёта» и окно «Как посчитано».
 * Ничего не пересчитывает по-новому: использует те же calcBal(), simplify() и buildGroupedDebts(),
 * что и список долгов, и показывает, из чего получились итоговые переводы. */
(function () {
  'use strict';
  const TXT = {
    ru: { note: 'Суммы показаны с учётом взаимозачёта: встречные долги вычтены, а цепочки сокращены (если А должен Б, а Б должен В, А платит сразу В). Так переводов меньше, а каждый получает и отдаёт ровно свою сумму.', more: 'Как посчитано', title: 'Как посчитаны долги', s1: '1. Итог по каждому', s1h: 'Сколько каждый заплатил за других минус его доля во всех расходах и уже сделанные переводы.', gets: 'получит', gives: 'отдаст', even: 'в расчёте', s2: '2. Долги по расходам — до взаимозачёта', s2h: 'Кто кому должен по каждому расходу, встречные суммы между двумя участниками уже вычтены.', s3: '3. Итоговые переводы', s3h: 'Те же итоги по каждому, но меньшим числом переводов. Эти строки показаны на экране «Долги».', count: 'Переводов: {a} вместо {b}', none: 'Нет долгов', close: 'Закрыть' },
    en: { note: 'Amounts are netted: mutual debts are offset and chains are shortened (if A owes B and B owes C, A pays C directly). Fewer transfers, and everyone still pays or receives exactly their amount.', more: 'How it was calculated', title: 'How debts are calculated', s1: '1. Total for each person', s1h: 'What each person paid for others minus their share of all expenses and transfers already made.', gets: 'gets back', gives: 'pays', even: 'settled', s2: '2. Debts per expense — before netting', s2h: 'Who owes whom for each expense; amounts between the same two people are already offset.', s3: '3. Final transfers', s3h: 'The same totals with fewer transfers. These are the rows on the Debts screen.', count: 'Transfers: {a} instead of {b}', none: 'No debts', close: 'Close' },
    de: { note: 'Beträge mit Verrechnung: gegenseitige Schulden werden abgezogen und Ketten verkürzt (schuldet A B und B C, zahlt A direkt an C). So gibt es weniger Überweisungen, und jeder zahlt oder erhält genau seinen Betrag.', more: 'So wurde gerechnet', title: 'So werden Schulden berechnet', s1: '1. Ergebnis pro Person', s1h: 'Was jemand für andere bezahlt hat, minus sein Anteil an allen Ausgaben und bereits erfolgte Zahlungen.', gets: 'bekommt', gives: 'zahlt', even: 'ausgeglichen', s2: '2. Schulden je Ausgabe — vor der Verrechnung', s2h: 'Wer wem für jede Ausgabe schuldet; Gegenbeträge zwischen denselben zwei Personen sind schon abgezogen.', s3: '3. Endgültige Überweisungen', s3h: 'Dieselben Ergebnisse mit weniger Überweisungen. Das sind die Zeilen unter „Schulden“.', count: 'Überweisungen: {a} statt {b}', none: 'Keine Schulden', close: 'Schließen' },
    es: { note: 'Importes compensados: las deudas mutuas se restan y las cadenas se acortan (si A debe a B y B debe a C, A paga directamente a C). Menos transferencias, y cada uno paga o recibe exactamente su importe.', more: 'Cómo se calculó', title: 'Cómo se calculan las deudas', s1: '1. Resultado de cada persona', s1h: 'Lo que cada uno pagó por los demás menos su parte de todos los gastos y los pagos ya hechos.', gets: 'recibe', gives: 'paga', even: 'saldado', s2: '2. Deudas por gasto — antes de compensar', s2h: 'Quién debe a quién por cada gasto; los importes entre las mismas dos personas ya están compensados.', s3: '3. Transferencias finales', s3h: 'Los mismos resultados con menos transferencias. Son las filas de la pantalla Deudas.', count: 'Transferencias: {a} en lugar de {b}', none: 'Sin deudas', close: 'Cerrar' },
    fr: { note: 'Montants compensés : les dettes réciproques sont déduites et les chaînes raccourcies (si A doit à B et B doit à C, A paie directement C). Moins de virements, et chacun paie ou reçoit exactement son montant.', more: 'Comment c’est calculé', title: 'Comment les dettes sont calculées', s1: '1. Résultat par personne', s1h: 'Ce que chacun a payé pour les autres, moins sa part de toutes les dépenses et les remboursements déjà faits.', gets: 'reçoit', gives: 'paie', even: 'quitte', s2: '2. Dettes par dépense — avant compensation', s2h: 'Qui doit à qui pour chaque dépense ; les montants entre les deux mêmes personnes sont déjà compensés.', s3: '3. Virements finaux', s3h: 'Les mêmes résultats avec moins de virements. Ce sont les lignes de l’écran Dettes.', count: 'Virements : {a} au lieu de {b}', none: 'Aucune dette', close: 'Fermer' },
    pt: { note: 'Valores compensados: as dívidas mútuas são descontadas e as cadeias encurtadas (se A deve a B e B deve a C, A paga diretamente a C). Menos transferências, e cada um paga ou recebe exatamente o seu valor.', more: 'Como foi calculado', title: 'Como as dívidas são calculadas', s1: '1. Resultado de cada pessoa', s1h: 'O que cada um pagou pelos outros menos a sua parte em todas as despesas e os pagamentos já feitos.', gets: 'recebe', gives: 'paga', even: 'sem saldo', s2: '2. Dívidas por despesa — antes da compensação', s2h: 'Quem deve a quem em cada despesa; os valores entre as mesmas duas pessoas já estão compensados.', s3: '3. Transferências finais', s3h: 'Os mesmos resultados com menos transferências. São as linhas do ecrã Dívidas.', count: 'Transferências: {a} em vez de {b}', none: 'Sem dívidas', close: 'Fechar' },
    it: { note: 'Importi compensati: i debiti reciproci vengono sottratti e le catene accorciate (se A deve a B e B deve a C, A paga direttamente C). Meno trasferimenti, e ognuno paga o riceve esattamente il suo importo.', more: 'Come è calcolato', title: 'Come si calcolano i debiti', s1: '1. Risultato per persona', s1h: 'Quanto ognuno ha pagato per gli altri meno la sua quota di tutte le spese e i pagamenti già fatti.', gets: 'riceve', gives: 'paga', even: 'in pari', s2: '2. Debiti per spesa — prima della compensazione', s2h: 'Chi deve a chi per ogni spesa; gli importi tra le stesse due persone sono già compensati.', s3: '3. Trasferimenti finali', s3h: 'Gli stessi risultati con meno trasferimenti. Sono le righe della schermata Debiti.', count: 'Trasferimenti: {a} invece di {b}', none: 'Nessun debito', close: 'Chiudi' },
    pl: { note: 'Kwoty po rozliczeniu wzajemnym: wzajemne długi są odejmowane, a łańcuchy skracane (jeśli A jest winien B, a B jest winien C, A płaci od razu C). Mniej przelewów, a każdy płaci lub otrzymuje dokładnie swoją kwotę.', more: 'Jak to policzono', title: 'Jak liczone są długi', s1: '1. Wynik każdej osoby', s1h: 'Ile ktoś zapłacił za innych minus jego udział we wszystkich wydatkach i już wykonane przelewy.', gets: 'otrzyma', gives: 'odda', even: 'rozliczony', s2: '2. Długi z wydatków — przed rozliczeniem', s2h: 'Kto komu jest winien za każdy wydatek; kwoty między tymi samymi dwiema osobami są już odjęte.', s3: '3. Końcowe przelewy', s3h: 'Te same wyniki przy mniejszej liczbie przelewów. To wiersze z ekranu Długi.', count: 'Przelewy: {a} zamiast {b}', none: 'Brak długów', close: 'Zamknij' },
    el: { note: 'Τα ποσά είναι συμψηφισμένα: τα αμοιβαία χρέη αφαιρούνται και οι αλυσίδες συντομεύονται (αν ο Α χρωστά στον Β και ο Β στον Γ, ο Α πληρώνει απευθείας τον Γ). Λιγότερες μεταφορές, και ο καθένας πληρώνει ή παίρνει ακριβώς το ποσό του.', more: 'Πώς υπολογίστηκε', title: 'Πώς υπολογίζονται τα χρέη', s1: '1. Αποτέλεσμα ανά άτομο', s1h: 'Όσα πλήρωσε ο καθένας για άλλους μείον το μερίδιό του σε όλα τα έξοδα και τις πληρωμές που έγιναν.', gets: 'παίρνει', gives: 'δίνει', even: 'εξοφλημένος', s2: '2. Χρέη ανά έξοδο — πριν τον συμψηφισμό', s2h: 'Ποιος χρωστά σε ποιον για κάθε έξοδο· τα ποσά μεταξύ των ίδιων δύο ατόμων έχουν ήδη συμψηφιστεί.', s3: '3. Τελικές μεταφορές', s3h: 'Τα ίδια αποτελέσματα με λιγότερες μεταφορές. Αυτές είναι οι γραμμές της οθόνης Χρέη.', count: 'Μεταφορές: {a} αντί για {b}', none: 'Κανένα χρέος', close: 'Κλείσιμο' },
    tr: { note: 'Tutarlar mahsuplaşmadan sonra gösterilir: karşılıklı borçlar düşülür, zincirler kısaltılır (A, B’ye ve B, C’ye borçluysa A doğrudan C’ye öder). Daha az transfer olur ve herkes tam kendi tutarını öder veya alır.', more: 'Nasıl hesaplandı', title: 'Borçlar nasıl hesaplanır', s1: '1. Kişi başına sonuç', s1h: 'Her kişinin başkaları için ödediği tutar, eksi tüm harcamalardaki payı ve yapılmış ödemeler.', gets: 'alacak', gives: 'ödeyecek', even: 'borcu/alacağı yok', s2: '2. Harcama bazında borçlar — mahsuplaşma öncesi', s2h: 'Her harcama için kim kime borçlu; aynı iki kişi arasındaki tutarlar zaten düşülmüştür.', s3: '3. Son transferler', s3h: 'Aynı sonuçlar, daha az transferle. Bunlar Borçlar ekranındaki satırlardır.', count: 'Transfer: {b} yerine {a}', none: 'Borç yok', close: 'Kapat' }
  };
  const tx = k => (TXT[typeof getLang === 'function' ? getLang() : 'ru'] || TXT.en)[k];
  const e = v => typeof escHtml === 'function' ? escHtml(v) : String(v);

  // имя участника или «Филимон + Филимонша» для пары/семьи (как в списке долгов)
  const unitKey = name => { const g = typeof groupOf === 'function' ? groupOf(name) : null; return g ? 'grp§' + g.members.slice().sort().join('§') : name; };
  const unitLabel = key => key.startsWith('grp§') ? key.slice(4).split('§').join(' + ') : key;
  const infoLabel = info => typeof debtRepresentativeName === 'function' ? debtRepresentativeName(info) : (info.label || info.members.join(' + '));

  function note() {
    return `<div class="card bal-explain-note" style="font-size:0.78rem;line-height:1.5;color:var(--t2);padding:11px 13px">${e(tx('note'))}` +
      ` <button type="button" class="btn btn-g btn-sm" style="margin-top:7px;display:flex;gap:6px;align-items:center" onclick="STBalanceExplain.open()"><i data-lucide="info" style="width:13px;height:13px"></i>${e(tx('more'))}</button></div>`;
  }

  // долги по каждому расходу (участник → кто платил) и уже сделанные переводы
  function rawDebts() {
    const out = [];
    S.expenses.forEach(x => {
      if (x.fromTreasury || x.paidBy === '_treasury') return;
      Object.entries(expenseSharesCents(x)).forEach(([p, c]) => { if (p !== x.paidBy && c > 0) out.push({ from: p, to: x.paidBy, amount: c / 100 }); });
    });
    (S.settledDebts || []).forEach(sd => { if (!sd.voidedAt) out.push({ from: sd.to, to: sd.from, amount: Number(sd.amount) || 0 }); });
    return out;
  }

  function row(left, right, color) {
    return `<div style="display:flex;justify-content:space-between;gap:10px;padding:7px 0;border-bottom:1px solid var(--b1);font-size:0.84rem">` +
      `<span style="min-width:0">${left}</span><span style="font-family:var(--mono);font-weight:700;white-space:nowrap;color:${color || 'var(--text)'}">${right}</span></div>`;
  }
  const debtRow = d => row(`<b>${e(infoLabel(d.fromInfo))}</b> → <b>${e(infoLabel(d.toInfo))}</b>`, e(fm(d.amount)));

  function open() {
    const bal = calcBal(), cents = balCents(bal);
    // 1. итог по каждому (пары и семьи — одной строкой, как в списке долгов)
    const units = new Map();
    Object.entries(cents).forEach(([n, c]) => { const k = unitKey(n); units.set(k, (units.get(k) || 0) + c); });
    const s1 = [...units.entries()].sort((a, b) => b[1] - a[1]).map(([k, c]) =>
      row(e(unitLabel(k)) + ` <small style="color:var(--t2)">${e(c > 0 ? tx('gets') : c < 0 ? tx('gives') : tx('even'))}</small>`,
        e((c > 0 ? '+' : c < 0 ? '−' : '') + fm(Math.abs(c) / 100)), c > 0 ? 'var(--green)' : c < 0 ? 'var(--red)' : 'var(--t2)')).join('');
    // 2. до взаимозачёта, 3. итоговые переводы
    const before = buildGroupedDebts(rawDebts());
    const after = buildGroupedDebts(simplify(bal));
    const list = arr => arr.length ? arr.map(debtRow).join('') : `<div style="color:var(--t2);font-size:0.84rem;padding:6px 0">${e(tx('none'))}</div>`;
    const sec = (t, h) => `<div style="font-weight:700;margin-top:16px">${e(t)}</div><div style="font-size:0.75rem;color:var(--t2);line-height:1.45;margin:3px 0 4px">${e(h)}</div>`;
    let ov = document.getElementById('m-bal-explain');
    if (!ov) {
      ov = document.createElement('div'); ov.className = 'ov'; ov.id = 'm-bal-explain';
      ov.innerHTML = '<div class="mdl" style="max-height:86vh;overflow-y:auto"></div>';
      ov.addEventListener('click', ev => { if (ev.target === ov || ev.target.closest('[data-bal-close]')) closeModal('m-bal-explain'); });
      document.body.appendChild(ov);
    }
    ov.firstChild.innerHTML = '<div class="mdl-handle"></div>' +
      `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><div class="mdl-title">${e(tx('title'))}</div>` +
      `<button type="button" class="btn btn-g btn-sm btn-ic" data-bal-close aria-label="${e(tx('close'))}"><i data-lucide="x" style="width:15px;height:15px"></i></button></div>` +
      sec(tx('s1'), tx('s1h')) + s1 +
      sec(tx('s2'), tx('s2h')) + list(before) +
      sec(tx('s3'), tx('s3h')) + list(after) +
      (before.length > after.length ? `<div style="margin-top:10px;font-size:0.8rem;color:var(--ac2);font-weight:600">${e(tx('count').replace('{a}', after.length).replace('{b}', before.length))}</div>` : '');
    openModal('m-bal-explain');
    if (typeof initializeIcons === 'function') initializeIcons();
  }

  window.STBalanceExplain = { note, open, rawDebts };
})();
