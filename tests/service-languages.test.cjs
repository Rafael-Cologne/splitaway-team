const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const source=file=>fs.readFileSync('public/js/'+file+'.js','utf8').replace(/\r\n/g,'\n');
function cut(file,start,end){
  const s=source(file), pos=s.indexOf(start), last=s.indexOf(end,pos+1);
  assert.ok(pos>=0&&last>pos,start);
  return s.slice(pos,last);
}
const CURRENCIES=Array.from(new Set(Object.values(runTable()))).map(code=>({code}));
function runTable(){const window={};vm.runInNewContext(source('trip-currency'),{window,CURRENCIES:[],CURRENCY_COUNTRIES:{}});return window.TRIP_COUNTRY_CURRENCIES}
const callbacks={},data=new Map(),messages=[];
const trip={id:'TEST',name:'TEST — Lisboa',currency:'HUF'};
let lang='en',full=false;
const context=vm.createContext({
  getLang:()=>lang,document:{readyState:'loading',documentElement:{lang},addEventListener(){},getElementById:()=>null},
  STHub:{addStyles(){},registerService(id,cb){callbacks[id]=cb}},
  CURRENCIES,S:{trip},hasTrip:()=>true,trip,
  localStorage:{getItem:k=>data.get(k)||null,setItem:(k,v)=>{if(full)throw new DOMException('Full','QuotaExceededError');data.set(k,v)}},
  navigator:{onLine:true},AbortController,URL,setInterval:()=>0,setTimeout:()=>0,clearTimeout(){},
  fetch:async url=>({ok:true,json:async()=>[{address:{country_code:new URL(url).searchParams.get('q')==='Berlin'?'de':'es'}}]})
});
context.window=context;
const run=s=>vm.runInContext(s,context);
run(source('module-ui-locales')+'\n'+source('module-ui-i18n')+'\n'+cut('hub','function moduleStore','function moduleContext'));
const store=context.moduleStore,ui=context.STModuleUI;
context.ctx={trip,store:store('diary'),me:'TEST',members:[{name:'TEST'},{name:'Nadia'}],toast:m=>messages.push(m)};
store('calendar').set('dates',{start:'2026-03-29',end:'2026-03-30'});
const diary=run('(()=>{\n'+cut('modules/diary','const uid =','const DB =')+
  cut('modules/diary','const trip = ctx.trip','function weatherOf')+
  'const weatherOf=()=>({t:20}),linked=()=>[{name:"TEST"}],money=()=>"10 HUF",expSum=()=>10;\n'+
  cut('modules/diary','function dayStory','function share(text')+
  'return {put,getOrNew,dayLabel,storyText,submitDraft(draft){const src=null,isNew=true,stopRec=()=>{},openDay=()=>{},openList=()=>{};\n'+
  cut('modules/diary','function submit()','\n    }\n\n    async function addFiles')+
  '\n submit();}}})()');
const entry=diary.getOrNew('2026-03-28');
Object.assign(entry,{place:{name:'Lisboa'},photos:[{type:'photo',cap:'TEST'},{type:'video'}],rating:4,mood:'good'});
assert.equal(diary.put(entry),true);
assert.match(diary.dayLabel('2026-03-29'),/^Day 1 /);
store('checklist').set('sections',[{items:[{done:true},{done:false}]},{items:[{done:true}]}]);
const stats=run('(()=>{const list=[],ppl=[],cur=()=>"EUR",tripDays=2,ui=x=>x;\n'+cut('modules/stats','const ls =','\n')+
  '\n'+cut('modules/stats',"const diary = ls('st_mod_diary_", 'const numsHtml =')+'return Object.fromEntries(nums.map(([icon,n])=>[icon,n]))})()');
assert.equal(stats.image,1);assert.equal(stats['list-checks'],'2/3');
const bookingEvents=run('(()=>{const bText=x=>x,c=x=>x;'+cut('modules/calendar','function bookingEvents','const allEvents')+'return bookingEvents})()');
const booking={id:'test',cat:'transport',date:'2026-08-12',time:'09:00',endTime:'17:00',provider:'Sixt',place:'A',placeTo:'B'};
for(const endDate of ['',booking.date,'2026-08-13']){
  store('bookings').set('items',[{...booking,endDate}]);
  const events=bookingEvents();
  assert.equal(events.length,2);assert.equal(events[1].place,'B');assert.equal(events[1].time,'17:00');
}
for(const change of [{status:'cancelled'},{endTime:'',placeTo:''}]){
  store('bookings').set('items',[{...booking,...change}]);
  assert.equal(bookingEvents().length,change.status?0:1);
}
const duration=run('(()=>{const endOf=b=>b.endDate;'+cut('modules/bookings','function duration(b)','const dateLong')+'return duration})()');
assert.equal(duration({...booking,cat:'flight',from:'LHR',to:'BER',endDate:booking.date}),'');
for(const [file,exports] of [['translator','detectTripCC,tripLang'],['weather','rangeLabel']]){
  const src=source('modules/'+file),pos=src.lastIndexOf('})();');
  run(src.slice(0,pos)+';window.'+file+'={'+exports+'};'+src.slice(pos));
}
run(source('modules/assistant').replace(/    home\(\);\n  \}\);/,'    return {send,EXAMPLES,cardHtml};\n  });'));
async function main(){
  for(const {code} of CURRENCIES){
    for(const input of ['bus 1234.56 '+code,'1.234,56 '+code,code+' 1,234.56','1 234,56 '+code]){
      const parsed=context.STAssistant.parseMoney(input);
      assert.equal(parsed?.cur,code,input);assert.equal(parsed.amount,1234.56,input);
    }
  }
  await context.translator.detectTripCC({...trip,dest:'Berlin'});
  assert.equal(context.translator.tripLang({...trip,dest:'Berlin'}),'de');
  await context.translator.detectTripCC({...trip,dest:'Madrid'});
  assert.equal(context.translator.tripLang({...trip,dest:'Madrid'}),'es');
  const draft=diary.getOrNew('2026-03-29');draft.text='TEST — retry';
  for(lang of ['ru','en','de','fr','it','es','pt','pl','el','tr']){
    context.document.documentElement.lang=lang;
    const story=diary.storyText();
    assert.ok(story.includes('Lisboa')&&story.includes('TEST'));
    full=true;
    messages.length=0;diary.submitDraft(draft);full=false;
    assert.equal(messages.length,1);assert.equal(store('diary').get('entries').length,1);
    assert.ok(!diary.storyText().includes('retry'));
    const range=context.weather.rangeLabel('2026-12-30','2027-01-02');
    assert.match(range,/2026.*2027/);
    const assistant=callbacks.assistant({...context.ctx,store:store('assistant')});
    await assistant.send(assistant.EXAMPLES[0][1],true);
    const chat=store('assistant').get('chat'), card=chat.at(-1);
    assert.equal(card.card.dr.amount,48);
    assert.equal(card.card.dr.name,ui.translate('Ужин'),lang);
    const markup=assistant.cardHtml(card);
    assert.ok(markup.includes(ui.translate('Название'))&&markup.includes('HUF'));
    if(lang!=='ru'){
      for(const value of [story,messages[0],chat.at(-2).text,card.card.dr.name,ui.progress(2,5),
        ...['Изменить пункт','Изменить название раздела','Открыть раздел','Сказать на','Фото'].map(ui.translate),
        ...Array.from(markup.matchAll(/>([^<>]+)</g),m=>ui.translate(m[1]))]){
        assert.doesNotMatch(value,/[а-яё]/i,lang+' '+value);
      }
    }
  }
  diary.submitDraft(draft);
  assert.equal(store('diary').get('entries').length,2);
  console.log('10 locales: diary, storage retry, statistics, calendar, bookings, assistant, labels, weather and translator passed');
}
main().catch(e=>{console.error(e);process.exitCode=1});
