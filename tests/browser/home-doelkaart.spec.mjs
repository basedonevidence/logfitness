import {test,expect} from '@playwright/test';
import {randomUUID} from 'node:crypto';
import {klantServer} from '../helpers/klant-server.mjs';
import {today} from '../../assets/services/core.js';

// De kaart "Jouw hoofddoel" op Vandaag (23/12/2026), gelijk aan de twee apps. Op het web staat ze uit achter één schakelaar
// in today.js, want daar staat de knop naar Skool. Deze test bewaakt beide standen: uit verandert er niets, en aan houdt de
// kaart haar plaats vrij terwijl ze laadt en staan de drie balkjes op één lijn.
const vandaag=today(),dagen=n=>{const d=new Date(`${vandaag}T12:00:00Z`);d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
let app,sam;
const zetAan=page=>page.route('**/assets/features/client/today.js',async route=>{const antwoord=await route.fetch(),tekst=await antwoord.text();expect(tekst).toContain('DOELKAART_OP_BEGINSCHERM=false');await route.fulfill({response:antwoord,body:tekst.replace('DOELKAART_OP_BEGINSCHERM=false','DOELKAART_OP_BEGINSCHERM=true')});});
// De plaats van de tegels, gemeten vanaf de knop naar Skool: los van het zachte verschijnen van de pagina.
const plaatsen=page=>page.locator('.home-tegel').evaluateAll(xs=>{const eerste=document.querySelector('.home-breed--skool').offsetTop;return xs.map(x=>x.offsetTop-eerste);});
const geenOverloop=async page=>expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);

test.beforeAll(async()=>{
 app=await klantServer('doelkaart');
 sam=await app.account('Sam',{rijen:{
  targets:[{valid_from:dagen(-30),data:{target_kcal:2300,doel_gewicht_kg:78.2,target_stappen:9000,adherence:{workouts_per_week:3},beginscherm:{hoofddoel:'gewicht',klein:['stappen','voeding','workouts']}}}],
  body_metrics:[{log_date:dagen(-30),data:{type:'tanita',weight:82.8}},{log_date:dagen(-1),data:{type:'tanita',weight:81.4}}],
  daily_logs:[{log_date:vandaag,data:{stappen:6850}}],
  nutrition_logs:[{log_date:vandaag,request_id:randomUUID(),data:{datum:vandaag,maaltijd:'lunch',items:[{name:'Rijst met kip',grams:400,kcal:851,eiwit:40,vet:20,kh:90,vezels:5,source:'mdk'}]}}],
 }});
});
test.afterAll(async()=>app?.sluit());

test('uit: de knop naar Skool en vier tegels, en er wordt niets extra opgehaald',async({page})=>{
 const extra=[];page.on('request',r=>{if(/home-doelkaart|\/log\/doelen/.test(r.url()))extra.push(r.url());});
 await app.login(page,sam);await page.goto(`${app.origin}/app/`);
 await expect(page.locator('.home-tegel')).toHaveCount(4);await expect(page.locator('.home-breed--skool')).toBeVisible();
 await page.waitForLoadState('networkidle');
 await expect(page.locator('.doelkaart')).toHaveCount(0);expect(extra).toEqual([]);
});

test('aan: het cijfer groot, de drie kleine doelen met hun balkje op één lijn, en de tegels verspringen niet terwijl ze laadt',async({page})=>{
 const fouten=[];page.on('pageerror',e=>fouten.push(String(e)));
 let door;const wacht=new Promise(r=>{door=r;});
 await page.route('**/api/v2/log/doelen**',async route=>{await wacht;await route.continue();});
 await zetAan(page);await app.login(page,sam);
 // De eerste keer kent het toestel de hoogte nog niet; dan geldt de gewone hoogte op dit scherm.
 await page.goto(`${app.origin}/app/`);await expect(page.locator('.home-tegel')).toHaveCount(4);
 await expect(page.locator('.doelkaart--laadt')).toHaveCount(1);await expect(page.locator('.doelkaart-cijfer')).toHaveCount(0);
 const voor=await plaatsen(page);door();
 await expect(page.locator('.doelkaart-cijfer')).toHaveText('81,4 kg');await page.evaluate(()=>document.fonts.ready);
 expect(await plaatsen(page)).toEqual(voor);
 const kaart=page.locator('.doelkaart');
 await expect(kaart).toHaveAttribute('aria-label','Jouw hoofddoel, 81,4 kg, Huidig, Doel 78,2 kg, -3,2 kg te gaan, Stappen, 6.850, van 9.000, Voeding, 851, van 2.300 kcal, Training, 0, van 3 deze week');
 await expect(page.locator('.doelkaart-waarde b')).toHaveText(['6.850','851','0']);await expect(page.locator('.doelkaart-achter')).toHaveText(['van 9.000','van 2.300 kcal','van 3 deze week']);
 expect(await page.locator('.doelkaart-cijfer').evaluate(x=>parseFloat(getComputedStyle(x).fontSize))).toBe(74);
 // Op 320 breed slaat hoogstens een deel van de drie regels om; de balkjes blijven op één lijn en niets steekt uit.
 for(const breed of [390,320]){
  await page.setViewportSize({width:breed,height:640});await geenOverloop(page);
  const lijn=await page.locator('.doelkaart-balk--klein').evaluateAll(xs=>xs.map(x=>x.getBoundingClientRect().top));
  expect(lijn).toHaveLength(3);expect(Math.max(...lijn)-Math.min(...lijn),`balkjes op ${breed}`).toBeLessThan(1);
  const waarden=await page.locator('.doelkaart-waarde').evaluateAll(xs=>xs.map(x=>x.getBoundingClientRect().top));expect(Math.max(...waarden)-Math.min(...waarden)).toBeLessThan(1);
 }
 // Ook als alleen het middelste omslaat.
 await page.locator('.doelkaart-achter').nth(1).evaluate(x=>{x.innerHTML='van 2.300<br>kcal';});
 const lijn=await page.locator('.doelkaart-balk--klein').evaluateAll(xs=>xs.map(x=>x.getBoundingClientRect().top));expect(Math.max(...lijn)-Math.min(...lijn)).toBeLessThan(1);
 // Een volgende keer houdt ze de plaats van vorige keer vrij, ook op dit smallere scherm.
 await expect.poll(()=>kaart.evaluate(x=>Number(localStorage.getItem('mdk2-begin-kaart-hoogte'))-x.offsetHeight)).toBe(0);
 const hoogte=await kaart.evaluate(x=>x.offsetHeight);
 await page.unroute('**/api/v2/log/doelen**');let later;const nog=new Promise(r=>{later=r;});await page.route('**/api/v2/log/doelen**',async route=>{await nog;await route.continue();});
 await page.reload();await expect(page.locator('.doelkaart--laadt')).toHaveCount(1);
 expect(await page.locator('.doelkaart--laadt').evaluate(x=>x.offsetHeight)).toBe(hoogte);later();
 await expect(page.locator('.doelkaart-cijfer')).toHaveText('81,4 kg');
 await kaart.click();await expect(page).toHaveURL(/\/app\/progressie\.html$/);
 expect(fouten).toEqual([]);
});

test('aan, maar de cijfers komen niet: de kaart valt weg en de rest van Vandaag blijft staan',async({page})=>{
 await page.route('**/api/v2/log/doelen**',route=>route.fulfill({status:500,json:{}}));
 await zetAan(page);await app.login(page,sam);await page.goto(`${app.origin}/app/`);
 await expect(page.locator('.home-tegel')).toHaveCount(4);await expect(page.locator('.doelkaart')).toHaveCount(0);
 await expect(page.locator('.home-breed--skool')).toBeVisible();await expect(page.locator('.met-doelkaart')).toHaveCount(0);
});
