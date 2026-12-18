const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const read = f => fs.readFileSync('public/' + f, 'utf8');
const html = read('index.html'), i18n = read('js/i18n.js');
function cut(start, end, source = html) {
  const pos = source.indexOf(start), last = source.indexOf(end, pos + 1);
  assert.ok(pos >= 0 && last > pos, start);
  return source.slice(pos, last);
}
const fields = {}, storage = new Map();
const localStorage = { getItem: k => storage.get(k), setItem: (k,v) => storage.set(k,v) };
let lang = 'en';
const ctx = vm.createContext({
  S: {}, window: {}, localStorage, AbortController, setTimeout, clearTimeout,
  document: { getElementById: id => fields[id], addEventListener(){}, createElement:()=>({}), head:{append(){}} },
  today: ()=>'2026-12-18', getLang:()=>lang, getCurrency:()=>ctx.S.trip.currency,
  DEMO_TRIPS:{local:{id:'demo'}}, isDemoTrip:id=>id==='demo',
  saveLocal(){}, launch(){}, resetTripScopedState(){ctx.S={};}
});
const run = source => vm.runInContext(source,ctx);
run([
  cut('const CURRENCIES =','function detectInitialLang',i18n),
  cut('function getCurrencySymbol','function applyTranslations',i18n),
  read('js/trip-currency.js'), read('js/fx-calculator.js'), read('js/module-ui-locales.js'),
  cut('function suggestTripCurrency','function tripCurrencyPins'),
  cut('const LOCALE_MAP=',"document.addEventListener('input',event=>"),
  cut('function fm(n,','function expenseViewMarkup'),
  cut('function pairRepEntryForExp','function calcExpenseShares'),
  cut('function exactShare','function owesYou'),
  cut('const DEMO_CONTENT=','async function resetDemoTrip'),
  read('js/expense-currency.js').replace('window.SplitawayExpenseCurrency={','window.SplitawayExpenseCurrency={states,load,plain,'),
  'this.demo=DEMO_CONTENT;this.currencies=CURRENCIES;this.SplitawayFx=window.SplitawayFx;'
].join('\n'));
const api=ctx.window.SplitawayExpenseCurrency, dict=ctx.window.ST_MODULE_UI_LOCALES;
const languages=['ru','en','de','fr','it','es','pt','pl','el','tr'];
assert.deepEqual(Object.keys(ctx.demo).sort(),languages.slice().sort());
const countries=Object.entries(ctx.window.TRIP_COUNTRY_CURRENCIES);
assert.ok(countries.length>=244);
const codes=ctx.currencies.map(c=>c.code);
const orderKey=names=>names.slice().sort().join('\x1f');
let conversions=0, switches=0;
for(lang of languages){
  const names=new Intl.DisplayNames(lang,{type:'region'});
  for(const [code,currency] of countries){
    const name=names.of(code);
    for(const input of [name,'TEST, '+name])assert.equal(ctx.countryCurrencyFor(input),currency,lang+' '+input);
  }
  for(const phrase of ['должен','ему должны','в расчёте','Свой курс','Курс не получен']){
    const translated=dict[lang][dict.ru.indexOf(phrase)];
    assert.ok(translated && (lang==='ru'||!/[а-яё]/i.test(translated)),lang+' '+phrase);
  }
  assert.deepEqual(Object.keys(api.words()),Object.keys(api.words()).filter(k=>api.words()[k] && (lang==='ru'||!/[а-яё]/i.test(api.words()[k]))));
  const formatted=new Intl.NumberFormat(ctx.fmtLocale(),{minimumFractionDigits:2}).format(12345.67);
  assert.equal(ctx.sanitizeMoneyText(formatted,2,'.'),'12345.67',lang);
  for(const code of codes){
    const other=code==='EUR'?'USD':'EUR';
    for(const [base,extra] of [[code,other],[other,code]]){
      ctx.S={trip:{id:'test',currency:base,secondaryCurrency:extra},me:'TEST'};
      storage.clear();
      run('expenseViewQuote=null');
      // Deliberately use a different live quote from the historic booking.
      const state=api.states.ae={code:extra,rate:{rate:1.2345,asOf:ctx.today(),source:'Manual'},manual:true};
      fields['ae-amt']={value:'100,00'};
      const saved=api.resolve('ae');
      const label=[lang,base,extra].join('/');
      assert.equal(saved?.amount,123.45,label);
      assert.equal(saved.metadata.originalCurrency,extra);
      assert.equal(saved.metadata.baseCurrency,base);
      const original=ctx.fm(100,extra), principal=ctx.fm(123.45,base);
      assert.notEqual(ctx.fm(100,base),original,label);
      assert.deepEqual({...ctx.expenseViewAmounts(saved.amount,saved.metadata)},{main:principal,secondary:original},label);
      run('expenseViewQuote={pair:expenseViewPair(),rate:2,savedAt:Date.now()}');
      assert.equal(ctx.expenseViewAmounts(saved.amount,saved.metadata).secondary,original);
      storage.set(ctx.expenseViewKey(),extra);
      assert.deepEqual({...ctx.expenseViewAmounts(saved.amount,saved.metadata)},{main:original,secondary:principal});
      assert.equal(ctx.expenseViewAmounts(123.45).main,'≈ '+ctx.fm(246.9,extra));
      state.code=base;
      assert.equal(api.resolve('ae').amount,100);
      const e={amount:saved.amount,participants:['A','B','C','D']};
      assert.equal(e.participants.reduce((sum,n)=>sum+Math.round(ctx.exactShare(e,n)*100),0),12345);
      conversions++;
    }
  }
  for(const target of languages.filter(l=>l!==lang)){
    ctx.openDemoTrip();
    const s=ctx.S, [a,b]=ctx.demo[lang].people, [x,y]=ctx.demo[target].people;
    s.trip.name='TEST — München';s.trip.dest='Токио';
    s.expenses.reverse();
    const custom={id:'extra',name:'TEST — Σ',paidBy:a,amount:10,participants:[a,b],createdBy:b,
      splits:{[a]:1,[b]:9},items:[{assignedTo:a,assignees:[a,b]}],pairReps:{[orderKey([a,b])]:a}};
    s.expenses.unshift(custom);
    s.settledDebts=[{from:a,to:b,paymentSnapshot:{recordedBy:a,fromLabel:a+' + '+b}}];
    s.treasury.holder=b;
    ctx.translateDemoTripContent(target);
    assert.equal(s.trip.name,'TEST — München');assert.equal(s.trip.dest,'Токио');
    assert.equal(s.expenses[1].name,ctx.demo[target].expenses[4]);
    assert.equal(custom.name,'TEST — Σ');assert.equal(custom.createdBy,y);
    assert.equal(custom.paidBy,x);assert.equal(custom.items[0].assignedTo,x);
    assert.equal(custom.pairReps[orderKey([x,y])],x);
    assert.deepEqual({...custom.splits},{[x]:1,[y]:9});
    assert.equal(s.settledDebts[0].paymentSnapshot.fromLabel,x+' + '+y);
    assert.equal(s.treasury.holder,y);assert.equal(s.treasury.contributions[0].member,x);
    ctx.translateDemoTripContent(lang);
    assert.deepEqual({...custom.splits},{[a]:1,[b]:9});
    switches++;
  }
}
for(const [input,expected] of Object.entries({'USA':'USD','LA, United States':'USD','UK':'GBP','Dubai, UAE':'AED','U.S.A.':'USD','United States of America':'USD','TEST — ???':null})){
  assert.equal(ctx.countryCurrencyFor(input),expected,input);
}
fields['ct-currency']={dataset:{}};
fields['ct-dest']={value:'USA'};ctx.suggestTripCurrency();assert.equal(fields['ct-currency'].value,'USD');
fields['ct-dest'].value='';ctx.suggestTripCurrency();assert.equal(fields['ct-currency'].value,'');
fields['ct-currency']={value:'PLN',dataset:{currencyManual:'1'}};
fields['ct-dest'].value='UK';ctx.suggestTripCurrency();assert.equal(fields['ct-currency'].value,'PLN');
assert.equal(api.plain(1.7234),'1.72');assert.equal(api.plain(0.002686511),'0.0027');
assert.equal(api.plain(0.000003456),'0.0000035');
lang='en';ctx.openDemoTrip();
ctx.S.members.push({name:'Alejandro'});ctx.translateDemoTripContent('es');
assert.equal(new Set(ctx.S.members.map(m=>m.name)).size,5);
ctx.S.trip.secondaryCurrency='USD';
const state=api.states.ae={code:'USD',rate:{rate:1},request:0};
for(const value of ['1e4','0','-1','1.999','', 'NaN']){fields['ae-amt'].value=value;assert.equal(api.resolve('ae'),null)}
fields['ae-amt'].value='0.01';state.rate.rate=0.01;assert.equal(api.resolve('ae'),null);
fields['ae-amt'].value='1000000';state.rate.rate=1e-7;assert.equal(api.resolve('ae').amount,0.10);
async function checkRace(){
  assert.equal(await api.backendReady(),true);
  let finish;
  ctx.SplitawayFx.requestLatestRate=()=>new Promise(resolve=>{finish=resolve});
  storage.set('sw_exp_rate_USD_EUR_2026-12-17',JSON.stringify({rate:0.91,asOf:'2026-12-17'}));
  for(const date of ['2026-12-17','2026-12-19']){
    fields['ae-date']={value:ctx.today()};
    const old=api.load('ae',true);
    fields['ae-date'].value=date;await api.load('ae');
    assert.equal(state.loading,false);
    finish({rate:1.55,asOf:ctx.today()});await old;
    assert.equal(state.rate?.rate,date<'2026-12-18'?0.91:undefined);
  }
  console.log({languages:languages.length,countries:countries.length,currencies:codes.length,conversions,switches});
}
checkRace().catch(error=>{console.error(error);process.exitCode=1});
