const {test,expect}=require('@playwright/test');
const path=require('node:path');
const fs=require('node:fs');
const root=path.resolve(__dirname,'../../public');
const origin='https://useaway.test';
if(process.env.QA_BROWSER) test.use({channel:process.env.QA_BROWSER});
const cases={ru:'HUF',en:'RSD',de:'USD',fr:'JPY',it:'GBP',es:'PLN',pt:'BRL',pl:'CZK',el:'TRY',tr:'CHF'};
for(const [lang,code] of Object.entries(cases)){
  test('local demo '+lang+' EUR/'+code,async({page})=>{
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    // No requests to the shared database, deployments, or external rate providers.
    await page.route('**/*',route=>{
      const u=new URL(route.request().url());
      const file=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));
      if(u.origin===origin&&file.startsWith(root+path.sep)&&fs.existsSync(file)&&fs.statSync(file).isFile())
        return route.fulfill({path:file});
      return route.fulfill({status:503,json:{error:'offline'}});
    });
    const checkLanguage=async selector=>{
      if(lang!=='ru')expect(await page.locator(selector).innerText()).not.toMatch(/[а-яё]/i);
    };
    await page.goto(origin+'/');
    await page.locator('.first-run-lang-btn[data-lang="'+lang+'"]').click();
    await checkLanguage('.first-run-next');
    await page.locator('.first-run-next').click();
    await expect(page.locator('html')).toHaveAttribute('lang',new RegExp('^'+lang));
    await checkLanguage('#pg-hub');
    await page.locator('[data-hub="create"]').click();
    const country=new Intl.DisplayNames(lang,{type:'region'}).of('HU');
    await page.locator('#ct-dest').fill('TEST, '+country);
    await expect(page.locator('#ct-currency')).toHaveValue('HUF');
    await page.locator('#ct-dest').fill('LA, United States');
    await expect(page.locator('#ct-currency')).toHaveValue('USD');
    await page.locator('[onclick="openDemoTrip()"]').click();
    await expect(page.locator('[data-hub="qa-expense"]')).toBeVisible();
    await checkLanguage('#pg-hub');
    await page.evaluate(extra=>{S.trip.secondaryCurrency=extra},code);
    await page.locator('[data-hub="qa-expense"]').click();
    await expect(page.locator('#ae-currency-controls [data-exp-manual]')).toBeVisible();
    const date=await page.locator('#ae-date').inputValue();
    await page.locator('#ae-name').fill('TEST — 48');
    await page.locator('#ae-amt').fill('48');
    const panel=page.locator('#ae-currency-controls');
    await panel.locator('[data-exp-code="'+code+'"]').click();
    await panel.locator('[data-exp-manual]').check();
    await panel.locator('[data-exp-rate]').fill('2');
    await page.locator('#ae-date').fill('2026-03-29');
    await expect(panel.locator('[data-exp-result]')).toContainText('24');
    await checkLanguage('#ae-currency-controls');
    await page.locator('#ae-date').fill(date);
    await page.locator('#ae-save-btn').click();
    const row=await page.evaluate(()=>S.expenses.find(e=>e.name==='TEST — 48'));
    expect(errors).toEqual([]);
    expect(row).toMatchObject({amount:24,originalAmount:48,originalCurrency:code,baseCurrency:'EUR',fxRateManual:true});
    await expect(page.locator('#m-add-exp')).not.toHaveClass(/open/);
    await expect(page.locator('#pg-dash')).toContainText('TEST — 48');
    await checkLanguage('#pg-dash');
    await page.evaluate(id=>{showExpDetail(id);openExpEdit(id)},row.id);
    await expect(page.locator('#ed-amount')).toHaveValue('48');
    await expect(page.locator('#ed-currency-controls [aria-pressed=true]')).toHaveText(new RegExp(code));
    await page.locator('#ed-amount').fill('50');
    await page.locator('[onclick^="saveExpEdit"]').click();
    await expect.poll(()=>page.evaluate(id=>S.expenses.find(e=>e.id===id).amount,row.id)).toBe(25);
    await page.evaluate(()=>closeModal('m-exp-detail'));
    await page.locator('#pg-dash .dh-back').click();
    const untranslated={};
    const scan=async id=>{
      const module=page.locator('#pg-module');
      await expect(module).toBeVisible();
      if(lang==='ru')return;
      const strings=await module.evaluate(el=>[
        ...el.innerText.split('\n'),
        ...Array.from(el.querySelectorAll('[title],[aria-label],[placeholder]')).flatMap(x=>
          ['title','aria-label','placeholder'].map(attr=>x.getAttribute(attr)||''))
      ].filter(s=>/[а-яё]/i.test(s)));
      if(strings.length)untranslated[id]=[...new Set(strings)];
    };
    for(const id of ['calendar','bookings','translator','currency','weather','checklist','stats','diary','transport','emergency','offline','guide','nearby','route','assistant']){
      if(id==='assistant')await page.evaluate(base=>{S.trip.currency=base;S.trip.secondaryCurrency='EUR'},code);
      await page.locator('.hub-tile[data-v="'+id+'"]').click();
      await scan(id);
      if(id==='checklist'){
        await page.locator('.ckl-sec-open').first().click();
        await scan('checklist items');
      }
      if(id==='assistant'){
        await page.locator('.ai-ex [data-ex]').first().click();
        await expect(page.locator('.ai-f').first()).toBeVisible();
        await scan('assistant example');
        await page.locator('.ai-acts [data-a=edit]').last().click();
        await scan('assistant edit');
        await page.locator('.ai-ed [data-a=full]').click();
        await expect(page.locator('#m-add-exp')).toHaveClass(/open/);
        await expect(panel.locator('[aria-pressed=true]')).toHaveText(/EUR/);
        await expect(page.locator('#ae-amt')).toHaveValue('48');
      }
      await page.evaluate(()=>STHub.show('home'));
    }
    expect(errors).toEqual([]);
    expect(untranslated).toEqual({});
  });
}
