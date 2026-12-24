const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const html=fs.readFileSync(path.join(__dirname,'../public/index.html'),'utf8');
function part(a,b){const i=html.indexOf(a), j=html.indexOf(b,i+1);assert(i>=0&&j>i,a);return html.slice(i,j)}
const source=[part('function fm(n,currCode)','// The trip ledger'),part('function _cvRound(','function _cvRateText('),part('async function saveExpEdit(','function delExp('),part('function _aeEnteredCents()', '\nfunction render'),part('function exactState()', 'function updateExactStatus('),part('async function saveExp()', 'function buildGroupedDebts('),part('function calcTreasuryStats()', 'function renderTreasury(')].join('\n');

function run(names=['A','B','C','D']){
  const S={members:names.map(name=>({name})),expenses:[],settledDebts:[],groups:[],treasury:{total:0,spent:0,contributions:[]}};
  const form={selected:names,payer:'A',amount:10,entered:'10',metadata:{},saved:0};
  const noop=()=>{};
  const ctx={S,form,_expenseAvatarEditDraft:null,_expenseAvatarDraft:null,_saveExpPending:false,_aeExactOn:false,_aePairStore:new Map(),_aeExact:new Map(),
    document:{getElementById:id=>id==='ae-save-btn'?null:{value:id==='ae-amt'?form.entered:id.endsWith('-date')?'2026-12-18':'TEST'},querySelector:()=>({dataset:{payer:form.payer,edPayer:form.payer,moPayer:form.payer}}),querySelectorAll:()=>form.selected.map(value=>({value}))},
    window:{SplitawayExpenseCurrency:{resolve:()=>({amount:form.amount,metadata:form.metadata}),backendReady:async()=>true}},
    saveLocal:()=>form.saved++,showExpDetail:noop,canEditExpense:()=>true,toast:v=>form.toast=v,t:s=>s,uid:()=>1,rememberLocalExpenseAction:noop,notifyExpenseCreated:noop,closeModal:noop,renderAll:noop,fmtLocale:()=>'en-GB',getCurrencySymbol:()=>'€'};
  vm.runInNewContext(source+'\n'+part('function _moCents(','function updateMoSummary(')+part('function saveMyOrder(','function openEditCashList('),ctx);return ctx;
}
function expense(names=['A','B','C'],amount=10){return {id:1,participants:names,paidBy:'A',amount,fromTreasury:false}}
async function trial(){
 const out={};
 {const x=run(),e=expense();x.S.expenses=[e];out.detail={display:e.participants.map(n=>x.fm(x.shareForExp(e,n))),actual:x.calcExpenseShares()};}
 {const x=run(),e={...expense(),splits:{A:2,B:3,C:5}};x.S.expenses=[e];x.form.selected=['A','B'];await x.saveExpEdit(1);out.removed={saved:x.form.saved,participants:e.participants,shares:x.calcExpenseShares(),balance:x.calcBal()};}
 {const x=run(),e=expense(['A','B','C','D'],4);e.splits={A:1,B:1,C:1,D:1};x.S.expenses=[e];x.form.amount=.02;await x.saveExpEdit(1);out.editNegative={saved:x.form.saved,splits:e.splits,bal:x.calcBal()};}
 {const x=run();x._aeExactOn=true;x._aeExact=new Map(x.form.selected.map(n=>[n,'2']));Object.assign(x.form,{amount:.02,entered:'8',metadata:{originalAmount:8,originalCurrency:'HUF',fxRate:.0025}});await x.saveExp();out.fxNegative={saved:x.form.saved,splits:x.S.expenses[0].splits,bal:x.calcBal()};}
 {const x=run();x.S.expenses=[{...expense(['A','B','C','D'],8),splits:{A:2,B:2,C:2,D:2}}];out.convertNegative=x.convertTripCurrency('HUF','EUR',{rate:.0025}).expenses[0].splits;}
 {const x=run();x.S.expenses=[expense()];x.S.settledDebts=x.simplify(x.calcBal());out.paid={before:x.calcBal(),payments:x.S.settledDebts};Object.assign(x.S,x.convertTripCurrency('EUR','HUF',{rate:372}));out.paid.after=x.calcBal();}
 {const x=run();Object.assign(x.S.treasury,{total:.3,spent:.1});Object.assign(x.form,{amount:.2,payer:'_treasury'});await x.saveExp();out.cash={saved:x.form.saved,toast:x.form.toast};}
 {const x=run();Object.assign(x.S.treasury,{total:10,spent:8});const e={...expense(['A','B'],8),paidBy:'_treasury',fromTreasury:true,date:'2026-12-17'};x.S.expenses=[e];x.form.selected=['A'];x.form.amount=11;await x.saveExpEdit(1);out.failedEdit={saved:x.form.saved,toast:x.form.toast,after:e.participants,date:e.date,shares:x.calcTreasuryStats()};}
 {const x=run();x.S.expenses=[{...expense(['A','B'],10),items:[{price:6},{price:4}],splits:{A:6,B:4}}];x.form.selected=['A','B'];x.form.amount=20;await x.saveExpEdit(1);out.items=x.S.expenses[0];}
 {const x=run();x.S.trip={currency:'EUR'};x.window.SplitawayExpenseCurrency.code=()=>'HUF';Object.assign(x,{_saveMyOrderPending:false,_moItems:[{name:'Pizza',price:4000,assignees:['A']}],_moDate:'2026-12-17',SplitawayExpenseCurrency:x.window.SplitawayExpenseCurrency,save:x.saveLocal,updateMoSaveState:()=>{}});
 x.form.metadata={originalCurrency:'HUF',originalAmount:4000,fxRate:.0025};x.saveMyOrder();const e=x.S.expenses[0];out.orderFX={total:x.fm(e.amount),line:x.fm(e.items[0].price),metadata:e.originalCurrency};}

 assert.deepEqual(out.detail.display.map(v=>parseFloat(v)),[3.34,3.33,3.33]);
 assert.equal(out.removed.balance.C,0);
 for(const splits of [out.editNegative.splits,out.fxNegative.splits,out.convertNegative]){
   assert.ok(Object.values(splits).every(v=>v>=0));
   assert.equal(Object.values(splits).reduce((s,v)=>s+Math.round(v*100),0),2);
 }
 assert.ok(Object.values(out.paid.after).every(v=>v===0));
 assert.equal(out.cash.saved,1);
 assert.equal(out.failedEdit.saved,0);
 assert.deepEqual([...out.failedEdit.after],['A','B']);
 assert.equal(out.failedEdit.date,'2026-12-17');
 assert.deepEqual(out.items.items.map(it=>it.price),[12,8]);
 assert.equal(out.orderFX.line,out.orderFX.total);
 assert.equal(out.orderFX.metadata,'HUF');
 const x=run();
 const legacy={items:[{price:4000}],amount:10,originalAmount:4000,originalCurrency:'HUF'};
 assert.equal(x.expenseDisplayItems(legacy)[0].price,10);
 assert.equal(legacy.items[0].price,4000);
 const e={...expense(['A','B','C','D'],.02),splits:{A:0,B:0,C:.01,D:.01}};
 x.S.expenses=[e];x.form.amount=.02;
 await x.saveExpEdit(1);
 assert.deepEqual(e.splits,{A:0,B:0,C:.01,D:.01});
 for(let n=1;n<=30;n++){
   const weights=Array.from({length:n},(_,i)=>(i+1)/100);
   for(const target of [1,2,7,10,31,100,99999]){
     const parts=Object.values(x.scaleExpenseParts(weights,target/100));
     assert.ok(parts.every(v=>v>=0));
     assert.equal(parts.reduce((s,v)=>s+Math.round(v*100),0),target);
   }
 }
}
trial().catch(err=>{console.error(err);process.exitCode=1});
